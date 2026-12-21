import {
  DifficultyLevel,
  FlashcardDeck,
  FlashcardItem,
  QuizPack,
  QuizQuestion,
  QuizQuestionType,
  RevealStandingEntry,
  RoomPlayer,
  RoomStatus,
  ScoreRecord,
} from '../types';
import { DIFFICULTY_CONFIG } from './constants';
import { stripRichTextMarkersRaw } from './richText';

const VALID_QUESTION_TYPES = new Set<QuizQuestionType>([
  'MULTIPLE_CHOICE',
  'TRUE_FALSE',
  'TYPE_ANSWER',
  'POLL',
  'SLIDE',
]);

export function getQuestionType(question?: Partial<Pick<QuizQuestion, 'type' | 'options' | 'prompt'>> | null): QuizQuestionType {
  const raw = String(question?.type || '').trim().toUpperCase() as QuizQuestionType;
  if (VALID_QUESTION_TYPES.has(raw)) return raw;
  return 'MULTIPLE_CHOICE';
}

export function isSlideQuestion(question?: Pick<QuizQuestion, 'type'> | null): boolean {
  return getQuestionType(question) === 'SLIDE';
}

export function isPollQuestion(question?: Pick<QuizQuestion, 'type'> | null): boolean {
  return getQuestionType(question) === 'POLL';
}

export function isTypeAnswerQuestion(question?: Pick<QuizQuestion, 'type'> | null): boolean {
  return getQuestionType(question) === 'TYPE_ANSWER';
}

export function isTrueFalseQuestion(question?: Pick<QuizQuestion, 'type'> | null): boolean {
  return getQuestionType(question) === 'TRUE_FALSE';
}

