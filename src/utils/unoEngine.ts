export type UnoColor = 'RED' | 'BLUE' | 'GREEN' | 'YELLOW';
export type UnoCardKind = 'NUMBER' | 'SKIP' | 'REVERSE' | 'DRAW2' | 'WILD' | 'WILD4';

export interface UnoCard {
  id: string;
  color: UnoColor | 'WILD';
  kind: UnoCardKind;
  value?: number; // 0..9 for NUMBER cards
}

export interface UnoPlayer {
  id: string;
  name: string;
  nameAr: string;
  isBot: boolean;
  hand: UnoCard[];
}

export interface UnoState {
  players: UnoPlayer[];
  drawPile: UnoCard[];
  discardPile: UnoCard[];
  activeColor: UnoColor;
  currentPlayerIndex: number;
  direction: 1 | -1;
  winnerId: string | null;
  unoCalledByYou: boolean;
  lastActionEn: string;
  lastActionAr: string;
}

export const UNO_COLORS: UnoColor[] = ['RED', 'BLUE', 'GREEN', 'YELLOW'];

export const UNO_COLOR_NAME_EN: Record<UnoColor, string> = {
  RED: 'Red',
  BLUE: 'Blue',
  GREEN: 'Green',
  YELLOW: 'Yellow',
};

export const UNO_COLOR_NAME_AR: Record<UnoColor, string> = {
  RED: 'أحمر',
  BLUE: 'أزرق',
  GREEN: 'أخضر',
  YELLOW: 'أصفر',
};

export function unoCardLabel(card: UnoCard): string {
  switch (card.kind) {
    case 'NUMBER':
      return String(card.value ?? 0);
    case 'SKIP':
      return '⊘';
    case 'REVERSE':
      return '⇄';
    case 'DRAW2':
      return '+2';
    case 'WILD':
      return '★';
    case 'WILD4':
      return '+4';
  }
}

