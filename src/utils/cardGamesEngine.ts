import {
  CardSuit,
  PlayingCard,
  createShuffledDeck,
} from './solitaireEngine';

// ================= CRAZY EIGHTS =================

export interface CrazyEightPlayer {
  id: string;
  name: string;
  nameAr: string;
  isBot: boolean;
  hand: PlayingCard[];
}

export interface CrazyEightState {
  players: CrazyEightPlayer[];
  drawPile: PlayingCard[];
  discardPile: PlayingCard[];
  activeSuit: CardSuit;
  currentPlayerIndex: number;
  direction: 1 | -1;
  winnerId: string | null;
  lastActionEn: string;
  lastActionAr: string;
}

export function createCrazyEightsGame(
  botCount: 1 | 2 | 3 = 2,
  playerName = 'You',
  rng: () => number = Math.random
): CrazyEightState {
  const deck = createShuffledDeck(true, rng);
  const handSize = botCount === 1 ? 7 : 5;
  const players: CrazyEightPlayer[] = [
    { id: 'you', name: playerName, nameAr: playerName === 'You' ? 'أنت' : playerName, isBot: false, hand: [] },
  ];
  const botNames = [
    { en: 'Zayd Bot', ar: 'روبوت زيد' },
    { en: 'Layla Bot', ar: 'روبوت ليلى' },
    { en: 'Omar Bot', ar: 'روبوت عمر' },
  ];
  for (let i = 0; i < botCount; i++) {
    players.push({
      id: `bot-${i + 1}`,
      name: botNames[i].en,
      nameAr: botNames[i].ar,
      isBot: true,
      hand: [],
    });
  }

  let cursor = 0;
  for (let r = 0; r < handSize; r++) {
    for (const p of players) {
      p.hand.push(deck[cursor++]);
    }
  }

  let firstIdx = cursor;
  while (firstIdx < deck.length && deck[firstIdx].rank === 8) {
    firstIdx++;
  }
  const starter = deck[firstIdx] || deck[cursor];
  const remaining = deck.filter((_, idx) => idx >= cursor && idx !== firstIdx);

  return {
    players,
    drawPile: remaining,
    discardPile: [starter],
    activeSuit: starter.suit,
    currentPlayerIndex: 0,
    direction: 1,
    winnerId: null,
    lastActionEn: `Game started! Match suit or rank to ${starter.suit} (${starter.rank}).`,
    lastActionAr: `بدأت الجولة! طابق الرمز أو الرقم.`,
  };
}

export function canPlayCrazyEightCard(
  card: PlayingCard,
  topCard: PlayingCard,
  activeSuit: CardSuit
): boolean {
  if (card.rank === 8) return true;
  return card.suit === activeSuit || card.rank === topCard.rank;
}

export function getBestBotSuit(hand: PlayingCard[]): CardSuit {
  const counts: Record<CardSuit, number> = { S: 0, H: 0, D: 0, C: 0 };
  for (const c of hand) counts[c.suit] += 1;
  return (['S', 'H', 'D', 'C'] as CardSuit[]).sort((a, b) => counts[b] - counts[a])[0];
}

function advanceTurn(idx: number, count: number, dir: 1 | -1): number {
  return (idx + dir + count) % count;
}

function refillDrawPile(drawPile: PlayingCard[], discardPile: PlayingCard[]): { draw: PlayingCard[]; discard: PlayingCard[] } {
  if (drawPile.length > 0 || discardPile.length <= 1) {
    return { draw: drawPile, discard: discardPile };
  }
  const top = discardPile[discardPile.length - 1];
  const recycled = discardPile.slice(0, -1).map((c) => ({ ...c, faceUp: true }));
  for (let i = recycled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [recycled[i], recycled[j]] = [recycled[j], recycled[i]];
  }
  return { draw: recycled, discard: [top] };
}