export function normalizeQuizTextAnswer(raw: unknown): string {
  return String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[.,/#!$%^&*;:{}=\-_`~()?"'«»؟،؛]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function evaluateTypeAnswer(question: QuizQuestion, typedAnswer: string): boolean {
  const normUser = normalizeQuizTextAnswer(typedAnswer);
  if (!normUser) return false;
  const candidates: string[] = [];
  if (Array.isArray(question.acceptedAnswers)) {
    candidates.push(...question.acceptedAnswers);
  }
  if (Array.isArray(question.options)) {
    const primary = question.options[Number(question.correctIndex || 0)] ?? question.options[0];
    if (primary) candidates.push(primary);
  }
  return candidates.some((c) => {
    const normCand = normalizeQuizTextAnswer(c);
    return Boolean(normCand) && normCand === normUser;
  });
}

export function summarizeQuizComposition(questions: readonly QuizQuestion[] = []): {
  total: number;
  playableQuestions: number;
  slides: number;
  mcq: number;
  trueFalse: number;
  typeAnswer: number;
  poll: number;
} {
  let slides = 0;
  let mcq = 0;
  let trueFalse = 0;
  let typeAnswer = 0;
  let poll = 0;
  for (const q of questions) {
    const t = getQuestionType(q);
    if (t === 'SLIDE') slides += 1;
    else if (t === 'TRUE_FALSE') trueFalse += 1;
    else if (t === 'TYPE_ANSWER') typeAnswer += 1;
    else if (t === 'POLL') poll += 1;
    else mcq += 1;
  }
  const total = questions.length;
  return {
    total,
    playableQuestions: Math.max(0, total - slides),
    slides,
    mcq,
    trueFalse,
    typeAnswer,
    poll,
  };
}

export function computeQuizPointsEarned(
  isCorrect: boolean,
  timeRemainingSec: number,
  totalLimitSec: number,
  _currentStreak = 0
): number {
  if (!isCorrect) return 0;
  const safeLimit = Math.max(Number(totalLimitSec) || 0, 1);
  const safeRemaining = Math.max(0, Number(timeRemainingSec) || 0);
  const ratio = Math.min(Math.max(safeRemaining / safeLimit, 0), 1);
  const speedBonus = Math.round(500 * ratio);
  return 500 + speedBonus;
}

export function computeQuizPointsForQuestion(
  question: QuizQuestion,
  isCorrect: boolean,
  timeRemainingSec: number,
  totalLimitSec: number,
  currentStreak: number
): { points: number; nextStreak: number } {
  const qType = getQuestionType(question);
  if (qType === 'SLIDE') {
    return { points: 0, nextStreak: currentStreak };
  }
  if (qType === 'POLL') {
    return { points: 250, nextStreak: Math.max(1, currentStreak) };
  }
  const points = computeQuizPointsEarned(isCorrect, timeRemainingSec, totalLimitSec, currentStreak);
  return {
    points,
    nextStreak: isCorrect ? currentStreak + 1 : 0,
  };
}

/**
 * Per-question scoring is strictly speed-based (500–1000 pts) so the fastest
 * correct player always earns the highest points regardless of prior streak.
 * Streaks remain tracked for momentum and "On Fire" badges.
 */
export function computeQuizStreakBonus(_resultingStreak: number, _isCorrect: boolean): number {
  return 0;
}

/**
 * Annotates reveal standings with rank changes, streak bonuses, "On Fire", and "Comeback" flags
 * relative to the prior question's ranking snapshot.
 */
export function annotateStandingsMomentum(
  standings: RevealStandingEntry[] = [],
  previousRanksByUid: Readonly<Record<string, number>> = {},
  questionIndex = 0
): RevealStandingEntry[] {
  const hasPrevSnapshot = Object.keys(previousRanksByUid).length > 0 && questionIndex > 0;
  return standings.map((entry) => {
    const prevRank = hasPrevSnapshot ? previousRanksByUid[entry.playerUid] : undefined;
    const rankDelta =
      typeof prevRank === 'number' && prevRank > 0 ? prevRank - entry.rank : undefined;
    const streakBonus = entry.answeredThisQuestion
      ? computeQuizStreakBonus(entry.streak, entry.lastAnswerCorrect)
      : 0;
    const isOnFire = entry.lastAnswerCorrect && entry.streak >= 3;
    const isComeback =
      entry.answeredThisQuestion &&
      entry.lastAnswerCorrect &&
      ((typeof rankDelta === 'number' && rankDelta >= 2) ||
        (hasPrevSnapshot && typeof prevRank === 'number' && prevRank >= 4 && entry.rank <= 2));
    return {
      ...entry,
      previousRank: prevRank,
      rankDelta,
      streakBonus,
      isOnFire,
      isComeback,
    };
  });
}

export function computeAdaptiveDifficulty(streak: number, accuracyPct: number): DifficultyLevel {
  if (streak >= 3 && accuracyPct >= 80) return DifficultyLevel.HARD;
  if (accuracyPct < 50) return DifficultyLevel.EASY;
  return DifficultyLevel.MEDIUM;
}

export function shuffleArray<T>(arr: readonly T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function stripUndefinedFields<T extends Record<string, unknown>>(obj: T): T {
  const cleaned: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) cleaned[k] = v;
  }
  return cleaned as T;
}

export function sanitizeMediaUrl(raw: unknown): string {
  const value = String(raw ?? '').trim();
  if (!value || value.length > 2048) return '';
  if (!value.startsWith('data:image/')) {
    if (/\s/.test(value)) return '';
    for (let i = 0; i < value.length; i++) {
      if (value.charCodeAt(i) < 32) return '';
    }
  }
  if (value.startsWith('/') && !value.startsWith('//')) {
    return value;
  }
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[a-z0-9+/=]+$/i.test(value)) {
    return value;
  }
  try {
    const parsed = new URL(value);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.href;
    }
  } catch {
    return '';
  }
  return '';
}

export function computeLiveQuestionRemainingSecPrecise({
  limitSec,
  questionStartedAtMs,
  paused = false,
  pausedRemainingSec,
  nowMs = Date.now(),
}: {
  limitSec: number;
  questionStartedAtMs?: number;
  paused?: boolean;
  pausedRemainingSec?: number;
  nowMs?: number;
}): number {
  const safeLimit = Math.max(0, Math.min(120, Number(limitSec) || 0));
  if (safeLimit === 0) return 0;
  if (paused) {
    const frozen = Number(pausedRemainingSec);
    if (Number.isFinite(frozen)) {
      return Math.max(0, Math.min(safeLimit, frozen));
    }
    return safeLimit;
  }
  const startedAt = Number(questionStartedAtMs || 0);
  if (!startedAt) return safeLimit;
  const elapsedSec = Math.max(0, (nowMs - startedAt) / 1000);
  return Math.max(0, Math.min(safeLimit, safeLimit - elapsedSec));
}

