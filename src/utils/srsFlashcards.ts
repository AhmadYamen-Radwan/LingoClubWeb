import {
  CardMasteryState,
  DictionaryEntry,
  FlashcardDeck,
  FlashcardItem,
  MistakeReviewItem,
  SrsRating,
  WeeklyCurriculumWeek,
  WeeklyProgressRecord,
} from '../types';
import type { UnknownWordEntry } from '../types/tutor';
import { sanitizeId } from './constants';
import { resolveWeeklyWordIpa } from './weeklyIpa';

export const SRS_DEFAULT_EASE_FACTOR = 2.5;
export const SRS_MIN_EASE_FACTOR = 1.3;
export const SRS_MAX_EASE_FACTOR = 3.2;
export const SRS_AGAIN_DELAY_MS = 10 * 60 * 1000;
export const LEARNED_WEEKLY_DECK_ID = 'learned-weekly-words';
export const MISTAKES_SRS_DECK_ID = 'mistake-bank-srs';
export const SAVED_WORDS_SRS_DECK_ID = 'saved-dictionary-words';
export const UNKNOWN_WORDS_SRS_DECK_ID = 'unknown-words-srs';
export const SMART_DUE_QUEUE_ID = '__smart_srs_queue__';

const BOX_FALLBACK_HOURS = [0, 12, 24, 72, 168, 336];

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function inferIntervalHours(prev: CardMasteryState | undefined, curBox: number): number {
  if (prev?.intervalHours && prev.intervalHours > 0) {
    return prev.intervalHours;
  }
  if (prev?.nextReviewAtMs && prev?.lastReviewedAtMs && prev.nextReviewAtMs > prev.lastReviewedAtMs) {
    const diffHours = Math.round((prev.nextReviewAtMs - prev.lastReviewedAtMs) / 3600000);
    if (diffHours >= 1) return diffHours;
  }
  return BOX_FALLBACK_HOURS[clamp(curBox, 0, 5)] || 0;
}

export function formatSrsInterval(ms: number, lang: 'en' | 'ar' = 'en'): string {
  const safeMs = Math.max(60 * 1000, ms);
  const minutes = Math.round(safeMs / 60000);
  if (minutes < 60) {
    return lang === 'ar' ? `${minutes} د` : `${minutes}m`;
  }
  const hours = Math.round(safeMs / 3600000);
  if (hours < 24) {
    return lang === 'ar' ? `${hours} س` : `${hours}h`;
  }
  const days = Math.round(hours / 24);
  if (days < 30) {
    return lang === 'ar' ? `${days} ي` : `${days}d`;
  }
  const months = Math.max(1, Math.round(days / 30));
  return lang === 'ar' ? `${months} ش` : `${months}mo`;
}