export function playCrazyEightCard(
  state: CrazyEightState,
  cardId: string,
  chosenSuit?: CardSuit
): CrazyEightState | null {
  if (state.winnerId) return null;
  const p = state.players[state.currentPlayerIndex];
  const cardIdx = p.hand.findIndex((c) => c.id === cardId);
  if (cardIdx === -1) return null;
  const card = p.hand[cardIdx];
  const top = state.discardPile[state.discardPile.length - 1];
  if (!canPlayCrazyEightCard(card, top, state.activeSuit)) return null;

  const nextPlayers = state.players.map((pl, i) =>
    i === state.currentPlayerIndex
      ? { ...pl, hand: pl.hand.filter((c) => c.id !== cardId) }
      : pl
  );
  const nextSuit = card.rank === 8 ? chosenSuit || getBestBotSuit(nextPlayers[state.currentPlayerIndex].hand) : card.suit;
  const nextDiscard = [...state.discardPile, card];
  const winnerId = nextPlayers[state.currentPlayerIndex].hand.length === 0 ? p.id : null;
  const nextIdx = winnerId
    ? state.currentPlayerIndex
    : advanceTurn(state.currentPlayerIndex, state.players.length, state.direction);

  return {
    ...state,
    players: nextPlayers,
    discardPile: nextDiscard,
    activeSuit: nextSuit,
    currentPlayerIndex: nextIdx,
    winnerId,
    lastActionEn:
      card.rank === 8
        ? `${p.name} played an 8! Wild suit set.`
        : `${p.name} played ${card.id}.`,
    lastActionAr:
      card.rank === 8
        ? `${p.nameAr} لعب الورقة 8 وغيّر النوع!`
        : `${p.nameAr} لعب ورقة.`,
  };
}

export function drawCrazyEightCard(state: CrazyEightState): CrazyEightState {
  if (state.winnerId) return state;
  const p = state.players[state.currentPlayerIndex];
  const refilled = refillDrawPile([...state.drawPile], [...state.discardPile]);
  if (refilled.draw.length === 0) {
    return {
      ...state,
      currentPlayerIndex: advanceTurn(state.currentPlayerIndex, state.players.length, state.direction),
      lastActionEn: `${p.name} passed (deck empty).`,
      lastActionAr: `مرّر ${p.nameAr} الدور.`,
    };
  }
  const drawn = refilled.draw.pop()!;
  const nextPlayers = state.players.map((pl, i) =>
    i === state.currentPlayerIndex ? { ...pl, hand: [...pl.hand, drawn] } : pl
  );
  const nextIdx = advanceTurn(state.currentPlayerIndex, state.players.length, state.direction);
  return {
    ...state,
    players: nextPlayers,
    drawPile: refilled.draw,
    discardPile: refilled.discard,
    currentPlayerIndex: nextIdx,
    lastActionEn: `${p.name} drew a card.`,
    lastActionAr: `سحب ${p.nameAr} ورقة.`,
  };
}

export function stepCrazyEightBotTurn(state: CrazyEightState): CrazyEightState {
  if (state.winnerId) return state;
  const p = state.players[state.currentPlayerIndex];
  if (!p.isBot) return state;
  const top = state.discardPile[state.discardPile.length - 1];
  const playable = p.hand.filter((c) => canPlayCrazyEightCard(c, top, state.activeSuit));
  if (playable.length === 0) {
    return drawCrazyEightCard(state);
  }
  // Prefer non-8 cards first to save wilds
  const nonEight = playable.find((c) => c.rank !== 8);
  const chosen = nonEight || playable[0];
  const suitChoice = chosen.rank === 8 ? getBestBotSuit(p.hand.filter((c) => c.id !== chosen.id)) : undefined;
  return playCrazyEightCard(state, chosen.id, suitChoice) || drawCrazyEightCard(state);
}

// ================= BLACKJACK 21 =================

export type BlackjackPhase = 'BETTING' | 'PLAYER_TURN' | 'RESULT';
export type BlackjackOutcome = 'WIN' | 'BLACKJACK' | 'LOSE' | 'PUSH' | null;

export interface BlackjackState {
  deck: PlayingCard[];
  playerHand: PlayingCard[];
  dealerHand: PlayingCard[];
  chips: number;
  bet: number;
  phase: BlackjackPhase;
  outcome: BlackjackOutcome;
}

