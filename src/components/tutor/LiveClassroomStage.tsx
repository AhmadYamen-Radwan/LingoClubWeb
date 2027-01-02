import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type {
  IAgoraRTC,
  IAgoraRTCClient,
  IAgoraRTCRemoteUser,
  IMicrophoneAudioTrack,
} from 'agora-rtc-sdk-ng';
import {
  AlertCircle,
  BarChart3,
  Bell,
  BellOff,
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Gamepad2,
  Hand,
  Headphones,
  Keyboard,
  ListMusic,
  Maximize2,
  MessageSquare,
  Minimize2,
  Mic,
  MicOff,
  Pause,
  PenTool,
  PhoneOff,
  Play,
  Plus,
  QrCode,
  Radio,
  RefreshCw,
  Save,
  Send,
  Signal,
  Smile,
  Theater,
  Timer,
  UserPlus,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  AudioDiagnosticsSnapshot,
  BoardLessonCard,
  BoardPage,
  BoardStroke,
  ClassroomChatEntry,
  ClassroomGameState,
  ClassroomPlaylistItem,
  ClassroomPoll,
  ClassroomPresenceUser,
  ClassroomQuizState,
  ClassroomReaction,
  ClassroomRoleplayState,
  ClassroomSnapshot,
  ClassroomTimer,
  LaserPointerState,
  LiveSessionRecapPayload,
  TutorChamber,
  TutorEnrollment,
  TutorGamePack,
  TutorLesson,
  TutorLiveSession,
  TutorMemberRole,
  TutorPlaylistPreset,
  TutorQuiz,
  TutorRoleplay,
  TutorStudentRecord,
} from '../../types/tutor';
import {
  ALLOWED_CLASSROOM_REACTIONS,
  DEFAULT_BOARD_PAGE_ID,
  MAX_BOARD_PAGES,
  SPEAKING_SAMPLE_INTERVAL_MS,
  applyStrokeAdd,
  applyStrokeRemove,
  buildRaisedHandQueue,
  clampPollMaxSelections,
  classifyAudioNetworkQuality,
  computePollTally,
  createDefaultBoardPages,
  evaluateSpeakingTransition,
  findUndoTargetStroke,
  formatCountdownMmSs,
  formatTutorChamberError,
  getBoardStrokesForPage,
  getPollVoterSelections,
  getRemainingTimerMs,
  isChamberManagerRole,
  isFatalClassroomWsErrorCode,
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
  quickReviewChamberJoinRequest,
  recordLiveSessionAttendance,
  saveChamberPlaylistPreset,
} from '../../services/tutorChamberService';
import { LazyWhiteboardCanvas } from './LazyWhiteboardCanvas';
import { ChamberQuizRunnerModal } from './ChamberQuizzesTab';
import { getQuestionMaxSelections, sanitizePlaylistItems } from '../../utils/classroomPlaylist';
import { buildPlaylistFromLesson, getGamesForLesson, getQuizzesForLesson } from '../../utils/lessonPlaylistLinks';
import { getAdjacentSpotlightItemId, resolveLiveStageShortcut } from '../../utils/afterClassHelpers';
import {
  computeWsReconnectDelayMs,
  getActiveSpeakers,
  getAgoraEncoderConfig,
  mergeAudioSpeakingDelta,
  shouldIncrementUnreadChat,
  shouldPublishMicTrack,
} from '../../utils/liveAudio';
import { ClassroomChatPane, ClassroomPeoplePane } from './ClassroomSidePanels';
import {
  ClassTimerModal,
  GamePickerModal,
  LessonCardPickerModal,
  QuickPollModal,
  QuizPickerModal,
  RoleplayPickerModal,
  SaveBoardToLessonModal,
} from './ClassroomModals';
import {
  isClassroomCuesMuted,
  playRaiseHandChime,
  playRevealChime,
  playRoleAssignedChime,
  playTimerDoneChime,
  playTurnChime,
  playTwistChime,
  setClassroomCuesMuted,
} from './classroomCues';
import { getTutorCopy } from './tutorCopy';

const LiveGamePanel = lazy(() =>
  import('./LiveGamePanel').then((m) => ({ default: m.LiveGamePanel })),
);
const LiveRoleplayPanel = lazy(() =>
  import('./LiveRoleplayPanel').then((m) => ({ default: m.LiveRoleplayPanel })),
);
const LiveQuizQueuePanel = lazy(() =>
  import('./LiveQuizQueuePanel').then((m) => ({ default: m.LiveQuizQueuePanel })),
);
const LivePlaylistPanel = lazy(() =>
  import('./LivePlaylistPanel').then((m) => ({ default: m.LivePlaylistPanel })),
);
const UnknownWordsPanel = lazy(() =>
  import('../UnknownWordsPanel').then((m) => ({ default: m.UnknownWordsPanel })),
);
const ChamberQrModal = lazy(() =>
  import('./ChamberQrModal').then((m) => ({ default: m.ChamberQrModal })),
);

type FloatingReactionItem = ClassroomReaction & { leftPct: number };

type AudioStatus = 'IDLE' | 'CONNECTING' | 'CONNECTED' | 'LISTEN_ONLY' | 'UNCONFIGURED' | 'ERROR';
type DesktopSurface = 'SPLIT' | 'NOTES' | 'BOARD';
type MobileTab = 'BOARD' | 'NOTES' | 'PEOPLE' | 'CHAT';

const PTT_STORAGE_KEY = 'lingoclub_tutor_ptt_v1';

