import type {
  ClassroomGamePlayerState,
  ClassroomGameState,
  TutorGameKind,
  TutorGamePack,
  TutorGamePair,
  TutorGameScore,
  TutorLanguageMode,
  TutorLesson,
} from '../types/tutor';

export const TUTOR_GAME_KINDS: readonly TutorGameKind[] = [
  'VOCAB_MATCH',
  'WORD_SCRAMBLE',
  'SPEED_BLITZ',
  'MISSING_WORD',
] as const;

export const MIN_GAME_PAIRS = 2;
export const MAX_GAME_PAIRS = 30;
export const MIN_GAME_TIME_SEC = 30;
export const MAX_GAME_TIME_SEC = 300;
export const DEFAULT_GAME_TIME_SEC = 90;

export function isValidTutorGameKind(raw: unknown): raw is TutorGameKind {
  return (
    raw === 'VOCAB_MATCH' ||
    raw === 'WORD_SCRAMBLE' ||
    raw === 'SPEED_BLITZ' ||
    raw === 'MISSING_WORD'
  );
}

export function clampGameTimeLimit(raw: unknown): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return DEFAULT_GAME_TIME_SEC;
  return Math.max(MIN_GAME_TIME_SEC, Math.min(MAX_GAME_TIME_SEC, Math.round(num)));
}

export function sanitizeGamePairs(rawPairs: TutorGamePair[]): TutorGamePair[] {
  const seen = new Set<string>();
  const out: TutorGamePair[] = [];
  for (const item of rawPairs) {
    const term = String(item?.term || '').trim().slice(0, 80);
    const clue = String(item?.clue || '').trim().slice(0, 160);
    const example = String(item?.example || '').trim().slice(0, 220);
    if (!term || !clue) continue;
    const key = term.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(example ? { term, clue, example } : { term, clue });
    if (out.length >= MAX_GAME_PAIRS) break;
  }
  return out;
}

/**
 * Extract playable game pairs directly from chamber lessons' vocabulary lists.
 * Deduplicates terms case-insensitively and preserves order from lessons.
 */
export function buildVocabPairsFromLessons(
  lessons: TutorLesson[],
  lessonIdFilter?: string,
  maxPairs = 16,
): TutorGamePair[] {
  const filtered = lessonIdFilter
    ? lessons.filter((l) => l.id === lessonIdFilter)
    : lessons.filter((l) => l.status === 'PUBLISHED' || lessons.every((x) => x.status !== 'PUBLISHED'));

  const raw: TutorGamePair[] = [];
  for (const lesson of filtered) {
    for (const v of lesson.vocab || []) {
      const term = String(v.term || '').trim();
      const clue = String(v.meaningAr || '').trim();
      const example = String(v.example || '').trim();
      if (term && clue) {
        raw.push(example ? { term, clue, example } : { term, clue });
      }
    }
  }
  return sanitizeGamePairs(raw).slice(0, Math.max(MIN_GAME_PAIRS, Math.min(MAX_GAME_PAIRS, maxPairs)));
}

export function buildAutoLessonGamePack(params: {
  chamberId: string;
  gameKind: TutorGameKind;
  language: 'EN' | 'AR' | 'BILINGUAL';
  lessons: TutorLesson[];
  lessonId?: string;
  title: string;
}): TutorGamePack | null {
  const pairs = buildVocabPairsFromLessons(params.lessons, params.lessonId, 12);
  if (pairs.length < MIN_GAME_PAIRS) return null;
  const lessonId = params.lessonId || '';
  return {
    id: lessonId ? `auto_${params.gameKind.toLowerCase()}_${lessonId}` : `auto_${params.gameKind.toLowerCase()}_all`,
    chamberId: params.chamberId,
    authorUid: 'chamber_auto',
    title: params.title,
    gameKind: params.gameKind,
    language: params.language,
    linkedLessonId: lessonId,
    pairs,
    timeLimitSec: params.gameKind === 'SPEED_BLITZ' ? 60 : DEFAULT_GAME_TIME_SEC,
    status: 'PUBLISHED',
  };
}

/** Deterministic or Math.random Fisher-Yates shuffle helper. */
export function shuffleItems<T>(items: readonly T[], rng: () => number = Math.random): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export interface MatchBoardCard {
  id: string;
  pairIndex: number;
  side: 'TERM' | 'CLUE';
  text: string;
}

