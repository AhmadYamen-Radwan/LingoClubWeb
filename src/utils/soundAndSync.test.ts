import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { SOUND_FILE_MAP, SoundEventName, soundManager } from '../hooks/useSound';
import { SOUND_EFFECT_PRELOAD_MAP, SoundEffectEvent, soundEngine } from '../hooks/useSoundEffects';
import { resolveInitialRouteFromSearch, sanitizePinCode } from './gameLogic';
import { nearbySync } from '../services/nearbySync';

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

test('soundEngine.toggleMute persists state to localStorage, updates data-sfx, and syncFromStorage propagates cross-tab updates', (t) => {
  const prevWindow = (globalThis as Record<string, unknown>).window;
  const prevStorage = (globalThis as Record<string, unknown>).localStorage;
  const prevDocument = (globalThis as Record<string, unknown>).document;
  const storage = createMemoryStorage();
  const attrs = new Map<string, string>();

  (globalThis as Record<string, unknown>).window = { localStorage: storage };
  (globalThis as Record<string, unknown>).localStorage = storage;
  (globalThis as Record<string, unknown>).document = {
    documentElement: {
      setAttribute(name: string, val: string) {
        attrs.set(name, val);
      },
      getAttribute(name: string) {
        return attrs.get(name) ?? null;
      },
    },
  };

  t.after(() => {
    soundEngine.setMuted(false);
    soundEngine.setVolume(85);
    soundEngine.resetPreloadCacheForTesting();
    soundManager.resetCacheForTesting();
    if (prevWindow === undefined) delete (globalThis as Record<string, unknown>).window;
    else (globalThis as Record<string, unknown>).window = prevWindow;
    if (prevStorage === undefined) delete (globalThis as Record<string, unknown>).localStorage;
    else (globalThis as Record<string, unknown>).localStorage = prevStorage;
    if (prevDocument === undefined) delete (globalThis as Record<string, unknown>).document;
    else (globalThis as Record<string, unknown>).document = prevDocument;
  });

  soundEngine.setMuted(false);
  soundEngine.setVolume(85);
  assert.equal(storage.getItem('lingoclub_sfx_muted_v1'), '0');
  assert.equal(attrs.get('data-sfx'), 'active');

  const nowMuted = soundEngine.toggleMute();
  assert.equal(nowMuted, true);
  assert.equal(storage.getItem('lingoclub_sfx_muted_v1'), '1');
  assert.equal(attrs.get('data-sfx'), 'muted');
  assert.equal(soundEngine.playEvent('buzzer-press'), false);
  assert.equal(soundManager.play('button-click'), false);

  // Simulate another browser tab toggling SFX back on via localStorage
  storage.setItem('lingoclub_sfx_muted_v1', '0');
  soundEngine.syncFromStorage();
  assert.equal(soundEngine.isMuted(), false);
  assert.equal(attrs.get('data-sfx'), 'active');
  assert.equal(soundEngine.playEvent('game-win'), true);
  assert.equal(soundManager.play('team-win'), true);
});

test('resolveInitialRouteFromSearch defaults to login page first unless view/autostart provided', () => {
  assert.deepEqual(resolveInitialRouteFromSearch(''), { route: 'auth', autostart: false });
  assert.deepEqual(resolveInitialRouteFromSearch('?foo=bar'), { route: 'auth', autostart: false });
  assert.deepEqual(resolveInitialRouteFromSearch('?autostart=1'), { route: 'home', autostart: true });
  assert.deepEqual(resolveInitialRouteFromSearch('?view=chat'), { route: 'chat', autostart: false });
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
