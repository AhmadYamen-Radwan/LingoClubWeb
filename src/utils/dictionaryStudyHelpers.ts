import { CefrLevel, DictionaryEntry, FlashcardItem } from '../types';
import {
  formatAmericanIpa,
  getDictionaryCategoryMeta,
  normalizeDictionaryCategory,
} from './dictionaryCategories';

export const DICTIONARY_LEVEL_FILTERS = [
  'ALL',
  'A1',
  'A2',
  'B1',
  'B2',
  'C1',
  'C2',
] as const;

export type DictionaryLevelFilter = (typeof DICTIONARY_LEVEL_FILTERS)[number];

export function getEntryDisplayLevel(
  entry: Pick<DictionaryEntry, 'levelLabel' | 'cefrLevel'>
): string {
  return String(entry.levelLabel || entry.cefrLevel || 'B1')
    .trim()
    .toUpperCase();
}

export function entryMatchesLevel(
  entry: Pick<DictionaryEntry, 'levelLabel' | 'cefrLevel'>,
  levelFilter: string
): boolean {
  if (!levelFilter || levelFilter === 'ALL') return true;
  return getEntryDisplayLevel(entry) === levelFilter.toUpperCase();
}

export function getEntryCategoryId(entry: DictionaryEntry): string {
  return (
    entry.category ||
    normalizeDictionaryCategory(entry.topic || 'daily-life', entry.english, entry.arabic)
  );
}

const ARABIC_STOPWORDS = new Set<string>([
  'غير',
  'على',
  'إلى',
  'الي',
  'عن',
  'من',
  'في',
  'مع',
  'أو',
  'او',
  'هذا',
  'هذه',
  'ذلك',
  'تلك',
  'الذي',
  'التي',
  'الذين',
  'كان',
  'يكون',
  'ليس',
  'جدا',
  'جداً',
  'كل',
  'بعض',
  'عند',
  'بين',
  'بعد',
  'قبل',
  'حول',
  'ضد',
  'نحو',
  'خلال',
  'بدون',
  'دون',
  'لها',
  'له',
  'هم',
  'هو',
  'هي',
  'شيء',
  'امر',
  'أمر',
  'شخص',
  'نوع',
  'شكل',
  'طريقة',
  'مكان',
  'وقت',
  'حالة',
  'عمل',
  'فعل',
  'اسم',
  'صفة',
  'صغير',
  'كبير',
  'عام',
  'خاص',
  'اخر',
  'آخر',
  'جديد',
  'قديم',
  'اكثر',
  'أكثر',
  'اقل',
  'أقل',
  'ذو',
  'ذات',
  'قابل',
  'مرتبط',
  'متعلق',
  'بشكل',
  'مثل',
  'فقط',
  'ايضا',
  'أيضا',
  'حتى',
  'إذا',
  'اذا',
  'ان',
  'أن',
  'إن',
  'لكن',
  'بل',
  'ثم',
  'قد',
  'لا',
  'لم',
  'لن',
]);

function normalizeArabicToken(raw: string): string {
  let clean = raw
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[^\u0600-\u06FF]/g, '')
    .trim();
  if (clean.startsWith('ال') && clean.length >= 5) {
    clean = clean.slice(2);
  }
  return clean;
}

