import firebaseConfig from './firebase-applet-config.json';
import type {
  BoardStroke,
  ClassroomChatEntry,
  ClassroomPresenceUser,
  ClassroomSnapshot,
  TutorMemberRole,
} from './src/types/tutor.ts';
import {
  MAX_BOARD_STROKES,
  applyStrokeAdd,
  applyStrokeRemove,
} from './src/utils/tutorChamber.ts';

type SecretBinding = string | { get?: () => Promise<string | null> } | undefined;

interface DurableObjectStubLike {
  fetch: (request: Request | string, init?: RequestInit) => Promise<Response>;
}

export interface DurableObjectNamespaceLike {
  idFromName: (name: string) => unknown;
  get: (id: unknown) => DurableObjectStubLike;
}

export interface TutorWorkerEnv {
  DAILY_API_KEY?: SecretBinding;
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
  studentCanWrite: boolean;
  openMic: boolean;
  activeQuizId: string;
  raisedHands: Record<string, { displayName: string; atMs: number }>;
  allowedSpeakers: string[];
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

async function resolveDailyApiKey(env: TutorWorkerEnv): Promise<string> {
  const fromEnv = await resolveSecretValue(env?.DAILY_API_KEY);
  if (fromEnv) return fromEnv;
  const procEnv = (globalThis as any)?.process?.env;
  if (procEnv?.DAILY_API_KEY) {
    return String(procEnv.DAILY_API_KEY).trim();
  }
  return '';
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

async function fetchGoogleJwks(): Promise<GoogleJwk[]> {
  if (cachedJwks && Date.now() < cachedJwks.expiresAtMs) {
    return cachedJwks.keys;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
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

    const jwks = await fetchGoogleJwks();
    const jwk = jwks.find((k) => k.kid === header.kid);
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

function sanitizeDailyRoomName(chamberId: string, sessionId: string): string {
  const raw = `lc-${chamberId}-${sessionId}`.toLowerCase().replace(/[^a-z0-9-]/g, '-');
  return raw.slice(0, 64).replace(/-+$/, '') || 'lc-chamber';
}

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

  const base = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents`;
  const headers = { Authorization: `Bearer ${idToken}` };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const chamberRes = await fetch(`${base}/tutor_chambers/${encodeURIComponent(chamberId)}`, {
      method: 'GET',
      headers,
      signal: controller.signal,
    });
    if (chamberRes.ok) {
      const chamberDoc = (await chamberRes.json()) as { fields?: Record<string, any> };
      const ownerUid = readFirestoreString(chamberDoc.fields, 'ownerUid');
      if (ownerUid === user.uid) {
        return {
          authorized: true,
          role: 'TUTOR',
          displayName: readFirestoreString(chamberDoc.fields, 'ownerName') || user.name,
        };
      }
    }

    const enrollRes = await fetch(
      `${base}/tutor_chambers/${encodeURIComponent(chamberId)}/enrollments/${encodeURIComponent(user.uid)}`,
      { method: 'GET', headers, signal: controller.signal },
    );
    if (!enrollRes.ok) {
      return {
        authorized: false,
        role: 'STUDENT',
        displayName: user.name,
        reason: enrollRes.status === 403 ? 'not_enrolled' : 'chamber_unavailable',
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

async function ensureDailyRoom(roomName: string, apiKey: string): Promise<{ url: string; name: string }> {
  const exp = Math.floor(Date.now() / 1000) + 60 * 60 * 4;
  const getRes = await fetch(`https://api.daily.co/v1/rooms/${encodeURIComponent(roomName)}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${apiKey}` },
  });
  if (getRes.ok) {
    const data = (await getRes.json()) as { url?: string; name?: string };
    if (data.url && data.name) return { url: data.url, name: data.name };
  }

  const createRes = await fetch('https://api.daily.co/v1/rooms', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: roomName,
      privacy: 'private',
      properties: {
        exp,
        max_participants: 60,
        enable_chat: false,
        enable_screenshare: false,
        enable_knocking: false,
        start_video_off: true,
        start_audio_off: true,
        eject_at_room_exp: true,
      },
    }),
  });
  if (!createRes.ok) {
    const errText = await createRes.text().catch(() => '');
    throw new Error(`Daily room creation failed (${createRes.status}): ${errText.slice(0, 160)}`);
  }
  const created = (await createRes.json()) as { url?: string; name?: string };
  if (!created.url || !created.name) {
    throw new Error('Daily room response missing URL');
  }
  return { url: created.url, name: created.name };
}

