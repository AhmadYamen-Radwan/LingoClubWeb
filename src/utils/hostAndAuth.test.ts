import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { CefrLevel, RoomStatus } from '../types';
import { buildGoogleOAuthCustomParams, extractGoogleOAuthClientId } from './authConfig';
import { resolveAutoResumeRoute } from './gameLogic';
import { offlineStore } from '../services/offlineStore';
import { nearbySync, rebuildTeamMetrics } from '../services/nearbySync';
import {
  CLOUD_JOIN_OFFLINE_ERROR,
  STALE_CLOUD_ROOM_MAX_AGE_MS,
  assertCloudJoinOnline,
  buildRoomMessagesSignature,
  buildRoomPlayersSignature,
  clearRoomClosed,
  ensureGuestProfileUserId,
  filterActiveCloudRooms,
  formatRoomErrorMessage,
  generateGuestActorId,
  isGuestActorId,
  isRoomNotFoundLikeError,
  markRoomClosed,
  resolveEffectiveUid,
  shouldAcceptCollectionSnapshot,
  shouldAcceptRoomSnapshot,
  shouldRestoreBookmarkedRoom,
  shouldTriggerFocusResumeSync,
} from './roomAccess';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(idx: number) {
      return Array.from(map.keys())[idx] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, val: string) {
      map.set(key, String(val));
    },
  };
}

test('Google OAuth config uses oAuthClientId from firebase-applet-config.json', () => {
  const cfgPath = path.join(process.cwd(), 'firebase-applet-config.json');
  const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  const clientId = extractGoogleOAuthClientId(raw);
  assert.ok(clientId.endsWith('.apps.googleusercontent.com'));
  assert.equal(clientId, raw.oAuthClientId);

  const params = buildGoogleOAuthCustomParams(clientId);
  assert.equal(params.prompt, 'select_account');
  assert.equal(params.client_id, raw.oAuthClientId);
});

test('Host Quiz room enrolls host and accumulates scores cleanly across multiple questions', (t) => {
  const prevWindow = (globalThis as Record<string, unknown>).window;
  const prevStorage = (globalThis as Record<string, unknown>).localStorage;
  const storage = createMemoryStorage();
  (globalThis as Record<string, unknown>).window = { localStorage: storage };
  (globalThis as Record<string, unknown>).localStorage = storage;

  t.after(() => {
    if (prevWindow === undefined) delete (globalThis as Record<string, unknown>).window;
    else (globalThis as Record<string, unknown>).window = prevWindow;
    if (prevStorage === undefined) delete (globalThis as Record<string, unknown>).localStorage;
    else (globalThis as Record<string, unknown>).localStorage = prevStorage;
  });

  const room = nearbySync.createLocalQuizRoom({
    hostUid: 'host_1',
    hostName: 'Maya',
    quizTitle: 'B2 Expressions',
    cefrLevel: CefrLevel.B2,
    questions: [
      {
        type: 'MULTIPLE_CHOICE',
        prompt: 'Question 1',
        options: ['A', 'B', 'C', 'D'],
        correctIndex: 0,
      },
      {
        type: 'MULTIPLE_CHOICE',
        prompt: 'Question 2',
        options: ['A', 'B', 'C', 'D'],
        correctIndex: 1,
      },
      {
        type: 'MULTIPLE_CHOICE',
        prompt: 'Question 3',
        options: ['A', 'B', 'C', 'D'],
        correctIndex: 2,
      },
    ],
  });

  // Host + player join
  nearbySync.joinLocalQuizRoom({
    roomCode: room.roomCode,
    playerUid: 'host_1',
    nickname: 'Maya',
    avatarColor: 'INDIGO',
  });
  nearbySync.joinLocalQuizRoom({
    roomCode: room.roomCode,
    playerUid: 'player_2',
    nickname: 'Omar',
    avatarColor: 'CORAL',
  });

  // Q0
  nearbySync.advanceLocalRoomPhase({
    roomCode: room.roomCode,
    newStatus: RoomStatus.QUESTION,
    questionIndex: 0,
    questionStartedAtMs: Date.now(),
    leaderboard: [],
  });
  nearbySync.submitLocalRoomAnswer({
    roomCode: room.roomCode,
    playerUid: 'host_1',
    questionIndex: 0,
    selectedIndex: 0,
    correct: true,
    pointsEarned: 850,
    newScore: 850,
    newStreak: 1,
  });

  // Duplicate Q0 submission should not double count
  nearbySync.submitLocalRoomAnswer({
    roomCode: room.roomCode,
    playerUid: 'host_1',
    questionIndex: 0,
    selectedIndex: 0,
    correct: true,
    pointsEarned: 850,
    newScore: 1700,
    newStreak: 2,
  });

  let latest = nearbySync.getLocalQuizRoom(room.roomCode)!;
  assert.equal(latest.players.host_1.score, 850);
  assert.equal(latest.players.host_1.streak, 1);

  // Q1: even if caller passes a stale newScore=900, persisted prevScore (850) + pointsEarned (900) = 1750!
  nearbySync.advanceLocalRoomPhase({
    roomCode: room.roomCode,
    newStatus: RoomStatus.QUESTION,
    questionIndex: 1,
    questionStartedAtMs: Date.now(),
    leaderboard: [],
  });
  nearbySync.submitLocalRoomAnswer({
    roomCode: room.roomCode,
    playerUid: 'host_1',
    questionIndex: 1,
    selectedIndex: 1,
    correct: true,
    pointsEarned: 900,
    newScore: 900,
    newStreak: 1,
  });

  latest = nearbySync.getLocalQuizRoom(room.roomCode)!;
  assert.equal(latest.players.host_1.score, 1750);
  assert.equal(latest.players.host_1.streak, 2);

  // Q2: wrong answer preserves accumulated score (1750) and resets streak to 0
  nearbySync.submitLocalRoomAnswer({
    roomCode: room.roomCode,
    playerUid: 'host_1',
    questionIndex: 2,
    selectedIndex: 0,
    correct: false,
    pointsEarned: 0,
    newScore: 1750,
    newStreak: 0,
  });
  latest = nearbySync.getLocalQuizRoom(room.roomCode)!;
  assert.equal(latest.players.host_1.score, 1750);
  assert.equal(latest.players.host_1.streak, 0);
});

