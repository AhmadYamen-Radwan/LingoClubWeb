import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  OperationType,
  auth,
  db,
  handleFirestoreError,
  isFirestoreAvailable,
} from '../firebase';
import {
  TabletopGameId,
  TabletopGameStats,
  createEmptyTabletopStats,
} from '../utils/tabletopGamification';
import {
  AudiobookBookProgress,
  createEmptyBookProgress,
  safeParseQuizScoresJson,
} from '../utils/audiobookBookmarks';

function requireSignedInUid(): string | null {
  if (!isFirestoreAvailable()) return null;
  return auth.currentUser?.uid || null;
}

// --- Owner-only cloud sync for Team Stats ---

export async function loadTabletopStatsFromCloud(
  gameId: TabletopGameId
): Promise<TabletopGameStats | null> {
  const uid = requireSignedInUid();
  if (!uid) return null;
  const ref = doc(db, 'users', uid, 'tabletop_stats', gameId);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) return null;
    const d = snap.data() as Partial<TabletopGameStats>;
    return {
      ...createEmptyTabletopStats(gameId),
      gamesPlayed: Math.max(0, Number(d.gamesPlayed || 0)),
      wins: Math.max(0, Number(d.wins || 0)),
      losses: Math.max(0, Number(d.losses || 0)),
      draws: Math.max(0, Number(d.draws || 0)),
      currentStreak: Math.max(0, Number(d.currentStreak || 0)),
      bestStreak: Math.max(0, Number(d.bestStreak || 0)),
      totalXp: Math.max(0, Number(d.totalXp || 0)),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${uid}/tabletop_stats/${gameId}`);
    return null;
  }
}

export async function saveTabletopStatsToCloud(stats: TabletopGameStats): Promise<void> {
  const uid = requireSignedInUid();
  if (!uid) return;
  const ref = doc(db, 'users', uid, 'tabletop_stats', stats.gameId);
  const clamped = {
    gameId: stats.gameId,
    gamesPlayed: Math.min(100000, Math.max(0, Math.round(stats.gamesPlayed))),
    wins: Math.min(100000, Math.max(0, Math.round(stats.wins))),
    losses: Math.min(100000, Math.max(0, Math.round(stats.losses))),
    draws: Math.min(100000, Math.max(0, Math.round(stats.draws))),
    currentStreak: Math.min(10000, Math.max(0, Math.round(stats.currentStreak))),
    bestStreak: Math.min(10000, Math.max(0, Math.round(stats.bestStreak))),
    totalXp: Math.min(1000000, Math.max(0, Math.round(stats.totalXp))),
  };
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        gamesPlayed: clamped.gamesPlayed,
        wins: clamped.wins,
        losses: clamped.losses,
        draws: clamped.draws,
        currentStreak: clamped.currentStreak,
        bestStreak: clamped.bestStreak,
        totalXp: clamped.totalXp,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ...clamped,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/tabletop_stats/${stats.gameId}`);
  }
}

// --- Owner-only cloud sync for Audiobook Progress & Bookmarks ---

export async function loadAudiobookProgressFromCloud(
  bookId: string
): Promise<AudiobookBookProgress | null> {
  const uid = requireSignedInUid();
  if (!uid) return null;
  const safeId = String(bookId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
  if (!safeId) return null;
  const ref = doc(db, 'users', uid, 'audiobook_progress', safeId);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) return null;
    const d = snap.data() as {
      bookmarkedParagraphIds?: string[];
      lastChapterIdx?: number;
      lastParagraphIdx?: number;
      bestQuizScoresJson?: string;
    };
    return {
      ...createEmptyBookProgress(safeId),
      bookmarkedParagraphIds: Array.isArray(d.bookmarkedParagraphIds)
        ? d.bookmarkedParagraphIds.filter((x) => typeof x === 'string').slice(0, 50)
        : [],
      lastChapterIdx: Math.max(0, Math.min(100, Number(d.lastChapterIdx || 0))),
      lastParagraphIdx: Math.max(0, Math.min(200, Number(d.lastParagraphIdx || 0))),
      bestQuizScores: safeParseQuizScoresJson(String(d.bestQuizScoresJson || '{}')),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${uid}/audiobook_progress/${safeId}`);
    return null;
  }
}

export async function saveAudiobookProgressToCloud(
  progress: AudiobookBookProgress
): Promise<void> {
  const uid = requireSignedInUid();
  if (!uid) return;
  const safeId = String(progress.bookId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
  if (!safeId) return;
  const ref = doc(db, 'users', uid, 'audiobook_progress', safeId);
  const scoresJson = JSON.stringify(progress.bestQuizScores || {}).slice(0, 4000);
  const payload = {
    bookId: safeId,
    bookmarkedParagraphIds: progress.bookmarkedParagraphIds.slice(0, 50),
    lastChapterIdx: Math.max(0, Math.min(100, Math.round(progress.lastChapterIdx))),
    lastParagraphIdx: Math.max(0, Math.min(200, Math.round(progress.lastParagraphIdx))),
    bestQuizScoresJson: scoresJson,
  };
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        bookmarkedParagraphIds: payload.bookmarkedParagraphIds,
        lastChapterIdx: payload.lastChapterIdx,
        lastParagraphIdx: payload.lastParagraphIdx,
        bestQuizScoresJson: payload.bestQuizScoresJson,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/audiobook_progress/${safeId}`);
  }
}
