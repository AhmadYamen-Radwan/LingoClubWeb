import { AppRoute, DifficultyLevel } from '../types';
import {
  ACTIVITY_LABELS,
  CEFR_LABELS,
  DIFFICULTY_CONFIG,
  LINGO_BADGES,
  LingoBadge,
  VOCAB_DOMAIN_LABELS,
} from './constants';

export type UiLanguage = 'en' | 'ar';

export const UI_LANGUAGE_STORAGE_KEY = 'lingoclub_ui_lang_v1';

export function normalizeStoredUiLanguage(raw: string | null | undefined): UiLanguage | null {
  if (!raw) return null;
  const clean = String(raw).trim().toLowerCase();
  if (clean === 'ar' || clean === 'ar-sy' || clean === 'sy') return 'ar';
  if (clean === 'en' || clean === 'en-us' || clean === 'en-gb') return 'en';
  return null;
}

export function resolveInitialUiLanguage(
  searchString: string | null | undefined,
  storedRaw: string | null | undefined
): UiLanguage {
  if (searchString) {
    try {
      const params = new URLSearchParams(searchString);
      const fromQuery = normalizeStoredUiLanguage(params.get('lang'));
      if (fromQuery) return fromQuery;
    } catch {
      // Ignore malformed query string
    }
  }
  return normalizeStoredUiLanguage(storedRaw) ?? 'en';
}

export function getNextUiLanguage(current: UiLanguage): UiLanguage {
  return current === 'ar' ? 'en' : 'ar';
}

export function bi(lang: UiLanguage, en: string, arSy: string): string {
  return lang === 'ar' ? arSy : en;
}

export const ROUTE_TITLES_AR: Record<AppRoute, string> = {
  auth: 'أهلاً وسهلاً فيك بـ LingoClub',
  home: 'استوديو LingoClub للّعب والحكي',
  quiz: 'تحدّي الأسئلة المباشر',
  arcade: 'الأركيد التفاعلي',
  leaderboard: 'لوحة الصدارة العالمية',
  curriculum: 'تحدّي الـ 200 كلمة الأسبوعي',
  audiobooks: 'قصص ثنائية اللغة',
  chat: 'صالة النادي والملصقات',
  profile: 'ملف اللاعب والأوسمة',
  puzzles: 'ألغاز تركيب الكلمات',
  cards: 'استوديو البطاقات',
  guessing: 'تحدّي التمثيل والتلميح',
  roleplay: 'مسرح الحوار والتمثيل',
  speaking: 'ساحة تحدّي الحكي',
  voice: 'استوديو تدريب النطق والصوت',
  dictionary: 'قاموس 18.6 ألف كلمة',
};

export const ROUTE_TITLES_EN: Record<AppRoute, string> = {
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
  voice: 'Voice Training Studio',
  dictionary: '18.6K Bilingual Dictionary',
};

export function getRouteTitle(route: AppRoute, lang: UiLanguage): string {
  return lang === 'ar' ? ROUTE_TITLES_AR[route] : ROUTE_TITLES_EN[route];
}

export const RAIL_LABELS_AR: Partial<Record<AppRoute, string>> = {
  home: 'الرئيسية',
  quiz: 'مسابقة',
  arcade: 'أركيد',
  curriculum: '200 كلمة',
  leaderboard: 'الصدارة',
  chat: 'الصالة',
  profile: 'ملفي',
};

export const CEFR_LABELS_AR: Record<string, string> = {
  A1: 'A1 · مبتدئ',
  A2: 'A2 · أساسي',
  B1: 'B1 · متوسّط',
  B2: 'B2 · فوق المتوسّط',
};

export function getCefrLabel(level: string, lang: UiLanguage): string {
  const key = String(level || 'B1').toUpperCase();
  if (lang === 'ar') return CEFR_LABELS_AR[key] || key;
  return CEFR_LABELS[key] || key;
}

export const ACTIVITY_LABELS_AR: Record<string, string> = {
  QUIZ: 'تحدّي الأسئلة',
  PUZZLE: 'ألغاز الكلمات',
  CARDS: 'استوديو البطاقات',
  GUESSING: 'تمثيل وتلميح',
  ROLEPLAY: 'مسرح الحوار',
  SPEAKING: 'مختبر الحكي',
  AUDIOBOOK: 'قصة مسموعة',
  WEEKLY_SESSION: 'مهمّة الأسبوع',
  GAME: 'لعبة أركيد',
};

