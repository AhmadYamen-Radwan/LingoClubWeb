import { SessionRecord } from '../types';

export type PendingMutationType =
  | 'UPDATE_LEARNING_LEVEL'
  | 'UPDATE_DISPLAY_NAME'
  | 'UPDATE_SOUND_PREFS'
  | 'UPDATE_REDUCE_EFFECTS'
  | 'PIN_EVIDENCE'
  | 'CARD_MASTERY'
  | 'AUDIOBOOK_CHAPTER'
  | 'WEEKLY_WORDS'
  | 'WEEKLY_SESSION'
  | 'WEEKLY_GAME'
  | 'AWARD_ACTIVITY'
  | 'SEND_CLUB_MESSAGE';

export interface PendingSyncMutation<T = Record<string, unknown>> {
  id: string;
  type: PendingMutationType;
  dedupeKey?: string;
  userUid: string;
  payload: T;
  createdAtMs: number;
  attempts: number;
  lastError?: string;
}

export interface AwardActivityQueuePayload {
  progressArgs: {
    xpDelta?: number;
    quizzesHostedDelta?: number;
    quizzesPlayedDelta?: number;
    cardsMasteredDelta?: number;
    sessionsCompletedDelta?: number;
    audiobooksFinishedDelta?: number;
    weeklyWordsMasteredDelta?: number;
    bestLiveQuizScoreCandidate?: number;
    pronunciationStreakCandidate?: number;
    newEarnedBadgeIds?: string[];
  };
  sessionEntry: SessionRecord;
  leaderboardScore?: {
    quizTitle: string;
    cefrLevel: string;
    score: number;
    accuracyPct: number;
    streak: number;
    gameMode: string;
    teamId?: string;
    teamName?: string;
  } | null;
  teamContribution?: {
    teamId: string;
    teamName: string;
    playerName: string;
    avatarColor: string;
    points: number;
    title: string;
    gameMode: string;
    cefrLevel: string;
    accuracyPct: number;
    createdAtMs: number;
  } | null;
}

const MAX_QUEUE_SIZE = 120;
const MAX_RETRY_ATTEMPTS = 5;

export function createPendingMutation<T = Record<string, unknown>>(params: {
  type: PendingMutationType;
  userUid: string;
  payload: T;
  dedupeKey?: string;
  createdAtMs?: number;
}): PendingSyncMutation<T> {
  const now = params.createdAtMs ?? Date.now();
  const suffix = Math.random().toString(36).slice(2, 7);
  return {
    id: `mut_${now.toString(36)}_${suffix}`,
    type: params.type,
    dedupeKey: params.dedupeKey,
    userUid: params.userUid,
    payload: params.payload,
    createdAtMs: now,
    attempts: 0,
  };
}

/**
 * Adds a mutation to the outbox queue while coalescing matching `dedupeKey` items
 * (keeping the newest state so single-field preferences don't pile up offline).
 */
export function enqueueCoalescedMutation(
  existing: PendingSyncMutation[],
  incoming: PendingSyncMutation,
  maxItems = MAX_QUEUE_SIZE
): PendingSyncMutation[] {
  const filtered = incoming.dedupeKey
    ? existing.filter(
        (item) => !(item.userUid === incoming.userUid && item.dedupeKey === incoming.dedupeKey)
      )
    : [...existing];

  const sorted = [...filtered, incoming].sort((a, b) => a.createdAtMs - b.createdAtMs);
  if (sorted.length <= maxItems) return sorted;
  return sorted.slice(sorted.length - maxItems);
}

/**
 * Checks if an error indicates a transient network / Firebase offline drop
 * where queueing to IndexedDB is safe and appropriate.
 */
export function isTransientNetworkOrOfflineError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err || '');
  return /offline|unavailable|network|failed to get document|timeout|aborted|fetch|client is offline|err_internet_disconnected/i.test(
    msg
  );
}

export interface FlushOutcome {
  flushedIds: string[];
  remaining: PendingSyncMutation[];
  droppedCount: number;
}

/**
 * Pure async processor for flushing queued IndexedDB mutations in FIFO order
 * against a caller-supplied executor, retaining failed transient items for retry.
 */
export async function processMutationQueue(
  queue: PendingSyncMutation[],
  activeUid: string,
  executor: (item: PendingSyncMutation) => Promise<void>
): Promise<FlushOutcome> {
  const ordered = [...queue].sort((a, b) => a.createdAtMs - b.createdAtMs);
  const flushedIds: string[] = [];
  const remaining: PendingSyncMutation[] = [];
  let droppedCount = 0;

  for (let i = 0; i < ordered.length; i++) {
    const item = ordered[i];
    // Keep mutations belonging to another signed-in account untouched
    if (item.userUid && activeUid && item.userUid !== activeUid) {
      remaining.push(item);
      continue;
    }
    try {
      await executor(item);
      flushedIds.push(item.id);
    } catch (err) {
      const nextAttempts = (item.attempts || 0) + 1;
      const errMsg = err instanceof Error ? err.message : String(err || 'Sync failed');
      if (isTransientNetworkOrOfflineError(err) && nextAttempts < MAX_RETRY_ATTEMPTS) {
        remaining.push({
          ...item,
          attempts: nextAttempts,
          lastError: errMsg,
        });
        // Stop draining further items if connectivity dropped mid-flush
        for (let j = i + 1; j < ordered.length; j++) {
          remaining.push(ordered[j]);
        }
        break;
      }
      if (nextAttempts < MAX_RETRY_ATTEMPTS && !/permission|unauthenticated|invalid/i.test(errMsg)) {
        remaining.push({
          ...item,
          attempts: nextAttempts,
          lastError: errMsg,
        });
      } else {
        droppedCount += 1;
      }
    }
  }

  return { flushedIds, remaining, droppedCount };
}