test('Host Arcade enrolls host, allows team switching, and never wipes Host points when teammates score', (t) => {
  const prevWindow = (globalThis as Record<string, unknown>).window;
  const prevStorage = (globalThis as Record<string, unknown>).localStorage;
  const storage = createMemoryStorage();
  (globalThis as Record<string, unknown>).window = { localStorage: storage };
  (globalThis as Record<string, unknown>).localStorage = storage;

  t.after(() => {
    if (prevWindow === undefined) delete (globalThis as Record<string, unknown>).window;
    else (globalThis as Record<string, unknown>).window = prevWindow;
    if (prevStorage === undefined) delete (globalThis as Record<string, unknown>).localStorage;
    else (globalThis as Record<string, unknown>).localStorage = prevStorage;
  });

  const room = nearbySync.createHostArcadeRoom({
    hostUid: 'host_9',
    hostName: 'Layla',
    gameMode: 'ROCKET',
    gameTitle: 'Rocket Fuel Race',
    teamCount: 2,
    targetTasks: 8,
  });

  assert.ok(room.players.host_9, 'Host should be enrolled in room players');
  const firstTeamId = room.teams[0].id;
  const secondTeamId = room.teams[1].id;
  assert.equal(room.players.host_9.teamId, firstTeamId);

  // Host switches team in lobby
  const switched = nearbySync.assignHostArcadeTeam({
    roomCode: room.roomCode,
    playerUid: 'host_9',
    teamId: secondTeamId,
  })!;
  assert.equal(switched.players.host_9.teamId, secondTeamId);

  // Switch back to team 0 and score points
  nearbySync.assignHostArcadeTeam({
    roomCode: room.roomCode,
    playerUid: 'host_9',
    teamId: firstTeamId,
  });
  nearbySync.recordHostArcadeTask({
    roomCode: room.roomCode,
    playerUid: 'host_9',
    correct: true,
    pointsDelta: 120,
    streak: 1,
  });

  // Teammate joins same team and scores points — Host's 120 pts must NOT be wiped
  nearbySync.joinHostArcadeRoom({
    roomCode: room.roomCode,
    playerUid: 'guest_1',
    nickname: 'Ziad',
    preferredTeamId: firstTeamId,
  });
  const afterGuest = nearbySync.recordHostArcadeTask({
    roomCode: room.roomCode,
    playerUid: 'guest_1',
    correct: true,
    pointsDelta: 80,
    streak: 1,
  })!;

  assert.equal(afterGuest.players.host_9.points, 120);
  assert.equal(afterGuest.players.guest_1.points, 80);
  assert.equal(afterGuest.teamMetrics[firstTeamId].points, 200);
  assert.equal(afterGuest.teamMetrics[firstTeamId].completedTasks, 2);

  // Rebuilding metrics preserves summed total
  const rebuilt = rebuildTeamMetrics(afterGuest);
  assert.equal(rebuilt[firstTeamId].points, 200);
});

