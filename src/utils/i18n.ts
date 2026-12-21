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
    railLabels: Record<'home' | 'quiz' | 'arcade' | 'curriculum' | 'chat' | 'profile', string>;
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
    mistakesBtn: (count: number) => string;
    joinPinTitle: string;
    pinInputLabel: string;
    pinPlaceholder: string;
    joinBtn: string;
    joinPinHint: string;
    invalidPinToast: string;
    pinNotFoundToast: string;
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
      | 'chat',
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
  views: {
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
      'Live quizzes, detective mysteries, arcade worlds, bilingual stories, and club chat.',
    welcomeBack: (name) => `Welcome back, ${name}!`,
    signedInViaGoogle: (email) => `Signed in as ${email}`,
    continueToStudio: 'Continue →',
    restoringSession: 'Restoring session...',
    cloudTitle: 'Cloud Account',
    cloudDesc:
      'Sync XP, badges, progress, and live rooms across devices.',
    continueWithGoogle: 'Continue with Google',
    openingGoogle: 'Opening Google...',
    popupBlockedPreview: 'Popup blocked?',
    popupBlockedBrowser: 'Popups blocked?',
    openInNewTab: 'Open in New Tab ↗',
    fullPageSignIn: 'Sign In Full Page',
    retryPopup: 'Retry Popup',
    signInWithoutPopup: 'Full-page sign-in →',
    offlineClubTitle: 'Instant Guest Mode',
    offlineClubDesc:
      'Play solo or host local PIN rooms with no account required.',
    displayNameLabel: 'Display Name',
    displayNamePlaceholder: 'Maya, Omar, ليلى...',
    cefrLabel: 'Starting Level',
    enterStudioBtn: 'Enter Studio →',
    defaultOfflineName: 'Explorer',
    cloudAccountFallback: 'Cloud Account',
    popupErrorFallback:
      'Sign-in cancelled or blocked. Try Guest Mode below.',
    redirectErrorFallback:
      'Full-page sign-in failed. Try Guest Mode below.',
    sfxMuted: 'Muted',
    sfxOn: 'SFX On',
    sfxMuteAria: 'Mute sound effects',
    sfxEnableAria: 'Enable sound effects',
    cefrLabels: {
      A1: 'A1 · Beginner',
      A2: 'A2 · Elementary',
      B1: 'B1 · Intermediate',
      B2: 'B2 · Upper-Int',
    },
    offlineReadyLine: 'Works offline · 18.5K dictionary & audio cached',
    entryBadgeLine: 'EN ↔ AR Studio · Cloud or Offline',
    orDivider: 'or continue as guest',
    showcaseCards: [
      {
        id: 'quiz',
        image: '/assets/img_quiz_arena.jpg',
        tag: 'PIN ROOMS',
        title: 'Live Quiz Clash',
        desc: 'Host slides, polls & live quizzes',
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
        desc: 'Live mic scoring & 36 chapters',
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
      curriculum: 'Weekly 200-Word Quest',
      audiobooks: 'Bilingual Stories',
      chat: 'Club Lounge & Stickers',
      profile: 'Player Profile & Badges',
      puzzles: 'Word Forge Puzzles',
      cards: 'Flashcard Studio',
      guessing: 'Taboo & Charades',
      roleplay: 'Roleplay Stage',
      speaking: 'Speaking Clash Arena',
      dictionary: '18.5K Bilingual Dictionary',
      owner_visits: 'Owner Visitor Digest',
    },
  },
  sync: {
    onlineLabel: 'Online',
    syncingLabel: 'Syncing',
    offlineLabel: 'Offline',
    popoverTitle: 'Cloud Sync',
    roomStatusHeading: 'Active Room',
    cloudHealthHeading: 'Connection',
    networkOnline: 'Online',
    networkOffline: 'No Internet',
    firestoreReachable: 'Cloud Ready',
    firestoreUnreachable: 'Cloud Offline',
    accountSignedIn: 'Google Connected',
    accountGuest: 'Guest Mode',
    noActiveRoom: 'No room open.',
    activeRoomSummary: (kindLabel, pin, modeLabel) => `${kindLabel} · ${pin} · ${modeLabel}`,
    roomKindLabels: {
      QUIZ: 'Quiz',
      ARCADE: 'Arcade',
      SPEAKING: 'Speaking',
    },
    roomModeLocal: 'Local',
    roomModeCloud: 'Cloud',
    bridgedBadge: (pin) => `Bridged · PIN ${pin}`,
    lastSyncedLabel: (relTime) => `Synced ${relTime}`,
    activeSyncOpsBadge: (count) => `${count} pending write${count === 1 ? '' : 's'}`,
    reasonDescriptions: {
      BROWSER_OFFLINE: 'Offline. Local rooms keep working across tabs.',
      ACTIVE_WRITE: 'Syncing room changes...',
      PENDING_WRITES: 'Uploading local updates...',
      LOCAL_ROOM_ONLY: 'Local cross-tab room. Connect to Cloud for cross-device play.',
      LOCAL_BRIDGED_CLOUD: 'Local room synced live with Cloud.',
      CLOUD_ROOM_LIVE: 'Connected live across devices.',
      CLOUD_DISCONNECTED: 'Cloud unreachable. Retrying...',
      AUTH_INITIALIZING: 'Connecting to cloud session...',
      ACCOUNT_OFFLINE: 'Guest mode. Sign in with Google to sync across devices.',
      CLOUD_READY: 'Profile, scores, and rooms are synced.',
    },
    connectQuizToCloudBtn: 'Connect Quiz to Cloud',
    connectArcadeToCloudBtn: 'Connect Arcade to Cloud',
    openSpeakingBridgeHint: 'Use "Connect to Cloud" inside the Speaking Room banner.',
    signInForCloudBtn: 'Sign In with Google',
    recheckConnectionBtn: 'Recheck Connection',
    bridgeFailedFallback: 'Cloud bridge failed.',
    signInRequiredFallback: 'Sign in required.',
    closeBtnAria: 'Close sync details',
    buildPillAria: (statusLabel) => `Sync status: ${statusLabel}. View details.`,
    offlineCacheHeading: 'Offline Storage',
    idbReadyLabel: 'Vault Ready',
    idbUnavailableLabel: 'Memory Mode',
    swReadyLabel: 'Assets Cached',
    swWarmingLabel: 'Caching...',
    pendingQueueBadge: (count) => `${count} queued offline`,
    syncQueueNowBtn: 'Sync Queued Updates',
    queueFlushedToast: (count) => `Synced ${count} queued update${count === 1 ? '' : 's'}.`,
    offlineQueuedToast: 'Saved offline — will sync automatically.',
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
      'Host live Quiz & Arcade rooms, play 21 games, or sharpen your English daily.',
    startQuizCta: '⚡ Quiz Clash',
    openArcadeCta: '🎮 Arcade',
    cloudRoomBadge: '☁️ Cloud Room',
    localRoomBadge: '📡 Local Room',
    rejoinPrefix: (title) => `Rejoin ${title}`,
    rejoinRoomBtn: 'Rejoin →',
    dismissBookmarkAria: 'Dismiss room bookmark',
    liveQuizBannerTitle: (code, title) => `Quiz Room ${code} · ${title}`,
    liveQuizBannerSub: (status, count) => `${status} · ${count} connected`,
    returnToRoomBtn: 'Return →',
    hostArcadeBannerTitle: (code, title) => `Arcade Room ${code} · ${title}`,
    hostArcadeBannerSub: (status, count) => `${status} · ${count} players`,
    returnToArcadeBtn: 'Return →',
    todaysXpGoal: "Daily XP Goal",
    wordsCount: (count) => `${count} words`,
    badgesCount: (count) => `${count} badges`,
    xpSummaryLine: (xp, quizzes, quests) => `${xp} XP · ${quizzes} quizzes · ${quests} quests`,
    profileBtn: '👤 Profile',
    mistakesBtn: (count) => `📝 Mistakes (${count})`,
    joinPinTitle: 'Join Room',
    pinInputLabel: '6-character Room PIN',
    pinPlaceholder: '6-CHAR PIN',
    joinBtn: 'Join',
    joinPinHint: 'Quiz Clash & Arcade room PINs.',
    invalidPinToast: 'Enter a 6-character Room PIN.',
    pinNotFoundToast: 'Room PIN not found in Quiz or Arcade.',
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
      audiobooks: { title: 'Bilingual Stories', subtitle: '12 EN + AR stories · 36 chapters' },
      dictionary: { title: '18.5K Dictionary', subtitle: 'Categorized EN ↔ AR & US audio' },
      chat: { title: 'Club Lounge', subtitle: 'WhatsApp stickers & tap-to-translate' },
    },
    mistakesModalTitle: (count) => `📝 Mistakes & Review (${count})`,
    mistakesModalAria: 'Mistake review queue',
    clearAllBtn: 'Clear All',
    closeMistakesAria: 'Close mistakes modal',
    mistakesEmptyText:
      'No mistakes queued. Missed prompts appear here for quick review.',
    markReviewedBtn: '✓ Reviewed',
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
    hapticsOnAria: 'Haptics on. Tap to turn off.',
    hapticsOffAria: 'Haptics off. Tap to turn on.',
    connectGoogleSync: '☁️ Connect Google',
    openingGoogle: 'Opening Google...',
    signOutBtn: 'Sign Out',
    googleErrorFallback: 'Google sign-in failed.',
    googleRedirectFallback: 'Google redirect failed.',
    langTip: 'Auto-detects Arabic or English from your device.',
    shortcutTip: 'Shortcut: Alt+Shift+T toggles light/dark theme.',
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
    activityCount: (count) => `${count} ${count === 1 ? 'session' : 'sessions'} recorded`,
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
      `${sessions} ${sessions === 1 ? 'session' : 'sessions'} · Target ${level} · ${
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
  views: {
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
    guessingSubtitle: '60-second party guessing rounds with forbidden words',
    roleplayTitle: '🎙️ Roleplay Stage',
    roleplaySubtitle: 'Perform A/B dialogues, trigger plot twists & practice with Speech Coach',
    speakingTitle: '🗣️ Speaking Clash',
    speakingSubtitle: 'Live mic scoring, topic twists & head-to-head duels.',
    quizEyebrow: 'LIVE QUIZ ARENA',
    quizHeroTitle: 'PIN Rooms, Slides & Solo Blitz',
    quizHeroSubtitle: 'Slides, True/False, Type-Answer, Polls & live rooms.',
    quizJoinByPinTitle: 'Join by PIN',
    quizRoomPinLabel: 'Room PIN',
    quizNicknameLabel: 'Nickname',
    quizJoinRoomBtn: 'Join',
    quizCreateSlidesBtn: '✏️ New Quiz',
    quizImportCsvBtn: '📥 Import CSV',
    arcadeTitle: '🎮 Interactive Arcade',
    arcadeSubtitle: (gamesCount) =>
      `${gamesCount} EN, AR & Roblox games · Solo or team PIN rooms`,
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
    lightPill: 'الوضع الفاتح: مفعّل',
    darkPill: 'الوضع الداكن: مفعّل',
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
    pillArabicActive: 'اللغة: العربية',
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
      'غرف مسابقات وألغاز وأركيد وقصص ثنائية اللغة ودردشة النادي.',
    welcomeBack: (name) => `أهلاً، ${name}!`,
    signedInViaGoogle: (email) => `مسجّل كـ ${email}`,
    continueToStudio: 'متابعة ←',
    restoringSession: 'جارٍ استعادة الجلسة...',
    cloudTitle: 'الحساب السحابي',
    cloudDesc:
      'زامن النقاط والشارات والغرف عبر جميع أجهزتك.',
    continueWithGoogle: 'المتابعة بـ Google',
    openingGoogle: 'جارٍ الفتح...',
    popupBlockedPreview: 'النافذة محظورة؟',
    popupBlockedBrowser: 'النوافذ محظورة؟',
    openInNewTab: 'افتح بتبويب جديد ↗',
    fullPageSignIn: 'دخول بصفحة كاملة',
    retryPopup: 'أعد المحاولة',
    signInWithoutPopup: 'دخول مباشر ←',
    offlineClubTitle: 'دخول فوري كضيف',
    offlineClubDesc:
      'العب فردياً أو افتح غرف محلية بدون حساب.',
    displayNameLabel: 'الاسم',
    displayNamePlaceholder: 'ليث، مريم، Maya...',
    cefrLabel: 'المستوى الابتدائي',
    enterStudioBtn: 'ادخل الآن ←',
    defaultOfflineName: 'ضيف',
    cloudAccountFallback: 'حساب سحابي',
    popupErrorFallback:
      'أُلغي تسجيل الدخول أو حُظر. جرّب وضع الضيف بالأسفل.',
    redirectErrorFallback:
      'تعذّر تسجيل الدخول بصفحة كاملة. جرّب وضع الضيف بالأسفل.',
    sfxMuted: 'مكتوم',
    sfxOn: 'الصوت',
    sfxMuteAria: 'كتم المؤثرات الصوتية',
    sfxEnableAria: 'تشغيل المؤثرات الصوتية',
    cefrLabels: {
      A1: 'A1 · مبتدئ',
      A2: 'A2 · أساسي',
      B1: 'B1 · متوسط',
      B2: 'B2 · فوق المتوسط',
    },
    offlineReadyLine: 'يعمل بدون إنترنت · القاموس والصوتيات محفوظة',
    entryBadgeLine: 'ستوديو EN ↔ AR · سحابي أو محلي',
    orDivider: 'أو دخول كضيف',
    showcaseCards: [
      {
        id: 'quiz',
        image: '/assets/img_quiz_arena.jpg',
        tag: 'غرف PIN',
        title: 'مسابقات كلاش المباشرة',
        desc: 'شرائح تعليمية وتصويت ومسابقات مباشرة',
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
        desc: 'تقييم فوري للنطق و36 فصلاً قصصياً',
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
    hostAlertHeader: (roomCode) => `تنبيه المضيف · غرفة ${roomCode}`,
    hostAlertDismissAria: (msg) => `إخفاء التنبيه: ${msg}`,
    sfxMuted: 'مكتوم',
    sfxOn: 'الصوت مفعّل',
    sfxMuteAria: 'كتم المؤثرات الصوتية',
    sfxEnableAria: 'تشغيل المؤثرات الصوتية',
    sfxMuteTitle: 'المؤثرات الصوتية مفعّلة (اضغط للكتم)',
    sfxEnableTitle: 'المؤثرات الصوتية مكتومة (اضغط للتشغيل)',
    offlineExplorerStatus: 'وضع الضيف',
    cloudSyncedStatus: 'متصل بالسحابة',
    xpSuffix: 'نقطة',
    railLabels: {
      home: 'الرئيسية',
      quiz: 'المسابقة',
      arcade: 'الأركيد',
      curriculum: '200 كلمة',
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
      auth: 'مرحباً بك في LingoClub',
      home: 'ستوديو LingoClub للتحديات واللغات',
      quiz: 'ساحة المسابقات المباشرة',
      arcade: 'صالة الأركيد التفاعلية',
      curriculum: 'تحدي الـ 200 كلمة الأسبوعي',
      audiobooks: 'القصص الثنائية اللغة',
      chat: 'استراحة النادي والملصقات',
      profile: 'ملف اللاعب والشارات',
      puzzles: 'ألغاز صياغة الكلمات',
      cards: 'ستوديو البطاقات التعليمية',
      guessing: 'لعبة التابو والتمثيل',
      roleplay: 'مسرح المحادثة والتمثيل',
      speaking: 'حلبة منافسات التحدّث',
      dictionary: 'القاموس الثنائي 18.5 ألف كلمة',
      owner_visits: 'سجل زوّار الموقع (للمالك)',
    },
  },
  sync: {
    onlineLabel: 'متصل',
    syncingLabel: 'جارٍ المزامنة',
    offlineLabel: 'غير متصل',
    popoverTitle: 'المزامنة السحابية',
    roomStatusHeading: 'الغرفة النشطة',
    cloudHealthHeading: 'الاتصال',
    networkOnline: 'متصل',
    networkOffline: 'لا يوجد إنترنت',
    firestoreReachable: 'السحابة جاهزة',
    firestoreUnreachable: 'السحابة غير متاحة',
    accountSignedIn: 'Google متصل',
    accountGuest: 'وضع الضيف',
    noActiveRoom: 'لا توجد غرفة مفتوحة.',
    activeRoomSummary: (kindLabel, pin, modeLabel) => `${kindLabel} · ${pin} · ${modeLabel}`,
    roomKindLabels: {
      QUIZ: 'مسابقة',
      ARCADE: 'أركيد',
      SPEAKING: 'تحدّث',
    },
    roomModeLocal: 'محلية',
    roomModeCloud: 'سحابية',
    bridgedBadge: (pin) => `مربوطة · ${pin}`,
    lastSyncedLabel: (relTime) => `آخر مزامنة ${relTime}`,
    activeSyncOpsBadge: (count) => `${count} تحديث جارٍ`,
    reasonDescriptions: {
      BROWSER_OFFLINE: 'غير متصل. الغرف المحلية تستمر بالعمل.',
      ACTIVE_WRITE: 'جارٍ مزامنة الغرفة...',
      PENDING_WRITES: 'جارٍ رفع التحديثات...',
      LOCAL_ROOM_ONLY: 'غرفة محلية بين التبويبات. اربطها بالسحابة للعب عبر الأجهزة.',
      LOCAL_BRIDGED_CLOUD: 'غرفة محلية متزامنة مع السحابة.',
      CLOUD_ROOM_LIVE: 'متصلة مباشرة عبر الأجهزة.',
      CLOUD_DISCONNECTED: 'تعذّر الوصول للسحابة. جارٍ إعادة المحاولة...',
      AUTH_INITIALIZING: 'جارٍ الاتصال بالجلسة السحابية...',
      ACCOUNT_OFFLINE: 'وضع الضيف. سجّل بـ Google للمزامنة عبر الأجهزة.',
      CLOUD_READY: 'ملفك ونقاطك وغرفك متزامنة.',
    },
    connectQuizToCloudBtn: 'ربط المسابقة بالسحابة',
    connectArcadeToCloudBtn: 'ربط الأركيد بالسحابة',
    openSpeakingBridgeHint: 'استخدم زر "ربط بالسحابة" داخل غرفة التحدّث.',
    signInForCloudBtn: 'دخول بـ Google',
    recheckConnectionBtn: 'إعادة الفحص',
    bridgeFailedFallback: 'فشل الربط بالسحابة.',
    signInRequiredFallback: 'سجّل الدخول أولاً.',
    closeBtnAria: 'إغلاق تفاصيل المزامنة',
    buildPillAria: (statusLabel) => `حالة المزامنة: ${statusLabel}. عرض التفاصيل.`,
    offlineCacheHeading: 'التخزين المحلي',
    idbReadyLabel: 'الخزنة جاهزة',
    idbUnavailableLabel: 'ذاكرة مؤقتة',
    swReadyLabel: 'الملفات محفوظة',
    swWarmingLabel: 'جارٍ الحفظ...',
    pendingQueueBadge: (count) => `${count} معلّق أوفلاين`,
    syncQueueNowBtn: 'مزامنة المعلّق',
    queueFlushedToast: (count) => `تمت مزامنة ${count} تحديث.`,
    offlineQueuedToast: 'حُفظ أوفلاين — سيتزامن تلقائياً.',
  },
  pwa: {
    installBtn: 'تثبيت التطبيق',
    installAria: 'ثبّت تطبيق LingoClub للعب بدون إنترنت',
    iosTitle: 'تثبيت LingoClub على الآيفون والآيباد',
    iosSubtitle: 'أضف الستوديو للشاشة الرئيسية لتشغيله بملء الشاشة وبدون نت.',
    iosSteps: [
      'اضغط زر المشاركة (Share) في Safari.',
      'اختر "إضافة إلى الشاشة الرئيسية" (Add to Home Screen).',
      'اضغط "إضافة" لتشغيل LingoClub مع القاموس والصوتيات المحفوظة.',
    ],
    gotItBtn: 'حسناً',
    offlineReadyBadge: 'جاهز بدون إنترنت',
  },
  home: {
    streakBadge: (days) => `🔥 سلسلة ${days} يوم`,
    greeting: (name) => `مرحباً، ${name}!`,
    heroSubtitle:
      'استضف غرف مسابقات وأركيد، العب 21 لعبة، أو طوّر إنجليزيتك يومياً.',
    startQuizCta: '⚡ المسابقات',
    openArcadeCta: '🎮 الأركيد',
    cloudRoomBadge: '☁️ سحابية',
    localRoomBadge: '📡 محلية',
    rejoinPrefix: (title) => `ارجع إلى ${title}`,
    rejoinRoomBtn: 'ارجع ←',
    dismissBookmarkAria: 'إزالة اختصار الغرفة',
    liveQuizBannerTitle: (code, title) => `غرفة ${code} · ${title}`,
    liveQuizBannerSub: (status, count) => `${status} · ${count} متصل`,
    returnToRoomBtn: 'عودة ←',
    hostArcadeBannerTitle: (code, title) => `غرفة ${code} · ${title}`,
    hostArcadeBannerSub: (status, count) => `${status} · ${count} لاعب`,
    returnToArcadeBtn: 'عودة ←',
    todaysXpGoal: 'هدف اليوم',
    wordsCount: (count) => `${count} كلمة`,
    badgesCount: (count) => `${count} شارة`,
    xpSummaryLine: (xp, quizzes, quests) => `${xp} نقطة · ${quizzes} مسابقة · ${quests} مهمة`,
    profileBtn: '👤 ملفي',
    mistakesBtn: (count) => `📝 الأخطاء (${count})`,
    joinPinTitle: 'انضم لغرفة',
    pinInputLabel: 'رمز الغرفة من 6 خانات',
    pinPlaceholder: 'رمز من 6 خانات',
    joinBtn: 'دخول',
    joinPinHint: 'رموز غرف المسابقات والأركيد.',
    invalidPinToast: 'أدخل رمز غرفة مكوّناً من 6 أحرف أو أرقام.',
    pinNotFoundToast: 'لم يُعثر على غرفة بهذا الرمز في المسابقات أو الأركيد.',
    todaysQuestsHeading: 'مهام اليوم',
    questsDoneBadge: (done, total) => `مكتمل ${done}/${total}`,
    questDoneBadge: '✓ مكتملة',
    questPlayAgainBtn: 'العب مجدداً',
    questGoBtn: 'ابدأ ←',
    questsCopy: {
      quest_daily_xp: {
        title: 'سباق النقاط اليومي',
        description: 'اجمع 250 XP اليوم من أي قسم',
      },
      quest_speaking_turn: {
        title: 'تحدّي التحدّث',
        description: 'أكمل جولة تحدّث أو حوار تمثيلي اليوم',
      },
      quest_brain_mix: {
        title: 'ثنائي النادي السريع',
        description: 'العب جولتين من المسابقة أو الألغاز أو الأركيد اليوم',
      },
    },
    exploreStudiosHeading: 'استكشف الأقسام',
    modesCountLabel: '11 وضعاً تفاعلياً',
    modeTiles: {
      quiz: { title: 'ساحة المسابقات', subtitle: 'استضافة غرف PIN وتحدٍ فردي سريع' },
      arcade: { title: 'الأركيد التفاعلي', subtitle: '21 لعبة عربية وإنجليزية وروبلكس' },
      guessing: { title: 'التابو والتمثيل', subtitle: 'تخمين كلمات جماعي ممتع' },
      puzzles: { title: 'ورشة الكلمات', subtitle: 'ترتيب جمل وتوصيل وملء فراغات' },
      roleplay: { title: 'مسرح المحادثة', subtitle: 'تمثيل حوارات ومدرّب نطق' },
      speaking: { title: 'حلبة التحدّث', subtitle: 'منافسات كلام بمواضيع عشوائية' },
      curriculum: { title: 'تحدّي 200 كلمة', subtitle: '400 كلمة مختارة في 3 جولات' },
      cards: { title: 'ستوديو البطاقات', subtitle: 'بطاقات 3D ومنشئ مجموعات خاص' },
      audiobooks: { title: 'القصص المسموعة', subtitle: '12 قصة · 36 فصلاً ثنائي اللغة' },
      dictionary: { title: 'القاموس 18.5 ألف', subtitle: 'تصنيفات ونطق أمريكي وفلترة سريعة' },
      chat: { title: 'استراحة النادي', subtitle: 'دردشة النادي وملصقات وترجمة فورية' },
    },
    mistakesModalTitle: (count) => `📝 الأخطاء والمراجعة (${count})`,
    mistakesModalAria: 'قائمة مراجعة الأخطاء',
    clearAllBtn: 'مسح الكل',
    closeMistakesAria: 'إغلاق نافذة الأخطاء',
    mistakesEmptyText:
      'لا توجد أخطاء الآن. أي سؤال تفوّته يظهر هنا للمراجعة السريعة.',
    markReviewedBtn: '✓ تمّت المراجعة',
    pickedLabel: (answer) => `(اخترت: ${answer})`,
    speakAnswerAria: (answer) => `اسمع لفظ الإجابة الصحيحة ${answer}`,
  },
  profile: {
    pageTitle: '👤 ملف اللاعب',
    offlineModeSubtitle: 'وضع الضيف (محفوظ في هذا المتصفح)',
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
    xpToNextRank: (current, next) => `${current} / ${next} XP للمستوى التالي`,
    maxRankAchieved: (current) => `${current} XP · بلغت أعلى مستوى!`,
    displayNameLabel: 'اسم العرض',
    displayNamePlaceholder: 'اسمك أو لقبك في النادي',
    saveBtn: 'حفظ',
    settingsLabel: 'المظهر واللغة والصوت والمزامنة',
    themeResetAuto: '🖥️ مظهر النظام: تلقائي',
    themeResetManual: '🖥️ استخدام مظهر النظام',
    themeAutoAriaManual: 'إعادة المظهر ليتبع إعدادات جهازك تلقائياً',
    themeAutoAriaActive: 'المظهر يتبع إعدادات جهازك تلقائياً',
    themeAutoToast: (mode) =>
      `ضُبط المظهر ليتبع جهازك (${mode === 'dark' ? 'الوضع الداكن' : 'الوضع الفاتح'})`,
    sfxMutedChip: '🔇 الصوت مكتوم',
    sfxActiveChip: '🔊 الصوت مفعّل',
    reduceEffectsOn: '🐢 تخفيف المؤثرات: مفعّل',
    reduceEffectsOff: '✨ تخفيف المؤثرات: متوقف',
    hapticsOn: '📳 الاهتزاز: مفعّل',
    hapticsOff: '📴 الاهتزاز: متوقف',
    hapticsOnAria: 'اهتزاز اللمس مفعّل. اضغط لإيقافه.',
    hapticsOffAria: 'اهتزاز اللمس متوقف. اضغط لتفعيله.',
    connectGoogleSync: '☁️ ربط حساب Google',
    openingGoogle: 'جارٍ الفتح...',
    signOutBtn: 'تسجيل الخروج',
    googleErrorFallback: 'تعذّر تسجيل الدخول عبر Google.',
    googleRedirectFallback: 'تعذّرت إعادة التوجيه لتسجيل الدخول.',
    langTip: 'يتعرف تلقائياً على العربية أو الإنجليزية من لغة جهازك.',
    shortcutTip: 'اختصار: Alt+Shift+T للتبديل بين الوضع الفاتح والداكن.',
    activeCefrLabel: 'مستوى CEFR المستهدف',
    statsAria: 'إحصائيات اللاعب الإجمالية',
    statTotalXp: 'إجمالي XP',
    statWeeklyWords: 'كلمات الأسبوع',
    statQuizzesPlayed: 'المسابقات',
    statBestQuizScore: 'أعلى نتيجة',
    statPronunciationStreak: 'سلسلة النطق',
    statSessionsCompleted: 'الجلسات المكتملة',
    badgesHeading: (earned, total) => `🏅 شارات النادي (${earned}/${total})`,
    badgesSubtitle: 'اجمع XP وأكمل المهام لفتح الشارات الاثنتي عشرة',
    badgeUnlocked: 'مفتوحة',
    badgeLocked: 'مقفولة',
    badgeCopy: {
      FIRST_WEEKLY_SESSION: { title: 'بداية الرحلة', criteria: 'أكمل جولة أسبوعية واحدة' },
      THREE_WEEKLY_SESSIONS: { title: 'ثلاثية الأسبوع', criteria: 'أكمل 3 جولات أسبوعية' },
      WEEKLY_WORDS_50: { title: 'بنّاء الكلمات', criteria: 'أتقن 50 كلمة أسبوعية' },
      WEEKLY_WORDS_200: { title: 'بطل الـ 200 كلمة', criteria: 'أتقن 200 كلمة أسبوعية' },
      QUIZ_FIRST_CLASH: { title: 'متحدّي المسابقات', criteria: 'أكمل مسابقة واحدة' },
      LIVE_QUIZ_HIGH_SCORE: { title: 'نجم البث المباشر', criteria: 'حقق 1,000+ نقطة في المسابقات' },
      QUIZ_PERFECT_ROUND: { title: 'قنّاص الإجابات', criteria: 'حقق دقة 90%+ في مسابقة' },
      CLUB_HOST_PRO: { title: 'مضيف النادي', criteria: 'استضف غرفة مسابقة مباشرة' },
      AUDIOBOOK_LISTENER: { title: 'مستمع القصص', criteria: 'أكمل فصلاً من قصة مسموعة' },
      STAGE_SPEAKER: { title: 'نجم المسرح', criteria: 'أكمل حواراً تمثيلياً أو تقييم نطق' },
      ARCADE_CHALLENGER: { title: 'لاعب الأركيد', criteria: 'أكمل جولة واحدة في الأركيد' },
      COMBO_STREAKER: { title: 'سلسلة 5× كومبو', criteria: 'حقق 5 إجابات متتالية في الأركيد' },
    },
    activityHeading: 'سجل النشاط الأخير',
    activityCount: (count) => `${count} جلسة مسجّلة`,
    activityEmpty: 'أكمل المسابقات أو المهام أو جولات الأركيد ليظهر نشاطك هنا.',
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
        xpToNext > 0 ? `متبقٍ ${xpToNext.toLocaleString()} XP للمستوى التالي` : 'فتحت أعلى مستوى CEFR!'
      }`,
    tabAria: 'طريقة عرض التقدّم',
    tabHistory: 'سجل النشاط',
    tabMilestones: 'إتقان المهارات',
    kpiAvgAccuracy: 'متوسط الدقة',
    kpiPeakScore: 'أعلى نتيجة',
    kpiWordsPracticed: 'كلمات مدرّبة',
    kpiClubXp: 'نقاط النادي XP',
    emptyTitle: 'لا توجد جلسات مسجّلة بعد',
    emptyDesc:
      'أكمل جولة مسابقة أو تحدّي تحدّث أو فصلاً قصصياً لعرض منحنى التقدّم.',
    playQuizBtn: '⚡ ابدأ مسابقة',
    readStoryBtn: '🎧 استمع لقصة',
    tooltipScore: (score) => `النتيجة: ${score} نقطة`,
    tooltipAccWords: (acc, words) => `الدقة: ${acc}% · الكلمات: ${words}`,
    tooltipMastery: (pct, metric) => `الإتقان: ${pct}% · ${metric}`,
    cefrLadderTitle: 'سلّم مستويات CEFR',
    cefrLadderLegend: 'A1 (0 XP) · A2 (300 XP) · B1 (900 XP) · B2 (1,800 XP)',
    statusCompleted: 'مكتمل',
    statusActive: 'نشط حالياً',
    statusLocked: (xp) => `يُفتح عند ${xp} XP`,
    skillNames: {
      Vocabulary: { skill: 'المفردات', shortLabel: 'كلمات', unit: 'كلمة' },
      'Live Quizzes': { skill: 'المسابقات المباشرة', shortLabel: 'مسابقات', unit: 'مسابقة' },
      'Speaking & Roleplay': { skill: 'التحدّث والتمثيل', shortLabel: 'تحدّث', unit: 'جولة' },
      'Bilingual Stories': { skill: 'القصص الثنائية', shortLabel: 'قصص', unit: 'فصل' },
      'Arcade & Puzzles': { skill: 'الأركيد والألغاز', shortLabel: 'أركيد', unit: 'جولة' },
    },
  },
  views: {
    dictionaryTitle: '📖 القاموس الثنائي اللغة',
    dictionarySubtitle: (count) => `${count} كلمة إنجليزي–عربي جاهزة للبحث بدون إنترنت`,
    dictionaryPlaceholder: 'ابحث بالإنجليزية أو العربية (مثال: evidence، مقهى، resilient)...',
    dictionaryAria: 'ابحث في القاموس',
    showingWords: (visible, total) => `عرض ${visible} من أصل ${total} كلمة مطابقة`,
    loadMoreWords: (remaining) => `تحميل 40 كلمة إضافية (متبقٍ ${remaining})`,
    curriculumTitle: '📅 تحدّي الـ 200 كلمة الأسبوعي',
    curriculumSubtitle: 'أسبوعان بمواضيع متنوّعة · 400 كلمة عبر 3 جولات قصصية',
    audiobooksTitle: '🎧 القصص الثنائية والفصول',
    audiobooksSubtitle: (books, chapters) =>
      `${books} ${books >= 11 ? 'قصة' : 'قصص'} · ${chapters} فصلاً · اضغط على أي كلمة للترجمة الفورية`,
    cardsTitle: '🃏 ستوديو البطاقات التعليمية',
    cardsSubtitle: 'اضغط على أي بطاقة 3D للقلب بين الإنجليزية والعربية والملاحظات',
    puzzlesTitle: '🧩 ورشة ألغاز الكلمات',
    puzzlesSubtitle: 'ترتيب جمل وتوصيل عبارات وملء فراغات متجددة',
    shufflePuzzlesBtn: '🎲 خلط الألغاز',
    guessingTitle: '🎭 لعبة التابو والتمثيل',
    guessingSubtitle: 'جولات تخمين سريعة مدتها 60 ثانية مع كلمات ممنوعة',
    roleplayTitle: '🎙️ مسرح المحادثة والتمثيل',
    roleplaySubtitle: 'مثّل حوارات بين شخصيتين، جرّب مفاجآت القصة وتدرّب مع مدرّب النطق',
    speakingTitle: '🗣️ حلبة التحدّث',
    speakingSubtitle: 'تقييم فوري للنطق ومنافسات مباشرة بين اللاعبين.',
    quizEyebrow: 'ساحة المسابقات المباشرة',
    quizHeroTitle: 'غرف PIN وشرائح وتحدّي فردي',
    quizHeroSubtitle: 'شرائح، صح وخطأ، كتابة إجابات، تصويت وغرف مباشرة.',
    quizJoinByPinTitle: 'دخول برمز PIN',
    quizRoomPinLabel: 'رمز الغرفة',
    quizNicknameLabel: 'الاسم',
    quizJoinRoomBtn: 'دخول',
    quizCreateSlidesBtn: '✏️ اختبار جديد',
    quizImportCsvBtn: '📥 استيراد CSV',
    arcadeTitle: '🎮 الأركيد التفاعلي',
    arcadeSubtitle: (gamesCount) =>
      `${gamesCount} لعبة عربي وإنجليزي وروبلكس · فردي أو فرق`,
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
  if (!value) return lang === 'ar' ? 'الآن' : 'just now';
  const diffSec = Math.max(0, Math.floor((Date.now() - value) / 1000));
  if (diffSec < 60) {
    return lang === 'ar' ? `منذ ${diffSec} ث` : `${diffSec}s ago`;
  }
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) {
    return lang === 'ar' ? `منذ ${diffMin} د` : `${diffMin}m ago`;
  }
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) {
    return lang === 'ar' ? `منذ ${diffHr} س` : `${diffHr}h ago`;
  }
  const diffDays = Math.floor(diffHr / 24);
  return lang === 'ar' ? `منذ ${diffDays} يوم` : `${diffDays}d ago`;
}