function loadPttPreference(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    return window.localStorage.getItem(PTT_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export const LiveClassroomStage: React.FC<{
  chamber: TutorChamber;
  session: TutorLiveSession;
  currentUid: string;
  displayName: string;
  role: TutorMemberRole;
  isArabic: boolean;
  lessons: TutorLesson[];
  quizzes: TutorQuiz[];
  games?: TutorGamePack[];
  roleplays?: TutorRoleplay[];
  playlistPresets?: TutorPlaylistPreset[];
  roster?: TutorEnrollment[];
  studentRecords?: TutorStudentRecord[];
  initialRoleplay?: Pick<TutorRoleplay, 'id' | 'title' | 'goal' | 'language' | 'roles' | 'lines' | 'plotTwists' | 'assignedStudents'> | null;
  onInitialRoleplayLaunched?: () => void;
  initialGame?: TutorGamePack | null;
  onInitialGameLaunched?: () => void;
  initialPlaylistLesson?: TutorLesson | null;
  onInitialPlaylistLessonLoaded?: () => void;
  initialPlaylistItems?: ClassroomPlaylistItem[] | null;
  onInitialPlaylistItemsLoaded?: () => void;
  initialTool?: 'POLL' | 'QUIZ' | 'GAME' | null;
  onInitialToolHandled?: () => void;
  onSessionEndedRecap?: (recap: LiveSessionRecapPayload) => void;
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
  games = [],
  roleplays = [],
  playlistPresets = [],
  roster = [],
  studentRecords = [],
  initialRoleplay = null,
  onInitialRoleplayLaunched,
  initialGame = null,
  onInitialGameLaunched,
  initialPlaylistLesson = null,
  onInitialPlaylistLessonLoaded,
  initialPlaylistItems = null,
  onInitialPlaylistItemsLoaded,
  initialTool = null,
  onInitialToolHandled,
  onSessionEndedRecap,
  onExit,
  toast,
}) => {
  const copy = getTutorCopy(isArabic);
  const isManager = isChamberManagerRole(role);

  const [wsStatus, setWsStatus] = useState<'CONNECTING' | 'LIVE' | 'RECONNECTING' | 'ERROR'>('CONNECTING');
  const [wsError, setWsError] = useState('');
  const [wsRetryNonce, setWsRetryNonce] = useState(0);
  const [audioStatus, setAudioStatus] = useState<AudioStatus>('CONNECTING');
  const [audioMessage, setAudioMessage] = useState('');
  const [audioRetryNonce, setAudioRetryNonce] = useState(0);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [muted, setMuted] = useState(!isManager);
  const [isDesktopLayout, setIsDesktopLayout] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true;
    return window.matchMedia('(min-width: 900px)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(min-width: 900px)');
    const onChange = (e: MediaQueryListEvent) => setIsDesktopLayout(e.matches);
    setIsDesktopLayout(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  const [pttEnabled, setPttEnabled] = useState<boolean>(() => loadPttPreference());
  const [pttHolding, setPttHolding] = useState(false);
  const [diagOpen, setDiagOpen] = useState(false);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [audioDiag, setAudioDiag] = useState<AudioDiagnosticsSnapshot>({
    uplink: 0,
    downlink: 0,
    rttMs: 0,
    sendKbps: 0,
    recvKbps: 0,
    quality: 'UNKNOWN',
  });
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
  const [boardVisible, setBoardVisible] = useState<boolean>(Boolean(session.boardVisible));
  const [playlistItems, setPlaylistItems] = useState<ClassroomPlaylistItem[]>(() =>
    sanitizePlaylistItems(session.playlistItems || []),
  );
  const [spotlightItemId, setSpotlightItemId] = useState<string>(session.spotlightItemId || '');
  const [unknownWordsOpen, setUnknownWordsOpen] = useState(false);
  const [activeQuizId, setActiveQuizId] = useState(session.activeQuizId || '');
  const [liveQuiz, setLiveQuiz] = useState<ClassroomQuizState | null>(null);
  const [liveRoleplay, setLiveRoleplay] = useState<ClassroomRoleplayState | null>(null);
  const [liveGame, setLiveGame] = useState<ClassroomGameState | null>(null);
  const [roleplayPickerOpen, setRoleplayPickerOpen] = useState(false);
  const [gamePickerOpen, setGamePickerOpen] = useState(false);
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
  const [desktopSurface, setDesktopSurface] = useState<DesktopSurface>(
    session.boardVisible ? 'SPLIT' : 'NOTES',
  );
  const [mobileTab, setMobileTab] = useState<MobileTab>(
    session.boardVisible ? 'BOARD' : 'NOTES',
  );
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const [dockDrawer, setDockDrawer] = useState<'NONE' | 'CHAT' | 'PLAYLIST' | 'REACTIONS' | 'REQUESTS'>('NONE');
  const [handBouncePulse, setHandBouncePulse] = useState(false);
  const [handRaiseAlert, setHandRaiseAlert] = useState<{ uid: string; displayName: string; atMs: number } | null>(null);
  const prevRaisedUidsRef = useRef<Set<string> | null>(null);
  const [reviewingReqUid, setReviewingReqUid] = useState<string | null>(null);
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [lessonCardModalOpen, setLessonCardModalOpen] = useState(false);
  const [quizPickerOpen, setQuizPickerOpen] = useState(false);
  const [activeQuizModal, setActiveQuizModal] = useState<TutorQuiz | null>(null);
  const [focusMode, setFocusMode] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [ending, setEnding] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const agoraModuleRef = useRef<IAgoraRTC | null>(null);
  const agoraClientRef = useRef<IAgoraRTCClient | null>(null);
  const localTrackRef = useRef<IMicrophoneAudioTrack | null>(null);
  const localTrackPublishedRef = useRef(false);
  const micOpInFlightRef = useRef<Promise<boolean> | null>(null);
  const subscribingUidsRef = useRef<Set<string>>(new Set());
  const subscribedUidsRef = useRef<Set<string>>(new Set());
  const mutedRef = useRef(!isManager);
  const speakingRef = useRef(false);
  const lastVoiceAtRef = useRef(0);
  const audioStatusRef = useRef<AudioStatus>('CONNECTING');
  const canSpeakRef = useRef(isManager || Boolean(session.openMic));
  const presenceCountRef = useRef(1);
  const isDesktopLayoutRef = useRef(isDesktopLayout);
  const mobileTabRef = useRef<MobileTab>(mobileTab);
  const forceTokenRefreshRef = useRef(false);
  const displayNameRef = useRef(displayName);
  const isManagerRef = useRef(isManager);
  const isArabicRef = useRef(isArabic);
  const onExitRef = useRef(onExit);
  const onSessionEndedRecapRef = useRef(onSessionEndedRecap);
  const sessionTitleRef = useRef(session.title);
  const sessionStartedAtRef = useRef(session.startedAtMs);
  const toastRef = useRef(toast);
  const copyRef = useRef(copy);
  const lastReactionSentRef = useRef(0);
  const alertedTimerIdRef = useRef<string>('');
  const prevRpTurnRef = useRef<string>('');
  const prevRpMyRoleRef = useRef<string>('');
  const prevRpTwistRef = useRef<string>('');
  const prevQuizTurnRef = useRef<string>('');
  const prevQuizRevealedRef = useRef<boolean>(false);
  const prevGameStatusRef = useRef<string>('');
  const autoLaunchedRpIdRef = useRef<string>('');
  const autoLaunchedGameIdRef = useRef<string>('');
  const autoLoadedLessonIdRef = useRef<string>('');
  const autoLoadedItemsSigRef = useRef<string>('');
  const autoLaunchedToolRef = useRef<string>('');
  const remoteUpdateRef = useRef(false);
  const notesTimerRef = useRef<number | null>(null);
  const dirtyRef = useRef(false);
  const attendeesRef = useRef<Set<string>>(new Set([displayName, ...session.attendeeNames]));
  const attendeeUidsRef = useRef<Set<string>>(new Set([currentUid]));
  const networkQualityRef = useRef<{ uplink: number; downlink: number }>({ uplink: 0, downlink: 0 });
  const latestStateRef = useRef({
    sharedNotes,
    strokes,
    pages,
    boardVisible,
    playlistItems,
    spotlightItemId,
    studentCanWrite,
    openMic,
    activeQuizId,
  });

  useEffect(() => {
    latestStateRef.current = {
      sharedNotes,
      strokes,
      pages,
      boardVisible,
      playlistItems,
      spotlightItemId,
      studentCanWrite,
      openMic,
      activeQuizId,
    };
  }, [sharedNotes, strokes, pages, boardVisible, playlistItems, spotlightItemId, studentCanWrite, openMic, activeQuizId]);

  useEffect(() => {
    if (!boardVisible) {
      if (desktopSurface !== 'NOTES') setDesktopSurface('NOTES');
      if (mobileTab === 'BOARD') setMobileTab('NOTES');
    }
  }, [boardVisible, desktopSurface, mobileTab]);

  useEffect(() => {
    displayNameRef.current = displayName;
    isManagerRef.current = isManager;
    isArabicRef.current = isArabic;
    onExitRef.current = onExit;
    onSessionEndedRecapRef.current = onSessionEndedRecap;
    sessionTitleRef.current = session.title;
    sessionStartedAtRef.current = session.startedAtMs;
    toastRef.current = toast;
    copyRef.current = copy;
  }, [displayName, isManager, isArabic, onExit, onSessionEndedRecap, session.title, session.startedAtMs, toast, copy]);

  useEffect(() => {
    audioStatusRef.current = audioStatus;
  }, [audioStatus]);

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

  const reactionTimersRef = useRef<Set<number>>(new Set());

  useEffect(() => {
    const timers = reactionTimersRef.current;
    return () => {
      for (const id of timers) window.clearTimeout(id);
      timers.clear();
    };
  }, []);

  const spawnFloatingReaction = useCallback((reaction: ClassroomReaction) => {
    const item: FloatingReactionItem = {
      ...reaction,
      leftPct: 12 + Math.round(Math.random() * 72),
    };
    setFloatingReactions((prev) => [...prev.slice(-14), item]);
    const id = window.setTimeout(() => {
      reactionTimersRef.current.delete(id);
      setFloatingReactions((prev) => prev.filter((r) => r.id !== item.id));
    }, 2600);
    reactionTimersRef.current.add(id);
  }, []);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  const canWrite = isManager || studentCanWrite || allowedWriters.includes(currentUid);
  const canSpeak = isManager || openMic || allowedSpeakers.includes(currentUid);
  const myPresence = presence.find((p) => p.uid === currentUid);
  const myHandRaised = Boolean(myPresence?.handRaised);
  const activeSpeakersInfo = useMemo(() => getActiveSpeakers(presence, 3), [presence]);
  const pushedQuiz = useMemo(
    () => quizzes.find((q) => q.id === activeQuizId) || null,
    [activeQuizId, quizzes],
  );

  useEffect(() => {
    canSpeakRef.current = canSpeak;
  }, [canSpeak]);

  useEffect(() => {
    presenceCountRef.current = Math.max(1, presence.length);
  }, [presence.length]);

  useEffect(() => {
    isDesktopLayoutRef.current = isDesktopLayout;
    mobileTabRef.current = mobileTab;
    if (isDesktopLayout || mobileTab === 'CHAT') {
      setUnreadChatCount(0);
    }
  }, [isDesktopLayout, mobileTab]);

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

  // Subtle audio cues when live multiplayer game begins or ends
  useEffect(() => {
    const nextStatus = liveGame?.status || '';
    const prevStatus = prevGameStatusRef.current;
    if (nextStatus === 'ACTIVE' && prevStatus !== 'ACTIVE') {
      playTurnChime();
    } else if (nextStatus === 'ENDED' && prevStatus === 'ACTIVE') {
      playRevealChime();
    }
    prevGameStatusRef.current = nextStatus;
  }, [liveGame?.status]);

  // Auto-launch a game chosen from the Games tab once the live socket is open
  useEffect(() => {
    if (!isManager || !initialGame || wsStatus !== 'LIVE') return;
    if (autoLaunchedGameIdRef.current === initialGame.id) return;
    autoLaunchedGameIdRef.current = initialGame.id;
    const timer = window.setTimeout(() => {
      sendWs({
        type: 'game:start',
        gameId: initialGame.id,
        title: initialGame.title,
        gameKind: initialGame.gameKind,
        language: initialGame.language,
        pairs: initialGame.pairs,
        timeLimitSec: initialGame.timeLimitSec,
        startNow: false,
      });
      toast(
        isArabic ? `تم فتح صالة اللعبة: ${initialGame.title}` : `Opened live game lobby: "${initialGame.title}"`,
        'badge',
      );
      onInitialGameLaunched?.();
    }, 220);
    return () => window.clearTimeout(timer);
  }, [isManager, initialGame, wsStatus, sendWs, toast, isArabic, onInitialGameLaunched]);

  // Auto-load a lesson's generated interactive playlist once the live socket is open
  useEffect(() => {
    if (!isManager || !initialPlaylistLesson || wsStatus !== 'LIVE') return;
    if (autoLoadedLessonIdRef.current === initialPlaylistLesson.id) return;
    autoLoadedLessonIdRef.current = initialPlaylistLesson.id;
    const timer = window.setTimeout(() => {
      const linkedQ = getQuizzesForLesson(quizzes, initialPlaylistLesson.id);
      const linkedG = getGamesForLesson(games, initialPlaylistLesson.id);
      const generated = buildPlaylistFromLesson(initialPlaylistLesson, linkedQ, {
        authorUid: currentUid,
        startOrder: latestStateRef.current.playlistItems.length,
        revealImmediately: true,
        linkedGames: linkedG,
        isArabic,
      });
      generated.forEach((it) => {
        sendWs({ type: 'playlist:upsert', item: it });
      });
      if (generated[0]) {
        sendWs({ type: 'playlist:spotlight', itemId: generated[0].id });
      }
      toast(
        isArabic
          ? `تم تحميل ${generated.length} خطوات من درس "${initialPlaylistLesson.title}"`
          : `Loaded ${generated.length} interactive steps from "${initialPlaylistLesson.title}"`,
        'badge',
      );
      onInitialPlaylistLessonLoaded?.();
    }, 260);
    return () => window.clearTimeout(timer);
  }, [
    isManager,
    initialPlaylistLesson,
    wsStatus,
    quizzes,
    games,
    currentUid,
    playlistItems.length,
    isArabic,
    sendWs,
    toast,
    onInitialPlaylistLessonLoaded,
  ]);

  // Auto-append combined saved playlist items when launched from the Playlists tab into an active session
  useEffect(() => {
    if (!isManager || !initialPlaylistItems || initialPlaylistItems.length === 0 || wsStatus !== 'LIVE') return;
    const sig = initialPlaylistItems.map((it) => it.id).join('|');
    if (autoLoadedItemsSigRef.current === sig) return;
    autoLoadedItemsSigRef.current = sig;
    const timer = window.setTimeout(() => {
      const baseOrder = latestStateRef.current.playlistItems.length;
      const clean = sanitizePlaylistItems(initialPlaylistItems);
      clean.forEach((it, idx) => {
        sendWs({
          type: 'playlist:upsert',
          item: {
            ...it,
            order: baseOrder + idx,
          },
        });
      });
      toast(
        isArabic
          ? `تمت إضافة ${clean.length} عنصر إلى الجلسة الحالية.`
          : `Added ${clean.length} item${clean.length === 1 ? '' : 's'} to the active session.`,
        'badge',
      );
      onInitialPlaylistItemsLoaded?.();
    }, 260);
    return () => window.clearTimeout(timer);
  }, [isManager, initialPlaylistItems, wsStatus, sendWs, toast, isArabic, onInitialPlaylistItemsLoaded]);

  // Auto-open Poll, Quiz, or Game picker when launched from the chamber hero quick actions bar
  useEffect(() => {
    if (!initialTool) {
      autoLaunchedToolRef.current = '';
      return;
    }
    if (!isManager || wsStatus !== 'LIVE') return;
    if (autoLaunchedToolRef.current === initialTool) return;
    autoLaunchedToolRef.current = initialTool;
    const timer = window.setTimeout(() => {
      if (initialTool === 'POLL') {
        setPollModalOpen(true);
      } else if (initialTool === 'QUIZ') {
        setQuizPickerOpen(true);
      } else if (initialTool === 'GAME') {
        setGamePickerOpen(true);
      }
      onInitialToolHandled?.();
    }, 180);
    return () => window.clearTimeout(timer);
  }, [isManager, initialTool, wsStatus, onInitialToolHandled]);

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

  const unpublishLocalMic = useCallback(async () => {
    const client = agoraClientRef.current;
    const track = localTrackRef.current;
    if (track) {
      await track.setMuted(true).catch(() => {});
    }
    if (client && track && localTrackPublishedRef.current) {
      try {
        await client.unpublish([track]);
      } catch {
        // Ignore if client already left or track was already unpublished
      }
      localTrackPublishedRef.current = false;
    }
  }, []);

  const ensureLocalMicPublished = useCallback(async (): Promise<boolean> => {
    if (micOpInFlightRef.current) {
      return micOpInFlightRef.current;
    }
    const run = async (): Promise<boolean> => {
      const client = agoraClientRef.current;
      const AgoraRTC = agoraModuleRef.current;
      if (!client || !AgoraRTC) return false;
      let track = localTrackRef.current;
      if (!track) {
        try {
          track = await AgoraRTC.createMicrophoneAudioTrack({
            encoderConfig: getAgoraEncoderConfig(isManagerRef.current, presenceCountRef.current),
            AEC: true,
            ANS: true,
            AGC: true,
          });
        } catch {
          setAudioStatus('LISTEN_ONLY');
          setAudioMessage(
            isArabicRef.current
              ? 'لم يتم منح إذن الميكروفون — أنت الآن في وضع الاستماع.'
              : 'Mic permission unavailable — continuing in Listen-Only mode.',
          );
          return false;
        }
        localTrackRef.current = track;
      }
      await track.setMuted(false).catch(() => {});
      if (!localTrackPublishedRef.current) {
        try {
          await client.publish([track]);
          localTrackPublishedRef.current = true;
        } catch {
          return false;
        }
      }
      return true;
    };
    const promise = run().finally(() => {
      micOpInFlightRef.current = null;
    });
    micOpInFlightRef.current = promise;
    return promise;
  }, []);

  const setLocalMicMuted = useCallback(
    (nextMuted: boolean, emitWs = true) => {
      mutedRef.current = nextMuted;
      setMuted(nextMuted);

      if (nextMuted) {
        speakingRef.current = false;
        lastVoiceAtRef.current = 0;
        const track = localTrackRef.current;
        if (track) {
          void track.setMuted(true).catch(() => {});
        }
        // Unpublish non-manager tracks when muted so crowded rooms drop idle upstream streams
        if (!isManagerRef.current && shouldPublishMicTrack({
          canSpeak: canSpeakRef.current,
          muted: true,
          isPublished: localTrackPublishedRef.current,
        }) === 'UNPUBLISH') {
          void unpublishLocalMic();
        }
      } else if (audioStatusRef.current === 'CONNECTED' || audioStatusRef.current === 'LISTEN_ONLY') {
        void ensureLocalMicPublished().then((ok) => {
          if (!ok) {
            mutedRef.current = true;
            setMuted(true);
            if (emitWs) {
              const ws = wsRef.current;
              if (ws && ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ type: 'audio:state', muted: true, speaking: false }));
              }
            }
          }
        });
      }

      if (emitWs) {
        const ws = wsRef.current;
        if (ws && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'audio:state', muted: nextMuted, speaking: false }));
        }
      }
    },
    [ensureLocalMicPublished, unpublishLocalMic],
  );

  // Immediately revoke & unpublish a student's mic if speaking permission is removed mid-sentence
  useEffect(() => {
    if (isManager || canSpeak) return;
    if (!mutedRef.current || localTrackPublishedRef.current) {
      mutedRef.current = true;
      speakingRef.current = false;
      lastVoiceAtRef.current = 0;
      setMuted(true);
      void unpublishLocalMic();
      sendWs({ type: 'audio:state', muted: true, speaking: false });
    }
  }, [isManager, canSpeak, unpublishLocalMic, sendWs]);

  // WebSocket real-time relay for notes, whiteboard strokes, hands, presence, and chat
  useEffect(() => {
    let cancelled = false;
    let fatalError = false;
    let reconnectAttempt = 0;
    let authRetryUsed = false;
    let reconnectTimer: number | null = null;
    let heartbeatTimer: number | null = null;

    setWsStatus('CONNECTING');
    setWsError('');

    const connect = async () => {
      if (cancelled || fatalError) return;
      try {
        const forceRefresh = forceTokenRefreshRef.current;
        forceTokenRefreshRef.current = false;
        const idToken = await getCurrentIdToken(forceRefresh);
        if (cancelled || fatalError) return;
        const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const wsQuery = new URLSearchParams({ chamberId: chamber.id, sessionId: session.id }).toString();
        const ws = new WebSocket(`${proto}//${window.location.host}/ws/tutor?${wsQuery}`);
        wsRef.current = ws;

        ws.onopen = () => {
          if (cancelled || fatalError) return;
          setWsStatus('CONNECTING');
          ws.send(
            JSON.stringify({
              type: 'join',
              chamberId: chamber.id,
              sessionId: session.id,
              idToken,
              displayName: displayNameRef.current,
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
            reconnectAttempt = 0;
            authRetryUsed = false;
            setWsStatus('LIVE');
            setWsError('');
            const snap = msg.snapshot as ClassroomSnapshot | undefined;
            if (snap) {
              remoteUpdateRef.current = true;
              if (typeof snap.sharedNotes === 'string' && (snap.sharedNotes || !dirtyRef.current)) {
                setSharedNotes(snap.sharedNotes);
              }
              if (Array.isArray(snap.strokes)) {
                setStrokes(snap.strokes);
              }
              if (Array.isArray(snap.pages) && snap.pages.length > 0) {
                setPages(sanitizeBoardPages(snap.pages));
              } else if (Array.isArray(snap.pages)) {
                setPages(createDefaultBoardPages());
              }
              if (typeof snap.activePageId === 'string' && snap.activePageId.trim()) {
                setActivePageId(sanitizeBoardPageId(snap.activePageId));
              }
              setStudentCanWrite(Boolean(snap.studentCanWrite));
              setOpenMic(Boolean(snap.openMic));
              if (typeof snap.boardVisible === 'boolean') {
                setBoardVisible(snap.boardVisible);
              }
              if (Array.isArray(snap.playlistItems)) {
                const serverItems = sanitizePlaylistItems(snap.playlistItems);
                const localItems = latestStateRef.current.playlistItems;
                if (serverItems.length === 0 && localItems.length > 0 && isManagerRef.current) {
                  // Defense-in-depth: preserve preloaded/local items if server room started empty
                  localItems.forEach((it) => {
                    if (ws.readyState === WebSocket.OPEN) {
                      ws.send(JSON.stringify({ type: 'playlist:upsert', item: it }));
                    }
                  });
                } else {
                  setPlaylistItems(serverItems);
                }
              }
              if (typeof snap.spotlightItemId === 'string') {
                setSpotlightItemId(snap.spotlightItemId);
              }
              setActiveQuizId(String(snap.activeQuizId || ''));
              setLiveQuiz(snap.liveQuiz ?? null);
              setLiveRoleplay(snap.liveRoleplay ?? null);
              setLiveGame(snap.liveGame ?? null);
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
                if (u.uid) attendeeUidsRef.current.add(u.uid);
              }
            }
            if (audioStatusRef.current === 'CONNECTED') {
              ws.send(
                JSON.stringify({
                  type: 'audio:state',
                  muted: mutedRef.current,
                  speaking: !mutedRef.current && speakingRef.current,
                }),
              );
            }
          } else if (t === 'error') {
            const code = String(msg.code || '').toUpperCase();
            const message = String(msg.message || '');
            if (code === 'UNAUTHORIZED') {
              if (!authRetryUsed) {
                authRetryUsed = true;
                forceTokenRefreshRef.current = true;
                try {
                  ws.close();
                } catch {
                  // ignore
                }
                return;
              }
              fatalError = true;
              setWsStatus('ERROR');
              setWsError(
                formatTutorChamberError({ code, message }, isArabicRef.current, undefined, {
                  isManager: isManagerRef.current,
                }),
              );
              return;
            }
            if (isFatalClassroomWsErrorCode(code)) {
              fatalError = true;
              setWsStatus('ERROR');
              setWsError(
                formatTutorChamberError({ code, message }, isArabicRef.current, undefined, {
                  isManager: isManagerRef.current,
                }),
              );
              return;
            }
            toastRef.current(
              message ||
                formatTutorChamberError({ code, message }, isArabicRef.current, undefined, {
                  isManager: isManagerRef.current,
                }),
              'error',
            );
          } else if (t === 'pong') {
            return;
          } else if (t === 'audio:speaking' && typeof msg.uid === 'string') {
            const deltaUid = String(msg.uid);
            const deltaMuted = Boolean(msg.muted);
            const deltaSpeaking = !deltaMuted && Boolean(msg.speaking);
            setPresence((prev) =>
              mergeAudioSpeakingDelta(prev, {
                uid: deltaUid,
                muted: deltaMuted,
                speaking: deltaSpeaking,
              }),
            );
          } else if (t === 'presence:update') {
            if (Array.isArray(msg.users)) {
              const nextUsers = msg.users as ClassroomPresenceUser[];
              setPresence(nextUsers);
              for (const u of nextUsers) {
                attendeesRef.current.add(u.displayName);
                if (u.uid) attendeeUidsRef.current.add(u.uid);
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
          } else if (t === 'board:visibility') {
            const nextVisible = Boolean(msg.visible);
            setBoardVisible(nextVisible);
            if (nextVisible) {
              setDesktopSurface('SPLIT');
            }
            dirtyRef.current = true;
          } else if (t === 'playlist:update') {
            if (Array.isArray(msg.playlistItems)) {
              setPlaylistItems(sanitizePlaylistItems(msg.playlistItems));
            }
            if (typeof msg.spotlightItemId === 'string') {
              setSpotlightItemId(msg.spotlightItemId);
            }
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
          } else if (t === 'audio:mute-all' && !isManagerRef.current) {
            setLocalMicMuted(true, true);
            toastRef.current(
              isArabicRef.current ? 'كتم المعلم جميع المايكات.' : 'The tutor muted all microphones.',
              'info',
            );
          } else if (t === 'audio:force-mute' && msg.targetUid === currentUid) {
            setLocalMicMuted(true, true);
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
          } else if (t === 'game:update') {
            setLiveGame((msg.liveGame as ClassroomGameState | null) ?? null);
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
            if (
              shouldIncrementUnreadChat({
                senderUid: entry.senderUid,
                currentUid,
                isDesktopLayout: isDesktopLayoutRef.current,
                mobileTab: mobileTabRef.current,
              })
            ) {
              setUnreadChatCount((c) => Math.min(99, c + 1));
            }
          } else if (t === 'session:ended') {
            if (!isManagerRef.current && onSessionEndedRecapRef.current) {
              const st = latestStateRef.current;
              const endedAtMs = Date.now();
              onSessionEndedRecapRef.current({
                sessionId: session.id,
                title: sessionTitleRef.current,
                startedAtMs: sessionStartedAtRef.current || endedAtMs,
                endedAtMs,
                sharedNotes: st.sharedNotes,
                boardStrokeCount: st.strokes.length,
                attendeeNames: Array.from(attendeesRef.current),
                updatedStudentCount: 0,
                updatedStudentNames: [],
                isStudentView: true,
              });
            }
            toastRef.current(
              isArabicRef.current ? 'أنهى المعلم الجلسة المباشرة.' : 'The tutor ended the live session.',
              'info',
            );
            onExitRef.current();
          }
        };

        ws.onclose = (ev) => {
          if (cancelled || fatalError) return;
          if (ev.code === 4000) {
            // Replaced by a newer tab/connection for this same account
            setWsStatus('ERROR');
            setWsError(
              isArabicRef.current
                ? 'تم فتح هذه الجلسة في نافذة أخرى.'
                : 'This classroom session was opened in another tab.',
            );
            fatalError = true;
            return;
          }
          setWsStatus('RECONNECTING');
          const delay = computeWsReconnectDelayMs(reconnectAttempt, Math.random());
          reconnectAttempt += 1;
          reconnectTimer = window.setTimeout(() => void connect(), delay);
        };
      } catch {
        if (!cancelled && !fatalError) {
          setWsStatus('RECONNECTING');
          reconnectTimer = window.setTimeout(() => void connect(), 2000);
        }
      }
    };

    heartbeatTimer = window.setInterval(() => {
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'ping' }));
      }
    }, 25_000);

    const handleOnlineOrVisible = () => {
      if (cancelled || fatalError) return;
      if (document.visibilityState === 'hidden') return;
      const ws = wsRef.current;
      if (!ws || ws.readyState === WebSocket.CLOSED || ws.readyState === WebSocket.CLOSING) {
        if (reconnectTimer) {
          window.clearTimeout(reconnectTimer);
          reconnectTimer = null;
        }
        reconnectAttempt = 0;
        void connect();
      } else if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'sync:request' }));
      }
    };

    window.addEventListener('online', handleOnlineOrVisible);
    window.addEventListener('pageshow', handleOnlineOrVisible);
    document.addEventListener('visibilitychange', handleOnlineOrVisible);
    void connect();

    return () => {
      cancelled = true;
      window.removeEventListener('online', handleOnlineOrVisible);
      window.removeEventListener('pageshow', handleOnlineOrVisible);
      document.removeEventListener('visibilitychange', handleOnlineOrVisible);
      if (heartbeatTimer) window.clearInterval(heartbeatTimer);
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      try {
        wsRef.current?.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    };
  }, [chamber.id, session.id, currentUid, wsRetryNonce, setLocalMicMuted, spawnFloatingReaction]);

  // Agora RTC audio-only SFU (10,000 free min/month, no credit card required)
  useEffect(() => {
    let cancelled = false;
    let levelPollTimer: number | null = null;
    let statsPollTimer: number | null = null;
    const subscribingUids = subscribingUidsRef.current;
    const subscribedUids = subscribedUidsRef.current;

    const subscribeAndPlay = async (client: IAgoraRTCClient, user: IAgoraRTCRemoteUser, attempt = 0) => {
      if (cancelled) return;
      const uidKey = String(user.uid);
      if (subscribingUidsRef.current.has(uidKey) || subscribedUidsRef.current.has(uidKey)) {
        return;
      }
      subscribingUidsRef.current.add(uidKey);
      try {
        await client.subscribe(user, 'audio');
        if (cancelled) return;
        subscribedUidsRef.current.add(uidKey);
        user.audioTrack?.setVolume(100);
        try {
          user.audioTrack?.play();
        } catch {
          if (!cancelled) setAutoplayBlocked(true);
        }
      } catch {
        // Retry transient subscribe race briefly when many students join/publish at once
        if (!cancelled && attempt < 2 && client.remoteUsers.some((u) => String(u.uid) === uidKey && u.hasAudio)) {
          subscribingUidsRef.current.delete(uidKey);
          window.setTimeout(() => {
            const latest = client.remoteUsers.find((u) => String(u.uid) === uidKey);
            if (!cancelled && latest && latest.hasAudio) {
              void subscribeAndPlay(client, latest, attempt + 1);
            }
          }, 400 * (attempt + 1));
          return;
        }
      } finally {
        subscribingUidsRef.current.delete(uidKey);
      }
    };

    const connectAudio = async () => {
      setAudioStatus('CONNECTING');
      setAudioMessage('');
      setAutoplayBlocked(false);
      subscribingUidsRef.current.clear();
      subscribedUidsRef.current.clear();
      localTrackPublishedRef.current = false;
      try {
        // Fetch audio join token and load Agora SDK in parallel to minimize voice startup latency
        const [res, agoraModule] = await Promise.all([
          fetchAudioJoinToken({ chamberId: chamber.id, sessionId: session.id }),
          import('agora-rtc-sdk-ng'),
        ]);
        if (cancelled) return;
        if (!res.audioConfigured || !res.appId || !res.channelName) {
          if (res.code && res.code !== 'AUDIO_NOT_CONFIGURED') {
            setAudioStatus('ERROR');
            setAudioMessage(
              formatTutorChamberError(
                { code: res.code, message: res.error },
                isArabicRef.current,
                copyRef.current.audioSetupNote,
                { isManager: isManagerRef.current },
              ),
            );
          } else {
            setAudioStatus('UNCONFIGURED');
            setAudioMessage(res.error || copyRef.current.audioSetupNote);
          }
          return;
        }

        const AgoraRTC = agoraModule.default;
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

        client.on('user-unpublished', (user, mediaType) => {
          if (cancelled || mediaType !== 'audio') return;
          const uidKey = String(user.uid);
          subscribedUidsRef.current.delete(uidKey);
          subscribingUidsRef.current.delete(uidKey);
          try {
            user.audioTrack?.stop();
          } catch {
            // ignore
          }
        });

        client.on('user-left', (user) => {
          const uidKey = String(user.uid);
          subscribedUidsRef.current.delete(uidKey);
          subscribingUidsRef.current.delete(uidKey);
          try {
            user.audioTrack?.stop();
          } catch {
            // ignore
          }
        });

        const renewAudioToken = async () => {
          if (cancelled) return;
          try {
            const refreshed = await fetchAudioJoinToken({ chamberId: chamber.id, sessionId: session.id });
            if (!cancelled && refreshed.token) {
              await client.renewToken(refreshed.token);
            }
          } catch {
            // Token refresh failure will trigger reconnect if session expires
          }
        };

        client.on('token-privilege-will-expire', () => {
          void renewAudioToken();
        });
        client.on('token-privilege-did-expire', () => {
          void renewAudioToken();
        });

        client.on('connection-state-change', (curState, _prevState, reason) => {
          if (cancelled) return;
          if (curState === 'RECONNECTING') {
            setAudioStatus('CONNECTING');
          } else if (curState === 'CONNECTED') {
            setAudioStatus('CONNECTED');
            setAudioMessage('');
          } else if (curState === 'DISCONNECTED' && reason && reason !== 'LEAVE') {
            setAudioStatus('ERROR');
            setAudioMessage(
              isArabicRef.current
                ? `انقطع الاتصال الصوتي (${reason}).`
                : `Audio disconnected (${reason}).`,
            );
          }
        });

        client.on('network-quality', (nq) => {
          if (cancelled) return;
          networkQualityRef.current = {
            uplink: nq.uplinkNetworkQuality || 0,
            downlink: nq.downlinkNetworkQuality || 0,
          };
        });

        // Managers capture mic concurrently; students join as zero-upload listeners first
        // so 20+ muted students never flood Agora SFU with idle upstream audio tracks.
        const joinPromise = client.join(
          res.appId,
          res.channelName,
          res.token ?? null,
          res.uid || currentUid,
        );
        const shouldCaptureOnJoin = isManagerRef.current && !mutedRef.current;
        const micPromise = shouldCaptureOnJoin
          ? AgoraRTC.createMicrophoneAudioTrack({
              encoderConfig: getAgoraEncoderConfig(isManagerRef.current, presenceCountRef.current),
              AEC: true,
              ANS: true,
              AGC: true,
            }).catch(() => null)
          : Promise.resolve(null);

        const [, micTrack] = await Promise.all([joinPromise, micPromise]);
        if (cancelled) {
          if (micTrack) {
            micTrack.stop();
            micTrack.close();
          }
          await client.leave().catch(() => {});
          return;
        }

        // Catch up any speakers who were already publishing before join completed
        for (const remoteUser of client.remoteUsers) {
          if (remoteUser.hasAudio) {
            void subscribeAndPlay(client, remoteUser);
          }
        }

        if (micTrack) {
          localTrackRef.current = micTrack;
          await micTrack.setMuted(mutedRef.current).catch(() => {});
          if (!mutedRef.current) {
            await client.publish([micTrack]);
            localTrackPublishedRef.current = true;
          }
          if (cancelled) {
            micTrack.stop();
            micTrack.close();
            localTrackPublishedRef.current = false;
            await client.leave().catch(() => {});
            return;
          }
        } else if (shouldCaptureOnJoin) {
          // Graceful Listen-Only fallback when manager mic permission is denied or unavailable
          setAudioStatus('LISTEN_ONLY');
          setMuted(true);
          mutedRef.current = true;
          setAudioMessage(
            isArabicRef.current
              ? 'لم يتم منح إذن الميكروفون — أنت الآن في وضع الاستماع.'
              : 'Mic permission unavailable — joined in Listen-Only mode.',
          );
          sendWs({ type: 'audio:state', muted: true, speaking: false });
          return;
        }

        // Fast local volume polling (~160ms) only runs while local track is actually unmuted & published
        levelPollTimer = window.setInterval(() => {
          if (cancelled) return;
          const activeTrack = localTrackRef.current;
          if (!activeTrack || mutedRef.current || !localTrackPublishedRef.current) {
            if (speakingRef.current) {
              speakingRef.current = false;
              lastVoiceAtRef.current = 0;
              sendWs({ type: 'audio:state', muted: mutedRef.current, speaking: false });
            }
            return;
          }
          const level = activeTrack.getVolumeLevel();
          const next = evaluateSpeakingTransition({
            muted: mutedRef.current,
            level,
            wasSpeaking: speakingRef.current,
            lastVoiceAtMs: lastVoiceAtRef.current,
            nowMs: Date.now(),
          });
          lastVoiceAtRef.current = next.lastVoiceAtMs;
          if (next.changed) {
            speakingRef.current = next.speaking;
            sendWs({ type: 'audio:state', muted: mutedRef.current, speaking: next.speaking });
          }
        }, SPEAKING_SAMPLE_INTERVAL_MS);

        setAudioStatus('CONNECTED');
        setMuted(mutedRef.current);
        sendWs({ type: 'audio:state', muted: mutedRef.current, speaking: false });

        // Sample real Agora network stats every 2s for header audio diagnostics
        statsPollTimer = window.setInterval(() => {
          if (cancelled || agoraClientRef.current !== client) return;
          try {
            const stats = client.getRTCStats();
            const nq = networkQualityRef.current;
            const rttMs = Math.max(0, Math.round(Number(stats.RTT) || 0));
            const sendKbps = Math.max(0, Math.round((Number(stats.SendBitrate) || 0) / 1000));
            const recvKbps = Math.max(0, Math.round((Number(stats.RecvBitrate) || 0) / 1000));
            setAudioDiag({
              uplink: nq.uplink,
              downlink: nq.downlink,
              rttMs,
              sendKbps,
              recvKbps,
              quality: classifyAudioNetworkQuality(nq.uplink, nq.downlink, rttMs),
            });
          } catch {
            // ignore transient stats error before first media frame
          }
        }, 2000);
      } catch (err) {
        if (!cancelled) {
          setAudioStatus('ERROR');
          setAudioMessage(
            formatTutorChamberError(err, isArabicRef.current, copyRef.current.audioSetupNote, {
              isManager: isManagerRef.current,
            }),
          );
        }
      }
    };

    void connectAudio();

    return () => {
      cancelled = true;
      subscribingUids.clear();
      subscribedUids.clear();
      localTrackPublishedRef.current = false;
      if (levelPollTimer) window.clearInterval(levelPollTimer);
      if (statsPollTimer) window.clearInterval(statsPollTimer);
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
  }, [chamber.id, session.id, currentUid, audioRetryNonce, sendWs]);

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
        boardVisible: st.boardVisible,
        playlistItems: st.playlistItems,
        spotlightItemId: st.spotlightItemId,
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
    setLocalMicMuted(nextMuted, true);
  };

  const handleTogglePttMode = () => {
    const next = !pttEnabled;
    setPttEnabled(next);
    setPttHolding(false);
    try {
      window.localStorage?.setItem(PTT_STORAGE_KEY, next ? '1' : '0');
    } catch {
      // ignore storage errors
    }
    if (next && !mutedRef.current) {
      setLocalMicMuted(true, true);
    }
  };

  const beginPttHold = useCallback(() => {
    if (!pttEnabled || audioStatus !== 'CONNECTED') return;
    unlockRemoteAudio();
    if (!canSpeak) {
      toast(
        isArabic ? 'ارفع يدك أولاً ليسمح لك المعلم بالتحدث.' : 'Raise your hand first so the tutor can invite you to speak.',
        'info',
      );
      return;
    }
    setPttHolding(true);
    setLocalMicMuted(false, true);
  }, [pttEnabled, audioStatus, unlockRemoteAudio, canSpeak, isArabic, toast, setLocalMicMuted]);

  const endPttHold = useCallback(() => {
    setPttHolding(false);
    if (pttEnabled && !mutedRef.current) {
      setLocalMicMuted(true, true);
    }
  }, [pttEnabled, setLocalMicMuted]);

  useEffect(() => {
    if (!pttEnabled || audioStatus !== 'CONNECTED') return;
    const isTypingTarget = (el: EventTarget | null) => {
      if (!(el instanceof HTMLElement)) return false;
      const tag = el.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      if (isTypingTarget(e.target)) return;
      e.preventDefault();
      beginPttHold();
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      if (isTypingTarget(e.target)) return;
      e.preventDefault();
      endPttHold();
    };
    const onBlur = () => endPttHold();
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [pttEnabled, audioStatus, beginPttHold, endPttHold]);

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

  const handleLaunchPoll = (questionRaw?: string, optionsRaw?: string[], maxSelectionsRaw = 1) => {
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
    const maxSelections = clampPollMaxSelections(maxSelectionsRaw, options.length);
    sendWs({ type: 'poll:create', question, options, maxSelections });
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

  const handleMuteAllMics = useCallback(() => {
    if (!isManager) return;
    sendWs({ type: 'mute:all' });
    toast(isArabic ? 'تم كتم جميع المايكات.' : 'Muted all student microphones.', 'info');
  }, [isManager, sendWs, toast, isArabic]);

  const handleStepSpotlight = useCallback(
    (direction: 'PREV' | 'NEXT') => {
      if (!isManager || playlistItems.length === 0) return;
      const nextId = getAdjacentSpotlightItemId(playlistItems, spotlightItemId, direction);
      if (!nextId) return;
      setSpotlightItemId(nextId);
      dirtyRef.current = true;
      sendWs({ type: 'playlist:spotlight', itemId: nextId });
    },
    [isManager, playlistItems, spotlightItemId, sendWs],
  );

  // Fast single-key keyboard shortcuts for live teaching (guarded against inputs & open modals)
  useEffect(() => {
    const isTypingTarget = (el: EventTarget | null) => {
      if (!(el instanceof HTMLElement)) return false;
      const tag = el.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
    };
    const onKeyDown = (e: KeyboardEvent) => {
      const hasOpenModal = Boolean(document.querySelector('[role="dialog"][aria-modal="true"]'));
      const action = resolveLiveStageShortcut({
        key: e.key,
        altKey: e.altKey,
        ctrlKey: e.ctrlKey,
        metaKey: e.metaKey,
        isTyping: isTypingTarget(e.target),
        hasOpenModal: hasOpenModal && !shortcutsOpen,
        isManager,
        focusMode,
      });
      if (!action) return;
      if (action === 'OPEN_SHORTCUTS') {
        e.preventDefault();
        setShortcutsOpen((prev) => !prev);
        return;
      }
      if (shortcutsOpen) return;
      if (action === 'TOGGLE_MUTE') {
        e.preventDefault();
        handleToggleMute();
      } else if (action === 'TOGGLE_FOCUS') {
        e.preventDefault();
        setFocusMode((prev) => !prev);
      } else if (action === 'EXIT_FOCUS') {
        e.preventDefault();
        setFocusMode(false);
      } else if (action === 'TOGGLE_BOARD') {
        e.preventDefault();
        const next = !boardVisible;
        setBoardVisible(next);
        if (next) setDesktopSurface('SPLIT');
        dirtyRef.current = true;
        sendWs({ type: 'board:visibility', visible: next });
      } else if (action === 'OPEN_POLL') {
        e.preventDefault();
        setPollModalOpen(true);
      } else if (action === 'OPEN_TIMER') {
        e.preventDefault();
        setTimerModalOpen(true);
      } else if (action === 'OPEN_QUIZ') {
        e.preventDefault();
        setQuizPickerOpen(true);
      } else if (action === 'OPEN_ROLEPLAY') {
        e.preventDefault();
        setRoleplayPickerOpen(true);
      } else if (action === 'OPEN_GAME') {
        e.preventDefault();
        setGamePickerOpen(true);
      } else if (action === 'SPOTLIGHT_PREV') {
        e.preventDefault();
        handleStepSpotlight('PREV');
      } else if (action === 'SPOTLIGHT_NEXT') {
        e.preventDefault();
        handleStepSpotlight('NEXT');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const pollTally = useMemo(() => (activePoll ? computePollTally(activePoll) : null), [activePoll]);
  const myPollSelections = useMemo(
    () => (activePoll ? getPollVoterSelections(activePoll, currentUid) : []),
    [activePoll, currentUid],
  );
  const pollMaxSelections = activePoll
    ? clampPollMaxSelections(activePoll.maxSelections, activePoll.options.length)
    : 1;
  const pendingJoinRequests = useMemo(
    () => (isManager ? roster.filter((r) => r.status === 'PENDING') : []),
    [isManager, roster],
  );

  useEffect(() => {
    if (dockDrawer === 'NONE') return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDockDrawer('NONE');
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [dockDrawer]);

  const handleTogglePollOption = (optId: string) => {
    if (!activePoll || activePoll.closed) return;
    if (pollMaxSelections <= 1) {
      sendWs({ type: 'poll:vote', pollId: activePoll.id, optionId: optId, optionIds: [optId] });
      return;
    }
    const exists = myPollSelections.includes(optId);
    let next: string[];
    if (exists) {
      next = myPollSelections.filter((id) => id !== optId);
      if (next.length === 0) return;
    } else if (myPollSelections.length >= pollMaxSelections) {
      toast(
        isArabic
          ? `الحد الأقصى ${pollMaxSelections} اختيارات لهذا التصويت.`
          : `You can choose up to ${pollMaxSelections} options in this poll.`,
        'info',
      );
      return;
    } else {
      next = [...myPollSelections, optId];
    }
    sendWs({ type: 'poll:vote', pollId: activePoll.id, optionIds: next, optionId: next[0] });
  };

  const handleQuickReviewInStage = async (
    member: TutorEnrollment,
    nextStatus: 'APPROVED' | 'DECLINED',
  ) => {
    setReviewingReqUid(member.memberUid);
    try {
      await quickReviewChamberJoinRequest({ chamberId: chamber.id, member, nextStatus });
      toast(
        nextStatus === 'APPROVED'
          ? isArabic ? `تم قبول ${member.displayName}` : `Approved ${member.displayName}`
          : isArabic ? `تم رفض ${member.displayName}` : `Declined ${member.displayName}`,
        nextStatus === 'APPROVED' ? 'badge' : 'info',
      );
    } catch (err) {
      toast(formatTutorChamberError(err, isArabic, undefined, { isManager: true }), 'error');
    } finally {
      setReviewingReqUid((prev) => (prev === member.memberUid ? null : prev));
    }
  };

  const handleEndSession = async () => {
    if (!isManager || ending) return;
    setEnding(true);
    try {
      const st = latestStateRef.current;
      const endedAtMs = Date.now();
      const attendeeNames = Array.from(attendeesRef.current);
      await endLiveSessionRecord({
        chamberId: chamber.id,
        sessionId: session.id,
        sharedNotes: st.sharedNotes,
        boardSnapshotJson: serializeBoardSnapshot(st.strokes, st.pages),
        boardVisible: st.boardVisible,
        playlistItems: st.playlistItems,
        spotlightItemId: st.spotlightItemId,
        studentCanWrite: st.studentCanWrite,
        openMic: st.openMic,
        attendeeNames,
      });

      let updatedStudentCount = 0;
      let updatedStudentNames: string[] = [];
      try {
        const attendanceRes = await recordLiveSessionAttendance({
          chamberId: chamber.id,
          tutorUid: currentUid,
          roster,
          existingRecords: studentRecords,
          attendeeUids: attendeeUidsRef.current,
          sessionEndedAtMs: endedAtMs,
        });
        updatedStudentCount = attendanceRes.updatedCount;
        updatedStudentNames = attendanceRes.updatedNames;
      } catch {
        // Non-fatal: session recap and history save still complete cleanly
      }

      await endServerLiveSession(chamber.id, session.id);

      const recap: LiveSessionRecapPayload = {
        sessionId: session.id,
        title: session.title,
        startedAtMs: session.startedAtMs || endedAtMs,
        endedAtMs,
        attendeeNames,
        sharedNotes: st.sharedNotes,
        boardStrokeCount: st.strokes.length,
        updatedStudentCount,
        updatedStudentNames,
      };
      onSessionEndedRecap?.(recap);
      toast(
        updatedStudentCount > 0
          ? isArabic
            ? `تم حفظ الملخص وتحديث حضور ${updatedStudentCount} طالب!`
            : `Recap saved & attendance updated for ${updatedStudentCount} ${updatedStudentCount === 1 ? 'student' : 'students'}!`
          : isArabic
          ? 'تم حفظ ملخص الجلسة والملاحظات والسبورة!'
          : 'Session recap saved to History!',
        'badge',
      );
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

  // Play a warm chime and trigger a smooth bouncing alert whenever a student newly raises their hand
  useEffect(() => {
    const currentUids = new Set(raisedQueue.map((u) => u.uid));
    const prev = prevRaisedUidsRef.current;
    prevRaisedUidsRef.current = currentUids;
    if (!prev) return;

    const newlyRaised = raisedQueue.find((u) => !prev.has(u.uid));
    if (!newlyRaised) return;

    playRaiseHandChime();
    setHandBouncePulse(true);
    setHandRaiseAlert({
      uid: newlyRaised.uid,
      displayName: newlyRaised.displayName,
      atMs: Date.now(),
    });
    const pulseTimer = window.setTimeout(() => setHandBouncePulse(false), 2200);
    const alertTimer = window.setTimeout(() => {
      setHandRaiseAlert((cur) => (cur && cur.uid === newlyRaised.uid ? null : cur));
    }, 5200);
    return () => {
      window.clearTimeout(pulseTimer);
      window.clearTimeout(alertTimer);
    };
  }, [raisedQueue]);

  // Allow keyboard Escape to close any open quick-dock drawer or reactions tray
  useEffect(() => {
    if (dockDrawer === 'NONE') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDockDrawer('NONE');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dockDrawer]);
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
      fullscreenStudentsSlot={peoplePane}
      fullscreenStudentsCount={Math.max(1, presence.length)}
      fullscreenRaisedCount={raisedCount}
      studentNotesSlot={notesPane}
    />
  );

  const chatPane = (
    <ClassroomChatPane
      chat={chat}
      chatDraft={chatDraft}
      isArabic={isArabic}
      raisedQueue={raisedQueue}
      isManager={isManager}
      onAllowMic={(uid) => sendWs({ type: 'speaker:promote', targetUid: uid })}
      onDraftChange={setChatDraft}
      onSend={handleSendChat}
    />
  );

  return (
    <div
      className={`stack-md tutor-stage-has-dock${focusMode ? ' tutor-stage-focus' : ''}`}
      dir={isArabic ? 'rtl' : 'ltr'}
      data-testid="live-classroom-stage"
      data-focus-mode={focusMode ? 'true' : 'false'}
    >
      {/* Two-Tier Sticky Classroom Header */}
      <div className="card tutor-stage-header">
        {/* Tier 1: Identity, Timer & Exit */}
        <div className="tutor-stage-topbar">
          <div className="tutor-stage-identity">
            <span className="tutor-stage-icon-emblem" aria-hidden="true">
              <Radio size={18} />
            </span>
            <div className="stack-xs" style={{ gap: 1, minWidth: 0 }}>
              <strong
                className="small"
                style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
                dir="auto"
              >
                {session.title}
              </strong>
              <span className="xs muted">
                {wsStatus === 'LIVE'
                  ? copy.liveNow
                  : wsStatus === 'ERROR'
                  ? isArabic ? 'خطأ في المزامنة' : 'Sync error'
                  : wsStatus === 'CONNECTING'
                  ? isArabic ? 'جارٍ الاتصال...' : 'Connecting...'
                  : isArabic ? 'جارٍ إعادة الاتصال...' : 'Reconnecting...'}
                {' · '}
                <span className="mono tabular-nums">{Math.max(1, presence.length)}</span>
                {raisedCount > 0 ? ` · ${raisedCount} ✋` : ''}
                {audioStatus === 'LISTEN_ONLY' ? ` · ${copy.listenOnly}` : ''}
              </span>
            </div>
          </div>

          <div className="tutor-stage-topbar-end">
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
                      className="classroom-timer-btn"
                      aria-label={classTimer.paused ? copy.resumeTimer : copy.pauseTimer}
                      onClick={() => sendWs({ type: 'timer:pause' })}
                    >
                      {classTimer.paused ? <Play size={13} /> : <Pause size={13} />}
                    </button>
                    <button
                      type="button"
                      className="classroom-timer-btn"
                      aria-label="+1m"
                      title="+1m"
                      onClick={() => sendWs({ type: 'timer:start', addSeconds: 60 })}
                    >
                      <Plus size={13} />
                    </button>
                    <button
                      type="button"
                      className="classroom-timer-btn"
                      aria-label={copy.cancel}
                      onClick={() => sendWs({ type: 'timer:clear' })}
                    >
                      <X size={13} />
                    </button>
                  </>
                ) : null}
              </div>
            ) : null}

            {autoplayBlocked ? (
              <button
                type="button"
                className="btn btn-primary"
                style={{ minHeight: 38 }}
                onClick={unlockRemoteAudio}
              >
                <Volume2 size={15} />
                <span>{copy.enableSound}</span>
              </button>
            ) : null}

            {isManager ? (
              <button
                type="button"
                className="btn btn-outline"
                style={{ minHeight: 38, color: 'var(--secondary)', borderColor: 'var(--secondary)' }}
                disabled={ending}
                onClick={() => void handleEndSession()}
              >
                <PhoneOff size={15} />
                <span className="hide-mobile">{ending ? '...' : copy.endSession}</span>
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-outline"
                style={{ minHeight: 38 }}
                onClick={onExit}
              >
                <PhoneOff size={15} />
                <span className="hide-mobile">{copy.leaveCall}</span>
              </button>
            )}
          </div>
        </div>

        {/* Tier 2: Audio Controls (Start) & Class Tools (End) */}
        <div className="tutor-stage-toolbar">
          <div className="tutor-stage-tool-group">
            {audioStatus === 'CONNECTED' ? (
              <>
                {pttEnabled ? (
                  <button
                    type="button"
                    data-testid="live-ptt-hold-btn"
                    className={pttHolding ? 'btn btn-primary' : 'btn btn-outline'}
                    aria-pressed={pttHolding}
                    onPointerDown={(e) => {
                      e.preventDefault();
                      beginPttHold();
                    }}
                    onPointerUp={endPttHold}
                    onPointerLeave={endPttHold}
                    onPointerCancel={endPttHold}
                  >
                    {pttHolding ? <Mic size={15} /> : <MicOff size={15} />}
                    <span>
                      {pttHolding
                        ? isArabic ? 'جارٍ التحدث...' : 'Speaking...'
                        : isArabic ? 'اضغط للتحدث' : 'Hold to Talk'}
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    className={muted ? 'btn btn-outline' : 'btn btn-primary'}
                    onClick={handleToggleMute}
                    aria-pressed={!muted}
                  >
                    {muted ? <MicOff size={15} /> : <Mic size={15} />}
                    <span>{muted ? copy.unmute : copy.mute}</span>
                  </button>
                )}

                <button
                  type="button"
                  data-testid="live-ptt-toggle-btn"
                  className={pttEnabled ? 'btn btn-soft' : 'btn btn-outline'}
                  style={{ padding: '0 10px', fontSize: 11, fontWeight: 800 }}
                  aria-pressed={pttEnabled}
                  title={isArabic ? 'تبديل وضع اضغط للتحدث (مسافة)' : 'Toggle Push-to-Talk (Space)'}
                  onClick={handleTogglePttMode}
                >
                  PTT
                </button>

                <button
                  type="button"
                  data-testid="live-audio-diag-btn"
                  className="btn btn-outline"
                  style={{ padding: '0 10px', gap: 5, fontSize: 11, fontWeight: 700 }}
                  aria-expanded={diagOpen}
                  title={isArabic ? 'تشخيص جودة الصوت' : 'Audio quality diagnostics'}
                  onClick={() => setDiagOpen((o) => !o)}
                >
                  <span
                    aria-hidden="true"
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: 999,
                      background:
                        audioDiag.quality === 'GOOD'
                          ? '#10B981'
                          : audioDiag.quality === 'FAIR'
                          ? '#F59E0B'
                          : audioDiag.quality === 'POOR'
                          ? '#EF4444'
                          : 'var(--muted)',
                    }}
                  />
                  <Signal size={13} />
                  <span className="mono tabular-nums" dir="ltr">
                    {audioDiag.rttMs > 0 ? `${audioDiag.rttMs}ms` : '--'}
                  </span>
                </button>
              </>
            ) : (
              <span className="row xs muted" style={{ gap: 5, paddingInline: 6 }}>
                <Headphones size={14} />
                <span>{audioStatus === 'CONNECTING' ? '...' : copy.listenOnly}</span>
              </span>
            )}
          </div>

          <div className="tutor-stage-tool-group">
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
                  aria-label={copy.muteAll}
                  title={copy.muteAll}
                  data-testid="tutor-stage-mute-all-btn"
                  onClick={handleMuteAllMics}
                >
                  <VolumeX size={15} />
                  <span className="hide-mobile">{copy.muteAll}</span>
                </button>
                <button
                  type="button"
                  className={openMic ? 'btn btn-primary' : 'btn btn-outline'}
                  aria-pressed={openMic}
                  aria-label={copy.openMicMode}
                  title={copy.openMicMode}
                  data-testid="tutor-stage-open-mic-btn"
                  onClick={() => {
                    const next = !openMic;
                    setOpenMic(next);
                    dirtyRef.current = true;
                    sendWs({ type: 'openMic:toggle', enabled: next });
                  }}
                >
                  <Mic size={15} />
                  <span className="hide-mobile">{openMic ? (isArabic ? 'مايك مفتوح' : 'Open Mic') : (isArabic ? 'برفع اليد' : 'Hands Only')}</span>
                </button>
                <button
                  type="button"
                  className={studentCanWrite ? 'btn btn-primary' : 'btn btn-outline'}
                  aria-pressed={studentCanWrite}
                  aria-label={copy.allowStudentsWrite}
                  title={copy.allowStudentsWrite}
                  data-testid="tutor-stage-write-toggle-btn"
                  onClick={() => {
                    const next = !studentCanWrite;
                    setStudentCanWrite(next);
                    dirtyRef.current = true;
                    sendWs({ type: 'studentWrite:toggle', enabled: next });
                  }}
                >
                  <PenTool size={15} />
                  <span className="hide-mobile">{studentCanWrite ? (isArabic ? 'الكتابة مفعّلة' : 'Write On') : (isArabic ? 'الكتابة مقفلة' : 'Write Off')}</span>
                </button>
                {playlistItems.length > 1 ? (
                  <div className="row" style={{ gap: 2, flexShrink: 0 }} role="group" aria-label={isArabic ? 'التنقل في قائمة الدرس' : 'Step playlist spotlight'}>
                    <button
                      type="button"
                      className="btn btn-outline"
                      style={{ paddingInline: 8 }}
                      aria-label={isArabic ? 'العنصر السابق' : 'Previous playlist item'}
                      title={isArabic ? 'العنصر السابق (Alt+←)' : 'Previous item (Alt+←)'}
                      data-testid="tutor-spotlight-prev-btn"
                      onClick={() => handleStepSpotlight('PREV')}
                    >
                      {isArabic ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline"
                      style={{ paddingInline: 8 }}
                      aria-label={isArabic ? 'العنصر التالي' : 'Next playlist item'}
                      title={isArabic ? 'العنصر التالي (Alt+→)' : 'Next item (Alt+→)'}
                      data-testid="tutor-spotlight-next-btn"
                      onClick={() => handleStepSpotlight('NEXT')}
                    >
                      {isArabic ? <ChevronLeft size={15} /> : <ChevronRight size={15} />}
                    </button>
                  </div>
                ) : null}
                <button
                  type="button"
                  className="btn btn-outline"
                  aria-label={copy.quickPoll}
                  title={`${copy.quickPoll} (P)`}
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
                <button
                  type="button"
                  className={boardVisible ? 'btn btn-primary' : 'btn btn-outline'}
                  aria-pressed={boardVisible}
                  aria-label={boardVisible ? (isArabic ? 'إخفاء السبورة' : 'Hide Whiteboard') : (isArabic ? 'إظهار السبورة' : 'Show Whiteboard')}
                  title={boardVisible ? (isArabic ? 'إخفاء السبورة' : 'Hide Whiteboard') : (isArabic ? 'إظهار السبورة' : 'Show Whiteboard')}
                  data-testid="tutor-toggle-board-btn"
                  onClick={() => {
                    const next = !boardVisible;
                    setBoardVisible(next);
                    if (next) setDesktopSurface('SPLIT');
                    dirtyRef.current = true;
                    sendWs({ type: 'board:visibility', visible: next });
                  }}
                >
                  {boardVisible ? <EyeOff size={15} /> : <Eye size={15} />}
                  <span className="hide-mobile">
                    {boardVisible
                      ? (isArabic ? 'إخفاء السبورة' : 'Hide Board')
                      : (isArabic ? 'إظهار السبورة' : 'Show Board')}
                  </span>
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
                <button
                  type="button"
                  className="btn btn-outline"
                  aria-label={copy.liveGame}
                  title={copy.liveGame}
                  data-testid="tutor-open-game-btn"
                  onClick={() => setGamePickerOpen(true)}
                >
                  <Gamepad2 size={15} />
                  <span className="hide-mobile">{copy.tabs.games}</span>
                </button>
                <button type="button" className="btn btn-outline" aria-label={copy.pushQuiz} title={`${copy.pushQuiz} (Q)`} onClick={() => setQuizPickerOpen(true)}>
                  <Send size={15} />
                  <span className="hide-mobile">{copy.pushQuiz}</span>
                </button>
                <button
                  type="button"
                  className="btn btn-outline"
                  aria-label={copy.showQrCode}
                  title={copy.showQrCode}
                  data-testid="tutor-stage-qr-btn"
                  onClick={() => setQrModalOpen(true)}
                >
                  <QrCode size={15} />
                  <span className="hide-mobile">{copy.showQrCode}</span>
                </button>
              </>
            )}
            <button
              type="button"
              className={focusMode ? 'btn btn-primary' : 'btn btn-outline'}
              aria-pressed={focusMode}
              aria-label={focusMode ? (isArabic ? 'إنهاء وضع التركيز' : 'Exit Focus Mode') : (isArabic ? 'وضع التركيز' : 'Focus Mode')}
              title={focusMode ? (isArabic ? 'إنهاء وضع التركيز (F / Esc)' : 'Exit Focus Mode (F / Esc)') : (isArabic ? 'وضع التركيز (F)' : 'Focus Mode (F)')}
              data-testid="stage-focus-mode-btn"
              onClick={() => setFocusMode((prev) => !prev)}
            >
              {focusMode ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
              <span className="hide-mobile">{focusMode ? (isArabic ? 'عرض كامل' : 'Focused') : (isArabic ? 'تركيز' : 'Focus')}</span>
            </button>
            <button
              type="button"
              className="btn btn-outline hide-mobile"
              style={{ paddingInline: 8 }}
              aria-label={isArabic ? 'اختصارات لوحة المفاتيح' : 'Keyboard shortcuts'}
              title={isArabic ? 'اختصارات لوحة المفاتيح (?)' : 'Keyboard shortcuts (?)'}
              data-testid="stage-shortcuts-btn"
              onClick={() => setShortcutsOpen(true)}
            >
              <Keyboard size={15} />
            </button>
          </div>
        </div>

        {/* Live Active Speakers Strip */}
        {activeSpeakersInfo.visible.length > 0 ? (
          <div className="lc-speaker-strip" aria-live="polite" data-testid="live-speakers-strip">
            <span className="xs muted strong">
              {isArabic ? 'يتحدث الآن:' : 'Speaking:'}
            </span>
            {activeSpeakersInfo.visible.map((sp) => (
              <span key={sp.uid} className="lc-speaker-chip" dir="auto">
                <span className="lc-eq-bars" aria-hidden="true">
                  <span />
                  <span />
                  <span />
                </span>
                <span>{sp.displayName}</span>
              </span>
            ))}
            {activeSpeakersInfo.overflowCount > 0 ? (
              <span className="xs muted mono tabular-nums" dir="ltr">
                +{activeSpeakersInfo.overflowCount}
              </span>
            ) : null}
          </div>
        ) : null}

        {/* Audio diagnostics popover anchored to header card so horizontal scroll never clips it */}
        {diagOpen && audioStatus === 'CONNECTED' ? (
          <div
            className="card stack-xs"
            data-testid="live-audio-diag-popover"
            dir={isArabic ? 'rtl' : 'ltr'}
            style={{
              position: 'absolute',
              top: 'calc(100% + 6px)',
              insetInlineStart: 12,
              zIndex: 60,
              minWidth: 236,
              padding: '12px 14px',
              boxShadow: '0 10px 28px rgba(0,0,0,0.2)',
            }}
          >
            <div className="row-between" style={{ gap: 8 }}>
              <strong className="xs">{isArabic ? 'جودة الصوت المباشر' : 'Audio Diagnostics'}</strong>
              <button
                type="button"
                className="btn-icon"
                style={{ width: 32, height: 32, minHeight: 32, padding: 0 }}
                aria-label={isArabic ? 'إغلاق' : 'Close'}
                onClick={() => setDiagOpen(false)}
              >
                <X size={14} />
              </button>
            </div>
            <div className="row-between xs">
              <span className="muted">{isArabic ? 'الحالة' : 'Quality'}</span>
              <strong>{audioDiag.quality}</strong>
            </div>
            <div className="row-between xs">
              <span className="muted">{isArabic ? 'الاستجابة (RTT)' : 'RTT'}</span>
              <span className="mono tabular-nums" dir="ltr">{audioDiag.rttMs} ms</span>
            </div>
            <div className="row-between xs">
              <span className="muted">{isArabic ? 'الرفع / التنزيل' : 'Up / Down'}</span>
              <span className="mono tabular-nums" dir="ltr">
                {audioDiag.uplink || '-'} / {audioDiag.downlink || '-'}
              </span>
            </div>
            <div className="row-between xs">
              <span className="muted">{isArabic ? 'معدل البث' : 'Send / Recv'}</span>
              <span className="mono tabular-nums" dir="ltr">
                {audioDiag.sendKbps} / {audioDiag.recvKbps} kbps
              </span>
            </div>
            <div className="row-between xs">
              <span className="muted">{isArabic ? 'وضع المايك' : 'Mic Mode'}</span>
              <span>
                {pttEnabled
                  ? isArabic ? 'اضغط للتحدث' : 'Push-to-Talk'
                  : isArabic ? 'تبديل' : 'Toggle'}
              </span>
            </div>
            <button
              type="button"
              className="btn btn-outline"
              style={{ minHeight: 34, marginTop: 4, fontSize: 12 }}
              onClick={() => {
                setDiagOpen(false);
                setAudioRetryNonce((n) => n + 1);
              }}
            >
              <RefreshCw size={13} />
              <span>{isArabic ? 'إعادة توصيل الصوت' : 'Reconnect Audio'}</span>
            </button>
          </div>
        ) : null}
      </div>

      {wsStatus === 'ERROR' || audioStatus === 'ERROR' ? (
        <div
          className="card stack-xs"
          role="alert"
          data-testid="classroom-sync-error-banner"
          style={{ padding: '10px 14px', borderColor: 'var(--secondary)', gap: 8 }}
        >
          {wsStatus === 'ERROR' ? (
            <div className="row-between" style={{ gap: 10, flexWrap: 'wrap' }}>
              <div className="row" style={{ gap: 8, minWidth: 0, flex: '1 1 220px' }}>
                <AlertCircle size={15} style={{ color: 'var(--secondary)', flexShrink: 0 }} />
                <span className="xs" style={{ color: 'var(--secondary)' }}>
                  {wsError || (isArabic ? 'تعذّرت مزامنة الغرفة المباشرة.' : 'Could not sync the live classroom.')}
                </span>
              </div>
              <button
                type="button"
                className="btn btn-outline"
                style={{ minHeight: 32, padding: '2px 10px', fontSize: 12 }}
                onClick={() => setWsRetryNonce((n) => n + 1)}
              >
                <RefreshCw size={13} />
                <span>{isArabic ? 'إعادة الاتصال' : 'Retry sync'}</span>
              </button>
            </div>
          ) : null}
          {audioStatus === 'ERROR' ? (
            <div className="row-between" style={{ gap: 10, flexWrap: 'wrap' }}>
              <div className="row" style={{ gap: 8, minWidth: 0, flex: '1 1 220px' }}>
                <Headphones size={15} style={{ color: 'var(--secondary)', flexShrink: 0 }} />
                <span className="xs" style={{ color: 'var(--secondary)' }}>
                  {audioMessage || (isArabic ? 'تعذّر تشغيل الصوت المباشر.' : 'Could not connect live audio.')}
                </span>
              </div>
              <button
                type="button"
                className="btn btn-outline"
                style={{ minHeight: 32, padding: '2px 10px', fontSize: 12 }}
                onClick={() => setAudioRetryNonce((n) => n + 1)}
              >
                <RefreshCw size={13} />
                <span>{isArabic ? 'إعادة تشغيل الصوت' : 'Retry audio'}</span>
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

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
            <div className="row" style={{ gap: 6, minWidth: 0, flexWrap: 'wrap' }}>
              <BarChart3 size={16} style={{ color: 'var(--primary)', flexShrink: 0 }} />
              <strong className="small" dir="auto">{activePoll.question}</strong>
              {pollMaxSelections > 1 ? (
                <span className="badge-pill xs" data-testid="poll-multi-badge">
                  {isArabic
                    ? `اختر حتى ${pollMaxSelections} (${myPollSelections.length}/${pollMaxSelections})`
                    : `Pick up to ${pollMaxSelections} (${myPollSelections.length}/${pollMaxSelections})`}
                </span>
              ) : null}
            </div>
            <div className="row" style={{ gap: 6 }}>
              <span className="xs muted mono tabular-nums">
                {pollMaxSelections > 1
                  ? isArabic ? `${pollTally.totalVoters} مشارك` : `${pollTally.totalVoters} voters`
                  : copy.votesLabel(pollTally.totalVotes)}
                {activePoll.closed ? ` · ${copy.pollClosed}` : ''}
              </span>
              {isManager && !activePoll.closed ? (
                <button
                  type="button"
                  className="btn btn-outline"
                  style={{ minHeight: 32, padding: '2px 10px', fontSize: 12 }}
                  onClick={() => sendWs({ type: 'poll:close' })}
                >
                  {copy.closePoll}
                </button>
              ) : null}
              {isManager ? (
                <button
                  type="button"
                  className="btn-icon"
                  style={{ width: 36, height: 36, minHeight: 36, padding: 0 }}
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
              const selected = myPollSelections.includes(opt.id);
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={activePoll.closed}
                  aria-pressed={selected}
                  className={`classroom-poll-option ${selected ? 'is-selected' : ''}`}
                  data-testid={`poll-option-${opt.id}`}
                  onClick={() => handleTogglePollOption(opt.id)}
                >
                  <span className="classroom-poll-option-fill" style={{ width: `${opt.pct}%` }} />
                  <span className="classroom-poll-option-content">
                    <span className="small strong" dir="auto">
                      {pollMaxSelections > 1 ? (selected ? '☑ ' : '☐ ') : ''}{opt.label}
                    </span>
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
        <Suspense
          fallback={
            <div className="card tutor-chunk-skeleton" style={{ minHeight: 120, padding: 18 }} role="status">
              <span className="small muted">...</span>
            </div>
          }
        >
          <LiveRoleplayPanel
            state={liveRoleplay}
            presence={presence}
            currentUid={currentUid}
            isManager={isManager}
            isArabic={isArabic}
            sendWs={sendWs}
          />
        </Suspense>
      ) : null}

      {liveGame ? (
        <Suspense
          fallback={
            <div className="card tutor-chunk-skeleton" style={{ minHeight: 140, padding: 20 }} role="status">
              <span className="small muted">...</span>
            </div>
          }
        >
          <LiveGamePanel
            chamberId={chamber.id}
            state={liveGame}
            currentUid={currentUid}
            displayName={displayName}
            isManager={isManager}
            isArabic={isArabic}
            sendWs={sendWs}
            toast={toast}
          />
        </Suspense>
      ) : null}

      {liveQuiz ? (
        <Suspense
          fallback={
            <div className="card tutor-chunk-skeleton" style={{ minHeight: 120, padding: 18 }} role="status">
              <span className="small muted">...</span>
            </div>
          }
        >
          <LiveQuizQueuePanel
            state={liveQuiz}
            quiz={quizzes.find((q) => q.id === liveQuiz.quizId) || null}
            presence={presence}
            currentUid={currentUid}
            isManager={isManager}
            isArabic={isArabic}
            sendWs={sendWs}
          />
        </Suspense>
      ) : null}

      <Suspense
        fallback={
          <div className="card tutor-chunk-skeleton" style={{ minHeight: 96, padding: 16 }} role="status">
            <span className="small muted">...</span>
          </div>
        }
      >
        <LivePlaylistPanel
          sessionTitle={session.title}
          items={playlistItems}
          spotlightItemId={spotlightItemId}
          presence={presence}
          allowedSpeakers={allowedSpeakers}
          openMic={openMic}
          currentUid={currentUid}
          isManager={isManager}
          isArabic={isArabic}
          lessons={lessons}
          quizzes={quizzes}
          roleplays={roleplays}
          games={games}
          presets={playlistPresets}
          onSaveAsPreset={
            isManager
              ? async (title, linkedLessonId, itemsToSave) => {
                  await saveChamberPlaylistPreset({
                    chamberId: chamber.id,
                    authorUid: currentUid,
                    title,
                    linkedLessonId: linkedLessonId || undefined,
                    items: itemsToSave,
                  });
                }
              : undefined
          }
          myHandRaised={myHandRaised}
          onToggleHand={() => sendWs({ type: 'hand:toggle', raised: !myHandRaised })}
          onOpenUnknownWords={() => setUnknownWordsOpen(true)}
          onLaunchQuiz={(q) => {
            if (isManager) {
              const firstQ = q.questions[0];
              sendWs({
                type: 'quiz:turn:start',
                quizId: q.id,
                title: q.title,
                language: q.language,
                totalQuestions: q.questions.length,
                currentMaxSelections: firstQ ? getQuestionMaxSelections(firstQ) : 1,
                queue: raisedQueue.map((u) => ({ uid: u.uid, displayName: u.displayName })),
              });
            } else {
              setActiveQuizModal(q);
            }
          }}
          onLaunchRoleplay={(rp) => {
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
          }}
          onLaunchGame={(gm) => {
            sendWs({
              type: 'game:start',
              gameId: gm.id,
              title: gm.title,
              gameKind: gm.gameKind,
              language: gm.language,
              pairs: gm.pairs,
              timeLimitSec: gm.timeLimitSec,
              startNow: false,
            });
          }}
          sendWs={sendWs}
          onNotify={toast}
        />
      </Suspense>

      {!liveRoleplay && (!liveGame || liveGame.status !== 'ACTIVE') ? (
        <>
          {isDesktopLayout ? (
            /* Desktop Two-Zone Studio Grid (>= 900px) */
            <div className="tutor-stage-desktop">
              <div className="card stack-sm" style={{ minWidth: 0 }}>
                <div className="row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
                  <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                    {boardVisible ? (
                      (['SPLIT', 'BOARD', 'NOTES'] as DesktopSurface[]).map((mode) => (
                        <button
                          key={mode}
                          type="button"
                          className={desktopSurface === mode ? 'btn btn-primary' : 'btn btn-outline'}
                          style={{ minHeight: 36, padding: '4px 12px', fontSize: 13 }}
                          onClick={() => setDesktopSurface(mode)}
                        >
                          {mode === 'SPLIT' ? copy.splitView : mode === 'BOARD' ? copy.boardView : copy.notesView}
                        </button>
                      ))
                    ) : (
                      <span className="xs muted">
                        {isArabic
                          ? 'السبورة مخفية حالياً — جلسة صوتية وملاحظات مباشرة.'
                          : 'Whiteboard hidden by tutor — audio-first session notes active.'}
                      </span>
                    )}
                  </div>
                  {boardVisible ? (
                    <span className="xs muted row" style={{ gap: 4 }}>
                      <PenTool size={13} />
                      <span>{strokes.length} {isArabic ? 'خطوط' : 'strokes'}</span>
                    </span>
                  ) : null}
                </div>

                {!boardVisible ? (
                  notesPane
                ) : desktopSurface === 'SPLIT' ? (
                  <div className="tutor-stage-split-inner">
                    {boardPane}
                    {notesPane}
                  </div>
                ) : desktopSurface === 'BOARD' ? (
                  boardPane
                ) : (
                  notesPane
                )}
              </div>

              {!focusMode ? (
                <aside className="card stack-md tutor-stage-aside">
                  {peoplePane}
                  <hr style={{ border: 'none', borderTop: '1px solid var(--outline-soft)', margin: 0 }} />
                  {chatPane}
                </aside>
              ) : null}
            </div>
          ) : (
            /* Mobile Tabbed View (< 900px) */
            <div className="tutor-stage-mobile stack-sm">
              <div className="row wb-scroll-rail" style={{ gap: 6, overflowX: 'auto' }}>
                {([
                  ...(boardVisible ? [{ id: 'BOARD' as MobileTab, label: copy.boardView, badge: 0, badgeKind: '' }] : []),
                  { id: 'NOTES' as MobileTab, label: copy.notesView, badge: 0, badgeKind: '' },
                  {
                    id: 'PEOPLE' as MobileTab,
                    label: `${copy.peopleView} (${Math.max(1, presence.length)})`,
                    badge: raisedCount,
                    badgeKind: 'hand',
                  },
                  {
                    id: 'CHAT' as MobileTab,
                    label: copy.chatView,
                    badge: unreadChatCount,
                    badgeKind: 'chat',
                  },
                ]).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    className={mobileTab === tab.id ? 'btn btn-primary' : 'btn btn-outline'}
                    style={{ flex: '1 0 auto', minHeight: 40, fontSize: 13, whiteSpace: 'nowrap', gap: 6 }}
                    onClick={() => {
                      setMobileTab(tab.id);
                      if (tab.id === 'CHAT') setUnreadChatCount(0);
                    }}
                  >
                    <span>{tab.label}</span>
                    {tab.badge > 0 ? (
                      <span
                        className={`lc-tab-badge ${tab.badgeKind === 'hand' ? 'is-hand' : 'is-chat'}`}
                        aria-label={
                          tab.badgeKind === 'hand'
                            ? `${tab.badge} raised`
                            : `${tab.badge} unread`
                        }
                      >
                        <bdi dir="ltr" className="mono tabular-nums">{tab.badge}</bdi>
                      </span>
                    ) : null}
                  </button>
                ))}
              </div>

              <div className="card" style={{ padding: 14 }}>
                {boardVisible && mobileTab === 'BOARD' ? boardPane : mobileTab === 'PEOPLE' ? peoplePane : mobileTab === 'CHAT' ? chatPane : notesPane}
              </div>
            </div>
          )}
        </>
      ) : null}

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
            const firstQ = q.questions[0];
            sendWs({
              type: 'quiz:turn:start',
              quizId: q.id,
              title: q.title,
              language: q.language,
              totalQuestions: q.questions.length,
              currentMaxSelections: firstQ ? getQuestionMaxSelections(firstQ) : 1,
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

      {gamePickerOpen ? (
        <GamePickerModal
          chamberId={chamber.id}
          languageMode={chamber.languageMode}
          lessons={lessons}
          games={games}
          isArabic={isArabic}
          onLaunch={(gm, startNow) => {
            sendWs({
              type: 'game:start',
              gameId: gm.id,
              title: gm.title,
              gameKind: gm.gameKind,
              language: gm.language,
              pairs: gm.pairs,
              timeLimitSec: gm.timeLimitSec,
              startNow,
            });
            setGamePickerOpen(false);
            toast(
              startNow
                ? isArabic ? `بدأت اللعبة الجماعية: ${gm.title}` : `Live game started: "${gm.title}"`
                : isArabic ? `تم فتح صالة اللعبة: ${gm.title}` : `Opened live game lobby: "${gm.title}"`,
              'badge',
            );
          }}
          onClose={() => setGamePickerOpen(false)}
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

      {unknownWordsOpen
        ? createPortal(
            <div
              className="modal-root"
              role="dialog"
              aria-modal="true"
              aria-label={isArabic ? 'قائمة الكلمات غير المعروفة' : 'Unknown Words List'}
              dir={isArabic ? 'rtl' : 'ltr'}
              data-testid="classroom-unknown-words-modal"
            >
              <div className="modal-card tutor-modal-card stack-md" style={{ maxWidth: 640 }}>
                <Suspense
                  fallback={
                    <div style={{ padding: 24, textAlign: 'center' }} role="status">
                      <span className="small muted">...</span>
                    </div>
                  }
                >
                  <UnknownWordsPanel
                    uid={currentUid}
                    isArabic={isArabic}
                    compact
                    onClose={() => setUnknownWordsOpen(false)}
                  />
                </Suspense>
              </div>
            </div>,
            document.body,
          )
        : null}

      {shortcutsOpen
        ? createPortal(
            <div
              className="modal-root"
              role="dialog"
              aria-modal="true"
              aria-labelledby="stage-shortcuts-title"
              dir={isArabic ? 'rtl' : 'ltr'}
              data-testid="stage-shortcuts-modal"
              onClick={(e) => {
                if (e.target === e.currentTarget) setShortcutsOpen(false);
              }}
            >
              <div className="modal-card tutor-modal-card stack-md" style={{ maxWidth: 420 }}>
                <div className="row-between" style={{ gap: 8 }}>
                  <div className="row" style={{ gap: 8, alignItems: 'center' }}>
                    <Keyboard size={18} style={{ color: 'var(--primary)' }} />
                    <h2 id="stage-shortcuts-title" className="card-title" style={{ margin: 0 }}>
                      {isArabic ? 'اختصارات الغرفة المباشرة' : 'Live Stage Shortcuts'}
                    </h2>
                  </div>
                  <button
                    type="button"
                    className="btn-icon"
                    aria-label={isArabic ? 'إغلاق' : 'Close'}
                    onClick={() => setShortcutsOpen(false)}
                  >
                    <X size={16} />
                  </button>
                </div>
                <div className="stack-xs" style={{ gap: 8 }}>
                  {[
                    { key: 'M', label: isArabic ? 'كتم / تشغيل المايك' : 'Mute / unmute mic' },
                    { key: 'F', label: isArabic ? 'تبديل وضع التركيز' : 'Toggle focus mode' },
                    { key: '?', label: isArabic ? 'فتح هذه القائمة' : 'Show / hide shortcuts' },
                    ...(isManager
                      ? [
                          { key: 'B', label: isArabic ? 'إظهار / إخفاء السبورة' : 'Show / hide whiteboard' },
                          { key: 'P', label: isArabic ? 'فتح التصويت السريع' : 'Open quick poll' },
                          { key: 'T', label: isArabic ? 'فتح المؤقت' : 'Open class timer' },
                          { key: 'Q', label: isArabic ? 'إرسال اختبار مباشر' : 'Open quiz picker' },
                          { key: 'R', label: isArabic ? 'بدء تمثيل الأدوار' : 'Open roleplay picker' },
                          { key: 'G', label: isArabic ? 'بدء لعبة جماعية' : 'Open live game picker' },
                          { key: 'Alt+←/→', label: isArabic ? 'التنقل في عناصر الدرس' : 'Step playlist spotlight' },
                        ]
                      : []),
                  ].map((row) => (
                    <div key={row.key} className="row-between" style={{ gap: 12 }}>
                      <span className="small">{row.label}</span>
                      <kbd className="tutor-stage-kbd mono" dir="ltr">{row.key}</kbd>
                    </div>
                  ))}
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}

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

      {qrModalOpen && isManager ? (
        <Suspense fallback={null}>
          <ChamberQrModal
            chamberTitle={chamber.title}
            joinCode={chamber.joinCode}
            liveSessionTitle={session.title}
            isArabic={isArabic}
            toast={toast}
            onClose={() => setQrModalOpen(false)}
          />
        </Suspense>
      ) : null}

      {/* Pinned Quick-Access Dock (always reachable on mobile & laptop without scrolling) */}
      {typeof document !== 'undefined'
        ? createPortal(
            <>
              {dockDrawer !== 'NONE' && dockDrawer !== 'REACTIONS' ? (
                <div
                  className="lc-dock-backdrop"
                  dir={isArabic ? 'rtl' : 'ltr'}
                  data-testid={`dock-drawer-${dockDrawer.toLowerCase()}`}
                  onClick={(e) => {
                    if (e.target === e.currentTarget) setDockDrawer('NONE');
                  }}
                >
                  <div
                    className="lc-dock-drawer card stack-sm"
                    role="dialog"
                    aria-modal="true"
                    aria-label={
                      dockDrawer === 'CHAT'
                        ? isArabic ? 'الدردشة' : 'Chat'
                        : dockDrawer === 'PLAYLIST'
                          ? isArabic ? 'قائمة الدرس المباشرة' : 'Live Lesson Playlist'
                          : isArabic
                            ? 'طلبات الانضمام'
                            : 'Join Requests'
                    }
                  >
                    <div className="row-between" style={{ gap: 8 }}>
                      <strong className="card-title" style={{ margin: 0 }}>
                        {dockDrawer === 'CHAT'
                          ? isArabic ? 'الدردشة' : 'Chat'
                          : dockDrawer === 'PLAYLIST'
                            ? isArabic ? 'قائمة الدرس المباشرة' : 'Live Lesson Playlist'
                            : isArabic
                              ? `طلبات الانضمام (${pendingJoinRequests.length})`
                              : `Join Requests (${pendingJoinRequests.length})`}
                      </strong>
                      <button
                        type="button"
                        className="btn-icon"
                        style={{ minWidth: 44, minHeight: 44 }}
                        aria-label={isArabic ? 'إغلاق' : 'Close'}
                        onClick={() => setDockDrawer('NONE')}
                      >
                        <X size={18} />
                      </button>
                    </div>
                    <div className="lc-dock-drawer-body">
                      {dockDrawer === 'CHAT' ? chatPane : null}
                      {dockDrawer === 'PLAYLIST' ? (
                        <Suspense
                          fallback={
                            <div className="card tutor-chunk-skeleton" style={{ minHeight: 80, padding: 16 }}>
                              <span className="small muted">...</span>
                            </div>
                          }
                        >
                          <LivePlaylistPanel
                            sessionTitle={session.title}
                            items={playlistItems}
                            spotlightItemId={spotlightItemId}
                            presence={presence}
                            allowedSpeakers={allowedSpeakers}
                            openMic={openMic}
                            currentUid={currentUid}
                            isManager={isManager}
                            isArabic={isArabic}
                            lessons={lessons}
                            quizzes={quizzes}
                            roleplays={roleplays}
                            games={games}
                            presets={playlistPresets}
                            myHandRaised={myHandRaised}
                            onToggleHand={() => sendWs({ type: 'hand:toggle', raised: !myHandRaised })}
                            onOpenUnknownWords={() => {
                              setDockDrawer('NONE');
                              setUnknownWordsOpen(true);
                            }}
                            onLaunchQuiz={(q) => {
                              if (isManager) {
                                const firstQ = q.questions[0];
                                sendWs({
                                  type: 'quiz:turn:start',
                                  quizId: q.id,
                                  title: q.title,
                                  language: q.language,
                                  totalQuestions: q.questions.length,
                                  currentMaxSelections: firstQ ? getQuestionMaxSelections(firstQ) : 1,
                                  queue: raisedQueue.map((u) => ({ uid: u.uid, displayName: u.displayName })),
                                });
                              } else {
                                setActiveQuizModal(q);
                              }
                              setDockDrawer('NONE');
                            }}
                            onLaunchRoleplay={(rp) => {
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
                              setDockDrawer('NONE');
                            }}
                            onLaunchGame={(gm) => {
                              sendWs({
                                type: 'game:start',
                                gameId: gm.id,
                                title: gm.title,
                                gameKind: gm.gameKind,
                                language: gm.language,
                                pairs: gm.pairs,
                                timeLimitSec: gm.timeLimitSec,
                                startNow: false,
                              });
                              setDockDrawer('NONE');
                            }}
                            sendWs={sendWs}
                            onNotify={toast}
                          />
                        </Suspense>
                      ) : null}
                      {dockDrawer === 'REQUESTS' ? (
                        pendingJoinRequests.length === 0 ? (
                          <p className="small muted" style={{ margin: 0, textAlign: 'center', padding: 16 }}>
                            {isArabic ? 'لا توجد طلبات انضمام معلقة حالياً.' : 'No pending join requests right now.'}
                          </p>
                        ) : (
                          <div className="stack-xs">
                            {pendingJoinRequests.map((req) => {
                              const busy = reviewingReqUid === req.memberUid;
                              return (
                                <div
                                  key={req.memberUid}
                                  className="surface-soft row-between"
                                  style={{ padding: '10px 12px', gap: 10, borderRadius: 12, flexWrap: 'wrap' }}
                                >
                                  <div className="stack-xs" style={{ gap: 2, minWidth: 0, flex: '1 1 150px' }}>
                                    <strong className="small" dir="auto">{req.displayName}</strong>
                                    {req.note ? <span className="xs muted" dir="auto">{req.note}</span> : null}
                                  </div>
                                  <div className="row" style={{ gap: 6 }}>
                                    <button
                                      type="button"
                                      className="btn btn-primary"
                                      style={{ minHeight: 40 }}
                                      disabled={busy}
                                      data-testid={`stage-approve-${req.memberUid}`}
                                      onClick={() => void handleQuickReviewInStage(req, 'APPROVED')}
                                    >
                                      <Check size={14} aria-hidden="true" />
                                      <span>{copy.approve}</span>
                                    </button>
                                    <button
                                      type="button"
                                      className="btn btn-outline"
                                      style={{ minHeight: 40 }}
                                      disabled={busy}
                                      data-testid={`stage-decline-${req.memberUid}`}
                                      onClick={() => void handleQuickReviewInStage(req, 'DECLINED')}
                                    >
                                      <X size={14} aria-hidden="true" />
                                      <span>{copy.decline}</span>
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )
                      ) : null}
                    </div>
                  </div>
                </div>
              ) : null}

              {dockDrawer === 'REACTIONS' ? (
                <div
                  className="lc-dock-reactions-tray card"
                  dir={isArabic ? 'rtl' : 'ltr'}
                  data-testid="dock-reactions-tray"
                  role="toolbar"
                  aria-label={isArabic ? 'التفاعلات السريعة' : 'Quick reactions'}
                >
                  {ALLOWED_CLASSROOM_REACTIONS.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      className="lc-dock-reaction-btn"
                      aria-label={emoji}
                      onClick={() => {
                        handleSendReaction(emoji);
                        setDockDrawer('NONE');
                      }}
                    >
                      {emoji}
                    </button>
                  ))}
                  <button
                    type="button"
                    className="btn-icon"
                    style={{ minWidth: 38, minHeight: 38 }}
                    aria-label={isArabic ? 'إغلاق' : 'Close'}
                    onClick={() => setDockDrawer('NONE')}
                  >
                    <X size={15} />
                  </button>
                </div>
              ) : null}

              {handRaiseAlert ? (
                <div
                  key={`${handRaiseAlert.uid}-${handRaiseAlert.atMs}`}
                  className="lc-hand-banner"
                  dir={isArabic ? 'rtl' : 'ltr'}
                  role="status"
                  aria-live="polite"
                  data-testid="raise-hand-live-banner"
                >
                  <span className="lc-hand-banner-icon" aria-hidden="true">
                    <Hand size={16} className="lc-hand-icon-bounce" />
                  </span>
                  <span className="small strong" dir="auto" style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
                    {isArabic
                      ? `${handRaiseAlert.displayName} رفع يده!`
                      : `${handRaiseAlert.displayName} raised their hand!`}
                  </span>
                  {isManager ? (
                    <button
                      type="button"
                      className="btn btn-primary"
                      style={{ minHeight: 36, padding: '2px 10px', fontSize: 12, flexShrink: 0 }}
                      onClick={() => {
                        sendWs({ type: 'speaker:promote', targetUid: handRaiseAlert.uid });
                        setHandRaiseAlert(null);
                      }}
                    >
                      {isArabic ? 'مايك' : 'Allow Mic'}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="btn-icon"
                    style={{ minWidth: 36, minHeight: 36 }}
                    aria-label={isArabic ? 'إغلاق الإشعار' : 'Dismiss alert'}
                    onClick={() => setHandRaiseAlert(null)}
                  >
                    <X size={14} />
                  </button>
                </div>
              ) : null}

              <nav
                className="lc-quick-dock"
                dir={isArabic ? 'rtl' : 'ltr'}
                aria-label={isArabic ? 'أدوات الجلسة السريعة' : 'Live session quick actions'}
                data-testid="live-quick-dock"
              >
                <button
                  type="button"
                  className={`lc-dock-btn ${myHandRaised ? 'is-active' : ''} ${handBouncePulse ? 'is-hand-bounce' : ''}`}
                  aria-pressed={myHandRaised}
                  data-testid="dock-hand-btn"
                  onClick={() => sendWs({ type: 'hand:toggle', raised: !myHandRaised })}
                >
                  <Hand size={18} className={raisedCount > 0 ? 'lc-hand-icon-bounce' : undefined} aria-hidden="true" />
                  <span>{isArabic ? (myHandRaised ? 'إنزال' : 'ارفع يدك') : myHandRaised ? 'Lower' : 'Hand'}</span>
                  {raisedCount > 0 ? <span className="lc-dock-badge">{raisedCount}</span> : null}
                </button>

                <button
                  type="button"
                  className={`lc-dock-btn ${dockDrawer === 'PLAYLIST' ? 'is-active' : ''}`}
                  aria-expanded={dockDrawer === 'PLAYLIST'}
                  data-testid="dock-playlist-btn"
                  onClick={() => setDockDrawer((d) => (d === 'PLAYLIST' ? 'NONE' : 'PLAYLIST'))}
                >
                  <ListMusic size={18} aria-hidden="true" />
                  <span>{isArabic ? 'القائمة' : 'Playlist'}</span>
                  {playlistItems.length > 0 ? (
                    <span className="lc-dock-badge is-soft">{playlistItems.length}</span>
                  ) : null}
                </button>

                <button
                  type="button"
                  className={`lc-dock-btn ${dockDrawer === 'CHAT' ? 'is-active' : ''}`}
                  aria-expanded={dockDrawer === 'CHAT'}
                  data-testid="dock-chat-btn"
                  onClick={() => {
                    setDockDrawer((d) => {
                      const next = d === 'CHAT' ? 'NONE' : 'CHAT';
                      if (next === 'CHAT') setUnreadChatCount(0);
                      return next;
                    });
                  }}
                >
                  <MessageSquare size={18} aria-hidden="true" />
                  <span>{isArabic ? 'الدردشة' : 'Chat'}</span>
                  {unreadChatCount > 0 ? (
                    <span className="lc-dock-badge is-alert">{unreadChatCount > 99 ? '99+' : unreadChatCount}</span>
                  ) : null}
                </button>

                <button
                  type="button"
                  className={`lc-dock-btn ${dockDrawer === 'REACTIONS' ? 'is-active' : ''}`}
                  aria-expanded={dockDrawer === 'REACTIONS'}
                  data-testid="dock-reactions-btn"
                  onClick={() => setDockDrawer((d) => (d === 'REACTIONS' ? 'NONE' : 'REACTIONS'))}
                >
                  <Smile size={18} aria-hidden="true" />
                  <span>{isArabic ? 'تفاعل' : 'React'}</span>
                </button>

                {isManager && pendingJoinRequests.length > 0 ? (
                  <button
                    type="button"
                    className={`lc-dock-btn is-alert-btn ${dockDrawer === 'REQUESTS' ? 'is-active' : ''}`}
                    aria-expanded={dockDrawer === 'REQUESTS'}
                    data-testid="dock-requests-btn"
                    onClick={() => setDockDrawer((d) => (d === 'REQUESTS' ? 'NONE' : 'REQUESTS'))}
                  >
                    <UserPlus size={18} aria-hidden="true" />
                    <span>{isArabic ? 'الطلبات' : 'Requests'}</span>
                    <span className="lc-dock-badge is-alert">{pendingJoinRequests.length}</span>
                  </button>
                ) : null}
              </nav>
            </>,
            document.body,
          )
        : null}
    </div>
  );
};
