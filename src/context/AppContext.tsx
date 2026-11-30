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
  FlashcardDeck,
  GlobalTeamEntry,
  HostAlert,
  HostArcadeRoom,
  MistakeReviewItem,
  QuizPack,
  QuizQuestion,
  RoleplayScenario,
  RoomPlayer,
  RoomSession,
  RoomStatus,
  ScoreRecord,
  SessionRecord,
  SrsRating,
  Team,
  TeamBuzzerState,
  TeamContribution,
  ToastItem,
  UserProfile,
  WeeklyProgressRecord,
} from '../types';
import { SoundEffectsApi, useSoundEffects } from '../hooks/useSoundEffects';
import { useTheme } from '../hooks/useTheme';
import { useHaptics } from '../hooks/useHaptics';
import { soundManager } from '../hooks/useSound';
import { HapticPatternName } from '../utils/haptics';
import {
  RewardEvent,
  RewardTriggerOptions,
  buildRewardEvent,
} from '../utils/rewardAnimation';
import { firebaseClient } from '../services/firebaseClient';
import { googleOAuthClientId } from '../firebase';
import { LocalArcadeRoom, nearbySync } from '../services/nearbySync';
import {
  applyArcadePlayerJoinOrTeamSwitch,
  applyArcadeTaskScoreUpdate,
  computeLeaderboardSignature,
  sanitizeMasterLeaderboardEntries,
} from '../utils/gameScoreTransactions';
import { offlineStore } from '../services/offlineStore';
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
import { detectDepartedPlayers } from '../utils/quizLogic';
import { isSystemControlMessage, resolveInitialRouteFromSearch } from '../utils/gameLogic';
import { computeSrsReview } from '../utils/srsFlashcards';
import { evaluateAchievementSystem } from '../utils/achievementSystem';
import { ThemeMode } from '../utils/theme';
import { useUiLanguage } from '../hooks/useUiLanguage';
import { UiLanguage } from '../utils/i18n';

export { resolveInitialRouteFromSearch };

function readInitialRoute(): { route: AppRoute; autostart: boolean } {
  if (typeof window === 'undefined') return { route: 'auth', autostart: false };
  return resolveInitialRouteFromSearch(window.location.search);
}

