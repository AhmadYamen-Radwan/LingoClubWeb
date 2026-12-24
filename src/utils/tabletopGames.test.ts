import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyChessMove,
  createInitialChessState,
  getLegalMovesFrom,
  pickChessBotMove,
} from './chessEngine';
import {
  chooseTarneebTrump,
  createInitialTarneebState,
  getPlayableTarneebCards,
  playTarneebCard,
  resolveTrickWinner,
  submitTarneebBid,
} from './tarneebEngine';
import {
  canPlayUnoCard,
  createUnoGame,
  drawUnoCard,
  playUnoCard,
} from './unoEngine';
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
    assert.equal(getLegalMovesFrom(s, { row: 6, col: 4 }).length, 2);

    s = applyChessMove(s, { row: 6, col: 5 }, { row: 5, col: 5 })!;
    s = applyChessMove(s, { row: 1, col: 4 }, { row: 3, col: 4 })!;
    s = applyChessMove(s, { row: 6, col: 6 }, { row: 4, col: 6 })!;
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

describe('tarneebEngine', () => {
  it('deals 13 cards per seat, completes bidding, and picks trump', () => {
    let s = createInitialTarneebState({ rng: () => 0.42 });
    assert.equal(s.seats.length, 4);
    s.seats.forEach((seat) => assert.equal(seat.hand.length, 13));

    s = submitTarneebBid(s, s.turnSeat, 8);
    s = submitTarneebBid(s, s.turnSeat, 0);
    s = submitTarneebBid(s, s.turnSeat, 0);
    s = submitTarneebBid(s, s.turnSeat, 0);
    assert.equal(s.phase, 'CHOOSE_TRUMP');
    assert.equal(s.highestBid, 8);

    s = chooseTarneebTrump(s, 'H');
    assert.equal(s.phase, 'PLAYING');
    assert.equal(s.trumpSuit, 'H');
  });

  it('enforces follow-suit and resolves trump winning over led suit', () => {
    const winner = resolveTrickWinner(
      [
        { seatId: 0, card: { id: 'S1', suit: 'S', rank: 1, faceUp: true } }, // Ace of Spades (led)
        { seatId: 1, card: { id: 'H2', suit: 'H', rank: 2, faceUp: true } }, // Small trump Hearts
        { seatId: 2, card: { id: 'S13', suit: 'S', rank: 13, faceUp: true } },
        { seatId: 3, card: { id: 'C10', suit: 'C', rank: 10, faceUp: true } },
      ],
      'H'
    );
    assert.equal(winner, 1);

    let s = createInitialTarneebState({ rng: () => 0.1 });
    s = submitTarneebBid(s, s.turnSeat, 7);
    s = submitTarneebBid(s, s.turnSeat, 0);
    s = submitTarneebBid(s, s.turnSeat, 0);
    s = submitTarneebBid(s, s.turnSeat, 0);
    s = chooseTarneebTrump(s, 'S');
    const firstCard = getPlayableTarneebCards(s, s.turnSeat)[0];
    const next = playTarneebCard(s, s.turnSeat, firstCard.id);
    assert.ok(next);
    assert.equal(next.currentTrick.length, 1);
  });
});

