import type { RobloxModeId } from '../components/arcade/roblox/robloxTypes';

export type ArcadeModeId =
  | 'BALLOON'
  | 'METEOR'
  | 'ROCKET'
  | 'DASH'
  | 'DETECTIVE'
  | 'CRIME'
  | 'EVIDENCE'
  | 'VAULT'
  | 'DUEL'
  | 'MEMORY'
  | 'WHEEL'
  | 'AR_RUNNER'
  | 'AR_METEOR'
  | 'AR_MAZE'
  | 'AR_BLITZ'
  | 'AR_DETECTIVE'
  | 'AR_VAULT'
  | 'AR_DUEL'
  | 'TEAM_BUILDER'
  | RobloxModeId;

export const SELF_PACED_MODES = new Set<ArcadeModeId>(['TEAM_BUILDER']);

export interface PoolWord {
  english: string;
  arabic: string;
  exampleSentence: string;
  cefrLevel: string;
}

export const ARABIC_ALPHABET = [
  'ا', 'أ', 'إ', 'ب', 'ت', 'ة', 'ث', 'ج', 'ح', 'خ',
  'د', 'ذ', 'ر', 'ز', 'س', 'ش', 'ص', 'ض', 'ط', 'ظ',
  'ع', 'غ', 'ف', 'ق', 'ك', 'ل', 'م', 'ن', 'ه', 'و',
  'ي', 'ى', 'ئ', 'ؤ',
];

export const EN_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

export function shuffle<T>(arr: readonly T[], rng: () => number = Math.random): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function buildLetterPool(
  target: string,
  alphabet: string[],
  decoyCount = 6,
  rng: () => number = Math.random
): string[] {
  const needed = [...new Set(Array.from(target.trim()).filter((c) => /\S/.test(c)))];
  const neededSet = new Set(needed);
  const safeDecoys = Math.max(0, Math.floor(decoyCount));
  const decoys = shuffle(
    alphabet.filter((c) => !neededSet.has(c)),
    rng
  ).slice(0, safeDecoys);
  return shuffle([...needed, ...decoys], rng);
}

export function isSelfPacedArcadeMode(mode: ArcadeModeId | null | undefined): boolean {
  return Boolean(mode && SELF_PACED_MODES.has(mode));
}

export function isRobloxArcadeMode(mode: ArcadeModeId | null | undefined): mode is RobloxModeId {
  return mode === 'ROBLOX_OBBY' || mode === 'ROBLOX_MM2' || mode === 'ROBLOX_DOORS';
}

export function filterArcadeCards<T extends { lang: string; cat: string }>(
  cards: readonly T[],
  hubLang: string,
  hubCat: string
): T[] {
  return cards.filter(
    (c) => (hubLang === 'ALL' || c.lang === hubLang) && (hubCat === 'ALL' || c.cat === hubCat)
  );
}

export function computeRobloxFinishStats(accuracyPct: number, tasksTotal: number): {
  totalAnswered: number;
  correctCount: number;
  clampedAccuracyPct: number;
} {
  const totalAnswered = Math.max(1, Math.floor(tasksTotal || 0));
  const clampedAccuracyPct = Math.max(0, Math.min(100, Number.isFinite(accuracyPct) ? accuracyPct : 0));
  const correctCount = Math.round((clampedAccuracyPct / 100) * totalAnswered);
  return { totalAnswered, correctCount, clampedAccuracyPct };
}
