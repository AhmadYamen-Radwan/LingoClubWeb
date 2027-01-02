import firebaseConfig from './firebase-applet-config.json';
import type {
  BoardPage,
  BoardStroke,
  ClassroomChatEntry,
  ClassroomGameState,
  ClassroomPlaylistItem,
  ClassroomPoll,
  ClassroomPresenceUser,
  ClassroomQuizState,
  ClassroomReaction,
  ClassroomRoleplayState,
  ClassroomSnapshot,
  ClassroomTimer,
  TutorMemberRole,
} from './src/types/tutor.ts';
import {
  DEFAULT_BOARD_PAGE_ID,
  MAX_BOARD_PAGES,
  MAX_BOARD_STROKES,
  advanceQuizTurn,
  advanceRoleplayTurn,
  applyStrokeAdd,
  applyStrokeRemove,
  assignRoleplaySlot,
  clampTimerDurationSec,
  createDefaultBoardPages,
  enqueueQuizTurnParticipant,
  enqueueRoleplayParticipant,
  getRemainingTimerMs,
  removeQuizTurnParticipant,
  removeRoleplayQueueEntry,
  reorderRoleplayQueue,
  rotateRoleplayCast,
  sanitizeBoardImageUrl,
  sanitizeBoardLessonCard,
  sanitizeBoardPageId,
  sanitizeBoardPages,
  sanitizeBoardStroke,
  sanitizeClassroomReaction,
  sanitizePollDraft,
  sanitizeTutorRoleplayDraft,
} from './src/utils/tutorChamber.ts';

import {
  buildAgoraRtcToken006,
  sanitizeAgoraChannelName,
} from './src/utils/agoraToken.ts';
import {
  MAX_LIVE_GAME_PLAYERS,
  sanitizeClassroomGameProgress,
  sanitizeClassroomGameStartPayload,
} from './src/utils/chamberGames.ts';
import {
  reorderPlaylistItem,
  sanitizeLiveQuizForViewer,
  sanitizePlaylistItem,
  sanitizePlaylistItems,
  sanitizeSelectedIndices,
  upsertPlaylistItem,
} from './src/utils/classroomPlaylist.ts';

type SecretBinding = string | { get?: () => Promise<string | null> } | undefined;

interface DurableObjectStubLike {
  fetch: (request: Request | string, init?: RequestInit) => Promise<Response>;
}

export interface DurableObjectNamespaceLike {
  idFromName: (name: string) => unknown;
  get: (id: unknown) => DurableObjectStubLike;
}

export interface TutorWorkerEnv {
  AGORA_APP_ID?: SecretBinding;
  AGORA_APP_CERTIFICATE?: SecretBinding;
  TUTOR_ROOM_DO?: DurableObjectNamespaceLike;
}

export interface FirebaseConfigLite {
  projectId?: string;
  apiKey?: string;
  firestoreDatabaseId?: string;
}

interface VerifiedUser {
  uid: string;
  email: string;
  name: string;
}

interface ChamberAccess {
  authorized: boolean;
  role: TutorMemberRole;
  displayName: string;
  reason?: string;
}

interface GoogleJwk extends JsonWebKey {
  kid?: string;
  alg?: string;
  use?: string;
}

interface SocketAttachment {
  chamberId: string;
  sessionId: string;
  uid: string;
  displayName: string;
  role: TutorMemberRole;
  muted: boolean;
  speaking: boolean;
}

interface PersistedRoomState {
  chamberId: string;
  sessionId: string;
  sharedNotes: string;
  strokes: BoardStroke[];
  pages: BoardPage[];
  activePageId: string;
  boardVisible: boolean;
  playlistItems: ClassroomPlaylistItem[];
  spotlightItemId: string;
  studentCanWrite: boolean;
  openMic: boolean;
  activeQuizId: string;
  liveQuiz: ClassroomQuizState | null;
  liveRoleplay: ClassroomRoleplayState | null;
  liveGame: ClassroomGameState | null;
  activePoll: ClassroomPoll | null;
  timer: ClassroomTimer | null;
  raisedHands: Record<string, { displayName: string; atMs: number }>;
  allowedSpeakers: string[];
  allowedWriters: string[];
  chat: ClassroomChatEntry[];
  updatedAtMs: number;
}

interface DurableWebSocketLike {
  send: (data: string) => void;
  close: (code?: number, reason?: string) => void;
  serializeAttachment: (value: unknown) => void;
  deserializeAttachment: () => unknown;
  readyState?: number;
}

interface DurableObjectStateLike {
  acceptWebSocket: (ws: unknown) => void;
  getWebSockets: () => DurableWebSocketLike[];
  storage: {
    get: <T = unknown>(key: string) => Promise<T | undefined>;
    put: (key: string, value: unknown) => Promise<void>;
    delete?: (key: string) => Promise<boolean>;
  };
}

const VALID_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const MAX_CHAT_HISTORY = 100;
const MAX_NOTES_LENGTH = 12_000;
const MAX_WS_PAYLOAD_BYTES = 64 * 1024;
const ROOM_STATE_KEY = 'roomState';
const GOOGLE_JWKS_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';

let cachedJwks: { keys: GoogleJwk[]; expiresAtMs: number } | null = null;

async function resolveSecretValue(binding: SecretBinding): Promise<string> {
  if (!binding) return '';
  if (typeof binding === 'string') return binding.trim();
  if (typeof binding === 'object' && typeof binding.get === 'function') {
    try {
      const val = await binding.get();
      return String(val || '').trim();
    } catch {
      return '';
    }
  }
  return '';
}

async function resolveEnvSecret(env: TutorWorkerEnv, key: keyof TutorWorkerEnv): Promise<string> {
  const fromEnv = await resolveSecretValue(env?.[key] as SecretBinding);
  if (fromEnv) return fromEnv;
  const procEnv = (globalThis as any)?.process?.env;
  if (procEnv?.[key]) {
    return String(procEnv[key]).trim();
  }
  return '';
}

async function resolveAgoraCreds(
  env: TutorWorkerEnv,
): Promise<{ appId: string; appCertificate: string }> {
  const [appId, appCertificate] = await Promise.all([
    resolveEnvSecret(env, 'AGORA_APP_ID'),
    resolveEnvSecret(env, 'AGORA_APP_CERTIFICATE'),
  ]);
  return { appId, appCertificate };
}

function isSameOriginHost(request: Request): boolean {
  const origin = request.headers.get('origin') || '';
  if (!origin) return true;
  try {
    const originHost = new URL(origin).host;
    const reqHost =
      request.headers.get('x-forwarded-host') ||
      request.headers.get('host') ||
      new URL(request.url).host;
    return Boolean(originHost && reqHost && originHost === reqHost);
  } catch {
    return false;
  }
}

export function buildTutorCorsHeaders(request: Request): Record<string, string> {
  const headers: Record<string, string> = {
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  };
  const origin = request.headers.get('origin') || '';
  if (origin && isSameOriginHost(request)) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers.Vary = 'Origin';
  }
  return headers;
}

function tutorJsonResponse(request: Request, payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...buildTutorCorsHeaders(request),
    },
  });
}

function base64UrlToBytes(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const binary = atob(padded + '='.repeat(padLen));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function base64UrlToUtf8(input: string): string {
  return new TextDecoder().decode(base64UrlToBytes(input));
}

async function fetchGoogleJwks(forceRefresh = false): Promise<GoogleJwk[]> {
  if (!forceRefresh && cachedJwks && Date.now() < cachedJwks.expiresAtMs) {
    return cachedJwks.keys;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(GOOGLE_JWKS_URL, { signal: controller.signal });
    if (!res.ok) throw new Error(`JWKS fetch failed: ${res.status}`);
    const data = (await res.json()) as { keys?: GoogleJwk[] };
    const keys = Array.isArray(data.keys) ? data.keys : [];
    const cc = res.headers.get('cache-control') || '';
    const maxAgeMatch = /max-age=(\d+)/i.exec(cc);
    const maxAgeSec = maxAgeMatch ? Math.max(60, Math.min(3600, Number(maxAgeMatch[1]))) : 900;
    cachedJwks = { keys, expiresAtMs: Date.now() + maxAgeSec * 1000 };
    return keys;
  } finally {
    clearTimeout(timer);
  }
}

async function verifyFirebaseIdTokenWebCrypto(
  token: string,
  projectId: string,
): Promise<VerifiedUser | null> {
  if (!token || !projectId) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const header = JSON.parse(base64UrlToUtf8(parts[0])) as { alg?: string; kid?: string };
    if (header.alg !== 'RS256' || !header.kid) return null;

    let jwks = await fetchGoogleJwks(false);
    let jwk = jwks.find((k) => k.kid === header.kid);
    if (!jwk) {
      jwks = await fetchGoogleJwks(true);
      jwk = jwks.find((k) => k.kid === header.kid);
    }
    if (!jwk) return null;

    const key = await crypto.subtle.importKey(
      'jwk',
      jwk,
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify'],
    );
    const signedData = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
    const signature = base64UrlToBytes(parts[2]);
    const sigOk = await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5',
      key,
      signature as BufferSource,
      signedData,
    );
    if (!sigOk) return null;

    const payload = JSON.parse(base64UrlToUtf8(parts[1])) as {
      aud?: string;
      iss?: string;
      sub?: string;
      exp?: number;
      iat?: number;
      email?: string;
      name?: string;
    };
    const nowSec = Math.floor(Date.now() / 1000);
    if (payload.aud !== projectId) return null;
    if (payload.iss !== `https://securetoken.google.com/${projectId}`) return null;
    if (!payload.sub || typeof payload.sub !== 'string' || payload.sub.length > 128) return null;
    if (typeof payload.exp !== 'number' || payload.exp <= nowSec) return null;
    if (typeof payload.iat !== 'number' || payload.iat > nowSec + 120) return null;

    return {
      uid: payload.sub,
      email: String(payload.email || ''),
      name: String(payload.name || payload.email?.split('@')[0] || 'Learner').slice(0, 50),
    };
  } catch {
    return null;
  }
}

