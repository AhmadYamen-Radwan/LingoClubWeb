import {
  PendingSyncMutation,
  enqueueCoalescedMutation,
} from '../utils/offlineSyncQueue';

const IDB_NAME = 'lingoclub_idb_v1';
const IDB_VERSION = 1;
const STORE_KV = 'kv_state';
const STORE_PENDING_SYNC = 'pending_sync';
const FALLBACK_PENDING_LS_KEY = 'lingoclub_v1_pending_sync_fallback';

interface KvRecord<T = unknown> {
  key: string;
  value: T;
  updatedAtMs: number;
}

let dbPromise: Promise<IDBDatabase | null> | null = null;
const memoryFallbackKv = new Map<string, unknown>();

export function isIndexedDbSupported(): boolean {
  try {
    return typeof indexedDB !== 'undefined' && indexedDB !== null;
  } catch {
    return false;
  }
}

function openDatabase(): Promise<IDBDatabase | null> {
  if (!isIndexedDbSupported()) return Promise.resolve(null);
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const request = indexedDB.open(IDB_NAME, IDB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_KV)) {
          db.createObjectStore(STORE_KV, { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains(STORE_PENDING_SYNC)) {
          const syncStore = db.createObjectStore(STORE_PENDING_SYNC, { keyPath: 'id' });
          syncStore.createIndex('by_createdAt', 'createdAtMs', { unique: false });
        }
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
        resolve(db);
      };
      request.onerror = () => {
        dbPromise = null;
        resolve(null);
      };
      request.onblocked = () => {
        resolve(null);
      };
    } catch {
      dbPromise = null;
      resolve(null);
    }
  });

  return dbPromise;
}

function readFallbackQueue(): PendingSyncMutation[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(FALLBACK_PENDING_LS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PendingSyncMutation[]) : [];
  } catch {
    return [];
  }
}

function writeFallbackQueue(items: PendingSyncMutation[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(FALLBACK_PENDING_LS_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage errors
  }
}

export const idbStorage = {
  async init(): Promise<boolean> {
    const db = await openDatabase();
    return Boolean(db);
  },

  async getState<T>(key: string): Promise<T | null> {
    const db = await openDatabase();
    if (!db) {
      return (memoryFallbackKv.get(key) as T | undefined) ?? null;
    }

    return new Promise<T | null>((resolve) => {
      try {
        const tx = db.transaction(STORE_KV, 'readonly');
        const store = tx.objectStore(STORE_KV);
        const req = store.get(key);
        req.onsuccess = () => {
          const rec = req.result as KvRecord<T> | undefined;
          resolve(rec ? rec.value : null);
        };
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  },

  async setState<T>(key: string, value: T): Promise<void> {
    memoryFallbackKv.set(key, value);
    const db = await openDatabase();
    if (!db) return;

    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_KV, 'readwrite');
        const store = tx.objectStore(STORE_KV);
        store.put({
          key,
          value,
          updatedAtMs: Date.now(),
        } satisfies KvRecord<T>);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
        tx.onabort = () => resolve();
      } catch {
        resolve();
      }
    });
  },

  async getAllStates(): Promise<Record<string, unknown>> {
    const db = await openDatabase();
    if (!db) {
      const out: Record<string, unknown> = {};
      memoryFallbackKv.forEach((val, k) => {
        out[k] = val;
      });
      return out;
    }

    return new Promise<Record<string, unknown>>((resolve) => {
      try {
        const tx = db.transaction(STORE_KV, 'readonly');
        const store = tx.objectStore(STORE_KV);
        const req = store.getAll();
        req.onsuccess = () => {
          const out: Record<string, unknown> = {};
          const rows = Array.isArray(req.result) ? (req.result as KvRecord[]) : [];
          for (const row of rows) {
            if (row && typeof row.key === 'string') {
              out[row.key] = row.value;
            }
          }
          resolve(out);
        };
        req.onerror = () => resolve({});
      } catch {
        resolve({});
      }
    });
  },

  async getPendingMutations(): Promise<PendingSyncMutation[]> {
    const db = await openDatabase();
    if (!db) {
      return readFallbackQueue();
    }

    return new Promise<PendingSyncMutation[]>((resolve) => {
      try {
        const tx = db.transaction(STORE_PENDING_SYNC, 'readonly');
        const store = tx.objectStore(STORE_PENDING_SYNC);
        const req = store.getAll();
        req.onsuccess = () => {
          const rows = Array.isArray(req.result) ? (req.result as PendingSyncMutation[]) : [];
          resolve(rows.sort((a, b) => a.createdAtMs - b.createdAtMs));
        };
        req.onerror = () => resolve(readFallbackQueue());
      } catch {
        resolve(readFallbackQueue());
      }
    });
  },

  async replacePendingMutations(items: PendingSyncMutation[]): Promise<PendingSyncMutation[]> {
    writeFallbackQueue(items);
    const db = await openDatabase();
    if (!db) return items;

    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_PENDING_SYNC, 'readwrite');
        const store = tx.objectStore(STORE_PENDING_SYNC);
        store.clear();
        for (const item of items) {
          store.put(item);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
        tx.onabort = () => resolve();
      } catch {
        resolve();
      }
    });
    return items;
  },

  async enqueuePendingMutation(mutation: PendingSyncMutation): Promise<PendingSyncMutation[]> {
    const current = await this.getPendingMutations();
    const next = enqueueCoalescedMutation(current, mutation);
    return this.replacePendingMutations(next);
  },

  async getDiagnostics(): Promise<{
    indexedDbReady: boolean;
    persistedKeys: number;
    pendingMutations: number;
    serviceWorkerReady: boolean;
    cacheStoragePopulated: boolean;
  }> {
    const db = await openDatabase();
    const allStates = await this.getAllStates();
    const pending = await this.getPendingMutations();

    let serviceWorkerReady = false;
    try {
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        serviceWorkerReady = regs.some((r) => Boolean(r.active || r.waiting || r.installing));
      }
    } catch {
      serviceWorkerReady = false;
    }

    let cacheStoragePopulated = false;
    try {
      if (typeof caches !== 'undefined') {
        const keys = await caches.keys();
        cacheStoragePopulated = keys.length > 0;
      }
    } catch {
      cacheStoragePopulated = false;
    }

    return {
      indexedDbReady: Boolean(db),
      persistedKeys: Object.keys(allStates).length,
      pendingMutations: pending.length,
      serviceWorkerReady,
      cacheStoragePopulated,
    };
  },
};
