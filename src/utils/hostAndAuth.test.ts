import test from 'node:test';
import assert from 'node:assert/strict';
import { nearbySync } from '../services/nearbySync';
import { CefrLevel, RoomStatus } from '../types';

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

function installStorageMock(t: test.TestContext): void {
  const prevStorage = (globalThis as Record<string, unknown>).localStorage;
  const storage = createMemoryStorage();
  (globalThis as Record<string, unknown>).localStorage = storage;
  t.after(() => {
    if (prevStorage === undefined) delete (globalThis as Record<string, unknown>).localStorage;
    else (globalThis as Record<string, unknown>).localStorage = prevStorage;
  });
}

test('Quiz room host pause freezes timer, blocks contender answers, and resets on resume or phase change', (t) => {
  installStorageMock(t);

  const room = nearbySync.createLocalQuizRoom({
    hostUid: 'host-1',
    hostName: 'Host',
    quizTitle: 'Pause Test Quiz',
    cefrLevel: CefrLevel.B1,
    questions: [
      {
        prompt: 'What does "alibi" mean?',
        options: ['Proof of absence', 'Weapon', 'Motive', 'Witness'],
        correctIndex: 0,
        timeLimitSec: 20,
      },
      {
        prompt: 'Pick the synonym of brisk:',
        options: ['Quick', 'Lazy', 'Dark', 'Heavy'],
        correctIndex: 0,
        timeLimitSec: 20,
      },
    ],
  });

  nearbySync.joinLocalQuizRoom({
    roomCode: room.roomCode,
    playerUid: 'player-2',
    nickname: 'Nadia',
    avatarColor: 'MINT',
  });

  // Start question 0
  nearbySync.advanceLocalRoomPhase({
    roomCode: room.roomCode,
    newStatus: RoomStatus.QUESTION,
    questionIndex: 0,
    questionStartedAtMs: Date.now() - 5_000,
    leaderboard: [],
  });

  // Non-host cannot pause
  const ignored = nearbySync.toggleLocalQuizPause({
    roomCode: room.roomCode,
    hostUid: 'player-2',
    paused: true,
  });
  assert.equal(Boolean(ignored?.paused), false);

  // Host pauses
  const pausedRoom = nearbySync.toggleLocalQuizPause({
    roomCode: room.roomCode,
    hostUid: 'host-1',
    paused: true,
  });
  assert.equal(pausedRoom?.paused, true);
  assert.ok((pausedRoom?.pausedRemainingSec ?? 0) >= 14 && (pausedRoom?.pausedRemainingSec ?? 0) <= 16);

  // Answers are rejected/ignored while paused
  const whilePaused = nearbySync.submitLocalRoomAnswer({
    roomCode: room.roomCode,
    playerUid: 'player-2',
    questionIndex: 0,
    selectedIndex: 0,
    correct: true,
    pointsEarned: 800,
  });
  assert.equal(whilePaused?.players['player-2'].score, 0);
  assert.equal(whilePaused?.players['player-2'].lastAnsweredQuestion, -1);

  // Host resumes
  const resumed = nearbySync.toggleLocalQuizPause({
    roomCode: room.roomCode,
    hostUid: 'host-1',
    paused: false,
  });
  assert.equal(resumed?.paused, false);
  assert.equal(resumed?.pausedAtMs, 0);

  // Contender can now submit answer
  const afterResume = nearbySync.submitLocalRoomAnswer({
    roomCode: room.roomCode,
    playerUid: 'player-2',
    questionIndex: 0,
    selectedIndex: 0,
    correct: true,
    pointsEarned: 800,
  });
  assert.equal(afterResume?.players['player-2'].score, 800);

  // Pausing again and advancing phase automatically clears pause state
  nearbySync.toggleLocalQuizPause({ roomCode: room.roomCode, hostUid: 'host-1', paused: true });
  nearbySync.advanceLocalRoomPhase({
    roomCode: room.roomCode,
    newStatus: RoomStatus.REVEAL,
    questionIndex: 0,
    questionStartedAtMs: Date.now(),
    leaderboard: [],
  });
  const revealed = nearbySync.getLocalQuizRoom(room.roomCode);
  assert.equal(revealed?.paused, false);
});

