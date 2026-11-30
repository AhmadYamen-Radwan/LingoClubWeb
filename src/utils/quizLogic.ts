import {
  DifficultyLevel,
  QuizQuestion,
  QuizQuestionType,
  RevealStandingEntry,
  RoomPlayer,
  RoomStatus,
  ScoreRecord,
} from '../types';
import { DIFFICULTY_CONFIG } from './constants';

export const ALL_QUIZ_QUESTION_TYPES: QuizQuestionType[] = [
  'MULTIPLE_CHOICE',
  'IMAGE_CHOICE',
  'SLIDE',
  'TRUE_FALSE',
  'TYPE_ANSWER',
  'CLOZE',
  'ORDER_WORDS',
];

export const QUIZ_QUESTION_TYPE_META: Record<
  QuizQuestionType,
  { id: QuizQuestionType; label: string; short: string; icon: string; desc: string }
> = {
  MULTIPLE_CHOICE: {
    id: 'MULTIPLE_CHOICE',
    label: 'Multiple Choice',
    short: '4-Choice',
    icon: '🔘',
    desc: 'Classic 4-tile Kahoot option grid',
  },
  IMAGE_CHOICE: {
    id: 'IMAGE_CHOICE',
    label: 'Image Quiz',
    short: 'Image',
    icon: '🖼️',
    desc: 'Visual picture prompt with optional option thumbnails',
  },
  SLIDE: {
    id: 'SLIDE',
    label: 'Info Slide',
    short: 'Slide',
    icon: '🎞️',
    desc: 'Teaching / briefing slide with bullets & visuals (no penalty)',
  },
  TRUE_FALSE: {
    id: 'TRUE_FALSE',
    label: 'True / False',
    short: 'T/F',
    icon: '✓✕',
    desc: 'Fast binary truth check',
  },
  TYPE_ANSWER: {
    id: 'TYPE_ANSWER',
    label: 'Type Answer',
    short: 'Type',
    icon: '⌨️',
    desc: 'Recall & type the exact word or phrase',
  },
  CLOZE: {
    id: 'CLOZE',
    label: 'Fill the Blank',
    short: 'Cloze',
    icon: '✏️',
    desc: 'Sentence gap-fill with 4 choices',
  },
  ORDER_WORDS: {
    id: 'ORDER_WORDS',
    label: 'Word Order',
    short: 'Order',
    icon: '🧱',
    desc: 'Tap word tiles into natural order',
  },
};

export function sanitizeMediaUrl(raw?: string | null): string {
  const clean = String(raw || '').trim();
  if (!clean) return '';
  if (
    clean.startsWith('/assets/') ||
    clean.startsWith('https://') ||
    clean.startsWith('http://') ||
    clean.startsWith('data:image/')
  ) {
    return clean.slice(0, 95_000);
  }
  return '';
}

export function normalizeQuizQuestionType(q?: Partial<QuizQuestion> | null): QuizQuestionType {
  const raw = String(q?.questionType || '').trim().toUpperCase();
  if (
    raw === 'MULTIPLE_CHOICE' ||
    raw === 'TRUE_FALSE' ||
    raw === 'TYPE_ANSWER' ||
    raw === 'CLOZE' ||
    raw === 'ORDER_WORDS' ||
    raw === 'IMAGE_CHOICE' ||
    raw === 'SLIDE'
  ) {
    return raw;
  }
  if (q && (q.slideTitle || q.slideBody || (Array.isArray(q.slideBullets) && q.slideBullets.length > 0))) {
    return 'SLIDE';
  }
  if (q && (q.beforeBlank || q.afterBlank)) return 'CLOZE';
  if (q && Array.isArray(q.tokens) && q.tokens.length >= 2) return 'ORDER_WORDS';
  if (q && Array.isArray(q.acceptedAnswers) && q.acceptedAnswers.length >= 1) return 'TYPE_ANSWER';
  if (q && (sanitizeMediaUrl(q.imageUrl) || (Array.isArray(q.optionImages) && q.optionImages.some((u) => sanitizeMediaUrl(u))))) {
    return 'IMAGE_CHOICE';
  }
  const opts = Array.isArray(q?.options) ? q.options : [];
  if (opts.length === 2) {
    const joined = opts.map((o) => o.trim().toLowerCase()).join('|');
    if (
      joined === 'true|false' ||
      joined === 'false|true' ||
      joined === 'صح|خطأ' ||
      joined === 'خطأ|صح'
    ) {
      return 'TRUE_FALSE';
    }
  }
  return 'MULTIPLE_CHOICE';
}

