import test from 'node:test';
import assert from 'node:assert/strict';
import type { DictionaryEntry } from '../types';
import {
  customWordToDictionaryEntry,
  makeCustomDictDocId,
  mergeCustomDictionaryEntries,
  normalizeCustomDictKey,
  sanitizeCustomDictEntry,
  validateCustomDictDraft,
} from './customDictionary';

test('normalizeCustomDictKey trims, collapses spaces, and lowercases', () => {
  assert.equal(normalizeCustomDictKey('  Break   the ICE  '), 'break the ice');
});

test('makeCustomDictDocId is deterministic and Firestore-safe', () => {
  const id1 = makeCustomDictDocId('Coffee Shop');
  const id2 = makeCustomDictDocId('  coffee  shop ');
  assert.equal(id1, id2);
  assert.match(id1, /^cd_[a-z0-9_]+$/);
});

test('validateCustomDictDraft catches missing English or Arabic fields', () => {
  assert.ok(validateCustomDictDraft({ english: '', arabic: 'قهوة' }, false));
  assert.ok(validateCustomDictDraft({ english: 'Coffee', arabic: '   ' }, false));
  assert.equal(validateCustomDictDraft({ english: 'Coffee', arabic: 'قهوة / بن' }, false), null);
});

test('sanitizeCustomDictEntry normalizes level, IPA, category, and strips invalid input', () => {
  assert.equal(sanitizeCustomDictEntry(null), null);
  assert.equal(sanitizeCustomDictEntry({ english: 'OnlyEn', arabic: '' }), null);

  const entry = sanitizeCustomDictEntry({
    english: '  Resilient  ',
    arabic: 'مرن / صامد',
    cefrLevel: 'c1',
    category: 'emotions',
    phonetic: '/rɪˈzɪljənt/',
    partOfSpeech: 'Adjective',
    exampleEn: 'She stayed resilient during hard times.',
    exampleAr: 'ظلت صامدة في الأوقات الصعبة.',
    createdAtMs: 1000,
    updatedAtMs: 2000,
  });

  assert.ok(entry);
  assert.equal(entry!.english, 'Resilient');
  assert.equal(entry!.arabic, 'مرن / صامد');
  assert.equal(entry!.cefrLevel, 'C1');
  assert.equal(entry!.partOfSpeech, 'Adjective');
  assert.equal(entry!.createdAtMs, 1000);
  assert.equal(entry!.updatedAtMs, 2000);
});

test('mergeCustomDictionaryEntries prepends custom entries and overrides matching base entries', () => {
  const base: DictionaryEntry[] = [
    {
      id: 'base_1',
      english: 'Hello',
      arabic: 'مرحباً',
      cefrLevel: 'A1',
    },
    {
      id: 'base_2',
      english: 'Water',
      arabic: 'ماء',
      cefrLevel: 'A1',
    },
  ];
  const custom = [
    sanitizeCustomDictEntry({
      english: 'hello',
      arabic: 'أهلاً / مرحباً / تحية',
      cefrLevel: 'A1',
      updatedAtMs: 5000,
    })!,
    sanitizeCustomDictEntry({
      english: 'Serendipity',
      arabic: 'مصادفة سعيدة',
      cefrLevel: 'C1',
      updatedAtMs: 6000,
    })!,
  ];

  const merged = mergeCustomDictionaryEntries(base, custom);
  assert.equal(merged.length, 3);
  assert.equal(merged[0].english, 'Serendipity');
  assert.equal(merged[0].isCustom, true);
  assert.equal(merged[1].english, 'hello');
  assert.equal(merged[1].arabic, 'أهلاً / مرحباً / تحية');
  assert.equal(merged[1].isCustom, true);
  assert.equal(merged[2].english, 'Water');
  assert.equal(merged[2].isCustom, undefined);

  const converted = customWordToDictionaryEntry(custom[1]);
  assert.equal(converted.levelLabel, 'C1');
  assert.equal(converted.cefrLevel, 'B2');
});
