import {
  ArcadeTeamMetric,
  DifficultyLevel,
  HostArcadePlayer,
  HostArcadeRoom,
  QuizQuestion,
  RoomPlayer,
} from '../types';
import type { LocalSpeakingPlayer, LocalSpeakingRoom, LocalSpeakingTurn } from '../services/nearbySync';
import { updateStreakAndDailyXp } from './constants';
import {
  buildRoomLeaderboardEntries,
  computeQuizPointsForQuestion,
  evaluateTypeAnswer,
  getQuestionType,
  resolveQuestionLimitSec,
} from './quizLogic';

export interface QuizAnswerTransactionInput {
  questionIndex: number;
  selectedIndex: number;
  correct: boolean;
  pointsEarned: number;
  preserveStreak?: boolean;
}

export interface QuizAnswerTransactionResult {
  alreadyAnswered: boolean;
  score: number;
  streak: number;
  lastAnswerIndex: number;
  lastAnsweredQuestion: number;
  lastAnswerCorrect: boolean;
  lastPointsEarned: number;
}

export function applyQuizAnswerScoreDelta(
  existing: {
    score?: unknown;
    streak?: unknown;
    lastAnswerIndex?: unknown;
    lastAnsweredQuestion?: unknown;
    lastAnswerCorrect?: unknown;
    lastPointsEarned?: unknown;
  },
  params: QuizAnswerTransactionInput
): QuizAnswerTransactionResult {
  const prevScore = Math.max(0, Math.min(500000, Math.round(Number(existing.score || 0))));
  const prevStreak = Math.max(0, Math.min(50, Math.round(Number(existing.streak || 0))));
  const rawPrevQuestion = existing.lastAnsweredQuestion;
  const prevAnsweredQuestion =
    rawPrevQuestion === undefined || rawPrevQuestion === null ? -1 : Math.round(Number(rawPrevQuestion));

  const targetQuestion = Math.max(-1, Math.min(60, Math.round(Number(params.questionIndex))));
  if (prevAnsweredQuestion === targetQuestion) {
    return {
      alreadyAnswered: true,
      score: prevScore,
      streak: prevStreak,
      lastAnswerIndex: Math.max(-1, Math.min(3, Math.round(Number(existing.lastAnswerIndex ?? -1)))),
      lastAnsweredQuestion: prevAnsweredQuestion,
      lastAnswerCorrect: Boolean(existing.lastAnswerCorrect),
      lastPointsEarned: Math.max(0, Math.min(2000, Math.round(Number(existing.lastPointsEarned || 0)))),
    };
  }

  const safeDelta = params.correct
    ? Math.min(Math.max(0, Math.round(Number(params.pointsEarned || 0))), 2000)
    : 0;
  const accumulatedScore = Math.min(prevScore + safeDelta, 500000);
  const computedStreak = params.preserveStreak
    ? prevStreak
    : params.correct
    ? Math.min(prevStreak + 1, 50)
    : 0;
  const cleanSelectedIndex = Math.max(-1, Math.min(3, Math.round(Number(params.selectedIndex ?? -1))));

  return {
    alreadyAnswered: false,
    score: accumulatedScore,
    streak: computedStreak,
    lastAnswerIndex: cleanSelectedIndex,
    lastAnsweredQuestion: targetQuestion,
    lastAnswerCorrect: Boolean(params.correct),
    lastPointsEarned: safeDelta,
  };
}

