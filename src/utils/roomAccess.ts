import { ActiveRoomBookmark } from '../types';

export const GUEST_ACTOR_ID_REGEX = /^guest_[a-zA-Z0-9_-]{8,64}$/;

export const CLOUD_JOIN_OFFLINE_ERROR =
  'Internet connection required to join Cloud rooms. Connect to Wi-Fi or mobile data and try again.';

export function isGuestActorId(uid?: string | null): boolean {
  if (!uid || typeof uid !== 'string') return false;
  return GUEST_ACTOR_ID_REGEX.test(uid.trim());
}

export function generateGuestActorId(): string {
  const rawUuid =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/[^a-zA-Z0-9_-]/g, '')
      : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
  const normalized = rawUuid.slice(0, 48).padEnd(10, '0');
  return `guest_${normalized}`;
}

export function ensureGuestProfileUserId(userId?: string | null): string {
  const clean = typeof userId === 'string' ? userId.trim() : '';
  if (isGuestActorId(clean)) {
    return clean;
  }
  return generateGuestActorId();
}

export function resolveEffectiveUid(params: {
  authUid?: string | null;
  isOfflineMode: boolean;
  profileUserId?: string | null;
}): string {
  if (params.authUid && !params.isOfflineMode) {
    return params.authUid;
  }
  return ensureGuestProfileUserId(params.profileUserId);
}

export function normalizeRoomCode(code?: string | null): string {
  return String(code || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

export function markRoomClosed(closedCodes: Set<string>, roomCode?: string | null): void {
  const clean = normalizeRoomCode(roomCode);
  if (clean) {
    closedCodes.add(clean);
  }
}

export function clearRoomClosed(closedCodes: Set<string>, roomCode?: string | null): void {
  const clean = normalizeRoomCode(roomCode);
  if (clean) {
    closedCodes.delete(clean);
  }
}

export function shouldAcceptRoomSnapshot(params: {
  roomCode?: string | null;
  closedCodes: ReadonlySet<string>;
}): boolean {
  const clean = normalizeRoomCode(params.roomCode);
  if (!clean) return false;
  return !params.closedCodes.has(clean);
}

export function shouldRestoreBookmarkedRoom(params: {
  bookmark: ActiveRoomBookmark | null | undefined;
  isOfflineMode: boolean;
  hasAuthUser: boolean;
  browserOnline: boolean;
  currentRoomCode?: string | null;
  closedCodes?: ReadonlySet<string>;
}): boolean {
  const {
    bookmark,
    isOfflineMode,
    hasAuthUser,
    browserOnline,
    currentRoomCode,
    closedCodes,
  } = params;
  if (!bookmark) return false;
  const cleanCode = normalizeRoomCode(bookmark.roomCode);
  if (!cleanCode) return false;
  if (closedCodes?.has(cleanCode)) return false;
  if (normalizeRoomCode(currentRoomCode) === cleanCode) return false;

  if (bookmark.mode === 'LOCAL') {
    return true;
  }

  // CLOUD bookmarks require an active internet connection
  if (!browserOnline) {
    return false;
  }

  // Host Cloud rooms belong strictly to signed-in Google accounts;
  // joined player Cloud rooms can be restored by online non-auth guests too.
  if (bookmark.isHost) {
    return Boolean(hasAuthUser && !isOfflineMode);
  }

  return true;
}

export async function assertCloudJoinOnline(params: {
  browserOnline: boolean;
  testServerReachable: () => Promise<boolean>;
}): Promise<void> {
  const navOnline =
    typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean'
      ? navigator.onLine
      : true;
  if (!params.browserOnline || !navOnline) {
    throw new Error(CLOUD_JOIN_OFFLINE_ERROR);
  }
  const reachable = await params.testServerReachable();
  if (!reachable) {
    throw new Error(CLOUD_JOIN_OFFLINE_ERROR);
  }
}
