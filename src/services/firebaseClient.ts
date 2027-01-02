import {
  GoogleAuthProvider,
  User,
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut as firebaseSignOut,
} from 'firebase/auth';
import {
  DocumentData,
  DocumentReference,
  DocumentSnapshot,
  QuerySnapshot,
  Timestamp,
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getDocsFromServer,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  buildRoomMessagesSignature,
  buildRoomPlayersSignature,
  filterActiveCloudRooms,
  shouldAcceptCollectionSnapshot,
} from '../utils/roomAccess';
import { applyQuizAnswerScoreDelta } from '../utils/gameScoreTransactions';
import { formatQuizKickControlMessage, parseQuizRoomControlState } from '../utils/gameLogic';
import { isSpeakingControlTurn, parseSpeakingRoomControlState } from '../utils/sessionRecap';
import {
  OperationType,
  auth,
  createGmailConsentProvider,
  db,
  googleProvider,
  handleFirestoreError,
  isFirestoreAvailable,
} from '../firebase';
import {
  CardMasteryState,
  CefrLevel,
  ChatMessage,
  FlashcardDeck,
  HostArcadeRoom,
  HostArcadeTeamDef,
  QuizPack,
  QuizQuestion,
  QuizRoom,
  RoleplayScenario,
  RoomChatMessage,
  RoomPlayer,
  RoomStatus,
  ScoreRecord,
  SessionRecord,
  Team,
  TeamContribution,
  TeamMember,
  UserProfile,
  VisitorDigestRecord,
  VisitorDigestTriggerMode,
  VisitorLogRecord,
  WeeklyProgressRecord,
} from '../types';
import {
  OWNER_DIGEST_EMAIL,
  isAuthorizedVisitorOwner,
  mergeVisitorDigests,
  mergeVisitorLogs,
  pickPreferredVisitorDisplayName,
  sanitizeVisitorCheckInInput,
  upsertLocalVisitorLogRecord,
} from '../utils/visitorTracking';
import { isIosDevice, isIosStandaloneMode } from '../utils/iosCompat';
import {
  DEFAULT_BATTLE_TEAMS,
  epochDayNow,
  generatePin6,
  sanitizeId,
  updateStreakAndDailyXp,
} from '../utils/constants';
import type {
  LocalSpeakingPlayer as SpeakingRoomPlayer,
  LocalSpeakingRoom,
  LocalSpeakingTurn as SpeakingRoomTurn,
} from './nearbySync';
import { CLOUD_JOIN_OFFLINE_ERROR, isGuestActorId } from '../utils/roomAccess';

function toMillis(ts: unknown): number {
  if (!ts) return 0;
  if (ts instanceof Timestamp) return ts.toMillis();
  if (typeof ts === 'object' && ts !== null && 'toMillis' in ts && typeof (ts as { toMillis: () => number }).toMillis === 'function') {
    return (ts as { toMillis: () => number }).toMillis();
  }
  if (typeof ts === 'number') return ts;
  return 0;
}

function mapSnapshotDoc<T extends Record<string, unknown>>(snap: DocumentSnapshot<DocumentData>): T & { id: string; createdAtMs: number; updatedAtMs: number } {
  const data = (snap.data() || {}) as Record<string, unknown>;
  return {
    ...(data as T),
    id: snap.id,
    createdAtMs: toMillis(data.createdAt) || Number(data.createdAtMs || 0),
    updatedAtMs: toMillis(data.updatedAt) || Number(data.updatedAtMs || 0),
  };
}

export function isEmbeddedIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export class AuthPopupBlockedError extends Error {
  public readonly inIframe: boolean;
  constructor(message: string, inIframe: boolean) {
    super(message);
    this.name = 'AuthPopupBlockedError';
    this.inIframe = inIframe;
  }
}

export class RoomNotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RoomNotFoundError';
    this.inIframeSafeName = 'RoomNotFoundError';
  }
  public readonly inIframeSafeName: string;
}

export class RoomClosedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RoomClosedError';
  }
}

function getFirebaseErrorCode(err: unknown): string {
  return typeof err === 'object' && err !== null && 'code' in err
    ? String((err as { code?: unknown }).code || '')
    : '';
}

function mapGoogleAuthError(err: unknown): Error {
  if (err instanceof AuthPopupBlockedError) return err;
  const code = getFirebaseErrorCode(err);
  if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
    const inIframe = isEmbeddedIframe();
    const iosMessage = isIosStandaloneMode()
      ? 'Google Sign-In popups are restricted in iPhone Home Screen mode or Safari settings. Open in Safari or allow popups for this site.'
      : 'On iPhone/iPad, tap Allow when Safari asks to open the Google Sign-In popup (or enable Pop-ups for this site in Safari Settings).';
    return new AuthPopupBlockedError(
      inIframe
        ? 'Your browser blocked the Google Sign-In popup inside this embedded view. Allow popups for this site or open the app in a new tab to sign in.'
        : isIosDevice()
        ? iosMessage
        : 'Your browser blocked the Google Sign-In popup. Use Full-Page Sign-In or allow popups for this site.',
      inIframe
    );
  }
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return new Error(
      'Google Sign-In popup was closed before completing. Please try again, use Full-Page Sign-In, or use Instant Offline Club below.'
    );
  }
  if (code === 'auth/unauthorized-domain') {
    const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
    return new Error(
      `Domain "${host}" is not authorized for Google Sign-In. Open the app from your AI Studio preview URL or authorize "${host}" in Firebase Auth.`
    );
  }
  if (code === 'auth/network-request-failed') {
    return new Error(
      'Network error reaching Google Sign-In. Check your connection and try again.'
    );
  }
  return err instanceof Error ? err : new Error('Google Sign-In could not be completed.');
}

const VISIT_CHECKED_STORAGE_KEY = 'lingoclub_v1_visit_checked';
const LOCAL_VISITOR_LOGS_KEY = 'lingoclub_v1_local_visitor_logs';
const LOCAL_VISITOR_DIGESTS_KEY = 'lingoclub_v1_local_visitor_digests';

function readCheckedVisitDocIds(dateKey: string): Set<string> {
  try {
    if (typeof localStorage === 'undefined') return new Set();
    const raw = localStorage.getItem(VISIT_CHECKED_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as { dateKey?: string; docIds?: string[] };
    if (parsed?.dateKey !== dateKey || !Array.isArray(parsed.docIds)) {
      return new Set();
    }
    return new Set(parsed.docIds.filter((id) => typeof id === 'string'));
  } catch {
    return new Set();
  }
}

function writeCheckedVisitDocIds(dateKey: string, ids: Set<string>): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(
      VISIT_CHECKED_STORAGE_KEY,
      JSON.stringify({
        dateKey,
        docIds: Array.from(ids).slice(-20),
      })
    );
  } catch {
    // Ignore storage quota or private mode issues
  }
}

function readLocalVisitorLogs(): VisitorLogRecord[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(LOCAL_VISITOR_LOGS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as VisitorLogRecord[]) : [];
  } catch {
    return [];
  }
}

function writeLocalVisitorLogs(rows: VisitorLogRecord[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(LOCAL_VISITOR_LOGS_KEY, JSON.stringify(rows.slice(0, 300)));
  } catch {
    // Ignore storage quota issues
  }
}

function readLocalVisitorDigests(): VisitorDigestRecord[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(LOCAL_VISITOR_DIGESTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as VisitorDigestRecord[]) : [];
  } catch {
    return [];
  }
}

function writeLocalVisitorDigests(rows: VisitorDigestRecord[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(LOCAL_VISITOR_DIGESTS_KEY, JSON.stringify(rows.slice(0, 50)));
  } catch {
    // Ignore storage quota issues
  }
}

class FirebaseClient {
  public currentUser: User | null = null;
  private gmailAccessToken: string | null = null;
  private gmailTokenListeners = new Set<(connected: boolean) => void>();
  private signOutInFlight: Promise<void> | null = null;

  private setGmailAccessToken(token: string | null): void {
    const clean = token && token.trim() ? token.trim() : null;
    if (this.gmailAccessToken === clean) return;
    this.gmailAccessToken = clean;
    const connected = Boolean(clean);
    this.gmailTokenListeners.forEach((cb) => {
      try {
        cb(connected);
      } catch {
        // Ignore subscriber errors
      }
    });
  }

  hasGmailAccessToken(): boolean {
    return Boolean(this.gmailAccessToken && isAuthorizedVisitorOwner(this.getCurrentUser()));
  }

  getGmailAccessToken(): string | null {
    if (!isAuthorizedVisitorOwner(this.getCurrentUser())) return null;
    return this.gmailAccessToken;
  }

  clearGmailAccessToken(): void {
    this.setGmailAccessToken(null);
  }

  subscribeGmailTokenState(cb: (connected: boolean) => void): () => void {
    this.gmailTokenListeners.add(cb);
    return () => {
      this.gmailTokenListeners.delete(cb);
    };
  }

  init(onAuthStateChange: (user: User | null) => void): () => void {
    return onAuthStateChanged(auth, (user) => {
      const prevUid = this.currentUser?.uid || null;
      const nextUid = user?.uid || null;
      if (!user || !isAuthorizedVisitorOwner(user) || (prevUid && prevUid !== nextUid)) {
        this.setGmailAccessToken(null);
      }
      this.currentUser = user;
      onAuthStateChange(user);
    });
  }

  getCurrentUser(): User | null {
    return auth.currentUser || this.currentUser;
  }

  isSignedIn(): boolean {
    return Boolean(this.getCurrentUser()?.uid);
  }

  requireUid(): string {
    const uid = this.getCurrentUser()?.uid;
    if (!uid) throw new Error('Sign in with Google to use cloud features.');
    return uid;
  }

  async waitForAuthSettled(): Promise<void> {
    if (this.signOutInFlight) {
      await this.signOutInFlight.catch(() => {});
    }
  }

  resolveRoomActorUid(actorUid?: string): { uid: string; isGuest: boolean } {
    const authUid = this.getCurrentUser()?.uid;
    if (authUid) {
      return { uid: authUid, isGuest: false };
    }
    const cleanGuest = typeof actorUid === 'string' ? actorUid.trim() : '';
    if (isGuestActorId(cleanGuest)) {
      return { uid: cleanGuest, isGuest: true };
    }
    throw new Error('Sign in with Google or connect online as a guest to join Cloud rooms.');
  }

  async checkCloudRoomExists(
    kind: 'QUIZ' | 'ARCADE' | 'SPEAKING',
    roomCode: string
  ): Promise<'FOUND' | 'NOT_FOUND' | 'OFFLINE'> {
    await this.waitForAuthSettled();
    const clean = String(roomCode || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(clean)) return 'NOT_FOUND';
    const colName =
      kind === 'QUIZ' ? 'quiz_rooms' : kind === 'ARCADE' ? 'arcade_rooms' : 'speaking_rooms';
    try {
      const snap = await getDocFromServer(doc(db, colName, clean));
      return snap.exists() ? 'FOUND' : 'NOT_FOUND';
    } catch (err) {
      const code = getFirebaseErrorCode(err);
      const msg = err instanceof Error ? err.message : String(err || '');
      if (
        code === 'unavailable' ||
        code === 'failed-precondition' ||
        /client is offline|unavailable|network|failed to get document from server/i.test(`${code} ${msg}`)
      ) {
        return 'OFFLINE';
      }
      throw err;
    }
  }

  private async getLiveRoomDoc(
    ref: DocumentReference<DocumentData>,
    _isGuest: boolean,
    path: string
  ): Promise<DocumentSnapshot<DocumentData>> {
    try {
      return await getDocFromServer(ref);
    } catch (err) {
      const code = getFirebaseErrorCode(err);
      const msg = err instanceof Error ? err.message : String(err || '');
      if (
        code === 'unavailable' ||
        code === 'failed-precondition' ||
        /client is offline|unavailable|network|failed to get document from server/i.test(`${code} ${msg}`)
      ) {
        throw new Error(CLOUD_JOIN_OFFLINE_ERROR);
      }
      handleFirestoreError(err, OperationType.GET, path);
    }
  }

  private async isRoomPinAvailable(ref: DocumentReference<DocumentData>): Promise<boolean> {
    try {
      const snap = await getDocFromServer(ref);
      return !snap.exists();
    } catch (err) {
      const code = getFirebaseErrorCode(err);
      const msg = err instanceof Error ? err.message : String(err || '');
      if (
        code === 'unavailable' ||
        code === 'failed-precondition' ||
        /client is offline|unavailable|network|failed to get document from server/i.test(`${code} ${msg}`)
      ) {
        throw new Error(CLOUD_JOIN_OFFLINE_ERROR);
      }
      const fallbackSnap = await getDoc(ref);
      return !fallbackSnap.exists();
    }
  }

  async signInWithGoogle(): Promise<User> {
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      this.currentUser = cred.user;
      const oauthCred = GoogleAuthProvider.credentialFromResult(cred);
      if (oauthCred?.accessToken && isAuthorizedVisitorOwner(cred.user)) {
        this.setGmailAccessToken(oauthCred.accessToken);
      }
      return cred.user;
    } catch (err: unknown) {
      const code = getFirebaseErrorCode(err);
      if (
        (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') &&
        !isEmbeddedIframe() &&
        !isIosDevice()
      ) {
        await this.signInWithGoogleRedirect();
        throw new Error('Redirecting to Google Sign-In...');
      }
      throw mapGoogleAuthError(err);
    }
  }

  async signInWithGoogleRedirect(): Promise<void> {
    try {
      await signInWithRedirect(auth, googleProvider);
    } catch (err: unknown) {
      throw mapGoogleAuthError(err);
    }
  }

  async consumeGoogleRedirectResult(): Promise<User | null> {
    try {
      const result = await getRedirectResult(auth);
      if (result?.user) {
        this.currentUser = result.user;
        const oauthCred = GoogleAuthProvider.credentialFromResult(result);
        if (oauthCred?.accessToken && isAuthorizedVisitorOwner(result.user)) {
          this.setGmailAccessToken(oauthCred.accessToken);
        }
        return result.user;
      }
      return null;
    } catch (err: unknown) {
      throw mapGoogleAuthError(err);
    }
  }

  async requestGmailSendAccess(): Promise<string> {
    try {
      const cred = await signInWithPopup(auth, createGmailConsentProvider());
      this.currentUser = cred.user;
      if (!isAuthorizedVisitorOwner(cred.user)) {
        this.setGmailAccessToken(null);
        throw new Error(
          `Only the verified site owner (${OWNER_DIGEST_EMAIL}) can authorize sending visitor reports.`
        );
      }
      const oauthCred = GoogleAuthProvider.credentialFromResult(cred);
      if (!oauthCred?.accessToken) {
        throw new Error(
          'Google did not return a Gmail send token. Please allow Gmail send permission in the consent popup.'
        );
      }
      this.setGmailAccessToken(oauthCred.accessToken);
      return oauthCred.accessToken;
    } catch (err: unknown) {
      throw mapGoogleAuthError(err);
    }
  }

  async signOut(): Promise<void> {
    if (this.signOutInFlight) {
      return this.signOutInFlight;
    }
    this.setGmailAccessToken(null);
    const task = (async () => {
      try {
        await firebaseSignOut(auth);
      } finally {
        this.currentUser = null;
        this.signOutInFlight = null;
      }
    })();
    this.signOutInFlight = task;
    return task;
  }