test('resolveAutoResumeRoute resumes authenticated or offline sessions without bypassing explicit auth or manual sign-out', () => {
  assert.equal(
    resolveAutoResumeRoute({
      currentRoute: 'auth',
      hasAuthenticatedUser: true,
      savedSessionMode: null,
    }),
    'home'
  );

  assert.equal(
    resolveAutoResumeRoute({
      currentRoute: 'auth',
      hasAuthenticatedUser: true,
      savedSessionMode: 'CLOUD',
      activeRoomBookmark: { kind: 'QUIZ' },
    }),
    'quiz'
  );

  assert.equal(
    resolveAutoResumeRoute({
      currentRoute: 'auth',
      hasAuthenticatedUser: false,
      savedSessionMode: 'OFFLINE',
      activeRoomBookmark: { kind: 'ARCADE' },
    }),
    'arcade'
  );

  assert.equal(
    resolveAutoResumeRoute({
      currentRoute: 'auth',
      hasAuthenticatedUser: true,
      savedSessionMode: 'CLOUD',
      activeRoomBookmark: { kind: 'SPEAKING' },
    }),
    'speaking'
  );

  assert.equal(
    resolveAutoResumeRoute({
      currentRoute: 'auth',
      explicitViewParam: 'auth',
      hasAuthenticatedUser: true,
      savedSessionMode: 'CLOUD',
    }),
    null
  );

  assert.equal(
    resolveAutoResumeRoute({
      currentRoute: 'auth',
      manualSignedOut: true,
      hasAuthenticatedUser: true,
      savedSessionMode: 'CLOUD',
    }),
    null
  );

  assert.equal(
    resolveAutoResumeRoute({
      currentRoute: 'home',
      hasAuthenticatedUser: true,
      savedSessionMode: 'CLOUD',
    }),
    null
  );
});

test('offlineStore persists and clears sessionMode cleanly', (t) => {
  const prevStorage = (globalThis as Record<string, unknown>).localStorage;
  const storage = createMemoryStorage();
  (globalThis as Record<string, unknown>).localStorage = storage;

  t.after(() => {
    if (prevStorage === undefined) delete (globalThis as Record<string, unknown>).localStorage;
    else (globalThis as Record<string, unknown>).localStorage = prevStorage;
  });

  assert.equal(offlineStore.getSessionMode(), null);

  offlineStore.setSessionMode('CLOUD');
  assert.equal(offlineStore.getSessionMode(), 'CLOUD');

  offlineStore.setSessionMode('OFFLINE');
  assert.equal(offlineStore.getSessionMode(), 'OFFLINE');

  offlineStore.setSessionMode(null);
  assert.equal(offlineStore.getSessionMode(), null);
});

test('guest actor ID generation, normalization, and effective UID resolution', () => {
  const idA = generateGuestActorId();
  const idB = generateGuestActorId();
  assert.notEqual(idA, idB);
  assert.equal(isGuestActorId(idA), true);
  assert.equal(isGuestActorId('offline_explorer'), false);
  assert.equal(isGuestActorId('guest_short'), false);

  assert.equal(ensureGuestProfileUserId(idA), idA);
  const upgraded = ensureGuestProfileUserId('offline_explorer');
  assert.equal(isGuestActorId(upgraded), true);

  assert.equal(
    resolveEffectiveUid({ authUid: 'firebase_uid_1', isOfflineMode: false, profileUserId: idA }),
    'firebase_uid_1'
  );
  assert.equal(
    resolveEffectiveUid({ authUid: 'firebase_uid_1', isOfflineMode: true, profileUserId: idA }),
    idA
  );
});

test('closed room tracking prevents stale snapshots or auto-reopen until re-hosted/re-joined', () => {
  const closed = new Set<string>();
  assert.equal(shouldAcceptRoomSnapshot({ roomCode: 'ABC123', closedCodes: closed }), true);

  markRoomClosed(closed, 'abc123');
  assert.equal(shouldAcceptRoomSnapshot({ roomCode: 'ABC123', closedCodes: closed }), false);

  assert.equal(
    shouldRestoreBookmarkedRoom({
      bookmark: { kind: 'QUIZ', mode: 'CLOUD', roomCode: 'ABC123', isHost: true, title: 'Quiz', updatedAtMs: 1 },
      isOfflineMode: false,
      hasAuthUser: true,
      browserOnline: true,
      closedCodes: closed,
    }),
    false
  );

  clearRoomClosed(closed, 'ABC123');
  assert.equal(shouldAcceptRoomSnapshot({ roomCode: 'ABC123', closedCodes: closed }), true);
});