test('Host arcade pause blocks task scoring until resumed by host', (t) => {
  installStorageMock(t);

  const room = nearbySync.createHostArcadeRoom({
    hostUid: 'host-arcade',
    hostName: 'Arcade Host',
    gameMode: 'ROBLOX_OBBY',
    gameTitle: 'Roblox Tower Obby',
  });
  nearbySync.joinHostArcadeRoom({
    roomCode: room.roomCode,
    playerUid: 'p2',
    nickname: 'Omar',
    avatarColor: 'CORAL',
  });
  nearbySync.startHostArcadeRoom({ roomCode: room.roomCode });

  // Non-host pause ignored
  nearbySync.toggleHostArcadePause({ roomCode: room.roomCode, hostUid: 'p2', paused: true });
  assert.equal(nearbySync.getHostArcadeRoom(room.roomCode)?.paused, false);

  // Host pauses match
  const paused = nearbySync.toggleHostArcadePause({
    roomCode: room.roomCode,
    hostUid: 'host-arcade',
    paused: true,
  });
  assert.equal(paused?.paused, true);

  // Recording task while paused does not modify score or tasks
  const blocked = nearbySync.recordHostArcadeTask({
    roomCode: room.roomCode,
    playerUid: 'p2',
    correct: true,
    pointsDelta: 120,
    streak: 1,
    eventLabel: 'Cleared Stage 1',
  });
  assert.equal(blocked?.players['p2'].points, 0);
  assert.equal(blocked?.players['p2'].attemptedTasks, 0);

  // Host resumes -> scoring succeeds
  const resumed = nearbySync.toggleHostArcadePause({
    roomCode: room.roomCode,
    hostUid: 'host-arcade',
    paused: false,
  });
  assert.equal(resumed?.paused, false);

  const scored = nearbySync.recordHostArcadeTask({
    roomCode: room.roomCode,
    playerUid: 'p2',
    correct: true,
    pointsDelta: 120,
    streak: 1,
    eventLabel: 'Cleared Stage 1',
  });
  assert.equal(scored?.players['p2'].points, 120);
  assert.equal(scored?.players['p2'].completedTasks, 1);
});

test('Speaking room host pause blocks turn submissions and resets when rolling next round', (t) => {
  installStorageMock(t);

  const room = nearbySync.createSpeakingRoom({
    hostUid: 'host-spk',
    hostName: 'Speaker Host',
    avatarColor: 'INDIGO',
    challengeId: 'spk_1',
  });
  nearbySync.joinSpeakingRoom({
    roomCode: room.roomCode,
    playerUid: 'p3',
    nickname: 'Tariq',
    avatarColor: 'MINT',
  });

  // Host pauses speaking room
  const paused = nearbySync.toggleSpeakingRoomPause({
    roomCode: room.roomCode,
    hostUid: 'host-spk',
    paused: true,
  });
  assert.equal(paused?.paused, true);

  const turn = {
    id: 'turn_1',
    roundNumber: 1,
    playerUid: 'p3',
    playerName: 'Tariq',
    challengeId: 'spk_1',
    challengeTitle: 'Sample',
    transcript: 'I confidently answered the speaking prompt clearly.',
    totalScore: 84,
    clarityScore: 28,
    scenarioScore: 30,
    vocabBonusScore: 26,
    matchedTargetWords: ['confidently'],
    createdAtMs: Date.now(),
  };

  // Blocked while paused
  const blocked = nearbySync.submitSpeakingRoomTurn({
    roomCode: room.roomCode,
    turn,
  });
  assert.equal(blocked?.turns.length, 0);
  assert.equal(blocked?.players['p3'].totalScore, 0);

  // Resume and submit
  nearbySync.toggleSpeakingRoomPause({
    roomCode: room.roomCode,
    hostUid: 'host-spk',
    paused: false,
  });
  const submitted = nearbySync.submitSpeakingRoomTurn({
    roomCode: room.roomCode,
    turn,
  });
  assert.equal(submitted?.turns.length, 1);
  assert.equal(submitted?.players['p3'].totalScore, 84);

  // Rolling next topic clears pause state if paused
  nearbySync.toggleSpeakingRoomPause({
    roomCode: room.roomCode,
    hostUid: 'host-spk',
    paused: true,
  });
  const rolled = nearbySync.rollSpeakingRoomChallenge({
    roomCode: room.roomCode,
    challengeId: 'spk_2',
    nextRound: 2,
  });
  assert.equal(rolled?.paused, false);
  assert.equal(rolled?.roundNumber, 2);
});
