import { AudiobookChapter, DictionaryEntry, FlashcardItem } from '../types';

export interface ChapterQuestion {
  id: string;
  kind: 'CLOZE' | 'MEANING' | 'RECALL';
  prompt: string;
  promptArabic?: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface DictionaryQuizQuestion {
  id: string;
  prompt: string;
  promptDir: 'ltr' | 'rtl';
  optionDir: 'ltr' | 'rtl';
  options: string[];
  correctIndex: number;
  cefrLevel: string;
  audioWord: string;
}

export interface SpeedMatchTile {
  id: string;
  pairId: string;
  side: 'TERM' | 'MEANING';
  text: string;
  dir: 'ltr' | 'rtl';
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h >>> 0);
}

function seededShuffle<T>(items: readonly T[], seedInput: string | number): T[] {
  const arr = [...items];
  let seed = typeof seedInput === 'number' ? Math.abs(Math.floor(seedInput)) : hashSeed(seedInput);
  for (let i = arr.length - 1; i > 0; i -= 1) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const j = seed % (i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function uniqueNonEmpty(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of values) {
    const clean = String(raw || '').trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}

export function buildChapterComprehensionQuestions(
  chapter: AudiobookChapter,
  allChapters: readonly AudiobookChapter[] = [],
  seed: string = chapter.id || 'chapter'
): ChapterQuestion[] {
  const paragraphs = (chapter.paragraphs || []).map((p) =>
    typeof p === 'string' ? { english: p, arabic: '', keyVocabulary: [] as string[] } : p
  );
  if (paragraphs.length === 0) return [];

  const chapterVocab = uniqueNonEmpty(
    paragraphs.flatMap((p) => p.keyVocabulary || [])
  );
  const poolVocab = uniqueNonEmpty([
    ...chapterVocab,
    ...allChapters.flatMap((ch) =>
      (ch.paragraphs || []).flatMap((p) =>
        typeof p === 'string' ? [] : p.keyVocabulary || []
      )
    ),
    'quiet',
    'journey',
    'notebook',
    'bridge',
    'morning',
    'neighbor',
    'friendly',
    'message',
  ]);

  const questions: ChapterQuestion[] = [];

  // Q1: Cloze fill-in-the-blank from a paragraph containing a key vocab phrase
  for (const para of paragraphs) {
    const vocabList = uniqueNonEmpty(para.keyVocabulary || []);
    const chosen = vocabList.find((w) =>
      new RegExp(`\\b${escapeRegExp(w)}\\b`, 'i').test(para.english)
    );
    if (!chosen) continue;
    const blanked = para.english.replace(
      new RegExp(`\\b${escapeRegExp(chosen)}\\b`, 'i'),
      '_____'
    );
    const distractors = seededShuffle(
      poolVocab.filter((w) => w.toLowerCase() !== chosen.toLowerCase()),
      `${seed}_q1_dist`
    ).slice(0, 3);
    if (distractors.length < 3) continue;
    const options = seededShuffle([chosen, ...distractors], `${seed}_q1_opts`);
    questions.push({
      id: `${chapter.id}_q_cloze_1`,
      kind: 'CLOZE',
      prompt: `Fill in the blank: "${blanked}"`,
      promptArabic: para.arabic || undefined,
      options,
      correctIndex: options.indexOf(chosen),
      explanation: chosen,
    });
    break;
  }

  // Q2: Match the Arabic summary sentence to the right paragraph or next cloze
  const arabicParagraphs = paragraphs.filter((p) => p.arabic && p.english);
  if (arabicParagraphs.length >= 1) {
    const target = arabicParagraphs[Math.min(1, arabicParagraphs.length - 1)];
    const otherArabic = uniqueNonEmpty([
      ...allChapters.flatMap((ch) =>
        (ch.paragraphs || [])
          .filter((p): p is Exclude<typeof p, string> => typeof p !== 'string')
          .map((p) => p.arabic || '')
      ),
    ]).filter((a) => a !== target.arabic);
    const distractors = seededShuffle(otherArabic, `${seed}_q2_dist`).slice(0, 3);
    if (distractors.length === 3) {
      const snippet = target.english.length > 120 ? `${target.english.slice(0, 117)}...` : target.english;
      const options = seededShuffle([target.arabic!, ...distractors], `${seed}_q2_opts`);
      questions.push({
        id: `${chapter.id}_q_meaning_2`,
        kind: 'MEANING',
        prompt: `Which Arabic translation matches this line?\n"${snippet}"`,
        options,
        correctIndex: options.indexOf(target.arabic!),
        explanation: target.arabic!,
      });
    }
  }

  // Q3: Recall key word featured in the chapter (distinct from Q1 answer)
  const firstAnswer = questions[0]?.explanation?.toLowerCase() || '';
  const recallTarget =
    chapterVocab.find((w) => w.toLowerCase() !== firstAnswer) || chapterVocab[0];
  if (recallTarget) {
    const nonChapterDistractors = seededShuffle(
      poolVocab.filter(
        (w) =>
          w.toLowerCase() !== recallTarget.toLowerCase() &&
          !chapterVocab.some((cv) => cv.toLowerCase() === w.toLowerCase())
      ),
      `${seed}_q3_dist`
    ).slice(0, 3);
    if (nonChapterDistractors.length === 3) {
      const options = seededShuffle(
        [recallTarget, ...nonChapterDistractors],
        `${seed}_q3_opts`
      );
      questions.push({
        id: `${chapter.id}_q_recall_3`,
        kind: 'RECALL',
        prompt: `Which key word or phrase appears in "${chapter.title}"?`,
        options,
        correctIndex: options.indexOf(recallTarget),
        explanation: recallTarget,
      });
    }
  }

  return questions.slice(0, 3);
}

function entryLevelCode(entry: DictionaryEntry): string {
  return String(entry.levelLabel || entry.cefrLevel || 'B1').trim().toUpperCase();
}

const BLOCKED_WOTD_WORDS = new Set([
  'urinal',
  'urine',
  'urinate',
  'toilet',
  'latrine',
  'excrement',
  'feces',
  'manure',
  'vomit',
  'pus',
  'corpse',
  'cadaver',
  'groin',
  'buttock',
  'buttocks',
]);

export function getWordOfTheDay(
  entries: readonly DictionaryEntry[],
  dateKey: string = new Date().toISOString().slice(0, 10),
  cefrFilter: string = 'ALL',
  categoryFilter: string = 'ALL'
): DictionaryEntry | null {
  const targetLvl = String(cefrFilter || 'ALL').toUpperCase();
  const safeEntries = entries.filter(
    (e) => !BLOCKED_WOTD_WORDS.has(String(e.english || '').trim().toLowerCase())
  );
  const pool = safeEntries.length > 0 ? safeEntries : entries;
  const byLevel =
    targetLvl === 'ALL'
      ? pool
      : pool.filter((e) => entryLevelCode(e) === targetLvl);
  const byCat =
    categoryFilter === 'ALL'
      ? byLevel
      : byLevel.filter((e) => (e.category || 'daily-life') === categoryFilter);
  const basePool = byCat.length > 0 ? byCat : byLevel.length > 0 ? byLevel : pool;
  const withExamples = basePool.filter((e) => Boolean(e.exampleEn && e.exampleEn.trim().length > 0));
  const effective = withExamples.length > 0 ? withExamples : basePool;
  if (effective.length === 0) return null;
  const idx = hashSeed(`${dateKey}:${targetLvl}:${categoryFilter}`) % effective.length;
  return effective[idx] || effective[0] || null;
}

export function buildDictionaryQuizRound(
  entries: readonly DictionaryEntry[],
  options: {
    cefrFilter?: string;
    categoryFilter?: string;
    direction?: 'EN_AR' | 'AR_EN';
    size?: number;
    seed?: string;
  } = {}
): DictionaryQuizQuestion[] {
  const {
    cefrFilter = 'ALL',
    categoryFilter = 'ALL',
    direction = 'EN_AR',
    size = 5,
    seed = String(Date.now()),
  } = options;

  const targetLvl = String(cefrFilter || 'ALL').toUpperCase();
  const byLevel =
    targetLvl === 'ALL'
      ? entries
      : entries.filter((e) => entryLevelCode(e) === targetLvl);
  const byLevelAndCat =
    categoryFilter === 'ALL'
      ? byLevel
      : byLevel.filter((e) => (e.category || 'daily-life') === categoryFilter);
  const byCatOnly =
    categoryFilter === 'ALL'
      ? entries
      : entries.filter((e) => (e.category || 'daily-life') === categoryFilter);

  const chosenSource =
    byLevelAndCat.length >= 4
      ? byLevelAndCat
      : byLevel.length >= 4
        ? byLevel
        : byCatOnly.length >= 4
          ? byCatOnly
          : entries;

  const validPool = chosenSource.filter(
    (e) => e.english?.trim() && e.arabic?.trim()
  );
  if (validPool.length < 4) return [];

  const targets = seededShuffle(validPool, `${seed}_targets`).slice(
    0,
    Math.min(size, validPool.length)
  );

  return targets.map((target, idx) => {
    const prompt = direction === 'EN_AR' ? target.english : target.arabic;
    const correctText = direction === 'EN_AR' ? target.arabic : target.english;
    const distractorCandidates = validPool.filter((e) => {
      const candidateText = direction === 'EN_AR' ? e.arabic : e.english;
      return candidateText.trim().toLowerCase() !== correctText.trim().toLowerCase();
    });
    const uniqueDistractors: string[] = [];
    const seen = new Set<string>([correctText.trim().toLowerCase()]);
    for (const c of seededShuffle(distractorCandidates, `${seed}_d_${idx}`)) {
      const text = direction === 'EN_AR' ? c.arabic.trim() : c.english.trim();
      const key = text.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      uniqueDistractors.push(text);
      if (uniqueDistractors.length === 3) break;
    }
    const choices = seededShuffle([correctText.trim(), ...uniqueDistractors], `${seed}_c_${idx}`);
    return {
      id: `dictq_${target.id}_${idx}`,
      prompt,
      promptDir: direction === 'EN_AR' ? 'ltr' : 'rtl',
      optionDir: direction === 'EN_AR' ? 'rtl' : 'ltr',
      options: choices,
      correctIndex: choices.indexOf(correctText.trim()),
      cefrLevel: entryLevelCode(target),
      audioWord: target.english,
    };
  });
}

export function buildSpeedMatchPairs(
  cards: readonly FlashcardItem[],
  count: number = 6,
  seed: string = 'match'
): { tiles: SpeedMatchTile[]; pairCount: number } {
  const usable = cards.filter(
    (c) => (c.term || '').trim() && (c.translation || c.meaning || '').trim()
  );
  const chosen = seededShuffle(usable, `${seed}_cards`).slice(
    0,
    Math.min(count, usable.length)
  );
  const tiles: SpeedMatchTile[] = [];
  chosen.forEach((card, idx) => {
    const pairId = `pair_${idx}`;
    const term = card.term.trim();
    const meaning = (card.translation || card.meaning || '').trim();
    tiles.push({
      id: `${pairId}_term`,
      pairId,
      side: 'TERM',
      text: term,
      dir: /[\u0600-\u06FF]/.test(term) ? 'rtl' : 'ltr',
    });
    tiles.push({
      id: `${pairId}_meaning`,
      pairId,
      side: 'MEANING',
      text: meaning,
      dir: /[\u0600-\u06FF]/.test(meaning) ? 'rtl' : 'ltr',
    });
  });
  return {
    tiles: seededShuffle(tiles, `${seed}_tiles`),
    pairCount: chosen.length,
  };
}

export function isPermissionDeniedError(err: unknown): boolean {
  if (!err) return false;
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  const msg = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  return /permission-denied|missing or insufficient permissions|authInfo/i.test(
    `${code} ${msg}`
  );
}

export function extractRoomCodeFromError(err: unknown): string {
  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  if (!raw) return '';
  try {
    const parsed = JSON.parse(raw) as { path?: unknown };
    if (typeof parsed?.path === 'string') {
      const m = parsed.path.match(/quiz_rooms\/([A-Za-z0-9]{4,10})/);
      if (m?.[1]) return m[1].toUpperCase();
    }
  } catch {
    // Fallback regex
  }
  const match = raw.match(/quiz_rooms\/([A-Za-z0-9]{4,10})/);
  return match?.[1] ? match[1].toUpperCase() : '';
}
