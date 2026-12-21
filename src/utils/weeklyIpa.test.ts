import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { WEEKLY_CURRICULUM } from '../data/weeklyCurriculum';
import { CURATED_DICTIONARY, lookupGlossaryWord } from '../data/dictionary';
import { CURATED_AUDIOBOOKS } from '../data/audiobooks';
import { buildChapterComprehensionQuestions } from './studyChallenges';
import { computeDailySrsSummary } from './srsFlashcards';
import { formatAmericanIpa } from './dictionaryCategories';
import {
  buildDictionaryIpaMap,
  clampFirestoreCefrLevel,
  DICTIONARY_IPA_OVERRIDES,
  formatSessionDayLabel,
  formatSessionTabLabel,
  formatWeekTabLabel,
  resolveWeeklyWordIpa,
  stripDuplicateSessionPrefix,
  stripDuplicateWeekPrefix,
} from './weeklyIpa';

function loadTsvIpaMap(): Map<string, string> {
  const raw = fs.readFileSync('public/assets/lingoclub_dictionary.tsv', 'utf8');
  const map = buildDictionaryIpaMap(CURATED_DICTIONARY);
  for (const line of raw.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const parts = line.split('\t');
    if (parts.length < 5) continue;
    const key = parts[2].trim().toLowerCase();
    const ipa = formatAmericanIpa(parts[4]);
    if (key && ipa && !map.has(key)) {
      map.set(key, ipa);
    }
  }
  return map;
}