export function computeSrsReview(
  prev: CardMasteryState | undefined,
  rating: SrsRating,
  nowMs: number = Date.now(),
  cardKey: string = prev?.cardKey || 'card'
): CardMasteryState {
  const curBox = clamp(prev?.srsBox ?? (prev?.mastered ? 2 : 0), 0, 5);
  const curEase = clamp(
    prev?.easeFactor ?? SRS_DEFAULT_EASE_FACTOR,
    SRS_MIN_EASE_FACTOR,
    SRS_MAX_EASE_FACTOR
  );
  const curIntervalHours = inferIntervalHours(prev, curBox);
  const reviewCount = (prev?.reviewCount || 0) + 1;
  const prevLapses = prev?.lapses || 0;

  if (rating === 'AGAIN') {
    const nextEase = Number(clamp(curEase - 0.2, SRS_MIN_EASE_FACTOR, SRS_MAX_EASE_FACTOR).toFixed(2));
    return {
      cardKey,
      mastered: false,
      srsBox: 1,
      nextReviewAtMs: nowMs + SRS_AGAIN_DELAY_MS,
      lastReviewedAtMs: nowMs,
      reviewCount,
      easeFactor: nextEase,
      intervalHours: 0,
      lapses: prevLapses + 1,
    };
  }

  if (rating === 'HARD') {
    const nextBox = curBox <= 0 ? 1 : curBox;
    const nextEase = Number(clamp(curEase - 0.14, SRS_MIN_EASE_FACTOR, SRS_MAX_EASE_FACTOR).toFixed(2));
    const hours =
      curBox <= 1
        ? 12
        : clamp(Math.round(Math.max(12, curIntervalHours * 1.25)), 12, 24 * 30);
    return {
      cardKey,
      mastered: nextBox >= 2,
      srsBox: nextBox,
      nextReviewAtMs: nowMs + hours * 3600000,
      lastReviewedAtMs: nowMs,
      reviewCount,
      easeFactor: nextEase,
      intervalHours: hours,
      lapses: prevLapses,
    };
  }

  if (rating === 'GOOD') {
    const nextBox = clamp(curBox + 1, 1, 5);
    const hours =
      curBox <= 0
        ? 24
        : curBox === 1
          ? 72
          : clamp(Math.round(Math.max(24, curIntervalHours * curEase)), 24, 24 * 60);
    return {
      cardKey,
      mastered: true,
      srsBox: nextBox,
      nextReviewAtMs: nowMs + hours * 3600000,
      lastReviewedAtMs: nowMs,
      reviewCount,
      easeFactor: curEase,
      intervalHours: hours,
      lapses: prevLapses,
    };
  }

  // EASY
  const nextBox = clamp(curBox + 2, 2, 5);
  const nextEase = Number(clamp(curEase + 0.15, SRS_MIN_EASE_FACTOR, SRS_MAX_EASE_FACTOR).toFixed(2));
  const hours =
    curBox <= 0
      ? 96
      : curBox === 1
        ? 168
        : clamp(Math.round(Math.max(48, curIntervalHours * nextEase * 1.3)), 48, 24 * 90);
  return {
    cardKey,
    mastered: true,
    srsBox: nextBox,
    nextReviewAtMs: nowMs + hours * 3600000,
    lastReviewedAtMs: nowMs,
    reviewCount,
    easeFactor: nextEase,
    intervalHours: hours,
    lapses: prevLapses,
  };
}

export interface SrsIntervalPreview {
  nextBox: number;
  delayMs: number;
  intervalLabel: string;
}

export function previewSrsIntervals(
  prev: CardMasteryState | undefined,
  nowMs: number = Date.now(),
  lang: 'en' | 'ar' = 'en'
): Record<SrsRating, SrsIntervalPreview> {
  const ratings: SrsRating[] = ['AGAIN', 'HARD', 'GOOD', 'EASY'];
  const out = {} as Record<SrsRating, SrsIntervalPreview>;
  for (const rating of ratings) {
    const simulated = computeSrsReview(prev, rating, nowMs, prev?.cardKey || 'preview');
    const delayMs = Math.max(60 * 1000, simulated.nextReviewAtMs - nowMs);
    out[rating] = {
      nextBox: simulated.srsBox,
      delayMs,
      intervalLabel: formatSrsInterval(delayMs, lang),
    };
  }
  return out;
}

export function buildLearnedWeeklyDeck(
  weeklyProgress: Record<string, WeeklyProgressRecord>,
  weekCurriculum: readonly WeeklyCurriculumWeek[],
  lang: 'en' | 'ar' = 'en'
): FlashcardDeck | null {
  const cards: FlashcardItem[] = [];
  const seen = new Set<string>();

  for (const week of weekCurriculum) {
    const progress = weeklyProgress[String(week.weekNumber)];
    const masteredIds = new Set(progress?.masteredWordIds || []);
    if (masteredIds.size === 0) continue;

    for (const w of week.words) {
      if (!masteredIds.has(w.id)) continue;
      const term = (w.word || w.english || '').trim();
      if (!term || seen.has(term.toLowerCase())) continue;
      seen.add(term.toLowerCase());
      cards.push({
        term,
        translation: w.arabic,
        meaning: w.meaning,
        phonetic: resolveWeeklyWordIpa(term, w.phonetic) || w.phonetic,
        partOfSpeech: `${w.domain} · ${w.cefrLevel || 'B1'}`,
        exampleSentence: w.exampleSentence || w.storyLine || '',
        teachingTip:
          w.meaning && w.meaning !== w.arabic
            ? `${w.meaning} (Week ${week.weekNumber})`
            : `Week ${week.weekNumber} · Session ${w.sessionNumber}`,
      });
    }
  }

  if (cards.length === 0) return null;

  return {
    id: LEARNED_WEEKLY_DECK_ID,
    title: lang === 'ar' ? 'كلمات الأسبوع المتعلَّمة' : 'Learned Weekly Words',
    subtitle:
      lang === 'ar'
        ? `${cards.length} كلمة من المنهج الأسبوعي جاهزة للتكرار المتباعد`
        : `${cards.length} learned words from Weekly Curriculum`,
    cefrLevel: 'B1',
    cards,
  };
}