export function computeLiveQuestionRemainingSec({
  limitSec,
  questionStartedAtMs,
  paused = false,
  pausedRemainingSec,
  nowMs = Date.now(),
}: {
  limitSec: number;
  questionStartedAtMs?: number;
  paused?: boolean;
  pausedRemainingSec?: number;
  nowMs?: number;
}): number {
  const safeLimit = Math.max(0, Math.round(Number(limitSec) || 0));
  if (safeLimit === 0) return 0;
  if (paused) {
    const frozen = Number(pausedRemainingSec);
    if (Number.isFinite(frozen)) {
      return Math.max(0, Math.min(120, Math.round(frozen)));
    }
    return safeLimit;
  }
  const startedAt = Number(questionStartedAtMs || 0);
  if (!startedAt) return safeLimit;
  const elapsedSec = Math.floor((nowMs - startedAt) / 1000);
  return Math.max(0, Math.min(120, safeLimit - elapsedSec));
}

export function evaluateLiveRoomAutoReveal({
  status,
  question,
  questionStartedAtMs,
  paused = false,
  pausedRemainingSec,
  players = [],
  questionIndex,
  difficulty = DifficultyLevel.MEDIUM,
  nowMs = Date.now(),
}: {
  status?: RoomStatus | string;
  question?: QuizQuestion | null;
  questionStartedAtMs?: number;
  paused?: boolean;
  pausedRemainingSec?: number;
  players?: RoomPlayer[];
  questionIndex: number;
  difficulty?: DifficultyLevel;
  nowMs?: number;
}): {
  shouldReveal: boolean;
  reason: 'ALL_ANSWERED' | 'TIMEOUT' | null;
  remainingSec: number;
  answeredCount: number;
  totalPlayers: number;
} {
  const totalPlayers = players.length;
  const answeredCount = players.filter(
    (p) => Number(p.lastAnsweredQuestion ?? -1) === Number(questionIndex)
  ).length;

  if (status !== RoomStatus.QUESTION || !question || isSlideQuestion(question)) {
    return {
      shouldReveal: false,
      reason: null,
      remainingSec: 0,
      answeredCount,
      totalPlayers,
    };
  }

  const limitSec = Math.max(5, resolveQuestionLimitSec(question, difficulty));
  const remainingSec = computeLiveQuestionRemainingSec({
    limitSec,
    questionStartedAtMs,
    paused,
    pausedRemainingSec,
    nowMs,
  });

  if (paused) {
    return {
      shouldReveal: false,
      reason: null,
      remainingSec,
      answeredCount,
      totalPlayers,
    };
  }

  if (totalPlayers > 0 && answeredCount >= totalPlayers) {
    return {
      shouldReveal: true,
      reason: 'ALL_ANSWERED',
      remainingSec,
      answeredCount,
      totalPlayers,
    };
  }

  const startedAt = Number(questionStartedAtMs || 0);
  if (startedAt > 0 && remainingSec <= 0) {
    return {
      shouldReveal: true,
      reason: 'TIMEOUT',
      remainingSec: 0,
      answeredCount,
      totalPlayers,
    };
  }

  return {
    shouldReveal: false,
    reason: null,
    remainingSec,
    answeredCount,
    totalPlayers,
  };
}

export function evaluateStorylineSlideReadiness({
  status,
  question,
  players = [],
  questionIndex,
  isStoryline = false,
}: {
  status?: RoomStatus | string;
  question?: QuizQuestion | null;
  players?: RoomPlayer[];
  questionIndex: number;
  isStoryline?: boolean;
}): {
  isSlidePhase: boolean;
  isStorylineSlide: boolean;
  readyCount: number;
  totalPlayers: number;
  pendingCount: number;
  allReady: boolean;
  readyPlayerUids: string[];
} {
  const isSlidePhase = status === RoomStatus.QUESTION && Boolean(question && isSlideQuestion(question));
  const isStorylineSlide = isSlidePhase && Boolean(isStoryline);
  const totalPlayers = players.length;
  const readyPlayerUids = players
    .filter((p) => Number(p.lastAnsweredQuestion ?? -1) === Number(questionIndex))
    .map((p) => String(p.playerUid || p.uid || '').trim())
    .filter(Boolean);
  const readyCount = readyPlayerUids.length;
  const pendingCount = Math.max(0, totalPlayers - readyCount);
  const allReady = isSlidePhase && totalPlayers > 0 && readyCount >= totalPlayers;

  return {
    isSlidePhase,
    isStorylineSlide,
    readyCount,
    totalPlayers,
    pendingCount,
    allReady,
    readyPlayerUids,
  };
}

