import { useCallback, useEffect, useState } from 'react';
import { hasConfiguredFirestoreDatabase, testConnection } from '../firebase';
import { idbStorage } from '../services/idbStorage';

export interface CloudMetadataState {
  hasPendingWrites: boolean;
  fromCache: boolean;
  lastSyncedAtMs: number | null;
}

export interface StorageDiagnosticsState {
  indexedDbReady: boolean;
  persistedKeys: number;
  pendingMutations: number;
  serviceWorkerReady: boolean;
  cacheStoragePopulated: boolean;
}

export function useCloudConnectionState() {
  const [browserOnline, setBrowserOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean' ? navigator.onLine : true
  );
  const [firestoreConnected, setFirestoreConnected] = useState<boolean>(() =>
    hasConfiguredFirestoreDatabase &&
    (typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean' ? navigator.onLine : true)
  );
  const [cloudMetadata, setCloudMetadata] = useState<CloudMetadataState>({
    hasPendingWrites: false,
    fromCache: false,
    lastSyncedAtMs: null,
  });
  const [activeSyncOps, setActiveSyncOps] = useState<number>(0);
  const [storageDiagnostics, setStorageDiagnostics] = useState<StorageDiagnosticsState>({
    indexedDbReady: false,
    persistedKeys: 0,
    pendingMutations: 0,
    serviceWorkerReady: false,
    cacheStoragePopulated: false,
  });
  const [pendingSyncCount, setPendingSyncCount] = useState<number>(0);

  const reportCloudMetadata = useCallback(
    (meta: { hasPendingWrites: boolean; fromCache: boolean }) => {
      setFirestoreConnected(true);
      setCloudMetadata((prev) => {
        const nextPending = Boolean(meta.hasPendingWrites);
        const nextFromCache = Boolean(meta.fromCache);
        const synced = !nextPending && !nextFromCache;
        const now = Date.now();
        if (
          prev.hasPendingWrites === nextPending &&
          prev.fromCache === nextFromCache &&
          (!synced || (prev.lastSyncedAtMs !== null && now - prev.lastSyncedAtMs < 5000))
        ) {
          return prev;
        }
        return {
          hasPendingWrites: nextPending,
          fromCache: nextFromCache,
          lastSyncedAtMs: synced ? now : prev.lastSyncedAtMs,
        };
      });
    },
    []
  );

  const recheckCloudConnection = useCallback(async (silent = false) => {
    const online =
      typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean'
        ? navigator.onLine
        : true;
    setBrowserOnline(online);
    if (!online) {
      setFirestoreConnected(false);
      return false;
    }
    if (!silent) {
      setActiveSyncOps((c) => c + 1);
    }
    try {
      const ok = await testConnection();
      setFirestoreConnected(ok);
      if (ok) {
        setCloudMetadata((prev) => ({
          ...prev,
          lastSyncedAtMs: Date.now(),
        }));
      }
      return ok;
    } finally {
      if (!silent) {
        setActiveSyncOps((c) => Math.max(0, c - 1));
      }
    }
  }, []);

  const trackCloudSync = useCallback(async <T,>(task: () => Promise<T>): Promise<T> => {
    setActiveSyncOps((c) => c + 1);
    try {
      const result = await task();
      setFirestoreConnected(true);
      setCloudMetadata((prev) => ({
        ...prev,
        lastSyncedAtMs: Date.now(),
      }));
      return result;
    } catch (err) {
      if (
        err instanceof Error &&
        /offline|unavailable|network|failed to get document/i.test(err.message)
      ) {
        setFirestoreConnected(false);
      }
      throw err;
    } finally {
      setActiveSyncOps((c) => Math.max(0, c - 1));
    }
  }, []);

  const refreshStorageDiagnostics = useCallback(async () => {
    const diag = await idbStorage.getDiagnostics();
    setStorageDiagnostics(diag);
    setPendingSyncCount(diag.pendingMutations);
    return diag;
  }, []);

  // Real-time browser online/offline & Firestore reachability monitor
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleOnline = () => {
      setBrowserOnline(true);
      void recheckCloudConnection(true);
    };
    const handleOffline = () => {
      setBrowserOnline(false);
      setFirestoreConnected(false);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    void recheckCloudConnection(true);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [recheckCloudConnection]);

  return {
    browserOnline,
    setBrowserOnline,
    firestoreConnected,
    setFirestoreConnected,
    cloudMetadata,
    activeSyncOps,
    storageDiagnostics,
    setStorageDiagnostics,
    pendingSyncCount,
    setPendingSyncCount,
    reportCloudMetadata,
    recheckCloudConnection,
    trackCloudSync,
    refreshStorageDiagnostics,
  };
}
