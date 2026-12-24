import { useCallback, useEffect, useRef, useState } from 'react';
import { hasConfiguredFirestoreDatabase, testConnection } from '../firebase';
import { idbStorage } from '../services/idbStorage';
import { isNetworkDisconnectError } from '../utils/roomAccess';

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

function getNavigatorOnline(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean'
    ? navigator.onLine
    : true;
}

export function useCloudConnectionState() {
  const [browserOnline, setBrowserOnline] = useState<boolean>(() => getNavigatorOnline());
  const [firestoreConnected, setFirestoreConnected] = useState<boolean>(
    () => hasConfiguredFirestoreDatabase && getNavigatorOnline()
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
  const recheckInFlightRef = useRef<Promise<boolean> | null>(null);

  const reportCloudMetadata = useCallback(
    (meta: { hasPendingWrites: boolean; fromCache: boolean }) => {
      const nextPending = Boolean(meta.hasPendingWrites);
      const nextFromCache = Boolean(meta.fromCache);
      const navOnline = getNavigatorOnline();
      if (!nextFromCache && navOnline) {
        setFirestoreConnected(true);
      } else if (!navOnline) {
        setFirestoreConnected(false);
      }
      setCloudMetadata((prev) => {
        const synced = !nextPending && !nextFromCache && navOnline;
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
    const online = getNavigatorOnline();
    setBrowserOnline(online);
    if (!online) {
      setFirestoreConnected(false);
      return false;
    }
    if (recheckInFlightRef.current) {
      return recheckInFlightRef.current;
    }
    if (!silent) {
      setActiveSyncOps((c) => c + 1);
    }
    const probe = (async () => {
      try {
        const ok = await testConnection();
        const stillOnline = getNavigatorOnline();
        const connected = ok && stillOnline;
        setBrowserOnline(stillOnline);
        setFirestoreConnected(connected);
        if (connected) {
          setCloudMetadata((prev) => ({
            ...prev,
            fromCache: false,
            lastSyncedAtMs: Date.now(),
          }));
        }
        return connected;
      } finally {
        recheckInFlightRef.current = null;
        if (!silent) {
          setActiveSyncOps((c) => Math.max(0, c - 1));
        }
      }
    })();
    recheckInFlightRef.current = probe;
    return probe;
  }, []);

  const trackCloudSync = useCallback(async <T,>(task: () => Promise<T>): Promise<T> => {
    setActiveSyncOps((c) => c + 1);
    try {
      const result = await task();
      const online = getNavigatorOnline();
      setBrowserOnline(online);
      if (online) {
        setFirestoreConnected(true);
        setCloudMetadata((prev) => ({
          ...prev,
          lastSyncedAtMs: Date.now(),
        }));
      }
      return result;
    } catch (err) {
      if (isNetworkDisconnectError(err) || !getNavigatorOnline()) {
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

  const retryAttemptRef = useRef<number>(0);

  // Real-time browser online/offline, foreground resume & exponential backoff monitor
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleOnline = () => {
      retryAttemptRef.current = 0;
      setBrowserOnline(true);
      void recheckCloudConnection(true);
    };
    const handleOffline = () => {
      retryAttemptRef.current = 0;
      setBrowserOnline(false);
      setFirestoreConnected(false);
    };
    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        const online = getNavigatorOnline();
        setBrowserOnline(online);
        if (online) {
          void recheckCloudConnection(true);
        }
      }
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }
    void recheckCloudConnection(true);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
    };
  }, [recheckCloudConnection]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!hasConfiguredFirestoreDatabase || !browserOnline || firestoreConnected) {
      retryAttemptRef.current = 0;
      return;
    }
    const delayMs = Math.min(30_000, 5_000 * Math.pow(2, retryAttemptRef.current));
    const timer = window.setTimeout(() => {
      retryAttemptRef.current = Math.min(retryAttemptRef.current + 1, 3);
      void recheckCloudConnection(true);
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [browserOnline, firestoreConnected, recheckCloudConnection]);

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
