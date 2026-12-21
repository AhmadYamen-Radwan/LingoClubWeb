export type ArcadePowerUpId = 'freeze' | 'fiftyFifty' | 'extraHeart' | 'hint';

export interface ArcadePowerUpDef {
  id: ArcadePowerUpId;
  icon: string;
  nameEn: string;
  nameAr: string;
  descEn: string;
  descAr: string;
  cost: number;
}

export const POWER_UP_CATALOG: readonly ArcadePowerUpDef[] = [
  {
    id: 'freeze',
    icon: '❄️',
    nameEn: 'Time Freeze',
    nameAr: 'تجميد الوقت',
    descEn: 'Pause the timer or falling waves for 5 seconds',
    descAr: 'إيقاف المؤقت أو الموجات مؤقتاً لمدة 5 ثوانٍ',
    cost: 40,
  },
  {
    id: 'fiftyFifty',
    icon: '✂️',
    nameEn: '50/50 Cut',
    nameAr: 'حذف إجابتين',
    descEn: 'Eliminate two wrong choices in Blitz or Wave rounds',
    descAr: 'حذف خيارين خاطئين في الجولات السريعة',
    cost: 35,
  },
  {
    id: 'extraHeart',
    icon: '❤️',
    nameEn: 'Extra Heart',
    nameAr: 'قلب إضافي',
    descEn: 'Restore +1 heart during survival and maze runs',
    descAr: 'استعادة قلب واحد أثناء جولات البقاء والمتاهة',
    cost: 55,
  },
  {
    id: 'hint',
    icon: '💡',
    nameEn: 'Hint Token',
    nameAr: 'رمز تلميح',
    descEn: 'Reveal a clue letter in Detective or Vault games',
    descAr: 'كشف حرف مساعد في ألعاب التحقيق والخزنة',
    cost: 30,
  },
];

export interface ArcadeModeStats {
  plays: number;
  bestScore: number;
  bestAccuracy: number;
  bestCombo: number;
  stars: number; // 0..3
}

export interface ArcadeDailyMissionState {
  dateKey: string;
  progress: Record<string, number>;
  claimedIds: string[];
}

export interface ArcadeGamificationState {
  coins: number;
  totalCoinsEarned: number;
  totalRuns: number;
  totalCorrect: number;
  totalScore: number;
  bestGlobalCombo: number;
  arcadeStreakDays: number;
  lastPlayedDateKey: string;
  modeStats: Record<string, ArcadeModeStats>;
  inventory: Record<ArcadePowerUpId, number>;
  unlockedAchievements: string[];
  dailyMissions: ArcadeDailyMissionState;
  dailyFeaturedClaimedDate: string;
  dailyModesPlayedDate: string;
  dailyModesPlayed: string[];
}

export interface ArcadeRankInfo {
  tierIndex: number;
  nameEn: string;
  nameAr: string;
  icon: string;
  minScore: number;
  nextThreshold: number | null;
  progressPct: number;
}

export const ARCADE_RANKS: readonly Omit<ArcadeRankInfo, 'tierIndex' | 'nextThreshold' | 'progressPct'>[] = [
  { nameEn: 'Rookie', nameAr: 'مبتدئ', icon: '🥉', minScore: 0 },
  { nameEn: 'Challenger', nameAr: 'متحدٍ', icon: '🥈', minScore: 500 },
  { nameEn: 'Tactician', nameAr: 'مخطّط بارع', icon: '🎯', minScore: 1500 },
  { nameEn: 'Champion', nameAr: 'بطل الأركيد', icon: '🏆', minScore: 3200 },
  { nameEn: 'Grandmaster', nameAr: 'أستاذ كبير', icon: '👑', minScore: 6000 },
  { nameEn: 'Legend', nameAr: 'أسطورة', icon: '🔥', minScore: 10000 },
];

export interface ArcadeMissionDef {
  id: string;
  titleEn: string;
  titleAr: string;
  descEn: string;
  descAr: string;
  icon: string;
  target: number;
  rewardCoins: number;
  rewardXp: number;
  metric: 'RUNS' | 'DISTINCT_MODES' | 'COMBO_5' | 'HIGH_ACC';
}

