import { useCallback, useEffect, useState } from 'react';
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { auth, db } from '../firebase';
import {
  type CustomDictionaryDraft,
  type CustomDictionaryWord,
  MAX_CUSTOM_DICT_WORDS,
  makeCustomDictDocId,
  sanitizeCustomDictEntry,
} from '../utils/customDictionary';

const STORAGE_PREFIX = 'lingoclub_v1_custom_dict_';
const EVENT_NAME = 'lingoclub:custom-dict-updated';

function storageKey(uid?: string): string {
  const clean = String(uid || auth.currentUser?.uid || 'local').trim() || 'local';
  return `${STORAGE_PREFIX}${clean}`;
}

function emitLocalUpdate(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(EVENT_NAME));
  }
}

export function loadCustomDictionaryLocal(uid?: string): CustomDictionaryWord[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(storageKey(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((entry) => sanitizeCustomDictEntry(entry))
      .filter((e): e is CustomDictionaryWord => Boolean(e))
      .sort((a, b) => b.updatedAtMs - a.updatedAtMs)
      .slice(0, MAX_CUSTOM_DICT_WORDS);
  } catch {
    return [];
  }
}

function writeCustomDictionaryLocal(words: CustomDictionaryWord[], uid?: string): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(
      storageKey(uid),
      JSON.stringify(words.slice(0, MAX_CUSTOM_DICT_WORDS)),
    );
  } catch {
    // ignore quota / private browsing errors
  }
}

function tsToMs(value: unknown, fallback = 0): number {
  if (value instanceof Timestamp) return value.toMillis();
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  return fallback;
}

interface SharedCustomDictStore {
  uid: string;
  words: CustomDictionaryWord[];
  listeners: Set<(words: CustomDictionaryWord[]) => void>;
  unsubscribe: () => void;
  onLocalHandler: () => void;
}

const stores = new Map<string, SharedCustomDictStore>();

function notify(store: SharedCustomDictStore): void {
  for (const listener of store.listeners) {
    listener(store.words);
  }
}

function getOrCreateStore(uid: string): SharedCustomDictStore {
  const key = uid || '__local__';
  const existing = stores.get(key);
  if (existing) return existing;

  const store: SharedCustomDictStore = {
    uid,
    words: loadCustomDictionaryLocal(uid),
    listeners: new Set(),
    unsubscribe: () => {},
    onLocalHandler: () => {
      store.words = loadCustomDictionaryLocal(uid);
      notify(store);
    },
  };

  if (typeof window !== 'undefined') {
    window.addEventListener(EVENT_NAME, store.onLocalHandler);
  }

  if (uid && auth.currentUser?.uid === uid) {
    try {
      const q = query(
        collection(db, 'users', uid, 'custom_dictionary'),
        limit(MAX_CUSTOM_DICT_WORDS),
      );
      store.unsubscribe = onSnapshot(
        q,
        (snap) => {
          const remote: CustomDictionaryWord[] = [];
          for (const d of snap.docs) {
            const data = d.data();
            const entry = sanitizeCustomDictEntry({
              id: d.id,
              english: data.english,
              arabic: data.arabic,
              phonetic: data.phonetic || '',
              partOfSpeech: data.partOfSpeech || '',
              cefrLevel: data.cefrLevel || 'B1',
              category: data.category || 'daily-life',
              exampleEn: data.exampleEn || '',
              exampleAr: data.exampleAr || '',
              createdAtMs: Number(data.createdAtMs) || tsToMs(data.createdAt, Date.now()),
              updatedAtMs: Number(data.updatedAtMs) || tsToMs(data.updatedAt, Date.now()),
            });
            if (entry) remote.push(entry);
          }
          // Merge remote with any unsynced local entries by ID (latest updatedAtMs wins)
          const local = loadCustomDictionaryLocal(uid);
          const merged = new Map<string, CustomDictionaryWord>();
          for (const w of local) merged.set(w.id, w);
          for (const w of remote) {
            const prev = merged.get(w.id);
            if (!prev || w.updatedAtMs >= prev.updatedAtMs) {
              merged.set(w.id, w);
            }
          }
          const sorted = Array.from(merged.values())
            .sort((a, b) => b.updatedAtMs - a.updatedAtMs)
            .slice(0, MAX_CUSTOM_DICT_WORDS);
          store.words = sorted;
          writeCustomDictionaryLocal(sorted, uid);
          notify(store);
        },
        () => {
          // Offline / rules fallback keeps local storage intact
        },
      );
    } catch {
      // Ignore if Firestore unavailable
    }
  }

  stores.set(key, store);
  return store;
}

