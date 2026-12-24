import {
  CardSuit,
  PlayingCard,
  SUIT_ORDER,
  createShuffledDeck,
  tarneebRankValue,
} from './playingCards';

export type TarneebTeam = 'A' | 'B';
export type TarneebPhase = 'BIDDING' | 'CHOOSE_TRUMP' | 'PLAYING' | 'HAND_OVER' | 'MATCH_OVER';

export interface TarneebSeat {
  id: number; // 0 = South (You), 1 = East, 2 = North (Partner), 3 = West
  name: string;
  nameAr: string;
  team: TarneebTeam;
  isBot: boolean;
  hand: PlayingCard[];
}

export interface TrickPlay {
  seatId: number;
  card: PlayingCard;
}

export interface TarneebState {
  phase: TarneebPhase;
  seats: TarneebSeat[];
  turnSeat: number;
  bidTurnCount: number;
  highestBid: number; // 0 until someone bids 7..13
  bidWinnerSeat: number | null;
  passedSeats: number[];
  trumpSuit: CardSuit | null;
  currentTrick: TrickPlay[];
  lastCompletedTrick: TrickPlay[];
  lastTrickWinnerSeat: number | null;
  tricksWon: Record<TarneebTeam, number>;
  scores: Record<TarneebTeam, number>;
  targetScore: number;
  handNumber: number;
  dealerSeat: number;
  winnerTeam: TarneebTeam | null;
  lastHandSummaryEn: string;
  lastHandSummaryAr: string;
}

function sortHand(hand: PlayingCard[]): PlayingCard[] {
  const suitRank: Record<CardSuit, number> = { S: 0, H: 1, D: 2, C: 3 };
  return [...hand].sort((a, b) => {
    if (suitRank[a.suit] !== suitRank[b.suit]) return suitRank[a.suit] - suitRank[b.suit];
    return tarneebRankValue(b.rank) - tarneebRankValue(a.rank);
  });
}

export function createInitialTarneebState({
  playerName = 'You',
  partnerName = 'Partner',
  eastName = 'East',
  westName = 'West',
  targetScore = 31,
  scores = { A: 0, B: 0 },
  handNumber = 1,
  dealerSeat = 0,
  rng = Math.random,
}: {
  playerName?: string;
  partnerName?: string;
  eastName?: string;
  westName?: string;
  targetScore?: number;
  scores?: Record<TarneebTeam, number>;
  handNumber?: number;
  dealerSeat?: number;
  rng?: () => number;
} = {}): TarneebState {
  const deck = createShuffledDeck(true, rng);
  const seats: TarneebSeat[] = [
    { id: 0, name: playerName, nameAr: playerName === 'You' ? 'أنت' : playerName, team: 'A', isBot: false, hand: [] },
    { id: 1, name: eastName, nameAr: eastName === 'East' ? 'الخصم (شرق)' : eastName, team: 'B', isBot: true, hand: [] },
    { id: 2, name: partnerName, nameAr: partnerName === 'Partner' ? 'شريكك (شمال)' : partnerName, team: 'A', isBot: true, hand: [] },
    { id: 3, name: westName, nameAr: westName === 'West' ? 'الخصم (غرب)' : westName, team: 'B', isBot: true, hand: [] },
  ];

  deck.forEach((card, i) => {
    seats[i % 4].hand.push(card);
  });
  seats.forEach((s) => {
    s.hand = sortHand(s.hand);
  });

  const firstBidder = (dealerSeat + 1) % 4;
  return {
    phase: 'BIDDING',
    seats,
    turnSeat: firstBidder,
    bidTurnCount: 0,
    highestBid: 0,
    bidWinnerSeat: null,
    passedSeats: [],
    trumpSuit: null,
    currentTrick: [],
    lastCompletedTrick: [],
    lastTrickWinnerSeat: null,
    tricksWon: { A: 0, B: 0 },
    scores,
    targetScore,
    handNumber,
    dealerSeat,
    winnerTeam: null,
    lastHandSummaryEn: '',
    lastHandSummaryAr: '',
  };
}

export function getBestSuitForHand(hand: PlayingCard[]): CardSuit {
  let bestSuit: CardSuit = 'S';
  let bestWeight = -1;
  for (const suit of SUIT_ORDER) {
    const cards = hand.filter((c) => c.suit === suit);
    const weight =
      cards.length * 12 +
      cards.reduce((sum, c) => sum + (tarneebRankValue(c.rank) >= 11 ? tarneebRankValue(c.rank) : 0), 0);
    if (weight > bestWeight) {
      bestWeight = weight;
      bestSuit = suit;
    }
  }
  return bestSuit;
}