test('shouldRestoreBookmarkedRoom allows online guests to restore joined Cloud rooms but blocks offline Cloud restore and guest hosts', () => {
  const closed = new Set<string>();

  // Online guest restoring joined Cloud Quiz room -> allowed
  assert.equal(
    shouldRestoreBookmarkedRoom({
      bookmark: { kind: 'QUIZ', mode: 'CLOUD', roomCode: 'PIN123', isHost: false, title: 'Quiz', updatedAtMs: 1 },
      isOfflineMode: true,
      hasAuthUser: false,
      browserOnline: true,
      closedCodes: closed,
    }),
    true
  );

  // Offline guest restoring joined Cloud Quiz room -> blocked
  assert.equal(
    shouldRestoreBookmarkedRoom({
      bookmark: { kind: 'QUIZ', mode: 'CLOUD', roomCode: 'PIN123', isHost: false, title: 'Quiz', updatedAtMs: 1 },
      isOfflineMode: true,
      hasAuthUser: false,
      browserOnline: false,
      closedCodes: closed,
    }),
    false
  );

  // Offline / unauthenticated user restoring host Cloud room -> blocked
  assert.equal(
    shouldRestoreBookmarkedRoom({
      bookmark: { kind: 'ARCADE', mode: 'CLOUD', roomCode: 'PIN123', isHost: true, title: 'Arcade', updatedAtMs: 1 },
      isOfflineMode: true,
      hasAuthUser: false,
      browserOnline: true,
      closedCodes: closed,
    }),
    false
  );

  // Signed-in host restoring open Cloud room -> allowed
  assert.equal(
    shouldRestoreBookmarkedRoom({
      bookmark: { kind: 'ARCADE', mode: 'CLOUD', roomCode: 'PIN123', isHost: true, title: 'Arcade', updatedAtMs: 1 },
      isOfflineMode: false,
      hasAuthUser: true,
      browserOnline: true,
      closedCodes: closed,
    }),
    true
  );

  // Local room always restores when unclosed
  assert.equal(
    shouldRestoreBookmarkedRoom({
      bookmark: { kind: 'SPEAKING', mode: 'LOCAL', roomCode: 'LOC999', isHost: true, title: 'Speaking', updatedAtMs: 1 },
      isOfflineMode: true,
      hasAuthUser: false,
      browserOnline: false,
      closedCodes: closed,
    }),
    true
  );
});

test('assertCloudJoinOnline rejects offline browser and unreachable Firestore server', async () => {
  await assert.rejects(
    () => assertCloudJoinOnline({ browserOnline: false, testServerReachable: async () => true }),
    { message: CLOUD_JOIN_OFFLINE_ERROR }
  );
  await assert.rejects(
    () => assertCloudJoinOnline({ browserOnline: true, testServerReachable: async () => false }),
    { message: CLOUD_JOIN_OFFLINE_ERROR }
  );
  await assert.doesNotReject(() =>
    assertCloudJoinOnline({ browserOnline: true, testServerReachable: async () => true })
  );
});

test('formatRoomErrorMessage strips raw authInfo JSON and translates Firestore permission/offline errors cleanly', () => {
  const rawAuthInfo = JSON.stringify({
    error: '7 PERMISSION_DENIED: Missing or insufficient permissions.',
    operationType: 'get',
    path: 'speaking_rooms/ABC123',
    authInfo: { userId: undefined, providerInfo: [] },
  });
  const formatted = formatRoomErrorMessage(new Error(rawAuthInfo));
  assert.ok(!formatted.includes('authInfo'), 'Should never expose raw authInfo JSON');
  assert.ok(!formatted.includes('PERMISSION_DENIED'), 'Should not expose raw gRPC permission string');
  assert.match(formatted, /Room access was denied or this Cloud room has closed/i);

  assert.match(
    formatRoomErrorMessage(new Error('CLOUD_SIGN_IN_REQUIRED')),
    /Sign in with Google/i
  );
  assert.equal(
    formatRoomErrorMessage(new Error('Failed to get document from server.')),
    CLOUD_JOIN_OFFLINE_ERROR
  );
  assert.equal(formatRoomErrorMessage(null, 'Custom fallback'), 'Custom fallback');

  assert.match(
    formatRoomErrorMessage(new Error('CLOUD_SIGN_IN_REQUIRED'), 'fallback', 'ar'),
    /Google/
  );
  assert.match(
    formatRoomErrorMessage(new Error(rawAuthInfo), 'fallback', 'ar'),
    /تعذّر الوصول للغرفة/
  );
  assert.match(
    formatRoomErrorMessage(new Error('Failed to get document from server.'), 'fallback', 'ar'),
    /يلزم اتصال بالإنترنت/
  );
});