describe('unoEngine', () => {
  it('deals 7 cards each, matches colors/numbers, and handles Wild +4', () => {
    const g = createUnoGame({ botCount: 2, playerName: 'Tester', rng: () => 0.25 });
    assert.equal(g.players.length, 3);
    g.players.forEach((p) => assert.equal(p.hand.length, 7));

    assert.equal(
      canPlayUnoCard(
        { id: 'r5', color: 'RED', kind: 'NUMBER', value: 5 },
        { id: 'b5', color: 'BLUE', kind: 'NUMBER', value: 5 },
        'BLUE'
      ),
      true
    );
    assert.equal(
      canPlayUnoCard(
        { id: 'w1', color: 'WILD', kind: 'WILD4' },
        { id: 'b5', color: 'BLUE', kind: 'NUMBER', value: 5 },
        'BLUE'
      ),
      true
    );

    const injected = {
      ...g,
      players: g.players.map((p, i) =>
        i === 0 ? { ...p, hand: [{ id: 'wild4-test', color: 'WILD' as const, kind: 'WILD4' as const }, ...p.hand] } : p
      ),
    };
    const after = playUnoCard(injected, 'wild4-test', 'GREEN');
    assert.ok(after);
    assert.equal(after.activeColor, 'GREEN');
    assert.equal(after.players[1].hand.length, 11); // drew 4
    assert.equal(after.currentPlayerIndex, 2); // skipped bot 1

    const drawn = drawUnoCard(after);
    assert.equal(drawn.players[2].hand.length, 8);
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

import { pickChessHintMove } from './chessEngine';
import { suggestTarneebHint } from './tarneebEngine';
import { suggestUnoHint, stepUnoBotTurn } from './unoEngine';
import {
  computeTabletopXp,
  createEmptyTabletopStats,
  getTabletopRank,
  recordTabletopMatch,
  upsertTeamRosterPreset,
} from './tabletopGamification';
import {
  createEmptyBookProgress,
  makeParagraphBookmarkKey,
  mergeBookProgress,
  parseParagraphBookmarkKey,
  recordChapterQuizScore,
  toggleParagraphBookmark,
} from './audiobookBookmarks';

describe('tabletop hints and smarter bots', () => {
  it('picks a legal HARD chess bot move and tactical hint', () => {
    let s = createInitialChessState();
    s = applyChessMove(s, { row: 6, col: 4 }, { row: 4, col: 4 })!;
    const hardMove = pickChessBotMove(s, 'HARD');
    assert.ok(hardMove);
    assert.ok(applyChessMove(s, hardMove.from, hardMove.to, hardMove.promotion));

    const hint = pickChessHintMove(s);
    assert.ok(hint);
    assert.ok(hint.reasonEn.length > 5);
    assert.ok(hint.reasonAr.length > 5);
  });

  it('provides Tarneeb hints across bidding, trump, and card play phases', () => {
    let s = createInitialTarneebState({ rng: () => 0.35 });
    const bidder = s.turnSeat;
    const bidHint = suggestTarneebHint(s, bidder);
    assert.equal(bidHint?.kind, 'BID');

    s = submitTarneebBid(s, s.turnSeat, 7);
    s = submitTarneebBid(s, s.turnSeat, 0);
    s = submitTarneebBid(s, s.turnSeat, 0);
    s = submitTarneebBid(s, s.turnSeat, 0);
    const trumpHint = suggestTarneebHint(s, s.turnSeat);
    assert.equal(trumpHint?.kind, 'TRUMP');
    assert.ok(trumpHint?.suggestedSuit);

    s = chooseTarneebTrump(s, trumpHint!.suggestedSuit!);
    const cardHint = suggestTarneebHint(s, s.turnSeat);
    assert.equal(cardHint?.kind, 'CARD');
    assert.ok(cardHint?.suggestedCardId);
  });

  it('provides UNO hints and makes smart bot choices', () => {
    const g = createUnoGame({ botCount: 2, playerName: 'Tester', rng: () => 0.2 });
    const hint = suggestUnoHint(g, 0);
    assert.ok(hint);
    assert.ok(hint.reasonEn.length > 5);

    const botTurnState = { ...g, currentPlayerIndex: 1 };
    const afterBot = stepUnoBotTurn(botTurnState);
    assert.notEqual(afterBot.lastActionEn, botTurnState.lastActionEn);
  });
});

describe('tabletopGamification', () => {
  it('calculates XP, streaks, ranks, and upserts roster presets', () => {
    const empty = createEmptyTabletopStats('CHESS');
    const win1 = recordTabletopMatch(empty, 'CHESS', 'WIN', 15);
    assert.equal(win1.stats.wins, 1);
    assert.equal(win1.stats.currentStreak, 1);
    assert.equal(win1.isNewBestStreak, true);
    assert.equal(win1.xpEarned, computeTabletopXp('CHESS', 'WIN', 1, 15));

    const win2 = recordTabletopMatch(win1.stats, 'CHESS', 'WIN', 0);
    assert.equal(win2.stats.currentStreak, 2);
    assert.equal(win2.stats.bestStreak, 2);

    const loss = recordTabletopMatch(win2.stats, 'CHESS', 'LOSS');
    assert.equal(loss.stats.currentStreak, 0);
    assert.equal(loss.stats.bestStreak, 2);

    assert.equal(getTabletopRank(650).titleEn, 'Grandmaster');

    const presets = upsertTeamRosterPreset([], 'Friday Squad', 'Ali, Sara, Omar', 2);
    assert.equal(presets.length, 1);
    const updated = upsertTeamRosterPreset(presets, 'Friday Squad', 'Ali, Sara, Omar, Lina', 2);
    assert.equal(updated.length, 1);
    assert.ok(updated[0].namesText.includes('Lina'));
  });
});

describe('audiobookBookmarks', () => {
  it('toggles paragraph bookmarks, preserves best quiz score, and merges cloud state', () => {
    const key = makeParagraphBookmarkKey('ch_1', 2);
    assert.deepEqual(parseParagraphBookmarkKey(key), { chapterKey: 'ch_1', paragraphIndex: 2 });

    let p = createEmptyBookProgress('book_1');
    p = toggleParagraphBookmark(p, key);
    assert.equal(p.bookmarkedParagraphIds.length, 1);
    p = recordChapterQuizScore(p, 'ch_1', 2, 3);
    p = recordChapterQuizScore(p, 'ch_1', 1, 3); // lower score ignored
    assert.equal(p.bestQuizScores.ch_1.score, 2);

    const cloud = recordChapterQuizScore(
      toggleParagraphBookmark(createEmptyBookProgress('book_1'), makeParagraphBookmarkKey('ch_2', 0)),
      'ch_1',
      3,
      3
    );
    const merged = mergeBookProgress(p, cloud);
    assert.equal(merged.bookmarkedParagraphIds.length, 2);
    assert.equal(merged.bestQuizScores.ch_1.score, 3);
  });
});
