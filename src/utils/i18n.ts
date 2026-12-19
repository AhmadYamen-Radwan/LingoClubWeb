import { AppRoute } from '../types';

export type AppLanguage = 'en' | 'ar';
export type TextDirection = 'ltr' | 'rtl';

export const LANGUAGE_STORAGE_KEY = 'lingoclub_v1_lang';

export function normalizeStoredLanguage(raw: string | null | undefined): AppLanguage | null {
  if (typeof raw !== 'string') return null;
  const normalized = raw.trim().toLowerCase();
  if (normalized === 'en' || normalized === 'ar') return normalized;
  return null;
}

export function normalizeSystemLanguageTag(tag: string | null | undefined): AppLanguage | null {
  if (typeof tag !== 'string') return null;
  const cleaned = tag.trim().toLowerCase();
  if (!cleaned) return null;
  const primary = cleaned.split(/[-_]/)[0];
  if (primary === 'ar') return 'ar';
  if (primary === 'en') return 'en';
  return null;
}

export function detectSystemLanguage(
  navigatorLanguages?: readonly string[] | null,
  navigatorLanguage?: string | null
): AppLanguage {
  if (Array.isArray(navigatorLanguages)) {
    for (const tag of navigatorLanguages) {
      const matched = normalizeSystemLanguageTag(tag);
      if (matched) return matched;
    }
  }
  const singleMatch = normalizeSystemLanguageTag(navigatorLanguage);
  if (singleMatch) return singleMatch;
  return 'en';
}

export function resolveLanguagePreference(
  storedRaw: string | null | undefined,
  navigatorLanguages?: readonly string[] | null,
  navigatorLanguage?: string | null
): AppLanguage {
  const manual = normalizeStoredLanguage(storedRaw);
  if (manual) return manual;
  return detectSystemLanguage(navigatorLanguages, navigatorLanguage);
}

export function getNextLanguage(current: AppLanguage): AppLanguage {
  return current === 'ar' ? 'en' : 'ar';
}

export function getLanguageDirection(lang: AppLanguage): TextDirection {
  return lang === 'ar' ? 'rtl' : 'ltr';
}

export interface StudioTileStrings {
  title: string;
  subtitle: string;
}

export interface UiStrings {
  theme: {
    lightShort: string;
    darkShort: string;
    lightPill: string;
    darkPill: string;
    darkEnabledAnnouncement: string;
    lightEnabledAnnouncement: string;
    buildAriaLabel: (current: 'light' | 'dark', target: 'light' | 'dark', manual: boolean) => string;
    buildTooltip: (target: 'light' | 'dark') => string;
  };
  language: {
    shortToggleLabel: string;
    englishName: string;
    arabicName: string;
    pillEnglishActive: string;
    pillArabicActive: string;
    introPrompt: string;
    autoSystemLabel: string;
    manualResetLabel: string;
    systemToast: (lang: AppLanguage) => string;
    buildAriaLabel: (current: AppLanguage, manual: boolean) => string;
    buildTooltip: (current: AppLanguage) => string;
  };
  auth: {
    studioName: string;
    utilitySubtitle: string;
    heroEyebrow: string;
    heroTitle: string;
    heroSubtitle: string;
    welcomeBack: (name: string) => string;
    signedInViaGoogle: (email: string) => string;
    continueToStudio: string;
    restoringSession: string;
    cloudTitle: string;
    cloudDesc: string;
    continueWithGoogle: string;
    openingGoogle: string;
    popupBlockedPreview: string;
    popupBlockedBrowser: string;
    openInNewTab: string;
    fullPageSignIn: string;
    retryPopup: string;
    signInWithoutPopup: string;
    offlineClubTitle: string;
    offlineClubDesc: string;
    displayNameLabel: string;
    displayNamePlaceholder: string;
    cefrLabel: string;
    enterStudioBtn: string;
    defaultOfflineName: string;
    cloudAccountFallback: string;
    popupErrorFallback: string;
    redirectErrorFallback: string;
    sfxMuted: string;
    sfxOn: string;
    sfxMuteAria: string;
    sfxEnableAria: string;
    cefrLabels: Record<'A1' | 'A2' | 'B1' | 'B2', string>;
    offlineReadyLine: string;
    entryBadgeLine: string;
    orDivider: string;
    showcaseCards: Array<{
      id: 'quiz' | 'arcade' | 'stories';
      image: string;
      tag: string;
      title: string;
      desc: string;
    }>;
  };
  nav: {
    railAria: string;
    mobileAria: string;
    homeAria: string;
    backToHomeAria: string;
    backHomeBtn: string;
    backArrow: string;
    cefrSelectAria: string;
    teamBuzzerAria: string;
    teamBuzzerTitle: string;
    teamBuzzerPrompt: string;
    hostAlertHeader: (roomCode: string) => string;
    hostAlertDismissAria: (msg: string) => string;
    sfxMuted: string;
    sfxOn: string;
    sfxMuteAria: string;
    sfxEnableAria: string;
    sfxMuteTitle: string;
    sfxEnableTitle: string;
    offlineExplorerStatus: string;
    cloudSyncedStatus: string;
    xpSuffix: string;
    railLabels: Record<'home' | 'quiz' | 'arcade' | 'curriculum' | 'leaderboard' | 'chat' | 'profile', string>;
    mobileLabels: Record<'home' | 'quiz' | 'arcade' | 'chat' | 'profile', string>;
    routeTitles: Record<AppRoute, string>;
  };
  sync: {
    onlineLabel: string;
    syncingLabel: string;
    offlineLabel: string;
    popoverTitle: string;
    roomStatusHeading: string;
    cloudHealthHeading: string;
    networkOnline: string;
    networkOffline: string;
    firestoreReachable: string;
    firestoreUnreachable: string;
    accountSignedIn: string;
    accountGuest: string;
    noActiveRoom: string;
    activeRoomSummary: (kindLabel: string, pin: string, modeLabel: string) => string;
    roomKindLabels: Record<'QUIZ' | 'ARCADE' | 'SPEAKING', string>;
    roomModeLocal: string;
    roomModeCloud: string;
    bridgedBadge: (pin: string) => string;
    lastSyncedLabel: (relTime: string) => string;
    activeSyncOpsBadge: (count: number) => string;
    reasonDescriptions: Record<
      | 'BROWSER_OFFLINE'
      | 'ACTIVE_WRITE'
      | 'PENDING_WRITES'
      | 'LOCAL_ROOM_ONLY'
      | 'LOCAL_BRIDGED_CLOUD'
      | 'CLOUD_ROOM_LIVE'
      | 'CLOUD_DISCONNECTED'
      | 'AUTH_INITIALIZING'
      | 'ACCOUNT_OFFLINE'
      | 'CLOUD_READY',
      string
    >;
    connectQuizToCloudBtn: string;
    connectArcadeToCloudBtn: string;
    openSpeakingBridgeHint: string;
    signInForCloudBtn: string;
    recheckConnectionBtn: string;
    bridgeFailedFallback: string;
    signInRequiredFallback: string;
    closeBtnAria: string;
    buildPillAria: (statusLabel: string) => string;
    offlineCacheHeading: string;
    idbReadyLabel: string;
    idbUnavailableLabel: string;
    swReadyLabel: string;
    swWarmingLabel: string;
    pendingQueueBadge: (count: number) => string;
    syncQueueNowBtn: string;
    queueFlushedToast: (count: number) => string;
    offlineQueuedToast: string;
  };
  pwa: {
    installBtn: string;
    installAria: string;
    iosTitle: string;
    iosSubtitle: string;
    iosSteps: string[];
    gotItBtn: string;
    offlineReadyBadge: string;
  };
  home: {
    streakBadge: (days: number) => string;
    greeting: (name: string) => string;
    heroSubtitle: string;
    startQuizCta: string;
    openArcadeCta: string;
    cloudRoomBadge: string;
    localRoomBadge: string;
    rejoinPrefix: (title: string) => string;
    rejoinRoomBtn: string;
    dismissBookmarkAria: string;
    liveQuizBannerTitle: (code: string, title: string) => string;
    liveQuizBannerSub: (status: string, count: number) => string;
    returnToRoomBtn: string;
    hostArcadeBannerTitle: (code: string, title: string) => string;
    hostArcadeBannerSub: (status: string, count: number) => string;
    returnToArcadeBtn: string;
    todaysXpGoal: string;
    wordsCount: (count: number) => string;
    badgesCount: (count: number) => string;
    xpSummaryLine: (xp: string, quizzes: number, quests: number) => string;
    profileBtn: string;
    ranksBtn: string;
    mistakesBtn: (count: number) => string;
    joinPinTitle: string;
    buzzerBtn: string;
    pinInputLabel: string;
    pinPlaceholder: string;
    joinBtn: string;
    joinPinHint: string;
    invalidPinToast: string;
    pinNotFoundToast: string;
    buzzerQuickTitle: string;
    buzzerQuickPrompt: string;
    todaysQuestsHeading: string;
    questsDoneBadge: (done: number, total: number) => string;
    questDoneBadge: string;
    questPlayAgainBtn: string;
    questGoBtn: string;
    questsCopy: Record<'quest_daily_xp' | 'quest_speaking_turn' | 'quest_brain_mix', { title: string; description: string }>;
    exploreStudiosHeading: string;
    modesCountLabel: string;
    modeTiles: Record<
      | 'quiz'
      | 'arcade'
      | 'guessing'
      | 'puzzles'
      | 'roleplay'
      | 'speaking'
      | 'curriculum'
      | 'cards'
      | 'audiobooks'
      | 'dictionary'
      | 'chat'
      | 'leaderboard',
      StudioTileStrings
    >;
    mistakesModalTitle: (count: number) => string;
    mistakesModalAria: string;
    clearAllBtn: string;
    closeMistakesAria: string;
    mistakesEmptyText: string;
    markReviewedBtn: string;
    pickedLabel: (answer: string) => string;
    speakAnswerAria: (answer: string) => string;
  };
  profile: {
    pageTitle: string;
    offlineModeSubtitle: string;
    cloudAccountSubtitle: (identity: string) => string;
    backHomeBtn: string;
    streakBadge: (days: number) => string;
    rankLabel: (level: number, title: string) => string;
    rankTitles: Record<number, string>;
    xpToNextRank: (current: string, next: string) => string;
    maxRankAchieved: (current: string) => string;
    displayNameLabel: string;
    displayNamePlaceholder: string;
    saveBtn: string;
    settingsLabel: string;
    themeResetAuto: string;
    themeResetManual: string;
    themeAutoAriaManual: string;
    themeAutoAriaActive: string;
    themeAutoToast: (mode: 'light' | 'dark') => string;
    sfxMutedChip: string;
    sfxActiveChip: string;
    reduceEffectsOn: string;
    reduceEffectsOff: string;
    hapticsOn: string;
    hapticsOff: string;
    hapticsOnAria: string;
    hapticsOffAria: string;
    connectGoogleSync: string;
    openingGoogle: string;
    signOutBtn: string;
    googleErrorFallback: string;
    googleRedirectFallback: string;
    langTip: string;
    shortcutTip: string;
    activeCefrLabel: string;
    statsAria: string;
    statTotalXp: string;
    statWeeklyWords: string;
    statQuizzesPlayed: string;
    statBestQuizScore: string;
    statPronunciationStreak: string;
    statSessionsCompleted: string;
    badgesHeading: (earned: number, total: number) => string;
    badgesSubtitle: string;
    badgeUnlocked: string;
    badgeLocked: string;
    badgeCopy: Record<string, { title: string; criteria: string }>;
    activityHeading: string;
    activityCount: (count: number) => string;
    activityEmpty: string;
    ptsUnit: string;
    activityLabels: Record<string, string>;
  };
  progress: {
    cardAria: string;
    title: string;
    subtitle: (sessions: number, level: string, xpToNext: number) => string;
    tabAria: string;
    tabHistory: string;
    tabMilestones: string;
    kpiAvgAccuracy: string;
    kpiPeakScore: string;
    kpiWordsPracticed: string;
    kpiClubXp: string;
    emptyTitle: string;
    emptyDesc: string;
    playQuizBtn: string;
    readStoryBtn: string;
    tooltipScore: (score: string) => string;
    tooltipAccWords: (acc: number, words: number) => string;
    tooltipMastery: (pct: number, metric: string) => string;
    cefrLadderTitle: string;
    cefrLadderLegend: string;
    statusCompleted: string;
    statusActive: string;
    statusLocked: (xp: number) => string;
    skillNames: Record<string, { skill: string; shortLabel: string; unit: string }>;
  };
  teams: {
    ariaLabel: string;
    heading: string;
    liveMatchesSub: (count: number) => string;
    idleSub: string;
    buzzerBtn: string;
    buzzerTitle: string;
    buzzerPrompt: string;
    hostMatchBtn: string;
    emptyPrompt: string;
    yourTeamTag: string;
    ptsUnit: string;
    defaultTeamNames: Record<string, string>;
  };
  views: {
    leaderboardTitle: string;
    leaderboardSubtitle: string;
    individualChampions: string;
    allModes: string;
    modeLabels: Record<string, string>;
    noScoresForFilter: string;
    accShort: (pct: number) => string;
    youTag: string;
    dictionaryTitle: string;
    dictionarySubtitle: (count: string) => string;
    dictionaryPlaceholder: string;
    dictionaryAria: string;
    showingWords: (visible: number, total: string) => string;
    loadMoreWords: (remaining: number) => string;
    curriculumTitle: string;
    curriculumSubtitle: string;
    audiobooksTitle: string;
    audiobooksSubtitle: (books: number, chapters: number) => string;
    cardsTitle: string;
    cardsSubtitle: string;
    puzzlesTitle: string;
    puzzlesSubtitle: string;
    shufflePuzzlesBtn: string;
    guessingTitle: string;
    guessingSubtitle: string;
    roleplayTitle: string;
    roleplaySubtitle: string;
    speakingTitle: string;
    speakingSubtitle: string;
    quizEyebrow: string;
    quizHeroTitle: string;
    quizHeroSubtitle: string;
    quizJoinByPinTitle: string;
    quizRoomPinLabel: string;
    quizNicknameLabel: string;
    quizJoinRoomBtn: string;
    quizCreateSlidesBtn: string;
    quizImportCsvBtn: string;
    arcadeTitle: string;
    arcadeSubtitle: (gamesCount: number) => string;
    arcadeTeamBuzzerBtn: string;
    chatChannelsTitle: (count: number) => string;
    chatAddClubBtn: string;
    chatSendBtn: string;
    cancelBtn: string;
    allChip: string;
    allWithCount: (count: number) => string;
  };
}

