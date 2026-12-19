import {
  ArcadeTeamMetric,
  CefrLevel,
  ChatMessage,
  HostArcadeRoom,
  HostArcadeTeamDef,
  QuizQuestion,
  QuizRoom,
  RoomChatMessage,
  RoomPlayer,
  RoomStatus,
  Team,
} from '../types';
import { DEFAULT_BATTLE_TEAMS, generatePin6 } from '../utils/constants';
import {
  applyQuizAnswerScoreDelta,
  sanitizeMasterLeaderboardEntries,
} from '../utils/gameScoreTransactions';
import { isSpeakingControlTurn } from '../utils/sessionRecap';

const CHANNEL_NAME = 'lingoclub_nearby_channel_v2';
const STATE_KEY = 'lingoclub_nearby_hub_state_v2';

export interface LocalArcadeRoom {
  id: string;
  gameMode: string;
  gameTitle: string;
  teamScores: Record<string, number>;
  teamMeta: Record<string, { name?: string; motto?: string; accentColor?: string }>;
  activeTeamName?: string;
  tabId?: string;
  updatedAtMs: number;
}

export interface LocalBuzzerPacket {
  contextKey: string;
  title?: string;
  prompt?: string;
  teamId: string;
  teamName: string;
  playerUid: string;
  playerName: string;
  avatarColor: string;
  lockUntilMs: number;
  outcome?: 'PENDING' | 'AWARDED' | 'WRONG' | 'TIMEOUT';
  pointsDelta?: number;
  updatedAtMs?: number;
}

export interface LocalQuizRoomState extends QuizRoom {
  id: string;
  players: Record<string, RoomPlayer>;
  messages: RoomChatMessage[];
  kickedUids?: string[];
  updatedAtMs: number;
}

export interface LocalSpeakingPlayer {
  playerUid: string;
  nickname: string;
  avatarColor: string;
  totalScore: number;
  turnsPlayed: number;
  bestTurnScore: number;
  bonusWordsMatched: number;
}

export interface LocalSpeakingTurn {
  id: string;
  roundNumber: number;
  playerUid: string;
  playerName: string;
  challengeId: string;
  challengeTitle: string;
  transcript: string;
  totalScore: number;
  clarityScore: number;
  scenarioScore: number;
  vocabBonusScore: number;
  matchedTargetWords: string[];
  createdAtMs: number;
}

export interface LocalSpeakingRoom {
  roomCode: string;
  hostUid: string;
  hostName: string;
  status: 'LOBBY' | 'ACTIVE' | 'FINISHED';
  roundNumber: number;
  totalRounds: number;
  turnDurationSec: number;
  cefrFilter: string;
  categoryFilter: string;
  challengeId: string;
  players: Record<string, LocalSpeakingPlayer>;
  turns: LocalSpeakingTurn[];
  locked?: boolean;
  kickedUids?: string[];
  updatedAtMs: number;
  bridgedCloudPin?: string;
}

interface HubStorageState {
  rooms: Record<string, LocalQuizRoomState>;
  arcadeRooms: Record<string, LocalArcadeRoom>;
  hostArcadeRooms: Record<string, HostArcadeRoom>;
  speakingRooms: Record<string, LocalSpeakingRoom>;
  buzzer: LocalBuzzerPacket | null;
}

export interface HubSnapshot {
  rooms: Record<string, LocalQuizRoomState>;
  arcadeRooms: Record<string, LocalArcadeRoom>;
  hostArcadeRooms: Record<string, HostArcadeRoom>;
  speakingRooms: Record<string, LocalSpeakingRoom>;
  buzzer: LocalBuzzerPacket | null;
}

export interface NearbyEvent {
  type: string;
  roomCode?: string;
  roomId?: string;
  buzz?: LocalBuzzerPacket | null;
  contextKey?: string | null;
  message?: ChatMessage;
  teamId?: string;
  messageId?: string;
  pinned?: boolean;
  clubAction?: 'ADD' | 'REMOVE' | 'RESTORE';
  club?: Team;
  clubId?: string;
  fromTab?: string;
}

function readHubState(): HubStorageState {
  try {
    const raw = localStorage.getItem(STATE_KEY);
    if (!raw) return { rooms: {}, arcadeRooms: {}, hostArcadeRooms: {}, speakingRooms: {}, buzzer: null };
    const parsed = JSON.parse(raw) as Partial<HubStorageState>;
    return {
      rooms: parsed.rooms || {},
      arcadeRooms: parsed.arcadeRooms || {},
      hostArcadeRooms: parsed.hostArcadeRooms || {},
      speakingRooms: parsed.speakingRooms || {},
      buzzer: parsed.buzzer || null,
    };
  } catch {
    return { rooms: {}, arcadeRooms: {}, hostArcadeRooms: {}, speakingRooms: {}, buzzer: null };
  }
}

function writeHubState(state: HubStorageState): void {
  try {
    const cutoff = Date.now() - 6 * 3600 * 1000;
    const arcadeCutoff = Date.now() - 60 * 60 * 1000;
    for (const [code, rm] of Object.entries(state.rooms || {})) {
      if ((rm.updatedAtMs || 0) < cutoff) delete state.rooms[code];
    }
    for (const [aid, ar] of Object.entries(state.arcadeRooms || {})) {
      if ((ar.updatedAtMs || 0) < arcadeCutoff) delete state.arcadeRooms[aid];
    }
    for (const [hcode, hr] of Object.entries(state.hostArcadeRooms || {})) {
      if ((hr.updatedAtMs || 0) < cutoff) delete state.hostArcadeRooms[hcode];
    }
    for (const [scode, sr] of Object.entries(state.speakingRooms || {})) {
      if ((sr.updatedAtMs || 0) < cutoff) delete state.speakingRooms[scode];
    }
    if (state.buzzer && (state.buzzer.updatedAtMs || 0) < Date.now() - 5 * 60 * 1000) {
      state.buzzer = null;
    }
    localStorage.setItem(STATE_KEY, JSON.stringify(state));
  } catch {
    // Ignore quota/storage errors
  }
}