export function convertQuizToFlashcardDeck(pack: QuizPack): Omit<FlashcardDeck, 'id'> {
  const cards: FlashcardItem[] = [];
  const seen = new Set<string>();

  for (const q of pack.questions || []) {
    const qType = getQuestionType(q);
    if (qType === 'POLL') continue;

    if (qType === 'SLIDE') {
      const term = stripRichTextMarkersRaw(String(q.prompt || '').trim()).slice(0, 120);
      const translation = stripRichTextMarkersRaw(
        String(q.slideArabicNote || '').trim() ||
          String(q.slideSubtitle || '').trim() ||
          String(q.bullets?.[0] || '').trim() ||
          String(q.tip || '').trim()
      );
      const exampleSentence = stripRichTextMarkersRaw(
        (q.bullets || []).slice(0, 2).join(' • ') || String(q.tip || '').trim()
      );
      if (term && translation && !seen.has(term.toLowerCase())) {
        seen.add(term.toLowerCase());
        cards.push({
          term,
          translation: translation.slice(0, 220),
          exampleSentence: exampleSentence.slice(0, 240),
          teachingTip: stripRichTextMarkersRaw(String(q.tip || '').trim()).slice(0, 180) || undefined,
        });
      }
      continue;
    }

    const answer = stripRichTextMarkersRaw(
      qType === 'TYPE_ANSWER'
        ? String(q.acceptedAnswers?.[0] || q.options?.[0] || '').trim()
        : String(q.options?.[Number(q.correctIndex) || 0] || q.options?.[0] || '').trim()
    );
    const term = stripRichTextMarkersRaw(String(q.prompt || '').trim()).slice(0, 160);
    if (!term || !answer || seen.has(term.toLowerCase())) continue;
    seen.add(term.toLowerCase());
    cards.push({
      term,
      translation: answer.slice(0, 200),
      exampleSentence: stripRichTextMarkersRaw(
        String(q.tip || q.slideSubtitle || `Topic: ${pack.topic || pack.title}`).trim()
      ).slice(0, 220),
      teachingTip: stripRichTextMarkersRaw(String(q.tip || '').trim()).slice(0, 180) || undefined,
    });
  }

  if (cards.length === 0) {
    cards.push({
      term: pack.title || 'Quiz Key Idea',
      translation: pack.topic || 'Study Deck',
      exampleSentence: pack.description || 'Review key takeaways from this quiz.',
    });
  }

  const cefr = String(pack.cefrLevel || 'B1').toUpperCase();
  const normalizedCefr = cefr === 'A1' || cefr === 'A2' || cefr === 'B1' || cefr === 'B2' ? cefr : 'B1';

  return {
    title: `${String(pack.title || 'Quiz').trim().slice(0, 62)} Cards`,
    subtitle: `${cards.length} study cards converted from quiz`,
    cefrLevel: normalizedCefr,
    cards: cards.slice(0, 40),
    createdAtMs: Date.now(),
  };
}

export function prepareDynamicQuizQuestions(
  questions: QuizQuestion[] = [],
  options?: { isStoryline?: boolean }
): QuizQuestion[] {
  const hasSlides = questions.some((q) => isSlideQuestion(q));
  const preserveOrder = Boolean(options?.isStoryline) || hasSlides;
  const ordered = preserveOrder ? [...questions] : shuffleArray(questions);

  return ordered.map((q) => {
    const qType = getQuestionType(q);
    const opts = Array.isArray(q.options) ? [...q.options] : [];
    const safeImage = sanitizeMediaUrl(q.imageUrl);
    const safeCaption = q.imageCaption ? String(q.imageCaption).trim().slice(0, 140) : undefined;
    const mediaPatch = {
      imageUrl: safeImage || undefined,
      imageCaption: safeImage && safeCaption ? safeCaption : undefined,
    };

    if (qType !== 'MULTIPLE_CHOICE' || opts.length <= 1) {
      return stripUndefinedFields({ ...q, ...mediaPatch, type: qType, options: opts });
    }
    const indexed = shuffleArray(opts.map((opt, idx) => ({ idx, opt })));
    const newCorrect = Math.max(
      0,
      indexed.findIndex((item) => item.idx === Number(q.correctIndex))
    );
    return stripUndefinedFields({
      ...q,
      ...mediaPatch,
      type: qType,
      options: indexed.map((item) => item.opt),
      correctIndex: newCorrect,
    });
  });
}