export const DAILY_ARCADE_MISSIONS: readonly ArcadeMissionDef[] = [
  {
    id: 'm_play_2',
    icon: '🎮',
    titleEn: 'Warm-Up Streak',
    titleAr: 'جولتا الإحماء',
    descEn: 'Complete 2 arcade rounds today',
    descAr: 'أكمل جولتين في الأركيد اليوم',
    target: 2,
    rewardCoins: 45,
    rewardXp: 35,
    metric: 'RUNS',
  },
  {
    id: 'm_variety_3',
    icon: '🧭',
    titleEn: 'Arcade Explorer',
    titleAr: 'مستكشف الأركيد',
    descEn: 'Play 3 different games today',
    descAr: 'العب 3 ألعاب مختلفة اليوم',
    target: 3,
    rewardCoins: 65,
    rewardXp: 50,
    metric: 'DISTINCT_MODES',
  },
  {
    id: 'm_combo_5',
    icon: '🔥',
    titleEn: 'Combo Igniter',
    titleAr: 'سلسلة مشتعلة',
    descEn: 'Hit a 5x streak inside any round',
    descAr: 'حقق سلسلة 5 إجابات متتالية في أي جولة',
    target: 1,
    rewardCoins: 55,
    rewardXp: 45,
    metric: 'COMBO_5',
  },
  {
    id: 'm_sharp_80',
    icon: '🎯',
    titleEn: 'Sharp Eye',
    titleAr: 'دقّة عالية',
    descEn: 'Finish a round with 80%+ accuracy',
    descAr: 'أنهِ جولة بدقة 80% أو أكثر',
    target: 1,
    rewardCoins: 50,
    rewardXp: 40,
    metric: 'HIGH_ACC',
  },
];

export interface ArcadeAchievementView {
  id: string;
  icon: string;
  titleEn: string;
  titleAr: string;
  descEn: string;
  descAr: string;
  progress: number;
  target: number;
  unlocked: boolean;
}

interface ArcadeAchievementDef {
  id: string;
  icon: string;
  titleEn: string;
  titleAr: string;
  descEn: string;
  descAr: string;
  target: number;
  getProgress: (state: ArcadeGamificationState) => number;
}

const ACHIEVEMENT_DEFS: readonly ArcadeAchievementDef[] = [
  {
    id: 'ach_first_win',
    icon: '🚀',
    titleEn: 'First Spark',
    titleAr: 'أول شرارة',
    descEn: 'Complete your first arcade game',
    descAr: 'أكمل أول لعبة في الأركيد',
    target: 1,
    getProgress: (s) => s.totalRuns,
  },
  {
    id: 'ach_five_runs',
    icon: '🕹️',
    titleEn: 'Arcade Regular',
    titleAr: 'نجم الأركيد',
    descEn: 'Complete 5 arcade rounds',
    descAr: 'أكمل 5 جولات في الأركيد',
    target: 5,
    getProgress: (s) => s.totalRuns,
  },
  {
    id: 'ach_variety_5',
    icon: '🗺️',
    titleEn: 'World Hopper',
    titleAr: 'رحّال العوالم',
    descEn: 'Try 5 different arcade games',
    descAr: 'جرّب 5 ألعاب مختلفة في الأركيد',
    target: 5,
    getProgress: (s) => Object.keys(s.modeStats).length,
  },
  {
    id: 'ach_combo_5',
    icon: '⚡',
    titleEn: 'On Fire',
    titleAr: 'مشتعل الحماس',
    descEn: 'Reach a 5x combo streak',
    descAr: 'وصل إلى سلسلة 5× متتالية',
    target: 5,
    getProgress: (s) => s.bestGlobalCombo,
  },
  {
    id: 'ach_combo_8',
    icon: '🔥',
    titleEn: 'Fever Master',
    titleAr: 'سيد الحماس',
    descEn: 'Trigger Fever Mode with an 8x streak',
    descAr: 'فعّل وضع الحماس بسلسلة 8× متتالية',
    target: 8,
    getProgress: (s) => s.bestGlobalCombo,
  },
  {
    id: 'ach_coins_300',
    icon: '🪙',
    titleEn: 'Coin Collector',
    titleAr: 'جامع العملات',
    descEn: 'Earn 300 total Arcade Coins',
    descAr: 'اجمع 300 عملة أركيد إجمالاً',
    target: 300,
    getProgress: (s) => s.totalCoinsEarned,
  },
  {
    id: 'ach_stars_10',
    icon: '⭐',
    titleEn: 'Star Hunter',
    titleAr: 'صائد النجوم',
    descEn: 'Collect 10 mastery stars across games',
    descAr: 'اجمع 10 نجوم إتقان عبر الألعاب',
    target: 10,
    getProgress: (s) => Object.values(s.modeStats).reduce((sum, m) => sum + (m.stars || 0), 0),
  },
  {
    id: 'ach_champion',
    icon: '👑',
    titleEn: 'Grand Champion',
    titleAr: 'البطل الكبير',
    descEn: 'Reach 3,200 cumulative arcade points',
    descAr: 'حقق 3,200 نقطة أركيد تراكمية',
    target: 3200,
    getProgress: (s) => s.totalScore,
  },
];

