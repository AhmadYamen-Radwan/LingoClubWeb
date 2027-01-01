import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeWsReconnectDelayMs,
  filterClassroomPresence,
  getActiveSpeakers,
  getAgoraEncoderConfig,
  getInitials,
  mergeAudioSpeakingDelta,
  shouldIncrementUnreadChat,
  shouldPublishMicTrack,
  sortClassroomPresence,
} from './liveAudio.ts';
import type { ClassroomPresenceUser } from '../types/tutor';

function mkUser(overrides: Partial<ClassroomPresenceUser> & { uid: string; displayName: string }): ClassroomPresenceUser {
  return {
    role: 'STUDENT',
    handRaised: false,
    handRaisedAtMs: 0,
    canSpeak: false,
    canWrite: false,
    muted: true,
    speaking: false,
    ...overrides,
  };
}

test('shouldPublishMicTrack only publishes unmuted speakers and unpublishes muted listeners', () => {
  assert.equal(shouldPublishMicTrack({ canSpeak: false, muted: true, isPublished: false }), 'NOOP');
  assert.equal(shouldPublishMicTrack({ canSpeak: false, muted: false, isPublished: true }), 'UNPUBLISH');
  assert.equal(shouldPublishMicTrack({ canSpeak: true, muted: true, isPublished: true }), 'UNPUBLISH');
  assert.equal(shouldPublishMicTrack({ canSpeak: true, muted: false, isPublished: false }), 'PUBLISH');
  assert.equal(shouldPublishMicTrack({ canSpeak: true, muted: false, isPublished: true }), 'NOOP');
});

test('getAgoraEncoderConfig chooses low quality for crowded non-manager streams', () => {
  assert.equal(getAgoraEncoderConfig(true, 25), 'speech_standard');
  assert.equal(getAgoraEncoderConfig(false, 4), 'speech_standard');
  assert.equal(getAgoraEncoderConfig(false, 12), 'speech_low_quality');
});

test('sortClassroomPresence floats active speakers, tutor, FIFO hands, on-stage, then listeners', () => {
  const users: ClassroomPresenceUser[] = [
    mkUser({ uid: 's-z', displayName: 'Zaid' }),
    mkUser({ uid: 's-hand-2', displayName: 'Omar', handRaised: true, handRaisedAtMs: 200 }),
    mkUser({ uid: 's-stage', displayName: 'Mina', canSpeak: true }),
    mkUser({ uid: 'tutor', displayName: 'Teacher', role: 'TUTOR', canSpeak: true, muted: false }),
    mkUser({ uid: 's-hand-1', displayName: 'Aya', handRaised: true, handRaisedAtMs: 100 }),
    mkUser({ uid: 's-speak', displayName: 'Lina', canSpeak: true, muted: false, speaking: true }),
    mkUser({ uid: 's-a', displayName: 'Adam' }),
  ];

  const sorted = sortClassroomPresence(users, 's-z');
  assert.deepEqual(
    sorted.map((u) => u.uid),
    ['s-speak', 'tutor', 's-hand-1', 's-hand-2', 's-stage', 's-z', 's-a'],
  );
});

test('filterClassroomPresence matches name or role case-insensitively', () => {
  const users = [
    mkUser({ uid: '1', displayName: 'Sara Ahmad' }),
    mkUser({ uid: '2', displayName: 'Tariq', role: 'TUTOR' }),
    mkUser({ uid: '3', displayName: 'Nadia' }),
  ];
  assert.equal(filterClassroomPresence(users, '').length, 3);
  assert.deepEqual(filterClassroomPresence(users, 'sara').map((u) => u.uid), ['1']);
  assert.deepEqual(filterClassroomPresence(users, 'tutor').map((u) => u.uid), ['2']);
});

test('mergeAudioSpeakingDelta updates a single entry immutably and returns same ref on no-op', () => {
  const list = [
    mkUser({ uid: 'u1', displayName: 'A', muted: true, speaking: false }),
    mkUser({ uid: 'u2', displayName: 'B', muted: false, speaking: false }),
  ];
  assert.equal(mergeAudioSpeakingDelta(list, { uid: 'u1', muted: true, speaking: true }), list);
  assert.equal(mergeAudioSpeakingDelta(list, { uid: 'missing', muted: false, speaking: true }), list);
  const updated = mergeAudioSpeakingDelta(list, { uid: 'u2', muted: false, speaking: true });
  assert.notEqual(updated, list);
  assert.equal(updated[0], list[0]);
  assert.equal(updated[1].speaking, true);
  assert.equal(updated[1].muted, false);
});

test('getActiveSpeakers caps visible chips and computes overflow count', () => {
  const list = [
    mkUser({ uid: '1', displayName: 'One', muted: false, speaking: true }),
    mkUser({ uid: '2', displayName: 'Two', muted: false, speaking: true }),
    mkUser({ uid: '3', displayName: 'Three', muted: false, speaking: true }),
    mkUser({ uid: '4', displayName: 'Four', muted: false, speaking: true }),
    mkUser({ uid: '5', displayName: 'Muted', muted: true, speaking: true }),
  ];
  const res = getActiveSpeakers(list, 3);
  assert.deepEqual(res.visible.map((u) => u.uid), ['1', '2', '3']);
  assert.equal(res.overflowCount, 1);
});

test('computeWsReconnectDelayMs grows exponentially and caps safely', () => {
  assert.equal(computeWsReconnectDelayMs(0, 0), 650);
  assert.ok(computeWsReconnectDelayMs(2, 0) > computeWsReconnectDelayMs(0, 0));
  assert.equal(computeWsReconnectDelayMs(20, 0), 5000);
  assert.equal(computeWsReconnectDelayMs(20, 1), 5350);
});

test('shouldIncrementUnreadChat respects mobile tab and self messages', () => {
  assert.equal(
    shouldIncrementUnreadChat({ senderUid: 'other', currentUid: 'me', isDesktopLayout: false, mobileTab: 'BOARD' }),
    true,
  );
  assert.equal(
    shouldIncrementUnreadChat({ senderUid: 'me', currentUid: 'me', isDesktopLayout: false, mobileTab: 'BOARD' }),
    false,
  );
  assert.equal(
    shouldIncrementUnreadChat({ senderUid: 'other', currentUid: 'me', isDesktopLayout: false, mobileTab: 'CHAT' }),
    false,
  );
  assert.equal(
    shouldIncrementUnreadChat({ senderUid: 'other', currentUid: 'me', isDesktopLayout: true, mobileTab: 'BOARD' }),
    false,
  );
});

test('getInitials handles single, multi-word, and Arabic names', () => {
  assert.equal(getInitials('Ahmad Radwan'), 'AR');
  assert.equal(getInitials('Mona'), 'MO');
  assert.equal(getInitials('سارة أحمد'), 'سأ');
  assert.equal(getInitials(''), '?');
});
