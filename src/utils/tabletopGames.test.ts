import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyChessMove,
  createInitialChessState,
  getLegalMovesFrom,
  pickChessBotMove,
} from './chessEngine';
import {
  autoMoveCardToFoundation,
  canPlaceOnFoundation,
  canPlaceOnTableau,
  createInitialSolitaireState,
  drawFromStock,
} from './solitaireEngine';
import {
  blackjackHit,
  blackjackStand,
  canPlayCrazyEightCard,
  computeBlackjackValue,
  createCrazyEightsGame,
  createInitialBlackjackState,
  playCrazyEightCard,
  startBlackjackRound,
} from './cardGamesEngine';
import {
  formTeams,
  formatTeamsShareText,
  generateRoundRobinSchedule,
  moveMemberBetweenTeams,
  parsePlayerNames,
  pickRandomCaptains,
} from './teamFormation';

describe('chessEngine', () => {
  it('generates valid initial moves and detects Fool’s Mate checkmate', () => {
    let s = createInitialChessState();
    assert.equal(getLegalMovesFrom(s, { row: 6, col: 4 }).length, 2); // e2 pawn

    // 1. f3 e5 2. g4 Qh4#
    s = applyChessMove(s, { row: 6, col: 5 }, { row: 5, col: 5 })!;
    assert.ok(s);
    s = applyChessMove(s, { row: 1, col: 4 }, { row: 3, col: 4 })!;
    assert.ok(s);
    s = applyChessMove(s, { row: 6, col: 6 }, { row: 4, col: 6 })!;
    assert.ok(s);
    s = applyChessMove(s, { row: 0, col: 3 }, { row: 4, col: 7 })!;
    assert.equal(s.status, 'CHECKMATE');
    assert.equal(s.winner, 'b');
  });

  it('picks legal bot moves for Black', () => {
    let s = createInitialChessState();
    s = applyChessMove(s, { row: 6, col: 4 }, { row: 4, col: 4 })!;
    const bot = pickChessBotMove(s, 'MEDIUM');
    assert.ok(bot);
    const after = applyChessMove(s, bot.from, bot.to, bot.promotion);
    assert.ok(after);
    assert.equal(after.turn, 'w');
  });
});

describe('solitaireEngine', () => {
  it('deals 28 tableau cards and 24 stock cards', () => {
    const s = createInitialSolitaireState(1, () => 0.42);
    const tabCount = s.tableau.reduce((acc, col) => acc + col.length, 0);
    assert.equal(tabCount, 28);
    assert.equal(s.stock.length, 24);
    assert.equal(s.tableau[6].filter((c) => c.faceUp).length, 1);
  });

  it('validates foundation and tableau placement and draws stock', () => {
    assert.equal(canPlaceOnFoundation({ id: 'S1', suit: 'S', rank: 1, faceUp: true }, []), true);
    assert.equal(canPlaceOnFoundation({ id: 'S2', suit: 'S', rank: 2, faceUp: true }, []), false);
    assert.equal(
      canPlaceOnTableau(
        { id: 'H6', suit: 'H', rank: 6, faceUp: true },
        [{ id: 'S7', suit: 'S', rank: 7, faceUp: true }]
      ),
      true
    );
    assert.equal(
      canPlaceOnTableau(
        { id: 'C6', suit: 'C', rank: 6, faceUp: true },
        [{ id: 'S7', suit: 'S', rank: 7, faceUp: true }]
      ),
      false
    );
    const s = createInitialSolitaireState(3, () => 0.3);
    const drawn = drawFromStock(s);
    assert.equal(drawn.waste.length, 3);
    assert.equal(drawn.stock.length, 21);

    // Ace in waste auto-moves to foundation
    const withAce = {
      ...drawn,
      waste: [{ id: 'D1', suit: 'D' as const, rank: 1, faceUp: true }],
    };
    const moved = autoMoveCardToFoundation(withAce, { zone: 'waste' });
    assert.ok(moved);
    assert.equal(moved.foundations[0].length, 1);
  });
});

describe('cardGamesEngine', () => {
  it('handles Crazy Eights matching rules and wild 8 suit override', () => {
    assert.equal(
      canPlayCrazyEightCard(
        { id: 'H8', suit: 'H', rank: 8, faceUp: true },
        { id: 'S3', suit: 'S', rank: 3, faceUp: true },
        'S'
      ),
      true
    );
    const game = createCrazyEightsGame(2, 'Tester', () => 0.2);
    const wild = { id: 'H8', suit: 'H' as const, rank: 8, faceUp: true };
    const injected = {
      ...game,
      players: game.players.map((p, i) => (i === 0 ? { ...p, hand: [wild, ...p.hand] } : p)),
    };
    const next = playCrazyEightCard(injected, 'H8', 'D');
    assert.ok(next);
    assert.equal(next.activeSuit, 'D');
    assert.equal(next.currentPlayerIndex, 1);
  });

  it('computes Blackjack soft Ace values and round resolution', () => {
    assert.equal(
      computeBlackjackValue([
        { id: 'S1', suit: 'S', rank: 1, faceUp: true },
        { id: 'H9', suit: 'H', rank: 9, faceUp: true },
      ]),
      20
    );
    assert.equal(
      computeBlackjackValue([
        { id: 'S1', suit: 'S', rank: 1, faceUp: true },
        { id: 'H9', suit: 'H', rank: 9, faceUp: true },
        { id: 'D5', suit: 'D', rank: 5, faceUp: true },
      ]),
      15
    );
    const bj = createInitialBlackjackState(500);
    const started = startBlackjackRound(bj, 50, () => 0.5);
    assert.ok(started.playerHand.length === 2);
    const afterStand =
      started.phase === 'PLAYER_TURN' ? blackjackStand(blackjackHit(started)) : started;
    assert.equal(afterStand.phase, 'RESULT');
    assert.ok(afterStand.outcome !== null);
  });
});

describe('teamFormation', () => {
  it('deduplicates players, balances snake draft, swaps members, picks captains, and builds schedule', () => {
    const parsed = parsePlayerNames('Ali, Sara\nali; Omar, Lina، Zain');
    assert.equal(parsed.length, 5);
    parsed[0].tier = 3;
    parsed[1].tier = 3;
    parsed[2].tier = 1;

    const teams = formTeams(parsed, 2, 'BALANCED', () => 0.1);
    assert.equal(teams.length, 2);
    assert.equal(teams[0].members.length + teams[1].members.length, 5);

    const moved = moveMemberBetweenTeams(teams, teams[0].members[0].id, teams[0].id, teams[1].id);
    assert.equal(moved[0].members.length, teams[0].members.length - 1);
    assert.equal(moved[1].members.length, teams[1].members.length + 1);

    const withCaps = pickRandomCaptains(moved, () => 0);
    assert.ok(withCaps[0].captainId);
    assert.ok(withCaps[1].captainId);

    const schedule = generateRoundRobinSchedule(withCaps);
    assert.equal(schedule.length, 1);

    const text = formatTeamsShareText(withCaps, false);
    assert.ok(text.includes('Falcons'));
    assert.ok(text.includes('Captain'));
  });
});