export function buildMatchBoard(
  pairs: TutorGamePair[],
  maxPairs = 8,
  rng: () => number = Math.random,
): MatchBoardCard[] {
  const picked = shuffleItems(sanitizeGamePairs(pairs), rng).slice(0, Math.min(maxPairs, pairs.length));
  const cards: MatchBoardCard[] = [];
  picked.forEach((pair, idx) => {
    cards.push({ id: `term_${idx}`, pairIndex: idx, side: 'TERM', text: pair.term });
    cards.push({ id: `clue_${idx}`, pairIndex: idx, side: 'CLUE', text: pair.clue });
  });
  return shuffleItems(cards, rng);
}

export interface ScrambleTile {
  id: string;
  char: string;
}

/** Normalize user input & target for fair comparison across spaces/case/tashkeel. */
export function normalizeGameAnswer(raw: string): string {
  return raw
    .trim()
    .replace(/[\u064B-\u065F\u0670]/g, '') // strip optional Arabic diacritics
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

export function splitScrambleUnits(term: string): string[] {
  const clean = term.trim().replace(/\s+/g, ' ');
  if (!clean) return [];
  const words = clean.split(' ');
  // Multi-word phrases scramble by words; single words scramble by characters
  if (words.length >= 3) {
    return words;
  }
  return Array.from(clean).filter((ch) => ch !== ' ');
}

export function isMultiWordScramble(term: string): boolean {
  return term.trim().replace(/\s+/g, ' ').split(' ').length >= 3;
}

export function generateScrambleTiles(
  term: string,
  rng: () => number = Math.random,
): ScrambleTile[] {
  const units = splitScrambleUnits(term);
  const indexed = units.map((char, idx) => ({ id: `t_${idx}_${char}`, char }));
  if (indexed.length <= 1) return indexed;
  let shuffled = shuffleItems(indexed, rng);
  // Ensure the scrambled order differs from the answer when possible
  const originalSeq = indexed.map((u) => u.char).join('|');
  for (let attempt = 0; attempt < 5; attempt += 1) {
    if (shuffled.map((u) => u.char).join('|') !== originalSeq) break;
    shuffled = shuffleItems(indexed, rng);
  }
  if (shuffled.map((u) => u.char).join('|') === originalSeq) {
    shuffled = [...indexed.slice(1), indexed[0]];
  }
  return shuffled;
}

export interface BlitzQuestion {
  id: string;
  prompt: string;
  promptSide: 'TERM' | 'CLUE';
  answer: string;
  options: string[];
  correctIndex: number;
  example?: string;
}

export function buildBlitzQuestions(
  pairs: TutorGamePair[],
  rng: () => number = Math.random,
): BlitzQuestion[] {
  const clean = sanitizeGamePairs(pairs);
  if (clean.length < MIN_GAME_PAIRS) return [];
  const ordered = shuffleItems(clean, rng);
  return ordered.map((pair, idx) => {
    const askByClue = idx % 2 === 1;
    const prompt = askByClue ? pair.clue : pair.term;
    const answer = askByClue ? pair.term : pair.clue;
    const pool = clean
      .filter((p) => p.term.toLowerCase() !== pair.term.toLowerCase())
      .map((p) => (askByClue ? p.term : p.clue));
    const distractors = shuffleItems(Array.from(new Set(pool)), rng).slice(0, 3);
    const options = shuffleItems([answer, ...distractors], rng);
    return {
      id: `blitz_${idx}`,
      prompt,
      promptSide: askByClue ? 'CLUE' : 'TERM',
      answer,
      options,
      correctIndex: options.indexOf(answer),
      example: pair.example,
    };
  });
}

export interface MissingWordPrompt {
  id: string;
  before: string;
  after: string;
  answer: string;
  clue: string;
  options: string[];
  usedExample: boolean;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function buildMissingWordPrompts(
  pairs: TutorGamePair[],
  rng: () => number = Math.random,
): MissingWordPrompt[] {
  const clean = sanitizeGamePairs(pairs);
  if (clean.length < MIN_GAME_PAIRS) return [];
  const ordered = shuffleItems(clean, rng);

  return ordered.map((pair, idx) => {
    let before = '';
    let after = '';
    let usedExample = false;

    if (pair.example) {
      const re = new RegExp(escapeRegex(pair.term), 'i');
      const match = re.exec(pair.example);
      if (match && match.index !== undefined) {
        before = pair.example.slice(0, match.index).trimEnd();
        after = pair.example.slice(match.index + match[0].length).trimStart();
        usedExample = true;
      }
    }

    if (!usedExample) {
      before = pair.clue;
      after = '';
    }

    const distractors = shuffleItems(
      Array.from(new Set(clean.filter((p) => p.term.toLowerCase() !== pair.term.toLowerCase()).map((p) => p.term))),
      rng,
    ).slice(0, 3);
    const options = shuffleItems([pair.term, ...distractors], rng);

    return {
      id: `mw_${idx}`,
      before,
      after,
      answer: pair.term,
      clue: pair.clue,
      options,
      usedExample,
    };
  });
}

export function computeStreakMultiplier(streak: number): number {
  if (streak >= 6) return 3;
  if (streak >= 3) return 2;
  return 1;
}

export function computeGameRoundPoints(params: {
  basePoints?: number;
  streak: number;
  usedHint?: boolean;
  remainingRatio?: number;
}): number {
  const base = params.basePoints ?? 100;
  const mult = computeStreakMultiplier(params.streak);
  const speedBonus = params.remainingRatio ? Math.round(Math.max(0, Math.min(1, params.remainingRatio)) * 40) : 0;
  const raw = base * mult + speedBonus;
  return params.usedHint ? Math.max(40, Math.round(raw * 0.65)) : raw;
}

export function computeGameAccuracyPct(correct: number, totalAttempts: number): number {
  if (totalAttempts <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((correct / totalAttempts) * 100)));
}

export interface ChamberGameLeaderboardRow {
  studentUid: string;
  studentName: string;
  totalPoints: number;
  bestScore: number;
  gamesPlayed: number;
  avgAccuracyPct: number;
  bestStreak: number;
  lastPlayedAtMs: number;
}

export function computeChamberGameLeaderboard(
  scores: TutorGameScore[],
  filters?: { gameId?: string; gameKind?: TutorGameKind },
): ChamberGameLeaderboardRow[] {
  const map = new Map<
    string,
    {
      studentUid: string;
      studentName: string;
      totalPoints: number;
      bestScore: number;
      gamesPlayed: number;
      accuracySum: number;
      bestStreak: number;
      lastPlayedAtMs: number;
    }
  >();

  for (const s of scores) {
    if (filters?.gameId && s.gameId !== filters.gameId) continue;
    if (filters?.gameKind && s.gameKind !== filters.gameKind) continue;
    const prev = map.get(s.studentUid);
    if (!prev) {
      map.set(s.studentUid, {
        studentUid: s.studentUid,
        studentName: s.studentName || 'Learner',
        totalPoints: Math.max(0, s.score),
        bestScore: Math.max(0, s.score),
        gamesPlayed: 1,
        accuracySum: Math.max(0, Math.min(100, s.accuracyPct)),
        bestStreak: Math.max(0, s.bestStreak),
        lastPlayedAtMs: s.playedAtMs || 0,
      });
    } else {
      prev.totalPoints += Math.max(0, s.score);
      prev.bestScore = Math.max(prev.bestScore, s.score);
      prev.gamesPlayed += 1;
      prev.accuracySum += Math.max(0, Math.min(100, s.accuracyPct));
      prev.bestStreak = Math.max(prev.bestStreak, s.bestStreak);
      if ((s.playedAtMs || 0) >= prev.lastPlayedAtMs) {
        prev.lastPlayedAtMs = s.playedAtMs || 0;
        if (s.studentName) prev.studentName = s.studentName;
      }
    }
  }

  return Array.from(map.values())
    .map((r) => ({
      studentUid: r.studentUid,
      studentName: r.studentName,
      totalPoints: Math.round(r.totalPoints),
      bestScore: Math.round(r.bestScore),
      gamesPlayed: r.gamesPlayed,
      avgAccuracyPct: Math.round(r.accuracySum / Math.max(1, r.gamesPlayed)),
      bestStreak: r.bestStreak,
      lastPlayedAtMs: r.lastPlayedAtMs,
    }))
    .sort((a, b) => {
      if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
      if (b.avgAccuracyPct !== a.avgAccuracyPct) return b.avgAccuracyPct - a.avgAccuracyPct;
      return b.bestStreak - a.bestStreak;
    });
}

export const MAX_LIVE_GAME_PLAYERS = 80;

/**
 * Deterministic mulberry32 PRNG so every participant in a live multiplayer
 * chamber game receives the exact same shuffled board / question sequence.
 */
export function createSeededRng(seed: number): () => number {
  let state = (Math.floor(seed) || 1) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function sanitizeClassroomGameStartPayload(raw: unknown):
  | {
      ok: true;
      gameId: string;
      title: string;
      gameKind: TutorGameKind;
      language: TutorLanguageMode;
      pairs: TutorGamePair[];
      timeLimitSec: number;
      seed: number;
      startNow: boolean;
    }
  | { ok: false; error: string } {
  const input = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const rawKind = input.gameKind;
  if (!isValidTutorGameKind(rawKind)) {
    return { ok: false, error: 'Invalid game mode.' };
  }
  const rawPairs = Array.isArray(input.pairs) ? (input.pairs as TutorGamePair[]) : [];
  const pairs = sanitizeGamePairs(rawPairs);
  if (pairs.length < MIN_GAME_PAIRS) {
    return { ok: false, error: `Add at least ${MIN_GAME_PAIRS} valid vocab pairs.` };
  }
  const rawLang = input.language;
  const language: TutorLanguageMode =
    rawLang === 'AR' || rawLang === 'EN' || rawLang === 'BILINGUAL' ? rawLang : 'BILINGUAL';
  const gameId = String(input.gameId || '').trim().slice(0, 128) || `live_${Date.now().toString(36)}`;
  const title = String(input.title || 'Live Game').trim().slice(0, 80) || 'Live Game';
  const timeLimitSec = clampGameTimeLimit(input.timeLimitSec);
  const seedRaw = Number(input.seed);
  const seed = Number.isFinite(seedRaw) && seedRaw > 0
    ? Math.floor(seedRaw) >>> 0
    : (Math.floor(Math.random() * 0x7fffffff) + 1) >>> 0;
  return {
    ok: true,
    gameId,
    title,
    gameKind: rawKind,
    language,
    pairs,
    timeLimitSec,
    seed,
    startNow: Boolean(input.startNow),
  };
}

export function sanitizeClassroomGameProgress(
  raw: unknown,
  meta: { uid: string; displayName: string; nowMs: number },
  prev?: ClassroomGamePlayerState,
): ClassroomGamePlayerState {
  const input = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const clampInt = (val: unknown, min: number, max: number, fallback: number): number => {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, Math.round(n)));
  };
  const totalSteps = clampInt(input.totalSteps, 1, 60, prev?.totalSteps ?? 1);
  const score = clampInt(input.score, 0, 100_000, prev?.score ?? 0);
  const streak = clampInt(input.streak, 0, 100, prev?.streak ?? 0);
  const bestStreak = Math.max(prev?.bestStreak ?? 0, streak, clampInt(input.bestStreak, 0, 100, streak));
  const attemptCount = clampInt(input.attemptCount, 0, 300, prev?.attemptCount ?? 0);
  const correctCount = clampInt(input.correctCount, 0, attemptCount, Math.min(prev?.correctCount ?? 0, attemptCount));
  const progress = clampInt(input.progress, 0, totalSteps, prev?.progress ?? 0);
  const finished = Boolean(prev?.finished || input.finished);
  const finishedAtMs = finished ? prev?.finishedAtMs || meta.nowMs : undefined;
  return {
    uid: meta.uid,
    displayName: meta.displayName.slice(0, 50) || 'Learner',
    score,
    streak,
    bestStreak,
    correctCount,
    attemptCount,
    progress,
    totalSteps,
    finished,
    ...(finishedAtMs ? { finishedAtMs } : {}),
    updatedAtMs: meta.nowMs,
  };
}

export function computeLiveGameStandings(
  liveGame: ClassroomGameState | null | undefined,
): ClassroomGamePlayerState[] {
  if (!liveGame || !liveGame.players) return [];
  return Object.values(liveGame.players).sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.correctCount !== a.correctCount) return b.correctCount - a.correctCount;
    if (a.finished !== b.finished) return a.finished ? -1 : 1;
    if (a.finished && b.finished) {
      return (a.finishedAtMs || 0) - (b.finishedAtMs || 0);
    }
    return b.progress - a.progress;
  });
}

