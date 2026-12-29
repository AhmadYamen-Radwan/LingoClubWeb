export type CardSuit = 'S' | 'H' | 'D' | 'C';

export interface PlayingCard {
  id: string;
  suit: CardSuit;
  rank: number; // 1 (A) .. 13 (K); in trick-taking Ace = 14 when compared via trickRank()
  faceUp: boolean;
}

export const SUIT_ORDER: CardSuit[] = ['S', 'H', 'D', 'C'];

export const SUIT_SYMBOL: Record<CardSuit, string> = {
  S: '♠',
  H: '♥',
  D: '♦',
  C: '♣',
};

export const SUIT_COLOR: Record<CardSuit, 'red' | 'black'> = {
  S: 'black',
  C: 'black',
  H: 'red',
  D: 'red',
};

export const SUIT_NAME_AR: Record<CardSuit, string> = {
  S: 'بستوني',
  H: 'قلب',
  D: 'ديناري',
  C: 'سباتي',
};

export const SUIT_NAME_EN: Record<CardSuit, string> = {
  S: 'Spades',
  H: 'Hearts',
  D: 'Diamonds',
  C: 'Clubs',
};

export function rankLabel(rank: number): string {
  if (rank === 1) return 'A';
  if (rank === 11) return 'J';
  if (rank === 12) return 'Q';
  if (rank === 13) return 'K';
  return String(rank);
}

/** Value used in Tarneeb trick comparison where Ace is highest (14). */
export function tarneebRankValue(rank: number): number {
  return rank === 1 ? 14 : rank;
}

export function createShuffledDeck(
  faceUp = false,
  rng: () => number = Math.random
): PlayingCard[] {
  const deck: PlayingCard[] = [];
  for (const suit of SUIT_ORDER) {
    for (let rank = 1; rank <= 13; rank++) {
      deck.push({ id: `${suit}${rank}`, suit, rank, faceUp });
    }
  }
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}