test('isRoomNotFoundLikeError distinguishes missing rooms from closed or denied errors', () => {
  const notFound = new Error('No room found with PIN ZZZZ99.');
  notFound.name = 'RoomNotFoundError';
  assert.equal(isRoomNotFoundLikeError(notFound), true);

  const closed = new Error('This room has already ended.');
  closed.name = 'RoomClosedError';
  assert.equal(isRoomNotFoundLikeError(closed), false);

  assert.equal(isRoomNotFoundLikeError(new Error('No speaking competition room found with PIN ABC123.')), true);
  assert.equal(isRoomNotFoundLikeError(new Error('PERMISSION_DENIED')), false);
});

test('filterActiveCloudRooms removes finished statuses and stale rooms older than STALE_CLOUD_ROOM_MAX_AGE_MS', () => {
  const now = 1_700_000_000_000;
  const rooms = [
    { roomCode: 'ACTIVE1', status: 'LOBBY', updatedAtMs: now - 10_000 },
    { roomCode: 'ENDED1', status: 'FINISHED', updatedAtMs: now - 1_000 },
    { roomCode: 'PODIUM1', status: 'PODIUM', updatedAtMs: now - 1_000 },
    { roomCode: 'STALE1', status: 'LOBBY', updatedAtMs: now - STALE_CLOUD_ROOM_MAX_AGE_MS - 1_000 },
  ];
  const filtered = filterActiveCloudRooms(rooms, ['FINISHED', 'PODIUM'], STALE_CLOUD_ROOM_MAX_AGE_MS, now);
  assert.deepEqual(
    filtered.map((r) => r.roomCode),
    ['ACTIVE1']
  );
});

test('shouldRestoreBookmarkedRoom blocks Cloud bookmarks belonging to a different actor ownerUid', () => {
  assert.equal(
    shouldRestoreBookmarkedRoom({
      bookmark: {
        kind: 'QUIZ',
        mode: 'CLOUD',
        roomCode: 'PIN777',
        isHost: false,
        title: 'Quiz',
        updatedAtMs: 1,
        ownerUid: 'guest_owner_123456',
      },
      isOfflineMode: true,
      hasAuthUser: false,
      browserOnline: true,
      currentActorUid: 'firebase_uid_999',
    }),
    false
  );

  assert.equal(
    shouldRestoreBookmarkedRoom({
      bookmark: {
        kind: 'QUIZ',
        mode: 'CLOUD',
        roomCode: 'PIN777',
        isHost: false,
        title: 'Quiz',
        updatedAtMs: 1,
        ownerUid: 'guest_owner_123456',
      },
      isOfflineMode: true,
      hasAuthUser: false,
      browserOnline: true,
      currentActorUid: 'guest_owner_123456',
    }),
    true
  );
});

