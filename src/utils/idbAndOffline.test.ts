import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createPendingMutation,
  enqueueCoalescedMutation,
  isTransientNetworkOrOfflineError,
  PendingSyncMutation,
  processMutationQueue,
} from './offlineSyncQueue';

test('enqueueCoalescedMutation deduplicates matching dedupeKey for the same user', () => {
  const first = createPendingMutation({
    type: 'UPDATE_LEARNING_LEVEL',
    userUid: 'user_1',
    dedupeKey: 'learningLevel',
    payload: { level: 'A2' },
    createdAtMs: 1000,
  });
  const second = createPendingMutation({
    type: 'UPDATE_LEARNING_LEVEL',
    userUid: 'user_1',
    dedupeKey: 'learningLevel',
    payload: { level: 'B2' },
    createdAtMs: 2000,
  });

  const q1 = enqueueCoalescedMutation([], first);
  const q2 = enqueueCoalescedMutation(q1, second);

  assert.equal(q2.length, 1);
  assert.equal((q2[0].payload as { level: string }).level, 'B2');
});

test('enqueueCoalescedMutation preserves separate mutations without matching dedupeKey and caps size', () => {
  let queue: PendingSyncMutation[] = [];
  for (let i = 0; i < 6; i++) {
    queue = enqueueCoalescedMutation(
      queue,
      createPendingMutation({
        type: 'AWARD_ACTIVITY',
        userUid: 'user_1',
        payload: { seq: i },
        createdAtMs: 1000 + i * 10,
      }),
      4
    );
  }
  assert.equal(queue.length, 4);
  assert.equal((queue[0].payload as { seq: number }).seq, 2);
  assert.equal((queue[3].payload as { seq: number }).seq, 5);
});

test('processMutationQueue flushes active user items FIFO and stops cleanly on transient drop', async () => {
  const m1 = createPendingMutation({
    type: 'UPDATE_DISPLAY_NAME',
    userUid: 'u1',
    dedupeKey: 'displayName',
    payload: { displayName: 'Nadia' },
    createdAtMs: 100,
  });
  const m2 = createPendingMutation({
    type: 'UPDATE_LEARNING_LEVEL',
    userUid: 'u1',
    dedupeKey: 'learningLevel',
    payload: { level: 'B1' },
    createdAtMs: 200,
  });
  const m3 = createPendingMutation({
    type: 'AUDIOBOOK_CHAPTER',
    userUid: 'u1',
    dedupeKey: 'chapter_1',
    payload: { chapterKey: 'story_1_ch_1' },
    createdAtMs: 300,
  });
  const otherUser = createPendingMutation({
    type: 'UPDATE_DISPLAY_NAME',
    userUid: 'u2',
    dedupeKey: 'displayName',
    payload: { displayName: 'Other' },
    createdAtMs: 150,
  });

  const executed: string[] = [];
  const outcome = await processMutationQueue([m1, otherUser, m2, m3], 'u1', async (item) => {
    executed.push(item.id);
    if (item.id === m2.id) {
      throw new Error('Failed to get document because the client is offline.');
    }
  });

  assert.deepEqual(executed, [m1.id, m2.id]);
  assert.deepEqual(outcome.flushedIds, [m1.id]);
  assert.equal(outcome.remaining.length, 3);
  assert.equal(outcome.remaining[0].id, otherUser.id);
  assert.equal(outcome.remaining[1].id, m2.id);
  assert.equal(outcome.remaining[1].attempts, 1);
  assert.equal(outcome.remaining[2].id, m3.id);
  assert.equal(outcome.remaining[2].attempts, 0);
});

test('isTransientNetworkOrOfflineError recognizes Firestore and browser network drops', () => {
  assert.equal(isTransientNetworkOrOfflineError(new Error('the client is offline')), true);
  assert.equal(isTransientNetworkOrOfflineError(new Error('503 Unavailable')), true);
  assert.equal(isTransientNetworkOrOfflineError(new Error('Missing or insufficient permissions')), false);
});