const EN_STRINGS: UiStrings = {
  theme: {
    lightShort: 'Light',
    darkShort: 'Dark',
    lightPill: 'Light Mode: ON',
    darkPill: 'Dark Mode: ON',
    darkEnabledAnnouncement: 'Dark mode enabled.',
    lightEnabledAnnouncement: 'Light mode enabled.',
    buildAriaLabel: (current, target, manual) => {
      const source = manual ? 'saved preference' : 'following system';
      return `Toggle color theme: currently ${current} mode (${source}). Switch to ${target} mode.`;
    },
    buildTooltip: (target) => `Switch to ${target} mode (Alt+Shift+T)`,
  },
  language: {
    shortToggleLabel: 'عربي',
    englishName: 'English',
    arabicName: 'العربية',
    pillEnglishActive: 'Language: English',
    pillArabicActive: 'اللغة: العربية',
    introPrompt: 'Language · اللغة',
    autoSystemLabel: '🌐 System Lang: Auto',
    manualResetLabel: '🌐 Use System Lang',
    systemToast: (lang) =>
      `Language set to follow your system setting (${lang === 'ar' ? 'Arabic' : 'English'})`,
    buildAriaLabel: (current, manual) => {
      const nextName = current === 'ar' ? 'English' : 'Arabic';
      const source = manual ? 'saved preference' : 'following system';
      return `Switch interface language: currently ${current === 'ar' ? 'Arabic' : 'English'} (${source}). Switch to ${nextName}.`;
    },
    buildTooltip: (current) =>
      current === 'ar' ? 'Switch interface language to English' : 'التبديل إلى اللغة العربية',
  },
  auth: {
    studioName: 'LingoClub Studio',
    utilitySubtitle: 'Bilingual English & Arabic Party Learning',
    heroEyebrow: 'LINGOCLUB STUDIO',
    heroTitle: 'Play, Party & Level Up Your English',
    heroSubtitle:
      'Live trivia rooms, detective mysteries, Roblox & Arabic arcade games, bilingual stories, and Club Lounge stickers.',
    welcomeBack: (name) => `Welcome back, ${name}!`,
    signedInViaGoogle: (email) => `Signed in via Google (${email})`,
    continueToStudio: 'Continue to Studio →',
    restoringSession: 'Restoring your saved session...',
    cloudTitle: 'Cloud Account (Firebase Sync)',
    cloudDesc:
      'Save your XP, badges, 200-word quest progress, and live multiplayer rooms across devices.',
    continueWithGoogle: 'Continue with Google',
    openingGoogle: 'Opening Google Sign-In...',
    popupBlockedPreview: 'Popup blocked in preview?',
    popupBlockedBrowser: 'Browser blocking popups?',
    openInNewTab: 'Open in New Tab to Sign In ↗',
    fullPageSignIn: 'Use Full-Page Sign-In (No Popup)',
    retryPopup: 'Retry Popup',
    signInWithoutPopup: 'Sign in without popup →',
    offlineClubTitle: 'Instant Offline & Cross-Tab Club',
    offlineClubDesc:
      'Play solo or host cross-tab local PIN quiz rooms, arcade teams & buzzers without an account.',
    displayNameLabel: 'Your Display Name',
    displayNamePlaceholder: 'e.g., Maya, Omar, ليلى...',
    cefrLabel: 'Pick Your Starting CEFR Level',
    enterStudioBtn: 'Enter Studio Now →',
    defaultOfflineName: 'Explorer',
    cloudAccountFallback: 'Cloud Account',
    popupErrorFallback:
      'Google sign-in popup was cancelled or unavailable. You can use Instant Offline Club below.',
    redirectErrorFallback:
      'Could not start full-page Google Sign-In. You can use Instant Offline Club below.',
    sfxMuted: 'Muted',
    sfxOn: 'SFX On',
    sfxMuteAria: 'Mute game sound effects',
    sfxEnableAria: 'Enable game sound effects',
    cefrLabels: {
      A1: 'A1 · Beginner',
      A2: 'A2 · Elementary',
      B1: 'B1 · Intermediate',
      B2: 'B2 · Upper-Int',
    },
    offlineReadyLine: 'Works offline · 18.6K dictionary, audio & progress cached locally',
    entryBadgeLine: 'Bilingual EN ↔ AR Studio · Sync or Play Offline',
    orDivider: 'or jump straight in',
    showcaseCards: [
      {
        id: 'quiz',
        image: '/assets/img_quiz_arena.jpg',
        tag: 'PIN ROOMS',
        title: 'Live Quiz Clash',
        desc: 'Host slides, polls & fast buzzers',
      },
      {
        id: 'arcade',
        image: '/assets/img_party_cards.jpg',
        tag: '21 GAMES',
        title: 'Arcade & Roblox',
        desc: 'Crime clues, team battles & obbies',
      },
      {
        id: 'stories',
        image: '/assets/img_roleplay_stage.jpg',
        tag: 'VOICE + STORIES',
        title: 'Speaking & Stories',
        desc: 'Live mic scoring & 24 chapters',
      },
    ],
  },
  nav: {
    railAria: 'Primary navigation rail',
    mobileAria: 'Mobile navigation',
    homeAria: 'LingoClub Home',
    backToHomeAria: 'Back to Home',
    backHomeBtn: '← Home',
    backArrow: '←',
    cefrSelectAria: 'Active CEFR level',
    teamBuzzerAria: 'Open Team Fast-Buzz Arena',
    teamBuzzerTitle: 'Team Buzzer',
    teamBuzzerPrompt: 'Buzz in first to claim the floor!',
    hostAlertHeader: (roomCode) => `HOST ALERT · ROOM ${roomCode}`,
    hostAlertDismissAria: (msg) => `Dismiss notification: ${msg}`,
    sfxMuted: 'Muted',
    sfxOn: 'SFX On',
    sfxMuteAria: 'Mute game sound effects',
    sfxEnableAria: 'Enable game sound effects',
    sfxMuteTitle: 'Sound effects ON (click to mute)',
    sfxEnableTitle: 'Sound effects OFF (click to enable)',
    offlineExplorerStatus: 'Offline Explorer',
    cloudSyncedStatus: 'Cloud Synced',
    xpSuffix: 'XP',
    railLabels: {
      home: 'Home',
      quiz: 'Quiz',
      arcade: 'Arcade',
      curriculum: '200 Words',
      leaderboard: 'Ranks',
      chat: 'Lounge',
      profile: 'Profile',
    },
    mobileLabels: {
      home: 'Home',
      quiz: 'Quiz',
      arcade: 'Arcade',
      chat: 'Lounge',
      profile: 'Profile',
    },
    routeTitles: {
      auth: 'Welcome to LingoClub',
      home: 'LingoClub Party & Word Studio',
      quiz: 'Live Quiz Clash',
      arcade: 'Interactive Arcade',
      leaderboard: 'Global Hall of Fame',
      curriculum: 'Weekly 200-Word Quest',
      audiobooks: 'Bilingual Stories',
      chat: 'Club Lounge & Stickers',
      profile: 'Player Profile & Badges',
      puzzles: 'Word Forge Puzzles',
      cards: 'Flashcard Studio',
      guessing: 'Taboo & Charades',
      roleplay: 'Roleplay Stage',
      speaking: 'Speaking Clash Arena',
      dictionary: '18.6K Bilingual Dictionary',
      owner_visits: 'Owner Visitor Digest',
    },
  },
  sync: {
    onlineLabel: 'Online',
    syncingLabel: 'Syncing',
    offlineLabel: 'Offline',
    popoverTitle: 'Room ↔ Firebase Cloud Sync',
    roomStatusHeading: 'Active Room State',
    cloudHealthHeading: 'Firebase Cloud Health',
    networkOnline: 'Browser Online',
    networkOffline: 'No Internet',
    firestoreReachable: 'Firebase Cloud Ready',
    firestoreUnreachable: 'Cloud Unreachable',
    accountSignedIn: 'Google Sync Signed In',
    accountGuest: 'Local Explorer Mode',
    noActiveRoom: 'No multiplayer room open right now.',
    activeRoomSummary: (kindLabel, pin, modeLabel) => `${kindLabel} · PIN ${pin} (${modeLabel})`,
    roomKindLabels: {
      QUIZ: 'Quiz Room',
      ARCADE: 'Arcade Room',
      SPEAKING: 'Speaking Room',
    },
    roomModeLocal: 'Local Room',
    roomModeCloud: 'Firebase Cloud',
    bridgedBadge: (pin) => `Bridged to Cloud PIN ${pin}`,
    lastSyncedLabel: (relTime) => `Last synced: ${relTime}`,
    activeSyncOpsBadge: (count) => `${count} active write${count === 1 ? '' : 's'}`,
    reasonDescriptions: {
      BROWSER_OFFLINE:
        'Your device is offline. Local rooms continue working across tabs until connection returns.',
      ACTIVE_WRITE: 'Syncing room state with Firebase Cloud right now...',
      PENDING_WRITES: 'Uploading local updates to Firebase Cloud...',
      LOCAL_ROOM_ONLY:
        'Running as a Local cross-tab room only. Connect this room to Firebase Cloud for cross-device play.',
      LOCAL_BRIDGED_CLOUD: 'Local room is bridged and synced live with Firebase Cloud.',
      CLOUD_ROOM_LIVE: 'Connected live to Firebase Cloud with real-time updates.',
      CLOUD_DISCONNECTED: 'Unable to reach Firebase Cloud servers. Reconnecting automatically...',
      AUTH_INITIALIZING: 'Connecting to Firebase authentication and cloud session...',
      ACCOUNT_OFFLINE:
        'Signed in as Local Explorer. Sign in with Google to sync rooms to Firebase Cloud.',
      CLOUD_READY: 'Connected to Firebase Cloud. Profile, scores, and rooms are synced.',
    },
    connectQuizToCloudBtn: 'Connect Quiz Room to Cloud',
    connectArcadeToCloudBtn: 'Connect Arcade Room to Cloud',
    openSpeakingBridgeHint: 'Use "Connect Room to Cloud" inside the Speaking Room banner to bridge it.',
    signInForCloudBtn: 'Sign In with Google for Cloud Sync',
    recheckConnectionBtn: 'Recheck Cloud Connection',
    bridgeFailedFallback: 'Cloud bridge failed.',
    signInRequiredFallback: 'Sign in required.',
    closeBtnAria: 'Close sync details',
    buildPillAria: (statusLabel) =>
      `Firebase Cloud sync status: ${statusLabel}. Open connection details.`,
    offlineCacheHeading: 'Offline Storage & Service Worker',
    idbReadyLabel: 'IndexedDB Vault Ready',
    idbUnavailableLabel: 'Memory Fallback',
    swReadyLabel: 'Offline Assets Cached',
    swWarmingLabel: 'Caching Assets...',
    pendingQueueBadge: (count) => `${count} update${count === 1 ? '' : 's'} queued offline`,
    syncQueueNowBtn: 'Sync Queued Updates Now',
    queueFlushedToast: (count) => `Synced ${count} offline update${count === 1 ? '' : 's'} to Firebase Cloud!`,
    offlineQueuedToast: 'Saved to IndexedDB offline vault — will auto-sync when connection returns.',
  },
  pwa: {
    installBtn: 'Install App',
    installAria: 'Install LingoClub Studio for offline access',
    iosTitle: 'Install LingoClub on iPhone / iPad',
    iosSubtitle: 'Save to your Home Screen for full-screen offline access.',
    iosSteps: [
      'Tap the Share button at the bottom or top of Safari.',
      'Scroll down and choose "Add to Home Screen".',
      'Tap "Add" to launch LingoClub directly with cached audio and dictionary.',
    ],
    gotItBtn: 'Got It',
    offlineReadyBadge: 'Offline Ready',
  },
  home: {
    streakBadge: (days) => `🔥 ${days} day streak`,
    greeting: (name) => `Hey ${name}!`,
    heroSubtitle:
      'Host multiplayer Quiz & Arcade rooms, explore 21 Roblox, Crime & Arabic games, or boost your English daily.',
    startQuizCta: '⚡ Start Quiz Clash',
    openArcadeCta: '🎮 Open Arcade',
    cloudRoomBadge: '☁️ Cloud Room',
    localRoomBadge: '📡 Local Room',
    rejoinPrefix: (title) => `Rejoin ${title}`,
    rejoinRoomBtn: 'Rejoin Room →',
    dismissBookmarkAria: 'Dismiss room bookmark',
    liveQuizBannerTitle: (code, title) => `Live Quiz Room ${code} · ${title}`,
    liveQuizBannerSub: (status, count) => `Phase: ${status} · ${count} player(s) connected`,
    returnToRoomBtn: 'Return to Room →',
    hostArcadeBannerTitle: (code, title) => `Host Arcade Room ${code} · ${title}`,
    hostArcadeBannerSub: (status, count) => `${status} · ${count} player(s) in teams`,
    returnToArcadeBtn: 'Return to Arcade →',
    todaysXpGoal: "Today's XP Goal",
    wordsCount: (count) => `${count} words`,
    badgesCount: (count) => `${count} badges`,
    xpSummaryLine: (xp, quizzes, quests) => `${xp} total XP · ${quizzes} quizzes · ${quests} quests`,
    profileBtn: '👤 Profile',
    ranksBtn: '🏆 Ranks',
    mistakesBtn: (count) => `📝 Mistakes (${count})`,
    joinPinTitle: 'Join Live PIN Room',
    buzzerBtn: '🚨 Buzzer',
    pinInputLabel: '6-character Room PIN',
    pinPlaceholder: 'ENTER 6-CHAR PIN',
    joinBtn: 'Join',
    joinPinHint: 'Works for both Quiz Clash and Host Multiplayer Arcade room PINs.',
    invalidPinToast: 'Enter a 6-character Room PIN.',
    pinNotFoundToast: 'Room PIN not found in Quiz or Arcade.',
    buzzerQuickTitle: 'Instant Room Buzzer',
    buzzerQuickPrompt: 'Tap a team button first to lock for 5 seconds!',
    todaysQuestsHeading: "Today's Quests",
    questsDoneBadge: (done, total) => `${done}/${total} done`,
    questDoneBadge: '✓ Done',
    questPlayAgainBtn: 'Play Again',
    questGoBtn: 'Go →',
    questsCopy: {
      quest_daily_xp: {
        title: 'Daily XP Sprint',
        description: 'Earn 250 XP today across any studio',
      },
      quest_speaking_turn: {
        title: 'Voice Spotlight',
        description: 'Complete 1 Speaking Lab or Roleplay round today',
      },
      quest_brain_mix: {
        title: 'Club Double Play',
        description: 'Play 2 Quiz, Puzzle, or Arcade rounds today',
      },
    },
    exploreStudiosHeading: 'Explore All Studios',
    modesCountLabel: '11 interactive modes',
    modeTiles: {
      quiz: { title: 'Live Quiz Clash', subtitle: 'Host PIN rooms, Solo Blitz & CSV' },
      arcade: { title: 'Interactive Arcade', subtitle: '21 EN, AR & Roblox games + Host Rooms' },
      guessing: { title: 'Taboo & Charades', subtitle: 'Hilarious party word guessing' },
      puzzles: { title: 'Word Forge', subtitle: 'Brain-teaser puzzles & matches' },
      roleplay: { title: 'Roleplay Stage', subtitle: 'Act out plots & voice coach' },
      speaking: { title: 'Speaking Clash', subtitle: 'Player vs. player random topic duels' },
      curriculum: { title: 'Weekly 200 Words', subtitle: '400 curated words & story quests' },
      cards: { title: 'Flashcard Studio', subtitle: '3D flip decks & custom builder' },
      audiobooks: { title: 'Bilingual Stories', subtitle: '8 EN + AR stories · 24 chapters' },
      dictionary: { title: '18.6K Dictionary', subtitle: 'Instant EN ↔ AR word lookup' },
      chat: { title: 'Club Lounge', subtitle: 'WhatsApp stickers & tap-to-translate' },
      leaderboard: { title: 'Hall of Fame', subtitle: 'Top players & host team standings' },
    },
    mistakesModalTitle: (count) => `📝 Mistakes & Review (${count})`,
    mistakesModalAria: 'Mistake review queue',
    clearAllBtn: 'Clear All',
    closeMistakesAria: 'Close mistakes modal',
    mistakesEmptyText:
      'Zero mistakes queued right now — any missed prompt from Quiz Clash, Word Forge, or Arcade lands here for fast review!',
    markReviewedBtn: '✓ Mark Reviewed',
    pickedLabel: (answer) => `(Picked: ${answer})`,
    speakAnswerAria: (answer) => `Speak correct answer ${answer}`,
  },
  profile: {
    pageTitle: '👤 Player Profile',
    offlineModeSubtitle: 'Offline Explorer Mode (Saved locally in this browser)',
    cloudAccountSubtitle: (identity) => `Cloud Account · ${identity}`,
    backHomeBtn: '← Home',
    streakBadge: (days) => `🔥 ${days} day streak`,
    rankLabel: (level, title) => `Lv.${level} · ${title}`,
    rankTitles: {
      1: 'Rookie Explorer',
      2: 'Word Scout',
      3: 'Quiz Contender',
      4: 'Club Ace',
      5: 'Club Champion',
      6: 'Grandmaster',
    },
    xpToNextRank: (current, next) => `${current} / ${next} XP to next rank`,
    maxRankAchieved: (current) => `${current} XP · Max Rank Achieved`,
    displayNameLabel: 'Display Nickname',
    displayNamePlaceholder: 'Your club nickname',
    saveBtn: 'Save',
    settingsLabel: 'Appearance, Language, Audio & Sync',
    themeResetAuto: '🖥️ System Theme: Auto',
    themeResetManual: '🖥️ Use System Theme',
    themeAutoAriaManual: 'Reset theme preference to match your device system setting',
    themeAutoAriaActive: 'Theme is currently following your device system setting automatically',
    themeAutoToast: (mode) => `Theme set to follow device setting (${mode} mode)`,
    sfxMutedChip: '🔇 SFX Muted',
    sfxActiveChip: '🔊 SFX Active',
    reduceEffectsOn: '🐢 Reduced Effects: ON',
    reduceEffectsOff: '✨ Reduced Effects: OFF',
    hapticsOn: '📳 Haptics: ON',
    hapticsOff: '📴 Haptics: OFF',
    hapticsOnAria: 'Touch vibration feedback is enabled for mobile buttons. Click to mute.',
    hapticsOffAria: 'Touch vibration feedback is off. Click to enable.',
    connectGoogleSync: '☁️ Connect Google Sync',
    openingGoogle: 'Opening Google...',
    signOutBtn: 'Sign Out',
    googleErrorFallback: 'Google Sign-In could not be completed.',
    googleRedirectFallback: 'Google Sign-In redirect failed.',
    langTip: 'Auto-detects Arabic or English from your device language (defaults to English).',
    shortcutTip: 'Tip: Press Alt+Shift+T anytime to switch between light and dark mode.',
    activeCefrLabel: 'Active CEFR Target Level',
    statsAria: 'Player lifetime statistics',
    statTotalXp: 'Total XP',
    statWeeklyWords: 'Weekly Words',
    statQuizzesPlayed: 'Quizzes Played',
    statBestQuizScore: 'Best Quiz Score',
    statPronunciationStreak: 'Pronunciation Streak',
    statSessionsCompleted: 'Sessions Done',
    badgesHeading: (earned, total) => `🏅 Club Badges (${earned}/${total})`,
    badgesSubtitle: 'Earn XP & complete quests to unlock all 12',
    badgeUnlocked: 'UNLOCKED',
    badgeLocked: 'LOCKED',
    badgeCopy: {
      FIRST_WEEKLY_SESSION: { title: 'Quest Starter', criteria: 'Complete 1 weekly quest round' },
      THREE_WEEKLY_SESSIONS: { title: 'Weekly Hat-Trick', criteria: 'Complete 3 weekly rounds' },
      WEEKLY_WORDS_50: { title: 'Word Builder', criteria: 'Master 50 weekly words' },
      WEEKLY_WORDS_200: { title: '200-Word Champion', criteria: 'Master 200 weekly words' },
      QUIZ_FIRST_CLASH: { title: 'Quiz Challenger', criteria: 'Complete 1 quiz' },
      LIVE_QUIZ_HIGH_SCORE: { title: 'Live Quiz Ace', criteria: 'Score 1,000+ quiz points' },
      QUIZ_PERFECT_ROUND: { title: 'Sharpshooter', criteria: 'Reach 90%+ quiz accuracy' },
      CLUB_HOST_PRO: { title: 'Club Host', criteria: 'Host 1 live quiz room' },
      AUDIOBOOK_LISTENER: { title: 'Story Listener', criteria: 'Complete 1 audiobook chapter' },
      STAGE_SPEAKER: { title: 'Stage Speaker', criteria: 'Complete 1 roleplay or speech review' },
      ARCADE_CHALLENGER: { title: 'Arcade Player', criteria: 'Finish 1 Arcade game round' },
      COMBO_STREAKER: { title: 'Combo Streak 5x', criteria: 'Reach 5x combo in Arcade' },
    },
    activityHeading: 'Recent Activity Log',
    activityCount: (count) => `${count} session(s) recorded`,
    activityEmpty: 'Complete quizzes, weekly quests, or arcade runs to build your timeline.',
    ptsUnit: 'pts',
    activityLabels: {
      QUIZ: 'Quiz Clash',
      PUZZLE: 'Word Forge',
      CARDS: 'Deck Studio',
      GUESSING: 'Taboo & Act',
      ROLEPLAY: 'Roleplay Stage',
      SPEAKING: 'Speaking Lab',
      AUDIOBOOK: 'Audiobook',
      WEEKLY_SESSION: 'Weekly Quest',
      GAME: 'Arcade Game',
    },
  },
  progress: {
    cardAria: 'Language proficiency milestones and activity history',
    title: 'Language Progress & Milestones',
    subtitle: (sessions, level, xpToNext) =>
      `${sessions} session(s) · Target ${level} · ${
        xpToNext > 0 ? `${xpToNext.toLocaleString()} XP to next CEFR tier` : 'Top CEFR tier unlocked'
      }`,
    tabAria: 'Progress visualization mode',
    tabHistory: 'Activity History',
    tabMilestones: 'Proficiency Milestones',
    kpiAvgAccuracy: 'Avg Accuracy',
    kpiPeakScore: 'Peak Score',
    kpiWordsPracticed: 'Words Practiced',
    kpiClubXp: 'Club XP',
    emptyTitle: 'No activity sessions plotted yet',
    emptyDesc:
      'Complete a Quiz Clash round, Speaking Duel, or Bilingual Story chapter to chart your score & accuracy trend.',
    playQuizBtn: '⚡ Play Quiz Clash',
    readStoryBtn: '🎧 Read a Story',
    tooltipScore: (score) => `Score: ${score} pts`,
    tooltipAccWords: (acc, words) => `Accuracy: ${acc}% · Words: ${words}`,
    tooltipMastery: (pct, metric) => `Mastery: ${pct}% · ${metric}`,
    cefrLadderTitle: 'CEFR Proficiency Ladder',
    cefrLadderLegend: 'A1 (0 XP) · A2 (300 XP) · B1 (900 XP) · B2 (1,800 XP)',
    statusCompleted: 'Tier cleared',
    statusActive: 'In progress',
    statusLocked: (xp) => `Unlocks at ${xp} XP`,
    skillNames: {
      Vocabulary: { skill: 'Vocabulary', shortLabel: 'Vocab', unit: 'words' },
      'Live Quizzes': { skill: 'Live Quizzes', shortLabel: 'Quiz', unit: 'quizzes' },
      'Speaking & Roleplay': { skill: 'Speaking & Roleplay', shortLabel: 'Speak', unit: 'rounds' },
      'Bilingual Stories': { skill: 'Bilingual Stories', shortLabel: 'Stories', unit: 'chapters' },
      'Arcade & Puzzles': { skill: 'Arcade & Puzzles', shortLabel: 'Arcade', unit: 'runs' },
    },
  },
  teams: {
    ariaLabel: 'Global Team Standings',
    heading: 'Global Team Standings (Top 5)',
    liveMatchesSub: (count) => `${count} live host multiplayer match(es) active right now`,
    idleSub: 'Live combined scores across host multiplayer rooms & team buzzers',
    buzzerBtn: '🚨 Buzzer',
    buzzerTitle: 'Club Team Buzzer',
    buzzerPrompt: 'First team to buzz gets 5 seconds to answer!',
    hostMatchBtn: '🎮 Host Match',
    emptyPrompt: 'Host a multiplayer Arcade or Quiz match to start scoring team points!',
    yourTeamTag: '(Your Team)',
    ptsUnit: 'pts',
    defaultTeamNames: {
      team_falcon: 'Team Falcon',
      team_aurora: 'Team Aurora',
      team_nova: 'Team Nova',
      team_cedar: 'Team Cedar',
    },
  },
  views: {
    leaderboardTitle: '🏆 Global Hall of Fame',
    leaderboardSubtitle: 'Live host team standings & top individual quiz & arcade champions',
    individualChampions: 'Individual Champions',
    allModes: 'All Modes',
    modeLabels: {
      ALL: 'All Modes',
      LIVE_QUIZ: 'Live Quiz',
      SOLO_BLITZ: 'Solo Blitz',
      ARCADE: 'Arcade',
      ARCADE_TEAM: 'Arcade Team',
    },
    noScoresForFilter: 'No scores recorded yet for this filter. Play Quiz Clash or Arcade to claim #1!',
    accShort: (pct) => `${pct}% acc`,
    youTag: '(You)',
    dictionaryTitle: '📖 Bilingual Dictionary',
    dictionarySubtitle: (count) => `${count} English–Arabic entries searchable offline`,
    dictionaryPlaceholder: 'Search English or Arabic (e.g. evidence, مقهى, resilient)...',
    dictionaryAria: 'Search dictionary',
    showingWords: (visible, total) => `Showing ${visible} of ${total} matching words`,
    loadMoreWords: (remaining) => `Load 40 More Words (${remaining} remaining)`,
    curriculumTitle: '📅 200-Word Weekly Quest',
    curriculumSubtitle: '2 themed weeks · 400 English & Arabic words across 3 story rounds each',
    audiobooksTitle: '🎧 Bilingual Stories & Chapters',
    audiobooksSubtitle: (books, chapters) =>
      `${books} stories · ${chapters} chapters · Tap any word for instant Arabic`,
    cardsTitle: '🃏 Flashcard Studio',
    cardsSubtitle: 'Tap any 3D card to flip between English, Arabic & usage tips',
    puzzlesTitle: '🧩 Word Forge Puzzles',
    puzzlesSubtitle: 'Freshly shuffled sentences, collocations & blanks every session',
    shufflePuzzlesBtn: '🎲 Shuffle Puzzles',
    guessingTitle: '🎭 Taboo & Act Guessing',
    guessingSubtitle: '60-second party guessing rounds with forbidden words & Team Buzzer support',
    roleplayTitle: '🎙️ Roleplay Stage',
    roleplaySubtitle: 'Perform A/B dialogues, trigger plot twists & practice with Speech Coach',
    speakingTitle: '🗣️ Speaking Competitions',
    speakingSubtitle: 'Real-time Web Speech pronunciation validation, dynamic twists & head-to-head arena scoring',
    quizEyebrow: 'KAHOOT-STYLE ARENA',
    quizHeroTitle: 'Host PIN Rooms, Slides & Solo Blitz',
    quizHeroSubtitle: 'Teaching slides, True/False duels, Type-Answer rounds, Live Polls, and local-to-cloud rooms.',
    quizJoinByPinTitle: 'Join by Room PIN',
    quizRoomPinLabel: 'Room PIN',
    quizNicknameLabel: 'Nickname',
    quizJoinRoomBtn: 'Join Room',
    quizCreateSlidesBtn: '✏️ Create Quiz & Slides',
    quizImportCsvBtn: '📥 Import Kahoot CSV',
    arcadeTitle: '🎮 Interactive Arcade',
    arcadeSubtitle: (gamesCount) =>
      `${gamesCount} games (English, Roblox Worlds & Arabic) · Solo or Host Multiplayer PIN Rooms`,
    arcadeTeamBuzzerBtn: '🚨 Team Buzzer',
    chatChannelsTitle: (count) => `Club Channels (${count})`,
    chatAddClubBtn: '+ Add Club',
    chatSendBtn: 'Send',
    cancelBtn: 'Cancel',
    allChip: 'ALL',
    allWithCount: (count) => `All (${count})`,
  },
};

