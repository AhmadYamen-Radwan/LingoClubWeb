export function computeRoleplayXp(accuracyPct: number): number {
  const pct = Math.max(0, Math.min(100, Math.round(Number(accuracyPct) || 0)));
  if (pct < 25) return 5;
  if (pct < 50) return 15;
  if (pct < 75) return 25;
  if (pct < 90) return 35;
  return 40;
}

export function computeQuickCheckReward(correctCount: number, totalCount: number): {
  score: number;
  xpDelta: number;
  accuracyPct: number;
} {
  const total = Math.max(1, Math.round(Number(totalCount) || 1));
  const correct = Math.max(0, Math.min(total, Math.round(Number(correctCount) || 0)));
  const accuracyPct = Math.round((correct / total) * 100);
  const score = correct * 20;
  const xpDelta = correct === 0 ? 5 : Math.min(40, Math.max(10, Math.round((correct / total) * 40 / 5) * 5));
  return { score, xpDelta, accuracyPct };
}

export function computeSpeakingTurnXp(totalScore: number): number {
  const score = Math.max(0, Math.min(100, Math.round(Number(totalScore) || 0)));
  if (score < 30) return 15;
  if (score < 55) return 25;
  if (score < 75) return 35;
  if (score < 90) return 45;
  return 55;
}

export function computeSpeakingDuelXp(winnerTotalScore: number, totalTurns: number): number {
  const avgScore = totalTurns > 0 ? winnerTotalScore / Math.max(1, totalTurns) : winnerTotalScore;
  const clamped = Math.max(0, Math.min(100, Math.round(Number(avgScore) || 0)));
  if (clamped < 35) return 25;
  if (clamped < 60) return 40;
  if (clamped < 80) return 55;
  return 70;
}

export function computeChallengeXp(correctCount: number, totalCount: number, maxXp = 40): number {
  const total = Math.max(1, Math.round(Number(totalCount) || 1));
  const correct = Math.max(0, Math.min(total, Math.round(Number(correctCount) || 0)));
  if (correct === 0) return 5;
  return Math.max(10, Math.min(maxXp, Math.round(((correct / total) * maxXp) / 5) * 5));
}

export function computeCurriculumSessionXp(newlyCompleted: boolean): number {
  return newlyCompleted ? 80 : 15;
}

export function computeRobloxStagePoints(basePoints: number, xpMultiplier: number): number {
  const safeBase = Math.max(0, Number(basePoints) || 0);
  const safeMult = Math.max(0.5, Number(xpMultiplier) || 1);
  return Math.round(safeBase * safeMult);
}

export type PuzzleMode = 'SENTENCE' | 'MATCH' | 'CLOZE';

const PUZZLE_MAX_XP: Record<PuzzleMode, number> = {
  CLOZE: 25,
  SENTENCE: 30,
  MATCH: 35,
};

export function computePuzzleReward(
  mode: PuzzleMode,
  opts?: { mistakes?: number; usedHint?: boolean }
): { score: number; xpDelta: number } {
  const mistakes = Math.max(0, Math.floor(Number(opts?.mistakes) || 0));
  const usedHint = Boolean(opts?.usedHint);
  const rawScore = 100 - mistakes * 20 - (usedHint ? 15 : 0);
  const score = Math.max(40, Math.min(100, rawScore));
  const maxXp = PUZZLE_MAX_XP[mode];
  const xpDelta = Math.max(10, Math.min(maxXp, Math.round(((score / 100) * maxXp) / 5) * 5));
  return { score, xpDelta };
}

export type ArcadePointTier = 'BONUS' | 'MICRO' | 'STANDARD' | 'CHALLENGE' | 'CASE_SOLVE';

const ARCADE_TIER_BASE_POINTS: Record<ArcadePointTier, number> = {
  BONUS: 30,
  MICRO: 60,
  STANDARD: 100,
  CHALLENGE: 150,
  CASE_SOLVE: 200,
};

export function computeArcadeMiniGamePoints(
  tier: ArcadePointTier,
  xpMultiplier: number,
  opts?: { streak?: number; bonusFlat?: number }
): number {
  const base = ARCADE_TIER_BASE_POINTS[tier];
  const streak = Math.max(0, Math.floor(Number(opts?.streak) || 0));
  const streakBonus = streak >= 2 ? Math.min(streak - 1, 5) * 10 : 0;
  const bonusFlat = Math.max(0, Math.round(Number(opts?.bonusFlat) || 0));
  const safeMult = Math.max(0.5, Number(xpMultiplier) || 1);
  return Math.round((base + streakBonus + bonusFlat) * safeMult);
}
