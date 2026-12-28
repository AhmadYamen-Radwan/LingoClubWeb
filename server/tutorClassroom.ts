import crypto from 'node:crypto';
import fs from 'node:fs';
import type http from 'node:http';
import path from 'node:path';
import type { Express, Request, Response } from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import type {
  BoardStroke,
  ClassroomChatEntry,
  ClassroomPresenceUser,
  ClassroomSnapshot,
  TutorMemberRole,
} from '../src/types/tutor.ts';
import {
  MAX_BOARD_STROKES,
  applyStrokeAdd,
  applyStrokeRemove,
} from '../src/utils/tutorChamber.ts';

interface FirebaseConfigLite {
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

interface SocketClientMeta {
  ws: WebSocket;
  roomKey: string;
  chamberId: string;
  sessionId: string;
  uid: string;
  displayName: string;
  role: TutorMemberRole;
  muted: boolean;
  speaking: boolean;
}

interface LiveRoomState {
  chamberId: string;
  sessionId: string;
  sharedNotes: string;
  strokes: BoardStroke[];
  studentCanWrite: boolean;
  openMic: boolean;
  activeQuizId: string;
  raisedHands: Record<string, { displayName: string; atMs: number }>;
  allowedSpeakers: Set<string>;
  chat: ClassroomChatEntry[];
  clients: Map<string, SocketClientMeta>;
  updatedAtMs: number;
}

const VALID_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const MAX_CHAT_HISTORY = 100;
const MAX_NOTES_LENGTH = 12_000;
const MAX_WS_PAYLOAD_BYTES = 64 * 1024;
const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let cachedCerts: { certs: Record<string, string>; expiresAtMs: number } | null = null;
const liveRooms = new Map<string, LiveRoomState>();

function readFirebaseConfig(rootDir: string): FirebaseConfigLite | null {
  try {
    const cfgPath = path.join(rootDir, 'firebase-applet-config.json');
    if (!fs.existsSync(cfgPath)) return null;
    return JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as FirebaseConfigLite;
  } catch {
    return null;
  }
}

function getDailyApiKey(): string {
  return String(process.env.DAILY_API_KEY || '').trim();
}

function sanitizeDailyRoomName(chamberId: string, sessionId: string): string {
  const raw = `lc-${chamberId}-${sessionId}`.toLowerCase().replace(/[^a-z0-9-]/g, '-');
  return raw.slice(0, 64).replace(/-+$/, '') || 'lc-chamber';
}

function base64UrlToBuffer(input: string): Buffer {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64');
}

async function fetchGoogleCerts(): Promise<Record<string, string>> {
  if (cachedCerts && Date.now() < cachedCerts.expiresAtMs) {
    return cachedCerts.certs;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(GOOGLE_CERTS_URL, { signal: controller.signal });
    if (!res.ok) throw new Error(`Cert fetch failed: ${res.status}`);
    const certs = (await res.json()) as Record<string, string>;
    const cc = res.headers.get('cache-control') || '';
    const maxAgeMatch = /max-age=(\d+)/i.exec(cc);
    const maxAgeSec = maxAgeMatch ? Math.max(60, Math.min(3600, Number(maxAgeMatch[1]))) : 900;
    cachedCerts = { certs, expiresAtMs: Date.now() + maxAgeSec * 1000 };
    return certs;
  } finally {
    clearTimeout(timer);
  }
}

async function verifyFirebaseIdToken(token: string, projectId: string): Promise<VerifiedUser | null> {
  if (!token || !projectId) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const header = JSON.parse(base64UrlToBuffer(parts[0]).toString('utf8')) as {
      alg?: string;
      kid?: string;
    };
    if (header.alg !== 'RS256' || !header.kid) return null;

    const certs = await fetchGoogleCerts();
    const cert = certs[header.kid];
    if (!cert) return null;

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${parts[0]}.${parts[1]}`);
    verifier.end();
    const sigOk = verifier.verify(cert, base64UrlToBuffer(parts[2]));
    if (!sigOk) return null;

    const payload = JSON.parse(base64UrlToBuffer(parts[1]).toString('utf8')) as {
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

function getOrCreateRoom(chamberId: string, sessionId: string): LiveRoomState {
  const key = `${chamberId}:${sessionId}`;
  const existing = liveRooms.get(key);
  if (existing) return existing;
  const fresh: LiveRoomState = {
    chamberId,
    sessionId,
    sharedNotes: '',
    strokes: [],
    studentCanWrite: false,
    openMic: false,
    activeQuizId: '',
    raisedHands: {},
    allowedSpeakers: new Set(),
    chat: [],
    clients: new Map(),
    updatedAtMs: Date.now(),
  };
  liveRooms.set(key, fresh);
  return fresh;
}

function buildSnapshot(room: LiveRoomState): ClassroomSnapshot {
  return {
    chamberId: room.chamberId,
    sessionId: room.sessionId,
    sharedNotes: room.sharedNotes,
    strokes: room.strokes,
    studentCanWrite: room.studentCanWrite,
    openMic: room.openMic,
    activeQuizId: room.activeQuizId,
    raisedHands: { ...room.raisedHands },
    allowedSpeakers: Array.from(room.allowedSpeakers),
    chat: room.chat.slice(-MAX_CHAT_HISTORY),
    updatedAtMs: room.updatedAtMs,
  };
}

function buildPresence(room: LiveRoomState): ClassroomPresenceUser[] {
  return Array.from(room.clients.values()).map((c) => {
    const hand = room.raisedHands[c.uid];
    const isManager = c.role === 'TUTOR' || c.role === 'CO_HOST';
    return {
      uid: c.uid,
      displayName: c.displayName,
      role: c.role,
      handRaised: Boolean(hand),
      handRaisedAtMs: hand?.atMs || 0,
      canSpeak: isManager || room.openMic || room.allowedSpeakers.has(c.uid),
      muted: c.muted,
      speaking: c.speaking,
    };
  });
}

function broadcast(room: LiveRoomState, payload: unknown, exceptUid?: string): void {
  const raw = JSON.stringify(payload);
  for (const client of room.clients.values()) {
    if (exceptUid && client.uid === exceptUid) continue;
    if (client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(raw);
    }
  }
}

function isManagerRole(role: TutorMemberRole): boolean {
  return role === 'TUTOR' || role === 'CO_HOST';
}

function extractBearerToken(req: Request): string {
  const authHeader = String(req.headers.authorization || '');
  if (!authHeader.startsWith('Bearer ')) return '';
  return authHeader.slice(7).trim();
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

export function registerTutorClassroomRoutes(app: Express, rootDir: string): void {
  app.use('/api/tutor', (_req, res, next) => {
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    next();
  });

  app.get('/api/tutor/audio-status', (_req: Request, res: Response) => {
    res.json({
      provider: 'daily',
      configured: Boolean(getDailyApiKey()),
    });
  });

  app.post('/api/tutor/session/start', async (req: Request, res: Response) => {
    const chamberId = String(req.body?.chamberId || '').trim();
    const sessionId = String(req.body?.sessionId || '').trim();
    if (!VALID_ID_RE.test(chamberId) || !VALID_ID_RE.test(sessionId)) {
      res.status(400).json({ error: 'Invalid chamber or session ID.' });
      return;
    }

    const cfg = readFirebaseConfig(rootDir);
    const idToken = extractBearerToken(req);
    const user = cfg?.projectId ? await verifyFirebaseIdToken(idToken, cfg.projectId) : null;
    if (!user || !cfg) {
      res.status(401).json({ error: 'Sign in with Google to start a live classroom session.' });
      return;
    }

    const access = await verifyChamberAccessViaFirestore(cfg, idToken, user, chamberId);
    if (!access.authorized || !isManagerRole(access.role)) {
      res.status(403).json({ error: 'Only the chamber tutor or co-host can start a live session.' });
      return;
    }

    const room = getOrCreateRoom(chamberId, sessionId);
    if (typeof req.body?.initialNotes === 'string') {
      room.sharedNotes = req.body.initialNotes.slice(0, MAX_NOTES_LENGTH);
    }
    if (typeof req.body?.studentCanWrite === 'boolean') {
      room.studentCanWrite = req.body.studentCanWrite;
    }
    room.updatedAtMs = Date.now();

    const apiKey = getDailyApiKey();
    if (!apiKey) {
      res.json({
        audioConfigured: false,
        code: 'AUDIO_NOT_CONFIGURED',
        message: 'Live board & chat are ready. Set DAILY_API_KEY in server secrets to enable 10+ student audio.',
      });
      return;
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
      res.json({
        audioConfigured: true,
        roomUrl: dailyRoom.url,
        roomName: dailyRoom.name,
        token,
      });
    } catch (err) {
      res.status(502).json({
        audioConfigured: false,
        error: err instanceof Error ? err.message : 'Unable to start audio room.',
      });
    }
  });

  app.post('/api/tutor/session/token', async (req: Request, res: Response) => {
    const chamberId = String(req.body?.chamberId || '').trim();
    const sessionId = String(req.body?.sessionId || '').trim();
    if (!VALID_ID_RE.test(chamberId) || !VALID_ID_RE.test(sessionId)) {
      res.status(400).json({ error: 'Invalid chamber or session ID.' });
      return;
    }

    const cfg = readFirebaseConfig(rootDir);
    const idToken = extractBearerToken(req);
    const user = cfg?.projectId ? await verifyFirebaseIdToken(idToken, cfg.projectId) : null;
    if (!user || !cfg) {
      res.status(401).json({ error: 'Sign in with Google to join the live audio session.' });
      return;
    }

    const access = await verifyChamberAccessViaFirestore(cfg, idToken, user, chamberId);
    if (!access.authorized) {
      res.status(403).json({
        error:
          access.reason === 'pending_approval'
            ? 'Your request is still waiting for tutor approval.'
            : 'Only approved chamber members can join this audio session.',
      });
      return;
    }

    const apiKey = getDailyApiKey();
    if (!apiKey) {
      res.status(503).json({
        audioConfigured: false,
        code: 'AUDIO_NOT_CONFIGURED',
        error: 'Audio SFU key (DAILY_API_KEY) is not configured on the server yet.',
      });
      return;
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
      res.json({
        audioConfigured: true,
        roomUrl: dailyRoom.url,
        roomName: dailyRoom.name,
        token,
        role: access.role,
      });
    } catch (err) {
      res.status(502).json({
        audioConfigured: false,
        error: err instanceof Error ? err.message : 'Unable to issue audio token.',
      });
    }
  });

  app.post('/api/tutor/session/end', async (req: Request, res: Response) => {
    const chamberId = String(req.body?.chamberId || '').trim();
    const sessionId = String(req.body?.sessionId || '').trim();
    if (!VALID_ID_RE.test(chamberId) || !VALID_ID_RE.test(sessionId)) {
      res.status(400).json({ error: 'Invalid chamber or session ID.' });
      return;
    }

    const cfg = readFirebaseConfig(rootDir);
    const idToken = extractBearerToken(req);
    const user = cfg?.projectId ? await verifyFirebaseIdToken(idToken, cfg.projectId) : null;
    if (!user || !cfg) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const access = await verifyChamberAccessViaFirestore(cfg, idToken, user, chamberId);
    if (!access.authorized || !isManagerRole(access.role)) {
      res.status(403).json({ error: 'Only the tutor or co-host can end the session.' });
      return;
    }

    const key = `${chamberId}:${sessionId}`;
    const room = liveRooms.get(key);
    if (room) {
      broadcast(room, { type: 'session:ended', endedAtMs: Date.now() });
      liveRooms.delete(key);
    }

    const apiKey = getDailyApiKey();
    if (apiKey) {
      const roomName = sanitizeDailyRoomName(chamberId, sessionId);
      fetch(`https://api.daily.co/v1/rooms/${encodeURIComponent(roomName)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${apiKey}` },
      }).catch(() => {});
    }

    res.json({ ok: true });
  });
}