test('filterActiveCloudRooms filters Quiz/Arcade/Speaking discovery rooms cleanly and local rooms stay non-stacked', (t) => {
  const prevWindow = (globalThis as Record<string, unknown>).window;
  const prevStorage = (globalThis as Record<string, unknown>).localStorage;
  const storage = createMemoryStorage();
  (globalThis as Record<string, unknown>).window = { localStorage: storage };
  (globalThis as Record<string, unknown>).localStorage = storage;

  t.after(() => {
    if (prevWindow === undefined) delete (globalThis as Record<string, unknown>).window;
    else (globalThis as Record<string, unknown>).window = prevWindow;
    if (prevStorage === undefined) delete (globalThis as Record<string, unknown>).localStorage;
    else (globalThis as Record<string, unknown>).localStorage = prevStorage;
  });

  const now = 1_700_000_000_000;
  const quizRooms = [
    { roomCode: 'QZ0001', status: RoomStatus.LOBBY, updatedAtMs: now - 5_000 },
    { roomCode: 'QZ0002', status: RoomStatus.QUESTION, updatedAtMs: now - 5_000 },
    { roomCode: 'QZ0003', status: RoomStatus.PODIUM, updatedAtMs: now - 1_000 },
  ];
  assert.deepEqual(
    filterActiveCloudRooms(quizRooms, [RoomStatus.PODIUM, 'PODIUM', 'FINISHED'], STALE_CLOUD_ROOM_MAX_AGE_MS, now).map(
      (r) => r.roomCode
    ),
    ['QZ0001', 'QZ0002']
  );

  // Creating Quiz, Arcade, and Speaking local rooms keeps clean distinct snapshots without polluting closed rooms
  const qRoom = nearbySync.createLocalQuizRoom({
    hostUid: 'host_clean_1',
    hostName: 'Maya',
    quizTitle: 'Clean Quiz',
    cefrLevel: CefrLevel.B1,
    questions: [{ type: 'MULTIPLE_CHOICE', prompt: 'Q1', options: ['A', 'B'], correctIndex: 0 }],
  });
  const aRoom = nearbySync.createHostArcadeRoom({
    hostUid: 'host_clean_1',
    hostName: 'Maya',
    gameMode: 'ROCKET',
    gameTitle: 'Clean Arcade',
  });
  const sRoom = nearbySync.createSpeakingRoom({
    hostUid: 'host_clean_1',
    hostName: 'Maya',
    avatarColor: 'INDIGO',
    challengeId: 'sp_1',
    cefrFilter: 'ALL',
    categoryFilter: 'ALL',
  });

  assert.ok(nearbySync.getLocalQuizRoom(qRoom.roomCode));
  assert.ok(nearbySync.getHostArcadeRoom(aRoom.roomCode));
  assert.ok(nearbySync.getSpeakingRoom(sRoom.roomCode));

  nearbySync.closeLocalQuizRoom(qRoom.roomCode);
  nearbySync.closeHostArcadeRoom(aRoom.roomCode);
  nearbySync.leaveSpeakingRoom({ roomCode: sRoom.roomCode, playerUid: 'host_clean_1' });

  assert.equal(nearbySync.getLocalQuizRoom(qRoom.roomCode), null);
  assert.equal(nearbySync.getHostArcadeRoom(aRoom.roomCode), null);
  assert.equal(nearbySync.getSpeakingRoom(sRoom.roomCode), null);
});

test('shouldTriggerFocusResumeSync immediately restores after focus loss without 1500ms drops and queues overlapping triggers', () => {
  // 1. Even if last sync completed only 200ms ago, losing focus & returning restores immediately
  assert.deepEqual(
    shouldTriggerFocusResumeSync({
      nowMs: 1200,
      isVisible: true,
      navOnline: true,
      state: { inFlight: false, lastCompletedAtMs: 1000, focusLostAtMs: 1150 },
    }),
    { run: true, queueFollowUp: false }
  );

  // 2. Simultaneous focus + visibilitychange + pageshow within burst window coalesces when focus wasn't lost again
  assert.deepEqual(
    shouldTriggerFocusResumeSync({
      nowMs: 1050,
      isVisible: true,
      navOnline: true,
      state: { inFlight: false, lastCompletedAtMs: 1000, focusLostAtMs: 900 },
    }),
    { run: false, queueFollowUp: false }
  );

  // 3. In-flight overlap queues one immediate follow-up sync rather than silently dropping focus recovery
  assert.deepEqual(
    shouldTriggerFocusResumeSync({
      nowMs: 1300,
      isVisible: true,
      navOnline: true,
      state: { inFlight: true, lastCompletedAtMs: 1000, focusLostAtMs: 1250 },
    }),
    { run: false, queueFollowUp: true }
  );

  // 4. Hidden or offline skips sync cleanly
  assert.deepEqual(
    shouldTriggerFocusResumeSync({
      nowMs: 1300,
      isVisible: false,
      navOnline: true,
      state: { inFlight: false, lastCompletedAtMs: 1000, focusLostAtMs: 1250 },
    }),
    { run: false, queueFollowUp: false }
  );
  assert.deepEqual(
    shouldTriggerFocusResumeSync({
      nowMs: 1300,
      isVisible: true,
      navOnline: false,
      state: { inFlight: false, lastCompletedAtMs: 1000, focusLostAtMs: 1250 },
    }),
    { run: false, queueFollowUp: false }
  );
});