export interface AppContextValue {
  route: AppRoute;
  autostart: boolean;
  navigate: (next: AppRoute) => void;
  theme: ThemeMode;
  setThemePreference: (next: ThemeMode) => void;
  toggleTheme: () => void;
  uiLanguage: UiLanguage;
  isArabic: boolean;
  setUiLanguage: (lang: UiLanguage) => UiLanguage;
  toggleUiLanguage: () => UiLanguage;
  tr: (en: string, arSy: string) => string;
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
  profile: UserProfile;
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
  restoreDefaultClubs: () => void;
  messagesByTeam: Record<string, ChatMessage[]>;
  globalScores: ScoreRecord[];
  teamContributions: TeamContribution[];
  activeArcadeRooms: LocalArcadeRoom[];
  activeHostArcadeRooms: HostArcadeRoom[];
  hostArcadeRoom: HostArcadeRoom | null;
  hostArcadeMode: 'LOCAL' | 'CLOUD';
  globalTeamLeaderboard: GlobalTeamEntry[];
  roomSession: RoomSession | null;
  hostAlerts: HostAlert[];
  dismissHostAlert: (id: string) => void;
  teamBuzzer: TeamBuzzerState;
  recentStickers: string[];
  recordStickerUsed: (stickerId: string) => void;
  toasts: ToastItem[];
  toast: (message: string, kind?: ToastItem['kind']) => void;
  confettiVersion: number;
  rewardEvent: RewardEvent | null;
  triggerConfetti: (options?: RewardTriggerOptions) => void;
  googleOAuthClientId: string;
  signInWithGoogle: () => Promise<void>;
  signInWithGoogleIdToken: (idToken: string) => Promise<void>;
  signInWithGoogleRedirect: () => Promise<void>;
  enterOfflineMode: (name?: string) => void;
  signOut: () => Promise<void>;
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
  }) => Promise<string>;
  joinRoomByPin: (params: {
    roomCode: string;
    nickname: string;
    avatarColor: string;
    preferredMode?: 'AUTO' | 'LOCAL' | 'CLOUD';
  }) => Promise<void>;
  setRoomPlayerTeam: (playerUid: string, teamId: string, teamName: string) => void;
  toggleHostQuizParticipation: (participate: boolean) => Promise<void>;
  leaveRoom: () => Promise<void>;
  advanceRoomPhase: (newStatus: RoomStatus | string, nextQuestionIndex?: number) => Promise<void>;
  toggleQuizRoomPause: (paused?: boolean) => Promise<void>;
  syncMasterLeaderboard: () => Promise<void>;
  lastMasterSyncAtMs: number;
  submitRoomAnswer: (selectedIndex: number, isCorrect: boolean, pointsEarned: number, newStreak: number) => Promise<void>;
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
  }) => void;
  toggleHostArcadePause: (paused?: boolean) => Promise<void>;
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
    uiLanguage,
    isArabic,
    setUiLanguage: setUiLanguagePreference,
    toggleUiLanguage: toggleUiLanguagePreference,
  } = useUiLanguage();

  const tr = useCallback((en: string, arSy: string) => (uiLanguage === 'ar' ? arSy : en), [uiLanguage]);
  const uiLangRef = useRef<UiLanguage>(uiLanguage);
  uiLangRef.current = uiLanguage;
  const trNow = useCallback(
    (en: string, arSy: string) => (uiLangRef.current === 'ar' ? arSy : en),
    []
  );

  const [route, setRoute] = useState<AppRoute>(initial.route);
  const [autostart] = useState<boolean>(initial.autostart);
  const [reduceEffects, setReduceEffects] = useState<boolean>(() => offlineStore.getReduceEffects());

  const [authReady, setAuthReady] = useState<boolean>(false);
  const [user, setUser] = useState<User | null>(null);
  const [isOfflineMode, setIsOfflineMode] = useState<boolean>(true);

  const [profile, setProfile] = useState<UserProfile>(() => offlineStore.getProfile());
  const profileRef = useRef<UserProfile>(profile);
  profileRef.current = profile;

  const [sessions, setSessions] = useState<SessionRecord[]>(() => offlineStore.getSessions());
  const sessionsRef = useRef<SessionRecord[]>(sessions);
  sessionsRef.current = sessions;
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
  const [hostArcadeRoom, setHostArcadeRoom] = useState<HostArcadeRoom | null>(null);
  const [hostArcadeMode, setHostArcadeMode] = useState<'LOCAL' | 'CLOUD'>('LOCAL');
  const prevArcadePlayersRef = useRef<Record<string, Array<{ playerUid: string; nickname: string }>>>({});

  const [roomSession, setRoomSession] = useState<RoomSession | null>(null);
  const [lastMasterSyncAtMs, setLastMasterSyncAtMs] = useState<number>(0);
  const [hostAlerts, setHostAlerts] = useState<HostAlert[]>([]);
  const prevPlayersByRoomRef = useRef<Record<string, RoomPlayer[]>>({});
  const lastSyncedMasterSigRef = useRef<Record<string, string>>({});
  const masterSyncInFlightRef = useRef<Record<string, boolean>>({});
  const seenDeparturesRef = useRef<Set<string>>(new Set());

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
  const [confettiVersion, setConfettiVersion] = useState<number>(0);
  const [rewardEvent, setRewardEvent] = useState<RewardEvent | null>(null);

  const currentUid = user?.uid && !isOfflineMode ? user.uid : profile.userId || 'offline_explorer';

  useEffect(() => {
    document.documentElement.classList.toggle('reduce-effects', reduceEffects);
    offlineStore.setReduceEffects(reduceEffects);
  }, [reduceEffects]);

  // Preload 18.6K TSV dictionary and short WAV SFX audio files in background
  useEffect(() => {
    void loadFullDictionary();
    void soundManager.preloadAll();
  }, []);

  // Keep profile SFX preference synced if updated via storage events or direct soundEngine updates
  useEffect(() => {
    setProfile((prev) => {
      if (prev.sfxMuted === sfx.muted && prev.sfxVolume === sfx.volume) return prev;
      const next = { ...prev, sfxMuted: sfx.muted, sfxVolume: sfx.volume };
      offlineStore.saveProfile(next);
      return next;
    });
  }, [sfx.muted, sfx.volume]);

  const toast = useCallback((message: string, kind: ToastItem['kind'] = 'info') => {
    const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, message, kind }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3800);
  }, []);

  const confettiCounterRef = useRef<number>(0);
  const lastRewardBannerAtRef = useRef<number>(0);

  const triggerConfetti = useCallback((options?: RewardTriggerOptions) => {
    const nextId = confettiCounterRef.current + 1;
    confettiCounterRef.current = nextId;
    const evt = buildRewardEvent(options, nextId);
    if (evt.showBanner) {
      lastRewardBannerAtRef.current = Date.now();
    }
    setConfettiVersion(nextId);
    setRewardEvent(evt);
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
        sfx.playHostAlert();
        setHostAlerts((prev) => [...newAlerts, ...prev].slice(0, 4));
        newAlerts.forEach((a) => {
          setTimeout(() => {
            setHostAlerts((prev) => prev.filter((item) => item.id !== a.id));
          }, 7000);
        });
      }
    },
    [sfx]
  );

  const navigate = useCallback(
    (next: AppRoute) => {
      setRoute(next);
      sfx.playClick();
      if (typeof window !== 'undefined') {
        const url = new URL(window.location.href);
        url.searchParams.set('view', next);
        window.history.replaceState({}, '', url.toString());
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [sfx]
  );

  const toggleTheme = useCallback(() => {
    sfx.playClick();
    toggleThemePreference();
  }, [sfx, toggleThemePreference]);

  const setUiLanguage = useCallback(
    (lang: UiLanguage) => {
      sfx.playClick();
      const next = setUiLanguagePreference(lang);
      toast(
        next === 'ar' ? 'تحوّلت الواجهة للعربي السوري 🇸🇾' : 'Switched interface to English 🌐',
        'info'
      );
      return next;
    },
    [setUiLanguagePreference, sfx, toast]
  );

  const toggleUiLanguage = useCallback(() => {
    sfx.playClick();
    const next = toggleUiLanguagePreference();
    toast(
      next === 'ar' ? 'تحوّلت الواجهة للعربي السوري 🇸🇾' : 'Switched interface to English 🌐',
      'info'
    );
    return next;
  }, [sfx, toast, toggleUiLanguagePreference]);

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
    let unsubCloudArcade: (() => void) | undefined;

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
      unsubCloudArcade?.();
    };

    let cancelled = false;
    void firebaseClient
      .consumeGoogleRedirectResult()
      .then((redirectUser) => {
        if (cancelled || !redirectUser) return;
        toast('Signed in with Google!', 'info');
        navigate('home');
      })
      .catch((err) => {
        if (cancelled) return;
        toast(err instanceof Error ? err.message : 'Google Sign-In redirect failed.', 'error');
      });

    const unsubAuth = firebaseClient.init((authUser) => {
      cleanupCloudSubs();
      setUser(authUser);
      setAuthReady(true);

      if (authUser) {
        setIsOfflineMode(false);
        void firebaseClient
          .ensureUserProfile(authUser.displayName || 'Lingo Member')
          .catch((err) => {
            console.warn('Profile initialization delayed:', err);
          });
        if (!hiddenClubIdsRef.current.includes('club_general_lounge')) {
          void firebaseClient
            .ensureDefaultClubLounge(authUser.displayName || 'Club Lounge')
            .catch((err) => {
              console.warn('Default club lounge init skipped:', err);
            });
        }

        unsubProfile = firebaseClient.observeUserProfile(authUser.uid, (cloudProf) => {
          if (cloudProf) {
            setProfile(cloudProf);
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
        });
        unsubSessions = firebaseClient.observeSessionHistory(authUser.uid, setSessions);
        unsubWeekly = firebaseClient.observeWeeklyProgress(authUser.uid, setWeeklyProgress);
        unsubCardMastery = firebaseClient.observeCardMastery(authUser.uid, setCardMasteryMap);
        unsubQuizzes = firebaseClient.observeCustomQuizzes(authUser.uid, setCustomQuizzes);
        unsubDecks = firebaseClient.observeCustomDecks(authUser.uid, setCustomDecks);
        unsubRoleplays = firebaseClient.observeCustomRoleplays(authUser.uid, setCustomRoleplays);
        unsubTeams = firebaseClient.observeTeams((cloudTeams) => {
          const hiddenSet = new Set(hiddenClubIdsRef.current);
          setTeams(cloudTeams.filter((t) => !hiddenSet.has(t.id)));
        });
        unsubScores = firebaseClient.observeGlobalScores(setGlobalScores);
        unsubContribs = firebaseClient.observeTeamContributions(setTeamContributions);
        unsubCloudArcade = firebaseClient.observeCloudArcadeRooms(setCloudArcadeRooms);
      } else {
        setIsOfflineMode(true);
        const localProf = offlineStore.getProfile();
        let reconciledProf = localProf;
        try {
          const storedMuted = window.localStorage.getItem('lingoclub_sfx_muted_v1');
          const storedVol = window.localStorage.getItem('lingoclub_sfx_volume_v1');
          if (storedMuted === '1' || storedMuted === '0' || storedVol !== null) {
            const engineMuted = storedMuted === '1';
            const parsedVol = storedVol !== null ? Number(storedVol) : NaN;
            reconciledProf = {
              ...localProf,
              sfxMuted: storedMuted === '1' || storedMuted === '0' ? engineMuted : Boolean(localProf.sfxMuted),
              sfxVolume: Number.isFinite(parsedVol) ? Math.max(0, Math.min(100, Math.round(parsedVol))) : localProf.sfxVolume,
            };
          } else if (typeof localProf.sfxMuted === 'boolean' || typeof localProf.sfxVolume === 'number') {
            sfxApplyRef.current({
              muted: localProf.sfxMuted,
              volume: localProf.sfxVolume,
            });
          }
        } catch {
          // Ignore storage access errors
        }
        setProfile(reconciledProf);
        setSessions(offlineStore.getSessions());
        setWeeklyProgress(offlineStore.getAllWeeklyProgress());
        setCardMasteryMap(offlineStore.getCardMasteryMap());
        setCustomQuizzes(offlineStore.getCustomQuizzes());
        setCustomDecks(offlineStore.getCustomDecks());
        setCustomRoleplays(offlineStore.getCustomRoleplays());
        setTeams(offlineStore.getLocalTeams());
        setGlobalScores(offlineStore.getLocalLeaderboard());
        setTeamContributions(offlineStore.getTeamContributions());
        setCloudArcadeRooms([]);
      }
    });

    return () => {
      cancelled = true;
      cleanupCloudSubs();
      unsubAuth();
    };
  }, [navigate, toast]);

  // Cross-tab BroadcastChannel & Storage listener for local rooms, host arcade rooms, buzzer, & club chat
  useEffect(() => {
    const syncLocalRooms = () => {
      const snap = nearbySync.getSnapshot();
      setActiveArcadeRooms(Object.values(snap.arcadeRooms));
      setActiveHostArcadeRooms(Object.values(snap.hostArcadeRooms));

      setHostArcadeRoom((prev) => {
        if (!prev || hostArcadeMode === 'CLOUD') return prev;
        const nextRoom = snap.hostArcadeRooms[prev.roomCode];
        if (!nextRoom) {
          toast(`Host closed Arcade room ${prev.roomCode}.`, 'info');
          delete prevArcadePlayersRef.current[prev.roomCode];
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

      setRoomSession((prev) => {
        if (!prev || prev.mode !== 'LOCAL') return prev;
        const localRoom = snap.rooms[prev.roomCode];
        if (!localRoom) {
          toast('Host closed the local quiz room.', 'info');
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
        const questionChanged =
          localRoom.currentQuestionIndex !== prev.room?.currentQuestionIndex ||
          localRoom.status === RoomStatus.LOBBY ||
          (localRoom.status === RoomStatus.QUESTION && prev.room?.status === RoomStatus.LOBBY);
        return {
          ...prev,
          room: localRoom,
          players: nextPlayers,
          roomMessages: (localRoom.messages || []).filter((m) => !isSystemControlMessage(m.text)),
          answeredQuestionIndex: questionChanged ? -1 : prev.answeredQuestionIndex,
          selectedOptionIndex: questionChanged ? null : prev.selectedOptionIndex,
        };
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
        sfx.playBuzzer();
      }
      syncLocalRooms();
    });

    return unsub;
  }, [currentUid, hostArcadeMode, pushHostDepartures, sfx, toast]);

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

  // Observe Cloud Host Arcade room & messages when hostArcadeMode === 'CLOUD'
  const cloudArcadeCode = hostArcadeMode === 'CLOUD' ? hostArcadeRoom?.roomCode || null : null;
  useEffect(() => {
    if (!cloudArcadeCode) return;
    const unsubRoom = firebaseClient.subscribeCloudArcadeRoom(cloudArcadeCode, (nextRoom) => {
      if (!nextRoom) {
        toast(`Host closed Arcade room ${cloudArcadeCode}.`, 'info');
        delete prevArcadePlayersRef.current[cloudArcadeCode];
        setHostArcadeRoom(null);
        return;
      }
      const prevList = prevArcadePlayersRef.current[cloudArcadeCode] || [];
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
            cloudArcadeCode
          );
        }
      }
      prevArcadePlayersRef.current[cloudArcadeCode] = nextList;
      setHostArcadeRoom((prev) => ({
        ...nextRoom,
        messages: prev?.messages || [],
      }));
    });
    const unsubMsgs = firebaseClient.subscribeCloudArcadeMessages(cloudArcadeCode, (msgs) => {
      setHostArcadeRoom((prev) =>
        prev && prev.roomCode === cloudArcadeCode ? { ...prev, messages: msgs } : prev
      );
    });
    return () => {
      unsubRoom();
      unsubMsgs();
    };
  }, [cloudArcadeCode, currentUid, pushHostDepartures, toast]);

  // Observe Cloud quiz room snapshots when roomSession.mode === 'CLOUD'
  const cloudRoomCode = roomSession?.mode === 'CLOUD' ? roomSession.roomCode : null;
  const cloudHostUid = roomSession?.mode === 'CLOUD' ? roomSession.room?.hostUid : null;
  const cloudIsHost = Boolean(roomSession?.isHost);

  useEffect(() => {
    if (!cloudRoomCode) return;
    const unsubRoom = firebaseClient.observeRoom(cloudRoomCode, (room) => {
      if (!room) {
        toast('Host closed the quiz room.', 'info');
        delete prevPlayersByRoomRef.current[cloudRoomCode];
        setRoomSession(null);
        return;
      }
      setRoomSession((prev) => {
        if (!prev || prev.roomCode !== cloudRoomCode) return prev;
        const questionChanged =
          room.currentQuestionIndex !== prev.room?.currentQuestionIndex ||
          room.status === RoomStatus.LOBBY ||
          (room.status === RoomStatus.QUESTION && prev.room?.status === RoomStatus.LOBBY);
        return {
          ...prev,
          room,
          answeredQuestionIndex: questionChanged ? -1 : prev.answeredQuestionIndex,
          selectedOptionIndex: questionChanged ? null : prev.selectedOptionIndex,
        };
      });
    });

    const unsubMsgs = firebaseClient.observeRoomMessages(cloudRoomCode, (msgs) => {
      setRoomSession((prev) =>
        prev && prev.roomCode === cloudRoomCode
          ? { ...prev, roomMessages: msgs.filter((m) => !isSystemControlMessage(m.text)) }
          : prev
      );
    });

    const unsubPlayers = firebaseClient.observeRoomPlayers(cloudRoomCode, cloudHostUid || '', (players) => {
      const prevPlayers = prevPlayersByRoomRef.current[cloudRoomCode] || [];
      const departed = detectDepartedPlayers(prevPlayers, players, cloudIsHost, cloudHostUid || '');
      prevPlayersByRoomRef.current[cloudRoomCode] = players;
      if (departed.length > 0) {
        pushHostDepartures(departed, cloudRoomCode);
      }
      setRoomSession((prev) =>
        prev && prev.roomCode === cloudRoomCode ? { ...prev, players } : prev
      );

      if (cloudIsHost) {
        const nextSig = computeLeaderboardSignature(players);
        if (
          lastSyncedMasterSigRef.current[cloudRoomCode] !== nextSig &&
          !masterSyncInFlightRef.current[cloudRoomCode]
        ) {
          masterSyncInFlightRef.current[cloudRoomCode] = true;
          void firebaseClient
            .syncMasterRoomLeaderboardTransaction(cloudRoomCode)
            .then((masterBoard) => {
              if (masterBoard) {
                lastSyncedMasterSigRef.current[cloudRoomCode] =
                  computeLeaderboardSignature(masterBoard);
                setLastMasterSyncAtMs(Date.now());
                setRoomSession((prev) =>
                  prev && prev.roomCode === cloudRoomCode && prev.room
                    ? { ...prev, room: { ...prev.room, leaderboard: masterBoard } }
                    : prev
                );
              }
            })
            .catch(() => {})
            .finally(() => {
              masterSyncInFlightRef.current[cloudRoomCode] = false;
            });
        }
      }
    });

    return () => {
      unsubRoom();
      unsubMsgs();
      unsubPlayers();
    };
  }, [cloudRoomCode, cloudHostUid, cloudIsHost, pushHostDepartures, toast]);

  const setActiveTeamId = useCallback((teamId: string) => {
    setActiveTeamIdState(teamId);
    offlineStore.setActiveTeamId(teamId);
  }, []);

  const recordStickerUsed = useCallback((stickerId: string) => {
    const updated = offlineStore.pushRecentSticker(stickerId);
    setRecentStickers(updated);
  }, []);

  const signInWithGoogle = useCallback(async () => {
    const signedInUser = await firebaseClient.signInWithGoogle();
    setUser(signedInUser);
    setIsOfflineMode(false);
    await firebaseClient
      .ensureUserProfile(signedInUser.displayName || profileRef.current.displayName || 'Lingo Member')
      .catch((err) => {
        console.warn('Profile creation deferred:', err);
      });
    toast('Signed in with Google!', 'info');
    navigate('home');
  }, [navigate, toast]);

  const signInWithGoogleIdToken = useCallback(
    async (idToken: string) => {
      const signedInUser = await firebaseClient.signInWithGoogleIdToken(idToken);
      setUser(signedInUser);
      setIsOfflineMode(false);
      await firebaseClient
        .ensureUserProfile(signedInUser.displayName || profileRef.current.displayName || 'Lingo Member')
        .catch((err) => {
          console.warn('Profile creation deferred:', err);
        });
      toast('Signed in with Google!', 'info');
      navigate('home');
    },
    [navigate, toast]
  );

  const signInWithGoogleRedirect = useCallback(async () => {
    await firebaseClient.signInWithGoogleRedirect();
  }, []);

  const toggleSfxMuted = useCallback(() => {
    const nextMuted = sfx.toggleMute();
    setProfile((prev) => {
      const next = { ...prev, sfxMuted: nextMuted };
      offlineStore.saveProfile(next);
      return next;
    });
    if (!isOfflineMode) {
      void firebaseClient.updateSoundPreferences({ sfxMuted: nextMuted }).catch(() => {});
    }
    toast(
      nextMuted
        ? trNow('Sound effects muted', 'انكتمت المؤثّرات الصوتية')
        : trNow('Sound effects enabled', 'اشتغلت المؤثّرات الصوتية'),
      'info'
    );
  }, [isOfflineMode, sfx, toast, trNow]);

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
        void firebaseClient.updateSoundPreferences({ sfxVolume: clamped }).catch(() => {});
      }
    },
    [isOfflineMode, sfx]
  );

  const enterOfflineMode = useCallback(
    (name?: string) => {
      const cleanName = (name || '').trim().slice(0, 40) || profile.displayName || 'Offline Explorer';
      const next = {
        ...offlineStore.getProfile(cleanName),
        displayName: cleanName,
        sfxMuted: sfx.muted,
        sfxVolume: sfx.volume,
      };
      offlineStore.saveProfile(next);
      setProfile(next);
      setIsOfflineMode(true);
      toast(
        trNow(
          `Welcome, ${cleanName}! Offline Club ready.`,
          `يا أهلاً وسهلاً ${cleanName}! النادي جاهز بدون نت.`
        ),
        'info'
      );
      navigate('home');
    },
    [navigate, profile.displayName, sfx, toast, trNow]
  );

  const signOut = useCallback(async () => {
    if (!isOfflineMode) {
      await firebaseClient.signOut();
    }
    setIsOfflineMode(true);
    setRoomSession(null);
    toast(trNow('Signed out cleanly.', 'طلعت من الحساب بنجاح.'), 'info');
    navigate('auth');
  }, [isOfflineMode, navigate, toast, trNow]);

  const updateDisplayName = useCallback(
    (name: string) => {
      const clean = name.trim().slice(0, 40) || 'Offline Explorer';
      setProfile((prev) => {
        const next = { ...prev, displayName: clean };
        offlineStore.saveProfile(next);
        return next;
      });
      if (!isOfflineMode) {
        void firebaseClient.updateDisplayName(clean).catch(() => {});
      }
      toast(
        trNow(`Display name updated to ${clean}`, `تحدّث اسمك لـ ${clean}`),
        'info'
      );
    },
    [isOfflineMode, toast, trNow]
  );

  const setLearningLevel = useCallback(
    async (level: CefrLevel | string) => {
      if (isOfflineMode) {
        const next = { ...profile, learningLevel: level };
        offlineStore.saveProfile(next);
        setProfile(next);
      } else {
        setProfile((prev) => ({ ...prev, learningLevel: level }));
        await firebaseClient.updateLearningLevel(level);
      }
      toast(
        trNow(`Active CEFR Level switched to ${level}`, `تحوّل مستواك الحالي لـ ${level}`),
        'info'
      );
    },
    [isOfflineMode, profile, toast, trNow]
  );

  const toggleReduceEffects = useCallback(() => {
    const next = !reduceEffects;
    setReduceEffects(next);
    offlineStore.setReduceEffects(next);
    setProfile((p) => {
      const updated = { ...p, reduceEffects: next };
      if (isOfflineMode) offlineStore.saveProfile(updated);
      return updated;
    });
    if (!isOfflineMode) {
      void firebaseClient.updateReduceEffects(next).catch(() => {});
    }
    toast(
      next
        ? trNow('Reduced visual effects enabled', 'تفعّل تقليل المؤثّرات البصرية')
        : trNow('Full visual effects restored', 'رجعت المؤثّرات البصرية الكاملة'),
      'info'
    );
  }, [isOfflineMode, reduceEffects, toast, trNow]);

  const toggleHaptics = useCallback(() => {
    const next = haptics.toggle();
    toast(
      next
        ? trNow('Touch vibration feedback enabled', 'اشتغل اهتزاز اللمس')
        : trNow('Touch vibration feedback muted', 'انطفى اهتزاز اللمس'),
      'info'
    );
  }, [haptics, toast, trNow]);

  const setRoomBookmark = useCallback((bookmark: ActiveRoomBookmark | null) => {
    offlineStore.saveActiveRoomBookmark(bookmark);
    setActiveRoomBookmarkState(bookmark);
  }, []);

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
    async ({ cardKey, deckId, known, rating }) => {
      const cleanKey = sanitizeId(cardKey);
      const prev = cardMasteryMapRef.current[cleanKey];
      const nowMs = Date.now();
      const awardXpEligible = !prev || prev.nextReviewAtMs <= nowMs || !prev.mastered;
      const nextState = rating
        ? computeSrsReview(prev, rating, nowMs, cleanKey)
        : computeSrsCardUpdate(prev, known, nowMs, cleanKey);

      setCardMasteryMap((cur) => {
        const updated = { ...cur, [cleanKey]: nextState };
        cardMasteryMapRef.current = updated;
        return updated;
      });
      offlineStore.saveCardMasteryState(nextState);

      if (!isOfflineMode) {
        void firebaseClient.saveCardMastery(nextState, deckId).catch(() => {});
      }

      const wasMastered = Boolean(prev?.mastered);
      const isMastered = Boolean(nextState.mastered);
      const delta = !wasMastered && isMastered ? 1 : wasMastered && !isMastered ? -1 : 0;

      if (delta !== 0) {
        const curProf = profileRef.current;
        const prevEval = evaluateAchievementSystem({
          profile: curProf,
          weeklyProgress: weeklyProgressRef.current,
          cardMasteryMap: cardMasteryMapRef.current,
          sessions: sessionsRef.current,
          lang: uiLanguage,
        });
        const nextCardsCount = Math.max(0, curProf.cardsMastered + delta);
        const candidateProf = { ...curProf, cardsMastered: nextCardsCount };
        const nextEval = evaluateAchievementSystem({
          profile: candidateProf,
          weeklyProgress: weeklyProgressRef.current,
          cardMasteryMap: { ...cardMasteryMapRef.current, [cleanKey]: nextState },
          sessions: sessionsRef.current,
          lang: uiLanguage,
        });
        const newAchIds = nextEval.newlyEarnedIds;
        const updatedProf =
          newAchIds.length > 0
            ? {
                ...candidateProf,
                earnedBadges: Array.from(new Set([...candidateProf.earnedBadges, ...newAchIds])).slice(0, 30),
              }
            : candidateProf;
        profileRef.current = updatedProf;
        setProfile(updatedProf);
        if (isOfflineMode) {
          offlineStore.saveProfile(updatedProf);
        } else {
          void firebaseClient
            .awardProgress({ cardsMasteredDelta: delta, newEarnedBadgeIds: newAchIds })
            .catch(() => {});
        }
        if (nextEval.currentRank.tier > prevEval.currentRank.tier) {
          sfx.playBadgeUnlock();
          triggerConfetti({
            variant: 'badge',
            icon: nextEval.currentRank.icon,
            title: `Rank Up: ${nextEval.currentRank.title}!`,
            arTitle: `ترقية رتبة: ${nextEval.currentRank.arTitle}!`,
            subtitle: nextEval.currentRank.tagline,
            showBanner: true,
          });
        } else if (newAchIds.length > 0) {
          const unlockedBadge = nextEval.badges.find((b) => b.id === newAchIds[0]);
          if (unlockedBadge) {
            toast(`${unlockedBadge.icon} ${unlockedBadge.displayTitle}!`, 'badge');
          }
        }
      }

      return { state: nextState, awardXpEligible };
    },
    [isOfflineMode, sfx, toast, triggerConfetti, uiLanguage]
  );

  const markAudiobookChapterDone = useCallback<AppContextValue['markAudiobookChapterDone']>(
    async (chapterKey) => {
      const cleanKey = sanitizeId(chapterKey);
      const existing = profileRef.current.completedAudiobookChapters || [];
      if (existing.includes(cleanKey)) return false;

      const updatedList = [...existing, cleanKey].slice(-200);
      const updatedProf = { ...profileRef.current, completedAudiobookChapters: updatedList };
      profileRef.current = updatedProf;
      setProfile(updatedProf);

      if (isOfflineMode) {
        offlineStore.saveProfile(updatedProf);
        return true;
      }
      return firebaseClient.markAudiobookChapterDone(cleanKey);
    },
    [isOfflineMode]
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

      const prevAchievementEval = evaluateAchievementSystem({
        profile: p,
        weeklyProgress: weeklyProgressRef.current,
        cardMasteryMap: cardMasteryMapRef.current,
        sessions: sessionsRef.current,
        lang: uiLanguage,
      });

      const candidateProfileForAch: UserProfile = {
        ...p,
        xp: p.xp + xpDelta,
        cardsMastered: Math.max(0, p.cardsMastered + cardsMasteredDelta),
        sessionsCompleted: nextCounts.sessionsCompleted,
        quizzesPlayed: nextCounts.quizzesPlayed,
        audiobooksFinished: nextCounts.audiobooksFinished,
        weeklyWordsMastered: nextCounts.weeklyWordsMastered,
      };
      const nextAchievementEval = evaluateAchievementSystem({
        profile: candidateProfileForAch,
        weeklyProgress: weeklyProgressRef.current,
        cardMasteryMap: cardMasteryMapRef.current,
        sessions: [sessionEntry, ...sessionsRef.current],
        lang: uiLanguage,
      });

      const unlocked = BadgeEngine.computeNewBadges({
        existingIds: p.earnedBadges,
        ...nextCounts,
      });
      const newBadgeIds = Array.from(
        new Set([...unlocked.map((b) => b.id), ...nextAchievementEval.newlyEarnedIds])
      );
      const rankPromoted =
        nextAchievementEval.currentRank.tier > prevAchievementEval.currentRank.tier;
      const unlockedAchBadges = nextAchievementEval.badges.filter((b) =>
        nextAchievementEval.newlyEarnedIds.includes(b.id)
      );

      const pronunciationCandidate =
        activityType === ActivityType.SPEAKING
          ? Math.max(highCombo, p.pronunciationStreak || 0)
          : 0;

      if (resolvedTeamId && score > 0) {
        const contrib: TeamContribution = {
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
        };
        if (isOfflineMode) {
          const updatedContribs = offlineStore.addTeamContribution(contrib);
          setTeamContributions(updatedContribs);
        } else {
          void firebaseClient.addTeamContribution(contrib).catch(() => {});
        }
      }

      if (isOfflineMode) {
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
      } else {
        await firebaseClient.awardProgress({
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
        });
        await firebaseClient.logSessionRecord(sessionEntry);
        if (publishLeaderboard && score > 0) {
          await firebaseClient.publishScoreRecord({
            quizTitle: title,
            cefrLevel,
            score,
            accuracyPct,
            streak: streakSync.streak,
            gameMode,
            teamId: resolvedTeamId,
            teamName: resolvedTeamName,
          });
        }
      }

      if (unlocked.length > 0 || unlockedAchBadges.length > 0 || rankPromoted) {
        sfx.playBadgeUnlock();
        const recentPrimaryBanner = Date.now() - lastRewardBannerAtRef.current < 1500;
        if (!recentPrimaryBanner) {
          if (rankPromoted) {
            triggerConfetti({
              variant: 'badge',
              icon: nextAchievementEval.currentRank.icon,
              title: `Rank Up: ${nextAchievementEval.currentRank.title}!`,
              arTitle: `ترقية رتبة: ${nextAchievementEval.currentRank.arTitle}!`,
              subtitle: nextAchievementEval.currentRank.tagline,
              showBanner: true,
            });
          } else if (unlocked.length > 0) {
            const firstBadge = unlocked[0];
            triggerConfetti({
              variant: 'badge',
              icon: firstBadge.icon,
              title: `Badge Unlocked: ${firstBadge.title}`,
              arTitle: `وسام جديد: ${firstBadge.title}`,
              subtitle: firstBadge.subtitle,
              showBanner: true,
            });
          } else if (unlockedAchBadges.length > 0) {
            const firstAch = unlockedAchBadges[0];
            triggerConfetti({
              variant: 'badge',
              icon: firstAch.icon,
              title: `Achievement Unlocked: ${firstAch.title}`,
              arTitle: `إنجاز جديد: ${firstAch.arTitle}`,
              subtitle: firstAch.description,
              showBanner: true,
            });
          }
        }
        unlocked.forEach((b) => toast(`Badge Unlocked: ${b.icon} ${b.title}!`, 'badge'));
        unlockedAchBadges.forEach((b) => toast(`Achievement: ${b.icon} ${b.displayTitle}!`, 'badge'));
      }
    },
    [currentUid, isOfflineMode, sfx, toast, triggerConfetti, uiLanguage]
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
        if (isOfflineMode) offlineStore.saveProfile(next);
        return next;
      });
      if (!isOfflineMode) {
        await firebaseClient.togglePinEvidence(cardId, pinned);
      }
      sfx.playClick();
    },
    [isOfflineMode, sfx]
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

      if (isOfflineMode) {
        offlineStore.saveWeeklyProgress(weekNumber, nextRec);
        const totalMastered = Math.max(
          0,
          Object.values(mergedWeekly).reduce((sum, w) => sum + w.masteredWordIds.length, 0)
        );
        const nextProf = { ...profileRef.current, weeklyWordsMastered: totalMastered };
        profileRef.current = nextProf;
        offlineStore.saveProfile(nextProf);
        setProfile(nextProf);
      } else {
        await firebaseClient.updateWeeklyWordMastery(weekNumber, nextIds);
        await firebaseClient.awardProgress({ weeklyWordsMasteredDelta: exists ? -1 : 1 });
      }
      sfx.playClick();
    },
    [isOfflineMode, sfx]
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
      if (isOfflineMode) {
        offlineStore.saveWeeklyProgress(weekNumber, nextRec);
      } else {
        await firebaseClient.updateWeeklyWordMastery(weekNumber, mergedWords);
        await firebaseClient.markWeeklySessionComplete(weekNumber, sessionNumber, false);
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
      triggerConfetti({
        variant: 'lesson',
        title: `Session ${sessionNumber} Completed!`,
        arTitle: `خلصت الحصة ${sessionNumber}!`,
        subtitle: `Week ${weekNumber} · ${wordIds.length} words practiced`,
        arSubtitle: `الأسبوع ${weekNumber} · تدرّبت على ${wordIds.length} كلمة`,
        xp: 80,
      });
      toast(`Session ${sessionNumber} completed! +80 XP`, 'info');
    },
    [awardActivity, isOfflineMode, profile.learningLevel, sfx, toast, triggerConfetti, weeklyProgress]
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
      if (isOfflineMode) {
        offlineStore.saveWeeklyProgress(weekNumber, nextRec);
      } else {
        await firebaseClient.recordWeeklyGamePlayed(weekNumber);
      }
    },
    [isOfflineMode, weeklyProgress]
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
        const existing = customQuizzes.find((q) => q.id === quizId);
        setCustomQuizzes(
          offlineStore.saveCustomQuiz({
            ...quiz,
            id: quizId,
            createdAtMs: existing?.createdAtMs || Date.now(),
          })
        );
      } else {
        await firebaseClient.updateCustomQuiz(quizId, quiz);
      }
      toast('Quiz updated!', 'info');
    },
    [customQuizzes, isOfflineMode, toast]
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
      if (isOfflineMode) {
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
        const updated = offlineStore.addLocalMessage(teamId, msg);
        setMessagesByTeam((prev) => ({ ...prev, [teamId]: updated }));
        nearbySync.sendClubMessage(msg);
      } else {
        await firebaseClient.sendTeamMessage({
          teamId,
          senderName: profile.displayName,
          senderTeamName: profile.teamName || '',
          text: clean,
          pinned,
        });
      }
    },
    [currentUid, isOfflineMode, profile.displayName, profile.teamName]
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
      const effectiveMode = mode === 'CLOUD' && !isOfflineMode ? 'CLOUD' : 'LOCAL';
      if (effectiveMode === 'CLOUD') {
        const created = await firebaseClient.createCloudArcadeRoom({
          hostName: profileRef.current.displayName,
          gameMode,
          gameTitle,
          teamCount,
          targetTasks,
        });
        prevArcadePlayersRef.current[created.roomCode] = Object.values(created.players || {}).map((p) => ({
          playerUid: p.playerUid,
          nickname: p.nickname,
        }));
        setHostArcadeMode('CLOUD');
        setHostArcadeRoom(created);
        setRoomBookmark({
          kind: 'ARCADE',
          mode: 'CLOUD',
          roomCode: created.roomCode,
          title: created.gameTitle,
          updatedAtMs: Date.now(),
        });
        sfx.playSuccess();
        toast(`Hosted Cloud Arcade Room ${created.roomCode}!`, 'info');
        return created;
      }

      const created = nearbySync.createHostArcadeRoom({
        hostUid: currentUid,
        hostName: profileRef.current.displayName,
        gameMode,
        gameTitle,
        teamCount,
        targetTasks,
      });
      prevArcadePlayersRef.current[created.roomCode] = Object.values(created.players || {}).map((p) => ({
        playerUid: p.playerUid,
        nickname: p.nickname,
      }));
      setHostArcadeMode('LOCAL');
      setHostArcadeRoom(created);
      setRoomBookmark({
        kind: 'ARCADE',
        mode: 'LOCAL',
        roomCode: created.roomCode,
        title: created.gameTitle,
        updatedAtMs: Date.now(),
      });
      sfx.playSuccess();
      toast(`Hosted Arcade Room ${created.roomCode}! Share the PIN to invite players.`, 'info');
      return created;
    },
    [currentUid, isOfflineMode, setRoomBookmark, sfx, toast]
  );

  const joinHostArcadeRoom = useCallback<AppContextValue['joinHostArcadeRoom']>(
    async ({ roomCode, nickname, avatarColor = 'INDIGO', preferredTeamId = '', preferredMode = 'AUTO' }) => {
      const clean = roomCode.trim().toUpperCase();
      const nick = nickname || profileRef.current.displayName;
      const localCheck = nearbySync.getHostArcadeRoom(clean);

      if (preferredMode === 'LOCAL' || isOfflineMode || (preferredMode === 'AUTO' && localCheck)) {
        const joined = nearbySync.joinHostArcadeRoom({
          roomCode: clean,
          playerUid: currentUid,
          nickname: nick,
          avatarColor,
          preferredTeamId,
        });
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
          updatedAtMs: Date.now(),
        });
        sfx.playSuccess();
        toast(`Joined Host Arcade Room ${joined.roomCode}!`, 'info');
        return joined;
      }

      const joinedCloud = await firebaseClient.joinCloudArcadeRoom({
        roomCode: clean,
        nickname: nick,
        avatarColor,
        preferredTeamId,
      });
      setHostArcadeMode('CLOUD');
      setHostArcadeRoom(joinedCloud);
      setRoomBookmark({
        kind: 'ARCADE',
        mode: 'CLOUD',
        roomCode: joinedCloud.roomCode,
        title: joinedCloud.gameTitle,
        updatedAtMs: Date.now(),
      });
      sfx.playSuccess();
      toast(`Joined Cloud Arcade Room ${joinedCloud.roomCode}!`, 'info');
      return joinedCloud;
    },
    [currentUid, isOfflineMode, setRoomBookmark, sfx, toast]
  );

  const switchHostArcadeTeam = useCallback(
    (teamId: string, targetPlayerUid?: string) => {
      if (!hostArcadeRoom) return;
      const pid = targetPlayerUid || currentUid;
      if (hostArcadeMode === 'CLOUD') {
        if (!hostArcadeRoom.teams.some((t) => t.id === teamId)) return;
        const nick = hostArcadeRoom.players?.[pid]?.nickname || profileRef.current.displayName || 'Player';
        const avatarColor = hostArcadeRoom.players?.[pid]?.avatarColor || 'INDIGO';
        const optimistic = applyArcadePlayerJoinOrTeamSwitch(hostArcadeRoom, {
          playerUid: pid,
          nickname: nick,
          avatarColor,
          preferredTeamId: teamId,
        });
        setHostArcadeRoom((prev) =>
          prev && prev.roomCode === hostArcadeRoom.roomCode
            ? { ...prev, players: optimistic.players, teamMetrics: optimistic.teamMetrics }
            : prev
        );
        void firebaseClient
          .switchCloudArcadeTeamTransaction({
            roomCode: hostArcadeRoom.roomCode,
            targetPlayerUid: pid,
            nickname: nick,
            avatarColor,
            teamId,
          })
          .then((committed) => {
            if (!committed) return;
            setHostArcadeRoom((prev) =>
              prev && prev.roomCode === hostArcadeRoom.roomCode
                ? { ...prev, players: committed.players, teamMetrics: committed.teamMetrics }
                : prev
            );
          })
          .catch(() => {});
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
    [currentUid, hostArcadeMode, hostArcadeRoom, sfx]
  );

  const startHostArcadeRoom = useCallback(
    (params?: { gameMode?: string; gameTitle?: string; targetTasks?: number; teamCount?: number }) => {
      if (!hostArcadeRoom || hostArcadeRoom.hostUid !== currentUid) return;
      if (hostArcadeMode === 'CLOUD') {
        void firebaseClient
          .startCloudArcadeRoomTransaction({
            roomCode: hostArcadeRoom.roomCode,
            gameMode: params?.gameMode,
            gameTitle: params?.gameTitle,
            targetTasks: params?.targetTasks,
            teamCount: params?.teamCount,
          })
          .then((updatedCloud) => {
            if (!updatedCloud) return;
            setHostArcadeRoom((prev) =>
              prev && prev.roomCode === updatedCloud.roomCode ? updatedCloud : prev
            );
          })
          .catch(() => {});
        sfx.playFanfare();
        return;
      }

      const updated = nearbySync.startHostArcadeRoom({
        roomCode: hostArcadeRoom.roomCode,
        ...params,
      });
      if (updated) {
        setHostArcadeRoom(updated);
        sfx.playFanfare();
      }
    },
    [currentUid, hostArcadeMode, hostArcadeRoom, sfx]
  );

  const toggleHostArcadePause = useCallback<AppContextValue['toggleHostArcadePause']>(
    async (paused) => {
      if (!hostArcadeRoom || hostArcadeRoom.hostUid !== currentUid || hostArcadeRoom.status === 'FINISHED') {
        return;
      }
      const nextPaused = typeof paused === 'boolean' ? paused : !hostArcadeRoom.paused;
      sfx.playClick();
      if (hostArcadeMode === 'CLOUD') {
        const committed = await firebaseClient.setCloudArcadeRoomPausedTransaction(
          hostArcadeRoom.roomCode,
          nextPaused
        );
        if (committed) {
          setHostArcadeRoom((prev) =>
            prev && prev.roomCode === hostArcadeRoom.roomCode
              ? { ...prev, paused: committed.paused, pausedAtMs: committed.pausedAtMs, updatedAtMs: Date.now() }
              : prev
          );
          toast(
            committed.paused
              ? trNow('Match paused for all players.', 'توقّفت المباراة مؤقتاً عند كل اللاعبين.')
              : trNow('Match resumed!', 'رجعت المباراة! كمّلوا!'),
            'info'
          );
        }
        return;
      }
      const updated = nearbySync.toggleHostArcadePause({
        roomCode: hostArcadeRoom.roomCode,
        hostUid: currentUid,
        paused: nextPaused,
      });
      if (updated) {
        setHostArcadeRoom({ ...updated });
        toast(
          updated.paused
            ? trNow('Match paused for all players.', 'توقّفت المباراة مؤقتاً عند كل اللاعبين.')
            : trNow('Match resumed!', 'رجعت المباراة! كمّلوا!'),
          'info'
        );
      }
    },
    [currentUid, hostArcadeMode, hostArcadeRoom, sfx, toast, trNow]
  );

  const recordHostArcadeTask = useCallback<AppContextValue['recordHostArcadeTask']>(
    ({ correct, pointsDelta, streak, eventLabel, teamIdFallback }) => {
      if (!hostArcadeRoom || hostArcadeRoom.paused) return;
      if (hostArcadeMode === 'CLOUD') {
        const nick =
          hostArcadeRoom.players?.[currentUid]?.nickname ||
          profileRef.current.displayName ||
          'Player';
        const avatarColor = hostArcadeRoom.players?.[currentUid]?.avatarColor || 'INDIGO';
        const roomCode = hostArcadeRoom.roomCode;

        setHostArcadeRoom((prev) => {
          if (!prev || prev.roomCode !== roomCode) return prev;
          const optimistic = applyArcadeTaskScoreUpdate(prev, {
            playerUid: currentUid,
            nickname: nick,
            avatarColor,
            teamIdFallback,
            correct,
            pointsDelta,
            streak,
            eventLabel,
          });
          return {
            ...prev,
            players: optimistic.players,
            teamMetrics: optimistic.teamMetrics,
            updatedAtMs: Date.now(),
          };
        });

        void firebaseClient
          .recordCloudArcadeTaskTransaction({
            roomCode,
            nickname: nick,
            avatarColor,
            teamIdFallback,
            correct,
            pointsDelta,
            streak,
            eventLabel,
          })
          .then((committed) => {
            if (!committed) return;
            setHostArcadeRoom((prev) =>
              prev && prev.roomCode === roomCode
                ? {
                    ...prev,
                    players: committed.players,
                    teamMetrics: committed.teamMetrics,
                    updatedAtMs: Date.now(),
                  }
                : prev
            );
          })
          .catch(() => {});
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
    [currentUid, hostArcadeMode, hostArcadeRoom]
  );

  const sendHostArcadeChatMessage = useCallback<AppContextValue['sendHostArcadeChatMessage']>(
    (text, messageType = 'TEXT') => {
      if (!hostArcadeRoom) return;
      const clean = text.trim();
      if (!clean) return;
      const playerRec = hostArcadeRoom.players?.[currentUid];
      if (hostArcadeMode === 'CLOUD') {
        void firebaseClient.sendCloudArcadeMessage({
          roomCode: hostArcadeRoom.roomCode,
          senderName: playerRec?.nickname || profileRef.current.displayName || 'Player',
          avatarColor: playerRec?.avatarColor || 'INDIGO',
          hostSender: hostArcadeRoom.hostUid === currentUid,
          messageType,
          text: clean,
        });
        return;
      }
      const updated = nearbySync.sendHostArcadeMessage({
        roomCode: hostArcadeRoom.roomCode,
        senderUid: currentUid,
        senderName: playerRec?.nickname || profileRef.current.displayName || 'Player',
        avatarColor: playerRec?.avatarColor || 'INDIGO',
        hostSender: hostArcadeRoom.hostUid === currentUid,
        messageType,
        text: clean,
      });
      if (updated) setHostArcadeRoom(updated);
    },
    [currentUid, hostArcadeMode, hostArcadeRoom]
  );

  const deleteHostArcadeChatMessage = useCallback<AppContextValue['deleteHostArcadeChatMessage']>(
    (messageId) => {
      if (!hostArcadeRoom) return;
      if (hostArcadeMode === 'CLOUD') {
        void firebaseClient.deleteCloudArcadeMessage(hostArcadeRoom.roomCode, messageId);
        return;
      }
      const updated = nearbySync.deleteHostArcadeMessage({
        roomCode: hostArcadeRoom.roomCode,
        messageId,
      });
      if (updated) setHostArcadeRoom(updated);
    },
    [hostArcadeMode, hostArcadeRoom]
  );

  const leaveHostArcadeRoom = useCallback(() => {
    if (!hostArcadeRoom) return;
    const code = hostArcadeRoom.roomCode;
    const isHost = hostArcadeRoom.hostUid === currentUid;
    delete prevArcadePlayersRef.current[code];
    if (hostArcadeMode === 'CLOUD') {
      if (isHost) {
        void firebaseClient.closeCloudArcadeRoom(code);
        toast(`Closed Cloud Arcade room ${code}.`, 'info');
      } else {
        void firebaseClient.leaveCloudArcadePlayerTransaction(code);
        toast(`Left Cloud Arcade room ${code}.`, 'info');
      }
    } else if (isHost) {
      nearbySync.closeHostArcadeRoom(code);
      toast(`Closed Arcade room ${code}.`, 'info');
    } else {
      nearbySync.leaveHostArcadeRoom({ roomCode: code, playerUid: currentUid });
      toast(`Left Arcade room ${code}.`, 'info');
    }
    setHostArcadeRoom(null);
    setRoomBookmark(null);
  }, [currentUid, hostArcadeMode, hostArcadeRoom, setRoomBookmark, toast]);

  const setRoomPlayerTeam = useCallback(
    (playerUid: string, teamId: string, teamName: string) => {
      if (!roomSession) return;
      if (roomSession.mode === 'LOCAL') {
        nearbySync.setLocalQuizPlayerTeam({
          roomCode: roomSession.roomCode,
          playerUid,
          teamId,
          teamName,
        });
        return;
      }
      if (playerUid === currentUid) {
        setRoomSession((prev) =>
          prev
            ? {
                ...prev,
                players: prev.players.map((p) =>
                  (p.playerUid || p.uid) === playerUid ? { ...p, teamId, teamName } : p
                ),
              }
            : prev
        );
        void firebaseClient.setRoomPlayerTeam({
          roomCode: roomSession.roomCode,
          teamId,
          teamName,
        }).catch(() => {});
      }
    },
    [currentUid, roomSession]
  );

  const toggleHostQuizParticipation = useCallback(
    async (participate: boolean) => {
      if (!roomSession || !roomSession.isHost || !roomSession.room) return;
      const code = roomSession.roomCode;
      const nick = roomSession.nickname || profileRef.current.displayName || 'Host';
      const defaultTeam = DEFAULT_BATTLE_TEAMS[0];
      if (participate) {
        if (roomSession.mode === 'LOCAL') {
          const updated = nearbySync.joinLocalQuizRoom({
            roomCode: code,
            playerUid: currentUid,
            nickname: nick,
            avatarColor: roomSession.avatarColor || 'INDIGO',
            teamId: profileRef.current.teamId || defaultTeam.id,
            teamName: profileRef.current.teamName || defaultTeam.name,
          });
          const players = Object.values(updated.players || {}).sort((a, b) => (b.score || 0) - (a.score || 0));
          prevPlayersByRoomRef.current[code] = players;
          setRoomSession((prev) => (prev && prev.roomCode === code ? { ...prev, players } : prev));
        } else {
          await firebaseClient.joinRoom({
            roomCode: code,
            nickname: nick,
            avatarColor: roomSession.avatarColor || 'INDIGO',
            teamId: profileRef.current.teamId || defaultTeam.id,
            teamName: profileRef.current.teamName || defaultTeam.name,
          });
        }
        toast('Host Play-Along enabled — your points accumulate on the leaderboard!', 'info');
      } else {
        if (roomSession.mode === 'LOCAL') {
          const updated = nearbySync.leaveLocalQuizRoom({ roomCode: code, playerUid: currentUid });
          const players = updated
            ? Object.values(updated.players || {}).sort((a, b) => (b.score || 0) - (a.score || 0))
            : [];
          prevPlayersByRoomRef.current[code] = players;
          setRoomSession((prev) => (prev && prev.roomCode === code ? { ...prev, players } : prev));
        } else {
          await firebaseClient.leaveRoomPlayer({ roomCode: code });
        }
        toast('Switched to Host Presenter-Only mode.', 'info');
      }
    },
    [currentUid, roomSession, toast]
  );

  // Live Quiz Rooms
  const hostRoom = useCallback<AppContextValue['hostRoom']>(
    async ({ mode, quizTitle, cefrLevel, questions }) => {
      const effectiveMode = mode === 'CLOUD' && !isOfflineMode ? 'CLOUD' : 'LOCAL';
      const hostNick = (profileRef.current.displayName || 'Host').trim().slice(0, 24) || 'Host';
      const defaultTeam = DEFAULT_BATTLE_TEAMS[0];
      const hostTeamId = profileRef.current.teamId || defaultTeam.id;
      const hostTeamName = profileRef.current.teamName || defaultTeam.name;

      if (effectiveMode === 'CLOUD') {
        const code = await firebaseClient.createQuizRoom({
          hostName: profileRef.current.displayName,
          quizTitle,
          cefrLevel,
          questions,
        });
        await firebaseClient
          .joinRoom({
            roomCode: code,
            nickname: hostNick,
            avatarColor: 'INDIGO',
            teamId: hostTeamId,
            teamName: hostTeamName,
          })
          .catch(() => {});
        const initialHostPlayer: RoomPlayer = {
          uid: currentUid,
          playerUid: currentUid,
          roomCode: code,
          hostUid: currentUid,
          nickname: hostNick,
          avatarColor: 'INDIGO',
          teamId: hostTeamId,
          teamName: hostTeamName,
          score: 0,
          streak: 0,
          lastAnswerIndex: -1,
          lastAnsweredQuestion: -1,
          lastAnswerCorrect: false,
          lastPointsEarned: 0,
        };
        prevPlayersByRoomRef.current[code] = [initialHostPlayer];
        setRoomSession({
          mode: 'CLOUD',
          roomCode: code,
          isHost: true,
          nickname: hostNick,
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
          },
          players: [initialHostPlayer],
          roomMessages: [],
          answeredQuestionIndex: -1,
          selectedOptionIndex: null,
        });
        setRoomBookmark({
          kind: 'QUIZ',
          mode: 'CLOUD',
          roomCode: code,
          title: quizTitle,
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

      const created = nearbySync.createLocalQuizRoom({
        hostUid: currentUid,
        hostName: profileRef.current.displayName,
        quizTitle,
        cefrLevel,
        questions,
      });
      const withHost = nearbySync.joinLocalQuizRoom({
        roomCode: created.roomCode,
        playerUid: currentUid,
        nickname: hostNick,
        avatarColor: 'INDIGO',
        teamId: hostTeamId,
        teamName: hostTeamName,
      });
      const initialPlayers = Object.values(withHost.players || {}).sort((a, b) => (b.score || 0) - (a.score || 0));
      prevPlayersByRoomRef.current[created.roomCode] = initialPlayers;
      setRoomSession({
        mode: 'LOCAL',
        roomCode: created.roomCode,
        isHost: true,
        nickname: hostNick,
        avatarColor: 'INDIGO',
        room: withHost,
        players: initialPlayers,
        roomMessages: [],
        answeredQuestionIndex: -1,
        selectedOptionIndex: null,
      });
      setRoomBookmark({
        kind: 'QUIZ',
        mode: 'LOCAL',
        roomCode: created.roomCode,
        title: quizTitle,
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
    [awardActivity, currentUid, isOfflineMode, setRoomBookmark]
  );

  const joinRoomByPin = useCallback<AppContextValue['joinRoomByPin']>(
    async ({ roomCode, nickname, avatarColor, preferredMode = 'AUTO' }) => {
      const clean = roomCode.trim().toUpperCase();
      const nick = nickname.trim().slice(0, 24) || profileRef.current.displayName || 'Friend';

      const tryLocal = () => {
        const local = nearbySync.joinLocalQuizRoom({
          roomCode: clean,
          playerUid: currentUid,
          nickname: nick,
          avatarColor,
          teamId: profileRef.current.teamId,
          teamName: profileRef.current.teamName,
        });
        const players = Object.values(local.players || {}).sort((a, b) => (b.score || 0) - (a.score || 0));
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
          answeredQuestionIndex: -1,
          selectedOptionIndex: null,
        });
        setRoomBookmark({
          kind: 'QUIZ',
          mode: 'LOCAL',
          roomCode: clean,
          title: local.quizTitle,
          updatedAtMs: Date.now(),
        });
      };

      if (preferredMode === 'LOCAL' || isOfflineMode) {
        tryLocal();
        return;
      }

      const localCheck = nearbySync.getLocalQuizRoom(clean);
      if (preferredMode === 'AUTO' && localCheck) {
        tryLocal();
        return;
      }

      const room = await firebaseClient.joinRoom({
        roomCode: clean,
        nickname: nick,
        avatarColor,
        teamId: profileRef.current.teamId,
        teamName: profileRef.current.teamName,
      });
      prevPlayersByRoomRef.current[clean] = [];
      setRoomSession({
        mode: 'CLOUD',
        roomCode: clean,
        isHost: room.hostUid === currentUid,
        nickname: nick,
        avatarColor,
        room,
        players: [],
        roomMessages: [],
        answeredQuestionIndex: -1,
        selectedOptionIndex: null,
      });
      setRoomBookmark({
        kind: 'QUIZ',
        mode: 'CLOUD',
        roomCode: clean,
        title: room.quizTitle,
        updatedAtMs: Date.now(),
      });
    },
    [currentUid, isOfflineMode, setRoomBookmark]
  );

  const rejoinBookmarkedRoom = useCallback(async () => {
    const bm = activeRoomBookmark;
    if (!bm) return;
    try {
      if (bm.kind === 'QUIZ') {
        await joinRoomByPin({
          roomCode: bm.roomCode,
          nickname: profileRef.current.displayName,
          avatarColor: 'INDIGO',
          preferredMode: bm.mode,
        });
        navigate('quiz');
      } else if (bm.kind === 'ARCADE') {
        await joinHostArcadeRoom({
          roomCode: bm.roomCode,
          nickname: profileRef.current.displayName,
          preferredMode: bm.mode,
        });
        navigate('arcade');
      } else if (bm.kind === 'SPEAKING') {
        navigate('speaking');
      }
    } catch (err: any) {
      setRoomBookmark(null);
      toast(err?.message || `Room ${bm.roomCode} is no longer active.`, 'info');
    }
  }, [activeRoomBookmark, joinHostArcadeRoom, joinRoomByPin, navigate, setRoomBookmark, toast]);

  const leaveRoom = useCallback(async () => {
    if (!roomSession) return;
    const { mode, roomCode, isHost } = roomSession;
    delete prevPlayersByRoomRef.current[roomCode];
    if (mode === 'LOCAL') {
      if (isHost) nearbySync.closeLocalQuizRoom(roomCode);
      else nearbySync.leaveLocalQuizRoom({ roomCode, playerUid: currentUid });
    } else {
      if (isHost) await firebaseClient.deleteQuizRoom(roomCode);
      else await firebaseClient.leaveRoomPlayer({ roomCode });
    }
    setRoomSession(null);
    setRoomBookmark(null);
    setHostAlerts((prev) => prev.filter((a) => a.roomCode !== roomCode));
  }, [currentUid, roomSession, setRoomBookmark]);

  const syncMasterLeaderboard = useCallback(async () => {
    if (!roomSession?.room || !roomSession.isHost) return;
    const code = roomSession.roomCode;
    if (roomSession.mode === 'LOCAL') {
      const localRoom = nearbySync.getLocalQuizRoom(code);
      const localPlayers = localRoom
        ? Object.values(localRoom.players || {})
        : roomSession.players;
      const masterBoard = sanitizeMasterLeaderboardEntries(localPlayers);
      lastSyncedMasterSigRef.current[code] = computeLeaderboardSignature(masterBoard);
      setLastMasterSyncAtMs(Date.now());
      setRoomSession((prev) =>
        prev && prev.room && prev.roomCode === code
          ? { ...prev, room: { ...prev.room, leaderboard: masterBoard } }
          : prev
      );
      return;
    }
    const committed = await firebaseClient.syncMasterRoomLeaderboardTransaction(code);
    if (committed) {
      lastSyncedMasterSigRef.current[code] = computeLeaderboardSignature(committed);
      setLastMasterSyncAtMs(Date.now());
      setRoomSession((prev) =>
        prev && prev.room && prev.roomCode === code
          ? { ...prev, room: { ...prev.room, leaderboard: committed } }
          : prev
      );
    }
  }, [roomSession]);

  const advanceRoomPhase = useCallback(
    async (newStatus: RoomStatus | string, nextQuestionIndex?: number) => {
      if (!roomSession?.room || !roomSession.isHost) return;
      const idx = nextQuestionIndex ?? roomSession.room.currentQuestionIndex;
      const startedAt = newStatus === RoomStatus.QUESTION ? Date.now() : roomSession.room.questionStartedAtMs;
      let leaderboard = sanitizeMasterLeaderboardEntries(roomSession.players);

      if (newStatus === RoomStatus.REVEAL) sfx.playReveal();
      else if (newStatus === RoomStatus.PODIUM) {
        sfx.playFanfare();
        triggerConfetti({
          variant: 'victory',
          title: 'Live Room Podium!',
          arTitle: 'منصّة تتويج الغرفة!',
          subtitle: roomSession.room.quizTitle,
        });
      } else {
        sfx.playClick();
      }

      if (roomSession.mode === 'LOCAL') {
        nearbySync.advanceLocalRoomPhase({
          roomCode: roomSession.roomCode,
          newStatus,
          questionIndex: idx,
          questionStartedAtMs: startedAt,
          leaderboard,
        });
        const refreshed = nearbySync.getLocalQuizRoom(roomSession.roomCode);
        if (refreshed?.leaderboard) {
          leaderboard = refreshed.leaderboard;
        }
      } else {
        leaderboard = await firebaseClient.advanceRoomPhase({
          roomCode: roomSession.roomCode,
          newStatus,
          questionIndex: idx,
          questionStartedAtMs: startedAt,
          leaderboard,
        });
      }

      lastSyncedMasterSigRef.current[roomSession.roomCode] = computeLeaderboardSignature(leaderboard);
      setLastMasterSyncAtMs(Date.now());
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
                pausedAtMs: 0,
                pausedRemainingSec: 0,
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
    },
    [roomSession, sfx, triggerConfetti]
  );

  const toggleQuizRoomPause = useCallback<AppContextValue['toggleQuizRoomPause']>(
    async (paused) => {
      if (!roomSession?.room || !roomSession.isHost || roomSession.room.status !== RoomStatus.QUESTION) {
        return;
      }
      const nextPaused = typeof paused === 'boolean' ? paused : !roomSession.room.paused;
      sfx.playClick();
      if (roomSession.mode === 'LOCAL') {
        const updated = nearbySync.toggleLocalQuizPause({
          roomCode: roomSession.roomCode,
          hostUid: currentUid,
          paused: nextPaused,
        });
        if (updated) {
          setRoomSession((prev) =>
            prev && prev.roomCode === roomSession.roomCode ? { ...prev, room: updated } : prev
          );
          toast(
            updated.paused
              ? trNow('Quiz paused for all contenders.', 'توقّفت المسابقة مؤقتاً عند كل المتسابقين.')
              : trNow('Quiz resumed!', 'رجعت المسابقة! يلّا كمّلوا!'),
            'info'
          );
        }
        return;
      }
      const committed = await firebaseClient.setQuizRoomPausedTransaction(
        roomSession.roomCode,
        nextPaused
      );
      if (committed) {
        setRoomSession((prev) =>
          prev && prev.room && prev.roomCode === roomSession.roomCode
            ? {
                ...prev,
                room: {
                  ...prev.room,
                  paused: committed.paused,
                  pausedAtMs: committed.pausedAtMs,
                  pausedRemainingSec: committed.pausedRemainingSec,
                  questionStartedAtMs: committed.questionStartedAtMs,
                },
              }
            : prev
        );
        toast(
          committed.paused
            ? trNow('Quiz paused for all contenders.', 'توقّفت المسابقة مؤقتاً عند كل المتسابقين.')
            : trNow('Quiz resumed!', 'رجعت المسابقة! يلّا كمّلوا!'),
          'info'
        );
      }
    },
    [currentUid, roomSession, sfx, toast, trNow]
  );

  const submitRoomAnswer = useCallback(
    async (selectedIndex: number, isCorrect: boolean, pointsEarned: number, newStreak: number) => {
      if (!roomSession?.room) return;
      if (roomSession.room.paused) {
        toast('Quiz is currently paused by the host.', 'info');
        return;
      }
      const qIdx = roomSession.room.currentQuestionIndex;
      if (roomSession.answeredQuestionIndex === qIdx) return;

      const me = roomSession.players.find((p) => (p.playerUid || p.uid) === currentUid);
      if (me && Number(me.lastAnsweredQuestion ?? -1) === qIdx) return;

      const safeDelta = Math.max(0, Math.round(pointsEarned || 0));
      const baseScore = Math.max(0, Number(me?.score || 0));
      const nextScore = baseScore + safeDelta;
      const nextStreak = isCorrect
        ? Math.max(Number(me?.streak || 0) + 1, Math.round(newStreak || 0), 1)
        : 0;

      if (isCorrect) sfx.playSuccess();
      else sfx.playError();

      // Ensure Host/player has a roster doc before updating score
      if (!me) {
        const nick = (roomSession.nickname || profileRef.current.displayName || 'Player').slice(0, 24);
        const defaultTeam = DEFAULT_BATTLE_TEAMS[0];
        if (roomSession.mode === 'LOCAL') {
          nearbySync.joinLocalQuizRoom({
            roomCode: roomSession.roomCode,
            playerUid: currentUid,
            nickname: nick,
            avatarColor: roomSession.avatarColor || 'INDIGO',
            teamId: profileRef.current.teamId || defaultTeam.id,
            teamName: profileRef.current.teamName || defaultTeam.name,
          });
        } else {
          await firebaseClient.joinRoom({
            roomCode: roomSession.roomCode,
            nickname: nick,
            avatarColor: roomSession.avatarColor || 'INDIGO',
            teamId: profileRef.current.teamId || defaultTeam.id,
            teamName: profileRef.current.teamName || defaultTeam.name,
          });
        }
      }

      // Optimistically update both answered state and player's accumulated score so leaderboard & HUD reflect immediately
      setRoomSession((prev) => {
        if (!prev) return prev;
        const hasMe = prev.players.some((p) => (p.playerUid || p.uid) === currentUid);
        const updatedMe: RoomPlayer = me
          ? {
              ...me,
              score: Math.max(Number(me.score || 0) + safeDelta, nextScore),
              streak: nextStreak,
              lastAnswerIndex: selectedIndex,
              lastAnsweredQuestion: qIdx,
              lastAnswerCorrect: Boolean(isCorrect),
              lastPointsEarned: safeDelta,
            }
          : {
              uid: currentUid,
              playerUid: currentUid,
              roomCode: prev.roomCode,
              hostUid: prev.room?.hostUid || currentUid,
              nickname: (prev.nickname || profileRef.current.displayName || 'Player').slice(0, 24),
              avatarColor: prev.avatarColor || 'INDIGO',
              score: nextScore,
              streak: nextStreak,
              lastAnswerIndex: selectedIndex,
              lastAnsweredQuestion: qIdx,
              lastAnswerCorrect: Boolean(isCorrect),
              lastPointsEarned: safeDelta,
            };
        const nextPlayers = (
          hasMe
            ? prev.players.map((p) => ((p.playerUid || p.uid) === currentUid ? updatedMe : p))
            : [...prev.players, updatedMe]
        ).sort((a, b) => (b.score || 0) - (a.score || 0));

        return {
          ...prev,
          players: nextPlayers,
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
          pointsEarned: safeDelta,
          newScore: nextScore,
          newStreak: nextStreak,
        });
      } else {
        const committed = await firebaseClient.submitRoomAnswer({
          roomCode: roomSession.roomCode,
          questionIndex: qIdx,
          selectedIndex,
          correct: isCorrect,
          pointsEarned: safeDelta,
          newScore: nextScore,
          newStreak: nextStreak,
        });
        setRoomSession((prev) => {
          if (!prev || prev.roomCode !== roomSession.roomCode) return prev;
          const syncedPlayers = prev.players
            .map((p) =>
              (p.playerUid || p.uid) === currentUid
                ? {
                    ...p,
                    score: committed.score,
                    streak: committed.streak,
                    lastAnswerCorrect: committed.correct,
                    lastPointsEarned: committed.pointsEarned,
                  }
                : p
            )
            .sort((a, b) => (b.score || 0) - (a.score || 0));
          return { ...prev, players: syncedPlayers };
        });
      }
    },
    [currentUid, roomSession, sfx, toast]
  );

  const sendRoomChatMessage = useCallback(
    async (text: string, messageType: 'TEXT' | 'REACTION' = 'TEXT') => {
      if (!roomSession) return;
      const clean = text.trim();
      if (!clean) return;
      if (roomSession.mode === 'LOCAL') {
        nearbySync.sendLocalRoomMessage({
          roomCode: roomSession.roomCode,
          senderUid: currentUid,
          senderName: roomSession.nickname || profileRef.current.displayName,
          avatarColor: roomSession.avatarColor || 'INDIGO',
          hostSender: roomSession.isHost,
          messageType,
          text: clean,
        });
      } else {
        await firebaseClient.sendRoomMessage({
          roomCode: roomSession.roomCode,
          senderName: roomSession.nickname || profileRef.current.displayName,
          avatarColor: roomSession.avatarColor || 'INDIGO',
          hostSender: roomSession.isHost,
          messageType,
          text: clean,
        });
      }
    },
    [currentUid, roomSession]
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
        await firebaseClient.deleteRoomMessage(roomSession.roomCode, messageId);
      }
    },
    [roomSession]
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
    for (const lr of activeHostArcadeRooms) byCode.set(lr.roomCode, lr);
    for (const cr of cloudArcadeRooms) byCode.set(cr.roomCode, cr);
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

  const value: AppContextValue = {
    route,
    autostart,
    navigate,
    theme,
    setThemePreference,
    toggleTheme,
    uiLanguage,
    isArabic,
    setUiLanguage,
    toggleUiLanguage,
    tr,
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
    hostArcadeRoom,
    hostArcadeMode,
    globalTeamLeaderboard,
    roomSession,
    hostAlerts,
    dismissHostAlert,
    teamBuzzer,
    recentStickers,
    recordStickerUsed,
    toasts,
    toast,
    confettiVersion,
    rewardEvent,
    triggerConfetti,
    googleOAuthClientId,
    signInWithGoogle,
    signInWithGoogleIdToken,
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
    joinRoomByPin,
    setRoomPlayerTeam,
    toggleHostQuizParticipation,
    leaveRoom,
    advanceRoomPhase,
    toggleQuizRoomPause,
    syncMasterLeaderboard,
    lastMasterSyncAtMs,
    submitRoomAnswer,
    sendRoomChatMessage,
    deleteRoomChatMessage,
    createHostArcadeRoom,
    joinHostArcadeRoom,
    switchHostArcadeTeam,
    startHostArcadeRoom,
    toggleHostArcadePause,
    recordHostArcadeTask,
    sendHostArcadeChatMessage,
    deleteHostArcadeChatMessage,
    leaveHostArcadeRoom,
    openTeamBuzzer,
    closeTeamBuzzer,
    triggerTeamBuzz,
    resolveTeamBuzz,
    resetTeamBuzzLock,
    upsertArcadeRoomScore,
    removeArcadeRoomScore,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