export function suggestBotBid(hand: PlayingCard[], highestBid: number): number {
  const bestSuit = getBestSuitForHand(hand);
  const trumpCards = hand.filter((c) => c.suit === bestSuit);
  const highSideCards = hand.filter(
    (c) => c.suit !== bestSuit && tarneebRankValue(c.rank) >= 13
  ).length;
  const estimate = Math.min(10, Math.max(6, trumpCards.length + Math.round(highSideCards * 0.8) + 2));
  const minNeeded = highestBid === 0 ? 7 : highestBid + 1;
  if (estimate >= minNeeded && minNeeded <= 9) {
    return minNeeded;
  }
  return 0; // PASS
}

export function submitTarneebBid(state: TarneebState, seatId: number, bid: number): TarneebState {
  if (state.phase !== 'BIDDING' || state.turnSeat !== seatId) return state;

  let highestBid = state.highestBid;
  let bidWinnerSeat = state.bidWinnerSeat;
  const passedSeats = [...state.passedSeats];

  if (bid > highestBid && bid >= 7 && bid <= 13) {
    highestBid = bid;
    bidWinnerSeat = seatId;
  } else {
    passedSeats.push(seatId);
  }

  const bidTurnCount = state.bidTurnCount + 1;
  const activeCount = 4 - passedSeats.length;

  // Finish bidding after all 4 speak (or if someone bid 13)
  if (bidTurnCount >= 4 || highestBid === 13 || (highestBid > 0 && activeCount <= 1)) {
    const winner = bidWinnerSeat !== null ? bidWinnerSeat : state.dealerSeat;
    const finalBid = highestBid > 0 ? highestBid : 7;
    return {
      ...state,
      highestBid: finalBid,
      bidWinnerSeat: winner,
      passedSeats,
      bidTurnCount,
      turnSeat: winner,
      phase: 'CHOOSE_TRUMP',
    };
  }

  return {
    ...state,
    highestBid,
    bidWinnerSeat,
    passedSeats,
    bidTurnCount,
    turnSeat: (seatId + 1) % 4,
  };
}

export function chooseTarneebTrump(state: TarneebState, suit: CardSuit): TarneebState {
  if (state.phase !== 'CHOOSE_TRUMP' || state.bidWinnerSeat === null) return state;
  return {
    ...state,
    trumpSuit: suit,
    phase: 'PLAYING',
    turnSeat: state.bidWinnerSeat,
  };
}

export function getPlayableTarneebCards(state: TarneebState, seatId: number): PlayingCard[] {
  const seat = state.seats[seatId];
  if (!seat) return [];
  if (state.currentTrick.length === 0) return seat.hand;
  const ledSuit = state.currentTrick[0].card.suit;
  const matching = seat.hand.filter((c) => c.suit === ledSuit);
  return matching.length > 0 ? matching : seat.hand;
}

export function resolveTrickWinner(trick: TrickPlay[], trumpSuit: CardSuit | null): number {
  const ledSuit = trick[0].card.suit;
  let winner = trick[0];
  for (let i = 1; i < trick.length; i++) {
    const cand = trick[i];
    const winIsTrump = trumpSuit && winner.card.suit === trumpSuit;
    const candIsTrump = trumpSuit && cand.card.suit === trumpSuit;
    if (candIsTrump && !winIsTrump) {
      winner = cand;
    } else if (candIsTrump && winIsTrump) {
      if (tarneebRankValue(cand.card.rank) > tarneebRankValue(winner.card.rank)) {
        winner = cand;
      }
    } else if (!winIsTrump && cand.card.suit === ledSuit && winner.card.suit === ledSuit) {
      if (tarneebRankValue(cand.card.rank) > tarneebRankValue(winner.card.rank)) {
        winner = cand;
      }
    }
  }
  return winner.seatId;
}

