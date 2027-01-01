import type { FlashcardDeck, FlashcardItem } from '../types';
import type { UnknownWordEntry, UnknownWordStatus } from '../types/tutor';

export interface UnknownWordsQuizQuestion {
  id: string;
  wordId: string;
  direction: 'EN_AR' | 'AR_EN';
  prompt: string;
  speakText: string;
  phonetic: string;
  options: string[];
  correctIndex: number;
  contextSnippet?: string;
}

export interface UnknownWordsDistractorItem {
  id: string;
  word: string;
  arabic: string;
}

function hashSeed(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seededShuffle<T>(items: T[], seed?: string): T[] {
  const arr = [...items];
  if (!seed) {
    for (let i = arr.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }
  let state = hashSeed(seed);
  const rand = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function getUnknownWordsReadyCount(words: UnknownWordEntry[]): number {
  let count = 0;
  for (const w of words) {
    if (w.status !== 'MASTERED') count += 1;
  }
  return count;
}

export function getNextStatusAfterQuizResult(
  current: UnknownWordStatus,
  isCorrect: boolean,
): UnknownWordStatus {
  if (isCorrect) {
    if (current === 'UNKNOWN') return 'LEARNING';
    return 'MASTERED';
  }
  if (current === 'MASTERED') return 'LEARNING';
  return 'UNKNOWN';
}

export function buildUnknownWordsFlashcardDeck(
  words: UnknownWordEntry[],
  options: {
    includeMastered?: boolean;
    maxCards?: number;
    isArabic?: boolean;
    title?: string;
  } = {},
): Omit<FlashcardDeck, 'id'> {
  const includeMastered = Boolean(options.includeMastered);
  const maxCards = Math.max(1, Math.min(60, Math.round(options.maxCards ?? 30)));
  const pool = includeMastered ? words : words.filter((w) => w.status !== 'MASTERED');
  const effectivePool = pool.length > 0 ? pool : words;
  const chosen = effectivePool.slice(0, maxCards);

  const cards: FlashcardItem[] = chosen.map((entry) => ({
    term: entry.word,
    translation: entry.arabic,
    meaning: entry.arabic,
    phonetic: entry.phonetic || undefined,
    partOfSpeech: entry.partOfSpeech || undefined,
    exampleSentence: entry.contextSnippet || undefined,
    example: entry.contextSnippet || undefined,
    teachingTip: entry.sourceSessionTitle
      ? options.isArabic
        ? `من جلسة: ${entry.sourceSessionTitle}`
        : `From session: ${entry.sourceSessionTitle}`
      : undefined,
  }));

  const defaultTitle = options.isArabic
    ? `كلماتي غير المعروفة (${cards.length})`
    : `Unknown Words (${cards.length})`;

  const levelCounts = new Map<string, number>();
  for (const w of chosen) {
    const lvl = (w.levelLabel || '').toUpperCase();
    if (lvl === 'A1' || lvl === 'A2' || lvl === 'B1' || lvl === 'B2') {
      levelCounts.set(lvl, (levelCounts.get(lvl) || 0) + 1);
    }
  }
  let topLevel = 'B1';
  let bestCount = 0;
  for (const [lvl, cnt] of levelCounts.entries()) {
    if (cnt > bestCount) {
      topLevel = lvl;
      bestCount = cnt;
    }
  }

  return {
    title: (options.title || defaultTitle).slice(0, 80),
    subtitle: options.isArabic
      ? 'مجموعة مراجعة تلقائية من نصوص الجلسات المباشرة'
      : 'Study deck generated from your saved Unknown Words',
    cefrLevel: topLevel,
    cards,
  };
}

export function buildUnknownWordsQuizRound(
  words: UnknownWordEntry[],
  options: {
    direction?: 'EN_AR' | 'AR_EN';
    size?: number;
    includeMastered?: boolean;
    fallbackDistractors?: UnknownWordsDistractorItem[];
    seed?: string;
  } = {},
): UnknownWordsQuizQuestion[] {
  const direction = options.direction === 'AR_EN' ? 'AR_EN' : 'EN_AR';
  const size = Math.max(1, Math.min(20, Math.round(options.size ?? 6)));
  const activePool = options.includeMastered
    ? words
    : words.filter((w) => w.status !== 'MASTERED');
  const sourcePool = activePool.length > 0 ? activePool : words;
  if (sourcePool.length === 0) return [];

  const distractorPool: UnknownWordsDistractorItem[] = [
    ...words.map((w) => ({ id: w.id, word: w.word, arabic: w.arabic })),
    ...(options.fallbackDistractors || []),
  ];

  const ordered = seededShuffle(sourcePool, options.seed).slice(0, size);
  const questions: UnknownWordsQuizQuestion[] = [];

  for (let i = 0; i < ordered.length; i += 1) {
    const target = ordered[i];
    const correctLabel = direction === 'EN_AR' ? target.arabic.trim() : target.word.trim();
    const promptLabel = direction === 'EN_AR' ? target.word.trim() : target.arabic.trim();
    if (!correctLabel || !promptLabel) continue;

    const seen = new Set<string>([correctLabel.toLowerCase()]);
    const candidateLabels: string[] = [];
    for (const d of seededShuffle(
      distractorPool,
      options.seed ? `${options.seed}:d:${i}` : undefined,
    )) {
      if (d.id === target.id) continue;
      const label = (direction === 'EN_AR' ? d.arabic : d.word).trim();
      if (!label) continue;
      const key = label.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      candidateLabels.push(label);
      if (candidateLabels.length >= 3) break;
    }

    if (candidateLabels.length < 1) continue;

    const mixedOptions = seededShuffle(
      [correctLabel, ...candidateLabels],
      options.seed ? `${options.seed}:o:${i}` : undefined,
    );
    const correctIndex = mixedOptions.indexOf(correctLabel);
    if (correctIndex < 0) continue;

    questions.push({
      id: `uwq_${target.id}_${direction}_${i}`,
      wordId: target.id,
      direction,
      prompt: promptLabel,
      speakText: target.word,
      phonetic: target.phonetic || '',
      options: mixedOptions,
      correctIndex,
      contextSnippet: target.contextSnippet || undefined,
    });
  }

  return questions;
}