export interface MistakeFlashcardItem extends FlashcardItem {
  mistakeId: string;
  mistakeSource: string;
}

export function buildMistakeSrsDeck(
  mistakes: readonly MistakeReviewItem[],
  lang: 'en' | 'ar' = 'en'
): (FlashcardDeck & { cards: MistakeFlashcardItem[] }) | null {
  if (!Array.isArray(mistakes) || mistakes.length === 0) return null;
  const cards: MistakeFlashcardItem[] = [];
  const seen = new Set<string>();

  for (const m of mistakes) {
    const prompt = String(m.prompt || '').trim();
    const answer = String(m.correctAnswer || '').trim();
    if (!prompt || !answer) continue;
    const dedupKey = `${prompt.toLowerCase()}::${answer.toLowerCase()}`;
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);
    cards.push({
      mistakeId: m.id,
      mistakeSource: m.source,
      term: answer,
      translation: prompt,
      meaning: prompt,
      partOfSpeech: `${m.source} REVIEW`,
      exampleSentence: m.explanation || (m.userAnswer ? `Previous pick: ${m.userAnswer}` : ''),
      teachingTip:
        lang === 'ar'
          ? 'بطاقة مزامَنة تلقائياً من سجل الأخطاء — التقييم السهل يحذفها من الأخطاء'
          : 'Auto-synced from Mistake Bank — rating Easy resolves this mistake',
    });
  }

  if (cards.length === 0) return null;

  return {
    id: MISTAKES_SRS_DECK_ID,
    title: lang === 'ar' ? 'مزامنة سجل الأخطاء' : 'Mistake Bank Sync',
    subtitle:
      lang === 'ar'
        ? `${cards.length} خطأ سابق جاهز للتثبيت بالتكرار المتباعد`
        : `${cards.length} missed items synced for spaced review`,
    cefrLevel: 'B1',
    cards,
  };
}

export interface UnknownFlashcardItem extends FlashcardItem {
  unknownWordId: string;
  sourceSessionTitle?: string;
}

export function buildSavedDictionaryDeck(
  entries: readonly DictionaryEntry[],
  lang: 'en' | 'ar' = 'en'
): FlashcardDeck | null {
  if (!Array.isArray(entries) || entries.length === 0) return null;
  const cards: FlashcardItem[] = [];
  const seen = new Set<string>();

  for (const e of entries) {
    const term = String(e.english || '').trim();
    const translation = String(e.arabic || '').trim();
    if (!term || !translation) continue;
    const key = term.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    cards.push({
      term,
      translation,
      meaning: translation,
      phonetic: e.phonetic || '',
      partOfSpeech: e.partOfSpeech || e.topic || 'Dictionary',
      exampleSentence: e.exampleEn || '',
      teachingTip: e.exampleAr
        ? `${e.exampleAr}`
        : lang === 'ar'
          ? 'كلمة محفوظة من القاموس الثنائي'
          : 'Auto-synced from your saved dictionary bookmarks',
    });
  }

  if (cards.length === 0) return null;
  return {
    id: SAVED_WORDS_SRS_DECK_ID,
    title: lang === 'ar' ? 'كلمات القاموس المحفوظة' : 'Saved Dictionary Words',
    subtitle:
      lang === 'ar'
        ? `${cards.length} كلمة محفوظة جاهزة للمراجعة المتباعدة`
        : `${cards.length} bookmarked words auto-synced for review`,
    cefrLevel: 'B1',
    cards,
  };
}

