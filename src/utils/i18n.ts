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
    sfxMuted: string;
    sfxOn: string;
    sfxMuteAria: string;
    sfxEnableAria: string;
  };
  nav: {
    railAria: string;
    mobileAria: string;
    homeAria: string;
    backToHomeAria: string;
    backArrow: string;
    cefrSelectAria: string;
    teamBuzzerAria: string;
    teamBuzzerTitle: string;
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
    closeBtnAria: string;
    buildPillAria: (statusLabel: string) => string;
  };
  profile: {
    settingsLabel: string;
    themeResetAuto: string;
    themeResetManual: string;
    langTip: string;
    shortcutTip: string;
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
    sfxMuted: 'Muted',
    sfxOn: 'SFX On',
    sfxMuteAria: 'Mute game sound effects',
    sfxEnableAria: 'Enable game sound effects',
  },
  nav: {
    railAria: 'Primary navigation rail',
    mobileAria: 'Mobile navigation',
    homeAria: 'LingoClub Home',
    backToHomeAria: 'Back to Home',
    backArrow: '←',
    cefrSelectAria: 'Active CEFR level',
    teamBuzzerAria: 'Open Team Fast-Buzz Arena',
    teamBuzzerTitle: 'Team Buzzer',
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
    reasonDescriptions: {
      BROWSER_OFFLINE: 'Your device is offline. Local rooms continue working across tabs until connection returns.',
      ACTIVE_WRITE: 'Syncing room state with Firebase Cloud right now...',
      PENDING_WRITES: 'Uploading local updates to Firebase Cloud...',
      LOCAL_ROOM_ONLY: 'Running as a Local cross-tab room only. Connect this room to Firebase Cloud for cross-device play.',
      LOCAL_BRIDGED_CLOUD: 'Local room is bridged and synced live with Firebase Cloud.',
      CLOUD_ROOM_LIVE: 'Connected live to Firebase Cloud with real-time updates.',
      CLOUD_DISCONNECTED: 'Unable to reach Firebase Cloud servers. Reconnecting automatically...',
      AUTH_INITIALIZING: 'Connecting to Firebase authentication and cloud session...',
      ACCOUNT_OFFLINE: 'Signed in as Local Explorer. Sign in with Google to sync rooms to Firebase Cloud.',
      CLOUD_READY: 'Connected to Firebase Cloud. Profile, scores, and rooms are synced.',
    },
    connectQuizToCloudBtn: 'Connect Quiz Room to Cloud',
    connectArcadeToCloudBtn: 'Connect Arcade Room to Cloud',
    openSpeakingBridgeHint: 'Use "Connect Room to Cloud" inside the Speaking Room banner to bridge it.',
    signInForCloudBtn: 'Sign In with Google for Cloud Sync',
    recheckConnectionBtn: 'Recheck Cloud Connection',
    closeBtnAria: 'Close sync details',
    buildPillAria: (statusLabel) => `Firebase Cloud sync status: ${statusLabel}. Open connection details.`,
  },
  profile: {
    settingsLabel: 'Appearance, Language, Audio & Sync',
    themeResetAuto: '🖥️ System Theme: Auto',
    themeResetManual: '🖥️ Use System Theme',
    langTip: 'Auto-detects Arabic or English from your device language (defaults to English).',
    shortcutTip: 'Tip: Press Alt+Shift+T anytime to switch between light and dark mode.',
  },
};

