import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { User } from 'firebase/auth';
import {
  ActiveRoomBookmark,
  ActivityType,
  AppRoute,
  CardMasteryState,
  CefrLevel,
  ChatMessage,
  DifficultyLevel,
  FlashcardDeck,
  GlobalTeamEntry,
  HostAlert,
  HostArcadeRoom,
  MistakeReviewItem,
  QuizPack,
  QuizQuestion,
  QuizRoom,
  RoleplayScenario,
  RoomPlayer,
  RoomSession,
  RoomStatus,
  ScoreRecord,
  SessionRecord,
  Team,
  TeamBuzzerState,
  TeamContribution,
  ToastItem,
  UserProfile,
  VisitorDigestRecord,
  VisitorDigestTriggerMode,
  VisitorLogRecord,
  WeeklyProgressRecord,
} from '../types';
import { SoundEffectsApi, useSoundEffects } from '../hooks/useSoundEffects';
import { useTheme } from '../hooks/useTheme';
import { useLanguage } from '../hooks/useLanguage';
import { useHaptics } from '../hooks/useHaptics';
import { soundManager } from '../hooks/useSound';
import { HapticPatternName } from '../utils/haptics';
import { hasConfiguredFirestoreDatabase, isFirestoreAvailable, testConnection } from '../firebase';
import { RoomClosedError, RoomNotFoundError, firebaseClient } from '../services/firebaseClient';
import { GmailAuthRequiredError, sendVisitorDigestViaGmail } from '../services/gmailService';
import {
  LocalArcadeRoom,
  LocalSpeakingRoom,
  LocalSpeakingTurn as SpeakingRoomTurn,
  nearbySync,
} from '../services/nearbySync';
import { PersistedSessionMode, offlineStore } from '../services/offlineStore';
import { loadFullDictionary } from '../data/dictionary';
import {
  BadgeEngine,
  DEFAULT_BATTLE_TEAMS,
  avatarColorForTag,
  computeSrsCardUpdate,
  epochDayNow,
  sanitizeId,
  updateStreakAndDailyXp,
} from '../utils/constants';
import {
  buildRoomLeaderboardEntries,
  detectDepartedPlayers,
  isSlideQuestion,
  resolveQuestionLimitSec,
} from '../utils/quizLogic';
import {
  formatQuizKickControlMessage,
  formatQuizLockControlMessage,
  isSystemControlMessage,
  parseQuizRoomControlState,
  resolveAutoResumeRoute,
  resolveInitialRouteFromSearch,
} from '../utils/gameLogic';
import {
  makeSpeakingKickTurn,
  makeSpeakingLockTurn,
  parseSpeakingRoomControlState,
} from '../utils/sessionRecap';
import { ThemeMode } from '../utils/theme';
import { AppLanguage, UiStrings } from '../utils/i18n';
import { CloudSyncSnapshot, resolveRoomCloudSyncStatus } from '../utils/syncStatus';
import { idbStorage } from '../services/idbStorage';
import { ConfettiPreset } from '../utils/confetti';
import {
  AwardActivityQueuePayload,
  PendingSyncMutation,
  createPendingMutation,
  isTransientNetworkOrOfflineError,
  processMutationQueue,
} from '../utils/offlineSyncQueue';
import {
  CLOUD_JOIN_OFFLINE_ERROR,
  assertCloudJoinOnline,
  clearRoomClosed,
  filterActiveCloudRooms,
  formatRoomErrorMessage,
  markRoomClosed,
  resolveEffectiveUid,
  shouldAcceptRoomSnapshot,
  shouldRestoreBookmarkedRoom,
  shouldTriggerFocusResumeSync,
} from '../utils/roomAccess';
import {
  OWNER_ROUTE_ID,
  formatVisitDateKey,
  isAuthorizedVisitorOwner,
  isDailyDigestPending,
  isGenericVisitorName,
  isHiddenOwnerPath,
  pickPreferredVisitorDisplayName,
  summarizeVisitors,
} from '../utils/visitorTracking';

export { resolveInitialRouteFromSearch };

const PENDING_ROUTE_STORAGE_KEY = 'lingoclub_v1_pending_route';
const GUEST_WRITTEN_NAME_STORAGE_KEY = 'lingoclub_v1_guest_written_name';

function readStoredGuestWrittenName(): string {
  try {
    if (typeof localStorage === 'undefined') return '';
    const val = String(localStorage.getItem(GUEST_WRITTEN_NAME_STORAGE_KEY) || '').trim().slice(0, 40);
    return isGenericVisitorName(val) ? '' : val;
  } catch {
    return '';
  }
}

function writeStoredGuestWrittenName(name: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const clean = String(name || '').trim().slice(0, 40);
    if (clean && !isGenericVisitorName(clean)) {
      localStorage.setItem(GUEST_WRITTEN_NAME_STORAGE_KEY, clean);
    }
  } catch {
    // Ignore storage quota or private mode issues
  }
}

function readPendingRoute(): string | null {
  try {
    if (typeof sessionStorage === 'undefined') return null;
    return sessionStorage.getItem(PENDING_ROUTE_STORAGE_KEY);
  } catch {
    return null;
  }
}

function writePendingRoute(routeId: string | null): void {
  try {
    if (typeof sessionStorage === 'undefined') return;
    if (routeId) {
      sessionStorage.setItem(PENDING_ROUTE_STORAGE_KEY, routeId);
    } else {
      sessionStorage.removeItem(PENDING_ROUTE_STORAGE_KEY);
    }
  } catch {
    // Ignore sessionStorage restrictions
  }
}

function readInitialRoute(): { route: AppRoute; autostart: boolean; explicitViewParam: string | null } {
  if (typeof window === 'undefined') return { route: 'auth', autostart: false, explicitViewParam: null };
  const params = new URLSearchParams(window.location.search);
  const pendingRoute = readPendingRoute();
  const parsed = resolveInitialRouteFromSearch(
    window.location.search,
    window.location.pathname,
    window.location.hash,
    pendingRoute
  );
  return {
    ...parsed,
    explicitViewParam:
      parsed.route === OWNER_ROUTE_ID ? OWNER_ROUTE_ID : params.get('view'),
  };
}