export function getActivityLabel(type: string, lang: UiLanguage): string {
  const key = String(type || '').toUpperCase();
  if (lang === 'ar') return ACTIVITY_LABELS_AR[key] || type;
  return ACTIVITY_LABELS[key] || type;
}

export const VOCAB_DOMAIN_LABELS_AR: Record<string, string> = {
  EVERYDAY: 'اليومي والبيت',
  WORK_TECH: 'الشغل والتقنية',
  TRAVEL_FOOD: 'السفر والكافيه',
  STORY_EMOTION: 'القصص والمشاعر',
  IDIOMS_ACTION: 'أمثال وتعابير',
  MEDICAL: 'طبّي',
  ENGINEERING: 'هندسي',
  SOFTWARE: 'برمجيات',
  BUSINESS: 'أعمال',
  ACADEMIC: 'أكاديمي',
  LEGAL: 'قانوني',
};

export function getVocabDomainLabel(domain: string, lang: UiLanguage): string {
  const key = String(domain || '').toUpperCase();
  if (lang === 'ar') return VOCAB_DOMAIN_LABELS_AR[key] || domain;
  return VOCAB_DOMAIN_LABELS[key] || domain;
}

export const DIFFICULTY_AR: Record<
  DifficultyLevel,
  { label: string; short: string; description: string }
> = {
  [DifficultyLevel.EASY]: {
    label: 'سهل',
    short: 'سهل',
    description: 'وقت مريح مع محاولات وتلميحات زيادة.',
  },
  [DifficultyLevel.MEDIUM]: {
    label: 'وسط',
    short: 'وسط',
    description: 'سرعة متوازنة مع +25% نقاط خبرة إضافية.',
  },
  [DifficultyLevel.HARD]: {
    label: 'صعب',
    short: 'صعب',
    description: 'سرعة خاطفة وتحدّي قوي مع +50% نقاط خبرة.',
  },
};

export function getDifficultyCopy(diff: DifficultyLevel, lang: UiLanguage) {
  const base = DIFFICULTY_CONFIG[diff];
  if (lang === 'ar') {
    const ar = DIFFICULTY_AR[diff];
    return { ...base, ...ar };
  }
  return base;
}

export const BADGE_AR: Record<string, { title: string; subtitle: string; criteria: string }> = {
  FIRST_WEEKLY_SESSION: {
    title: 'فاتحة خير',
    subtitle: 'خلّصت أوّل جولة من تحدّي الـ 200 كلمة الأسبوعي',
    criteria: 'خلّص جولة أسبوعية وحدة',
  },
  THREE_WEEKLY_SESSIONS: {
    title: 'هاتريك الأسبوع',
    subtitle: 'خلّصت كل الجولات الـ 3 بمهمّة الـ 200 كلمة',
    criteria: 'خلّص 3 جولات أسبوعية',
  },
  WEEKLY_WORDS_50: {
    title: 'جامع الكلمات',
    subtitle: 'أتقنت 50 كلمة وأكتر بمجالات متنوعة',
    criteria: 'أتقن 50 كلمة أسبوعية',
  },
  WEEKLY_WORDS_200: {
    title: 'بطل الـ 200 كلمة',
    subtitle: 'أتقنت 200 كلمة من المنهج الأسبوعي',
    criteria: 'أتقن 200 كلمة أسبوعية',
  },
  QUIZ_FIRST_CLASH: {
    title: 'بطل المسابقة',
    subtitle: 'خلّصت أوّل تحدّي أسئلة تفاعلي',
    criteria: 'خلّص مسابقة وحدة',
  },
  LIVE_QUIZ_HIGH_SCORE: {
    title: 'نجم اللايف',
    subtitle: 'جبت 1,000+ نقطة بتحدّي الأسئلة المباشر أو السريع',
    criteria: 'جيب 1,000+ نقطة بالمسابقة',
  },
  QUIZ_PERFECT_ROUND: {
    title: 'قنّاص الدقّة',
    subtitle: 'حقّقت دقّة 90%+ بجولة مسابقة',
    criteria: 'اوصل لدقّة 90%+ بالمسابقة',
  },
  CLUB_HOST_PRO: {
    title: 'مضيف النادي',
    subtitle: 'استضفت غرفة مسابقات مباشرة لرفقاتك',
    criteria: 'استضف غرفة مسابقة وحدة',
  },
  AUDIOBOOK_LISTENER: {
    title: 'سمّيع القصص',
    subtitle: 'خلّصت فصل كامل من القصص المسموعة',
    criteria: 'خلّص فصل من قصة مسموعة',
  },
  STAGE_SPEAKER: {
    title: 'نجم المسرح',
    subtitle: 'شاركت بمسرح الحوار أو تمرين النطق',
    criteria: 'خلّص حوار تمثيلي أو تقييم نطق',
  },
  ARCADE_CHALLENGER: {
    title: 'لعّيب الأركيد',
    subtitle: 'خلّصت جولة لعبة بالأركيد التفاعلي',
    criteria: 'خلّص جولة وحدة بالأركيد',
  },
  COMBO_STREAKER: {
    title: 'سلسلة نار 5x',
    subtitle: 'جبت سلسلة 5 إجابات صح ورا بعض بالأركيد',
    criteria: 'اوصل لسلسلة 5x بالأركيد',
  },
};