const AR_STRINGS: UiStrings = {
  theme: {
    lightShort: 'فاتح',
    darkShort: 'داكن',
    lightPill: 'الوضع الفاتح: مفعل',
    darkPill: 'الوضع الداكن: مفعل',
    darkEnabledAnnouncement: 'تم تفعيل الوضع الداكن.',
    lightEnabledAnnouncement: 'تم تفعيل الوضع الفاتح.',
    buildAriaLabel: (current, target, manual) => {
      const curLabel = current === 'dark' ? 'الوضع الداكن' : 'الوضع الفاتح';
      const targetLabel = target === 'dark' ? 'الوضع الداكن' : 'الوضع الفاتح';
      const source = manual ? 'تفضيل محفوظ' : 'يتبع النظام';
      return `تبديل مظهر الألوان: الحالي ${curLabel} (${source}). التبديل إلى ${targetLabel}.`;
    },
    buildTooltip: (target) =>
      target === 'dark' ? 'التبديل إلى الوضع الداكن (Alt+Shift+T)' : 'التبديل إلى الوضع الفاتح (Alt+Shift+T)',
  },
  language: {
    shortToggleLabel: 'EN',
    englishName: 'English',
    arabicName: 'العربية',
    pillEnglishActive: 'Language: English',
    pillArabicActive: 'اللغة: العربية',
    autoSystemLabel: '🌐 لغة النظام: تلقائي',
    manualResetLabel: '🌐 استخدام لغة النظام',
    systemToast: (lang) =>
      `تم ضبط اللغة لتتبع إعدادات جهازك (${lang === 'ar' ? 'العربية' : 'الإنجليزية'})`,
    buildAriaLabel: (current, manual) => {
      const curName = current === 'ar' ? 'العربية' : 'الإنجليزية';
      const nextName = current === 'ar' ? 'الإنجليزية' : 'العربية';
      const source = manual ? 'تفضيل محفوظ' : 'تتبع لغة النظام';
      return `تبديل لغة الواجهة: الحالية ${curName} (${source}). التبديل إلى ${nextName}.`;
    },
    buildTooltip: (current) =>
      current === 'ar' ? 'Switch interface language to English' : 'التبديل إلى اللغة العربية',
  },
  auth: {
    studioName: 'ستوديو LingoClub',
    utilitySubtitle: 'تعلّم الإنجليزية والعربية بأسلوب تفاعلي جماعي',
    heroEyebrow: 'LINGOCLUB STUDIO',
    heroTitle: 'العب ونافس وطوّر لغتك الإنجليزية',
    heroSubtitle:
      'غرف مسابقات مباشرة، ألغاز تحرٍّ، ألعاب أركيد وروبلكس بالعربية والإنجليزية، قصص ثنائية اللغة وملصقات النادي.',
    welcomeBack: (name) => `أهلاً بعودتك، ${name}!`,
    signedInViaGoogle: (email) => `تم تسجيل الدخول عبر Google (${email})`,
    continueToStudio: 'المتابعة إلى الستوديو ←',
    cloudTitle: 'الحساب السحابي (مزامنة Firebase)',
    cloudDesc:
      'احفظ نقاط XP والشارات وتقدّم مسار 200 كلمة وغرف اللعب الجماعي المباشر عبر أجهزتك.',
    continueWithGoogle: 'المتابعة باستخدام Google',
    openingGoogle: 'جارٍ فتح تسجيل دخول Google...',
    popupBlockedPreview: 'هل حُظرت النافذة المنبثقة في المعاينة؟',
    popupBlockedBrowser: 'هل يمنع المتصفح النوافذ المنبثقة؟',
    openInNewTab: 'افتح في تبويب جديد لتسجيل الدخول ↗',
    fullPageSignIn: 'استخدم تسجيل الدخول بصفحة كاملة',
    retryPopup: 'إعادة المحاولة',
    signInWithoutPopup: 'تسجيل الدخول بدون نافذة منبثقة ←',
    offlineClubTitle: 'نادي اللعب المحلي الفوري',
    offlineClubDesc:
      'العب بمفردك أو استضف غرف مسابقات برمز PIN وألعاب فرق وأزرار سرعة محلية بدون حساب.',
    displayNameLabel: 'اسم العرض الخاص بك',
    displayNamePlaceholder: 'مثال: ليث، مريم، Maya...',
    cefrLabel: 'اختر مستوى CEFR الابتدائي',
    enterStudioBtn: 'ادخل الستوديو الآن ←',
    sfxMuted: 'صامت',
    sfxOn: 'الصوت مفعل',
    sfxMuteAria: 'كتم المؤثرات الصوتية',
    sfxEnableAria: 'تفعيل المؤثرات الصوتية',
  },
  nav: {
    railAria: 'شريط التنقل الرئيسي',
    mobileAria: 'شريط التنقل السفلي',
    homeAria: 'الصفحة الرئيسية لـ LingoClub',
    backToHomeAria: 'العودة إلى الرئيسية',
    backArrow: '→',
    cefrSelectAria: 'مستوى CEFR النشط',
    teamBuzzerAria: 'فتح ساحة الجرس السريع للفرق',
    teamBuzzerTitle: 'جرس الفرق',
    sfxMuted: 'صامت',
    sfxOn: 'الصوت مفعل',
    sfxMuteAria: 'كتم المؤثرات الصوتية',
    sfxEnableAria: 'تفعيل المؤثرات الصوتية',
    sfxMuteTitle: 'المؤثرات الصوتية مفعّلة (انقر للكتم)',
    sfxEnableTitle: 'المؤثرات الصوتية مكتومة (انقر للتفعيل)',
    offlineExplorerStatus: 'متصفح محلي',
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
      auth: 'مرحباً بك في LingoClub',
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
    },
  },
  sync: {
    onlineLabel: 'متصل',
    syncingLabel: 'جارٍ المزامنة',
    offlineLabel: 'غير متصل',
    popoverTitle: 'مزامنة الغرفة مع سحابة Firebase',
    roomStatusHeading: 'حالة الغرفة النشطة',
    cloudHealthHeading: 'حالة سحابة Firebase',
    networkOnline: 'الإنترنت متصل',
    networkOffline: 'لا يوجد إنترنت',
    firestoreReachable: 'سحابة Firebase جاهزة',
    firestoreUnreachable: 'تعذّر الوصول للسحابة',
    accountSignedIn: 'مسجّل عبر Google',
    accountGuest: 'وضع اللعب المحلي',
    noActiveRoom: 'لا توجد غرفة جماعية مفتوحة حالياً.',
    activeRoomSummary: (kindLabel, pin, modeLabel) => `${kindLabel} · رمز ${pin} (${modeLabel})`,
    roomKindLabels: {
      QUIZ: 'غرفة المسابقة',
      ARCADE: 'غرفة الأركيد',
      SPEAKING: 'غرفة التحدّث',
    },
    roomModeLocal: 'غرفة محلية',
    roomModeCloud: 'سحابة Firebase',
    bridgedBadge: (pin) => `مربوطة بسحابة PIN ${pin}`,
    reasonDescriptions: {
      BROWSER_OFFLINE: 'جهازك غير متصل بالإنترنت. تستمر الغرف المحلية بالعمل بين التبويبات حتى عودة الاتصال.',
      ACTIVE_WRITE: 'جارٍ مزامنة بيانات الغرفة مع سحابة Firebase الآن...',
      PENDING_WRITES: 'جارٍ رفع التحديثات المحلية إلى سحابة Firebase...',
      LOCAL_ROOM_ONLY: 'تعمل كغرفة محلية بين التبويبات فقط. اربط الغرفة بسحابة Firebase للعب عبر الأجهزة.',
      LOCAL_BRIDGED_CLOUD: 'الغرفة المحلية مربوطة ومزامنة مباشرة مع سحابة Firebase.',
      CLOUD_ROOM_LIVE: 'متصلة مباشرة بسحابة Firebase مع تحديثات فورية.',
      CLOUD_DISCONNECTED: 'يتعذر الوصول إلى خوادم Firebase Cloud. جارٍ إعادة الاتصال تلقائياً...',
      AUTH_INITIALIZING: 'جارٍ الاتصال بجلسة Firebase السحابية...',
      ACCOUNT_OFFLINE: 'أنت في وضع المتصفح المحلي. سجّل الدخول بحساب Google لمزامنة الغرف مع السحابة.',
      CLOUD_READY: 'متصل بسحابة Firebase. يتم حفظ الملف الشخصي والنتائج والغرف سحابياً.',
    },
    connectQuizToCloudBtn: 'ربط غرفة المسابقة بالسحابة',
    connectArcadeToCloudBtn: 'ربط غرفة الأركيد بالسحابة',
    openSpeakingBridgeHint: 'استخدم زر "ربط الغرفة بالسحابة" داخل شريط غرفة التحدّث للترقية.',
    signInForCloudBtn: 'سجّل الدخول بـ Google للمزامنة السحابية',
    recheckConnectionBtn: 'إعادة فحص الاتصال السحابي',
    closeBtnAria: 'إغلاق تفاصيل المزامنة',
    buildPillAria: (statusLabel) => `حالة المزامنة مع سحابة Firebase: ${statusLabel}. افتح تفاصيل الاتصال.`,
  },
  profile: {
    settingsLabel: 'المظهر، اللغة، الصوت والمزامنة',
    themeResetAuto: '🖥️ مظهر النظام: تلقائي',
    themeResetManual: '🖥️ استخدام مظهر النظام',
    langTip: 'يتعرف تلقائياً على العربية أو الإنجليزية من لغة جهازك (والافتراضي الإنجليزية).',
    shortcutTip: 'تلميح: اضغط Alt+Shift+T في أي وقت للتبديل بين الوضع الفاتح والداكن.',
  },
};

export function getUiStrings(lang: AppLanguage): UiStrings {
  return lang === 'ar' ? AR_STRINGS : EN_STRINGS;
}