export function attachTutorWebSocketServer(server: http.Server, rootDir: string): void {
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_WS_PAYLOAD_BYTES });

  server.on('upgrade', (req, socket, head) => {
    try {
      const reqUrl = new URL(req.url || '/', 'http://localhost');
      if (reqUrl.pathname !== '/ws/tutor') {
        return;
      }
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    } catch {
      socket.destroy();
    }
  });

  wss.on('connection', (ws) => {
    let clientMeta: SocketClientMeta | null = null;

    const sendError = (code: string, message: string) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'error', code, message }));
      }
    };

    ws.on('message', async (rawData) => {
      let msg: Record<string, any>;
      try {
        msg = JSON.parse(String(rawData)) as Record<string, any>;
      } catch {
        sendError('BAD_JSON', 'Invalid message format.');
        return;
      }

      const type = String(msg.type || '');

      if (type === 'join') {
        const chamberId = String(msg.chamberId || '').trim();
        const sessionId = String(msg.sessionId || '').trim();
        const idToken = String(msg.idToken || '').trim();
        if (!VALID_ID_RE.test(chamberId) || !VALID_ID_RE.test(sessionId)) {
          sendError('INVALID_ROOM', 'Invalid chamber or session identifier.');
          return;
        }

        const cfg = readFirebaseConfig(rootDir);
        const user = cfg?.projectId ? await verifyFirebaseIdToken(idToken, cfg.projectId) : null;
        if (!user || !cfg) {
          sendError('UNAUTHORIZED', 'Valid Firebase sign-in required for live classroom sync.');
          return;
        }

        const access = await verifyChamberAccessViaFirestore(cfg, idToken, user, chamberId);
        if (!access.authorized) {
          sendError('FORBIDDEN', 'Only approved chamber members can join this live session.');
          return;
        }

        if (clientMeta) {
          const prevRoom = liveRooms.get(clientMeta.roomKey);
          if (prevRoom) {
            prevRoom.clients.delete(clientMeta.uid);
            broadcast(prevRoom, { type: 'presence:update', users: buildPresence(prevRoom) });
          }
        }

        const room = getOrCreateRoom(chamberId, sessionId);
        const roomKey = `${chamberId}:${sessionId}`;
        clientMeta = {
          ws,
          roomKey,
          chamberId,
          sessionId,
          uid: user.uid,
          displayName: String(msg.displayName || access.displayName || user.name).trim().slice(0, 50) || access.displayName,
          role: access.role,
          muted: !isManagerRole(access.role),
          speaking: false,
        };
        room.clients.set(user.uid, clientMeta);

        ws.send(
          JSON.stringify({
            type: 'init',
            snapshot: buildSnapshot(room),
            users: buildPresence(room),
            selfRole: access.role,
          }),
        );
        broadcast(room, { type: 'presence:update', users: buildPresence(room) }, user.uid);
        return;
      }

      if (!clientMeta) {
        sendError('NOT_JOINED', 'Join the room first.');
        return;
      }

      const room = liveRooms.get(clientMeta.roomKey);
      if (!room) {
        sendError('ROOM_CLOSED', 'This live session has ended.');
        return;
      }

      const isManager = isManagerRole(clientMeta.role);
      const canWrite = isManager || room.studentCanWrite;

      if (type === 'sync:request') {
        ws.send(
          JSON.stringify({
            type: 'init',
            snapshot: buildSnapshot(room),
            users: buildPresence(room),
            selfRole: clientMeta.role,
          }),
        );
        return;
      }

      if (type === 'stroke:add') {
        if (!canWrite) {
          sendError('WRITE_LOCKED', 'The tutor has locked whiteboard drawing for students.');
          return;
        }
        const s = msg.stroke as Partial<BoardStroke> | undefined;
        if (!s || typeof s.id !== 'string' || !Array.isArray(s.points) || s.points.length < 2) {
          return;
        }
        const safeStroke: BoardStroke = {
          id: s.id.slice(0, 80),
          authorUid: clientMeta.uid,
          authorName: clientMeta.displayName,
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
          room.updatedAtMs = Date.now();
          broadcast(room, { type: 'stroke:add', stroke: safeStroke }, clientMeta.uid);
        }
        return;
      }

      if (type === 'stroke:undo') {
        const strokeId = String(msg.strokeId || '').slice(0, 80);
        const target = room.strokes.find((st) => st.id === strokeId);
        if (!target) return;
        if (!isManager && target.authorUid !== clientMeta.uid) return;
        room.strokes = applyStrokeRemove(room.strokes, strokeId);
        room.updatedAtMs = Date.now();
        broadcast(room, { type: 'stroke:removed', strokeId });
        return;
      }

      if (type === 'board:clear') {
        if (!isManager) return;
        room.strokes = [];
        room.updatedAtMs = Date.now();
        broadcast(room, { type: 'board:cleared' });
        return;
      }

      if (type === 'note:patch') {
        if (!canWrite) return;
        const text = String(msg.sharedNotes ?? '').slice(0, MAX_NOTES_LENGTH);
        room.sharedNotes = text;
        room.updatedAtMs = Date.now();
        broadcast(room, { type: 'note:patch', sharedNotes: text, authorName: clientMeta.displayName }, clientMeta.uid);
        return;
      }

      if (type === 'hand:toggle') {
        const targetUid = isManager && typeof msg.targetUid === 'string' ? msg.targetUid : clientMeta.uid;
        if (msg.raised === false || (msg.raised === undefined && room.raisedHands[targetUid])) {
          delete room.raisedHands[targetUid];
        } else {
          const targetClient = room.clients.get(targetUid);
          room.raisedHands[targetUid] = {
            displayName: targetClient?.displayName || clientMeta.displayName,
            atMs: Date.now(),
          };
        }
        room.updatedAtMs = Date.now();
        broadcast(room, {
          type: 'presence:update',
          users: buildPresence(room),
          raisedHands: room.raisedHands,
        });
        return;
      }

      if (type === 'speaker:promote' && isManager) {
        const targetUid = String(msg.targetUid || '').trim();
        if (targetUid) {
          room.allowedSpeakers.add(targetUid);
          delete room.raisedHands[targetUid];
          room.updatedAtMs = Date.now();
          broadcast(room, {
            type: 'stage:update',
            allowedSpeakers: Array.from(room.allowedSpeakers),
            raisedHands: room.raisedHands,
            users: buildPresence(room),
          });
        }
        return;
      }

      if (type === 'speaker:demote' && isManager) {
        const targetUid = String(msg.targetUid || '').trim();
        if (targetUid) {
          room.allowedSpeakers.delete(targetUid);
          room.updatedAtMs = Date.now();
          broadcast(room, {
            type: 'stage:update',
            allowedSpeakers: Array.from(room.allowedSpeakers),
            users: buildPresence(room),
          });
          broadcast(room, { type: 'audio:force-mute', targetUid });
        }
        return;
      }

      if (type === 'mute:all' && isManager) {
        for (const c of room.clients.values()) {
          if (!isManagerRole(c.role)) {
            c.muted = true;
            c.speaking = false;
          }
        }
        broadcast(room, { type: 'audio:mute-all', byUid: clientMeta.uid });
        broadcast(room, { type: 'presence:update', users: buildPresence(room) });
        return;
      }

      if (type === 'audio:state') {
        clientMeta.muted = Boolean(msg.muted);
        clientMeta.speaking = !clientMeta.muted && Boolean(msg.speaking);
        broadcast(room, { type: 'presence:update', users: buildPresence(room) });
        return;
      }

      if (type === 'studentWrite:toggle' && isManager) {
        room.studentCanWrite = Boolean(msg.enabled);
        room.updatedAtMs = Date.now();
        broadcast(room, { type: 'studentWrite:update', enabled: room.studentCanWrite });
        return;
      }

      if (type === 'openMic:toggle' && isManager) {
        room.openMic = Boolean(msg.enabled);
        room.updatedAtMs = Date.now();
        broadcast(room, {
          type: 'openMic:update',
          enabled: room.openMic,
          users: buildPresence(room),
        });
        return;
      }

      if (type === 'quiz:push' && isManager) {
        room.activeQuizId = String(msg.quizId || '').slice(0, 128);
        room.updatedAtMs = Date.now();
        broadcast(room, { type: 'quiz:push', quizId: room.activeQuizId });
        return;
      }

      if (type === 'chat:send') {
        const text = String(msg.text || '').trim().slice(0, 400);
        if (!text) return;
        const entry: ClassroomChatEntry = {
          id: `msg_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
          senderUid: clientMeta.uid,
          senderName: clientMeta.displayName,
          senderRole: clientMeta.role,
          text,
          createdAtMs: Date.now(),
        };
        room.chat = [...room.chat.slice(-(MAX_CHAT_HISTORY - 1)), entry];
        room.updatedAtMs = Date.now();
        broadcast(room, { type: 'chat:message', entry });
      }
    });

    ws.on('close', () => {
      if (!clientMeta) return;
      const room = liveRooms.get(clientMeta.roomKey);
      if (!room) return;
      room.clients.delete(clientMeta.uid);
      delete room.raisedHands[clientMeta.uid];
      broadcast(room, { type: 'presence:update', users: buildPresence(room) });
    });
  });
}
