import {
  GoogleAuthProvider,
  User,
  browserPopupRedirectResolver,
  getRedirectResult,
  onAuthStateChanged,
  signInWithCredential,
  signInWithPopup,
  signInWithRedirect,
  signOut as firebaseSignOut,
} from 'firebase/auth';
import {
  DocumentData,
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
  getDocs,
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
  OperationType,
  auth,
  createGoogleAuthProvider,
  db,
  googleOAuthClientId,
  googleProvider,
  handleFirestoreError,
} from '../firebase';
import {
  CardMasteryState,
  CefrLevel,
  ChatMessage,
  DifficultyLevel,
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
  WeeklyProgressRecord,
} from '../types';
import {
  DEFAULT_BATTLE_TEAMS,
  DEFAULT_CLUB_LOUNGE_ID,
  epochDayNow,
  generatePin6,
  sanitizeId,
  updateStreakAndDailyXp,
} from '../utils/constants';
import type { LocalSpeakingRoom, LocalSpeakingTurn } from './nearbySync';
import {
  applyArcadePlayerJoinOrTeamSwitch,
  applyArcadePlayerLeave,
  applyArcadeTaskScoreUpdate,
  applyQuizAnswerScoreDelta,
  applySpeakingPlayerJoin,
  applySpeakingTurnScoreUpdate,
  applyUserProgressUpdate,
  calculateMasterQuestionAnswerOutcome,
  computeLeaderboardSignature,
  rebuildArcadeTeamMetrics,
  sanitizeMasterLeaderboardEntries,
} from '../utils/gameScoreTransactions';
import {
  computePausedQuizRoomFields,
  computeResumedQuestionStartedAtMs,
  resolveQuestionLimitSec,
} from '../utils/quizLogic';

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
    return new AuthPopupBlockedError(
      inIframe
        ? 'Your browser blocked the Google Sign-In popup inside this embedded view. Allow popups for this site or open the app in a new tab to sign in.'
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
  if (code === 'auth/invalid-credential' || code === 'auth/invalid-oauth-client-id') {
    return new Error(
      'Google OAuth credential could not be verified for this Firebase project. Try standard Google Sign-In or check Firebase Auth Google provider settings.'
    );
  }
  if (code === 'auth/account-exists-with-different-credential') {
    return new Error(
      'An account already exists with the same email under another sign-in provider.'
    );
  }
  return err instanceof Error ? err : new Error('Google Sign-In could not be completed.');
}

interface GoogleAccountsIdApi {
  initialize: (cfg: {
    client_id: string;
    callback: (resp: { credential?: string }) => void;
    auto_select?: boolean;
    cancel_on_tap_outside?: boolean;
    itp_support?: boolean;
  }) => void;
  renderButton: (
    parent: HTMLElement,
    options: {
      theme?: 'outline' | 'filled_blue' | 'filled_black';
      size?: 'large' | 'medium' | 'small';
      text?: 'signin_with' | 'signup_with' | 'continue_with' | 'signin';
      shape?: 'rectangular' | 'pill' | 'circle' | 'square';
      width?: number;
    }
  ) => void;
  prompt?: () => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: GoogleAccountsIdApi;
      };
    };
  }
}

let gisLoadPromise: Promise<boolean> | null = null;

export function loadGoogleIdentityServices(): Promise<boolean> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.resolve(false);
  }
  if (window.google?.accounts?.id) {
    return Promise.resolve(true);
  }
  if (gisLoadPromise) return gisLoadPromise;

  gisLoadPromise = new Promise<boolean>((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-gis-client="true"]');
    if (existing) {
      existing.addEventListener('load', () => resolve(Boolean(window.google?.accounts?.id)), { once: true });
      existing.addEventListener('error', () => resolve(false), { once: true });
      window.setTimeout(() => resolve(Boolean(window.google?.accounts?.id)), 2500);
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.setAttribute('data-gis-client', 'true');
    script.onload = () => resolve(Boolean(window.google?.accounts?.id));
    script.onerror = () => resolve(false);
    document.head.appendChild(script);
  });
  return gisLoadPromise;
}

class FirebaseClient {
  public currentUser: User | null = null;
  public readonly googleOAuthClientId: string = googleOAuthClientId;

