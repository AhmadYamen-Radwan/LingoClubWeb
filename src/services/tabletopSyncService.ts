import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  OperationType,
  auth,
  db,
  handleFirestoreError,
  isFirestoreAvailable,
} from '../firebase';
import { generatePin6 } from '../utils/constants';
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

export type TabletopRoomGameKind = 'CHESS' | 'TARNEEB' | 'UNO';

export interface TabletopRoomSeat {
  uid: string;
  name: string;
  seatIndex: number;
  side?: 'w' | 'b';
}

export interface TabletopRoomDoc {
  visibility: 'CLUB';
  roomCode: string;
  hostUid: string;
  hostName: string;
  gameKind: TabletopRoomGameKind;
  status: 'LOBBY' | 'ACTIVE' | 'FINISHED';
  stateJson: string;
  seats: TabletopRoomSeat[];
  playerUids: string[];
  moveCount: number;
  winnerName: string;
  updatedAtMs?: number;
}

const MAX_STATE_JSON_LEN = 64000;

function requireSignedInUid(): string | null {
  if (!isFirestoreAvailable()) return null;
  return auth.currentUser?.uid || null;
}

function cleanPin(raw: string): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6);
}

export async function createTabletopRoom<T>(params: {
  gameKind: TabletopRoomGameKind;
  hostName: string;
  initialState: T;
}): Promise<TabletopRoomDoc> {
  const uid = requireSignedInUid();
  if (!uid) {
    throw new Error('Sign in with Google to host a live cloud tabletop room.');
  }
  const stateJson = JSON.stringify(params.initialState);
  if (stateJson.length > MAX_STATE_JSON_LEN) {
    throw new Error('Game state is too large to sync.');
  }
  const hostName = String(params.hostName || 'Host').trim().slice(0, 50) || 'Host';

  let roomCode = '';
  for (let i = 0; i < 6; i++) {
    const candidate = generatePin6();
    try {
      const snap = await getDoc(doc(db, 'tabletop_rooms', candidate));
      if (!snap.exists()) {
        roomCode = candidate;
        break;
      }
    } catch {
      roomCode = candidate;
      break;
    }
  }
  if (!roomCode) {
    throw new Error('Could not reserve a room PIN. Please try again.');
  }

  const seats: TabletopRoomSeat[] = [
    {
      uid,
      name: hostName,
      seatIndex: 0,
      ...(params.gameKind === 'CHESS' ? { side: 'w' as const } : {}),
    },
  ];
  const payload = {
    visibility: 'CLUB' as const,
    roomCode,
    hostUid: uid,
    hostName,
    gameKind: params.gameKind,
    status: 'ACTIVE' as const,
    stateJson,
    seats,
    playerUids: [uid],
    moveCount: 0,
    winnerName: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'tabletop_rooms', roomCode), payload);
    return {
      visibility: 'CLUB',
      roomCode,
      hostUid: uid,
      hostName,
      gameKind: params.gameKind,
      status: 'ACTIVE',
      stateJson,
      seats,
      playerUids: [uid],
      moveCount: 0,
      winnerName: '',
      updatedAtMs: Date.now(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `tabletop_rooms/${roomCode}`);
    throw err;
  }
}