export const ARCADE_STORAGE_KEY = 'lingoclub_arcade_gamification_v1';

export function todayDateKey(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function yesterdayDateKey(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() - 1);
  return todayDateKey(dt);
}

export function createDefaultArcadeState(dateKey: string = todayDateKey()): ArcadeGamificationState {
  return {
    coins: 60, // Friendly starter pouch so players can try the shop immediately
    totalCoinsEarned: 60,
    totalRuns: 0,
    totalCorrect: 0,
    totalScore: 0,
    bestGlobalCombo: 0,
    arcadeStreakDays: 0,
    lastPlayedDateKey: '',
    modeStats: {},
    inventory: {
      freeze: 1,
      fiftyFifty: 1,
      extraHeart: 1,
      hint: 1,
    },
    unlockedAchievements: [],
    dailyMissions: {
      dateKey,
      progress: {},
      claimedIds: [],
    },
    dailyFeaturedClaimedDate: '',
    dailyModesPlayedDate: dateKey,
    dailyModesPlayed: [],
  };
}

export function normalizeArcadeState(
  raw: unknown,
  dateKey: string = todayDateKey()
): ArcadeGamificationState {
  const base = createDefaultArcadeState(dateKey);
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Partial<ArcadeGamificationState>;
  const sameDayMissions = obj.dailyMissions?.dateKey === dateKey;
  const sameDayModes = obj.dailyModesPlayedDate === dateKey;
  return {
    coins: Math.max(0, Math.floor(Number(obj.coins ?? base.coins))),
    totalCoinsEarned: Math.max(0, Math.floor(Number(obj.totalCoinsEarned ?? base.totalCoinsEarned))),
    totalRuns: Math.max(0, Math.floor(Number(obj.totalRuns ?? 0))),
    totalCorrect: Math.max(0, Math.floor(Number(obj.totalCorrect ?? 0))),
    totalScore: Math.max(0, Math.floor(Number(obj.totalScore ?? 0))),
    bestGlobalCombo: Math.max(0, Math.floor(Number(obj.bestGlobalCombo ?? 0))),
    arcadeStreakDays: Math.max(0, Math.floor(Number(obj.arcadeStreakDays ?? 0))),
    lastPlayedDateKey: typeof obj.lastPlayedDateKey === 'string' ? obj.lastPlayedDateKey : '',
    modeStats: obj.modeStats && typeof obj.modeStats === 'object' ? obj.modeStats : {},
    inventory: {
      freeze: Math.max(0, Math.floor(Number(obj.inventory?.freeze ?? base.inventory.freeze))),
      fiftyFifty: Math.max(0, Math.floor(Number(obj.inventory?.fiftyFifty ?? base.inventory.fiftyFifty))),
      extraHeart: Math.max(0, Math.floor(Number(obj.inventory?.extraHeart ?? base.inventory.extraHeart))),
      hint: Math.max(0, Math.floor(Number(obj.inventory?.hint ?? base.inventory.hint))),
    },
    unlockedAchievements: Array.isArray(obj.unlockedAchievements)
      ? obj.unlockedAchievements.map(String)
      : [],
    dailyMissions: sameDayMissions && obj.dailyMissions
      ? {
          dateKey,
          progress: obj.dailyMissions.progress || {},
          claimedIds: Array.isArray(obj.dailyMissions.claimedIds)
            ? obj.dailyMissions.claimedIds.map(String)
            : [],
        }
      : { dateKey, progress: {}, claimedIds: [] },
    dailyFeaturedClaimedDate:
      typeof obj.dailyFeaturedClaimedDate === 'string' ? obj.dailyFeaturedClaimedDate : '',
    dailyModesPlayedDate: dateKey,
    dailyModesPlayed: sameDayModes && Array.isArray(obj.dailyModesPlayed)
      ? Array.from(new Set(obj.dailyModesPlayed.map(String)))
      : [],
  };
}