export async function saveCustomDictionaryWord(
  draft: CustomDictionaryDraft,
  uid?: string,
): Promise<CustomDictionaryWord | null> {
  const effectiveUid = String(uid || auth.currentUser?.uid || '').trim();
  const now = Date.now();
  const existing = loadCustomDictionaryLocal(effectiveUid);
  const id = draft.id && /^[a-zA-Z0-9_-]{3,80}$/.test(draft.id)
    ? draft.id
    : makeCustomDictDocId(draft.english);
  const prev = existing.find((w) => w.id === id);

  const sanitized = sanitizeCustomDictEntry({
    id,
    english: draft.english,
    arabic: draft.arabic,
    phonetic: draft.phonetic || '',
    partOfSpeech: draft.partOfSpeech || '',
    cefrLevel: draft.cefrLevel || 'B1',
    category: draft.category || 'daily-life',
    exampleEn: draft.exampleEn || '',
    exampleAr: draft.exampleAr || '',
    createdAtMs: prev ? prev.createdAtMs : now,
    updatedAtMs: now,
  });
  if (!sanitized) return null;

  const next = [sanitized, ...existing.filter((w) => w.id !== sanitized.id)]
    .sort((a, b) => b.updatedAtMs - a.updatedAtMs)
    .slice(0, MAX_CUSTOM_DICT_WORDS);
  writeCustomDictionaryLocal(next, effectiveUid);
  emitLocalUpdate();

  if (effectiveUid && auth.currentUser?.uid === effectiveUid) {
    try {
      const ref = doc(db, 'users', effectiveUid, 'custom_dictionary', sanitized.id);
      if (prev) {
        await setDoc(
          ref,
          {
            english: sanitized.english,
            arabic: sanitized.arabic,
            phonetic: sanitized.phonetic,
            partOfSpeech: sanitized.partOfSpeech,
            cefrLevel: sanitized.cefrLevel,
            category: sanitized.category,
            exampleEn: sanitized.exampleEn,
            exampleAr: sanitized.exampleAr,
            createdAtMs: sanitized.createdAtMs,
            updatedAtMs: sanitized.updatedAtMs,
            updatedAt: serverTimestamp(),
          },
          { merge: true },
        );
      } else {
        await setDoc(ref, {
          english: sanitized.english,
          arabic: sanitized.arabic,
          phonetic: sanitized.phonetic,
          partOfSpeech: sanitized.partOfSpeech,
          cefrLevel: sanitized.cefrLevel,
          category: sanitized.category,
          exampleEn: sanitized.exampleEn,
          exampleAr: sanitized.exampleAr,
          createdAtMs: sanitized.createdAtMs,
          updatedAtMs: sanitized.updatedAtMs,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch {
      // Saved locally; Firestore sync retries when online/authenticated
    }
  }

  return sanitized;
}

export async function deleteCustomDictionaryWord(
  wordId: string,
  uid?: string,
): Promise<void> {
  const effectiveUid = String(uid || auth.currentUser?.uid || '').trim();
  const existing = loadCustomDictionaryLocal(effectiveUid);
  const next = existing.filter((w) => w.id !== wordId);
  writeCustomDictionaryLocal(next, effectiveUid);
  emitLocalUpdate();

  if (effectiveUid && auth.currentUser?.uid === effectiveUid) {
    try {
      await deleteDoc(doc(db, 'users', effectiveUid, 'custom_dictionary', wordId));
    } catch {
      // Removed locally; ignore offline delete failure
    }
  }
}

export function useCustomDictionaryWords(uid?: string) {
  const effectiveUid = String(uid || auth.currentUser?.uid || '').trim();
  const [words, setWords] = useState<CustomDictionaryWord[]>(() =>
    loadCustomDictionaryLocal(effectiveUid),
  );

  useEffect(() => {
    const store = getOrCreateStore(effectiveUid);
    setWords(store.words);
    store.listeners.add(setWords);
    return () => {
      store.listeners.delete(setWords);
      if (store.listeners.size === 0) {
        store.unsubscribe();
        if (typeof window !== 'undefined') {
          window.removeEventListener(EVENT_NAME, store.onLocalHandler);
        }
        stores.delete(effectiveUid || '__local__');
      }
    };
  }, [effectiveUid]);

  const saveWord = useCallback(
    (draft: CustomDictionaryDraft) => saveCustomDictionaryWord(draft, effectiveUid),
    [effectiveUid],
  );

  const removeWord = useCallback(
    (wordId: string) => deleteCustomDictionaryWord(wordId, effectiveUid),
    [effectiveUid],
  );

  return { words, saveWord, removeWord };
}
