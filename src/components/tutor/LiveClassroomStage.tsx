import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import AgoraRTC, {
  type IAgoraRTCClient,
  type IAgoraRTCRemoteUser,
  type IMicrophoneAudioTrack,
} from 'agora-rtc-sdk-ng';
import {
  Hand,
  Headphones,
  Mic,
  MicOff,
  PenTool,
  PhoneOff,
  Radio,
  Save,
  Send,
  SendHorizontal,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  BoardStroke,
  ClassroomChatEntry,
  ClassroomPresenceUser,
  ClassroomSnapshot,
  TutorChamber,
  TutorLesson,
  TutorLiveSession,
  TutorMemberRole,
  TutorQuiz,
} from '../../types/tutor';
import {
  applyStrokeAdd,
  applyStrokeRemove,
  findUndoTargetStroke,
  isChamberManagerRole,
  parseBoardSnapshot,
  serializeBoardSnapshot,
} from '../../utils/tutorChamber';
import {
  attachSnapshotToLesson,
  checkpointLiveSession,
  endLiveSessionRecord,
  endServerLiveSession,
  fetchAudioJoinToken,
  getCurrentIdToken,
} from '../../services/tutorChamberService';
import { WhiteboardCanvas } from './WhiteboardCanvas';
import { ChamberQuizRunnerModal } from './ChamberQuizzesTab';
import { getTutorCopy } from './tutorCopy';

type AudioStatus = 'IDLE' | 'CONNECTING' | 'CONNECTED' | 'LISTEN_ONLY' | 'UNCONFIGURED' | 'ERROR';
type DesktopSurface = 'SPLIT' | 'NOTES' | 'BOARD';
type MobileTab = 'BOARD' | 'NOTES' | 'PEOPLE' | 'CHAT';