export function rebuildTeamMetrics(room: HostArcadeRoom): Record<string, ArcadeTeamMetric> {
  const next: Record<string, ArcadeTeamMetric> = {};
  for (const team of room.teams) {
    const prev = room.teamMetrics?.[team.id];
    const members = Object.values(room.players || {}).filter((p) => p.teamId === team.id);
    const points = members.reduce((s, p) => s + Number(p.points || 0), 0) || prev?.points || 0;
    const completedTasks =
      members.reduce((s, p) => s + Number(p.completedTasks || 0), 0) || prev?.completedTasks || 0;
    const attemptedTasks =
      members.reduce((s, p) => s + Number(p.attemptedTasks || 0), 0) || prev?.attemptedTasks || 0;
    const correctTasks =
      members.reduce((s, p) => s + Number(p.correctTasks || 0), 0) || prev?.correctTasks || 0;
    const accuracyPct =
      attemptedTasks > 0
        ? Math.min(100, Math.round((correctTasks / attemptedTasks) * 100))
        : prev?.accuracyPct ?? 100;

    next[team.id] = {
      teamId: team.id,
      teamName: team.name,
      accentColor: team.accentColor,
      points,
      completedTasks,
      targetTasks: Math.max(1, room.targetTasks || 8),
      attemptedTasks,
      correctTasks,
      accuracyPct,
      streak: prev?.streak || 0,
      memberNames: members.map((m) => m.nickname),
      lastEvent: prev?.lastEvent || (members.length > 0 ? `${members.length} ready` : 'Waiting for players'),
    };
  }
  return next;
}

class NearbySyncService {
  public readonly tabId: string;
  private channel: BroadcastChannel | null;
  private listeners = new Set<(event: NearbyEvent, snapshot: HubSnapshot) => void>();