  init(onAuthStateChange: (user: User | null) => void): () => void {
    return onAuthStateChanged(auth, (user) => {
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

  async signInWithGoogleIdToken(idToken: string): Promise<User> {
    const cleanToken = String(idToken || '').trim();
    if (!cleanToken) {
      throw new Error('Missing Google ID token from OAuth response.');
    }
    try {
      const credential = GoogleAuthProvider.credential(cleanToken);
      const result = await signInWithCredential(auth, credential);
      this.currentUser = result.user;
      return result.user;
    } catch (err: unknown) {
      throw mapGoogleAuthError(err);
    }
  }

  async signInWithGoogle(): Promise<User> {
    const provider = this.googleOAuthClientId
      ? createGoogleAuthProvider(this.googleOAuthClientId)
      : googleProvider;
    try {
      const cred = await signInWithPopup(auth, provider, browserPopupRedirectResolver);
      this.currentUser = cred.user;
      return cred.user;
    } catch (err: unknown) {
      const code = getFirebaseErrorCode(err);
      if (
        (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') &&
        !isEmbeddedIframe()
      ) {
        await this.signInWithGoogleRedirect();
        throw new Error('Redirecting to Google Sign-In...');
      }
      throw mapGoogleAuthError(err);
    }
  }

  async signInWithGoogleRedirect(): Promise<void> {
    const provider = this.googleOAuthClientId
      ? createGoogleAuthProvider(this.googleOAuthClientId)
      : googleProvider;
    try {
      await signInWithRedirect(auth, provider, browserPopupRedirectResolver);
    } catch (err: unknown) {
      throw mapGoogleAuthError(err);
    }
  }

  async consumeGoogleRedirectResult(): Promise<User | null> {
    try {
      const result = await getRedirectResult(auth, browserPopupRedirectResolver);
      if (result?.user) {
        this.currentUser = result.user;
        return result.user;
      }
      return null;
    } catch (err: unknown) {
      throw mapGoogleAuthError(err);
    }
  }

  async signOut(): Promise<void> {
    await firebaseSignOut(auth);
    this.currentUser = null;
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
    onError?: (err: unknown) => void
  ): () => void {
    const path = `users/${uid}`;
    return onSnapshot(
      doc(db, 'users', uid),
      (snap) => onData(snap.exists() ? mapSnapshotDoc<UserProfile & Record<string, unknown>>(snap) : null),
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
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) return;
        const data = snap.data() || {};
        const today = Math.max(1, Math.min(100000, epochDayNow()));
        const nextFields = applyUserProgressUpdate(
          data,
          {
            xpDelta,
            quizzesHostedDelta,
            quizzesPlayedDelta,
            cardsMasteredDelta,
            sessionsCompletedDelta,
            audiobooksFinishedDelta,
            weeklyWordsMasteredDelta,
            bestLiveQuizScoreCandidate,
            pronunciationStreakCandidate,
            newEarnedBadgeIds,
          },
          today
        );

        const updates: Record<string, unknown> = {
          updatedAt: serverTimestamp(),
          xp: nextFields.xp,
          streak: nextFields.streak,
          dailyXp: nextFields.dailyXp,
          dailyXpEpochDay: nextFields.dailyXpEpochDay,
          lastActiveEpochDay: nextFields.lastActiveEpochDay,
          quizzesHosted: nextFields.quizzesHosted,
          quizzesPlayed: nextFields.quizzesPlayed,
          cardsMastered: nextFields.cardsMastered,
          sessionsCompleted: nextFields.sessionsCompleted,
          audiobooksFinished: nextFields.audiobooksFinished,
          weeklyWordsMastered: nextFields.weeklyWordsMastered,
          bestLiveQuizScore: nextFields.bestLiveQuizScore,
          pronunciationStreak: nextFields.pronunciationStreak,
        };
        if (nextFields.earnedBadges) {
          updates.earnedBadges = nextFields.earnedBadges;
        }
        tx.update(ref, updates);
      });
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
    questions,
  }: {
    title: string;
    topic: string;
    cefrLevel: CefrLevel | string;
    language?: 'EN' | 'AR';
    customPrompt?: string;
    questions: QuizQuestion[];
  }): Promise<void> {
    const uid = this.requireUid();
    const path = `users/${uid}/custom_quizzes`;
    const validCefr = ['A1', 'A2', 'B1', 'B2'].includes(String(cefrLevel)) ? cefrLevel : CefrLevel.B1;
    const safeQuestions = (questions || []).slice(0, 60);
    if (safeQuestions.length === 0) {
      throw new Error('A quiz must include at least one question or slide.');
    }
    const payload: Record<string, unknown> = {
      title: String(title || '').trim().slice(0, 80) || 'Custom Quiz',
      topic: String(topic || '').trim().slice(0, 40) || 'English',
      cefrLevel: validCefr,
      questions: safeQuestions,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (language === 'EN' || language === 'AR') {
      payload.language = language;
    }
    if (typeof customPrompt === 'string' && customPrompt.trim()) {
      payload.customPrompt = customPrompt.trim().slice(0, 400);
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
      questions,
    }: {
      title: string;
      topic: string;
      cefrLevel: CefrLevel | string;
      language?: 'EN' | 'AR';
      customPrompt?: string;
      questions: QuizQuestion[];
    }
  ): Promise<void> {
    const uid = this.requireUid();
    const clean = sanitizeId(quizId);
    const path = `users/${uid}/custom_quizzes/${clean}`;
    const validCefr = ['A1', 'A2', 'B1', 'B2'].includes(String(cefrLevel)) ? cefrLevel : CefrLevel.B1;
    const safeQuestions = (questions || []).slice(0, 60);
    if (safeQuestions.length === 0) {
      throw new Error('A quiz must include at least one question or slide.');
    }
    const payload: Record<string, unknown> = {
      title: String(title || '').trim().slice(0, 80) || 'Custom Quiz',
      topic: String(topic || '').trim().slice(0, 40) || 'English',
      cefrLevel: validCefr,
      questions: safeQuestions,
      updatedAt: serverTimestamp(),
    };
    if (language === 'EN' || language === 'AR') {
      payload.language = language;
    }
    if (typeof customPrompt === 'string' && customPrompt.trim()) {
      payload.customPrompt = customPrompt.trim().slice(0, 400);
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
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  }

  // --- Live Quiz Rooms (Max 60 questions, Host-Only leave notifications) ---

  async createQuizRoom({
    hostName,
    quizTitle,
    cefrLevel,
    questions,
  }: {
    hostName: string;
    quizTitle: string;
    cefrLevel: CefrLevel | string;
    questions: QuizQuestion[];
  }): Promise<string> {
    const uid = this.requireUid();
    const safeQuestions = Array.isArray(questions) ? questions.filter((q) => Boolean(q && typeof q === 'object')).slice(0, 60) : [];
    if (safeQuestions.length === 0) {
      throw new Error('Cannot host an empty quiz room. Add at least 1 question first.');
    }
    const rawLevel = String(cefrLevel || '').trim().toUpperCase();
    const safeLevel = ['A1', 'A2', 'B1', 'B2'].includes(rawLevel) ? rawLevel : 'B1';
    const safeHostName = String(hostName || 'Host').trim().slice(0, 50) || 'Host';
    const safeQuizTitle = String(quizTitle || 'Quiz Clash').trim().slice(0, 80) || 'Quiz Clash';

    let code = '';
    for (let i = 0; i < 5; i++) {
      const candidate = generatePin6();
      const snap = await getDoc(doc(db, 'quiz_rooms', candidate));
      if (!snap.exists()) {
        code = candidate;
        break;
      }
    }
    if (!code) throw new Error('Busy quiz room codes right now. Please tap Host again.');

    const path = `quiz_rooms/${code}`;
    try {
      await setDoc(doc(db, 'quiz_rooms', code), {
        hostUid: uid,
        hostName: safeHostName,
        quizTitle: safeQuizTitle,
        cefrLevel: safeLevel,
        status: RoomStatus.LOBBY,
        currentQuestionIndex: 0,
        questionStartedAtMs: 0,
        paused: false,
        pausedAtMs: 0,
        pausedRemainingSec: 0,
        questions: safeQuestions,
        leaderboard: [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return code;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
      return code;
    }
  }

  observeRoom(
    roomCode: string,
    onData: (room: QuizRoom | null) => void,
    onError?: (err: unknown) => void
  ): () => void {
    const clean = String(roomCode || '').trim().toUpperCase();
    const path = `quiz_rooms/${clean}`;
    return onSnapshot(
      doc(db, 'quiz_rooms', clean),
      (snap) => onData(snap.exists() ? ({ ...mapSnapshotDoc<QuizRoom & Record<string, unknown>>(snap), roomCode: clean }) : null),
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
    onData: (players: RoomPlayer[]) => void,
    onError?: (err: unknown) => void
  ): () => void {
    const clean = String(roomCode || '').trim().toUpperCase();
    const path = `quiz_rooms/${clean}/players`;
    const q = query(collection(db, 'quiz_rooms', clean, 'players'), where('roomCode', '==', clean));
    return onSnapshot(
      q,
      (snap: QuerySnapshot<DocumentData>) => {
        const list = snap.docs
          .map((d) => {
            const mapped = mapSnapshotDoc<RoomPlayer & Record<string, unknown>>(d);
            return { ...mapped, uid: mapped.playerUid || mapped.id };
          })
          .sort((a, b) => (b.score || 0) - (a.score || 0));
        onData(list);
      },
      (err) => {
        if (onError) onError(err);
        else handleFirestoreError(err, OperationType.LIST, path);
      }
    );
  }

  async joinRoom({
    roomCode,
    nickname,
    avatarColor,
    teamId = '',
    teamName = '',
  }: {
    roomCode: string;
    nickname: string;
    avatarColor: string;
    teamId?: string;
    teamName?: string;
  }): Promise<QuizRoom> {
    const uid = this.requireUid();
    const clean = String(roomCode || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(clean)) {
      throw new Error('Enter a valid 6-character Room PIN.');
    }
    const roomRef = doc(db, 'quiz_rooms', clean);
    const roomSnap = await getDoc(roomRef);
    if (!roomSnap.exists()) {
      throw new Error(`No active room found for PIN ${clean}.`);
    }
    const room = { ...mapSnapshotDoc<QuizRoom & Record<string, unknown>>(roomSnap), roomCode: clean };
    if (room.status === RoomStatus.PODIUM) {
      throw new Error('This quiz round has already finished.');
    }
    const playerRef = doc(db, 'quiz_rooms', clean, 'players', uid);
    const path = `quiz_rooms/${clean}/players/${uid}`;
    const cleanNick = String(nickname || 'Friend').trim().slice(0, 24) || 'Friend';
    const cleanColor = String(avatarColor || 'INDIGO').slice(0, 20);
    const cleanTeamId = String(teamId || '').trim().slice(0, 60);
    const cleanTeamName = String(teamName || '').trim().slice(0, 50);

    try {
      await runTransaction(db, async (tx) => {
        const existing = await tx.get(playerRef);
        if (!existing.exists()) {
          tx.set(playerRef, {
            playerUid: uid,
            roomCode: clean,
            hostUid: room.hostUid,
            nickname: cleanNick,
            avatarColor: cleanColor,
            teamId: cleanTeamId,
            teamName: cleanTeamName,
            score: 0,
            streak: 0,
            lastAnswerIndex: -1,
            lastAnsweredQuestion: -1,
            lastAnswerCorrect: false,
            lastPointsEarned: 0,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.update(playerRef, {
            nickname: cleanNick,
            avatarColor: cleanColor,
            teamId: cleanTeamId,
            teamName: cleanTeamName,
            updatedAt: serverTimestamp(),
          });
        }
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
    return room;
  }

  async setRoomPlayerTeam({
    roomCode,
    teamId,
    teamName,
  }: {
    roomCode: string;
    teamId: string;
    teamName: string;
  }): Promise<void> {
    const uid = this.requireUid();
    const clean = String(roomCode || '').trim().toUpperCase();
    const path = `quiz_rooms/${clean}/players/${uid}`;
    try {
      await updateDoc(doc(db, 'quiz_rooms', clean, 'players', uid), {
        teamId: String(teamId || '').trim().slice(0, 60),
        teamName: String(teamName || '').trim().slice(0, 50),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  }

  /**
   * Atomically updates a player's quiz score and streak in Firestore inside a transaction,
   * validating answer correctness and speed points directly against the master `quiz_rooms/{roomCode}` state.
   */
  async submitRoomAnswer({
    roomCode,
    questionIndex,
    selectedIndex,
    correct,
    pointsEarned,
    newScore,
    newStreak,
  }: {
    roomCode: string;
    questionIndex: number;
    selectedIndex: number;
    correct: boolean;
    pointsEarned: number;
    newScore: number;
    newStreak: number;
  }): Promise<{ score: number; streak: number; correct: boolean; pointsEarned: number }> {
    const uid = this.requireUid();
    const clean = String(roomCode || '').trim().toUpperCase();
    const path = `quiz_rooms/${clean}/players/${uid}`;
    const roomRef = doc(db, 'quiz_rooms', clean);
    const playerRef = doc(db, 'quiz_rooms', clean, 'players', uid);
    try {
      return await runTransaction(db, async (tx) => {
        const [roomSnap, snap] = await Promise.all([tx.get(roomRef), tx.get(playerRef)]);
        if (!snap.exists()) {
          throw new Error('Player entry not found in quiz room.');
        }
        const d = snap.data() || {};
        const roomData = roomSnap.exists() ? (roomSnap.data() as Record<string, unknown>) : null;
        if (roomData && roomData.paused === true) {
          throw new Error('Quiz is paused by the host.');
        }
        if (roomData && roomData.status === RoomStatus.PODIUM) {
          return {
            score: Math.max(0, Number(d.score || 0)),
            streak: Math.max(0, Number(d.streak || 0)),
            correct: Boolean(d.lastAnswerCorrect),
            pointsEarned: Math.max(0, Number(d.lastPointsEarned || 0)),
          };
        }

        const masterQuestions = Array.isArray(roomData?.questions)
          ? (roomData?.questions as QuizQuestion[])
          : [];
        const masterQuestion = masterQuestions[questionIndex] || null;
        const verified = calculateMasterQuestionAnswerOutcome({
          question: masterQuestion,
          questionStartedAtMs: Number(roomData?.questionStartedAtMs || 0),
          answeredAtMs: Date.now(),
          prevStreak: Number(d.streak || 0),
          selectedIndex,
          clientCorrect: correct,
          clientPointsEarned: pointsEarned,
        });

        const result = applyQuizAnswerScoreDelta(d, {
          questionIndex,
          selectedIndex,
          correct: verified.correct,
          pointsEarned: verified.pointsEarned,
        });
        if (result.alreadyAnswered) {
          return {
            score: result.score,
            streak: result.streak,
            correct: result.lastAnswerCorrect,
            pointsEarned: result.lastPointsEarned,
          };
        }

        tx.update(playerRef, {
          score: result.score,
          streak: result.streak,
          lastAnswerIndex: result.lastAnswerIndex,
          lastAnsweredQuestion: result.lastAnsweredQuestion,
          lastAnswerCorrect: result.lastAnswerCorrect,
          lastPointsEarned: result.lastPointsEarned,
          updatedAt: serverTimestamp(),
        });
        return {
          score: result.score,
          streak: result.streak,
          correct: result.lastAnswerCorrect,
          pointsEarned: result.lastPointsEarned,
        };
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
      return {
        score: Math.max(0, newScore),
        streak: Math.max(0, newStreak),
        correct: Boolean(correct),
        pointsEarned: Math.max(0, Math.round(pointsEarned || 0)),
      };
    }
  }

  /**
   * Synchronizes the authoritative player scores from `quiz_rooms/{roomCode}/players`
   * into the master `quiz_rooms/{roomCode}.leaderboard` document inside a Firestore transaction.
   * Only runs on the Host client (enforced by Firestore security rules).
   */
  async syncMasterRoomLeaderboardTransaction(roomCode: string): Promise<RoomPlayer[] | null> {
    const uid = this.requireUid();
    const clean = String(roomCode || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(clean)) return null;
    const path = `quiz_rooms/${clean}`;
    const roomRef = doc(db, 'quiz_rooms', clean);
    try {
      const playersSnap = await getDocs(
        query(collection(db, 'quiz_rooms', clean, 'players'), where('roomCode', '==', clean))
      );
      return await runTransaction(db, async (tx) => {
        const [roomSnap, ...playerSnaps] = await Promise.all([
          tx.get(roomRef),
          ...playersSnap.docs.map((d) => tx.get(d.ref)),
        ]);
        if (!roomSnap.exists()) return null;
        const roomData = roomSnap.data() || {};
        if (roomData.hostUid !== uid || roomData.status === RoomStatus.PODIUM) {
          return sanitizeMasterLeaderboardEntries(
            Array.isArray(roomData.leaderboard) ? (roomData.leaderboard as RoomPlayer[]) : []
          );
        }
        const freshPlayers = playerSnaps
          .filter((s) => s.exists())
          .map((s) => {
            const mapped = mapSnapshotDoc<RoomPlayer & Record<string, unknown>>(s);
            return { ...mapped, uid: mapped.playerUid || mapped.id };
          });
        const nextLeaderboard = sanitizeMasterLeaderboardEntries(freshPlayers);
        const existingLeaderboard = Array.isArray(roomData.leaderboard)
          ? (roomData.leaderboard as RoomPlayer[])
          : [];
        if (
          computeLeaderboardSignature(existingLeaderboard) !==
          computeLeaderboardSignature(nextLeaderboard)
        ) {
          tx.update(roomRef, {
            leaderboard: nextLeaderboard,
            updatedAt: serverTimestamp(),
          });
        }
        return nextLeaderboard;
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
      return null;
    }
  }

  /**
   * Host-only phase transition wrapped in a Firestore transaction that reads the latest
   * player scores and persists them into the master `quiz_rooms/{roomCode}.leaderboard`.
   */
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
  }): Promise<RoomPlayer[]> {
    const uid = this.requireUid();
    const clean = String(roomCode || '').trim().toUpperCase();
    const path = `quiz_rooms/${clean}`;
    const roomRef = doc(db, 'quiz_rooms', clean);
    try {
      const playersSnap = await getDocs(
        query(collection(db, 'quiz_rooms', clean, 'players'), where('roomCode', '==', clean))
      );
      return await runTransaction(db, async (tx) => {
        const [roomSnap, ...playerSnaps] = await Promise.all([
          tx.get(roomRef),
          ...playersSnap.docs.map((d) => tx.get(d.ref)),
        ]);
        if (!roomSnap.exists()) {
          return sanitizeMasterLeaderboardEntries(leaderboard || []);
        }
        const roomData = roomSnap.data() || {};
        if (roomData.hostUid !== uid || roomData.status === RoomStatus.PODIUM) {
          return sanitizeMasterLeaderboardEntries(
            Array.isArray(roomData.leaderboard) ? (roomData.leaderboard as RoomPlayer[]) : leaderboard || []
          );
        }
        const freshPlayers = playerSnaps
          .filter((s) => s.exists())
          .map((s) => {
            const mapped = mapSnapshotDoc<RoomPlayer & Record<string, unknown>>(s);
            return { ...mapped, uid: mapped.playerUid || mapped.id };
          });
        const masterLeaderboard = sanitizeMasterLeaderboardEntries(
          freshPlayers.length > 0 ? freshPlayers : leaderboard || []
        );
        tx.update(roomRef, {
          status: newStatus,
          currentQuestionIndex: questionIndex,
          questionStartedAtMs,
          paused: false,
          pausedAtMs: 0,
          pausedRemainingSec: 0,
          leaderboard: masterLeaderboard,
          updatedAt: serverTimestamp(),
        });
        return masterLeaderboard;
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
      return sanitizeMasterLeaderboardEntries(leaderboard || []);
    }
  }

  async setQuizRoomPausedTransaction(
    roomCode: string,
    paused?: boolean
  ): Promise<{ paused: boolean; pausedAtMs: number; pausedRemainingSec: number; questionStartedAtMs: number } | null> {
    const uid = this.requireUid();
    const clean = String(roomCode || '').trim().toUpperCase();
    const path = `quiz_rooms/${clean}`;
    const roomRef = doc(db, 'quiz_rooms', clean);
    try {
      return await runTransaction(db, async (tx) => {
        const snap = await tx.get(roomRef);
        if (!snap.exists()) return null;
        const roomData = snap.data() || {};
        if (roomData.hostUid !== uid || roomData.status !== RoomStatus.QUESTION) return null;
        const questions = Array.isArray(roomData.questions) ? (roomData.questions as QuizQuestion[]) : [];
        const qIdx = Number(roomData.currentQuestionIndex || 0);
        const limitSec = resolveQuestionLimitSec(questions[qIdx], DifficultyLevel.MEDIUM);
        const nowMs = Date.now();
        const currentlyPaused = Boolean(roomData.paused);
        const nextPaused = typeof paused === 'boolean' ? paused : !currentlyPaused;
        const startedAtMs = Number(roomData.questionStartedAtMs || nowMs);

        if (nextPaused) {
          const snapFields = computePausedQuizRoomFields({
            questionStartedAtMs: startedAtMs,
            limitSec,
            nowMs,
          });
          tx.update(roomRef, {
            paused: snapFields.paused,
            pausedAtMs: snapFields.pausedAtMs,
            pausedRemainingSec: snapFields.pausedRemainingSec,
            updatedAt: serverTimestamp(),
          });
          return {
            paused: true,
            pausedAtMs: snapFields.pausedAtMs,
            pausedRemainingSec: snapFields.pausedRemainingSec,
            questionStartedAtMs: startedAtMs,
          };
        }

        const resumedStart = computeResumedQuestionStartedAtMs({
          questionStartedAtMs: startedAtMs,
          pausedAtMs: Number(roomData.pausedAtMs || 0),
          pausedRemainingSec:
            typeof roomData.pausedRemainingSec === 'number' ? roomData.pausedRemainingSec : undefined,
          limitSec,
          nowMs,
        });
        tx.update(roomRef, {
          paused: false,
          pausedAtMs: 0,
          pausedRemainingSec: 0,
          questionStartedAtMs: resumedStart,
          updatedAt: serverTimestamp(),
        });
        return {
          paused: false,
          pausedAtMs: 0,
          pausedRemainingSec: 0,
          questionStartedAtMs: resumedStart,
        };
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
      return null;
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
    return onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => mapSnapshotDoc<RoomChatMessage & Record<string, unknown>>(d))
          .sort((a, b) => (a.createdAtMs || 0) - (b.createdAtMs || 0));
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
  }: {
    roomCode: string;
    senderName: string;
    avatarColor: string;
    hostSender: boolean;
    messageType: 'TEXT' | 'REACTION';
    text: string;
  }): Promise<void> {
    const uid = this.requireUid();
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
        hostSender: Boolean(hostSender),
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
  async leaveRoomPlayer({ roomCode }: { roomCode: string }): Promise<void> {
    const uid = this.requireUid();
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

  async ensureDefaultClubLounge(displayName = 'Club Lounge'): Promise<void> {
    const uid = this.requireUid();
    const hubRef = doc(db, 'teams', DEFAULT_CLUB_LOUNGE_ID);
    const path = `teams/${DEFAULT_CLUB_LOUNGE_ID}`;
    let snap: DocumentSnapshot<DocumentData>;
    try {
      snap = await getDoc(hubRef);
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, path);
    }
    if (snap.exists()) return;

    try {
      await setDoc(hubRef, {
        visibility: 'CLUB',
        name: 'Club Lounge — All Players',
        cefrLevel: CefrLevel.B1,
        motto: 'Party rooms, word challenges, stickers & hangout chat!',
        accentColor: 'INDIGO',
        leaderUid: uid,
        leaderName: String(displayName || 'Club Host').trim().slice(0, 50) || 'Club Host',
        channelKind: 'CLUB',
        memberCount: 1,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      // If another player created the lounge concurrently between getDoc and setDoc,
      // treat it as resolved cleanly instead of raising a write permission error.
      try {
        const retrySnap = await getDoc(hubRef);
        if (retrySnap.exists()) return;
      } catch {
        // Fall through to structured error handler below
      }
      handleFirestoreError(err, OperationType.CREATE, path);
    }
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
      await setDoc(doc(db, 'teams', docRef.id, 'members', sanitizeId(uid)), {
        teamId: docRef.id,
        displayName: String(creatorName || 'Team Lead').trim().slice(0, 40) || 'Team Lead',
        avatarColor: color,
        role: 'CAPTAIN',
        memberUid: uid,
        addedByUid: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'users', uid), {
        teamId: docRef.id,
        teamName: cleanName,
        updatedAt: serverTimestamp(),
      });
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
    const q = query(collection(db, 'arcade_rooms'), where('visibility', '==', 'CLUB'), limit(20));
    return onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => mapSnapshotDoc<HostArcadeRoom & Record<string, unknown>>(d))
          .filter((r) => r.status !== 'FINISHED');
        onData(list);
      },
      (err) => {
        if (onError) onError(err);
        else handleFirestoreError(err, OperationType.LIST, 'arcade_rooms');
      }
    );
  }

  async createCloudArcadeRoom({
    hostName,
    gameMode,
    gameTitle,
    teamCount = 2,
    targetTasks = 8,
  }: {
    hostName: string;
    gameMode: string;
    gameTitle: string;
    teamCount?: number;
    targetTasks?: number;
  }): Promise<HostArcadeRoom> {
    const uid = this.requireUid();
    let code = '';
    for (let i = 0; i < 5; i++) {
      const candidate = generatePin6();
      const snap = await getDoc(doc(db, 'arcade_rooms', candidate));
      if (!snap.exists()) {
        code = candidate;
        break;
      }
    }
    if (!code) throw new Error('Busy room codes right now. Please tap Host again.');

    const clampedCount = Math.max(2, Math.min(4, teamCount));
    const safeTarget = Math.max(1, Math.min(50, Math.round(targetTasks || 8)));
    const teams: HostArcadeTeamDef[] = DEFAULT_BATTLE_TEAMS.slice(0, clampedCount).map((t) => ({
      id: t.id,
      name: t.name,
      accentColor: t.accentColor,
      motto: t.motto,
    }));
    const cleanHostName = String(hostName || 'Host').trim().slice(0, 50) || 'Host';
    const hostNick = cleanHostName.slice(0, 24) || 'Host';
    const firstTeamId = teams[0]?.id || 'team_alpha';

    const teamMetrics: HostArcadeRoom['teamMetrics'] = {};
    for (const t of teams) {
      const isHostTeam = t.id === firstTeamId;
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
        memberNames: isHostTeam ? [hostNick] : [],
        lastEvent: isHostTeam ? '1 ready (Host)' : 'Waiting for players',
      };
    }

    const payload = {
      visibility: 'CLUB',
      roomCode: code,
      hostUid: uid,
      hostName: cleanHostName,
      gameMode: String(gameMode || 'ROBLOX_OBBY').slice(0, 40),
      gameTitle: String(gameTitle || 'Arcade Room').trim().slice(0, 80) || 'Arcade Room',
      status: 'LOBBY' as const,
      paused: false,
      pausedAtMs: 0,
      teamCount: clampedCount,
      targetTasks: safeTarget,
      teams,
      teamMetrics,
      players: {
        [uid]: {
          playerUid: uid,
          nickname: hostNick,
          avatarColor: 'INDIGO',
          teamId: firstTeamId,
          points: 0,
          completedTasks: 0,
          correctTasks: 0,
          attemptedTasks: 0,
        },
      },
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
    onError?: (err: unknown) => void
  ): () => void {
    const clean = String(roomCode || '').trim().toUpperCase();
    return onSnapshot(
      doc(db, 'arcade_rooms', clean),
      (snap) => {
        if (!snap.exists()) {
          onData(null);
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
    return onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => mapSnapshotDoc<RoomChatMessage & Record<string, unknown>>(d))
          .sort((a, b) => (a.createdAtMs || 0) - (b.createdAtMs || 0));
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

  async joinCloudArcadeRoom({
    roomCode,
    nickname,
    avatarColor = 'INDIGO',
    preferredTeamId = '',
  }: {
    roomCode: string;
    nickname: string;
    avatarColor?: string;
    preferredTeamId?: string;
  }): Promise<HostArcadeRoom> {
    const uid = this.requireUid();
    const clean = String(roomCode || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(clean)) throw new Error('Enter a valid 6-character Room PIN.');
    const path = `arcade_rooms/${clean}`;
    const ref = doc(db, 'arcade_rooms', clean);
    try {
      return await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) throw new Error(`No Cloud Arcade room found for PIN ${clean}.`);
        const room = mapSnapshotDoc<HostArcadeRoom & Record<string, unknown>>(snap);
        const merged = applyArcadePlayerJoinOrTeamSwitch(room, {
          playerUid: uid,
          nickname,
          avatarColor,
          preferredTeamId,
        });
        if (room.status !== 'FINISHED') {
          tx.update(ref, {
            players: merged.players,
            teamMetrics: merged.teamMetrics,
            updatedAt: serverTimestamp(),
          });
        }
        return {
          ...room,
          roomCode: clean,
          players: merged.players,
          teamMetrics: merged.teamMetrics,
          updatedAtMs: Date.now(),
        };
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
      throw err;
    }
  }

  async switchCloudArcadeTeamTransaction({
    roomCode,
    targetPlayerUid,
    nickname,
    avatarColor = 'INDIGO',
    teamId,
  }: {
    roomCode: string;
    targetPlayerUid?: string;
    nickname: string;
    avatarColor?: string;
    teamId: string;
  }): Promise<Pick<HostArcadeRoom, 'players' | 'teamMetrics'> | null> {
    const uid = this.requireUid();
    const pid = targetPlayerUid || uid;
    const clean = String(roomCode || '').trim().toUpperCase();
    const path = `arcade_rooms/${clean}`;
    const ref = doc(db, 'arcade_rooms', clean);
    try {
      return await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) return null;
        const room = mapSnapshotDoc<HostArcadeRoom & Record<string, unknown>>(snap);
        if (room.status === 'FINISHED' || !room.teams.some((t) => t.id === teamId)) {
          return { players: room.players, teamMetrics: room.teamMetrics };
        }
        const merged = applyArcadePlayerJoinOrTeamSwitch(room, {
          playerUid: pid,
          nickname: room.players?.[pid]?.nickname || nickname,
          avatarColor: room.players?.[pid]?.avatarColor || avatarColor,
          preferredTeamId: teamId,
        });
        tx.update(ref, {
          players: merged.players,
          teamMetrics: merged.teamMetrics,
          updatedAt: serverTimestamp(),
        });
        return { players: merged.players, teamMetrics: merged.teamMetrics };
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
      return null;
    }
  }

  async startCloudArcadeRoomTransaction({
    roomCode,
    gameMode,
    gameTitle,
    targetTasks,
    teamCount,
  }: {
    roomCode: string;
    gameMode?: string;
    gameTitle?: string;
    targetTasks?: number;
    teamCount?: number;
  }): Promise<HostArcadeRoom | null> {
    this.requireUid();
    const clean = String(roomCode || '').trim().toUpperCase();
    const path = `arcade_rooms/${clean}`;
    const ref = doc(db, 'arcade_rooms', clean);
    try {
      return await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) return null;
        const room = mapSnapshotDoc<HostArcadeRoom & Record<string, unknown>>(snap);
        if (room.status === 'FINISHED') return room;

        const clampedCount = Math.max(2, Math.min(4, teamCount ?? room.teamCount ?? 2));
        const safeTarget = Math.max(1, Math.min(50, Math.round(targetTasks ?? room.targetTasks ?? 8)));
        const teams: HostArcadeTeamDef[] = DEFAULT_BATTLE_TEAMS.slice(0, clampedCount).map((t) => ({
          id: t.id,
          name: t.name,
          accentColor: t.accentColor,
          motto: t.motto,
        }));
        const players = { ...(room.players || {}) };
        Object.keys(players).forEach((key, idx) => {
          const p = players[key];
          if (!teams.some((t) => t.id === p.teamId)) {
            players[key] = { ...p, teamId: teams[idx % teams.length].id };
          }
        });
        const nextMetrics = rebuildArcadeTeamMetrics({
          hostUid: room.hostUid,
          teams,
          players,
          targetTasks: safeTarget,
          teamMetrics: room.teamMetrics,
        });
        const nextGameMode = String(gameMode || room.gameMode).slice(0, 40);
        const nextGameTitle = String(gameTitle || room.gameTitle).trim().slice(0, 80) || room.gameTitle;

        tx.update(ref, {
          status: 'PLAYING',
          paused: false,
          pausedAtMs: 0,
          gameMode: nextGameMode,
          gameTitle: nextGameTitle,
          teamCount: clampedCount,
          targetTasks: safeTarget,
          teams,
          players,
          teamMetrics: nextMetrics,
          updatedAt: serverTimestamp(),
        });

        return {
          ...room,
          roomCode: clean,
          status: 'PLAYING',
          paused: false,
          pausedAtMs: 0,
          gameMode: nextGameMode,
          gameTitle: nextGameTitle,
          teamCount: clampedCount,
          targetTasks: safeTarget,
          teams,
          players,
          teamMetrics: nextMetrics,
          updatedAtMs: Date.now(),
        };
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
      return null;
    }
  }

  async setCloudArcadeRoomPausedTransaction(
    roomCode: string,
    paused?: boolean
  ): Promise<{ paused: boolean; pausedAtMs: number } | null> {
    const uid = this.requireUid();
    const clean = String(roomCode || '').trim().toUpperCase();
    const path = `arcade_rooms/${clean}`;
    const ref = doc(db, 'arcade_rooms', clean);
    try {
      return await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) return null;
        const room = mapSnapshotDoc<HostArcadeRoom & Record<string, unknown>>(snap);
        if (room.hostUid !== uid || room.status === 'FINISHED') return null;
        const nextPaused = typeof paused === 'boolean' ? paused : !room.paused;
        const pausedAtMs = nextPaused ? Date.now() : 0;
        tx.update(ref, {
          paused: nextPaused,
          pausedAtMs,
          updatedAt: serverTimestamp(),
        });
        return { paused: nextPaused, pausedAtMs };
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
      return null;
    }
  }

  /**
   * Atomically increments an arcade player's points and task accuracy in Firestore inside a transaction,
   * then rebuilds live team metrics from the latest server snapshot so concurrent teammates never overwrite scores.
   */
  async recordCloudArcadeTaskTransaction({
    roomCode,
    nickname,
    avatarColor = 'INDIGO',
    teamIdFallback,
    correct,
    pointsDelta,
    streak,
    eventLabel,
  }: {
    roomCode: string;
    nickname: string;
    avatarColor?: string;
    teamIdFallback?: string;
    correct: boolean;
    pointsDelta: number;
    streak?: number;
    eventLabel?: string;
  }): Promise<Pick<HostArcadeRoom, 'players' | 'teamMetrics'> | null> {
    const uid = this.requireUid();
    const clean = String(roomCode || '').trim().toUpperCase();
    const path = `arcade_rooms/${clean}`;
    const ref = doc(db, 'arcade_rooms', clean);
    try {
      return await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) return null;
        const room = mapSnapshotDoc<HostArcadeRoom & Record<string, unknown>>(snap);
        if (room.paused || room.status === 'FINISHED') {
          return { players: room.players, teamMetrics: room.teamMetrics };
        }
        const merged = applyArcadeTaskScoreUpdate(room, {
          playerUid: uid,
          nickname,
          avatarColor,
          teamIdFallback,
          correct,
          pointsDelta,
          streak,
          eventLabel,
        });
        tx.update(ref, {
          players: merged.players,
          teamMetrics: merged.teamMetrics,
          updatedAt: serverTimestamp(),
        });
        return { players: merged.players, teamMetrics: merged.teamMetrics };
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
      return null;
    }
  }

  async leaveCloudArcadePlayerTransaction(roomCode: string): Promise<void> {
    const uid = this.requireUid();
    const clean = String(roomCode || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(clean)) return;
    const path = `arcade_rooms/${clean}`;
    const ref = doc(db, 'arcade_rooms', clean);
    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) return;
        const room = mapSnapshotDoc<HostArcadeRoom & Record<string, unknown>>(snap);
        if (room.status === 'FINISHED') return;
        const merged = applyArcadePlayerLeave(room, uid);
        tx.update(ref, {
          players: merged.players,
          teamMetrics: merged.teamMetrics,
          updatedAt: serverTimestamp(),
        });
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  }

  async sendCloudArcadeMessage({
    roomCode,
    senderName,
    avatarColor,
    hostSender,
    messageType,
    text,
  }: {
    roomCode: string;
    senderName: string;
    avatarColor: string;
    hostSender: boolean;
    messageType: 'TEXT' | 'REACTION';
    text: string;
  }): Promise<void> {
    const uid = this.requireUid();
    const clean = String(roomCode || '').trim().toUpperCase();
    const cleanText = String(text || '').trim().slice(0, 240);
    if (!cleanText) return;
    try {
      await addDoc(collection(db, 'arcade_rooms', clean, 'messages'), {
        roomCode: clean,
        senderUid: uid,
        senderName: String(senderName || 'Player').trim().slice(0, 50) || 'Player',
        avatarColor: String(avatarColor || 'INDIGO').slice(0, 20),
        hostSender: Boolean(hostSender),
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

  async createCloudSpeakingRoom({
    hostName,
    avatarColor,
    challengeId,
    cefrFilter = 'ALL',
    categoryFilter = 'ALL',
    totalRounds = 2,
    turnDurationSec = 45,
  }: {
    hostName: string;
    avatarColor: string;
    challengeId: string;
    cefrFilter?: string;
    categoryFilter?: string;
    totalRounds?: number;
    turnDurationSec?: number;
  }): Promise<LocalSpeakingRoom> {
    const uid = this.requireUid();
    let code = '';
    for (let i = 0; i < 5; i++) {
      const candidate = generatePin6();
      const snap = await getDoc(doc(db, 'speaking_rooms', candidate));
      if (!snap.exists()) {
        code = candidate;
        break;
      }
    }
    if (!code) throw new Error('Busy room codes right now. Please tap Host again.');

    const payload = {
      visibility: 'CLUB',
      roomCode: code,
      hostUid: uid,
      hostName: String(hostName || 'Host').trim().slice(0, 50) || 'Host',
      status: 'ACTIVE' as const,
      paused: false,
      pausedAtMs: 0,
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

  async joinCloudSpeakingRoom({
    roomCode,
    nickname,
    avatarColor = 'CORAL',
  }: {
    roomCode: string;
    nickname: string;
    avatarColor?: string;
  }): Promise<LocalSpeakingRoom> {
    const uid = this.requireUid();
    const clean = String(roomCode || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(clean)) throw new Error('Enter a valid 6-character Room PIN.');
    const path = `speaking_rooms/${clean}`;
    const ref = doc(db, 'speaking_rooms', clean);
    try {
      return await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) throw new Error(`No Speaking Competition room found for PIN ${clean}.`);
        const room = mapSnapshotDoc<LocalSpeakingRoom & Record<string, unknown>>(snap);
        const players = applySpeakingPlayerJoin(room, {
          playerUid: uid,
          nickname,
          avatarColor,
        });
        if (room.status !== 'FINISHED') {
          tx.update(ref, { players, updatedAt: serverTimestamp() });
        }
        return { ...room, roomCode: clean, players, updatedAtMs: Date.now() };
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
      throw err;
    }
  }

  /**
   * Atomically appends a speaking competition turn and increments the speaker's totalScore
   * inside a Firestore transaction so simultaneous speaker submissions cannot overwrite each other.
   */
  async recordCloudSpeakingTurnTransaction({
    roomCode,
    nickname,
    avatarColor = 'INDIGO',
    turn,
  }: {
    roomCode: string;
    nickname: string;
    avatarColor?: string;
    turn: LocalSpeakingTurn;
  }): Promise<Pick<LocalSpeakingRoom, 'players' | 'turns'> | null> {
    const uid = this.requireUid();
    const clean = String(roomCode || '').trim().toUpperCase();
    const path = `speaking_rooms/${clean}`;
    const ref = doc(db, 'speaking_rooms', clean);
    try {
      return await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) return null;
        const room = mapSnapshotDoc<LocalSpeakingRoom & Record<string, unknown>>(snap);
        if (room.paused || room.status === 'FINISHED') {
          return { players: room.players, turns: room.turns };
        }
        const merged = applySpeakingTurnScoreUpdate(room, {
          playerUid: uid,
          nickname,
          avatarColor,
          turn,
        });
        if (!merged.alreadyRecorded) {
          tx.update(ref, {
            players: merged.players,
            turns: merged.turns,
            updatedAt: serverTimestamp(),
          });
        }
        return { players: merged.players, turns: merged.turns };
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
      return null;
    }
  }

  async leaveCloudSpeakingPlayerTransaction(roomCode: string): Promise<void> {
    const uid = this.requireUid();
    const clean = String(roomCode || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(clean)) return;
    const path = `speaking_rooms/${clean}`;
    const ref = doc(db, 'speaking_rooms', clean);
    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) return;
        const room = mapSnapshotDoc<LocalSpeakingRoom & Record<string, unknown>>(snap);
        if (room.status === 'FINISHED') return;
        const nextPlayers = { ...(room.players || {}) };
        delete nextPlayers[uid];
        tx.update(ref, { players: nextPlayers, updatedAt: serverTimestamp() });
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  }

  subscribeCloudSpeakingRoom(
    roomCode: string,
    onData: (room: LocalSpeakingRoom | null) => void,
    onError?: (err: unknown) => void
  ): () => void {
    const clean = String(roomCode || '').trim().toUpperCase();
    return onSnapshot(
      doc(db, 'speaking_rooms', clean),
      (snap) => {
        if (!snap.exists()) {
          onData(null);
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
}

export const firebaseClient = new FirebaseClient();