export function rebuildArcadeTeamMetrics(
  room: Pick<HostArcadeRoom, 'teams' | 'teamMetrics' | 'players' | 'targetTasks' | 'hostUid'>
): Record<string, ArcadeTeamMetric> {
  const next: Record<string, ArcadeTeamMetric> = {};
  const targetTasks = Math.max(1, Math.min(50, Math.round(Number(room.targetTasks || 8))));
  const playersList = Object.values(room.players || {});

  for (const team of room.teams || []) {
    const prev = room.teamMetrics?.[team.id];
    const members = playersList.filter((p) => p.teamId === team.id);
    const hasMembers = members.length > 0;
    const points = hasMembers ? members.reduce((s, p) => s + Math.max(0, Number(p.points || 0)), 0) : 0;
    const completedTasks = hasMembers
      ? members.reduce((s, p) => s + Math.max(0, Number(p.completedTasks || 0)), 0)
      : 0;
    const attemptedTasks = hasMembers
      ? members.reduce((s, p) => s + Math.max(0, Number(p.attemptedTasks || 0)), 0)
      : 0;
    const correctTasks = hasMembers
      ? members.reduce((s, p) => s + Math.max(0, Number(p.correctTasks || 0)), 0)
      : 0;
    const accuracyPct =
      attemptedTasks > 0
        ? Math.min(100, Math.max(0, Math.round((correctTasks / attemptedTasks) * 100)))
        : 100;

    next[team.id] = {
      teamId: team.id,
      teamName: team.name,
      accentColor: team.accentColor,
      points: Math.min(500000, points),
      completedTasks,
      targetTasks,
      attemptedTasks,
      correctTasks,
      accuracyPct,
      streak: hasMembers ? Math.max(0, Number(prev?.streak || 0)) : 0,
      memberNames: members.map((m) =>
        m.playerUid === room.hostUid ? `${m.nickname} (Host)` : m.nickname
      ),
      lastEvent: hasMembers
        ? prev?.lastEvent && prev.lastEvent !== 'Waiting for players'
          ? prev.lastEvent
          : `${members.length} ready`
        : 'Waiting for players',
    };
  }
  return next;
}

export function applyArcadePlayerJoinOrTeamSwitch(
  room: Pick<HostArcadeRoom, 'teams' | 'teamMetrics' | 'players' | 'targetTasks' | 'hostUid'>,
  {
    playerUid,
    nickname,
    avatarColor = 'INDIGO',
    preferredTeamId = '',
  }: {
    playerUid: string;
    nickname: string;
    avatarColor?: string;
    preferredTeamId?: string;
  }
): {
  players: Record<string, HostArcadePlayer>;
  teamMetrics: Record<string, ArcadeTeamMetric>;
  teamId: string;
} {
  const players: Record<string, HostArcadePlayer> = { ...(room.players || {}) };
  const existing = players[playerUid];
  const teams = room.teams || [];

  let chosenTeamId = existing?.teamId || '';
  if (preferredTeamId && teams.some((t) => t.id === preferredTeamId)) {
    chosenTeamId = preferredTeamId;
  } else if (!chosenTeamId || !teams.some((t) => t.id === chosenTeamId)) {
    const counts = teams.map((t) => ({
      id: t.id,
      count: Object.values(players).filter((p) => p.teamId === t.id).length,
    }));
    counts.sort((a, b) => a.count - b.count);
    chosenTeamId = counts[0]?.id || teams[0]?.id || 'team_alpha';
  }

  const cleanNick = String(nickname || existing?.nickname || 'Player').trim().slice(0, 24) || 'Player';
  players[playerUid] = {
    playerUid,
    nickname: cleanNick,
    avatarColor: String(avatarColor || existing?.avatarColor || 'INDIGO').slice(0, 20),
    teamId: chosenTeamId,
    points: Math.max(0, Math.round(Number(existing?.points || 0))),
    completedTasks: Math.max(0, Math.round(Number(existing?.completedTasks || 0))),
    correctTasks: Math.max(0, Math.round(Number(existing?.correctTasks || 0))),
    attemptedTasks: Math.max(0, Math.round(Number(existing?.attemptedTasks || 0))),
  };

  const teamMetrics = rebuildArcadeTeamMetrics({
    ...room,
    players,
  });

  return { players, teamMetrics, teamId: chosenTeamId };
}

export function applyArcadePlayerLeave(
  room: Pick<HostArcadeRoom, 'teams' | 'teamMetrics' | 'players' | 'targetTasks' | 'hostUid'>,
  playerUid: string
): {
  players: Record<string, HostArcadePlayer>;
  teamMetrics: Record<string, ArcadeTeamMetric>;
} {
  const players: Record<string, HostArcadePlayer> = { ...(room.players || {}) };
  delete players[playerUid];
  const teamMetrics = rebuildArcadeTeamMetrics({
    ...room,
    players,
  });
  return { players, teamMetrics };
}