  constructor() {
    this.tabId = `tab_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    this.channel =
      typeof window !== 'undefined' && typeof BroadcastChannel !== 'undefined'
        ? new BroadcastChannel(CHANNEL_NAME)
        : null;

    if (this.channel) {
      this.channel.onmessage = (ev) => {
        this.notify(ev.data as NearbyEvent);
      };
    }

    if (typeof window !== 'undefined') {
      window.addEventListener('storage', (ev) => {
        if (ev.key === STATE_KEY) {
          this.notify({ type: 'STATE_SYNC' });
        }
      });
    }
  }

  subscribe(fn: (event: NearbyEvent, snapshot: HubSnapshot) => void): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  private notify(event: NearbyEvent): void {
    const snap = this.getSnapshot();
    this.listeners.forEach((fn) => {
      try {
        fn(event, snap);
      } catch {
        // Ignore subscriber error
      }
    });
  }

  private broadcast(payload: NearbyEvent): void {
    if (this.channel) {
      try {
        this.channel.postMessage({ ...payload, fromTab: this.tabId });
      } catch {
        // Ignore BroadcastChannel error
      }
    }
    this.notify(payload);
  }

  getSnapshot(): HubSnapshot {
    const state = readHubState();
    return {
      rooms: state.rooms || {},
      arcadeRooms: state.arcadeRooms || {},
      hostArcadeRooms: state.hostArcadeRooms || {},
      speakingRooms: state.speakingRooms || {},
      buzzer: state.buzzer || null,
    };
  }

  // ---------------- HOST MULTIPLAYER ARCADE ROOMS ----------------
  createHostArcadeRoom({
    hostUid,
    hostName,
    gameMode,
    gameTitle,
    teamCount = 2,
    targetTasks = 8,
  }: {
    hostUid: string;
    hostName: string;
    gameMode: string;
    gameTitle: string;
    teamCount?: number;
    targetTasks?: number;
  }): HostArcadeRoom {
    const state = readHubState();
    let code = generatePin6();
    while (state.hostArcadeRooms[code] || state.rooms[code]) {
      code = generatePin6();
    }
    const clampedCount = Math.max(2, Math.min(4, teamCount));
    const teams: HostArcadeTeamDef[] = DEFAULT_BATTLE_TEAMS.slice(0, clampedCount).map((t) => ({
      id: t.id,
      name: t.name,
      accentColor: t.accentColor,
      motto: t.motto,
    }));

    const cleanHostName = (hostName || 'Host').trim().slice(0, 24) || 'Host';
    const room: HostArcadeRoom = {
      roomCode: code,
      hostUid,
      hostName: cleanHostName,
      gameMode,
      gameTitle,
      status: 'LOBBY',
      teamCount: clampedCount,
      targetTasks: Math.max(3, targetTasks),
      teams,
      teamMetrics: {},
      players: {
        ...(hostUid
          ? {
              [hostUid]: {
                playerUid: hostUid,
                nickname: cleanHostName,
                avatarColor: 'INDIGO',
                teamId: teams[0].id,
                points: 0,
                completedTasks: 0,
                correctTasks: 0,
                attemptedTasks: 0,
              },
            }
          : {}),
      },
      messages: [],
      updatedAtMs: Date.now(),
    };
    room.teamMetrics = rebuildTeamMetrics(room);

    for (const [existingCode, existingRoom] of Object.entries(state.hostArcadeRooms || {})) {
      if (existingRoom.hostUid === hostUid && existingRoom.status !== 'FINISHED') {
        delete state.hostArcadeRooms[existingCode];
      }
    }
    state.hostArcadeRooms[code] = room;
    writeHubState(state);
    this.broadcast({ type: 'HOST_ARCADE_UPDATED', roomCode: code });
    return room;
  }

  getHostArcadeRoom(roomCode: string): HostArcadeRoom | null {
    const clean = String(roomCode || '').trim().toUpperCase();
    return readHubState().hostArcadeRooms[clean] || null;
  }

  joinHostArcadeRoom({
    roomCode,
    playerUid,
    nickname,
    avatarColor = 'INDIGO',
    preferredTeamId = '',
  }: {
    roomCode: string;
    playerUid: string;
    nickname: string;
    avatarColor?: string;
    preferredTeamId?: string;
  }): HostArcadeRoom {
    const clean = String(roomCode || '').trim().toUpperCase();
    const state = readHubState();
    const room = state.hostArcadeRooms[clean];
    if (!room) throw new Error(`No Host Arcade room found for PIN ${clean}.`);

    const existing = room.players[playerUid];
    if (room.kickedUids?.includes(playerUid) && room.hostUid !== playerUid) {
      throw new Error('You were removed from this Arcade room by the host.');
    }
    if (room.locked && room.hostUid !== playerUid && !existing) {
      throw new Error('This Arcade room is locked by the host.');
    }
    // Auto-balance team assignment if not explicitly picked
    let chosenTeamId = existing?.teamId || '';
    if (preferredTeamId && room.teams.some((t) => t.id === preferredTeamId)) {
      chosenTeamId = preferredTeamId;
    } else if (!chosenTeamId || !room.teams.some((t) => t.id === chosenTeamId)) {
      const counts = room.teams.map((t) => ({
        id: t.id,
        count: Object.values(room.players).filter((p) => p.teamId === t.id).length,
      }));
      counts.sort((a, b) => a.count - b.count);
      chosenTeamId = counts[0]?.id || room.teams[0].id;
    }

    room.players[playerUid] = {
      playerUid,
      nickname: (nickname || 'Player').trim().slice(0, 24) || 'Player',
      avatarColor: avatarColor || 'INDIGO',
      teamId: chosenTeamId,
      points: existing?.points || 0,
      completedTasks: existing?.completedTasks || 0,
      correctTasks: existing?.correctTasks || 0,
      attemptedTasks: existing?.attemptedTasks || 0,
    };
    room.teamMetrics = rebuildTeamMetrics(room);
    room.updatedAtMs = Date.now();
    writeHubState(state);
    this.broadcast({ type: 'HOST_ARCADE_UPDATED', roomCode: clean });
    return room;
  }

  assignHostArcadeTeam({
    roomCode,
    playerUid,
    teamId,
  }: {
    roomCode: string;
    playerUid: string;
    teamId: string;
  }): HostArcadeRoom | null {
    const clean = String(roomCode || '').trim().toUpperCase();
    const state = readHubState();
    const room = state.hostArcadeRooms[clean];
    if (!room || !room.players[playerUid]) return null;
    if (!room.teams.some((t) => t.id === teamId)) return room;

    room.players[playerUid].teamId = teamId;
    room.teamMetrics = rebuildTeamMetrics(room);
    room.updatedAtMs = Date.now();
    writeHubState(state);
    this.broadcast({ type: 'HOST_ARCADE_UPDATED', roomCode: clean });
    return room;
  }

  startHostArcadeRoom({
    roomCode,
    gameMode,
    gameTitle,
    targetTasks,
    teamCount,
    nextStatus = 'PLAYING',
  }: {
    roomCode: string;
    gameMode?: string;
    gameTitle?: string;
    targetTasks?: number;
    teamCount?: number;
    nextStatus?: 'LOBBY' | 'PLAYING';
  }): HostArcadeRoom | null {
    const clean = String(roomCode || '').trim().toUpperCase();
    const state = readHubState();
    const room = state.hostArcadeRooms[clean];
    if (!room) return null;

    if (typeof teamCount === 'number' && teamCount >= 2 && teamCount <= 4) {
      room.teamCount = teamCount;
      room.teams = DEFAULT_BATTLE_TEAMS.slice(0, teamCount).map((t) => ({
        id: t.id,
        name: t.name,
        accentColor: t.accentColor,
        motto: t.motto,
      }));
      // Re-home any player whose team disappeared
      Object.values(room.players).forEach((p, idx) => {
        if (!room.teams.some((t) => t.id === p.teamId)) {
          p.teamId = room.teams[idx % room.teams.length].id;
        }
      });
    }
    if (gameMode) room.gameMode = gameMode;
    if (gameTitle) room.gameTitle = gameTitle;
    if (typeof targetTasks === 'number' && targetTasks > 0) room.targetTasks = targetTasks;
    room.status = nextStatus;
    room.teamMetrics = rebuildTeamMetrics(room);
    room.updatedAtMs = Date.now();
    writeHubState(state);
    this.broadcast({ type: 'HOST_ARCADE_UPDATED', roomCode: clean });
    return room;
  }

  recordHostArcadeTask({
    roomCode,
    playerUid,
    teamIdFallback,
    correct,
    pointsDelta,
    streak,
    eventLabel,
  }: {
    roomCode: string;
    playerUid: string;
    teamIdFallback?: string;
    correct: boolean;
    pointsDelta: number;
    streak?: number;
    eventLabel?: string;
  }): HostArcadeRoom | null {
    const clean = String(roomCode || '').trim().toUpperCase();
    const state = readHubState();
    const room = state.hostArcadeRooms[clean];
    if (!room) return null;

    const player = room.players[playerUid];
    const resolvedTeamId = player?.teamId || teamIdFallback || room.teams[0]?.id;
    if (!resolvedTeamId) return room;

    if (player) {
      player.attemptedTasks = Number(player.attemptedTasks || 0) + 1;
      if (correct) {
        player.correctTasks = Number(player.correctTasks || 0) + 1;
        player.completedTasks = Number(player.completedTasks || 0) + 1;
      }
      player.points = Math.max(0, Number(player.points || 0) + Math.max(0, pointsDelta));
    } else if (room.teamMetrics[resolvedTeamId]) {
      const m = room.teamMetrics[resolvedTeamId];
      m.attemptedTasks += 1;
      if (correct) {
        m.correctTasks += 1;
        m.completedTasks += 1;
      }
      m.points += Math.max(0, pointsDelta);
      m.accuracyPct = m.attemptedTasks > 0 ? Math.round((m.correctTasks / m.attemptedTasks) * 100) : 100;
    }

    room.teamMetrics = rebuildTeamMetrics(room);
    if (room.teamMetrics[resolvedTeamId]) {
      if (typeof streak === 'number') {
        room.teamMetrics[resolvedTeamId].streak = streak;
      }
      if (eventLabel) {
        room.teamMetrics[resolvedTeamId].lastEvent = eventLabel;
      } else {
        room.teamMetrics[resolvedTeamId].lastEvent = correct
          ? `+${pointsDelta} pts (${player?.nickname || 'Host'})`
          : `Missed task (${player?.nickname || 'Host'})`;
      }
    }
    room.updatedAtMs = Date.now();
    writeHubState(state);
    this.broadcast({ type: 'HOST_ARCADE_UPDATED', roomCode: clean });
    return room;
  }

  leaveHostArcadeRoom({
    roomCode,
    playerUid,
  }: {
    roomCode: string;
    playerUid: string;
  }): HostArcadeRoom | null {
    const clean = String(roomCode || '').trim().toUpperCase();
    const state = readHubState();
    const room = state.hostArcadeRooms[clean];
    if (!room) return null;
    if (room.players && room.players[playerUid]) {
      delete room.players[playerUid];
    }
    room.teamMetrics = rebuildTeamMetrics(room);
    room.updatedAtMs = Date.now();
    writeHubState(state);
    this.broadcast({ type: 'HOST_ARCADE_UPDATED', roomCode: clean });
    return room;
  }

  setLocalArcadeLocked(roomCode: string, locked: boolean): HostArcadeRoom | null {
    const clean = String(roomCode || '').trim().toUpperCase();
    const state = readHubState();
    const room = state.hostArcadeRooms[clean];
    if (!room) return null;
    room.locked = locked;
    room.updatedAtMs = Date.now();
    writeHubState(state);
    this.broadcast({ type: 'HOST_ARCADE_UPDATED', roomCode: clean });
    return room;
  }

  kickLocalArcadePlayer(roomCode: string, playerUid: string): HostArcadeRoom | null {
    const clean = String(roomCode || '').trim().toUpperCase();
    const state = readHubState();
    const room = state.hostArcadeRooms[clean];
    if (!room || !playerUid || room.hostUid === playerUid) return null;
    if (room.players && room.players[playerUid]) {
      delete room.players[playerUid];
    }
    const prevKicked = room.kickedUids || [];
    if (!prevKicked.includes(playerUid)) {
      room.kickedUids = [...prevKicked, playerUid];
    }
    room.teamMetrics = rebuildTeamMetrics(room);
    room.updatedAtMs = Date.now();
    writeHubState(state);
    this.broadcast({ type: 'HOST_ARCADE_UPDATED', roomCode: clean });
    return room;
  }

  closeHostArcadeRoom(roomCode: string): void {
    const clean = String(roomCode || '').trim().toUpperCase();
    if (!clean) return;
    const state = readHubState();
    if (state.hostArcadeRooms[clean]) {
      delete state.hostArcadeRooms[clean];
      writeHubState(state);
    }
    this.broadcast({ type: 'HOST_ARCADE_CLOSED', roomCode: clean });
  }

  markLocalArcadeBridged(roomCode: string, cloudPin: string): HostArcadeRoom | null {
    const clean = String(roomCode || '').trim().toUpperCase();
    const cleanCloud = String(cloudPin || '').trim().toUpperCase();
    const state = readHubState();
    const room = state.hostArcadeRooms[clean];
    if (!room || !cleanCloud) return null;
    room.bridgedCloudPin = cleanCloud;
    room.updatedAtMs = Date.now();
    writeHubState(state);
    this.broadcast({ type: 'HOST_ARCADE_UPDATED', roomCode: clean });
    return room;
  }

  sendHostArcadeMessage({
    roomCode,
    senderUid,
    senderName,
    avatarColor = 'INDIGO',
    hostSender = false,
    messageType = 'TEXT',
    text,
  }: {
    roomCode: string;
    senderUid: string;
    senderName: string;
    avatarColor?: string;
    hostSender?: boolean;
    messageType?: 'TEXT' | 'REACTION';
    text: string;
  }): HostArcadeRoom | null {
    const cleanCode = String(roomCode || '').trim().toUpperCase();
    const cleanText = String(text || '').trim();
    if (!cleanCode || !cleanText) return null;
    const state = readHubState();
    const room = state.hostArcadeRooms[cleanCode];
    if (!room) return null;
    const msg: RoomChatMessage = {
      id: `amsg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      roomCode: cleanCode,
      senderUid,
      senderName: (senderName || 'Player').trim().slice(0, 24) || 'Player',
      avatarColor,
      hostSender: Boolean(hostSender),
      messageType: messageType || 'TEXT',
      text: cleanText,
      createdAtMs: Date.now(),
    };
    room.messages = [...(room.messages || []), msg].slice(-80);
    room.updatedAtMs = Date.now();
    writeHubState(state);
    this.broadcast({ type: 'HOST_ARCADE_UPDATED', roomCode: cleanCode });
    return room;
  }

  deleteHostArcadeMessage({
    roomCode,
    messageId,
  }: {
    roomCode: string;
    messageId: string;
  }): HostArcadeRoom | null {
    const cleanCode = String(roomCode || '').trim().toUpperCase();
    if (!cleanCode || !messageId) return null;
    const state = readHubState();
    const room = state.hostArcadeRooms[cleanCode];
    if (!room) return null;
    room.messages = (room.messages || []).filter((m) => m.id !== messageId);
    room.updatedAtMs = Date.now();
    writeHubState(state);
    this.broadcast({ type: 'HOST_ARCADE_UPDATED', roomCode: cleanCode });
    return room;
  }

  // ---------------- LEGACY / LIGHTWEIGHT ARCADE STANDINGS SYNC ----------------
  upsertActiveArcadeRoom({
    roomId,
    gameMode,
    gameTitle,
    teamScores = {},
    teamMeta = {},
    activeTeamName = '',
  }: {
    roomId: string;
    gameMode?: string;
    gameTitle?: string;
    teamScores?: Record<string, number>;
    teamMeta?: Record<string, { name?: string; motto?: string; accentColor?: string }>;
    activeTeamName?: string;
  }): LocalArcadeRoom | null {
    const id = String(roomId || '').trim();
    if (!id) return null;
    const state = readHubState();
    state.arcadeRooms[id] = {
      id,
      gameMode: gameMode || 'ARCADE',
      gameTitle: gameTitle || 'Arcade Battle',
      teamScores: { ...teamScores },
      teamMeta: { ...teamMeta },
      activeTeamName,
      tabId: this.tabId,
      updatedAtMs: Date.now(),
    };
    writeHubState(state);
    this.broadcast({ type: 'ARCADE_ROOM_SYNC', roomId: id });
    return state.arcadeRooms[id];
  }

  removeActiveArcadeRoom(roomId: string): void {
    const id = String(roomId || '').trim();
    if (!id) return;
    const state = readHubState();
    if (state.arcadeRooms[id]) {
      delete state.arcadeRooms[id];
      writeHubState(state);
      this.broadcast({ type: 'ARCADE_ROOM_SYNC', roomId: id });
    }
  }

  sendBuzzerEvent(buzzPayload: LocalBuzzerPacket | null): LocalBuzzerPacket | null {
    const state = readHubState();
    const buzz: LocalBuzzerPacket | null = buzzPayload
      ? { ...buzzPayload, updatedAtMs: Date.now() }
      : null;
    state.buzzer = buzz;
    writeHubState(state);
    this.broadcast({ type: 'TEAM_BUZZER', buzz });
    return buzz;
  }

  clearBuzzerEvent(contextKey: string | null = null): void {
    const state = readHubState();
    if (!state.buzzer || !contextKey || state.buzzer.contextKey === contextKey) {
      state.buzzer = null;
      writeHubState(state);
      this.broadcast({ type: 'TEAM_BUZZER', buzz: null, contextKey });
    }
  }

  sendClubMessage(message: ChatMessage): void {
    this.broadcast({ type: 'CLUB_MESSAGE', message });
  }

  broadcastClubMessagePin(teamId: string, messageId: string, pinned: boolean): void {
    this.broadcast({ type: 'CLUB_MESSAGE_PIN', teamId, messageId, pinned });
  }

  broadcastClubMessageDelete(teamId: string, messageId: string): void {
    this.broadcast({ type: 'CLUB_MESSAGE_DELETE', teamId, messageId });
  }

  broadcastClubChannelUpdate(payload: { clubAction: 'ADD' | 'REMOVE' | 'RESTORE'; club?: Team; clubId?: string }): void {
    this.broadcast({ type: 'CLUB_CHANNEL_SYNC', ...payload });
  }

  // ---------------- QUIZ ARENA LOCAL HOST ROOMS ----------------
  createLocalQuizRoom({
    hostUid,
    hostName,
    quizTitle,
    cefrLevel,
    questions,
    isStoryline = false,
  }: {
    hostUid: string;
    hostName: string;
    quizTitle: string;
    cefrLevel: CefrLevel | string;
    questions: QuizQuestion[];
    isStoryline?: boolean;
  }): LocalQuizRoomState {
    const state = readHubState();
    let code = generatePin6();
    while (state.rooms[code] || state.hostArcadeRooms[code]) code = generatePin6();
    const room: LocalQuizRoomState = {
      id: code,
      roomCode: code,
      hostUid,
      hostName,
      quizTitle,
      cefrLevel,
      status: RoomStatus.LOBBY,
      currentQuestionIndex: 0,
      questionStartedAtMs: 0,
      questions: questions.slice(0, 60),
      leaderboard: [],
      ...(isStoryline ? { isStoryline: true } : {}),
      players: {},
      messages: [],
      updatedAtMs: Date.now(),
    };
    for (const [existingCode, existingRoom] of Object.entries(state.rooms || {})) {
      if (existingRoom.hostUid === hostUid && existingRoom.status !== RoomStatus.PODIUM) {
        delete state.rooms[existingCode];
      }
    }
    state.rooms[code] = room;
    writeHubState(state);
    this.broadcast({ type: 'ROOM_UPDATED', roomCode: code });
    return room;
  }

  closeLocalQuizRoom(roomCode: string): void {
    const clean = String(roomCode || '').trim().toUpperCase();
    if (!clean) return;
    const state = readHubState();
    if (state.rooms[clean]) {
      delete state.rooms[clean];
      writeHubState(state);
    }
    this.broadcast({ type: 'ROOM_CLOSED', roomCode: clean });
  }

  getLocalQuizRoom(roomCode: string): LocalQuizRoomState | null {
    const clean = String(roomCode || '').trim().toUpperCase();
    return readHubState().rooms[clean] || null;
  }

  joinLocalQuizRoom({
    roomCode,
    playerUid,
    nickname,
    avatarColor,
  }: {
    roomCode: string;
    playerUid: string;
    nickname: string;
    avatarColor: string;
  }): LocalQuizRoomState {
    const clean = String(roomCode || '').trim().toUpperCase();
    const state = readHubState();
    const room = state.rooms[clean];
    if (!room) throw new Error(`No local room found for PIN ${clean}.`);
    if (room.status === RoomStatus.PODIUM) {
      throw new Error('This quiz round has already finished.');
    }
    const isHostJoining = room.hostUid === playerUid;
    if (!isHostJoining && room.kickedUids?.includes(playerUid)) {
      throw new Error('You were removed from this room by the host.');
    }
    if (!isHostJoining && !room.players[playerUid] && room.locked) {
      throw new Error('This room is locked by the host.');
    }
    if (!room.players[playerUid]) {
      room.players[playerUid] = {
        uid: playerUid,
        playerUid,
        roomCode: clean,
        hostUid: room.hostUid,
        nickname: nickname || 'Explorer',
        avatarColor: avatarColor || 'INDIGO',
        score: 0,
        streak: 0,
        lastAnswerIndex: -1,
        lastAnsweredQuestion: -1,
        lastAnswerCorrect: false,
        lastPointsEarned: 0,
      };
    } else {
      room.players[playerUid].nickname = nickname || room.players[playerUid].nickname;
      room.players[playerUid].avatarColor = avatarColor || room.players[playerUid].avatarColor;
    }
    room.updatedAtMs = Date.now();
    writeHubState(state);
    this.broadcast({ type: 'ROOM_UPDATED', roomCode: clean });
    return room;
  }

  setLocalQuizLocked(roomCode: string, locked: boolean): LocalQuizRoomState | null {
    const clean = String(roomCode || '').trim().toUpperCase();
    if (!clean) return null;
    const state = readHubState();
    const room = state.rooms[clean];
    if (!room) return null;
    room.locked = Boolean(locked);
    room.updatedAtMs = Date.now();
    writeHubState(state);
    this.broadcast({ type: 'ROOM_UPDATED', roomCode: clean });
    return room;
  }

  kickLocalQuizPlayer(roomCode: string, playerUid: string): LocalQuizRoomState | null {
    const clean = String(roomCode || '').trim().toUpperCase();
    if (!clean || !playerUid) return null;
    const state = readHubState();
    const room = state.rooms[clean];
    if (!room || room.hostUid === playerUid) return null;
    if (room.players && room.players[playerUid]) {
      delete room.players[playerUid];
    }
    const existingKicked = Array.isArray(room.kickedUids) ? room.kickedUids : [];
    if (!existingKicked.includes(playerUid)) {
      room.kickedUids = [...existingKicked, playerUid];
    }
    room.leaderboard = sanitizeMasterLeaderboardEntries(Object.values(room.players || {}));
    room.updatedAtMs = Date.now();
    writeHubState(state);
    this.broadcast({ type: 'ROOM_UPDATED', roomCode: clean });
    return room;
  }

  /**
   * Removes the player silently from the room roster WITHOUT writing a [LEAVE|...]
   * message to room.messages, so only the host's departure diff detects and floats an alert.
   */
  leaveLocalQuizRoom({
    roomCode,
    playerUid,
  }: {
    roomCode: string;
    playerUid: string;
  }): LocalQuizRoomState | null {
    const clean = String(roomCode || '').trim().toUpperCase();
    if (!clean || !playerUid) return null;
    const state = readHubState();
    const room = state.rooms[clean];
    if (!room) return null;
    if (room.players && room.players[playerUid]) {
      delete room.players[playerUid];
    }
    room.updatedAtMs = Date.now();
    writeHubState(state);
    this.broadcast({ type: 'ROOM_UPDATED', roomCode: clean });
    return room;
  }

  markLocalQuizBridged(roomCode: string, cloudPin: string): LocalQuizRoomState | null {
    const clean = String(roomCode || '').trim().toUpperCase();
    const cleanCloud = String(cloudPin || '').trim().toUpperCase();
    const state = readHubState();
    const room = state.rooms[clean];
    if (!room || !cleanCloud) return null;
    room.bridgedCloudPin = cleanCloud;
    room.updatedAtMs = Date.now();
    writeHubState(state);
    this.broadcast({ type: 'ROOM_UPDATED', roomCode: clean });
    return room;
  }

  submitLocalRoomAnswer({
    roomCode,
    playerUid,
    questionIndex,
    selectedIndex,
    correct,
    pointsEarned,
    preserveStreak = false,
    answerText,
  }: {
    roomCode: string;
    playerUid: string;
    questionIndex: number;
    selectedIndex: number;
    correct: boolean;
    pointsEarned: number;
    newScore?: number;
    newStreak?: number;
    preserveStreak?: boolean;
    answerText?: string;
  }): LocalQuizRoomState | null {
    const clean = String(roomCode || '').trim().toUpperCase();
    const state = readHubState();
    const room = state.rooms[clean];
    if (!room || !room.players[playerUid]) return null;
    const p = room.players[playerUid];
    const next = applyQuizAnswerScoreDelta(p, {
      questionIndex,
      selectedIndex,
      correct,
      pointsEarned,
      preserveStreak,
    });
    if (next.alreadyAnswered) {
      return room;
    }
    p.score = next.score;
    p.streak = next.streak;
    p.lastAnswerIndex = next.lastAnswerIndex;
    p.lastAnsweredQuestion = next.lastAnsweredQuestion;
    p.lastAnswerCorrect = next.lastAnswerCorrect;
    p.lastPointsEarned = next.lastPointsEarned;
    if (typeof answerText === 'string' && answerText.trim()) {
      p.lastAnswerText = answerText.trim().slice(0, 120);
    }
    room.leaderboard = sanitizeMasterLeaderboardEntries(Object.values(room.players));
    room.updatedAtMs = Date.now();
    writeHubState(state);
    this.broadcast({ type: 'ROOM_UPDATED', roomCode: clean });
    return room;
  }

  advanceLocalRoomPhase({
    roomCode,
    newStatus,
    questionIndex,
    questionStartedAtMs,
    leaderboard,
  }: {
    roomCode: string;
    newStatus: RoomStatus | string;
    questionIndex: number;
    questionStartedAtMs: number;
    leaderboard: RoomPlayer[];
  }): void {
    const clean = String(roomCode || '').trim().toUpperCase();
    const state = readHubState();
    const room = state.rooms[clean];
    if (!room) return;
    room.status = newStatus;
    room.currentQuestionIndex = questionIndex;
    room.questionStartedAtMs = questionStartedAtMs;
    room.paused = false;
    room.pausedRemainingSec = undefined;
    room.leaderboard = leaderboard || [];
    room.updatedAtMs = Date.now();
    writeHubState(state);
    this.broadcast({ type: 'ROOM_UPDATED', roomCode: clean });
  }

  setLocalRoomTimerState({
    roomCode,
    paused,
    pausedRemainingSec,
    questionStartedAtMs,
  }: {
    roomCode: string;
    paused: boolean;
    pausedRemainingSec?: number;
    questionStartedAtMs?: number;
  }): void {
    const clean = String(roomCode || '').trim().toUpperCase();
    const state = readHubState();
    const room = state.rooms[clean];
    if (!room) return;
    room.paused = paused;
    room.pausedRemainingSec = paused ? pausedRemainingSec : undefined;
    if (typeof questionStartedAtMs === 'number' && questionStartedAtMs > 0) {
      room.questionStartedAtMs = questionStartedAtMs;
    }
    room.updatedAtMs = Date.now();
    writeHubState(state);
    this.broadcast({ type: 'ROOM_UPDATED', roomCode: clean });
  }

  sendLocalRoomMessage({
    roomCode,
    senderUid,
    senderName,
    avatarColor,
    hostSender,
    messageType,
    text,
  }: {
    roomCode: string;
    senderUid: string;
    senderName: string;
    avatarColor: string;
    hostSender: boolean;
    messageType: 'TEXT' | 'REACTION';
    text: string;
  }): void {
    const clean = String(roomCode || '').trim().toUpperCase();
    const state = readHubState();
    const room = state.rooms[clean];
    if (!room) return;
    const msg: RoomChatMessage = {
      id: `rmsg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      roomCode: clean,
      senderUid,
      senderName,
      avatarColor,
      hostSender: Boolean(hostSender),
      messageType: messageType || 'TEXT',
      text,
      createdAtMs: Date.now(),
    };
    room.messages = [...(room.messages || []), msg].slice(-80);
    room.updatedAtMs = Date.now();
    writeHubState(state);
    this.broadcast({ type: 'ROOM_UPDATED', roomCode: clean });
  }

  deleteLocalRoomMessage({
    roomCode,
    messageId,
  }: {
    roomCode: string;
    messageId: string;
  }): LocalQuizRoomState | null {
    const clean = String(roomCode || '').trim().toUpperCase();
    if (!clean || !messageId) return null;
    const state = readHubState();
    const room = state.rooms[clean];
    if (!room) return null;
    room.messages = (room.messages || []).filter((m) => m.id !== messageId);
    room.updatedAtMs = Date.now();
    writeHubState(state);
    this.broadcast({ type: 'ROOM_UPDATED', roomCode: clean });
    return room;
  }

  rematchLocalQuizRoom({
    roomCode,
    questions,
  }: {
    roomCode: string;
    questions?: QuizQuestion[];
  }): LocalQuizRoomState | null {
    const clean = String(roomCode || '').trim().toUpperCase();
    const state = readHubState();
    const room = state.rooms[clean];
    if (!room) return null;
    room.status = RoomStatus.LOBBY;
    room.currentQuestionIndex = 0;
    room.questionStartedAtMs = 0;
    room.leaderboard = [];
    if (Array.isArray(questions) && questions.length > 0) {
      room.questions = questions.slice(0, 60);
    }
    for (const uid of Object.keys(room.players || {})) {
      room.players[uid] = {
        ...room.players[uid],
        score: 0,
        streak: 0,
        lastAnswerIndex: -1,
        lastAnsweredQuestion: -1,
        lastAnswerCorrect: false,
        lastPointsEarned: 0,
      };
    }
    room.updatedAtMs = Date.now();
    writeHubState(state);
    this.broadcast({ type: 'ROOM_UPDATED', roomCode: clean });
    return room;
  }

  createSpeakingRoom({
    hostUid,
    hostName,
    avatarColor,
    challengeId,
    cefrFilter = 'ALL',
    categoryFilter = 'ALL',
    totalRounds = 2,
    turnDurationSec = 45,
  }: {
    hostUid: string;
    hostName: string;
    avatarColor: string;
    challengeId: string;
    cefrFilter?: string;
    categoryFilter?: string;
    totalRounds?: number;
    turnDurationSec?: number;
  }): LocalSpeakingRoom {
    const state = readHubState();
    let code = generatePin6();
    while (state.speakingRooms[code]) code = generatePin6();

    const room: LocalSpeakingRoom = {
      roomCode: code,
      hostUid,
      hostName: hostName || 'Host',
      status: 'ACTIVE',
      roundNumber: 1,
      totalRounds: Math.min(3, Math.max(1, totalRounds)),
      turnDurationSec: Math.min(90, Math.max(20, turnDurationSec)),
      cefrFilter,
      categoryFilter,
      challengeId,
      players: {
        [hostUid]: {
          playerUid: hostUid,
          nickname: hostName || 'Host',
          avatarColor: avatarColor || 'INDIGO',
          totalScore: 0,
          turnsPlayed: 0,
          bestTurnScore: 0,
          bonusWordsMatched: 0,
        },
      },
      turns: [],
      updatedAtMs: Date.now(),
    };

    for (const [existingCode, existingRoom] of Object.entries(state.speakingRooms || {})) {
      if (existingRoom.hostUid === hostUid && existingRoom.status !== 'FINISHED') {
        delete state.speakingRooms[existingCode];
      }
    }
    state.speakingRooms[code] = room;
    writeHubState(state);
    this.broadcast({ type: 'SPEAKING_ROOM_UPDATED', roomCode: code });
    return room;
  }

  getSpeakingRoom(roomCode: string): LocalSpeakingRoom | null {
    const clean = String(roomCode || '').trim().toUpperCase();
    return readHubState().speakingRooms[clean] || null;
  }

  joinSpeakingRoom({
    roomCode,
    playerUid,
    nickname,
    avatarColor,
  }: {
    roomCode: string;
    playerUid: string;
    nickname: string;
    avatarColor: string;
  }): LocalSpeakingRoom {
    const clean = String(roomCode || '').trim().toUpperCase();
    const state = readHubState();
    const room = state.speakingRooms[clean];
    if (!room) throw new Error(`No Speaking Competition room found for PIN ${clean}.`);
    if (room.kickedUids?.includes(playerUid) && room.hostUid !== playerUid) {
      throw new Error('You were removed from this Speaking room by the host.');
    }
    if (room.locked && room.hostUid !== playerUid && !room.players[playerUid]) {
      throw new Error('This Speaking room is locked by the host.');
    }
    if (!room.players[playerUid]) {
      room.players[playerUid] = {
        playerUid,
        nickname: nickname || 'Speaker',
        avatarColor: avatarColor || 'CORAL',
        totalScore: 0,
        turnsPlayed: 0,
        bestTurnScore: 0,
        bonusWordsMatched: 0,
      };
    } else {
      room.players[playerUid].nickname = nickname || room.players[playerUid].nickname;
      room.players[playerUid].avatarColor = avatarColor || room.players[playerUid].avatarColor;
    }
    room.updatedAtMs = Date.now();
    writeHubState(state);
    this.broadcast({ type: 'SPEAKING_ROOM_UPDATED', roomCode: clean });
    return room;
  }

  rollSpeakingRoomChallenge({
    roomCode,
    challengeId,
    nextRound,
    status,
  }: {
    roomCode: string;
    challengeId: string;
    nextRound?: number;
    status?: 'LOBBY' | 'ACTIVE' | 'FINISHED';
  }): LocalSpeakingRoom | null {
    const clean = String(roomCode || '').trim().toUpperCase();
    const state = readHubState();
    const room = state.speakingRooms[clean];
    if (!room) return null;
    room.challengeId = challengeId;
    if (typeof nextRound === 'number') room.roundNumber = nextRound;
    if (status) room.status = status;
    room.updatedAtMs = Date.now();
    writeHubState(state);
    this.broadcast({ type: 'SPEAKING_ROOM_UPDATED', roomCode: clean });
    return room;
  }

  submitSpeakingRoomTurn({
    roomCode,
    turn,
  }: {
    roomCode: string;
    turn: LocalSpeakingTurn;
  }): LocalSpeakingRoom | null {
    const clean = String(roomCode || '').trim().toUpperCase();
    const state = readHubState();
    const room = state.speakingRooms[clean];
    if (!room) return null;
    if (!room.players[turn.playerUid]) {
      room.players[turn.playerUid] = {
        playerUid: turn.playerUid,
        nickname: turn.playerName,
        avatarColor: 'INDIGO',
        totalScore: 0,
        turnsPlayed: 0,
        bestTurnScore: 0,
        bonusWordsMatched: 0,
      };
    }
    room.turns = [...room.turns, turn].slice(-60);
    const p = room.players[turn.playerUid];
    const playerTurns = room.turns.filter(
      (t) => t.playerUid === turn.playerUid && !isSpeakingControlTurn(t)
    );
    p.totalScore = playerTurns.reduce((s, t) => s + Number(t.totalScore || 0), 0);
    p.turnsPlayed = playerTurns.length;
    p.bestTurnScore = playerTurns.reduce((mx, t) => Math.max(mx, Number(t.totalScore || 0)), 0);
    p.bonusWordsMatched = playerTurns.reduce(
      (s, t) => s + (t.matchedTargetWords?.length || 0),
      0
    );
    room.updatedAtMs = Date.now();
    writeHubState(state);
    this.broadcast({ type: 'SPEAKING_ROOM_UPDATED', roomCode: clean });
    return room;
  }

  leaveSpeakingRoom({
    roomCode,
    playerUid,
  }: {
    roomCode: string;
    playerUid: string;
  }): void {
    const clean = String(roomCode || '').trim().toUpperCase();
    const state = readHubState();
    const room = state.speakingRooms[clean];
    if (!room) return;
    if (room.hostUid === playerUid) {
      delete state.speakingRooms[clean];
    } else if (room.players[playerUid]) {
      delete room.players[playerUid];
      room.updatedAtMs = Date.now();
    }
    writeHubState(state);
    this.broadcast({ type: 'SPEAKING_ROOM_UPDATED', roomCode: clean });
  }

  setLocalSpeakingLocked(roomCode: string, locked: boolean): LocalSpeakingRoom | null {
    const clean = String(roomCode || '').trim().toUpperCase();
    const state = readHubState();
    const room = state.speakingRooms[clean];
    if (!room) return null;
    room.locked = locked;
    room.updatedAtMs = Date.now();
    writeHubState(state);
    this.broadcast({ type: 'SPEAKING_ROOM_UPDATED', roomCode: clean });
    return room;
  }

  kickLocalSpeakingPlayer(roomCode: string, playerUid: string): LocalSpeakingRoom | null {
    const clean = String(roomCode || '').trim().toUpperCase();
    const state = readHubState();
    const room = state.speakingRooms[clean];
    if (!room || !playerUid || room.hostUid === playerUid) return null;
    if (room.players && room.players[playerUid]) {
      delete room.players[playerUid];
    }
    const prevKicked = room.kickedUids || [];
    if (!prevKicked.includes(playerUid)) {
      room.kickedUids = [...prevKicked, playerUid];
    }
    room.updatedAtMs = Date.now();
    writeHubState(state);
    this.broadcast({ type: 'SPEAKING_ROOM_UPDATED', roomCode: clean });
    return room;
  }

  markLocalSpeakingBridged(roomCode: string, cloudPin: string): LocalSpeakingRoom | null {
    const clean = String(roomCode || '').trim().toUpperCase();
    const cleanCloud = String(cloudPin || '').trim().toUpperCase();
    const state = readHubState();
    const room = state.speakingRooms[clean];
    if (!room || !cleanCloud) return null;
    room.bridgedCloudPin = cleanCloud;
    room.updatedAtMs = Date.now();
    writeHubState(state);
    this.broadcast({ type: 'SPEAKING_ROOM_UPDATED', roomCode: clean });
    return room;
  }
}

export const nearbySync = new NearbySyncService();
