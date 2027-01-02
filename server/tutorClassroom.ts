import crypto from 'node:crypto';
import fs from 'node:fs';
import type http from 'node:http';
import path from 'node:path';
import type { Express, Request, Response } from 'express';
import { WebSocket, WebSocketServer } from 'ws';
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
} from '../src/types/tutor.ts';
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
  sanitizeBoardStroke,
  sanitizeClassroomReaction,
  sanitizePollDraft,
  sanitizeTutorRoleplayDraft,
} from '../src/utils/tutorChamber.ts';
import {
  buildAgoraRtcToken006,
  sanitizeAgoraChannelName,
} from '../src/utils/agoraToken.ts';
import {
  MAX_LIVE_GAME_PLAYERS,
  sanitizeClassroomGameProgress,
  sanitizeClassroomGameStartPayload,
} from '../src/utils/chamberGames.ts';
import {
  reorderPlaylistItem,
  sanitizeLiveQuizForViewer,
  sanitizePlaylistItem,
  sanitizePlaylistItems,
  sanitizeSelectedIndices,
  upsertPlaylistItem,
} from '../src/utils/classroomPlaylist.ts';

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
  allowedSpeakers: Set<string>;
  allowedWriters: Set<string>;
  chat: ClassroomChatEntry[];
  clients: Map<string, SocketClientMeta>;
  lastReactionAtByUid: Map<string, number>;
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

function getAgoraCreds(): { appId: string; appCertificate: string } {
  return {
    appId: String(process.env.AGORA_APP_ID || '').trim(),
    appCertificate: String(process.env.AGORA_APP_CERTIFICATE || '').trim(),
  };
}

function base64UrlToBuffer(input: string): Buffer {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64');
}