export function loadArcadeGamificationState(
  dateKey: string = todayDateKey()
): ArcadeGamificationState {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return createDefaultArcadeState(dateKey);
    }
    const raw = window.localStorage.getItem(ARCADE_STORAGE_KEY);
    if (!raw) return createDefaultArcadeState(dateKey);
    return normalizeArcadeState(JSON.parse(raw), dateKey);
  } catch {
    return createDefaultArcadeState(dateKey);
  }
}

export function saveArcadeGamificationState(state: ArcadeGamificationState): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(ARCADE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota or private-mode failures
  }
}

export function getArcadeRankInfo(totalScore: number): ArcadeRankInfo {
  const safe = Math.max(0, Math.floor(totalScore));
  let idx = 0;
  for (let i = 0; i < ARCADE_RANKS.length; i++) {
    if (safe >= ARCADE_RANKS[i].minScore) idx = i;
  }
  const cur = ARCADE_RANKS[idx];
  const next = ARCADE_RANKS[idx + 1] || null;
  const progressPct = next
    ? Math.min(100, Math.max(0, Math.round(((safe - cur.minScore) / (next.minScore - cur.minScore)) * 100)))
    : 100;
  return {
    tierIndex: idx,
    ...cur,
    nextThreshold: next ? next.minScore : null,
    progressPct,
  };
}

export function computeModeStars(score: number, accuracyPct: number): number {
  if (score <= 0) return 0;
  if (accuracyPct >= 90 && score >= 140) return 3;
  if (accuracyPct >= 70 && score >= 70) return 2;
  return 1;
}

export interface ComboMultiplierInfo {
  combo: number;
  multiplier: number;
  labelEn: string;
  labelAr: string;
  isFever: boolean;
  tier: 'BASE' | 'WARM' | 'HOT' | 'FEVER';
  meterPct: number;
}

export function getComboMultiplierInfo(combo: number): ComboMultiplierInfo {
  const safe = Math.max(0, Math.floor(combo));
  const meterPct = Math.min(100, Math.round((safe / 8) * 100));
  if (safe >= 8) {
    return { combo: safe, multiplier: 3, labelEn: 'FEVER', labelAr: 'وضع الحماس', isFever: true, tier: 'FEVER', meterPct: 100 };
  }
  if (safe >= 5) {
    return { combo: safe, multiplier: 2, labelEn: 'BLAZING', labelAr: 'مشتعل', isFever: false, tier: 'HOT', meterPct };
  }
  if (safe >= 3) {
    return { combo: safe, multiplier: 1.5, labelEn: 'STREAK', labelAr: 'سلسلة', isFever: false, tier: 'WARM', meterPct };
  }
  return { combo: safe, multiplier: 1, labelEn: 'COMBO', labelAr: 'كومبو', isFever: false, tier: 'BASE', meterPct };
}