export async function joinTabletopRoom(params: {
  roomCode: string;
  nickname: string;
  expectedGameKind: TabletopRoomGameKind;
}): Promise<TabletopRoomDoc> {
  const uid = requireSignedInUid();
  if (!uid) {
    throw new Error('Sign in with Google to join a live cloud tabletop room.');
  }
  const code = cleanPin(params.roomCode);
  if (code.length !== 6) {
    throw new Error('Enter a valid 6-character room PIN.');
  }
  const ref = doc(db, 'tabletop_rooms', code);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      throw new Error(`No tabletop room found for PIN ${code}.`);
    }
    const data = snap.data() as TabletopRoomDoc;
    if (data.gameKind !== params.expectedGameKind) {
      throw new Error(`PIN ${code} is for ${data.gameKind}, not ${params.expectedGameKind}.`);
    }
    const maxSeats = params.expectedGameKind === 'CHESS' ? 2 : 4;
    const cleanName = String(params.nickname || 'Player').trim().slice(0, 40) || 'Player';
    let seats = Array.isArray(data.seats) ? [...data.seats] : [];
    const playerUids = Array.from(new Set([...(Array.isArray(data.playerUids) ? data.playerUids : []), uid])).slice(0, 8);

    const existingIdx = seats.findIndex((s) => s.uid === uid);
    if (existingIdx >= 0) {
      seats[existingIdx] = { ...seats[existingIdx], name: cleanName };
    } else if (seats.length < maxSeats) {
      const seatIndex = seats.length;
      seats.push({
        uid,
        name: cleanName,
        seatIndex,
        ...(params.expectedGameKind === 'CHESS'
          ? { side: seatIndex === 0 ? 'w' : 'b' }
          : {}),
      });
    }
    seats = seats.slice(0, maxSeats);

    await updateDoc(ref, {
      seats,
      playerUids,
      updatedAt: serverTimestamp(),
    });
    return {
      ...data,
      roomCode: code,
      seats,
      playerUids,
      updatedAtMs: Date.now(),
    };
  } catch (err) {
    if (err instanceof Error && /No tabletop room|PIN |Enter a valid/.test(err.message)) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `tabletop_rooms/${code}`);
    throw err;
  }
}

export function subscribeTabletopRoom(
  roomCode: string,
  onData: (room: TabletopRoomDoc | null) => void,
  onError?: (err: unknown) => void
): () => void {
  const code = cleanPin(roomCode);
  if (code.length !== 6 || !isFirestoreAvailable()) return () => {};
  return onSnapshot(
    doc(db, 'tabletop_rooms', code),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const data = snap.data() as TabletopRoomDoc & { updatedAt?: { toMillis?: () => number } };
      onData({
        ...data,
        roomCode: code,
        updatedAtMs: data.updatedAt?.toMillis?.() || Date.now(),
      });
    },
    (err) => {
      if (onError) onError(err);
      else handleFirestoreError(err, OperationType.GET, `tabletop_rooms/${code}`);
    }
  );
}

export async function pushTabletopRoomState<T>(params: {
  roomCode: string;
  state: T;
  moveCount: number;
  status?: 'LOBBY' | 'ACTIVE' | 'FINISHED';
  winnerName?: string;
}): Promise<void> {
  const uid = requireSignedInUid();
  if (!uid) return;
  const code = cleanPin(params.roomCode);
  if (code.length !== 6) return;
  const stateJson = JSON.stringify(params.state);
  if (stateJson.length > MAX_STATE_JSON_LEN) return;
  try {
    await updateDoc(doc(db, 'tabletop_rooms', code), {
      stateJson,
      moveCount: Math.max(0, Math.min(2000, Math.round(params.moveCount))),
      status: params.status || 'ACTIVE',
      winnerName: String(params.winnerName || '').slice(0, 60),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `tabletop_rooms/${code}`);
  }
}

export async function listOpenTabletopRooms(
  gameKind: TabletopRoomGameKind
): Promise<TabletopRoomDoc[]> {
  if (!isFirestoreAvailable()) return [];
  try {
    const q = query(
      collection(db, 'tabletop_rooms'),
      where('visibility', '==', 'CLUB'),
      where('gameKind', '==', gameKind),
      limit(10)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data() as TabletopRoomDoc;
        return { ...data, roomCode: data.roomCode || d.id };
      })
      .filter((r) => r.status !== 'FINISHED');
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'tabletop_rooms');
    return [];
  }
}

export async function deleteTabletopRoom(roomCode: string): Promise<void> {
  const uid = requireSignedInUid();
  if (!uid) return;
  const code = cleanPin(roomCode);
  if (code.length !== 6) return;
  try {
    await deleteDoc(doc(db, 'tabletop_rooms', code));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `tabletop_rooms/${code}`);
  }
}

// --- Owner-only cloud sync for Tabletop Stats ---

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