export function applyArcadeTaskScoreUpdate(
  room: Pick<HostArcadeRoom, 'teams' | 'teamMetrics' | 'players' | 'targetTasks' | 'hostUid'>,
  {
    playerUid,
    nickname,
    avatarColor = 'INDIGO',
    teamIdFallback,
    correct,
    pointsDelta,
    streak,
    eventLabel,
  }: {
    playerUid: string;
    nickname: string;
    avatarColor?: string;
    teamIdFallback?: string;
    correct: boolean;
    pointsDelta: number;
    streak?: number;
    eventLabel?: string;
  }
): {
  players: Record<string, HostArcadePlayer>;
  teamMetrics: Record<string, ArcadeTeamMetric>;
  resolvedTeamId: string;
  playerScore: number;
} {
  const players: Record<string, HostArcadePlayer> = { ...(room.players || {}) };
  const existing = players[playerUid];
  const teams = room.teams || [];

  const resolvedTeamId =
    (existing?.teamId && teams.some((t) => t.id === existing.teamId) && existing.teamId) ||
    (teamIdFallback && teams.some((t) => t.id === teamIdFallback) && teamIdFallback) ||
    teams[0]?.id ||
    'team_alpha';

  const cleanNick = String(existing?.nickname || nickname || 'Player').trim().slice(0, 24) || 'Player';
  const safeDelta = correct
    ? Math.min(Math.max(0, Math.round(Number(pointsDelta || 0))), 50000)
    : 0;

  const prevPoints = Math.max(0, Math.round(Number(existing?.points || 0)));
  const nextPoints = Math.min(500000, prevPoints + safeDelta);

  players[playerUid] = {
    playerUid,
    nickname: cleanNick,
    avatarColor: String(existing?.avatarColor || avatarColor || 'INDIGO').slice(0, 20),
    teamId: resolvedTeamId,
    points: nextPoints,
    attemptedTasks: Math.max(0, Math.round(Number(existing?.attemptedTasks || 0))) + 1,
    correctTasks: Math.max(0, Math.round(Number(existing?.correctTasks || 0))) + (correct ? 1 : 0),
    completedTasks: Math.max(0, Math.round(Number(existing?.completedTasks || 0))) + (correct ? 1 : 0),
  };

  const teamMetrics = rebuildArcadeTeamMetrics({
    ...room,
    players,
  });

  if (teamMetrics[resolvedTeamId]) {
    const prevStreak = Math.max(0, Number(room.teamMetrics?.[resolvedTeamId]?.streak || 0));
    const nextStreak =
      typeof streak === 'number'
        ? Math.max(0, Math.round(streak))
        : correct
          ? prevStreak + 1
          : 0;
    teamMetrics[resolvedTeamId] = {
      ...teamMetrics[resolvedTeamId],
      streak: nextStreak,
      lastEvent:
        eventLabel ||
        (correct ? `+${safeDelta} pts (${cleanNick})` : `Missed (${cleanNick})`),
    };
  }

  return {
    players,
    teamMetrics,
    resolvedTeamId,
    playerScore: nextPoints,
  };
}

export function applySpeakingPlayerJoin(
  room: Pick<LocalSpeakingRoom, 'players'>,
  {
    playerUid,
    nickname,
    avatarColor = 'CORAL',
  }: {
    playerUid: string;
    nickname: string;
    avatarColor?: string;
  }
): Record<string, LocalSpeakingPlayer> {
  const players: Record<string, LocalSpeakingPlayer> = { ...(room.players || {}) };
  const cleanNick = String(nickname || 'Speaker').trim().slice(0, 24) || 'Speaker';
  const existing = players[playerUid];
  if (!existing) {
    players[playerUid] = {
      playerUid,
      nickname: cleanNick,
      avatarColor: String(avatarColor || 'CORAL').slice(0, 20),
      totalScore: 0,
      turnsPlayed: 0,
      bestTurnScore: 0,
      bonusWordsMatched: 0,
    };
  } else {
    players[playerUid] = {
      ...existing,
      nickname: cleanNick,
      avatarColor: String(avatarColor || existing.avatarColor || 'CORAL').slice(0, 20),
    };
  }
  return players;
}