  async ensureUserProfile(displayName?: string): Promise<void> {
    const uid = this.requireUid();
    const path = `users/${uid}`;
    const ref = doc(db, 'users', uid);
    try {
      const snap = await getDoc(ref);
      const today = Math.max(1, Math.min(100000, epochDayNow()));
      const safeName = String(displayName || 'Lingo Member').trim().slice(0, 50) || 'Lingo Member';

      if (!snap.exists()) {
        await setDoc(ref, {
          userId: uid,
          displayName: safeName,
          learningLevel: CefrLevel.B2,
          xp: 0,
          streak: 1,
          quizzesHosted: 0,
          quizzesPlayed: 0,
          cardsMastered: 0,
          sessionsCompleted: 0,
          audiobooksFinished: 0,
          weeklyWordsMastered: 0,
          bestLiveQuizScore: 0,
          earnedBadges: [],
          pinnedEvidenceIds: [],
          completedAudiobookChapters: [],
          teamId: '',
          teamName: '',
          sfxMuted: false,
          sfxVolume: 85,
          reduceEffects: false,
          dailyXp: 0,
          dailyXpEpochDay: today,
          pronunciationStreak: 0,
          lastActiveEpochDay: today,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        const d = snap.data() || {};
        const patch: Record<string, unknown> = {};
        if (!d.learningLevel) patch.learningLevel = CefrLevel.B2;
        if (d.quizzesPlayed == null) patch.quizzesPlayed = 0;
        if (d.sessionsCompleted == null) patch.sessionsCompleted = 0;
        if (d.audiobooksFinished == null) patch.audiobooksFinished = 0;
        if (d.weeklyWordsMastered == null) patch.weeklyWordsMastered = 0;
        if (d.bestLiveQuizScore == null) patch.bestLiveQuizScore = 0;
        if (!Array.isArray(d.earnedBadges)) patch.earnedBadges = [];
        if (!Array.isArray(d.pinnedEvidenceIds)) patch.pinnedEvidenceIds = [];
        if (!Array.isArray(d.completedAudiobookChapters)) patch.completedAudiobookChapters = [];
        if (d.teamId == null) patch.teamId = '';
        if (d.teamName == null) patch.teamName = '';
        if (typeof d.sfxMuted !== 'boolean') patch.sfxMuted = false;
        if (typeof d.sfxVolume !== 'number') patch.sfxVolume = 85;
        if (typeof d.reduceEffects !== 'boolean') patch.reduceEffects = false;
        if (typeof d.pronunciationStreak !== 'number') patch.pronunciationStreak = 0;

        const streakSync = updateStreakAndDailyXp(
          {
            streak: Number(d.streak || 1),
            lastActiveEpochDay: Number(d.lastActiveEpochDay || 0),
            dailyXp: Number(d.dailyXp || 0),
            dailyXpEpochDay: Number(d.dailyXpEpochDay || 0),
          },
          0,
          today
        );
        if (streakSync.streak !== Number(d.streak || 1)) patch.streak = Math.min(streakSync.streak, 10000);
        if (streakSync.lastActiveEpochDay !== Number(d.lastActiveEpochDay || 0)) {
          patch.lastActiveEpochDay = streakSync.lastActiveEpochDay;
        }
        if (streakSync.dailyXp !== Number(d.dailyXp || 0) || streakSync.dailyXpEpochDay !== Number(d.dailyXpEpochDay || 0)) {
          patch.dailyXp = streakSync.dailyXp;
          patch.dailyXpEpochDay = streakSync.dailyXpEpochDay;
        }

        if (Object.keys(patch).length > 0) {
          patch.updatedAt = serverTimestamp();
          await updateDoc(ref, patch);
        }
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  }

  observeUserProfile(
    uid: string,
    onData: (profile: UserProfile | null) => void,
    onError?: (err: unknown) => void,
    onMetadata?: (meta: { hasPendingWrites: boolean; fromCache: boolean }) => void
  ): () => void {
    const path = `users/${uid}`;
    return onSnapshot(
      doc(db, 'users', uid),
      { includeMetadataChanges: true },
      (snap) => {
        onMetadata?.({
          hasPendingWrites: snap.metadata.hasPendingWrites,
          fromCache: snap.metadata.fromCache,
        });
        onData(snap.exists() ? mapSnapshotDoc<UserProfile & Record<string, unknown>>(snap) : null);
      },
      (err) => {
        if (onError) onError(err);
        else handleFirestoreError(err, OperationType.GET, path);
      }
    );
  }

  async updateLearningLevel(level: CefrLevel | string): Promise<void> {
    const uid = this.requireUid();
    const path = `users/${uid}`;
    try {
      await updateDoc(doc(db, 'users', uid), {
        learningLevel: level,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  }

  async updateDisplayName(displayName: string): Promise<void> {
    const uid = this.requireUid();
    const cleanName = String(displayName || '').trim().slice(0, 40) || 'Lingo Member';
    const path = `users/${uid}`;
    try {
      await updateDoc(doc(db, 'users', uid), {
        displayName: cleanName,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  }

  async updateAccountRole(role: 'TUTOR' | 'STUDENT' | 'HOBBYIST'): Promise<void> {
    const uid = this.requireUid();
    if (role !== 'TUTOR' && role !== 'STUDENT' && role !== 'HOBBYIST') {
      throw new Error('Invalid account role.');
    }
    const path = `users/${uid}`;
    try {
      await updateDoc(doc(db, 'users', uid), {
        accountRole: role,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  }

  async updateSoundPreferences({
    sfxMuted,
    sfxVolume,
  }: {
    sfxMuted?: boolean;
    sfxVolume?: number;
  }): Promise<void> {
    const uid = this.requireUid();
    const path = `users/${uid}`;
    const updates: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (typeof sfxMuted === 'boolean') updates.sfxMuted = sfxMuted;
    if (typeof sfxVolume === 'number' && Number.isFinite(sfxVolume)) {
      updates.sfxVolume = Math.max(0, Math.min(100, Math.round(sfxVolume)));
    }
    try {
      await updateDoc(doc(db, 'users', uid), updates);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  }

  async updateReduceEffects(reduceEffects: boolean): Promise<void> {
    const uid = this.requireUid();
    const path = `users/${uid}`;
    try {
      await updateDoc(doc(db, 'users', uid), {
        reduceEffects: Boolean(reduceEffects),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  }

  async markAudiobookChapterDone(chapterKey: string): Promise<boolean> {
    const uid = this.requireUid();
    const cleanKey = sanitizeId(chapterKey);
    const path = `users/${uid}`;
    const ref = doc(db, 'users', uid);
    try {
      const snap = await getDoc(ref);
      const existing: string[] = Array.isArray(snap.data()?.completedAudiobookChapters)
        ? (snap.data()?.completedAudiobookChapters as string[])
        : [];
      if (existing.includes(cleanKey)) return false;
      const next = [...existing, cleanKey].slice(-200);
      await updateDoc(ref, {
        completedAudiobookChapters: next,
        updatedAt: serverTimestamp(),
      });
      return true;
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
      return false;
    }
  }

  async awardProgress({
    xpDelta = 0,
    quizzesHostedDelta = 0,
    quizzesPlayedDelta = 0,
    cardsMasteredDelta = 0,
    sessionsCompletedDelta = 0,
    audiobooksFinishedDelta = 0,
    weeklyWordsMasteredDelta = 0,
    bestLiveQuizScoreCandidate = 0,
    pronunciationStreakCandidate = 0,
    newEarnedBadgeIds = [],
  }: {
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
  }): Promise<void> {
    const uid = this.requireUid();
    const path = `users/${uid}`;
    const ref = doc(db, 'users', uid);
    try {
      const snap = await getDoc(ref);
      const data = snap.data() || {};
      const today = Math.max(1, Math.min(100000, epochDayNow()));
      const streakSync = updateStreakAndDailyXp(
        {
          streak: Number(data.streak || 1),
          lastActiveEpochDay: Number(data.lastActiveEpochDay || 0),
          dailyXp: Number(data.dailyXp || 0),
          dailyXpEpochDay: Number(data.dailyXpEpochDay || 0),
        },
        xpDelta,
        today
      );

      const updates: Record<string, unknown> = {
        updatedAt: serverTimestamp(),
        streak: Math.min(streakSync.streak, 10000),
        dailyXp: Math.min(streakSync.dailyXp, 1000000),
        dailyXpEpochDay: streakSync.dailyXpEpochDay,
        lastActiveEpochDay: streakSync.lastActiveEpochDay,
      };
      if (xpDelta > 0) updates.xp = increment(xpDelta);
      if (quizzesHostedDelta > 0) updates.quizzesHosted = increment(quizzesHostedDelta);
      if (quizzesPlayedDelta > 0) updates.quizzesPlayed = increment(quizzesPlayedDelta);
      if (cardsMasteredDelta !== 0) {
        const curCards = Number(data.cardsMastered || 0);
        updates.cardsMastered = Math.max(0, curCards + cardsMasteredDelta);
      }
      if (sessionsCompletedDelta > 0) updates.sessionsCompleted = increment(sessionsCompletedDelta);
      if (audiobooksFinishedDelta > 0) updates.audiobooksFinished = increment(audiobooksFinishedDelta);
      if (weeklyWordsMasteredDelta !== 0) {
        const curWeekly = Number(data.weeklyWordsMastered || 0);
        updates.weeklyWordsMastered = Math.max(0, curWeekly + weeklyWordsMasteredDelta);
      }
      if (bestLiveQuizScoreCandidate > 0) {
        const curBest = Number(data.bestLiveQuizScore || 0);
        const bounded = Math.min(Math.max(0, bestLiveQuizScoreCandidate), 500000);
        if (bounded > curBest) updates.bestLiveQuizScore = bounded;
      }
      if (pronunciationStreakCandidate > 0) {
        const curPron = Number(data.pronunciationStreak || 0);
        const boundedPron = Math.min(Math.max(0, Math.round(pronunciationStreakCandidate)), 10000);
        if (boundedPron > curPron) updates.pronunciationStreak = boundedPron;
      }
      if (newEarnedBadgeIds.length > 0) {
        updates.earnedBadges = arrayUnion(...newEarnedBadgeIds);
      }
      await updateDoc(ref, updates);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  }

  async togglePinEvidence(cardId: string, pinned: boolean): Promise<void> {
    const uid = this.requireUid();
    const cleanId = String(cardId || '').trim().slice(0, 80);
    if (!cleanId) return;
    const path = `users/${uid}`;
    try {
      await updateDoc(doc(db, 'users', uid), {
        pinnedEvidenceIds: pinned ? arrayUnion(cleanId) : arrayRemove(cleanId),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  }

  observeSessionHistory(
    uid: string,
    onData: (sessions: SessionRecord[]) => void,
    onError?: (err: unknown) => void
  ): () => void {
    const path = `users/${uid}/session_history`;
    return onSnapshot(
      collection(db, 'users', uid, 'session_history'),
      (snap) => {
        const list = snap.docs
          .map((d) => mapSnapshotDoc<SessionRecord & Record<string, unknown>>(d))
          .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
        onData(list);
      },
      (err) => {
        if (onError) onError(err);
        else handleFirestoreError(err, OperationType.LIST, path);
      }
    );
  }

  async logSessionRecord({
    activityType,
    title,
    cefrLevel,
    score,
    accuracyPct,
    wordsPracticed,
    durationMinutes,
  }: SessionRecord): Promise<void> {
    const uid = this.requireUid();
    const path = `users/${uid}/session_history`;
    try {
      await addDoc(collection(db, 'users', uid, 'session_history'), {
        activityType,
        title: String(title || activityType).trim().slice(0, 100) || activityType,
        cefrLevel,
        score: Math.min(Math.max(0, Math.round(score)), 500000),
        accuracyPct: Math.min(Math.max(0, Math.round(accuracyPct)), 100),
        wordsPracticed: Math.min(Math.max(0, Math.round(wordsPracticed)), 200),
        durationMinutes: Math.min(Math.max(0, Math.round(durationMinutes)), 300),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  }

  observeWeeklyProgress(
    uid: string,
    onData: (map: Record<string, WeeklyProgressRecord>) => void,
    onError?: (err: unknown) => void
  ): () => void {
    const path = `users/${uid}/weekly_progress`;
    return onSnapshot(
      collection(db, 'users', uid, 'weekly_progress'),
      (snap) => {
        const out: Record<string, WeeklyProgressRecord> = {};
        snap.docs.forEach((d) => {
          const item = mapSnapshotDoc<WeeklyProgressRecord & Record<string, unknown>>(d);
          out[String(Number(item.weekNumber))] = item;
        });
        onData(out);
      },
      (err) => {
        if (onError) onError(err);
        else handleFirestoreError(err, OperationType.LIST, path);
      }
    );
  }

  async updateWeeklyWordMastery(weekNumber: number, masteredWordIds: string[]): Promise<void> {
    const uid = this.requireUid();
    const path = `users/${uid}/weekly_progress/week_${weekNumber}`;
    const ref = doc(db, 'users', uid, 'weekly_progress', `week_${weekNumber}`);
    const cleanIds = [...new Set(masteredWordIds)].slice(0, 200);
    try {
      const snap = await getDoc(ref);
      if (snap.exists()) {
        await updateDoc(ref, {
          masteredWordIds: cleanIds,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          weekNumber,
          masteredWordIds: cleanIds,
          completedSessions: [],
          gamesPlayed: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  }

  async markWeeklySessionComplete(
    weekNumber: number,
    sessionNumber: number,
    incrementGames = false
  ): Promise<boolean> {
    const uid = this.requireUid();
    const path = `users/${uid}/weekly_progress/week_${weekNumber}`;
    const ref = doc(db, 'users', uid, 'weekly_progress', `week_${weekNumber}`);
    try {
      const snap = await getDoc(ref);
      const cur: number[] = snap.exists() ? (snap.data()?.completedSessions || []).map(Number) : [];
      const newlyCompleted = !cur.includes(sessionNumber);
      const next = [...new Set([...cur, sessionNumber])].sort((a, b) => a - b).slice(0, 3);
      if (snap.exists()) {
        const updates: Record<string, unknown> = {
          completedSessions: next,
          updatedAt: serverTimestamp(),
        };
        if (incrementGames) updates.gamesPlayed = increment(1);
        await updateDoc(ref, updates);
      } else {
        await setDoc(ref, {
          weekNumber,
          masteredWordIds: [],
          completedSessions: next,
          gamesPlayed: incrementGames ? 1 : 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      return newlyCompleted;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
      return false;
    }
  }

  async recordWeeklyGamePlayed(weekNumber: number): Promise<void> {
    const uid = this.requireUid();
    const path = `users/${uid}/weekly_progress/week_${weekNumber}`;
    const ref = doc(db, 'users', uid, 'weekly_progress', `week_${weekNumber}`);
    try {
      const snap = await getDoc(ref);
      if (snap.exists()) {
        await updateDoc(ref, {
          gamesPlayed: increment(1),
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          weekNumber,
          masteredWordIds: [],
          completedSessions: [],
          gamesPlayed: 1,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  }

  observeCustomRoleplays(
    uid: string,
    onData: (items: RoleplayScenario[]) => void,
    onError?: (err: unknown) => void
  ): () => void {
    const path = `users/${uid}/custom_roleplays`;
    return onSnapshot(
      collection(db, 'users', uid, 'custom_roleplays'),
      (snap) =>
        onData(
          snap.docs
            .map((d) => mapSnapshotDoc<RoleplayScenario & Record<string, unknown>>(d))
            .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0))
        ),
      (err) => {
        if (onError) onError(err);
        else handleFirestoreError(err, OperationType.LIST, path);
      }
    );
  }

  async saveCustomRoleplay(rp: Omit<RoleplayScenario, 'id'>): Promise<void> {
    const uid = this.requireUid();
    const path = `users/${uid}/custom_roleplays`;
    try {
      await addDoc(collection(db, 'users', uid, 'custom_roleplays'), {
        title: String(rp.title || 'Custom Scene').trim().slice(0, 80),
        setting: String(rp.setting || 'Interactive Stage').trim().slice(0, 160),
        cefrLevel: rp.cefrLevel,
        roleAName: String(rp.roleAName || 'Speaker A').trim().slice(0, 40),
        roleBName: String(rp.roleBName || 'Speaker B').trim().slice(0, 40),
        goal: String(rp.goal || 'Practice English together.').trim().slice(0, 200),
        source: rp.source === 'AI' ? 'AI' : 'OFFLINE',
        lines: (rp.lines || []).slice(0, 20),
        plotTwists: (rp.plotTwists || []).slice(0, 10),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  }

  async deleteCustomRoleplay(roleplayId: string): Promise<void> {
    const uid = this.requireUid();
    const clean = sanitizeId(roleplayId);
    const path = `users/${uid}/custom_roleplays/${clean}`;
    try {
      await deleteDoc(doc(db, 'users', uid, 'custom_roleplays', clean));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  }

  observeCustomQuizzes(
    uid: string,
    onData: (quizzes: QuizPack[]) => void,
    onError?: (err: unknown) => void
  ): () => void {
    const path = `users/${uid}/custom_quizzes`;
    return onSnapshot(
      collection(db, 'users', uid, 'custom_quizzes'),
      (snap) =>
        onData(
          snap.docs
            .map((d) => mapSnapshotDoc<QuizPack & Record<string, unknown>>(d))
            .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0))
        ),
      (err) => {
        if (onError) onError(err);
        else handleFirestoreError(err, OperationType.LIST, path);
      }
    );
  }

  async saveCustomQuiz({
    title,
    topic,
    cefrLevel,
    language,
    customPrompt,
    isStoryline,
    questions,
  }: {
    title: string;
    topic: string;
    cefrLevel: CefrLevel | string;
    language?: 'EN' | 'AR';
    customPrompt?: string;
    isStoryline?: boolean;
    questions: QuizQuestion[];
  }): Promise<void> {
    const uid = this.requireUid();
    const path = `users/${uid}/custom_quizzes`;
    const payload: Record<string, unknown> = {
      title: String(title || 'Custom Quiz').trim().slice(0, 80),
      topic: String(topic || 'English').trim().slice(0, 40) || 'English',
      cefrLevel,
      questions: (questions || []).slice(0, 60),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (language === 'EN' || language === 'AR') {
      payload.language = language;
    }
    if (typeof customPrompt === 'string' && customPrompt.trim()) {
      payload.customPrompt = customPrompt.trim().slice(0, 400);
    }
    if (typeof isStoryline === 'boolean') {
      payload.isStoryline = isStoryline;
    }
    try {
      await addDoc(collection(db, 'users', uid, 'custom_quizzes'), payload);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  }

  async updateCustomQuiz(
    quizId: string,
    {
      title,
      topic,
      cefrLevel,
      language,
      customPrompt,
      isStoryline,
      questions,
    }: {
      title: string;
      topic: string;
      cefrLevel: CefrLevel | string;
      language?: 'EN' | 'AR';
      customPrompt?: string;
      isStoryline?: boolean;
      questions: QuizQuestion[];
    }
  ): Promise<void> {
    const uid = this.requireUid();
    const clean = sanitizeId(quizId);
    const path = `users/${uid}/custom_quizzes/${clean}`;
    const upperCefr = String(cefrLevel || 'B1').toUpperCase();
    const safeCefr = upperCefr === 'A1' || upperCefr === 'A2' || upperCefr === 'B1' || upperCefr === 'B2' ? upperCefr : 'B1';
    const payload: Record<string, unknown> = {
      title: String(title || 'Custom Quiz').trim().slice(0, 80) || 'Custom Quiz',
      topic: String(topic || 'English').trim().slice(0, 40) || 'English',
      cefrLevel: safeCefr,
      questions: (questions || []).slice(0, 60),
      updatedAt: serverTimestamp(),
    };
    if (language === 'EN' || language === 'AR') {
      payload.language = language;
    }
    if (typeof customPrompt === 'string' && customPrompt.trim()) {
      payload.customPrompt = customPrompt.trim().slice(0, 400);
    }
    if (typeof isStoryline === 'boolean') {
      payload.isStoryline = isStoryline;
    }
    try {
      await updateDoc(doc(db, 'users', uid, 'custom_quizzes', clean), payload);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  }

  async deleteCustomQuiz(quizId: string): Promise<void> {
    const uid = this.requireUid();
    const clean = sanitizeId(quizId);
    const path = `users/${uid}/custom_quizzes/${clean}`;
    try {
      await deleteDoc(doc(db, 'users', uid, 'custom_quizzes', clean));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  }

  observeCustomDecks(
    uid: string,
    onData: (decks: FlashcardDeck[]) => void,
    onError?: (err: unknown) => void
  ): () => void {
    const path = `users/${uid}/custom_decks`;
    return onSnapshot(
      collection(db, 'users', uid, 'custom_decks'),
      (snap) =>
        onData(
          snap.docs
            .map((d) => mapSnapshotDoc<FlashcardDeck & Record<string, unknown>>(d))
            .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0))
        ),
      (err) => {
        if (onError) onError(err);
        else handleFirestoreError(err, OperationType.LIST, path);
      }
    );
  }

  async saveCustomDeck({ title, cefrLevel, cards }: Omit<FlashcardDeck, 'id'>): Promise<void> {
    const uid = this.requireUid();
    const path = `users/${uid}/custom_decks`;
    try {
      await addDoc(collection(db, 'users', uid, 'custom_decks'), {
        title: String(title || 'My Deck').trim().slice(0, 80),
        cefrLevel,
        cards: (cards || []).slice(0, 40),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  }

  async updateCustomDeck(deckId: string, { title, cefrLevel, cards }: Omit<FlashcardDeck, 'id'>): Promise<void> {
    const uid = this.requireUid();
    const clean = sanitizeId(deckId);
    const path = `users/${uid}/custom_decks/${clean}`;
    try {
      await updateDoc(doc(db, 'users', uid, 'custom_decks', clean), {
        title: String(title || 'My Deck').trim().slice(0, 80),
        cefrLevel,
        cards: (cards || []).slice(0, 40),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  }

  async deleteCustomDeck(deckId: string): Promise<void> {
    const uid = this.requireUid();
    const clean = sanitizeId(deckId);
    const path = `users/${uid}/custom_decks/${clean}`;
    try {
      await deleteDoc(doc(db, 'users', uid, 'custom_decks', clean));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  }

  observeCardMastery(
    uid: string,
    onData: (map: Record<string, CardMasteryState>) => void,
    onError?: (err: unknown) => void
  ): () => void {
    const path = `users/${uid}/card_mastery`;
    return onSnapshot(
      collection(db, 'users', uid, 'card_mastery'),
      (snap) => {
        const out: Record<string, CardMasteryState> = {};
        snap.docs.forEach((d) => {
          const raw = d.data() || {};
          const key = String(raw.cardKey || d.id);
          out[key] = {
            cardKey: key,
            mastered: Boolean(raw.mastered),
            srsBox: Number(raw.srsBox ?? (raw.mastered ? 2 : 0)),
            nextReviewAtMs: Number(raw.nextReviewAtMs || 0),
            lastReviewedAtMs: Number(raw.lastReviewedAtMs || 0),
            reviewCount: Number(raw.reviewCount || 0),
            ...(typeof raw.easeFactor === 'number' ? { easeFactor: raw.easeFactor } : {}),
            ...(typeof raw.intervalHours === 'number' ? { intervalHours: raw.intervalHours } : {}),
            ...(typeof raw.lapses === 'number' ? { lapses: raw.lapses } : {}),
          };
        });
        onData(out);
      },
      (err) => {
        if (onError) onError(err);
        else handleFirestoreError(err, OperationType.LIST, path);
      }
    );
  }

  async saveCardMastery(state: CardMasteryState, deckId: string): Promise<void> {
    const uid = this.requireUid();
    const cleanKey = sanitizeId(state.cardKey);
    const cleanDeck = sanitizeId(deckId);
    const path = `users/${uid}/card_mastery/${cleanKey}`;
    const ref = doc(db, 'users', uid, 'card_mastery', cleanKey);
    const sm2Fields: Record<string, number> = {};
    if (typeof state.easeFactor === 'number' && Number.isFinite(state.easeFactor)) {
      sm2Fields.easeFactor = Math.max(1.3, Math.min(4.0, Math.round(state.easeFactor * 100) / 100));
    }
    if (typeof state.intervalHours === 'number' && Number.isFinite(state.intervalHours)) {
      sm2Fields.intervalHours = Math.max(0, Math.min(100000, Math.round(state.intervalHours * 100) / 100));
    }
    if (typeof state.lapses === 'number' && Number.isFinite(state.lapses)) {
      sm2Fields.lapses = Math.max(0, Math.min(10000, Math.round(state.lapses)));
    }
    try {
      const snap = await getDoc(ref);
      if (snap.exists()) {
        await updateDoc(ref, {
          cardKey: cleanKey,
          mastered: Boolean(state.mastered),
          srsBox: Math.max(0, Math.min(10, Math.round(state.srsBox || 0))),
          nextReviewAtMs: Math.max(0, Math.round(state.nextReviewAtMs || 0)),
          lastReviewedAtMs: Math.max(0, Math.round(state.lastReviewedAtMs || Date.now())),
          reviewCount: Math.max(0, Math.min(100000, Math.round(state.reviewCount || 0))),
          ...sm2Fields,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          cardKey: cleanKey,
          deckId: cleanDeck,
          mastered: Boolean(state.mastered),
          srsBox: Math.max(0, Math.min(10, Math.round(state.srsBox || 0))),
          nextReviewAtMs: Math.max(0, Math.round(state.nextReviewAtMs || 0)),
          lastReviewedAtMs: Math.max(0, Math.round(state.lastReviewedAtMs || Date.now())),
          reviewCount: Math.max(0, Math.min(100000, Math.round(state.reviewCount || 0))),
          ...sm2Fields,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  }

  // --- Live Quiz Rooms (Max 60 questions, Host-Only leave notifications) ---

  async closeHostOpenQuizRooms(excludeCode?: string): Promise<void> {
    const uid = this.getCurrentUser()?.uid;
    if (!uid) return;
    const cleanExclude = String(excludeCode || '').trim().toUpperCase();
    try {
      const snap = await getDocs(
        query(collection(db, 'quiz_rooms'), where('hostUid', '==', uid), limit(10))
      );
      const toClose = snap.docs.filter((d) => {
        const code = String(d.data()?.roomCode || d.id).trim().toUpperCase();
        const status = String(d.data()?.status || '');
        return code !== cleanExclude && status !== RoomStatus.PODIUM;
      });
      await Promise.allSettled(
        toClose.map((d) => this.deleteQuizRoom(String(d.data()?.roomCode || d.id)))
      );
    } catch {
      // Ignore cleanup errors if offline or rules reject
    }
  }

  async closeAllHostOpenCloudRooms(
    excludeKind?: 'QUIZ' | 'ARCADE' | 'SPEAKING',
    excludeCode?: string
  ): Promise<void> {
    const cleanExclude = String(excludeCode || '').trim().toUpperCase();
    await Promise.allSettled([
      this.closeHostOpenQuizRooms(excludeKind === 'QUIZ' ? cleanExclude : undefined),
      this.closeHostOpenCloudArcadeRooms(excludeKind === 'ARCADE' ? cleanExclude : undefined),
      this.closeHostOpenCloudSpeakingRooms(excludeKind === 'SPEAKING' ? cleanExclude : undefined),
    ]);
  }

  observeCloudQuizRooms(
    onData: (rooms: QuizRoom[]) => void,
    onError?: (err: unknown) => void
  ): () => void {
    const q = query(collection(db, 'quiz_rooms'), where('visibility', '==', 'CLUB'), limit(12));
    return onSnapshot(
      q,
      (snap) => {
        const mapped = snap.docs.map((d) => {
          const item = mapSnapshotDoc<QuizRoom & Record<string, unknown>>(d);
          return { ...item, roomCode: item.roomCode || d.id };
        });
        onData(filterActiveCloudRooms(mapped, [RoomStatus.PODIUM, 'PODIUM']));
      },
      (err) => {
        if (onError) onError(err);
        else handleFirestoreError(err, OperationType.LIST, 'quiz_rooms');
      }
    );
  }

  async createQuizRoom({
    hostName,
    quizTitle,
    cefrLevel,
    questions,
    preferredRoomCode,
    isStoryline,
  }: {
    hostName: string;
    quizTitle: string;
    cefrLevel: CefrLevel | string;
    questions: QuizQuestion[];
    preferredRoomCode?: string;
    isStoryline?: boolean;
  }): Promise<string> {
    const uid = this.requireUid();
    let code = '';
    const cleanPref = String(preferredRoomCode || '').trim().toUpperCase();
    if (/^[A-Z0-9]{6}$/.test(cleanPref)) {
      if (await this.isRoomPinAvailable(doc(db, 'quiz_rooms', cleanPref))) {
        code = cleanPref;
      }
    }
    if (!code) {
      for (let i = 0; i < 5; i++) {
        const candidate = generatePin6();
        if (await this.isRoomPinAvailable(doc(db, 'quiz_rooms', candidate))) {
          code = candidate;
          break;
        }
      }
    }
    if (!code) throw new Error('Busy quiz room codes right now. Please tap Host again.');

    await this.closeAllHostOpenCloudRooms('QUIZ', code).catch(() => {});

    const path = `quiz_rooms/${code}`;
    try {
      const payload: Record<string, unknown> = {
        visibility: 'CLUB',
        hostUid: uid,
        hostName: String(hostName || 'Host').trim().slice(0, 50) || 'Host',
        quizTitle: String(quizTitle || 'Quiz Clash').trim().slice(0, 80),
        cefrLevel,
        status: RoomStatus.LOBBY,
        currentQuestionIndex: 0,
        questionStartedAtMs: 0,
        questions: questions.slice(0, 60),
        leaderboard: [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (typeof isStoryline === 'boolean') {
        payload.isStoryline = isStoryline;
      }
      await setDoc(doc(db, 'quiz_rooms', code), payload);
      return code;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
      return code;
    }
  }

  observeRoom(
    roomCode: string,
    onData: (room: QuizRoom | null) => void,
    onError?: (err: unknown) => void,
    onMetadata?: (meta: { hasPendingWrites: boolean; fromCache: boolean }) => void
  ): () => void {
    const clean = String(roomCode || '').trim().toUpperCase();
    const path = `quiz_rooms/${clean}`;
    return onSnapshot(
      doc(db, 'quiz_rooms', clean),
      { includeMetadataChanges: true },
      (snap) => {
        onMetadata?.({
          hasPendingWrites: snap.metadata.hasPendingWrites,
          fromCache: snap.metadata.fromCache,
        });
        if (!snap.exists()) {
          if (!snap.metadata.fromCache) {
            onData(null);
          }
          return;
        }
        onData({ ...mapSnapshotDoc<QuizRoom & Record<string, unknown>>(snap), roomCode: clean });
      },
      (err) => {
        if (onError) onError(err);
        else handleFirestoreError(err, OperationType.GET, path);
      }
    );
  }

  async deleteQuizRoom(roomCode: string): Promise<void> {
    this.requireUid();
    const clean = String(roomCode || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(clean)) return;
    try {
      const [playersSnap, messagesSnap] = await Promise.all([
        getDocs(query(collection(db, 'quiz_rooms', clean, 'players'), where('roomCode', '==', clean))),
        getDocs(query(collection(db, 'quiz_rooms', clean, 'messages'), where('roomCode', '==', clean))),
      ]);
      await Promise.all([
        ...playersSnap.docs.map((d) => deleteDoc(d.ref).catch(() => {})),
        ...messagesSnap.docs.map((d) => deleteDoc(d.ref).catch(() => {})),
      ]);
      await deleteDoc(doc(db, 'quiz_rooms', clean));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `quiz_rooms/${clean}`);
    }
  }

  observeRoomPlayers(
    roomCode: string,
    _hostUid: string,
    onData: (players: RoomPlayer[], meta?: { fromCache: boolean }) => void,
    onError?: (err: unknown) => void
  ): () => void {
    const clean = String(roomCode || '').trim().toUpperCase();
    const path = `quiz_rooms/${clean}/players`;
    const q = query(collection(db, 'quiz_rooms', clean, 'players'), where('roomCode', '==', clean));
    let hasSettledServer = false;
    let lastEmitKey = '';
    return onSnapshot(
      q,
      (snap: QuerySnapshot<DocumentData>) => {
        const fromCache = snap.metadata.fromCache;
        if (!fromCache) {
          hasSettledServer = true;
        }
        if (
          !shouldAcceptCollectionSnapshot({
            fromCache,
            isEmpty: snap.empty,
            hasSettledServerSnapshot: hasSettledServer,
          })
        ) {
          return;
        }
        const list = snap.docs
          .map((d) => {
            const mapped = mapSnapshotDoc<RoomPlayer & Record<string, unknown>>(d);
            return { ...mapped, uid: mapped.playerUid || mapped.id };
          })
          .sort(
            (a, b) =>
              (b.score || 0) - (a.score || 0) ||
              String(a.playerUid || a.uid || '').localeCompare(String(b.playerUid || b.uid || ''))
          );
        const emitKey = `${hasSettledServer ? 'S' : 'C'}:${buildRoomPlayersSignature(list)}`;
        if (emitKey === lastEmitKey) return;
        lastEmitKey = emitKey;
        onData(list, { fromCache });
      },
      (err) => {
        if (onError) onError(err);
        else handleFirestoreError(err, OperationType.LIST, path);
      }
    );
  }

  async findOpenHostQuizRoom(): Promise<QuizRoom | null> {
    const uid = this.requireUid();
    try {
      const snap = await getDocs(
        query(collection(db, 'quiz_rooms'), where('hostUid', '==', uid), limit(10))
      );
      const openRooms = snap.docs
        .map((d) => {
          const mapped = mapSnapshotDoc<QuizRoom & Record<string, unknown>>(d);
          return { ...mapped, roomCode: mapped.roomCode || d.id };
        })
        .filter((r) => r.status && r.status !== RoomStatus.PODIUM)
        .sort(
          (a, b) =>
            Number((b as unknown as { updatedAtMs?: number }).updatedAtMs || (b as unknown as { createdAtMs?: number }).createdAtMs || 0) -
            Number((a as unknown as { updatedAtMs?: number }).updatedAtMs || (a as unknown as { createdAtMs?: number }).createdAtMs || 0)
        );
      return openRooms[0] || null;
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'quiz_rooms');
      return null;
    }
  }

  async reconnectQuizRoom({
    roomCode,
    nickname,
    avatarColor = 'INDIGO',
    actorUid,
  }: {
    roomCode: string;
    nickname: string;
    avatarColor?: string;
    actorUid?: string;
  }): Promise<{
    room: QuizRoom;
    players: RoomPlayer[];
    messages: RoomChatMessage[];
    isHost: boolean;
    answeredQuestionIndex: number;
    selectedOptionIndex: number | null;
  }> {
    await this.waitForAuthSettled();
    const { uid, isGuest } = this.resolveRoomActorUid(actorUid);
    const clean = String(roomCode || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(clean)) {
      throw new RoomNotFoundError('Enter a valid 6-character Room PIN.');
    }

    const roomRef = doc(db, 'quiz_rooms', clean);
    const playersQ = query(collection(db, 'quiz_rooms', clean, 'players'), where('roomCode', '==', clean), limit(30));
    const messagesQ = query(collection(db, 'quiz_rooms', clean, 'messages'), where('roomCode', '==', clean), limit(30));
    const [roomSnap, playersSnap, messagesSnap] = await Promise.all([
      this.getLiveRoomDoc(roomRef, isGuest, `quiz_rooms/${clean}`),
      getDocs(playersQ),
      getDocs(messagesQ),
    ]);

    if (!roomSnap.exists()) {
      throw new RoomNotFoundError(`No active room found for PIN ${clean}.`);
    }

    const room = { ...mapSnapshotDoc<QuizRoom & Record<string, unknown>>(roomSnap), roomCode: clean };
    const isHost = room.hostUid === uid;
    let players = playersSnap.docs
      .map((d) => {
        const mapped = mapSnapshotDoc<RoomPlayer & Record<string, unknown>>(d);
        return { ...mapped, uid: mapped.playerUid || mapped.id };
      })
      .sort(
        (a, b) =>
          (b.score || 0) - (a.score || 0) ||
          String(a.playerUid || a.uid || '').localeCompare(String(b.playerUid || b.uid || ''))
      );

    const messages = messagesSnap.docs
      .map((d) => mapSnapshotDoc<RoomChatMessage & Record<string, unknown>>(d))
      .sort((a, b) => (a.createdAtMs || 0) - (b.createdAtMs || 0));

    const control = parseQuizRoomControlState(messages);
    room.locked = control.locked;

    let existingPlayer = players.find((p) => (p.playerUid || p.uid) === uid) ?? null;

    if (!isHost && control.kickedUids.has(uid)) {
      throw new RoomClosedError('You were removed from this room by the host.');
    }

    if (!isHost && room.status === RoomStatus.PODIUM && !existingPlayer) {
      throw new RoomClosedError('This quiz round has already finished.');
    }

    if (!isHost && !existingPlayer && control.locked) {
      throw new RoomClosedError('This room is locked by the host.');
    }

    // Only create player roster entry if player is joining fresh (non-host)
    if (!isHost && !existingPlayer && room.status !== RoomStatus.PODIUM) {
      const cleanNick = String(nickname || 'Friend').trim().slice(0, 24) || 'Friend';
      const cleanColor = String(avatarColor || 'INDIGO').slice(0, 20);
      const playerRef = doc(db, 'quiz_rooms', clean, 'players', uid);
      try {
        await setDoc(playerRef, {
          playerUid: uid,
          roomCode: clean,
          hostUid: room.hostUid,
          nickname: cleanNick,
          avatarColor: cleanColor,
          score: 0,
          streak: 0,
          lastAnswerIndex: -1,
          lastAnsweredQuestion: -1,
          lastAnswerCorrect: false,
          lastPointsEarned: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        const nowMs = Date.now();
        const createdPlayer = {
          id: uid,
          uid,
          playerUid: uid,
          roomCode: clean,
          hostUid: room.hostUid,
          nickname: cleanNick,
          avatarColor: cleanColor,
          score: 0,
          streak: 0,
          lastAnswerIndex: -1,
          lastAnsweredQuestion: -1,
          lastAnswerCorrect: false,
          lastPointsEarned: 0,
          createdAtMs: nowMs,
          updatedAtMs: nowMs,
        };
        existingPlayer = createdPlayer;
        players = [...players, createdPlayer].sort(
          (a, b) =>
            (b.score || 0) - (a.score || 0) ||
            String(a.playerUid || a.uid || '').localeCompare(String(b.playerUid || b.uid || ''))
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `quiz_rooms/${clean}/players/${uid}`);
      }
    }

    const answeredQuestionIndex =
      typeof existingPlayer?.lastAnsweredQuestion === 'number'
        ? existingPlayer.lastAnsweredQuestion
        : -1;
    const selectedOptionIndex =
      answeredQuestionIndex >= 0 &&
      typeof existingPlayer?.lastAnswerIndex === 'number' &&
      existingPlayer.lastAnswerIndex >= 0
        ? existingPlayer.lastAnswerIndex
        : null;

    return {
      room,
      players,
      messages,
      isHost,
      answeredQuestionIndex,
      selectedOptionIndex,
    };
  }

  async joinRoom({
    roomCode,
    nickname,
    avatarColor,
    actorUid,
  }: {
    roomCode: string;
    nickname: string;
    avatarColor: string;
    actorUid?: string;
  }): Promise<{
    room: QuizRoom;
    players: RoomPlayer[];
    messages: RoomChatMessage[];
    isHost: boolean;
    answeredQuestionIndex: number;
    selectedOptionIndex: number | null;
  }> {
    await this.waitForAuthSettled();
    const { uid, isGuest } = this.resolveRoomActorUid(actorUid);
    const clean = String(roomCode || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(clean)) {
      throw new RoomNotFoundError('Enter a valid 6-character Room PIN.');
    }

    const roomRef = doc(db, 'quiz_rooms', clean);
    const playerRef = doc(db, 'quiz_rooms', clean, 'players', uid);
    const playersQ = query(collection(db, 'quiz_rooms', clean, 'players'), where('roomCode', '==', clean), limit(30));
    const messagesQ = query(collection(db, 'quiz_rooms', clean, 'messages'), where('roomCode', '==', clean), limit(30));

    const [roomSnap, existingSnap, playersSnap, messagesSnap] = await Promise.all([
      this.getLiveRoomDoc(roomRef, isGuest, `quiz_rooms/${clean}`),
      getDoc(playerRef),
      getDocs(playersQ),
      getDocs(messagesQ),
    ]);

    if (!roomSnap.exists()) {
      throw new RoomNotFoundError(`No active room found for PIN ${clean}.`);
    }

    const room = { ...mapSnapshotDoc<QuizRoom & Record<string, unknown>>(roomSnap), roomCode: clean };
    const isHost = room.hostUid === uid;
    if (room.status === RoomStatus.PODIUM && !isHost && !existingSnap.exists()) {
      throw new RoomClosedError('This quiz round has already finished.');
    }

    let players: RoomPlayer[] = playersSnap.docs
      .map((d): RoomPlayer => {
        const mapped = mapSnapshotDoc<RoomPlayer & Record<string, unknown>>(d);
        return { ...mapped, uid: mapped.playerUid || mapped.id };
      })
      .sort(
        (a, b) =>
          (b.score || 0) - (a.score || 0) ||
          String(a.playerUid || a.uid || '').localeCompare(String(b.playerUid || b.uid || ''))
      );

    const messages = messagesSnap.docs
      .map((d) => mapSnapshotDoc<RoomChatMessage & Record<string, unknown>>(d))
      .sort((a, b) => (a.createdAtMs || 0) - (b.createdAtMs || 0));

    const control = parseQuizRoomControlState(messages);
    room.locked = control.locked;

    if (!isHost && control.kickedUids.has(uid)) {
      throw new RoomClosedError('You were removed from this room by the host.');
    }
    if (!isHost && !existingSnap.exists() && control.locked) {
      throw new RoomClosedError('This room is locked by the host.');
    }

    const path = `quiz_rooms/${clean}/players/${uid}`;
    const cleanNick = String(nickname || 'Friend').trim().slice(0, 24) || 'Friend';
    const cleanColor = String(avatarColor || 'INDIGO').slice(0, 20);

    let existingPlayer: RoomPlayer | null =
      existingSnap.exists()
        ? {
            ...mapSnapshotDoc<RoomPlayer & Record<string, unknown>>(existingSnap),
            uid,
          }
        : players.find((p) => (p.playerUid || p.uid) === uid) ?? null;

    try {
      if (!existingSnap.exists()) {
        await setDoc(playerRef, {
          playerUid: uid,
          roomCode: clean,
          hostUid: room.hostUid,
          nickname: cleanNick,
          avatarColor: cleanColor,
          score: 0,
          streak: 0,
          lastAnswerIndex: -1,
          lastAnsweredQuestion: -1,
          lastAnswerCorrect: false,
          lastPointsEarned: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        const createdPlayer: RoomPlayer = {
          uid,
          playerUid: uid,
          roomCode: clean,
          hostUid: room.hostUid,
          nickname: cleanNick,
          avatarColor: cleanColor,
          score: 0,
          streak: 0,
          lastAnswerIndex: -1,
          lastAnsweredQuestion: -1,
          lastAnswerCorrect: false,
          lastPointsEarned: 0,
        };
        existingPlayer = createdPlayer;
        players = [...players.filter((p) => (p.playerUid || p.uid) !== uid), createdPlayer].sort(
          (a, b) =>
            (b.score || 0) - (a.score || 0) ||
            String(a.playerUid || a.uid || '').localeCompare(String(b.playerUid || b.uid || ''))
        );
      } else if (room.status !== RoomStatus.PODIUM) {
        const unchanged =
          existingPlayer &&
          existingPlayer.nickname === cleanNick &&
          existingPlayer.avatarColor === cleanColor;
        if (!unchanged) {
          await updateDoc(playerRef, {
            nickname: cleanNick,
            avatarColor: cleanColor,
            updatedAt: serverTimestamp(),
          });
          if (existingPlayer) {
            existingPlayer = {
              ...existingPlayer,
              nickname: cleanNick,
              avatarColor: cleanColor,
            };
          }
        }
        if (existingPlayer) {
          players = [...players.filter((p) => (p.playerUid || p.uid) !== uid), existingPlayer].sort(
            (a, b) =>
              (b.score || 0) - (a.score || 0) ||
              String(a.playerUid || a.uid || '').localeCompare(String(b.playerUid || b.uid || ''))
          );
        }
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }

    const answeredQuestionIndex =
      typeof existingPlayer?.lastAnsweredQuestion === 'number'
        ? existingPlayer.lastAnsweredQuestion
        : -1;
    const selectedOptionIndex =
      answeredQuestionIndex >= 0 &&
      typeof existingPlayer?.lastAnswerIndex === 'number' &&
      existingPlayer.lastAnswerIndex >= 0
        ? existingPlayer.lastAnswerIndex
        : null;

    return {
      room,
      players,
      messages,
      isHost,
      answeredQuestionIndex,
      selectedOptionIndex,
    };
  }

  async submitRoomAnswer({
    roomCode,
    questionIndex,
    selectedIndex,
    correct,
    pointsEarned,
    answerText,
    preserveStreak,
    actorUid,
  }: {
    roomCode: string;
    questionIndex: number;
    selectedIndex: number;
    correct: boolean;
    pointsEarned: number;
    newScore?: number;
    newStreak?: number;
    answerText?: string;
    preserveStreak?: boolean;
    actorUid?: string;
  }): Promise<void> {
    await this.waitForAuthSettled();
    const { uid } = this.resolveRoomActorUid(actorUid);
    const clean = String(roomCode || '').trim().toUpperCase();
    const path = `quiz_rooms/${clean}/players/${uid}`;
    const playerRef = doc(db, 'quiz_rooms', clean, 'players', uid);
    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(playerRef);
        if (!snap.exists()) {
          throw new RoomNotFoundError('Player session expired. Rejoin the room to submit answers.');
        }
        const existing = snap.data() as Record<string, unknown>;
        const delta = applyQuizAnswerScoreDelta(
          {
            score: existing.score,
            streak: existing.streak,
            lastAnswerIndex: existing.lastAnswerIndex,
            lastAnsweredQuestion: existing.lastAnsweredQuestion,
            lastAnswerCorrect: existing.lastAnswerCorrect,
            lastPointsEarned: existing.lastPointsEarned,
          },
          {
            questionIndex,
            selectedIndex,
            correct: Boolean(correct),
            pointsEarned: Number(pointsEarned || 0),
            preserveStreak: Boolean(preserveStreak),
          }
        );
        if (delta.alreadyAnswered) {
          return;
        }
        const payload: Record<string, unknown> = {
          score: delta.score,
          streak: delta.streak,
          lastAnswerIndex: delta.lastAnswerIndex,
          lastAnsweredQuestion: delta.lastAnsweredQuestion,
          lastAnswerCorrect: delta.lastAnswerCorrect,
          lastPointsEarned: delta.lastPointsEarned,
          updatedAt: serverTimestamp(),
        };
        if (typeof answerText === 'string' && answerText.trim()) {
          payload.lastAnswerText = answerText.trim().slice(0, 120);
        }
        tx.update(playerRef, payload);
      });
    } catch (err) {
      if (err instanceof RoomNotFoundError || err instanceof RoomClosedError) throw err;
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  }

  async advanceRoomPhase({
    roomCode,
    newStatus,
    questionIndex,
    questionStartedAtMs,
    leaderboard,
  }: {
    roomCode: string;
    newStatus: RoomStatus | string;
    questionIndex: number;
    questionStartedAtMs: number;
    leaderboard: RoomPlayer[];
  }): Promise<void> {
    this.requireUid();
    const clean = String(roomCode || '').trim().toUpperCase();
    const path = `quiz_rooms/${clean}`;
    try {
      await updateDoc(doc(db, 'quiz_rooms', clean), {
        status: newStatus,
        currentQuestionIndex: questionIndex,
        questionStartedAtMs,
        leaderboard: (leaderboard || []).slice(0, 25),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  }

  async setRoomPauseState({
    roomCode,
    paused,
    pausedRemainingSec,
    questionStartedAtMs,
  }: {
    roomCode: string;
    paused: boolean;
    pausedRemainingSec?: number;
    questionStartedAtMs?: number;
  }): Promise<void> {
    this.requireUid();
    const clean = String(roomCode || '').trim().toUpperCase();
    const path = `quiz_rooms/${clean}`;
    const payload: Record<string, unknown> = {
      paused: Boolean(paused),
      pausedRemainingSec: paused
        ? Math.max(0, Math.min(120, Math.round(Number(pausedRemainingSec ?? 0))))
        : 0,
      updatedAt: serverTimestamp(),
    };
    if (typeof questionStartedAtMs === 'number' && questionStartedAtMs >= 0) {
      payload.questionStartedAtMs = Math.round(questionStartedAtMs);
    }
    try {
      await updateDoc(doc(db, 'quiz_rooms', clean), payload);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  }

  observeRoomMessages(
    roomCode: string,
    onData: (messages: RoomChatMessage[]) => void,
    onError?: (err: unknown) => void
  ): () => void {
    const clean = String(roomCode || '').trim().toUpperCase();
    const path = `quiz_rooms/${clean}/messages`;
    const q = query(collection(db, 'quiz_rooms', clean, 'messages'), where('roomCode', '==', clean));
    let hasSettledServer = false;
    let lastEmitKey = '';
    return onSnapshot(
      q,
      (snap) => {
        const fromCache = snap.metadata.fromCache;
        if (!fromCache) {
          hasSettledServer = true;
        }
        if (
          !shouldAcceptCollectionSnapshot({
            fromCache,
            isEmpty: snap.empty,
            hasSettledServerSnapshot: hasSettledServer,
          })
        ) {
          return;
        }
        const list = snap.docs
          .map((d) => mapSnapshotDoc<RoomChatMessage & Record<string, unknown>>(d))
          .sort((a, b) => (a.createdAtMs || 0) - (b.createdAtMs || 0));
        const emitKey = `${hasSettledServer ? 'S' : 'C'}:${buildRoomMessagesSignature(list)}`;
        if (emitKey === lastEmitKey) return;
        lastEmitKey = emitKey;
        onData(list);
      },
      (err) => {
        if (onError) onError(err);
        else handleFirestoreError(err, OperationType.LIST, path);
      }
    );
  }

  async sendRoomMessage({
    roomCode,
    senderName,
    avatarColor,
    hostSender,
    messageType,
    text,
    actorUid,
  }: {
    roomCode: string;
    senderName: string;
    avatarColor: string;
    hostSender: boolean;
    messageType: 'TEXT' | 'REACTION';
    text: string;
    actorUid?: string;
  }): Promise<void> {
    await this.waitForAuthSettled();
    const { uid, isGuest } = this.resolveRoomActorUid(actorUid);
    const clean = String(roomCode || '').trim().toUpperCase();
    const cleanText = String(text || '').trim().slice(0, 240);
    if (!cleanText) return;
    const path = `quiz_rooms/${clean}/messages`;
    try {
      await addDoc(collection(db, 'quiz_rooms', clean, 'messages'), {
        roomCode: clean,
        senderUid: uid,
        senderName: String(senderName || 'Player').trim().slice(0, 50) || 'Player',
        avatarColor: String(avatarColor || 'INDIGO').slice(0, 20),
        hostSender: isGuest ? false : Boolean(hostSender),
        messageType: messageType === 'REACTION' ? 'REACTION' : 'TEXT',
        text: cleanText,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  }

  async deleteRoomMessage(roomCode: string, messageId: string): Promise<void> {
    this.requireUid();
    const cleanCode = String(roomCode).trim().toUpperCase();
    const cleanId = sanitizeId(messageId);
    try {
      await deleteDoc(doc(db, 'quiz_rooms', cleanCode, 'messages', cleanId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `quiz_rooms/${cleanCode}/messages/${cleanId}`);
    }
  }

  /**
   * Removes player doc silently without posting a public [LEAVE|...] chat message,
   * so only the host's roster diff displays a floating departure alert.
   */
  async leaveRoomPlayer({
    roomCode,
    actorUid,
  }: {
    roomCode: string;
    actorUid?: string;
  }): Promise<void> {
    await this.waitForAuthSettled();
    const { uid } = this.resolveRoomActorUid(actorUid);
    const clean = String(roomCode || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(clean)) return;
    try {
      await deleteDoc(doc(db, 'quiz_rooms', clean, 'players', uid));
    } catch {
      // Ignore cleanup failure if room already closed
    }
  }

  async kickRoomPlayer(roomCode: string, playerUid: string): Promise<void> {
    this.requireUid();
    const clean = String(roomCode || '').trim().toUpperCase();
    const target = sanitizeId(playerUid);
    if (!/^[A-Z0-9]{6}$/.test(clean)) return;
    try {
      await deleteDoc(doc(db, 'quiz_rooms', clean, 'players', target));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `quiz_rooms/${clean}/players/${target}`);
    }
  }

  // --- Team & Club Chat ---

  observeTeams(onData: (teams: Team[]) => void, onError?: (err: unknown) => void): () => void {
    const q = query(collection(db, 'teams'), where('visibility', '==', 'CLUB'));
    return onSnapshot(
      q,
      { includeMetadataChanges: true },
      (snap) => {
        const list = snap.docs
          .map((d) => mapSnapshotDoc<Team & Record<string, unknown>>(d))
          .sort((a, b) => {
            const clubDiff = (b.channelKind === 'CLUB' ? 1 : 0) - (a.channelKind === 'CLUB' ? 1 : 0);
            if (clubDiff !== 0) return clubDiff;
            return (b.memberCount || 0) - (a.memberCount || 0);
          });
        onData(list);
      },
      (err) => {
        if (onError) onError(err);
        else handleFirestoreError(err, OperationType.LIST, 'teams');
      }
    );
  }

  async createTeam({
    name,
    cefrLevel,
    motto,
    accentColor,
    creatorName,
  }: {
    name: string;
    cefrLevel: CefrLevel | string;
    motto: string;
    accentColor: string;
    creatorName: string;
  }): Promise<string> {
    const uid = this.requireUid();
    const cleanName = String(name || '').trim().slice(0, 50);
    if (cleanName.length < 2) throw new Error('Team or club name must be at least 2 characters.');
    const allowedColors = ['INDIGO', 'CORAL', 'AMBER', 'MINT', 'PURPLE'];
    const color = allowedColors.includes(accentColor) ? accentColor : 'INDIGO';
    try {
      const docRef = await addDoc(collection(db, 'teams'), {
        visibility: 'CLUB',
        name: cleanName,
        cefrLevel,
        motto: String(motto || '').trim().slice(0, 120),
        accentColor: color,
        leaderUid: uid,
        leaderName: String(creatorName || 'Team Lead').trim().slice(0, 50) || 'Team Lead',
        channelKind: 'TEAM',
        memberCount: 1,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await Promise.all([
        setDoc(doc(db, 'teams', docRef.id, 'members', sanitizeId(uid)), {
          teamId: docRef.id,
          displayName: String(creatorName || 'Team Lead').trim().slice(0, 40) || 'Team Lead',
          avatarColor: color,
          role: 'CAPTAIN',
          memberUid: uid,
          addedByUid: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
        updateDoc(doc(db, 'users', uid), {
          teamId: docRef.id,
          teamName: cleanName,
          updatedAt: serverTimestamp(),
        }),
      ]);
      return docRef.id;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'teams');
      throw err;
    }
  }

  async createClub({
    name,
    cefrLevel,
    motto,
    accentColor,
    creatorName,
  }: {
    name: string;
    cefrLevel: CefrLevel | string;
    motto: string;
    accentColor: string;
    creatorName: string;
  }): Promise<string> {
    const uid = this.requireUid();
    const cleanName = String(name || '').trim().slice(0, 50);
    if (cleanName.length < 2) throw new Error('Club name must be at least 2 characters.');
    const allowedColors = ['INDIGO', 'CORAL', 'AMBER', 'MINT', 'PURPLE'];
    const color = allowedColors.includes(accentColor) ? accentColor : 'INDIGO';
    try {
      const docRef = await addDoc(collection(db, 'teams'), {
        visibility: 'CLUB',
        name: cleanName,
        cefrLevel,
        motto: String(motto || 'Friendly club chat, games & word practice').trim().slice(0, 120),
        accentColor: color,
        leaderUid: uid,
        leaderName: String(creatorName || 'Club Host').trim().slice(0, 50) || 'Club Host',
        channelKind: 'CLUB',
        memberCount: 1,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return docRef.id;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'teams');
      throw err;
    }
  }

  async deleteTeam(teamId: string): Promise<void> {
    const uid = this.requireUid();
    const clean = sanitizeId(teamId);
    const path = `teams/${clean}`;
    try {
      const [msgsSnap, membersSnap, userSnap] = await Promise.all([
        getDocs(query(collection(db, 'teams', clean, 'messages'), where('teamId', '==', clean))),
        getDocs(query(collection(db, 'teams', clean, 'members'), where('teamId', '==', clean))),
        getDoc(doc(db, 'users', uid)),
      ]);
      await Promise.all([
        ...msgsSnap.docs.map((d) => deleteDoc(d.ref).catch(() => {})),
        ...membersSnap.docs.map((d) => deleteDoc(d.ref).catch(() => {})),
      ]);
      await deleteDoc(doc(db, 'teams', clean));
      if (userSnap.exists() && userSnap.data()?.teamId === clean) {
        await updateDoc(doc(db, 'users', uid), {
          teamId: '',
          teamName: '',
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  }

  async joinTeam(team: Team, previousTeamId?: string): Promise<void> {
    const uid = this.requireUid();
    if (!team?.id || previousTeamId === team.id) return;
    try {
      const targetRef = doc(db, 'teams', team.id);
      const snap = await getDoc(targetRef);
      if (!snap.exists()) return;
      const curCount = Number(snap.data()?.memberCount || team.memberCount || 0);
      await updateDoc(targetRef, {
        memberCount: Math.min(curCount + 1, 10000),
        updatedAt: serverTimestamp(),
      });
      if (previousTeamId) {
        try {
          const prevRef = doc(db, 'teams', previousTeamId);
          const prevSnap = await getDoc(prevRef);
          if (prevSnap.exists()) {
            const prevCount = Number(prevSnap.data()?.memberCount || 1);
            if (prevCount > 0) {
              await updateDoc(prevRef, {
                memberCount: Math.max(prevCount - 1, 0),
                updatedAt: serverTimestamp(),
              });
            }
          }
        } catch {
          // Ignore old team decrement cleanup
        }
      }
      await updateDoc(doc(db, 'users', uid), {
        teamId: team.id,
        teamName: String(team.name || '').slice(0, 50),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `teams/${team.id}`);
    }
  }

  async leaveTeam(teamId?: string): Promise<void> {
    const uid = this.requireUid();
    if (teamId) {
      try {
        const teamRef = doc(db, 'teams', teamId);
        const snap = await getDoc(teamRef);
        if (snap.exists()) {
          const curCount = Number(snap.data()?.memberCount || 0);
          if (curCount > 0) {
            await updateDoc(teamRef, {
              memberCount: Math.max(curCount - 1, 0),
              updatedAt: serverTimestamp(),
            });
          }
        }
      } catch {
        // Ignore cleanup
      }
    }
    try {
      await updateDoc(doc(db, 'users', uid), {
        teamId: '',
        teamName: '',
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
    }
  }

  observeTeamMessages(
    teamId: string,
    onData: (messages: ChatMessage[]) => void,
    onError?: (err: unknown) => void
  ): () => void {
    const cleanId = sanitizeId(teamId);
    const path = `teams/${cleanId}/messages`;
    const q = query(collection(db, 'teams', cleanId, 'messages'), where('teamId', '==', cleanId));
    return onSnapshot(
      q,
      { includeMetadataChanges: true },
      (snap) => {
        const list = snap.docs
          .map((d) => mapSnapshotDoc<ChatMessage & Record<string, unknown>>(d))
          .sort((a, b) => {
            if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
            return (a.createdAtMs || 0) - (b.createdAtMs || 0);
          });
        onData(list);
      },
      (err) => {
        if (onError) onError(err);
        else handleFirestoreError(err, OperationType.LIST, path);
      }
    );
  }

  async sendTeamMessage({
    teamId,
    senderName,
    senderTeamName,
    text,
    pinned = false,
  }: {
    teamId: string;
    senderName: string;
    senderTeamName: string;
    text: string;
    pinned?: boolean;
  }): Promise<void> {
    const uid = this.requireUid();
    const cleanId = sanitizeId(teamId);
    const cleanText = String(text || '').trim().slice(0, 500);
    if (!cleanText) return;
    try {
      await addDoc(collection(db, 'teams', cleanId, 'messages'), {
        teamId: cleanId,
        senderUid: uid,
        senderName: String(senderName || 'Member').trim().slice(0, 50) || 'Member',
        senderTeamName: String(senderTeamName || '').trim().slice(0, 50),
        senderRole: 'PLAYER',
        text: cleanText,
        pinned: Boolean(pinned),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `teams/${cleanId}/messages`);
    }
  }

  async toggleMessagePin(teamId: string, messageId: string, pinned: boolean): Promise<void> {
    this.requireUid();
    const cleanTeam = sanitizeId(teamId);
    const cleanMsg = sanitizeId(messageId);
    try {
      await updateDoc(doc(db, 'teams', cleanTeam, 'messages', cleanMsg), {
        pinned: Boolean(pinned),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `teams/${cleanTeam}/messages/${cleanMsg}`);
    }
  }

  async deleteTeamMessage(teamId: string, messageId: string): Promise<void> {
    this.requireUid();
    const cleanTeam = sanitizeId(teamId);
    const cleanMsg = sanitizeId(messageId);
    try {
      await deleteDoc(doc(db, 'teams', cleanTeam, 'messages', cleanMsg));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `teams/${cleanTeam}/messages/${cleanMsg}`);
    }
  }

  observeTeamMembers(
    teamId: string,
    onData: (members: TeamMember[]) => void,
    onError?: (err: unknown) => void
  ): () => void {
    const cleanId = sanitizeId(teamId);
    const path = `teams/${cleanId}/members`;
    const q = query(collection(db, 'teams', cleanId, 'members'), where('teamId', '==', cleanId));
    return onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => mapSnapshotDoc<TeamMember & Record<string, unknown>>(d))
          .sort((a, b) => {
            if (a.role !== b.role) return a.role === 'CAPTAIN' ? -1 : 1;
            return (a.createdAtMs || 0) - (b.createdAtMs || 0);
          });
        onData(list);
      },
      (err) => {
        if (onError) onError(err);
        else handleFirestoreError(err, OperationType.LIST, path);
      }
    );
  }

  async addTeamPlayer({
    teamId,
    displayName,
    avatarColor = 'INDIGO',
    role = 'PLAYER',
    memberUid = '',
  }: {
    teamId: string;
    displayName: string;
    avatarColor?: string;
    role?: 'CAPTAIN' | 'PLAYER';
    memberUid?: string;
  }): Promise<string> {
    const uid = this.requireUid();
    const cleanTeam = sanitizeId(teamId);
    const cleanName = String(displayName || '').trim().slice(0, 40);
    if (!cleanName) throw new Error('Player name is required.');
    const allowedColors = ['INDIGO', 'CORAL', 'AMBER', 'MINT', 'BLUE', 'PURPLE'];
    const color = allowedColors.includes(avatarColor.toUpperCase()) ? avatarColor.toUpperCase() : 'INDIGO';
    const memberId = memberUid
      ? sanitizeId(memberUid)
      : sanitizeId(`p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`);
    const path = `teams/${cleanTeam}/members/${memberId}`;
    try {
      const teamRef = doc(db, 'teams', cleanTeam);
      const teamSnap = await getDoc(teamRef);
      if (!teamSnap.exists()) throw new Error('Channel does not exist.');
      const curCount = Number(teamSnap.data()?.memberCount || 0);
      await setDoc(doc(db, 'teams', cleanTeam, 'members', memberId), {
        teamId: cleanTeam,
        displayName: cleanName,
        avatarColor: color,
        role: role === 'CAPTAIN' ? 'CAPTAIN' : 'PLAYER',
        memberUid: String(memberUid || '').slice(0, 128),
        addedByUid: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await updateDoc(teamRef, {
        memberCount: Math.min(curCount + 1, 10000),
        updatedAt: serverTimestamp(),
      });
      return memberId;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
      throw err;
    }
  }

  async removeTeamPlayer(teamId: string, memberId: string): Promise<void> {
    this.requireUid();
    const cleanTeam = sanitizeId(teamId);
    const cleanMember = sanitizeId(memberId);
    const path = `teams/${cleanTeam}/members/${cleanMember}`;
    try {
      await deleteDoc(doc(db, 'teams', cleanTeam, 'members', cleanMember));
      const teamRef = doc(db, 'teams', cleanTeam);
      const teamSnap = await getDoc(teamRef);
      if (teamSnap.exists()) {
        const curCount = Number(teamSnap.data()?.memberCount || 1);
        if (curCount > 0) {
          await updateDoc(teamRef, {
            memberCount: Math.max(curCount - 1, 0),
            updatedAt: serverTimestamp(),
          });
        }
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  }

  // --- Global Scores ---

  observeGlobalScores(onData: (scores: ScoreRecord[]) => void, onError?: (err: unknown) => void): () => void {
    const q = query(collection(db, 'scores'), orderBy('score', 'desc'), limit(50));
    return onSnapshot(
      q,
      { includeMetadataChanges: true },
      (snap) => onData(snap.docs.map((d) => mapSnapshotDoc<ScoreRecord & Record<string, unknown>>(d))),
      (err) => {
        if (onError) onError(err);
        else handleFirestoreError(err, OperationType.LIST, 'scores');
      }
    );
  }

  async publishScoreRecord({
    quizTitle,
    cefrLevel,
    score,
    accuracyPct,
    streak,
    gameMode = 'LIVE_QUIZ',
    avatarColor = 'INDIGO',
    teamId = '',
    teamName = '',
  }: {
    quizTitle: string;
    cefrLevel: CefrLevel | string;
    score: number;
    accuracyPct: number;
    streak: number;
    gameMode?: string;
    avatarColor?: string;
    teamId?: string;
    teamName?: string;
  }): Promise<void> {
    const uid = this.requireUid();
    const displayName = String(this.getCurrentUser()?.displayName || 'Lingo Member').trim().slice(0, 50) || 'Lingo Member';
    const scoreId = sanitizeId(`${uid}_${gameMode}_${quizTitle}`);
    const ref = doc(db, 'scores', scoreId);
    const path = `scores/${scoreId}`;
    try {
      const snap = await getDoc(ref);
      const existingScore = Number(snap.data()?.score || 0);
      if (snap.exists() && score <= existingScore) return;
      await setDoc(ref, {
        userId: uid,
        playerName: displayName,
        avatarColor: String(avatarColor || 'INDIGO').slice(0, 24),
        teamId: String(teamId || '').slice(0, 60),
        teamName: String(teamName || '').slice(0, 50),
        quizTitle: String(quizTitle || 'Quiz Clash').slice(0, 100),
        cefrLevel,
        score: Math.min(Math.max(0, Math.round(score)), 500000),
        accuracyPct: Math.min(Math.max(0, Math.round(accuracyPct)), 100),
        streak: Math.min(Math.max(0, Math.round(streak)), 100),
        gameMode: String(gameMode || 'LIVE_QUIZ').slice(0, 40),
        createdAt: snap.exists() ? snap.data()?.createdAt || serverTimestamp() : serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  }

  // --- Team Contributions ---

  observeTeamContributions(
    onData: (contribs: TeamContribution[]) => void,
    onError?: (err: unknown) => void
  ): () => void {
    const q = query(collection(db, 'team_contributions'), where('visibility', '==', 'CLUB'), limit(120));
    return onSnapshot(
      q,
      { includeMetadataChanges: true },
      (snap) => {
        const list = snap.docs
          .map((d) => mapSnapshotDoc<TeamContribution & Record<string, unknown>>(d))
          .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
        onData(list);
      },
      (err) => {
        if (onError) onError(err);
        else handleFirestoreError(err, OperationType.LIST, 'team_contributions');
      }
    );
  }

  async addTeamContribution(contrib: TeamContribution): Promise<void> {
    const uid = this.requireUid();
    const path = 'team_contributions';
    const allowedLevels = ['A1', 'A2', 'B1', 'B2'];
    const level = allowedLevels.includes(String(contrib.cefrLevel).toUpperCase())
      ? String(contrib.cefrLevel).toUpperCase()
      : 'B1';
    try {
      await addDoc(collection(db, 'team_contributions'), {
        visibility: 'CLUB',
        userId: uid,
        teamId: String(contrib.teamId || 'team_falcon').slice(0, 128) || 'team_falcon',
        teamName: String(contrib.teamName || 'Club Team').trim().slice(0, 50) || 'Club Team',
        playerName: String(contrib.playerName || 'Player').trim().slice(0, 50) || 'Player',
        avatarColor: String(contrib.avatarColor || 'INDIGO').slice(0, 24),
        points: Math.max(1, Math.min(500000, Math.round(Number(contrib.points || 1)))),
        title: String(contrib.title || 'Activity').trim().slice(0, 100) || 'Activity',
        gameMode: String(contrib.gameMode || 'ARCADE').trim().slice(0, 40) || 'ARCADE',
        cefrLevel: level,
        accuracyPct: Math.max(0, Math.min(100, Math.round(Number(contrib.accuracyPct ?? 100)))),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  }

  // --- Cloud Host Arcade Rooms ---

  observeCloudArcadeRooms(
    onData: (rooms: HostArcadeRoom[]) => void,
    onError?: (err: unknown) => void
  ): () => void {
    const q = query(collection(db, 'arcade_rooms'), where('visibility', '==', 'CLUB'), limit(12));
    return onSnapshot(
      q,
      (snap) => {
        const mapped = snap.docs.map((d) => mapSnapshotDoc<HostArcadeRoom & Record<string, unknown>>(d));
        onData(filterActiveCloudRooms(mapped, ['FINISHED']));
      },
      (err) => {
        if (onError) onError(err);
        else handleFirestoreError(err, OperationType.LIST, 'arcade_rooms');
      }
    );
  }

  async closeHostOpenCloudArcadeRooms(excludeCode?: string): Promise<void> {
    const uid = this.getCurrentUser()?.uid;
    if (!uid) return;
    const cleanExclude = String(excludeCode || '').trim().toUpperCase();
    try {
      const snap = await getDocs(
        query(collection(db, 'arcade_rooms'), where('hostUid', '==', uid), limit(10))
      );
      const toClose = snap.docs.filter((d) => {
        const code = String(d.data()?.roomCode || d.id).trim().toUpperCase();
        const status = String(d.data()?.status || '');
        return code !== cleanExclude && status !== 'FINISHED';
      });
      await Promise.allSettled(
        toClose.map((d) => this.closeCloudArcadeRoom(String(d.data()?.roomCode || d.id)))
      );
    } catch {
      // Ignore cleanup errors
    }
  }

  async createCloudArcadeRoom({
    hostName,
    gameMode,
    gameTitle,
    teamCount = 2,
    targetTasks = 8,
    preferredRoomCode,
  }: {
    hostName: string;
    gameMode: string;
    gameTitle: string;
    teamCount?: number;
    targetTasks?: number;
    preferredRoomCode?: string;
  }): Promise<HostArcadeRoom> {
    const uid = this.requireUid();
    let code = '';
    const cleanPref = String(preferredRoomCode || '').trim().toUpperCase();
    if (/^[A-Z0-9]{6}$/.test(cleanPref)) {
      if (await this.isRoomPinAvailable(doc(db, 'arcade_rooms', cleanPref))) {
        code = cleanPref;
      }
    }
    if (!code) {
      for (let i = 0; i < 5; i++) {
        const candidate = generatePin6();
        if (await this.isRoomPinAvailable(doc(db, 'arcade_rooms', candidate))) {
          code = candidate;
          break;
        }
      }
    }
    if (!code) throw new Error('Busy room codes right now. Please tap Host again.');

    await this.closeAllHostOpenCloudRooms('ARCADE', code).catch(() => {});

    const clampedCount = Math.max(2, Math.min(4, teamCount));
    const safeTarget = Math.max(1, Math.min(50, Math.round(targetTasks || 8)));
    const teams: HostArcadeTeamDef[] = DEFAULT_BATTLE_TEAMS.slice(0, clampedCount).map((t) => ({
      id: t.id,
      name: t.name,
      accentColor: t.accentColor,
      motto: t.motto,
    }));
    const teamMetrics: HostArcadeRoom['teamMetrics'] = {};
    for (const t of teams) {
      teamMetrics[t.id] = {
        teamId: t.id,
        teamName: t.name,
        accentColor: t.accentColor,
        points: 0,
        completedTasks: 0,
        targetTasks: safeTarget,
        attemptedTasks: 0,
        correctTasks: 0,
        accuracyPct: 100,
        streak: 0,
        memberNames: [],
        lastEvent: 'Waiting for players',
      };
    }

    const payload = {
      visibility: 'CLUB',
      roomCode: code,
      hostUid: uid,
      hostName: String(hostName || 'Host').trim().slice(0, 50) || 'Host',
      gameMode: String(gameMode || 'ROBLOX_OBBY').slice(0, 40),
      gameTitle: String(gameTitle || 'Arcade Room').trim().slice(0, 80) || 'Arcade Room',
      status: 'LOBBY' as const,
      teamCount: clampedCount,
      targetTasks: safeTarget,
      teams,
      teamMetrics,
      players: {},
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    const path = `arcade_rooms/${code}`;
    try {
      await setDoc(doc(db, 'arcade_rooms', code), payload);
      return {
        ...payload,
        messages: [],
        updatedAtMs: Date.now(),
      };
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
      throw err;
    }
  }

  subscribeCloudArcadeRoom(
    roomCode: string,
    onData: (room: HostArcadeRoom | null) => void,
    onError?: (err: unknown) => void,
    onMetadata?: (meta: { hasPendingWrites: boolean; fromCache: boolean }) => void
  ): () => void {
    const clean = String(roomCode || '').trim().toUpperCase();
    return onSnapshot(
      doc(db, 'arcade_rooms', clean),
      { includeMetadataChanges: true },
      (snap) => {
        onMetadata?.({
          hasPendingWrites: snap.metadata.hasPendingWrites,
          fromCache: snap.metadata.fromCache,
        });
        if (!snap.exists()) {
          if (!snap.metadata.fromCache) {
            onData(null);
          }
          return;
        }
        const mapped = mapSnapshotDoc<HostArcadeRoom & Record<string, unknown>>(snap);
        onData({ ...mapped, roomCode: clean, updatedAtMs: mapped.updatedAtMs || Date.now() });
      },
      (err) => {
        if (onError) onError(err);
        else handleFirestoreError(err, OperationType.GET, `arcade_rooms/${clean}`);
      }
    );
  }

  subscribeCloudArcadeMessages(
    roomCode: string,
    onData: (msgs: RoomChatMessage[]) => void
  ): () => void {
    const clean = String(roomCode || '').trim().toUpperCase();
    const q = query(collection(db, 'arcade_rooms', clean, 'messages'), where('roomCode', '==', clean));
    let hasSettledServer = false;
    let lastEmitKey = '';
    return onSnapshot(
      q,
      (snap) => {
        const fromCache = snap.metadata.fromCache;
        if (!fromCache) {
          hasSettledServer = true;
        }
        if (
          !shouldAcceptCollectionSnapshot({
            fromCache,
            isEmpty: snap.empty,
            hasSettledServerSnapshot: hasSettledServer,
          })
        ) {
          return;
        }
        const list = snap.docs
          .map((d) => mapSnapshotDoc<RoomChatMessage & Record<string, unknown>>(d))
          .sort((a, b) => (a.createdAtMs || 0) - (b.createdAtMs || 0));
        const emitKey = `${hasSettledServer ? 'S' : 'C'}:${buildRoomMessagesSignature(list)}`;
        if (emitKey === lastEmitKey) return;
        lastEmitKey = emitKey;
        onData(list);
      },
      () => {}
    );
  }

  async updateCloudArcadeRoom(
    roomCode: string,
    updates: Partial<HostArcadeRoom>
  ): Promise<void> {
    this.requireUid();
    const clean = String(roomCode || '').trim().toUpperCase();
    const path = `arcade_rooms/${clean}`;
    const payload: Record<string, unknown> = { ...updates, updatedAt: serverTimestamp() };
    delete payload.messages;
    delete payload.updatedAtMs;
    delete payload.id;
    delete payload.createdAtMs;
    try {
      await updateDoc(doc(db, 'arcade_rooms', clean), payload);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  }

  async reconnectCloudArcadeRoom({
    roomCode,
    nickname,
    avatarColor = 'INDIGO',
    preferredTeamId = '',
    actorUid,
  }: {
    roomCode: string;
    nickname: string;
    avatarColor?: string;
    preferredTeamId?: string;
    actorUid?: string;
  }): Promise<{ room: HostArcadeRoom; messages: RoomChatMessage[] }> {
    await this.waitForAuthSettled();
    const { uid, isGuest } = this.resolveRoomActorUid(actorUid);
    const clean = String(roomCode || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(clean)) {
      throw new RoomNotFoundError('Enter a valid 6-character Room PIN.');
    }
    const ref = doc(db, 'arcade_rooms', clean);
    const msgsQ = query(collection(db, 'arcade_rooms', clean, 'messages'), where('roomCode', '==', clean), limit(30));
    const [snap, msgsSnap] = await Promise.all([
      this.getLiveRoomDoc(ref, isGuest, `arcade_rooms/${clean}`),
      getDocs(msgsQ),
    ]);
    if (!snap.exists()) {
      throw new RoomNotFoundError(`No Cloud Arcade room found for PIN ${clean}.`);
    }
    const room = { ...mapSnapshotDoc<HostArcadeRoom & Record<string, unknown>>(snap), roomCode: clean };
    const messages = msgsSnap.docs
      .map((d) => mapSnapshotDoc<RoomChatMessage & Record<string, unknown>>(d))
      .sort((a, b) => (a.createdAtMs || 0) - (b.createdAtMs || 0));
    const existingPlayer = room.players?.[uid];
    const control = parseQuizRoomControlState(messages);
    if (control.kickedUids.has(uid) && room.hostUid !== uid) {
      throw new RoomClosedError('You were removed from this Arcade room by the host.');
    }
    if (control.locked && room.hostUid !== uid && !existingPlayer) {
      throw new RoomClosedError('This Arcade room is currently locked by the host.');
    }
    if (room.status === 'FINISHED' && room.hostUid !== uid && !existingPlayer) {
      throw new RoomClosedError('This Cloud Arcade room has already finished.');
    }

    if (room.hostUid === uid || existingPlayer) {
      return {
        room: { ...room, locked: control.locked, messages, updatedAtMs: room.updatedAtMs || Date.now() },
        messages,
      };
    }

    const joined = await this.joinCloudArcadeRoom({
      roomCode: clean,
      nickname,
      avatarColor,
      preferredTeamId,
      actorUid: uid,
    });
    return { room: { ...joined, messages }, messages };
  }

  async switchCloudArcadeTeam({
    roomCode,
    targetPlayerUid,
    teamId,
    actorUid,
  }: {
    roomCode: string;
    targetPlayerUid?: string;
    teamId: string;
    actorUid?: string;
  }): Promise<void> {
    const { uid } = this.resolveRoomActorUid(actorUid);
    const pid = targetPlayerUid || uid;
    const clean = String(roomCode || '').trim().toUpperCase();
    const ref = doc(db, 'arcade_rooms', clean);
    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) return;
        const room = mapSnapshotDoc<HostArcadeRoom & Record<string, unknown>>(snap);
        if (room.status === 'FINISHED') return;
        const players = { ...(room.players || {}) };
        if (!players[pid] || !room.teams.some((t) => t.id === teamId)) return;
        players[pid] = { ...players[pid], teamId };
        const nextMetrics: HostArcadeRoom['teamMetrics'] = { ...(room.teamMetrics || {}) };
        for (const t of room.teams) {
          const members = Object.values(players).filter((p) => p.teamId === t.id);
          const prevM = nextMetrics[t.id];
          const attempted = members.reduce((s, p) => s + Number(p.attemptedTasks || 0), 0);
          const correctTotal = members.reduce((s, p) => s + Number(p.correctTasks || 0), 0);
          nextMetrics[t.id] = {
            ...(prevM || {
              teamId: t.id,
              teamName: t.name,
              accentColor: t.accentColor,
              points: 0,
              completedTasks: 0,
              targetTasks: Math.max(1, room.targetTasks || 8),
              attemptedTasks: 0,
              correctTasks: 0,
              accuracyPct: 100,
              streak: 0,
              memberNames: [],
            }),
            points: members.reduce((s, p) => s + Number(p.points || 0), 0),
            completedTasks: members.reduce((s, p) => s + Number(p.completedTasks || 0), 0),
            attemptedTasks: attempted,
            correctTasks: correctTotal,
            accuracyPct: attempted > 0 ? Math.min(100, Math.round((correctTotal / attempted) * 100)) : 100,
            memberNames: members.map((m) => m.nickname),
          };
        }
        tx.update(ref, { players, teamMetrics: nextMetrics, updatedAt: serverTimestamp() });
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `arcade_rooms/${clean}`);
    }
  }

  async recordCloudArcadeTask({
    roomCode,
    correct,
    pointsDelta,
    streak,
    eventLabel,
    teamIdFallback,
    actorUid,
  }: {
    roomCode: string;
    correct: boolean;
    pointsDelta: number;
    streak?: number;
    eventLabel?: string;
    teamIdFallback?: string;
    actorUid?: string;
  }): Promise<void> {
    await this.waitForAuthSettled();
    const { uid } = this.resolveRoomActorUid(actorUid);
    const clean = String(roomCode || '').trim().toUpperCase();
    const ref = doc(db, 'arcade_rooms', clean);
    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) return;
        const room = mapSnapshotDoc<HostArcadeRoom & Record<string, unknown>>(snap);
        if (room.status === 'FINISHED') return;

        const players = { ...(room.players || {}) };
        const player = players[uid];
        const resolvedTeamId = player?.teamId || teamIdFallback || room.teams[0]?.id;
        if (!resolvedTeamId) return;

        const txPatch: Record<string, unknown> = {
          updatedAt: serverTimestamp(),
        };

        if (player) {
          const updatedPlayer = {
            ...player,
            attemptedTasks: Number(player.attemptedTasks || 0) + 1,
            correctTasks: Number(player.correctTasks || 0) + (correct ? 1 : 0),
            completedTasks: Number(player.completedTasks || 0) + (correct ? 1 : 0),
            points: Math.max(0, Number(player.points || 0) + Math.max(0, pointsDelta)),
          };
          players[uid] = updatedPlayer;
          txPatch[`players.${uid}`] = updatedPlayer;

          const members = Object.values(players).filter((p) => p.teamId === resolvedTeamId);
          const attempted = members.reduce((s, p) => s + Number(p.attemptedTasks || 0), 0);
          const correctTotal = members.reduce((s, p) => s + Number(p.correctTasks || 0), 0);
          const curMetric = room.teamMetrics?.[resolvedTeamId];
          const teamDef = room.teams.find((t) => t.id === resolvedTeamId);
          txPatch[`teamMetrics.${resolvedTeamId}`] = {
            ...(curMetric || {
              teamId: resolvedTeamId,
              teamName: teamDef?.name || resolvedTeamId,
              accentColor: teamDef?.accentColor || 'INDIGO',
              points: 0,
              completedTasks: 0,
              targetTasks: Math.max(1, room.targetTasks || 8),
              attemptedTasks: 0,
              correctTasks: 0,
              accuracyPct: 100,
              streak: 0,
              memberNames: [],
            }),
            points: members.reduce((s, p) => s + Number(p.points || 0), 0),
            completedTasks: members.reduce((s, p) => s + Number(p.completedTasks || 0), 0),
            attemptedTasks: attempted,
            correctTasks: correctTotal,
            accuracyPct: attempted > 0 ? Math.min(100, Math.round((correctTotal / attempted) * 100)) : 100,
            streak: typeof streak === 'number' ? streak : curMetric?.streak || 0,
            memberNames: members.map((m) => m.nickname),
            lastEvent:
              eventLabel ||
              (correct ? `+${pointsDelta} pts (${updatedPlayer.nickname})` : `Missed (${updatedPlayer.nickname})`),
          };
        } else if (room.teamMetrics?.[resolvedTeamId]) {
          const curM = room.teamMetrics[resolvedTeamId];
          const attempted = curM.attemptedTasks + 1;
          const correctTotal = curM.correctTasks + (correct ? 1 : 0);
          txPatch[`teamMetrics.${resolvedTeamId}`] = {
            ...curM,
            attemptedTasks: attempted,
            correctTasks: correctTotal,
            completedTasks: curM.completedTasks + (correct ? 1 : 0),
            points: curM.points + Math.max(0, pointsDelta),
            accuracyPct: attempted > 0 ? Math.min(100, Math.round((correctTotal / attempted) * 100)) : 100,
            streak: typeof streak === 'number' ? streak : curM.streak,
            lastEvent: eventLabel || (correct ? `+${pointsDelta} pts` : 'Missed task'),
          };
        }

        tx.update(ref, txPatch);
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `arcade_rooms/${clean}`);
    }
  }

  async joinCloudArcadeRoom({
    roomCode,
    nickname,
    avatarColor = 'INDIGO',
    preferredTeamId = '',
    actorUid,
  }: {
    roomCode: string;
    nickname: string;
    avatarColor?: string;
    preferredTeamId?: string;
    actorUid?: string;
  }): Promise<HostArcadeRoom> {
    await this.waitForAuthSettled();
    const { uid, isGuest } = this.resolveRoomActorUid(actorUid);
    const clean = String(roomCode || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(clean)) throw new RoomNotFoundError('Enter a valid 6-character Room PIN.');
    const ref = doc(db, 'arcade_rooms', clean);
    const msgsQ = query(collection(db, 'arcade_rooms', clean, 'messages'), where('roomCode', '==', clean), limit(30));
    const [serverCheckSnap, msgsSnap] = await Promise.all([
      this.getLiveRoomDoc(ref, isGuest, `arcade_rooms/${clean}`),
      getDocs(msgsQ),
    ]);
    if (!serverCheckSnap.exists()) throw new RoomNotFoundError(`No Cloud Arcade room found for PIN ${clean}.`);
    const existingData = mapSnapshotDoc<HostArcadeRoom & Record<string, unknown>>(serverCheckSnap);
    const existingMessages = msgsSnap.docs.map((d) => mapSnapshotDoc<RoomChatMessage & Record<string, unknown>>(d));
    const control = parseQuizRoomControlState(existingMessages);
    if (control.kickedUids.has(uid) && existingData.hostUid !== uid) {
      throw new RoomClosedError('You were removed from this Arcade room by the host.');
    }
    if (control.locked && existingData.hostUid !== uid && !existingData.players?.[uid]) {
      throw new RoomClosedError('This Arcade room is currently locked by the host.');
    }

    let updatedRoomSnapshot: HostArcadeRoom | null = null;
    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) throw new RoomNotFoundError(`No Cloud Arcade room found for PIN ${clean}.`);
        const room = mapSnapshotDoc<HostArcadeRoom & Record<string, unknown>>(snap);
        const players = { ...(room.players || {}) };
        const existing = players[uid];
        if (room.status === 'FINISHED' && room.hostUid !== uid && !existing) {
          throw new RoomClosedError('This Cloud Arcade room has already finished.');
        }
        let chosenTeamId = existing?.teamId || '';
        if (preferredTeamId && room.teams.some((t) => t.id === preferredTeamId)) {
          chosenTeamId = preferredTeamId;
        } else if (!chosenTeamId || !room.teams.some((t) => t.id === chosenTeamId)) {
          const counts = room.teams.map((t) => ({
            id: t.id,
            count: Object.values(players).filter((p) => p.teamId === t.id).length,
          }));
          counts.sort((a, b) => a.count - b.count);
          chosenTeamId = counts[0]?.id || room.teams[0].id;
        }
        players[uid] = {
          playerUid: uid,
          nickname: String(nickname || 'Player').trim().slice(0, 24) || 'Player',
          avatarColor: avatarColor || 'INDIGO',
          teamId: chosenTeamId,
          points: existing?.points || 0,
          completedTasks: existing?.completedTasks || 0,
          correctTasks: existing?.correctTasks || 0,
          attemptedTasks: existing?.attemptedTasks || 0,
        };
        const nextMetrics: HostArcadeRoom['teamMetrics'] = { ...(room.teamMetrics || {}) };
        for (const t of room.teams) {
          const members = Object.values(players).filter((p) => p.teamId === t.id);
          const prevM = nextMetrics[t.id];
          nextMetrics[t.id] = {
            teamId: t.id,
            teamName: t.name,
            accentColor: t.accentColor,
            points: members.reduce((s, p) => s + Number(p.points || 0), 0) || prevM?.points || 0,
            completedTasks: members.reduce((s, p) => s + Number(p.completedTasks || 0), 0) || prevM?.completedTasks || 0,
            targetTasks: Math.max(1, room.targetTasks || 8),
            attemptedTasks: members.reduce((s, p) => s + Number(p.attemptedTasks || 0), 0) || prevM?.attemptedTasks || 0,
            correctTasks: members.reduce((s, p) => s + Number(p.correctTasks || 0), 0) || prevM?.correctTasks || 0,
            accuracyPct: prevM?.accuracyPct ?? 100,
            streak: prevM?.streak || 0,
            memberNames: members.map((m) => m.nickname),
            lastEvent: members.length > 0 ? `${members.length} ready` : 'Waiting for players',
          };
        }
        tx.update(ref, { players, teamMetrics: nextMetrics, updatedAt: serverTimestamp() });
        updatedRoomSnapshot = { ...room, roomCode: clean, players, teamMetrics: nextMetrics, updatedAtMs: Date.now() };
      });
    } catch (err) {
      if (err instanceof RoomNotFoundError || err instanceof RoomClosedError) throw err;
      const code = getFirebaseErrorCode(err);
      const msg = err instanceof Error ? err.message : String(err || '');
      if (
        code === 'unavailable' ||
        code === 'failed-precondition' ||
        /client is offline|unavailable|network/i.test(`${code} ${msg}`)
      ) {
        throw new Error(CLOUD_JOIN_OFFLINE_ERROR);
      }
      handleFirestoreError(err, OperationType.UPDATE, `arcade_rooms/${clean}`);
    }

    if (!updatedRoomSnapshot) {
      throw new RoomNotFoundError(`No Cloud Arcade room found for PIN ${clean}.`);
    }
    return updatedRoomSnapshot;
  }

  async leaveCloudArcadePlayer({
    roomCode,
    actorUid,
  }: {
    roomCode: string;
    actorUid?: string;
  }): Promise<void> {
    await this.waitForAuthSettled();
    const { uid } = this.resolveRoomActorUid(actorUid);
    const clean = String(roomCode || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(clean)) return;
    const ref = doc(db, 'arcade_rooms', clean);
    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) return;
        const room = mapSnapshotDoc<HostArcadeRoom & Record<string, unknown>>(snap);
        if (room.status === 'FINISHED' || !room.players?.[uid]) return;
        const players = { ...(room.players || {}) };
        delete players[uid];
        const nextMetrics: HostArcadeRoom['teamMetrics'] = { ...(room.teamMetrics || {}) };
        for (const t of room.teams) {
          const members = Object.values(players).filter((p) => p.teamId === t.id);
          const prevM = nextMetrics[t.id];
          if (prevM) {
            nextMetrics[t.id] = {
              ...prevM,
              memberNames: members.map((m) => m.nickname),
            };
          }
        }
        tx.update(ref, { players, teamMetrics: nextMetrics, updatedAt: serverTimestamp() });
      });
    } catch {
      // Ignore if room already closed
    }
  }

  async sendCloudArcadeMessage({
    roomCode,
    senderName,
    avatarColor,
    hostSender,
    messageType,
    text,
    actorUid,
  }: {
    roomCode: string;
    senderName: string;
    avatarColor: string;
    hostSender: boolean;
    messageType: 'TEXT' | 'REACTION';
    text: string;
    actorUid?: string;
  }): Promise<void> {
    await this.waitForAuthSettled();
    const { uid, isGuest } = this.resolveRoomActorUid(actorUid);
    const clean = String(roomCode || '').trim().toUpperCase();
    const cleanText = String(text || '').trim().slice(0, 240);
    if (!cleanText) return;
    try {
      await addDoc(collection(db, 'arcade_rooms', clean, 'messages'), {
        roomCode: clean,
        senderUid: uid,
        senderName: String(senderName || 'Player').trim().slice(0, 50) || 'Player',
        avatarColor: String(avatarColor || 'INDIGO').slice(0, 20),
        hostSender: isGuest ? false : Boolean(hostSender),
        messageType: messageType === 'REACTION' ? 'REACTION' : 'TEXT',
        text: cleanText,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `arcade_rooms/${clean}/messages`);
    }
  }

  async deleteCloudArcadeMessage(roomCode: string, messageId: string): Promise<void> {
    this.requireUid();
    const cleanCode = String(roomCode || '').trim().toUpperCase();
    const cleanId = sanitizeId(messageId);
    try {
      await deleteDoc(doc(db, 'arcade_rooms', cleanCode, 'messages', cleanId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `arcade_rooms/${cleanCode}/messages/${cleanId}`);
    }
  }

  async kickCloudArcadePlayer({
    roomCode,
    targetPlayerUid,
    hostName,
    avatarColor = 'INDIGO',
  }: {
    roomCode: string;
    targetPlayerUid: string;
    hostName: string;
    avatarColor?: string;
  }): Promise<void> {
    const clean = String(roomCode || '').trim().toUpperCase();
    const target = String(targetPlayerUid || '').trim();
    if (!/^[A-Z0-9]{6}$/.test(clean) || !target) return;
    const ref = doc(db, 'arcade_rooms', clean);
    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) return;
        const room = mapSnapshotDoc<HostArcadeRoom & Record<string, unknown>>(snap);
        if (room.hostUid === target) return;
        const players = { ...(room.players || {}) };
        if (players[target]) {
          delete players[target];
        }
        const nextMetrics: HostArcadeRoom['teamMetrics'] = { ...(room.teamMetrics || {}) };
        for (const t of room.teams || []) {
          const members = Object.values(players).filter((p) => p.teamId === t.id);
          const prevM = nextMetrics[t.id];
          const attempted = members.reduce((s, p) => s + Number(p.attemptedTasks || 0), 0);
          const correctTotal = members.reduce((s, p) => s + Number(p.correctTasks || 0), 0);
          nextMetrics[t.id] = {
            ...(prevM || {
              teamId: t.id,
              teamName: t.name,
              accentColor: t.accentColor,
              points: 0,
              completedTasks: 0,
              targetTasks: Math.max(1, room.targetTasks || 8),
              attemptedTasks: 0,
              correctTasks: 0,
              accuracyPct: 100,
              streak: 0,
              memberNames: [],
            }),
            points: members.reduce((s, p) => s + Number(p.points || 0), 0),
            completedTasks: members.reduce((s, p) => s + Number(p.completedTasks || 0), 0),
            attemptedTasks: attempted,
            correctTasks: correctTotal,
            accuracyPct: attempted > 0 ? Math.min(100, Math.round((correctTotal / attempted) * 100)) : 100,
            memberNames: members.map((m) => m.nickname),
          };
        }
        tx.update(ref, { players, teamMetrics: nextMetrics, updatedAt: serverTimestamp() });
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `arcade_rooms/${clean}`);
    }
    await this.sendCloudArcadeMessage({
      roomCode: clean,
      senderName: hostName || 'Host',
      avatarColor,
      hostSender: true,
      messageType: 'TEXT',
      text: formatQuizKickControlMessage(target),
    });
  }

  async closeCloudArcadeRoom(roomCode: string): Promise<void> {
    this.requireUid();
    const clean = String(roomCode || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(clean)) return;
    try {
      const msgsSnap = await getDocs(
        query(collection(db, 'arcade_rooms', clean, 'messages'), where('roomCode', '==', clean))
      );
      await Promise.all(msgsSnap.docs.map((d) => deleteDoc(d.ref).catch(() => {})));
      await deleteDoc(doc(db, 'arcade_rooms', clean));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `arcade_rooms/${clean}`);
    }
  }

  // --- Cloud Speaking Competition Rooms ---

  observeCloudSpeakingRooms(
    onData: (rooms: LocalSpeakingRoom[]) => void,
    onError?: (err: unknown) => void
  ): () => void {
    const q = query(collection(db, 'speaking_rooms'), where('visibility', '==', 'CLUB'), limit(12));
    return onSnapshot(
      q,
      (snap) => {
        const mapped = snap.docs.map((d) =>
          mapSnapshotDoc<LocalSpeakingRoom & Record<string, unknown>>(d)
        );
        onData(filterActiveCloudRooms(mapped, ['FINISHED']));
      },
      (err) => {
        if (onError) onError(err);
        else handleFirestoreError(err, OperationType.LIST, 'speaking_rooms');
      }
    );
  }

  async closeHostOpenCloudSpeakingRooms(excludeCode?: string): Promise<void> {
    const uid = this.getCurrentUser()?.uid;
    if (!uid) return;
    const cleanExclude = String(excludeCode || '').trim().toUpperCase();
    try {
      const snap = await getDocs(
        query(collection(db, 'speaking_rooms'), where('hostUid', '==', uid), limit(10))
      );
      const toClose = snap.docs.filter((d) => {
        const code = String(d.data()?.roomCode || d.id).trim().toUpperCase();
        const status = String(d.data()?.status || '');
        return code !== cleanExclude && status !== 'FINISHED';
      });
      await Promise.allSettled(
        toClose.map((d) => this.deleteCloudSpeakingRoom(String(d.data()?.roomCode || d.id)))
      );
    } catch {
      // Ignore cleanup errors
    }
  }

  async createCloudSpeakingRoom({
    hostName,
    avatarColor,
    challengeId,
    cefrFilter = 'ALL',
    categoryFilter = 'ALL',
    totalRounds = 2,
    turnDurationSec = 45,
    preferredRoomCode,
  }: {
    hostName: string;
    avatarColor: string;
    challengeId: string;
    cefrFilter?: string;
    categoryFilter?: string;
    totalRounds?: number;
    turnDurationSec?: number;
    preferredRoomCode?: string;
  }): Promise<LocalSpeakingRoom> {
    const uid = this.requireUid();
    let code = '';
    const cleanPref = String(preferredRoomCode || '').trim().toUpperCase();
    if (/^[A-Z0-9]{6}$/.test(cleanPref)) {
      if (await this.isRoomPinAvailable(doc(db, 'speaking_rooms', cleanPref))) {
        code = cleanPref;
      }
    }
    if (!code) {
      for (let i = 0; i < 5; i++) {
        const candidate = generatePin6();
        if (await this.isRoomPinAvailable(doc(db, 'speaking_rooms', candidate))) {
          code = candidate;
          break;
        }
      }
    }
    if (!code) throw new Error('Busy room codes right now. Please tap Host again.');

    await this.closeAllHostOpenCloudRooms('SPEAKING', code).catch(() => {});

    const payload = {
      visibility: 'CLUB',
      roomCode: code,
      hostUid: uid,
      hostName: String(hostName || 'Host').trim().slice(0, 50) || 'Host',
      status: 'ACTIVE' as const,
      roundNumber: 1,
      totalRounds: Math.min(5, Math.max(1, totalRounds)),
      turnDurationSec: Math.min(120, Math.max(15, turnDurationSec)),
      cefrFilter: String(cefrFilter || 'ALL').slice(0, 16),
      categoryFilter: String(categoryFilter || 'ALL').slice(0, 40),
      challengeId: String(challengeId || 'sp_1').slice(0, 80),
      players: {
        [uid]: {
          playerUid: uid,
          nickname: String(hostName || 'Host').trim().slice(0, 24) || 'Host',
          avatarColor: avatarColor || 'INDIGO',
          totalScore: 0,
          turnsPlayed: 0,
          bestTurnScore: 0,
          bonusWordsMatched: 0,
        },
      },
      turns: [],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    try {
      await setDoc(doc(db, 'speaking_rooms', code), payload);
      return { ...payload, updatedAtMs: Date.now() };
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `speaking_rooms/${code}`);
      throw err;
    }
  }

  async reconnectCloudSpeakingRoom({
    roomCode,
    nickname,
    avatarColor = 'CORAL',
    actorUid,
  }: {
    roomCode: string;
    nickname: string;
    avatarColor?: string;
    actorUid?: string;
  }): Promise<LocalSpeakingRoom> {
    await this.waitForAuthSettled();
    const { uid, isGuest } = this.resolveRoomActorUid(actorUid);
    const clean = String(roomCode || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(clean)) {
      throw new RoomNotFoundError('Enter a valid 6-character Room PIN.');
    }
    const ref = doc(db, 'speaking_rooms', clean);
    const snap = await this.getLiveRoomDoc(ref, isGuest, `speaking_rooms/${clean}`);
    if (!snap.exists()) {
      throw new RoomNotFoundError(`No Speaking Competition room found for PIN ${clean}.`);
    }
    const room = { ...mapSnapshotDoc<LocalSpeakingRoom & Record<string, unknown>>(snap), roomCode: clean };
    const control = parseSpeakingRoomControlState(room.turns, room.hostUid);
    if (control.kickedUids.has(uid) && room.hostUid !== uid) {
      throw new RoomClosedError('You were removed from this Speaking room by the host.');
    }
    if (control.locked && room.hostUid !== uid && !room.players?.[uid]) {
      throw new RoomClosedError('This Speaking room is currently locked by the host.');
    }
    if (room.status === 'FINISHED' && room.hostUid !== uid && !room.players?.[uid]) {
      throw new RoomClosedError('This Speaking Competition room has already finished.');
    }
    if (room.hostUid === uid || room.players?.[uid]) {
      return { ...room, locked: control.locked, updatedAtMs: room.updatedAtMs || Date.now() };
    }
    return this.joinCloudSpeakingRoom({ roomCode: clean, nickname, avatarColor, actorUid: uid });
  }

  async joinCloudSpeakingRoom({
    roomCode,
    nickname,
    avatarColor = 'CORAL',
    actorUid,
  }: {
    roomCode: string;
    nickname: string;
    avatarColor?: string;
    actorUid?: string;
  }): Promise<LocalSpeakingRoom> {
    await this.waitForAuthSettled();
    const { uid, isGuest } = this.resolveRoomActorUid(actorUid);
    const clean = String(roomCode || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(clean)) throw new RoomNotFoundError('Enter a valid 6-character Room PIN.');
    const ref = doc(db, 'speaking_rooms', clean);
    const serverCheckSnap = await this.getLiveRoomDoc(ref, isGuest, `speaking_rooms/${clean}`);
    if (!serverCheckSnap.exists()) throw new RoomNotFoundError(`No Speaking Competition room found for PIN ${clean}.`);

    let updatedRoomSnapshot: LocalSpeakingRoom | null = null;
    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) throw new RoomNotFoundError(`No Speaking Competition room found for PIN ${clean}.`);
        const room = mapSnapshotDoc<LocalSpeakingRoom & Record<string, unknown>>(snap);
        const players = { ...(room.players || {}) };
        const control = parseSpeakingRoomControlState(room.turns, room.hostUid);
        if (control.kickedUids.has(uid) && room.hostUid !== uid) {
          throw new RoomClosedError('You were removed from this Speaking room by the host.');
        }
        if (control.locked && room.hostUid !== uid && !players[uid]) {
          throw new RoomClosedError('This Speaking room is currently locked by the host.');
        }
        if (room.status === 'FINISHED' && room.hostUid !== uid && !players[uid]) {
          throw new RoomClosedError('This Speaking Competition room has already finished.');
        }
        if (!players[uid]) {
          players[uid] = {
            playerUid: uid,
            nickname: String(nickname || 'Speaker').trim().slice(0, 24) || 'Speaker',
            avatarColor: avatarColor || 'CORAL',
            totalScore: 0,
            turnsPlayed: 0,
            bestTurnScore: 0,
            bonusWordsMatched: 0,
          };
        } else {
          players[uid] = {
            ...players[uid],
            nickname: String(nickname || players[uid].nickname).trim().slice(0, 24),
            avatarColor: avatarColor || players[uid].avatarColor,
          };
        }
        tx.update(ref, { players, updatedAt: serverTimestamp() });
        updatedRoomSnapshot = { ...room, roomCode: clean, players, updatedAtMs: Date.now() };
      });
    } catch (err) {
      if (err instanceof RoomNotFoundError || err instanceof RoomClosedError) throw err;
      const code = getFirebaseErrorCode(err);
      const msg = err instanceof Error ? err.message : String(err || '');
      if (
        code === 'unavailable' ||
        code === 'failed-precondition' ||
        /client is offline|unavailable|network/i.test(`${code} ${msg}`)
      ) {
        throw new Error(CLOUD_JOIN_OFFLINE_ERROR);
      }
      handleFirestoreError(err, OperationType.UPDATE, `speaking_rooms/${clean}`);
    }

    if (!updatedRoomSnapshot) {
      throw new RoomNotFoundError(`No Speaking Competition room found for PIN ${clean}.`);
    }
    return updatedRoomSnapshot;
  }

  async recordCloudSpeakingTurn({
    roomCode,
    turn,
    nickname,
    avatarColor = 'CORAL',
    actorUid,
  }: {
    roomCode: string;
    turn: SpeakingRoomTurn;
    nickname: string;
    avatarColor?: string;
    actorUid?: string;
  }): Promise<void> {
    await this.waitForAuthSettled();
    const { uid } = this.resolveRoomActorUid(actorUid);
    const clean = String(roomCode || '').trim().toUpperCase();
    const ref = doc(db, 'speaking_rooms', clean);
    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) return;
        const room = mapSnapshotDoc<LocalSpeakingRoom & Record<string, unknown>>(snap);
        if (room.status === 'FINISHED') return;
        const nextTurns = [...(room.turns || []), { ...turn, playerUid: uid }].slice(-60);
        const nextPlayers: Record<string, SpeakingRoomPlayer> = { ...(room.players || {}) };
        const playerTurns = nextTurns.filter(
          (t) => t.playerUid === uid && !isSpeakingControlTurn(t)
        );
        nextPlayers[uid] = {
          playerUid: uid,
          nickname: String(nickname || nextPlayers[uid]?.nickname || 'Speaker').trim().slice(0, 24) || 'Speaker',
          avatarColor: nextPlayers[uid]?.avatarColor || avatarColor || 'CORAL',
          totalScore: playerTurns.reduce((s, t) => s + Number(t.totalScore || 0), 0),
          turnsPlayed: playerTurns.length,
          bestTurnScore: playerTurns.reduce((mx, t) => Math.max(mx, Number(t.totalScore || 0)), 0),
          bonusWordsMatched: playerTurns.reduce(
            (s, t) => s + (t.matchedTargetWords?.length || 0),
            0
          ),
        };
        tx.update(ref, {
          turns: nextTurns,
          players: nextPlayers,
          updatedAt: serverTimestamp(),
        });
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `speaking_rooms/${clean}`);
    }
  }

  async leaveCloudSpeakingPlayer({
    roomCode,
    actorUid,
  }: {
    roomCode: string;
    actorUid?: string;
  }): Promise<void> {
    await this.waitForAuthSettled();
    const { uid } = this.resolveRoomActorUid(actorUid);
    const clean = String(roomCode || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(clean)) return;
    const ref = doc(db, 'speaking_rooms', clean);
    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) return;
        const room = mapSnapshotDoc<LocalSpeakingRoom & Record<string, unknown>>(snap);
        if (room.status === 'FINISHED' || !room.players?.[uid]) return;
        const players = { ...(room.players || {}) };
        delete players[uid];
        tx.update(ref, { players, updatedAt: serverTimestamp() });
      });
    } catch {
      // Ignore if room already closed
    }
  }

  subscribeCloudSpeakingRoom(
    roomCode: string,
    onData: (room: LocalSpeakingRoom | null) => void,
    onError?: (err: unknown) => void,
    onMetadata?: (meta: { hasPendingWrites: boolean; fromCache: boolean }) => void
  ): () => void {
    const clean = String(roomCode || '').trim().toUpperCase();
    return onSnapshot(
      doc(db, 'speaking_rooms', clean),
      { includeMetadataChanges: true },
      (snap) => {
        onMetadata?.({
          hasPendingWrites: snap.metadata.hasPendingWrites,
          fromCache: snap.metadata.fromCache,
        });
        if (!snap.exists()) {
          if (!snap.metadata.fromCache) {
            onData(null);
          }
          return;
        }
        const mapped = mapSnapshotDoc<LocalSpeakingRoom & Record<string, unknown>>(snap);
        onData({ ...mapped, roomCode: clean, updatedAtMs: mapped.updatedAtMs || Date.now() });
      },
      (err) => {
        if (onError) onError(err);
        else handleFirestoreError(err, OperationType.GET, `speaking_rooms/${clean}`);
      }
    );
  }

  async updateCloudSpeakingRoom(
    roomCode: string,
    updates: Partial<LocalSpeakingRoom>
  ): Promise<void> {
    this.requireUid();
    const clean = String(roomCode || '').trim().toUpperCase();
    const payload: Record<string, unknown> = { ...updates, updatedAt: serverTimestamp() };
    delete payload.updatedAtMs;
    delete payload.id;
    delete payload.createdAtMs;
    try {
      await updateDoc(doc(db, 'speaking_rooms', clean), payload);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `speaking_rooms/${clean}`);
    }
  }

  async deleteCloudSpeakingRoom(roomCode: string): Promise<void> {
    this.requireUid();
    const clean = String(roomCode || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(clean)) return;
    try {
      await deleteDoc(doc(db, 'speaking_rooms', clean));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `speaking_rooms/${clean}`);
    }
  }

  async recordVisitorCheckIn(input: {
    authMode: 'GOOGLE' | 'LOCAL';
    visitorId: string;
    email?: string | null;
    displayName?: string | null;
    cefrLevel?: string | null;
    lastRoute?: string | null;
    nowMs?: number;
  }): Promise<string | null> {
    const activeAuthUser = this.getCurrentUser();
    if (input.authMode === 'GOOGLE' && !activeAuthUser?.uid) {
      return null;
    }
    if (input.authMode === 'LOCAL' && activeAuthUser?.uid) {
      return null;
    }

    const sanitized = sanitizeVisitorCheckInInput({
      visitorId:
        input.authMode === 'GOOGLE' ? activeAuthUser!.uid : input.visitorId,
      authMode: input.authMode,
      email:
        input.authMode === 'GOOGLE' ? activeAuthUser!.email || '' : '',
      displayName: input.displayName,
      cefrLevel: input.cefrLevel,
      lastRoute: input.lastRoute,
      nowMs: input.nowMs,
    });

    const existingLocalLogs = readLocalVisitorLogs();
    const existingForVisitor = existingLocalLogs.find(
      (row) => row.id === sanitized.docId || row.visitorId === sanitized.visitorId
    );
    const effectiveDisplayName = pickPreferredVisitorDisplayName(
      sanitized.displayName,
      existingForVisitor?.displayName,
      sanitized.displayName
    );
    const resolvedSanitized = {
      ...sanitized,
      displayName: effectiveDisplayName,
    };

    const updatedLocal = upsertLocalVisitorLogRecord(existingLocalLogs, resolvedSanitized);
    writeLocalVisitorLogs(updatedLocal);

    if (!isFirestoreAvailable()) {
      return resolvedSanitized.docId;
    }

    const ref = doc(db, 'visitor_logs', resolvedSanitized.docId);
    const knownIds = readCheckedVisitDocIds(resolvedSanitized.dateKey);

    const createVisitDoc = async () => {
      await setDoc(ref, {
        dateKey: resolvedSanitized.dateKey,
        visitorId: resolvedSanitized.visitorId,
        authMode: resolvedSanitized.authMode,
        email: resolvedSanitized.email,
        displayName: resolvedSanitized.displayName,
        cefrLevel: resolvedSanitized.cefrLevel,
        lastRoute: resolvedSanitized.lastRoute,
        firstSeenAtMs: resolvedSanitized.nowMs,
        lastSeenAtMs: resolvedSanitized.nowMs,
        visitCount: 1,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      knownIds.add(resolvedSanitized.docId);
      writeCheckedVisitDocIds(resolvedSanitized.dateKey, knownIds);
    };

    const incrementVisitDoc = async () => {
      await updateDoc(ref, {
        displayName: resolvedSanitized.displayName,
        cefrLevel: resolvedSanitized.cefrLevel,
        lastRoute: resolvedSanitized.lastRoute,
        lastSeenAtMs: resolvedSanitized.nowMs,
        visitCount: increment(1),
        updatedAt: serverTimestamp(),
      });
      knownIds.add(resolvedSanitized.docId);
      writeCheckedVisitDocIds(resolvedSanitized.dateKey, knownIds);
    };

    try {
      if (!knownIds.has(sanitized.docId)) {
        try {
          await createVisitDoc();
        } catch (createErr) {
          const code = getFirebaseErrorCode(createErr);
          const msg = createErr instanceof Error ? createErr.message : String(createErr || '');
          if (code === 'permission-denied' || code === 'already-exists' || /permission-denied|already exists/i.test(`${code} ${msg}`)) {
            await incrementVisitDoc();
          } else {
            throw createErr;
          }
        }
      } else {
        try {
          await incrementVisitDoc();
        } catch (updateErr) {
          const code = getFirebaseErrorCode(updateErr);
          const msg = updateErr instanceof Error ? updateErr.message : String(updateErr || '');
          if (code === 'not-found' || code === 'permission-denied' || /not-found|no document to update/i.test(`${code} ${msg}`)) {
            knownIds.delete(sanitized.docId);
            writeCheckedVisitDocIds(sanitized.dateKey, knownIds);
            await createVisitDoc();
          } else {
            throw updateErr;
          }
        }
      }
      return sanitized.docId;
    } catch (err) {
      const code = getFirebaseErrorCode(err);
      const msg = err instanceof Error ? err.message : String(err || '');
      if (
        code === 'unavailable' ||
        code === 'failed-precondition' ||
        /offline|unavailable|network|failed to get document/i.test(`${code} ${msg}`)
      ) {
        throw err;
      }
      return sanitized.docId;
    }
  }

  private requireVerifiedSiteOwner(): User {
    const user = this.getCurrentUser();
    if (!isAuthorizedVisitorOwner(user)) {
      throw new Error(
        `Access restricted to verified site owner (${OWNER_DIGEST_EMAIL}).`
      );
    }
    return user!;
  }

  async fetchVisitorLogsByDate(dateKey: string): Promise<VisitorLogRecord[]> {
    this.requireVerifiedSiteOwner();
    const cleanDate = /^\d{4}-\d{2}-\d{2}$/.test(String(dateKey || '').trim())
      ? String(dateKey).trim()
      : new Date().toISOString().slice(0, 10);
    const localRows = readLocalVisitorLogs().filter((r) => r.dateKey === cleanDate);
    if (!isFirestoreAvailable()) {
      return localRows.sort((a, b) => Number(b.lastSeenAtMs || 0) - Number(a.lastSeenAtMs || 0));
    }
    try {
      const q = query(
        collection(db, 'visitor_logs'),
        where('dateKey', '==', cleanDate),
        limit(500)
      );
      const snap = await getDocsFromServer(q);
      const cloudRows = snap.docs.map((d) => mapSnapshotDoc<VisitorLogRecord & Record<string, unknown>>(d));
      return mergeVisitorLogs(cloudRows, localRows);
    } catch (err) {
      const code = getFirebaseErrorCode(err);
      const msg = err instanceof Error ? err.message : String(err || '');
      if (
        code === 'unavailable' ||
        code === 'failed-precondition' ||
        /offline|unavailable|network|failed to get/i.test(`${code} ${msg}`)
      ) {
        return localRows.sort((a, b) => Number(b.lastSeenAtMs || 0) - Number(a.lastSeenAtMs || 0));
      }
      handleFirestoreError(err, OperationType.LIST, `visitor_logs?dateKey=${cleanDate}`);
    }
  }

  async fetchVisitorDigests(maxRows = 25): Promise<VisitorDigestRecord[]> {
    this.requireVerifiedSiteOwner();
    const bounded = Math.max(1, Math.min(50, maxRows));
    const localRows = readLocalVisitorDigests().slice(0, bounded);
    if (!isFirestoreAvailable()) {
      return localRows;
    }
    try {
      const q = query(
        collection(db, 'visitor_digests'),
        orderBy('sentAtMs', 'desc'),
        limit(bounded)
      );
      const snap = await getDocsFromServer(q);
      const cloudRows = snap.docs.map((d) => mapSnapshotDoc<VisitorDigestRecord & Record<string, unknown>>(d));
      return mergeVisitorDigests(cloudRows, localRows, bounded);
    } catch (err) {
      const code = getFirebaseErrorCode(err);
      const msg = err instanceof Error ? err.message : String(err || '');
      if (
        code === 'unavailable' ||
        code === 'failed-precondition' ||
        /offline|unavailable|network|failed to get/i.test(`${code} ${msg}`)
      ) {
        return localRows;
      }
      handleFirestoreError(err, OperationType.LIST, 'visitor_digests');
    }
  }

  async saveVisitorDigestRecord(params: {
    dateKey: string;
    triggerMode: VisitorDigestTriggerMode;
    totalVisitors: number;
    googleCount: number;
    localCount: number;
    totalVisits: number;
    gmailMessageId?: string;
    sentAtMs?: number;
  }): Promise<VisitorDigestRecord> {
    const owner = this.requireVerifiedSiteOwner();
    const sentAtMs =
      typeof params.sentAtMs === 'number' && Number.isFinite(params.sentAtMs) && params.sentAtMs > 0
        ? Math.round(params.sentAtMs)
        : Date.now();
    const triggeredByEmail = String(owner.email || OWNER_DIGEST_EMAIL).trim().toLowerCase();
    const basePayload = {
      dateKey: params.dateKey,
      recipientEmail: OWNER_DIGEST_EMAIL,
      triggeredByEmail,
      triggerMode: params.triggerMode,
      totalVisitors: Math.max(0, Math.round(Number(params.totalVisitors || 0))),
      googleCount: Math.max(0, Math.round(Number(params.googleCount || 0))),
      localCount: Math.max(0, Math.round(Number(params.localCount || 0))),
      totalVisits: Math.max(0, Math.round(Number(params.totalVisits || 0))),
      ...(params.gmailMessageId ? { gmailMessageId: String(params.gmailMessageId).slice(0, 128) } : {}),
      status: 'SENT' as const,
      sentAtMs,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    const primaryDocId =
      params.triggerMode === 'DAILY'
        ? params.dateKey
        : `${params.dateKey}__manual_${sentAtMs}`;

    const localRecord: VisitorDigestRecord = {
      id: primaryDocId,
      dateKey: basePayload.dateKey,
      recipientEmail: basePayload.recipientEmail,
      triggeredByEmail: basePayload.triggeredByEmail,
      triggerMode: basePayload.triggerMode,
      totalVisitors: basePayload.totalVisitors,
      googleCount: basePayload.googleCount,
      localCount: basePayload.localCount,
      totalVisits: basePayload.totalVisits,
      ...(basePayload.gmailMessageId ? { gmailMessageId: basePayload.gmailMessageId } : {}),
      status: 'SENT',
      sentAtMs,
      createdAtMs: sentAtMs,
      updatedAtMs: sentAtMs,
    };

    writeLocalVisitorDigests(mergeVisitorDigests([localRecord], readLocalVisitorDigests(), 50));

    if (!isFirestoreAvailable()) {
      return localRecord;
    }

    try {
      await setDoc(doc(db, 'visitor_digests', primaryDocId), basePayload);
      return localRecord;
    } catch (err) {
      const code = getFirebaseErrorCode(err);
      const msg = err instanceof Error ? err.message : String(err || '');
      if (params.triggerMode === 'DAILY' && (code === 'permission-denied' || code === 'already-exists')) {
        const fallbackId = `${params.dateKey}__daily_${sentAtMs}`;
        await setDoc(doc(db, 'visitor_digests', fallbackId), basePayload);
        const fallbackRecord = { ...localRecord, id: fallbackId };
        writeLocalVisitorDigests(mergeVisitorDigests([fallbackRecord], readLocalVisitorDigests(), 50));
        return fallbackRecord;
      }
      if (
        code === 'unavailable' ||
        code === 'failed-precondition' ||
        /offline|unavailable|network/i.test(`${code} ${msg}`)
      ) {
        return localRecord;
      }
      handleFirestoreError(err, OperationType.CREATE, `visitor_digests/${primaryDocId}`);
    }
  }

  // --- Daily Quests Cloud Sync ---

  async loadDailyQuestState(dateKey: string): Promise<{
    dateKey: string;
    claimedQuestIds: string[];
    chestClaimed: boolean;
    bonusXpAwarded: number;
  } | null> {
    const uid = this.getCurrentUser()?.uid;
    if (!uid || !isFirestoreAvailable() || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return null;
    const path = `users/${uid}/daily_quests/${dateKey}`;
    try {
      const snap = await getDoc(doc(db, 'users', uid, 'daily_quests', dateKey));
      if (!snap.exists()) return null;
      const raw = snap.data() || {};
      return {
        dateKey,
        claimedQuestIds: Array.isArray(raw.claimedQuestIds)
          ? raw.claimedQuestIds.filter((x: unknown): x is string => typeof x === 'string').slice(0, 10)
          : [],
        chestClaimed: Boolean(raw.chestClaimed),
        bonusXpAwarded: Math.max(0, Math.min(500, Math.round(Number(raw.bonusXpAwarded || 0)))),
      };
    } catch (err) {
      const code = getFirebaseErrorCode(err);
      if (code === 'unavailable' || code === 'failed-precondition') return null;
      handleFirestoreError(err, OperationType.GET, path);
    }
  }

  async saveDailyQuestState(params: {
    dateKey: string;
    claimedQuestIds: string[];
    chestClaimed: boolean;
    bonusXpAwarded: number;
  }): Promise<void> {
    const uid = this.requireUid();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(params.dateKey)) return;
    const path = `users/${uid}/daily_quests/${params.dateKey}`;
    const ref = doc(db, 'users', uid, 'daily_quests', params.dateKey);
    const cleanIds = Array.from(new Set(params.claimedQuestIds.filter((x) => typeof x === 'string' && x.length > 0))).slice(0, 10);
    const cleanBonus = Math.max(0, Math.min(500, Math.round(Number(params.bonusXpAwarded || 0))));
    try {
      const snap = await getDoc(ref);
      if (snap.exists()) {
        await updateDoc(ref, {
          claimedQuestIds: cleanIds,
          chestClaimed: Boolean(params.chestClaimed),
          bonusXpAwarded: cleanBonus,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          dateKey: params.dateKey,
          claimedQuestIds: cleanIds,
          chestClaimed: Boolean(params.chestClaimed),
          bonusXpAwarded: cleanBonus,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  }

  // --- Locked Quiz Room Access Requests ---

  async submitRoomAccessRequest(params: {
    roomCode: string;
    requesterName: string;
    message: string;
  }): Promise<string | null> {
    const uid = this.getCurrentUser()?.uid;
    if (!uid || !isFirestoreAvailable()) return null;
    const cleanCode = String(params.roomCode || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    if (cleanCode.length !== 6) return null;
    const cleanName = String(params.requesterName || 'Learner').trim().slice(0, 50) || 'Learner';
    const cleanMsg = String(params.message || '').trim().slice(0, 240);
    const reqId = `req_${cleanCode}_${uid.slice(0, 12)}_${Date.now()}`;
    const path = `room_access_requests/${reqId}`;
    try {
      await setDoc(doc(db, 'room_access_requests', reqId), {
        requesterUid: uid,
        roomCode: cleanCode,
        requesterName: cleanName,
        message: cleanMsg,
        status: 'PENDING',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return reqId;
    } catch (err) {
      const code = getFirebaseErrorCode(err);
      if (code === 'unavailable' || code === 'failed-precondition') return null;
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  }

  async listMyRoomAccessRequests(): Promise<
    Array<{
      id: string;
      roomCode: string;
      requesterName: string;
      message: string;
      status: string;
      createdAtMs: number;
    }>
  > {
    const uid = this.getCurrentUser()?.uid;
    if (!uid || !isFirestoreAvailable()) return [];
    const path = 'room_access_requests';
    try {
      const snap = await getDocs(
        query(collection(db, path), where('requesterUid', '==', uid), limit(10))
      );
      return snap.docs.map((d) => {
        const raw = d.data() || {};
        return {
          id: d.id,
          roomCode: String(raw.roomCode || ''),
          requesterName: String(raw.requesterName || ''),
          message: String(raw.message || ''),
          status: String(raw.status || 'PENDING'),
          createdAtMs: toMillis(raw.createdAt),
        };
      });
    } catch (err) {
      const code = getFirebaseErrorCode(err);
      if (code === 'unavailable' || code === 'failed-precondition') return [];
      handleFirestoreError(err, OperationType.LIST, path);
    }
  }
}

export const firebaseClient = new FirebaseClient();
