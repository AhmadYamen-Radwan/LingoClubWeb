import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { SOUND_FILE_MAP, SoundEventName, soundManager } from '../hooks/useSound';
import { SOUND_EFFECT_PRELOAD_MAP, SoundEffectEvent, soundEngine } from '../hooks/useSoundEffects';
import { computeSyntheticVoiceBands } from '../services/speechMedia';
import { resolveInitialRouteFromSearch, sanitizePinCode } from './gameLogic';
import { nearbySync } from '../services/nearbySync';
import { handleWorkerRequest, resetWorkerRateLimitsForTesting } from '../../worker';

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

test('useSound maps required game events to existing pre-bundled audio files', () => {
  const required: SoundEventName[] = [
    'answer-correct',
    'answer-wrong',
    'buzzer-pressed',
    'team-win',
    'button-click',
    'quiz-transition',
  ];

  for (const ev of required) {
    const rel = SOUND_FILE_MAP[ev];
    assert.ok(rel, `Missing audio file mapping for ${ev}`);
    const full = path.join(process.cwd(), 'public', rel.replace(/^\//, ''));
    assert.ok(fs.existsSync(full), `Missing audio asset on disk: ${full}`);
    const stats = fs.statSync(full);
    assert.ok(stats.size > 44, `Audio asset ${full} should have valid WAV frames`);
  }
});

test('useSoundEffects preloads buzzer-press, answer-reveal, and game-win and honors mute state', (t) => {
  const requiredEvents: SoundEffectEvent[] = ['buzzer-press', 'answer-reveal', 'game-win'];
  for (const ev of requiredEvents) {
    const rel = SOUND_EFFECT_PRELOAD_MAP[ev];
    assert.ok(rel, `Missing preload mapping for ${ev}`);
    const full = path.join(process.cwd(), 'public', rel.replace(/^\//, ''));
    assert.ok(fs.existsSync(full), `Missing preloaded audio asset on disk: ${full}`);
  }

  const prevWindow = (globalThis as Record<string, unknown>).window;
  const prevStorage = (globalThis as Record<string, unknown>).localStorage;
  const storage = createMemoryStorage();
  (globalThis as Record<string, unknown>).window = { localStorage: storage };
  (globalThis as Record<string, unknown>).localStorage = storage;

  t.after(() => {
    soundEngine.setMuted(false);
    soundEngine.setVolume(80);
    soundEngine.resetPreloadCacheForTesting();
    if (prevWindow === undefined) delete (globalThis as Record<string, unknown>).window;
    else (globalThis as Record<string, unknown>).window = prevWindow;
    if (prevStorage === undefined) delete (globalThis as Record<string, unknown>).localStorage;
    else (globalThis as Record<string, unknown>).localStorage = prevStorage;
  });

  soundEngine.setMuted(false);
  soundEngine.setVolume(80);
  assert.equal(soundEngine.playEvent('buzzer-press'), true);
  assert.equal(soundEngine.playEvent('answer-reveal'), true);
  assert.equal(soundEngine.playEvent('game-win'), true);

  soundEngine.setMuted(true);
  assert.equal(soundEngine.playEvent('buzzer-press'), false);
  assert.equal(soundEngine.playEvent('answer-reveal'), false);
  assert.equal(soundEngine.playEvent('game-win'), false);
});

test('soundManager.play respects global sound mute toggle and volume state', (t) => {
  const prevWindow = (globalThis as Record<string, unknown>).window;
  const prevStorage = (globalThis as Record<string, unknown>).localStorage;
  const storage = createMemoryStorage();
  (globalThis as Record<string, unknown>).window = { localStorage: storage };
  (globalThis as Record<string, unknown>).localStorage = storage;

  t.after(() => {
    soundEngine.setMuted(false);
    soundEngine.setVolume(80);
    soundManager.resetCacheForTesting();
    if (prevWindow === undefined) delete (globalThis as Record<string, unknown>).window;
    else (globalThis as Record<string, unknown>).window = prevWindow;
    if (prevStorage === undefined) delete (globalThis as Record<string, unknown>).localStorage;
    else (globalThis as Record<string, unknown>).localStorage = prevStorage;
  });

  soundEngine.setMuted(false);
  soundEngine.setVolume(75);
  assert.equal(soundManager.play('answer-correct'), true);
  assert.equal(soundManager.play('buzzer-pressed'), true);
  assert.equal(soundManager.play('team-win'), true);

  soundEngine.setMuted(true);
  assert.equal(soundManager.play('answer-correct'), false);
  assert.equal(soundManager.play('buzzer-pressed'), false);
  assert.equal(soundManager.play('team-win'), false);

  soundEngine.setMuted(false);
  soundEngine.setVolume(0);
  assert.equal(soundManager.play('answer-correct'), false);
});

test('resolveInitialRouteFromSearch defaults to login page first unless view/autostart provided', () => {
  assert.deepEqual(resolveInitialRouteFromSearch(''), { route: 'auth', autostart: false });
  assert.deepEqual(resolveInitialRouteFromSearch('?foo=bar'), { route: 'auth', autostart: false });
  assert.deepEqual(resolveInitialRouteFromSearch('?autostart=1'), { route: 'home', autostart: true });
  assert.deepEqual(resolveInitialRouteFromSearch('?view=chat'), { route: 'chat', autostart: false });
  assert.deepEqual(resolveInitialRouteFromSearch('?view=docs'), { route: 'docs', autostart: false });
  assert.deepEqual(resolveInitialRouteFromSearch('', '/docs'), { route: 'docs', autostart: false });
  assert.deepEqual(resolveInitialRouteFromSearch('', '/docs/'), { route: 'docs', autostart: false });
  assert.deepEqual(resolveInitialRouteFromSearch('', '/', '#/docs'), { route: 'docs', autostart: false });
  assert.deepEqual(resolveInitialRouteFromSearch('?view=invalid_route'), { route: 'auth', autostart: false });
});

test('sanitizePinCode preserves alphanumeric 6-char room PINs instead of stripping letters', () => {
  assert.equal(sanitizePinCode('ab7k2q'), 'AB7K2Q');
  assert.equal(sanitizePinCode('x9-m!p3z99'), 'X9MP3Z');
  assert.equal(sanitizePinCode('123456'), '123456');
});

test('nearbySync supports live player chat inside Host Arcade rooms', (t) => {
  const prevStorage = (globalThis as Record<string, unknown>).localStorage;
  const storage = createMemoryStorage();
  (globalThis as Record<string, unknown>).localStorage = storage;

  t.after(() => {
    if (prevStorage === undefined) delete (globalThis as Record<string, unknown>).localStorage;
    else (globalThis as Record<string, unknown>).localStorage = prevStorage;
  });

  const room = nearbySync.createHostArcadeRoom({
    hostUid: 'host1',
    hostName: 'HostOne',
    gameMode: 'ROBLOX_OBBY',
    gameTitle: 'Roblox Tower Obby',
    teamCount: 2,
    targetTasks: 8,
  });

  const joined = nearbySync.joinHostArcadeRoom({
    roomCode: room.roomCode,
    playerUid: 'p2',
    nickname: 'سارة',
  });
  assert.ok(joined);

  const afterMsg = nearbySync.sendHostArcadeMessage({
    roomCode: room.roomCode,
    senderUid: 'p2',
    senderName: 'سارة',
    text: 'يلا بينا Let us win!',
  });
  assert.equal(afterMsg?.messages?.length, 1);
  assert.equal(afterMsg?.messages?.[0].senderName, 'سارة');
  assert.equal(afterMsg?.messages?.[0].text, 'يلا بينا Let us win!');

  const msgId = afterMsg!.messages![0].id;
  const afterDel = nearbySync.deleteHostArcadeMessage({
    roomCode: room.roomCode,
    messageId: msgId,
  });
  assert.equal(afterDel?.messages?.length, 0);
});

test('soundManager and soundEngine share one AudioContext instance when AudioContext is available', (t) => {
  const prevWindow = (globalThis as Record<string, unknown>).window;
  const prevStorage = (globalThis as Record<string, unknown>).localStorage;
  const storage = createMemoryStorage();
  let createdCount = 0;

  class FakeAudioContext {
    state = 'suspended';
    currentTime = 0;
    destination = {};
    constructor() {
      createdCount += 1;
    }
    async resume() {
      this.state = 'running';
    }
  }

  (globalThis as Record<string, unknown>).window = {
    localStorage: storage,
    AudioContext: FakeAudioContext,
  };
  (globalThis as Record<string, unknown>).localStorage = storage;

  t.after(() => {
    soundEngine.setMuted(false);
    soundEngine.setVolume(85);
    if (prevWindow === undefined) delete (globalThis as Record<string, unknown>).window;
    else (globalThis as Record<string, unknown>).window = prevWindow;
    if (prevStorage === undefined) delete (globalThis as Record<string, unknown>).localStorage;
    else (globalThis as Record<string, unknown>).localStorage = prevStorage;
  });

  soundEngine.setMuted(false);
  soundEngine.setVolume(80);
  const ctxA = soundEngine.getAudioContext();
  const ctxB = soundManager.getAudioContext();
  assert.ok(ctxA);
  assert.equal(ctxA, ctxB);
  assert.equal(createdCount, 1);
});

test('passive audio preload does not construct AudioContext before a user gesture', async (t) => {
  const prevWindow = (globalThis as Record<string, unknown>).window;
  const prevFetch = globalThis.fetch;
  let createdCount = 0;

  class SpyAudioContext {
    state = 'suspended';
    currentTime = 0;
    destination = {};
    constructor() {
      createdCount += 1;
    }
    async resume() {
      this.state = 'running';
    }
    async decodeAudioData() {
      return {};
    }
  }

  (globalThis as Record<string, unknown>).window = {
    AudioContext: SpyAudioContext,
  };
  globalThis.fetch = (async () =>
    new Response(new ArrayBuffer(16), { status: 200 })) as typeof fetch;

  soundEngine.resetPreloadCacheForTesting();
  soundManager.resetCacheForTesting();

  t.after(() => {
    soundEngine.resetPreloadCacheForTesting();
    soundManager.resetCacheForTesting();
    globalThis.fetch = prevFetch;
    if (prevWindow === undefined) delete (globalThis as Record<string, unknown>).window;
    else (globalThis as Record<string, unknown>).window = prevWindow;
  });

  await Promise.all([soundEngine.preloadAudio(), soundManager.preloadAll()]);
  assert.equal(createdCount, 0);
  assert.equal(soundEngine.isPreloaded(), true);
  assert.equal(soundManager.isReady(), true);
});

test('computeSyntheticVoiceBands generates bounded speech-reactive bands for iOS meters', () => {
  const idle = computeSyntheticVoiceBands(0.5, 0, 10);
  const active = computeSyntheticVoiceBands(0.5, 1, 10);
  assert.equal(idle.length, 10);
  assert.equal(active.length, 10);
  for (let i = 0; i < 10; i++) {
    assert.ok(idle[i] >= 0.14 && idle[i] <= 0.98);
    assert.ok(active[i] >= idle[i]);
    assert.ok(active[i] <= 0.98);
  }
});

test('Cloudflare worker exposes /api/health, /api/firestore-status, and enforces /api/ai rate limits', async (t) => {
  resetWorkerRateLimitsForTesting();
  const prevFetch = globalThis.fetch;

  globalThis.fetch = (async () =>
    new Response(JSON.stringify({ name: 'test/connection' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })) as typeof fetch;

  t.after(() => {
    globalThis.fetch = prevFetch;
    resetWorkerRateLimitsForTesting();
  });

  const healthRes = await handleWorkerRequest(
    new Request('https://lingoclub.example/api/health', { method: 'GET' }),
    {}
  );
  assert.equal(healthRes.status, 200);
  const healthBody = (await healthRes.json()) as { ok: boolean; runtime: string };
  assert.equal(healthBody.ok, true);
  assert.equal(healthBody.runtime, 'cloudflare-worker');

  const fsRes = await handleWorkerRequest(
    new Request('https://lingoclub.example/api/firestore-status', { method: 'GET' }),
    {}
  );
  assert.equal(fsRes.status, 200);
  const fsBody = (await fsRes.json()) as { configured: boolean; available: boolean };
  assert.equal(fsBody.available, true);

  for (let i = 0; i < 25; i++) {
    const okRes = await handleWorkerRequest(
      new Request('https://lingoclub.example/api/ai/quiz', {
        method: 'POST',
        headers: { 'cf-connecting-ip': '203.0.113.9', 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      }),
      {}
    );
    assert.equal(okRes.status, 400);
  }

  const limitedRes = await handleWorkerRequest(
    new Request('https://lingoclub.example/api/ai/quiz', {
      method: 'POST',
      headers: { 'cf-connecting-ip': '203.0.113.9', 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    }),
    {}
  );
  assert.equal(limitedRes.status, 429);
});