export function createUnoDeck(rng: () => number = Math.random): UnoCard[] {
  const deck: UnoCard[] = [];
  let seq = 0;
  for (const color of UNO_COLORS) {
    deck.push({ id: `u${seq++}`, color, kind: 'NUMBER', value: 0 });
    for (let v = 1; v <= 9; v++) {
      deck.push({ id: `u${seq++}`, color, kind: 'NUMBER', value: v });
      deck.push({ id: `u${seq++}`, color, kind: 'NUMBER', value: v });
    }
    for (const kind of ['SKIP', 'REVERSE', 'DRAW2'] as const) {
      deck.push({ id: `u${seq++}`, color, kind });
      deck.push({ id: `u${seq++}`, color, kind });
    }
  }
  for (let i = 0; i < 4; i++) {
    deck.push({ id: `u${seq++}`, color: 'WILD', kind: 'WILD' });
    deck.push({ id: `u${seq++}`, color: 'WILD', kind: 'WILD4' });
  }
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

export function createUnoGame({
  botCount = 2,
  playerName = 'You',
  botNames = [],
  rng = Math.random,
}: {
  botCount?: 1 | 2 | 3;
  playerName?: string;
  botNames?: string[];
  rng?: () => number;
} = {}): UnoState {
  const deck = createUnoDeck(rng);
  const defaults = [
    { en: 'Zayd', ar: 'زيد' },
    { en: 'Layla', ar: 'ليلى' },
    { en: 'Omar', ar: 'عمر' },
  ];
  const players: UnoPlayer[] = [
    {
      id: 'you',
      name: playerName,
      nameAr: playerName === 'You' ? 'أنت' : playerName,
      isBot: false,
      hand: [],
    },
  ];
  for (let i = 0; i < botCount; i++) {
    const custom = botNames[i]?.trim();
    players.push({
      id: `bot-${i + 1}`,
      name: custom || defaults[i].en,
      nameAr: custom || defaults[i].ar,
      isBot: true,
      hand: [],
    });
  }

  let cursor = 0;
  for (let r = 0; r < 7; r++) {
    for (const p of players) {
      p.hand.push(deck[cursor++]);
    }
  }

  let firstIdx = cursor;
  while (firstIdx < deck.length && deck[firstIdx].kind !== 'NUMBER') {
    firstIdx++;
  }
  const starter = deck[firstIdx] || deck[cursor];
  const drawPile = deck.filter((_, idx) => idx >= cursor && idx !== firstIdx);
  const activeColor: UnoColor =
    starter.color === 'WILD' ? 'RED' : starter.color;

  return {
    players,
    drawPile,
    discardPile: [starter],
    activeColor,
    currentPlayerIndex: 0,
    direction: 1,
    winnerId: null,
    unoCalledByYou: false,
    lastActionEn: `Match started! Match color or symbol to ${UNO_COLOR_NAME_EN[activeColor]} ${unoCardLabel(starter)}.`,
    lastActionAr: `بدأت الجولة! طابق اللون أو الرقم (${UNO_COLOR_NAME_AR[activeColor]} ${unoCardLabel(starter)}).`,
  };
}

export function canPlayUnoCard(
  card: UnoCard,
  topCard: UnoCard,
  activeColor: UnoColor
): boolean {
  if (card.color === 'WILD') return true;
  if (card.color === activeColor) return true;
  if (card.kind === 'NUMBER' && topCard.kind === 'NUMBER' && card.value === topCard.value) {
    return true;
  }
  if (card.kind !== 'NUMBER' && card.kind === topCard.kind) return true;
  return false;
}

function advanceIndex(idx: number, count: number, dir: 1 | -1, steps = 1): number {
  return (idx + dir * steps + count * 4) % count;
}

function refillDeck(drawPile: UnoCard[], discardPile: UnoCard[]): { draw: UnoCard[]; discard: UnoCard[] } {
  if (drawPile.length > 0 || discardPile.length <= 1) {
    return { draw: drawPile, discard: discardPile };
  }
  const top = discardPile[discardPile.length - 1];
  const recycled = discardPile.slice(0, -1);
  for (let i = recycled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [recycled[i], recycled[j]] = [recycled[j], recycled[i]];
  }
  return { draw: recycled, discard: [top] };
}

function drawN(
  drawPile: UnoCard[],
  discardPile: UnoCard[],
  n: number
): { cards: UnoCard[]; draw: UnoCard[]; discard: UnoCard[] } {
  let d = drawPile;
  let dis = discardPile;
  const cards: UnoCard[] = [];
  for (let i = 0; i < n; i++) {
    const r = refillDeck(d, dis);
    d = r.draw;
    dis = r.discard;
    if (d.length === 0) break;
    cards.push(d.pop()!);
  }
  return { cards, draw: d, discard: dis };
}

export function getBestUnoColor(hand: UnoCard[]): UnoColor {
  const counts: Record<UnoColor, number> = { RED: 0, BLUE: 0, GREEN: 0, YELLOW: 0 };
  for (const c of hand) {
    if (c.color !== 'WILD') counts[c.color] += 1;
  }
  return [...UNO_COLORS].sort((a, b) => counts[b] - counts[a])[0];
}

export function playUnoCard(
  state: UnoState,
  cardId: string,
  chosenColor?: UnoColor
): UnoState | null {
  if (state.winnerId) return null;
  const curIdx = state.currentPlayerIndex;
  const player = state.players[curIdx];
  const card = player.hand.find((c) => c.id === cardId);
  if (!card) return null;
  const top = state.discardPile[state.discardPile.length - 1];
  if (!canPlayUnoCard(card, top, state.activeColor)) return null;

  let nextPlayers = state.players.map((p, i) =>
    i === curIdx ? { ...p, hand: p.hand.filter((c) => c.id !== cardId) } : p
  );
  let nextDraw = [...state.drawPile];
  let nextDiscard = [...state.discardPile, card];
  let nextDir: 1 | -1 = state.direction;
  const nextColor: UnoColor =
    card.color === 'WILD'
      ? chosenColor || getBestUnoColor(nextPlayers[curIdx].hand)
      : card.color;

  if (nextPlayers[curIdx].hand.length === 0) {
    return {
      ...state,
      players: nextPlayers,
      drawPile: nextDraw,
      discardPile: nextDiscard,
      activeColor: nextColor,
      winnerId: player.id,
      lastActionEn: `${player.name} won the match!`,
      lastActionAr: `فاز ${player.nameAr} بالجولة!`,
    };
  }

  let steps = 1;
  let actionEn = `${player.name} played ${UNO_COLOR_NAME_EN[nextColor]} ${unoCardLabel(card)}.`;
  let actionAr = `لعب ${player.nameAr} ${UNO_COLOR_NAME_AR[nextColor]} ${unoCardLabel(card)}.`;

  if (card.kind === 'REVERSE') {
    nextDir = state.direction === 1 ? -1 : 1;
    if (state.players.length === 2) steps = 2; // Acts like Skip in 2-player UNO
    actionEn = `${player.name} reversed direction!`;
    actionAr = `عكس ${player.nameAr} اتجاه اللعب!`;
  } else if (card.kind === 'SKIP') {
    steps = 2;
    actionEn = `${player.name} skipped the next player!`;
    actionAr = `تخطّى ${player.nameAr} اللاعب التالي!`;
  } else if (card.kind === 'DRAW2' || card.kind === 'WILD4') {
    const victimIdx = advanceIndex(curIdx, state.players.length, nextDir, 1);
    const penalty = card.kind === 'WILD4' ? 4 : 2;
    const drawn = drawN(nextDraw, nextDiscard, penalty);
    nextDraw = drawn.draw;
    nextDiscard = drawn.discard;
    nextPlayers = nextPlayers.map((p, i) =>
      i === victimIdx ? { ...p, hand: [...p.hand, ...drawn.cards] } : p
    );
    steps = 2;
    actionEn = `${player.name} played +${penalty}! ${nextPlayers[victimIdx].name} drew ${penalty} cards.`;
    actionAr = `لعب ${player.nameAr} +${penalty}! سحب ${nextPlayers[victimIdx].nameAr} ${penalty} أوراق.`;
  }

  const unoCalled =
    curIdx === 0 && nextPlayers[0].hand.length === 1
      ? state.unoCalledByYou
      : curIdx === 0 && nextPlayers[0].hand.length > 1
      ? false
      : state.unoCalledByYou;

  return {
    ...state,
    players: nextPlayers,
    drawPile: nextDraw,
    discardPile: nextDiscard,
    activeColor: nextColor,
    direction: nextDir,
    currentPlayerIndex: advanceIndex(curIdx, state.players.length, nextDir, steps),
    unoCalledByYou: unoCalled,
    lastActionEn: actionEn,
    lastActionAr: actionAr,
  };
}

export function drawUnoCard(state: UnoState): UnoState {
  if (state.winnerId) return state;
  const curIdx = state.currentPlayerIndex;
  const player = state.players[curIdx];
  const drawn = drawN([...state.drawPile], [...state.discardPile], 1);
  const nextPlayers = state.players.map((p, i) =>
    i === curIdx ? { ...p, hand: [...p.hand, ...drawn.cards] } : p
  );
  return {
    ...state,
    players: nextPlayers,
    drawPile: drawn.draw,
    discardPile: drawn.discard,
    currentPlayerIndex: advanceIndex(curIdx, state.players.length, state.direction, 1),
    unoCalledByYou: curIdx === 0 ? false : state.unoCalledByYou,
    lastActionEn: `${player.name} drew a card.`,
    lastActionAr: `سحب ${player.nameAr} ورقة.`,
  };
}

export function callUnoForYou(state: UnoState): UnoState {
  return {
    ...state,
    unoCalledByYou: true,
    lastActionEn: 'UNO! One card left!',
    lastActionAr: 'أونو! بقيت ورقة واحدة!',
  };
}

function scoreUnoCardChoice(card: UnoCard, hand: UnoCard[], nextOppCount: number): number {
  let score = 0;
  const isDanger = nextOppCount <= 2;
  if (card.kind === 'DRAW2') score += isDanger ? 95 : 55;
  else if (card.kind === 'SKIP') score += isDanger ? 85 : 48;
  else if (card.kind === 'REVERSE') score += isDanger ? 75 : 42;
  else if (card.kind === 'NUMBER') {
    const sameColorCount = hand.filter((c) => c.color === card.color).length;
    score += 35 + sameColorCount * 6 + Number(card.value || 0);
  } else if (card.kind === 'WILD') {
    score += hand.length <= 2 ? 60 : 12;
  } else if (card.kind === 'WILD4') {
    score += isDanger ? 105 : 8;
  }
  return score;
}

export function stepUnoBotTurn(state: UnoState): UnoState {
  if (state.winnerId) return state;
  const curIdx = state.currentPlayerIndex;
  const cur = state.players[curIdx];
  if (!cur?.isBot) return state;
  const top = state.discardPile[state.discardPile.length - 1];
  const playable = cur.hand.filter((c) => canPlayUnoCard(c, top, state.activeColor));
  if (playable.length === 0) return drawUnoCard(state);
  const nextIdx = advanceIndex(curIdx, state.players.length, state.direction, 1);
  const nextOppCount = state.players[nextIdx]?.hand.length ?? 7;

  const ranked = [...playable].sort(
    (a, b) => scoreUnoCardChoice(b, cur.hand, nextOppCount) - scoreUnoCardChoice(a, cur.hand, nextOppCount)
  );
  const chosen = ranked[0];
  const colorChoice =
    chosen.color === 'WILD'
      ? getBestUnoColor(cur.hand.filter((c) => c.id !== chosen.id))
      : undefined;
  return playUnoCard(state, chosen.id, colorChoice) || drawUnoCard(state);
}

export interface UnoHintResult {
  cardId: string | null;
  recommendedColor?: UnoColor;
  reasonEn: string;
  reasonAr: string;
}

export function suggestUnoHint(state: UnoState, playerIdx = 0): UnoHintResult | null {
  if (state.winnerId || state.currentPlayerIndex !== playerIdx) return null;
  const player = state.players[playerIdx];
  if (!player) return null;
  const top = state.discardPile[state.discardPile.length - 1];
  const playable = player.hand.filter((c) => canPlayUnoCard(c, top, state.activeColor));
  if (playable.length === 0) {
    return {
      cardId: null,
      reasonEn: 'No matching card — tap the draw pile to draw 1.',
      reasonAr: 'لا توجد ورقة مطابقة — اضغط على كومة السحب.',
    };
  }
  const nextIdx = advanceIndex(playerIdx, state.players.length, state.direction, 1);
  const nextOppCount = state.players[nextIdx]?.hand.length ?? 7;
  const chosen = [...playable].sort(
    (a, b) =>
      scoreUnoCardChoice(b, player.hand, nextOppCount) -
      scoreUnoCardChoice(a, player.hand, nextOppCount)
  )[0];
  const bestColor =
    chosen.color === 'WILD'
      ? getBestUnoColor(player.hand.filter((c) => c.id !== chosen.id))
      : undefined;

  if (chosen.kind === 'WILD4' || chosen.kind === 'DRAW2') {
    return {
      cardId: chosen.id,
      recommendedColor: bestColor,
      reasonEn: `Slow down the next player with ${unoCardLabel(chosen)}${bestColor ? ` → ${UNO_COLOR_NAME_EN[bestColor]}` : ''}!`,
      reasonAr: `عطّل اللاعب التالي ببطاقة ${unoCardLabel(chosen)}${bestColor ? ` واختر ${UNO_COLOR_NAME_AR[bestColor]}` : ''}!`,
    };
  }
  if (chosen.color === 'WILD') {
    return {
      cardId: chosen.id,
      recommendedColor: bestColor,
      reasonEn: `Play Wild and switch to ${UNO_COLOR_NAME_EN[bestColor || 'RED']} (most cards in hand).`,
      reasonAr: `العب تغيير اللون وحوّل إلى ${UNO_COLOR_NAME_AR[bestColor || 'RED']} (الأكثر لديك).`,
    };
  }
  if (chosen.kind === 'SKIP' || chosen.kind === 'REVERSE') {
    return {
      cardId: chosen.id,
      reasonEn: `Use ${unoCardLabel(chosen)} to control turn order!`,
      reasonAr: `استخدم ${unoCardLabel(chosen)} للتحكم في اتجاه الدور!`,
    };
  }
  return {
    cardId: chosen.id,
    reasonEn: `Best match: ${UNO_COLOR_NAME_EN[chosen.color]} ${unoCardLabel(chosen)} keeps your strongest color.`,
    reasonAr: `أفضل تطابق: ${UNO_COLOR_NAME_AR[chosen.color]} ${unoCardLabel(chosen)} للحفاظ على لونك الأقوى.`,
  };
}