export function applySpeakingTurnScoreUpdate(
  room: Pick<LocalSpeakingRoom, 'players' | 'turns'>,
  {
    playerUid,
    nickname,
    avatarColor = 'INDIGO',
    turn,
  }: {
    playerUid: string;
    nickname: string;
    avatarColor?: string;
    turn: LocalSpeakingTurn;
  }
): {
  alreadyRecorded: boolean;
  players: Record<string, LocalSpeakingPlayer>;
  turns: LocalSpeakingTurn[];
} {
  const existingTurns = Array.isArray(room.turns) ? room.turns : [];
  if (existingTurns.some((t) => t.id === turn.id)) {
    return {
      alreadyRecorded: true,
      players: { ...(room.players || {}) },
      turns: existingTurns,
    };
  }

  const nextTurns = [...existingTurns, turn].slice(-60);
  const players: Record<string, LocalSpeakingPlayer> = { ...(room.players || {}) };
  const existing = players[playerUid];
  const turnScore = Math.max(0, Math.min(50000, Math.round(Number(turn.totalScore || 0))));
  const matchedWordsCount = Array.isArray(turn.matchedTargetWords) ? turn.matchedTargetWords.length : 0;

  players[playerUid] = {
    playerUid,
    nickname: String(nickname || existing?.nickname || 'Speaker').trim().slice(0, 24) || 'Speaker',
    avatarColor: String(existing?.avatarColor || avatarColor || 'INDIGO').slice(0, 20),
    totalScore: Math.min(
      500000,
      Math.max(0, Math.round(Number(existing?.totalScore || 0))) + turnScore
    ),
    turnsPlayed: Math.max(0, Math.round(Number(existing?.turnsPlayed || 0))) + 1,
    bestTurnScore: Math.max(Math.max(0, Math.round(Number(existing?.bestTurnScore || 0))), turnScore),
    bonusWordsMatched:
      Math.max(0, Math.round(Number(existing?.bonusWordsMatched || 0))) + matchedWordsCount,
  };

  return {
    alreadyRecorded: false,
    players,
    turns: nextTurns,
  };
}

export interface AwardProgressInput {
  xpDelta?: number;
  quizzesHostedDelta?: number;
  quizzesPlayedDelta?: number;
  cardsMasteredDelta?: number;
  sessionsCompletedDelta?: number;
  audiobooksFinishedDelta?: number;
  weeklyWordsMasteredDelta?: number;
  bestLiveQuizScoreCandidate?: number;
  pronunciationStreakCandidate?: number;
  newEarnedBadgeIds?: string[];
}

export interface AwardProgressComputedFields {
  xp: number;
  streak: number;
  dailyXp: number;
  dailyXpEpochDay: number;
  lastActiveEpochDay: number;
  quizzesHosted: number;
  quizzesPlayed: number;
  cardsMastered: number;
  sessionsCompleted: number;
  audiobooksFinished: number;
  weeklyWordsMastered: number;
  bestLiveQuizScore: number;
  pronunciationStreak: number;
  earnedBadges?: string[];
}

