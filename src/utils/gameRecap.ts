export type RecapItemStatus = 'MASTERED' | 'MISSED' | 'PASSED';

export type RecapTier = 'GOLD' | 'SILVER' | 'BRONZE' | 'TRY_AGAIN';

export interface RecapReviewItem {
  id: string;
  label: string;
  detail?: string;
  status: RecapItemStatus;
  speakText?: string;
}

export interface RoundRecapStatsInput {
  score: number;
  correct: number;
  total: number;
  bestStreak?: number;
  xpEarned?: number;
}

export interface RoundRecapStats {
  score: number;
  correct: number;
  total: number;
  accuracyPct: number;
  bestStreak: number;
  xpEarned: number;
  tier: RecapTier;
  badgeEmoji: string;
  titleEn: string;
  titleAr: string;
}

export function computeRoundRecapStats(input: RoundRecapStatsInput): RoundRecapStats {
  const score = Math.max(0, Math.round(Number(input.score) || 0));
  const correct = Math.max(0, Math.round(Number(input.correct) || 0));
  const rawTotal = Math.max(0, Math.round(Number(input.total) || 0));
  const total = Math.max(rawTotal, correct);
  const accuracyPct = total > 0 ? Math.min(100, Math.round((correct / total) * 100)) : 0;
  const bestStreak = Math.max(0, Math.round(Number(input.bestStreak) || 0));
  const xpEarned = Math.max(0, Math.round(Number(input.xpEarned) || 0));

  let tier: RecapTier = 'TRY_AGAIN';
  let badgeEmoji = '💪';
  let titleEn = 'Great Practice!';
  let titleAr = 'تدريب رائع!';

  if (accuracyPct >= 85 && total > 0) {
    tier = 'GOLD';
    badgeEmoji = '🏆';
    titleEn = 'Champion Round!';
    titleAr = 'جولة بطولية!';
  } else if (accuracyPct >= 65 && total > 0) {
    tier = 'SILVER';
    badgeEmoji = '🥈';
    titleEn = 'Strong Run!';
    titleAr = 'أداء قوي!';
  } else if (accuracyPct >= 40 && total > 0) {
    tier = 'BRONZE';
    badgeEmoji = '🥉';
    titleEn = 'Solid Progress!';
    titleAr = 'تقدم ممتاز!';
  }

  return {
    score,
    correct,
    total,
    accuracyPct,
    bestStreak,
    xpEarned,
    tier,
    badgeEmoji,
    titleEn,
    titleAr,
  };
}

export function filterReplayItems(items: RecapReviewItem[]): RecapReviewItem[] {
  return items.filter((item) => item.status === 'MISSED' || item.status === 'PASSED');
}

export function computeGuessingStreakBonus(streakAfterHit: number): number {
  const cleanStreak = Math.max(1, Math.round(streakAfterHit));
  if (cleanStreak >= 6) return 50;
  if (cleanStreak >= 4) return 35;
  if (cleanStreak >= 2) return 20;
  return 0;
}

export function buildRoundRecapShareText(params: {
  gameTitle: string;
  stats: RoundRecapStats;
  items?: RecapReviewItem[];
  isArabic?: boolean;
}): string {
  const { gameTitle, stats, items = [], isArabic = false } = params;
  const replayCount = filterReplayItems(items).length;

  if (isArabic) {
    const lines = [
      `${stats.badgeEmoji} ${gameTitle} — ${stats.titleAr}`,
      `النقاط: ${stats.score.toLocaleString()} | الدقة: ${stats.accuracyPct}% (${stats.correct}/${stats.total})`,
      `أفضل سلسلة: ${stats.bestStreak}x | الخبرة: +${stats.xpEarned} XP`,
    ];
    if (replayCount > 0) {
      lines.push(`عناصر للمراجعة: ${replayCount}`);
    }
    return lines.join('\n');
  }

  const lines = [
    `${stats.badgeEmoji} ${gameTitle} — ${stats.titleEn}`,
    `Score: ${stats.score.toLocaleString()} | Accuracy: ${stats.accuracyPct}% (${stats.correct}/${stats.total})`,
    `Best Streak: ${stats.bestStreak}x | Earned: +${stats.xpEarned} XP`,
  ];
  if (replayCount > 0) {
    lines.push(`To Replay: ${replayCount} item(s)`);
  }
  return lines.join('\n');
}
