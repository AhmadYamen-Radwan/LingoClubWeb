import type { LocalSpeakingTurn } from '../services/nearbySync';

export interface RecapStandingRow {
  rank: number;
  name: string;
  score: number;
  accuracyPct?: number;
  streak?: number;
  bestStreak?: number;
  correctCount?: number;
}

export const SPEAKING_CTRL_LOCK_PREFIX = '__ctrl_lock_';
export const SPEAKING_CTRL_KICK_PREFIX = '__ctrl_kick_';

export function isSpeakingControlTurn(
  turn: Pick<LocalSpeakingTurn, 'id'> | null | undefined
): boolean {
  const id = String(turn?.id || '');
  return id.startsWith(SPEAKING_CTRL_LOCK_PREFIX) || id.startsWith(SPEAKING_CTRL_KICK_PREFIX);
}

export function makeSpeakingLockTurn(locked: boolean, hostUid: string, hostName: string): LocalSpeakingTurn {
  const ts = Date.now();
  return {
    id: `${SPEAKING_CTRL_LOCK_PREFIX}${locked ? '1' : '0'}_${ts}`,
    roundNumber: 0,
    playerUid: hostUid || 'host',
    playerName: hostName || 'Host',
    challengeId: '__ctrl__',
    challengeTitle: locked ? 'ROOM_LOCKED' : 'ROOM_UNLOCKED',
    transcript: '',
    totalScore: 0,
    clarityScore: 0,
    scenarioScore: 0,
    vocabBonusScore: 0,
    matchedTargetWords: [],
    createdAtMs: ts,
  };
}

export function makeSpeakingKickTurn(targetUid: string, hostUid: string, hostName: string): LocalSpeakingTurn {
  const ts = Date.now();
  const safeTarget = String(targetUid || '').trim().slice(0, 80);
  return {
    id: `${SPEAKING_CTRL_KICK_PREFIX}${safeTarget}_${ts}`,
    roundNumber: 0,
    playerUid: hostUid || 'host',
    playerName: hostName || 'Host',
    challengeId: '__ctrl__',
    challengeTitle: safeTarget,
    transcript: '',
    totalScore: 0,
    clarityScore: 0,
    scenarioScore: 0,
    vocabBonusScore: 0,
    matchedTargetWords: [],
    createdAtMs: ts,
  };
}

export function parseSpeakingRoomControlState(
  turns: Array<Pick<LocalSpeakingTurn, 'id' | 'challengeTitle' | 'createdAtMs'>> | null | undefined,
  hostUid?: string
): { locked: boolean; kickedUids: Set<string> } {
  let locked = false;
  let latestLockTs = -1;
  const kickedUids = new Set<string>();
  for (const t of turns || []) {
    const id = String(t?.id || '');
    const ts = Number(t?.createdAtMs || 0);
    if (id.startsWith(SPEAKING_CTRL_LOCK_PREFIX)) {
      if (ts >= latestLockTs) {
        latestLockTs = ts;
        locked = id.startsWith(`${SPEAKING_CTRL_LOCK_PREFIX}1_`);
      }
    } else if (id.startsWith(SPEAKING_CTRL_KICK_PREFIX)) {
      const targetFromTitle = String(t?.challengeTitle || '').trim();
      const targetFromId = id.slice(SPEAKING_CTRL_KICK_PREFIX.length).replace(/_\d+$/, '').trim();
      const targetUid = targetFromTitle || targetFromId;
      if (targetUid && (!hostUid || targetUid !== hostUid)) {
        kickedUids.add(targetUid);
      }
    }
  }
  return { locked, kickedUids };
}

export function filterVisibleSpeakingTurns<T extends Pick<LocalSpeakingTurn, 'id'>>(
  turns: T[] | null | undefined
): T[] {
  return (turns || []).filter((t) => !isSpeakingControlTurn(t));
}

function escapeCsvCell(value: string | number | undefined): string {
  const raw = String(value ?? '');
  if (/[",\n\r]/.test(raw)) {
    return `"${raw.replace(/"/g, '""')}"`;
  }
  return raw;
}

export function buildQuizRecapText({
  title,
  roomCode,
  standings,
  isArabic = false,
  maxRows = 10,
}: {
  title: string;
  roomCode?: string | null;
  standings: RecapStandingRow[];
  isArabic?: boolean;
  maxRows?: number;
}): string {
  const top = standings.slice(0, maxRows);
  const medal = (rank: number) => (rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : `${rank}.`);
  const header = isArabic
    ? `🏆 ملخص جلسة LingoClub — ${title}${roomCode ? ` (PIN: ${roomCode})` : ''}`
    : `🏆 LingoClub Session Recap — ${title}${roomCode ? ` (PIN: ${roomCode})` : ''}`;

  if (!top.length) {
    return `${header}\n${isArabic ? 'لا توجد نتائج مسجّلة بعد.' : 'No player scores recorded yet.'}`;
  }

  const lines = top.map((row) => {
    const parts: string[] = [
      `${medal(row.rank)} ${row.name} — ${row.score.toLocaleString()} ${isArabic ? 'نقطة' : 'pts'}`,
    ];
    if (typeof row.accuracyPct === 'number') {
      parts.push(`${Math.round(row.accuracyPct)}%`);
    }
    const bestStreak = Math.max(Number(row.bestStreak || 0), Number(row.streak || 0));
    if (bestStreak >= 2) {
      parts.push(isArabic ? `سلسلة ${bestStreak}` : `${bestStreak}x streak`);
    }
    return parts.join(' · ');
  });

  const footer = isArabic
    ? `عدد المشاركين: ${standings.length}`
    : `Total players: ${standings.length}`;

  return [header, '', ...lines, '', footer].join('\n');
}

export function buildQuizRecapCsv(standings: RecapStandingRow[]): string {
  const headers = ['Rank', 'Player', 'Score', 'Accuracy %', 'Streak', 'Correct'];
  const rows = standings.map((row) => [
    escapeCsvCell(row.rank),
    escapeCsvCell(row.name),
    escapeCsvCell(row.score),
    escapeCsvCell(typeof row.accuracyPct === 'number' ? Math.round(row.accuracyPct) : ''),
    escapeCsvCell(Math.max(Number(row.bestStreak || 0), Number(row.streak || 0))),
    escapeCsvCell(typeof row.correctCount === 'number' ? row.correctCount : ''),
  ]);
  return [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
}

export function downloadRecapCsv(filename: string, csvContent: string): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  try {
    const blob = new Blob([`\uFEFF${csvContent}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
  } catch {
    return false;
  }
}

export function slugifyRecapFilename(title: string, roomCode?: string | null): string {
  const cleanTitle = String(title || 'session')
    .toLowerCase()
    .replace(/[^a-z0-9\u0600-\u06ff]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36);
  const pinPart = roomCode ? `-${roomCode.toLowerCase()}` : '';
  return `lingoclub-${cleanTitle || 'quiz'}${pinPart}-recap.csv`;
}
