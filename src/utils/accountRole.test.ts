import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canAccessDocs,
  canAccessTeachingTools,
  canCreateChamber,
  canJoinTutorChamber,
  inferLegacyAccountRole,
  isAccountRole,
  shouldShowTutorNav,
} from './accountRole';
import {
  clampPollMaxSelections,
  computePollTally,
  getPollVoterSelections,
  sanitizePollDraft,
} from './tutorChamber';

test('account role validation and permission matrix', () => {
  assert.equal(isAccountRole('TUTOR'), true);
  assert.equal(isAccountRole('STUDENT'), true);
  assert.equal(isAccountRole('HOBBYIST'), true);
  assert.equal(isAccountRole('ADMIN'), false);
  assert.equal(isAccountRole(null), false);

  // Docs are strictly tutor-only AND require sign-in
  assert.equal(canAccessDocs('TUTOR', true), true);
  assert.equal(canAccessDocs('TUTOR', false), false);
  assert.equal(canAccessDocs('STUDENT', true), false);
  assert.equal(canAccessDocs('HOBBYIST', true), false);
  assert.equal(canAccessDocs(null, true), false);

  // Create chamber & teaching tools are tutor-only
  assert.equal(canCreateChamber('TUTOR'), true);
  assert.equal(canCreateChamber('STUDENT'), false);
  assert.equal(canCreateChamber('HOBBYIST'), false);
  assert.equal(canAccessTeachingTools('TUTOR'), true);
  assert.equal(canAccessTeachingTools('STUDENT'), false);
  assert.equal(canAccessTeachingTools('HOBBYIST'), false);

  // Joining chambers & nav visibility
  assert.equal(canJoinTutorChamber('TUTOR'), true);
  assert.equal(canJoinTutorChamber('STUDENT'), true);
  assert.equal(canJoinTutorChamber('HOBBYIST'), false);
  assert.equal(shouldShowTutorNav('TUTOR'), true);
  assert.equal(shouldShowTutorNav('STUDENT'), true);
  assert.equal(shouldShowTutorNav('HOBBYIST'), false);
});

test('inferLegacyAccountRole preserves existing chamber creators as TUTOR and students as STUDENT', () => {
  assert.equal(inferLegacyAccountRole([]), null);
  assert.equal(inferLegacyAccountRole([{ role: 'TUTOR', status: 'APPROVED' }]), 'TUTOR');
  assert.equal(inferLegacyAccountRole([{ role: 'CO_HOST', status: 'APPROVED' }]), 'TUTOR');
  assert.equal(
    inferLegacyAccountRole([
      { role: 'STUDENT', status: 'APPROVED' },
      { role: 'TUTOR', status: 'APPROVED' },
    ]),
    'TUTOR',
  );
  assert.equal(inferLegacyAccountRole([{ role: 'STUDENT', status: 'APPROVED' }]), 'STUDENT');
  assert.equal(inferLegacyAccountRole([{ role: 'STUDENT', status: 'PENDING' }]), 'STUDENT');
  assert.equal(inferLegacyAccountRole([{ role: 'STUDENT', status: 'REMOVED' }]), null);
});

test('multi-select poll sanitization, clamping, and tally calculation', () => {
  assert.equal(clampPollMaxSelections(0, 4), 1);
  assert.equal(clampPollMaxSelections(99, 4), 4);
  assert.equal(clampPollMaxSelections(2, 4), 2);
  assert.equal(clampPollMaxSelections(NaN, 3), 1);

  const sanitized = sanitizePollDraft({
    question: 'Which topics should we review?',
    options: ['Grammar', 'Listening', 'Speaking', 'Writing'],
    maxSelections: 2,
  });
  assert.equal(sanitized.ok, true);
  if (sanitized.ok) {
    assert.equal(sanitized.maxSelections, 2);
    assert.equal(sanitized.options.length, 4);
  }

  const poll = {
    id: 'poll_test',
    question: 'Pick up to 2',
    options: [
      { id: 'opt_1', label: 'A' },
      { id: 'opt_2', label: 'B' },
      { id: 'opt_3', label: 'C' },
    ],
    votes: { u1: 'opt_1', u2: 'opt_2' },
    maxSelections: 2,
    multiVotes: {
      u1: ['opt_1', 'opt_2', 'opt_3'], // exceeds cap -> must clamp to 2
      u2: ['opt_2'],
    },
    closed: false,
    createdByUid: 'tutor',
    createdAtMs: 1,
  };

  assert.deepEqual(getPollVoterSelections(poll, 'u1'), ['opt_1', 'opt_2']);
  assert.deepEqual(getPollVoterSelections(poll, 'u2'), ['opt_2']);

  const tally = computePollTally(poll);
  assert.equal(tally.totalVoters, 2);
  assert.equal(tally.totalVotes, 3);
  assert.equal(tally.rows[0].count, 1);
  assert.equal(tally.rows[0].pct, 50);
  assert.equal(tally.rows[1].count, 2);
  assert.equal(tally.rows[1].pct, 100);
  assert.equal(tally.rows[2].count, 0);
  assert.equal(tally.rows[2].pct, 0);
});
