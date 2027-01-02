import { User } from 'firebase/auth';
import {
  ActiveRoomBookmark,
  ActivityType,
  AppRoute,
  CardMasteryState,
  CefrLevel,
  ChatMessage,
  FlashcardDeck,
  HostAlert,
  HostArcadeRoom,
  MistakeReviewItem,
  QuizPack,
  QuizQuestion,
  QuizRoom,
  RoleplayScenario,
  RoomSession,
  RoomStatus,
  ScoreRecord,
  SessionRecord,
  SrsRating,
  Team,
  TeamContribution,
  ToastItem,
  UserProfile,
  VisitorDigestRecord,
  VisitorDigestTriggerMode,
  VisitorLogRecord,
  WeeklyProgressRecord,
} from '../types';
import { SoundEffectsApi } from '../hooks/useSoundEffects';
import { HapticPatternName } from '../utils/haptics';
import {
  LocalArcadeRoom,
  LocalSpeakingRoom,
  LocalSpeakingTurn as SpeakingRoomTurn,
} from '../services/nearbySync';
import { resolveInitialRouteFromSearch } from '../utils/gameLogic';
import { ThemeMode } from '../utils/theme';
import { AppLanguage, UiStrings } from '../utils/i18n';
import { CloudSyncSnapshot } from '../utils/syncStatus';
import { ConfettiPreset } from '../utils/confetti';
import { OWNER_ROUTE_ID, isGenericVisitorName } from '../utils/visitorTracking';
import type { AccountRole } from '../utils/accountRole';
import type { TutorEnrollment, TutorMembershipPointer } from '../types/tutor';

export interface PendingJoinRequestItem {
  chamberId: string;
  chamberTitle: string;
  enrollment: TutorEnrollment;
}

export { resolveInitialRouteFromSearch };

export const PENDING_ROUTE_STORAGE_KEY = 'lingoclub_v1_pending_route';
export const GUEST_WRITTEN_NAME_STORAGE_KEY = 'lingoclub_v1_guest_written_name';

export function readStoredGuestWrittenName(): string {
  try {
    if (typeof localStorage === 'undefined') return '';
    const val = String(localStorage.getItem(GUEST_WRITTEN_NAME_STORAGE_KEY) || '').trim().slice(0, 40);
    return isGenericVisitorName(val) ? '' : val;
  } catch {
    return '';
  }
}

export function writeStoredGuestWrittenName(name: string): void {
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

export function readPendingRoute(): string | null {
  try {
    if (typeof sessionStorage === 'undefined') return null;
    return sessionStorage.getItem(PENDING_ROUTE_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function writePendingRoute(routeId: string | null): void {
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

export function readInitialRoute(): {
  route: AppRoute;
  autostart: boolean;
  explicitViewParam: string | null;
} {
  if (typeof window === 'undefined') {
    return { route: 'auth', autostart: false, explicitViewParam: null };
  }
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
      parsed.route === OWNER_ROUTE_ID
        ? OWNER_ROUTE_ID
        : parsed.route === 'docs'
          ? 'docs'
          : params.get('view'),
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
  accountRole: AccountRole | null;
  roleReady: boolean;
  rolePickerOpen: boolean;
  setRolePickerOpen: (open: boolean) => void;
  setAccountRole: (role: AccountRole, options?: { silent?: boolean }) => Promise<void>;
  teachingMemberships: TutorMembershipPointer[];
  pendingJoinRequests: PendingJoinRequestItem[];
  pendingJoinCount: number;
  sessions: SessionRecord[];
  weeklyProgress: Record<string, WeeklyProgressRecord>;
  cardMasteryMap: Record<string, CardMasteryState>;
  recordCardMastery: (params: {
    cardKey: string;
    deckId: string;
    known: boolean;
    rating?: SrsRating;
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
  roomSession: RoomSession | null;
  prepareEnterRoomSession: (kind: 'QUIZ' | 'ARCADE' | 'SPEAKING', nextCode?: string) => Promise<void>;
  registerActiveSpeakingExit: (handler: ((skipRemote?: boolean) => Promise<void> | void) | null) => void;
  hostAlerts: HostAlert[];
  dismissHostAlert: (id: string) => void;
  recentStickers: string[];
  recordStickerUsed: (stickerId: string) => void;
  toasts: ToastItem[];
  toast: (message: string, kind?: ToastItem['kind']) => void;
  confettiVersion: number;
  confettiPreset: ConfettiPreset;
  triggerConfetti: (preset?: ConfettiPreset, options?: { sound?: boolean }) => void;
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
  // Global Teams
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