export function computeBlackjackValue(hand: PlayingCard[]): number {
  let total = 0;
  let aces = 0;
  for (const c of hand) {
    if (c.rank === 1) {
      total += 11;
      aces += 1;
    } else if (c.rank >= 10) {
      total += 10;
    } else {
      total += c.rank;
    }
  }
  while (total > 21 && aces > 0) {
    total -= 10;
    aces -= 1;
  }
  return total;
}

export function createInitialBlackjackState(chips = 500): BlackjackState {
  return {
    deck: createShuffledDeck(true),
    playerHand: [],
    dealerHand: [],
    chips,
    bet: Math.min(50, chips),
    phase: 'BETTING',
    outcome: null,
  };
}

export function startBlackjackRound(
  state: BlackjackState,
  bet: number,
  rng: () => number = Math.random
): BlackjackState {
  const safeBet = Math.max(10, Math.min(state.chips, bet));
  const deck = state.deck.length < 15 ? createShuffledDeck(true, rng) : [...state.deck];
  const p1 = deck.pop()!;
  const d1 = deck.pop()!;
  const p2 = deck.pop()!;
  const d2 = { ...deck.pop()!, faceUp: false };
  const pHand = [p1, p2];
  const dHand = [d1, d2];
  const pVal = computeBlackjackValue(pHand);

  if (pVal === 21) {
    const revealedDealer = dHand.map((c) => ({ ...c, faceUp: true }));
    const dVal = computeBlackjackValue(revealedDealer);
    if (dVal === 21) {
      return {
        ...state,
        deck,
        playerHand: pHand,
        dealerHand: revealedDealer,
        bet: safeBet,
        phase: 'RESULT',
        outcome: 'PUSH',
      };
    }
    return {
      ...state,
      deck,
      playerHand: pHand,
      dealerHand: revealedDealer,
      bet: safeBet,
      chips: state.chips + Math.round(safeBet * 1.5),
      phase: 'RESULT',
      outcome: 'BLACKJACK',
    };
  }

  return {
    ...state,
    deck,
    playerHand: pHand,
    dealerHand: dHand,
    bet: safeBet,
    phase: 'PLAYER_TURN',
    outcome: null,
  };
}

export function blackjackHit(state: BlackjackState): BlackjackState {
  if (state.phase !== 'PLAYER_TURN') return state;
  const deck = state.deck.length > 0 ? [...state.deck] : createShuffledDeck(true);
  const nextCard = deck.pop()!;
  const playerHand = [...state.playerHand, nextCard];
  const pVal = computeBlackjackValue(playerHand);
  if (pVal > 21) {
    return {
      ...state,
      deck,
      playerHand,
      dealerHand: state.dealerHand.map((c) => ({ ...c, faceUp: true })),
      chips: Math.max(0, state.chips - state.bet),
      phase: 'RESULT',
      outcome: 'LOSE',
    };
  }
  return { ...state, deck, playerHand };
}

export function blackjackStand(state: BlackjackState): BlackjackState {
  if (state.phase !== 'PLAYER_TURN') return state;
  const deck = state.deck.length > 0 ? [...state.deck] : createShuffledDeck(true);
  const dealerHand = state.dealerHand.map((c) => ({ ...c, faceUp: true }));
  while (computeBlackjackValue(dealerHand) < 17 && deck.length > 0) {
    dealerHand.push({ ...deck.pop()!, faceUp: true });
  }
  const pVal = computeBlackjackValue(state.playerHand);
  const dVal = computeBlackjackValue(dealerHand);
  let outcome: BlackjackOutcome = 'PUSH';
  let chips = state.chips;
  if (dVal > 21 || pVal > dVal) {
    outcome = 'WIN';
    chips += state.bet;
  } else if (pVal < dVal) {
    outcome = 'LOSE';
    chips = Math.max(0, state.chips - state.bet);
  }
  return {
    ...state,
    deck,
    dealerHand,
    chips,
    phase: 'RESULT',
    outcome,
  };
}

export function blackjackDoubleDown(state: BlackjackState): BlackjackState {
  if (state.phase !== 'PLAYER_TURN' || state.playerHand.length !== 2) return state;
  const doubledBet = Math.min(state.chips, state.bet * 2);
  const afterHit = blackjackHit({ ...state, bet: doubledBet });
  if (afterHit.phase === 'RESULT') return afterHit;
  return blackjackStand(afterHit);
}
