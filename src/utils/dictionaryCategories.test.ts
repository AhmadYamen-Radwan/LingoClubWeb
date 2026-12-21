import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DICTIONARY_CATEGORIES,
  formatAmericanIpa,
  getDictionaryCategoryLabel,
  isValidDictionaryWord,
  normalizeDictionaryCategory,
} from './dictionaryCategories.ts';

test('DICTIONARY_CATEGORIES exposes 12 balanced bilingual categories', () => {
  assert.equal(DICTIONARY_CATEGORIES.length, 12);
  for (const cat of DICTIONARY_CATEGORIES) {
    assert.ok(cat.id.length > 0);
    assert.ok(cat.labelEn.length > 0);
    assert.ok(cat.labelAr.length > 0);
    assert.ok(cat.icon.length > 0);
  }
  assert.equal(getDictionaryCategoryLabel('food-drink', false), 'Food & Drink');
  assert.equal(getDictionaryCategoryLabel('food-drink', true), 'الطعام والشراب');
  assert.equal(getDictionaryCategoryLabel('unknown', false), 'Daily Life');
});

test('normalizeDictionaryCategory maps messy legacy tags cleanly into 12 categories', () => {
  assert.equal(normalizeDictionaryCategory('legal/other', 'Subpoena'), 'law-politics');
  assert.equal(normalizeDictionaryCategory('medical/daily-life', 'Fever'), 'health-medical');
  assert.equal(normalizeDictionaryCategory('scientific', 'Molecule'), 'science-tech');
  assert.equal(normalizeDictionaryCategory('tech', 'Server'), 'science-tech');
  assert.equal(normalizeDictionaryCategory('music', 'Guitar'), 'arts-culture');
  assert.equal(normalizeDictionaryCategory('business/daily-life', 'Invoice'), 'work-business');
  assert.equal(normalizeDictionaryCategory('academic', 'Dissertation'), 'education');
  assert.equal(normalizeDictionaryCategory('daily-life', 'Sandwich', 'شطيرة'), 'food-drink');
  assert.equal(normalizeDictionaryCategory('daily-life', 'Airport', 'مطار'), 'travel-places');
  assert.equal(normalizeDictionaryCategory('other', 'Mountain', 'جبل'), 'nature');
  assert.equal(normalizeDictionaryCategory('daily-life', 'Make sense', 'منطقي'), 'actions-expressions');
});

test('isValidDictionaryWord filters junk tokens while accepting valid words and phrases', () => {
  assert.equal(isValidDictionaryWord('Resilient'), true);
  assert.equal(isValidDictionaryWord("Isn't"), true);
  assert.equal(isValidDictionaryWord('Do the dishes'), true);
  assert.equal(isValidDictionaryWord('x'), false);
  assert.equal(isValidDictionaryWord('1234'), false);
  assert.equal(isValidDictionaryWord('brrr'), false);
  assert.equal(isValidDictionaryWord('aaa'), false);
});

test('formatAmericanIpa cleans stray brackets and ensures slashes', () => {
  assert.equal(formatAmericanIpa('[tʃiz]'), '/tʃiz/');
  assert.equal(formatAmericanIpa(' /ˈwɔtər/ '), '/ˈwɔtər/');
  assert.equal(formatAmericanIpa('ˈkɑfi'), '/ˈkɑfi/');
  assert.equal(formatAmericanIpa(''), '');
});