async function mintDailyMeetingToken(params: {
  roomName: string;
  apiKey: string;
  userId: string;
  userName: string;
  isOwner: boolean;
}): Promise<string> {
  const exp = Math.floor(Date.now() / 1000) + 60 * 60 * 2;
  const res = await fetch('https://api.daily.co/v1/meeting-tokens', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      properties: {
        room_name: params.roomName,
        user_id: params.userId,
        user_name: params.userName.slice(0, 50),
        is_owner: params.isOwner,
        start_video_off: true,
        start_audio_off: !params.isOwner,
        enable_screenshare: false,
        exp,
      },
    }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Daily token mint failed (${res.status}): ${errText.slice(0, 160)}`);
  }
  const data = (await res.json()) as { token?: string };
  if (!data.token) throw new Error('Daily token response missing token');
  return data.token;
}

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
    const apiKey = await resolveDailyApiKey(env);
    return tutorJsonResponse(request, {
      provider: 'daily',
      configured: Boolean(apiKey),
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

    const apiKey = await resolveDailyApiKey(env);
    if (!apiKey) {
      return tutorJsonResponse(request, {
        audioConfigured: false,
        code: 'AUDIO_NOT_CONFIGURED',
        message:
          'Live board & chat are ready. Set DAILY_API_KEY in Worker Secrets to enable 10+ student audio.',
      });
    }

    try {
      const roomName = sanitizeDailyRoomName(chamberId, sessionId);
      const dailyRoom = await ensureDailyRoom(roomName, apiKey);
      const token = await mintDailyMeetingToken({
        roomName: dailyRoom.name,
        apiKey,
        userId: user.uid,
        userName: access.displayName,
        isOwner: true,
      });
      return tutorJsonResponse(request, {
        audioConfigured: true,
        roomUrl: dailyRoom.url,
        roomName: dailyRoom.name,
        token,
      });
    } catch (err) {
      return tutorJsonResponse(
        request,
        {
          audioConfigured: false,
          error: err instanceof Error ? err.message : 'Unable to start audio room.',
        },
        502,
      );
    }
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

    const apiKey = await resolveDailyApiKey(env);
    if (!apiKey) {
      return tutorJsonResponse(
        request,
        {
          audioConfigured: false,
          code: 'AUDIO_NOT_CONFIGURED',
          error: 'Audio SFU key (DAILY_API_KEY) is not configured in Worker Secrets yet.',
        },
        503,
      );
    }

    try {
      const roomName = sanitizeDailyRoomName(chamberId, sessionId);
      const dailyRoom = await ensureDailyRoom(roomName, apiKey);
      const token = await mintDailyMeetingToken({
        roomName: dailyRoom.name,
        apiKey,
        userId: user.uid,
        userName: access.displayName,
        isOwner: isManagerRole(access.role),
      });
      return tutorJsonResponse(request, {
        audioConfigured: true,
        roomUrl: dailyRoom.url,
        roomName: dailyRoom.name,
        token,
        role: access.role,
      });
    } catch (err) {
      return tutorJsonResponse(
        request,
        {
          audioConfigured: false,
          error: err instanceof Error ? err.message : 'Unable to issue audio token.',
        },
        502,
      );
    }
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

    const apiKey = await resolveDailyApiKey(env);
    if (apiKey) {
      const roomName = sanitizeDailyRoomName(chamberId, sessionId);
      fetch(`https://api.daily.co/v1/rooms/${encodeURIComponent(roomName)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${apiKey}` },
      }).catch(() => {});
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
        studentCanWrite: Boolean(stored.studentCanWrite),
        openMic: Boolean(stored.openMic),
        activeQuizId: String(stored.activeQuizId || ''),
        raisedHands: stored.raisedHands && typeof stored.raisedHands === 'object' ? stored.raisedHands : {},
        allowedSpeakers: Array.isArray(stored.allowedSpeakers) ? stored.allowedSpeakers : [],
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
      studentCanWrite: false,
      openMic: false,
      activeQuizId: '',
      raisedHands: {},
      allowedSpeakers: [],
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

  private buildSnapshot(room: PersistedRoomState): ClassroomSnapshot {
    return {
      chamberId: room.chamberId,
      sessionId: room.sessionId,
      sharedNotes: room.sharedNotes,
      strokes: room.strokes,
      studentCanWrite: room.studentCanWrite,
      openMic: room.openMic,
      activeQuizId: room.activeQuizId,
      raisedHands: { ...room.raisedHands },
      allowedSpeakers: [...room.allowedSpeakers],
      chat: room.chat.slice(-MAX_CHAT_HISTORY),
      updatedAtMs: room.updatedAtMs,
    };
  }

  private buildPresence(room: PersistedRoomState): ClassroomPresenceUser[] {
    const byUid = new Map<string, SocketAttachment>();
    for (const ws of this.ctx.getWebSockets()) {
      const meta = this.getMeta(ws);
      if (meta) byUid.set(meta.uid, meta);
    }
    const speakers = new Set(room.allowedSpeakers);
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
        this.sendError(ws, 'FORBIDDEN', 'Only approved chamber members can join this live session.');
        return;
      }

      const room = await this.loadRoom(chamberId, sessionId);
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
          snapshot: this.buildSnapshot(room),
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
    const canWrite = manager || room.studentCanWrite;

    if (type === 'sync:request') {
      ws.send(
        JSON.stringify({
          type: 'init',
          snapshot: this.buildSnapshot(room),
          users: this.buildPresence(room),
          selfRole: meta.role,
        }),
      );
      return;
    }

    if (type === 'stroke:add') {
      if (!canWrite) {
        this.sendError(ws, 'WRITE_LOCKED', 'The tutor has locked whiteboard drawing for students.');
        return;
      }
      const s = msg.stroke as Partial<BoardStroke> | undefined;
      if (!s || typeof s.id !== 'string' || !Array.isArray(s.points) || s.points.length < 2) {
        return;
      }
      const safeStroke: BoardStroke = {
        id: s.id.slice(0, 80),
        authorUid: meta.uid,
        authorName: meta.displayName,
        tool: s.tool === 'highlighter' || s.tool === 'eraser' ? s.tool : 'pen',
        color:
          typeof s.color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(s.color)
            ? s.color
            : '#563AE4',
        width: Math.max(1, Math.min(40, Number(s.width) || 4)),
        points: s.points
          .slice(0, 1200)
          .map((n) => (Number.isFinite(Number(n)) ? Math.round(Number(n) * 10) / 10 : 0)),
        createdAtMs: Date.now(),
      };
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
      room.strokes = [];
      await this.saveRoom(room);
      this.broadcast({ type: 'board:cleared' });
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
      meta.muted = Boolean(msg.muted);
      meta.speaking = !meta.muted && Boolean(msg.speaking);
      ws.serializeAttachment(meta);
      this.broadcast({ type: 'presence:update', users: this.buildPresence(room) });
      return;
    }

    if (type === 'studentWrite:toggle' && manager) {
      room.studentCanWrite = Boolean(msg.enabled);
      await this.saveRoom(room);
      this.broadcast({ type: 'studentWrite:update', enabled: room.studentCanWrite });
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
    const room = await this.loadRoom(meta.chamberId, meta.sessionId);
    delete room.raisedHands[meta.uid];
    await this.saveRoom(room);
    this.broadcast({ type: 'presence:update', users: this.buildPresence(room) }, meta.uid);
  }

  async webSocketError(ws: DurableWebSocketLike): Promise<void> {
    await this.webSocketClose(ws, 1011, 'Socket error');
  }
}
