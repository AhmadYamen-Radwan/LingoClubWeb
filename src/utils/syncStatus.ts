export type ConnectivityStatus = 'SYNCING' | 'ONLINE' | 'OFFLINE';

export type SyncRoomKind = 'NONE' | 'QUIZ' | 'ARCADE' | 'SPEAKING';

export type SyncRoomMode = 'NONE' | 'LOCAL' | 'CLOUD';

export type SyncStatusReason =
  | 'BROWSER_OFFLINE'
  | 'ACTIVE_WRITE'
  | 'PENDING_WRITES'
  | 'LOCAL_ROOM_ONLY'
  | 'LOCAL_BRIDGED_CLOUD'
  | 'CLOUD_ROOM_LIVE'
  | 'CLOUD_DISCONNECTED'
  | 'AUTH_INITIALIZING'
  | 'ACCOUNT_OFFLINE'
  | 'CLOUD_READY';

export interface CloudSyncInput {
  browserOnline: boolean;
  authReady: boolean;
  isOfflineMode: boolean;
  firestoreConnected: boolean;
  hasPendingWrites: boolean;
  fromCache: boolean;
  activeSyncOps: number;
  roomKind: SyncRoomKind;
  roomMode: SyncRoomMode;
  roomCode: string | null;
  bridgedCloudPin?: string | null;
  isHost?: boolean;
  lastSyncedAtMs?: number | null;
}

export interface CloudSyncSnapshot {
  status: ConnectivityStatus;
  reason: SyncStatusReason;
  roomKind: SyncRoomKind;
  roomMode: SyncRoomMode;
  roomCode: string | null;
  bridgedCloudPin: string | null;
  isHost: boolean;
  browserOnline: boolean;
  firestoreConnected: boolean;
  isOfflineMode: boolean;
  hasPendingWrites: boolean;
  fromCache: boolean;
  activeSyncOps: number;
  lastSyncedAtMs: number | null;
}

export function resolveRoomCloudSyncStatus(input: CloudSyncInput): CloudSyncSnapshot {
  const {
    browserOnline,
    authReady,
    isOfflineMode,
    firestoreConnected,
    hasPendingWrites,
    fromCache,
    activeSyncOps,
    roomKind,
    roomMode,
    roomCode,
    bridgedCloudPin = null,
    isHost = false,
    lastSyncedAtMs = null,
  } = input;

  const base: Omit<CloudSyncSnapshot, 'status' | 'reason'> = {
    roomKind,
    roomMode,
    roomCode: roomCode || null,
    bridgedCloudPin: bridgedCloudPin || null,
    isHost: Boolean(isHost),
    browserOnline: Boolean(browserOnline),
    firestoreConnected: Boolean(firestoreConnected),
    isOfflineMode: Boolean(isOfflineMode),
    hasPendingWrites: Boolean(hasPendingWrites),
    fromCache: Boolean(fromCache),
    activeSyncOps: Math.max(0, Number(activeSyncOps || 0)),
    lastSyncedAtMs: lastSyncedAtMs ?? null,
  };

  if (!browserOnline) {
    return {
      ...base,
      status: 'OFFLINE',
      reason: 'BROWSER_OFFLINE',
    };
  }

  if (base.activeSyncOps > 0) {
    return {
      ...base,
      status: 'SYNCING',
      reason: 'ACTIVE_WRITE',
    };
  }

  if (roomMode === 'CLOUD') {
    if (!firestoreConnected) {
      return {
        ...base,
        status: 'OFFLINE',
        reason: 'CLOUD_DISCONNECTED',
      };
    }
    if (hasPendingWrites || fromCache) {
      return {
        ...base,
        status: 'SYNCING',
        reason: 'PENDING_WRITES',
      };
    }
    return {
      ...base,
      status: 'ONLINE',
      reason: 'CLOUD_ROOM_LIVE',
    };
  }

  if (roomMode === 'LOCAL') {
    if (base.bridgedCloudPin) {
      if (isOfflineMode || !firestoreConnected) {
        return {
          ...base,
          status: 'OFFLINE',
          reason: isOfflineMode ? 'ACCOUNT_OFFLINE' : 'CLOUD_DISCONNECTED',
        };
      }
      if (hasPendingWrites) {
        return {
          ...base,
          status: 'SYNCING',
          reason: 'PENDING_WRITES',
        };
      }
      return {
        ...base,
        status: 'ONLINE',
        reason: 'LOCAL_BRIDGED_CLOUD',
      };
    }

    return {
      ...base,
      status: 'OFFLINE',
      reason: 'LOCAL_ROOM_ONLY',
    };
  }

  if (!authReady) {
    return {
      ...base,
      status: 'SYNCING',
      reason: 'AUTH_INITIALIZING',
    };
  }

  if (isOfflineMode) {
    return {
      ...base,
      status: 'OFFLINE',
      reason: 'ACCOUNT_OFFLINE',
    };
  }

  if (!firestoreConnected) {
    return {
      ...base,
      status: 'OFFLINE',
      reason: 'CLOUD_DISCONNECTED',
    };
  }

  if (hasPendingWrites) {
    return {
      ...base,
      status: 'SYNCING',
      reason: 'PENDING_WRITES',
    };
  }

  return {
    ...base,
    status: 'ONLINE',
    reason: 'CLOUD_READY',
  };
}