async function fetchGoogleCerts(forceRefresh = false): Promise<Record<string, string>> {
  if (!forceRefresh && cachedCerts && Date.now() < cachedCerts.expiresAtMs) {
    return cachedCerts.certs;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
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

    let certs = await fetchGoogleCerts(false);
    let cert = certs[header.kid];
    if (!cert) {
      // Handle Google key rotation gracefully once
      certs = await fetchGoogleCerts(true);
      cert = certs[header.kid];
    }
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

function getOrCreateRoom(chamberId: string, sessionId: string): LiveRoomState {
  const key = `${chamberId}:${sessionId}`;
  const existing = liveRooms.get(key);
  if (existing) return existing;
  const fresh: LiveRoomState = {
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
    allowedSpeakers: new Set(),
    allowedWriters: new Set(),
    chat: [],
    clients: new Map(),
    lastReactionAtByUid: new Map(),
    updatedAtMs: Date.now(),
  };
  liveRooms.set(key, fresh);
  return fresh;
}

function buildSnapshot(room: LiveRoomState, viewerUid = '', isManager = true): ClassroomSnapshot {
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
    allowedSpeakers: Array.from(room.allowedSpeakers),
    allowedWriters: Array.from(room.allowedWriters),
    chat: room.chat.slice(-MAX_CHAT_HISTORY),
    updatedAtMs: room.updatedAtMs,
  };
}

function broadcastQuizUpdate(
  room: LiveRoomState,
  extra: Record<string, unknown> = {},
): void {
  for (const client of room.clients.values()) {
    if (client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(
        JSON.stringify({
          type: 'quiz:turn:update',
          liveQuiz: sanitizeLiveQuizForViewer(room.liveQuiz, client.uid, isManagerRole(client.role)),
          ...extra,
        }),
      );
    }
  }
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
      canWrite: isManager || room.studentCanWrite || room.allowedWriters.has(c.uid),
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

export function registerTutorClassroomRoutes(app: Express, rootDir: string): void {
  app.use('/api/tutor', (_req, res, next) => {
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    next();
  });

  app.get('/api/tutor/audio-status', (_req: Request, res: Response) => {
    const creds = getAgoraCreds();
    res.json({
      provider: 'agora',
      configured: Boolean(creds.appId),
      tokenSecured: Boolean(creds.appId && creds.appCertificate),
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
    if (Array.isArray(req.body?.initialPlaylistItems) && room.playlistItems.length === 0) {
      const sanitized = sanitizePlaylistItems(req.body.initialPlaylistItems);
      if (sanitized.length > 0) {
        room.playlistItems = sanitized;
      }
    }
    room.updatedAtMs = Date.now();

    const creds = getAgoraCreds();
    if (!creds.appId) {
      res.json({
        audioConfigured: false,
        provider: 'agora',
        code: 'AUDIO_NOT_CONFIGURED',
        message: 'Live board & chat are ready. Set AGORA_APP_ID (and optional AGORA_APP_CERTIFICATE) to enable Agora audio (10,000 free min/month).',
      });
      return;
    }

    const channelName = sanitizeAgoraChannelName(chamberId, sessionId);
    const token = await buildAgoraRtcToken006({
      appId: creds.appId,
      appCertificate: creds.appCertificate,
      channelName,
      uid: user.uid,
    });
    res.json({
      audioConfigured: true,
      provider: 'agora',
      appId: creds.appId,
      channelName,
      uid: user.uid,
      token,
    });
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

    const creds = getAgoraCreds();
    if (!creds.appId) {
      res.status(503).json({
        audioConfigured: false,
        provider: 'agora',
        code: 'AUDIO_NOT_CONFIGURED',
        error: 'AGORA_APP_ID is not configured on the server yet.',
      });
      return;
    }

    const channelName = sanitizeAgoraChannelName(chamberId, sessionId);
    const token = await buildAgoraRtcToken006({
      appId: creds.appId,
      appCertificate: creds.appCertificate,
      channelName,
      uid: user.uid,
    });
    res.json({
      audioConfigured: true,
      provider: 'agora',
      appId: creds.appId,
      channelName,
      uid: user.uid,
      token,
      role: access.role,
    });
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

    res.json({ ok: true });
  });
}

export function attachTutorWebSocketServer(server: http.Server, rootDir: string): void {
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_WS_PAYLOAD_BYTES });
  const aliveSockets = new WeakSet<WebSocket>();

  const heartbeatInterval = setInterval(() => {
    for (const sock of wss.clients) {
      if (!aliveSockets.has(sock)) {
        try {
          sock.terminate();
        } catch {
          // ignore
        }
        continue;
      }
      aliveSockets.delete(sock);
      try {
        sock.ping();
      } catch {
        // ignore
      }
    }
  }, 30_000);
  if (typeof heartbeatInterval.unref === 'function') {
    heartbeatInterval.unref();
  }
  wss.on('close', () => {
    clearInterval(heartbeatInterval);
  });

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
    aliveSockets.add(ws);
    ws.on('pong', () => {
      aliveSockets.add(ws);
    });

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
          sendError(code, message);
          return;
        }

        if (clientMeta) {
          const prevRoom = liveRooms.get(clientMeta.roomKey);
          if (prevRoom && prevRoom.clients.get(clientMeta.uid)?.ws === ws) {
            prevRoom.clients.delete(clientMeta.uid);
            broadcast(prevRoom, { type: 'presence:update', users: buildPresence(prevRoom) });
          }
        }

        const room = getOrCreateRoom(chamberId, sessionId);
        const roomKey = `${chamberId}:${sessionId}`;
        const existingClient = room.clients.get(user.uid);
        if (existingClient && existingClient.ws !== ws) {
          try {
            existingClient.ws.close(4000, 'replaced');
          } catch {
            // ignore stale socket close failure
          }
        }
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
            snapshot: buildSnapshot(room, user.uid, isManagerRole(access.role)),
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
      const canWrite = isManager || room.studentCanWrite || room.allowedWriters.has(clientMeta.uid);

      if (type === 'ping') {
        aliveSockets.add(ws);
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'pong', ts: Date.now() }));
        }
        return;
      }

      if (type === 'sync:request') {
        ws.send(
          JSON.stringify({
            type: 'init',
            snapshot: buildSnapshot(room, clientMeta.uid, isManager),
            users: buildPresence(room),
            selfRole: clientMeta.role,
          }),
        );
        return;
      }

      if (type === 'board:visibility' && isManager) {
        room.boardVisible = Boolean(msg.visible);
        room.updatedAtMs = Date.now();
        broadcast(room, { type: 'board:visibility', visible: room.boardVisible });
        return;
      }

      if (type === 'playlist:upsert' && isManager) {
        const clean = sanitizePlaylistItem(msg.item, room.playlistItems.length, clientMeta.uid);
        if (!clean) {
          sendError('INVALID_PLAYLIST_ITEM', 'Playlist item needs a valid type and title.');
          return;
        }
        room.playlistItems = upsertPlaylistItem(room.playlistItems, clean);
        room.updatedAtMs = Date.now();
        broadcast(room, {
          type: 'playlist:update',
          playlistItems: room.playlistItems,
          spotlightItemId: room.spotlightItemId,
        });
        return;
      }

      if (type === 'playlist:reorder' && isManager) {
        const itemId = String(msg.itemId || '').trim();
        const direction = String(msg.direction || 'UP').toUpperCase() === 'DOWN' ? 'DOWN' : 'UP';
        room.playlistItems = reorderPlaylistItem(room.playlistItems, itemId, direction);
        room.updatedAtMs = Date.now();
        broadcast(room, {
          type: 'playlist:update',
          playlistItems: room.playlistItems,
          spotlightItemId: room.spotlightItemId,
        });
        return;
      }

      if (type === 'playlist:visibility' && isManager) {
        const itemId = String(msg.itemId || '').trim();
        const visible = Boolean(msg.visible);
        room.playlistItems = room.playlistItems.map((it) =>
          it.id === itemId ? { ...it, visibleToStudents: visible, updatedAtMs: Date.now() } : it,
        );
        if (!visible && room.spotlightItemId === itemId) {
          room.spotlightItemId = '';
        }
        room.updatedAtMs = Date.now();
        broadcast(room, {
          type: 'playlist:update',
          playlistItems: room.playlistItems,
          spotlightItemId: room.spotlightItemId,
        });
        return;
      }

      if (type === 'playlist:spotlight' && isManager) {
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
        room.updatedAtMs = Date.now();
        broadcast(room, {
          type: 'playlist:update',
          playlistItems: room.playlistItems,
          spotlightItemId: room.spotlightItemId,
        });
        return;
      }

      if (type === 'playlist:delete' && isManager) {
        const itemId = String(msg.itemId || '').trim();
        room.playlistItems = room.playlistItems
          .filter((it) => it.id !== itemId)
          .map((it, idx) => ({ ...it, order: idx }));
        if (room.spotlightItemId === itemId) {
          room.spotlightItemId = '';
        }
        room.updatedAtMs = Date.now();
        broadcast(room, {
          type: 'playlist:update',
          playlistItems: room.playlistItems,
          spotlightItemId: room.spotlightItemId,
        });
        return;
      }

      if (type === 'stroke:add') {
        if (!canWrite) {
          sendError('WRITE_LOCKED', 'The tutor has locked whiteboard drawing for students.');
          return;
        }
        const safeStroke = sanitizeBoardStroke(msg.stroke, clientMeta.uid, clientMeta.displayName, Date.now());
        if (!safeStroke) return;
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
        const pageId = typeof msg.pageId === 'string' && msg.pageId.trim() ? sanitizeBoardPageId(msg.pageId) : '';
        if (pageId) {
          room.strokes = room.strokes.filter((s) => sanitizeBoardPageId(s.pageId) !== pageId);
          room.updatedAtMs = Date.now();
          broadcast(room, { type: 'board:cleared', pageId });
        } else {
          room.strokes = [];
          room.updatedAtMs = Date.now();
          broadcast(room, { type: 'board:cleared' });
        }
        return;
      }

      if (type === 'board:laser') {
        if (!canWrite) return;
        const x = Number(msg.x);
        const y = Number(msg.y);
        if (!Number.isFinite(x) || !Number.isFinite(y)) return;
        broadcast(
          room,
          {
            type: 'board:laser',
            uid: clientMeta.uid,
            authorName: clientMeta.displayName,
            color: typeof msg.color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(msg.color) ? msg.color : '#FF5A5F',
            pageId: sanitizeBoardPageId(msg.pageId),
            x: Math.round(x * 10) / 10,
            y: Math.round(y * 10) / 10,
            active: msg.active !== false,
          },
          clientMeta.uid,
        );
        return;
      }

      if (type === 'board:page-add' && isManager) {
        if (room.pages.length >= MAX_BOARD_PAGES) {
          sendError('MAX_PAGES', `Maximum of ${MAX_BOARD_PAGES} slides reached.`);
          return;
        }
        const nextNum = room.pages.length + 1;
        const pageId = sanitizeBoardPageId(msg.pageId || `page_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`);
        if (!room.pages.some((p) => p.id === pageId)) {
          const label = String(msg.label || `Slide ${nextNum}`).trim().slice(0, 40) || `Slide ${nextNum}`;
          room.pages = [...room.pages, { id: pageId, label }];
        }
        room.activePageId = pageId;
        room.updatedAtMs = Date.now();
        broadcast(room, { type: 'board:pages', pages: room.pages, activePageId: room.activePageId });
        return;
      }

      if (type === 'board:page-select' && isManager) {
        const pageId = sanitizeBoardPageId(msg.pageId);
        if (room.pages.some((p) => p.id === pageId)) {
          room.activePageId = pageId;
          room.updatedAtMs = Date.now();
          broadcast(room, { type: 'board:page-select', activePageId: pageId });
        }
        return;
      }

      if (type === 'board:page-update' && isManager) {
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
        room.updatedAtMs = Date.now();
        broadcast(room, { type: 'board:pages', pages: room.pages, activePageId: room.activePageId });
        return;
      }

      if (type === 'board:page-delete' && isManager) {
        if (room.pages.length <= 1) return;
        const pageId = sanitizeBoardPageId(msg.pageId);
        const remaining = room.pages.filter((p) => p.id !== pageId);
        if (remaining.length === room.pages.length) return;
        room.pages = remaining;
        room.strokes = room.strokes.filter((s) => sanitizeBoardPageId(s.pageId) !== pageId);
        if (room.activePageId === pageId) {
          room.activePageId = remaining[0].id;
        }
        room.updatedAtMs = Date.now();
        broadcast(room, {
          type: 'board:pages',
          pages: room.pages,
          activePageId: room.activePageId,
          deletedPageId: pageId,
        });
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
        const nextMuted = Boolean(msg.muted);
        const nextSpeaking = !nextMuted && Boolean(msg.speaking);
        if (nextMuted === clientMeta.muted && nextSpeaking === clientMeta.speaking) {
          return;
        }
        clientMeta.muted = nextMuted;
        clientMeta.speaking = nextSpeaking;
        broadcast(room, {
          type: 'audio:speaking',
          uid: clientMeta.uid,
          muted: nextMuted,
          speaking: nextSpeaking,
        });
        return;
      }

      if (type === 'writer:allow' && isManager) {
        const targetUid = String(msg.targetUid || '').trim();
        if (targetUid && VALID_ID_RE.test(targetUid)) {
          room.allowedWriters.add(targetUid);
          room.updatedAtMs = Date.now();
          broadcast(room, {
            type: 'writers:update',
            allowedWriters: Array.from(room.allowedWriters),
            users: buildPresence(room),
          });
        }
        return;
      }

      if (type === 'writer:revoke' && isManager) {
        const targetUid = String(msg.targetUid || '').trim();
        if (targetUid) {
          room.allowedWriters.delete(targetUid);
          room.updatedAtMs = Date.now();
          broadcast(room, {
            type: 'writers:update',
            allowedWriters: Array.from(room.allowedWriters),
            users: buildPresence(room),
          });
        }
        return;
      }

      if (type === 'studentWrite:toggle' && isManager) {
        room.studentCanWrite = Boolean(msg.enabled);
        room.updatedAtMs = Date.now();
        broadcast(room, {
          type: 'studentWrite:update',
          enabled: room.studentCanWrite,
          users: buildPresence(room),
        });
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

      if (type === 'quiz:turn:start' && isManager) {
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
        if (room.liveQuiz.activeTurnUid) {
          room.allowedSpeakers.add(room.liveQuiz.activeTurnUid);
        }
        room.updatedAtMs = Date.now();
        broadcastQuizUpdate(room, { allowedSpeakers: Array.from(room.allowedSpeakers), users: buildPresence(room) });
        return;
      }

      if (type === 'quiz:turn:queue' && room.liveQuiz) {
        const action = String(msg.action || 'JOIN').toUpperCase();
        const targetUid = isManager && msg.uid ? String(msg.uid).trim().slice(0, 128) : clientMeta.uid;
        const targetName =
          isManager && msg.displayName
            ? String(msg.displayName).trim().slice(0, 50)
            : clientMeta.displayName;
        if (action === 'REMOVE' || action === 'LEAVE') {
          if (action === 'REMOVE' && !isManager && targetUid !== clientMeta.uid) return;
          room.liveQuiz = removeQuizTurnParticipant(room.liveQuiz, targetUid);
        } else {
          room.liveQuiz = enqueueQuizTurnParticipant(room.liveQuiz, { uid: targetUid, displayName: targetName });
        }
        room.updatedAtMs = Date.now();
        broadcastQuizUpdate(room);
        return;
      }

      if ((type === 'quiz:turn:next' || type === 'quiz:turn:skip') && isManager && room.liveQuiz) {
        const advanceQuestion = Boolean(msg.advanceQuestion);
        const nextMax = Number.isFinite(Number(msg.currentMaxSelections))
          ? Math.max(1, Math.min(12, Math.round(Number(msg.currentMaxSelections))))
          : room.liveQuiz.currentMaxSelections || 1;
        const advanced = advanceQuizTurn(room.liveQuiz, { advanceQuestion });
        room.liveQuiz = advanceQuestion
          ? { ...advanced, responses: {}, currentMaxSelections: nextMax }
          : advanced;
        if (room.liveQuiz.activeTurnUid) {
          room.allowedSpeakers.add(room.liveQuiz.activeTurnUid);
        }
        room.updatedAtMs = Date.now();
        broadcastQuizUpdate(room, { allowedSpeakers: Array.from(room.allowedSpeakers), users: buildPresence(room) });
        return;
      }

      if (type === 'quiz:turn:reveal' && isManager && room.liveQuiz) {
        room.liveQuiz = { ...room.liveQuiz, revealed: Boolean(msg.revealed ?? true) };
        room.updatedAtMs = Date.now();
        broadcastQuizUpdate(room);
        return;
      }

      if (type === 'quiz:turn:shareAnswers' && isManager && room.liveQuiz) {
        room.liveQuiz = { ...room.liveQuiz, shareStudentAnswers: Boolean(msg.shared ?? true) };
        room.updatedAtMs = Date.now();
        broadcastQuizUpdate(room);
        return;
      }

      if (type === 'quiz:turn:submit' && room.liveQuiz) {
        if (isManager || room.liveQuiz.revealed) return;
        const cap = Math.max(1, Math.min(12, Math.round(Number(room.liveQuiz.currentMaxSelections) || 1)));
        const selectedIndices = sanitizeSelectedIndices(msg.selectedIndices, cap, 12);
        const nextResponses = { ...(room.liveQuiz.responses || {}) };
        if (selectedIndices.length === 0) {
          delete nextResponses[clientMeta.uid];
        } else {
          nextResponses[clientMeta.uid] = {
            displayName: clientMeta.displayName,
            selectedIndices,
            submittedAtMs: Date.now(),
          };
        }
        room.liveQuiz = { ...room.liveQuiz, responses: nextResponses };
        room.updatedAtMs = Date.now();
        broadcastQuizUpdate(room);
        return;
      }

      if (type === 'quiz:turn:end' && isManager) {
        room.liveQuiz = null;
        room.updatedAtMs = Date.now();
        broadcastQuizUpdate(room);
        return;
      }

      if (type === 'roleplay:start' && isManager) {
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
          sendError('INVALID_ROLEPLAY', checked.error);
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
            room.allowedSpeakers.add(uid);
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
        room.updatedAtMs = Date.now();
        broadcast(room, {
          type: 'roleplay:update',
          liveRoleplay: room.liveRoleplay,
          allowedSpeakers: Array.from(room.allowedSpeakers),
          users: buildPresence(room),
        });
        return;
      }

      if (type === 'roleplay:assign' && isManager && room.liveRoleplay) {
        const roleId = String(msg.roleId || '').trim().slice(0, 48);
        const studentUid = String(msg.studentUid || '').trim().slice(0, 128);
        room.liveRoleplay = assignRoleplaySlot(room.liveRoleplay, roleId, studentUid);
        if (studentUid) {
          room.allowedSpeakers.add(studentUid);
        }
        room.updatedAtMs = Date.now();
        broadcast(room, {
          type: 'roleplay:update',
          liveRoleplay: room.liveRoleplay,
          allowedSpeakers: Array.from(room.allowedSpeakers),
          users: buildPresence(room),
        });
        return;
      }

      if (type === 'roleplay:queue:join' && room.liveRoleplay) {
        const targetUid = isManager && msg.uid ? String(msg.uid).trim().slice(0, 128) : clientMeta.uid;
        const targetName =
          isManager && msg.displayName
            ? String(msg.displayName).trim().slice(0, 50)
            : clientMeta.displayName;
        const roleId = typeof msg.roleId === 'string' ? msg.roleId : undefined;
        room.liveRoleplay = enqueueRoleplayParticipant(room.liveRoleplay, {
          uid: targetUid,
          displayName: targetName,
          roleId,
        });
        room.updatedAtMs = Date.now();
        broadcast(room, { type: 'roleplay:update', liveRoleplay: room.liveRoleplay });
        return;
      }

      if (type === 'roleplay:queue:remove' && room.liveRoleplay) {
        const targetUid = isManager && msg.uid ? String(msg.uid).trim().slice(0, 128) : clientMeta.uid;
        if (!isManager && targetUid !== clientMeta.uid) return;
        room.liveRoleplay = removeRoleplayQueueEntry(room.liveRoleplay, targetUid);
        room.updatedAtMs = Date.now();
        broadcast(room, { type: 'roleplay:update', liveRoleplay: room.liveRoleplay });
        return;
      }

      if (type === 'roleplay:queue:reorder' && isManager && room.liveRoleplay) {
        const targetUid = String(msg.uid || '').trim().slice(0, 128);
        const dir = msg.direction === 'UP' ? 'UP' : 'DOWN';
        room.liveRoleplay = reorderRoleplayQueue(room.liveRoleplay, targetUid, dir);
        room.updatedAtMs = Date.now();
        broadcast(room, { type: 'roleplay:update', liveRoleplay: room.liveRoleplay });
        return;
      }

      if ((type === 'roleplay:turn:next' || type === 'roleplay:turn:skip') && isManager && room.liveRoleplay) {
        room.liveRoleplay = advanceRoleplayTurn(room.liveRoleplay, { skip: type === 'roleplay:turn:skip' });
        if (room.liveRoleplay.activeTurnUid) {
          room.allowedSpeakers.add(room.liveRoleplay.activeTurnUid);
        }
        room.updatedAtMs = Date.now();
        broadcast(room, {
          type: 'roleplay:update',
          liveRoleplay: room.liveRoleplay,
          allowedSpeakers: Array.from(room.allowedSpeakers),
          users: buildPresence(room),
        });
        return;
      }

      if (type === 'roleplay:rotate' && isManager && room.liveRoleplay) {
        const lookup: Record<string, string> = {};
        for (const c of room.clients.values()) lookup[c.uid] = c.displayName;
        room.liveRoleplay = rotateRoleplayCast(room.liveRoleplay, lookup);
        for (const uid of Object.values(room.liveRoleplay.assignments)) {
          if (uid) room.allowedSpeakers.add(uid);
        }
        room.updatedAtMs = Date.now();
        broadcast(room, {
          type: 'roleplay:update',
          liveRoleplay: room.liveRoleplay,
          allowedSpeakers: Array.from(room.allowedSpeakers),
          users: buildPresence(room),
        });
        return;
      }

      if (type === 'roleplay:twist' && isManager && room.liveRoleplay) {
        const twistText = String(msg.twist || '').trim().slice(0, 180);
        room.liveRoleplay = { ...room.liveRoleplay, activeTwist: twistText, updatedAtMs: Date.now() };
        room.updatedAtMs = Date.now();
        broadcast(room, { type: 'roleplay:update', liveRoleplay: room.liveRoleplay });
        return;
      }

      if (type === 'roleplay:pause' && isManager && room.liveRoleplay) {
        const nextStatus = room.liveRoleplay.status === 'PAUSED' ? 'ACTIVE' : 'PAUSED';
        room.liveRoleplay = { ...room.liveRoleplay, status: nextStatus, updatedAtMs: Date.now() };
        room.updatedAtMs = Date.now();
        broadcast(room, { type: 'roleplay:update', liveRoleplay: room.liveRoleplay });
        return;
      }

      if (type === 'roleplay:end' && isManager) {
        room.liveRoleplay = null;
        room.updatedAtMs = Date.now();
        broadcast(room, { type: 'roleplay:update', liveRoleplay: null });
        return;
      }

      if (type === 'game:start' && isManager) {
        const checked = sanitizeClassroomGameStartPayload(msg);
        if (!checked.ok) {
          sendError('INVALID_GAME', checked.error);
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
          hostUid: clientMeta.uid,
          players: {},
          updatedAtMs: now,
        };
        room.updatedAtMs = now;
        broadcast(room, { type: 'game:update', liveGame: room.liveGame });
        return;
      }

      if (type === 'game:begin' && isManager && room.liveGame) {
        const now = Date.now();
        room.liveGame = {
          ...room.liveGame,
          status: 'ACTIVE',
          startedAtMs: now,
          endsAtMs: now + room.liveGame.timeLimitSec * 1000,
          updatedAtMs: now,
        };
        room.updatedAtMs = now;
        broadcast(room, { type: 'game:update', liveGame: room.liveGame });
        return;
      }

      if (type === 'game:join' && room.liveGame && room.liveGame.status !== 'ENDED') {
        const existing = room.liveGame.players[clientMeta.uid];
        if (!existing && Object.keys(room.liveGame.players).length >= MAX_LIVE_GAME_PLAYERS) {
          sendError('GAME_FULL', 'This live game lobby is full.');
          return;
        }
        const now = Date.now();
        const playerState = sanitizeClassroomGameProgress(
          { totalSteps: Math.max(1, room.liveGame.pairs.length) },
          { uid: clientMeta.uid, displayName: clientMeta.displayName, nowMs: now },
          existing,
        );
        room.liveGame = {
          ...room.liveGame,
          players: { ...room.liveGame.players, [clientMeta.uid]: playerState },
          updatedAtMs: now,
        };
        room.updatedAtMs = now;
        broadcast(room, { type: 'game:update', liveGame: room.liveGame });
        return;
      }

      if (type === 'game:progress' && room.liveGame && room.liveGame.status === 'ACTIVE') {
        const existing = room.liveGame.players[clientMeta.uid];
        if (!existing && Object.keys(room.liveGame.players).length >= MAX_LIVE_GAME_PLAYERS) {
          return;
        }
        const now = Date.now();
        const playerState = sanitizeClassroomGameProgress(
          msg,
          { uid: clientMeta.uid, displayName: clientMeta.displayName, nowMs: now },
          existing,
        );
        room.liveGame = {
          ...room.liveGame,
          players: { ...room.liveGame.players, [clientMeta.uid]: playerState },
          updatedAtMs: now,
        };
        room.updatedAtMs = now;
        broadcast(room, { type: 'game:update', liveGame: room.liveGame });
        return;
      }

      if (type === 'game:end' && isManager && room.liveGame) {
        const now = Date.now();
        room.liveGame = { ...room.liveGame, status: 'ENDED', updatedAtMs: now };
        room.updatedAtMs = now;
        broadcast(room, { type: 'game:update', liveGame: room.liveGame });
        return;
      }

      if (type === 'game:clear' && isManager) {
        room.liveGame = null;
        room.updatedAtMs = Date.now();
        broadcast(room, { type: 'game:update', liveGame: null });
        return;
      }

      if (type === 'poll:create' && isManager) {
        const checked = sanitizePollDraft({
          question: msg.question,
          options: msg.options,
          maxSelections: msg.maxSelections,
        });
        if (!checked.ok) {
          sendError('INVALID_POLL', checked.error);
          return;
        }
        const poll: ClassroomPoll = {
          id: `poll_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
          question: checked.question,
          options: checked.options,
          votes: {},
          maxSelections: checked.maxSelections,
          multiVotes: {},
          closed: false,
          createdByUid: clientMeta.uid,
          createdAtMs: Date.now(),
        };
        room.activePoll = poll;
        room.updatedAtMs = Date.now();
        broadcast(room, { type: 'poll:update', poll });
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
        nextMulti[clientMeta.uid] = picked;
        poll.multiVotes = nextMulti;
        poll.votes = { ...poll.votes, [clientMeta.uid]: picked[0] };
        room.activePoll = { ...poll };
        room.updatedAtMs = Date.now();
        broadcast(room, { type: 'poll:update', poll: room.activePoll });
        return;
      }

      if (type === 'poll:close' && isManager) {
        if (!room.activePoll) return;
        room.activePoll = { ...room.activePoll, closed: true };
        room.updatedAtMs = Date.now();
        broadcast(room, { type: 'poll:update', poll: room.activePoll });
        return;
      }

      if (type === 'poll:clear' && isManager) {
        room.activePoll = null;
        room.updatedAtMs = Date.now();
        broadcast(room, { type: 'poll:update', poll: null });
        return;
      }

      if (type === 'timer:start' && isManager) {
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
            id: `tmr_${now.toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
            label,
            durationSec,
            endsAtMs: now + durationSec * 1000,
            remainingMs: durationSec * 1000,
            paused: false,
            startedByName: clientMeta.displayName,
            updatedAtMs: now,
          };
        }
        room.updatedAtMs = now;
        broadcast(room, { type: 'timer:update', timer: room.timer });
        return;
      }

      if (type === 'timer:pause' && isManager) {
        if (!room.timer) return;
        const now = Date.now();
        if (room.timer.paused) {
          const rem = Math.max(1000, room.timer.remainingMs || 0);
          room.timer = { ...room.timer, paused: false, endsAtMs: now + rem, remainingMs: rem, updatedAtMs: now };
        } else {
          const rem = getRemainingTimerMs(room.timer, now);
          room.timer = { ...room.timer, paused: true, endsAtMs: 0, remainingMs: rem, updatedAtMs: now };
        }
        room.updatedAtMs = now;
        broadcast(room, { type: 'timer:update', timer: room.timer });
        return;
      }

      if (type === 'timer:clear' && isManager) {
        room.timer = null;
        room.updatedAtMs = Date.now();
        broadcast(room, { type: 'timer:update', timer: null });
        return;
      }

      if (type === 'reaction:send') {
        const emoji = sanitizeClassroomReaction(msg.emoji);
        if (!emoji) return;
        const now = Date.now();
        const prevAt = room.lastReactionAtByUid.get(clientMeta.uid) || 0;
        if (now - prevAt < 320) return;
        room.lastReactionAtByUid.set(clientMeta.uid, now);
        const reaction: ClassroomReaction = {
          id: `rx_${now.toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
          emoji,
          senderUid: clientMeta.uid,
          senderName: clientMeta.displayName,
          createdAtMs: now,
        };
        broadcast(room, { type: 'reaction:burst', reaction });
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
      // Only remove presence when the closing socket is still the active socket for this UID
      if (room.clients.get(clientMeta.uid)?.ws !== ws) return;
      room.clients.delete(clientMeta.uid);
      delete room.raisedHands[clientMeta.uid];
      broadcast(room, { type: 'presence:update', users: buildPresence(room) });
    });
  });
}
