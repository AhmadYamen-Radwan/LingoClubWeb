import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  formTeams,
  formatTeamsShareText,
  generateRoundRobinSchedule,
  moveMemberBetweenTeams,
  parsePlayerNames,
  pickRandomCaptains,
} from './teamFormation';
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

describe('tabletopGamification', () => {
  it('calculates XP, streaks, ranks, and upserts roster presets', () => {
    const empty = createEmptyTabletopStats('TEAM_BUILDER');
    const win1 = recordTabletopMatch(empty, 'TEAM_BUILDER', 'WIN', 15);
    assert.equal(win1.stats.wins, 1);
    assert.equal(win1.stats.currentStreak, 1);
    assert.equal(win1.isNewBestStreak, true);
    assert.equal(win1.xpEarned, computeTabletopXp('TEAM_BUILDER', 'WIN', 1, 15));

    const win2 = recordTabletopMatch(win1.stats, 'TEAM_BUILDER', 'WIN', 0);
    assert.equal(win2.stats.currentStreak, 2);
    assert.equal(win2.stats.bestStreak, 2);

    const loss = recordTabletopMatch(win2.stats, 'TEAM_BUILDER', 'LOSS');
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
