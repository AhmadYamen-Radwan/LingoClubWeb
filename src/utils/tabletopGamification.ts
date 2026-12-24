export type TabletopGameId = 'CHESS' | 'TARNEEB' | 'UNO' | 'TEAM_BUILDER';

export interface TabletopGameStats {
  gameId: TabletopGameId;
  gamesPlayed: number;
  wins: number;
  losses: number;
  draws: number;
  currentStreak: number;
  bestStreak: number;
  totalXp: number;
}

export type TabletopOutcome = 'WIN' | 'LOSS' | 'DRAW';

export interface TabletopMatchResult {
  stats: TabletopGameStats;
  xpEarned: number;
  isNewBestStreak: boolean;
}

export interface TabletopRosterPreset {
  id: string;
  name: string;
  namesText: string;
  teamCount: number;
  savedAtMs: number;
}

const STATS_STORAGE_KEY = 'lingoclub_tabletop_stats_v1';
const ROSTER_PRESETS_KEY = 'lingoclub_team_presets_v1';

export const TABLETOP_GAME_IDS: readonly TabletopGameId[] = [
  'CHESS',
  'TARNEEB',
  'UNO',
  'TEAM_BUILDER',
];

export function createEmptyTabletopStats(gameId: TabletopGameId): TabletopGameStats {
  return {
    gameId,
    gamesPlayed: 0,
    wins: 0,
    losses: 0,
    draws: 0,
    currentStreak: 0,
    bestStreak: 0,
    totalXp: 0,
  };
}

export function computeTabletopXp(
  gameId: TabletopGameId,
  outcome: TabletopOutcome,
  streakAfter: number,
  difficultyBonus = 0
): number {
  const baseByGame: Record<TabletopGameId, number> = {
    CHESS: 55,
    TARNEEB: 50,
    UNO: 40,
    TEAM_BUILDER: 25,
  };
  const base = baseByGame[gameId];
  if (outcome === 'LOSS') {
    return Math.max(10, Math.round(base * 0.35));
  }
  if (outcome === 'DRAW') {
    return Math.max(20, Math.round(base * 0.6) + Math.min(15, difficultyBonus));
  }
  const streakBonus = Math.min(35, Math.max(0, streakAfter - 1) * 8);
  return base + streakBonus + Math.max(0, Math.min(40, difficultyBonus));
}

export function recordTabletopMatch(
  prev: TabletopGameStats | undefined,
  gameId: TabletopGameId,
  outcome: TabletopOutcome,
  difficultyBonus = 0
): TabletopMatchResult {
  const base = prev ? { ...prev } : createEmptyTabletopStats(gameId);
  const nextStreak =
    outcome === 'WIN'
      ? base.currentStreak + 1
      : outcome === 'DRAW'
      ? base.currentStreak
      : 0;
  const isNewBestStreak = outcome === 'WIN' && nextStreak > base.bestStreak;
  const xpEarned = computeTabletopXp(gameId, outcome, nextStreak, difficultyBonus);

  const stats: TabletopGameStats = {
    gameId,
    gamesPlayed: base.gamesPlayed + 1,
    wins: base.wins + (outcome === 'WIN' ? 1 : 0),
    losses: base.losses + (outcome === 'LOSS' ? 1 : 0),
    draws: base.draws + (outcome === 'DRAW' ? 1 : 0),
    currentStreak: nextStreak,
    bestStreak: Math.max(base.bestStreak, nextStreak),
    totalXp: base.totalXp + xpEarned,
  };
  return { stats, xpEarned, isNewBestStreak };
}

export function getTabletopRank(totalXp: number): {
  icon: string;
  titleEn: string;
  titleAr: string;
} {
  if (totalXp >= 600) return { icon: '👑', titleEn: 'Grandmaster', titleAr: 'أستاذ كبير' };
  if (totalXp >= 320) return { icon: '🏆', titleEn: 'Strategist', titleAr: 'خبير تكتيكي' };
  if (totalXp >= 150) return { icon: '⚔️', titleEn: 'Challenger', titleAr: 'متحدٍ صاعد' };
  return { icon: '🎲', titleEn: 'Rookie', titleAr: 'مبتدئ الطاولة' };
}

export function loadAllTabletopStats(): Record<TabletopGameId, TabletopGameStats> {
  const empty: Record<TabletopGameId, TabletopGameStats> = {
    CHESS: createEmptyTabletopStats('CHESS'),
    TARNEEB: createEmptyTabletopStats('TARNEEB'),
    UNO: createEmptyTabletopStats('UNO'),
    TEAM_BUILDER: createEmptyTabletopStats('TEAM_BUILDER'),
  };
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STATS_STORAGE_KEY) : null;
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<Record<TabletopGameId, Partial<TabletopGameStats>>>;
    for (const id of TABLETOP_GAME_IDS) {
      const item = parsed?.[id];
      if (!item || typeof item !== 'object') continue;
      empty[id] = {
        gameId: id,
        gamesPlayed: Math.max(0, Number(item.gamesPlayed || 0)),
        wins: Math.max(0, Number(item.wins || 0)),
        losses: Math.max(0, Number(item.losses || 0)),
        draws: Math.max(0, Number(item.draws || 0)),
        currentStreak: Math.max(0, Number(item.currentStreak || 0)),
        bestStreak: Math.max(0, Number(item.bestStreak || 0)),
        totalXp: Math.max(0, Number(item.totalXp || 0)),
      };
    }
  } catch {
    // Ignore storage read errors
  }
  return empty;
}

export function saveAllTabletopStats(map: Record<TabletopGameId, TabletopGameStats>): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STATS_STORAGE_KEY, JSON.stringify(map));
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function loadTeamRosterPresets(): TabletopRosterPreset[] {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(ROSTER_PRESETS_KEY) : null;
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((p) => p && typeof p.id === 'string' && typeof p.name === 'string' && typeof p.namesText === 'string')
      .slice(0, 10);
  } catch {
    return [];
  }
}

export function saveTeamRosterPresets(presets: TabletopRosterPreset[]): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(ROSTER_PRESETS_KEY, JSON.stringify(presets.slice(0, 10)));
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function upsertTeamRosterPreset(
  existing: TabletopRosterPreset[],
  name: string,
  namesText: string,
  teamCount: number
): TabletopRosterPreset[] {
  const cleanName = name.trim().slice(0, 32);
  const cleanNames = namesText.trim();
  if (!cleanName || !cleanNames) return existing;
  const id = cleanName.toLowerCase().replace(/[^a-z0-9\u0600-\u06ff]+/g, '-').slice(0, 28) || `preset-${Date.now()}`;
  const entry: TabletopRosterPreset = {
    id,
    name: cleanName,
    namesText: cleanNames,
    teamCount: Math.max(2, Math.min(6, Math.round(teamCount))),
    savedAtMs: Date.now(),
  };
  const next = [entry, ...existing.filter((p) => p.id !== id)].slice(0, 8);
  return next;
}