export function applyUserProgressUpdate(
  existingData: Record<string, unknown>,
  params: AwardProgressInput,
  todayEpochDay: number
): AwardProgressComputedFields {
  const safeXpDelta = Math.max(0, Math.round(Number(params.xpDelta || 0)));
  const safeToday = Math.max(1, Math.min(100000, Math.round(todayEpochDay)));

  const streakSync = updateStreakAndDailyXp(
    {
      streak: Math.max(0, Math.round(Number(existingData.streak || 1))),
      lastActiveEpochDay: Math.max(0, Math.round(Number(existingData.lastActiveEpochDay || 0))),
      dailyXp: Math.max(0, Math.round(Number(existingData.dailyXp || 0))),
      dailyXpEpochDay: Math.max(0, Math.round(Number(existingData.dailyXpEpochDay || 0))),
    },
    safeXpDelta,
    safeToday
  );

  const curXp = Math.max(0, Math.round(Number(existingData.xp || 0)));
  const curHosted = Math.max(0, Math.round(Number(existingData.quizzesHosted || 0)));
  const curPlayed = Math.max(0, Math.round(Number(existingData.quizzesPlayed || 0)));
  const curCards = Math.max(0, Math.round(Number(existingData.cardsMastered || 0)));
  const curSessions = Math.max(0, Math.round(Number(existingData.sessionsCompleted || 0)));
  const curAudiobooks = Math.max(0, Math.round(Number(existingData.audiobooksFinished || 0)));
  const curWeekly = Math.max(0, Math.round(Number(existingData.weeklyWordsMastered || 0)));
  const curBestQuiz = Math.max(0, Math.round(Number(existingData.bestLiveQuizScore || 0)));
  const curPronStreak = Math.max(0, Math.round(Number(existingData.pronunciationStreak || 0)));

  const nextBestCandidate = Math.min(
    Math.max(0, Math.round(Number(params.bestLiveQuizScoreCandidate || 0))),
    500000
  );
  const nextPronCandidate = Math.min(
    Math.max(0, Math.round(Number(params.pronunciationStreakCandidate || 0))),
    10000
  );

  const result: AwardProgressComputedFields = {
    xp: Math.min(10000000, curXp + safeXpDelta),
    streak: Math.min(10000, Math.max(0, streakSync.streak)),
    dailyXp: Math.min(1000000, Math.max(0, streakSync.dailyXp)),
    dailyXpEpochDay: Math.min(100000, Math.max(0, streakSync.dailyXpEpochDay)),
    lastActiveEpochDay: Math.min(100000, Math.max(0, streakSync.lastActiveEpochDay)),
    quizzesHosted: Math.min(
      100000,
      curHosted + Math.max(0, Math.round(Number(params.quizzesHostedDelta || 0)))
    ),
    quizzesPlayed: Math.min(
      100000,
      curPlayed + Math.max(0, Math.round(Number(params.quizzesPlayedDelta || 0)))
    ),
    cardsMastered: Math.min(
      100000,
      Math.max(0, curCards + Math.round(Number(params.cardsMasteredDelta || 0)))
    ),
    sessionsCompleted: Math.min(
      10000,
      curSessions + Math.max(0, Math.round(Number(params.sessionsCompletedDelta || 0)))
    ),
    audiobooksFinished: Math.min(
      10000,
      curAudiobooks + Math.max(0, Math.round(Number(params.audiobooksFinishedDelta || 0)))
    ),
    weeklyWordsMastered: Math.min(
      100000,
      Math.max(0, curWeekly + Math.round(Number(params.weeklyWordsMasteredDelta || 0)))
    ),
    bestLiveQuizScore: Math.max(curBestQuiz, nextBestCandidate),
    pronunciationStreak: Math.max(curPronStreak, nextPronCandidate),
  };

  const incomingBadges = Array.isArray(params.newEarnedBadgeIds) ? params.newEarnedBadgeIds : [];
  if (incomingBadges.length > 0) {
    const existingBadges = Array.isArray(existingData.earnedBadges)
      ? existingData.earnedBadges.map((b) => String(b))
      : [];
    const merged = Array.from(new Set([...existingBadges, ...incomingBadges.map((b) => String(b))])).slice(
      0,
      30
    );
    result.earnedBadges = merged;
  }

  return result;
}

/**
 * Authoritatively computes correctness, streak, and speed-weighted points against
 * the master QuizRoom question & timing state stored in Firestore.
 */