describe('weeklyIpa & C1/C2 story readiness', () => {
  it('resolves valid General American /.../ IPA for all 400 weekly curriculum words', () => {
    const ipaMap = loadTsvIpaMap();
    const missing: string[] = [];
    let totalWords = 0;

    for (const week of WEEKLY_CURRICULUM) {
      for (const wordObj of week.words) {
        totalWords += 1;
        const term = String(wordObj.word || wordObj.english || '').trim();
        const ipa = resolveWeeklyWordIpa(term, wordObj.phonetic, ipaMap, lookupGlossaryWord);
        if (!ipa || !/^\/[^/]+\/$/.test(ipa)) {
          missing.push(`${term} -> "${ipa}"`);
        }
      }
    }

    assert.equal(totalWords, 400);
    assert.deepEqual(missing, [], `Missing US IPA for: ${missing.join(', ')}`);
  });

  it('prevents duplicate Week N: / Session N: prefixes in English and Arabic', () => {
    assert.equal(stripDuplicateWeekPrefix('Week 1: Café Mornings'), 'Café Mornings');
    assert.equal(stripDuplicateWeekPrefix('الأسبوع 2: أصوات الحي'), 'أصوات الحي');
    assert.equal(stripDuplicateSessionPrefix('Session 3: Idioms'), 'Idioms');

    for (const wk of WEEKLY_CURRICULUM) {
      const enWeek = formatWeekTabLabel(wk.weekNumber, wk.title, false);
      const arWeek = formatWeekTabLabel(wk.weekNumber, wk.title, true);
      assert.doesNotMatch(enWeek, /Week\s+\d+:.*Week\s+\d+:/i);
      assert.doesNotMatch(arWeek, /الأسبوع\s+\d+:.*(?:Week|الأسبوع)\s+\d+:/i);

      for (const sess of wk.sessions) {
        const enSess = formatSessionTabLabel(wk.weekNumber, sess.sessionNumber, sess.title, false);
        const arSess = formatSessionTabLabel(wk.weekNumber, sess.sessionNumber, sess.title, true);
        assert.doesNotMatch(enSess, /Session\s+\d+:.*Session\s+\d+:/i);
        assert.doesNotMatch(arSess, /الجلسة\s+\d+:.*(?:Session|الجلسة)\s+\d+:/i);
        const arDay = formatSessionDayLabel(sess.dayLabel, sess.sessionNumber, true);
        assert.ok(arDay.startsWith(`الجلسة ${sess.sessionNumber}`));
      }
    }
  });

  it('clamps C1/C2 story levels safely to B2 for Firestore rules', () => {
    assert.equal(clampFirestoreCefrLevel('A1'), 'A1');
    assert.equal(clampFirestoreCefrLevel('A2'), 'A2');
    assert.equal(clampFirestoreCefrLevel('B1'), 'B1');
    assert.equal(clampFirestoreCefrLevel('B2'), 'B2');
    assert.equal(clampFirestoreCefrLevel('C1'), 'B2');
    assert.equal(clampFirestoreCefrLevel('C2'), 'B2');
    assert.equal(clampFirestoreCefrLevel(undefined), 'B1');
  });

  it('includes C1 and C2 bilingual stories whose chapters all yield 3 valid comprehension questions', () => {
    const c1Books = CURATED_AUDIOBOOKS.filter((b) => b.cefrLevel === 'C1');
    const c2Books = CURATED_AUDIOBOOKS.filter((b) => b.cefrLevel === 'C2');
    assert.ok(c1Books.length >= 2, 'Expected at least 2 C1 stories');
    assert.ok(c2Books.length >= 2, 'Expected at least 2 C2 stories');

    const allChapters = CURATED_AUDIOBOOKS.flatMap((b) => b.chapters);
    for (const book of [...c1Books, ...c2Books]) {
      assert.ok(book.arabicTitle && book.arabicTitle.length > 0);
      assert.ok(book.chapters.length >= 3);
      for (const ch of book.chapters) {
        const qs = buildChapterComprehensionQuestions(ch, allChapters, `test_${ch.id}`);
        assert.equal(qs.length, 3, `Chapter ${ch.id} should produce 3 comprehension checks`);
        for (const q of qs) {
          assert.equal(q.options.length, 4);
          assert.ok(q.correctIndex >= 0 && q.correctIndex < 4);
          assert.equal(new Set(q.options.map((o) => o.toLowerCase())).size, 4);
        }
      }
    }
  });

  it('computes accurate daily spaced-repetition summary metrics', () => {
    const now = new Date('2026-12-21T14:00:00Z').getTime();
    const hour = 3600000;
    const summary = computeDailySrsSummary(
      [
        // Overdue learned weekly word
        {
          source: 'WEEKLY_LEARNED',
          isDue: true,
          state: {
            cardKey: 'w1',
            mastered: false,
            srsBox: 1,
            nextReviewAtMs: now - 2 * hour,
            lastReviewedAtMs: now - 26 * hour,
            reviewCount: 2,
          },
        },
        // Brand new mistake bank item (due immediately)
        {
          source: 'MISTAKE_SYNC',
          isDue: true,
          state: undefined,
        },
        // Reviewed today, due later today
        {
          source: 'DECK',
          isDue: false,
          state: {
            cardKey: 'd1',
            mastered: true,
            srsBox: 2,
            nextReviewAtMs: now + 3 * hour,
            lastReviewedAtMs: now - 1 * hour,
            reviewCount: 3,
          },
        },
        // Reviewed today, due in 3 days
        {
          source: 'DECK',
          isDue: false,
          state: {
            cardKey: 'd2',
            mastered: true,
            srsBox: 4,
            nextReviewAtMs: now + 72 * hour,
            lastReviewedAtMs: now - 2 * hour,
            reviewCount: 5,
          },
        },
      ],
      now
    );

    assert.equal(summary.totalDueNow, 2);
    assert.equal(summary.overdueCount, 1);
    assert.equal(summary.weeklyLearnedDue, 1);
    assert.equal(summary.mistakesDue, 1);
    assert.equal(summary.deckDue, 0);
    assert.equal(summary.reviewedTodayCount, 2);
    assert.equal(summary.dueLaterTodayCount, 1);
    assert.equal(summary.masteredCount, 2);
    assert.equal(summary.totalTracked, 3);
    assert.equal(summary.newCount, 1);
    assert.equal(summary.nextReviewAtMs, now + 3 * hour);
  });

  it('repairs known corrupted or truncated TSV dictionary IPA entries', () => {
    const expectedSamples: Record<string, string> = {
      already: '/ɔlˈrɛdi/',
      luggage: '/ˈlʌɡɪdʒ/',
      keychain: '/ˈkiːtʃeɪn/',
      giraffe: '/dʒəˈræf/',
      roughly: '/ˈrʌfli/',
      sluggish: '/ˈslʌɡɪʃ/',
      armoire: '/ɑrˈmwɑr/',
      rapport: '/ræˈpɔr/',
      learned: '/ˈlɜrnɪd/',
      thorough: '/ˈθɜroʊ/',
      bargain: '/ˈbɑrɡən/',
      foresee: '/fɔrˈsi/',
    };

    for (const [word, expectedIpa] of Object.entries(expectedSamples)) {
      assert.equal(
        formatAmericanIpa(DICTIONARY_IPA_OVERRIDES[word]),
        formatAmericanIpa(expectedIpa),
        `Expected repaired IPA for ${word}`
      );
      assert.equal(
        resolveWeeklyWordIpa(word, undefined, new Map(), undefined),
        formatAmericanIpa(expectedIpa),
        `Expected resolveWeeklyWordIpa to return repaired IPA for ${word}`
      );
    }

    // Ensure every override is valid slash-wrapped IPA
    for (const [word, ipa] of Object.entries(DICTIONARY_IPA_OVERRIDES)) {
      assert.match(ipa, /^\/[^/]+\/$/, `Override IPA for ${word} should be wrapped in slashes`);
    }
  });
});