export function playTarneebCard(state: TarneebState, seatId: number, cardId: string): TarneebState | null {
  if (state.phase !== 'PLAYING' || state.turnSeat !== seatId) return null;
  const playable = getPlayableTarneebCards(state, seatId);
  const chosen = playable.find((c) => c.id === cardId);
  if (!chosen) return null;

  const nextSeats = state.seats.map((s) =>
    s.id === seatId ? { ...s, hand: s.hand.filter((c) => c.id !== cardId) } : s
  );
  const nextTrick: TrickPlay[] = [...state.currentTrick, { seatId, card: chosen }];

  if (nextTrick.length < 4) {
    return {
      ...state,
      seats: nextSeats,
      currentTrick: nextTrick,
      turnSeat: (seatId + 1) % 4,
    };
  }

  // Trick complete
  const winnerSeat = resolveTrickWinner(nextTrick, state.trumpSuit);
  const winnerTeam = nextSeats[winnerSeat].team;
  const tricksWon: Record<TarneebTeam, number> = {
    ...state.tricksWon,
    [winnerTeam]: state.tricksWon[winnerTeam] + 1,
  };

  const handDone = nextSeats.every((s) => s.hand.length === 0);
  if (!handDone) {
    return {
      ...state,
      seats: nextSeats,
      currentTrick: [],
      lastCompletedTrick: nextTrick,
      lastTrickWinnerSeat: winnerSeat,
      tricksWon,
      turnSeat: winnerSeat,
    };
  }

  // Compute hand score
  const bidTeam =
    state.bidWinnerSeat !== null ? nextSeats[state.bidWinnerSeat].team : 'A';
  const defTeam: TarneebTeam = bidTeam === 'A' ? 'B' : 'A';
  const bidMade = tricksWon[bidTeam] >= state.highestBid;

  const scores: Record<TarneebTeam, number> = {
    A: state.scores.A,
    B: state.scores.B,
  };
  if (bidMade) {
    scores[bidTeam] += tricksWon[bidTeam];
  } else {
    scores[bidTeam] -= state.highestBid;
  }
  scores[defTeam] += tricksWon[defTeam];

  const winnerTeamMatch: TarneebTeam | null =
    scores.A >= state.targetScore && scores.A >= scores.B
      ? 'A'
      : scores.B >= state.targetScore && scores.B > scores.A
      ? 'B'
      : null;

  const bidTeamEn = bidTeam === 'A' ? 'Your Team' : 'Rivals';
  const bidTeamAr = bidTeam === 'A' ? 'فريقكم' : 'الخصوم';
  const summaryEn = bidMade
    ? `${bidTeamEn} made the bid (${tricksWon[bidTeam]}/${state.highestBid})! Score +${tricksWon[bidTeam]}.`
    : `${bidTeamEn} missed the bid (${tricksWon[bidTeam]}/${state.highestBid})! Penalty −${state.highestBid}.`;
  const summaryAr = bidMade
    ? `نجح ${bidTeamAr} في المزايدة (${tricksWon[bidTeam]}/${state.highestBid})! +${tricksWon[bidTeam]}`
    : `خسر ${bidTeamAr} المزايدة (${tricksWon[bidTeam]}/${state.highestBid})! −${state.highestBid}`;

  return {
    ...state,
    seats: nextSeats,
    currentTrick: [],
    lastCompletedTrick: nextTrick,
    lastTrickWinnerSeat: winnerSeat,
    tricksWon,
    scores,
    turnSeat: winnerSeat,
    phase: winnerTeamMatch ? 'MATCH_OVER' : 'HAND_OVER',
    winnerTeam: winnerTeamMatch,
    lastHandSummaryEn: summaryEn,
    lastHandSummaryAr: summaryAr,
  };
}