export function calculateMasterQuestionAnswerOutcome({
  question,
  questionStartedAtMs,
  answeredAtMs,
  prevStreak,
  selectedIndex,
  typedAnswer,
  difficulty = DifficultyLevel.MEDIUM,
  clientCorrect,
  clientPointsEarned,
}: {
  question?: Partial<QuizQuestion> | null;
  questionStartedAtMs?: number;
  answeredAtMs: number;
  prevStreak: number;
  selectedIndex: number;
  typedAnswer?: string;
  difficulty?: DifficultyLevel;
  clientCorrect: boolean;
  clientPointsEarned: number;
}): {
  correct: boolean;
  pointsEarned: number;
  nextStreak: number;
} {
  const safePrevStreak = Math.max(0, Math.min(50, Math.round(Number(prevStreak || 0))));
  if (!question) {
    const verified = Boolean(clientCorrect);
    const nextStreak = verified ? Math.min(safePrevStreak + 1, 50) : 0;
    const bounded = verified
      ? Math.min(Math.max(0, Math.round(Number(clientPointsEarned || 0))), 1000)
      : 0;
    return { correct: verified, pointsEarned: bounded, nextStreak };
  }

  const qType = getQuestionType(question);
  if (qType === 'SLIDE') {
    return {
      correct: true,
      pointsEarned: 0,
      nextStreak: safePrevStreak,
    };
  }
  if (qType === 'POLL') {
    const pollResult = computeQuizPointsForQuestion(
      question as QuizQuestion,
      true,
      0,
      1,
      safePrevStreak
    );
    return {
      correct: true,
      pointsEarned: pollResult.points,
      nextStreak: Math.min(50, pollResult.nextStreak),
    };
  }

  const isChoiceBased = qType === 'MULTIPLE_CHOICE' || qType === 'TRUE_FALSE';
  const hasTypedAnswer = qType === 'TYPE_ANSWER' && typeof typedAnswer === 'string' && typedAnswer.trim().length > 0;
  const verifiedCorrect = isChoiceBased
    ? Number(selectedIndex) === Number(question.correctIndex)
    : hasTypedAnswer
      ? evaluateTypeAnswer(question as QuizQuestion, typedAnswer!)
      : Boolean(clientCorrect);

  if (!verifiedCorrect) {
    return {
      correct: false,
      pointsEarned: 0,
      nextStreak: 0,
    };
  }

  const limitSec = Math.max(5, resolveQuestionLimitSec(question as QuizQuestion, difficulty));
  const startedMs = Number(questionStartedAtMs || 0);

  if (startedMs > 0) {
    const rawElapsedSec = (answeredAtMs - startedMs) / 1000;
    if (rawElapsedSec >= -5 && rawElapsedSec <= limitSec + 10) {
      const clampedElapsedSec = Math.max(0, Math.min(limitSec, rawElapsedSec));
      const remainingSec = Math.max(0, limitSec - clampedElapsedSec);
      const scored = computeQuizPointsForQuestion(
        question as QuizQuestion,
        true,
        remainingSec,
        limitSec,
        safePrevStreak
      );
      return {
        correct: true,
        pointsEarned: scored.points,
        nextStreak: Math.min(50, scored.nextStreak),
      };
    }
  }

  const cleanClientPoints = Math.round(Number(clientPointsEarned || 0));
  const maxPoints = computeQuizPointsForQuestion(
    question as QuizQuestion,
    true,
    limitSec,
    limitSec,
    safePrevStreak
  ).points;
  const fallbackMid = computeQuizPointsForQuestion(
    question as QuizQuestion,
    true,
    limitSec / 2,
    limitSec,
    safePrevStreak
  ).points;
  const boundedPoints =
    cleanClientPoints > 0
      ? Math.min(maxPoints, Math.max(500, cleanClientPoints))
      : fallbackMid;

  return {
    correct: true,
    pointsEarned: boundedPoints,
    nextStreak: Math.min(50, safePrevStreak + 1),
  };
}

/**
 * Normalizes and sorts player standings into plain Firestore-safe maps (<= 25 entries)
 * suitable for writing into the master `quiz_rooms/{roomCode}.leaderboard` field.
 */
export function sanitizeMasterLeaderboardEntries(players: RoomPlayer[] = []): RoomPlayer[] {
  return buildRoomLeaderboardEntries(players).map((p) => {
    const uid = String(p.playerUid || p.uid || '').trim();
    return {
      uid,
      playerUid: uid,
      ...(p.roomCode ? { roomCode: String(p.roomCode).trim().toUpperCase().slice(0, 6) } : {}),
      ...(p.hostUid ? { hostUid: String(p.hostUid).trim().slice(0, 128) } : {}),
      nickname: String(p.nickname || 'Player').trim().slice(0, 24) || 'Player',
      avatarColor: String(p.avatarColor || 'INDIGO').slice(0, 20),
      teamId: String(p.teamId || '').trim().slice(0, 60),
      teamName: String(p.teamName || '').trim().slice(0, 50),
      score: Math.max(0, Math.min(500000, Math.round(Number(p.score || 0)))),
      streak: Math.max(0, Math.min(50, Math.round(Number(p.streak || 0)))),
      lastAnswerIndex: Math.max(-1, Math.min(3, Math.round(Number(p.lastAnswerIndex ?? -1)))),
      lastAnsweredQuestion: Math.max(
        -1,
        Math.min(60, Math.round(Number(p.lastAnsweredQuestion ?? -1)))
      ),
      lastAnswerCorrect: Boolean(p.lastAnswerCorrect),
      lastPointsEarned: Math.max(0, Math.min(2000, Math.round(Number(p.lastPointsEarned || 0)))),
    };
  });
}

export function computeLeaderboardSignature(entries: RoomPlayer[] = []): string {
  return sanitizeMasterLeaderboardEntries(entries)
    .map(
      (p) =>
        `${p.playerUid || p.uid}:${p.score}:${p.streak}:${p.lastAnsweredQuestion}:${p.lastPointsEarned}:${p.lastAnswerCorrect ? 1 : 0}:${p.teamId || ''}`
    )
    .join('|');
}