export function resolveQuestionLimitSec(
  question?: QuizQuestion | null,
  difficulty: DifficultyLevel = DifficultyLevel.MEDIUM
): number {
  if (question && isSlideQuestion(question)) {
    return 0;
  }
  const raw = Number(question?.timeLimitSec || 0);
  if (raw >= 5 && raw <= 120) {
    if (difficulty === DifficultyLevel.EASY) return Math.max(raw, 25);
    if (difficulty === DifficultyLevel.HARD) return Math.min(raw, 14);
    return raw;
  }
  return DIFFICULTY_CONFIG[difficulty]?.timeLimitSec ?? 20;
}

function compareRoomStandings(a: RoomPlayer, b: RoomPlayer): number {
  const scoreDiff = Number(b.score || 0) - Number(a.score || 0);
  if (scoreDiff !== 0) return scoreDiff;
  const deltaDiff = Number(b.lastPointsEarned || 0) - Number(a.lastPointsEarned || 0);
  if (deltaDiff !== 0) return deltaDiff;
  const streakDiff = Number(b.streak || 0) - Number(a.streak || 0);
  if (streakDiff !== 0) return streakDiff;
  return String(a.nickname || '').localeCompare(String(b.nickname || ''));
}

export function buildRoomLeaderboardEntries(players: RoomPlayer[] = []): RoomPlayer[] {
  return [...players].sort(compareRoomStandings).slice(0, 25);
}

/**
 * Builds ranked per-question standings immediately after a live question is revealed.
 * Merges live `players` docs with `room.leaderboard` snapshot so every participant's
 * rank, round delta (+points), streak, and correctness are visible cleanly.
 */
export function buildRevealLeaderboardStandings(
  players: RoomPlayer[] = [],
  leaderboardFallback: RoomPlayer[] = [],
  questionIndex: number,
  currentUid: string
): RevealStandingEntry[] {
  const byUid = new Map<string, RoomPlayer>();

  for (const entry of leaderboardFallback) {
    const uid = String(entry.playerUid || entry.uid || '').trim();
    if (!uid) continue;
    byUid.set(uid, { ...entry, uid, playerUid: uid });
  }

  for (const player of players) {
    const uid = String(player.playerUid || player.uid || '').trim();
    if (!uid) continue;
    byUid.set(uid, { ...player, uid, playerUid: uid });
  }

  const sorted = Array.from(byUid.values()).sort(compareRoomStandings);

  return sorted.map((p, index) => {
    const uid = String(p.playerUid || p.uid || '');
    const answeredThisQuestion = Number(p.lastAnsweredQuestion ?? -1) === Number(questionIndex);
    return {
      playerUid: uid,
      nickname: p.nickname || 'Player',
      avatarColor: p.avatarColor || 'INDIGO',
      score: Number(p.score || 0),
      streak: Number(p.streak || 0),
      lastPointsEarned: answeredThisQuestion ? Number(p.lastPointsEarned || 0) : 0,
      lastAnswerCorrect: answeredThisQuestion ? Boolean(p.lastAnswerCorrect) : false,
      answeredThisQuestion,
      rank: index + 1,
      isCurrentUser: uid === currentUid,
    };
  });
}

/**
 * Builds post-question reveal leaderboard for Solo Blitz using the active player's
 * live score alongside real recorded high scores from the club ledger (no synthetic bots).
 */
