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
  HostArcadeRoom,
  MistakeReviewItem,
  QuizPack,
  QuizRoom,
  RoleplayScenario,
  RoomPlayer,
  RoomSession,
  RoomStatus,
  ScoreRecord,
  SessionRecord,
  Team,
  TeamContribution,
  UserProfile,
  WeeklyProgressRecord,
} from '../types';
import { SoundEffectsApi, useSoundEffects } from '../hooks/useSoundEffects';
import { useTheme } from '../hooks/useTheme';
import { useLanguage } from '../hooks/useLanguage';
import { useHaptics } from '../hooks/useHaptics';
import { soundManager } from '../hooks/useSound';
import { hasConfiguredFirestoreDatabase, isFirestoreAvailable, testConnection } from '../firebase';
import { RoomClosedError, RoomNotFoundError, firebaseClient } from '../services/firebaseClient';
import { GmailAuthRequiredError, sendVisitorDigestViaGmail } from '../services/gmailService';
import {
  LocalArcadeRoom,
  LocalSpeakingRoom,
  nearbySync,
} from '../services/nearbySync';
import { PersistedSessionMode, offlineStore } from '../services/offlineStore';
import { loadFullDictionary } from '../data/dictionary';
import {
  BadgeEngine,
  DEFAULT_BATTLE_TEAMS,
  REMOVED_DEFAULT_CLUB_IDS,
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
import { computeCurriculumSessionXp } from '../utils/activityRewards';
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
import { CloudSyncSnapshot, resolveRoomCloudSyncStatus } from '../utils/syncStatus';
import { idbStorage } from '../services/idbStorage';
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
  isNetworkDisconnectError,
  isNewerOrEqualSnapshot,
  markRoomClosed,
  resolveEffectiveUid,
  shouldAcceptRoomSnapshot,
  shouldBumpRoomListenerEpoch,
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

import { computeSrsReview } from '../utils/srsFlashcards';
import {
  AccountRole,
  canAccessDocs,
  inferLegacyAccountRole,
  isAccountRole,
  readStoredAccountRole,
  writeStoredAccountRole,
} from '../utils/accountRole';
import {
  subscribeChamberPendingRequests,
  subscribeMyMemberships,
} from '../services/tutorChamberService';
import type { TutorEnrollment, TutorMembershipPointer } from '../types/tutor';
import {
  AppContextValue,
  PendingJoinRequestItem,
  readInitialRoute,
  readPendingRoute,
  writePendingRoute,
  writeStoredGuestWrittenName,
  readStoredGuestWrittenName,
} from './appContextTypes';
import { useAppFeedback } from './useAppFeedback';
import { useCloudConnectionState } from './useCloudConnectionState';

export { resolveInitialRouteFromSearch };
export type { AppContextValue };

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

  const {
    browserOnline,
    setBrowserOnline,
    firestoreConnected,
    setFirestoreConnected,
    cloudMetadata,
    activeSyncOps,
    storageDiagnostics,
    setStorageDiagnostics,
    pendingSyncCount,
    setPendingSyncCount,
    reportCloudMetadata,
    recheckCloudConnection,
    trackCloudSync,
    refreshStorageDiagnostics,
  } = useCloudConnectionState();
  const flushingQueueRef = useRef<boolean>(false);

  const [authReady, setAuthReady] = useState<boolean>(false);
  const [user, setUser] = useState<User | null>(null);
  const [isOfflineMode, setIsOfflineMode] = useState<boolean>(true);

  const [accountRole, setAccountRoleState] = useState<AccountRole | null>(() => readStoredAccountRole());
  const [roleReady, setRoleReady] = useState<boolean>(false);
  const [rolePickerOpen, setRolePickerOpen] = useState<boolean>(false);
  const [tutorMemberships, setTutorMemberships] = useState<TutorMembershipPointer[]>([]);
  const [membershipsLoadedForUid, setMembershipsLoadedForUid] = useState<string | null>(null);
  const [pendingByChamber, setPendingByChamber] = useState<Record<string, TutorEnrollment[]>>({});
  const [chamberSyncEpoch, setChamberSyncEpoch] = useState<number>(0);
  const seenPendingKeysRef = useRef<Set<string>>(new Set());
  const initializedPendingChambersRef = useRef<Set<string>>(new Set());
  const autoMigratingRoleUidRef = useRef<string | null>(null);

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
  const prevPlayersByRoomRef = useRef<Record<string, RoomPlayer[]>>({});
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

  const [recentStickers, setRecentStickers] = useState<string[]>(() => offlineStore.getRecentStickers());

  const {
    toasts,
    toast,
    confettiVersion,
    confettiPreset,
    triggerConfetti,
    hostAlerts,
    setHostAlerts,
    dismissHostAlert,
    pushHostDepartures,
    clearSeenDepartures,
  } = useAppFeedback(sfxRef);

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



  // Preload 18.6K TSV dictionary and short WAV SFX audio files in background
  useEffect(() => {
    void loadFullDictionary();
    void soundManager.preloadAll();
  }, []);



  const accountRoleRef = useRef<AccountRole | null>(accountRole);
  accountRoleRef.current = accountRole;
  const roleReadyRef = useRef<boolean>(roleReady);
  roleReadyRef.current = roleReady;
  const isArabicRef = useRef<boolean>(isArabic);
  isArabicRef.current = isArabic;

  const navigate = useCallback(
    (next: AppRoute) => {
      if (
        next === 'docs' &&
        roleReadyRef.current &&
        !canAccessDocs(accountRoleRef.current, !isOfflineModeRef.current && Boolean(userUidRef.current))
      ) {
        toastRef.current(
          isArabicRef.current
            ? 'قسم التوثيق مخصص لحسابات المعلمين فقط.'
            : 'Docs are restricted to Tutor accounts only.',
          'info'
        );
        return;
      }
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
        } else if (next === 'docs') {
          url.pathname = '/docs';
          url.searchParams.delete('view');
        } else {
          const normalizedPath = url.pathname.replace(/\/+$/, '');
          if (isHiddenOwnerPath(url.pathname, '') || normalizedPath.endsWith('/docs')) {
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
      } else if (parsed.route === 'docs') {
        explicitViewParamRef.current = 'docs';
        setRoute('docs');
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

          void firebaseClient.ensureUserProfile(authUser.displayName || 'Lingo Member').catch(() => {});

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
            const filtered = cloudTeams.filter(
              (t) => !hiddenSet.has(t.id) && !REMOVED_DEFAULT_CLUB_IDS.has(t.id) && t.channelKind !== 'TEACHER_HUB'
            );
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
  }, [navigate, reportCloudMetadata, setFirestoreConnected, toast]);

  // Live discovery of open Club Cloud Quiz, Arcade & Speaking rooms — gated by active route to minimize idle Firestore reads
  useEffect(() => {
    if (!browserOnline || !firestoreConnected || !isFirestoreAvailable()) {
      setCloudQuizRooms([]);
      setCloudArcadeRooms([]);
      setCloudSpeakingRooms([]);
      return;
    }
    const wantQuiz = route === 'home' || route === 'quiz';
    const wantArcade = route === 'arcade';
    const wantSpeaking = route === 'home' || route === 'speaking';

    const unsubs: Array<() => void> = [];
    if (wantQuiz) {
      unsubs.push(
        firebaseClient.observeCloudQuizRooms(
          (list) => setCloudQuizRooms(list),
          () => setCloudQuizRooms([])
        )
      );
    }
    if (wantArcade) {
      unsubs.push(
        firebaseClient.observeCloudArcadeRooms(
          (list) => setCloudArcadeRooms(list),
          () => setCloudArcadeRooms([])
        )
      );
    }
    if (wantSpeaking) {
      unsubs.push(
        firebaseClient.observeCloudSpeakingRooms(
          (list) => setCloudSpeakingRooms(list),
          () => setCloudSpeakingRooms([])
        )
      );
    }
    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [browserOnline, firestoreConnected, route, user?.uid]);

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
      if (
        currentLocalArcade &&
        hostArcadeModeRef.current !== 'CLOUD' &&
        !snap.hostArcadeRooms[currentLocalArcade.roomCode]
      ) {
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
        if (!prev || hostArcadeModeRef.current === 'CLOUD') return prev;
        const nextRoom = snap.hostArcadeRooms[prev.roomCode];
        if (!nextRoom) {
          toast(`Host closed Arcade room ${prev.roomCode}.`, 'info');
          delete prevArcadePlayersRef.current[prev.roomCode];
          return null;
        }
        if (!isNewerOrEqualSnapshot(prev.updatedAtMs, nextRoom.updatedAtMs)) {
          return prev;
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
        if (!isNewerOrEqualSnapshot(prev.room?.updatedAtMs, localRoom.updatedAtMs)) {
          return prev;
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
        if (!isNewerOrEqualSnapshot(prev.updatedAtMs, nextLocal.updatedAtMs)) {
          return prev;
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
        }
      }
      syncLocalRooms();
    });
    syncLocalRoomsRef.current = syncLocalRooms;

    return unsub;
  }, [currentUid, pushHostDepartures, setRoomBookmark, toast]);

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
        setHostArcadeRoom((prev) => {
          if (prev && prev.roomCode === nextRoom.roomCode && !isNewerOrEqualSnapshot(prev.updatedAtMs, nextRoom.updatedAtMs)) {
            return prev;
          }
          return {
            ...nextRoom,
            locked: typeof nextRoom.locked === 'boolean' ? nextRoom.locked : Boolean(prev?.locked),
            messages: prev?.messages || [],
          };
        });
      },
      (err) => {
        if (isNetworkDisconnectError(err)) {
          setFirestoreConnected(false);
        } else {
          void recheckCloudConnection(true);
        }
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
  }, [cloudArcadeCode, arcadeRoomListenerEpoch, recheckCloudConnection, setFirestoreConnected]);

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
        setRoomSession((prev) => {
          if (!prev || prev.roomCode !== cloudRoomCode) return prev;
          if (prev.room && !isNewerOrEqualSnapshot(prev.room.updatedAtMs, room.updatedAtMs)) {
            return prev;
          }
          return {
            ...prev,
            room: {
              ...room,
              locked: typeof room.locked === 'boolean' ? room.locked : Boolean(prev.room?.locked),
            },
          };
        });
      },
      (err) => {
        if (isNetworkDisconnectError(err)) {
          setFirestoreConnected(false);
        } else {
          void recheckCloudConnection(true);
        }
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
      (err) => {
        if (isNetworkDisconnectError(err)) {
          setFirestoreConnected(false);
        }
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
      (err) => {
        if (isNetworkDisconnectError(err)) {
          setFirestoreConnected(false);
        }
      }
    );

    return () => {
      unsubRoom();
      unsubMsgs();
      unsubPlayers();
    };
  }, [cloudRoomCode, quizRoomListenerEpoch, recheckCloudConnection, setFirestoreConnected]);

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
        setSpeakingRoom((prev) => {
          if (prev && prev.roomCode === nextRoom.roomCode && !isNewerOrEqualSnapshot(prev.updatedAtMs, nextRoom.updatedAtMs)) {
            return prev;
          }
          return { ...nextRoom, locked: control.locked };
        });
      },
      (err) => {
        if (isNetworkDisconnectError(err)) {
          setFirestoreConnected(false);
        } else {
          void recheckCloudConnection(true);
        }
      },
      (meta) => reportCloudMetadataRef.current(meta)
    );
  }, [cloudSpeakingCode, speakingRoomListenerEpoch, recheckCloudConnection, setFirestoreConnected]);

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
    [isOfflineMode, setPendingSyncCount, setStorageDiagnostics, user?.uid]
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
      if (outcome.droppedCount > 0) {
        toast(
          isArabic
            ? `تعذّرت مزامنة ${outcome.droppedCount} تحديث بعد عدة محاولات.`
            : `${outcome.droppedCount} queued update${outcome.droppedCount === 1 ? '' : 's'} could not sync.`,
          'error'
        );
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
    isArabic,
    isOfflineMode,
    refreshStorageDiagnostics,
    setPendingSyncCount,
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

  // Flush queued mutations when returning to foreground on mobile
  useEffect(() => {
    if (typeof document === 'undefined' || isOfflineMode || !user?.uid || pendingSyncCount <= 0) {
      return;
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible' && browserOnline && firestoreConnected) {
        void flushPendingSyncQueue();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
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
  }, [browserOnline, enqueueCloudMutation, firestoreConnected, isOfflineMode, setFirestoreConnected, sfx, toast]);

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
    [browserOnline, enqueueCloudMutation, firestoreConnected, isOfflineMode, setFirestoreConnected, sfx]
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
    [currentUid, setHostAlerts, setRoomBookmark]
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
      setHostAlerts,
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
      clearSeenDepartures();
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
      clearSeenDepartures,
      isArabic,
      isOfflineMode,
      navigate,
      setHostAlerts,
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
      setFirestoreConnected,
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
    [browserOnline, enqueueCloudMutation, firestoreConnected, isArabic, isOfflineMode, setFirestoreConnected, toast]
  );

  const setAccountRole = useCallback(
    async (role: AccountRole, options?: { silent?: boolean }) => {
      setAccountRoleState(role);
      setRoleReady(true);
      setRolePickerOpen(false);
      const uid = userUidRef.current || undefined;
      writeStoredAccountRole(role, uid);
      if (!uid) {
        writeStoredAccountRole(role);
      }
      const next = { ...profileRef.current, accountRole: role };
      profileRef.current = next;
      offlineStore.saveProfile(next);
      setProfile(next);

      if (!isOfflineModeRef.current && userUidRef.current) {
        try {
          await firebaseClient.updateAccountRole(role);
        } catch (err) {
          if (!isTransientNetworkOrOfflineError(err)) {
            toastRef.current(
              isArabicRef.current
                ? 'تعذّر حفظ نوع الحساب سحابياً الآن.'
                : 'Could not save account role to cloud right now.',
              'error'
            );
          }
        }
      }

      if (role !== 'TUTOR' && route === 'docs') {
        setRoute('home');
        if (typeof window !== 'undefined') {
          const url = new URL(window.location.href);
          if (url.pathname.replace(/\/+$/, '').endsWith('/docs')) {
            url.pathname = '/';
          }
          url.searchParams.set('view', 'home');
          window.history.replaceState({}, '', url.toString());
        }
      }

      if (!options?.silent) {
        const label =
          role === 'TUTOR'
            ? isArabicRef.current ? 'معلم' : 'Tutor'
            : role === 'HOBBYIST'
              ? isArabicRef.current ? 'هاوٍ للتعلم' : 'Hobbyist'
              : isArabicRef.current ? 'طالب' : 'Student';
        toastRef.current(
          isArabicRef.current ? `تم ضبط الحساب كـ ${label}` : `Account mode set to ${label}`,
          'badge'
        );
      }
    },
    [route]
  );

  // Live subscription to the signed-in user's Tutor Chamber memberships (drives role migration + global join-request watcher)
  useEffect(() => {
    const uid = !isOfflineMode && user?.uid ? user.uid : null;
    if (!uid || !browserOnline || !firestoreConnected || !isFirestoreAvailable()) {
      setTutorMemberships([]);
      setPendingByChamber({});
      seenPendingKeysRef.current.clear();
      initializedPendingChambersRef.current.clear();
      if (!uid) {
        setMembershipsLoadedForUid(null);
      }
      return;
    }

    const unsub = subscribeMyMemberships(
      uid,
      (rows) => {
        setTutorMemberships(rows);
        setMembershipsLoadedForUid(uid);
      },
      () => {
        setMembershipsLoadedForUid(uid);
      }
    );
    return () => unsub();
  }, [browserOnline, chamberSyncEpoch, firestoreConnected, isOfflineMode, user?.uid]);

  // Automatic legacy role migration for existing accounts + onboarding role picker for brand-new accounts
  useEffect(() => {
    if (!authReady) return;
    if (!user || isOfflineMode) {
      const fallback = readStoredAccountRole() || 'HOBBYIST';
      setAccountRoleState(fallback);
      setRoleReady(true);
      setRolePickerOpen(false);
      autoMigratingRoleUidRef.current = null;
      return;
    }

    const uid = user.uid;
    const storedForUid = readStoredAccountRole(uid);
    const profRole = profile.userId === uid ? profile.accountRole : undefined;

    if (isAccountRole(profRole)) {
      setAccountRoleState(profRole);
      writeStoredAccountRole(profRole, uid);
      setRoleReady(true);
      setRolePickerOpen(false);
      autoMigratingRoleUidRef.current = null;
      return;
    }

    if (profile.userId !== uid) {
      if (storedForUid) {
        setAccountRoleState(storedForUid);
      }
      setRoleReady(false);
      return;
    }

    // Profile loaded without accountRole yet -> wait for memberships to auto-assign existing chamber creators/students
    if (membershipsLoadedForUid !== uid && browserOnline && firestoreConnected && isFirestoreAvailable()) {
      return;
    }

    const inferred = inferLegacyAccountRole(tutorMemberships);
    if (inferred) {
      if (autoMigratingRoleUidRef.current !== uid) {
        autoMigratingRoleUidRef.current = uid;
        void setAccountRole(inferred, { silent: true });
      }
      return;
    }

    if (storedForUid) {
      if (autoMigratingRoleUidRef.current !== uid) {
        autoMigratingRoleUidRef.current = uid;
        void setAccountRole(storedForUid, { silent: true });
      }
      return;
    }

    setRoleReady(true);
    setRolePickerOpen(true);
  }, [
    authReady,
    browserOnline,
    firestoreConnected,
    isOfflineMode,
    membershipsLoadedForUid,
    profile.accountRole,
    profile.userId,
    setAccountRole,
    tutorMemberships,
    user,
  ]);

  const teachingMemberships = useMemo<TutorMembershipPointer[]>(
    () =>
      tutorMemberships.filter(
        (m) =>
          (m.role === 'TUTOR' || m.role === 'CO_HOST') &&
          (m.status === 'APPROVED' || !m.status)
      ),
    [tutorMemberships]
  );

  // Global real-time watcher for PENDING student join requests across ALL chambers managed by this tutor
  useEffect(() => {
    const uid = !isOfflineMode && user?.uid ? user.uid : null;
    if (!uid || !browserOnline || !firestoreConnected || !isFirestoreAvailable() || teachingMemberships.length === 0) {
      setPendingByChamber({});
      return;
    }

    const activeIds = new Set(teachingMemberships.map((m) => m.chamberId));
    setPendingByChamber((prev) => {
      const next: Record<string, TutorEnrollment[]> = {};
      for (const [cid, rows] of Object.entries(prev)) {
        if (activeIds.has(cid)) next[cid] = rows;
      }
      return next;
    });

    const unsubs = teachingMemberships.map((m) =>
      subscribeChamberPendingRequests(
        m.chamberId,
        (rows) => {
          const isInitial = !initializedPendingChambersRef.current.has(m.chamberId);
          initializedPendingChambersRef.current.add(m.chamberId);
          const nextKeys = new Set<string>();
          rows.forEach((r) => {
            const key = `${m.chamberId}:${r.memberUid}`;
            nextKeys.add(key);
            if (!isInitial && !seenPendingKeysRef.current.has(key)) {
              const name = r.displayName || (isArabicRef.current ? 'طالب' : 'A student');
              toastRef.current(
                isArabicRef.current
                  ? `طلب انضمام جديد من ${name} في «${m.title}»`
                  : `New join request from ${name} in "${m.title}"`,
                'info'
              );
              sfxRef.current.playSuccess();
            }
            seenPendingKeysRef.current.add(key);
          });
          // Prune resolved keys for this chamber so re-requests alert again
          for (const existing of Array.from(seenPendingKeysRef.current)) {
            if (existing.startsWith(`${m.chamberId}:`) && !nextKeys.has(existing)) {
              seenPendingKeysRef.current.delete(existing);
            }
          }
          setPendingByChamber((prev) => ({ ...prev, [m.chamberId]: rows }));
        },
        () => {
          // Ignore transient listener disconnects; resumeSync bumps chamberSyncEpoch
        }
      )
    );

    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [browserOnline, chamberSyncEpoch, firestoreConnected, isOfflineMode, teachingMemberships, user?.uid]);

  const pendingJoinRequests = useMemo<PendingJoinRequestItem[]>(() => {
    const titleById = new Map(teachingMemberships.map((m) => [m.chamberId, m.title]));
    const items: PendingJoinRequestItem[] = [];
    for (const [chamberId, rows] of Object.entries(pendingByChamber)) {
      const chamberTitle = titleById.get(chamberId) || 'Classroom';
      for (const enrollment of rows) {
        if (enrollment.status === 'PENDING') {
          items.push({ chamberId, chamberTitle, enrollment });
        }
      }
    }
    return items.sort((a, b) => (b.enrollment.joinedAtMs || 0) - (a.enrollment.joinedAtMs || 0));
  }, [pendingByChamber, teachingMemberships]);

  const pendingJoinCount = pendingJoinRequests.length;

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
  }, [browserOnline, enqueueCloudMutation, firestoreConnected, isOfflineMode, reduceEffects, setFirestoreConnected, toast]);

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
    [browserOnline, enqueueCloudMutation, firestoreConnected, isOfflineMode, setFirestoreConnected]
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
    [browserOnline, enqueueCloudMutation, firestoreConnected, isOfflineMode, setFirestoreConnected]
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

      const prevLevel = Math.floor(Math.max(0, Number(p.xp || 0)) / 500) + 1;
      const nextLevel = Math.floor(Math.max(0, Number(p.xp || 0) + xpDelta) / 500) + 1;
      const leveledUp = nextLevel > prevLevel;

      if (leveledUp) {
        triggerConfetti('LEVEL_UP');
        toast(`🎉 Level Up! You reached Level ${nextLevel}!`, 'badge');
      } else if (unlocked.length > 0) {
        triggerConfetti('MILESTONE');
      }
      if (unlocked.length > 0) {
        unlocked.forEach((b) => toast(`Badge Unlocked: ${b.icon} ${b.title}!`, 'badge'));
      }
    },
    [
      browserOnline,
      currentUid,
      enqueueCloudMutation,
      firestoreConnected,
      isOfflineMode,
      setFirestoreConnected,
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
    [browserOnline, enqueueCloudMutation, firestoreConnected, isOfflineMode, setFirestoreConnected, sfx]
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
    [browserOnline, enqueueCloudMutation, firestoreConnected, isOfflineMode, setFirestoreConnected, sfx]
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
      const sessionXp = computeCurriculumSessionXp(newlyCompleted);
      await awardActivity({
        activityType: ActivityType.WEEKLY_SESSION,
        title: `Week ${weekNumber} · Session ${sessionNumber}`,
        cefrLevel: profile.learningLevel,
        score: newlyCompleted ? 100 : 40,
        xpDelta: sessionXp,
        wordsPracticed: wordIds.length,
        sessionsCompletedDelta: newlyCompleted ? 1 : 0,
      });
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
      setFirestoreConnected,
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
    [browserOnline, enqueueCloudMutation, firestoreConnected, isOfflineMode, setFirestoreConnected, weeklyProgress]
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
      setFirestoreConnected,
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
      sfx.playSuccess();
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
    [browserOnline, currentUid, prepareEnterRoomSession, setBrowserOnline, setRoomBookmark, syncSignedOutPlayerName, trackCloudSync]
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

      const nowMs = Date.now();
      const shouldBumpEpoch = shouldBumpRoomListenerEpoch({
        trigger,
        focusLostAtMs: resumeSyncStateRef.current.focusLostAtMs,
        lastCompletedAtMs: resumeSyncStateRef.current.lastCompletedAtMs,
        nowMs,
      });
      resumeSyncStateRef.current.inFlight = true;

      // Always reconcile Local rooms immediately (background tabs miss BroadcastChannel/storage events)
      try {
        syncLocalRoomsRef.current();
      } catch {
        // Ignore local snapshot error
      }

      try {
        const tasks: Promise<unknown>[] = [recheckCloudConnection(true)];
        if (shouldBumpEpoch && !isOfflineModeRef.current && userUidRef.current) {
          setChamberSyncEpoch((n) => n + 1);
        }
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
          if (shouldBumpEpoch) {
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
        }

        if (
          hostArcadeModeRef.current === 'CLOUD' &&
          activeArcade?.roomCode &&
          (activeArcade.hostUid !== actorUid || !isOfflineModeRef.current) &&
          !closedRoomCodesRef.current.has(activeArcade.roomCode)
        ) {
          const code = activeArcade.roomCode;
          if (shouldBumpEpoch) {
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
                setHostArcadeRoom((prev) => {
                  if (!prev || prev.roomCode !== code) return prev;
                  return {
                    ...res.room,
                    locked:
                      typeof res.room.locked === 'boolean'
                        ? res.room.locked
                        : Boolean(prev.locked),
                    messages: res.room.messages?.length ? res.room.messages : prev.messages || [],
                  };
                });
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
        }

        if (
          speakingRoomModeRef.current === 'CLOUD' &&
          activeSpeaking?.roomCode &&
          (activeSpeaking.hostUid !== actorUid || !isOfflineModeRef.current) &&
          !closedRoomCodesRef.current.has(activeSpeaking.roomCode)
        ) {
          const code = activeSpeaking.roomCode;
          if (shouldBumpEpoch) {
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
  }, [flushPendingSyncQueue, recheckCloudConnection, setBrowserOnline]);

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
  }, [currentUid, roomSession, setHostAlerts, setRoomBookmark]);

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
      accountRole,
      roleReady,
      rolePickerOpen,
      setRolePickerOpen,
      setAccountRole,
      teachingMemberships,
      pendingJoinRequests,
      pendingJoinCount,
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
      roomSession,
      prepareEnterRoomSession,
      registerActiveSpeakingExit,
      hostAlerts,
      dismissHostAlert,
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
      pendingSyncCount,
      pendingJoinCount,
      pendingJoinRequests,
      prepareEnterRoomSession,
      profile,
      accountRole,
      roleReady,
      rolePickerOpen,
      setAccountRole,
      teachingMemberships,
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
      resolveMistake,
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