test('shouldAcceptCollectionSnapshot suppresses empty initial fromCache frames without blocking authoritative server empty updates', () => {
  // Empty IndexedDB cache frame before server settles -> suppress so joined players are never wiped
  assert.equal(
    shouldAcceptCollectionSnapshot({
      fromCache: true,
      isEmpty: true,
      hasSettledServerSnapshot: false,
    }),
    false
  );

  // Populated cache frame -> accept immediately
  assert.equal(
    shouldAcceptCollectionSnapshot({
      fromCache: true,
      isEmpty: false,
      hasSettledServerSnapshot: false,
    }),
    true
  );

  // Authoritative empty server snapshot -> accept (e.g. players actually left)
  assert.equal(
    shouldAcceptCollectionSnapshot({
      fromCache: false,
      isEmpty: true,
      hasSettledServerSnapshot: true,
    }),
    true
  );
});

test('buildRoomPlayersSignature and buildRoomMessagesSignature detect identical vs changed concurrent room payloads', () => {
  const sigA = buildRoomPlayersSignature([
    { playerUid: 'u1', nickname: 'Ali', score: 900, lastAnsweredQuestion: 0, lastAnswerIndex: 1, lastAnswerCorrect: true },
    { playerUid: 'u2', nickname: 'Sara', score: 0, lastAnsweredQuestion: -1, lastAnswerIndex: -1, lastAnswerCorrect: false },
  ]);
  const sigB = buildRoomPlayersSignature([
    { playerUid: 'u1', nickname: 'Ali', score: 900, lastAnsweredQuestion: 0, lastAnswerIndex: 1, lastAnswerCorrect: true },
    { playerUid: 'u2', nickname: 'Sara', score: 0, lastAnsweredQuestion: -1, lastAnswerIndex: -1, lastAnswerCorrect: false },
  ]);
  const sigC = buildRoomPlayersSignature([
    { playerUid: 'u1', nickname: 'Ali', score: 900, lastAnsweredQuestion: 0, lastAnswerIndex: 1, lastAnswerCorrect: true },
    { playerUid: 'u2', nickname: 'Sara', score: 820, lastAnsweredQuestion: 0, lastAnswerIndex: 1, lastAnswerCorrect: true },
  ]);
  assert.equal(sigA, sigB);
  assert.notEqual(sigA, sigC);

  const msgA = buildRoomMessagesSignature([{ id: 'm1', senderUid: 'u1', text: 'Ready!', messageType: 'TEXT', createdAtMs: 100 }]);
  const msgB = buildRoomMessagesSignature([{ id: 'm1', senderUid: 'u1', text: 'Ready!', messageType: 'TEXT', createdAtMs: 100 }]);
  const msgC = buildRoomMessagesSignature([
    { id: 'm1', senderUid: 'u1', text: 'Ready!', messageType: 'TEXT', createdAtMs: 100 },
    { id: 'm2', senderUid: 'u2', text: 'Go!', messageType: 'TEXT', createdAtMs: 105 },
  ]);
  assert.equal(msgA, msgB);
  assert.notEqual(msgA, msgC);
});

test('joinLocalQuizRoom keeps quiz contenders individual without team assignment', (t) => {
  const prevWindow = (globalThis as Record<string, unknown>).window;
  const prevStorage = (globalThis as Record<string, unknown>).localStorage;
  const storage = createMemoryStorage();
  (globalThis as Record<string, unknown>).window = { localStorage: storage };
  (globalThis as Record<string, unknown>).localStorage = storage;

  t.after(() => {
    if (prevWindow === undefined) delete (globalThis as Record<string, unknown>).window;
    else (globalThis as Record<string, unknown>).window = prevWindow;
    if (prevStorage === undefined) delete (globalThis as Record<string, unknown>).localStorage;
    else (globalThis as Record<string, unknown>).localStorage = prevStorage;
  });

  const room = nearbySync.createLocalQuizRoom({
    hostUid: 'host_quiz_noteam',
    hostName: 'Lina',
    quizTitle: 'Solo Contenders Quiz',
    cefrLevel: 'B1',
    questions: [
      {
        type: 'MULTIPLE_CHOICE',
        prompt: 'Pick A',
        options: ['A', 'B', 'C', 'D'],
        correctIndex: 0,
      },
    ],
  });

  const updated = nearbySync.joinLocalQuizRoom({
    roomCode: room.roomCode,
    playerUid: 'player_noteam_1',
    nickname: 'Ziad',
    avatarColor: 'MINT',
  });

  const player = updated.players.player_noteam_1;
  assert.ok(player);
  assert.equal(player.teamId, undefined);
  assert.equal(player.teamName, undefined);
});