function hashText(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function getDailyFeaturedModeId(
  modeIds: readonly string[],
  dateKey: string = todayDateKey()
): string {
  if (modeIds.length === 0) return '';
  const idx = hashText(`arcade_featured:${dateKey}`) % modeIds.length;
  return modeIds[idx] || modeIds[0];
}

export function getArcadeAchievements(
  state: ArcadeGamificationState
): ArcadeAchievementView[] {
  const unlockedSet = new Set(state.unlockedAchievements);
  return ACHIEVEMENT_DEFS.map((def) => {
    const progress = Math.min(def.target, Math.max(0, def.getProgress(state)));
    return {
      id: def.id,
      icon: def.icon,
      titleEn: def.titleEn,
      titleAr: def.titleAr,
      descEn: def.descEn,
      descAr: def.descAr,
      progress,
      target: def.target,
      unlocked: unlockedSet.has(def.id) || progress >= def.target,
    };
  });
}

export function getTotalArcadeStars(state: ArcadeGamificationState): number {
  return Object.values(state.modeStats).reduce((sum, item) => sum + (item.stars || 0), 0);
}

export interface RunRewardSummary {
  coinsEarned: number;
  featuredBonusCoins: number;
  personalBestCoins: number;
  isNewBest: boolean;
  previousBest: number;
  starsEarned: number;
  newStarsTotal: number;
  rankedUp: boolean;
  newRank: ArcadeRankInfo;
  newlyUnlockedAchievements: ArcadeAchievementView[];
  claimableMissionsCount: number;
}

export function recordArcadeRunResult(
  prev: ArcadeGamificationState,
  input: {
    modeId: string;
    score: number;
    accuracyPct: number;
    correctCount: number;
    bestCombo: number;
    featuredModeId?: string;
    dateKey?: string;
  }
): { nextState: ArcadeGamificationState; rewardSummary: RunRewardSummary } {
  const dateKey = input.dateKey || todayDateKey();
  const safeState = normalizeArcadeState(prev, dateKey);
  const safeScore = Math.max(0, Math.round(input.score));
  const safeAcc = Math.min(100, Math.max(0, Math.round(input.accuracyPct)));
  const safeCorrect = Math.max(0, Math.round(input.correctCount));
  const safeCombo = Math.max(0, Math.round(input.bestCombo));

  const prevRank = getArcadeRankInfo(safeState.totalScore);
  const prevMode = safeState.modeStats[input.modeId] || {
    plays: 0,
    bestScore: 0,
    bestAccuracy: 0,
    bestCombo: 0,
    stars: 0,
  };

  const isNewBest = safeScore > prevMode.bestScore && safeScore > 0;
  const runStars = computeModeStars(safeScore, safeAcc);
  const updatedMode: ArcadeModeStats = {
    plays: prevMode.plays + 1,
    bestScore: Math.max(prevMode.bestScore, safeScore),
    bestAccuracy: Math.max(prevMode.bestAccuracy, safeAcc),
    bestCombo: Math.max(prevMode.bestCombo, safeCombo),
    stars: Math.max(prevMode.stars, runStars),
  };

  const baseCoins = Math.max(12, Math.round(safeScore / 10) + safeCombo * 2);
  const isFeatured = Boolean(input.featuredModeId && input.featuredModeId === input.modeId);
  const featuredBonusCoins = isFeatured ? baseCoins : 0; // Double coins on daily featured!
  const personalBestCoins = isNewBest ? 20 : 0;
  const coinsEarned = baseCoins + featuredBonusCoins + personalBestCoins;

  const dailyModesPlayed = Array.from(new Set([...safeState.dailyModesPlayed, input.modeId]));

  // Streak days
  let nextStreakDays = safeState.arcadeStreakDays;
  if (safeState.lastPlayedDateKey !== dateKey) {
    nextStreakDays =
      safeState.lastPlayedDateKey === yesterdayDateKey(dateKey)
        ? safeState.arcadeStreakDays + 1
        : 1;
  }

  // Daily mission progress
  const prevProgress = safeState.dailyMissions.progress || {};
  const nextProgress: Record<string, number> = {
    ...prevProgress,
    RUNS: (prevProgress.RUNS || 0) + 1,
    DISTINCT_MODES: dailyModesPlayed.length,
    COMBO_5: Math.max(prevProgress.COMBO_5 || 0, safeCombo >= 5 ? 1 : 0),
    HIGH_ACC: Math.max(prevProgress.HIGH_ACC || 0, safeAcc >= 80 && safeCorrect >= 1 ? 1 : 0),
  };

  const nextBase: ArcadeGamificationState = {
    ...safeState,
    coins: safeState.coins + coinsEarned,
    totalCoinsEarned: safeState.totalCoinsEarned + coinsEarned,
    totalRuns: safeState.totalRuns + 1,
    totalCorrect: safeState.totalCorrect + safeCorrect,
    totalScore: safeState.totalScore + safeScore,
    bestGlobalCombo: Math.max(safeState.bestGlobalCombo, safeCombo),
    arcadeStreakDays: nextStreakDays,
    lastPlayedDateKey: dateKey,
    modeStats: {
      ...safeState.modeStats,
      [input.modeId]: updatedMode,
    },
    dailyMissions: {
      dateKey,
      progress: nextProgress,
      claimedIds: [...safeState.dailyMissions.claimedIds],
    },
    dailyFeaturedClaimedDate: isFeatured ? dateKey : safeState.dailyFeaturedClaimedDate,
    dailyModesPlayedDate: dateKey,
    dailyModesPlayed,
  };

  const allAchievements = getArcadeAchievements(nextBase);
  const prevUnlocked = new Set(safeState.unlockedAchievements);
  const newlyUnlockedAchievements = allAchievements.filter(
    (a) => a.unlocked && !prevUnlocked.has(a.id)
  );
  const finalUnlockedIds = Array.from(
    new Set([...safeState.unlockedAchievements, ...allAchievements.filter((a) => a.unlocked).map((a) => a.id)])
  );

  // Bonus +15 coins per newly unlocked trophy
  const achBonusCoins = newlyUnlockedAchievements.length * 15;
  const nextState: ArcadeGamificationState = {
    ...nextBase,
    coins: nextBase.coins + achBonusCoins,
    totalCoinsEarned: nextBase.totalCoinsEarned + achBonusCoins,
    unlockedAchievements: finalUnlockedIds,
  };

  const newRank = getArcadeRankInfo(nextState.totalScore);
  const claimableMissionsCount = DAILY_ARCADE_MISSIONS.filter((m) => {
    const cur = nextState.dailyMissions.progress[m.metric] || 0;
    return cur >= m.target && !nextState.dailyMissions.claimedIds.includes(m.id);
  }).length;

  return {
    nextState,
    rewardSummary: {
      coinsEarned: coinsEarned + achBonusCoins,
      featuredBonusCoins,
      personalBestCoins,
      isNewBest,
      previousBest: prevMode.bestScore,
      starsEarned: runStars,
      newStarsTotal: getTotalArcadeStars(nextState),
      rankedUp: newRank.tierIndex > prevRank.tierIndex,
      newRank,
      newlyUnlockedAchievements,
      claimableMissionsCount,
    },
  };
}

export function claimArcadeMission(
  prev: ArcadeGamificationState,
  missionId: string,
  dateKey: string = todayDateKey()
): { nextState: ArcadeGamificationState; claimed: boolean; rewardCoins: number; rewardXp: number } {
  const safe = normalizeArcadeState(prev, dateKey);
  const mission = DAILY_ARCADE_MISSIONS.find((m) => m.id === missionId);
  if (!mission) return { nextState: safe, claimed: false, rewardCoins: 0, rewardXp: 0 };
  if (safe.dailyMissions.claimedIds.includes(missionId)) {
    return { nextState: safe, claimed: false, rewardCoins: 0, rewardXp: 0 };
  }
  const progress = safe.dailyMissions.progress[mission.metric] || 0;
  if (progress < mission.target) {
    return { nextState: safe, claimed: false, rewardCoins: 0, rewardXp: 0 };
  }
  const nextState: ArcadeGamificationState = {
    ...safe,
    coins: safe.coins + mission.rewardCoins,
    totalCoinsEarned: safe.totalCoinsEarned + mission.rewardCoins,
    dailyMissions: {
      ...safe.dailyMissions,
      claimedIds: [...safe.dailyMissions.claimedIds, missionId],
    },
  };
  return {
    nextState,
    claimed: true,
    rewardCoins: mission.rewardCoins,
    rewardXp: mission.rewardXp,
  };
}

export function buyPowerUp(
  prev: ArcadeGamificationState,
  powerUpId: ArcadePowerUpId
): { nextState: ArcadeGamificationState; purchased: boolean; cost: number } {
  const def = POWER_UP_CATALOG.find((p) => p.id === powerUpId);
  if (!def) return { nextState: prev, purchased: false, cost: 0 };
  if (prev.coins < def.cost) return { nextState: prev, purchased: false, cost: def.cost };
  return {
    nextState: {
      ...prev,
      coins: prev.coins - def.cost,
      inventory: {
        ...prev.inventory,
        [powerUpId]: (prev.inventory[powerUpId] || 0) + 1,
      },
    },
    purchased: true,
    cost: def.cost,
  };
}

export function consumePowerUp(
  prev: ArcadeGamificationState,
  powerUpId: ArcadePowerUpId
): { nextState: ArcadeGamificationState; consumed: boolean } {
  const count = prev.inventory[powerUpId] || 0;
  if (count <= 0) return { nextState: prev, consumed: false };
  return {
    nextState: {
      ...prev,
      inventory: {
        ...prev.inventory,
        [powerUpId]: count - 1,
      },
    },
    consumed: true,
  };
}