const AR_STRINGS: UiStrings = {
  theme: {
    lightShort: 'فاتح',
    darkShort: 'داكن',
    lightPill: 'الوضع الفاتح: شغّال',
    darkPill: 'الوضع الداكن: شغّال',
    darkEnabledAnnouncement: 'تم تفعيل الوضع الداكن.',
    lightEnabledAnnouncement: 'تم تفعيل الوضع الفاتح.',
    buildAriaLabel: (current, target, manual) => {
      const curLabel = current === 'dark' ? 'الوضع الداكن' : 'الوضع الفاتح';
      const targetLabel = target === 'dark' ? 'الوضع الداكن' : 'الوضع الفاتح';
      const source = manual ? 'تفضيل محفوظ' : 'حسب إعداد النظام';
      return `تبديل مظهر الألوان: الحالي ${curLabel} (${source}). التحويل إلى ${targetLabel}.`;
    },
    buildTooltip: (target) =>
      target === 'dark' ? 'التبديل للوضع الداكن (Alt+Shift+T)' : 'التبديل للوضع الفاتح (Alt+Shift+T)',
  },
  language: {
    shortToggleLabel: 'EN',
    englishName: 'English',
    arabicName: 'العربية',
    pillEnglishActive: 'Language: English',
    pillArabicActive: 'اللغة: العربية (سوري)',
    introPrompt: 'اللغة · Language',
    autoSystemLabel: '🌐 لغة النظام: تلقائي',
    manualResetLabel: '🌐 استخدام لغة النظام',
    systemToast: (lang) =>
      `تم ضبط اللغة حسب إعدادات جهازك (${lang === 'ar' ? 'العربية' : 'الإنجليزية'})`,
    buildAriaLabel: (current, manual) => {
      const curName = current === 'ar' ? 'العربية' : 'الإنجليزية';
      const nextName = current === 'ar' ? 'الإنجليزية' : 'العربية';
      const source = manual ? 'تفضيل محفوظ' : 'حسب لغة النظام';
      return `تبديل لغة الواجهة: الحالية ${curName} (${source}). التبديل إلى ${nextName}.`;
    },
    buildTooltip: (current) =>
      current === 'ar' ? 'Switch interface language to English' : 'التبديل للّغة العربية',
  },
  auth: {
    studioName: 'ستوديو LingoClub',
    utilitySubtitle: 'تعلّم الإنجليزية والعربية بمتعة وتفاعل جماعي',
    heroEyebrow: 'LINGOCLUB STUDIO',
    heroTitle: 'العب ونافس وطوّر لغتك الإنجليزية',
    heroSubtitle:
      'غرف مسابقات مباشرة، ألغاز تحرّي، ألعاب أركيد وروبلكس بالعربية والإنجليزية، قصص ثنائية اللغة وملصقات الاستراحة.',
    welcomeBack: (name) => `يا أهلاً وسهلاً، ${name}!`,
    signedInViaGoogle: (email) => `مسجّل الدخول عبر Google (${email})`,
    continueToStudio: 'كمّل للستوديو ←',
    restoringSession: 'عم نسترجع جلستك المحفوظة...',
    cloudTitle: 'الحساب السحابي (مزامنة Firebase)',
    cloudDesc:
      'احفظ نقاط XP والشارات وتقدّم مسار 200 كلمة وغرف اللعب الجماعي المباشر على كل أجهزتك.',
    continueWithGoogle: 'المتابعة بحساب Google',
    openingGoogle: 'عم نفتح تسجيل دخول Google...',
    popupBlockedPreview: 'انحظرت النافذة المنبثقة بالمعاينة؟',
    popupBlockedBrowser: 'المتصفح عم يمنع النوافذ المنبثقة؟',
    openInNewTab: 'افتح بتبويب جديد لتسجيل الدخول ↗',
    fullPageSignIn: 'سجّل الدخول بصفحة كاملة',
    retryPopup: 'جرّب النافذة مرة تانية',
    signInWithoutPopup: 'سجّل دخول بدون نافذة منبثقة ←',
    offlineClubTitle: 'نادي اللعب المحلي الفوري',
    offlineClubDesc:
      'العب لحالك أو افتح غرف مسابقات برمز PIN وألعاب فرق وأزرار سرعة محلية بدون حساب.',
    displayNameLabel: 'اسمك باللعبة',
    displayNamePlaceholder: 'مثال: ليث، مريم، Maya...',
    cefrLabel: 'اختار مستواك الابتدائي (CEFR)',
    enterStudioBtn: 'ادخل للستوديو هلق ←',
    defaultOfflineName: 'متصفّح محلي',
    cloudAccountFallback: 'حساب سحابي',
    popupErrorFallback:
      'تم إلغاء نافذة Google أو ما اشتغلت. فيك تفوت عن طريق نادي اللعب المحلي تحت.',
    redirectErrorFallback:
      'ما قدرنا نفتح تسجيل الدخول بصفحة كاملة. فيك تفوت بالنادي المحلي تحت.',
    sfxMuted: 'مكتوم',
    sfxOn: 'الصوت شغّال',
    sfxMuteAria: 'كتم المؤثرات الصوتية',
    sfxEnableAria: 'تشغيل المؤثرات الصوتية',
    cefrLabels: {
      A1: 'A1 · مبتدئ',
      A2: 'A2 · أساسي',
      B1: 'B1 · متوسط',
      B2: 'B2 · فوق المتوسط',
    },
    offlineReadyLine: 'بيشتغل بدون إنترنت · القاموس 18.6 ألف كلمة والصوتيات محفوظة محلياً',
    entryBadgeLine: 'ستوديو إنجليزي ↔ عربي · مزامنة سحابية أو لعب محلي',
    orDivider: 'أو فوت دغري بدون حساب',
    showcaseCards: [
      {
        id: 'quiz',
        image: '/assets/img_quiz_arena.jpg',
        tag: 'غرف PIN',
        title: 'مسابقات كلاش المباشرة',
        desc: 'شرائح تعليمية وتصويت وجرس سريع',
      },
      {
        id: 'arcade',
        image: '/assets/img_party_cards.jpg',
        tag: '21 لعبة',
        title: 'الأركيد وعوالم روبلكس',
        desc: 'ألغاز تحرّي وتحديات فرق جماعية',
      },
      {
        id: 'stories',
        image: '/assets/img_roleplay_stage.jpg',
        tag: 'صوت + قصص',
        title: 'منافسات التحدّث والقصص',
        desc: 'تقييم فوري للنطق و 24 فصل قصصي',
      },
    ],
  },
  nav: {
    railAria: 'شريط التنقل الرئيسي',
    mobileAria: 'شريط التنقل السفلي',
    homeAria: 'الرئيسية في LingoClub',
    backToHomeAria: 'رجوع للرئيسية',
    backHomeBtn: '→ الرئيسية',
    backArrow: '→',
    cefrSelectAria: 'مستوى CEFR النشط',
    teamBuzzerAria: 'افتح ساحة الجرس السريع للفرق',
    teamBuzzerTitle: 'جرس الفرق',
    teamBuzzerPrompt: 'اكبس الجرس أول واحد لتحجز الدور!',
    hostAlertHeader: (roomCode) => `تنبيه المضيف · غرفة ${roomCode}`,
    hostAlertDismissAria: (msg) => `إخفاء التنبيه: ${msg}`,
    sfxMuted: 'مكتوم',
    sfxOn: 'الصوت شغّال',
    sfxMuteAria: 'كتم المؤثرات الصوتية',
    sfxEnableAria: 'تشغيل المؤثرات الصوتية',
    sfxMuteTitle: 'المؤثرات الصوتية شغّالة (اكبس للكتم)',
    sfxEnableTitle: 'المؤثرات الصوتية مكتومة (اكبس للتشغيل)',
    offlineExplorerStatus: 'متصفّح محلي',
    cloudSyncedStatus: 'متصل بالسحابة',
    xpSuffix: 'نقطة',
    railLabels: {
      home: 'الرئيسية',
      quiz: 'المسابقة',
      arcade: 'الأركيد',
      curriculum: '200 كلمة',
      leaderboard: 'الترتيب',
      chat: 'الاستراحة',
      profile: 'الملف',
    },
    mobileLabels: {
      home: 'الرئيسية',
      quiz: 'المسابقة',
      arcade: 'الأركيد',
      chat: 'الاستراحة',
      profile: 'الملف',
    },
    routeTitles: {
      auth: 'يا هلا فيك بـ LingoClub',
      home: 'ستوديو LingoClub للتحديات واللغات',
      quiz: 'ساحة المسابقات المباشرة',
      arcade: 'صالة الأركيد التفاعلية',
      leaderboard: 'قائمة الشرف العالمية',
      curriculum: 'تحدي الـ 200 كلمة الأسبوعي',
      audiobooks: 'القصص الثنائية اللغة',
      chat: 'استراحة النادي والملصقات',
      profile: 'ملف اللاعب والشارات',
      puzzles: 'ألغاز صياغة الكلمات',
      cards: 'ستوديو البطاقات التعليمية',
      guessing: 'لعبة التابو والتمثيل',
      roleplay: 'مسرح المحادثة والتمثيل',
      speaking: 'حلبة منافسات التحدّث',
      dictionary: 'القاموس الثنائي 18.6 ألف كلمة',
      owner_visits: 'سجل زوّار الموقع (للمالك)',
    },
  },
  sync: {
    onlineLabel: 'متصل',
    syncingLabel: 'عم يزامن',
    offlineLabel: 'غير متصل',
    popoverTitle: 'مزامنة الغرفة مع سحابة Firebase',
    roomStatusHeading: 'حالة الغرفة النشطة',
    cloudHealthHeading: 'حالة سحابة Firebase',
    networkOnline: 'الإنترنت شغّال',
    networkOffline: 'ما في إنترنت',
    firestoreReachable: 'سحابة Firebase جاهزة',
    firestoreUnreachable: 'السحابة مو متوفرة',
    accountSignedIn: 'مسجّل بحساب Google',
    accountGuest: 'وضع اللعب المحلي',
    noActiveRoom: 'ما في غرفة جماعية مفتوحة هلق.',
    activeRoomSummary: (kindLabel, pin, modeLabel) => `${kindLabel} · رمز ${pin} (${modeLabel})`,
    roomKindLabels: {
      QUIZ: 'غرفة المسابقة',
      ARCADE: 'غرفة الأركيد',
      SPEAKING: 'غرفة التحدّث',
    },
    roomModeLocal: 'غرفة محلية',
    roomModeCloud: 'سحابة Firebase',
    bridgedBadge: (pin) => `مربوطة بسحابة PIN ${pin}`,
    lastSyncedLabel: (relTime) => `آخر مزامنة: ${relTime}`,
    activeSyncOpsBadge: (count) => `${count} عملية مزامنة جارية`,
    reasonDescriptions: {
      BROWSER_OFFLINE:
        'جهازك مو متصل بالإنترنت هلق. الغرف المحلية بتكمل شغل بين التبويبات لبين ما يرجع الاتصال.',
      ACTIVE_WRITE: 'عم تتم مزامنة بيانات الغرفة مع سحابة Firebase هلق...',
      PENDING_WRITES: 'عم نرفع التحديثات المحلية على سحابة Firebase...',
      LOCAL_ROOM_ONLY:
        'شغّالة كغرفة محلية بين التبويبات بس. اربط الغرفة بسحابة Firebase لتلعبوا من أجهزة مختلفة.',
      LOCAL_BRIDGED_CLOUD: 'الغرفة المحلية مربوطة وعم تتزامن مباشرة مع سحابة Firebase.',
      CLOUD_ROOM_LIVE: 'متصلة مباشرة بسحابة Firebase مع تحديثات لحظية.',
      CLOUD_DISCONNECTED: 'مو قادرين نوصل لسيرفرات Firebase. عم نحاول نرجع الاتصال لحالنا...',
      AUTH_INITIALIZING: 'عم نتصل بجلسة Firebase السحابية...',
      ACCOUNT_OFFLINE:
        'إنت بوضع المتصفّح المحلي. سجّل الدخول بحساب Google لتتزامن الغرف مع السحابة.',
      CLOUD_READY: 'متصل بسحابة Firebase. ملفك ونقاطك وغرفك محفوظين سحابياً.',
    },
    connectQuizToCloudBtn: 'ربط غرفة المسابقة بالسحابة',
    connectArcadeToCloudBtn: 'ربط غرفة الأركيد بالسحابة',
    openSpeakingBridgeHint: 'استخدم زر "ربط الغرفة بالسحابة" جوا شريط غرفة التحدّث للترقية.',
    signInForCloudBtn: 'سجّل الدخول بـ Google للمزامنة',
    recheckConnectionBtn: 'إعادة فحص الاتصال السحابي',
    bridgeFailedFallback: 'ما زبط الربط مع السحابة، جرّب مرة تانية.',
    signInRequiredFallback: 'لازم تسجّل دخول أول.',
    closeBtnAria: 'إغلاق تفاصيل المزامنة',
    buildPillAria: (statusLabel) => `حالة المزامنة مع سحابة Firebase: ${statusLabel}. افتح التفاصيل.`,
    offlineCacheHeading: 'التخزين المحلي والعمل بدون إنترنت',
    idbReadyLabel: 'خزنة IndexedDB جاهزة',
    idbUnavailableLabel: 'تخزين مؤقت',
    swReadyLabel: 'الملفات محفوظة للأوفلاين',
    swWarmingLabel: 'عم نحفظ الملفات...',
    pendingQueueBadge: (count) => `في ${count} تحديث محفوظ محلياً بانتظار الاتصال`,
    syncQueueNowBtn: 'مزامنة التحديثات المعلّقة هلق',
    queueFlushedToast: (count) => `تمت مزامنة ${count} تحديث مع سحابة Firebase بنجاح!`,
    offlineQueuedToast: 'انحفظ تقدّمك بخزنة IndexedDB ورح يتزامن تلقائياً بس يرجع النت.',
  },
  pwa: {
    installBtn: 'تثبيت التطبيق',
    installAria: 'ثبّت تطبيق LingoClub للعب بدون إنترنت',
    iosTitle: 'تثبيت LingoClub على الآيفون والآيباد',
    iosSubtitle: 'أضف الستوديو للشاشة الرئيسية لتشغيله بملء الشاشة وبدون نت.',
    iosSteps: [
      'اكبس زر المشاركة (Share) بأسفل أو أعلى متصفح Safari.',
      'انزل لتحت واختار "إضافة إلى الشاشة الرئيسية" (Add to Home Screen).',
      'اكبس "إضافة" لتفتح LingoClub مباشرة مع القاموس والصوتيات المحفوظة.',
    ],
    gotItBtn: 'فهمت عليك',
    offlineReadyBadge: 'جاهز بدون نت',
  },
  home: {
    streakBadge: (days) => `🔥 سلسلة ${days} يوم`,
    greeting: (name) => `يا هلا ${name}!`,
    heroSubtitle:
      'استضف غرف مسابقات وأركيد جماعية، استكشف 21 لعبة روبلكس وألغاز وعربي، أو طوّر إنجليزيتك كل يوم.',
    startQuizCta: '⚡ بلّش مسابقة كلاش',
    openArcadeCta: '🎮 افتح الأركيد',
    cloudRoomBadge: '☁️ غرفة سحابية',
    localRoomBadge: '📡 غرفة محلية',
    rejoinPrefix: (title) => `ارجع على ${title}`,
    rejoinRoomBtn: 'ارجع للغرفة ←',
    dismissBookmarkAria: 'إزالة اختصار الغرفة',
    liveQuizBannerTitle: (code, title) => `غرفة مسابقة مباشرة ${code} · ${title}`,
    liveQuizBannerSub: (status, count) => `المرحلة: ${status} · ${count} لاعب متصل`,
    returnToRoomBtn: 'رجوع للغرفة ←',
    hostArcadeBannerTitle: (code, title) => `غرفة أركيد جماعية ${code} · ${title}`,
    hostArcadeBannerSub: (status, count) => `${status} · ${count} لاعب بالفرق`,
    returnToArcadeBtn: 'رجوع للأركيد ←',
    todaysXpGoal: 'هدف اليوم للـ XP',
    wordsCount: (count) => `${count} كلمة`,
    badgesCount: (count) => `${count} شارة`,
    xpSummaryLine: (xp, quizzes, quests) => `${xp} إجمالي XP · ${quizzes} مسابقة · ${quests} مهمة`,
    profileBtn: '👤 ملفي',
    ranksBtn: '🏆 الترتيب',
    mistakesBtn: (count) => `📝 الأخطاء (${count})`,
    joinPinTitle: 'فوت عغرفة برمز PIN',
    buzzerBtn: '🚨 الجرس',
    pinInputLabel: 'رمز الغرفة من 6 خانات',
    pinPlaceholder: 'دخل الرمز (6 خانات)',
    joinBtn: 'فوت',
    joinPinHint: 'بيشتغل مع رموز PIN لغرف المسابقات وغرف الأركيد الجماعية.',
    invalidPinToast: 'دخل رمز غرفة مكوّن من 6 أحرف أو أرقام.',
    pinNotFoundToast: 'ما لقينا غرفة بهالرمز لا بالمسابقات ولا بالأركيد.',
    buzzerQuickTitle: 'جرس الغرفة الفوري',
    buzzerQuickPrompt: 'اكبس زر فريقك أول واحد لتحجز الدور لمدة 5 ثواني!',
    todaysQuestsHeading: 'مهام اليوم',
    questsDoneBadge: (done, total) => `جاهز ${done}/${total}`,
    questDoneBadge: '✓ خلّصت',
    questPlayAgainBtn: 'العب مرة تانية',
    questGoBtn: 'يلا ←',
    questsCopy: {
      quest_daily_xp: {
        title: 'سباق الـ XP اليومي',
        description: 'اجمع 250 XP اليوم بأي قسم بالستوديو',
      },
      quest_speaking_turn: {
        title: 'تحدّي الصوت والكلام',
        description: 'كمّل جولة تحدّث أو مسرح محادثة اليوم',
      },
      quest_brain_mix: {
        title: 'ثنائي النادي السريع',
        description: 'العب جولتين من المسابقة أو الألغاز أو الأركيد اليوم',
      },
    },
    exploreStudiosHeading: 'استكشف كل الستوديوهات',
    modesCountLabel: '11 وضع تفاعلي',
    modeTiles: {
      quiz: { title: 'ساحة المسابقات', subtitle: 'استضافة غرف PIN وتحدي فردي سريع' },
      arcade: { title: 'الأركيد التفاعلي', subtitle: '21 لعبة إنجليزي وعربي وروبلكس + غرف فرق' },
      guessing: { title: 'التابو والتمثيل', subtitle: 'تخمين كلمات ممتع للجلسات والشلّة' },
      puzzles: { title: 'ورشة الكلمات', subtitle: 'ألغاز ترتيب جمل وتوصيل وتعبئة فراغات' },
      roleplay: { title: 'مسرح المحادثة', subtitle: 'تمثيل حوارات يومية ومدرّب نطق' },
      speaking: { title: 'حلبة التحدّث', subtitle: 'منافسات كلام بمواضيع عشوائية بين اللاعبين' },
      curriculum: { title: 'تحدّي 200 كلمة', subtitle: '400 كلمة مختارة بـ 3 جولات قصصية' },
      cards: { title: 'ستوديو البطاقات', subtitle: 'بطاقات 3D متقلّبة ومنشئ مجموعات خاص' },
      audiobooks: { title: 'القصص المسموعة', subtitle: '8 قصص إنجليزي وعربي · 24 فصل' },
      dictionary: { title: 'القاموس 18.6 ألف', subtitle: 'ترجمة وبحث فوري إنجليزي ↔ عربي' },
      chat: { title: 'استراحة النادي', subtitle: 'ملصقات شامي وعبارات مع ترجمة فورية' },
      leaderboard: { title: 'قائمة الشرف', subtitle: 'أفضل اللاعبين وترتيب الفرق المباشر' },
    },
    mistakesModalTitle: (count) => `📝 الأخطاء والمراجعة (${count})`,
    mistakesModalAria: 'قائمة مراجعة الأخطاء',
    clearAllBtn: 'مسح الكل',
    closeMistakesAria: 'إغلاق نافذة الأخطاء',
    mistakesEmptyText:
      'ما عندك أخطاء معلّقة هلق — أي سؤال بتغلط فيه بالمسابقات أو الألغاز أو الأركيد بينحفظ هون لتراجعه بسرعة!',
    markReviewedBtn: '✓ تمّت المراجعة',
    pickedLabel: (answer) => `(اخترت: ${answer})`,
    speakAnswerAria: (answer) => `اسمع لفظ الإجابة الصحيحة ${answer}`,
  },
  profile: {
    pageTitle: '👤 ملف اللاعب',
    offlineModeSubtitle: 'وضع المتصفّح المحلي (محفوظ على هاد المتصفّح)',
    cloudAccountSubtitle: (identity) => `حساب سحابي · ${identity}`,
    backHomeBtn: '→ الرئيسية',
    streakBadge: (days) => `🔥 سلسلة ${days} يوم`,
    rankLabel: (level, title) => `مستوى ${level} · ${title}`,
    rankTitles: {
      1: 'مستكشف جديد',
      2: 'كشّاف كلمات',
      3: 'متحدّي المسابقات',
      4: 'نجم النادي',
      5: 'بطل النادي',
      6: 'أسطورة النادي',
    },
    xpToNextRank: (current, next) => `${current} / ${next} XP للمستوى الجاي`,
    maxRankAchieved: (current) => `${current} XP · وصلت لأعلى مستوى!`,
    displayNameLabel: 'اسم العرض بالنادي',
    displayNamePlaceholder: 'اسمك أو لقبك بالنادي',
    saveBtn: 'حفظ',
    settingsLabel: 'المظهر، اللغة، الصوت والمزامنة',
    themeResetAuto: '🖥️ مظهر النظام: تلقائي',
    themeResetManual: '🖥️ استخدام مظهر النظام',
    themeAutoAriaManual: 'رجّع المظهر ليتبع إعداد جهازك تلقائياً',
    themeAutoAriaActive: 'المظهر عم يتبع إعداد جهازك تلقائياً هلق',
    themeAutoToast: (mode) =>
      `تم ضبط المظهر ليتبع جهازك (${mode === 'dark' ? 'الوضع الداكن' : 'الوضع الفاتح'})`,
    sfxMutedChip: '🔇 الصوت مكتوم',
    sfxActiveChip: '🔊 الصوت شغّال',
    reduceEffectsOn: '🐢 تخفيف المؤثرات: شغّال',
    reduceEffectsOff: '✨ تخفيف المؤثرات: مطفّى',
    hapticsOn: '📳 الاهتزاز: شغّال',
    hapticsOff: '📴 الاهتزاز: مطفّى',
    hapticsOnAria: 'اهتزاز اللمس شغّال لأزرار الموبايل. اكبس لإيقافه.',
    hapticsOffAria: 'اهتزاز اللمس مطفّى. اكبس لتشغيله.',
    connectGoogleSync: '☁️ ربط مزامنة Google',
    openingGoogle: 'عم نفتح Google...',
    signOutBtn: 'تسجيل الخروج',
    googleErrorFallback: 'ما قدرنا نكمّل تسجيل الدخول عبر Google.',
    googleRedirectFallback: 'ما زبطت إعادة التوجيه لتسجيل دخول Google.',
    langTip: 'بيتعرف تلقائياً على العربية أو الإنجليزية من لغة جهازك (والافتراضي الإنجليزية).',
    shortcutTip: 'تلميح: اضغط Alt+Shift+T بأي وقت للتبديل بين الوضع الفاتح والداكن.',
    activeCefrLabel: 'مستوى CEFR المطلوب',
    statsAria: 'إحصائيات اللاعب الإجمالية',
    statTotalXp: 'إجمالي XP',
    statWeeklyWords: 'كلمات الأسبوع',
    statQuizzesPlayed: 'المسابقات',
    statBestQuizScore: 'أعلى علامة',
    statPronunciationStreak: 'سلسلة النطق',
    statSessionsCompleted: 'الجلسات المكتملة',
    badgesHeading: (earned, total) => `🏅 شارات النادي (${earned}/${total})`,
    badgesSubtitle: 'اجمع XP وكمّل المهام لتفتح كل الـ 12 شارة',
    badgeUnlocked: 'مفتوحة',
    badgeLocked: 'مقفولة',
    badgeCopy: {
      FIRST_WEEKLY_SESSION: { title: 'بداية الرحلة', criteria: 'كمّل جولة أسبوعية وحدة' },
      THREE_WEEKLY_SESSIONS: { title: 'ثلاثية الأسبوع', criteria: 'كمّل 3 جولات أسبوعية' },
      WEEKLY_WORDS_50: { title: 'بنّاء الكلمات', criteria: 'أتقن 50 كلمة أسبوعية' },
      WEEKLY_WORDS_200: { title: 'بطل الـ 200 كلمة', criteria: 'أتقن 200 كلمة أسبوعية' },
      QUIZ_FIRST_CLASH: { title: 'متحدّي المسابقات', criteria: 'كمّل مسابقة وحدة' },
      LIVE_QUIZ_HIGH_SCORE: { title: 'نجم البث المباشر', criteria: 'جيب 1,000+ نقطة بالمسابقات' },
      QUIZ_PERFECT_ROUND: { title: 'قنّاص الإجابات', criteria: 'وصل لدقة 90%+ بمسابقة' },
      CLUB_HOST_PRO: { title: 'مضيف النادي', criteria: 'استضف غرفة مسابقة مباشرة' },
      AUDIOBOOK_LISTENER: { title: 'مستمع القصص', criteria: 'خلّص فصل من قصة مسموعة' },
      STAGE_SPEAKER: { title: 'نجم المسرح', criteria: 'كمّل حوار تمثيلي أو تقييم نطق' },
      ARCADE_CHALLENGER: { title: 'لاعب الأركيد', criteria: 'خلّص جولة وحدة بالأركيد' },
      COMBO_STREAKER: { title: 'سلسلة 5× كومبو', criteria: 'وصل لـ 5 إجابات ورا بعض بالأركيد' },
    },
    activityHeading: 'سجل النشاط الأخير',
    activityCount: (count) => `${count} جلسة مسجّلة`,
    activityEmpty: 'كمّل مسابقات أو مهام أسبوعية أو جولات أركيد ليتسجّل نشاطك هون.',
    ptsUnit: 'نقطة',
    activityLabels: {
      QUIZ: 'ساحة المسابقات',
      PUZZLE: 'ورشة الكلمات',
      CARDS: 'ستوديو البطاقات',
      GUESSING: 'التابو والتمثيل',
      ROLEPLAY: 'مسرح المحادثة',
      SPEAKING: 'مختبر التحدّث',
      AUDIOBOOK: 'قصة مسموعة',
      WEEKLY_SESSION: 'مهمة أسبوعية',
      GAME: 'لعبة أركيد',
    },
  },
  progress: {
    cardAria: 'مؤشرات تطوّر اللغة وسجل النشاط',
    title: 'تقدّم اللغة والإنجازات',
    subtitle: (sessions, level, xpToNext) =>
      `${sessions} جلسة · الهدف ${level} · ${
        xpToNext > 0 ? `بقيان ${xpToNext.toLocaleString()} XP للمستوى الجاي` : 'فتحت أعلى مستوى CEFR!'
      }`,
    tabAria: 'طريقة عرض التقدّم',
    tabHistory: 'سجل النشاط',
    tabMilestones: 'إتقان المهارات',
    kpiAvgAccuracy: 'متوسط الدقة',
    kpiPeakScore: 'أعلى نتيجة',
    kpiWordsPracticed: 'كلمات تدرّبت عليها',
    kpiClubXp: 'نقاط النادي XP',
    emptyTitle: 'لسّا ما في جلسات مرسومة بالمخطط',
    emptyDesc:
      'خلّص جولة مسابقة كلاش، أو تحدّي تحدّث، أو فصل من قصة ثنائية اللغة ليطلع لك منحنى النقاط والدقة.',
    playQuizBtn: '⚡ العب مسابقة كلاش',
    readStoryBtn: '🎧 اسمع قصة',
    tooltipScore: (score) => `العلامة: ${score} نقطة`,
    tooltipAccWords: (acc, words) => `الدقة: ${acc}% · الكلمات: ${words}`,
    tooltipMastery: (pct, metric) => `الإتقان: ${pct}% · ${metric}`,
    cefrLadderTitle: 'سلّم مستويات CEFR',
    cefrLadderLegend: 'A1 (0 XP) · A2 (300 XP) · B1 (900 XP) · B2 (1,800 XP)',
    statusCompleted: 'مفتوح بالكامل',
    statusActive: 'شغّال حالياً',
    statusLocked: (xp) => `بيفتح عند ${xp} XP`,
    skillNames: {
      Vocabulary: { skill: 'المفردات', shortLabel: 'كلمات', unit: 'كلمة' },
      'Live Quizzes': { skill: 'المسابقات المباشرة', shortLabel: 'مسابقات', unit: 'مسابقة' },
      'Speaking & Roleplay': { skill: 'التحدّث والتمثيل', shortLabel: 'تحدّث', unit: 'جولة' },
      'Bilingual Stories': { skill: 'القصص الثنائية', shortLabel: 'قصص', unit: 'فصل' },
      'Arcade & Puzzles': { skill: 'الأركيد والألغاز', shortLabel: 'أركيد', unit: 'جولة' },
    },
  },
  teams: {
    ariaLabel: 'ترتيب الفرق العالمي',
    heading: 'ترتيب الفرق العالمي (أفضل 5)',
    liveMatchesSub: (count) => `في ${count} مباراة جماعية شغّالة مباشر هلق`,
    idleSub: 'مجموع النقاط المباشر عبر غرف الأركيد وأجراس الفرق',
    buzzerBtn: '🚨 الجرس',
    buzzerTitle: 'جرس النادي للفرق',
    buzzerPrompt: 'أول فريق بيكبس الجرس بياخد 5 ثواني ليجاوب!',
    hostMatchBtn: '🎮 استضف تحدّي',
    emptyPrompt: 'استضف مباراة أركيد أو مسابقة لتبلّشوا تجميع نقاط الفريق!',
    yourTeamTag: '(فريقك)',
    ptsUnit: 'نقطة',
    defaultTeamNames: {
      team_falcon: 'فريق الصقر',
      team_aurora: 'فريق أورورا',
      team_nova: 'فريق نوفا',
      team_cedar: 'فريق الأرز',
    },
  },
  views: {
    leaderboardTitle: '🏆 قائمة الشرف العالمية',
    leaderboardSubtitle: 'ترتيب الفرق المباشر وأبطال المسابقات والأركيد',
    individualChampions: 'أبطال الفردي',
    allModes: 'كل الأوضاع',
    modeLabels: {
      ALL: 'كل الأوضاع',
      LIVE_QUIZ: 'مسابقة مباشرة',
      SOLO_BLITZ: 'تحدي فردي',
      ARCADE: 'أركيد',
      ARCADE_TEAM: 'أركيد فرق',
    },
    noScoresForFilter: 'ما في علامات مسجّلة لهالتصنيف هلق. العب مسابقة أو أركيد لتتصدر القائمة!',
    accShort: (pct) => `دقة ${pct}%`,
    youTag: '(إنت)',
    dictionaryTitle: '📖 القاموس الثنائي اللغة',
    dictionarySubtitle: (count) => `${count} كلمة إنجليزي–عربي جاهزة للبحث بدون إنترنت`,
    dictionaryPlaceholder: 'ابحث بالإنجليزي أو العربي (مثلاً: evidence، مقهى، resilient)...',
    dictionaryAria: 'ابحث بالقاموس',
    showingWords: (visible, total) => `عرض ${visible} من أصل ${total} كلمة مطابقة`,
    loadMoreWords: (remaining) => `تحميل 40 كلمة إضافية (باقي ${remaining})`,
    curriculumTitle: '📅 تحدّي الـ 200 كلمة الأسبوعي',
    curriculumSubtitle: 'أسبوعين بمواضيع متنوّعة · 400 كلمة إنجليزي وعربي عبر 3 جولات قصصية',
    audiobooksTitle: '🎧 القصص الثنائية والفصول',
    audiobooksSubtitle: (books, chapters) =>
      `${books} قصص · ${chapters} فصل · اكبس على أي كلمة للترجمة الفورية`,
    cardsTitle: '🃏 ستوديو البطاقات التعليمية',
    cardsSubtitle: 'اكبس على أي بطاقة 3D لتقلب بين الإنجليزي والعربي والملاحظات',
    puzzlesTitle: '🧩 ورشة ألغاز الكلمات',
    puzzlesSubtitle: 'جمل متلخبطة، توصيل عبارات وتعبئة فراغات متجددة بكل جلسة',
    shufflePuzzlesBtn: '🎲 خلط الألغاز',
    guessingTitle: '🎭 لعبة التابو والتمثيل',
    guessingSubtitle: 'جولات تخمين سريعة مدتها 60 ثانية مع كلمات ممنوعة ودعم جرس الفرق',
    roleplayTitle: '🎙️ مسرح المحادثة والتمثيل',
    roleplaySubtitle: 'مثّل حوارات بين شخصيتين، جرّب مفاجآت القصة وتدرّب مع مدرّب النطق',
    speakingTitle: '🗣️ حلبة منافسات التحدّث',
    speakingSubtitle: 'تقييم فوري للنطق عبر المايك، مواضيع عشوائية متجددة وتحديات مباشرة بين اللاعبين',
    quizEyebrow: 'ساحة كاهوت المباشرة',
    quizHeroTitle: 'استضف غرف PIN وشرائح وتحدي فردي',
    quizHeroSubtitle: 'شرائح تعليمية، أسئلة صح وغلط، كتابة إجابات، تصويت مباشر وغرف محلية أو سحابية.',
    quizJoinByPinTitle: 'انضم برمز الغرفة PIN',
    quizRoomPinLabel: 'رمز الغرفة (PIN)',
    quizNicknameLabel: 'الاسم المستعار',
    quizJoinRoomBtn: 'ادخل الغرفة',
    quizCreateSlidesBtn: '✏️ صمّم مسابقة وشرائح',
    quizImportCsvBtn: '📥 استيراد ملف CSV',
    arcadeTitle: '🎮 صالة الأركيد التفاعلية',
    arcadeSubtitle: (gamesCount) =>
      `${gamesCount} لعبة (إنجليزي، عوالم روبلكس وعربي) · لعب فردي أو غرف فرق برمز PIN`,
    arcadeTeamBuzzerBtn: '🚨 جرس الفرق',
    chatChannelsTitle: (count) => `قنوات النادي (${count})`,
    chatAddClubBtn: '+ إضافة نادي',
    chatSendBtn: 'إرسال',
    cancelBtn: 'إلغاء',
    allChip: 'الكل',
    allWithCount: (count) => `الكل (${count})`,
  },
};

export function getUiStrings(lang: AppLanguage): UiStrings {
  return lang === 'ar' ? AR_STRINGS : EN_STRINGS;
}

export function formatRelTimeLocalized(ts: number | undefined, lang: AppLanguage): string {
  const value = Number(ts || 0);
  if (!value) return lang === 'ar' ? 'هلق' : 'just now';
  const diffSec = Math.max(0, Math.floor((Date.now() - value) / 1000));
  if (diffSec < 60) {
    return lang === 'ar' ? `من ${diffSec} ث` : `${diffSec}s ago`;
  }
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) {
    return lang === 'ar' ? `من ${diffMin} د` : `${diffMin}m ago`;
  }
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) {
    return lang === 'ar' ? `من ${diffHr} س` : `${diffHr}h ago`;
  }
  const diffDays = Math.floor(diffHr / 24);
  return lang === 'ar' ? `من ${diffDays} يوم` : `${diffDays}d ago`;
}
