import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { CURATED_DICTIONARY } from '../data/dictionary';
import { WEEKLY_CURRICULUM } from '../data/weeklyCurriculum';
import { isValidDictionaryWord } from './dictionaryCategories';

interface TsvRow {
  level: string;
  category: string;
  english: string;
  arabic: string;
  ipa: string;
}

function loadDictionaryTsv(): TsvRow[] {
  const raw = fs.readFileSync('public/assets/lingoclub_dictionary.tsv', 'utf8');
  const rows: TsvRow[] = [];
  for (const line of raw.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const parts = line.split('\t');
    assert.equal(parts.length, 5, `Expected 5 TSV columns on: ${line}`);
    rows.push({
      level: parts[0].trim(),
      category: parts[1].trim(),
      english: parts[2].trim(),
      arabic: parts[3].trim(),
      ipa: parts[4].trim(),
    });
  }
  return rows;
}

test('TSV dictionary has 19,000+ unique valid entries with no empty fields or Persian/corrupted letters', () => {
  const rows = loadDictionaryTsv();
  assert.ok(rows.length >= 19000, `Expected >= 19000 rows, got ${rows.length}`);

  const seen = new Set<string>();
  const persianRe = /[\u06CC\u06A9\u06AF\u067E\u0686\u0698\u06C0]/;
  for (const r of rows) {
    const key = r.english.toLowerCase();
    assert.equal(seen.has(key), false, `Duplicate word: ${r.english}`);
    seen.add(key);
    assert.ok(isValidDictionaryWord(r.english), `Invalid word: ${r.english}`);
    assert.ok(/[\u0600-\u06FF]/.test(r.arabic), `Missing Arabic chars for ${r.english}: ${r.arabic}`);
    assert.equal(persianRe.test(r.arabic), false, `Persian letter leaked in ${r.english}: ${r.arabic}`);
    assert.match(r.ipa, /^\/[^/]+\/$/, `Invalid IPA for ${r.english}: ${r.ipa}`);
  }
});

test('TSV dictionary includes previously missing 2-3 letter core words, days, months, and curriculum words', () => {
  const rows = loadDictionaryTsv();
  const byKey = new Map(rows.map((r) => [r.english.toLowerCase(), r]));

  const coreRequired = [
    'get', 'set', 'run', 'go', 'see', 'use', 'ask', 'try', 'let', 'sit',
    'pay', 'add', 'win', 'buy', 'die', 'cut', 'eat', 'say', 'do', 'be',
    'ai', 'hi', 'no', 'yes', 'bye', 'red', 'grey', 'bus', 'car', 'tea',
    'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'sunday',
    'march', 'september', 'october', 'november',
    'friend', 'understand', 'although', 'lunch', 'subway', 'afraid',
    'spare', 'patient', 'playlist', 'upload', 'notification', 'podcast',
    'break the ice', 'figure out', 'look forward to', 'run out of',
  ];
  for (const term of coreRequired) {
    assert.ok(byKey.has(term), `Missing core dictionary term: ${term}`);
  }

  // Every valid word in WEEKLY_CURRICULUM must be in the TSV
  for (const wk of WEEKLY_CURRICULUM) {
    for (const w of wk.words) {
      const term = String(w.word || w.english || '').trim();
      if (!term || !isValidDictionaryWord(term)) continue;
      assert.ok(byKey.has(term.toLowerCase()), `Missing WEEKLY_CURRICULUM term: ${term}`);
    }
  }

  // Every valid term in CURATED_DICTIONARY must be in the TSV
  for (const entry of CURATED_DICTIONARY) {
    const term = entry.english.trim();
    if (!isValidDictionaryWord(term)) continue;
    assert.ok(byKey.has(term.toLowerCase()), `Missing CURATED_DICTIONARY term: ${term}`);
  }
});

test('TSV dictionary repairs known corrupted entries and provides multiple meanings for polysemous words', () => {
  const rows = loadDictionaryTsv();
  const byKey = new Map(rows.map((r) => [r.english.toLowerCase(), r]));

  // Known corruption fixes
  assert.ok(!byKey.get('leave')!.arabic.includes('يغـلب'));
  assert.ok(byKey.get('leave')!.arabic.includes('يغادر'));
  assert.ok(!byKey.get('balk')!.arabic.includes('تـبالك'));
  assert.ok(!byKey.get('iatrogenic')!.arabic.includes('بالعلجـة'));

  // Polysemous words must carry multiple Arabic translations
  const polysemous = [
    'bank', 'spring', 'light', 'leave', 'lead', 'live', 'like',
    'match', 'address', 'charge', 'order', 'miss', 'save', 'play',
    'work', 'fair', 'flat', 'fine', 'right', 'left', 'mean', 'kind',
    'well', 'free', 'hard', 'get', 'set', 'run', 'bat', 'bow', 'row',
    'spare', 'patient', 'ring', 'park', 'book', 'point', 'case',
  ];
  for (const w of polysemous) {
    const row = byKey.get(w);
    assert.ok(row, `Missing polysemous word: ${w}`);
    assert.match(row!.arabic, /[/،]/, `Expected multiple Arabic translations for ${w}, got: ${row!.arabic}`);
  }

  const multiCount = rows.filter((r) => /[/،؛]/.test(r.arabic)).length;
  assert.ok(multiCount >= 1500, `Expected >= 1500 multi-meaning entries, got ${multiCount}`);
});