test('nearbySync setLocalQuizLocked and kickLocalQuizPlayer block fresh joins and kicked players while preserving existing players', (t) => {
  const prevWindow = (globalThis as Record<string, unknown>).window;
  const prevStorage = (globalThis as Record<string, unknown>).localStorage;
  const storage = createMemoryStorage();
  (globalThis as Record<string, unknown>).window = { localStorage: storage };
  (globalThis as Record<string, unknown>).localStorage = storage;

  t.after(() => {
    if (prevWindow === undefined) delete (globalThis as Record<string, unknown>).window;
    else (globalThis as Record<string, unknown>).window = prevWindow;
    if (prevStorage === undefined) delete (globalThis as Record<string, unknown>).localStorage;
    else (globalThis as Record<string, unknown>).localStorage = prevStorage;
  });

  const room = nearbySync.createLocalQuizRoom({
    hostUid: 'host_lock_1',
    hostName: 'Host',
    quizTitle: 'Locked Room Quiz',
    cefrLevel: 'B1',
    questions: [
      {
        type: 'MULTIPLE_CHOICE',
        prompt: 'Pick B',
        options: ['A', 'B', 'C', 'D'],
        correctIndex: 1,
      },
    ],
  });

  // Player 1 joins while unlocked
  nearbySync.joinLocalQuizRoom({
    roomCode: room.roomCode,
    playerUid: 'p_stay',
    nickname: 'Nadia',
    avatarColor: 'MINT',
  });

  // Host locks room
  const locked = nearbySync.setLocalQuizLocked(room.roomCode, true);
  assert.equal(locked?.locked, true);

  // Fresh player cannot join locked room
  assert.throws(
    () =>
      nearbySync.joinLocalQuizRoom({
        roomCode: room.roomCode,
        playerUid: 'p_late',
        nickname: 'Latecomer',
        avatarColor: 'CORAL',
      }),
    /locked/i
  );

  // Already-joined player can still reconnect while locked
  const reconnected = nearbySync.joinLocalQuizRoom({
    roomCode: room.roomCode,
    playerUid: 'p_stay',
    nickname: 'Nadia',
    avatarColor: 'MINT',
  });
  assert.ok(reconnected.players.p_stay);

  // Host kicks p_stay -> removed from roster and blocked from rejoining even after unlock
  const afterKick = nearbySync.kickLocalQuizPlayer(room.roomCode, 'p_stay');
  assert.equal(afterKick?.players.p_stay, undefined);
  assert.equal(afterKick?.kickedUids?.includes('p_stay'), true);

  nearbySync.setLocalQuizLocked(room.roomCode, false);
  assert.throws(
    () =>
      nearbySync.joinLocalQuizRoom({
        roomCode: room.roomCode,
        playerUid: 'p_stay',
        nickname: 'Nadia',
        avatarColor: 'MINT',
      }),
    /removed/i
  );
  // Host cannot kick self
  assert.equal(nearbySync.kickLocalQuizPlayer(room.roomCode, 'host_lock_1'), null);
});

test('computeQuizStreakBonus and annotateStandingsMomentum flag on-fire, rank deltas, and comebacks without inflating points', async () => {
  const { computeQuizStreakBonus, annotateStandingsMomentum } = await import('./quizLogic');
  assert.equal(computeQuizStreakBonus(1, true), 0);
  assert.equal(computeQuizStreakBonus(2, true), 0);
  assert.equal(computeQuizStreakBonus(4, true), 0);
  assert.equal(computeQuizStreakBonus(9, true), 0);
  assert.equal(computeQuizStreakBonus(5, false), 0);

  const annotated = annotateStandingsMomentum(
    [
      {
        rank: 1,
        playerUid: 'u_comeback',
        nickname: 'Omar',
        avatarColor: 'INDIGO',
        score: 2100,
        streak: 3,
        lastPointsEarned: 950,
        lastAnswerCorrect: true,
        answeredThisQuestion: true,
        isCurrentUser: true,
      },
      {
        rank: 2,
        playerUid: 'u_slip',
        nickname: 'Sara',
        avatarColor: 'CORAL',
        score: 1800,
        streak: 0,
        lastPointsEarned: 0,
        lastAnswerCorrect: false,
        answeredThisQuestion: true,
        isCurrentUser: false,
      },
    ],
    { u_slip: 1, u_comeback: 4 },
    2
  );

  assert.equal(annotated[0].rankDelta, 3);
  assert.equal(annotated[0].streakBonus, 0);
  assert.equal(annotated[0].isOnFire, true);
  assert.equal(annotated[0].isComeback, true);

  assert.equal(annotated[1].rankDelta, -1);
  assert.equal(annotated[1].streakBonus, 0);
  assert.equal(annotated[1].isOnFire, false);
  assert.equal(annotated[1].isComeback, false);
});
