import type { DictionaryEntry } from '../types';
import {
  formatAmericanIpa,
  getDictionaryCategoryMeta,
  normalizeDictionaryCategory,
} from './dictionaryCategories';

export const MAX_CUSTOM_DICT_WORD_LEN = 80;
export const MAX_CUSTOM_DICT_ARABIC_LEN = 180;
export const MAX_CUSTOM_DICT_POS_LEN = 40;
export const MAX_CUSTOM_DICT_IPA_LEN = 80;
export const MAX_CUSTOM_DICT_EXAMPLE_LEN = 220;
export const MAX_CUSTOM_DICT_WORDS = 500;

export const CUSTOM_DICT_ALLOWED_LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const;
export type CustomDictLevel = (typeof CUSTOM_DICT_ALLOWED_LEVELS)[number];

export interface CustomDictionaryWord {
  id: string;
  english: string;
  arabic: string;
  phonetic: string;
  partOfSpeech: string;
  cefrLevel: CustomDictLevel;
  category: string;
  exampleEn: string;
  exampleAr: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface CustomDictionaryDraft {
  id?: string;
  english: string;
  arabic: string;
  phonetic?: string;
  partOfSpeech?: string;
  cefrLevel?: string;
  category?: string;
  exampleEn?: string;
  exampleAr?: string;
}

export function normalizeCustomDictKey(english: string): string {
  return String(english || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function shortHash(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36).slice(0, 6);
}

/** Deterministic Firestore-safe doc ID for a custom dictionary word. */
export function makeCustomDictDocId(english: string): string {
  const key = normalizeCustomDictKey(english);
  const slug = key
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 42) || 'word';
  return `cd_${slug}_${shortHash(key)}`;
}

export function sanitizeCustomDictLevel(raw?: string): CustomDictLevel {
  const upper = String(raw || '').trim().toUpperCase();
  if ((CUSTOM_DICT_ALLOWED_LEVELS as readonly string[]).includes(upper)) {
    return upper as CustomDictLevel;
  }
  return 'B1';
}

export function validateCustomDictDraft(
  draft: CustomDictionaryDraft,
  isArabic: boolean,
): string | null {
  const english = String(draft.english || '').trim();
  const arabic = String(draft.arabic || '').trim();
  if (english.length < 1) {
    return isArabic ? 'يرجى إدخال الكلمة أو العبارة الإنجليزية.' : 'Please enter an English word or phrase.';
  }
  if (english.length > MAX_CUSTOM_DICT_WORD_LEN) {
    return isArabic
      ? `الكلمة طويلة جداً (الحد الأقصى ${MAX_CUSTOM_DICT_WORD_LEN} حرفاً).`
      : `Word is too long (max ${MAX_CUSTOM_DICT_WORD_LEN} characters).`;
  }
  if (arabic.length < 1) {
    return isArabic ? 'يرجى إدخال المعنى بالعربية.' : 'Please enter the Arabic meaning.';
  }
  if (arabic.length > MAX_CUSTOM_DICT_ARABIC_LEN) {
    return isArabic
      ? `المعنى العربي طويل جداً (الحد الأقصى ${MAX_CUSTOM_DICT_ARABIC_LEN} حرفاً).`
      : `Arabic meaning is too long (max ${MAX_CUSTOM_DICT_ARABIC_LEN} characters).`;
  }
  return null;
}

export function sanitizeCustomDictEntry(raw: unknown): CustomDictionaryWord | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const english = String(obj.english || '').trim().replace(/\s+/g, ' ').slice(0, MAX_CUSTOM_DICT_WORD_LEN);
  const arabic = String(obj.arabic || '').trim().slice(0, MAX_CUSTOM_DICT_ARABIC_LEN);
  if (!english || !arabic) return null;

  const rawId = String(obj.id || '').trim();
  const id = /^[a-zA-Z0-9_-]{3,80}$/.test(rawId) ? rawId : makeCustomDictDocId(english);
  const phoneticRaw = String(obj.phonetic || '').trim().slice(0, MAX_CUSTOM_DICT_IPA_LEN);
  const phonetic = phoneticRaw ? formatAmericanIpa(phoneticRaw) : '';
  const partOfSpeech = String(obj.partOfSpeech || '').trim().slice(0, MAX_CUSTOM_DICT_POS_LEN);
  const cefrLevel = sanitizeCustomDictLevel(String(obj.cefrLevel || 'B1'));
  const category = normalizeDictionaryCategory(String(obj.category || 'daily-life'), english, arabic);
  const exampleEn = String(obj.exampleEn || '').trim().slice(0, MAX_CUSTOM_DICT_EXAMPLE_LEN);
  const exampleAr = String(obj.exampleAr || '').trim().slice(0, MAX_CUSTOM_DICT_EXAMPLE_LEN);
  const now = Date.now();
  const createdAtMs = Number.isFinite(Number(obj.createdAtMs)) && Number(obj.createdAtMs) > 0
    ? Math.floor(Number(obj.createdAtMs))
    : now;
  const updatedAtMs = Number.isFinite(Number(obj.updatedAtMs)) && Number(obj.updatedAtMs) > 0
    ? Math.floor(Number(obj.updatedAtMs))
    : createdAtMs;

  return {
    id,
    english,
    arabic,
    phonetic,
    partOfSpeech,
    cefrLevel,
    category,
    exampleEn,
    exampleAr,
    createdAtMs,
    updatedAtMs,
  };
}

export function customWordToDictionaryEntry(word: CustomDictionaryWord): DictionaryEntry {
  const meta = getDictionaryCategoryMeta(word.category);
  const mappedCefr =
    word.cefrLevel === 'A1' || word.cefrLevel === 'A2' || word.cefrLevel === 'B1'
      ? word.cefrLevel
      : 'B2';
  return {
    id: word.id,
    english: word.english,
    arabic: word.arabic,
    phonetic: word.phonetic,
    partOfSpeech: word.partOfSpeech,
    cefrLevel: mappedCefr,
    levelLabel: word.cefrLevel,
    category: word.category,
    topic: meta.labelEn,
    exampleEn: word.exampleEn,
    exampleAr: word.exampleAr,
    transliteration: '',
    isCustom: true,
  };
}

/**
 * Prepends user custom words in front of the base dictionary, deduplicating
 * by lowercase English term so a user's custom definition takes priority.
 */
export function mergeCustomDictionaryEntries(
  baseEntries: DictionaryEntry[],
  customWords: CustomDictionaryWord[],
): DictionaryEntry[] {
  if (!customWords || customWords.length === 0) return baseEntries;
  const sortedCustom = [...customWords].sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  const customEntries = sortedCustom.map(customWordToDictionaryEntry);
  const customKeys = new Set(customEntries.map((e) => normalizeCustomDictKey(e.english)));
  const filteredBase = baseEntries.filter(
    (entry) => !customKeys.has(normalizeCustomDictKey(entry.english)),
  );
  return [...customEntries, ...filteredBase];
}
