export type CardSuit = 'S' | 'H' | 'D' | 'C';

export interface PlayingCard {
  id: string;
  suit: CardSuit;
  rank: number; // 1 (A) .. 13 (K)
  faceUp: boolean;
}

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

export function createShuffledDeck(faceUp = false, rng: () => number = Math.random): PlayingCard[] {
  const suits: CardSuit[] = ['S', 'H', 'D', 'C'];
  const deck: PlayingCard[] = [];
  for (const suit of suits) {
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

export interface SolitaireState {
  stock: PlayingCard[];
  waste: PlayingCard[];
  foundations: [PlayingCard[], PlayingCard[], PlayingCard[], PlayingCard[]];
  tableau: PlayingCard[][];
  moves: number;
  drawCount: 1 | 3;
  won: boolean;
}

export type SolitairePileRef =
  | { zone: 'waste' }
  | { zone: 'foundation'; index: number }
  | { zone: 'tableau'; index: number; cardIndex: number };

function cloneState(s: SolitaireState): SolitaireState {
  return {
    stock: s.stock.map((c) => ({ ...c })),
    waste: s.waste.map((c) => ({ ...c })),
    foundations: s.foundations.map((f) => f.map((c) => ({ ...c }))) as SolitaireState['foundations'],
    tableau: s.tableau.map((col) => col.map((c) => ({ ...c }))),
    moves: s.moves,
    drawCount: s.drawCount,
    won: s.won,
  };
}

export function createInitialSolitaireState(
  drawCount: 1 | 3 = 1,
  rng: () => number = Math.random
): SolitaireState {
  const deck = createShuffledDeck(false, rng);
  const tableau: PlayingCard[][] = [];
  let cursor = 0;
  for (let col = 0; col < 7; col++) {
    const pile: PlayingCard[] = [];
    for (let i = 0; i <= col; i++) {
      const card = { ...deck[cursor++] };
      card.faceUp = i === col;
      pile.push(card);
    }
    tableau.push(pile);
  }
  const stock = deck.slice(cursor).map((c) => ({ ...c, faceUp: false }));
  return {
    stock,
    waste: [],
    foundations: [[], [], [], []],
    tableau,
    moves: 0,
    drawCount,
    won: false,
  };
}

export function canPlaceOnFoundation(card: PlayingCard, foundation: PlayingCard[]): boolean {
  if (foundation.length === 0) return card.rank === 1;
  const top = foundation[foundation.length - 1];
  return top.suit === card.suit && card.rank === top.rank + 1;
}

export function canPlaceOnTableau(card: PlayingCard, column: PlayingCard[]): boolean {
  if (column.length === 0) return card.rank === 13;
  const top = column[column.length - 1];
  if (!top.faceUp) return false;
  return SUIT_COLOR[top.suit] !== SUIT_COLOR[card.suit] && card.rank === top.rank - 1;
}

function isWon(state: SolitaireState): boolean {
  return state.foundations.every((f) => f.length === 13);
}

export function drawFromStock(state: SolitaireState): SolitaireState {
  const next = cloneState(state);
  if (next.stock.length === 0) {
    if (next.waste.length === 0) return state;
    next.stock = next.waste.reverse().map((c) => ({ ...c, faceUp: false }));
    next.waste = [];
    next.moves += 1;
    return next;
  }
  const count = Math.min(next.drawCount, next.stock.length);
  for (let i = 0; i < count; i++) {
    const card = next.stock.pop()!;
    card.faceUp = true;
    next.waste.push(card);
  }
  next.moves += 1;
  return next;
}

export function moveSolitaireCards(
  state: SolitaireState,
  from: SolitairePileRef,
  toZone: 'foundation' | 'tableau',
  toIndex: number
): SolitaireState | null {
  const next = cloneState(state);
  let moving: PlayingCard[] = [];

  if (from.zone === 'waste') {
    if (next.waste.length === 0) return null;
    moving = [next.waste[next.waste.length - 1]];
  } else if (from.zone === 'foundation') {
    const f = next.foundations[from.index];
    if (!f || f.length === 0) return null;
    moving = [f[f.length - 1]];
  } else {
    const col = next.tableau[from.index];
    if (!col || from.cardIndex < 0 || from.cardIndex >= col.length) return null;
    if (!col[from.cardIndex].faceUp) return null;
    moving = col.slice(from.cardIndex);
  }

  if (moving.length === 0) return null;

  if (toZone === 'foundation') {
    if (moving.length !== 1) return null;
    const f = next.foundations[toIndex];
    if (!f || !canPlaceOnFoundation(moving[0], f)) return null;
    f.push({ ...moving[0], faceUp: true });
  } else {
    const targetCol = next.tableau[toIndex];
    if (!targetCol) return null;
    if (from.zone === 'tableau' && from.index === toIndex) return null;
    if (!canPlaceOnTableau(moving[0], targetCol)) return null;
    targetCol.push(...moving.map((c) => ({ ...c, faceUp: true })));
  }

  // Remove from source
  if (from.zone === 'waste') {
    next.waste.pop();
  } else if (from.zone === 'foundation') {
    next.foundations[from.index].pop();
  } else {
    const col = next.tableau[from.index];
    col.splice(from.cardIndex);
    if (col.length > 0 && !col[col.length - 1].faceUp) {
      col[col.length - 1].faceUp = true;
    }
  }

  next.moves += 1;
  next.won = isWon(next);
  return next;
}

export function autoMoveCardToFoundation(
  state: SolitaireState,
  from: SolitairePileRef
): SolitaireState | null {
  for (let i = 0; i < 4; i++) {
    const res = moveSolitaireCards(state, from, 'foundation', i);
    if (res) return res;
  }
  return null;
}

export function canAutoFinishSolitaire(state: SolitaireState): boolean {
  if (state.won) return false;
  if (state.stock.length > 0 || state.waste.length > 0) return false;
  return state.tableau.every((col) => col.every((c) => c.faceUp));
}

export function autoStepToFoundation(state: SolitaireState): SolitaireState | null {
  if (state.waste.length > 0) {
    const res = autoMoveCardToFoundation(state, { zone: 'waste' });
    if (res) return res;
  }
  for (let i = 0; i < 7; i++) {
    const col = state.tableau[i];
    if (col.length === 0) continue;
    const res = autoMoveCardToFoundation(state, {
      zone: 'tableau',
      index: i,
      cardIndex: col.length - 1,
    });
    if (res) return res;
  }
  return null;
}