export function localizeBadge(badge: LingoBadge, lang: UiLanguage): LingoBadge {
  if (lang !== 'ar') return badge;
  const ar = BADGE_AR[badge.id];
  if (!ar) return badge;
  return { ...badge, ...ar };
}

export function getLocalizedBadges(lang: UiLanguage): LingoBadge[] {
  return LINGO_BADGES.map((b) => localizeBadge(b, lang));
}

export const RANK_TITLES_AR: Record<number, string> = {
  1: 'مستكشف جديد',
  2: 'كشّاف كلمات',
  3: 'متحدّي المسابقات',
  4: 'نجم النادي',
  5: 'بطل النادي',
  6: 'الأستاذ الكبير',
};

export function getPlayerRankTitle(level: number, fallbackTitle: string, lang: UiLanguage): string {
  if (lang === 'ar') return RANK_TITLES_AR[level] || fallbackTitle;
  return fallbackTitle;
}

export function getDailyQuestLocalized(
  id: string,
  target: number,
  lang: UiLanguage,
  fallbackTitle: string,
  fallbackDescription: string
): { title: string; description: string } {
  if (lang !== 'ar') return { title: fallbackTitle, description: fallbackDescription };
  if (id === 'quest_daily_xp') {
    return {
      title: 'سباق نقاط اليوم',
      description: `اجمع ${target} XP اليوم من أي استوديو`,
    };
  }
  if (id === 'quest_speaking_turn') {
    return {
      title: 'نجم المايك',
      description: 'خلّص جولة حكي أو مسرح حوار وحدة اليوم',
    };
  }
  if (id === 'quest_brain_mix') {
    return {
      title: 'تحدّي النادي المزدوج',
      description: 'العب جولتين مسابقة أو ألغاز أو أركيد اليوم',
    };
  }
  return { title: fallbackTitle, description: fallbackDescription };
}

export function formatRelTimeLocalized(ts: number | undefined, lang: UiLanguage): string {
  const value = Number(ts || 0);
  if (!value) return lang === 'ar' ? 'هلق' : 'just now';
  const diffSec = Math.max(0, Math.floor((Date.now() - value) / 1000));
  if (diffSec < 60) return lang === 'ar' ? `من ${diffSec} ث` : `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return lang === 'ar' ? `من ${diffMin} د` : `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return lang === 'ar' ? `من ${diffHr} س` : `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return lang === 'ar' ? `من ${diffDay} يوم` : `${diffDay}d ago`;
}

export function getPhaseLabel(status: string, lang: UiLanguage): string {
  if (lang !== 'ar') return status;
  const s = String(status || '').toUpperCase();
  if (s === 'LOBBY') return 'الانتظار';
  if (s === 'QUESTION') return 'السؤال شغّال';
  if (s === 'REVEAL') return 'كشف الجواب';
  if (s === 'PODIUM') return 'منصّة التتويج';
  if (s === 'PLAYING') return 'اللعب شغّال';
  if (s === 'FINISHED') return 'خلصت الجولة';
  return status;
}

export const SKILL_LABELS_AR: Record<string, { skill: string; shortLabel: string; unit: string }> = {
  Vocabulary: { skill: 'المفردات', shortLabel: 'كلمات', unit: 'كلمة' },
  'Live Quizzes': { skill: 'المسابقات المباشرة', shortLabel: 'مسابقة', unit: 'مسابقة' },
  'Speaking & Roleplay': { skill: 'الحكي والتمثيل', shortLabel: 'حكي', unit: 'جولة' },
  'Bilingual Stories': { skill: 'القصص ثنائية اللغة', shortLabel: 'قصص', unit: 'فصل' },
  'Arcade & Puzzles': { skill: 'الأركيد والألغاز', shortLabel: 'أركيد', unit: 'جولة' },
};
