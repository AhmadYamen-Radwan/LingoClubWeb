import { useCallback, useEffect, useMemo, useState } from 'react';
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
  updateDoc,
} from 'firebase/firestore';
import { auth, db } from '../firebase';
import type { UnknownWordEntry, UnknownWordStatus } from '../types/tutor';
import {
  MAX_UNKNOWN_WORD_CONTEXT,
  normalizeUnknownWordKey,
  sanitizeUnknownWordEntry,
} from '../utils/classroomPlaylist';

const STORAGE_PREFIX = 'lingoclub_v1_unknown_words_';
const EVENT_NAME = 'lingoclub:unknown-words-updated';
const MAX_UNKNOWN_WORDS_LIMIT = 600;

function storageKey(uid?: string): string {
  const clean = String(uid || auth.currentUser?.uid || 'local').trim() || 'local';
  return `${STORAGE_PREFIX}${clean}`;
}

function emitLocalUpdate(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(EVENT_NAME));
  }
}

export function loadUnknownWordsLocal(uid?: string): UnknownWordEntry[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(storageKey(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown[];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((entry) => sanitizeUnknownWordEntry(entry))
      .filter((e): e is UnknownWordEntry => Boolean(e))
      .sort((a, b) => b.savedAtMs - a.savedAtMs);
  } catch {
    return [];
  }
}

function writeUnknownWordsLocal(entries: UnknownWordEntry[], uid?: string): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(
      storageKey(uid),
      JSON.stringify(entries.slice(0, MAX_UNKNOWN_WORDS_LIMIT)),
    );
  } catch {
    // Ignore storage quota issues
  }
}

function tsToMs(value: unknown, fallback = 0): number {
  if (value instanceof Timestamp) return value.toMillis();
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  return fallback;
}

// Shared reference-counted Firestore listener store so rendering many
// <TranslatableText /> instances only opens a single bounded onSnapshot per user.
interface SharedStoreEntry {
  uid: string;
  words: UnknownWordEntry[];
  remoteLoaded: boolean;
  remoteIds: Set<string>;
  listeners: Set<(words: UnknownWordEntry[]) => void>;
  unsubscribe: () => void;
  onLocalHandler: () => void;
}

const sharedStores = new Map<string, SharedStoreEntry>();

function notifyStore(store: SharedStoreEntry): void {
  for (const listener of store.listeners) {
    listener(store.words);
  }
}

function getOrCreateStore(uid: string): SharedStoreEntry {
  const key = uid || '__local__';
  const existing = sharedStores.get(key);
  if (existing) return existing;

  const store: SharedStoreEntry = {
    uid,
    words: loadUnknownWordsLocal(uid),
    remoteLoaded: false,
    remoteIds: new Set<string>(),
    listeners: new Set(),
    unsubscribe: () => {},
    onLocalHandler: () => {
      store.words = loadUnknownWordsLocal(uid);
      notifyStore(store);
    },
  };

  if (typeof window !== 'undefined') {
    window.addEventListener(EVENT_NAME, store.onLocalHandler);
  }

  if (uid && auth.currentUser?.uid === uid) {
    try {
      const boundedQuery = query(
        collection(db, 'users', uid, 'unknown_words'),
        limit(MAX_UNKNOWN_WORDS_LIMIT),
      );
      store.unsubscribe = onSnapshot(
        boundedQuery,
        (snap) => {
          const nextRemoteIds = new Set<string>();
          const remote = snap.docs
            .map((d) => {
              nextRemoteIds.add(d.id);
              const data = d.data() as Record<string, unknown>;
              return sanitizeUnknownWordEntry({
                ...data,
                id: d.id,
                savedAtMs: Number(data.savedAtMs) || tsToMs(data.createdAt, Date.now()),
                updatedAtMs: Number(data.updatedAtMs) || tsToMs(data.updatedAt, Date.now()),
              });
            })
            .filter((e): e is UnknownWordEntry => Boolean(e))
            .sort((a, b) => b.savedAtMs - a.savedAtMs);
          store.remoteLoaded = true;
          store.remoteIds = nextRemoteIds;
          store.words = remote;
          writeUnknownWordsLocal(remote, uid);
          notifyStore(store);
        },
        () => {
          // Silently fall back to local cache on listener error
        },
      );
    } catch {
      // Ignore initialization errors when offline
    }
  }

  sharedStores.set(key, store);
  return store;
}

function subscribeUnknownWords(
  uid: string,
  listener: (words: UnknownWordEntry[]) => void,
): () => void {
  const key = uid || '__local__';
  const store = getOrCreateStore(uid);
  store.listeners.add(listener);
  listener(store.words);

  return () => {
    store.listeners.delete(listener);
    if (store.listeners.size === 0) {
      if (typeof window !== 'undefined') {
        window.removeEventListener(EVENT_NAME, store.onLocalHandler);
      }
      store.unsubscribe();
      sharedStores.delete(key);
    }
  };
}

