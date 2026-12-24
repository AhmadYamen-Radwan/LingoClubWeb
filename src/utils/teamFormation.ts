export interface TeamMember {
  id: string;
  name: string;
  tier: 1 | 2 | 3; // 1 = Starter, 2 = Solid, 3 = Pro
}

export interface FormedTeam {
  id: string;
  nameEn: string;
  nameAr: string;
  emoji: string;
  accent: string;
  members: TeamMember[];
  captainId: string | null;
  score: number;
}

export interface MatchPairing {
  round: number;
  teamAId: string;
  teamBId: string;
}

const TEAM_PRESETS: Array<{ nameEn: string; nameAr: string; emoji: string; accent: string }> = [
  { nameEn: 'Falcons', nameAr: 'الصقور', emoji: '🦅', accent: '#563AE4' },
  { nameEn: 'Comets', nameAr: 'النيازك', emoji: '☄️', accent: '#0E9F6E' },
  { nameEn: 'Lions', nameAr: 'الأسود', emoji: '🦁', accent: '#D97706' },
  { nameEn: 'Storm', nameAr: 'العاصفة', emoji: '⚡', accent: '#E11D48' },
  { nameEn: 'Wolves', nameAr: 'الذئاب', emoji: '🐺', accent: '#0284C7' },
  { nameEn: 'Phoenix', nameAr: 'العنقاء', emoji: '🔥', accent: '#9333EA' },
];

export function parsePlayerNames(raw: string): TeamMember[] {
  const seen = new Set<string>();
  const lines = raw
    .split(/[\n,;،]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const members: TeamMember[] = [];
  for (const name of lines) {
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    members.push({
      id: `m-${members.length + 1}-${key.replace(/[^a-z0-9\u0600-\u06FF]/gi, '').slice(0, 8)}`,
      name,
      tier: 2,
    });
  }
  return members;
}

export function formTeams(
  members: TeamMember[],
  teamCount: number,
  mode: 'RANDOM' | 'BALANCED',
  rng: () => number = Math.random
): FormedTeam[] {
  const safeCount = Math.max(2, Math.min(6, Math.floor(teamCount)));
  const teams: FormedTeam[] = Array.from({ length: safeCount }, (_, i) => {
    const p = TEAM_PRESETS[i % TEAM_PRESETS.length];
    return {
      id: `team-${i + 1}`,
      nameEn: p.nameEn,
      nameAr: p.nameAr,
      emoji: p.emoji,
      accent: p.accent,
      members: [],
      captainId: null,
      score: 0,
    };
  });

  if (members.length === 0) return teams;

  const pool = [...members];
  // Shuffle first so ties and random drafts vary fairly
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }

  if (mode === 'BALANCED') {
    pool.sort((a, b) => b.tier - a.tier);
  }

  // Snake draft order: 0,1,2,2,1,0...
  pool.forEach((member, idx) => {
    const wave = Math.floor(idx / safeCount);
    const offset = idx % safeCount;
    const targetIdx = wave % 2 === 0 ? offset : safeCount - 1 - offset;
    teams[targetIdx].members.push(member);
  });

  return teams;
}

export function moveMemberBetweenTeams(
  teams: FormedTeam[],
  memberId: string,
  fromTeamId: string,
  toTeamId: string
): FormedTeam[] {
  if (fromTeamId === toTeamId) return teams;
  let moved: TeamMember | null = null;
  const without = teams.map((t) => {
    if (t.id !== fromTeamId) return t;
    const found = t.members.find((m) => m.id === memberId) || null;
    if (found) moved = found;
    return {
      ...t,
      members: t.members.filter((m) => m.id !== memberId),
      captainId: t.captainId === memberId ? null : t.captainId,
    };
  });
  if (!moved) return teams;
  return without.map((t) =>
    t.id === toTeamId ? { ...t, members: [...t.members, moved!] } : t
  );
}

export function pickRandomCaptains(
  teams: FormedTeam[],
  rng: () => number = Math.random
): FormedTeam[] {
  return teams.map((t) => {
    if (t.members.length === 0) return { ...t, captainId: null };
    const idx = Math.floor(rng() * t.members.length);
    return { ...t, captainId: t.members[idx].id };
  });
}

export function generateRoundRobinSchedule(teams: FormedTeam[]): MatchPairing[] {
  const active = teams.filter((t) => t.members.length > 0);
  if (active.length < 2) return [];
  const pairings: MatchPairing[] = [];
  let round = 1;
  for (let i = 0; i < active.length; i++) {
    for (let j = i + 1; j < active.length; j++) {
      pairings.push({
        round: round++,
        teamAId: active[i].id,
        teamBId: active[j].id,
      });
    }
  }
  return pairings;
}

export function formatTeamsShareText(teams: FormedTeam[], isArabic: boolean): string {
  const header = isArabic ? '📋 تشكيل الفرق — LingoClub' : '📋 LingoClub Teams';
  const lines = [header, ''];
  for (const t of teams) {
    const label = isArabic ? t.nameAr : t.nameEn;
    lines.push(`${t.emoji} ${label} (${t.score} pts):`);
    if (t.members.length === 0) {
      lines.push(isArabic ? '  — فارغ' : '  — empty');
    } else {
      t.members.forEach((m) => {
        const cap = t.captainId === m.id ? (isArabic ? ' 👑 (قائد)' : ' 👑 (Captain)') : '';
        lines.push(`  • ${m.name}${cap}`);
      });
    }
    lines.push('');
  }
  return lines.join('\n').trim();
}