function readFirestoreString(fields: Record<string, any> | undefined, key: string): string {
  return String(fields?.[key]?.stringValue ?? '');
}

function isManagerRole(role: TutorMemberRole): boolean {
  return role === 'TUTOR' || role === 'CO_HOST';
}

function extractBearerToken(request: Request): string {
  const authHeader = request.headers.get('authorization') || '';
  if (!authHeader.startsWith('Bearer ')) return '';
  return authHeader.slice(7).trim();
}

// Agora audio tokens are signed via Web Crypto HMAC-SHA256 (buildAgoraRtcToken006).

function randomShortId(): string {
  const bytes = new Uint8Array(3);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function verifyChamberAccessViaFirestore(
  cfg: FirebaseConfigLite,
  idToken: string,
  user: VerifiedUser,
  chamberId: string,
): Promise<ChamberAccess> {
  const projectId = String(cfg.projectId || '').trim();
  const databaseId = String(cfg.firestoreDatabaseId || '').trim() || '(default)';
  if (!projectId || !VALID_ID_RE.test(chamberId)) {
    return { authorized: false, role: 'STUDENT', displayName: user.name, reason: 'invalid_chamber' };
  }

  const dbSegment = databaseId === '(default)' ? '(default)' : encodeURIComponent(databaseId);
  const base = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${dbSegment}/documents`;
  const headers = { Authorization: `Bearer ${idToken}` };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const [chamberSettled, enrollSettled] = await Promise.allSettled([
      fetch(`${base}/tutor_chambers/${encodeURIComponent(chamberId)}`, {
        method: 'GET',
        headers,
        signal: controller.signal,
      }),
      fetch(
        `${base}/tutor_chambers/${encodeURIComponent(chamberId)}/enrollments/${encodeURIComponent(user.uid)}`,
        { method: 'GET', headers, signal: controller.signal },
      ),
    ]);

    if (chamberSettled.status === 'fulfilled' && chamberSettled.value.ok) {
      const chamberDoc = (await chamberSettled.value.json()) as { fields?: Record<string, any> };
      const ownerUid = readFirestoreString(chamberDoc.fields, 'ownerUid');
      if (ownerUid === user.uid) {
        return {
          authorized: true,
          role: 'TUTOR',
          displayName: readFirestoreString(chamberDoc.fields, 'ownerName') || user.name,
        };
      }
    }

    if (enrollSettled.status !== 'fulfilled') {
      return { authorized: false, role: 'STUDENT', displayName: user.name, reason: 'auth_check_failed' };
    }
    const chamberTransientFailure =
      chamberSettled.status !== 'fulfilled' ||
      (chamberSettled.value.status >= 500 || chamberSettled.value.status === 429);
    const enrollRes = enrollSettled.value;
    if (!enrollRes.ok) {
      const bothNotFound =
        chamberSettled.status === 'fulfilled' &&
        chamberSettled.value.status === 404 &&
        enrollRes.status === 404;
      const reason =
        enrollRes.status === 401
          ? 'unauthorized'
          : enrollRes.status >= 500 || enrollRes.status === 429 || chamberTransientFailure
          ? 'auth_check_failed'
          : bothNotFound
          ? 'chamber_unavailable'
          : enrollRes.status === 403 || enrollRes.status === 404
          ? 'not_enrolled'
          : 'chamber_unavailable';
      return {
        authorized: false,
        role: 'STUDENT',
        displayName: user.name,
        reason,
      };
    }

    const enrollDoc = (await enrollRes.json()) as { fields?: Record<string, any> };
    const status = readFirestoreString(enrollDoc.fields, 'status');
    const roleRaw = readFirestoreString(enrollDoc.fields, 'role');
    const displayName = readFirestoreString(enrollDoc.fields, 'displayName') || user.name;
    if (status !== 'APPROVED') {
      return {
        authorized: false,
        role: 'STUDENT',
        displayName,
        reason: 'pending_approval',
      };
    }
    const role: TutorMemberRole =
      roleRaw === 'TUTOR' || roleRaw === 'CO_HOST' ? roleRaw : 'STUDENT';
    return { authorized: true, role, displayName };
  } catch {
    return { authorized: false, role: 'STUDENT', displayName: user.name, reason: 'auth_check_failed' };
  } finally {
    clearTimeout(timer);
  }
}

// Agora audio joins directly via agora-rtc-sdk-ng; TutorRoomDO handles live classroom sync.

async function parseJsonBody(request: Request): Promise<Record<string, any>> {
  try {
    const body = await request.json();
    return body && typeof body === 'object' ? (body as Record<string, any>) : {};
  } catch {
    return {};
  }
}

function getRoomStub(
  env: TutorWorkerEnv,
  chamberId: string,
  sessionId: string,
): DurableObjectStubLike | null {
  const ns = env?.TUTOR_ROOM_DO;
  if (!ns || typeof ns.idFromName !== 'function' || typeof ns.get !== 'function') return null;
  const id = ns.idFromName(`${chamberId}:${sessionId}`);
  return ns.get(id);
}

export async function handleTutorWebSocketUpgrade(
  request: Request,
  env: TutorWorkerEnv,
): Promise<Response> {
  const url = new URL(request.url);
  if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') {
    return new Response('Expected Upgrade: websocket', { status: 426 });
  }
  if (!isSameOriginHost(request)) {
    return new Response('Cross-origin WebSocket rejected', { status: 403 });
  }
  const chamberId = String(url.searchParams.get('chamberId') || '').trim();
  const sessionId = String(url.searchParams.get('sessionId') || '').trim();
  if (!VALID_ID_RE.test(chamberId) || !VALID_ID_RE.test(sessionId)) {
    return new Response('Invalid chamberId or sessionId', { status: 400 });
  }
  const stub = getRoomStub(env, chamberId, sessionId);
  if (!stub) {
    return new Response('Live classroom relay binding (TUTOR_ROOM_DO) not configured.', { status: 503 });
  }
  return stub.fetch(request);
}

export async function handleTutorWorkerRequest(
  request: Request,
  env: TutorWorkerEnv,
  cfg: FirebaseConfigLite,
): Promise<Response | null> {
  const url = new URL(request.url);
  if (!url.pathname.startsWith('/api/tutor')) return null;

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: buildTutorCorsHeaders(request) });
  }

  if (url.pathname === '/api/tutor/audio-status' && request.method === 'GET') {
    const creds = await resolveAgoraCreds(env);
    return tutorJsonResponse(request, {
      provider: 'agora',
      configured: Boolean(creds.appId),
      tokenSecured: Boolean(creds.appId && creds.appCertificate),
      realtimeRelay: Boolean(env?.TUTOR_ROOM_DO),
    });
  }

  if (url.pathname === '/api/tutor/session/start' && request.method === 'POST') {
    const body = await parseJsonBody(request);
    const chamberId = String(body.chamberId || '').trim();
    const sessionId = String(body.sessionId || '').trim();
    if (!VALID_ID_RE.test(chamberId) || !VALID_ID_RE.test(sessionId)) {
      return tutorJsonResponse(request, { error: 'Invalid chamber or session ID.' }, 400);
    }

    const idToken = extractBearerToken(request);
    const projectId = String(cfg?.projectId || '').trim();
    const user = projectId ? await verifyFirebaseIdTokenWebCrypto(idToken, projectId) : null;
    if (!user) {
      return tutorJsonResponse(
        request,
        { error: 'Sign in with Google to start a live classroom session.' },
        401,
      );
    }

    const access = await verifyChamberAccessViaFirestore(cfg, idToken, user, chamberId);
    if (!access.authorized || !isManagerRole(access.role)) {
      return tutorJsonResponse(
        request,
        { error: 'Only the chamber tutor or co-host can start a live session.' },
        403,
      );
    }

    const stub = getRoomStub(env, chamberId, sessionId);
    if (stub) {
      stub
        .fetch('https://do.internal/init', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chamberId,
            sessionId,
            ...(typeof body.initialNotes === 'string'
              ? { initialNotes: body.initialNotes.slice(0, MAX_NOTES_LENGTH) }
              : {}),
            ...(typeof body.studentCanWrite === 'boolean'
              ? { studentCanWrite: body.studentCanWrite }
              : {}),
          }),
        })
        .catch(() => {});
    }

    const creds = await resolveAgoraCreds(env);
    if (!creds.appId) {
      return tutorJsonResponse(request, {
        audioConfigured: false,
        provider: 'agora',
        code: 'AUDIO_NOT_CONFIGURED',
        message:
          'Live notes, whiteboard & chat are active. Add AGORA_APP_ID (and optional AGORA_APP_CERTIFICATE) in Worker Secrets to enable Agora audio (10,000 free min/month, no card).',
      });
    }

    const channelName = sanitizeAgoraChannelName(chamberId, sessionId);
    const token = await buildAgoraRtcToken006({
      appId: creds.appId,
      appCertificate: creds.appCertificate,
      channelName,
      uid: user.uid,
    });
    return tutorJsonResponse(request, {
      audioConfigured: true,
      provider: 'agora',
      appId: creds.appId,
      channelName,
      uid: user.uid,
      token,
    });
  }

  if (url.pathname === '/api/tutor/session/token' && request.method === 'POST') {
    const body = await parseJsonBody(request);
    const chamberId = String(body.chamberId || '').trim();
    const sessionId = String(body.sessionId || '').trim();
    if (!VALID_ID_RE.test(chamberId) || !VALID_ID_RE.test(sessionId)) {
      return tutorJsonResponse(request, { error: 'Invalid chamber or session ID.' }, 400);
    }

    const idToken = extractBearerToken(request);
    const projectId = String(cfg?.projectId || '').trim();
    const user = projectId ? await verifyFirebaseIdTokenWebCrypto(idToken, projectId) : null;
    if (!user) {
      return tutorJsonResponse(
        request,
        { error: 'Sign in with Google to join the live audio session.' },
        401,
      );
    }

    const access = await verifyChamberAccessViaFirestore(cfg, idToken, user, chamberId);
    if (!access.authorized) {
      return tutorJsonResponse(
        request,
        {
          error:
            access.reason === 'pending_approval'
              ? 'Your request is still waiting for tutor approval.'
              : 'Only approved chamber members can join this audio session.',
        },
        403,
      );
    }

    const creds = await resolveAgoraCreds(env);
    if (!creds.appId) {
      return tutorJsonResponse(
        request,
        {
          audioConfigured: false,
          provider: 'agora',
          code: 'AUDIO_NOT_CONFIGURED',
          error: 'AGORA_APP_ID is not configured in Worker Secrets yet.',
        },
        503,
      );
    }

    const channelName = sanitizeAgoraChannelName(chamberId, sessionId);
    const token = await buildAgoraRtcToken006({
      appId: creds.appId,
      appCertificate: creds.appCertificate,
      channelName,
      uid: user.uid,
    });
    return tutorJsonResponse(request, {
      audioConfigured: true,
      provider: 'agora',
      appId: creds.appId,
      channelName,
      uid: user.uid,
      token,
      role: access.role,
    });
  }

  if (url.pathname === '/api/tutor/session/end' && request.method === 'POST') {
    const body = await parseJsonBody(request);
    const chamberId = String(body.chamberId || '').trim();
    const sessionId = String(body.sessionId || '').trim();
    if (!VALID_ID_RE.test(chamberId) || !VALID_ID_RE.test(sessionId)) {
      return tutorJsonResponse(request, { error: 'Invalid chamber or session ID.' }, 400);
    }

    const idToken = extractBearerToken(request);
    const projectId = String(cfg?.projectId || '').trim();
    const user = projectId ? await verifyFirebaseIdTokenWebCrypto(idToken, projectId) : null;
    if (!user) {
      return tutorJsonResponse(request, { error: 'Authentication required.' }, 401);
    }

    const access = await verifyChamberAccessViaFirestore(cfg, idToken, user, chamberId);
    if (!access.authorized || !isManagerRole(access.role)) {
      return tutorJsonResponse(
        request,
        { error: 'Only the tutor or co-host can end the session.' },
        403,
      );
    }

    const stub = getRoomStub(env, chamberId, sessionId);
    if (stub) {
      stub.fetch('https://do.internal/end', { method: 'POST' }).catch(() => {});
    }

    return tutorJsonResponse(request, { ok: true });
  }

  return tutorJsonResponse(request, { code: 'NOT_FOUND', error: 'Tutor API route not found.' }, 404);
}

/**
 * Plain ES class Durable Object for real-time Tutor Classroom sync on Cloudflare Workers.
 * Uses the WebSocket Hibernation API and SQLite-backed storage without requiring
 * the runtime-only `cloudflare:workers` import so Node.js unit tests load cleanly.
 */
export class TutorRoomDO {
  private ctx: DurableObjectStateLike;
  private room: PersistedRoomState | null = null;
  private closed = false;
  private lastReactionAtByUid = new Map<string, number>();

  constructor(ctx: DurableObjectStateLike, _env: TutorWorkerEnv) {
    this.ctx = ctx;
  }

  private async loadRoom(chamberId = '', sessionId = ''): Promise<PersistedRoomState> {
    if (this.room) return this.room;
    const stored = await this.ctx.storage.get<PersistedRoomState>(ROOM_STATE_KEY);
    if (stored && typeof stored === 'object') {
      this.room = {
        chamberId: stored.chamberId || chamberId,
        sessionId: stored.sessionId || sessionId,
        sharedNotes: String(stored.sharedNotes || '').slice(0, MAX_NOTES_LENGTH),
        strokes: Array.isArray(stored.strokes) ? stored.strokes : [],
        pages: sanitizeBoardPages(stored.pages),
        activePageId: sanitizeBoardPageId(stored.activePageId),
        boardVisible: Boolean(stored.boardVisible),
        playlistItems: sanitizePlaylistItems(stored.playlistItems),
        spotlightItemId: String(stored.spotlightItemId || '').slice(0, 64),
        studentCanWrite: Boolean(stored.studentCanWrite),
        openMic: Boolean(stored.openMic),
        activeQuizId: String(stored.activeQuizId || ''),
        liveQuiz: stored.liveQuiz && typeof stored.liveQuiz === 'object' ? stored.liveQuiz : null,
        liveRoleplay: stored.liveRoleplay && typeof stored.liveRoleplay === 'object' ? stored.liveRoleplay : null,
        liveGame: stored.liveGame && typeof stored.liveGame === 'object' ? stored.liveGame : null,
        activePoll: stored.activePoll && typeof stored.activePoll === 'object' ? stored.activePoll : null,
        timer: stored.timer && typeof stored.timer === 'object' ? stored.timer : null,
        raisedHands: stored.raisedHands && typeof stored.raisedHands === 'object' ? stored.raisedHands : {},
        allowedSpeakers: Array.isArray(stored.allowedSpeakers) ? stored.allowedSpeakers : [],
        allowedWriters: Array.isArray(stored.allowedWriters) ? stored.allowedWriters : [],
        chat: Array.isArray(stored.chat) ? stored.chat.slice(-MAX_CHAT_HISTORY) : [],
        updatedAtMs: Number(stored.updatedAtMs) || Date.now(),
      };
      return this.room;
    }
    this.room = {
      chamberId,
      sessionId,
      sharedNotes: '',
      strokes: [],
      pages: createDefaultBoardPages(),
      activePageId: DEFAULT_BOARD_PAGE_ID,
      boardVisible: false,
      playlistItems: [],
      spotlightItemId: '',
      studentCanWrite: false,
      openMic: false,
      activeQuizId: '',
      liveQuiz: null,
      liveRoleplay: null,
      liveGame: null,
      activePoll: null,
      timer: null,
      raisedHands: {},
      allowedSpeakers: [],
      allowedWriters: [],
      chat: [],
      updatedAtMs: Date.now(),
    };
    return this.room;
  }

  private async saveRoom(room: PersistedRoomState): Promise<void> {
    room.updatedAtMs = Date.now();
    this.room = room;
    await this.ctx.storage.put(ROOM_STATE_KEY, room);
  }

  private getMeta(ws: DurableWebSocketLike): SocketAttachment | null {
    const raw = ws.deserializeAttachment();
    if (!raw || typeof raw !== 'object') return null;
    const meta = raw as Partial<SocketAttachment>;
    if (!meta.uid || !meta.chamberId || !meta.sessionId) return null;
    return {
      chamberId: String(meta.chamberId),
      sessionId: String(meta.sessionId),
      uid: String(meta.uid),
      displayName: String(meta.displayName || 'Learner').slice(0, 50),
      role: meta.role === 'TUTOR' || meta.role === 'CO_HOST' ? meta.role : 'STUDENT',
      muted: Boolean(meta.muted),
      speaking: Boolean(meta.speaking),
    };
  }

  private buildSnapshot(room: PersistedRoomState, viewerUid = '', isManager = true): ClassroomSnapshot {
    return {
      chamberId: room.chamberId,
      sessionId: room.sessionId,
      sharedNotes: room.sharedNotes,
      strokes: room.strokes,
      pages: room.pages,
      activePageId: room.activePageId,
      boardVisible: Boolean(room.boardVisible),
      playlistItems: room.playlistItems,
      spotlightItemId: room.spotlightItemId,
      studentCanWrite: room.studentCanWrite,
      openMic: room.openMic,
      activeQuizId: room.activeQuizId,
      liveQuiz: sanitizeLiveQuizForViewer(room.liveQuiz, viewerUid, isManager),
      liveRoleplay: room.liveRoleplay,
      liveGame: room.liveGame,
      activePoll: room.activePoll,
      timer: room.timer,
      raisedHands: { ...room.raisedHands },
      allowedSpeakers: [...room.allowedSpeakers],
      allowedWriters: [...room.allowedWriters],
      chat: room.chat.slice(-MAX_CHAT_HISTORY),
      updatedAtMs: room.updatedAtMs,
    };
  }

  private broadcastQuizUpdate(
    room: PersistedRoomState,
    extra: Record<string, unknown> = {},
  ): void {
    for (const sock of this.ctx.getWebSockets()) {
      const m = this.getMeta(sock);
      if (!m) continue;
      if (typeof sock.readyState === 'number' && sock.readyState !== 1) continue;
      try {
        sock.send(
          JSON.stringify({
            type: 'quiz:turn:update',
            liveQuiz: sanitizeLiveQuizForViewer(room.liveQuiz, m.uid, isManagerRole(m.role)),
            ...extra,
          }),
        );
      } catch {
        // Ignore broken sockets
      }
    }
  }

  private buildPresence(room: PersistedRoomState): ClassroomPresenceUser[] {
    const byUid = new Map<string, SocketAttachment>();
    for (const ws of this.ctx.getWebSockets()) {
      const meta = this.getMeta(ws);
      if (meta) byUid.set(meta.uid, meta);
    }
    const speakers = new Set(room.allowedSpeakers);
    const writers = new Set(room.allowedWriters);
    return Array.from(byUid.values()).map((c) => {
      const hand = room.raisedHands[c.uid];
      const manager = isManagerRole(c.role);
      return {
        uid: c.uid,
        displayName: c.displayName,
        role: c.role,
        handRaised: Boolean(hand),
        handRaisedAtMs: hand?.atMs || 0,
        canSpeak: manager || room.openMic || speakers.has(c.uid),
        canWrite: manager || room.studentCanWrite || writers.has(c.uid),
        muted: c.muted,
        speaking: c.speaking,
      };
    });
  }

  private broadcast(payload: unknown, exceptUid?: string): void {
    const raw = JSON.stringify(payload);
    for (const ws of this.ctx.getWebSockets()) {
      const meta = this.getMeta(ws);
      if (!meta) continue;
      if (exceptUid && meta.uid === exceptUid) continue;
      try {
        ws.send(raw);
      } catch {
        // Socket closing
      }
    }
  }

  private sendError(ws: DurableWebSocketLike, code: string, message: string): void {
    try {
      ws.send(JSON.stringify({ type: 'error', code, message }));
    } catch {
      // ignore
    }
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/init' && request.method === 'POST') {
      const body = await parseJsonBody(request);
      const chamberId = String(body.chamberId || '').trim();
      const sessionId = String(body.sessionId || '').trim();
      if (VALID_ID_RE.test(chamberId) && VALID_ID_RE.test(sessionId)) {
        const room = await this.loadRoom(chamberId, sessionId);
        room.chamberId = chamberId;
        room.sessionId = sessionId;
        if (typeof body.initialNotes === 'string') {
          room.sharedNotes = body.initialNotes.slice(0, MAX_NOTES_LENGTH);
        }
        if (typeof body.studentCanWrite === 'boolean') {
          room.studentCanWrite = body.studentCanWrite;
        }
        this.closed = false;
        await this.saveRoom(room);
      }
      return new Response(JSON.stringify({ ok: true }), {
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (url.pathname === '/end' && request.method === 'POST') {
      this.closed = true;
      this.broadcast({ type: 'session:ended', endedAtMs: Date.now() });
      for (const ws of this.ctx.getWebSockets()) {
        try {
          ws.close(1000, 'Session ended');
        } catch {
          // ignore
        }
      }
      this.room = null;
      if (typeof this.ctx.storage.delete === 'function') {
        await this.ctx.storage.delete(ROOM_STATE_KEY);
      }
      return new Response(JSON.stringify({ ok: true }), {
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('Expected Upgrade: websocket', { status: 426 });
    }

    const chamberId = String(url.searchParams.get('chamberId') || '').trim();
    const sessionId = String(url.searchParams.get('sessionId') || '').trim();
    if (!VALID_ID_RE.test(chamberId) || !VALID_ID_RE.test(sessionId)) {
      return new Response('Invalid chamberId or sessionId', { status: 400 });
    }

    const room = await this.loadRoom(chamberId, sessionId);
    if (!room.chamberId) room.chamberId = chamberId;
    if (!room.sessionId) room.sessionId = sessionId;

    const WsPair = (globalThis as any).WebSocketPair;
    if (!WsPair) {
      return new Response('WebSocketPair unavailable in this runtime', { status: 500 });
    }
    const pair = new WsPair();
    const client = pair[0];
    const server = pair[1] as DurableWebSocketLike;
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({
      chamberId,
      sessionId,
      pending: true,
    });

    return new Response(null, {
      status: 101,
      webSocket: client,
    } as ResponseInit);
  }

  async webSocketMessage(ws: DurableWebSocketLike, rawMessage: string | ArrayBuffer): Promise<void> {
    const text =
      typeof rawMessage === 'string'
        ? rawMessage
        : new TextDecoder().decode(new Uint8Array(rawMessage));
    if (text.length > MAX_WS_PAYLOAD_BYTES) {
      this.sendError(ws, 'PAYLOAD_TOO_LARGE', 'Message exceeds 64KB limit.');
      return;
    }

    let msg: Record<string, any>;
    try {
      msg = JSON.parse(text) as Record<string, any>;
    } catch {
      this.sendError(ws, 'BAD_JSON', 'Invalid message format.');
      return;
    }

    const type = String(msg.type || '');
    const rawAttach = ws.deserializeAttachment() as Record<string, any> | null;
    const pinnedChamberId = String(rawAttach?.chamberId || '').trim();
    const pinnedSessionId = String(rawAttach?.sessionId || '').trim();

    if (type === 'join') {
      const chamberId = String(msg.chamberId || '').trim();
      const sessionId = String(msg.sessionId || '').trim();
      const idToken = String(msg.idToken || '').trim();
      if (!VALID_ID_RE.test(chamberId) || !VALID_ID_RE.test(sessionId)) {
        this.sendError(ws, 'INVALID_ROOM', 'Invalid chamber or session identifier.');
        return;
      }
      if (
        (pinnedChamberId && pinnedChamberId !== chamberId) ||
        (pinnedSessionId && pinnedSessionId !== sessionId)
      ) {
        this.sendError(ws, 'ROOM_MISMATCH', 'WebSocket room does not match join request.');
        return;
      }

      const cfg = firebaseConfig as FirebaseConfigLite;
      const projectId = String(cfg?.projectId || '').trim();
      const user = projectId ? await verifyFirebaseIdTokenWebCrypto(idToken, projectId) : null;
      if (!user) {
        this.sendError(ws, 'UNAUTHORIZED', 'Valid Firebase sign-in required for live classroom sync.');
        return;
      }

      const access = await verifyChamberAccessViaFirestore(cfg, idToken, user, chamberId);
      if (!access.authorized) {
        const code =
          access.reason === 'unauthorized'
            ? 'UNAUTHORIZED'
            : access.reason === 'auth_check_failed'
            ? 'AUTH_CHECK_FAILED'
            : access.reason === 'pending_approval'
            ? 'PENDING_APPROVAL'
            : access.reason === 'chamber_unavailable'
            ? 'NOT_FOUND'
            : 'FORBIDDEN';
        const message =
          code === 'UNAUTHORIZED'
            ? 'Your sign-in session expired. Please sign in again.'
            : code === 'AUTH_CHECK_FAILED'
            ? 'Could not verify classroom access right now. Please retry.'
            : code === 'PENDING_APPROVAL'
            ? 'Your join request is still waiting for tutor approval.'
            : code === 'NOT_FOUND'
            ? 'This classroom could not be found or may have been removed.'
            : 'Only approved chamber members can join this live session.';
        this.sendError(ws, code, message);
        return;
      }

      const room = await this.loadRoom(chamberId, sessionId);
      for (const existingWs of this.ctx.getWebSockets()) {
        if (existingWs === ws) continue;
        const em = this.getMeta(existingWs);
        if (em && em.uid === user.uid) {
          try {
            existingWs.close(4000, 'replaced');
          } catch {
            // ignore stale socket close failure
          }
        }
      }
      const attachment: SocketAttachment = {
        chamberId,
        sessionId,
        uid: user.uid,
        displayName:
          String(msg.displayName || access.displayName || user.name).trim().slice(0, 50) ||
          access.displayName,
        role: access.role,
        muted: !isManagerRole(access.role),
        speaking: false,
      };
      ws.serializeAttachment(attachment);

      const presence = this.buildPresence(room);
      ws.send(
        JSON.stringify({
          type: 'init',
          snapshot: this.buildSnapshot(room, user.uid, isManagerRole(access.role)),
          users: presence,
          selfRole: access.role,
        }),
      );
      this.broadcast({ type: 'presence:update', users: presence }, user.uid);
      return;
    }

    const meta = this.getMeta(ws);
    if (!meta) {
      this.sendError(ws, 'NOT_JOINED', 'Join the room first.');
      return;
    }

    if (this.closed) {
      this.sendError(ws, 'ROOM_CLOSED', 'This live session has ended.');
      return;
    }

    const room = await this.loadRoom(meta.chamberId, meta.sessionId);
    const manager = isManagerRole(meta.role);
    const canWrite = manager || room.studentCanWrite || room.allowedWriters.includes(meta.uid);

    if (type === 'ping') {
      try {
        ws.send(JSON.stringify({ type: 'pong', ts: Date.now() }));
      } catch {
        // ignore
      }
      return;
    }

    if (type === 'sync:request') {
      ws.send(
        JSON.stringify({
          type: 'init',
          snapshot: this.buildSnapshot(room, meta.uid, manager),
          users: this.buildPresence(room),
          selfRole: meta.role,
        }),
      );
      return;
    }

    if (type === 'board:visibility' && manager) {
      room.boardVisible = Boolean(msg.visible);
      await this.saveRoom(room);
      this.broadcast({ type: 'board:visibility', visible: room.boardVisible });
      return;
    }

    if (type === 'playlist:upsert' && manager) {
      const clean = sanitizePlaylistItem(msg.item, room.playlistItems.length, meta.uid);
      if (!clean) {
        this.sendError(ws, 'INVALID_PLAYLIST_ITEM', 'Playlist item needs a valid type and title.');
        return;
      }
      room.playlistItems = upsertPlaylistItem(room.playlistItems, clean);
      await this.saveRoom(room);
      this.broadcast({
        type: 'playlist:update',
        playlistItems: room.playlistItems,
        spotlightItemId: room.spotlightItemId,
      });
      return;
    }

    if (type === 'playlist:reorder' && manager) {
      const itemId = String(msg.itemId || '').trim();
      const direction = String(msg.direction || 'UP').toUpperCase() === 'DOWN' ? 'DOWN' : 'UP';
      room.playlistItems = reorderPlaylistItem(room.playlistItems, itemId, direction);
      await this.saveRoom(room);
      this.broadcast({
        type: 'playlist:update',
        playlistItems: room.playlistItems,
        spotlightItemId: room.spotlightItemId,
      });
      return;
    }

    if (type === 'playlist:visibility' && manager) {
      const itemId = String(msg.itemId || '').trim();
      const visible = Boolean(msg.visible);
      room.playlistItems = room.playlistItems.map((it) =>
        it.id === itemId ? { ...it, visibleToStudents: visible, updatedAtMs: Date.now() } : it,
      );
      if (!visible && room.spotlightItemId === itemId) {
        room.spotlightItemId = '';
      }
      await this.saveRoom(room);
      this.broadcast({
        type: 'playlist:update',
        playlistItems: room.playlistItems,
        spotlightItemId: room.spotlightItemId,
      });
      return;
    }

    if (type === 'playlist:spotlight' && manager) {
      const nextId = String(msg.itemId || '').trim().slice(0, 64);
      if (!nextId) {
        room.spotlightItemId = '';
      } else {
        const exists = room.playlistItems.some((it) => it.id === nextId);
        if (!exists) return;
        room.spotlightItemId = nextId;
        room.playlistItems = room.playlistItems.map((it) =>
          it.id === nextId ? { ...it, visibleToStudents: true, updatedAtMs: Date.now() } : it,
        );
      }
      await this.saveRoom(room);
      this.broadcast({
        type: 'playlist:update',
        playlistItems: room.playlistItems,
        spotlightItemId: room.spotlightItemId,
      });
      return;
    }

    if (type === 'playlist:delete' && manager) {
      const itemId = String(msg.itemId || '').trim();
      room.playlistItems = room.playlistItems
        .filter((it) => it.id !== itemId)
        .map((it, idx) => ({ ...it, order: idx }));
      if (room.spotlightItemId === itemId) {
        room.spotlightItemId = '';
      }
      await this.saveRoom(room);
      this.broadcast({
        type: 'playlist:update',
        playlistItems: room.playlistItems,
        spotlightItemId: room.spotlightItemId,
      });
      return;
    }

    if (type === 'stroke:add') {
      if (!canWrite) {
        this.sendError(ws, 'WRITE_LOCKED', 'The tutor has locked whiteboard drawing for students.');
        return;
      }
      const safeStroke = sanitizeBoardStroke(msg.stroke, meta.uid, meta.displayName, Date.now());
      if (!safeStroke) return;
      const prevLen = room.strokes.length;
      room.strokes = applyStrokeAdd(room.strokes, safeStroke);
      if (room.strokes.length > prevLen || room.strokes.length === MAX_BOARD_STROKES) {
        await this.saveRoom(room);
        this.broadcast({ type: 'stroke:add', stroke: safeStroke }, meta.uid);
      }
      return;
    }

    if (type === 'stroke:undo') {
      const strokeId = String(msg.strokeId || '').slice(0, 80);
      const target = room.strokes.find((st) => st.id === strokeId);
      if (!target) return;
      if (!manager && target.authorUid !== meta.uid) return;
      room.strokes = applyStrokeRemove(room.strokes, strokeId);
      await this.saveRoom(room);
      this.broadcast({ type: 'stroke:removed', strokeId });
      return;
    }

    if (type === 'board:clear') {
      if (!manager) return;
      const pageId = typeof msg.pageId === 'string' && msg.pageId.trim() ? sanitizeBoardPageId(msg.pageId) : '';
      if (pageId) {
        room.strokes = room.strokes.filter((s) => sanitizeBoardPageId(s.pageId) !== pageId);
        await this.saveRoom(room);
        this.broadcast({ type: 'board:cleared', pageId });
      } else {
        room.strokes = [];
        await this.saveRoom(room);
        this.broadcast({ type: 'board:cleared' });
      }
      return;
    }

    if (type === 'board:laser') {
      if (!canWrite) return;
      const x = Number(msg.x);
      const y = Number(msg.y);
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      this.broadcast(
        {
          type: 'board:laser',
          uid: meta.uid,
          authorName: meta.displayName,
          color: typeof msg.color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(msg.color) ? msg.color : '#FF5A5F',
          pageId: sanitizeBoardPageId(msg.pageId),
          x: Math.round(x * 10) / 10,
          y: Math.round(y * 10) / 10,
          active: msg.active !== false,
        },
        meta.uid,
      );
      return;
    }

    if (type === 'board:page-add' && manager) {
      if (room.pages.length >= MAX_BOARD_PAGES) {
        this.sendError(ws, 'MAX_PAGES', `Maximum of ${MAX_BOARD_PAGES} slides reached.`);
        return;
      }
      const nextNum = room.pages.length + 1;
      const pageId = sanitizeBoardPageId(msg.pageId || `page_${Date.now().toString(36)}_${randomShortId()}`);
      if (!room.pages.some((p) => p.id === pageId)) {
        const label = String(msg.label || `Slide ${nextNum}`).trim().slice(0, 40) || `Slide ${nextNum}`;
        room.pages = [...room.pages, { id: pageId, label }];
      }
      room.activePageId = pageId;
      await this.saveRoom(room);
      this.broadcast({ type: 'board:pages', pages: room.pages, activePageId: room.activePageId });
      return;
    }

    if (type === 'board:page-select' && manager) {
      const pageId = sanitizeBoardPageId(msg.pageId);
      if (room.pages.some((p) => p.id === pageId)) {
        room.activePageId = pageId;
        await this.saveRoom(room);
        this.broadcast({ type: 'board:page-select', activePageId: pageId });
      }
      return;
    }

    if (type === 'board:page-update' && manager) {
      const pageId = sanitizeBoardPageId(msg.pageId);
      const idx = room.pages.findIndex((p) => p.id === pageId);
      if (idx === -1) return;
      const prev = room.pages[idx];
      const nextPage: BoardPage = { ...prev };
      if ('backgroundImageUrl' in msg) {
        const cleanImg = sanitizeBoardImageUrl(msg.backgroundImageUrl);
        if (cleanImg) nextPage.backgroundImageUrl = cleanImg;
        else delete nextPage.backgroundImageUrl;
      }
      if ('lessonCard' in msg) {
        const cleanCard = sanitizeBoardLessonCard(msg.lessonCard);
        if (cleanCard) nextPage.lessonCard = cleanCard;
        else delete nextPage.lessonCard;
      }
      if (typeof msg.label === 'string' && msg.label.trim()) {
        nextPage.label = msg.label.trim().slice(0, 40);
      }
      room.pages = [...room.pages.slice(0, idx), nextPage, ...room.pages.slice(idx + 1)];
      await this.saveRoom(room);
      this.broadcast({ type: 'board:pages', pages: room.pages, activePageId: room.activePageId });
      return;
    }

    if (type === 'board:page-delete' && manager) {
      if (room.pages.length <= 1) return;
      const pageId = sanitizeBoardPageId(msg.pageId);
      const remaining = room.pages.filter((p) => p.id !== pageId);
      if (remaining.length === room.pages.length) return;
      room.pages = remaining;
      room.strokes = room.strokes.filter((s) => sanitizeBoardPageId(s.pageId) !== pageId);
      if (room.activePageId === pageId) {
        room.activePageId = remaining[0].id;
      }
      await this.saveRoom(room);
      this.broadcast({
        type: 'board:pages',
        pages: room.pages,
        activePageId: room.activePageId,
        deletedPageId: pageId,
      });
      return;
    }

    if (type === 'note:patch') {
      if (!canWrite) return;
      const nextNotes = String(msg.sharedNotes ?? '').slice(0, MAX_NOTES_LENGTH);
      room.sharedNotes = nextNotes;
      await this.saveRoom(room);
      this.broadcast(
        { type: 'note:patch', sharedNotes: nextNotes, authorName: meta.displayName },
        meta.uid,
      );
      return;
    }

    if (type === 'hand:toggle') {
      const targetUid = manager && typeof msg.targetUid === 'string' ? msg.targetUid : meta.uid;
      if (msg.raised === false || (msg.raised === undefined && room.raisedHands[targetUid])) {
        delete room.raisedHands[targetUid];
      } else {
        const target = this.buildPresence(room).find((u) => u.uid === targetUid);
        room.raisedHands[targetUid] = {
          displayName: target?.displayName || meta.displayName,
          atMs: Date.now(),
        };
      }
      await this.saveRoom(room);
      this.broadcast({
        type: 'presence:update',
        users: this.buildPresence(room),
        raisedHands: room.raisedHands,
      });
      return;
    }

    if (type === 'speaker:promote' && manager) {
      const targetUid = String(msg.targetUid || '').trim();
      if (targetUid) {
        const speakers = new Set(room.allowedSpeakers);
        speakers.add(targetUid);
        room.allowedSpeakers = Array.from(speakers);
        delete room.raisedHands[targetUid];
        await this.saveRoom(room);
        this.broadcast({
          type: 'stage:update',
          allowedSpeakers: room.allowedSpeakers,
          raisedHands: room.raisedHands,
          users: this.buildPresence(room),
        });
      }
      return;
    }

    if (type === 'speaker:demote' && manager) {
      const targetUid = String(msg.targetUid || '').trim();
      if (targetUid) {
        room.allowedSpeakers = room.allowedSpeakers.filter((id) => id !== targetUid);
        await this.saveRoom(room);
        this.broadcast({
          type: 'stage:update',
          allowedSpeakers: room.allowedSpeakers,
          users: this.buildPresence(room),
        });
        this.broadcast({ type: 'audio:force-mute', targetUid });
      }
      return;
    }

    if (type === 'mute:all' && manager) {
      for (const clientWs of this.ctx.getWebSockets()) {
        const cm = this.getMeta(clientWs);
        if (cm && !isManagerRole(cm.role)) {
          cm.muted = true;
          cm.speaking = false;
          clientWs.serializeAttachment(cm);
        }
      }
      this.broadcast({ type: 'audio:mute-all', byUid: meta.uid });
      this.broadcast({ type: 'presence:update', users: this.buildPresence(room) });
      return;
    }

    if (type === 'audio:state') {
      const nextMuted = Boolean(msg.muted);
      const nextSpeaking = !nextMuted && Boolean(msg.speaking);
      if (nextMuted === meta.muted && nextSpeaking === meta.speaking) {
        return;
      }
      meta.muted = nextMuted;
      meta.speaking = nextSpeaking;
      ws.serializeAttachment(meta);
      this.broadcast({
        type: 'audio:speaking',
        uid: meta.uid,
        muted: nextMuted,
        speaking: nextSpeaking,
      });
      return;
    }

    if (type === 'writer:allow' && manager) {
      const targetUid = String(msg.targetUid || '').trim();
      if (targetUid && VALID_ID_RE.test(targetUid)) {
        const writers = new Set(room.allowedWriters);
        writers.add(targetUid);
        room.allowedWriters = Array.from(writers);
        await this.saveRoom(room);
        this.broadcast({
          type: 'writers:update',
          allowedWriters: room.allowedWriters,
          users: this.buildPresence(room),
        });
      }
      return;
    }

    if (type === 'writer:revoke' && manager) {
      const targetUid = String(msg.targetUid || '').trim();
      if (targetUid) {
        room.allowedWriters = room.allowedWriters.filter((id) => id !== targetUid);
        await this.saveRoom(room);
        this.broadcast({
          type: 'writers:update',
          allowedWriters: room.allowedWriters,
          users: this.buildPresence(room),
        });
      }
      return;
    }

    if (type === 'studentWrite:toggle' && manager) {
      room.studentCanWrite = Boolean(msg.enabled);
      await this.saveRoom(room);
      this.broadcast({
        type: 'studentWrite:update',
        enabled: room.studentCanWrite,
        users: this.buildPresence(room),
      });
      return;
    }

    if (type === 'openMic:toggle' && manager) {
      room.openMic = Boolean(msg.enabled);
      await this.saveRoom(room);
      this.broadcast({
        type: 'openMic:update',
        enabled: room.openMic,
        users: this.buildPresence(room),
      });
      return;
    }

    if (type === 'quiz:push' && manager) {
      room.activeQuizId = String(msg.quizId || '').slice(0, 128);
      await this.saveRoom(room);
      this.broadcast({ type: 'quiz:push', quizId: room.activeQuizId });
      return;
    }

    if (type === 'quiz:turn:start' && manager) {
      const quizId = String(msg.quizId || '').trim().slice(0, 128);
      const title = String(msg.title || 'Live Quiz').trim().slice(0, 90);
      const language: 'EN' | 'AR' = msg.language === 'AR' ? 'AR' : 'EN';
      const totalQuestions = Math.max(1, Math.min(100, Math.round(Number(msg.totalQuestions) || 1)));
      const seedQueue = Array.isArray(msg.queue)
        ? msg.queue
            .slice(0, 60)
            .map((q: { uid?: unknown; displayName?: unknown }) => ({
              uid: String(q?.uid || '').trim().slice(0, 128),
              displayName: String(q?.displayName || 'Student').trim().slice(0, 50) || 'Student',
            }))
            .filter((q: { uid: string }) => Boolean(q.uid))
        : [];
      const currentMaxSelections = Math.max(1, Math.min(12, Math.round(Number(msg.currentMaxSelections) || 1)));
      room.liveQuiz = {
        quizId,
        title,
        language,
        questionIndex: 0,
        totalQuestions,
        queue: seedQueue,
        activeTurnUid: seedQueue[0]?.uid || '',
        turnStartedAtMs: Date.now(),
        revealed: false,
        shareStudentAnswers: false,
        responses: {},
        currentMaxSelections,
        status: 'ACTIVE',
      };
      if (room.liveQuiz.activeTurnUid && !room.allowedSpeakers.includes(room.liveQuiz.activeTurnUid)) {
        room.allowedSpeakers.push(room.liveQuiz.activeTurnUid);
      }
      await this.saveRoom(room);
      this.broadcastQuizUpdate(room, { allowedSpeakers: [...room.allowedSpeakers], users: this.buildPresence(room) });
      return;
    }

    if (type === 'quiz:turn:queue' && room.liveQuiz) {
      const action = String(msg.action || 'JOIN').toUpperCase();
      const targetUid = manager && msg.uid ? String(msg.uid).trim().slice(0, 128) : meta.uid;
      const targetName =
        manager && msg.displayName
          ? String(msg.displayName).trim().slice(0, 50)
          : meta.displayName;
      if (action === 'REMOVE' || action === 'LEAVE') {
        if (action === 'REMOVE' && !manager && targetUid !== meta.uid) return;
        room.liveQuiz = removeQuizTurnParticipant(room.liveQuiz, targetUid);
      } else {
        room.liveQuiz = enqueueQuizTurnParticipant(room.liveQuiz, { uid: targetUid, displayName: targetName });
      }
      await this.saveRoom(room);
      this.broadcastQuizUpdate(room);
      return;
    }

    if ((type === 'quiz:turn:next' || type === 'quiz:turn:skip') && manager && room.liveQuiz) {
      const advanceQuestion = Boolean(msg.advanceQuestion);
      const nextMax = Number.isFinite(Number(msg.currentMaxSelections))
        ? Math.max(1, Math.min(12, Math.round(Number(msg.currentMaxSelections))))
        : room.liveQuiz.currentMaxSelections || 1;
      const advanced = advanceQuizTurn(room.liveQuiz, { advanceQuestion });
      room.liveQuiz = advanceQuestion
        ? { ...advanced, responses: {}, currentMaxSelections: nextMax }
        : advanced;
      if (room.liveQuiz.activeTurnUid && !room.allowedSpeakers.includes(room.liveQuiz.activeTurnUid)) {
        room.allowedSpeakers.push(room.liveQuiz.activeTurnUid);
      }
      await this.saveRoom(room);
      this.broadcastQuizUpdate(room, { allowedSpeakers: [...room.allowedSpeakers], users: this.buildPresence(room) });
      return;
    }

    if (type === 'quiz:turn:reveal' && manager && room.liveQuiz) {
      room.liveQuiz = { ...room.liveQuiz, revealed: Boolean(msg.revealed ?? true) };
      await this.saveRoom(room);
      this.broadcastQuizUpdate(room);
      return;
    }

    if (type === 'quiz:turn:shareAnswers' && manager && room.liveQuiz) {
      room.liveQuiz = { ...room.liveQuiz, shareStudentAnswers: Boolean(msg.shared ?? true) };
      await this.saveRoom(room);
      this.broadcastQuizUpdate(room);
      return;
    }

    if (type === 'quiz:turn:submit' && room.liveQuiz) {
      if (manager || room.liveQuiz.revealed) return;
      const cap = Math.max(1, Math.min(12, Math.round(Number(room.liveQuiz.currentMaxSelections) || 1)));
      const selectedIndices = sanitizeSelectedIndices(msg.selectedIndices, cap, 12);
      const nextResponses = { ...(room.liveQuiz.responses || {}) };
      if (selectedIndices.length === 0) {
        delete nextResponses[meta.uid];
      } else {
        nextResponses[meta.uid] = {
          displayName: meta.displayName,
          selectedIndices,
          submittedAtMs: Date.now(),
        };
      }
      room.liveQuiz = { ...room.liveQuiz, responses: nextResponses };
      await this.saveRoom(room);
      this.broadcastQuizUpdate(room);
      return;
    }

    if (type === 'quiz:turn:end' && manager) {
      room.liveQuiz = null;
      await this.saveRoom(room);
      this.broadcastQuizUpdate(room);
      return;
    }

    if (type === 'roleplay:start' && manager) {
      const checked = sanitizeTutorRoleplayDraft({
        id: msg.roleplayId,
        title: msg.title,
        goal: msg.goal,
        language: msg.language,
        roles: msg.roles,
        lines: msg.lines,
        plotTwists: msg.plotTwists,
      });
      if (!checked.ok) {
        this.sendError(ws, 'INVALID_ROLEPLAY', checked.error);
        return;
      }
      const rp = checked.roleplay;
      const initialAssignments: Record<string, string> = {};
      if (msg.assignments && typeof msg.assignments === 'object' && !Array.isArray(msg.assignments)) {
        const validRoleIds = new Set(rp.roles.map((r) => r.id));
        const usedUids = new Set<string>();
        for (const [rk, rv] of Object.entries(msg.assignments as Record<string, unknown>)) {
          const uid = String(rv || '').trim().slice(0, 128);
          if (!validRoleIds.has(rk) || !uid || usedUids.has(uid)) continue;
          usedUids.add(uid);
          initialAssignments[rk] = uid;
          if (!room.allowedSpeakers.includes(uid)) {
            room.allowedSpeakers.push(uid);
          }
        }
      }
      const firstRoleId = rp.lines[0]?.roleId || rp.roles[0]?.id || '';
      room.liveRoleplay = {
        roleplayId: rp.id,
        title: rp.title,
        goal: rp.goal,
        language: rp.language,
        roles: rp.roles,
        lines: rp.lines,
        plotTwists: rp.plotTwists,
        assignments: initialAssignments,
        activeLineIndex: 0,
        activeTwist: '',
        turnQueue: [],
        activeTurnUid: initialAssignments[firstRoleId] || Object.values(initialAssignments)[0] || '',
        status: 'LOBBY',
        updatedAtMs: Date.now(),
      };
      await this.saveRoom(room);
      this.broadcast({
        type: 'roleplay:update',
        liveRoleplay: room.liveRoleplay,
        allowedSpeakers: [...room.allowedSpeakers],
        users: this.buildPresence(room),
      });
      return;
    }

    if (type === 'roleplay:assign' && manager && room.liveRoleplay) {
      const roleId = String(msg.roleId || '').trim().slice(0, 48);
      const studentUid = String(msg.studentUid || '').trim().slice(0, 128);
      room.liveRoleplay = assignRoleplaySlot(room.liveRoleplay, roleId, studentUid);
      if (studentUid && !room.allowedSpeakers.includes(studentUid)) {
        room.allowedSpeakers.push(studentUid);
      }
      await this.saveRoom(room);
      this.broadcast({
        type: 'roleplay:update',
        liveRoleplay: room.liveRoleplay,
        allowedSpeakers: [...room.allowedSpeakers],
        users: this.buildPresence(room),
      });
      return;
    }

    if (type === 'roleplay:queue:join' && room.liveRoleplay) {
      const targetUid = manager && msg.uid ? String(msg.uid).trim().slice(0, 128) : meta.uid;
      const targetName =
        manager && msg.displayName
          ? String(msg.displayName).trim().slice(0, 50)
          : meta.displayName;
      const roleId = typeof msg.roleId === 'string' ? msg.roleId : undefined;
      room.liveRoleplay = enqueueRoleplayParticipant(room.liveRoleplay, {
        uid: targetUid,
        displayName: targetName,
        roleId,
      });
      await this.saveRoom(room);
      this.broadcast({ type: 'roleplay:update', liveRoleplay: room.liveRoleplay });
      return;
    }

    if (type === 'roleplay:queue:remove' && room.liveRoleplay) {
      const targetUid = manager && msg.uid ? String(msg.uid).trim().slice(0, 128) : meta.uid;
      if (!manager && targetUid !== meta.uid) return;
      room.liveRoleplay = removeRoleplayQueueEntry(room.liveRoleplay, targetUid);
      await this.saveRoom(room);
      this.broadcast({ type: 'roleplay:update', liveRoleplay: room.liveRoleplay });
      return;
    }

    if (type === 'roleplay:queue:reorder' && manager && room.liveRoleplay) {
      const targetUid = String(msg.uid || '').trim().slice(0, 128);
      const dir = msg.direction === 'UP' ? 'UP' : 'DOWN';
      room.liveRoleplay = reorderRoleplayQueue(room.liveRoleplay, targetUid, dir);
      await this.saveRoom(room);
      this.broadcast({ type: 'roleplay:update', liveRoleplay: room.liveRoleplay });
      return;
    }

    if ((type === 'roleplay:turn:next' || type === 'roleplay:turn:skip') && manager && room.liveRoleplay) {
      room.liveRoleplay = advanceRoleplayTurn(room.liveRoleplay, { skip: type === 'roleplay:turn:skip' });
      if (room.liveRoleplay.activeTurnUid && !room.allowedSpeakers.includes(room.liveRoleplay.activeTurnUid)) {
        room.allowedSpeakers.push(room.liveRoleplay.activeTurnUid);
      }
      await this.saveRoom(room);
      this.broadcast({
        type: 'roleplay:update',
        liveRoleplay: room.liveRoleplay,
        allowedSpeakers: [...room.allowedSpeakers],
        users: this.buildPresence(room),
      });
      return;
    }

    if (type === 'roleplay:rotate' && manager && room.liveRoleplay) {
      const lookup: Record<string, string> = {};
      for (const s of this.ctx.getWebSockets()) {
        const m = this.getMeta(s);
        if (m) lookup[m.uid] = m.displayName;
      }
      room.liveRoleplay = rotateRoleplayCast(room.liveRoleplay, lookup);
      for (const uid of Object.values(room.liveRoleplay.assignments)) {
        if (uid && !room.allowedSpeakers.includes(uid)) {
          room.allowedSpeakers.push(uid);
        }
      }
      await this.saveRoom(room);
      this.broadcast({
        type: 'roleplay:update',
        liveRoleplay: room.liveRoleplay,
        allowedSpeakers: [...room.allowedSpeakers],
        users: this.buildPresence(room),
      });
      return;
    }

    if (type === 'roleplay:twist' && manager && room.liveRoleplay) {
      const twistText = String(msg.twist || '').trim().slice(0, 180);
      room.liveRoleplay = { ...room.liveRoleplay, activeTwist: twistText, updatedAtMs: Date.now() };
      await this.saveRoom(room);
      this.broadcast({ type: 'roleplay:update', liveRoleplay: room.liveRoleplay });
      return;
    }

    if (type === 'roleplay:pause' && manager && room.liveRoleplay) {
      const nextStatus = room.liveRoleplay.status === 'PAUSED' ? 'ACTIVE' : 'PAUSED';
      room.liveRoleplay = { ...room.liveRoleplay, status: nextStatus, updatedAtMs: Date.now() };
      await this.saveRoom(room);
      this.broadcast({ type: 'roleplay:update', liveRoleplay: room.liveRoleplay });
      return;
    }

    if (type === 'roleplay:end' && manager) {
      room.liveRoleplay = null;
      await this.saveRoom(room);
      this.broadcast({ type: 'roleplay:update', liveRoleplay: null });
      return;
    }

    if (type === 'game:start' && manager) {
      const checked = sanitizeClassroomGameStartPayload(msg);
      if (!checked.ok) {
        this.sendError(ws, 'INVALID_GAME', checked.error);
        return;
      }
      const now = Date.now();
      const startNow = checked.startNow;
      room.liveGame = {
        gameId: checked.gameId,
        title: checked.title,
        gameKind: checked.gameKind,
        language: checked.language,
        pairs: checked.pairs,
        timeLimitSec: checked.timeLimitSec,
        seed: checked.seed,
        status: startNow ? 'ACTIVE' : 'LOBBY',
        startedAtMs: startNow ? now : 0,
        endsAtMs: startNow ? now + checked.timeLimitSec * 1000 : 0,
        hostUid: meta.uid,
        players: {},
        updatedAtMs: now,
      };
      await this.saveRoom(room);
      this.broadcast({ type: 'game:update', liveGame: room.liveGame });
      return;
    }

    if (type === 'game:begin' && manager && room.liveGame) {
      const now = Date.now();
      room.liveGame = {
        ...room.liveGame,
        status: 'ACTIVE',
        startedAtMs: now,
        endsAtMs: now + room.liveGame.timeLimitSec * 1000,
        updatedAtMs: now,
      };
      await this.saveRoom(room);
      this.broadcast({ type: 'game:update', liveGame: room.liveGame });
      return;
    }

    if (type === 'game:join' && room.liveGame && room.liveGame.status !== 'ENDED') {
      const existing = room.liveGame.players[meta.uid];
      if (!existing && Object.keys(room.liveGame.players).length >= MAX_LIVE_GAME_PLAYERS) {
        this.sendError(ws, 'GAME_FULL', 'This live game lobby is full.');
        return;
      }
      const now = Date.now();
      const playerState = sanitizeClassroomGameProgress(
        { totalSteps: Math.max(1, room.liveGame.pairs.length) },
        { uid: meta.uid, displayName: meta.displayName, nowMs: now },
        existing,
      );
      room.liveGame = {
        ...room.liveGame,
        players: { ...room.liveGame.players, [meta.uid]: playerState },
        updatedAtMs: now,
      };
      await this.saveRoom(room);
      this.broadcast({ type: 'game:update', liveGame: room.liveGame });
      return;
    }

    if (type === 'game:progress' && room.liveGame && room.liveGame.status === 'ACTIVE') {
      const existing = room.liveGame.players[meta.uid];
      if (!existing && Object.keys(room.liveGame.players).length >= MAX_LIVE_GAME_PLAYERS) {
        return;
      }
      const now = Date.now();
      const playerState = sanitizeClassroomGameProgress(
        msg,
        { uid: meta.uid, displayName: meta.displayName, nowMs: now },
        existing,
      );
      room.liveGame = {
        ...room.liveGame,
        players: { ...room.liveGame.players, [meta.uid]: playerState },
        updatedAtMs: now,
      };
      await this.saveRoom(room);
      this.broadcast({ type: 'game:update', liveGame: room.liveGame });
      return;
    }

    if (type === 'game:end' && manager && room.liveGame) {
      const now = Date.now();
      room.liveGame = { ...room.liveGame, status: 'ENDED', updatedAtMs: now };
      await this.saveRoom(room);
      this.broadcast({ type: 'game:update', liveGame: room.liveGame });
      return;
    }

    if (type === 'game:clear' && manager) {
      room.liveGame = null;
      await this.saveRoom(room);
      this.broadcast({ type: 'game:update', liveGame: null });
      return;
    }

    if (type === 'poll:create' && manager) {
      const checked = sanitizePollDraft({
        question: msg.question,
        options: msg.options,
        maxSelections: msg.maxSelections,
      });
      if (!checked.ok) {
        this.sendError(ws, 'INVALID_POLL', checked.error);
        return;
      }
      const poll: ClassroomPoll = {
        id: `poll_${Date.now().toString(36)}_${randomShortId()}`,
        question: checked.question,
        options: checked.options,
        votes: {},
        maxSelections: checked.maxSelections,
        multiVotes: {},
        closed: false,
        createdByUid: meta.uid,
        createdAtMs: Date.now(),
      };
      room.activePoll = poll;
      await this.saveRoom(room);
      this.broadcast({ type: 'poll:update', poll });
      return;
    }

    if (type === 'poll:vote') {
      const poll = room.activePoll;
      if (!poll || poll.closed) return;
      if (msg.pollId && String(msg.pollId) !== poll.id) return;
      const validIds = new Set(poll.options.map((o) => o.id));
      const maxSel = Math.max(1, Math.min(poll.options.length, Math.round(Number(poll.maxSelections) || 1)));
      const rawList = Array.isArray(msg.optionIds)
        ? msg.optionIds.map((v: unknown) => String(v || '').trim())
        : msg.optionId
          ? [String(msg.optionId).trim()]
          : [];
      const picked = Array.from(new Set<string>(rawList.filter((id: string) => validIds.has(id)))).slice(0, maxSel);
      if (picked.length === 0) return;
      const nextMulti = { ...(poll.multiVotes || {}) };
      nextMulti[meta.uid] = picked;
      poll.multiVotes = nextMulti;
      poll.votes = { ...poll.votes, [meta.uid]: picked[0] };
      room.activePoll = { ...poll };
      await this.saveRoom(room);
      this.broadcast({ type: 'poll:update', poll: room.activePoll });
      return;
    }

    if (type === 'poll:close' && manager) {
      if (!room.activePoll) return;
      room.activePoll = { ...room.activePoll, closed: true };
      await this.saveRoom(room);
      this.broadcast({ type: 'poll:update', poll: room.activePoll });
      return;
    }

    if (type === 'poll:clear' && manager) {
      room.activePoll = null;
      await this.saveRoom(room);
      this.broadcast({ type: 'poll:update', poll: null });
      return;
    }

    if (type === 'timer:start' && manager) {
      const now = Date.now();
      const addSec = Number(msg.addSeconds);
      if (Number.isFinite(addSec) && addSec > 0 && room.timer) {
        const currentRemaining = getRemainingTimerMs(room.timer, now);
        const nextRemaining = Math.min(3600_000, currentRemaining + Math.round(addSec) * 1000);
        room.timer = {
          ...room.timer,
          remainingMs: nextRemaining,
          endsAtMs: room.timer.paused ? 0 : now + nextRemaining,
          durationSec: Math.max(room.timer.durationSec, Math.ceil(nextRemaining / 1000)),
          updatedAtMs: now,
        };
      } else {
        const durationSec = clampTimerDurationSec(msg.durationSec);
        const label = String(msg.label || '').trim().slice(0, 48);
        room.timer = {
          id: `tmr_${now.toString(36)}_${randomShortId()}`,
          label,
          durationSec,
          endsAtMs: now + durationSec * 1000,
          remainingMs: durationSec * 1000,
          paused: false,
          startedByName: meta.displayName,
          updatedAtMs: now,
        };
      }
      await this.saveRoom(room);
      this.broadcast({ type: 'timer:update', timer: room.timer });
      return;
    }

    if (type === 'timer:pause' && manager) {
      if (!room.timer) return;
      const now = Date.now();
      if (room.timer.paused) {
        const rem = Math.max(1000, room.timer.remainingMs || 0);
        room.timer = { ...room.timer, paused: false, endsAtMs: now + rem, remainingMs: rem, updatedAtMs: now };
      } else {
        const rem = getRemainingTimerMs(room.timer, now);
        room.timer = { ...room.timer, paused: true, endsAtMs: 0, remainingMs: rem, updatedAtMs: now };
      }
      await this.saveRoom(room);
      this.broadcast({ type: 'timer:update', timer: room.timer });
      return;
    }

    if (type === 'timer:clear' && manager) {
      room.timer = null;
      await this.saveRoom(room);
      this.broadcast({ type: 'timer:update', timer: null });
      return;
    }

    if (type === 'reaction:send') {
      const emoji = sanitizeClassroomReaction(msg.emoji);
      if (!emoji) return;
      const now = Date.now();
      const prevAt = this.lastReactionAtByUid.get(meta.uid) || 0;
      if (now - prevAt < 320) return;
      this.lastReactionAtByUid.set(meta.uid, now);
      const reaction: ClassroomReaction = {
        id: `rx_${now.toString(36)}_${randomShortId()}`,
        emoji,
        senderUid: meta.uid,
        senderName: meta.displayName,
        createdAtMs: now,
      };
      this.broadcast({ type: 'reaction:burst', reaction });
      return;
    }

    if (type === 'chat:send') {
      const chatText = String(msg.text || '').trim().slice(0, 400);
      if (!chatText) return;
      const entry: ClassroomChatEntry = {
        id: `msg_${Date.now().toString(36)}_${randomShortId()}`,
        senderUid: meta.uid,
        senderName: meta.displayName,
        senderRole: meta.role,
        text: chatText,
        createdAtMs: Date.now(),
      };
      room.chat = [...room.chat.slice(-(MAX_CHAT_HISTORY - 1)), entry];
      await this.saveRoom(room);
      this.broadcast({ type: 'chat:message', entry });
    }
  }

  async webSocketClose(ws: DurableWebSocketLike, code?: number, reason?: string): Promise<void> {
    const meta = this.getMeta(ws);
    try {
      ws.close(code || 1000, reason || '');
    } catch {
      // ignore
    }
    if (!meta || this.closed) return;
    // Skip cleanup if another active socket already replaced this UID (multi-tab / reconnect)
    const stillConnected = this.ctx.getWebSockets().some((other) => {
      if (other === ws) return false;
      if (typeof other.readyState === 'number' && other.readyState !== 1) return false;
      const om = this.getMeta(other);
      return Boolean(om && om.uid === meta.uid);
    });
    if (stillConnected) return;
    const room = await this.loadRoom(meta.chamberId, meta.sessionId);
    delete room.raisedHands[meta.uid];
    await this.saveRoom(room);
    this.broadcast({ type: 'presence:update', users: this.buildPresence(room) }, meta.uid);
  }

  async webSocketError(ws: DurableWebSocketLike): Promise<void> {
    await this.webSocketClose(ws, 1011, 'Socket error');
  }
}