export function chooseBotTarneebCard(state: TarneebState, seatId: number): PlayingCard | null {
  const playable = getPlayableTarneebCards(state, seatId);
  if (playable.length === 0) return null;
  if (state.currentTrick.length === 0) {
    // Prefer leading an Ace/King of a non-trump suit, otherwise longest suit's low card to probe
    const nonTrump = state.trumpSuit
      ? playable.filter((c) => c.suit !== state.trumpSuit)
      : playable;
    const highNonTrump = nonTrump
      .filter((c) => tarneebRankValue(c.rank) >= 13)
      .sort((a, b) => tarneebRankValue(b.rank) - tarneebRankValue(a.rank));
    if (highNonTrump.length > 0) return highNonTrump[0];
    if (nonTrump.length > 0) {
      return [...nonTrump].sort((a, b) => tarneebRankValue(a.rank) - tarneebRankValue(b.rank))[0];
    }
    return [...playable].sort((a, b) => tarneebRankValue(b.rank) - tarneebRankValue(a.rank))[0];
  }
  const winningIdx = state.currentTrick.findIndex(
    (p) => p.seatId === resolveTrickWinner(state.currentTrick, state.trumpSuit)
  );
  const winningPlay = winningIdx >= 0 ? state.currentTrick[winningIdx] : null;
  const partnerLeading =
    winningPlay && state.seats[winningPlay.seatId].team === state.seats[seatId].team;

  if (partnerLeading) {
    // Conserve trump and high honors when partner already leads the trick
    const nonTrumpLow = state.trumpSuit
      ? playable.filter((c) => c.suit !== state.trumpSuit)
      : playable;
    const pool = nonTrumpLow.length > 0 ? nonTrumpLow : playable;
    return [...pool].sort((a, b) => tarneebRankValue(a.rank) - tarneebRankValue(b.rank))[0];
  }

  // Try to win cheaply — prefer non-trump winners over trump cuts
  const sortedAsc = [...playable].sort((a, b) => tarneebRankValue(a.rank) - tarneebRankValue(b.rank));
  const nonTrumpWin = sortedAsc.find(
    (c) =>
      c.suit !== state.trumpSuit &&
      resolveTrickWinner([...state.currentTrick, { seatId, card: c }], state.trumpSuit) === seatId
  );
  if (nonTrumpWin) return nonTrumpWin;
  const anyWin = sortedAsc.find(
    (c) =>
      resolveTrickWinner([...state.currentTrick, { seatId, card: c }], state.trumpSuit) === seatId
  );
  if (anyWin) return anyWin;

  // Discard lowest non-trump card if cannot win
  const nonTrumpDiscard = state.trumpSuit
    ? sortedAsc.filter((c) => c.suit !== state.trumpSuit)
    : sortedAsc;
  return (nonTrumpDiscard.length > 0 ? nonTrumpDiscard : sortedAsc)[0];
}

export interface TarneebHintResult {
  kind: 'BID' | 'TRUMP' | 'CARD';
  suggestedBid?: number;
  suggestedSuit?: CardSuit;
  suggestedCardId?: string;
  reasonEn: string;
  reasonAr: string;
}

export function suggestTarneebHint(state: TarneebState, seatId = 0): TarneebHintResult | null {
  const seat = state.seats[seatId];
  if (!seat) return null;
  if (state.phase === 'BIDDING' && state.turnSeat === seatId) {
    const bid = suggestBotBid(seat.hand, state.highestBid);
    if (bid === 0) {
      return {
        kind: 'BID',
        suggestedBid: 0,
        reasonEn: 'Your hand is cautious — Pass and let opponents overbid.',
        reasonAr: 'يدك متوسطة — يُفضّل التمرير وترك الخصم يخاطر.',
      };
    }
    return {
      kind: 'BID',
      suggestedBid: bid,
      reasonEn: `Suggested bid: ${bid} tricks based on your strongest suit.`,
      reasonAr: `المزايدة المقترحة: ${bid} أكلات بناءً على أقوى نوع لديك.`,
    };
  }
  if (state.phase === 'CHOOSE_TRUMP' && state.turnSeat === seatId) {
    const suit = getBestSuitForHand(seat.hand);
    const count = seat.hand.filter((c) => c.suit === suit).length;
    return {
      kind: 'TRUMP',
      suggestedSuit: suit,
      reasonEn: `Pick ${suit} (${count} cards — your longest & strongest suit).`,
      reasonAr: `اختر هذا النوع (${count} أوراق — الأطول والأقوى في يدك).`,
    };
  }
  if (state.phase === 'PLAYING' && state.turnSeat === seatId) {
    const card = chooseBotTarneebCard(state, seatId);
    if (!card) return null;
    const isPartnerLead =
      state.currentTrick.length > 0 &&
      state.seats[resolveTrickWinner(state.currentTrick, state.trumpSuit)].team === seat.team;
    return {
      kind: 'CARD',
      suggestedCardId: card.id,
      reasonEn: isPartnerLead
        ? 'Your partner leads this trick — play low to save honors.'
        : 'Recommended play to contest the trick efficiently.',
      reasonAr: isPartnerLead
        ? 'شريكك يتصدّر الأكلة — العب ورقة صغيرة لتوفير الأوراق القوية.'
        : 'أفضل ورقة لمحاولة كسب الأكلة بأقل تكلفة.',
    };
  }
  return null;
}
