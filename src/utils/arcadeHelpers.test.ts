import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ARABIC_ALPHABET,
  EN_ALPHABET,
  buildLetterPool,
  computeRobloxFinishStats,
  filterArcadeCards,
  isRobloxArcadeMode,
  isSelfPacedArcadeMode,
  shuffle,
} from './arcadeHelpers';

function makeSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

describe('arcadeHelpers', () => {
  it('shuffles without mutating the source array and stays deterministic with a seeded rng', () => {
    const source = ['A', 'B', 'C', 'D', 'E'];
    const first = shuffle(source, makeSeededRng(42));
    const second = shuffle(source, makeSeededRng(42));
    assert.deepEqual(source, ['A', 'B', 'C', 'D', 'E']);
    assert.deepEqual(first, second);
    assert.deepEqual([...first].sort(), source);
  });

  it('builds a deduplicated letter pool containing every non-space target character plus decoys', () => {
    const poolEn = buildLetterPool('BOOK CLUB', EN_ALPHABET, 4, makeSeededRng(7));
    const requiredEn = ['B', 'O', 'K', 'C', 'L', 'U'];
    for (const ch of requiredEn) {
      assert.ok(poolEn.includes(ch), `Expected English pool to include ${ch}`);
    }
    assert.ok(!poolEn.includes(' '));
    assert.equal(poolEn.length, requiredEn.length + 4);
    assert.equal(new Set(poolEn).size, poolEn.length);

    const poolAr = buildLetterPool('كتاب', ARABIC_ALPHABET, 5, makeSeededRng(13));
    for (const ch of ['ك', 'ت', 'ا', 'ب']) {
      assert.ok(poolAr.includes(ch), `Expected Arabic pool to include ${ch}`);
    }
    assert.equal(poolAr.length, 9);
  });

  it('clamps negative decoy counts cleanly to zero', () => {
    const pool = buildLetterPool('CAT', EN_ALPHABET, -3, makeSeededRng(1));
    assert.equal(pool.length, 3);
    assert.deepEqual([...pool].sort(), ['A', 'C', 'T']);
  });

  it('classifies self-paced and Roblox arcade modes accurately', () => {
    assert.equal(isSelfPacedArcadeMode('TEAM_BUILDER'), true);
    assert.equal(isSelfPacedArcadeMode('BALLOON'), false);
    assert.equal(isSelfPacedArcadeMode(null), false);

    assert.equal(isRobloxArcadeMode('ROBLOX_OBBY'), true);
    assert.equal(isRobloxArcadeMode('ROBLOX_MM2'), true);
    assert.equal(isRobloxArcadeMode('ROBLOX_DOORS'), true);
    assert.equal(isRobloxArcadeMode('DETECTIVE'), false);
    assert.equal(isRobloxArcadeMode(undefined), false);
  });

  it('filters arcade catalog cards by language and category independently', () => {
    const sample = [
      { id: 'BALLOON', lang: 'EN', cat: 'BLITZ' },
      { id: 'AR_MAZE', lang: 'AR', cat: 'DETECTIVE' },
      { id: 'ROBLOX_OBBY', lang: 'ROBLOX', cat: 'ROBLOX' },
      { id: 'TEAM_BUILDER', lang: 'TABLETOP', cat: 'TABLETOP' },
    ];
    assert.equal(filterArcadeCards(sample, 'ALL', 'ALL').length, 4);
    assert.deepEqual(
      filterArcadeCards(sample, 'AR', 'ALL').map((c) => c.id),
      ['AR_MAZE']
    );
    assert.deepEqual(
      filterArcadeCards(sample, 'ALL', 'BLITZ').map((c) => c.id),
      ['BALLOON']
    );
    assert.deepEqual(filterArcadeCards(sample, 'EN', 'DETECTIVE'), []);
  });

  it('computes clamped Roblox finish stats safely for edge inputs', () => {
    assert.deepEqual(computeRobloxFinishStats(80, 5), {
      totalAnswered: 5,
      correctCount: 4,
      clampedAccuracyPct: 80,
    });
    assert.deepEqual(computeRobloxFinishStats(140, 0), {
      totalAnswered: 1,
      correctCount: 1,
      clampedAccuracyPct: 100,
    });
    assert.deepEqual(computeRobloxFinishStats(Number.NaN, 4), {
      totalAnswered: 4,
      correctCount: 0,
      clampedAccuracyPct: 0,
    });
  });
});