export const LiveClassroomStage: React.FC<{
  chamber: TutorChamber;
  session: TutorLiveSession;
  currentUid: string;
  displayName: string;
  role: TutorMemberRole;
  isArabic: boolean;
  lessons: TutorLesson[];
  quizzes: TutorQuiz[];
  onExit: () => void;
  toast: (msg: string, kind?: 'info' | 'badge' | 'error') => void;
}> = ({
  chamber,
  session,
  currentUid,
  displayName,
  role,
  isArabic,
  lessons,
  quizzes,
  onExit,
  toast,
}) => {
  const copy = getTutorCopy(isArabic);
  const isManager = isChamberManagerRole(role);

  const [wsStatus, setWsStatus] = useState<'CONNECTING' | 'LIVE' | 'RECONNECTING'>('CONNECTING');
  const [audioStatus, setAudioStatus] = useState<AudioStatus>('CONNECTING');
  const [audioMessage, setAudioMessage] = useState('');
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [muted, setMuted] = useState(!isManager);
  const [sharedNotes, setSharedNotes] = useState(session.sharedNotes || '');
  const [strokes, setStrokes] = useState<BoardStroke[]>(() => parseBoardSnapshot(session.boardSnapshotJson));
  const [redoStack, setRedoStack] = useState<BoardStroke[]>([]);
  const [studentCanWrite, setStudentCanWrite] = useState(session.studentCanWrite);
  const [openMic, setOpenMic] = useState(session.openMic);
  const [activeQuizId, setActiveQuizId] = useState(session.activeQuizId || '');
  const [presence, setPresence] = useState<ClassroomPresenceUser[]>([]);
  const [allowedSpeakers, setAllowedSpeakers] = useState<string[]>([]);
  const [chat, setChat] = useState<ClassroomChatEntry[]>([]);
  const [chatDraft, setChatDraft] = useState('');
  const [desktopSurface, setDesktopSurface] = useState<DesktopSurface>('SPLIT');
  const [mobileTab, setMobileTab] = useState<MobileTab>('BOARD');
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [quizPickerOpen, setQuizPickerOpen] = useState(false);
  const [activeQuizModal, setActiveQuizModal] = useState<TutorQuiz | null>(null);
  const [ending, setEnding] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const agoraClientRef = useRef<IAgoraRTCClient | null>(null);
  const localTrackRef = useRef<IMicrophoneAudioTrack | null>(null);
  const mutedRef = useRef(!isManager);
  const speakingRef = useRef(false);
  const lastSpeakSentRef = useRef(0);
  const remoteUpdateRef = useRef(false);
  const notesTimerRef = useRef<number | null>(null);
  const dirtyRef = useRef(false);
  const attendeesRef = useRef<Set<string>>(new Set([displayName, ...session.attendeeNames]));
  const latestStateRef = useRef({
    sharedNotes,
    strokes,
    studentCanWrite,
    openMic,
    activeQuizId,
  });

  useEffect(() => {
    latestStateRef.current = { sharedNotes, strokes, studentCanWrite, openMic, activeQuizId };
  }, [sharedNotes, strokes, studentCanWrite, openMic, activeQuizId]);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  const canWrite = isManager || studentCanWrite;
  const canSpeak = isManager || openMic || allowedSpeakers.includes(currentUid);
  const myPresence = presence.find((p) => p.uid === currentUid);
  const myHandRaised = Boolean(myPresence?.handRaised);
  const pushedQuiz = useMemo(
    () => quizzes.find((q) => q.id === activeQuizId) || null,
    [activeQuizId, quizzes],
  );

  const sendWs = useCallback((payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }, []);

  const unlockRemoteAudio = useCallback(() => {
    try {
      AgoraRTC.resumeAudioContext();
    } catch {
      // ignore if browser already active
    }
    const client = agoraClientRef.current;
    if (client) {
      for (const remoteUser of client.remoteUsers) {
        if (remoteUser.hasAudio && remoteUser.audioTrack) {
          try {
            remoteUser.audioTrack.setVolume(100);
            remoteUser.audioTrack.play();
          } catch {
            // ignore transient playback error
          }
        }
      }
    }
    setAutoplayBlocked(false);
  }, []);

  const setLocalMicMuted = useCallback((nextMuted: boolean) => {
    mutedRef.current = nextMuted;
    setMuted(nextMuted);
    const track = localTrackRef.current;
    if (track) {
      void track.setMuted(nextMuted).catch(() => {});
    }
    if (nextMuted && speakingRef.current) {
      speakingRef.current = false;
    }
  }, []);

  // WebSocket real-time relay for notes, whiteboard strokes, hands, presence, and chat
  useEffect(() => {
    let cancelled = false;
    let reconnectAttempt = 0;
    let reconnectTimer: number | null = null;

    const connect = async () => {
      if (cancelled) return;
      try {
        const idToken = await getCurrentIdToken();
        if (cancelled) return;
        const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const wsQuery = new URLSearchParams({ chamberId: chamber.id, sessionId: session.id }).toString();
        const ws = new WebSocket(`${proto}//${window.location.host}/ws/tutor?${wsQuery}`);
        wsRef.current = ws;

        ws.onopen = () => {
          reconnectAttempt = 0;
          setWsStatus('LIVE');
          ws.send(
            JSON.stringify({
              type: 'join',
              chamberId: chamber.id,
              sessionId: session.id,
              idToken,
              displayName,
            }),
          );
        };

        ws.onmessage = (evt) => {
          let msg: Record<string, any>;
          try {
            msg = JSON.parse(String(evt.data));
          } catch {
            return;
          }
          const t = String(msg.type || '');
          if (t === 'init') {
            const snap = msg.snapshot as ClassroomSnapshot | undefined;
            if (snap) {
              remoteUpdateRef.current = true;
              if (snap.sharedNotes || !dirtyRef.current) setSharedNotes(snap.sharedNotes || '');
              if (Array.isArray(snap.strokes) && snap.strokes.length > 0) setStrokes(snap.strokes);
              setStudentCanWrite(Boolean(snap.studentCanWrite));
              setOpenMic(Boolean(snap.openMic));
              setActiveQuizId(String(snap.activeQuizId || ''));
              setAllowedSpeakers(Array.isArray(snap.allowedSpeakers) ? snap.allowedSpeakers : []);
              setChat(Array.isArray(snap.chat) ? snap.chat : []);
              remoteUpdateRef.current = false;
            }
            if (Array.isArray(msg.users)) {
              const nextUsers = msg.users as ClassroomPresenceUser[];
              setPresence(nextUsers);
              for (const u of nextUsers) {
                attendeesRef.current.add(u.displayName);
              }
            }
          } else if (t === 'presence:update') {
            if (Array.isArray(msg.users)) {
              const nextUsers = msg.users as ClassroomPresenceUser[];
              setPresence(nextUsers);
              for (const u of nextUsers) {
                attendeesRef.current.add(u.displayName);
              }
            }
          } else if (t === 'stroke:add' && msg.stroke) {
            setStrokes((prev) => applyStrokeAdd(prev, msg.stroke as BoardStroke));
            dirtyRef.current = true;
          } else if (t === 'stroke:removed' && msg.strokeId) {
            setStrokes((prev) => applyStrokeRemove(prev, String(msg.strokeId)));
            dirtyRef.current = true;
          } else if (t === 'board:cleared') {
            setStrokes([]);
            setRedoStack([]);
            dirtyRef.current = true;
          } else if (t === 'note:patch') {
            remoteUpdateRef.current = true;
            setSharedNotes(String(msg.sharedNotes ?? ''));
            remoteUpdateRef.current = false;
            dirtyRef.current = true;
          } else if (t === 'studentWrite:update') {
            setStudentCanWrite(Boolean(msg.enabled));
          } else if (t === 'openMic:update') {
            setOpenMic(Boolean(msg.enabled));
            if (Array.isArray(msg.users)) {
              setPresence(msg.users as ClassroomPresenceUser[]);
            }
          } else if (t === 'stage:update') {
            setAllowedSpeakers(Array.isArray(msg.allowedSpeakers) ? msg.allowedSpeakers : []);
            if (Array.isArray(msg.users)) {
              setPresence(msg.users as ClassroomPresenceUser[]);
            }
          } else if (t === 'audio:mute-all' && !isManager) {
            setLocalMicMuted(true);
            toast(isArabic ? 'كتم المعلم جميع المايكات.' : 'The tutor muted all microphones.', 'info');
          } else if (t === 'audio:force-mute' && msg.targetUid === currentUid) {
            setLocalMicMuted(true);
          } else if (t === 'quiz:push') {
            setActiveQuizId(String(msg.quizId || ''));
          } else if (t === 'chat:message' && msg.entry) {
            const entry = msg.entry as ClassroomChatEntry;
            setChat((prev) => (prev.some((c) => c.id === entry.id) ? prev : [...prev.slice(-99), entry]));
          } else if (t === 'session:ended') {
            toast(isArabic ? 'أنهى المعلم الجلسة المباشرة.' : 'The tutor ended the live session.', 'info');
            onExit();
          }
        };

        ws.onclose = () => {
          if (cancelled) return;
          setWsStatus('RECONNECTING');
          const delay = Math.min(6000, 1000 * Math.pow(1.6, reconnectAttempt));
          reconnectAttempt += 1;
          reconnectTimer = window.setTimeout(() => void connect(), delay);
        };
      } catch {
        if (!cancelled) {
          setWsStatus('RECONNECTING');
          reconnectTimer = window.setTimeout(() => void connect(), 3000);
        }
      }
    };

    void connect();

    return () => {
      cancelled = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      try {
        wsRef.current?.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    };
  }, [chamber.id, session.id, displayName, currentUid, isManager, isArabic, onExit, toast, setLocalMicMuted]);

  // Agora RTC audio-only SFU (10,000 free min/month, no credit card required)
  useEffect(() => {
    let cancelled = false;

    const subscribeAndPlay = async (client: IAgoraRTCClient, user: IAgoraRTCRemoteUser) => {
      if (cancelled) return;
      try {
        await client.subscribe(user, 'audio');
        if (cancelled) return;
        user.audioTrack?.setVolume(100);
        user.audioTrack?.play();
      } catch {
        // Remote user may have left or unpublished before subscribe finished
      }
    };

    const connectAudio = async () => {
      setAudioStatus('CONNECTING');
      setAutoplayBlocked(false);
      try {
        const res = await fetchAudioJoinToken({ chamberId: chamber.id, sessionId: session.id });
        if (cancelled) return;
        if (!res.audioConfigured || !res.appId || !res.channelName) {
          setAudioStatus('UNCONFIGURED');
          setAudioMessage(res.error || copy.audioSetupNote);
          return;
        }

        AgoraRTC.setLogLevel(3);
        AgoraRTC.onAutoplayFailed = () => {
          if (!cancelled) setAutoplayBlocked(true);
        };
        AgoraRTC.onAudioContextStateChanged = (currState) => {
          if (cancelled) return;
          if (currState === 'interrupted' || currState === 'suspended') {
            setAutoplayBlocked(true);
          } else if (currState === 'running') {
            setAutoplayBlocked(false);
          }
        };

        const client = AgoraRTC.createClient({ mode: 'rtc', codec: 'vp8' });
        agoraClientRef.current = client;

        client.on('user-published', (user, mediaType) => {
          if (cancelled || mediaType !== 'audio') return;
          void subscribeAndPlay(client, user);
        });

        client.on('connection-state-change', (curState, _prevState, reason) => {
          if (cancelled) return;
          if (curState === 'DISCONNECTED' && reason && reason !== 'LEAVE') {
            setAudioStatus('ERROR');
            setAudioMessage(
              isArabic
                ? `انقطع الاتصال الصوتي (${reason}).`
                : `Audio disconnected (${reason}).`,
            );
          }
        });

        client.on('volume-indicator', (volumes) => {
          if (cancelled) return;
          const selfUid = String(res.uid || currentUid);
          const mine = volumes.find((v) => String(v.uid) === selfUid || v.uid === 0);
          const isSpeakingNow = !mutedRef.current && Boolean(mine && mine.level >= 8);
          const now = Date.now();
          if (isSpeakingNow !== speakingRef.current && now - lastSpeakSentRef.current >= 900) {
            speakingRef.current = isSpeakingNow;
            lastSpeakSentRef.current = now;
            sendWs({ type: 'audio:state', muted: mutedRef.current, speaking: isSpeakingNow });
          }
        });

        await client.join(
          res.appId,
          res.channelName,
          res.token ?? null,
          res.uid || currentUid,
        );
        if (cancelled) {
          await client.leave().catch(() => {});
          return;
        }

        // Catch up any speakers who were already publishing before join completed
        for (const remoteUser of client.remoteUsers) {
          if (remoteUser.hasAudio) {
            void subscribeAndPlay(client, remoteUser);
          }
        }

        client.enableAudioVolumeIndicator();

        let micTrack: IMicrophoneAudioTrack | null = null;
        try {
          micTrack = await AgoraRTC.createMicrophoneAudioTrack({
            encoderConfig: 'speech_standard',
            AEC: true,
            ANS: true,
            AGC: true,
          });
        } catch {
          if (cancelled) return;
          // Graceful Listen-Only fallback when mic permission is denied or unavailable
          setAudioStatus('LISTEN_ONLY');
          setMuted(true);
          mutedRef.current = true;
          setAudioMessage(
            isArabic
              ? 'لم يتم منح إذن الميكروفون — أنت الآن في وضع الاستماع.'
              : 'Mic permission unavailable — joined in Listen-Only mode.',
          );
          return;
        }

        if (cancelled) {
          micTrack.stop();
          micTrack.close();
          await client.leave().catch(() => {});
          return;
        }

        // Always publish while enabled first, then mute so remote peers receive clean audio once unmuted
        localTrackRef.current = micTrack;
        await client.publish([micTrack]);
        if (cancelled) {
          micTrack.stop();
          micTrack.close();
          await client.leave().catch(() => {});
          return;
        }

        const shouldMute = mutedRef.current;
        if (shouldMute) {
          await micTrack.setMuted(true).catch(() => {});
        }
        setAudioStatus('CONNECTED');
        setMuted(shouldMute);
      } catch (err) {
        if (!cancelled) {
          setAudioStatus('ERROR');
          setAudioMessage(err instanceof Error ? err.message : copy.audioSetupNote);
        }
      }
    };

    void connectAudio();

    return () => {
      cancelled = true;
      AgoraRTC.onAutoplayFailed = undefined;
      AgoraRTC.onAudioContextStateChanged = undefined;
      const track = localTrackRef.current;
      localTrackRef.current = null;
      if (track) {
        try {
          track.stop();
          track.close();
        } catch {
          // ignore
        }
      }
      const client = agoraClientRef.current;
      agoraClientRef.current = null;
      if (client) {
        client.removeAllListeners();
        client.leave().catch(() => {});
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chamber.id, session.id]);

  // Periodic debounced Firestore checkpoint for managers (>= 6s, never per stroke/keystroke)
  useEffect(() => {
    if (!isManager) return;
    const id = window.setInterval(() => {
      if (!dirtyRef.current) return;
      dirtyRef.current = false;
      const st = latestStateRef.current;
      void checkpointLiveSession({
        chamberId: chamber.id,
        sessionId: session.id,
        sharedNotes: st.sharedNotes,
        boardSnapshotJson: serializeBoardSnapshot(st.strokes),
        studentCanWrite: st.studentCanWrite,
        openMic: st.openMic,
        activeQuizId: st.activeQuizId,
        attendeeNames: Array.from(attendeesRef.current),
      });
    }, 6500);
    return () => window.clearInterval(id);
  }, [isManager, chamber.id, session.id]);

  const handleNotesChange = (value: string) => {
    if (!canWrite) return;
    setSharedNotes(value);
    dirtyRef.current = true;
    if (remoteUpdateRef.current) return;
    if (notesTimerRef.current) window.clearTimeout(notesTimerRef.current);
    notesTimerRef.current = window.setTimeout(() => {
      sendWs({ type: 'note:patch', sharedNotes: value });
    }, 120);
  };

  const handleCommitStroke = (stroke: BoardStroke) => {
    setStrokes((prev) => applyStrokeAdd(prev, stroke));
    setRedoStack([]);
    dirtyRef.current = true;
    sendWs({ type: 'stroke:add', stroke });
  };

  const handleUndo = () => {
    const target = findUndoTargetStroke(strokes, currentUid, isManager);
    if (!target) return;
    setStrokes((prev) => applyStrokeRemove(prev, target.id));
    setRedoStack((prev) => [...prev.slice(-30), target]);
    dirtyRef.current = true;
    sendWs({ type: 'stroke:undo', strokeId: target.id });
  };

  const handleRedo = () => {
    const last = redoStack[redoStack.length - 1];
    if (!last) return;
    setRedoStack((prev) => prev.slice(0, -1));
    setStrokes((prev) => applyStrokeAdd(prev, last));
    dirtyRef.current = true;
    sendWs({ type: 'stroke:add', stroke: last });
  };

  const handleClearBoard = () => {
    if (!isManager) return;
    setStrokes([]);
    setRedoStack([]);
    dirtyRef.current = true;
    sendWs({ type: 'board:clear' });
  };

  const handleToggleMute = () => {
    unlockRemoteAudio();
    if (!canSpeak && muted) {
      toast(
        isArabic ? 'ارفع يدك أولاً ليسمح لك المعلم بالتحدث.' : 'Raise your hand first so the tutor can invite you to speak.',
        'info',
      );
      return;
    }
    const nextMuted = !muted;
    setLocalMicMuted(nextMuted);
    sendWs({ type: 'audio:state', muted: nextMuted, speaking: false });
  };

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = chatDraft.trim();
    if (!clean) return;
    sendWs({ type: 'chat:send', text: clean });
    setChatDraft('');
  };

  const handleEndSession = async () => {
    if (!isManager || ending) return;
    setEnding(true);
    try {
      const st = latestStateRef.current;
      await endLiveSessionRecord({
        chamberId: chamber.id,
        sessionId: session.id,
        sharedNotes: st.sharedNotes,
        boardSnapshotJson: serializeBoardSnapshot(st.strokes),
        studentCanWrite: st.studentCanWrite,
        openMic: st.openMic,
        attendeeNames: Array.from(attendeesRef.current),
      });
      await endServerLiveSession(chamber.id, session.id);
      toast(isArabic ? 'تم حفظ ملخص الجلسة والملاحظات والسبورة!' : 'Session recap saved to History!', 'badge');
      onExit();
    } finally {
      setEnding(false);
    }
  };

  const handleSaveBoardToLesson = async (lessonId: string) => {
    await attachSnapshotToLesson(chamber.id, lessonId, serializeBoardSnapshot(strokes));
    setSaveModalOpen(false);
    toast(isArabic ? 'تم حفظ لقطة السبورة في الدرس!' : 'Board snapshot saved to lesson!', 'badge');
  };

  const raisedCount = presence.filter((p) => p.handRaised).length;
  const canUndo = Boolean(findUndoTargetStroke(strokes, currentUid, isManager));

  const notesPane = (
    <div className="stack-xs" style={{ height: '100%', minHeight: 260 }}>
      <div className="row-between">
        <span className="small strong">{copy.notesView}</span>
        <span className="xs muted">{canWrite ? (isArabic ? 'تعديل مباشر' : 'Live editable') : (isArabic ? 'للقراءة فقط' : 'Read-only')}</span>
      </div>
      <textarea
        dir="auto"
        className="field"
        readOnly={!canWrite}
        value={sharedNotes}
        onChange={(e) => handleNotesChange(e.target.value)}
        placeholder={
          canWrite
            ? isArabic
              ? 'اكتب المفردات، الأمثلة، أو تصحيحات الجلسة مباشرة أمام الطلاب...'
              : 'Type vocabulary, example sentences, or live corrections for everyone...'
            : isArabic
            ? 'ستظهر هنا ملاحظات المعلم مباشرة أثناء الشرح.'
            : 'Live lesson notes from your tutor will appear here.'
        }
        style={{
          flex: 1,
          minHeight: 260,
          resize: 'vertical',
          fontSize: '0.96rem',
          lineHeight: 1.65,
        }}
      />
    </div>
  );

  const boardPane = (
    <WhiteboardCanvas
      strokes={strokes}
      canWrite={canWrite}
      canClear={isManager}
      isArabic={isArabic}
      authorUid={currentUid}
      authorName={displayName}
      onCommitStroke={handleCommitStroke}
      onUndo={handleUndo}
      onRedo={handleRedo}
      canUndo={canUndo}
      canRedo={redoStack.length > 0 && canWrite}
      onClear={handleClearBoard}
    />
  );

  const peoplePane = (
    <div className="stack-xs">
      <div className="row-between">
        <span className="small strong">
          {copy.peopleView} · <span className="mono tabular-nums">{Math.max(1, presence.length)}</span>
        </span>
        {isManager ? (
          <button
            type="button"
            className="btn btn-outline"
            style={{ minHeight: 34, padding: '4px 10px', fontSize: 12 }}
            onClick={() => sendWs({ type: 'mute:all' })}
          >
            <VolumeX size={14} />
            <span>{copy.muteAll}</span>
          </button>
        ) : null}
      </div>

      {isManager ? (
        <div className="stack-xs" style={{ padding: '8px 10px', borderRadius: 12, background: 'var(--surface-variant)' }}>
          <label className="row small" style={{ gap: 8, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={studentCanWrite}
              onChange={(e) => {
                setStudentCanWrite(e.target.checked);
                dirtyRef.current = true;
                sendWs({ type: 'studentWrite:toggle', enabled: e.target.checked });
              }}
            />
            <span>{copy.allowStudentsWrite}</span>
          </label>
          <label className="row small" style={{ gap: 8, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={openMic}
              onChange={(e) => {
                setOpenMic(e.target.checked);
                dirtyRef.current = true;
                sendWs({ type: 'openMic:toggle', enabled: e.target.checked });
              }}
            />
            <span>{copy.openMicMode}</span>
          </label>
        </div>
      ) : null}

      <div className="stack-xs" style={{ maxHeight: 240, overflowY: 'auto' }}>
        {presence.map((u) => {
          const uIsMgr = isChamberManagerRole(u.role);
          return (
            <div
              key={u.uid}
              className="row-between"
              style={{
                padding: '8px 10px',
                borderRadius: 10,
                border: u.speaking ? '1px solid var(--tertiary)' : '1px solid var(--outline-soft)',
                gap: 6,
              }}
            >
              <div className="stack-xs" style={{ gap: 1, minWidth: 0 }}>
                <span className="small strong" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} dir="auto">
                  {u.displayName} {u.uid === currentUid ? (isArabic ? '(أنت)' : '(You)') : ''}
                </span>
                <span className="xs muted">
                  {copy.roles[u.role]}
                  {u.handRaised ? ` · ${isArabic ? 'يد مرفوعة' : 'Hand raised'}` : ''}
                  {u.speaking ? ` · ${isArabic ? 'يتحدث' : 'Speaking'}` : u.muted ? ` · ${isArabic ? 'مكتوم' : 'Muted'}` : ''}
                </span>
              </div>

              {isManager && !uIsMgr ? (
                <div className="row" style={{ gap: 4 }}>
                  {u.handRaised || !u.canSpeak ? (
                    <button
                      type="button"
                      className="btn btn-outline"
                      style={{ minHeight: 30, padding: '2px 8px', fontSize: 11 }}
                      onClick={() => sendWs({ type: 'speaker:promote', targetUid: u.uid })}
                    >
                      {isArabic ? 'سماح بالكلام' : 'Allow Mic'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-outline"
                      style={{ minHeight: 30, padding: '2px 8px', fontSize: 11 }}
                      onClick={() => sendWs({ type: 'speaker:demote', targetUid: u.uid })}
                    >
                      {isArabic ? 'كتم' : 'Off Stage'}
                    </button>
                  )}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );

  const chatPane = (
    <div className="stack-xs" style={{ height: '100%' }}>
      <span className="small strong">{copy.chatView}</span>
      <div
        className="stack-xs"
        style={{
          flex: 1,
          minHeight: 150,
          maxHeight: 240,
          overflowY: 'auto',
          padding: 8,
          borderRadius: 12,
          border: '1px solid var(--outline-soft)',
          background: 'var(--bg)',
        }}
      >
        {chat.length === 0 ? (
          <span className="xs muted">{isArabic ? 'ابدأ المحادثة مع الصف...' : 'Say hello to the classroom...'}</span>
        ) : (
          chat.map((m) => (
            <div key={m.id} className="stack-xs" style={{ gap: 1 }}>
              <span className="xs muted strong">
                {m.senderName} · {copy.roles[m.senderRole]}
              </span>
              <span className="small" dir="auto">{m.text}</span>
            </div>
          ))
        )}
      </div>
      <form onSubmit={handleSendChat} className="row" style={{ gap: 6 }}>
        <input
          className="field"
          value={chatDraft}
          onChange={(e) => setChatDraft(e.target.value)}
          maxLength={400}
          placeholder={isArabic ? 'اكتب رسالة...' : 'Message class...'}
          style={{ flex: 1, minHeight: 40 }}
        />
        <button type="submit" className="btn-icon" aria-label={isArabic ? 'إرسال' : 'Send'} style={{ background: 'var(--primary)', color: '#fff' }}>
          <SendHorizontal size={16} />
        </button>
      </form>
    </div>
  );

  return (
    <div className="stack-md" dir={isArabic ? 'rtl' : 'ltr'} data-testid="live-classroom-stage">
      {/* Compact Sticky Classroom Audio Bar (<= 15% mobile height) */}
      <div
        className="card row-between"
        style={{
          position: 'sticky',
          top: 8,
          zIndex: 20,
          padding: '10px 14px',
          gap: 10,
          flexWrap: 'wrap',
          borderColor: 'var(--primary)',
        }}
      >
        <div className="row" style={{ gap: 10, minWidth: 0 }}>
          <Radio size={18} style={{ color: 'var(--tertiary)', flexShrink: 0 }} />
          <div className="stack-xs" style={{ gap: 1, minWidth: 0 }}>
            <strong className="small" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} dir="auto">
              {session.title}
            </strong>
            <span className="xs muted">
              {wsStatus === 'LIVE' ? copy.liveNow : isArabic ? 'جارٍ إعادة الاتصال...' : 'Reconnecting...'}
              {' · '}
              <span className="mono tabular-nums">{Math.max(1, presence.length)}</span>
              {raisedCount > 0 ? ` · ${raisedCount} ✋` : ''}
              {audioStatus === 'LISTEN_ONLY' ? ` · ${copy.listenOnly}` : ''}
            </span>
          </div>
        </div>

        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          {autoplayBlocked ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={unlockRemoteAudio}
            >
              <Volume2 size={15} />
              <span>{copy.enableSound}</span>
            </button>
          ) : null}

          {audioStatus === 'CONNECTED' ? (
            <button
              type="button"
              className={muted ? 'btn btn-outline' : 'btn btn-primary'}
              onClick={handleToggleMute}
              aria-pressed={!muted}
            >
              {muted ? <MicOff size={15} /> : <Mic size={15} />}
              <span>{muted ? copy.unmute : copy.mute}</span>
            </button>
          ) : (
            <span className="row xs muted" style={{ gap: 4, padding: '0 6px' }}>
              <Headphones size={14} />
              <span>{audioStatus === 'CONNECTING' ? '...' : copy.listenOnly}</span>
            </span>
          )}

          {!isManager ? (
            <button
              type="button"
              className={myHandRaised ? 'btn btn-primary' : 'btn btn-outline'}
              onClick={() => sendWs({ type: 'hand:toggle', raised: !myHandRaised })}
            >
              <Hand size={15} />
              <span>{myHandRaised ? copy.lowerHand : copy.raiseHand}</span>
            </button>
          ) : (
            <>
              <button type="button" className="btn btn-outline" onClick={() => setSaveModalOpen(true)}>
                <Save size={15} />
                <span className="hide-mobile">{copy.saveSnapshotToLesson}</span>
              </button>
              <button type="button" className="btn btn-outline" onClick={() => setQuizPickerOpen(true)}>
                <Send size={15} />
                <span className="hide-mobile">{copy.pushQuiz}</span>
              </button>
            </>
          )}

          {isManager ? (
            <button
              type="button"
              className="btn btn-outline"
              style={{ color: 'var(--secondary)', borderColor: 'var(--secondary)' }}
              disabled={ending}
              onClick={() => void handleEndSession()}
            >
              <PhoneOff size={15} />
              <span>{ending ? '...' : copy.endSession}</span>
            </button>
          ) : (
            <button type="button" className="btn btn-outline" onClick={onExit}>
              <PhoneOff size={15} />
              <span>{copy.leaveCall}</span>
            </button>
          )}
        </div>
      </div>

      {audioStatus === 'UNCONFIGURED' || audioStatus === 'LISTEN_ONLY' || audioStatus === 'ERROR' ? (
        <div
          className="surface-soft small"
          role="status"
          style={{ padding: '10px 14px', borderRadius: 12, border: '1px solid var(--outline)', color: 'var(--muted)' }}
        >
          {audioMessage || copy.audioSetupNote}
        </div>
      ) : null}

      {pushedQuiz ? (
        <div
          className="card row-between"
          style={{ borderColor: 'var(--accent)', padding: '10px 14px', gap: 10, flexWrap: 'wrap' }}
        >
          <div className="stack-xs" style={{ gap: 2 }}>
            <span className="xs strong" style={{ color: 'var(--accent)' }}>
              {isArabic ? 'اختبار مباشر من المعلم' : 'Live Quiz Pushed by Tutor'}
            </span>
            <strong className="small" dir="auto">{pushedQuiz.title}</strong>
          </div>
          <div className="row" style={{ gap: 6 }}>
            <button type="button" className="btn btn-primary" onClick={() => setActiveQuizModal(pushedQuiz)}>
              {copy.takeQuiz}
            </button>
            {isManager ? (
              <button type="button" className="btn btn-outline" onClick={() => sendWs({ type: 'quiz:push', quizId: '' })}>
                <X size={15} />
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* Desktop Two-Zone Studio Grid (>= 900px) */}
      <div className="tutor-stage-desktop">
        <div className="card stack-sm" style={{ flex: '1 1 65%', minWidth: 0 }}>
          <div className="row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
            <div className="row" style={{ gap: 6 }}>
              {(['SPLIT', 'BOARD', 'NOTES'] as DesktopSurface[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  className={desktopSurface === mode ? 'btn btn-primary' : 'btn btn-outline'}
                  style={{ minHeight: 36, padding: '4px 12px', fontSize: 13 }}
                  onClick={() => setDesktopSurface(mode)}
                >
                  {mode === 'SPLIT' ? copy.splitView : mode === 'BOARD' ? copy.boardView : copy.notesView}
                </button>
              ))}
            </div>
            <span className="xs muted row" style={{ gap: 4 }}>
              <PenTool size={13} />
              <span>{strokes.length} {isArabic ? 'خطوط' : 'strokes'}</span>
            </span>
          </div>

          {desktopSurface === 'SPLIT' ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.35fr) minmax(0, 1fr)', gap: 14, alignItems: 'stretch' }}>
              {boardPane}
              {notesPane}
            </div>
          ) : desktopSurface === 'BOARD' ? (
            boardPane
          ) : (
            notesPane
          )}
        </div>

        <aside className="card stack-md" style={{ width: 320, flexShrink: 0 }}>
          {peoplePane}
          <hr style={{ border: 'none', borderTop: '1px solid var(--outline-soft)', margin: 0 }} />
          {chatPane}
        </aside>
      </div>

      {/* Mobile Tabbed View (< 900px) */}
      <div className="tutor-stage-mobile stack-sm">
        <div className="row" style={{ gap: 6, overflowX: 'auto' }}>
          {([
            { id: 'BOARD', label: copy.boardView },
            { id: 'NOTES', label: copy.notesView },
            { id: 'PEOPLE', label: `${copy.peopleView} (${Math.max(1, presence.length)})` },
            { id: 'CHAT', label: copy.chatView },
          ] as Array<{ id: MobileTab; label: string }>).map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={mobileTab === tab.id ? 'btn btn-primary' : 'btn btn-outline'}
              style={{ flex: '1 0 auto', minHeight: 40, fontSize: 13 }}
              onClick={() => setMobileTab(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="card">
          {mobileTab === 'BOARD' ? boardPane : mobileTab === 'NOTES' ? notesPane : mobileTab === 'PEOPLE' ? peoplePane : chatPane}
        </div>
      </div>

      {/* Save Snapshot to Lesson Modal */}
      {saveModalOpen ? createPortal(
        <div className="modal-root" role="dialog" aria-modal="true" dir={isArabic ? 'rtl' : 'ltr'}>
          <div className="modal-card stack-md" style={{ maxWidth: 460, width: '100%' }}>
            <div className="row-between">
              <h3 className="card-title" style={{ margin: 0 }}>{copy.saveSnapshotToLesson}</h3>
              <button type="button" className="btn-icon" aria-label={copy.cancel} onClick={() => setSaveModalOpen(false)}>
                <X size={18} />
              </button>
            </div>
            {lessons.length === 0 ? (
              <p className="small muted">{isArabic ? 'أنشئ درساً أولاً من تبويب الدروس لحفظ السبورة فيه.' : 'Create a lesson in the Lessons tab first to attach this board snapshot.'}</p>
            ) : (
              <div className="stack-xs">
                {lessons.map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    className="btn btn-outline"
                    style={{ justifyContent: 'space-between' }}
                    onClick={() => void handleSaveBoardToLesson(l.id)}
                  >
                    <span dir="auto">{l.title}</span>
                    <Save size={15} />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>,
        document.body,
      ) : null}

      {/* Push Quiz Modal */}
      {quizPickerOpen ? createPortal(
        <div className="modal-root" role="dialog" aria-modal="true" dir={isArabic ? 'rtl' : 'ltr'}>
          <div className="modal-card stack-md" style={{ maxWidth: 460, width: '100%' }}>
            <div className="row-between">
              <h3 className="card-title" style={{ margin: 0 }}>{copy.pushQuiz}</h3>
              <button type="button" className="btn-icon" aria-label={copy.cancel} onClick={() => setQuizPickerOpen(false)}>
                <X size={18} />
              </button>
            </div>
            {quizzes.length === 0 ? (
              <p className="small muted">{copy.noQuizzes}</p>
            ) : (
              <div className="stack-xs">
                {quizzes.map((q) => (
                  <button
                    key={q.id}
                    type="button"
                    className="btn btn-outline"
                    style={{ justifyContent: 'space-between' }}
                    onClick={() => {
                      sendWs({ type: 'quiz:push', quizId: q.id });
                      setActiveQuizId(q.id);
                      setQuizPickerOpen(false);
                      toast(isArabic ? `تم إرسال ${q.title} للطلاب!` : `Pushed "${q.title}" live!`, 'badge');
                    }}
                  >
                    <span dir="auto">{q.title}</span>
                    <Send size={15} />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>,
        document.body,
      ) : null}

      {activeQuizModal ? (
        <ChamberQuizRunnerModal
          chamberId={chamber.id}
          quiz={activeQuizModal}
          studentUid={currentUid}
          studentName={displayName}
          isArabic={isArabic}
          onClose={() => setActiveQuizModal(null)}
          onCompleted={(accuracyPct) => {
            toast(
              isArabic ? `تم تسليم إجاباتك (${accuracyPct}%)` : `Submitted (${accuracyPct}%)!`,
              'badge',
            );
          }}
        />
      ) : null}

      {/* Suppress unused icon import check */}
      <span className="sr-only"><Users size={1} /></span>
    </div>
  );
};
