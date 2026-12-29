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
  currentActorUid?: string | null;
  closedCodes?: ReadonlySet<string>;
}): boolean {
  const {
    bookmark,
    isOfflineMode,
    hasAuthUser,
    browserOnline,
    currentRoomCode,
    currentActorUid,
    closedCodes,
  } = params;
  if (!bookmark) return false;
  const cleanCode = normalizeRoomCode(bookmark.roomCode);
  if (!cleanCode) return false;
  if (closedCodes?.has(cleanCode)) return false;
  if (normalizeRoomCode(currentRoomCode) === cleanCode) return false;

  if (
    bookmark.mode === 'CLOUD' &&
    bookmark.ownerUid &&
    currentActorUid &&
    bookmark.ownerUid !== currentActorUid
  ) {
    return false;
  }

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

export const STALE_CLOUD_ROOM_MAX_AGE_MS = 6 * 3600 * 1000;

export function filterActiveCloudRooms<
  T extends {
    status?: string;
    updatedAtMs?: number;
    createdAtMs?: number;
  },
>(
  rooms: readonly T[],
  finishedStatuses: readonly string[] = ['FINISHED', 'PODIUM'],
  maxAgeMs: number = STALE_CLOUD_ROOM_MAX_AGE_MS,
  nowMs: number = Date.now()
): T[] {
  const finished = new Set(finishedStatuses.map((s) => String(s).toUpperCase()));
  return (rooms || []).filter((room) => {
    if (!room) return false;
    const status = String(room.status || '').toUpperCase();
    if (status && finished.has(status)) return false;
    const stamp = Math.max(Number(room.updatedAtMs || 0), Number(room.createdAtMs || 0));
    if (stamp > 0 && nowMs - stamp > maxAgeMs) {
      return false;
    }
    return true;
  });
}

export function isRoomNotFoundLikeError(err: unknown): boolean {
  if (!err) return false;
  const name =
    typeof err === 'object' && 'name' in err ? String((err as { name?: unknown }).name || '') : '';
  if (name === 'RoomNotFoundError') return true;
  if (name === 'RoomClosedError') return false;
  const msg = err instanceof Error ? err.message : String(err || '');
  return /(no (active|cloud|local|host|speaking competition) .*room found|room .*not found)/i.test(msg);
}

export function formatRoomErrorMessage(
  err: unknown,
  fallback: string = 'Could not complete room request. Please try again.',
  lang: 'en' | 'ar' = 'en'
): string {
  const isAr = lang === 'ar';
  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  const trimmed = raw.trim();
  if (!trimmed) return fallback;

  if (trimmed === 'CLOUD_SIGN_IN_REQUIRED') {
    return isAr
      ? 'سجّل الدخول بحساب Google لاستضافة غرف سحابية عبر الأجهزة.'
      : 'Sign in with Google to host Cloud rooms across devices.';
  }

  let extracted = trimmed;
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed) as { error?: unknown };
      if (typeof parsed?.error === 'string' && parsed.error.trim()) {
        extracted = parsed.error.trim();
      }
    } catch {
      // Keep raw if JSON parsing fails
    }
  }

  if (
    /permission-denied|missing or insufficient permissions|authInfo/i.test(
      `${trimmed} ${extracted}`
    )
  ) {
    return isAr
      ? 'تعذّر الوصول للغرفة أو أن هذه الغرفة السحابية أُغلقت. تحقّق من الرمز المكوّن من 6 خانات أو اطلب رمزاً جديداً من المضيف.'
      : 'Room access was denied or this Cloud room has closed. Check the 6-character PIN or ask the host for a fresh PIN.';
  }

  if (/client is offline|unavailable|network|failed to get document from server/i.test(extracted)) {
    return isAr
      ? 'يلزم اتصال بالإنترنت للانضمام للغرف السحابية. تحقّق من الشبكة ثم حاول مجدداً.'
      : CLOUD_JOIN_OFFLINE_ERROR;
  }

  return extracted || fallback;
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

export interface FocusResumeSyncState {
  inFlight: boolean;
  lastCompletedAtMs: number;
  focusLostAtMs: number;
}

