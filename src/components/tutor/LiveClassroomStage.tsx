import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type {
  IAgoraRTC,
  IAgoraRTCClient,
  IAgoraRTCRemoteUser,
  IMicrophoneAudioTrack,
} from 'agora-rtc-sdk-ng';
import {
  BarChart3,
  Bell,
  BellOff,
  Hand,
  Headphones,
  Mic,
  MicOff,
  Pause,
  PenTool,
  PhoneOff,
  Play,
  Plus,
  Radio,
  Save,
  Send,
  Theater,
  Timer,
  Volume2,
  X,
} from 'lucide-react';
import type {
  BoardLessonCard,
  BoardPage,
  BoardStroke,
  ClassroomChatEntry,
  ClassroomPoll,
  ClassroomPresenceUser,
  ClassroomQuizState,
  ClassroomReaction,
  ClassroomRoleplayState,
  ClassroomSnapshot,
  ClassroomTimer,
  LaserPointerState,
  TutorChamber,
  TutorLesson,
  TutorLiveSession,
  TutorMemberRole,
  TutorQuiz,
  TutorRoleplay,
} from '../../types/tutor';
import {
  ALLOWED_CLASSROOM_REACTIONS,
  DEFAULT_BOARD_PAGE_ID,
  MAX_BOARD_PAGES,
  applyStrokeAdd,
  applyStrokeRemove,
  buildRaisedHandQueue,
  computePollTally,
  createDefaultBoardPages,
  findUndoTargetStroke,
  formatCountdownMmSs,
  getBoardStrokesForPage,
  getRemainingTimerMs,
  isChamberManagerRole,
  parseBoardState,
  sanitizeBoardPageId,
  sanitizeBoardPages,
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
import { LazyWhiteboardCanvas } from './LazyWhiteboardCanvas';
import { ChamberQuizRunnerModal } from './ChamberQuizzesTab';
import { LiveRoleplayPanel } from './LiveRoleplayPanel';
import { LiveQuizQueuePanel } from './LiveQuizQueuePanel';
import { ClassroomChatPane, ClassroomPeoplePane } from './ClassroomSidePanels';
import {
  ClassTimerModal,
  LessonCardPickerModal,
  QuickPollModal,
  QuizPickerModal,
  RoleplayPickerModal,
  SaveBoardToLessonModal,
} from './ClassroomModals';
import {
  isClassroomCuesMuted,
  playRevealChime,
  playRoleAssignedChime,
  playTimerDoneChime,
  playTurnChime,
  playTwistChime,
  setClassroomCuesMuted,
} from './classroomCues';
import { getTutorCopy } from './tutorCopy';

type FloatingReactionItem = ClassroomReaction & { leftPct: number };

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
  roleplays?: TutorRoleplay[];
  initialRoleplay?: Pick<TutorRoleplay, 'id' | 'title' | 'goal' | 'language' | 'roles' | 'lines' | 'plotTwists' | 'assignedStudents'> | null;
  onInitialRoleplayLaunched?: () => void;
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
  roleplays = [],
  initialRoleplay = null,
  onInitialRoleplayLaunched,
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
  const [cuesMuted, setCuesMuted] = useState(() => isClassroomCuesMuted());
  const initialBoardState = useMemo(() => parseBoardState(session.boardSnapshotJson), [session.boardSnapshotJson]);
  const [sharedNotes, setSharedNotes] = useState(session.sharedNotes || '');
  const [strokes, setStrokes] = useState<BoardStroke[]>(() => initialBoardState.strokes);
  const [pages, setPages] = useState<BoardPage[]>(() =>
    initialBoardState.pages.length > 0 ? initialBoardState.pages : createDefaultBoardPages(),
  );
  const [activePageId, setActivePageId] = useState<string>(
    () => initialBoardState.pages[0]?.id || DEFAULT_BOARD_PAGE_ID,
  );
  const [remoteLasers, setRemoteLasers] = useState<LaserPointerState[]>([]);
  const [redoStack, setRedoStack] = useState<BoardStroke[]>([]);
  const [studentCanWrite, setStudentCanWrite] = useState(session.studentCanWrite);
  const [openMic, setOpenMic] = useState(session.openMic);
  const [activeQuizId, setActiveQuizId] = useState(session.activeQuizId || '');
  const [liveQuiz, setLiveQuiz] = useState<ClassroomQuizState | null>(null);
  const [liveRoleplay, setLiveRoleplay] = useState<ClassroomRoleplayState | null>(null);
  const [roleplayPickerOpen, setRoleplayPickerOpen] = useState(false);
  const [activePoll, setActivePoll] = useState<ClassroomPoll | null>(null);
  const [classTimer, setClassTimer] = useState<ClassroomTimer | null>(null);
  const [timerNowMs, setTimerNowMs] = useState(() => Date.now());
  const [floatingReactions, setFloatingReactions] = useState<FloatingReactionItem[]>([]);
  const [pollModalOpen, setPollModalOpen] = useState(false);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState<string[]>(['', '']);
  const [timerModalOpen, setTimerModalOpen] = useState(false);
  const [timerLabelDraft, setTimerLabelDraft] = useState('');
  const [presence, setPresence] = useState<ClassroomPresenceUser[]>([]);
  const [allowedSpeakers, setAllowedSpeakers] = useState<string[]>([]);
  const [allowedWriters, setAllowedWriters] = useState<string[]>([]);
  const [chat, setChat] = useState<ClassroomChatEntry[]>([]);
  const [chatDraft, setChatDraft] = useState('');
  const [desktopSurface, setDesktopSurface] = useState<DesktopSurface>('SPLIT');
  const [mobileTab, setMobileTab] = useState<MobileTab>('BOARD');
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [lessonCardModalOpen, setLessonCardModalOpen] = useState(false);
  const [quizPickerOpen, setQuizPickerOpen] = useState(false);
  const [activeQuizModal, setActiveQuizModal] = useState<TutorQuiz | null>(null);
  const [ending, setEnding] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const agoraModuleRef = useRef<IAgoraRTC | null>(null);
  const agoraClientRef = useRef<IAgoraRTCClient | null>(null);
  const localTrackRef = useRef<IMicrophoneAudioTrack | null>(null);
  const mutedRef = useRef(!isManager);
  const speakingRef = useRef(false);
  const lastSpeakSentRef = useRef(0);
  const lastReactionSentRef = useRef(0);
  const alertedTimerIdRef = useRef<string>('');
  const prevRpTurnRef = useRef<string>('');
  const prevRpMyRoleRef = useRef<string>('');
  const prevRpTwistRef = useRef<string>('');
  const prevQuizTurnRef = useRef<string>('');
  const prevQuizRevealedRef = useRef<boolean>(false);
  const autoLaunchedRpIdRef = useRef<string>('');
  const remoteUpdateRef = useRef(false);
  const notesTimerRef = useRef<number | null>(null);
  const dirtyRef = useRef(false);
  const attendeesRef = useRef<Set<string>>(new Set([displayName, ...session.attendeeNames]));
  const latestStateRef = useRef({
    sharedNotes,
    strokes,
    pages,
    studentCanWrite,
    openMic,
    activeQuizId,
  });

  useEffect(() => {
    latestStateRef.current = { sharedNotes, strokes, pages, studentCanWrite, openMic, activeQuizId };
  }, [sharedNotes, strokes, pages, studentCanWrite, openMic, activeQuizId]);

  useEffect(() => {
    if (remoteLasers.length === 0) return;
    const timer = window.setInterval(() => {
      const cutoff = Date.now() - 1600;
      setRemoteLasers((prev) => prev.filter((l) => l.updatedAtMs >= cutoff));
    }, 500);
    return () => window.clearInterval(timer);
  }, [remoteLasers.length]);

  useEffect(() => {
    if (!classTimer || classTimer.paused) return;
    setTimerNowMs(Date.now());
    const id = window.setInterval(() => {
      setTimerNowMs(Date.now());
    }, 250);
    return () => window.clearInterval(id);
  }, [classTimer]);

  const timerRemainingMs = useMemo(
    () => getRemainingTimerMs(classTimer, timerNowMs),
    [classTimer, timerNowMs],
  );

  useEffect(() => {
    if (!classTimer || classTimer.paused) return;
    if (timerRemainingMs === 0 && alertedTimerIdRef.current !== classTimer.id) {
      alertedTimerIdRef.current = classTimer.id;
      playTimerDoneChime();
      toast(classTimer.label ? `${copy.timeUp} (${classTimer.label})` : copy.timeUp, 'badge');
    }
  }, [classTimer, timerRemainingMs, copy.timeUp, toast]);

  const spawnFloatingReaction = useCallback((reaction: ClassroomReaction) => {
    const item: FloatingReactionItem = {
      ...reaction,
      leftPct: 12 + Math.round(Math.random() * 72),
    };
    setFloatingReactions((prev) => [...prev.slice(-14), item]);
    window.setTimeout(() => {
      setFloatingReactions((prev) => prev.filter((r) => r.id !== item.id));
    }, 2600);
  }, []);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  const canWrite = isManager || studentCanWrite || allowedWriters.includes(currentUid);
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

  // Subtle audio cues for roleplay turns, role assignments, twists, and quiz turns/reveals
  useEffect(() => {
    const turnUid = liveRoleplay?.activeTurnUid || '';
    const myRoleId = liveRoleplay
      ? Object.entries(liveRoleplay.assignments || {}).find(([, uid]) => uid === currentUid)?.[0] || ''
      : '';
    const twist = liveRoleplay?.activeTwist || '';

    if (twist && twist !== prevRpTwistRef.current) {
      playTwistChime();
    } else if (myRoleId && myRoleId !== prevRpMyRoleRef.current && !isManager) {
      playRoleAssignedChime();
    } else if (turnUid && turnUid === currentUid && prevRpTurnRef.current !== currentUid) {
      playTurnChime();
    }

    prevRpTurnRef.current = turnUid;
    prevRpMyRoleRef.current = myRoleId;
    prevRpTwistRef.current = twist;
  }, [liveRoleplay, currentUid, isManager]);

  useEffect(() => {
    const turnUid = liveQuiz?.activeTurnUid || '';
    const revealed = Boolean(liveQuiz?.revealed);

    if (revealed && !prevQuizRevealedRef.current) {
      playRevealChime();
    } else if (turnUid && turnUid === currentUid && prevQuizTurnRef.current !== currentUid) {
      playTurnChime();
    }

    prevQuizTurnRef.current = turnUid;
    prevQuizRevealedRef.current = revealed;
  }, [liveQuiz, currentUid]);

  // Auto-launch a roleplay chosen from the Roleplays tab once the live socket is open
  useEffect(() => {
    if (!isManager || !initialRoleplay || wsStatus !== 'LIVE') return;
    if (autoLaunchedRpIdRef.current === initialRoleplay.id) return;
    autoLaunchedRpIdRef.current = initialRoleplay.id;
    const timer = window.setTimeout(() => {
      sendWs({
        type: 'roleplay:start',
        roleplayId: initialRoleplay.id,
        title: initialRoleplay.title,
        goal: initialRoleplay.goal,
        language: initialRoleplay.language,
        roles: initialRoleplay.roles,
        lines: initialRoleplay.lines,
        plotTwists: initialRoleplay.plotTwists,
        assignments: initialRoleplay.assignedStudents || {},
      });
      toast(
        isArabic ? `بدأ مشهد: ${initialRoleplay.title}` : `Roleplay launched: "${initialRoleplay.title}"`,
        'badge',
      );
      onInitialRoleplayLaunched?.();
    }, 220);
    return () => window.clearTimeout(timer);
  }, [isManager, initialRoleplay, wsStatus, sendWs, toast, isArabic, onInitialRoleplayLaunched]);

  const handleToggleCuesMute = () => {
    const next = !cuesMuted;
    setCuesMuted(next);
    setClassroomCuesMuted(next);
  };

  const unlockRemoteAudio = useCallback(() => {
    try {
      agoraModuleRef.current?.resumeAudioContext();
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
              if (Array.isArray(snap.pages) && snap.pages.length > 0) {
                setPages(sanitizeBoardPages(snap.pages));
              }
              if (typeof snap.activePageId === 'string' && snap.activePageId.trim()) {
                setActivePageId(sanitizeBoardPageId(snap.activePageId));
              }
              setStudentCanWrite(Boolean(snap.studentCanWrite));
              setOpenMic(Boolean(snap.openMic));
              setActiveQuizId(String(snap.activeQuizId || ''));
              setLiveQuiz(snap.liveQuiz ?? null);
              setLiveRoleplay(snap.liveRoleplay ?? null);
              setActivePoll(snap.activePoll ?? null);
              setClassTimer(snap.timer ?? null);
              setTimerNowMs(Date.now());
              setAllowedSpeakers(Array.isArray(snap.allowedSpeakers) ? snap.allowedSpeakers : []);
              setAllowedWriters(Array.isArray(snap.allowedWriters) ? snap.allowedWriters : []);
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
            const targetPageId = typeof msg.pageId === 'string' && msg.pageId.trim() ? sanitizeBoardPageId(msg.pageId) : '';
            if (targetPageId) {
              setStrokes((prev) => prev.filter((s) => sanitizeBoardPageId(s.pageId) !== targetPageId));
            } else {
              setStrokes([]);
            }
            setRedoStack([]);
            dirtyRef.current = true;
          } else if (t === 'board:pages' && Array.isArray(msg.pages)) {
            setPages(sanitizeBoardPages(msg.pages));
            if (typeof msg.activePageId === 'string' && msg.activePageId.trim()) {
              setActivePageId(sanitizeBoardPageId(msg.activePageId));
            }
            if (typeof msg.deletedPageId === 'string' && msg.deletedPageId.trim()) {
              const delId = sanitizeBoardPageId(msg.deletedPageId);
              setStrokes((prev) => prev.filter((s) => sanitizeBoardPageId(s.pageId) !== delId));
            }
            dirtyRef.current = true;
          } else if (t === 'board:page-select' && typeof msg.activePageId === 'string') {
            setActivePageId(sanitizeBoardPageId(msg.activePageId));
          } else if (t === 'board:laser' && typeof msg.uid === 'string') {
            const uid = msg.uid;
            if (msg.active === false) {
              setRemoteLasers((prev) => prev.filter((l) => l.uid !== uid));
            } else {
              const nextLaser: LaserPointerState = {
                uid,
                authorName: String(msg.authorName || 'Speaker').slice(0, 32),
                color: typeof msg.color === 'string' ? msg.color : '#FF5A5F',
                pageId: sanitizeBoardPageId(msg.pageId),
                x: Number(msg.x) || 0,
                y: Number(msg.y) || 0,
                updatedAtMs: Date.now(),
              };
              setRemoteLasers((prev) => [...prev.filter((l) => l.uid !== uid), nextLaser]);
            }
          } else if (t === 'note:patch') {
            remoteUpdateRef.current = true;
            setSharedNotes(String(msg.sharedNotes ?? ''));
            remoteUpdateRef.current = false;
            dirtyRef.current = true;
          } else if (t === 'studentWrite:update') {
            setStudentCanWrite(Boolean(msg.enabled));
            if (Array.isArray(msg.users)) {
              setPresence(msg.users as ClassroomPresenceUser[]);
            }
          } else if (t === 'writers:update') {
            setAllowedWriters(Array.isArray(msg.allowedWriters) ? msg.allowedWriters : []);
            if (Array.isArray(msg.users)) {
              setPresence(msg.users as ClassroomPresenceUser[]);
            }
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
          } else if (t === 'quiz:turn:update') {
            setLiveQuiz((msg.liveQuiz as ClassroomQuizState | null) ?? null);
            if (Array.isArray(msg.allowedSpeakers)) {
              setAllowedSpeakers(msg.allowedSpeakers as string[]);
            }
            if (Array.isArray(msg.users)) {
              setPresence(msg.users as ClassroomPresenceUser[]);
            }
          } else if (t === 'roleplay:update') {
            setLiveRoleplay((msg.liveRoleplay as ClassroomRoleplayState | null) ?? null);
            if (Array.isArray(msg.allowedSpeakers)) {
              setAllowedSpeakers(msg.allowedSpeakers as string[]);
            }
            if (Array.isArray(msg.users)) {
              setPresence(msg.users as ClassroomPresenceUser[]);
            }
          } else if (t === 'poll:update') {
            setActivePoll((msg.poll as ClassroomPoll | null) ?? null);
          } else if (t === 'timer:update') {
            setClassTimer((msg.timer as ClassroomTimer | null) ?? null);
            setTimerNowMs(Date.now());
          } else if (t === 'reaction:burst' && msg.reaction) {
            spawnFloatingReaction(msg.reaction as ClassroomReaction);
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
  }, [chamber.id, session.id, displayName, currentUid, isManager, isArabic, onExit, toast, setLocalMicMuted, spawnFloatingReaction]);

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

        const { default: AgoraRTC } = await import('agora-rtc-sdk-ng');
        if (cancelled) return;
        agoraModuleRef.current = AgoraRTC;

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
          micTrack = await agoraModuleRef.current!.createMicrophoneAudioTrack({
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
      const agora = agoraModuleRef.current;
      if (agora) {
        agora.onAutoplayFailed = undefined;
        agora.onAudioContextStateChanged = undefined;
      }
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
        boardSnapshotJson: serializeBoardSnapshot(st.strokes, st.pages),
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

  const activePageStrokes = useMemo(
    () => getBoardStrokesForPage(strokes, activePageId),
    [strokes, activePageId],
  );

  const handleCommitStroke = (stroke: BoardStroke) => {
    const withPage: BoardStroke = { ...stroke, pageId: stroke.pageId || activePageId };
    setStrokes((prev) => applyStrokeAdd(prev, withPage));
    setRedoStack([]);
    dirtyRef.current = true;
    sendWs({ type: 'stroke:add', stroke: withPage });
  };

  const handleReplaceStrokesWithText = (strokeIds: string[], textStroke: BoardStroke) => {
    const idSet = new Set(strokeIds);
    const removableIds = isManager
      ? strokeIds
      : strokes.filter((s) => idSet.has(s.id) && s.authorUid === currentUid).map((s) => s.id);
    const removableSet = new Set(removableIds);
    const withPage: BoardStroke = { ...textStroke, pageId: textStroke.pageId || activePageId };
    setStrokes((prev) => applyStrokeAdd(prev.filter((s) => !removableSet.has(s.id)), withPage));
    setRedoStack([]);
    dirtyRef.current = true;
    for (const id of removableIds) {
      sendWs({ type: 'stroke:undo', strokeId: id });
    }
    sendWs({ type: 'stroke:add', stroke: withPage });
  };

  const handleUndo = () => {
    const target = findUndoTargetStroke(activePageStrokes, currentUid, isManager);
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
    setStrokes((prev) => prev.filter((s) => sanitizeBoardPageId(s.pageId) !== activePageId));
    setRedoStack((prev) => prev.filter((s) => sanitizeBoardPageId(s.pageId) !== activePageId));
    dirtyRef.current = true;
    sendWs({ type: 'board:clear', pageId: activePageId });
  };

  const handleSelectPage = (pageId: string) => {
    const cleanId = sanitizeBoardPageId(pageId);
    setActivePageId(cleanId);
    if (isManager) {
      sendWs({ type: 'board:page-select', pageId: cleanId });
    }
  };

  const handleAddPage = () => {
    if (!isManager || pages.length >= MAX_BOARD_PAGES) return;
    const nextNum = pages.length + 1;
    const pageId = `page_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const nextPage: BoardPage = { id: pageId, label: `Slide ${nextNum}` };
    setPages((prev) => [...prev, nextPage]);
    setActivePageId(pageId);
    dirtyRef.current = true;
    sendWs({ type: 'board:page-add', pageId, label: nextPage.label });
  };

  const handleDeletePage = (pageId: string) => {
    if (!isManager || pages.length <= 1) return;
    const cleanId = sanitizeBoardPageId(pageId);
    const remaining = pages.filter((p) => p.id !== cleanId);
    if (remaining.length === pages.length) return;
    setPages(remaining);
    setStrokes((prev) => prev.filter((s) => sanitizeBoardPageId(s.pageId) !== cleanId));
    if (activePageId === cleanId) {
      setActivePageId(remaining[0].id);
    }
    dirtyRef.current = true;
    sendWs({ type: 'board:page-delete', pageId: cleanId });
  };

  const handleUpdatePageBackground = (pageId: string, backgroundImageUrl: string) => {
    if (!isManager) return;
    const cleanId = sanitizeBoardPageId(pageId);
    setPages((prev) =>
      prev.map((p) =>
        p.id === cleanId ? { ...p, backgroundImageUrl, lessonCard: undefined } : p,
      ),
    );
    dirtyRef.current = true;
    sendWs({ type: 'board:page-update', pageId: cleanId, backgroundImageUrl, lessonCard: null });
  };

  const handlePlaceLessonCard = (lesson: TutorLesson) => {
    if (!isManager) return;
    const card: BoardLessonCard = {
      title: lesson.title,
      subtitle: lesson.summary || undefined,
      body:
        lesson.bodyEn ||
        lesson.bodyAr ||
        (lesson.vocab.length > 0
          ? lesson.vocab.slice(0, 6).map((v) => `${v.term} — ${v.meaningAr}`).join('\n')
          : undefined),
    };
    setPages((prev) =>
      prev.map((p) =>
        p.id === activePageId ? { ...p, backgroundImageUrl: undefined, lessonCard: card } : p,
      ),
    );
    setLessonCardModalOpen(false);
    dirtyRef.current = true;
    sendWs({ type: 'board:page-update', pageId: activePageId, backgroundImageUrl: '', lessonCard: card });
    toast(isArabic ? 'تم وضع بطاقة الدرس على الشريحة!' : 'Lesson card placed on slide!', 'badge');
  };

  const handleClearPageBackground = (pageId: string) => {
    if (!isManager) return;
    const cleanId = sanitizeBoardPageId(pageId);
    setPages((prev) =>
      prev.map((p) =>
        p.id === cleanId ? { ...p, backgroundImageUrl: undefined, lessonCard: undefined } : p,
      ),
    );
    dirtyRef.current = true;
    sendWs({ type: 'board:page-update', pageId: cleanId, backgroundImageUrl: '', lessonCard: null });
  };

  const handleLaserMove = useCallback(
    (point: { x: number; y: number; color: string; pageId: string; active: boolean }) => {
      sendWs({ type: 'board:laser', ...point });
    },
    [sendWs],
  );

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

  const handleSendReaction = (emoji: string) => {
    const now = Date.now();
    if (now - lastReactionSentRef.current < 320) return;
    lastReactionSentRef.current = now;
    sendWs({ type: 'reaction:send', emoji });
  };

  const handleLaunchPoll = (questionRaw?: string, optionsRaw?: string[]) => {
    if (!isManager) return;
    const question = (questionRaw ?? pollQuestion).trim();
    const options = (optionsRaw ?? pollOptions).map((o) => o.trim()).filter(Boolean);
    if (question.length < 2 || options.length < 2) {
      toast(
        isArabic ? 'أدخل سؤالاً وخيارين على الأقل.' : 'Enter a question and at least 2 options.',
        'error',
      );
      return;
    }
    sendWs({ type: 'poll:create', question, options });
    setPollQuestion('');
    setPollOptions(['', '']);
    setPollModalOpen(false);
  };

  const handleStartTimer = (durationSec: number, label = '') => {
    if (!isManager) return;
    sendWs({ type: 'timer:start', durationSec, label: label.trim() });
    setTimerLabelDraft('');
    setTimerModalOpen(false);
  };

  const pollTally = useMemo(() => (activePoll ? computePollTally(activePoll) : null), [activePoll]);
  const myPollVote = activePoll?.votes?.[currentUid] || '';

  const handleEndSession = async () => {
    if (!isManager || ending) return;
    setEnding(true);
    try {
      const st = latestStateRef.current;
      await endLiveSessionRecord({
        chamberId: chamber.id,
        sessionId: session.id,
        sharedNotes: st.sharedNotes,
        boardSnapshotJson: serializeBoardSnapshot(st.strokes, st.pages),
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
    await attachSnapshotToLesson(chamber.id, lessonId, serializeBoardSnapshot(strokes, pages));
    setSaveModalOpen(false);
    toast(isArabic ? 'تم حفظ لقطة السبورة في الدرس!' : 'Board snapshot saved to lesson!', 'badge');
  };

  const raisedQueue = useMemo(() => buildRaisedHandQueue(presence), [presence]);
  const raisedCount = raisedQueue.length;
  const canUndo = Boolean(findUndoTargetStroke(activePageStrokes, currentUid, isManager));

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
    <LazyWhiteboardCanvas
      strokes={activePageStrokes}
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
      pages={pages}
      activePageId={activePageId}
      canManageSlides={isManager}
      onSelectPage={handleSelectPage}
      onAddPage={handleAddPage}
      onDeletePage={handleDeletePage}
      onUpdatePageBackground={handleUpdatePageBackground}
      onClearPageBackground={handleClearPageBackground}
      onOpenLessonCardPicker={() => setLessonCardModalOpen(true)}
      remoteLasers={remoteLasers}
      onLaserMove={handleLaserMove}
      onReplaceStrokesWithText={handleReplaceStrokesWithText}
      onNotify={toast}
    />
  );

  const peoplePane = (
    <ClassroomPeoplePane
      presence={presence}
      raisedQueue={raisedQueue}
      currentUid={currentUid}
      isManager={isManager}
      isArabic={isArabic}
      studentCanWrite={studentCanWrite}
      openMic={openMic}
      allowedWriters={allowedWriters}
      onToggleStudentWrite={(enabled) => {
        setStudentCanWrite(enabled);
        dirtyRef.current = true;
        sendWs({ type: 'studentWrite:toggle', enabled });
      }}
      onToggleOpenMic={(enabled) => {
        setOpenMic(enabled);
        dirtyRef.current = true;
        sendWs({ type: 'openMic:toggle', enabled });
      }}
      sendWs={sendWs}
    />
  );

  const chatPane = (
    <ClassroomChatPane
      chat={chat}
      chatDraft={chatDraft}
      isArabic={isArabic}
      onDraftChange={setChatDraft}
      onSend={handleSendChat}
    />
  );

  return (
    <div className="stack-md" dir={isArabic ? 'rtl' : 'ltr'} data-testid="live-classroom-stage">
      {/* Compact Sticky Classroom Audio Bar (<= 15% mobile height) */}
      <div
        className="card row-between tutor-stage-header"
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
        <div className="row" style={{ gap: 10, minWidth: 0, flex: '1 1 160px' }}>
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

        <div className="row" style={{ gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          {classTimer ? (
            <div
              className={`classroom-timer-chip ${!classTimer.paused && timerRemainingMs <= 10_000 ? 'is-urgent' : ''}`}
              data-testid="classroom-timer-chip"
            >
              <Timer size={14} />
              <span className="mono tabular-nums">{formatCountdownMmSs(timerRemainingMs)}</span>
              {classTimer.label ? <span className="hide-mobile xs" dir="auto">· {classTimer.label}</span> : null}
              {isManager ? (
                <>
                  <button
                    type="button"
                    className="btn-icon"
                    style={{ width: 22, height: 22, minHeight: 22, padding: 0 }}
                    aria-label={classTimer.paused ? copy.resumeTimer : copy.pauseTimer}
                    onClick={() => sendWs({ type: 'timer:pause' })}
                  >
                    {classTimer.paused ? <Play size={12} /> : <Pause size={12} />}
                  </button>
                  <button
                    type="button"
                    className="btn-icon"
                    style={{ width: 22, height: 22, minHeight: 22, padding: 0 }}
                    aria-label="+1m"
                    title="+1m"
                    onClick={() => sendWs({ type: 'timer:start', addSeconds: 60 })}
                  >
                    <Plus size={12} />
                  </button>
                  <button
                    type="button"
                    className="btn-icon"
                    style={{ width: 22, height: 22, minHeight: 22, padding: 0 }}
                    aria-label={copy.cancel}
                    onClick={() => sendWs({ type: 'timer:clear' })}
                  >
                    <X size={12} />
                  </button>
                </>
              ) : null}
            </div>
          ) : null}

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
              <button
                type="button"
                className="btn btn-outline"
                aria-label={copy.quickPoll}
                title={copy.quickPoll}
                data-testid="tutor-open-poll-btn"
                onClick={() => setPollModalOpen(true)}
              >
                <BarChart3 size={15} />
                <span className="hide-mobile">{copy.quickPoll}</span>
              </button>
              <button
                type="button"
                className="btn btn-outline"
                aria-label={copy.classTimer}
                title={copy.classTimer}
                data-testid="tutor-open-timer-btn"
                onClick={() => setTimerModalOpen(true)}
              >
                <Timer size={15} />
                <span className="hide-mobile">{copy.classTimer}</span>
              </button>
              <button type="button" className="btn btn-outline" aria-label={copy.saveSnapshotToLesson} title={copy.saveSnapshotToLesson} onClick={() => setSaveModalOpen(true)}>
                <Save size={15} />
                <span className="hide-mobile">{copy.saveSnapshotToLesson}</span>
              </button>
              <button
                type="button"
                className="btn btn-outline"
                aria-label={copy.startLiveRoleplay}
                title={copy.startLiveRoleplay}
                data-testid="tutor-open-roleplay-btn"
                onClick={() => setRoleplayPickerOpen(true)}
              >
                <Theater size={15} />
                <span className="hide-mobile">{copy.startLiveRoleplay}</span>
              </button>
              <button type="button" className="btn btn-outline" aria-label={copy.pushQuiz} title={copy.pushQuiz} onClick={() => setQuizPickerOpen(true)}>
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
              <span className="hide-mobile">{ending ? '...' : copy.endSession}</span>
            </button>
          ) : (
            <button type="button" className="btn btn-outline" onClick={onExit}>
              <PhoneOff size={15} />
              <span className="hide-mobile">{copy.leaveCall}</span>
            </button>
          )}
        </div>
      </div>

      {/* Compact Emoji Reactions Bar (Zero-cost ephemeral WebSocket burst) */}
      <div className="row-between" style={{ gap: 8, flexWrap: 'wrap', paddingInline: 2 }}>
        <div className="classroom-reaction-bar" role="group" aria-label={copy.reactions}>
          {ALLOWED_CLASSROOM_REACTIONS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              className="classroom-reaction-btn"
              aria-label={`${copy.reactions} ${emoji}`}
              onClick={() => handleSendReaction(emoji)}
            >
              {emoji}
            </button>
          ))}
        </div>
        <div className="row" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <button
            type="button"
            className={`tutor-cue-toggle ${cuesMuted ? 'is-muted' : ''}`}
            data-testid="tutor-cue-mute-toggle"
            aria-pressed={!cuesMuted}
            aria-label={cuesMuted ? copy.cuesOff : copy.cuesOn}
            title={cuesMuted ? copy.cuesOff : copy.cuesOn}
            onClick={handleToggleCuesMute}
          >
            {cuesMuted ? <BellOff size={14} /> : <Bell size={14} />}
            <span className="hide-mobile">{cuesMuted ? copy.cuesOff : copy.cuesOn}</span>
          </button>
          {isManager && !classTimer ? (
            <div className="row" style={{ gap: 4 }}>
              {[60, 120, 300].map((sec) => (
                <button
                  key={sec}
                  type="button"
                  className="btn btn-outline"
                  style={{ minHeight: 34, padding: '2px 9px', fontSize: 11 }}
                  onClick={() => handleStartTimer(sec)}
                >
                  <Timer size={12} />
                  <bdi dir="ltr" className="mono">{sec / 60}m</bdi>
                </button>
              ))}
            </div>
          ) : null}
        </div>
      </div>

      {activePoll && pollTally ? (
        <div
          className="card stack-xs"
          data-testid="classroom-live-poll"
          style={{ borderColor: 'var(--primary)', padding: '12px 14px' }}
        >
          <div className="row-between" style={{ gap: 8, flexWrap: 'wrap' }}>
            <div className="row" style={{ gap: 6, minWidth: 0 }}>
              <BarChart3 size={16} style={{ color: 'var(--primary)', flexShrink: 0 }} />
              <strong className="small" dir="auto">{activePoll.question}</strong>
            </div>
            <div className="row" style={{ gap: 6 }}>
              <span className="xs muted mono tabular-nums">
                {copy.votesLabel(pollTally.totalVotes)}
                {activePoll.closed ? ` · ${copy.pollClosed}` : ''}
              </span>
              {isManager && !activePoll.closed ? (
                <button
                  type="button"
                  className="btn btn-outline"
                  style={{ minHeight: 28, padding: '2px 8px', fontSize: 11 }}
                  onClick={() => sendWs({ type: 'poll:close' })}
                >
                  {copy.closePoll}
                </button>
              ) : null}
              {isManager ? (
                <button
                  type="button"
                  className="btn-icon"
                  style={{ width: 28, height: 28, minHeight: 28 }}
                  aria-label={copy.cancel}
                  onClick={() => sendWs({ type: 'poll:clear' })}
                >
                  <X size={14} />
                </button>
              ) : null}
            </div>
          </div>
          <div className="stack-xs" style={{ gap: 6 }}>
            {pollTally.rows.map((opt) => {
              const selected = myPollVote === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={activePoll.closed}
                  className={`classroom-poll-option ${selected ? 'is-selected' : ''}`}
                  onClick={() => sendWs({ type: 'poll:vote', pollId: activePoll.id, optionId: opt.id })}
                >
                  <span className="classroom-poll-option-fill" style={{ width: `${opt.pct}%` }} />
                  <span className="classroom-poll-option-content">
                    <span className="small strong" dir="auto">{opt.label}</span>
                    <span className="xs mono tabular-nums muted">
                      {opt.count} ({opt.pct}%)
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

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

      {liveRoleplay ? (
        <LiveRoleplayPanel
          state={liveRoleplay}
          presence={presence}
          currentUid={currentUid}
          isManager={isManager}
          isArabic={isArabic}
          sendWs={sendWs}
        />
      ) : null}

      {liveQuiz ? (
        <LiveQuizQueuePanel
          state={liveQuiz}
          quiz={quizzes.find((q) => q.id === liveQuiz.quizId) || null}
          presence={presence}
          currentUid={currentUid}
          isManager={isManager}
          isArabic={isArabic}
          sendWs={sendWs}
        />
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

      {saveModalOpen ? (
        <SaveBoardToLessonModal
          lessons={lessons}
          isArabic={isArabic}
          onSave={(lessonId) => void handleSaveBoardToLesson(lessonId)}
          onClose={() => setSaveModalOpen(false)}
        />
      ) : null}

      {lessonCardModalOpen ? (
        <LessonCardPickerModal
          lessons={lessons}
          isArabic={isArabic}
          onPick={handlePlaceLessonCard}
          onClose={() => setLessonCardModalOpen(false)}
        />
      ) : null}

      {quizPickerOpen ? (
        <QuizPickerModal
          quizzes={quizzes}
          raisedQueue={raisedQueue}
          presence={presence}
          isArabic={isArabic}
          onStartTurnQuiz={(q, studentsQueue) => {
            sendWs({
              type: 'quiz:turn:start',
              quizId: q.id,
              title: q.title,
              language: q.language,
              totalQuestions: q.questions.length,
              queue: studentsQueue,
            });
            setQuizPickerOpen(false);
            toast(
              isArabic ? `بدأ اختبار بالدور: ${q.title}` : `Started turn-based quiz: "${q.title}"`,
              'badge',
            );
          }}
          onPushQuiz={(q) => {
            sendWs({ type: 'quiz:push', quizId: q.id });
            setActiveQuizId(q.id);
            setQuizPickerOpen(false);
            toast(
              isArabic ? `تم إرسال ${q.title} للطلاب!` : `Pushed "${q.title}" live!`,
              'badge',
            );
          }}
          onClose={() => setQuizPickerOpen(false)}
        />
      ) : null}

      {roleplayPickerOpen ? (
        <RoleplayPickerModal
          roleplays={roleplays}
          isArabic={isArabic}
          onLaunch={(rp) => {
            sendWs({
              type: 'roleplay:start',
              roleplayId: rp.id,
              title: rp.title,
              goal: rp.goal,
              language: rp.language,
              roles: rp.roles,
              lines: rp.lines,
              plotTwists: rp.plotTwists,
              assignments: rp.assignedStudents || {},
            });
            setRoleplayPickerOpen(false);
            toast(
              isArabic ? `بدأ مشهد: ${rp.title}` : `Roleplay launched: "${rp.title}"`,
              'badge',
            );
          }}
          onClose={() => setRoleplayPickerOpen(false)}
        />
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

      {pollModalOpen ? (
        <QuickPollModal
          pollQuestion={pollQuestion}
          pollOptions={pollOptions}
          isArabic={isArabic}
          onQuestionChange={setPollQuestion}
          onOptionsChange={setPollOptions}
          onLaunch={handleLaunchPoll}
          onClose={() => setPollModalOpen(false)}
        />
      ) : null}

      {timerModalOpen ? (
        <ClassTimerModal
          labelDraft={timerLabelDraft}
          isArabic={isArabic}
          onLabelChange={setTimerLabelDraft}
          onStart={handleStartTimer}
          onClose={() => setTimerModalOpen(false)}
        />
      ) : null}

      {/* Floating Emoji Reactions Overlay */}
      {floatingReactions.length > 0
        ? createPortal(
            <div className="classroom-reaction-layer" aria-hidden="true">
              {floatingReactions.map((r) => (
                <div
                  key={r.id}
                  className="classroom-reaction-bubble"
                  style={{ left: `${r.leftPct}%` }}
                >
                  <span>{r.emoji}</span>
                  <span className="classroom-reaction-name">{r.senderName}</span>
                </div>
              ))}
            </div>,
            document.body,
          )
        : null}
    </div>
  );
};