export function buildSoloBlitzStandings({
  currentUid,
  playerName,
  avatarColor,
  liveScore,
  lastPointsEarned,
  streak,
  isCorrect,
  recentRecords = [],
}: {
  currentUid: string;
  playerName: string;
  avatarColor: string;
  liveScore: number;
  lastPointsEarned: number;
  streak: number;
  isCorrect: boolean;
  recentRecords?: ScoreRecord[];
}): RevealStandingEntry[] {
  const currentEntry: RevealStandingEntry = {
    playerUid: currentUid,
    nickname: `${playerName || 'You'} (Live Run)`,
    avatarColor: avatarColor || 'INDIGO',
    score: liveScore,
    streak,
    lastPointsEarned,
    lastAnswerCorrect: isCorrect,
    answeredThisQuestion: true,
    rank: 1,
    isCurrentUser: true,
  };

  const peersByPlayer = new Map<string, RevealStandingEntry>();
  for (const rec of recentRecords) {
    if (!rec || !rec.playerName) continue;
    const recUid = String(rec.userId || rec.playerName);
    if (recUid === currentUid && Number(rec.score || 0) <= liveScore) continue;
    const existing = peersByPlayer.get(recUid);
    if (!existing || Number(rec.score || 0) > existing.score) {
      peersByPlayer.set(recUid, {
        playerUid: `rec_${recUid}`,
        nickname: `${rec.playerName} (Club Best)`,
        avatarColor: rec.avatarColor || 'BLUE',
        score: Number(rec.score || 0),
        streak: Number(rec.streak || 0),
        lastPointsEarned: 0,
        lastAnswerCorrect: true,
        answeredThisQuestion: false,
        rank: 0,
        isCurrentUser: false,
      });
    }
  }

  const combined = [currentEntry, ...Array.from(peersByPlayer.values())]
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (a.isCurrentUser !== b.isCurrentUser) return a.isCurrentUser ? -1 : 1;
      return a.nickname.localeCompare(b.nickname);
    })
    .slice(0, 6);

  return combined.map((entry, idx) => ({
    ...entry,
    rank: idx + 1,
  }));
}

/**
 * Host-only departure detector: compares previous player roster against next roster
 * and returns newly departed players ONLY when `isHost === true`.
 */
export function detectDepartedPlayers(
  prevPlayers: RoomPlayer[] = [],
  nextPlayers: RoomPlayer[] = [],
  isHost: boolean,
  hostUid = ''
): RoomPlayer[] {
  if (!isHost) return [];
  const nextIds = new Set(
    nextPlayers.map((p) => String(p.playerUid || p.uid || '').trim()).filter(Boolean)
  );
  return prevPlayers.filter((p) => {
    const uid = String(p.playerUid || p.uid || '').trim();
    if (!uid || (hostUid && uid === hostUid)) return false;
    return !nextIds.has(uid);
  });
}

/**
 * Computes per-option selection counts (for Kahoot-style post-question reveal bars)
 * from room players who answered the target question index.
 */
export function computeAnswerDistribution(
  players: RoomPlayer[] = [],
  questionIndex: number,
  optionCount = 4
): number[] {
  const safeLen = Math.max(1, Math.min(optionCount, 6));
  const counts = new Array<number>(safeLen).fill(0);
  for (const p of players) {
    if (Number(p.lastAnsweredQuestion ?? -1) !== Number(questionIndex)) continue;
    const idx = Number(p.lastAnswerIndex ?? -1);
    if (idx >= 0 && idx < safeLen) {
      counts[idx] += 1;
    }
  }
  return counts;
}

export function summarizeTypeAnswerResponses(
  players: RoomPlayer[] = [],
  questionIndex: number
): Array<{ text: string; count: number; correct: boolean }> {
  const map = new Map<string, { text: string; count: number; correct: boolean }>();
  for (const p of players) {
    if (Number(p.lastAnsweredQuestion ?? -1) !== Number(questionIndex)) continue;
    const raw = String(p.lastAnswerText || '').trim();
    if (!raw) continue;
    const key = normalizeQuizTextAnswer(raw) || raw.toLowerCase();
    const existing = map.get(key);
    if (existing) {
      existing.count += 1;
      existing.correct = existing.correct || Boolean(p.lastAnswerCorrect);
    } else {
      map.set(key, {
        text: raw,
        count: 1,
        correct: Boolean(p.lastAnswerCorrect),
      });
    }
  }
  return Array.from(map.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);
}

/**
 * Picks up to 2 incorrect option indices to eliminate for a 50/50 lifeline booster.
 */
export function pickFiftyFiftyEliminations(
  optionCount: number,
  correctIndex: number
): number[] {
  const wrongIndices: number[] = [];
  for (let i = 0; i < optionCount; i++) {
    if (i !== correctIndex) wrongIndices.push(i);
  }
  return shuffleArray(wrongIndices).slice(0, Math.min(2, Math.max(0, wrongIndices.length - 1)));
}