export function shouldTriggerFocusResumeSync(params: {
  nowMs: number;
  isVisible: boolean;
  navOnline: boolean;
  state: FocusResumeSyncState;
  minBurstGapMs?: number;
}): { run: boolean; queueFollowUp: boolean } {
  const { nowMs, isVisible, navOnline, state, minBurstGapMs = 150 } = params;
  if (!isVisible || !navOnline) {
    return { run: false, queueFollowUp: false };
  }
  if (state.inFlight) {
    return { run: false, queueFollowUp: true };
  }
  if (state.focusLostAtMs > state.lastCompletedAtMs) {
    return { run: true, queueFollowUp: false };
  }
  if (nowMs - state.lastCompletedAtMs < minBurstGapMs) {
    return { run: false, queueFollowUp: false };
  }
  return { run: true, queueFollowUp: false };
}

export function shouldAcceptCollectionSnapshot(params: {
  fromCache: boolean;
  isEmpty: boolean;
  hasSettledServerSnapshot: boolean;
}): boolean {
  if (!params.fromCache) return true;
  if (params.isEmpty && !params.hasSettledServerSnapshot) return false;
  return true;
}

export function isNetworkDisconnectError(err: unknown): boolean {
  if (!err) return false;
  const code =
    typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code || '') : '';
  const msg = err instanceof Error ? err.message : typeof err === 'string' ? err : String(err);
  const combined = `${code} ${msg}`;
  if (/permission-denied|missing or insufficient permissions|not-found|invalid-argument/i.test(combined)) {
    return false;
  }
  return /unavailable|client is offline|network|failed to get document|failed to fetch|deadline-exceeded/i.test(
    combined
  );
}

export function shouldBumpRoomListenerEpoch(params: {
  trigger: 'focus' | 'visibility' | 'pageshow' | 'online' | 'queued';
  focusLostAtMs: number;
  lastCompletedAtMs: number;
  nowMs: number;
  minAwayMs?: number;
}): boolean {
  const { trigger, focusLostAtMs, lastCompletedAtMs, nowMs, minAwayMs = 8000 } = params;
  if (trigger === 'online') return true;
  if (focusLostAtMs <= lastCompletedAtMs) return false;
  return nowMs - focusLostAtMs >= minAwayMs;
}

export function isNewerOrEqualSnapshot(
  prevUpdatedAtMs?: number | null,
  nextUpdatedAtMs?: number | null
): boolean {
  const prev = Number(prevUpdatedAtMs || 0);
  const next = Number(nextUpdatedAtMs || 0);
  if (!prev || !next) return true;
  return next >= prev;
}

export function buildRoomPlayersSignature(
  players: ReadonlyArray<{
    uid?: string;
    playerUid?: string;
    nickname?: string;
    avatarColor?: string;
    teamId?: string;
    teamName?: string;
    score?: number;
    streak?: number;
    lastAnswerIndex?: number;
    lastAnsweredQuestion?: number;
    lastAnswerCorrect?: boolean;
    lastPointsEarned?: number;
    lastAnswerText?: string;
  }>
): string {
  return players
    .map((p) =>
      [
        p.playerUid || p.uid || '',
        p.nickname || '',
        p.avatarColor || '',
        p.teamId || '',
        p.teamName || '',
        p.score ?? 0,
        p.streak ?? 0,
        p.lastAnsweredQuestion ?? -1,
        p.lastAnswerIndex ?? -1,
        p.lastAnswerCorrect ? 1 : 0,
        p.lastPointsEarned ?? 0,
        p.lastAnswerText || '',
      ].join(':')
    )
    .join('|');
}

export function buildRoomMessagesSignature(
  messages: ReadonlyArray<{
    id?: string;
    senderUid?: string;
    senderName?: string;
    text?: string;
    messageType?: string;
    createdAtMs?: number;
  }>
): string {
  return messages
    .map((m) => `${m.id || ''}:${m.senderUid || ''}:${m.messageType || ''}:${m.text || ''}:${m.createdAtMs ?? 0}`)
    .join('|');
}