export function extractArabicMeaningTokens(arabicText: string): string[] {
  const cleaned = String(arabicText || '')
    .replace(/[()[\]{}«»"“”/\\,،؛;:!?.-]+/g, ' ')
    .trim();
  if (!cleaned) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of cleaned.split(/\s+/)) {
    const token = normalizeArabicToken(part);
    if (token.length < 3 || ARABIC_STOPWORDS.has(token) || seen.has(token)) continue;
    seen.add(token);
    out.push(token);
    if (out.length >= 6) break;
  }
  return out;
}

export type SynonymsIndex = Map<string, DictionaryEntry[]>;

const MAX_BUCKET_SIZE = 28;

export function buildSynonymsIndex(entries: readonly DictionaryEntry[]): SynonymsIndex {
  const index: SynonymsIndex = new Map();
  for (const entry of entries) {
    if (!entry.english?.trim() || !entry.arabic?.trim()) continue;
    const tokens = extractArabicMeaningTokens(entry.arabic);
    for (const tok of tokens) {
      let bucket = index.get(tok);
      if (!bucket) {
        bucket = [];
        index.set(tok, bucket);
      }
      if (bucket.length < MAX_BUCKET_SIZE) {
        bucket.push(entry);
      }
    }
  }
  return index;
}

export function getRelatedSynonyms(
  entry: DictionaryEntry,
  index: SynonymsIndex,
  max = 4
): DictionaryEntry[] {
  if (!entry || max <= 0) return [];
  const targetWord = entry.english.trim().toLowerCase();
  const targetTokens = extractArabicMeaningTokens(entry.arabic);
  if (targetTokens.length === 0) return [];
  const targetCat = getEntryCategoryId(entry);
  const candidates = new Map<string, { item: DictionaryEntry; score: number }>();

  for (const tok of targetTokens) {
    const bucket = index.get(tok);
    if (!bucket) continue;
    for (const cand of bucket) {
      const candWord = cand.english.trim().toLowerCase();
      if (!candWord || candWord === targetWord || cand.id === entry.id) continue;
      // Skip near-identical plural/suffix forms of the same stem
      if (
        candWord === `${targetWord}s` ||
        targetWord === `${candWord}s` ||
        candWord === `${targetWord}es` ||
        targetWord === `${candWord}es`
      ) {
        continue;
      }
      const existing = candidates.get(candWord);
      if (existing) {
        existing.score += 3;
      } else {
        const sameCat = getEntryCategoryId(cand) === targetCat ? 1 : 0;
        const exactGloss =
          cand.arabic.trim() === entry.arabic.trim() ? 4 : 0;
        candidates.set(candWord, {
          item: cand,
          score: 2 + sameCat + exactGloss,
        });
      }
    }
  }

  return Array.from(candidates.values())
    .sort((a, b) => b.score - a.score || a.item.english.length - b.item.english.length)
    .slice(0, max)
    .map((x) => x.item);
}

export interface ContextualExample {
  en: string;
  ar: string;
  isCurated: boolean;
}

function formatDisplayTerm(raw: string): string {
  const clean = String(raw || '').trim();
  if (!clean) return 'this word';
  if (clean.includes(' ')) return clean.toLowerCase();
  return clean.toLowerCase();
}

export function getContextualExample(entry: DictionaryEntry): ContextualExample {
  const curatedEn = String(entry.exampleEn || entry.example || '').trim();
  const curatedAr = String(entry.exampleAr || '').trim();
  if (curatedEn) {
    return { en: curatedEn, ar: curatedAr, isCurated: true };
  }

  const term = formatDisplayTerm(entry.english);
  const arTerm = String(entry.arabic || '').trim().split(/[/،,]/)[0]?.trim() || entry.arabic;
  const pos = String(entry.partOfSpeech || '').toLowerCase();
  const cid = getEntryCategoryId(entry);
  const lower = term.toLowerCase();

  const isArabicVerb = /^(?:يست|يت|ين|يُ|يَ|تست|تت|ي[ا-ي]{3,})/.test(arTerm) && !/^(?:يوم|يد|ياسمين|يقين|ينبوع|يتيم|يسار|يمين)/.test(arTerm);
  const looksLikeVerbSuffix = /(?:ize|ise|ify|ate)$/i.test(lower) && lower.length > 5;

  // Part-of-speech / suffix-aware natural templates (always grammatical)
  if (lower.includes(' ')) {
    return {
      en: `People often use "${term}" in everyday English.`,
      ar: `يُستخدَم التعبير «${arTerm}» غالباً في المحادثات اليومية.`,
      isCurated: false,
    };
  }
  if (pos.includes('adv') || (lower.endsWith('ly') && lower.length > 4 && cid !== 'people-society')) {
    return {
      en: `She handled the situation ${term} and stayed focused.`,
      ar: `تُعبّر كلمة «${arTerm}» عن طريقة حدوث الفعل في السياق.`,
      isCurated: false,
    };
  }
  if (lower.endsWith('ing') && lower.length > 5) {
    return {
      en: `This update ended up ${term} extra attention from the team.`,
      ar: `تُستخدَم كلمة «${arTerm}» هنا لوصف فعلٍ أو نتيجةٍ في السياق.`,
      isCurated: false,
    };
  }
  if (pos.includes('verb') || looksLikeVerbSuffix || isArabicVerb) {
    return {
      en: `Writers often use "${term}" to make their message clearer.`,
      ar: `جرّب توظيف «${arTerm}» في جملةٍ واضحة ومختصرة اليوم.`,
      isCurated: false,
    };
  }
  if (lower.endsWith('ed') && lower.length > 4) {
    return {
      en: `In the report, the process was ${term} carefully.`,
      ar: `تصف كلمة «${arTerm}» حالةً أو إجراءً مكتَملاً في السياق.`,
      isCurated: false,
    };
  }
  if (pos.includes('adj') || /(?:ous|ful|less|able|ible|ive|ic|al|ant|ent)$/i.test(lower)) {
    return {
      en: `Notice how "${term}" adds precision to the sentence.`,
      ar: `تُستخدم كلمة «${arTerm}» لوصف المعنى بدقة في الجملة.`,
      isCurated: false,
    };
  }

  // Category-tailored noun templates
  switch (cid) {
    case 'food-drink':
      return {
        en: `We bought fresh ${term} at the market this morning.`,
        ar: `اشترينا «${arTerm}» طازجاً من السوق هذا الصباح.`,
        isCurated: false,
      };
    case 'travel-places':
      return {
        en: `The map shows the shortest route to the ${term}.`,
        ar: `تُظهر الخريطة أقصر طريق للوصول إلى «${arTerm}».`,
        isCurated: false,
      };
    case 'work-business':
      return {
        en: `Our team reviewed "${term}" during Monday's meeting.`,
        ar: `راجع فريقنا موضوع «${arTerm}» خلال اجتماع يوم الاثنين.`,
        isCurated: false,
      };
    case 'science-tech':
      return {
        en: `Engineers study "${term}" carefully when testing a design.`,
        ar: `يدرس المهندسون «${arTerm}» بدقة عند اختبار التصميم.`,
        isCurated: false,
      };
    case 'health-medical':
      return {
        en: `The doctor explained how "${term}" relates to overall health.`,
        ar: `شرح الطبيب علاقة «${arTerm}» بالصحة العامة.`,
        isCurated: false,
      };
    case 'education':
      return {
        en: `The teacher explained the word "${term}" with a clear example.`,
        ar: `شرح المعلم كلمة «${arTerm}» بمثالٍ واضح على السبورة.`,
        isCurated: false,
      };
    case 'people-society':
      return {
        en: `Understanding "${term}" helps build stronger communities.`,
        ar: `يساعد فهم «${arTerm}» على بناء مجتمعات أكثر تماسكاً.`,
        isCurated: false,
      };
    case 'nature':
      return {
        en: `You can learn more about "${term}" in the nature guide.`,
        ar: `يمكنك قراءة المزيد عن «${arTerm}» في دليل الطبيعة.`,
        isCurated: false,
      };
    case 'law-politics':
      return {
        en: `The article explains how "${term}" shapes public policy.`,
        ar: `يوضح المقال كيف يؤثر «${arTerm}» في السياسة العامة.`,
        isCurated: false,
      };
    case 'arts-culture':
      return {
        en: `The exhibition highlights "${term}" and local heritage.`,
        ar: `يُبرز المعرض «${arTerm}» والتراث الثقافي المحلي.`,
        isCurated: false,
      };
    case 'actions-expressions':
      return {
        en: `Try using "${term}" naturally during your next conversation.`,
        ar: `حاول استخدام «${arTerm}» بشكلٍ طبيعي في محادثتك القادمة.`,
        isCurated: false,
      };
    default:
      return {
        en: `Try using "${term}" in a short sentence today.`,
        ar: `جرّب استخدام «${arTerm}» في جملة قصيرة اليوم.`,
        isCurated: false,
      };
  }
}

export function buildCategoryFlashcardDeck(
  entries: readonly DictionaryEntry[],
  options: {
    levelFilter?: string;
    categoryFilter?: string;
    size?: number;
    isArabic?: boolean;
    seed?: string;
  } = {}
): {
  title: string;
  subtitle: string;
  cefrLevel: CefrLevel;
  cards: FlashcardItem[];
} {
  const {
    levelFilter = 'ALL',
    categoryFilter = 'ALL',
    size = 12,
    isArabic = false,
  } = options;

  const filtered = entries.filter((item) => {
    if (!item.english?.trim() || !item.arabic?.trim()) return false;
    if (!entryMatchesLevel(item, levelFilter)) return false;
    if (categoryFilter !== 'ALL' && getEntryCategoryId(item) !== categoryFilter) {
      return false;
    }
    return true;
  });

  const pool = filtered.length > 0 ? filtered : entries.filter((e) => e.english?.trim() && e.arabic?.trim());
  const selected = pool.slice(0, Math.min(size, pool.length));

  const cards: FlashcardItem[] = selected.map((entry) => {
    const example = getContextualExample(entry);
    const ipa = formatAmericanIpa(entry.phonetic);
    return {
      term: entry.english,
      translation: entry.arabic,
      phonetic: ipa ? `US ${ipa}` : undefined,
      partOfSpeech: entry.partOfSpeech,
      exampleSentence: example.en,
    };
  });

  const catMeta = categoryFilter !== 'ALL' ? getDictionaryCategoryMeta(categoryFilter) : null;
  const levelLabel = levelFilter !== 'ALL' ? levelFilter.toUpperCase() : '';

  let title: string;
  if (isArabic) {
    const catName = catMeta ? catMeta.labelAr : 'مفردات القاموس';
    title = levelLabel ? `${catName} (${levelLabel})` : catName;
  } else {
    const catName = catMeta ? catMeta.labelEn : 'Dictionary Practice';
    title = levelLabel ? `${catName} (${levelLabel})` : catName;
  }

  const subtitle = isArabic
    ? `${cards.length} بطاقة من القاموس`
    : `${cards.length} words from Dictionary`;

  const mappedCefr: CefrLevel =
    levelLabel === 'A1'
      ? CefrLevel.A1
      : levelLabel === 'A2'
        ? CefrLevel.A2
        : levelLabel === 'B1'
          ? CefrLevel.B1
          : CefrLevel.B2;

  return {
    title,
    subtitle,
    cefrLevel: mappedCefr,
    cards,
  };
}