export function buildUnknownWordsSrsDeck(
  unknownWords: readonly UnknownWordEntry[],
  lang: 'en' | 'ar' = 'en'
): (FlashcardDeck & { cards: UnknownFlashcardItem[] }) | null {
  if (!Array.isArray(unknownWords) || unknownWords.length === 0) return null;
  const cards: UnknownFlashcardItem[] = [];
  const seen = new Set<string>();

  for (const w of unknownWords) {
    if (w.status === 'MASTERED') continue;
    const term = String(w.word || '').trim();
    const translation = String(w.arabicMeaning || '').trim();
    if (!term || !translation) continue;
    const key = term.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    cards.push({
      unknownWordId: w.id,
      sourceSessionTitle: w.sourceSessionTitle,
      term,
      translation,
      meaning: translation,
      phonetic: w.phonetic || '',
      partOfSpeech: w.partOfSpeech || (lang === 'ar' ? 'كلمة غير معروفة' : 'Unknown Word'),
      exampleSentence: w.contextSnippet || '',
      teachingTip: w.sourceSessionTitle
        ? lang === 'ar'
          ? `من: ${w.sourceSessionTitle} — التقييم السهل يحوّلها إلى متقنة`
          : `From: ${w.sourceSessionTitle} — rating Easy marks this word mastered`
        : lang === 'ar'
          ? 'التقييم السهل يحوّل هذه الكلمة إلى متقنة تلقائياً'
          : 'Rating Easy automatically marks this word mastered',
    });
  }

  if (cards.length === 0) return null;
  return {
    id: UNKNOWN_WORDS_SRS_DECK_ID,
    title: lang === 'ar' ? 'كلماتي غير المعروفة' : 'Unknown Words Review',
    subtitle:
      lang === 'ar'
        ? `${cards.length} كلمة التقطتها أثناء القراءة والاستماع`
        : `${cards.length} words captured from reading, quizzes, and live classes`,
    cefrLevel: 'B1',
    cards,
  };
}

export interface SrsQueueCard {
  cardKey: string;
  deckId: string;
  deckTitle: string;
  cefrLevel: string;
  card: FlashcardItem;
  source: 'DECK' | 'WEEKLY_LEARNED' | 'MISTAKE_SYNC' | 'SAVED_WORDS' | 'UNKNOWN_WORDS';
  mistakeId?: string;
  unknownWordId?: string;
  state?: CardMasteryState;
  isDue: boolean;
  overdueMs: number;
}

export function buildUnifiedSrsQueue({
  decks,
  weeklyProgress,
  weekCurriculum,
  masteryMap,
  mistakes = [],
  savedEntries = [],
  unknownWords = [],
  scope,
  onlyDue,
  nowMs = Date.now(),
  lang = 'en',
}: {
  decks: readonly FlashcardDeck[];
  weeklyProgress: Record<string, WeeklyProgressRecord>;
  weekCurriculum: readonly WeeklyCurriculumWeek[];
  masteryMap: Record<string, CardMasteryState>;
  mistakes?: readonly MistakeReviewItem[];
  savedEntries?: readonly DictionaryEntry[];
  unknownWords?: readonly UnknownWordEntry[];
  scope: string;
  onlyDue: boolean;
  nowMs?: number;
  lang?: 'en' | 'ar';
}): SrsQueueCard[] {
  const learnedDeck = buildLearnedWeeklyDeck(weeklyProgress, weekCurriculum, lang);
  const mistakeDeck = buildMistakeSrsDeck(mistakes, lang);
  const savedDeck = buildSavedDictionaryDeck(savedEntries, lang);
  const unknownDeck = buildUnknownWordsSrsDeck(unknownWords, lang);

  const candidateDecks: FlashcardDeck[] =
    scope === SMART_DUE_QUEUE_ID
      ? [
          ...(unknownDeck ? [unknownDeck] : []),
          ...(savedDeck ? [savedDeck] : []),
          ...(mistakeDeck ? [mistakeDeck] : []),
          ...(learnedDeck ? [learnedDeck] : []),
          ...decks,
        ]
      : scope === UNKNOWN_WORDS_SRS_DECK_ID
        ? unknownDeck
          ? [unknownDeck]
          : []
        : scope === SAVED_WORDS_SRS_DECK_ID
          ? savedDeck
            ? [savedDeck]
            : []
          : scope === LEARNED_WEEKLY_DECK_ID
            ? learnedDeck
              ? [learnedDeck]
              : []
            : scope === MISTAKES_SRS_DECK_ID
              ? mistakeDeck
                ? [mistakeDeck]
                : []
              : decks.filter((d) => d.id === scope);

  const items: SrsQueueCard[] = [];
  const seenKeys = new Set<string>();

  for (const deck of candidateDecks) {
    const source: SrsQueueCard['source'] =
      deck.id === UNKNOWN_WORDS_SRS_DECK_ID
        ? 'UNKNOWN_WORDS'
        : deck.id === SAVED_WORDS_SRS_DECK_ID
          ? 'SAVED_WORDS'
          : deck.id === LEARNED_WEEKLY_DECK_ID
            ? 'WEEKLY_LEARNED'
            : deck.id === MISTAKES_SRS_DECK_ID
              ? 'MISTAKE_SYNC'
              : 'DECK';
    for (const card of deck.cards) {
      const mCard = card as Partial<MistakeFlashcardItem>;
      const uCard = card as Partial<UnknownFlashcardItem>;
      const cardKey = sanitizeId(
        source === 'MISTAKE_SYNC' && mCard.mistakeId
          ? `${deck.id}::${mCard.mistakeId}`
          : source === 'UNKNOWN_WORDS' && uCard.unknownWordId
            ? `${deck.id}::${uCard.unknownWordId}`
            : `${deck.id}::${card.term}`
      );
      if (seenKeys.has(cardKey)) continue;
      seenKeys.add(cardKey);
      const state = masteryMap[cardKey];
      const isDue = !state || state.nextReviewAtMs <= nowMs;
      const overdueMs = state ? nowMs - state.nextReviewAtMs : 365 * 86400000;

      if (onlyDue && !isDue) continue;
      items.push({
        cardKey,
        deckId: deck.id,
        deckTitle: deck.title,
        cefrLevel: deck.cefrLevel,
        card,
        source,
        mistakeId: mCard.mistakeId,
        unknownWordId: uCard.unknownWordId,
        state,
        isDue,
        overdueMs,
      });
    }
  }

  if (scope === SMART_DUE_QUEUE_ID) {
    // Prioritize previously seen due cards, unknown/saved words, and synced mistakes first.
    items.sort((a, b) => {
      if (a.isDue !== b.isDue) return a.isDue ? -1 : 1;
      const aPriority = Boolean(
        (a.state && a.state.reviewCount > 0) ||
          a.source === 'MISTAKE_SYNC' ||
          a.source === 'UNKNOWN_WORDS' ||
          a.source === 'SAVED_WORDS'
      );
      const bPriority = Boolean(
        (b.state && b.state.reviewCount > 0) ||
          b.source === 'MISTAKE_SYNC' ||
          b.source === 'UNKNOWN_WORDS' ||
          b.source === 'SAVED_WORDS'
      );
      if (a.isDue && aPriority !== bPriority) return aPriority ? -1 : 1;
      if (a.isDue) {
        return b.overdueMs - a.overdueMs;
      }
      return (a.state?.nextReviewAtMs || 0) - (b.state?.nextReviewAtMs || 0);
    });
  }

  return items;
}