export interface AppContextValue {
  route: AppRoute;
  autostart: boolean;
  navigate: (next: AppRoute) => void;
  theme: ThemeMode;
  setThemePreference: (next: ThemeMode) => void;
  toggleTheme: () => void;
  language: AppLanguage;
  isArabic: boolean;
  hasManualLanguageOverride: boolean;
  uiStrings: UiStrings;
  setLanguage: (next: AppLanguage) => AppLanguage;
  toggleLanguage: () => AppLanguage;
  resetLanguageToSystem: () => AppLanguage;
  cloudSyncState: CloudSyncSnapshot;
  pendingSyncCount: number;
  flushPendingSyncQueue: () => Promise<number>;
  recheckCloudConnection: (silent?: boolean) => Promise<boolean>;
  trackCloudSync: <T>(task: () => Promise<T>) => Promise<T>;
  reportCloudMetadata: (meta: { hasPendingWrites: boolean; fromCache: boolean }) => void;
  reduceEffects: boolean;
  toggleReduceEffects: () => void;
  hapticsEnabled: boolean;
  toggleHaptics: () => void;
  triggerHaptic: (pattern?: HapticPatternName | number | number[]) => boolean;
  sfx: SoundEffectsApi;
  toggleSfxMuted: () => void;
  setSfxVolume: (volume: number) => void;
  authReady: boolean;
  user: User | null;
  isOfflineMode: boolean;
  currentUid: string;
  isSiteOwner: boolean;
  gmailConnected: boolean;
  dailyDigestPending: boolean;
  connectGmailForOwner: () => Promise<boolean>;
  fetchOwnerVisitorLogs: (dateKey?: string) => Promise<VisitorLogRecord[]>;
  fetchOwnerDigestHistory: () => Promise<VisitorDigestRecord[]>;
  sendOwnerVisitorDigest: (params: {
    dateKey: string;
    visitors: VisitorLogRecord[];
    triggerMode: VisitorDigestTriggerMode;
  }) => Promise<VisitorDigestRecord>;
  profile: UserProfile;
  sessions: SessionRecord[];
  weeklyProgress: Record<string, WeeklyProgressRecord>;
  cardMasteryMap: Record<string, CardMasteryState>;
  recordCardMastery: (params: {
    cardKey: string;
    deckId: string;
    known: boolean;
  }) => Promise<{ state: CardMasteryState; awardXpEligible: boolean }>;
  markAudiobookChapterDone: (chapterKey: string) => Promise<boolean>;
  mistakes: MistakeReviewItem[];
  recordMistake: (item: Omit<MistakeReviewItem, 'id' | 'createdAtMs'>) => void;
  resolveMistake: (id: string) => void;
  clearMistakes: () => void;
  activeRoomBookmark: ActiveRoomBookmark | null;
  setRoomBookmark: (bookmark: ActiveRoomBookmark | null) => void;
  rejoinBookmarkedRoom: () => Promise<void>;
  customQuizzes: QuizPack[];
  customDecks: FlashcardDeck[];
  customRoleplays: RoleplayScenario[];
  teams: Team[];
  activeTeamId: string;
  setActiveTeamId: (teamId: string) => void;
  createClub: (params: {
    name: string;
    cefrLevel: CefrLevel | string;
    motto: string;
    accentColor: string;
  }) => Promise<void>;
  removeClub: (clubId: string) => Promise<void>;
  restoreDefaultClubs: () => void;
  messagesByTeam: Record<string, ChatMessage[]>;
  globalScores: ScoreRecord[];
  teamContributions: TeamContribution[];
  activeArcadeRooms: LocalArcadeRoom[];
  activeHostArcadeRooms: HostArcadeRoom[];
  cloudQuizRooms: QuizRoom[];
  cloudSpeakingRooms: LocalSpeakingRoom[];
  hostArcadeRoom: HostArcadeRoom | null;
  hostArcadeMode: 'LOCAL' | 'CLOUD';
  speakingRoom: LocalSpeakingRoom | null;
  speakingRoomMode: 'LOCAL' | 'CLOUD';
  globalTeamLeaderboard: GlobalTeamEntry[];
  roomSession: RoomSession | null;
  prepareEnterRoomSession: (kind: 'QUIZ' | 'ARCADE' | 'SPEAKING', nextCode?: string) => Promise<void>;
  registerActiveSpeakingExit: (handler: ((skipRemote?: boolean) => Promise<void> | void) | null) => void;
  hostAlerts: HostAlert[];
  dismissHostAlert: (id: string) => void;
  teamBuzzer: TeamBuzzerState;
  recentStickers: string[];
  recordStickerUsed: (stickerId: string) => void;
  toasts: ToastItem[];
  toast: (message: string, kind?: ToastItem['kind']) => void;
  confettiVersion: number;
  confettiPreset: ConfettiPreset;
  triggerConfetti: (preset?: ConfettiPreset) => void;
  signInWithGoogle: (stayOnCurrentRoute?: boolean) => Promise<void>;
  signInWithGoogleRedirect: () => Promise<void>;
  enterOfflineMode: (name?: string) => void;
  signOut: (stayOnCurrentRoute?: boolean) => Promise<void>;
  updateDisplayName: (name: string) => void;
  setLearningLevel: (level: CefrLevel | string) => Promise<void>;
  awardActivity: (params: {
    activityType: ActivityType | string;
    title: string;
    cefrLevel: CefrLevel | string;
    score?: number;
    xpDelta?: number;
    accuracyPct?: number;
    wordsPracticed?: number;
    durationMinutes?: number;
    quizzesHostedDelta?: number;
    quizzesPlayedDelta?: number;
    cardsMasteredDelta?: number;
    sessionsCompletedDelta?: number;
    audiobooksFinishedDelta?: number;
    weeklyWordsMasteredDelta?: number;
    bestLiveQuizScoreCandidate?: number;
    roleplayCompleted?: boolean;
    arcadePlayed?: boolean;
    highCombo?: number;
    publishLeaderboard?: boolean;
    gameMode?: string;
    teamId?: string;
    teamName?: string;
  }) => Promise<void>;
  togglePinEvidence: (cardId: string) => Promise<void>;
  toggleWeeklyWordMastered: (weekNumber: number, wordId: string) => Promise<void>;
  completeWeeklySession: (weekNumber: number, sessionNumber: number, wordIds: string[]) => Promise<void>;
  recordWeeklyGamePlayed: (weekNumber: number) => Promise<void>;
  saveCustomQuiz: (quiz: Omit<QuizPack, 'id'>) => Promise<void>;
  updateCustomQuiz: (quizId: string, quiz: Omit<QuizPack, 'id'>) => Promise<void>;
  deleteCustomQuiz: (quizId: string) => Promise<void>;
  saveCustomDeck: (deck: Omit<FlashcardDeck, 'id'>) => Promise<void>;
  updateCustomDeck: (deckId: string, deck: Omit<FlashcardDeck, 'id'>) => Promise<void>;
  deleteCustomDeck: (deckId: string) => Promise<void>;
  saveCustomRoleplay: (rp: Omit<RoleplayScenario, 'id'>) => Promise<void>;
  deleteCustomRoleplay: (id: string) => Promise<void>;
  sendTeamMessage: (teamId: string, text: string, pinned?: boolean) => Promise<void>;
  toggleTeamMessagePin: (teamId: string, messageId: string, pinned: boolean) => Promise<void>;
  deleteTeamMessage: (teamId: string, messageId: string) => Promise<void>;
  // Live Quiz Rooms
  hostRoom: (params: {
    mode: 'LOCAL' | 'CLOUD';
    quizTitle: string;
    cefrLevel: CefrLevel | string;
    questions: QuizQuestion[];
    isStoryline?: boolean;
  }) => Promise<string>;
  connectLocalQuizRoomToCloud: () => Promise<string>;
  joinRoomByPin: (params: {
    roomCode: string;
    nickname: string;
    avatarColor: string;
    preferredMode?: 'AUTO' | 'LOCAL' | 'CLOUD';
  }) => Promise<void>;
  leaveRoom: () => Promise<void>;
  advanceRoomPhase: (newStatus: RoomStatus | string, nextQuestionIndex?: number) => Promise<void>;
  toggleRoomPause: () => Promise<void>;
  toggleRoomLock: () => Promise<void>;
  kickRoomPlayer: (playerUid: string, nickname?: string) => Promise<void>;
  syncQuizRoomNow: (silent?: boolean) => Promise<void>;
  extendRoomTimer: (extraSec?: number) => Promise<void>;
  submitRoomAnswer: (
    selectedIndex: number,
    isCorrect: boolean,
    pointsEarned: number,
    newStreak: number,
    answerText?: string,
    options?: { preserveStreak?: boolean }
  ) => Promise<void>;
  sendRoomChatMessage: (text: string, messageType?: 'TEXT' | 'REACTION') => Promise<void>;
  deleteRoomChatMessage: (messageId: string) => Promise<void>;
  // Host Multiplayer Arcade Rooms
  createHostArcadeRoom: (params: {
    gameMode: string;
    gameTitle: string;
    teamCount?: number;
    targetTasks?: number;
    mode?: 'LOCAL' | 'CLOUD';
  }) => Promise<HostArcadeRoom>;
  connectLocalArcadeToCloud: () => Promise<HostArcadeRoom>;
  joinHostArcadeRoom: (params: {
    roomCode: string;
    nickname?: string;
    avatarColor?: string;
    preferredTeamId?: string;
    preferredMode?: 'AUTO' | 'LOCAL' | 'CLOUD';
  }) => Promise<HostArcadeRoom>;
  switchHostArcadeTeam: (teamId: string, targetPlayerUid?: string) => void;
  startHostArcadeRoom: (params?: {
    gameMode?: string;
    gameTitle?: string;
    targetTasks?: number;
    teamCount?: number;
    nextStatus?: 'LOBBY' | 'PLAYING';
  }) => void;
  recordHostArcadeTask: (params: {
    correct: boolean;
    pointsDelta: number;
    streak?: number;
    eventLabel?: string;
    teamIdFallback?: string;
  }) => void;
  sendHostArcadeChatMessage: (text: string, messageType?: 'TEXT' | 'REACTION') => void;
  deleteHostArcadeChatMessage: (messageId: string) => void;
  leaveHostArcadeRoom: () => void;
  toggleArcadeRoomLock: () => Promise<void>;
  kickArcadeRoomPlayer: (targetUid: string, nickname: string) => Promise<void>;
  syncArcadeRoomNow: (silent?: boolean) => Promise<void>;
  // Live Speaking Competition Rooms
  createSpeakingRoom: (params: {
    mode: 'LOCAL' | 'CLOUD';
    challengeId: string;
    challengeTitle: string;
    cefrFilter?: string;
    categoryFilter?: string;
    totalRounds?: number;
    turnDurationSec?: number;
  }) => Promise<LocalSpeakingRoom>;
  connectLocalSpeakingToCloud: (challengeTitle?: string) => Promise<LocalSpeakingRoom>;
  joinSpeakingRoomByPin: (params: {
    roomCode: string;
    nickname?: string;
    avatarColor?: string;
    preferredMode?: 'AUTO' | 'LOCAL' | 'CLOUD';
  }) => Promise<LocalSpeakingRoom>;
  updateSpeakingRoomChallenge: (params: {
    challengeId: string;
    challengeTitle: string;
    nextRound: number;
  }) => Promise<void>;
  submitSpeakingRoomTurn: (turn: SpeakingRoomTurn) => Promise<void>;
  leaveSpeakingRoom: () => Promise<void>;
  toggleSpeakingRoomLock: () => Promise<void>;
  kickSpeakingRoomPlayer: (targetUid: string, nickname: string) => Promise<void>;
  syncSpeakingRoomNow: (silent?: boolean) => Promise<void>;
  // Team Buzzer & Global Teams
  openTeamBuzzer: (params: {
    contextKey: string;
    title: string;
    prompt: string;
    teams?: Team[];
    sessionScores?: Record<string, number>;
  }) => void;
  closeTeamBuzzer: () => void;
  triggerTeamBuzz: (team: Team) => void;
  resolveTeamBuzz: (outcome: 'AWARDED' | 'WRONG', pointsDelta?: number) => void;
  resetTeamBuzzLock: () => void;
  upsertArcadeRoomScore: (params: {
    roomId: string;
    gameMode: string;
    gameTitle: string;
    teamScores: Record<string, number>;
    teamMeta?: Record<string, { name?: string; motto?: string; accentColor?: string }>;
    activeTeamName?: string;
  }) => void;
  removeArcadeRoomScore: (roomId: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const initial = useMemo(() => readInitialRoute(), []);
  const sfx = useSoundEffects();
  const haptics = useHaptics();
  const {
    theme,
    setTheme: setThemePreference,
    toggleTheme: toggleThemePreference,
  } = useTheme();
  const {
    language,
    isArabic,
    hasManualOverride: hasManualLanguageOverride,
    strings: uiStrings,
    setLanguage,
    toggleLanguage: toggleLanguagePreference,
    resetToSystem: resetLanguageToSystem,
  } = useLanguage();

  const [route, setRoute] = useState<AppRoute>(initial.route);
  const explicitViewParamRef = useRef<string | null>(initial.explicitViewParam);
  const manualSignedOutRef = useRef<boolean>(false);
  const autoResumedRef = useRef<boolean>(false);
  const [savedSessionMode, setSavedSessionMode] = useState<PersistedSessionMode | null>(() =>
    offlineStore.getSessionMode()
  );
  const [autostart] = useState<boolean>(initial.autostart);
  const [reduceEffects, setReduceEffects] = useState<boolean>(() => offlineStore.getReduceEffects());

  const [browserOnline, setBrowserOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean' ? navigator.onLine : true
  );
  const [firestoreConnected, setFirestoreConnected] = useState<boolean>(() =>
    hasConfiguredFirestoreDatabase &&
    (typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean' ? navigator.onLine : true)
  );
  const [cloudMetadata, setCloudMetadata] = useState<{
    hasPendingWrites: boolean;
    fromCache: boolean;
    lastSyncedAtMs: number | null;
  }>({ hasPendingWrites: false, fromCache: false, lastSyncedAtMs: null });
  const [activeSyncOps, setActiveSyncOps] = useState<number>(0);
  const [storageDiagnostics, setStorageDiagnostics] = useState<{
    indexedDbReady: boolean;
    persistedKeys: number;
    pendingMutations: number;
    serviceWorkerReady: boolean;
    cacheStoragePopulated: boolean;
  }>({
    indexedDbReady: false,
    persistedKeys: 0,
    pendingMutations: 0,
    serviceWorkerReady: false,
    cacheStoragePopulated: false,
  });
  const [pendingSyncCount, setPendingSyncCount] = useState<number>(0);
  const flushingQueueRef = useRef<boolean>(false);

  const [authReady, setAuthReady] = useState<boolean>(false);
  const [user, setUser] = useState<User | null>(null);
  const [isOfflineMode, setIsOfflineMode] = useState<boolean>(true);

  const [profile, setProfile] = useState<UserProfile>(() => offlineStore.getProfile());
  const profileRef = useRef<UserProfile>(profile);
  profileRef.current = profile;

  const [sessions, setSessions] = useState<SessionRecord[]>(() => offlineStore.getSessions());
  const [weeklyProgress, setWeeklyProgress] = useState<Record<string, WeeklyProgressRecord>>(() =>
    offlineStore.getAllWeeklyProgress()
  );
  const weeklyProgressRef = useRef<Record<string, WeeklyProgressRecord>>(weeklyProgress);
  weeklyProgressRef.current = weeklyProgress;

  const [cardMasteryMap, setCardMasteryMap] = useState<Record<string, CardMasteryState>>(() =>
    offlineStore.getCardMasteryMap()
  );
  const cardMasteryMapRef = useRef<Record<string, CardMasteryState>>(cardMasteryMap);
  cardMasteryMapRef.current = cardMasteryMap;

  const [mistakes, setMistakes] = useState<MistakeReviewItem[]>(() => offlineStore.getMistakes());
  const [activeRoomBookmark, setActiveRoomBookmarkState] = useState<ActiveRoomBookmark | null>(() =>
    offlineStore.getActiveRoomBookmark()
  );
  const activeRoomBookmarkRef = useRef<ActiveRoomBookmark | null>(activeRoomBookmark);
  activeRoomBookmarkRef.current = activeRoomBookmark;

  const [customQuizzes, setCustomQuizzes] = useState<QuizPack[]>(() => offlineStore.getCustomQuizzes());
  const [customDecks, setCustomDecks] = useState<FlashcardDeck[]>(() => offlineStore.getCustomDecks());
  const [customRoleplays, setCustomRoleplays] = useState<RoleplayScenario[]>(() =>
    offlineStore.getCustomRoleplays()
  );

  const [teams, setTeams] = useState<Team[]>(() => offlineStore.getLocalTeams());
  const [hiddenClubIds, setHiddenClubIds] = useState<string[]>(() => offlineStore.getHiddenClubIds());
  const hiddenClubIdsRef = useRef<string[]>(hiddenClubIds);
  hiddenClubIdsRef.current = hiddenClubIds;
  const sfxApplyRef = useRef(sfx.applyPreferences);
  sfxApplyRef.current = sfx.applyPreferences;
  const [activeTeamId, setActiveTeamIdState] = useState<string>(() => offlineStore.getActiveTeamId());
  const [messagesByTeam, setMessagesByTeam] = useState<Record<string, ChatMessage[]>>({});
  const [globalScores, setGlobalScores] = useState<ScoreRecord[]>(() => offlineStore.getLocalLeaderboard());
  const [teamContributions, setTeamContributions] = useState<TeamContribution[]>(() =>
    offlineStore.getTeamContributions()
  );
  const [activeArcadeRooms, setActiveArcadeRooms] = useState<LocalArcadeRoom[]>(() =>
    Object.values(nearbySync.getSnapshot().arcadeRooms)
  );
  const [activeHostArcadeRooms, setActiveHostArcadeRooms] = useState<HostArcadeRoom[]>(() =>
    Object.values(nearbySync.getSnapshot().hostArcadeRooms)
  );
  const [cloudArcadeRooms, setCloudArcadeRooms] = useState<HostArcadeRoom[]>([]);
  const [cloudQuizRooms, setCloudQuizRooms] = useState<QuizRoom[]>([]);
  const [cloudSpeakingRooms, setCloudSpeakingRooms] = useState<LocalSpeakingRoom[]>([]);
  const [hostArcadeRoom, setHostArcadeRoom] = useState<HostArcadeRoom | null>(null);
  const [hostArcadeMode, setHostArcadeMode] = useState<'LOCAL' | 'CLOUD'>('LOCAL');
  const [speakingRoom, setSpeakingRoom] = useState<LocalSpeakingRoom | null>(null);
  const [speakingRoomMode, setSpeakingRoomMode] = useState<'LOCAL' | 'CLOUD'>('LOCAL');
  const prevArcadePlayersRef = useRef<Record<string, Array<{ playerUid: string; nickname: string }>>>({});

  const [roomSession, setRoomSession] = useState<RoomSession | null>(null);
  const [hostAlerts, setHostAlerts] = useState<HostAlert[]>([]);
  const prevPlayersByRoomRef = useRef<Record<string, RoomPlayer[]>>({});
  const seenDeparturesRef = useRef<Set<string>>(new Set());
  const closedRoomCodesRef = useRef<Set<string>>(new Set());
  const hostArcadeRoomRef = useRef<HostArcadeRoom | null>(hostArcadeRoom);
  hostArcadeRoomRef.current = hostArcadeRoom;
  const hostArcadeModeRef = useRef<'LOCAL' | 'CLOUD'>(hostArcadeMode);
  hostArcadeModeRef.current = hostArcadeMode;
  const speakingRoomRef = useRef<LocalSpeakingRoom | null>(speakingRoom);
  speakingRoomRef.current = speakingRoom;
  const speakingRoomModeRef = useRef<'LOCAL' | 'CLOUD'>(speakingRoomMode);
  speakingRoomModeRef.current = speakingRoomMode;
  const roomSessionRef = useRef<RoomSession | null>(roomSession);
  roomSessionRef.current = roomSession;
  const speakingExitHandlerRef = useRef<((skipRemote?: boolean) => Promise<void> | void) | null>(null);
  const [quizRoomListenerEpoch, setQuizRoomListenerEpoch] = useState<number>(0);
  const [arcadeRoomListenerEpoch, setArcadeRoomListenerEpoch] = useState<number>(0);
  const [speakingRoomListenerEpoch, setSpeakingRoomListenerEpoch] = useState<number>(0);
  const resumeSyncStateRef = useRef<{
    inFlight: boolean;
    lastCompletedAtMs: number;
    focusLostAtMs: number;
  }>({ inFlight: false, lastCompletedAtMs: 0, focusLostAtMs: 0 });
  const followUpResumeQueuedRef = useRef<boolean>(false);
  const syncLocalRoomsRef = useRef<() => void>(() => {});
  const sfxRef = useRef<SoundEffectsApi>(sfx);
  sfxRef.current = sfx;
  const userUidRef = useRef<string | null>(null);
  userUidRef.current = user?.uid || null;
  const isOfflineModeRef = useRef<boolean>(isOfflineMode);
  isOfflineModeRef.current = isOfflineMode;
  const pendingSyncCountRef = useRef<number>(pendingSyncCount);
  pendingSyncCountRef.current = pendingSyncCount;

  const [teamBuzzer, setTeamBuzzer] = useState<TeamBuzzerState>(() => ({
    open: false,
    contextKey: 'global',
    title: 'Team Fast-Buzz Arena',
    prompt: 'Buzz in first to lock the floor for 5 seconds!',
    teams: DEFAULT_BATTLE_TEAMS.map((t) => ({
      id: t.id,
      name: t.name,
      cefrLevel: CefrLevel.B1,
      motto: t.motto,
      accentColor: t.accentColor,
      leaderUid: 'club',
      leaderName: 'Team Lead',
      channelKind: 'TEAM',
      memberCount: 4,
    })),
    activeBuzz: null,
    sessionScores: {},
    buzzHistory: [],
  }));

  const [recentStickers, setRecentStickers] = useState<string[]>(() => offlineStore.getRecentStickers());

  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [confettiEvent, setConfettiEvent] = useState<{ version: number; preset: ConfettiPreset }>({
    version: 0,
    preset: 'STANDARD',
  });
  const confettiVersion = confettiEvent.version;
  const confettiPreset = confettiEvent.preset;

  const [guestActorId] = useState<string>(() => offlineStore.getOrCreateGuestId());
  const currentUid = resolveEffectiveUid({
    authUid: user?.uid,
    isOfflineMode,
    profileUserId: guestActorId,
  });

  const isSiteOwner = Boolean(authReady && !isOfflineMode && isAuthorizedVisitorOwner(user));
  const [gmailConnected, setGmailConnected] = useState<boolean>(() =>
    firebaseClient.hasGmailAccessToken()
  );
  const [dailyDigestPending, setDailyDigestPending] = useState<boolean>(false);
  const lastVisitSigRef = useRef<{ sig: string; atMs: number }>({ sig: '', atMs: 0 });

  useEffect(() => {
    document.documentElement.classList.toggle('reduce-effects', reduceEffects);
    offlineStore.setReduceEffects(reduceEffects);
  }, [reduceEffects]);

  const currentUidRef = useRef<string>(currentUid);
  currentUidRef.current = currentUid;

  const reportCloudMetadata = useCallback(
    (meta: { hasPendingWrites: boolean; fromCache: boolean }) => {
      setFirestoreConnected(true);
      setCloudMetadata((prev) => {
        const nextPending = Boolean(meta.hasPendingWrites);
        const nextFromCache = Boolean(meta.fromCache);
        const synced = !nextPending && !nextFromCache;
        const now = Date.now();
        if (
          prev.hasPendingWrites === nextPending &&
          prev.fromCache === nextFromCache &&
          (!synced || (prev.lastSyncedAtMs !== null && now - prev.lastSyncedAtMs < 5000))
        ) {
          return prev;
        }
        return {
          hasPendingWrites: nextPending,
          fromCache: nextFromCache,
          lastSyncedAtMs: synced ? now : prev.lastSyncedAtMs,
        };
      });
    },
    []
  );

  const recheckCloudConnection = useCallback(async (silent = false) => {
    const online =
      typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean'
        ? navigator.onLine
        : true;
    setBrowserOnline(online);
    if (!online) {
      setFirestoreConnected(false);
      return false;
    }
    if (!silent) {
      setActiveSyncOps((c) => c + 1);
    }
    try {
      const ok = await testConnection();
      setFirestoreConnected(ok);
      if (ok) {
        setCloudMetadata((prev) => ({
          ...prev,
          lastSyncedAtMs: Date.now(),
        }));
      }
      return ok;
    } finally {
      if (!silent) {
        setActiveSyncOps((c) => Math.max(0, c - 1));
      }
    }
  }, []);

  const trackCloudSync = useCallback(async <T,>(task: () => Promise<T>): Promise<T> => {
    setActiveSyncOps((c) => c + 1);
    try {
      const result = await task();
      setFirestoreConnected(true);
      setCloudMetadata((prev) => ({
        ...prev,
        lastSyncedAtMs: Date.now(),
      }));
      return result;
    } catch (err) {
      if (
        err instanceof Error &&
        /offline|unavailable|network|failed to get document/i.test(err.message)
      ) {
        setFirestoreConnected(false);
      }
      throw err;
    } finally {
      setActiveSyncOps((c) => Math.max(0, c - 1));
    }
  }, []);

  const refreshStorageDiagnostics = useCallback(async () => {
    const diag = await idbStorage.getDiagnostics();
    setStorageDiagnostics(diag);
    setPendingSyncCount(diag.pendingMutations);
    return diag;
  }, []);

  // Hydrate offline cache from IndexedDB vault & monitor Service Worker asset readiness
  useEffect(() => {
    let cancelled = false;
    const hasLocal = (key: string) => {
      try {
        return typeof localStorage !== 'undefined' && Boolean(localStorage.getItem(key));
      } catch {
        return false;
      }
    };

    const hadLocalProfile = hasLocal('lingoclub_v1_profile');
    const hadLocalSessions = hasLocal('lingoclub_v1_sessions');
    const hadLocalWeekly = hasLocal('lingoclub_v1_weekly');
    const hadLocalMastery = hasLocal('lingoclub_v1_card_mastery');
    const hadLocalMistakes = hasLocal('lingoclub_v1_mistakes');
    const hadLocalDecks = hasLocal('lingoclub_v1_custom_decks');
    const hadLocalQuizzes = hasLocal('lingoclub_v1_custom_quizzes');
    const hadLocalRoleplays = hasLocal('lingoclub_v1_custom_roleplays');
    const hadLocalTeams = hasLocal('lingoclub_v1_teams');
    const hadLocalLeaderboard = hasLocal('lingoclub_v1_leaderboard');
    const hadLocalContribs = hasLocal('lingoclub_v1_team_contribs');
    const hadLocalRoom = hasLocal('lingoclub_v1_active_room');
    const hadLocalStickers = hasLocal('lingoclub_v1_recent_stickers');
    const hadLocalSessionMode = hasLocal('lingoclub_v1_session_mode');

    void offlineStore.hydrateFromIndexedDb().then(async (snap) => {
      if (cancelled) return;
      if (!firebaseClient.isSignedIn()) {
        if (!hadLocalProfile && snap.profile) {
          profileRef.current = snap.profile;
          setProfile(snap.profile);
        }
        if (!hadLocalSessions && snap.sessions) setSessions(snap.sessions);
        if (!hadLocalWeekly && snap.weekly) {
          weeklyProgressRef.current = snap.weekly;
          setWeeklyProgress(snap.weekly);
        }
        if (!hadLocalMastery && snap.cardMastery) {
          cardMasteryMapRef.current = snap.cardMastery;
          setCardMasteryMap(snap.cardMastery);
        }
        if (!hadLocalDecks && snap.customDecks) setCustomDecks(snap.customDecks);
        if (!hadLocalQuizzes && snap.customQuizzes) setCustomQuizzes(snap.customQuizzes);
        if (!hadLocalRoleplays && snap.customRoleplays) setCustomRoleplays(snap.customRoleplays);
        if (!hadLocalTeams && snap.teams) setTeams(snap.teams);
        if (!hadLocalLeaderboard && snap.leaderboard) setGlobalScores(snap.leaderboard);
        if (!hadLocalContribs && snap.teamContributions) setTeamContributions(snap.teamContributions);
      }
      if (!hadLocalMistakes && snap.mistakes) setMistakes(snap.mistakes);
      if (!hadLocalRoom && snap.activeRoom) setActiveRoomBookmarkState(snap.activeRoom);
      if (!hadLocalStickers && snap.recentStickers) setRecentStickers(snap.recentStickers);
      if (!hadLocalSessionMode && snap.sessionMode) {
        offlineStore.setSessionMode(snap.sessionMode);
        setSavedSessionMode(snap.sessionMode);
      }
      await refreshStorageDiagnostics();
    });

    const onSwReady = () => {
      void refreshStorageDiagnostics();
    };
    window.addEventListener('lingoclub:sw-offline-ready', onSwReady);
    return () => {
      cancelled = true;
      window.removeEventListener('lingoclub:sw-offline-ready', onSwReady);
    };
  }, [refreshStorageDiagnostics]);

  // Real-time browser online/offline & Firestore reachability monitor
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleOnline = () => {
      setBrowserOnline(true);
      void recheckCloudConnection(true);
    };
    const handleOffline = () => {
      setBrowserOnline(false);
      setFirestoreConnected(false);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    void recheckCloudConnection(true);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [recheckCloudConnection]);

  // Preload 18.6K TSV dictionary and short WAV SFX audio files in background
  useEffect(() => {
    void loadFullDictionary();
    void soundManager.preloadAll();
  }, []);

  const toast = useCallback((message: string, kind: ToastItem['kind'] = 'info') => {
    const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.filter((t) => t.message !== message).slice(-1), { id, message, kind }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 2800);
  }, []);

  const triggerConfetti = useCallback((preset: ConfettiPreset = 'STANDARD') => {
    setConfettiEvent((prev) => ({ version: prev.version + 1, preset }));
  }, []);

  const dismissHostAlert = useCallback((id: string) => {
    setHostAlerts((prev) => prev.filter((a) => a.id !== id));
  }, []);

  const pushHostDepartures = useCallback(
    (departed: RoomPlayer[], roomCode: string) => {
      if (!departed.length) return;
      const newAlerts: HostAlert[] = [];
      for (const p of departed) {
        const key = `${roomCode}:${p.playerUid || p.uid}:${Math.floor(Date.now() / 3000)}`;
        if (seenDeparturesRef.current.has(key)) continue;
        seenDeparturesRef.current.add(key);
        const nick = p.nickname || 'A player';
        newAlerts.push({
          id: `halert_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          playerUid: p.playerUid || p.uid,
          nickname: nick,
          roomCode,
          message: `${nick} left room ${roomCode}`,
          createdAtMs: Date.now(),
        });
      }
      if (newAlerts.length > 0) {
        sfxRef.current.playHostAlert();
        setHostAlerts((prev) => [...newAlerts, ...prev].slice(0, 4));
        newAlerts.forEach((a) => {
          setTimeout(() => {
            setHostAlerts((prev) => prev.filter((item) => item.id !== a.id));
          }, 7000);
        });
      }
    },
    []
  );

  const navigate = useCallback(
    (next: AppRoute) => {
      setRoute(next);
      sfxRef.current.playClick();
      if (next !== OWNER_ROUTE_ID) {
        writePendingRoute(null);
      }
      if (typeof window !== 'undefined') {
        const url = new URL(window.location.href);
        if (next === OWNER_ROUTE_ID) {
          explicitViewParamRef.current = OWNER_ROUTE_ID;
          if (!isHiddenOwnerPath(url.pathname, '')) {
            url.searchParams.set('view', next);
          } else {
            url.searchParams.delete('view');
          }
        } else {
          if (isHiddenOwnerPath(url.pathname, '')) {
            url.pathname = '/';
          }
          url.searchParams.set('view', next);
        }
        window.history.replaceState({}, '', url.toString());
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    []
  );

  const toggleTheme = useCallback(() => {
    sfx.playClick();
    toggleThemePreference();
  }, [sfx, toggleThemePreference]);

  const toggleLanguage = useCallback(() => {
    sfx.playClick();
    return toggleLanguagePreference();
  }, [sfx, toggleLanguagePreference]);

  // Firebase Auth initialization + live Firestore listeners
  useEffect(() => {
    let unsubProfile: (() => void) | undefined;
    let unsubSessions: (() => void) | undefined;
    let unsubWeekly: (() => void) | undefined;
    let unsubCardMastery: (() => void) | undefined;
    let unsubQuizzes: (() => void) | undefined;
    let unsubDecks: (() => void) | undefined;
    let unsubRoleplays: (() => void) | undefined;
    let unsubTeams: (() => void) | undefined;
    let unsubScores: (() => void) | undefined;
    let unsubContribs: (() => void) | undefined;

    const cleanupCloudSubs = () => {
      unsubProfile?.();
      unsubSessions?.();
      unsubWeekly?.();
      unsubCardMastery?.();
      unsubQuizzes?.();
      unsubDecks?.();
      unsubRoleplays?.();
      unsubTeams?.();
      unsubScores?.();
      unsubContribs?.();
    };

    let cancelled = false;
    const pendingBeforeConsume = readPendingRoute();
    void firebaseClient
      .consumeGoogleRedirectResult()
      .then((redirectUser) => {
        if (cancelled) return;
        writePendingRoute(null);
        if (!redirectUser) return;
        toast('Signed in with Google!', 'info');
        if (pendingBeforeConsume === OWNER_ROUTE_ID || explicitViewParamRef.current === OWNER_ROUTE_ID) {
          explicitViewParamRef.current = OWNER_ROUTE_ID;
          setRoute(OWNER_ROUTE_ID);
        } else {
          navigate('home');
        }
      })
      .catch((err) => {
        if (cancelled) return;
        writePendingRoute(null);
        toast(err instanceof Error ? err.message : 'Google Sign-In redirect failed.', 'error');
      });

    const handleLocationSync = () => {
      if (typeof window === 'undefined') return;
      const parsed = resolveInitialRouteFromSearch(
        window.location.search,
        window.location.pathname,
        window.location.hash
      );
      if (parsed.route === OWNER_ROUTE_ID) {
        explicitViewParamRef.current = OWNER_ROUTE_ID;
        setRoute(OWNER_ROUTE_ID);
      }
    };
    window.addEventListener('popstate', handleLocationSync);
    window.addEventListener('hashchange', handleLocationSync);

    let activeAuthUid: string | null = null;
    const loadOfflineStoreState = () => {
      const localProf = offlineStore.getProfile();
      setProfile(localProf);
      setSessions(offlineStore.getSessions());
      setWeeklyProgress(offlineStore.getAllWeeklyProgress());
      setCardMasteryMap(offlineStore.getCardMasteryMap());
      setCustomQuizzes(offlineStore.getCustomQuizzes());
      setCustomDecks(offlineStore.getCustomDecks());
      setCustomRoleplays(offlineStore.getCustomRoleplays());
      setTeams(offlineStore.getLocalTeams());
      setGlobalScores(offlineStore.getLocalLeaderboard());
      setTeamContributions(offlineStore.getTeamContributions());
    };

    const unsubAuth = firebaseClient.init((authUser) => {
      cleanupCloudSubs();
      activeAuthUid = authUser?.uid || null;
      setUser(authUser);
      setAuthReady(true);

      if (authUser) {
        manualSignedOutRef.current = false;
        setIsOfflineMode(false);
        setSavedSessionMode('CLOUD');
        offlineStore.setSessionMode('CLOUD');
        loadOfflineStoreState();

        void (async () => {
          const canUseFirestore = hasConfiguredFirestoreDatabase
            ? true
            : await testConnection();
          if (cancelled || activeAuthUid !== authUser.uid) return;
          if (!canUseFirestore || !isFirestoreAvailable()) {
            setFirestoreConnected(false);
            return;
          }

          void Promise.allSettled([
            firebaseClient.ensureUserProfile(authUser.displayName || 'Lingo Member'),
            !hiddenClubIdsRef.current.includes('club_general_lounge')
              ? firebaseClient.ensureDefaultClubLounge(authUser.displayName || 'Club Lounge')
              : Promise.resolve(),
          ]);

          unsubProfile = firebaseClient.observeUserProfile(
            authUser.uid,
            (cloudProf) => {
              if (cloudProf) {
                setProfile(cloudProf);
                offlineStore.mirrorCloudSnapshot({ profile: cloudProf });
                if (typeof cloudProf.sfxMuted === 'boolean' || typeof cloudProf.sfxVolume === 'number') {
                  sfxApplyRef.current({
                    muted: cloudProf.sfxMuted,
                    volume: cloudProf.sfxVolume,
                  });
                }
                if (typeof cloudProf.reduceEffects === 'boolean') {
                  setReduceEffects(cloudProf.reduceEffects);
                }
              }
            },
            () => {
              setFirestoreConnected(false);
            },
            reportCloudMetadata
          );
          unsubSessions = firebaseClient.observeSessionHistory(authUser.uid, (list) => {
            setSessions(list);
            offlineStore.mirrorCloudSnapshot({ sessions: list });
          });
          unsubWeekly = firebaseClient.observeWeeklyProgress(authUser.uid, (map) => {
            setWeeklyProgress(map);
            offlineStore.mirrorCloudSnapshot({ weekly: map });
          });
          unsubCardMastery = firebaseClient.observeCardMastery(authUser.uid, (map) => {
            setCardMasteryMap(map);
            offlineStore.mirrorCloudSnapshot({ cardMastery: map });
          });
          unsubQuizzes = firebaseClient.observeCustomQuizzes(authUser.uid, (list) => {
            setCustomQuizzes(list);
            offlineStore.mirrorCloudSnapshot({ customQuizzes: list });
          });
          unsubDecks = firebaseClient.observeCustomDecks(authUser.uid, (list) => {
            setCustomDecks(list);
            offlineStore.mirrorCloudSnapshot({ customDecks: list });
          });
          unsubRoleplays = firebaseClient.observeCustomRoleplays(authUser.uid, (list) => {
            setCustomRoleplays(list);
            offlineStore.mirrorCloudSnapshot({ customRoleplays: list });
          });
          unsubTeams = firebaseClient.observeTeams((cloudTeams) => {
            const hiddenSet = new Set(hiddenClubIdsRef.current);
            const filtered = cloudTeams.filter((t) => !hiddenSet.has(t.id));
            setTeams(filtered);
            offlineStore.mirrorCloudSnapshot({ teams: filtered });
          });
          unsubScores = firebaseClient.observeGlobalScores((list) => {
            setGlobalScores(list);
            offlineStore.mirrorCloudSnapshot({ leaderboard: list });
          });
          unsubContribs = firebaseClient.observeTeamContributions((list) => {
            setTeamContributions(list);
            offlineStore.mirrorCloudSnapshot({ teamContributions: list });
          });
        })();
      } else {
        setIsOfflineMode(true);
        loadOfflineStoreState();
      }
    });

    return () => {
      cancelled = true;
      window.removeEventListener('popstate', handleLocationSync);
      window.removeEventListener('hashchange', handleLocationSync);
      cleanupCloudSubs();
      unsubAuth();
    };
  }, [navigate, reportCloudMetadata, toast]);

  // Live discovery of open Club Cloud Quiz, Arcade & Speaking rooms for BOTH signed-in & unsigned online guests
  useEffect(() => {
    if (!browserOnline || !firestoreConnected || !isFirestoreAvailable()) {
      setCloudQuizRooms([]);
      setCloudArcadeRooms([]);
      setCloudSpeakingRooms([]);
      return;
    }
    const unsubQuiz = firebaseClient.observeCloudQuizRooms(
      (list) => setCloudQuizRooms(list),
      () => setCloudQuizRooms([])
    );
    const unsubArcade = firebaseClient.observeCloudArcadeRooms(
      (list) => setCloudArcadeRooms(list),
      () => setCloudArcadeRooms([])
    );
    const unsubSpeaking = firebaseClient.observeCloudSpeakingRooms(
      (list) => setCloudSpeakingRooms(list),
      () => setCloudSpeakingRooms([])
    );
    return () => {
      unsubQuiz();
      unsubArcade();
      unsubSpeaking();
    };
  }, [browserOnline, firestoreConnected, user?.uid]);

  const setRoomBookmark = useCallback(
    (bookmark: ActiveRoomBookmark | null) => {
      if (!bookmark) {
        offlineStore.saveActiveRoomBookmark(null);
        setActiveRoomBookmarkState(null);
        return;
      }
      clearRoomClosed(closedRoomCodesRef.current, bookmark.roomCode);
      const stamped: ActiveRoomBookmark = {
        ...bookmark,
        ownerUid: bookmark.ownerUid ?? currentUid,
      };
      offlineStore.saveActiveRoomBookmark(stamped);
      setActiveRoomBookmarkState(stamped);
    },
    [currentUid]
  );

  const registerActiveSpeakingExit = useCallback(
    (handler: ((skipRemote?: boolean) => Promise<void> | void) | null) => {
      speakingExitHandlerRef.current = handler;
    },
    []
  );

  const ensureOnlineForCloudRoomJoin = useCallback(async () => {
    await assertCloudJoinOnline({
      browserOnline,
      testServerReachable: () => recheckCloudConnection(true),
    });
  }, [browserOnline, recheckCloudConnection]);

  // Cross-tab BroadcastChannel & Storage listener for local rooms, host arcade rooms, buzzer, & club chat
  useEffect(() => {
    const syncLocalRooms = () => {
      const snap = nearbySync.getSnapshot();
      setActiveArcadeRooms(Object.values(snap.arcadeRooms));
      setActiveHostArcadeRooms(Object.values(snap.hostArcadeRooms));

      const currentLocalArcade = hostArcadeRoomRef.current;
      if (currentLocalArcade && hostArcadeMode !== 'CLOUD' && !snap.hostArcadeRooms[currentLocalArcade.roomCode]) {
        const closedCode = currentLocalArcade.roomCode;
        markRoomClosed(closedRoomCodesRef.current, closedCode);
        if (
          activeRoomBookmarkRef.current?.kind === 'ARCADE' &&
          activeRoomBookmarkRef.current.roomCode === closedCode
        ) {
          setRoomBookmark(null);
        }
      }

      setHostArcadeRoom((prev) => {
        if (!prev || hostArcadeMode === 'CLOUD') return prev;
        const nextRoom = snap.hostArcadeRooms[prev.roomCode];
        if (!nextRoom) {
          toast(`Host closed Arcade room ${prev.roomCode}.`, 'info');
          delete prevArcadePlayersRef.current[prev.roomCode];
          return null;
        }
        if (nextRoom.hostUid !== currentUid && nextRoom.kickedUids?.includes(currentUid)) {
          markRoomClosed(closedRoomCodesRef.current, prev.roomCode);
          delete prevArcadePlayersRef.current[prev.roomCode];
          toast('You were removed from this Arcade room by the host.', 'info');
          return null;
        }
        const prevList = prevArcadePlayersRef.current[prev.roomCode] || [];
        const nextList = Object.values(nextRoom.players || {}).map((p) => ({
          playerUid: p.playerUid,
          nickname: p.nickname,
        }));
        if (nextRoom.hostUid === currentUid) {
          const departed = prevList.filter(
            (pp) => pp.playerUid !== currentUid && !nextList.some((np) => np.playerUid === pp.playerUid)
          );
          if (departed.length > 0) {
            pushHostDepartures(
              departed.map((d) => ({
                uid: d.playerUid,
                playerUid: d.playerUid,
                nickname: d.nickname,
                avatarColor: 'INDIGO',
                score: 0,
                streak: 0,
                lastAnswerIndex: -1,
                lastAnsweredQuestion: -1,
                lastAnswerCorrect: false,
                lastPointsEarned: 0,
              })),
              prev.roomCode
            );
          }
        }
        prevArcadePlayersRef.current[prev.roomCode] = nextList;
        return nextRoom;
      });

      if (snap.buzzer) {
        setTeamBuzzer((prev) => {
          if (!prev.open && prev.contextKey !== snap.buzzer?.contextKey) return prev;
          return {
            ...prev,
            activeBuzz:
              snap.buzzer && snap.buzzer.lockUntilMs > Date.now()
                ? {
                    teamId: snap.buzzer.teamId,
                    teamName: snap.buzzer.teamName,
                    playerUid: snap.buzzer.playerUid,
                    playerName: snap.buzzer.playerName,
                    avatarColor: snap.buzzer.avatarColor,
                    lockUntilMs: snap.buzzer.lockUntilMs,
                  }
                : null,
          };
        });
      } else {
        setTeamBuzzer((prev) => (prev.activeBuzz ? { ...prev, activeBuzz: null } : prev));
      }

      const currentLocalQuiz = roomSessionRef.current;
      if (currentLocalQuiz && currentLocalQuiz.mode === 'LOCAL' && !snap.rooms[currentLocalQuiz.roomCode]) {
        const closedCode = currentLocalQuiz.roomCode;
        markRoomClosed(closedRoomCodesRef.current, closedCode);
        if (
          activeRoomBookmarkRef.current?.kind === 'QUIZ' &&
          activeRoomBookmarkRef.current.roomCode === closedCode
        ) {
          setRoomBookmark(null);
        }
      }

      setRoomSession((prev) => {
        if (!prev || prev.mode !== 'LOCAL') return prev;
        const localRoom = snap.rooms[prev.roomCode];
        if (!localRoom) {
          toast('Host closed the local quiz room.', 'info');
          delete prevPlayersByRoomRef.current[prev.roomCode];
          return null;
        }
        if (!prev.isHost && localRoom.kickedUids?.includes(currentUidRef.current)) {
          markRoomClosed(closedRoomCodesRef.current, prev.roomCode);
          if (
            activeRoomBookmarkRef.current?.kind === 'QUIZ' &&
            activeRoomBookmarkRef.current.roomCode === prev.roomCode
          ) {
            setRoomBookmarkRef.current(null);
          }
          toast('You were removed from this room by the host.', 'info');
          delete prevPlayersByRoomRef.current[prev.roomCode];
          return null;
        }
        const nextPlayers = Object.values(localRoom.players || {}).sort(
          (a, b) => (b.score || 0) - (a.score || 0)
        );
        const prevPlayers = prevPlayersByRoomRef.current[prev.roomCode] || [];
        const departed = detectDepartedPlayers(
          prevPlayers,
          nextPlayers,
          prev.isHost,
          localRoom.hostUid
        );
        prevPlayersByRoomRef.current[prev.roomCode] = nextPlayers;
        if (departed.length > 0) {
          pushHostDepartures(departed, prev.roomCode);
        }
        return {
          ...prev,
          room: localRoom,
          players: nextPlayers,
          roomMessages: (localRoom.messages || []).filter((m) => !isSystemControlMessage(m.text)),
        };
      });

      const currentLocalSpeaking = speakingRoomRef.current;
      if (
        currentLocalSpeaking &&
        speakingRoomModeRef.current === 'LOCAL' &&
        !snap.speakingRooms[currentLocalSpeaking.roomCode]
      ) {
        const closedCode = currentLocalSpeaking.roomCode;
        markRoomClosed(closedRoomCodesRef.current, closedCode);
        if (
          activeRoomBookmarkRef.current?.kind === 'SPEAKING' &&
          activeRoomBookmarkRef.current.roomCode === closedCode
        ) {
          setRoomBookmark(null);
        }
      }

      setSpeakingRoom((prev) => {
        if (!prev || speakingRoomModeRef.current !== 'LOCAL') return prev;
        const nextLocal = snap.speakingRooms[prev.roomCode];
        if (!nextLocal) {
          toast(`Host closed Speaking room ${prev.roomCode}.`, 'info');
          return null;
        }
        if (nextLocal.hostUid !== currentUid && nextLocal.kickedUids?.includes(currentUid)) {
          markRoomClosed(closedRoomCodesRef.current, prev.roomCode);
          toast('You were removed from this Speaking room by the host.', 'info');
          return null;
        }
        return nextLocal;
      });
    };

    const unsub = nearbySync.subscribe((ev) => {
      if ((ev.type === 'CLUB_MESSAGE' || ev.type === 'SQUAD_MESSAGE') && ev.message) {
        const msg = ev.message;
        if (!isSystemControlMessage(msg.text)) {
          offlineStore.addLocalMessage(msg.teamId, msg);
          setMessagesByTeam((prev) => {
            const list = prev[msg.teamId] || offlineStore.getLocalMessages(msg.teamId);
            if (list.some((m) => m.id === msg.id)) return prev;
            return { ...prev, [msg.teamId]: [...list, msg].slice(-120) };
          });
        }
      }
      if (ev.type === 'CLUB_MESSAGE_PIN' && ev.teamId && ev.messageId && ev.fromTab !== nearbySync.tabId) {
        const updated = offlineStore.toggleLocalMessagePin(ev.teamId, ev.messageId, Boolean(ev.pinned));
        setMessagesByTeam((prev) => ({ ...prev, [ev.teamId!]: updated }));
      }
      if (ev.type === 'CLUB_MESSAGE_DELETE' && ev.teamId && ev.messageId && ev.fromTab !== nearbySync.tabId) {
        const updated = offlineStore.deleteLocalMessage(ev.teamId, ev.messageId);
        setMessagesByTeam((prev) => ({ ...prev, [ev.teamId!]: updated }));
      }
      if (ev.type === 'CLUB_CHANNEL_SYNC' && ev.fromTab !== nearbySync.tabId) {
        if (ev.clubAction === 'ADD' && ev.club) {
          setTeams(offlineStore.addLocalTeam(ev.club));
        } else if (ev.clubAction === 'REMOVE' && ev.clubId) {
          const cid = ev.clubId;
          setTeams(offlineStore.removeLocalTeam(cid));
          setMessagesByTeam((prev) => {
            const next = { ...prev };
            delete next[cid];
            return next;
          });
        } else if (ev.clubAction === 'RESTORE') {
          setTeams(offlineStore.restoreDefaultTeams());
        }
      }
      if (ev.type === 'TEAM_BUZZER' && ev.buzz && ev.fromTab !== nearbySync.tabId) {
        sfxRef.current.playBuzzer();
      }
      syncLocalRooms();
    });
    syncLocalRoomsRef.current = syncLocalRooms;

    return unsub;
  }, [currentUid, hostArcadeMode, pushHostDepartures, setRoomBookmark, toast]);

  // Keep activeTeamId reconciled with currently available club channels
  useEffect(() => {
    const clubChannels = teams.filter((t) => !t.name.toLowerCase().includes('squad'));
    const list = clubChannels.length > 0 ? clubChannels : teams;
    if (list.length === 0) {
      if (activeTeamId !== '') {
        setActiveTeamIdState('');
        offlineStore.setActiveTeamId('');
      }
      return;
    }
    if (!activeTeamId || !list.some((t) => t.id === activeTeamId)) {
      const fallbackId = list[0].id;
      setActiveTeamIdState(fallbackId);
      offlineStore.setActiveTeamId(fallbackId);
    }
  }, [activeTeamId, teams]);

  // Observe active team messages
  useEffect(() => {
    if (!activeTeamId) return;
    if (isOfflineMode) {
      const localMsgs = offlineStore
        .getLocalMessages(activeTeamId)
        .filter((m) => !isSystemControlMessage(m.text));
      setMessagesByTeam((prev) => ({ ...prev, [activeTeamId]: localMsgs }));
      return;
    }
    const unsub = firebaseClient.observeTeamMessages(activeTeamId, (msgs) => {
      setMessagesByTeam((prev) => ({
        ...prev,
        [activeTeamId]: msgs.filter((m) => !isSystemControlMessage(m.text)),
      }));
    });
    return unsub;
  }, [activeTeamId, isOfflineMode]);

  const toastRef = useRef(toast);
  toastRef.current = toast;
  const setRoomBookmarkRef = useRef(setRoomBookmark);
  setRoomBookmarkRef.current = setRoomBookmark;
  const reportCloudMetadataRef = useRef(reportCloudMetadata);
  reportCloudMetadataRef.current = reportCloudMetadata;
  const pushHostDeparturesRef = useRef(pushHostDepartures);
  pushHostDeparturesRef.current = pushHostDepartures;

  // Observe Cloud Host Arcade room & messages when hostArcadeMode === 'CLOUD'
  const cloudArcadeCode = hostArcadeMode === 'CLOUD' ? hostArcadeRoom?.roomCode || null : null;
  useEffect(() => {
    if (!cloudArcadeCode) return;
    const unsubRoom = firebaseClient.subscribeCloudArcadeRoom(
      cloudArcadeCode,
      (nextRoom) => {
        if (!nextRoom) {
          markRoomClosed(closedRoomCodesRef.current, cloudArcadeCode);
          toastRef.current(`Host closed Arcade room ${cloudArcadeCode}.`, 'info');
          delete prevArcadePlayersRef.current[cloudArcadeCode];
          if (
            activeRoomBookmarkRef.current?.kind === 'ARCADE' &&
            activeRoomBookmarkRef.current.roomCode === cloudArcadeCode
          ) {
            setRoomBookmarkRef.current(null);
          }
          setHostArcadeRoom(null);
          return;
        }
        if (!shouldAcceptRoomSnapshot({ roomCode: nextRoom.roomCode, closedCodes: closedRoomCodesRef.current })) {
          return;
        }
        setHostArcadeRoom((prev) => ({
          ...nextRoom,
          locked: prev?.locked ?? nextRoom.locked,
          messages: prev?.messages || [],
        }));
      },
      () => {
        setFirestoreConnected(false);
      },
      (meta) => reportCloudMetadataRef.current(meta)
    );
    const unsubMsgs = firebaseClient.subscribeCloudArcadeMessages(cloudArcadeCode, (msgs) => {
      if (!shouldAcceptRoomSnapshot({ roomCode: cloudArcadeCode, closedCodes: closedRoomCodesRef.current })) {
        return;
      }
      const control = parseQuizRoomControlState(msgs);
      const visibleMsgs = msgs.filter((m) => !isSystemControlMessage(m.text));
      const uid = firebaseClient.getCurrentUser()?.uid || currentUidRef.current;
      setHostArcadeRoom((prev) => {
        if (!prev || prev.roomCode !== cloudArcadeCode) return prev;
        if (prev.hostUid !== uid && control.kickedUids.has(uid)) {
          markRoomClosed(closedRoomCodesRef.current, cloudArcadeCode);
          if (
            activeRoomBookmarkRef.current?.kind === 'ARCADE' &&
            activeRoomBookmarkRef.current.roomCode === cloudArcadeCode
          ) {
            setRoomBookmarkRef.current(null);
          }
          toastRef.current('You were removed from this Arcade room by the host.', 'info');
          return null;
        }
        return { ...prev, locked: control.locked, messages: visibleMsgs };
      });
    });
    return () => {
      unsubRoom();
      unsubMsgs();
    };
  }, [cloudArcadeCode, arcadeRoomListenerEpoch]);

  // Observe Cloud quiz room snapshots when roomSession.mode === 'CLOUD'
  const cloudRoomCode = roomSession?.mode === 'CLOUD' ? roomSession.roomCode : null;
  const cloudHostUid = roomSession?.mode === 'CLOUD' ? roomSession.room?.hostUid : null;
  const cloudIsHost = Boolean(roomSession?.isHost);
  const cloudHostUidRef = useRef<string | null | undefined>(cloudHostUid);
  cloudHostUidRef.current = cloudHostUid;
  const cloudIsHostRef = useRef<boolean>(cloudIsHost);
  cloudIsHostRef.current = cloudIsHost;

  useEffect(() => {
    if (!cloudRoomCode) return;
    const unsubRoom = firebaseClient.observeRoom(
      cloudRoomCode,
      (room) => {
        if (!room) {
          markRoomClosed(closedRoomCodesRef.current, cloudRoomCode);
          toastRef.current('Host closed the quiz room.', 'info');
          delete prevPlayersByRoomRef.current[cloudRoomCode];
          if (
            activeRoomBookmarkRef.current?.kind === 'QUIZ' &&
            activeRoomBookmarkRef.current.roomCode === cloudRoomCode
          ) {
            setRoomBookmarkRef.current(null);
          }
          setRoomSession(null);
          return;
        }
        if (!shouldAcceptRoomSnapshot({ roomCode: room.roomCode, closedCodes: closedRoomCodesRef.current })) {
          return;
        }
        setRoomSession((prev) =>
          prev && prev.roomCode === cloudRoomCode
            ? {
                ...prev,
                room: {
                  ...room,
                  locked: Boolean(prev.room?.locked),
                },
              }
            : prev
        );
      },
      () => {
        setFirestoreConnected(false);
      },
      (meta) => reportCloudMetadataRef.current(meta)
    );

    const unsubMsgs = firebaseClient.observeRoomMessages(
      cloudRoomCode,
      (msgs) => {
        if (!shouldAcceptRoomSnapshot({ roomCode: cloudRoomCode, closedCodes: closedRoomCodesRef.current })) {
          return;
        }
        const control = parseQuizRoomControlState(msgs);
        if (!cloudIsHostRef.current && control.kickedUids.has(currentUidRef.current)) {
          markRoomClosed(closedRoomCodesRef.current, cloudRoomCode);
          delete prevPlayersByRoomRef.current[cloudRoomCode];
          if (
            activeRoomBookmarkRef.current?.kind === 'QUIZ' &&
            activeRoomBookmarkRef.current.roomCode === cloudRoomCode
          ) {
            setRoomBookmarkRef.current(null);
          }
          toastRef.current('You were removed from this room by the host.', 'info');
          setRoomSession(null);
          return;
        }
        const visibleMsgs = msgs.filter((m) => !isSystemControlMessage(m.text));
        setRoomSession((prev) => {
          if (!prev || prev.roomCode !== cloudRoomCode) return prev;
          const nextRoom =
            prev.room && Boolean(prev.room.locked) !== control.locked
              ? { ...prev.room, locked: control.locked }
              : prev.room;
          return { ...prev, room: nextRoom, roomMessages: visibleMsgs };
        });
      },
      () => {
        setFirestoreConnected(false);
      }
    );

    const unsubPlayers = firebaseClient.observeRoomPlayers(
      cloudRoomCode,
      cloudHostUidRef.current || '',
      (players, meta) => {
        if (!shouldAcceptRoomSnapshot({ roomCode: cloudRoomCode, closedCodes: closedRoomCodesRef.current })) {
          return;
        }
        if (!meta?.fromCache) {
          const prevPlayers = prevPlayersByRoomRef.current[cloudRoomCode] || [];
          const departed = detectDepartedPlayers(
            prevPlayers,
            players,
            cloudIsHostRef.current,
            cloudHostUidRef.current || ''
          );
          prevPlayersByRoomRef.current[cloudRoomCode] = players;
          if (departed.length > 0) {
            pushHostDeparturesRef.current(departed, cloudRoomCode);
          }
        }
        setRoomSession((prev) =>
          prev && prev.roomCode === cloudRoomCode ? { ...prev, players } : prev
        );
      },
      () => {
        setFirestoreConnected(false);
      }
    );

    return () => {
      unsubRoom();
      unsubMsgs();
      unsubPlayers();
    };
  }, [cloudRoomCode, quizRoomListenerEpoch]);

  // Observe Cloud Speaking Room snapshots when speakingRoomMode === 'CLOUD'
  const cloudSpeakingCode = speakingRoomMode === 'CLOUD' ? speakingRoom?.roomCode || null : null;
  useEffect(() => {
    if (!cloudSpeakingCode) return;
    return firebaseClient.subscribeCloudSpeakingRoom(
      cloudSpeakingCode,
      (nextRoom) => {
        if (!nextRoom) {
          markRoomClosed(closedRoomCodesRef.current, cloudSpeakingCode);
          toastRef.current(`Host closed Speaking room ${cloudSpeakingCode}.`, 'info');
          if (
            activeRoomBookmarkRef.current?.kind === 'SPEAKING' &&
            activeRoomBookmarkRef.current.roomCode === cloudSpeakingCode
          ) {
            setRoomBookmarkRef.current(null);
          }
          setSpeakingRoom(null);
          return;
        }
        if (!shouldAcceptRoomSnapshot({ roomCode: nextRoom.roomCode, closedCodes: closedRoomCodesRef.current })) {
          return;
        }
        const control = parseSpeakingRoomControlState(nextRoom.turns, nextRoom.hostUid);
        const uid = firebaseClient.getCurrentUser()?.uid || currentUidRef.current;
        if (nextRoom.hostUid !== uid && control.kickedUids.has(uid)) {
          markRoomClosed(closedRoomCodesRef.current, cloudSpeakingCode);
          if (
            activeRoomBookmarkRef.current?.kind === 'SPEAKING' &&
            activeRoomBookmarkRef.current.roomCode === cloudSpeakingCode
          ) {
            setRoomBookmarkRef.current(null);
          }
          toastRef.current('You were removed from this Speaking room by the host.', 'info');
          setSpeakingRoom(null);
          return;
        }
        setSpeakingRoom({ ...nextRoom, locked: control.locked });
      },
      () => {
        setFirestoreConnected(false);
      },
      (meta) => reportCloudMetadataRef.current(meta)
    );
  }, [cloudSpeakingCode, speakingRoomListenerEpoch]);

  const setActiveTeamId = useCallback((teamId: string) => {
    setActiveTeamIdState(teamId);
    offlineStore.setActiveTeamId(teamId);
  }, []);

  const recordStickerUsed = useCallback((stickerId: string) => {
    const updated = offlineStore.pushRecentSticker(stickerId);
    setRecentStickers(updated);
  }, []);

  const signInWithGoogle = useCallback(
    async (stayOnCurrentRoute = false) => {
      manualSignedOutRef.current = false;
      const shouldPreserveOwner =
        stayOnCurrentRoute &&
        (route === OWNER_ROUTE_ID ||
          (typeof window !== 'undefined' &&
            isHiddenOwnerPath(window.location.pathname, window.location.hash)));
      if (shouldPreserveOwner) {
        writePendingRoute(OWNER_ROUTE_ID);
      }
      try {
        await firebaseClient.signInWithGoogle();
        writePendingRoute(null);
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (!/redirecting/i.test(msg)) {
          writePendingRoute(null);
        }
        throw err;
      }
      offlineStore.setSessionMode('CLOUD');
      setSavedSessionMode('CLOUD');
      toast('Signed in with Google! Cloud Sync is now active.', 'info');
      if (!stayOnCurrentRoute) {
        navigate('home');
      }
    },
    [navigate, route, toast]
  );

  const signInWithGoogleRedirect = useCallback(async () => {
    if (
      route === OWNER_ROUTE_ID ||
      (typeof window !== 'undefined' &&
        isHiddenOwnerPath(window.location.pathname, window.location.hash))
    ) {
      writePendingRoute(OWNER_ROUTE_ID);
    }
    await firebaseClient.signInWithGoogleRedirect();
  }, [route]);

  const enqueueCloudMutation = useCallback(
    async <T extends Record<string, unknown>>(params: {
      type: PendingSyncMutation['type'];
      payload: T;
      dedupeKey?: string;
    }) => {
      if (!user?.uid || isOfflineMode) return;
      const mut = createPendingMutation({
        type: params.type,
        userUid: user.uid,
        payload: params.payload,
        dedupeKey: params.dedupeKey,
      });
      const updated = await idbStorage.enqueuePendingMutation(mut);
      setPendingSyncCount(updated.length);
      setStorageDiagnostics((prev) => ({ ...prev, pendingMutations: updated.length }));
    },
    [isOfflineMode, user?.uid]
  );

  const executePendingMutation = useCallback(async (item: PendingSyncMutation) => {
    const p = item.payload || {};
    switch (item.type) {
      case 'UPDATE_LEARNING_LEVEL':
        await firebaseClient.updateLearningLevel(String(p.level || 'B1'));
        break;
      case 'UPDATE_DISPLAY_NAME':
        await firebaseClient.updateDisplayName(String(p.displayName || 'Lingo Member'));
        break;
      case 'UPDATE_SOUND_PREFS':
        await firebaseClient.updateSoundPreferences({
          sfxMuted: typeof p.sfxMuted === 'boolean' ? p.sfxMuted : undefined,
          sfxVolume: typeof p.sfxVolume === 'number' ? p.sfxVolume : undefined,
        });
        break;
      case 'UPDATE_REDUCE_EFFECTS':
        await firebaseClient.updateReduceEffects(Boolean(p.reduceEffects));
        break;
      case 'PIN_EVIDENCE':
        await firebaseClient.togglePinEvidence(String(p.cardId || ''), Boolean(p.pinned));
        break;
      case 'CARD_MASTERY': {
        const state = p.state as CardMasteryState;
        await firebaseClient.saveCardMastery(state, String(p.deckId || 'default'));
        const delta = Number(p.cardsMasteredDelta || 0);
        if (delta !== 0) {
          await firebaseClient.awardProgress({ cardsMasteredDelta: delta });
        }
        break;
      }
      case 'AUDIOBOOK_CHAPTER':
        await firebaseClient.markAudiobookChapterDone(String(p.chapterKey || ''));
        break;
      case 'WEEKLY_WORDS': {
        await firebaseClient.updateWeeklyWordMastery(
          Number(p.weekNumber || 1),
          Array.isArray(p.masteredWordIds) ? (p.masteredWordIds as string[]) : []
        );
        const wDelta = Number(p.weeklyWordsDelta || 0);
        if (wDelta !== 0) {
          await firebaseClient.awardProgress({ weeklyWordsMasteredDelta: wDelta });
        }
        break;
      }
      case 'WEEKLY_SESSION':
        await firebaseClient.updateWeeklyWordMastery(
          Number(p.weekNumber || 1),
          Array.isArray(p.mergedWords) ? (p.mergedWords as string[]) : []
        );
        await firebaseClient.markWeeklySessionComplete(
          Number(p.weekNumber || 1),
          Number(p.sessionNumber || 1),
          false
        );
        break;
      case 'WEEKLY_GAME':
        await firebaseClient.recordWeeklyGamePlayed(Number(p.weekNumber || 1));
        break;
      case 'AWARD_ACTIVITY': {
        const data = p as unknown as AwardActivityQueuePayload;
        await firebaseClient.awardProgress(data.progressArgs);
        await firebaseClient.logSessionRecord(data.sessionEntry);
        if (data.leaderboardScore) {
          await firebaseClient.publishScoreRecord(data.leaderboardScore);
        }
        if (data.teamContribution) {
          await firebaseClient.addTeamContribution(data.teamContribution);
        }
        break;
      }
      case 'SEND_CLUB_MESSAGE':
        await firebaseClient.sendTeamMessage({
          teamId: String(p.teamId || ''),
          senderName: String(p.senderName || 'Player'),
          senderTeamName: String(p.senderTeamName || ''),
          text: String(p.text || ''),
          pinned: Boolean(p.pinned),
        });
        break;
    }
  }, []);

  const flushPendingSyncQueue = useCallback(async (): Promise<number> => {
    if (flushingQueueRef.current || isOfflineMode || !user?.uid || !browserOnline || !firestoreConnected) {
      return 0;
    }
    const queue = await idbStorage.getPendingMutations();
    if (queue.length === 0) {
      setPendingSyncCount(0);
      return 0;
    }

    flushingQueueRef.current = true;
    try {
      const outcome = await trackCloudSync(() =>
        processMutationQueue(queue, user.uid, executePendingMutation)
      );
      await idbStorage.replacePendingMutations(outcome.remaining);
      await refreshStorageDiagnostics();
      if (outcome.flushedIds.length > 0) {
        toast(uiStrings.sync.queueFlushedToast(outcome.flushedIds.length), 'info');
      }
      return outcome.flushedIds.length;
    } catch {
      return 0;
    } finally {
      flushingQueueRef.current = false;
    }
  }, [
    browserOnline,
    executePendingMutation,
    firestoreConnected,
    isOfflineMode,
    refreshStorageDiagnostics,
    toast,
    trackCloudSync,
    uiStrings.sync,
    user?.uid,
  ]);

  useEffect(() => {
    if (browserOnline && firestoreConnected && !isOfflineMode && user?.uid && pendingSyncCount > 0) {
      void flushPendingSyncQueue();
    }
  }, [browserOnline, firestoreConnected, flushPendingSyncQueue, isOfflineMode, pendingSyncCount, user?.uid]);

  const toggleSfxMuted = useCallback(() => {
    const nextMuted = sfx.toggleMute();
    setProfile((prev) => {
      const next = { ...prev, sfxMuted: nextMuted };
      offlineStore.saveProfile(next);
      return next;
    });
    if (!isOfflineMode) {
      if (!browserOnline || !firestoreConnected) {
        void enqueueCloudMutation({
          type: 'UPDATE_SOUND_PREFS',
          dedupeKey: 'sound_muted',
          payload: { sfxMuted: nextMuted },
        });
      } else {
        void firebaseClient.updateSoundPreferences({ sfxMuted: nextMuted }).catch((err) => {
          if (isTransientNetworkOrOfflineError(err)) {
            setFirestoreConnected(false);
            void enqueueCloudMutation({
              type: 'UPDATE_SOUND_PREFS',
              dedupeKey: 'sound_muted',
              payload: { sfxMuted: nextMuted },
            });
          }
        });
      }
    }
    toast(nextMuted ? 'Sound effects muted' : 'Sound effects enabled', 'info');
  }, [browserOnline, enqueueCloudMutation, firestoreConnected, isOfflineMode, sfx, toast]);

  const setSfxVolume = useCallback(
    (volume: number) => {
      const clamped = Math.max(0, Math.min(100, Math.round(Number(volume) || 0)));
      sfx.setVolume(clamped);
      setProfile((prev) => {
        const next = { ...prev, sfxVolume: clamped };
        offlineStore.saveProfile(next);
        return next;
      });
      if (!isOfflineMode) {
        if (!browserOnline || !firestoreConnected) {
          void enqueueCloudMutation({
            type: 'UPDATE_SOUND_PREFS',
            dedupeKey: 'sound_volume',
            payload: { sfxVolume: clamped },
          });
        } else {
          void firebaseClient.updateSoundPreferences({ sfxVolume: clamped }).catch((err) => {
            if (isTransientNetworkOrOfflineError(err)) {
              setFirestoreConnected(false);
              void enqueueCloudMutation({
                type: 'UPDATE_SOUND_PREFS',
                dedupeKey: 'sound_volume',
                payload: { sfxVolume: clamped },
              });
            }
          });
        }
      }
    },
    [browserOnline, enqueueCloudMutation, firestoreConnected, isOfflineMode, sfx]
  );

  const restoredRoomKeyRef = useRef<string>('');

  const cleanupQuizSessionSnapshot = useCallback(
    async (qs: RoomSession, skipRemote = false) => {
      markRoomClosed(closedRoomCodesRef.current, qs.roomCode);
      delete prevPlayersByRoomRef.current[qs.roomCode];
      setRoomSession((prev) => (prev?.roomCode === qs.roomCode ? null : prev));
      setHostAlerts((prev) => prev.filter((a) => a.roomCode !== qs.roomCode));
      if (
        activeRoomBookmarkRef.current?.kind === 'QUIZ' &&
        activeRoomBookmarkRef.current.roomCode === qs.roomCode
      ) {
        setRoomBookmark(null);
      }
      if (skipRemote) return;
      try {
        if (qs.mode === 'LOCAL') {
          if (qs.isHost) nearbySync.closeLocalQuizRoom(qs.roomCode);
          else nearbySync.leaveLocalQuizRoom({ roomCode: qs.roomCode, playerUid: currentUid });
        } else {
          if (qs.isHost) await firebaseClient.deleteQuizRoom(qs.roomCode);
          else await firebaseClient.leaveRoomPlayer({ roomCode: qs.roomCode, actorUid: currentUid });
        }
      } catch {
        // Already exited & marked closed locally
      }
    },
    [currentUid, setRoomBookmark]
  );

  const cleanupArcadeSessionSnapshot = useCallback(
    async (ar: HostArcadeRoom, mode: 'LOCAL' | 'CLOUD', skipRemote = false) => {
      markRoomClosed(closedRoomCodesRef.current, ar.roomCode);
      delete prevArcadePlayersRef.current[ar.roomCode];
      setHostArcadeRoom((prev) => (prev?.roomCode === ar.roomCode ? null : prev));
      if (
        activeRoomBookmarkRef.current?.kind === 'ARCADE' &&
        activeRoomBookmarkRef.current.roomCode === ar.roomCode
      ) {
        setRoomBookmark(null);
      }
      if (skipRemote) return;
      const isHost = ar.hostUid === currentUid;
      try {
        if (mode === 'CLOUD') {
          if (isHost) await firebaseClient.closeCloudArcadeRoom(ar.roomCode);
          else await firebaseClient.leaveCloudArcadePlayer({ roomCode: ar.roomCode, actorUid: currentUid });
        } else if (isHost) {
          nearbySync.closeHostArcadeRoom(ar.roomCode);
        } else {
          nearbySync.leaveHostArcadeRoom({ roomCode: ar.roomCode, playerUid: currentUid });
        }
      } catch {
        // Already exited & marked closed locally
      }
    },
    [currentUid, setRoomBookmark]
  );

  const cleanupSpeakingSessionSnapshot = useCallback(
    async (sr: LocalSpeakingRoom, mode: 'LOCAL' | 'CLOUD', skipRemote = false) => {
      markRoomClosed(closedRoomCodesRef.current, sr.roomCode);
      setSpeakingRoom((prev) => (prev?.roomCode === sr.roomCode ? null : prev));
      if (
        activeRoomBookmarkRef.current?.kind === 'SPEAKING' &&
        activeRoomBookmarkRef.current.roomCode === sr.roomCode
      ) {
        setRoomBookmark(null);
      }
      if (speakingExitHandlerRef.current) {
        await Promise.resolve(speakingExitHandlerRef.current(true)).catch(() => {});
      }
      if (skipRemote) return;
      const isHost = sr.hostUid === currentUid;
      try {
        if (mode === 'CLOUD') {
          if (isHost) await firebaseClient.deleteCloudSpeakingRoom(sr.roomCode);
          else await firebaseClient.leaveCloudSpeakingPlayer({ roomCode: sr.roomCode, actorUid: currentUid });
        } else {
          nearbySync.leaveSpeakingRoom({ roomCode: sr.roomCode, playerUid: currentUid });
        }
      } catch {
        // Ignore cleanup errors
      }
    },
    [currentUid, setRoomBookmark]
  );

  const cleanupBookmarkOnlySpeaking = useCallback(
    async (excludeCode = '', skipRemote = false) => {
      const bm = activeRoomBookmarkRef.current;
      if (!bm || bm.kind !== 'SPEAKING') return;
      if (excludeCode && bm.roomCode === excludeCode) return;
      markRoomClosed(closedRoomCodesRef.current, bm.roomCode);
      setRoomBookmark(null);
      if (skipRemote) return;
      try {
        if (bm.mode === 'LOCAL') {
          nearbySync.leaveSpeakingRoom({ roomCode: bm.roomCode, playerUid: currentUid });
        } else if (bm.isHost && firebaseClient.isSignedIn()) {
          await firebaseClient.deleteCloudSpeakingRoom(bm.roomCode);
        } else {
          await firebaseClient.leaveCloudSpeakingPlayer({ roomCode: bm.roomCode, actorUid: currentUid });
        }
      } catch {
        // Ignore cleanup errors
      }
    },
    [currentUid, setRoomBookmark]
  );

  const prepareEnterRoomSession = useCallback(
    async (kind: 'QUIZ' | 'ARCADE' | 'SPEAKING', nextCode?: string) => {
      const cleanNext = String(nextCode || '').trim().toUpperCase();
      const tasks: Promise<unknown>[] = [];
      const curQuiz = roomSessionRef.current;
      if (curQuiz && (kind !== 'QUIZ' || !cleanNext || curQuiz.roomCode !== cleanNext)) {
        tasks.push(cleanupQuizSessionSnapshot(curQuiz));
      }
      const curArcade = hostArcadeRoomRef.current;
      if (curArcade && (kind !== 'ARCADE' || !cleanNext || curArcade.roomCode !== cleanNext)) {
        tasks.push(cleanupArcadeSessionSnapshot(curArcade, hostArcadeModeRef.current));
      }
      const curSpeaking = speakingRoomRef.current;
      if (curSpeaking && (kind !== 'SPEAKING' || !cleanNext || curSpeaking.roomCode !== cleanNext)) {
        tasks.push(cleanupSpeakingSessionSnapshot(curSpeaking, speakingRoomModeRef.current));
      } else if (kind !== 'SPEAKING' || !cleanNext) {
        tasks.push(cleanupBookmarkOnlySpeaking(kind === 'SPEAKING' ? cleanNext : ''));
      }
      if (tasks.length > 0) {
        await Promise.allSettled(tasks);
      }
    },
    [cleanupArcadeSessionSnapshot, cleanupBookmarkOnlySpeaking, cleanupQuizSessionSnapshot, cleanupSpeakingSessionSnapshot]
  );

  const recordCurrentVisitorVisit = useCallback(
    async (override?: {
      displayName?: string;
      route?: AppRoute;
      cefrLevel?: string;
      authModeOverride?: 'GOOGLE' | 'LOCAL';
    }) => {
      const targetRoute = override?.route ?? route;
      if (targetRoute === OWNER_ROUTE_ID) return;

      const effectiveAuthMode: 'GOOGLE' | 'LOCAL' =
        override?.authModeOverride || (user?.uid && !isOfflineMode ? 'GOOGLE' : 'LOCAL');
      const visitorId = effectiveAuthMode === 'GOOGLE' ? user?.uid || '' : guestActorId;
      if (!visitorId) return;

      const dateKey = formatVisitDateKey();
      const rawProfileName = (profileRef.current.displayName ?? '').trim();
      const storedGuestName = effectiveAuthMode === 'LOCAL' ? readStoredGuestWrittenName() : '';
      const displayName =
        effectiveAuthMode === 'LOCAL'
          ? pickPreferredVisitorDisplayName(
              override?.displayName,
              !isGenericVisitorName(rawProfileName) ? rawProfileName : storedGuestName,
              rawProfileName || 'Local Explorer'
            )
          : (override?.displayName ?? rawProfileName).trim();

      // Wait until a signed-out visitor either enters a real name or leaves the auth screen
      // so we do not prematurely log generic "Offline Explorer" before they finish typing.
      if (
        effectiveAuthMode === 'LOCAL' &&
        !override &&
        targetRoute === 'auth' &&
        isGenericVisitorName(displayName)
      ) {
        return;
      }

      if (effectiveAuthMode === 'LOCAL' && !isGenericVisitorName(displayName)) {
        writeStoredGuestWrittenName(displayName);
      }

      const cefrLevel = String(override?.cefrLevel ?? profileRef.current.learningLevel ?? 'B1');
      const sig = `${dateKey}:${effectiveAuthMode}:${visitorId}:${displayName}:${targetRoute}:${cefrLevel}`;
      const nowMs = Date.now();
      if (
        !override &&
        lastVisitSigRef.current.sig === sig &&
        nowMs - lastVisitSigRef.current.atMs < 5 * 60 * 1000
      ) {
        return;
      }

      const payload = {
        authMode: effectiveAuthMode,
        visitorId,
        email: effectiveAuthMode === 'GOOGLE' ? user?.email || '' : '',
        displayName,
        cefrLevel,
        lastRoute: targetRoute,
        nowMs,
      };

      const savePendingVisit = () => {
        try {
          if (typeof localStorage !== 'undefined') {
            localStorage.setItem('lingoclub_v1_pending_visit', JSON.stringify(payload));
          }
        } catch {
          // Ignore storage errors
        }
      };

      if (!browserOnline || !firestoreConnected || !isFirestoreAvailable()) {
        try {
          await firebaseClient.recordVisitorCheckIn(payload);
        } catch {
          // Recorded locally; queue for cloud if Firestore is active
        }
        lastVisitSigRef.current = { sig, atMs: nowMs };
        if (isFirestoreAvailable()) {
          savePendingVisit();
        }
        return;
      }

      try {
        const savedId = await firebaseClient.recordVisitorCheckIn(payload);
        if (savedId) {
          lastVisitSigRef.current = { sig, atMs: nowMs };
          try {
            if (typeof localStorage !== 'undefined') {
              localStorage.removeItem('lingoclub_v1_pending_visit');
            }
          } catch {
            // Ignore storage errors
          }
        }
      } catch (err) {
        if (isTransientNetworkOrOfflineError(err)) {
          savePendingVisit();
        }
      }
    },
    [browserOnline, firestoreConnected, guestActorId, isOfflineMode, route, user?.email, user?.uid]
  );

  // Sync Gmail OAuth token state & check whether today's daily digest is pending for the site owner
  useEffect(() => {
    setGmailConnected(firebaseClient.hasGmailAccessToken());
    const unsub = firebaseClient.subscribeGmailTokenState(setGmailConnected);
    return unsub;
  }, [user?.uid]);

  useEffect(() => {
    if (!isSiteOwner) {
      setDailyDigestPending(false);
      return;
    }
    let cancelled = false;
    void firebaseClient
      .fetchVisitorDigests(10)
      .then((list) => {
        if (!cancelled) {
          setDailyDigestPending(isDailyDigestPending(formatVisitDateKey(), list));
        }
      })
      .catch(() => {
        // Leave pending indicator unchanged on transient fetch errors
      });
    return () => {
      cancelled = true;
    };
  }, [browserOnline, firestoreConnected, isSiteOwner]);

  // Automatic daily visitor check-in (both Google Auth email & Local non-signed-in display name)
  useEffect(() => {
    if (!authReady) return;
    const timer = setTimeout(() => {
      void recordCurrentVisitorVisit();
    }, 350);
    return () => clearTimeout(timer);
  }, [authReady, recordCurrentVisitorVisit, route, user?.uid, isOfflineMode]);

  // Flush queued offline visitor check-in once connectivity returns
  useEffect(() => {
    if (!authReady || !browserOnline || !firestoreConnected || !isFirestoreAvailable()) return;
    try {
      if (typeof localStorage === 'undefined') return;
      const raw = localStorage.getItem('lingoclub_v1_pending_visit');
      if (!raw) return;
      const pending = JSON.parse(raw) as {
        authMode: 'GOOGLE' | 'LOCAL';
        visitorId: string;
        email?: string;
        displayName?: string;
        cefrLevel?: string;
        lastRoute?: string;
        nowMs?: number;
      };
      if (pending.authMode === 'GOOGLE' && !user?.uid) return;
      if (pending.authMode === 'LOCAL' && user?.uid) return;
      void firebaseClient
        .recordVisitorCheckIn(pending)
        .then((saved) => {
          if (saved && typeof localStorage !== 'undefined') {
            localStorage.removeItem('lingoclub_v1_pending_visit');
          }
        })
        .catch(() => {});
    } catch {
      // Ignore malformed stored item
    }
  }, [authReady, browserOnline, firestoreConnected, user?.uid]);

  const enterOfflineMode = useCallback(
    (name?: string) => {
      manualSignedOutRef.current = false;
      const cleanName =
        (name || '').trim().slice(0, 40) ||
        (!isGenericVisitorName(profile.displayName) ? profile.displayName : '') ||
        readStoredGuestWrittenName() ||
        uiStrings.auth.defaultOfflineName;
      if (!isGenericVisitorName(cleanName)) {
        writeStoredGuestWrittenName(cleanName);
      }
      const next = {
        ...offlineStore.getProfile(cleanName),
        displayName: cleanName,
        sfxMuted: sfx.muted,
        sfxVolume: sfx.volume,
      };
      if (roomSessionRef.current?.mode === 'CLOUD') {
        void cleanupQuizSessionSnapshot(roomSessionRef.current, !firebaseClient.isSignedIn());
      }
      if (hostArcadeRoomRef.current && hostArcadeModeRef.current === 'CLOUD') {
        void cleanupArcadeSessionSnapshot(hostArcadeRoomRef.current, 'CLOUD', !firebaseClient.isSignedIn());
      }
      if (speakingRoomRef.current && speakingRoomModeRef.current === 'CLOUD') {
        void cleanupSpeakingSessionSnapshot(speakingRoomRef.current, 'CLOUD', !firebaseClient.isSignedIn());
      }
      if (activeRoomBookmarkRef.current?.mode === 'CLOUD') {
        setRoomBookmark(null);
      }
      if (firebaseClient.isSignedIn()) {
        void firebaseClient.signOut().catch(() => {});
      }
      restoredRoomKeyRef.current = '';
      setHostAlerts([]);
      offlineStore.saveProfile(next);
      offlineStore.setSessionMode('OFFLINE');
      setSavedSessionMode('OFFLINE');
      profileRef.current = next;
      setProfile(next);
      setIsOfflineMode(true);
      void recordCurrentVisitorVisit({
        displayName: cleanName,
        route: 'home',
        cefrLevel: next.learningLevel,
        authModeOverride: 'LOCAL',
      });
      toast(
        isArabic
          ? `يا أهلاً ${cleanName}! النادي المحلي جاهز.`
          : `Welcome, ${cleanName}! Offline Club ready.`,
        'info'
      );
      navigate('home');
    },
    [
      cleanupArcadeSessionSnapshot,
      cleanupQuizSessionSnapshot,
      cleanupSpeakingSessionSnapshot,
      isArabic,
      navigate,
      profile.displayName,
      recordCurrentVisitorVisit,
      setRoomBookmark,
      sfx,
      toast,
      uiStrings.auth.defaultOfflineName,
    ]
  );

  const signOut = useCallback(
    async (stayOnCurrentRoute = false) => {
      manualSignedOutRef.current = !stayOnCurrentRoute;
      offlineStore.setSessionMode(null);
      setSavedSessionMode(null);
      const cleanupTasks: Promise<unknown>[] = [];
      if (roomSessionRef.current) {
        cleanupTasks.push(cleanupQuizSessionSnapshot(roomSessionRef.current));
      }
      if (hostArcadeRoomRef.current) {
        cleanupTasks.push(cleanupArcadeSessionSnapshot(hostArcadeRoomRef.current, hostArcadeModeRef.current));
      }
      if (speakingRoomRef.current) {
        cleanupTasks.push(cleanupSpeakingSessionSnapshot(speakingRoomRef.current, speakingRoomModeRef.current));
      } else {
        cleanupTasks.push(cleanupBookmarkOnlySpeaking());
      }
      if (cleanupTasks.length > 0) {
        await Promise.allSettled(cleanupTasks);
      }
      if (!isOfflineMode || firebaseClient.isSignedIn()) {
        await firebaseClient.signOut().catch(() => {});
      }
      restoredRoomKeyRef.current = '';
      seenDeparturesRef.current.clear();
      closedRoomCodesRef.current.clear();
      prevPlayersByRoomRef.current = {};
      prevArcadePlayersRef.current = {};
      setIsOfflineMode(true);
      setRoomSession(null);
      setHostArcadeRoom(null);
      setSpeakingRoom(null);
      setHostAlerts([]);
      offlineStore.saveActiveRoomBookmark(null);
      setActiveRoomBookmarkState(null);
      toast(isArabic ? 'تم تسجيل الخروج بنجاح.' : 'Signed out cleanly.', 'info');
      if (!stayOnCurrentRoute) {
        navigate('auth');
      }
    },
    [
      cleanupArcadeSessionSnapshot,
      cleanupBookmarkOnlySpeaking,
      cleanupQuizSessionSnapshot,
      cleanupSpeakingSessionSnapshot,
      isArabic,
      isOfflineMode,
      navigate,
      toast,
    ]
  );

  const syncSignedOutPlayerName = useCallback(
    (rawName: string, targetRoute?: AppRoute) => {
      if (!isOfflineMode && firebaseClient.isSignedIn()) return;
      const clean = String(rawName || '').trim().slice(0, 40);
      if (!clean || isGenericVisitorName(clean)) return;
      writeStoredGuestWrittenName(clean);
      if (isGenericVisitorName(profileRef.current.displayName)) {
        const updated = { ...profileRef.current, displayName: clean };
        profileRef.current = updated;
        offlineStore.saveProfile(updated);
        setProfile(updated);
      }
      void recordCurrentVisitorVisit({
        displayName: clean,
        route: targetRoute ?? route,
        authModeOverride: 'LOCAL',
      });
    },
    [isOfflineMode, recordCurrentVisitorVisit, route]
  );

  const updateDisplayName = useCallback(
    (name: string) => {
      const clean = name.trim().slice(0, 40) || uiStrings.auth.defaultOfflineName;
      if (isOfflineMode && !isGenericVisitorName(clean)) {
        writeStoredGuestWrittenName(clean);
      }
      const updated = { ...profileRef.current, displayName: clean };
      profileRef.current = updated;
      setProfile((prev) => {
        const next = { ...prev, displayName: clean };
        offlineStore.saveProfile(next);
        return next;
      });
      if (!isOfflineMode) {
        if (!browserOnline || !firestoreConnected) {
          void enqueueCloudMutation({
            type: 'UPDATE_DISPLAY_NAME',
            dedupeKey: 'display_name',
            payload: { displayName: clean },
          });
        } else {
          void firebaseClient.updateDisplayName(clean).catch((err) => {
            if (isTransientNetworkOrOfflineError(err)) {
              setFirestoreConnected(false);
              void enqueueCloudMutation({
                type: 'UPDATE_DISPLAY_NAME',
                dedupeKey: 'display_name',
                payload: { displayName: clean },
              });
            }
          });
        }
      }
      void recordCurrentVisitorVisit({ displayName: clean });
      toast(
        isArabic ? `تم تحديث الاسم إلى ${clean}` : `Display name updated to ${clean}`,
        'info'
      );
    },
    [
      browserOnline,
      enqueueCloudMutation,
      firestoreConnected,
      isArabic,
      isOfflineMode,
      recordCurrentVisitorVisit,
      toast,
      uiStrings.auth.defaultOfflineName,
    ]
  );

  const setLearningLevel = useCallback(
    async (level: CefrLevel | string) => {
      const next = { ...profileRef.current, learningLevel: level };
      profileRef.current = next;
      offlineStore.saveProfile(next);
      setProfile(next);
      if (!isOfflineMode) {
        if (!browserOnline || !firestoreConnected) {
          await enqueueCloudMutation({
            type: 'UPDATE_LEARNING_LEVEL',
            dedupeKey: 'learning_level',
            payload: { level },
          });
        } else {
          try {
            await firebaseClient.updateLearningLevel(level);
          } catch (err) {
            if (isTransientNetworkOrOfflineError(err)) {
              setFirestoreConnected(false);
              await enqueueCloudMutation({
                type: 'UPDATE_LEARNING_LEVEL',
                dedupeKey: 'learning_level',
                payload: { level },
              });
            } else {
              throw err;
            }
          }
        }
      }
      toast(
        isArabic ? `تم تغيير مستوى CEFR إلى ${level}` : `Active CEFR Level switched to ${level}`,
        'info'
      );
    },
    [browserOnline, enqueueCloudMutation, firestoreConnected, isArabic, isOfflineMode, toast]
  );

  const toggleReduceEffects = useCallback(() => {
    const next = !reduceEffects;
    setReduceEffects(next);
    offlineStore.setReduceEffects(next);
    setProfile((p) => {
      const updated = { ...p, reduceEffects: next };
      offlineStore.saveProfile(updated);
      return updated;
    });
    if (!isOfflineMode) {
      if (!browserOnline || !firestoreConnected) {
        void enqueueCloudMutation({
          type: 'UPDATE_REDUCE_EFFECTS',
          dedupeKey: 'reduce_effects',
          payload: { reduceEffects: next },
        });
      } else {
        void firebaseClient.updateReduceEffects(next).catch((err) => {
          if (isTransientNetworkOrOfflineError(err)) {
            setFirestoreConnected(false);
            void enqueueCloudMutation({
              type: 'UPDATE_REDUCE_EFFECTS',
              dedupeKey: 'reduce_effects',
              payload: { reduceEffects: next },
            });
          }
        });
      }
    }
    toast(next ? 'Reduced visual effects enabled' : 'Full visual effects restored', 'info');
  }, [browserOnline, enqueueCloudMutation, firestoreConnected, isOfflineMode, reduceEffects, toast]);

  const toggleHaptics = useCallback(() => {
    const next = haptics.toggle();
    toast(next ? 'Touch vibration feedback enabled' : 'Touch vibration feedback muted', 'info');
  }, [haptics, toast]);

  const recordMistake = useCallback((item: Omit<MistakeReviewItem, 'id' | 'createdAtMs'>) => {
    const entry: MistakeReviewItem = {
      ...item,
      id: `mk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      createdAtMs: Date.now(),
    };
    setMistakes(offlineStore.addMistake(entry));
  }, []);

  const resolveMistake = useCallback((id: string) => {
    setMistakes(offlineStore.removeMistake(id));
  }, []);

  const clearMistakes = useCallback(() => {
    setMistakes(offlineStore.clearMistakes());
  }, []);

  const recordCardMastery = useCallback<AppContextValue['recordCardMastery']>(
    async ({ cardKey, deckId, known }) => {
      const cleanKey = sanitizeId(cardKey);
      const prev = cardMasteryMapRef.current[cleanKey];
      const nowMs = Date.now();
      const awardXpEligible = !prev || prev.nextReviewAtMs <= nowMs || !prev.mastered;
      const nextState = computeSrsCardUpdate(prev, known, nowMs, cleanKey);

      setCardMasteryMap((cur) => {
        const updated = { ...cur, [cleanKey]: nextState };
        cardMasteryMapRef.current = updated;
        return updated;
      });
      offlineStore.saveCardMasteryState(nextState);

      const wasMastered = Boolean(prev?.mastered);
      const isMastered = Boolean(nextState.mastered);
      const delta = !wasMastered && isMastered ? 1 : wasMastered && !isMastered ? -1 : 0;

      if (delta !== 0) {
        const curProf = profileRef.current;
        const nextCardsCount = Math.max(0, curProf.cardsMastered + delta);
        const updatedProf = { ...curProf, cardsMastered: nextCardsCount };
        profileRef.current = updatedProf;
        offlineStore.saveProfile(updatedProf);
        setProfile(updatedProf);
      }

      if (!isOfflineMode) {
        if (!browserOnline || !firestoreConnected) {
          await enqueueCloudMutation({
            type: 'CARD_MASTERY',
            dedupeKey: `card_${cleanKey}`,
            payload: { state: nextState, deckId, cardsMasteredDelta: delta },
          });
        } else {
          try {
            await Promise.all([
              firebaseClient.saveCardMastery(nextState, deckId),
              delta !== 0
                ? firebaseClient.awardProgress({ cardsMasteredDelta: delta })
                : Promise.resolve(),
            ]);
          } catch (err) {
            if (isTransientNetworkOrOfflineError(err)) {
              setFirestoreConnected(false);
              await enqueueCloudMutation({
                type: 'CARD_MASTERY',
                dedupeKey: `card_${cleanKey}`,
                payload: { state: nextState, deckId, cardsMasteredDelta: delta },
              });
            }
          }
        }
      }

      return { state: nextState, awardXpEligible };
    },
    [browserOnline, enqueueCloudMutation, firestoreConnected, isOfflineMode]
  );

  const markAudiobookChapterDone = useCallback<AppContextValue['markAudiobookChapterDone']>(
    async (chapterKey) => {
      const cleanKey = sanitizeId(chapterKey);
      const existing = profileRef.current.completedAudiobookChapters || [];
      if (existing.includes(cleanKey)) return false;

      const updatedList = [...existing, cleanKey].slice(-200);
      const updatedProf = { ...profileRef.current, completedAudiobookChapters: updatedList };
      profileRef.current = updatedProf;
      offlineStore.saveProfile(updatedProf);
      setProfile(updatedProf);

      if (isOfflineMode) {
        return true;
      }
      if (!browserOnline || !firestoreConnected) {
        await enqueueCloudMutation({
          type: 'AUDIOBOOK_CHAPTER',
          dedupeKey: `book_${cleanKey}`,
          payload: { chapterKey: cleanKey },
        });
        return true;
      }
      try {
        return await firebaseClient.markAudiobookChapterDone(cleanKey);
      } catch (err) {
        if (isTransientNetworkOrOfflineError(err)) {
          setFirestoreConnected(false);
          await enqueueCloudMutation({
            type: 'AUDIOBOOK_CHAPTER',
            dedupeKey: `book_${cleanKey}`,
            payload: { chapterKey: cleanKey },
          });
          return true;
        }
        throw err;
      }
    },
    [browserOnline, enqueueCloudMutation, firestoreConnected, isOfflineMode]
  );

  const awardActivity = useCallback<AppContextValue['awardActivity']>(
    async ({
      activityType,
      title,
      cefrLevel,
      score = 0,
      xpDelta = 0,
      accuracyPct = 100,
      wordsPracticed = 0,
      durationMinutes = 2,
      quizzesHostedDelta = 0,
      quizzesPlayedDelta = 0,
      cardsMasteredDelta = 0,
      sessionsCompletedDelta = 0,
      audiobooksFinishedDelta = 0,
      weeklyWordsMasteredDelta = 0,
      bestLiveQuizScoreCandidate = 0,
      roleplayCompleted = false,
      arcadePlayed = false,
      highCombo = 0,
      publishLeaderboard = false,
      gameMode = 'LIVE_QUIZ',
      teamId = '',
      teamName = '',
    }) => {
      const p = profileRef.current;
      const resolvedTeamId = teamId || p.teamId || '';
      const resolvedTeamName = teamName || p.teamName || '';
      const streakSync = updateStreakAndDailyXp(p, xpDelta, epochDayNow());

      const nextCounts = {
        sessionsCompleted: p.sessionsCompleted + sessionsCompletedDelta,
        weeklyWordsMastered: Math.max(0, p.weeklyWordsMastered + weeklyWordsMasteredDelta),
        quizzesPlayed: p.quizzesPlayed + quizzesPlayedDelta,
        quizzesHosted: p.quizzesHosted + quizzesHostedDelta,
        bestLiveQuizScore: Math.max(p.bestLiveQuizScore, bestLiveQuizScoreCandidate),
        latestQuizAccuracyPct: accuracyPct,
        audiobooksFinished: p.audiobooksFinished + audiobooksFinishedDelta,
        roleplayCompleted:
          roleplayCompleted ||
          activityType === ActivityType.ROLEPLAY ||
          activityType === ActivityType.SPEAKING,
        arcadePlayed: arcadePlayed || activityType === ActivityType.GAME,
        highCombo,
      };

      const unlocked = BadgeEngine.computeNewBadges({
        existingIds: p.earnedBadges,
        ...nextCounts,
      });
      const newBadgeIds = unlocked.map((b) => b.id);

      const sessionEntry: SessionRecord = {
        id: `sess_${Date.now()}`,
        activityType,
        title,
        cefrLevel,
        score,
        accuracyPct,
        wordsPracticed,
        durationMinutes,
        createdAtMs: Date.now(),
      };

      const pronunciationCandidate =
        activityType === ActivityType.SPEAKING
          ? Math.max(highCombo, p.pronunciationStreak || 0)
          : 0;

      const contrib: TeamContribution | null =
        resolvedTeamId && score > 0
          ? {
              teamId: resolvedTeamId,
              teamName: resolvedTeamName || resolvedTeamId,
              playerName: p.displayName,
              avatarColor: 'INDIGO',
              points: score,
              title,
              gameMode,
              cefrLevel: String(cefrLevel),
              accuracyPct,
              createdAtMs: Date.now(),
            }
          : null;

      const applyLocalProgress = () => {
        const nextProfile: UserProfile = {
          ...p,
          xp: p.xp + xpDelta,
          streak: streakSync.streak,
          dailyXp: streakSync.dailyXp,
          dailyXpEpochDay: streakSync.dailyXpEpochDay,
          lastActiveEpochDay: streakSync.lastActiveEpochDay,
          pronunciationStreak: Math.max(p.pronunciationStreak || 0, pronunciationCandidate),
          quizzesHosted: nextCounts.quizzesHosted,
          quizzesPlayed: nextCounts.quizzesPlayed,
          cardsMastered: Math.max(0, p.cardsMastered + cardsMasteredDelta),
          sessionsCompleted: nextCounts.sessionsCompleted,
          audiobooksFinished: nextCounts.audiobooksFinished,
          weeklyWordsMastered: nextCounts.weeklyWordsMastered,
          bestLiveQuizScore: nextCounts.bestLiveQuizScore,
          earnedBadges: [...p.earnedBadges, ...newBadgeIds],
        };
        profileRef.current = nextProfile;
        offlineStore.saveProfile(nextProfile);
        setProfile(nextProfile);
        setSessions(offlineStore.saveSession(sessionEntry));
        if (contrib) {
          setTeamContributions(offlineStore.addTeamContribution(contrib));
        }
        if (publishLeaderboard && score > 0) {
          setGlobalScores(
            offlineStore.addLocalLeaderboardScore({
              id: `sc_${Date.now()}`,
              userId: currentUid,
              playerName: p.displayName,
              avatarColor: 'INDIGO',
              teamId: resolvedTeamId,
              teamName: resolvedTeamName,
              quizTitle: title,
              cefrLevel: String(cefrLevel),
              score,
              accuracyPct,
              streak: streakSync.streak,
              gameMode,
              createdAtMs: Date.now(),
            })
          );
        }
      };

      const queuePayload: AwardActivityQueuePayload = {
        progressArgs: {
          xpDelta,
          quizzesHostedDelta,
          quizzesPlayedDelta,
          cardsMasteredDelta,
          sessionsCompletedDelta,
          audiobooksFinishedDelta,
          weeklyWordsMasteredDelta,
          bestLiveQuizScoreCandidate,
          pronunciationStreakCandidate: pronunciationCandidate,
          newEarnedBadgeIds: newBadgeIds,
        },
        sessionEntry,
        leaderboardScore:
          publishLeaderboard && score > 0
            ? {
                quizTitle: title,
                cefrLevel: String(cefrLevel),
                score,
                accuracyPct,
                streak: streakSync.streak,
                gameMode,
                teamId: resolvedTeamId,
                teamName: resolvedTeamName,
              }
            : null,
        teamContribution: contrib,
      };

      if (isOfflineMode) {
        applyLocalProgress();
      } else if (!browserOnline || !firestoreConnected) {
        applyLocalProgress();
        await enqueueCloudMutation({
          type: 'AWARD_ACTIVITY',
          payload: queuePayload as unknown as Record<string, unknown>,
        });
        toast(uiStrings.sync.offlineQueuedToast, 'info');
      } else {
        applyLocalProgress();
        try {
          if (contrib) {
            void firebaseClient.addTeamContribution(contrib).catch(() => {});
          }
          await trackCloudSync(() =>
            Promise.all([
              firebaseClient.awardProgress(queuePayload.progressArgs),
              firebaseClient.logSessionRecord(sessionEntry),
              queuePayload.leaderboardScore
                ? firebaseClient.publishScoreRecord(queuePayload.leaderboardScore)
                : Promise.resolve(),
            ])
          );
        } catch (err) {
          if (isTransientNetworkOrOfflineError(err)) {
            setFirestoreConnected(false);
            await enqueueCloudMutation({
              type: 'AWARD_ACTIVITY',
              payload: queuePayload as unknown as Record<string, unknown>,
            });
            toast(uiStrings.sync.offlineQueuedToast, 'info');
          } else {
            throw err;
          }
        }
      }

      if (unlocked.length > 0) {
        sfx.playBadgeUnlock();
        triggerConfetti('MILESTONE');
        unlocked.forEach((b) => toast(`Badge Unlocked: ${b.icon} ${b.title}!`, 'badge'));
      }
    },
    [
      browserOnline,
      currentUid,
      enqueueCloudMutation,
      firestoreConnected,
      isOfflineMode,
      sfx,
      toast,
      trackCloudSync,
      triggerConfetti,
      uiStrings.sync.offlineQueuedToast,
    ]
  );

  const togglePinEvidence = useCallback(
    async (cardId: string) => {
      const cur = profileRef.current;
      const pinned = !cur.pinnedEvidenceIds.includes(cardId);
      const nextIds = pinned
        ? [...cur.pinnedEvidenceIds, cardId]
        : cur.pinnedEvidenceIds.filter((id) => id !== cardId);
      setProfile((prev) => {
        const next = { ...prev, pinnedEvidenceIds: nextIds };
        offlineStore.saveProfile(next);
        return next;
      });
      if (!isOfflineMode) {
        if (!browserOnline || !firestoreConnected) {
          await enqueueCloudMutation({
            type: 'PIN_EVIDENCE',
            dedupeKey: `pin_${cardId}`,
            payload: { cardId, pinned },
          });
        } else {
          try {
            await firebaseClient.togglePinEvidence(cardId, pinned);
          } catch (err) {
            if (isTransientNetworkOrOfflineError(err)) {
              setFirestoreConnected(false);
              await enqueueCloudMutation({
                type: 'PIN_EVIDENCE',
                dedupeKey: `pin_${cardId}`,
                payload: { cardId, pinned },
              });
            } else {
              throw err;
            }
          }
        }
      }
      sfx.playClick();
    },
    [browserOnline, enqueueCloudMutation, firestoreConnected, isOfflineMode, sfx]
  );

  const toggleWeeklyWordMastered = useCallback(
    async (weekNumber: number, wordId: string) => {
      const allWeekly = weeklyProgressRef.current;
      const cur = allWeekly[String(weekNumber)] || {
        weekNumber,
        masteredWordIds: [],
        completedSessions: [],
        gamesPlayed: 0,
      };
      const exists = cur.masteredWordIds.includes(wordId);
      const nextIds = exists
        ? cur.masteredWordIds.filter((id) => id !== wordId)
        : [...cur.masteredWordIds, wordId];
      const nextRec: WeeklyProgressRecord = { ...cur, masteredWordIds: nextIds };
      const mergedWeekly = { ...allWeekly, [String(weekNumber)]: nextRec };
      weeklyProgressRef.current = mergedWeekly;
      setWeeklyProgress(mergedWeekly);
      offlineStore.saveWeeklyProgress(weekNumber, nextRec);

      const updateLocalWeeklyCount = () => {
        const totalMastered = Math.max(
          0,
          Object.values(mergedWeekly).reduce((sum, w) => sum + w.masteredWordIds.length, 0)
        );
        const nextProf = { ...profileRef.current, weeklyWordsMastered: totalMastered };
        profileRef.current = nextProf;
        offlineStore.saveProfile(nextProf);
        setProfile(nextProf);
      };

      if (isOfflineMode) {
        updateLocalWeeklyCount();
      } else if (!browserOnline || !firestoreConnected) {
        updateLocalWeeklyCount();
        await enqueueCloudMutation({
          type: 'WEEKLY_WORDS',
          dedupeKey: `weekly_words_${weekNumber}`,
          payload: {
            weekNumber,
            masteredWordIds: nextIds,
            weeklyWordsDelta: exists ? -1 : 1,
          },
        });
      } else {
        updateLocalWeeklyCount();
        try {
          await Promise.all([
            firebaseClient.updateWeeklyWordMastery(weekNumber, nextIds),
            firebaseClient.awardProgress({ weeklyWordsMasteredDelta: exists ? -1 : 1 }),
          ]);
        } catch (err) {
          if (isTransientNetworkOrOfflineError(err)) {
            setFirestoreConnected(false);
            await enqueueCloudMutation({
              type: 'WEEKLY_WORDS',
              dedupeKey: `weekly_words_${weekNumber}`,
              payload: {
                weekNumber,
                masteredWordIds: nextIds,
                weeklyWordsDelta: exists ? -1 : 1,
              },
            });
          } else {
            throw err;
          }
        }
      }
      sfx.playClick();
    },
    [browserOnline, enqueueCloudMutation, firestoreConnected, isOfflineMode, sfx]
  );

  const completeWeeklySession = useCallback(
    async (weekNumber: number, sessionNumber: number, wordIds: string[]) => {
      const cur = weeklyProgress[String(weekNumber)] || {
        weekNumber,
        masteredWordIds: [],
        completedSessions: [],
        gamesPlayed: 0,
      };
      const mergedWords = [...new Set([...cur.masteredWordIds, ...wordIds])];
      const mergedSessions = [...new Set([...cur.completedSessions, sessionNumber])].sort((a, b) => a - b);
      const newlyCompleted = !cur.completedSessions.includes(sessionNumber);
      const nextRec: WeeklyProgressRecord = {
        ...cur,
        masteredWordIds: mergedWords,
        completedSessions: mergedSessions,
      };
      setWeeklyProgress((prev) => ({ ...prev, [String(weekNumber)]: nextRec }));
      offlineStore.saveWeeklyProgress(weekNumber, nextRec);

      if (!isOfflineMode) {
        if (!browserOnline || !firestoreConnected) {
          await enqueueCloudMutation({
            type: 'WEEKLY_SESSION',
            dedupeKey: `weekly_session_${weekNumber}_${sessionNumber}`,
            payload: { weekNumber, sessionNumber, mergedWords },
          });
        } else {
          try {
            await Promise.all([
              firebaseClient.updateWeeklyWordMastery(weekNumber, mergedWords),
              firebaseClient.markWeeklySessionComplete(weekNumber, sessionNumber, false),
            ]);
          } catch (err) {
            if (isTransientNetworkOrOfflineError(err)) {
              setFirestoreConnected(false);
              await enqueueCloudMutation({
                type: 'WEEKLY_SESSION',
                dedupeKey: `weekly_session_${weekNumber}_${sessionNumber}`,
                payload: { weekNumber, sessionNumber, mergedWords },
              });
            } else {
              throw err;
            }
          }
        }
      }
      await awardActivity({
        activityType: ActivityType.WEEKLY_SESSION,
        title: `Week ${weekNumber} · Session ${sessionNumber}`,
        cefrLevel: profile.learningLevel,
        score: 120,
        xpDelta: 80,
        wordsPracticed: wordIds.length,
        sessionsCompletedDelta: newlyCompleted ? 1 : 0,
      });
      sfx.playSuccess();
      triggerConfetti('MILESTONE');
      toast(`Session ${sessionNumber} completed! +80 XP`, 'info');
    },
    [
      awardActivity,
      browserOnline,
      enqueueCloudMutation,
      firestoreConnected,
      isOfflineMode,
      profile.learningLevel,
      sfx,
      toast,
      triggerConfetti,
      weeklyProgress,
    ]
  );

  const recordWeeklyGamePlayed = useCallback(
    async (weekNumber: number) => {
      const cur = weeklyProgress[String(weekNumber)] || {
        weekNumber,
        masteredWordIds: [],
        completedSessions: [],
        gamesPlayed: 0,
      };
      const nextRec = { ...cur, gamesPlayed: cur.gamesPlayed + 1 };
      setWeeklyProgress((prev) => ({ ...prev, [String(weekNumber)]: nextRec }));
      offlineStore.saveWeeklyProgress(weekNumber, nextRec);
      if (!isOfflineMode) {
        if (!browserOnline || !firestoreConnected) {
          await enqueueCloudMutation({
            type: 'WEEKLY_GAME',
            payload: { weekNumber },
          });
        } else {
          try {
            await firebaseClient.recordWeeklyGamePlayed(weekNumber);
          } catch (err) {
            if (isTransientNetworkOrOfflineError(err)) {
              setFirestoreConnected(false);
              await enqueueCloudMutation({
                type: 'WEEKLY_GAME',
                payload: { weekNumber },
              });
            } else {
              throw err;
            }
          }
        }
      }
    },
    [browserOnline, enqueueCloudMutation, firestoreConnected, isOfflineMode, weeklyProgress]
  );

  const saveCustomQuiz = useCallback(
    async (quiz: Omit<QuizPack, 'id'>) => {
      if (isOfflineMode) {
        const entry: QuizPack = { ...quiz, id: `cquiz_${Date.now()}`, createdAtMs: Date.now() };
        setCustomQuizzes(offlineStore.saveCustomQuiz(entry));
      } else {
        await firebaseClient.saveCustomQuiz(quiz);
      }
      toast('Saved quiz to your library!', 'info');
    },
    [isOfflineMode, toast]
  );

  const updateCustomQuiz = useCallback(
    async (quizId: string, quiz: Omit<QuizPack, 'id'>) => {
      if (isOfflineMode) {
        const existing = offlineStore.getCustomQuizzes().find((q) => q.id === quizId);
        const entry: QuizPack = {
          ...quiz,
          id: quizId,
          createdAtMs: existing?.createdAtMs || quiz.createdAtMs || Date.now(),
        };
        setCustomQuizzes(offlineStore.saveCustomQuiz(entry));
      } else {
        await firebaseClient.updateCustomQuiz(quizId, quiz);
      }
      toast('Updated quiz deck!', 'info');
    },
    [isOfflineMode, toast]
  );

  const deleteCustomQuiz = useCallback(
    async (quizId: string) => {
      if (isOfflineMode) {
        setCustomQuizzes(offlineStore.deleteCustomQuiz(quizId));
      } else {
        await firebaseClient.deleteCustomQuiz(quizId);
      }
      toast('Deleted quiz.', 'info');
    },
    [isOfflineMode, toast]
  );

  const saveCustomDeck = useCallback(
    async (deck: Omit<FlashcardDeck, 'id'>) => {
      if (isOfflineMode) {
        const entry: FlashcardDeck = { ...deck, id: `deck_${Date.now()}`, createdAtMs: Date.now() };
        setCustomDecks(offlineStore.saveCustomDeck(entry));
      } else {
        await firebaseClient.saveCustomDeck(deck);
      }
      toast('Deck saved!', 'info');
    },
    [isOfflineMode, toast]
  );

  const updateCustomDeck = useCallback(
    async (deckId: string, deck: Omit<FlashcardDeck, 'id'>) => {
      if (isOfflineMode) {
        setCustomDecks(offlineStore.saveCustomDeck({ ...deck, id: deckId, createdAtMs: Date.now() }));
      } else {
        await firebaseClient.updateCustomDeck(deckId, deck);
      }
      toast('Deck updated!', 'info');
    },
    [isOfflineMode, toast]
  );

  const deleteCustomDeck = useCallback(
    async (deckId: string) => {
      if (isOfflineMode) {
        setCustomDecks(offlineStore.deleteCustomDeck(deckId));
      } else {
        await firebaseClient.deleteCustomDeck(deckId);
      }
      toast('Deck removed.', 'info');
    },
    [isOfflineMode, toast]
  );

  const saveCustomRoleplay = useCallback(
    async (rp: Omit<RoleplayScenario, 'id'>) => {
      if (isOfflineMode) {
        const entry: RoleplayScenario = { ...rp, id: `rp_${Date.now()}`, createdAtMs: Date.now() };
        setCustomRoleplays(offlineStore.saveCustomRoleplay(entry));
      } else {
        await firebaseClient.saveCustomRoleplay(rp);
      }
      toast('Roleplay saved!', 'info');
    },
    [isOfflineMode, toast]
  );

  const deleteCustomRoleplay = useCallback(
    async (id: string) => {
      if (isOfflineMode) {
        setCustomRoleplays(offlineStore.deleteCustomRoleplay(id));
      } else {
        await firebaseClient.deleteCustomRoleplay(id);
      }
      toast('Roleplay removed.', 'info');
    },
    [isOfflineMode, toast]
  );

  const createClub = useCallback<AppContextValue['createClub']>(
    async ({ name, cefrLevel, motto, accentColor }) => {
      const cleanName = name.trim().slice(0, 50);
      if (cleanName.length < 2) {
        toast('Club name must be at least 2 characters.', 'error');
        throw new Error('Club name must be at least 2 characters.');
      }
      const cleanMotto = motto.trim().slice(0, 120) || 'Friendly club chat, games & word practice!';
      const allowedColors = ['INDIGO', 'CORAL', 'AMBER', 'MINT', 'PURPLE'];
      const color = allowedColors.includes(accentColor) ? accentColor : 'INDIGO';

      if (isOfflineMode) {
        const newClub: Team = {
          id: `club_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
          visibility: 'CLUB',
          name: cleanName,
          cefrLevel,
          motto: cleanMotto,
          accentColor: color,
          leaderUid: currentUid,
          leaderName: profile.displayName || 'Club Host',
          channelKind: 'CLUB',
          memberCount: 1,
          createdAtMs: Date.now(),
        };
        const updated = offlineStore.addLocalTeam(newClub);
        setTeams(updated);
        setActiveTeamId(newClub.id);
        nearbySync.broadcastClubChannelUpdate({ clubAction: 'ADD', club: newClub });
      } else {
        const newId = await firebaseClient.createClub({
          name: cleanName,
          cefrLevel,
          motto: cleanMotto,
          accentColor: color,
          creatorName: profile.displayName || 'Club Host',
        });
        setActiveTeamId(newId);
      }
      sfx.playSuccess();
      toast(`Created club "${cleanName}"!`, 'info');
    },
    [currentUid, isOfflineMode, profile.displayName, setActiveTeamId, sfx, toast]
  );

  const removeClub = useCallback(
    async (clubId: string) => {
      if (!clubId) return;
      const target = teams.find((t) => t.id === clubId);
      if (isOfflineMode) {
        const remaining = offlineStore.removeLocalTeam(clubId);
        setTeams(remaining);
        setMessagesByTeam((prev) => {
          const next = { ...prev };
          delete next[clubId];
          return next;
        });
        if (activeTeamId === clubId) {
          setActiveTeamId(remaining[0]?.id || '');
        }
        nearbySync.broadcastClubChannelUpdate({ clubAction: 'REMOVE', clubId });
      } else {
        if (target && target.leaderUid === currentUid) {
          await firebaseClient.deleteTeam(clubId);
        } else {
          const nextHidden = offlineStore.hideClubId(clubId);
          setHiddenClubIds(nextHidden);
        }
        setTeams((prev) => {
          const remaining = prev.filter((t) => t.id !== clubId);
          if (activeTeamId === clubId) {
            setActiveTeamId(remaining[0]?.id || '');
          }
          return remaining;
        });
      }
      sfx.playClick();
      toast(`Removed "${target?.name || 'club'}" from Lounge.`, 'info');
    },
    [activeTeamId, currentUid, isOfflineMode, setActiveTeamId, sfx, teams, toast]
  );

  const restoreDefaultClubs = useCallback(() => {
    const nextHidden = offlineStore.clearHiddenClubIds();
    setHiddenClubIds(nextHidden);
    if (isOfflineMode) {
      const restored = offlineStore.restoreDefaultTeams();
      setTeams(restored);
      if (!activeTeamId && restored[0]) setActiveTeamId(restored[0].id);
      nearbySync.broadcastClubChannelUpdate({ clubAction: 'RESTORE' });
    } else {
      void firebaseClient.ensureDefaultClubLounge(profile.displayName || 'Club Lounge').catch(() => {});
    }
    sfx.playSuccess();
    toast('Default club channels restored!', 'info');
  }, [activeTeamId, isOfflineMode, profile.displayName, setActiveTeamId, sfx, toast]);

  const sendTeamMessage = useCallback(
    async (teamId: string, text: string, pinned = false) => {
      const clean = text.trim();
      if (!clean) return;
      const msg: ChatMessage = {
        id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        teamId,
        senderUid: currentUid,
        senderName: profile.displayName,
        senderTeamName: profile.teamName || '',
        senderRole: 'PLAYER',
        text: clean,
        pinned,
        createdAtMs: Date.now(),
      };
      if (isOfflineMode) {
        const updated = offlineStore.addLocalMessage(teamId, msg);
        setMessagesByTeam((prev) => ({ ...prev, [teamId]: updated }));
        nearbySync.sendClubMessage(msg);
      } else if (!browserOnline || !firestoreConnected) {
        const updated = offlineStore.addLocalMessage(teamId, msg);
        setMessagesByTeam((prev) => ({ ...prev, [teamId]: updated }));
        await enqueueCloudMutation({
          type: 'SEND_CLUB_MESSAGE',
          payload: {
            teamId,
            senderName: profile.displayName,
            senderTeamName: profile.teamName || '',
            text: clean,
            pinned,
          },
        });
        toast(uiStrings.sync.offlineQueuedToast, 'info');
      } else {
        setMessagesByTeam((prev) => {
          const cur = prev[teamId] || [];
          return { ...prev, [teamId]: [...cur, msg].slice(-120) };
        });
        try {
          await firebaseClient.sendTeamMessage({
            teamId,
            senderName: profile.displayName,
            senderTeamName: profile.teamName || '',
            text: clean,
            pinned,
          });
        } catch (err) {
          if (isTransientNetworkOrOfflineError(err)) {
            setFirestoreConnected(false);
            offlineStore.addLocalMessage(teamId, msg);
            await enqueueCloudMutation({
              type: 'SEND_CLUB_MESSAGE',
              payload: {
                teamId,
                senderName: profile.displayName,
                senderTeamName: profile.teamName || '',
                text: clean,
                pinned,
              },
            });
            toast(uiStrings.sync.offlineQueuedToast, 'info');
          } else {
            setMessagesByTeam((prev) => ({
              ...prev,
              [teamId]: (prev[teamId] || []).filter((m) => m.id !== msg.id),
            }));
            throw err;
          }
        }
      }
    },
    [
      browserOnline,
      currentUid,
      enqueueCloudMutation,
      firestoreConnected,
      isOfflineMode,
      profile.displayName,
      profile.teamName,
      toast,
      uiStrings.sync.offlineQueuedToast,
    ]
  );

  const toggleTeamMessagePin = useCallback(
    async (teamId: string, messageId: string, pinned: boolean) => {
      if (isOfflineMode) {
        const updated = offlineStore.toggleLocalMessagePin(teamId, messageId, pinned);
        setMessagesByTeam((prev) => ({ ...prev, [teamId]: updated }));
        nearbySync.broadcastClubMessagePin(teamId, messageId, pinned);
      } else {
        await firebaseClient.toggleMessagePin(teamId, messageId, pinned);
      }
    },
    [isOfflineMode]
  );

  const deleteTeamMessage = useCallback(
    async (teamId: string, messageId: string) => {
      if (isOfflineMode) {
        const updated = offlineStore.deleteLocalMessage(teamId, messageId);
        setMessagesByTeam((prev) => ({ ...prev, [teamId]: updated }));
        nearbySync.broadcastClubMessageDelete(teamId, messageId);
      } else {
        await firebaseClient.deleteTeamMessage(teamId, messageId);
      }
    },
    [isOfflineMode]
  );

  // Host Multiplayer Arcade Room actions (supports LOCAL + cross-device CLOUD mode)
  const createHostArcadeRoom = useCallback<AppContextValue['createHostArcadeRoom']>(
    async ({ gameMode, gameTitle, teamCount = 2, targetTasks = 8, mode = 'LOCAL' }) => {
      if (mode === 'CLOUD') {
        if (isOfflineMode) {
          throw new Error('CLOUD_SIGN_IN_REQUIRED');
        }
        await prepareEnterRoomSession('ARCADE');
        const created = await trackCloudSync(() =>
          firebaseClient.createCloudArcadeRoom({
            hostName: profileRef.current.displayName,
            gameMode,
            gameTitle,
            teamCount,
            targetTasks,
          })
        );
        clearRoomClosed(closedRoomCodesRef.current, created.roomCode);
        prevArcadePlayersRef.current[created.roomCode] = [];
        setHostArcadeMode('CLOUD');
        setHostArcadeRoom(created);
        setRoomBookmark({
          kind: 'ARCADE',
          mode: 'CLOUD',
          roomCode: created.roomCode,
          title: created.gameTitle,
          isHost: true,
          updatedAtMs: Date.now(),
        });
        sfx.playSuccess();
        toast(`Hosted Cloud Arcade Room ${created.roomCode}!`, 'info');
        return created;
      }

      await prepareEnterRoomSession('ARCADE');
      const created = nearbySync.createHostArcadeRoom({
        hostUid: currentUid,
        hostName: profileRef.current.displayName,
        gameMode,
        gameTitle,
        teamCount,
        targetTasks,
      });
      clearRoomClosed(closedRoomCodesRef.current, created.roomCode);
      prevArcadePlayersRef.current[created.roomCode] = [];
      setHostArcadeMode('LOCAL');
      setHostArcadeRoom(created);
      setRoomBookmark({
        kind: 'ARCADE',
        mode: 'LOCAL',
        roomCode: created.roomCode,
        title: created.gameTitle,
        isHost: true,
        updatedAtMs: Date.now(),
      });
      sfx.playSuccess();
      toast(`Hosted Arcade Room ${created.roomCode}! Share the PIN or tap Connect to Cloud anytime.`, 'info');
      return created;
    },
    [currentUid, isOfflineMode, prepareEnterRoomSession, setRoomBookmark, sfx, toast, trackCloudSync]
  );

  const connectLocalArcadeToCloud = useCallback(async () => {
    if (!hostArcadeRoom || hostArcadeMode !== 'LOCAL') {
      throw new Error('Open a Local Host Arcade room first.');
    }
    if (isOfflineMode) {
      throw new Error('CLOUD_SIGN_IN_REQUIRED');
    }
    const created = await trackCloudSync(async () => {
      const cloudRoom = await firebaseClient.createCloudArcadeRoom({
        hostName: hostArcadeRoom.hostName || profileRef.current.displayName,
        gameMode: hostArcadeRoom.gameMode,
        gameTitle: hostArcadeRoom.gameTitle,
        teamCount: hostArcadeRoom.teamCount,
        targetTasks: hostArcadeRoom.targetTasks,
        preferredRoomCode: hostArcadeRoom.roomCode,
      });
      if (hostArcadeRoom.status !== 'LOBBY') {
        await firebaseClient.updateCloudArcadeRoom(cloudRoom.roomCode, {
          status: hostArcadeRoom.status,
          teams: hostArcadeRoom.teams,
          teamMetrics: hostArcadeRoom.teamMetrics,
        });
      }
      return cloudRoom;
    });
    nearbySync.markLocalArcadeBridged(hostArcadeRoom.roomCode, created.roomCode);
    const synced: HostArcadeRoom = {
      ...created,
      status: hostArcadeRoom.status,
      teams: hostArcadeRoom.teams,
      teamMetrics: hostArcadeRoom.teamMetrics,
    };
    clearRoomClosed(closedRoomCodesRef.current, created.roomCode);
    prevArcadePlayersRef.current[created.roomCode] = [];
    setHostArcadeMode('CLOUD');
    setHostArcadeRoom(synced);
    setRoomBookmark({
      kind: 'ARCADE',
      mode: 'CLOUD',
      roomCode: created.roomCode,
      title: created.gameTitle,
      isHost: synced.hostUid === currentUid,
      updatedAtMs: Date.now(),
    });
    sfx.playSuccess();
    toast(`Connected Local Arcade room to Cloud! Live PIN: ${created.roomCode}`, 'info');
    return synced;
  }, [currentUid, hostArcadeMode, hostArcadeRoom, isOfflineMode, setRoomBookmark, sfx, toast, trackCloudSync]);

  const joinHostArcadeRoom = useCallback<AppContextValue['joinHostArcadeRoom']>(
    async ({ roomCode, nickname, avatarColor = 'INDIGO', preferredTeamId = '', preferredMode = 'AUTO' }) => {
      const clean = roomCode.trim().toUpperCase();
      if (!/^[A-Z0-9]{6}$/.test(clean)) {
        throw new RoomNotFoundError('Enter a valid 6-character Room PIN.');
      }
      const nick = nickname || profileRef.current.displayName;
      syncSignedOutPlayerName(nick, 'arcade');
      const localCheck = nearbySync.getHostArcadeRoom(clean);

      const joinLocal = async () => {
        await prepareEnterRoomSession('ARCADE', clean);
        const joined = nearbySync.joinHostArcadeRoom({
          roomCode: clean,
          playerUid: currentUid,
          nickname: nick,
          avatarColor,
          preferredTeamId,
        });
        clearRoomClosed(closedRoomCodesRef.current, joined.roomCode);
        prevArcadePlayersRef.current[joined.roomCode] = Object.values(joined.players || {}).map((p) => ({
          playerUid: p.playerUid,
          nickname: p.nickname,
        }));
        setHostArcadeMode('LOCAL');
        setHostArcadeRoom(joined);
        setRoomBookmark({
          kind: 'ARCADE',
          mode: 'LOCAL',
          roomCode: joined.roomCode,
          title: joined.gameTitle,
          isHost: joined.hostUid === currentUid,
          updatedAtMs: Date.now(),
        });
        sfx.playSuccess();
        toast(`Joined Host Arcade Room ${joined.roomCode}!`, 'info');
        return joined;
      };

      if (preferredMode === 'LOCAL') {
        return await joinLocal();
      }
      if (preferredMode === 'AUTO' && localCheck && !localCheck.bridgedCloudPin) {
        return await joinLocal();
      }

      const targetCloudPin =
        preferredMode === 'AUTO' && localCheck?.bridgedCloudPin ? localCheck.bridgedCloudPin : clean;

      await ensureOnlineForCloudRoomJoin();
      const existsStatus = await firebaseClient.checkCloudRoomExists('ARCADE', targetCloudPin);
      if (existsStatus === 'NOT_FOUND') {
        throw new RoomNotFoundError(`No Cloud Arcade room found for PIN ${targetCloudPin}.`);
      }

      await prepareEnterRoomSession('ARCADE', targetCloudPin);
      clearRoomClosed(closedRoomCodesRef.current, targetCloudPin);

      const joinedCloud = await trackCloudSync(() =>
        firebaseClient.joinCloudArcadeRoom({
          roomCode: targetCloudPin,
          nickname: nick,
          avatarColor,
          preferredTeamId,
          actorUid: currentUid,
        })
      );
      setHostArcadeMode('CLOUD');
      setHostArcadeRoom(joinedCloud);
      setRoomBookmark({
        kind: 'ARCADE',
        mode: 'CLOUD',
        roomCode: joinedCloud.roomCode,
        title: joinedCloud.gameTitle,
        isHost: joinedCloud.hostUid === currentUid,
        updatedAtMs: Date.now(),
      });
      sfx.playSuccess();
      toast(`Joined Cloud Arcade Room ${joinedCloud.roomCode}!`, 'info');
      return joinedCloud;
    },
    [currentUid, ensureOnlineForCloudRoomJoin, prepareEnterRoomSession, setRoomBookmark, sfx, syncSignedOutPlayerName, toast, trackCloudSync]
  );

  const switchHostArcadeTeam = useCallback(
    (teamId: string, targetPlayerUid?: string) => {
      if (!hostArcadeRoom) return;
      const pid = targetPlayerUid || currentUid;
      if (hostArcadeMode === 'CLOUD') {
        const players = { ...(hostArcadeRoom.players || {}) };
        if (!players[pid] || !hostArcadeRoom.teams.some((t) => t.id === teamId)) return;
        players[pid] = { ...players[pid], teamId };
        const nextMetrics = { ...(hostArcadeRoom.teamMetrics || {}) };
        for (const t of hostArcadeRoom.teams) {
          const members = Object.values(players).filter((p) => p.teamId === t.id);
          const prevM = nextMetrics[t.id];
          nextMetrics[t.id] = {
            ...(prevM || {
              teamId: t.id,
              teamName: t.name,
              accentColor: t.accentColor,
              points: 0,
              completedTasks: 0,
              targetTasks: hostArcadeRoom.targetTasks,
              attemptedTasks: 0,
              correctTasks: 0,
              accuracyPct: 100,
              streak: 0,
              memberNames: [],
            }),
            points: members.reduce((s, p) => s + Number(p.points || 0), 0),
            completedTasks: members.reduce((s, p) => s + Number(p.completedTasks || 0), 0),
            attemptedTasks: members.reduce((s, p) => s + Number(p.attemptedTasks || 0), 0),
            correctTasks: members.reduce((s, p) => s + Number(p.correctTasks || 0), 0),
            memberNames: members.map((m) => m.nickname),
          };
        }
        setHostArcadeRoom((prev) =>
          prev && prev.roomCode === hostArcadeRoom.roomCode
            ? { ...prev, players, teamMetrics: nextMetrics, updatedAtMs: Date.now() }
            : prev
        );
        void trackCloudSync(() =>
          firebaseClient.switchCloudArcadeTeam({
            roomCode: hostArcadeRoom.roomCode,
            targetPlayerUid: pid,
            teamId,
            actorUid: currentUid,
          })
        ).catch(() => {});
        sfx.playClick();
        return;
      }

      const updated = nearbySync.assignHostArcadeTeam({
        roomCode: hostArcadeRoom.roomCode,
        playerUid: pid,
        teamId,
      });
      if (updated) {
        setHostArcadeRoom(updated);
        sfx.playClick();
      }
    },
    [currentUid, hostArcadeMode, hostArcadeRoom, sfx, trackCloudSync]
  );

  const startHostArcadeRoom = useCallback(
    (params?: {
      gameMode?: string;
      gameTitle?: string;
      targetTasks?: number;
      teamCount?: number;
      nextStatus?: 'LOBBY' | 'PLAYING';
    }) => {
      if (!hostArcadeRoom || hostArcadeRoom.hostUid !== currentUid) return;
      const resolvedStatus = params?.nextStatus ?? 'PLAYING';
      if (hostArcadeMode === 'CLOUD') {
        const teamCount = params?.teamCount ?? hostArcadeRoom.teamCount;
        const clampedCount = Math.max(2, Math.min(4, teamCount));
        const teams = DEFAULT_BATTLE_TEAMS.slice(0, clampedCount).map((t) => ({
          id: t.id,
          name: t.name,
          accentColor: t.accentColor,
          motto: t.motto,
        }));
        const nextTarget = params?.targetTasks ?? hostArcadeRoom.targetTasks;
        const players = { ...(hostArcadeRoom.players || {}) };
        Object.values(players).forEach((p, idx) => {
          if (!teams.some((t) => t.id === p.teamId)) {
            p.teamId = teams[idx % teams.length].id;
          }
        });
        const nextMetrics = { ...(hostArcadeRoom.teamMetrics || {}) };
        for (const t of teams) {
          const members = Object.values(players).filter((p) => p.teamId === t.id);
          nextMetrics[t.id] = {
            ...(nextMetrics[t.id] || {
              teamId: t.id,
              teamName: t.name,
              accentColor: t.accentColor,
              points: 0,
              completedTasks: 0,
              targetTasks: nextTarget,
              attemptedTasks: 0,
              correctTasks: 0,
              accuracyPct: 100,
              streak: 0,
              memberNames: [],
            }),
            targetTasks: nextTarget,
            memberNames: members.map((m) => m.nickname),
          };
        }
        const patch = {
          status: resolvedStatus,
          gameMode: params?.gameMode || hostArcadeRoom.gameMode,
          gameTitle: params?.gameTitle || hostArcadeRoom.gameTitle,
          teamCount: clampedCount,
          targetTasks: nextTarget,
          teams,
          players,
          teamMetrics: nextMetrics,
        };
        setHostArcadeRoom((prev) =>
          prev && prev.roomCode === hostArcadeRoom.roomCode
            ? { ...prev, ...patch, updatedAtMs: Date.now() }
            : prev
        );
        void trackCloudSync(() => firebaseClient.updateCloudArcadeRoom(hostArcadeRoom.roomCode, patch)).catch(() => {});
        if (resolvedStatus === 'PLAYING') sfx.playFanfare();
        return;
      }

      const updated = nearbySync.startHostArcadeRoom({
        roomCode: hostArcadeRoom.roomCode,
        ...params,
        nextStatus: resolvedStatus,
      });
      if (updated) {
        setHostArcadeRoom(updated);
        if (resolvedStatus === 'PLAYING') sfx.playFanfare();
      }
    },
    [currentUid, hostArcadeMode, hostArcadeRoom, sfx, trackCloudSync]
  );

  const recordHostArcadeTask = useCallback<AppContextValue['recordHostArcadeTask']>(
    ({ correct, pointsDelta, streak, eventLabel, teamIdFallback }) => {
      if (!hostArcadeRoom) return;
      if (hostArcadeMode === 'CLOUD') {
        const players = { ...(hostArcadeRoom.players || {}) };
        const player = players[currentUid];
        const resolvedTeamId = player?.teamId || teamIdFallback || hostArcadeRoom.teams[0]?.id;
        if (!resolvedTeamId) return;
        const nextMetrics = { ...(hostArcadeRoom.teamMetrics || {}) };
        if (player) {
          players[currentUid] = {
            ...player,
            attemptedTasks: Number(player.attemptedTasks || 0) + 1,
            correctTasks: Number(player.correctTasks || 0) + (correct ? 1 : 0),
            completedTasks: Number(player.completedTasks || 0) + (correct ? 1 : 0),
            points: Math.max(0, Number(player.points || 0) + Math.max(0, pointsDelta)),
          };
          const members = Object.values(players).filter((p) => p.teamId === resolvedTeamId);
          const attempted = members.reduce((s, p) => s + Number(p.attemptedTasks || 0), 0);
          const correctTotal = members.reduce((s, p) => s + Number(p.correctTasks || 0), 0);
          nextMetrics[resolvedTeamId] = {
            ...(nextMetrics[resolvedTeamId] || {
              teamId: resolvedTeamId,
              teamName: resolvedTeamId,
              accentColor: 'INDIGO',
              points: 0,
              completedTasks: 0,
              targetTasks: hostArcadeRoom.targetTasks,
              attemptedTasks: 0,
              correctTasks: 0,
              accuracyPct: 100,
              streak: 0,
              memberNames: [],
            }),
            points: members.reduce((s, p) => s + Number(p.points || 0), 0),
            completedTasks: members.reduce((s, p) => s + Number(p.completedTasks || 0), 0),
            attemptedTasks: attempted,
            correctTasks: correctTotal,
            accuracyPct: attempted > 0 ? Math.min(100, Math.round((correctTotal / attempted) * 100)) : 100,
            streak: typeof streak === 'number' ? streak : nextMetrics[resolvedTeamId]?.streak || 0,
            memberNames: members.map((m) => m.nickname),
            lastEvent: eventLabel || (correct ? `+${pointsDelta} pts (${player.nickname})` : `Missed (${player.nickname})`),
          };
        } else if (nextMetrics[resolvedTeamId]) {
          const curM = nextMetrics[resolvedTeamId];
          const attempted = curM.attemptedTasks + 1;
          const correctTotal = curM.correctTasks + (correct ? 1 : 0);
          nextMetrics[resolvedTeamId] = {
            ...curM,
            attemptedTasks: attempted,
            correctTasks: correctTotal,
            completedTasks: curM.completedTasks + (correct ? 1 : 0),
            points: curM.points + Math.max(0, pointsDelta),
            accuracyPct: Math.min(100, Math.round((correctTotal / attempted) * 100)),
            streak: typeof streak === 'number' ? streak : curM.streak,
            lastEvent: eventLabel || (correct ? `+${pointsDelta} pts` : 'Missed task'),
          };
        }
        setHostArcadeRoom((prev) =>
          prev && prev.roomCode === hostArcadeRoom.roomCode
            ? { ...prev, players, teamMetrics: nextMetrics, updatedAtMs: Date.now() }
            : prev
        );
        void trackCloudSync(() =>
          firebaseClient.recordCloudArcadeTask({
            roomCode: hostArcadeRoom.roomCode,
            correct,
            pointsDelta,
            streak,
            eventLabel,
            teamIdFallback,
            actorUid: currentUid,
          })
        ).catch(() => {});
        return;
      }

      const updated = nearbySync.recordHostArcadeTask({
        roomCode: hostArcadeRoom.roomCode,
        playerUid: currentUid,
        teamIdFallback,
        correct,
        pointsDelta,
        streak,
        eventLabel,
      });
      if (updated) setHostArcadeRoom(updated);
    },
    [currentUid, hostArcadeMode, hostArcadeRoom, trackCloudSync]
  );

  const sendHostArcadeChatMessage = useCallback<AppContextValue['sendHostArcadeChatMessage']>(
    (text, messageType = 'TEXT') => {
      if (!hostArcadeRoom) return;
      const clean = text.trim();
      if (!clean) return;
      const playerRec = hostArcadeRoom.players?.[currentUid];
      const senderName = playerRec?.nickname || profileRef.current.displayName || 'Player';
      const avatarColor = playerRec?.avatarColor || 'INDIGO';
      const hostSender = isOfflineMode ? false : hostArcadeRoom.hostUid === currentUid;
      if (hostArcadeMode === 'CLOUD') {
        const tempId = `opt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        setHostArcadeRoom((prev) =>
          prev && prev.roomCode === hostArcadeRoom.roomCode
            ? {
                ...prev,
                messages: [
                  ...(prev.messages || []),
                  {
                    id: tempId,
                    roomCode: hostArcadeRoom.roomCode,
                    senderUid: currentUid,
                    senderName,
                    avatarColor,
                    hostSender,
                    messageType,
                    text: clean,
                    createdAtMs: Date.now(),
                  },
                ],
              }
            : prev
        );
        void firebaseClient
          .sendCloudArcadeMessage({
            roomCode: hostArcadeRoom.roomCode,
            senderName,
            avatarColor,
            hostSender,
            messageType,
            text: clean,
            actorUid: currentUid,
          })
          .catch(() => {});
        return;
      }
      const updated = nearbySync.sendHostArcadeMessage({
        roomCode: hostArcadeRoom.roomCode,
        senderUid: currentUid,
        senderName,
        avatarColor,
        hostSender,
        messageType,
        text: clean,
      });
      if (updated) setHostArcadeRoom(updated);
    },
    [currentUid, hostArcadeMode, hostArcadeRoom, isOfflineMode]
  );

  const deleteHostArcadeChatMessage = useCallback<AppContextValue['deleteHostArcadeChatMessage']>(
    (messageId) => {
      if (!hostArcadeRoom) return;
      if (hostArcadeMode === 'CLOUD') {
        if (!firebaseClient.isSignedIn()) {
          toast('Sign in with Google to delete Cloud room messages.', 'info');
          return;
        }
        setHostArcadeRoom((prev) =>
          prev && prev.roomCode === hostArcadeRoom.roomCode
            ? {
                ...prev,
                messages: (prev.messages || []).filter((m) => m.id !== messageId),
              }
            : prev
        );
        void firebaseClient
          .deleteCloudArcadeMessage(hostArcadeRoom.roomCode, messageId)
          .catch((err) => toast(formatRoomErrorMessage(err, 'Could not delete message.'), 'error'));
        return;
      }
      const updated = nearbySync.deleteHostArcadeMessage({
        roomCode: hostArcadeRoom.roomCode,
        messageId,
      });
      if (updated) setHostArcadeRoom(updated);
    },
    [hostArcadeMode, hostArcadeRoom, toast]
  );

  const leaveHostArcadeRoom = useCallback(() => {
    if (!hostArcadeRoom) return;
    const code = hostArcadeRoom.roomCode;
    const isHost = hostArcadeRoom.hostUid === currentUid;
    markRoomClosed(closedRoomCodesRef.current, code);
    delete prevArcadePlayersRef.current[code];
    setHostArcadeRoom(null);
    setRoomBookmark(null);
    if (hostArcadeMode === 'CLOUD') {
      if (isHost) {
        void firebaseClient.closeCloudArcadeRoom(code).catch(() => {});
        toast(`Closed Cloud Arcade room ${code}.`, 'info');
      } else {
        void firebaseClient.leaveCloudArcadePlayer({ roomCode: code, actorUid: currentUid }).catch(() => {});
        toast(`Left Cloud Arcade room ${code}.`, 'info');
      }
    } else if (isHost) {
      nearbySync.closeHostArcadeRoom(code);
      toast(`Closed Arcade room ${code}.`, 'info');
    } else {
      nearbySync.leaveHostArcadeRoom({ roomCode: code, playerUid: currentUid });
      toast(`Left Arcade room ${code}.`, 'info');
    }
  }, [currentUid, hostArcadeMode, hostArcadeRoom, setRoomBookmark, toast]);

  // Unified Live Speaking Competition Room actions (prevents session stacking across tabs & routes)
  const createSpeakingRoom = useCallback<AppContextValue['createSpeakingRoom']>(
    async ({
      mode,
      challengeId,
      challengeTitle,
      cefrFilter = 'ALL',
      categoryFilter = 'ALL',
      totalRounds = 2,
      turnDurationSec = 45,
    }) => {
      if (mode === 'CLOUD' && isOfflineMode) {
        throw new Error('CLOUD_SIGN_IN_REQUIRED');
      }
      await prepareEnterRoomSession('SPEAKING');
      const created =
        mode === 'CLOUD'
          ? await trackCloudSync(() =>
              firebaseClient.createCloudSpeakingRoom({
                hostName: profileRef.current.displayName || 'Host',
                avatarColor: 'INDIGO',
                challengeId,
                cefrFilter,
                categoryFilter,
                totalRounds,
                turnDurationSec,
              })
            )
          : nearbySync.createSpeakingRoom({
              hostUid: currentUid,
              hostName: profileRef.current.displayName || 'Host',
              avatarColor: 'INDIGO',
              challengeId,
              cefrFilter,
              categoryFilter,
              totalRounds,
              turnDurationSec,
            });
      clearRoomClosed(closedRoomCodesRef.current, created.roomCode);
      setSpeakingRoomMode(mode);
      setSpeakingRoom(created);
      setRoomBookmark({
        kind: 'SPEAKING',
        mode,
        roomCode: created.roomCode,
        title: challengeTitle || 'Speaking Room',
        isHost: true,
        updatedAtMs: Date.now(),
      });
      sfx.playBuzzer();
      toast(
        `Speaking Room ${created.roomCode} created (${mode === 'CLOUD' ? 'Cloud Live' : 'Local Cross-Tab'})!`,
        'info'
      );
      return created;
    },
    [currentUid, isOfflineMode, prepareEnterRoomSession, setRoomBookmark, sfx, toast, trackCloudSync]
  );

  const connectLocalSpeakingToCloud = useCallback<AppContextValue['connectLocalSpeakingToCloud']>(
    async (challengeTitle = 'Speaking Room') => {
      const current = speakingRoomRef.current;
      if (!current || speakingRoomModeRef.current !== 'LOCAL') {
        throw new Error('Open a Local Speaking Room first.');
      }
      if (isOfflineMode) {
        throw new Error('CLOUD_SIGN_IN_REQUIRED');
      }
      const created = await trackCloudSync(async () => {
        const cloudRoom = await firebaseClient.createCloudSpeakingRoom({
          hostName: current.hostName || profileRef.current.displayName || 'Host',
          avatarColor: 'INDIGO',
          challengeId: current.challengeId,
          cefrFilter: current.cefrFilter,
          categoryFilter: current.categoryFilter,
          totalRounds: current.totalRounds,
          turnDurationSec: current.turnDurationSec,
          preferredRoomCode: current.roomCode,
        });
        if (current.roundNumber > 1 || (current.turns || []).length > 0) {
          await firebaseClient.updateCloudSpeakingRoom(cloudRoom.roomCode, {
            roundNumber: current.roundNumber,
            turns: current.turns || [],
          });
        }
        return cloudRoom;
      });
      nearbySync.markLocalSpeakingBridged(current.roomCode, created.roomCode);
      clearRoomClosed(closedRoomCodesRef.current, created.roomCode);
      const synced: LocalSpeakingRoom = {
        ...created,
        roundNumber: current.roundNumber,
        turns: current.turns || [],
      };
      setSpeakingRoomMode('CLOUD');
      setSpeakingRoom(synced);
      setRoomBookmark({
        kind: 'SPEAKING',
        mode: 'CLOUD',
        roomCode: created.roomCode,
        title: challengeTitle,
        isHost: synced.hostUid === currentUid,
        updatedAtMs: Date.now(),
      });
      sfx.playSuccess();
      toast(`Connected Speaking Room to Cloud! Live PIN: ${created.roomCode}`, 'info');
      return synced;
    },
    [currentUid, isOfflineMode, setRoomBookmark, sfx, toast, trackCloudSync]
  );

  const joinSpeakingRoomByPin = useCallback<AppContextValue['joinSpeakingRoomByPin']>(
    async ({ roomCode, nickname, avatarColor = 'CORAL', preferredMode = 'AUTO' }) => {
      const clean = roomCode.trim().toUpperCase();
      if (!/^[A-Z0-9]{6}$/.test(clean)) {
        throw new RoomNotFoundError('Enter a valid 6-character Speaking Room PIN.');
      }
      const nick = (nickname || profileRef.current.displayName || 'Speaker').trim().slice(0, 24) || 'Speaker';
      syncSignedOutPlayerName(nick, 'speaking');
      const localCheck = nearbySync.getSpeakingRoom(clean);

      const joinLocal = async () => {
        await prepareEnterRoomSession('SPEAKING', clean);
        const joined = nearbySync.joinSpeakingRoom({
          roomCode: clean,
          playerUid: currentUid,
          nickname: nick,
          avatarColor,
        });
        clearRoomClosed(closedRoomCodesRef.current, clean);
        setSpeakingRoomMode('LOCAL');
        setSpeakingRoom(joined);
        setRoomBookmark({
          kind: 'SPEAKING',
          mode: 'LOCAL',
          roomCode: clean,
          title: 'Speaking Room',
          isHost: joined.hostUid === currentUid,
          updatedAtMs: Date.now(),
        });
        sfx.playSuccess();
        toast(`Joined Speaking Room ${joined.roomCode}!`, 'info');
        return joined;
      };

      if (preferredMode === 'LOCAL') {
        return await joinLocal();
      }
      if (preferredMode === 'AUTO' && localCheck && !localCheck.bridgedCloudPin) {
        return await joinLocal();
      }

      const targetCloudPin =
        preferredMode === 'AUTO' && localCheck?.bridgedCloudPin ? localCheck.bridgedCloudPin : clean;

      await ensureOnlineForCloudRoomJoin();
      const existsStatus = await firebaseClient.checkCloudRoomExists('SPEAKING', targetCloudPin);
      if (existsStatus === 'NOT_FOUND') {
        throw new RoomNotFoundError(`No Speaking Competition room found for PIN ${targetCloudPin}.`);
      }

      await prepareEnterRoomSession('SPEAKING', targetCloudPin);
      clearRoomClosed(closedRoomCodesRef.current, targetCloudPin);

      const joined = await trackCloudSync(() =>
        firebaseClient.joinCloudSpeakingRoom({
          roomCode: targetCloudPin,
          nickname: nick,
          avatarColor,
          actorUid: currentUid,
        })
      );
      setSpeakingRoomMode('CLOUD');
      setSpeakingRoom(joined);
      setRoomBookmark({
        kind: 'SPEAKING',
        mode: 'CLOUD',
        roomCode: joined.roomCode,
        title: 'Speaking Room',
        isHost: joined.hostUid === currentUid,
        updatedAtMs: Date.now(),
      });
      sfx.playSuccess();
      toast(`Joined Cloud Speaking Room ${joined.roomCode}!`, 'info');
      return joined;
    },
    [currentUid, ensureOnlineForCloudRoomJoin, prepareEnterRoomSession, setRoomBookmark, sfx, syncSignedOutPlayerName, toast, trackCloudSync]
  );

  const updateSpeakingRoomChallenge = useCallback<AppContextValue['updateSpeakingRoomChallenge']>(
    async ({ challengeId, challengeTitle, nextRound }) => {
      const current = speakingRoomRef.current;
      if (!current) return;
      const code = current.roomCode;
      if (speakingRoomModeRef.current === 'CLOUD') {
        await trackCloudSync(() =>
          firebaseClient.updateCloudSpeakingRoom(code, {
            challengeId,
            roundNumber: nextRound,
          })
        );
        setSpeakingRoom((prev) =>
          prev && prev.roomCode === code
            ? { ...prev, challengeId, roundNumber: nextRound, updatedAtMs: Date.now() }
            : prev
        );
      } else {
        const updated = nearbySync.rollSpeakingRoomChallenge({
          roomCode: code,
          challengeId,
          nextRound,
        });
        if (updated) {
          setSpeakingRoom((prev) => (prev && prev.roomCode === code ? { ...updated } : updated));
        }
      }
      setRoomBookmark({
        kind: 'SPEAKING',
        mode: speakingRoomModeRef.current,
        roomCode: code,
        title: challengeTitle || 'Speaking Room',
        isHost: current.hostUid === currentUid,
        updatedAtMs: Date.now(),
      });
      sfx.playClick();
    },
    [currentUid, setRoomBookmark, sfx, trackCloudSync]
  );

  const submitSpeakingRoomTurn = useCallback<AppContextValue['submitSpeakingRoomTurn']>(
    async (turn) => {
      const current = speakingRoomRef.current;
      if (!current) return;
      const code = current.roomCode;
      if (speakingRoomModeRef.current === 'CLOUD') {
        await trackCloudSync(() =>
          firebaseClient.recordCloudSpeakingTurn({
            roomCode: code,
            turn,
            nickname: profileRef.current.displayName || 'Speaker',
            avatarColor: current.players[currentUid]?.avatarColor || 'CORAL',
            actorUid: currentUid,
          })
        );
        setSpeakingRoom((prev) => {
          if (!prev || prev.roomCode !== code) return prev;
          const nextTurns = [...(prev.turns || []), { ...turn, playerUid: currentUid }].slice(-60);
          const nextPlayers = { ...(prev.players || {}) };
          const playerTurns = nextTurns.filter((t) => t.playerUid === currentUid);
          nextPlayers[currentUid] = {
            playerUid: currentUid,
            nickname: profileRef.current.displayName || 'Speaker',
            avatarColor: nextPlayers[currentUid]?.avatarColor || 'CORAL',
            totalScore: playerTurns.reduce((s, t) => s + Number(t.totalScore || 0), 0),
            turnsPlayed: playerTurns.length,
            bestTurnScore: playerTurns.reduce((mx, t) => Math.max(mx, Number(t.totalScore || 0)), 0),
            bonusWordsMatched: playerTurns.reduce(
              (s, t) => s + (t.matchedTargetWords?.length || 0),
              0
            ),
          };
          return { ...prev, turns: nextTurns, players: nextPlayers, updatedAtMs: Date.now() };
        });
      } else {
        const updated = nearbySync.submitSpeakingRoomTurn({
          roomCode: code,
          turn,
        });
        if (updated) setSpeakingRoom({ ...updated });
      }
    },
    [currentUid, trackCloudSync]
  );

  const leaveSpeakingRoom = useCallback(async () => {
    const current = speakingRoomRef.current;
    if (!current) return;
    await cleanupSpeakingSessionSnapshot(current, speakingRoomModeRef.current);
    toast(
      current.hostUid === currentUid
        ? `Closed Speaking room ${current.roomCode}.`
        : `Left Speaking room ${current.roomCode}.`,
      'info'
    );
  }, [cleanupSpeakingSessionSnapshot, currentUid, toast]);

  // Live Quiz Rooms
  const hostRoom = useCallback<AppContextValue['hostRoom']>(
    async ({ mode, quizTitle, cefrLevel, questions, isStoryline }) => {
      if (mode === 'CLOUD') {
        if (isOfflineMode) {
          throw new Error('CLOUD_SIGN_IN_REQUIRED');
        }
        await prepareEnterRoomSession('QUIZ');
        const code = await trackCloudSync(() =>
          firebaseClient.createQuizRoom({
            hostName: profileRef.current.displayName,
            quizTitle,
            cefrLevel,
            questions,
            isStoryline,
          })
        );
        clearRoomClosed(closedRoomCodesRef.current, code);
        prevPlayersByRoomRef.current[code] = [];
        setRoomSession({
          mode: 'CLOUD',
          roomCode: code,
          isHost: true,
          nickname: profileRef.current.displayName,
          avatarColor: 'INDIGO',
          room: {
            roomCode: code,
            hostUid: currentUid,
            hostName: profileRef.current.displayName,
            quizTitle,
            cefrLevel,
            status: RoomStatus.LOBBY,
            currentQuestionIndex: 0,
            questionStartedAtMs: 0,
            questions,
            leaderboard: [],
            ...(typeof isStoryline === 'boolean' ? { isStoryline } : {}),
          },
          players: [],
          roomMessages: [],
          answeredQuestionIndex: -1,
          selectedOptionIndex: null,
        });
        setRoomBookmark({
          kind: 'QUIZ',
          mode: 'CLOUD',
          roomCode: code,
          title: quizTitle,
          isHost: true,
          updatedAtMs: Date.now(),
        });
        void awardActivity({
          activityType: ActivityType.QUIZ,
          title: `Hosted: ${quizTitle}`,
          cefrLevel,
          xpDelta: 30,
          quizzesHostedDelta: 1,
        });
        return code;
      }

      await prepareEnterRoomSession('QUIZ');
      const created = nearbySync.createLocalQuizRoom({
        hostUid: currentUid,
        hostName: profileRef.current.displayName,
        quizTitle,
        cefrLevel,
        questions,
        isStoryline,
      });
      clearRoomClosed(closedRoomCodesRef.current, created.roomCode);
      prevPlayersByRoomRef.current[created.roomCode] = [];
      setRoomSession({
        mode: 'LOCAL',
        roomCode: created.roomCode,
        isHost: true,
        nickname: profileRef.current.displayName,
        avatarColor: 'INDIGO',
        room: created,
        players: [],
        roomMessages: [],
        answeredQuestionIndex: -1,
        selectedOptionIndex: null,
      });
      setRoomBookmark({
        kind: 'QUIZ',
        mode: 'LOCAL',
        roomCode: created.roomCode,
        title: quizTitle,
        isHost: true,
        updatedAtMs: Date.now(),
      });
      void awardActivity({
        activityType: ActivityType.QUIZ,
        title: `Hosted: ${quizTitle}`,
        cefrLevel,
        xpDelta: 30,
        quizzesHostedDelta: 1,
      });
      return created.roomCode;
    },
    [awardActivity, currentUid, isOfflineMode, prepareEnterRoomSession, setRoomBookmark, trackCloudSync]
  );

  const connectLocalQuizRoomToCloud = useCallback(async () => {
    if (!roomSession || roomSession.mode !== 'LOCAL' || !roomSession.room || !roomSession.isHost) {
      throw new Error('Only the host of an active Local Quiz room can connect it to Cloud.');
    }
    if (isOfflineMode) {
      throw new Error('CLOUD_SIGN_IN_REQUIRED');
    }
    const localRoom = roomSession.room;
    const cloudCode = await trackCloudSync(async () => {
      const code = await firebaseClient.createQuizRoom({
        hostName: localRoom.hostName || profileRef.current.displayName,
        quizTitle: localRoom.quizTitle,
        cefrLevel: localRoom.cefrLevel,
        questions: localRoom.questions,
        preferredRoomCode: localRoom.roomCode,
        isStoryline: localRoom.isStoryline,
      });
      if (localRoom.status !== RoomStatus.LOBBY || localRoom.currentQuestionIndex > 0) {
        await firebaseClient.advanceRoomPhase({
          roomCode: code,
          newStatus: localRoom.status,
          questionIndex: localRoom.currentQuestionIndex,
          questionStartedAtMs: localRoom.questionStartedAtMs || Date.now(),
          leaderboard: buildRoomLeaderboardEntries(roomSession.players),
        });
      }
      return code;
    });
    nearbySync.markLocalQuizBridged(localRoom.roomCode, cloudCode);
    clearRoomClosed(closedRoomCodesRef.current, cloudCode);
    prevPlayersByRoomRef.current[cloudCode] = [];
    setRoomSession((prev) =>
      prev
        ? {
            ...prev,
            mode: 'CLOUD',
            roomCode: cloudCode,
            room: {
              ...localRoom,
              roomCode: cloudCode,
              hostUid: currentUid,
              bridgedCloudPin: cloudCode,
            },
            players: [],
          }
        : prev
    );
    setRoomBookmark({
      kind: 'QUIZ',
      mode: 'CLOUD',
      roomCode: cloudCode,
      title: localRoom.quizTitle,
      isHost: true,
      updatedAtMs: Date.now(),
    });
    sfx.playSuccess();
    toast(`Local room connected to Cloud! Cross-device PIN: ${cloudCode}`, 'info');
    return cloudCode;
  }, [currentUid, isOfflineMode, roomSession, setRoomBookmark, sfx, toast, trackCloudSync]);

  const joinRoomByPin = useCallback<AppContextValue['joinRoomByPin']>(
    async ({ roomCode, nickname, avatarColor, preferredMode = 'AUTO' }) => {
      const clean = roomCode.trim().toUpperCase();
      if (!/^[A-Z0-9]{6}$/.test(clean)) {
        throw new RoomNotFoundError('Enter a valid 6-character Room PIN.');
      }
      const nick = nickname.trim().slice(0, 24) || profileRef.current.displayName || 'Friend';
      syncSignedOutPlayerName(nick, 'quiz');

      const tryLocal = async () => {
        await prepareEnterRoomSession('QUIZ', clean);
        const local = nearbySync.joinLocalQuizRoom({
          roomCode: clean,
          playerUid: currentUid,
          nickname: nick,
          avatarColor,
        });
        const players = Object.values(local.players || {}).sort((a, b) => (b.score || 0) - (a.score || 0));
        const me = local.players?.[currentUid];
        const answeredIdx = typeof me?.lastAnsweredQuestion === 'number' ? me.lastAnsweredQuestion : -1;
        const selectedIdx =
          answeredIdx >= 0 && typeof me?.lastAnswerIndex === 'number' && me.lastAnswerIndex >= 0
            ? me.lastAnswerIndex
            : null;
        clearRoomClosed(closedRoomCodesRef.current, clean);
        prevPlayersByRoomRef.current[clean] = players;
        setRoomSession({
          mode: 'LOCAL',
          roomCode: clean,
          isHost: local.hostUid === currentUid,
          nickname: nick,
          avatarColor,
          room: local,
          players,
          roomMessages: (local.messages || []).filter((m) => !isSystemControlMessage(m.text)),
          answeredQuestionIndex: answeredIdx,
          selectedOptionIndex: selectedIdx,
        });
        setRoomBookmark({
          kind: 'QUIZ',
          mode: 'LOCAL',
          roomCode: clean,
          title: local.quizTitle,
          isHost: local.hostUid === currentUid,
          updatedAtMs: Date.now(),
        });
      };

      if (preferredMode === 'LOCAL') {
        await tryLocal();
        return;
      }

      const localCheck = nearbySync.getLocalQuizRoom(clean);
      if (preferredMode === 'AUTO' && localCheck && !localCheck.bridgedCloudPin) {
        await tryLocal();
        return;
      }

      const targetCloudPin =
        preferredMode === 'AUTO' && localCheck?.bridgedCloudPin ? localCheck.bridgedCloudPin : clean;

      const navOnline =
        typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean'
          ? navigator.onLine
          : true;
      if (!navOnline && !browserOnline) {
        throw new Error(CLOUD_JOIN_OFFLINE_ERROR);
      }
      if (navOnline && !browserOnline) {
        setBrowserOnline(true);
      }

      const joined = await trackCloudSync(() =>
        firebaseClient.joinRoom({
          roomCode: targetCloudPin,
          nickname: nick,
          avatarColor,
          actorUid: currentUid,
        })
      );

      await prepareEnterRoomSession('QUIZ', targetCloudPin);
      clearRoomClosed(closedRoomCodesRef.current, targetCloudPin);

      prevPlayersByRoomRef.current[targetCloudPin] = joined.players;
      setRoomSession({
        mode: 'CLOUD',
        roomCode: targetCloudPin,
        isHost: joined.isHost,
        nickname: nick,
        avatarColor,
        room: joined.room,
        players: joined.players,
        roomMessages: joined.messages.filter((m) => !isSystemControlMessage(m.text)),
        answeredQuestionIndex: joined.answeredQuestionIndex,
        selectedOptionIndex: joined.selectedOptionIndex,
      });
      setRoomBookmark({
        kind: 'QUIZ',
        mode: 'CLOUD',
        roomCode: targetCloudPin,
        title: joined.room.quizTitle,
        isHost: joined.isHost,
        updatedAtMs: Date.now(),
      });
    },
    [browserOnline, currentUid, prepareEnterRoomSession, setRoomBookmark, syncSignedOutPlayerName, trackCloudSync]
  );

  const restoreBookmarkedRoomSession = useCallback(
    async (bm: ActiveRoomBookmark, opts?: { silent?: boolean }): Promise<boolean> => {
      if (!shouldAcceptRoomSnapshot({ roomCode: bm.roomCode, closedCodes: closedRoomCodesRef.current })) {
        return false;
      }
      const nick = profileRef.current.displayName || 'Explorer';
      if (bm.kind === 'QUIZ') {
        if (bm.mode === 'LOCAL') {
          const local = nearbySync.getLocalQuizRoom(bm.roomCode);
          if (!local) {
            throw new RoomNotFoundError(`Local quiz room ${bm.roomCode} ended.`);
          }
          const resolvedLocal =
            local.hostUid === currentUid || local.players?.[currentUid]
              ? local
              : nearbySync.joinLocalQuizRoom({
                  roomCode: bm.roomCode,
                  playerUid: currentUid,
                  nickname: nick,
                  avatarColor: 'INDIGO',
                });
          const players = Object.values(resolvedLocal.players || {}).sort(
            (a, b) => (b.score || 0) - (a.score || 0)
          );
          const me = resolvedLocal.players?.[currentUid];
          const answeredIdx = typeof me?.lastAnsweredQuestion === 'number' ? me.lastAnsweredQuestion : -1;
          const selectedIdx =
            answeredIdx >= 0 && typeof me?.lastAnswerIndex === 'number' && me.lastAnswerIndex >= 0
              ? me.lastAnswerIndex
              : null;
          prevPlayersByRoomRef.current[bm.roomCode] = players;
          setRoomSession({
            mode: 'LOCAL',
            roomCode: bm.roomCode,
            isHost: resolvedLocal.hostUid === currentUid,
            nickname: nick,
            avatarColor: 'INDIGO',
            room: resolvedLocal,
            players,
            roomMessages: (resolvedLocal.messages || []).filter((m) => !isSystemControlMessage(m.text)),
            answeredQuestionIndex: answeredIdx,
            selectedOptionIndex: selectedIdx,
          });
          return true;
        }
        if (bm.isHost && isOfflineMode) return false;
        await ensureOnlineForCloudRoomJoin();
        const res = await trackCloudSync(() =>
          firebaseClient.reconnectQuizRoom({
            roomCode: bm.roomCode,
            nickname: nick,
            avatarColor: 'INDIGO',
            actorUid: currentUid,
          })
        );
        if (!shouldAcceptRoomSnapshot({ roomCode: res.room.roomCode, closedCodes: closedRoomCodesRef.current })) {
          return false;
        }
        prevPlayersByRoomRef.current[res.room.roomCode] = res.players;
        setRoomSession({
          mode: 'CLOUD',
          roomCode: res.room.roomCode,
          isHost: res.isHost,
          nickname: nick,
          avatarColor: 'INDIGO',
          room: res.room,
          players: res.players,
          roomMessages: res.messages.filter((m) => !isSystemControlMessage(m.text)),
          answeredQuestionIndex: res.answeredQuestionIndex,
          selectedOptionIndex: res.selectedOptionIndex,
        });
        setRoomBookmark({
          kind: 'QUIZ',
          mode: 'CLOUD',
          roomCode: res.room.roomCode,
          title: res.room.quizTitle,
          isHost: res.isHost,
          updatedAtMs: Date.now(),
        });
        if (!opts?.silent && res.isHost) {
          toast(`Restored open Host Quiz room ${res.room.roomCode}!`, 'info');
        }
        return true;
      }

      if (bm.kind === 'ARCADE') {
        if (bm.mode === 'LOCAL') {
          const local = nearbySync.getHostArcadeRoom(bm.roomCode);
          if (!local) {
            throw new RoomNotFoundError(`Local arcade room ${bm.roomCode} ended.`);
          }
          const resolved =
            local.hostUid === currentUid || local.players?.[currentUid]
              ? local
              : nearbySync.joinHostArcadeRoom({
                  roomCode: bm.roomCode,
                  playerUid: currentUid,
                  nickname: nick,
                });
          prevArcadePlayersRef.current[resolved.roomCode] = Object.values(resolved.players || {}).map((p) => ({
            playerUid: p.playerUid,
            nickname: p.nickname,
          }));
          setHostArcadeMode('LOCAL');
          setHostArcadeRoom(resolved);
          return true;
        }
        if (bm.isHost && isOfflineMode) return false;
        await ensureOnlineForCloudRoomJoin();
        const res = await trackCloudSync(() =>
          firebaseClient.reconnectCloudArcadeRoom({
            roomCode: bm.roomCode,
            nickname: nick,
            actorUid: currentUid,
          })
        );
        if (!shouldAcceptRoomSnapshot({ roomCode: res.room.roomCode, closedCodes: closedRoomCodesRef.current })) {
          return false;
        }
        prevArcadePlayersRef.current[res.room.roomCode] = Object.values(res.room.players || {}).map((p) => ({
          playerUid: p.playerUid,
          nickname: p.nickname,
        }));
        setHostArcadeMode('CLOUD');
        setHostArcadeRoom(res.room);
        setRoomBookmark({
          kind: 'ARCADE',
          mode: 'CLOUD',
          roomCode: res.room.roomCode,
          title: res.room.gameTitle,
          isHost: res.room.hostUid === currentUid,
          updatedAtMs: Date.now(),
        });
        if (!opts?.silent && res.room.hostUid === currentUid) {
          toast(`Restored open Host Arcade room ${res.room.roomCode}!`, 'info');
        }
        return true;
      }

      if (bm.kind === 'SPEAKING') {
        if (bm.mode === 'LOCAL') {
          const local = nearbySync.getSpeakingRoom(bm.roomCode);
          if (!local) {
            throw new RoomNotFoundError(`Local speaking room ${bm.roomCode} ended.`);
          }
          const resolved =
            local.hostUid === currentUid || local.players?.[currentUid]
              ? local
              : nearbySync.joinSpeakingRoom({
                  roomCode: bm.roomCode,
                  playerUid: currentUid,
                  nickname: nick,
                  avatarColor: 'CORAL',
                });
          setSpeakingRoomMode('LOCAL');
          setSpeakingRoom(resolved);
          return true;
        }
        if (bm.isHost && isOfflineMode) return false;
        await ensureOnlineForCloudRoomJoin();
        const cloud = await trackCloudSync(() =>
          firebaseClient.reconnectCloudSpeakingRoom({
            roomCode: bm.roomCode,
            nickname: nick,
            avatarColor: 'CORAL',
            actorUid: currentUid,
          })
        );
        if (!shouldAcceptRoomSnapshot({ roomCode: cloud.roomCode, closedCodes: closedRoomCodesRef.current })) {
          return false;
        }
        setSpeakingRoomMode('CLOUD');
        setSpeakingRoom(cloud);
        setRoomBookmark({
          kind: 'SPEAKING',
          mode: 'CLOUD',
          roomCode: cloud.roomCode,
          title: bm.title || 'Speaking Room',
          isHost: cloud.hostUid === currentUid,
          updatedAtMs: Date.now(),
        });
        if (!opts?.silent && cloud.hostUid === currentUid) {
          toast(`Restored open Host Speaking room ${cloud.roomCode}!`, 'info');
        }
        return true;
      }

      return false;
    },
    [currentUid, ensureOnlineForCloudRoomJoin, isOfflineMode, setRoomBookmark, toast, trackCloudSync]
  );

  // Automatic login resume from Auth screen once Auth / Offline session state settles
  useEffect(() => {
    if (!authReady || autoResumedRef.current) return;
    const nextRoute = resolveAutoResumeRoute({
      currentRoute: route,
      explicitViewParam: explicitViewParamRef.current,
      manualSignedOut: manualSignedOutRef.current,
      hasAuthenticatedUser: Boolean(user),
      savedSessionMode,
      activeRoomBookmark,
    });
    if (nextRoute) {
      autoResumedRef.current = true;
      navigate(nextRoute);
    }
  }, [activeRoomBookmark, authReady, navigate, route, savedSessionMode, user]);

  // Automatic recovery of the exact open bookmarked room after reload or cold restart
  // (never auto-opens another unbookmarked room after host closes a room)
  useEffect(() => {
    if (!authReady || !activeRoomBookmark) return;
    const currentRoomCode =
      activeRoomBookmark.kind === 'QUIZ'
        ? roomSession?.roomCode
        : activeRoomBookmark.kind === 'ARCADE'
          ? hostArcadeRoom?.roomCode
          : speakingRoom?.roomCode;
    if (
      !shouldRestoreBookmarkedRoom({
        bookmark: activeRoomBookmark,
        isOfflineMode,
        hasAuthUser: Boolean(user),
        browserOnline,
        currentRoomCode,
        currentActorUid: currentUid,
        closedCodes: closedRoomCodesRef.current,
      })
    ) {
      return;
    }

    const key = `${activeRoomBookmark.kind}:${activeRoomBookmark.mode}:${activeRoomBookmark.roomCode}:${currentUid}`;
    if (restoredRoomKeyRef.current === key) return;
    restoredRoomKeyRef.current = key;

    void restoreBookmarkedRoomSession(activeRoomBookmark).catch((err) => {
      if (err instanceof RoomNotFoundError || err instanceof RoomClosedError) {
        markRoomClosed(closedRoomCodesRef.current, activeRoomBookmark.roomCode);
        setRoomBookmark(null);
      } else {
        // Allow future retry if network was temporarily down
        restoredRoomKeyRef.current = '';
      }
    });
  }, [
    activeRoomBookmark,
    authReady,
    browserOnline,
    currentUid,
    hostArcadeRoom?.roomCode,
    isOfflineMode,
    restoreBookmarkedRoomSession,
    roomSession?.roomCode,
    setRoomBookmark,
    speakingRoom?.roomCode,
    user,
  ]);

  // Immediate catch-up sync & listener restoration when host/player tab or mobile WebView regains focus
  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    let unmounted = false;

    const markFocusLost = () => {
      resumeSyncStateRef.current.focusLostAtMs = Date.now();
    };

    const runResumeSync = async (trigger: 'focus' | 'visibility' | 'pageshow' | 'online' | 'queued') => {
      if (unmounted) return;
      const navOnline =
        typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean'
          ? navigator.onLine
          : true;
      if (navOnline) {
        setBrowserOnline((prev) => (prev ? prev : true));
      }

      const decision = shouldTriggerFocusResumeSync({
        nowMs: Date.now(),
        isVisible: document.visibilityState !== 'hidden',
        navOnline,
        state: resumeSyncStateRef.current,
      });
      if (!decision.run) {
        if (decision.queueFollowUp) {
          followUpResumeQueuedRef.current = true;
        }
        return;
      }

      const hadFocusLoss =
        resumeSyncStateRef.current.focusLostAtMs > resumeSyncStateRef.current.lastCompletedAtMs;
      resumeSyncStateRef.current.inFlight = true;

      // Always reconcile Local rooms immediately (background tabs miss BroadcastChannel/storage events)
      try {
        syncLocalRoomsRef.current();
      } catch {
        // Ignore local snapshot error
      }

      try {
        const tasks: Promise<unknown>[] = [recheckCloudConnection(true)];
        if (!isOfflineModeRef.current && userUidRef.current && pendingSyncCountRef.current > 0) {
          tasks.push(flushPendingSyncQueue());
        }

        const activeQuiz = roomSessionRef.current;
        const activeArcade = hostArcadeRoomRef.current;
        const activeSpeaking = speakingRoomRef.current;
        const actorUid = currentUidRef.current;

        if (
          activeQuiz?.mode === 'CLOUD' &&
          activeQuiz.roomCode &&
          (!activeQuiz.isHost || !isOfflineModeRef.current) &&
          !closedRoomCodesRef.current.has(activeQuiz.roomCode)
        ) {
          const code = activeQuiz.roomCode;
          if (hadFocusLoss || trigger === 'online') {
            setQuizRoomListenerEpoch((e) => e + 1);
          }
          tasks.push(
            firebaseClient
              .reconnectQuizRoom({
                roomCode: code,
                nickname: activeQuiz.nickname || profileRef.current.displayName,
                avatarColor: activeQuiz.avatarColor || 'INDIGO',
                actorUid,
              })
              .then((res) => {
                if (!shouldAcceptRoomSnapshot({ roomCode: code, closedCodes: closedRoomCodesRef.current })) {
                  return;
                }
                prevPlayersByRoomRef.current[code] = res.players;
                const control = parseQuizRoomControlState(res.messages);
                if (!res.isHost && control.kickedUids.has(actorUid)) {
                  markRoomClosed(closedRoomCodesRef.current, code);
                  setRoomSession((prev) => (prev?.roomCode === code ? null : prev));
                  if (
                    activeRoomBookmarkRef.current?.kind === 'QUIZ' &&
                    activeRoomBookmarkRef.current.roomCode === code
                  ) {
                    setRoomBookmarkRef.current(null);
                  }
                  toastRef.current('You were removed from this room by the host.', 'info');
                  return;
                }
                const nextMsgs = res.messages.filter((m) => !isSystemControlMessage(m.text));
                setRoomSession((prev) => {
                  if (!prev || prev.roomCode !== code) return prev;
                  const sameQuestion =
                    prev.room?.currentQuestionIndex === res.room.currentQuestionIndex;
                  return {
                    ...prev,
                    isHost: res.isHost,
                    room: { ...res.room, locked: control.locked },
                    players: res.players,
                    roomMessages: nextMsgs,
                    answeredQuestionIndex: sameQuestion
                      ? Math.max(prev.answeredQuestionIndex, res.answeredQuestionIndex)
                      : res.answeredQuestionIndex,
                    selectedOptionIndex: sameQuestion
                      ? (prev.selectedOptionIndex ?? res.selectedOptionIndex)
                      : res.selectedOptionIndex,
                  };
                });
              })
              .catch((err) => {
                if (err instanceof RoomNotFoundError || err instanceof RoomClosedError) {
                  markRoomClosed(closedRoomCodesRef.current, code);
                  setRoomSession((prev) => (prev?.roomCode === code ? null : prev));
                  if (
                    activeRoomBookmarkRef.current?.kind === 'QUIZ' &&
                    activeRoomBookmarkRef.current.roomCode === code
                  ) {
                    setRoomBookmarkRef.current(null);
                  }
                  if (err instanceof RoomClosedError && /removed/i.test(err.message)) {
                    toastRef.current(err.message, 'info');
                  }
                }
              })
          );
        } else if (
          hostArcadeModeRef.current === 'CLOUD' &&
          activeArcade?.roomCode &&
          (activeArcade.hostUid !== actorUid || !isOfflineModeRef.current) &&
          !closedRoomCodesRef.current.has(activeArcade.roomCode)
        ) {
          const code = activeArcade.roomCode;
          if (hadFocusLoss || trigger === 'online') {
            setArcadeRoomListenerEpoch((e) => e + 1);
          }
          tasks.push(
            firebaseClient
              .reconnectCloudArcadeRoom({
                roomCode: code,
                nickname: profileRef.current.displayName,
                actorUid,
              })
              .then((res) => {
                if (!shouldAcceptRoomSnapshot({ roomCode: code, closedCodes: closedRoomCodesRef.current })) {
                  return;
                }
                setHostArcadeRoom((prev) => (prev && prev.roomCode === code ? res.room : prev));
              })
              .catch((err) => {
                if (err instanceof RoomNotFoundError || err instanceof RoomClosedError) {
                  markRoomClosed(closedRoomCodesRef.current, code);
                  setHostArcadeRoom((prev) => (prev?.roomCode === code ? null : prev));
                  if (
                    activeRoomBookmarkRef.current?.kind === 'ARCADE' &&
                    activeRoomBookmarkRef.current.roomCode === code
                  ) {
                    setRoomBookmarkRef.current(null);
                  }
                }
              })
          );
        } else if (
          speakingRoomModeRef.current === 'CLOUD' &&
          activeSpeaking?.roomCode &&
          (activeSpeaking.hostUid !== actorUid || !isOfflineModeRef.current) &&
          !closedRoomCodesRef.current.has(activeSpeaking.roomCode)
        ) {
          const code = activeSpeaking.roomCode;
          if (hadFocusLoss || trigger === 'online') {
            setSpeakingRoomListenerEpoch((e) => e + 1);
          }
          tasks.push(
            firebaseClient
              .reconnectCloudSpeakingRoom({
                roomCode: code,
                nickname: profileRef.current.displayName || 'Speaker',
                actorUid,
              })
              .then((res) => {
                if (!shouldAcceptRoomSnapshot({ roomCode: code, closedCodes: closedRoomCodesRef.current })) {
                  return;
                }
                setSpeakingRoom((prev) => (prev && prev.roomCode === code ? res : prev));
              })
              .catch((err) => {
                if (err instanceof RoomNotFoundError || err instanceof RoomClosedError) {
                  markRoomClosed(closedRoomCodesRef.current, code);
                  setSpeakingRoom((prev) => (prev?.roomCode === code ? null : prev));
                  if (
                    activeRoomBookmarkRef.current?.kind === 'SPEAKING' &&
                    activeRoomBookmarkRef.current.roomCode === code
                  ) {
                    setRoomBookmarkRef.current(null);
                  }
                }
              })
          );
        }

        await Promise.allSettled(tasks);
      } finally {
        resumeSyncStateRef.current.inFlight = false;
        resumeSyncStateRef.current.lastCompletedAtMs = Date.now();
        if (followUpResumeQueuedRef.current && !unmounted) {
          followUpResumeQueuedRef.current = false;
          queueMicrotask(() => {
            void runResumeSync('queued');
          });
        }
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        markFocusLost();
      } else {
        void runResumeSync('visibility');
      }
    };
    const handleFocus = () => void runResumeSync('focus');
    const handlePageShow = () => void runResumeSync('pageshow');
    const handleOnline = () => void runResumeSync('online');

    window.addEventListener('blur', markFocusLost);
    window.addEventListener('pagehide', markFocusLost);
    window.addEventListener('focus', handleFocus);
    window.addEventListener('pageshow', handlePageShow);
    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      unmounted = true;
      window.removeEventListener('blur', markFocusLost);
      window.removeEventListener('pagehide', markFocusLost);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('pageshow', handlePageShow);
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [flushPendingSyncQueue, recheckCloudConnection]);

  const rejoinBookmarkedRoom = useCallback(async () => {
    const bm = activeRoomBookmark;
    if (!bm) return;
    try {
      if (bm.kind === 'QUIZ') {
        await restoreBookmarkedRoomSession(bm, { silent: true });
        navigate('quiz');
      } else if (bm.kind === 'ARCADE') {
        await restoreBookmarkedRoomSession(bm, { silent: true });
        navigate('arcade');
      } else if (bm.kind === 'SPEAKING') {
        await restoreBookmarkedRoomSession(bm, { silent: true });
        navigate('speaking');
      }
    } catch (err: any) {
      if (err instanceof RoomNotFoundError || err instanceof RoomClosedError) {
        markRoomClosed(closedRoomCodesRef.current, bm.roomCode);
        setRoomBookmark(null);
      }
      toast(formatRoomErrorMessage(err, `Room ${bm.roomCode} is no longer active.`), 'info');
    }
  }, [activeRoomBookmark, navigate, restoreBookmarkedRoomSession, setRoomBookmark, toast]);

  const leaveRoom = useCallback(async () => {
    if (!roomSession) return;
    const { mode, roomCode, isHost } = roomSession;
    markRoomClosed(closedRoomCodesRef.current, roomCode);
    delete prevPlayersByRoomRef.current[roomCode];
    setRoomSession(null);
    setRoomBookmark(null);
    setHostAlerts((prev) => prev.filter((a) => a.roomCode !== roomCode));
    try {
      if (mode === 'LOCAL') {
        if (isHost) nearbySync.closeLocalQuizRoom(roomCode);
        else nearbySync.leaveLocalQuizRoom({ roomCode, playerUid: currentUid });
      } else {
        if (isHost) await firebaseClient.deleteQuizRoom(roomCode);
        else await firebaseClient.leaveRoomPlayer({ roomCode, actorUid: currentUid });
      }
    } catch {
      // Room was already optimistically exited & marked closed locally
    }
  }, [currentUid, roomSession, setRoomBookmark]);

  const advanceRoomPhase = useCallback(
    async (newStatus: RoomStatus | string, nextQuestionIndex?: number) => {
      if (!roomSession?.room) return;
      const previousSession = roomSession;
      const idx = nextQuestionIndex ?? roomSession.room.currentQuestionIndex;
      const startedAt = newStatus === RoomStatus.QUESTION ? Date.now() : roomSession.room.questionStartedAtMs;
      const leaderboard = buildRoomLeaderboardEntries(roomSession.players);

      if (newStatus === RoomStatus.REVEAL) sfx.playReveal();
      else if (newStatus === RoomStatus.PODIUM) {
        sfx.playFanfare();
      } else {
        sfx.playClick();
      }

      setRoomSession((prev) =>
        prev && prev.room
          ? {
              ...prev,
              room: {
                ...prev.room,
                status: newStatus,
                currentQuestionIndex: idx,
                questionStartedAtMs: startedAt,
                paused: false,
                pausedRemainingSec: undefined,
                leaderboard,
              },
              answeredQuestionIndex:
                newStatus === RoomStatus.QUESTION && idx !== prev.room.currentQuestionIndex
                  ? -1
                  : prev.answeredQuestionIndex,
              selectedOptionIndex:
                newStatus === RoomStatus.QUESTION && idx !== prev.room.currentQuestionIndex
                  ? null
                  : prev.selectedOptionIndex,
            }
          : prev
      );

      if (roomSession.mode === 'LOCAL') {
        nearbySync.advanceLocalRoomPhase({
          roomCode: roomSession.roomCode,
          newStatus,
          questionIndex: idx,
          questionStartedAtMs: startedAt,
          leaderboard,
        });
      } else {
        try {
          await trackCloudSync(() =>
            firebaseClient.advanceRoomPhase({
              roomCode: roomSession.roomCode,
              newStatus,
              questionIndex: idx,
              questionStartedAtMs: startedAt,
              leaderboard,
            })
          );
        } catch (err) {
          setRoomSession((prev) => (prev && prev.roomCode === previousSession.roomCode ? previousSession : prev));
          throw err;
        }
      }
    },
    [roomSession, sfx, trackCloudSync]
  );

  const toggleRoomPause = useCallback(async () => {
    if (!roomSession?.room || !roomSession.isHost || roomSession.room.status !== RoomStatus.QUESTION) return;
    const room = roomSession.room;
    const q = room.questions[room.currentQuestionIndex];
    const limit = resolveQuestionLimitSec(q, DifficultyLevel.MEDIUM);
    if (limit <= 0) return;

    const currentlyPaused = Boolean(room.paused);
    sfx.playClick();

    if (!currentlyPaused) {
      const elapsedSec = Math.floor((Date.now() - (room.questionStartedAtMs || Date.now())) / 1000);
      const remaining = Math.max(1, Math.min(120, limit - elapsedSec));
      setRoomSession((prev) =>
        prev && prev.room
          ? { ...prev, room: { ...prev.room, paused: true, pausedRemainingSec: remaining } }
          : prev
      );
      if (roomSession.mode === 'LOCAL') {
        nearbySync.setLocalRoomTimerState({
          roomCode: roomSession.roomCode,
          paused: true,
          pausedRemainingSec: remaining,
        });
      } else {
        await trackCloudSync(() =>
          firebaseClient.setRoomPauseState({
            roomCode: roomSession.roomCode,
            paused: true,
            pausedRemainingSec: remaining,
          })
        );
      }
      toast(`Quiz paused (${remaining}s left).`, 'info');
      return;
    }

    const frozen = Math.max(1, Math.min(120, Number(room.pausedRemainingSec ?? limit)));
    const resumedStartedAt = Date.now() - (limit - frozen) * 1000;
    setRoomSession((prev) =>
      prev && prev.room
        ? {
            ...prev,
            room: {
              ...prev.room,
              paused: false,
              pausedRemainingSec: 0,
              questionStartedAtMs: resumedStartedAt,
            },
          }
        : prev
    );
    if (roomSession.mode === 'LOCAL') {
      nearbySync.setLocalRoomTimerState({
        roomCode: roomSession.roomCode,
        paused: false,
        questionStartedAtMs: resumedStartedAt,
      });
    } else {
      const leaderboard = buildRoomLeaderboardEntries(roomSession.players);
      await trackCloudSync(() =>
        firebaseClient.advanceRoomPhase({
          roomCode: roomSession.roomCode,
          newStatus: RoomStatus.QUESTION,
          questionIndex: room.currentQuestionIndex,
          questionStartedAtMs: resumedStartedAt,
          leaderboard,
        })
      );
    }
    toast('Quiz resumed!', 'info');
  }, [roomSession, sfx, toast, trackCloudSync]);

  const toggleRoomLock = useCallback(async () => {
    if (!roomSession?.room || !roomSession.isHost) return;
    const nextLocked = !roomSession.room.locked;
    sfx.playClick();
    setRoomSession((prev) =>
      prev && prev.room && prev.roomCode === roomSession.roomCode
        ? { ...prev, room: { ...prev.room, locked: nextLocked } }
        : prev
    );
    if (roomSession.mode === 'LOCAL') {
      nearbySync.setLocalQuizLocked(roomSession.roomCode, nextLocked);
    } else {
      await trackCloudSync(() =>
        firebaseClient.sendRoomMessage({
          roomCode: roomSession.roomCode,
          senderName: profileRef.current.displayName || 'Host',
          avatarColor: roomSession.avatarColor || 'INDIGO',
          hostSender: true,
          messageType: 'TEXT',
          text: formatQuizLockControlMessage(nextLocked),
          actorUid: currentUidRef.current,
        })
      );
    }
    toast(nextLocked ? 'Room locked — no new players can join.' : 'Room unlocked — open for players.', 'info');
  }, [roomSession, sfx, toast, trackCloudSync]);

  const kickRoomPlayer = useCallback(
    async (playerUid: string, nickname?: string) => {
      if (!roomSession?.room || !roomSession.isHost) return;
      const targetUid = String(playerUid || '').trim();
      if (!targetUid || targetUid === roomSession.room.hostUid || targetUid === currentUidRef.current) return;
      const code = roomSession.roomCode;
      const label =
        String(nickname || '').trim() ||
        roomSession.players.find((p) => (p.playerUid || p.uid) === targetUid)?.nickname ||
        'Player';
      sfx.playClick();

      // Update previous roster cache first so departure diff does not show a duplicate "left" alert
      const existingPrev = prevPlayersByRoomRef.current[code] || [];
      prevPlayersByRoomRef.current[code] = existingPrev.filter(
        (p) => (p.playerUid || p.uid) !== targetUid
      );
      setRoomSession((prev) =>
        prev && prev.roomCode === code
          ? {
              ...prev,
              players: prev.players.filter((p) => (p.playerUid || p.uid) !== targetUid),
            }
          : prev
      );

      if (roomSession.mode === 'LOCAL') {
        nearbySync.kickLocalQuizPlayer(code, targetUid);
      } else {
        await trackCloudSync(() =>
          Promise.all([
            firebaseClient.kickRoomPlayer(code, targetUid),
            firebaseClient.sendRoomMessage({
              roomCode: code,
              senderName: profileRef.current.displayName || 'Host',
              avatarColor: roomSession.avatarColor || 'INDIGO',
              hostSender: true,
              messageType: 'TEXT',
              text: formatQuizKickControlMessage(targetUid),
              actorUid: currentUidRef.current,
            }),
          ])
        );
      }
      toast(`Removed ${label} from the room.`, 'info');
    },
    [roomSession, sfx, toast, trackCloudSync]
  );

  const syncQuizRoomNow = useCallback(
    async (silent = false) => {
      const activeQuiz = roomSessionRef.current;
      if (!activeQuiz?.roomCode) return;
      const code = activeQuiz.roomCode;
      if (activeQuiz.mode === 'LOCAL') {
        try {
          syncLocalRoomsRef.current();
          if (!silent) toast('Local room synced.', 'info');
        } catch {
          if (!silent) toast('Could not refresh local room.', 'error');
        }
        return;
      }
      if (closedRoomCodesRef.current.has(code)) return;
      if (!silent) sfx.playClick();
      setQuizRoomListenerEpoch((e) => e + 1);
      await recheckCloudConnection(true);
      try {
        const res = await firebaseClient.reconnectQuizRoom({
          roomCode: code,
          nickname: activeQuiz.nickname || profileRef.current.displayName,
          avatarColor: activeQuiz.avatarColor || 'INDIGO',
          actorUid: currentUidRef.current,
        });
        if (!shouldAcceptRoomSnapshot({ roomCode: code, closedCodes: closedRoomCodesRef.current })) {
          return;
        }
        const control = parseQuizRoomControlState(res.messages);
        if (!res.isHost && control.kickedUids.has(currentUidRef.current)) {
          markRoomClosed(closedRoomCodesRef.current, code);
          setRoomSession((prev) => (prev?.roomCode === code ? null : prev));
          if (
            activeRoomBookmarkRef.current?.kind === 'QUIZ' &&
            activeRoomBookmarkRef.current.roomCode === code
          ) {
            setRoomBookmarkRef.current(null);
          }
          toastRef.current('You were removed from this room by the host.', 'info');
          return;
        }
        prevPlayersByRoomRef.current[code] = res.players;
        const nextMsgs = res.messages.filter((m) => !isSystemControlMessage(m.text));
        setRoomSession((prev) => {
          if (!prev || prev.roomCode !== code) return prev;
          const sameQuestion =
            prev.room?.currentQuestionIndex === res.room.currentQuestionIndex;
          return {
            ...prev,
            isHost: res.isHost,
            room: { ...res.room, locked: control.locked },
            players: res.players,
            roomMessages: nextMsgs,
            answeredQuestionIndex: sameQuestion
              ? Math.max(prev.answeredQuestionIndex, res.answeredQuestionIndex)
              : res.answeredQuestionIndex,
            selectedOptionIndex: sameQuestion
              ? (prev.selectedOptionIndex ?? res.selectedOptionIndex)
              : res.selectedOptionIndex,
          };
        });
        if (!silent) toast('Room synced live!', 'info');
      } catch (err) {
        if (err instanceof RoomNotFoundError || err instanceof RoomClosedError) {
          markRoomClosed(closedRoomCodesRef.current, code);
          setRoomSession((prev) => (prev?.roomCode === code ? null : prev));
          if (
            activeRoomBookmarkRef.current?.kind === 'QUIZ' &&
            activeRoomBookmarkRef.current.roomCode === code
          ) {
            setRoomBookmarkRef.current(null);
          }
          if (!silent) toast(formatRoomErrorMessage(err, 'Room is no longer active.'), 'info');
        } else if (!silent) {
          toast('Sync delayed — will retry automatically.', 'error');
        }
      }
    },
    [recheckCloudConnection, sfx, toast]
  );

  const toggleArcadeRoomLock = useCallback(async () => {
    if (!hostArcadeRoom || hostArcadeRoom.hostUid !== currentUid) return;
    const nextLocked = !hostArcadeRoom.locked;
    const code = hostArcadeRoom.roomCode;
    sfx.playClick();
    if (hostArcadeMode === 'LOCAL') {
      const updated = nearbySync.setLocalArcadeLocked(code, nextLocked);
      if (updated) setHostArcadeRoom(updated);
      toast(nextLocked ? 'Arcade room locked — new players blocked.' : 'Arcade room unlocked!', 'info');
      return;
    }
    setHostArcadeRoom((prev) => (prev && prev.roomCode === code ? { ...prev, locked: nextLocked } : prev));
    try {
      await firebaseClient.sendCloudArcadeMessage({
        roomCode: code,
        senderName: profile.displayName || 'Host',
        avatarColor: 'INDIGO',
        hostSender: true,
        messageType: 'TEXT',
        text: formatQuizLockControlMessage(nextLocked),
      });
      toast(nextLocked ? 'Arcade room locked — new players blocked.' : 'Arcade room unlocked!', 'info');
    } catch {
      setHostArcadeRoom((prev) => (prev && prev.roomCode === code ? { ...prev, locked: !nextLocked } : prev));
      toast('Could not update Arcade room lock status.', 'error');
    }
  }, [hostArcadeRoom, hostArcadeMode, currentUid, profile.displayName, sfx, toast]);

  const kickArcadeRoomPlayer = useCallback(
    async (targetUid: string, nickname: string) => {
      if (!hostArcadeRoom || hostArcadeRoom.hostUid !== currentUid) return;
      if (!targetUid || targetUid === currentUid) return;
      const code = hostArcadeRoom.roomCode;
      sfx.playClick();
      if (hostArcadeMode === 'LOCAL') {
        const updated = nearbySync.kickLocalArcadePlayer(code, targetUid);
        if (updated) setHostArcadeRoom(updated);
        toast(`Removed ${nickname} from the Arcade room.`, 'info');
        return;
      }
      setHostArcadeRoom((prev) => {
        if (!prev || prev.roomCode !== code) return prev;
        const players = { ...(prev.players || {}) };
        delete players[targetUid];
        return { ...prev, players };
      });
      try {
        await firebaseClient.kickCloudArcadePlayer({
          roomCode: code,
          targetPlayerUid: targetUid,
          hostName: profile.displayName || 'Host',
          avatarColor: 'INDIGO',
        });
        toast(`Removed ${nickname} from the Arcade room.`, 'info');
      } catch {
        toast(`Could not remove ${nickname}.`, 'error');
      }
    },
    [hostArcadeRoom, hostArcadeMode, currentUid, profile.displayName, sfx, toast]
  );

  const syncArcadeRoomNow = useCallback(
    async (silent = false) => {
      if (!hostArcadeRoom) return;
      const code = hostArcadeRoom.roomCode;
      if (hostArcadeMode === 'LOCAL') {
        const fresh = nearbySync.getHostArcadeRoom(code);
        if (fresh) {
          setHostArcadeRoom(fresh);
          if (!silent) toast('Arcade room synced!', 'info');
        }
        return;
      }
      try {
        const res = await firebaseClient.reconnectCloudArcadeRoom({
          roomCode: code,
          nickname: profile.displayName || 'Player',
          avatarColor: 'INDIGO',
          actorUid: currentUid,
        });
        const visibleMsgs = res.messages.filter((m) => !isSystemControlMessage(m.text));
        setHostArcadeRoom({ ...res.room, messages: visibleMsgs });
        if (!silent) toast('Arcade room synced live!', 'info');
      } catch {
        if (!silent) toast('Arcade sync delayed — retrying shortly.', 'error');
      }
    },
    [hostArcadeRoom, hostArcadeMode, currentUid, profile.displayName, toast]
  );

  const toggleSpeakingRoomLock = useCallback(async () => {
    if (!speakingRoom || speakingRoom.hostUid !== currentUid) return;
    const nextLocked = !speakingRoom.locked;
    const code = speakingRoom.roomCode;
    sfx.playClick();
    if (speakingRoomMode === 'LOCAL') {
      const updated = nearbySync.setLocalSpeakingLocked(code, nextLocked);
      if (updated) setSpeakingRoom(updated);
      toast(nextLocked ? 'Speaking room locked — new players blocked.' : 'Speaking room unlocked!', 'info');
      return;
    }
    const ctrlTurn = makeSpeakingLockTurn(nextLocked, currentUid, profile.displayName || 'Host');
    const nextTurns = [...(speakingRoom.turns || []), ctrlTurn].slice(-60);
    setSpeakingRoom((prev) =>
      prev && prev.roomCode === code ? { ...prev, locked: nextLocked, turns: nextTurns } : prev
    );
    try {
      await firebaseClient.updateCloudSpeakingRoom(code, { turns: nextTurns });
      toast(nextLocked ? 'Speaking room locked — new players blocked.' : 'Speaking room unlocked!', 'info');
    } catch {
      toast('Could not update Speaking room lock status.', 'error');
    }
  }, [speakingRoom, speakingRoomMode, currentUid, profile.displayName, sfx, toast]);

  const kickSpeakingRoomPlayer = useCallback(
    async (targetUid: string, nickname: string) => {
      if (!speakingRoom || speakingRoom.hostUid !== currentUid) return;
      if (!targetUid || targetUid === currentUid) return;
      const code = speakingRoom.roomCode;
      sfx.playClick();
      if (speakingRoomMode === 'LOCAL') {
        const updated = nearbySync.kickLocalSpeakingPlayer(code, targetUid);
        if (updated) setSpeakingRoom(updated);
        toast(`Removed ${nickname} from the Speaking room.`, 'info');
        return;
      }
      const nextPlayers = { ...(speakingRoom.players || {}) };
      delete nextPlayers[targetUid];
      const kickTurn = makeSpeakingKickTurn(targetUid, currentUid, profile.displayName || 'Host');
      const nextTurns = [...(speakingRoom.turns || []), kickTurn].slice(-60);
      setSpeakingRoom((prev) =>
        prev && prev.roomCode === code ? { ...prev, players: nextPlayers, turns: nextTurns } : prev
      );
      try {
        await firebaseClient.updateCloudSpeakingRoom(code, { players: nextPlayers, turns: nextTurns });
        toast(`Removed ${nickname} from the Speaking room.`, 'info');
      } catch {
        toast(`Could not remove ${nickname}.`, 'error');
      }
    },
    [speakingRoom, speakingRoomMode, currentUid, profile.displayName, sfx, toast]
  );

  const syncSpeakingRoomNow = useCallback(
    async (silent = false) => {
      if (!speakingRoom) return;
      const code = speakingRoom.roomCode;
      if (speakingRoomMode === 'LOCAL') {
        const fresh = nearbySync.getSpeakingRoom(code);
        if (fresh) {
          setSpeakingRoom(fresh);
          if (!silent) toast('Speaking room synced!', 'info');
        }
        return;
      }
      try {
        const fresh = await firebaseClient.reconnectCloudSpeakingRoom({
          roomCode: code,
          nickname: profile.displayName || 'Speaker',
          avatarColor: 'CORAL',
          actorUid: currentUid,
        });
        setSpeakingRoom(fresh);
        if (!silent) toast('Speaking room synced live!', 'info');
      } catch {
        if (!silent) toast('Speaking sync delayed — retrying shortly.', 'error');
      }
    },
    [speakingRoom, speakingRoomMode, currentUid, profile.displayName, toast]
  );

  // Gentle visible-tab heartbeat to heal stalled Cloud quiz room listeners on mobile/Safari
  useEffect(() => {
    if (!cloudRoomCode || typeof window === 'undefined' || typeof document === 'undefined') return;
    const interval = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      const active = roomSessionRef.current;
      if (!active || active.mode !== 'CLOUD' || active.roomCode !== cloudRoomCode) return;
      if (active.isHost && isOfflineModeRef.current) return;
      if (resumeSyncStateRef.current.inFlight) return;
      void syncQuizRoomNow(true);
    }, 12000);
    return () => window.clearInterval(interval);
  }, [cloudRoomCode, syncQuizRoomNow]);

  const extendRoomTimer = useCallback(
    async (extraSec = 10) => {
      if (!roomSession?.room || !roomSession.isHost || roomSession.room.status !== RoomStatus.QUESTION) return;
      const room = roomSession.room;
      const q = room.questions[room.currentQuestionIndex];
      const limit = resolveQuestionLimitSec(q, DifficultyLevel.MEDIUM);
      if (limit <= 0) return;

      sfx.playClick();
      if (room.paused) {
        const nextFrozen = Math.min(120, Math.max(1, Number(room.pausedRemainingSec ?? limit) + extraSec));
        setRoomSession((prev) =>
          prev && prev.room
            ? { ...prev, room: { ...prev.room, paused: true, pausedRemainingSec: nextFrozen } }
            : prev
        );
        if (roomSession.mode === 'LOCAL') {
          nearbySync.setLocalRoomTimerState({
            roomCode: roomSession.roomCode,
            paused: true,
            pausedRemainingSec: nextFrozen,
          });
        } else {
          await trackCloudSync(() =>
            firebaseClient.setRoomPauseState({
              roomCode: roomSession.roomCode,
              paused: true,
              pausedRemainingSec: nextFrozen,
            })
          );
        }
        toast(`Added +${extraSec}s (${nextFrozen}s remaining).`, 'info');
        return;
      }

      const maxStartedAt = Date.now() + Math.max(0, 120 - limit) * 1000;
      const nextStartedAt = Math.min(maxStartedAt, (room.questionStartedAtMs || Date.now()) + extraSec * 1000);
      setRoomSession((prev) =>
        prev && prev.room
          ? { ...prev, room: { ...prev.room, questionStartedAtMs: nextStartedAt } }
          : prev
      );
      if (roomSession.mode === 'LOCAL') {
        nearbySync.setLocalRoomTimerState({
          roomCode: roomSession.roomCode,
          paused: false,
          questionStartedAtMs: nextStartedAt,
        });
      } else {
        const leaderboard = buildRoomLeaderboardEntries(roomSession.players);
        await trackCloudSync(() =>
          firebaseClient.advanceRoomPhase({
            roomCode: roomSession.roomCode,
            newStatus: RoomStatus.QUESTION,
            questionIndex: room.currentQuestionIndex,
            questionStartedAtMs: nextStartedAt,
            leaderboard,
          })
        );
      }
      toast(`Added +${extraSec}s to timer!`, 'info');
    },
    [roomSession, sfx, toast, trackCloudSync]
  );

  const submitRoomAnswer = useCallback(
    async (
      selectedIndex: number,
      isCorrect: boolean,
      pointsEarned: number,
      newStreak: number,
      answerText?: string,
      options?: { preserveStreak?: boolean }
    ) => {
      if (!roomSession?.room) return;
      const qIdx = roomSession.room.currentQuestionIndex;
      if (roomSession.answeredQuestionIndex === qIdx) return;

      const activeQ = roomSession.room.questions?.[qIdx];
      const preserveStreak = Boolean(options?.preserveStreak ?? (activeQ ? isSlideQuestion(activeQ) : false));
      const me = roomSession.players.find((p) => (p.playerUid || p.uid) === currentUid);
      const nextScore = Number(me?.score || 0) + pointsEarned;

      if (isCorrect || preserveStreak) sfx.playSuccess();
      else sfx.playError();

      const prevSession = roomSession;
      setRoomSession((prev) => {
        if (!prev) return prev;
        const optimisticPlayers = prev.players.map((p) =>
          (p.playerUid || p.uid) === currentUid
            ? {
                ...p,
                score: nextScore,
                streak: preserveStreak ? p.streak : newStreak,
                lastAnswerIndex: selectedIndex,
                lastAnsweredQuestion: qIdx,
                lastAnswerCorrect: isCorrect,
                lastPointsEarned: pointsEarned,
                ...(typeof answerText === 'string' && answerText.trim()
                  ? { lastAnswerText: answerText.trim().slice(0, 120) }
                  : {}),
              }
            : p
        );
        return {
          ...prev,
          players: optimisticPlayers,
          answeredQuestionIndex: qIdx,
          selectedOptionIndex: selectedIndex,
        };
      });

      if (roomSession.mode === 'LOCAL') {
        nearbySync.submitLocalRoomAnswer({
          roomCode: roomSession.roomCode,
          playerUid: currentUid,
          questionIndex: qIdx,
          selectedIndex,
          correct: isCorrect,
          pointsEarned,
          newScore: nextScore,
          newStreak,
          answerText,
          preserveStreak,
        });
      } else {
        try {
          await trackCloudSync(() =>
            firebaseClient.submitRoomAnswer({
              roomCode: roomSession.roomCode,
              questionIndex: qIdx,
              selectedIndex,
              correct: isCorrect,
              pointsEarned,
              newScore: nextScore,
              newStreak,
              answerText,
              preserveStreak,
              actorUid: currentUid,
            })
          );
        } catch (err) {
          setRoomSession((prev) => (prev && prev.roomCode === prevSession.roomCode ? prevSession : prev));
          throw err;
        }
      }
    },
    [currentUid, roomSession, sfx, trackCloudSync]
  );

  const sendRoomChatMessage = useCallback(
    async (text: string, messageType: 'TEXT' | 'REACTION' = 'TEXT') => {
      if (!roomSession) return;
      const clean = text.trim();
      if (!clean) return;
      const senderName = roomSession.nickname || profileRef.current.displayName;
      const avatarColor = roomSession.avatarColor || 'INDIGO';
      if (roomSession.mode === 'LOCAL') {
        nearbySync.sendLocalRoomMessage({
          roomCode: roomSession.roomCode,
          senderUid: currentUid,
          senderName,
          avatarColor,
          hostSender: roomSession.isHost,
          messageType,
          text: clean,
        });
      } else {
        const targetCode = roomSession.roomCode;
        const hostSender = isOfflineMode ? false : roomSession.isHost;
        const tempId = `opt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        setRoomSession((prev) =>
          prev && prev.roomCode === targetCode
            ? {
                ...prev,
                roomMessages: [
                  ...prev.roomMessages,
                  {
                    id: tempId,
                    roomCode: targetCode,
                    senderUid: currentUid,
                    senderName,
                    avatarColor,
                    hostSender,
                    messageType,
                    text: clean,
                    createdAtMs: Date.now(),
                  },
                ],
              }
            : prev
        );
        try {
          await firebaseClient.sendRoomMessage({
            roomCode: targetCode,
            senderName,
            avatarColor,
            hostSender,
            messageType,
            text: clean,
            actorUid: currentUid,
          });
        } catch (err) {
          setRoomSession((prev) =>
            prev && prev.roomCode === targetCode
              ? { ...prev, roomMessages: prev.roomMessages.filter((m) => m.id !== tempId) }
              : prev
          );
          throw err;
        }
      }
    },
    [currentUid, isOfflineMode, roomSession]
  );

  const deleteRoomChatMessage = useCallback(
    async (messageId: string) => {
      if (!roomSession) return;
      if (roomSession.mode === 'LOCAL') {
        const updated = nearbySync.deleteLocalRoomMessage({
          roomCode: roomSession.roomCode,
          messageId,
        });
        setRoomSession((prev) =>
          prev
            ? {
                ...prev,
                roomMessages: updated
                  ? (updated.messages || []).filter((m) => !isSystemControlMessage(m.text))
                  : prev.roomMessages.filter((m) => m.id !== messageId),
              }
            : prev
        );
      } else {
        if (!firebaseClient.isSignedIn()) {
          toast('Sign in with Google to delete Cloud room messages.', 'info');
          return;
        }
        setRoomSession((prev) =>
          prev
            ? { ...prev, roomMessages: prev.roomMessages.filter((m) => m.id !== messageId) }
            : prev
        );
        try {
          await firebaseClient.deleteRoomMessage(roomSession.roomCode, messageId);
        } catch (err) {
          toast(formatRoomErrorMessage(err, 'Could not delete message.'), 'error');
        }
      }
    },
    [roomSession, toast]
  );

  // Team Buzzer Controls
  const openTeamBuzzer = useCallback<AppContextValue['openTeamBuzzer']>(
    ({ contextKey, title, prompt, teams: customTeams, sessionScores }) => {
      const buzzerTeams =
        customTeams && customTeams.length > 0
          ? customTeams
          : DEFAULT_BATTLE_TEAMS.map((t) => ({
              id: t.id,
              name: t.name,
              cefrLevel: CefrLevel.B1,
              motto: t.motto,
              accentColor: t.accentColor,
              leaderUid: 'club',
              leaderName: 'Team Lead',
              channelKind: 'TEAM',
              memberCount: 4,
            }));

      setTeamBuzzer((prev) => ({
        ...prev,
        open: true,
        contextKey,
        title,
        prompt,
        teams: buzzerTeams,
        sessionScores: sessionScores ?? prev.sessionScores,
      }));
      sfx.playClick();
    },
    [sfx]
  );

  const closeTeamBuzzer = useCallback(() => {
    setTeamBuzzer((prev) => ({ ...prev, open: false }));
  }, []);

  const triggerTeamBuzz = useCallback(
    (team: Team) => {
      if (teamBuzzer.activeBuzz && teamBuzzer.activeBuzz.lockUntilMs > Date.now()) {
        return;
      }
      const lockUntilMs = Date.now() + 5000;
      const packet = {
        contextKey: teamBuzzer.contextKey,
        title: teamBuzzer.title,
        prompt: teamBuzzer.prompt,
        teamId: team.id,
        teamName: team.name,
        playerUid: currentUid,
        playerName: profile.displayName,
        avatarColor: avatarColorForTag(team.accentColor),
        lockUntilMs,
      };
      nearbySync.sendBuzzerEvent(packet);
      sfx.playBuzzer();
      haptics.trigger('buzzer');
      setTeamBuzzer((prev) => ({
        ...prev,
        activeBuzz: {
          teamId: packet.teamId,
          teamName: packet.teamName,
          playerUid: packet.playerUid,
          playerName: packet.playerName,
          avatarColor: packet.avatarColor,
          lockUntilMs,
        },
        buzzHistory: [
          {
            id: `bz_${Date.now()}`,
            teamId: team.id,
            teamName: team.name,
            playerName: profile.displayName,
            outcome: 'PENDING' as const,
            pointsDelta: 0,
            atMs: Date.now(),
          },
          ...prev.buzzHistory,
        ].slice(0, 12),
      }));
    },
    [currentUid, haptics, profile.displayName, sfx, teamBuzzer.activeBuzz, teamBuzzer.contextKey, teamBuzzer.prompt, teamBuzzer.title]
  );

  const resolveTeamBuzz = useCallback(
    (outcome: 'AWARDED' | 'WRONG', pointsDelta = 100) => {
      const active = teamBuzzer.activeBuzz;
      if (!active) return;
      if (outcome === 'AWARDED') {
        sfx.playSuccess();
        haptics.trigger('success');
        const updatedContribs = offlineStore.addTeamContribution({
          teamId: active.teamId,
          teamName: active.teamName,
          playerName: active.playerName,
          avatarColor: active.avatarColor,
          points: pointsDelta,
          title: `Buzzer: ${teamBuzzer.title}`,
          gameMode: 'TEAM_BUZZER',
          cefrLevel: String(profile.learningLevel),
          accuracyPct: 100,
          createdAtMs: Date.now(),
        });
        setTeamContributions(updatedContribs);
        toast(`+${pointsDelta} pts awarded to ${active.teamName}!`, 'info');
      } else {
        sfx.playError();
        haptics.trigger('error');
        toast(`${active.teamName} missed — buzzer unlocked!`, 'info');
      }

      nearbySync.clearBuzzerEvent(teamBuzzer.contextKey);
      setTeamBuzzer((prev) => {
        const nextScores = { ...prev.sessionScores };
        if (outcome === 'AWARDED') {
          nextScores[active.teamId] = (nextScores[active.teamId] || 0) + pointsDelta;
        }
        const nextHistory = prev.buzzHistory.map((item, idx) =>
          idx === 0 && item.outcome === 'PENDING'
            ? { ...item, outcome, pointsDelta: outcome === 'AWARDED' ? pointsDelta : 0 }
            : item
        );
        return {
          ...prev,
          activeBuzz: null,
          sessionScores: nextScores,
          buzzHistory: nextHistory,
        };
      });
    },
    [haptics, profile.learningLevel, sfx, teamBuzzer.activeBuzz, teamBuzzer.contextKey, teamBuzzer.title, toast]
  );

  const resetTeamBuzzLock = useCallback(() => {
    nearbySync.clearBuzzerEvent(teamBuzzer.contextKey);
    setTeamBuzzer((prev) => ({ ...prev, activeBuzz: null }));
    sfx.playClick();
  }, [sfx, teamBuzzer.contextKey]);

  const upsertArcadeRoomScore = useCallback<AppContextValue['upsertArcadeRoomScore']>(
    (params) => {
      nearbySync.upsertActiveArcadeRoom(params);
    },
    []
  );

  const removeArcadeRoomScore = useCallback((roomId: string) => {
    nearbySync.removeActiveArcadeRoom(roomId);
  }, []);

  const combinedHostArcadeRooms = useMemo(() => {
    const byCode = new Map<string, HostArcadeRoom>();
    const activeCloud = filterActiveCloudRooms(cloudArcadeRooms, ['FINISHED']);
    const cloudCodes = new Set(activeCloud.map((cr) => cr.roomCode));
    const activeLocal = filterActiveCloudRooms(activeHostArcadeRooms, ['FINISHED']).filter(
      (lr) => !lr.bridgedCloudPin || !cloudCodes.has(lr.bridgedCloudPin)
    );
    for (const lr of activeLocal) byCode.set(lr.roomCode, lr);
    for (const cr of activeCloud) byCode.set(cr.roomCode, cr);
    return Array.from(byCode.values());
  }, [activeHostArcadeRooms, cloudArcadeRooms]);

  // Global Team Leaderboard aggregation (Host Multiplayer Rooms + Match Teams)
  const globalTeamLeaderboard = useMemo<GlobalTeamEntry[]>(() => {
    const map = new Map<string, GlobalTeamEntry>();
    const myHostTeamId = hostArcadeRoom?.players?.[currentUid]?.teamId || profile.teamId;

    for (const bt of DEFAULT_BATTLE_TEAMS) {
      map.set(bt.id, {
        id: bt.id,
        name: bt.name,
        motto: bt.motto,
        accentColor: bt.accentColor,
        memberCount: 1,
        totalPoints: 0,
        livePoints: 0,
        basePoints: 0,
        gamesCount: 0,
        activeRoomsCount: 0,
        isMine: myHostTeamId === bt.id,
      });
    }

    for (const c of teamContributions) {
      const existing = map.get(c.teamId) || {
        id: c.teamId,
        name: c.teamName || c.teamId,
        motto: 'Active LingoClub match team',
        accentColor: 'INDIGO',
        memberCount: 1,
        totalPoints: 0,
        livePoints: 0,
        basePoints: 0,
        gamesCount: 0,
        activeRoomsCount: 0,
        isMine: myHostTeamId === c.teamId,
      };
      existing.basePoints += Number(c.points || 0);
      existing.gamesCount += 1;
      map.set(c.teamId, existing);
    }

    for (const sc of globalScores) {
      if (!sc.teamId) continue;
      const existing = map.get(sc.teamId);
      if (existing) {
        existing.basePoints += Math.round(Number(sc.score || 0) * 0.2);
      }
    }

    for (const ar of activeArcadeRooms) {
      for (const [tid, pts] of Object.entries(ar.teamScores || {})) {
        const meta = ar.teamMeta?.[tid];
        const existing = map.get(tid) || {
          id: tid,
          name: meta?.name || tid,
          motto: meta?.motto || 'Live Arcade Battle',
          accentColor: meta?.accentColor || 'INDIGO',
          memberCount: 1,
          totalPoints: 0,
          livePoints: 0,
          basePoints: 0,
          gamesCount: 0,
          activeRoomsCount: 0,
          isMine: myHostTeamId === tid,
        };
        existing.livePoints += Number(pts || 0);
        existing.activeRoomsCount += 1;
        map.set(tid, existing);
      }
    }

    for (const hr of combinedHostArcadeRooms) {
      for (const [tid, metric] of Object.entries(hr.teamMetrics || {})) {
        const existing = map.get(tid) || {
          id: tid,
          name: metric.teamName || tid,
          motto: 'Host Multiplayer Match',
          accentColor: metric.accentColor || 'INDIGO',
          memberCount: Math.max(1, metric.memberNames.length),
          totalPoints: 0,
          livePoints: 0,
          basePoints: 0,
          gamesCount: 0,
          activeRoomsCount: 0,
          isMine: myHostTeamId === tid,
        };
        existing.livePoints += Number(metric.points || 0);
        existing.memberCount = Math.max(existing.memberCount, metric.memberNames.length || 1);
        existing.activeRoomsCount += 1;
        map.set(tid, existing);
      }
    }

    return Array.from(map.values())
      .map((entry) => ({
        ...entry,
        totalPoints: entry.basePoints + entry.livePoints,
      }))
      .sort((a, b) => b.totalPoints - a.totalPoints || b.activeRoomsCount - a.activeRoomsCount);
  }, [activeArcadeRooms, combinedHostArcadeRooms, currentUid, globalScores, hostArcadeRoom, profile.teamId, teamContributions]);

  const cloudSyncState = useMemo<CloudSyncSnapshot>(() => {
    let roomKind: CloudSyncSnapshot['roomKind'] = 'NONE';
    let roomMode: CloudSyncSnapshot['roomMode'] = 'NONE';
    let roomCode: string | null = null;
    let bridgedCloudPin: string | null = null;
    let isHost = false;

    if (roomSession) {
      roomKind = 'QUIZ';
      roomMode = roomSession.mode;
      roomCode = roomSession.roomCode;
      bridgedCloudPin =
        roomSession.room?.bridgedCloudPin ||
        nearbySync.getLocalQuizRoom(roomSession.roomCode)?.bridgedCloudPin ||
        null;
      isHost = roomSession.isHost;
    } else if (hostArcadeRoom) {
      roomKind = 'ARCADE';
      roomMode = hostArcadeMode;
      roomCode = hostArcadeRoom.roomCode;
      bridgedCloudPin =
        hostArcadeRoom.bridgedCloudPin ||
        nearbySync.getHostArcadeRoom(hostArcadeRoom.roomCode)?.bridgedCloudPin ||
        null;
      isHost = hostArcadeRoom.hostUid === currentUid;
    } else if (speakingRoom) {
      roomKind = 'SPEAKING';
      roomMode = speakingRoomMode;
      roomCode = speakingRoom.roomCode;
      bridgedCloudPin =
        speakingRoom.bridgedCloudPin ||
        nearbySync.getSpeakingRoom(speakingRoom.roomCode)?.bridgedCloudPin ||
        null;
      isHost = speakingRoom.hostUid === currentUid;
    } else if (activeRoomBookmark?.kind === 'SPEAKING') {
      roomKind = 'SPEAKING';
      roomMode = activeRoomBookmark.mode;
      roomCode = activeRoomBookmark.roomCode;
      const localSpeaking = nearbySync.getSpeakingRoom(activeRoomBookmark.roomCode);
      bridgedCloudPin = localSpeaking?.bridgedCloudPin || null;
      isHost = localSpeaking?.hostUid === currentUid;
    }

    return resolveRoomCloudSyncStatus({
      browserOnline,
      authReady,
      isOfflineMode,
      firestoreConnected,
      hasPendingWrites: cloudMetadata.hasPendingWrites,
      fromCache: cloudMetadata.fromCache,
      activeSyncOps,
      roomKind,
      roomMode,
      roomCode,
      bridgedCloudPin,
      isHost,
      lastSyncedAtMs: cloudMetadata.lastSyncedAtMs,
      pendingQueueCount: pendingSyncCount,
      indexedDbReady: storageDiagnostics.indexedDbReady,
      serviceWorkerReady: storageDiagnostics.serviceWorkerReady,
      cacheStoragePopulated: storageDiagnostics.cacheStoragePopulated,
    });
  }, [
    activeRoomBookmark,
    activeSyncOps,
    authReady,
    browserOnline,
    cloudMetadata.fromCache,
    cloudMetadata.hasPendingWrites,
    cloudMetadata.lastSyncedAtMs,
    currentUid,
    firestoreConnected,
    hostArcadeMode,
    hostArcadeRoom,
    isOfflineMode,
    pendingSyncCount,
    roomSession,
    speakingRoom,
    speakingRoomMode,
    storageDiagnostics.cacheStoragePopulated,
    storageDiagnostics.indexedDbReady,
    storageDiagnostics.serviceWorkerReady,
  ]);

  const connectGmailForOwner = useCallback(async () => {
    const token = await firebaseClient.requestGmailSendAccess();
    const ok = Boolean(token);
    setGmailConnected(ok);
    if (ok) {
      toast('Gmail report authorization active for this session.', 'info');
    }
    return ok;
  }, [toast]);

  const fetchOwnerVisitorLogs = useCallback(
    async (dateKey?: string) => {
      if (!isSiteOwner) {
        throw new Error('Verified owner sign-in required.');
      }
      return firebaseClient.fetchVisitorLogsByDate(dateKey || formatVisitDateKey());
    },
    [isSiteOwner]
  );

  const fetchOwnerDigestHistory = useCallback(async () => {
    if (!isSiteOwner) {
      throw new Error('Verified owner sign-in required.');
    }
    const list = await firebaseClient.fetchVisitorDigests(25);
    setDailyDigestPending(isDailyDigestPending(formatVisitDateKey(), list));
    return list;
  }, [isSiteOwner]);

  const sendOwnerVisitorDigest = useCallback<AppContextValue['sendOwnerVisitorDigest']>(
    async ({ dateKey, visitors, triggerMode }) => {
      if (!isSiteOwner) {
        throw new Error('Verified owner sign-in required.');
      }
      const token = firebaseClient.getGmailAccessToken();
      if (!token) {
        throw new GmailAuthRequiredError(
          'Authorize Gmail send access before emailing this report.',
          401
        );
      }

      try {
        const sent = await sendVisitorDigestViaGmail({
          accessToken: token,
          dateKey,
          visitors,
          triggerMode,
          triggeredByEmail: user?.email || undefined,
          siteUrl: typeof window !== 'undefined' ? window.location.origin : undefined,
        });
        const stats = summarizeVisitors(visitors);
        const record = await firebaseClient.saveVisitorDigestRecord({
          dateKey,
          triggerMode,
          totalVisitors: stats.totalVisitors,
          googleCount: stats.googleCount,
          localCount: stats.localCount,
          totalVisits: stats.totalVisits,
          gmailMessageId: sent.id,
          sentAtMs: Date.now(),
        });
        if (triggerMode === 'DAILY' && dateKey === formatVisitDateKey()) {
          setDailyDigestPending(false);
        }
        return record;
      } catch (err) {
        if (err instanceof GmailAuthRequiredError) {
          firebaseClient.clearGmailAccessToken();
          setGmailConnected(false);
        }
        throw err;
      }
    },
    [isSiteOwner, user?.email]
  );

  const value = useMemo<AppContextValue>(
    () => ({
      route,
      autostart,
      navigate,
      theme,
      setThemePreference,
      toggleTheme,
      language,
      isArabic,
      hasManualLanguageOverride,
      uiStrings,
      setLanguage,
      toggleLanguage,
      resetLanguageToSystem,
      cloudSyncState,
      pendingSyncCount,
      flushPendingSyncQueue,
      recheckCloudConnection,
      trackCloudSync,
      reportCloudMetadata,
      reduceEffects,
      toggleReduceEffects,
      hapticsEnabled: haptics.enabled,
      toggleHaptics,
      triggerHaptic: haptics.trigger,
      sfx,
      toggleSfxMuted,
      setSfxVolume,
      authReady,
      user,
      isOfflineMode,
      currentUid,
      isSiteOwner,
      gmailConnected,
      dailyDigestPending,
      connectGmailForOwner,
      fetchOwnerVisitorLogs,
      fetchOwnerDigestHistory,
      sendOwnerVisitorDigest,
      profile,
      sessions,
      weeklyProgress,
      cardMasteryMap,
      recordCardMastery,
      markAudiobookChapterDone,
      mistakes,
      recordMistake,
      resolveMistake,
      clearMistakes,
      activeRoomBookmark,
      setRoomBookmark,
      rejoinBookmarkedRoom,
      customQuizzes,
      customDecks,
      customRoleplays,
      teams,
      activeTeamId,
      setActiveTeamId,
      createClub,
      removeClub,
      restoreDefaultClubs,
      messagesByTeam,
      globalScores,
      teamContributions,
      activeArcadeRooms,
      activeHostArcadeRooms: combinedHostArcadeRooms,
      cloudQuizRooms,
      cloudSpeakingRooms,
      hostArcadeRoom,
      hostArcadeMode,
      speakingRoom,
      speakingRoomMode,
      globalTeamLeaderboard,
      roomSession,
      prepareEnterRoomSession,
      registerActiveSpeakingExit,
      hostAlerts,
      dismissHostAlert,
      teamBuzzer,
      recentStickers,
      recordStickerUsed,
      toasts,
      toast,
      confettiVersion,
      confettiPreset,
      triggerConfetti,
      signInWithGoogle,
      signInWithGoogleRedirect,
      enterOfflineMode,
      signOut,
      updateDisplayName,
      setLearningLevel,
      awardActivity,
      togglePinEvidence,
      toggleWeeklyWordMastered,
      completeWeeklySession,
      recordWeeklyGamePlayed,
      saveCustomQuiz,
      updateCustomQuiz,
      deleteCustomQuiz,
      saveCustomDeck,
      updateCustomDeck,
      deleteCustomDeck,
      saveCustomRoleplay,
      deleteCustomRoleplay,
      sendTeamMessage,
      toggleTeamMessagePin,
      deleteTeamMessage,
      hostRoom,
      connectLocalQuizRoomToCloud,
      joinRoomByPin,
      leaveRoom,
      advanceRoomPhase,
      toggleRoomPause,
      toggleRoomLock,
      kickRoomPlayer,
      syncQuizRoomNow,
      extendRoomTimer,
      submitRoomAnswer,
      sendRoomChatMessage,
      deleteRoomChatMessage,
      createHostArcadeRoom,
      connectLocalArcadeToCloud,
      joinHostArcadeRoom,
      switchHostArcadeTeam,
      startHostArcadeRoom,
      recordHostArcadeTask,
      sendHostArcadeChatMessage,
      deleteHostArcadeChatMessage,
      leaveHostArcadeRoom,
      toggleArcadeRoomLock,
      kickArcadeRoomPlayer,
      syncArcadeRoomNow,
      createSpeakingRoom,
      connectLocalSpeakingToCloud,
      joinSpeakingRoomByPin,
      updateSpeakingRoomChallenge,
      submitSpeakingRoomTurn,
      leaveSpeakingRoom,
      toggleSpeakingRoomLock,
      kickSpeakingRoomPlayer,
      syncSpeakingRoomNow,
      openTeamBuzzer,
      closeTeamBuzzer,
      triggerTeamBuzz,
      resolveTeamBuzz,
      resetTeamBuzzLock,
      upsertArcadeRoomScore,
      removeArcadeRoomScore,
    }),
    [
      activeArcadeRooms,
      activeRoomBookmark,
      activeTeamId,
      advanceRoomPhase,
      authReady,
      autostart,
      awardActivity,
      cardMasteryMap,
      clearMistakes,
      closeTeamBuzzer,
      cloudQuizRooms,
      cloudSpeakingRooms,
      cloudSyncState,
      combinedHostArcadeRooms,
      completeWeeklySession,
      confettiPreset,
      confettiVersion,
      connectGmailForOwner,
      connectLocalArcadeToCloud,
      connectLocalQuizRoomToCloud,
      connectLocalSpeakingToCloud,
      createClub,
      createHostArcadeRoom,
      createSpeakingRoom,
      currentUid,
      customDecks,
      customQuizzes,
      customRoleplays,
      dailyDigestPending,
      deleteCustomDeck,
      deleteCustomQuiz,
      deleteCustomRoleplay,
      deleteHostArcadeChatMessage,
      deleteRoomChatMessage,
      deleteTeamMessage,
      dismissHostAlert,
      enterOfflineMode,
      extendRoomTimer,
      fetchOwnerDigestHistory,
      fetchOwnerVisitorLogs,
      flushPendingSyncQueue,
      globalScores,
      globalTeamLeaderboard,
      gmailConnected,
      haptics.enabled,
      haptics.trigger,
      hasManualLanguageOverride,
      hostAlerts,
      hostArcadeMode,
      hostArcadeRoom,
      hostRoom,
      isArabic,
      isOfflineMode,
      isSiteOwner,
      joinHostArcadeRoom,
      joinRoomByPin,
      joinSpeakingRoomByPin,
      kickRoomPlayer,
      language,
      leaveHostArcadeRoom,
      leaveRoom,
      leaveSpeakingRoom,
      markAudiobookChapterDone,
      messagesByTeam,
      mistakes,
      navigate,
      openTeamBuzzer,
      pendingSyncCount,
      prepareEnterRoomSession,
      profile,
      recheckCloudConnection,
      recentStickers,
      recordCardMastery,
      recordHostArcadeTask,
      recordMistake,
      recordStickerUsed,
      recordWeeklyGamePlayed,
      reduceEffects,
      registerActiveSpeakingExit,
      rejoinBookmarkedRoom,
      removeArcadeRoomScore,
      removeClub,
      reportCloudMetadata,
      resetLanguageToSystem,
      resetTeamBuzzLock,
      resolveMistake,
      resolveTeamBuzz,
      restoreDefaultClubs,
      roomSession,
      route,
      saveCustomDeck,
      saveCustomQuiz,
      saveCustomRoleplay,
      sendHostArcadeChatMessage,
      sendOwnerVisitorDigest,
      sendRoomChatMessage,
      sendTeamMessage,
      sessions,
      setActiveTeamId,
      setLanguage,
      setLearningLevel,
      setRoomBookmark,
      setSfxVolume,
      setThemePreference,
      sfx,
      signInWithGoogle,
      signInWithGoogleRedirect,
      signOut,
      speakingRoom,
      speakingRoomMode,
      startHostArcadeRoom,
      submitRoomAnswer,
      submitSpeakingRoomTurn,
      switchHostArcadeTeam,
      syncQuizRoomNow,
      teamBuzzer,
      teamContributions,
      teams,
      theme,
      toast,
      toggleHaptics,
      toggleLanguage,
      togglePinEvidence,
      toggleReduceEffects,
      toggleRoomLock,
      toggleRoomPause,
      toggleArcadeRoomLock,
      kickArcadeRoomPlayer,
      syncArcadeRoomNow,
      toggleSpeakingRoomLock,
      kickSpeakingRoomPlayer,
      syncSpeakingRoomNow,
      toggleSfxMuted,
      toggleTeamMessagePin,
      toggleTheme,
      toggleWeeklyWordMastered,
      toasts,
      trackCloudSync,
      triggerConfetti,
      triggerTeamBuzz,
      uiStrings,
      updateCustomDeck,
      updateCustomQuiz,
      updateDisplayName,
      updateSpeakingRoomChallenge,
      upsertArcadeRoomScore,
      user,
      weeklyProgress,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