export function isSlideQuizQuestion(q?: Partial<QuizQuestion> | null): boolean {
  return normalizeQuizQuestionType(q) === 'SLIDE';
}

export function countGradedQuizQuestions(questions: QuizQuestion[] = []): number {
  return questions.filter((q) => !isSlideQuizQuestion(q)).length;
}

export function getQuizQuestionTypeMeta(type?: QuizQuestionType | null) {
  return QUIZ_QUESTION_TYPE_META[type || 'MULTIPLE_CHOICE'] || QUIZ_QUESTION_TYPE_META.MULTIPLE_CHOICE;
}

export function normalizeAnswerText(text?: string | null): string {
  return String(text || '')
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/أ|إ|آ/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .trim()
    .toLowerCase()
    .replace(/^[.,!?;:'"()[\]؟،\-—]+|[.,!?;:'"()[\]؟،\-—]+$/g, '')
    .replace(/\s+/g, ' ');
}

export function normalizeQuizQuestion(raw: Partial<QuizQuestion>): QuizQuestion {
  const qType = normalizeQuizQuestionType(raw);
  const prompt = String(raw.prompt || '').trim() || (qType === 'SLIDE' ? 'Club Spotlight Slide' : 'Choose the best answer');
  const timeLimitSec = Math.max(5, Math.min(120, Number(raw.timeLimitSec) || 20));
  const tip = raw.tip ? String(raw.tip).trim() : '';
  const imageUrl = sanitizeMediaUrl(raw.imageUrl);
  const imageCaption = raw.imageCaption ? String(raw.imageCaption).trim().slice(0, 140) : '';
  const mediaPatch: Partial<QuizQuestion> = {
    ...(imageUrl ? { imageUrl } : {}),
    ...(imageCaption ? { imageCaption } : {}),
  };

  if (qType === 'SLIDE') {
    const slideTitle = String(raw.slideTitle || raw.prompt || 'Club Spotlight').trim();
    const slideBody = String(raw.slideBody || raw.tip || 'Quick visual briefing before the next challenge round.').trim();
    const slideBullets = Array.isArray(raw.slideBullets)
      ? raw.slideBullets.map((b) => String(b || '').trim()).filter(Boolean).slice(0, 6)
      : [];
    return {
      prompt: slideTitle,
      options: ['Continue'],
      correctIndex: 0,
      questionType: 'SLIDE',
      slideTitle,
      slideBody,
      ...(slideBullets.length > 0 ? { slideBullets } : {}),
      ...mediaPatch,
      timeLimitSec,
      tip,
    };
  }

  if (qType === 'TRUE_FALSE') {
    const opts = Array.isArray(raw.options) && raw.options.length >= 2
      ? raw.options.slice(0, 2).map((o) => String(o || '').trim() || 'True')
      : ['True', 'False'];
    const correctIndex = Number(raw.correctIndex) === 1 ? 1 : 0;
    return {
      prompt,
      options: opts,
      correctIndex,
      questionType: 'TRUE_FALSE',
      ...mediaPatch,
      timeLimitSec,
      tip,
    };
  }

  if (qType === 'TYPE_ANSWER') {
    const baseCorrect = String(
      (Array.isArray(raw.acceptedAnswers) && raw.acceptedAnswers[0]) ||
        (Array.isArray(raw.options) && raw.options[Number(raw.correctIndex) || 0]) ||
        'answer'
    ).trim();
    const accepted = Array.from(
      new Set(
        [baseCorrect, ...(Array.isArray(raw.acceptedAnswers) ? raw.acceptedAnswers : [])]
          .map((a) => String(a || '').trim())
          .filter(Boolean)
      )
    );
    const opts = Array.isArray(raw.options) && raw.options.length >= 2
      ? raw.options.slice(0, 4)
      : [baseCorrect, '—'];
    const correctIndex = Math.max(0, Math.min(opts.length - 1, Number(raw.correctIndex) || 0));
    return {
      prompt,
      options: opts,
      correctIndex,
      questionType: 'TYPE_ANSWER',
      acceptedAnswers: accepted,
      ...mediaPatch,
      timeLimitSec,
      tip,
    };
  }

  if (qType === 'ORDER_WORDS') {
    const tokens = (Array.isArray(raw.tokens) && raw.tokens.length >= 2
      ? raw.tokens
      : String((Array.isArray(raw.options) && raw.options[Number(raw.correctIndex) || 0]) || prompt)
          .split(/\s+/)
          .filter(Boolean)
    ).map((t) => String(t).trim());
    const joined = tokens.join(' ');
    const opts = Array.isArray(raw.options) && raw.options.length >= 2
      ? raw.options.slice(0, 4)
      : [joined, [...tokens].reverse().join(' ')];
    const correctIndex = Math.max(0, Math.min(opts.length - 1, Number(raw.correctIndex) || 0));
    return {
      prompt,
      options: opts,
      correctIndex,
      questionType: 'ORDER_WORDS',
      tokens,
      ...mediaPatch,
      timeLimitSec,
      tip,
    };
  }

  const opts = Array.isArray(raw.options)
    ? raw.options.slice(0, 4).map((o) => String(o || '').trim()).filter(Boolean)
    : [];
  while (opts.length < 4) opts.push(`Option ${opts.length + 1}`);
  const correctIndex = Math.max(0, Math.min(opts.length - 1, Number(raw.correctIndex) || 0));
  const rawOptionImages = Array.isArray(raw.optionImages)
    ? raw.optionImages.slice(0, 4).map((u) => sanitizeMediaUrl(u))
    : [];
  const hasOptionImages = rawOptionImages.some(Boolean);
  const resolvedImageUrl =
    qType === 'IMAGE_CHOICE' && !imageUrl && !hasOptionImages
      ? '/assets/img_quiz_arena.jpg'
      : imageUrl;
  return {
    prompt,
    options: opts,
    correctIndex,
    questionType: qType,
    ...(raw.beforeBlank !== undefined ? { beforeBlank: String(raw.beforeBlank) } : {}),
    ...(raw.afterBlank !== undefined ? { afterBlank: String(raw.afterBlank) } : {}),
    ...(resolvedImageUrl ? { imageUrl: resolvedImageUrl } : {}),
    ...(imageCaption ? { imageCaption } : {}),
    ...(hasOptionImages ? { optionImages: rawOptionImages } : {}),
    timeLimitSec,
    tip,
  };
}

export function evaluateQuizQuestionAnswer(
  q: QuizQuestion,
  payload: { selectedIndex?: number; text?: string; orderedTokens?: string[] }
): {
  isCorrect: boolean;
  correctAnswerDisplay: string;
  submittedDisplay: string;
  telemetryOptionIndex: number;
} {
  const qType = normalizeQuizQuestionType(q);
  if (qType === 'SLIDE') {
    return {
      isCorrect: true,
      correctAnswerDisplay: q.slideTitle || q.prompt || 'Slide viewed',
      submittedDisplay: 'Continue',
      telemetryOptionIndex: 0,
    };
  }
  if (qType === 'TYPE_ANSWER') {
    const accepted = (
      Array.isArray(q.acceptedAnswers) && q.acceptedAnswers.length > 0
        ? q.acceptedAnswers
        : [q.options[Number(q.correctIndex) || 0] || '']
    ).filter(Boolean);
    const submitted = String(payload.text || '').trim();
    const normSubmitted = normalizeAnswerText(submitted);
    const isCorrect =
      Boolean(normSubmitted) && accepted.some((ans) => normalizeAnswerText(ans) === normSubmitted);
    return {
      isCorrect,
      correctAnswerDisplay: accepted[0] || q.options[Number(q.correctIndex) || 0] || '',
      submittedDisplay: submitted || '(blank)',
      telemetryOptionIndex: isCorrect ? 0 : 1,
    };
  }

  if (qType === 'ORDER_WORDS') {
    const targetTokens =
      Array.isArray(q.tokens) && q.tokens.length > 0
        ? q.tokens
        : String(q.options[Number(q.correctIndex) || 0] || '')
            .split(/\s+/)
            .filter(Boolean);
    const targetPhrase = targetTokens.join(' ');
    const submittedPhrase = (payload.orderedTokens || []).join(' ').trim();
    const isCorrect =
      Boolean(submittedPhrase) &&
      normalizeAnswerText(submittedPhrase) === normalizeAnswerText(targetPhrase);
    return {
      isCorrect,
      correctAnswerDisplay: targetPhrase,
      submittedDisplay: submittedPhrase || '(empty)',
      telemetryOptionIndex: isCorrect ? 0 : 1,
    };
  }

  const idx = Math.max(0, Math.min(3, Number(payload.selectedIndex ?? -1)));
  const isCorrect = idx === Number(q.correctIndex);
  return {
    isCorrect,
    correctAnswerDisplay: q.options[Number(q.correctIndex)] || '',
    submittedDisplay: q.options[idx] || '',
    telemetryOptionIndex: idx,
  };
}

export function summarizeQuizTypes(questions: QuizQuestion[] = []): Array<{
  type: QuizQuestionType;
  count: number;
  icon: string;
  label: string;
  short: string;
}> {
  const counts = new Map<QuizQuestionType, number>();
  for (const q of questions) {
    const t = normalizeQuizQuestionType(q);
    counts.set(t, (counts.get(t) || 0) + 1);
  }
  return Array.from(counts.entries()).map(([type, count]) => {
    const meta = getQuizQuestionTypeMeta(type);
    return {
      type,
      count,
      icon: meta.icon,
      label: meta.label,
      short: meta.short,
    };
  });
}

export function computeQuizPointsEarned(
  isCorrect: boolean,
  timeRemainingSec: number,
  totalLimitSec: number,
  currentStreak: number
): number {
  if (!isCorrect) return 0;
  const safeLimit = Math.max(totalLimitSec, 1);
  const ratio = Math.min(Math.max(timeRemainingSec / safeLimit, 0), 1);
  const speedBonus = Math.round(500 * ratio);
  const streakBonus = Math.min(Math.max(currentStreak, 0), 5) * 50;
  return 500 + speedBonus + streakBonus;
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

export function prepareDynamicQuizQuestions(questions: QuizQuestion[] = []): QuizQuestion[] {
  const nonSlides = shuffleArray(questions.filter((q) => normalizeQuizQuestionType(q) !== 'SLIDE'));
  let nonSlideCursor = 0;
  return questions.map((orig) => {
    const q = normalizeQuizQuestionType(orig) === 'SLIDE' ? orig : nonSlides[nonSlideCursor++] || orig;
    const qType = normalizeQuizQuestionType(q);
    const opts = q.options || [];
    if (qType === 'SLIDE') {
      return {
        ...q,
        questionType: 'SLIDE',
        options: ['Continue'],
        correctIndex: 0,
      };
    }
    if (qType === 'TRUE_FALSE') {
      return {
        ...q,
        questionType: 'TRUE_FALSE',
        options: opts.slice(0, 2),
        correctIndex: Number(q.correctIndex) === 1 ? 1 : 0,
      };
    }
    if (qType === 'TYPE_ANSWER' || qType === 'ORDER_WORDS') {
      return {
        ...q,
        questionType: qType,
      };
    }
    if (opts.length <= 1) return { ...q, questionType: qType };
    const optImgs = Array.isArray(q.optionImages) ? q.optionImages : [];
    const indexed = shuffleArray(opts.map((opt, idx) => ({ idx, opt, img: optImgs[idx] || '' })));
    const newCorrect = Math.max(
      0,
      indexed.findIndex((item) => item.idx === Number(q.correctIndex))
    );
    const hasImgs = indexed.some((item) => Boolean(item.img));
    return {
      ...q,
      questionType: qType,
      options: indexed.map((item) => item.opt),
      ...(hasImgs ? { optionImages: indexed.map((item) => item.img) } : {}),
      correctIndex: newCorrect,
    };
  });
}

export function resolveQuestionLimitSec(
  question?: QuizQuestion | null,
  difficulty: DifficultyLevel = DifficultyLevel.MEDIUM
): number {
  const raw = Number(question?.timeLimitSec || 0);
  if (raw >= 5 && raw <= 120) {
    if (difficulty === DifficultyLevel.EASY) return Math.max(raw, 25);
    if (difficulty === DifficultyLevel.HARD) return Math.min(raw, 14);
    return raw;
  }
  return DIFFICULTY_CONFIG[difficulty]?.timeLimitSec ?? 20;
}

export function buildRoomLeaderboardEntries(players: RoomPlayer[] = []): RoomPlayer[] {
  return [...players]
    .sort((a, b) => {
      const scoreDiff = Number(b.score || 0) - Number(a.score || 0);
      if (scoreDiff !== 0) return scoreDiff;
      const deltaDiff = Number(b.lastPointsEarned || 0) - Number(a.lastPointsEarned || 0);
      if (deltaDiff !== 0) return deltaDiff;
      return String(a.nickname || '').localeCompare(String(b.nickname || ''));
    })
    .slice(0, 25);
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

  const sorted = Array.from(byUid.values()).sort((a, b) => {
    const scoreDiff = Number(b.score || 0) - Number(a.score || 0);
    if (scoreDiff !== 0) return scoreDiff;
    const streakDiff = Number(b.streak || 0) - Number(a.streak || 0);
    if (streakDiff !== 0) return streakDiff;
    const deltaDiff = Number(b.lastPointsEarned || 0) - Number(a.lastPointsEarned || 0);
    if (deltaDiff !== 0) return deltaDiff;
    return String(a.nickname || '').localeCompare(String(b.nickname || ''));
  });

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

/**
 * Holds back the current question's earned points while `status === RoomStatus.QUESTION`
 * so player scores only update once answers are revealed (`REVEAL` or `PODIUM`).
 */
export function computeDisplayScoreForPhase(
  player: Pick<RoomPlayer, 'score' | 'lastAnsweredQuestion' | 'lastPointsEarned'>,
  status: RoomStatus | string | undefined,
  currentQuestionIndex: number
): number {
  const total = Math.max(0, Number(player.score || 0));
  if (
    status === RoomStatus.QUESTION &&
    Number(player.lastAnsweredQuestion ?? -1) === Number(currentQuestionIndex)
  ) {
    const roundDelta = Math.max(0, Number(player.lastPointsEarned || 0));
    return Math.max(0, total - roundDelta);
  }
  return total;
}

export function buildRoomContendersForPhase(
  players: RoomPlayer[] = [],
  status: RoomStatus | string | undefined,
  currentQuestionIndex: number
): Array<{ player: RoomPlayer; displayScore: number; answeredNow: boolean }> {
  return players
    .map((player) => {
      const answeredNow =
        Number(player.lastAnsweredQuestion ?? -1) === Number(currentQuestionIndex);
      return {
        player,
        displayScore: computeDisplayScoreForPhase(player, status, currentQuestionIndex),
        answeredNow,
      };
    })
    .sort((a, b) => {
      const scoreDiff = b.displayScore - a.displayScore;
      if (scoreDiff !== 0) return scoreDiff;
      return String(a.player.nickname || '').localeCompare(String(b.player.nickname || ''));
    });
}

export function computeRevealRoundSummary(standings: RevealStandingEntry[] = []): {
  answeredCount: number;
  correctCount: number;
  leader: RevealStandingEntry | null;
} {
  const answered = standings.filter((s) => s.answeredThisQuestion);
  const correct = answered.filter((s) => s.lastAnswerCorrect);
  return {
    answeredCount: answered.length,
    correctCount: correct.length,
    leader: standings[0] || null,
  };
}

export function computeLiveQuestionRemainingSec({
  questionStartedAtMs,
  limitSec,
  nowMs = Date.now(),
  paused = false,
  pausedAtMs = 0,
  pausedRemainingSec,
}: {
  questionStartedAtMs: number;
  limitSec: number;
  nowMs?: number;
  paused?: boolean;
  pausedAtMs?: number;
  pausedRemainingSec?: number;
}): number {
  const safeLimit = Math.max(5, Math.min(120, Math.round(Number(limitSec) || 20)));
  if (paused) {
    if (
      typeof pausedRemainingSec === 'number' &&
      Number.isFinite(pausedRemainingSec) &&
      pausedRemainingSec >= 0
    ) {
      return Math.max(0, Math.min(safeLimit, Math.round(pausedRemainingSec)));
    }
    const effectiveNow = pausedAtMs > 0 ? pausedAtMs : nowMs;
    if (!questionStartedAtMs || questionStartedAtMs <= 0) return safeLimit;
    const elapsedSec = Math.max(0, Math.floor((effectiveNow - questionStartedAtMs) / 1000));
    return Math.max(0, Math.min(safeLimit, safeLimit - elapsedSec));
  }
  if (!questionStartedAtMs || questionStartedAtMs <= 0) return safeLimit;
  const elapsedSec = Math.max(0, Math.floor((nowMs - questionStartedAtMs) / 1000));
  return Math.max(0, Math.min(safeLimit, safeLimit - elapsedSec));
}

export function computePausedQuizRoomFields({
  questionStartedAtMs,
  limitSec,
  nowMs = Date.now(),
}: {
  questionStartedAtMs: number;
  limitSec: number;
  nowMs?: number;
}): { paused: true; pausedAtMs: number; pausedRemainingSec: number } {
  const pausedRemainingSec = computeLiveQuestionRemainingSec({
    questionStartedAtMs,
    limitSec,
    nowMs,
    paused: false,
  });
  return {
    paused: true,
    pausedAtMs: nowMs,
    pausedRemainingSec,
  };
}

export function computeResumedQuestionStartedAtMs({
  questionStartedAtMs,
  pausedAtMs = 0,
  pausedRemainingSec,
  limitSec,
  nowMs = Date.now(),
}: {
  questionStartedAtMs: number;
  pausedAtMs?: number;
  pausedRemainingSec?: number;
  limitSec: number;
  nowMs?: number;
}): number {
  const safeLimit = Math.max(5, Math.min(120, Math.round(Number(limitSec) || 20)));
  if (
    typeof pausedRemainingSec === 'number' &&
    Number.isFinite(pausedRemainingSec) &&
    pausedRemainingSec >= 0
  ) {
    const remainingClamped = Math.max(0, Math.min(safeLimit, Math.round(pausedRemainingSec)));
    const elapsedSec = Math.max(0, safeLimit - remainingClamped);
    return nowMs - elapsedSec * 1000;
  }
  if (pausedAtMs > 0 && questionStartedAtMs > 0 && nowMs >= pausedAtMs) {
    return questionStartedAtMs + (nowMs - pausedAtMs);
  }
  return questionStartedAtMs || nowMs;
}