export interface TypedRecallEvaluation {
  isMatch: boolean;
  isExact: boolean;
  feedbackKind: 'EXACT' | 'CLOSE' | 'RETRY';
  expectedText: string;
}

function normalizeRecallText(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function evaluateTypedRecall(
  typedInput: string,
  expectedAnswer: string
): TypedRecallEvaluation {
  const expectedText = String(expectedAnswer || '').trim();
  const normInput = normalizeRecallText(typedInput);
  const normExpected = normalizeRecallText(expectedText);

  if (!normInput || !normExpected) {
    return { isMatch: false, isExact: false, feedbackKind: 'RETRY', expectedText };
  }
  if (normInput === normExpected) {
    return { isMatch: true, isExact: true, feedbackKind: 'EXACT', expectedText };
  }

  // Accept core matching phrase or overlapping significant tokens when expected has explanations/parentheses
  const expectedVariants = expectedText
    .split(/[/;|()،]+/)
    .map((part) => normalizeRecallText(part))
    .filter((part) => part.length >= 2);
  if (expectedVariants.some((v) => v === normInput || (normInput.length >= 3 && v.includes(normInput)))) {
    return { isMatch: true, isExact: false, feedbackKind: 'CLOSE', expectedText };
  }

  const inputWords = normInput.split(' ').filter(Boolean);
  const expectedWords = new Set(normExpected.split(' ').filter((w) => w.length >= 2));
  const overlap = inputWords.filter((w) => expectedWords.has(w)).length;
  if (expectedWords.size > 0 && overlap >= Math.ceil(expectedWords.size * 0.6)) {
    return { isMatch: true, isExact: false, feedbackKind: 'CLOSE', expectedText };
  }

  return { isMatch: false, isExact: false, feedbackKind: 'RETRY', expectedText };
}

export interface SrsProgressSummary {
  total: number;
  dueNow: number;
  newCount: number;
  learning: number;
  mastered: number;
  boxCounts: [number, number, number, number, number];
  masteryPct: number;
  nextUpcomingAtMs: number | null;
}

export function summarizeSrsProgress(
  items: readonly Pick<SrsQueueCard, 'cardKey' | 'state'>[],
  nowMs: number = Date.now()
): SrsProgressSummary {
  const boxCounts: [number, number, number, number, number] = [0, 0, 0, 0, 0];
  let dueNow = 0;
  let newCount = 0;
  let learning = 0;
  let mastered = 0;
  let nextUpcomingAtMs: number | null = null;

  for (const item of items) {
    const st = item.state;
    const isDue = !st || st.nextReviewAtMs <= nowMs;
    if (isDue) dueNow += 1;
    if (!st || st.reviewCount === 0) {
      newCount += 1;
    } else {
      const boxIdx = clamp(st.srsBox || 1, 1, 5) - 1;
      boxCounts[boxIdx] += 1;
      if (st.mastered) {
        mastered += 1;
      } else {
        learning += 1;
      }
    }
    if (st && st.nextReviewAtMs > nowMs) {
      if (nextUpcomingAtMs === null || st.nextReviewAtMs < nextUpcomingAtMs) {
        nextUpcomingAtMs = st.nextReviewAtMs;
      }
    }
  }

  const total = items.length;
  const masteryPct = total > 0 ? Math.round((mastered / total) * 100) : 0;

  return {
    total,
    dueNow,
    newCount,
    learning,
    mastered,
    boxCounts,
    masteryPct,
    nextUpcomingAtMs,
  };
}

export interface DailySrsSummary {
  totalDueNow: number;
  overdueCount: number;
  dueLaterTodayCount: number;
  reviewedTodayCount: number;
  weeklyLearnedDue: number;
  mistakesDue: number;
  deckDue: number;
  newCount: number;
  totalTracked: number;
  masteredCount: number;
  nextReviewAtMs: number | null;
}

/**
 * Compute a concise daily spaced-repetition snapshot across unified queue items
 * so learners immediately see how many cards are due now, overdue, reviewed today,
 * and waiting from their learned weekly words or mistake bank.
 */
export function computeDailySrsSummary(
  items: readonly Pick<SrsQueueCard, 'source' | 'state' | 'isDue'>[],
  nowMs: number = Date.now()
): DailySrsSummary {
  const startOfDay = new Date(nowMs);
  startOfDay.setHours(0, 0, 0, 0);
  const startOfDayMs = startOfDay.getTime();
  const endOfDayMs = startOfDayMs + 24 * 3600000 - 1;

  let totalDueNow = 0;
  let overdueCount = 0;
  let dueLaterTodayCount = 0;
  let reviewedTodayCount = 0;
  let weeklyLearnedDue = 0;
  let mistakesDue = 0;
  let deckDue = 0;
  let newCount = 0;
  let totalTracked = 0;
  let masteredCount = 0;
  let nextReviewAtMs: number | null = null;

  for (const item of items) {
    const st = item.state;
    const isTracked = Boolean(st && st.reviewCount > 0);
    if (isTracked && st) {
      totalTracked += 1;
      if (st.mastered) masteredCount += 1;
      if (st.lastReviewedAtMs >= startOfDayMs && st.lastReviewedAtMs <= nowMs) {
        reviewedTodayCount += 1;
      }
    } else {
      newCount += 1;
    }

    const isDueNow = st ? st.nextReviewAtMs <= nowMs : true;
    if (isDueNow) {
      totalDueNow += 1;
      if (st && st.nextReviewAtMs < nowMs) {
        overdueCount += 1;
      }
      if (item.source === 'WEEKLY_LEARNED') weeklyLearnedDue += 1;
      else if (item.source === 'MISTAKE_SYNC') mistakesDue += 1;
      else deckDue += 1;
    } else if (st) {
      if (st.nextReviewAtMs <= endOfDayMs) {
        dueLaterTodayCount += 1;
      }
      if (nextReviewAtMs === null || st.nextReviewAtMs < nextReviewAtMs) {
        nextReviewAtMs = st.nextReviewAtMs;
      }
    }
  }

  return {
    totalDueNow,
    overdueCount,
    dueLaterTodayCount,
    reviewedTodayCount,
    weeklyLearnedDue,
    mistakesDue,
    deckDue,
    newCount,
    totalTracked,
    masteredCount,
    nextReviewAtMs,
  };
}