export async function saveUnknownWord(
  input: {
    word: string;
    arabic: string;
    phonetic?: string;
    partOfSpeech?: string;
    levelLabel?: string;
    topic?: string;
    contextSnippet?: string;
    sourceSessionTitle?: string;
  },
  uidOverride?: string,
): Promise<UnknownWordEntry | null> {
  const word = String(input.word || '').trim().slice(0, 80);
  const arabic = String(input.arabic || '').trim().slice(0, 160);
  const id = normalizeUnknownWordKey(word);
  if (!id || !word || !arabic) return null;

  const now = Date.now();
  const uid = uidOverride || auth.currentUser?.uid || '';
  const local = loadUnknownWordsLocal(uid);
  const existing = local.find((e) => e.id === id);

  const entry: UnknownWordEntry = {
    id,
    word,
    arabic,
    phonetic: String(input.phonetic || existing?.phonetic || '').trim().slice(0, 80),
    partOfSpeech: String(input.partOfSpeech || existing?.partOfSpeech || '').trim().slice(0, 40),
    levelLabel: String(input.levelLabel || existing?.levelLabel || '').trim().slice(0, 12),
    topic: String(input.topic || existing?.topic || '').trim().slice(0, 60),
    contextSnippet: String(input.contextSnippet || existing?.contextSnippet || '')
      .trim()
      .slice(0, MAX_UNKNOWN_WORD_CONTEXT),
    sourceSessionTitle: String(input.sourceSessionTitle || existing?.sourceSessionTitle || '')
      .trim()
      .slice(0, 80),
    status: existing?.status || 'UNKNOWN',
    savedAtMs: existing?.savedAtMs || now,
    updatedAtMs: now,
  };

  const nextLocal = [entry, ...local.filter((e) => e.id !== id)].sort(
    (a, b) => b.savedAtMs - a.savedAtMs,
  );
  writeUnknownWordsLocal(nextLocal, uid);
  emitLocalUpdate();

  if (uid && auth.currentUser?.uid === uid) {
    try {
      const ref = doc(db, 'users', uid, 'unknown_words', id);
      const store = sharedStores.get(uid);
      const existsRemote = store?.remoteLoaded ? store.remoteIds.has(id) : Boolean(existing);
      const updatePayload = {
        arabic: entry.arabic,
        phonetic: entry.phonetic || '',
        partOfSpeech: entry.partOfSpeech || '',
        levelLabel: entry.levelLabel || '',
        topic: entry.topic || '',
        contextSnippet: entry.contextSnippet || '',
        sourceSessionTitle: entry.sourceSessionTitle || '',
        status: entry.status,
        updatedAtMs: entry.updatedAtMs,
        updatedAt: serverTimestamp(),
      };
      const createPayload = {
        id: entry.id,
        word: entry.word,
        ...updatePayload,
        savedAtMs: entry.savedAtMs,
        createdAt: serverTimestamp(),
      };

      if (existsRemote) {
        try {
          await updateDoc(ref, updatePayload);
        } catch {
          // Document may have been deleted on another device; recreate cleanly
          await setDoc(ref, createPayload);
        }
      } else {
        await setDoc(ref, createPayload);
      }
      store?.remoteIds.add(id);
    } catch {
      // Offline / rule fallback keeps local copy immediately usable
    }
  }

  return entry;
}

export async function updateUnknownWordStatus(
  wordOrId: string,
  status: UnknownWordStatus,
  uidOverride?: string,
): Promise<void> {
  const id = normalizeUnknownWordKey(wordOrId);
  if (!id) return;
  const uid = uidOverride || auth.currentUser?.uid || '';
  const now = Date.now();
  const nextLocal = loadUnknownWordsLocal(uid).map((e) =>
    e.id === id ? { ...e, status, updatedAtMs: now } : e,
  );
  writeUnknownWordsLocal(nextLocal, uid);
  emitLocalUpdate();

  if (uid && auth.currentUser?.uid === uid) {
    try {
      await updateDoc(doc(db, 'users', uid, 'unknown_words', id), {
        status,
        updatedAtMs: now,
        updatedAt: serverTimestamp(),
      });
    } catch {
      // Keep local update
    }
  }
}

export async function removeUnknownWord(wordOrId: string, uidOverride?: string): Promise<void> {
  const id = normalizeUnknownWordKey(wordOrId);
  if (!id) return;
  const uid = uidOverride || auth.currentUser?.uid || '';
  const nextLocal = loadUnknownWordsLocal(uid).filter((e) => e.id !== id);
  writeUnknownWordsLocal(nextLocal, uid);
  sharedStores.get(uid)?.remoteIds.delete(id);
  emitLocalUpdate();

  if (uid && auth.currentUser?.uid === uid) {
    try {
      await deleteDoc(doc(db, 'users', uid, 'unknown_words', id));
    } catch {
      // Keep local removal
    }
  }
}

export function useUnknownWords(explicitUid?: string) {
  const uid = explicitUid ?? auth.currentUser?.uid ?? '';
  const [words, setWords] = useState<UnknownWordEntry[]>(() => {
    const existing = sharedStores.get(uid || '__local__');
    return existing ? existing.words : loadUnknownWordsLocal(uid);
  });

  useEffect(() => {
    return subscribeUnknownWords(uid, setWords);
  }, [uid]);

  const savedKeys = useMemo(() => new Set(words.map((w) => w.id)), [words]);

  const hasWord = useCallback(
    (word: string) => savedKeys.has(normalizeUnknownWordKey(word)),
    [savedKeys],
  );

  const toggleWord = useCallback(
    async (input: Parameters<typeof saveUnknownWord>[0]) => {
      const id = normalizeUnknownWordKey(input.word);
      if (savedKeys.has(id)) {
        await removeUnknownWord(id, uid);
        return false;
      }
      await saveUnknownWord(input, uid);
      return true;
    },
    [savedKeys, uid],
  );

  const setStatus = useCallback(
    async (id: string, status: UnknownWordStatus) => {
      await updateUnknownWordStatus(id, status, uid);
    },
    [uid],
  );

  const remove = useCallback(
    async (id: string) => {
      await removeUnknownWord(id, uid);
    },
    [uid],
  );

  return { words, savedKeys, hasWord, toggleWord, setStatus, remove };
}
