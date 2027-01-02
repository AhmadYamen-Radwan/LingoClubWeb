import {
  Timestamp,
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
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import type { QuizQuestion } from '../types';
import type {
  AfterClassRecapDraft,
  ClassroomPlaylistItem,
  TutorChamber,
  TutorContentStatus,
  TutorEnrollment,
  TutorEnrollmentStatus,
  TutorGameKind,
  TutorGamePack,
  TutorGamePair,
  TutorGameScore,
  TutorHomeworkItem,
  TutorJoinCodePreview,
  TutorLanguageMode,
  TutorLesson,
  TutorLiveSession,
  TutorMemberRole,
  TutorMembershipPointer,
  TutorPlaylistPreset,
  TutorQuiz,
  TutorQuizSubmission,
  TutorRoleplay,
  TutorRoleplayAssignmentEntry,
  TutorRoleplayLine,
  TutorRoleplayRole,
  TutorStarterPackDraft,
  TutorStudentRecord,
  TutorStudentRecordStatus,
  TutorVocabItem,
} from '../types/tutor';
import {
  sanitizeAfterClassSummary,
  sanitizeHomeworkItems,
  validateAiRecapResponse,
} from '../utils/afterClassHelpers';
import {
  clampGameTimeLimit,
  isValidTutorGameKind,
  sanitizeGamePairs,
} from '../utils/chamberGames';
import {
  computeAttendanceUpdateTargets,
  generateJoinCode,
  isValidJoinCode,
  normalizeJoinCode,
  sanitizeLessonResourceUrl,
  sanitizeRoleplayAssignments,
  sanitizeStarterPack,
  sanitizeTutorRoleplayDraft,
  validateChamberInput,
} from '../utils/tutorChamber';
import {
  decodeQuizAnswerFromStorage,
  encodeQuizAnswerForStorage,
  sanitizePlaylistItems,
  sanitizePlaylistPresetItems,
} from '../utils/classroomPlaylist';

function tsToMs(value: unknown): number {
  if (value instanceof Timestamp) return value.toMillis();
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  return 0;
}

function makeDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
}

function safeCefr(raw?: string): 'A1' | 'A2' | 'B1' | 'B2' {
  const upper = String(raw || 'B1').toUpperCase();
  if (upper === 'A1' || upper === 'A2' || upper === 'B1' || upper === 'B2') return upper;
  return 'B1';
}

function mapChamber(id: string, d: Record<string, any>): TutorChamber {
  return {
    id,
    ownerUid: String(d.ownerUid || ''),
    ownerName: String(d.ownerName || 'Tutor'),
    title: String(d.title || 'Untitled Chamber'),
    description: String(d.description || ''),
    cefrLevel: String(d.cefrLevel || 'B1'),
    languageMode: (d.languageMode === 'AR' || d.languageMode === 'BILINGUAL' ? d.languageMode : 'EN') as TutorLanguageMode,
    scheduleNote: String(d.scheduleNote || ''),
    joinCode: String(d.joinCode || ''),
    activeSessionId: String(d.activeSessionId || ''),
    activeSessionTitle: String(d.activeSessionTitle || ''),
    studentWriteDefault: Boolean(d.studentWriteDefault),
    memberCount: Number(d.memberCount) || 1,
    createdAtMs: tsToMs(d.createdAt),
    updatedAtMs: tsToMs(d.updatedAt),
  };
}

function mapMembership(d: Record<string, any>): TutorMembershipPointer {
  return {
    chamberId: String(d.chamberId || ''),
    title: String(d.title || 'Chamber'),
    tutorName: String(d.tutorName || 'Tutor'),
    cefrLevel: String(d.cefrLevel || 'B1'),
    languageMode: (d.languageMode === 'AR' || d.languageMode === 'BILINGUAL' ? d.languageMode : 'EN') as TutorLanguageMode,
    joinCode: String(d.joinCode || ''),
    role: (d.role === 'TUTOR' || d.role === 'CO_HOST' ? d.role : 'STUDENT') as TutorMemberRole,
    status: (['PENDING', 'APPROVED', 'DECLINED', 'REMOVED'].includes(d.status) ? d.status : 'PENDING') as TutorEnrollmentStatus,
    createdAtMs: tsToMs(d.createdAt),
    updatedAtMs: tsToMs(d.updatedAt),
  };
}

function mapEnrollment(d: Record<string, any>): TutorEnrollment {
  return {
    chamberId: String(d.chamberId || ''),
    memberUid: String(d.memberUid || ''),
    displayName: String(d.displayName || 'Learner'),
    role: (d.role === 'TUTOR' || d.role === 'CO_HOST' ? d.role : 'STUDENT') as TutorMemberRole,
    status: (['PENDING', 'APPROVED', 'DECLINED', 'REMOVED'].includes(d.status) ? d.status : 'PENDING') as TutorEnrollmentStatus,
    note: String(d.note || ''),
    completedLessonIds: Array.isArray(d.completedLessonIds) ? d.completedLessonIds.map(String) : [],
    joinedAtMs: Number(d.joinedAtMs) || 0,
    createdAtMs: tsToMs(d.createdAt),
    updatedAtMs: tsToMs(d.updatedAt),
  };
}

function mapLesson(id: string, d: Record<string, any>): TutorLesson {
  return {
    id,
    chamberId: String(d.chamberId || ''),
    authorUid: String(d.authorUid || ''),
    title: String(d.title || 'Lesson'),
    summary: String(d.summary || ''),
    bodyEn: String(d.bodyEn || ''),
    bodyAr: String(d.bodyAr || ''),
    vocab: Array.isArray(d.vocab) ? (d.vocab as TutorVocabItem[]) : [],
    resourceUrl: String(d.resourceUrl || ''),
    boardSnapshotJson: String(d.boardSnapshotJson || ''),
    status: d.status === 'PUBLISHED' ? 'PUBLISHED' : 'DRAFT',
    orderIndex: Number(d.orderIndex) || 0,
    createdAtMs: tsToMs(d.createdAt),
    updatedAtMs: tsToMs(d.updatedAt),
  };
}

function mapQuiz(id: string, d: Record<string, any>): TutorQuiz {
  return {
    id,
    chamberId: String(d.chamberId || ''),
    authorUid: String(d.authorUid || ''),
    title: String(d.title || 'Quiz'),
    topic: String(d.topic || ''),
    cefrLevel: String(d.cefrLevel || 'B1'),
    language: d.language === 'AR' ? 'AR' : 'EN',
    dueDateKey: String(d.dueDateKey || ''),
    maxAttempts: Math.max(1, Math.min(20, Number(d.maxAttempts) || 3)),
    linkedLessonId: String(d.linkedLessonId || ''),
    status: d.status === 'PUBLISHED' ? 'PUBLISHED' : 'DRAFT',
    shareStudentAnswers: Boolean(d.shareStudentAnswers),
    questions: Array.isArray(d.questions) ? (d.questions as QuizQuestion[]) : [],
    createdAtMs: tsToMs(d.createdAt),
    updatedAtMs: tsToMs(d.updatedAt),
  };
}

function mapSubmission(id: string, d: Record<string, any>): TutorQuizSubmission {
  return {
    id,
    chamberId: String(d.chamberId || ''),
    quizId: String(d.quizId || ''),
    quizTitle: String(d.quizTitle || 'Quiz'),
    studentUid: String(d.studentUid || ''),
    studentName: String(d.studentName || 'Student'),
    attemptNumber: Number(d.attemptNumber) || 1,
    score: Number(d.score) || 0,
    correctCount: Number(d.correctCount) || 0,
    totalQuestions: Number(d.totalQuestions) || 1,
    accuracyPct: Number(d.accuracyPct) || 0,
    answers: Array.isArray(d.answers) ? d.answers.map(decodeQuizAnswerFromStorage) : [],
    submittedAtMs: Number(d.submittedAtMs) || 0,
    createdAtMs: tsToMs(d.createdAt),
  };
}

function mapLiveSession(id: string, d: Record<string, any>): TutorLiveSession {
  return {
    id,
    chamberId: String(d.chamberId || ''),
    hostUid: String(d.hostUid || ''),
    hostName: String(d.hostName || 'Tutor'),
    title: String(d.title || 'Live Session'),
    status: d.status === 'ENDED' ? 'ENDED' : 'ACTIVE',
    sharedNotes: String(d.sharedNotes || ''),
    boardSnapshotJson: String(d.boardSnapshotJson || ''),
    boardVisible: Boolean(d.boardVisible),
    playlistItems: sanitizePlaylistItems(d.playlistItems),
    spotlightItemId: String(d.spotlightItemId || ''),
    studentCanWrite: Boolean(d.studentCanWrite),
    openMic: Boolean(d.openMic),
    activeQuizId: String(d.activeQuizId || ''),
    attendeeNames: Array.isArray(d.attendeeNames) ? d.attendeeNames.map(String) : [],
    startedAtMs: Number(d.startedAtMs) || 0,
    endedAtMs: Number(d.endedAtMs) || 0,
    afterClassSummary: sanitizeAfterClassSummary(d.afterClassSummary),
    homeworkItems: sanitizeHomeworkItems(d.homeworkItems),
    createdAtMs: tsToMs(d.createdAt),
  };
}

export async function getCurrentIdToken(forceRefresh = false): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in with Google first.');
  return user.getIdToken(forceRefresh);
}

async function parseJsonSafe<T>(res: Response): Promise<T | null> {
  try {
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export function subscribeMyMemberships(
  uid: string,
  onData: (items: TutorMembershipPointer[]) => void,
  onError?: (err: unknown) => void,
): () => void {
  const colRef = collection(db, 'users', uid, 'tutor_memberships');
  return onSnapshot(
    query(colRef, limit(50)),
    (snap) => {
      const list = snap.docs
        .map((d) => mapMembership(d.data()))
        .sort((a, b) => (b.updatedAtMs || b.createdAtMs || 0) - (a.updatedAtMs || a.createdAtMs || 0));
      onData(list);
    },
    (err) => {
      onError?.(err);
    },
  );
}

export function subscribeChamber(
  chamberId: string,
  onData: (chamber: TutorChamber | null) => void,
  onError?: (err: unknown) => void,
): () => void {
  return onSnapshot(
    doc(db, 'tutor_chambers', chamberId),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(mapChamber(snap.id, snap.data()));
    },
    (err) => {
      onError?.(err);
    },
  );
}

export async function lookupJoinCode(rawCode: string): Promise<TutorJoinCodePreview | null> {
  const code = normalizeJoinCode(rawCode);
  if (!isValidJoinCode(code)) return null;
  const path = `tutor_join_codes/${code}`;
  try {
    const snap = await getDoc(doc(db, 'tutor_join_codes', code));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      joinCode: String(d.joinCode || code),
      chamberId: String(d.chamberId || ''),
      ownerUid: String(d.ownerUid || ''),
      title: String(d.title || 'Chamber'),
      cefrLevel: String(d.cefrLevel || 'B1'),
      languageMode: (d.languageMode === 'AR' || d.languageMode === 'BILINGUAL' ? d.languageMode : 'EN') as TutorLanguageMode,
      tutorName: String(d.tutorName || 'Tutor'),
      createdAtMs: tsToMs(d.createdAt),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function createTutorChamber(params: {
  uid: string;
  ownerName: string;
  title: string;
  description: string;
  cefrLevel: string;
  languageMode: TutorLanguageMode;
  scheduleNote: string;
  studentWriteDefault: boolean;
}): Promise<TutorChamber> {
  const checked = validateChamberInput(params);
  if (!checked.ok) throw new Error(checked.error);

  const chamberId = makeDocId('ch');
  const ownerName = String(params.ownerName || 'Tutor').trim().slice(0, 50) || 'Tutor';
  const cefrLevel = safeCefr(params.cefrLevel);

  let joinCode = '';
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const candidate = generateJoinCode();
    const existing = await getDoc(doc(db, 'tutor_join_codes', candidate)).catch(() => null);
    if (!existing || !existing.exists()) {
      joinCode = candidate;
      break;
    }
  }
  if (!joinCode) throw new Error('Could not generate a unique join code. Please try again.');

  try {
    const batch = writeBatch(db);
    const chamberRef = doc(db, 'tutor_chambers', chamberId);
    const codeRef = doc(db, 'tutor_join_codes', joinCode);
    const ownerEnrollRef = doc(db, 'tutor_chambers', chamberId, 'enrollments', params.uid);
    const pointerRef = doc(db, 'users', params.uid, 'tutor_memberships', chamberId);

    batch.set(chamberRef, {
      ownerUid: params.uid,
      ownerName,
      title: checked.title,
      description: checked.description,
      cefrLevel,
      languageMode: params.languageMode,
      scheduleNote: checked.scheduleNote,
      joinCode,
      activeSessionId: '',
      activeSessionTitle: '',
      studentWriteDefault: Boolean(params.studentWriteDefault),
      memberCount: 1,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(codeRef, {
      joinCode,
      chamberId,
      ownerUid: params.uid,
      title: checked.title,
      cefrLevel,
      languageMode: params.languageMode,
      tutorName: ownerName,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(ownerEnrollRef, {
      chamberId,
      memberUid: params.uid,
      displayName: ownerName,
      role: 'TUTOR',
      status: 'APPROVED',
      note: '',
      completedLessonIds: [],
      joinedAtMs: Date.now(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(pointerRef, {
      chamberId,
      title: checked.title,
      tutorName: ownerName,
      cefrLevel,
      languageMode: params.languageMode,
      joinCode,
      role: 'TUTOR',
      status: 'APPROVED',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();

    return {
      id: chamberId,
      ownerUid: params.uid,
      ownerName,
      title: checked.title,
      description: checked.description,
      cefrLevel,
      languageMode: params.languageMode,
      scheduleNote: checked.scheduleNote,
      joinCode,
      activeSessionId: '',
      activeSessionTitle: '',
      studentWriteDefault: Boolean(params.studentWriteDefault),
      memberCount: 1,
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `tutor_chambers/${chamberId}`);
  }
}

export async function requestToJoinChamber(params: {
  uid: string;
  displayName: string;
  preview: TutorJoinCodePreview;
  note?: string;
}): Promise<void> {
  const { uid, preview } = params;
  const displayName = String(params.displayName || 'Learner').trim().slice(0, 50) || 'Learner';
  const note = String(params.note || '').trim().slice(0, 200);
  const chamberId = preview.chamberId;
  const cleanTitle = String(preview.title || 'Chamber').trim().slice(0, 80);
  const safeTitle = cleanTitle.length >= 2 ? cleanTitle : 'Chamber';
  const cleanTutorName = String(preview.tutorName || 'Tutor').trim().slice(0, 50) || 'Tutor';
  const safeCefrLevel = safeCefr(preview.cefrLevel);
  const safeLanguageMode: TutorLanguageMode =
    preview.languageMode === 'AR' || preview.languageMode === 'BILINGUAL' ? preview.languageMode : 'EN';
  const safeJoinCode = normalizeJoinCode(preview.joinCode);

  const enrollRef = doc(db, 'tutor_chambers', chamberId, 'enrollments', uid);
  const pointerRef = doc(db, 'users', uid, 'tutor_memberships', chamberId);

  try {
    const [existingEnroll, existingPointer] = await Promise.all([
      getDoc(enrollRef),
      getDoc(pointerRef),
    ]);

    if (existingEnroll.exists()) {
      const data = existingEnroll.data();
      const status = String(data.status || '');
      const roleRaw = String(data.role || 'STUDENT');
      const safeRole: TutorMemberRole =
        roleRaw === 'CO_HOST' || roleRaw === 'TUTOR' ? roleRaw : 'STUDENT';

      if (status === 'APPROVED') {
        // Self-heal missing membership pointer if student was already approved
        if (!existingPointer.exists() && safeRole !== 'TUTOR') {
          await setDoc(pointerRef, {
            chamberId,
            title: safeTitle,
            tutorName: cleanTutorName,
            cefrLevel: safeCefrLevel,
            languageMode: safeLanguageMode,
            joinCode: safeJoinCode,
            role: safeRole,
            status: 'APPROVED',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        return;
      }

      if (status === 'PENDING') {
        // Ensure pointer exists so the student sees their pending request in the hub
        if (!existingPointer.exists()) {
          await setDoc(pointerRef, {
            chamberId,
            title: safeTitle,
            tutorName: cleanTutorName,
            cefrLevel: safeCefrLevel,
            languageMode: safeLanguageMode,
            joinCode: safeJoinCode,
            role: 'STUDENT',
            status: 'PENDING',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        return;
      }

      const batch = writeBatch(db);
      batch.update(enrollRef, {
        displayName,
        note,
        status: 'PENDING',
        updatedAt: serverTimestamp(),
      });
      if (existingPointer.exists()) {
        batch.update(pointerRef, {
          title: safeTitle,
          tutorName: cleanTutorName,
          cefrLevel: safeCefrLevel,
          languageMode: safeLanguageMode,
          role: 'STUDENT',
          status: 'PENDING',
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(pointerRef, {
          chamberId,
          title: safeTitle,
          tutorName: cleanTutorName,
          cefrLevel: safeCefrLevel,
          languageMode: safeLanguageMode,
          joinCode: safeJoinCode,
          role: 'STUDENT',
          status: 'PENDING',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      return;
    }

    const batch = writeBatch(db);
    batch.set(enrollRef, {
      chamberId,
      memberUid: uid,
      displayName,
      role: 'STUDENT',
      status: 'PENDING',
      note,
      completedLessonIds: [],
      joinedAtMs: Date.now(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    if (existingPointer.exists()) {
      batch.update(pointerRef, {
        title: safeTitle,
        tutorName: cleanTutorName,
        cefrLevel: safeCefrLevel,
        languageMode: safeLanguageMode,
        role: 'STUDENT',
        status: 'PENDING',
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(pointerRef, {
        chamberId,
        title: safeTitle,
        tutorName: cleanTutorName,
        cefrLevel: safeCefrLevel,
        languageMode: safeLanguageMode,
        joinCode: safeJoinCode,
        role: 'STUDENT',
        status: 'PENDING',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `tutor_chambers/${chamberId}/enrollments/${uid}`);
  }
}

export function subscribeChamberRoster(
  chamberId: string,
  onData: (rows: TutorEnrollment[]) => void,
  onError?: (err: unknown) => void,
): () => void {
  return onSnapshot(
    query(collection(db, 'tutor_chambers', chamberId, 'enrollments'), limit(150)),
    (snap) => {
      onData(snap.docs.map((d) => mapEnrollment(d.data())));
    },
    (err) => {
      onError?.(err);
    },
  );
}

export function subscribeChamberPendingRequests(
  chamberId: string,
  onData: (rows: TutorEnrollment[]) => void,
  onError?: (err: unknown) => void,
): () => void {
  return onSnapshot(
    query(
      collection(db, 'tutor_chambers', chamberId, 'enrollments'),
      where('status', '==', 'PENDING'),
      limit(50),
    ),
    (snap) => {
      const rows = snap.docs
        .map((d) => mapEnrollment(d.data()))
        .sort((a, b) => (b.joinedAtMs || 0) - (a.joinedAtMs || 0));
      onData(rows);
    },
    (err) => {
      onError?.(err);
    },
  );
}

export async function quickReviewChamberJoinRequest(params: {
  chamberId: string;
  member: TutorEnrollment;
  nextStatus: 'APPROVED' | 'DECLINED';
}): Promise<void> {
  const chamberSnap = await getDoc(doc(db, 'tutor_chambers', params.chamberId));
  if (!chamberSnap.exists()) {
    throw new Error('Classroom could not be found.');
  }
  const chamber = mapChamber(chamberSnap.id, chamberSnap.data());
  await reviewChamberEnrollment({
    chamber,
    member: params.member,
    nextStatus: params.nextStatus,
    nextRole: params.member.role === 'CO_HOST' ? 'CO_HOST' : 'STUDENT',
  });
}

export function subscribeMyEnrollment(
  chamberId: string,
  uid: string,
  onData: (row: TutorEnrollment | null) => void,
  onError?: (err: unknown) => void,
): () => void {
  return onSnapshot(
    doc(db, 'tutor_chambers', chamberId, 'enrollments', uid),
    (snap) => {
      onData(snap.exists() ? mapEnrollment(snap.data()) : null);
    },
    (err) => {
      onError?.(err);
      onData(null);
    },
  );
}

export async function reviewChamberEnrollment(params: {
  chamber: TutorChamber;
  member: TutorEnrollment;
  nextStatus: TutorEnrollmentStatus;
  nextRole: TutorMemberRole;
}): Promise<void> {
  const { chamber, member, nextStatus, nextRole } = params;
  const enrollRef = doc(db, 'tutor_chambers', chamber.id, 'enrollments', member.memberUid);
  const pointerRef = doc(db, 'users', member.memberUid, 'tutor_memberships', chamber.id);
  const chamberRef = doc(db, 'tutor_chambers', chamber.id);

  const countDelta =
    member.status !== 'APPROVED' && nextStatus === 'APPROVED'
      ? 1
      : member.status === 'APPROVED' && nextStatus !== 'APPROVED'
      ? -1
      : 0;

  try {
    const pointerSnap = await getDoc(pointerRef).catch(() => null);
    const cleanTitle = String(chamber.title || 'Chamber').trim().slice(0, 80);
    const safeTitle = cleanTitle.length >= 2 ? cleanTitle : 'Chamber';
    const safeTutorName = String(chamber.ownerName || 'Tutor').trim().slice(0, 50) || 'Tutor';
    const safeMemberCount = Math.max(1, Math.min(500, Math.round((Number(chamber.memberCount) || 1) + countDelta)));

    const batch = writeBatch(db);
    batch.update(enrollRef, {
      status: nextStatus,
      role: nextRole,
      updatedAt: serverTimestamp(),
    });
    if (pointerSnap && pointerSnap.exists()) {
      batch.update(pointerRef, {
        status: nextStatus,
        role: nextRole,
        title: safeTitle,
        tutorName: safeTutorName,
        cefrLevel: safeCefr(chamber.cefrLevel),
        languageMode: chamber.languageMode,
        updatedAt: serverTimestamp(),
      });
    }
    if (countDelta !== 0) {
      batch.update(chamberRef, {
        memberCount: safeMemberCount,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `tutor_chambers/${chamber.id}/enrollments/${member.memberUid}`);
  }
}

export async function leaveChamber(chamberId: string, uid: string): Promise<void> {
  const isNotFound = (err: unknown): boolean => {
    if (!err || typeof err !== 'object') return false;
    const code = String((err as { code?: unknown }).code || '').toLowerCase();
    return code.includes('not-found');
  };
  try {
    const [enrollRes, pointerRes] = await Promise.allSettled([
      deleteDoc(doc(db, 'tutor_chambers', chamberId, 'enrollments', uid)),
      deleteDoc(doc(db, 'users', uid, 'tutor_memberships', chamberId)),
    ]);
    if (enrollRes.status === 'rejected' && !isNotFound(enrollRes.reason)) {
      throw enrollRes.reason;
    }
    if (pointerRes.status === 'rejected' && !isNotFound(pointerRes.reason)) {
      throw pointerRes.reason;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/tutor_memberships/${chamberId}`);
  }
}

async function deleteDocRefsInChunks(refs: Array<ReturnType<typeof doc>>): Promise<void> {
  const CHUNK_SIZE = 400;
  for (let i = 0; i < refs.length; i += CHUNK_SIZE) {
    const batch = writeBatch(db);
    const slice = refs.slice(i, i + CHUNK_SIZE);
    for (const ref of slice) {
      batch.delete(ref);
    }
    await batch.commit();
  }
}

/**
 * Permanently delete a Tutor Chamber owned by the signed-in tutor.
 * Deletes child subcollections and member pointers FIRST while the parent
 * chamber document still exists so `isTutorChamberOwner(chamberId)` passes,
 * then deletes the join code and chamber document last.
 */
export async function deleteTutorChamber(params: {
  chamberId: string;
  ownerUid: string;
  joinCode?: string;
}): Promise<void> {
  const { chamberId, ownerUid } = params;
  const normalizedCode = normalizeJoinCode(params.joinCode || '');

  try {
    // 1. Gather child docs while parent chamber exists for owner rule checks
    const subNames = [
      'lessons',
      'quizzes',
      'quiz_submissions',
      'live_sessions',
      'roleplays',
      'student_records',
      'games',
      'game_scores',
    ] as const;

    const [enrollSnap, ...subSnaps] = await Promise.all([
      getDocs(query(collection(db, 'tutor_chambers', chamberId, 'enrollments'), limit(500))),
      ...subNames.map((sub) =>
        getDocs(query(collection(db, 'tutor_chambers', chamberId, sub), limit(500))),
      ),
    ]);

    // 2. Delete member pointers first (best effort per user doc in case one already left)
    const memberUids = new Set<string>([ownerUid]);
    for (const d of enrollSnap.docs) {
      const uid = String(d.data()?.memberUid || d.id || '').trim();
      if (uid) memberUids.add(uid);
    }
    await Promise.allSettled(
      Array.from(memberUids).map((uid) =>
        deleteDoc(doc(db, 'users', uid, 'tutor_memberships', chamberId)),
      ),
    );

    // 3. Delete all subcollection documents and enrollment records
    const childRefs: Array<ReturnType<typeof doc>> = [];
    for (const snap of subSnaps) {
      for (const d of snap.docs) childRefs.push(d.ref);
    }
    for (const d of enrollSnap.docs) childRefs.push(d.ref);
    if (childRefs.length > 0) {
      await deleteDocRefsInChunks(childRefs);
    }

    // 4. Delete join code lookup (if valid) and chamber document last
    const finalBatch = writeBatch(db);
    if (isValidJoinCode(normalizedCode)) {
      finalBatch.delete(doc(db, 'tutor_join_codes', normalizedCode));
    }
    finalBatch.delete(doc(db, 'tutor_chambers', chamberId));
    await finalBatch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `tutor_chambers/${chamberId}`);
  }
}

export function subscribeChamberLessons(
  chamberId: string,
  isManager: boolean,
  onData: (lessons: TutorLesson[]) => void,
  onError?: (err: unknown) => void,
): () => void {
  const baseCol = collection(db, 'tutor_chambers', chamberId, 'lessons');
  const q = isManager
    ? query(baseCol, limit(100))
    : query(baseCol, where('status', '==', 'PUBLISHED'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapLesson(d.id, d.data()))
        .sort((a, b) => a.orderIndex - b.orderIndex || (b.createdAtMs || 0) - (a.createdAtMs || 0));
      onData(list);
    },
    (err) => {
      onError?.(err);
    },
  );
}

export async function saveChamberLesson(params: {
  chamberId: string;
  authorUid: string;
  lessonId?: string;
  title: string;
  summary: string;
  bodyEn: string;
  bodyAr: string;
  vocab: TutorVocabItem[];
  resourceUrl: string;
  boardSnapshotJson?: string;
  status: TutorContentStatus;
  orderIndex: number;
}): Promise<string> {
  const isEdit = Boolean(params.lessonId);
  const id = params.lessonId || makeDocId('lsn');
  const ref = doc(db, 'tutor_chambers', params.chamberId, 'lessons', id);
  const safeVocab = params.vocab
    .filter((v) => v.term.trim())
    .slice(0, 40)
    .map((v) => ({
      term: v.term.trim().slice(0, 60),
      meaningAr: String(v.meaningAr || '').trim().slice(0, 80),
      example: String(v.example || '').trim().slice(0, 180),
    }));

  const payload = {
    title: params.title.trim().slice(0, 100) || 'Untitled Lesson',
    summary: params.summary.trim().slice(0, 300),
    bodyEn: params.bodyEn.trim().slice(0, 8000),
    bodyAr: params.bodyAr.trim().slice(0, 8000),
    vocab: safeVocab,
    resourceUrl: sanitizeLessonResourceUrl(params.resourceUrl),
    boardSnapshotJson: String(params.boardSnapshotJson || '').slice(0, 120_000),
    status: params.status,
    orderIndex: Math.max(0, Math.min(500, Math.round(params.orderIndex))),
    updatedAt: serverTimestamp(),
  };

  try {
    if (isEdit) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, {
        chamberId: params.chamberId,
        authorUid: params.authorUid,
        ...payload,
        createdAt: serverTimestamp(),
      });
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, isEdit ? OperationType.UPDATE : OperationType.CREATE, `tutor_chambers/${params.chamberId}/lessons/${id}`);
  }
}

export async function attachSnapshotToLesson(
  chamberId: string,
  lessonId: string,
  boardSnapshotJson: string,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'tutor_chambers', chamberId, 'lessons', lessonId), {
      boardSnapshotJson: boardSnapshotJson.slice(0, 120_000),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `tutor_chambers/${chamberId}/lessons/${lessonId}`);
  }
}

export async function deleteChamberLesson(chamberId: string, lessonId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'tutor_chambers', chamberId, 'lessons', lessonId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `tutor_chambers/${chamberId}/lessons/${lessonId}`);
  }

  // Best-effort unlink any quizzes pointing to this removed lesson
  try {
    const linkedSnap = await getDocs(
      query(
        collection(db, 'tutor_chambers', chamberId, 'quizzes'),
        where('linkedLessonId', '==', lessonId),
        limit(100),
      ),
    );
    if (!linkedSnap.empty) {
      const batch = writeBatch(db);
      for (const d of linkedSnap.docs) {
        batch.update(d.ref, { linkedLessonId: '', updatedAt: serverTimestamp() });
      }
      await batch.commit();
    }
  } catch {
    // Non-fatal; UI already handles unlinked lesson IDs cleanly
  }
}

export async function toggleLessonCompleted(params: {
  chamberId: string;
  memberUid: string;
  displayName: string;
  currentCompletedIds: string[];
  lessonId: string;
}): Promise<string[]> {
  const has = params.currentCompletedIds.includes(params.lessonId);
  const next = has
    ? params.currentCompletedIds.filter((id) => id !== params.lessonId)
    : [...params.currentCompletedIds, params.lessonId].slice(0, 100);
  try {
    await updateDoc(doc(db, 'tutor_chambers', params.chamberId, 'enrollments', params.memberUid), {
      displayName: params.displayName.slice(0, 50) || 'Learner',
      completedLessonIds: next,
      updatedAt: serverTimestamp(),
    });
    return next;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `tutor_chambers/${params.chamberId}/enrollments/${params.memberUid}`);
  }
}

export function subscribeChamberQuizzes(
  chamberId: string,
  isManager: boolean,
  onData: (quizzes: TutorQuiz[]) => void,
  onError?: (err: unknown) => void,
): () => void {
  const baseCol = collection(db, 'tutor_chambers', chamberId, 'quizzes');
  const q = isManager
    ? query(baseCol, limit(100))
    : query(baseCol, where('status', '==', 'PUBLISHED'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapQuiz(d.id, d.data()))
        .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
      onData(list);
    },
    (err) => {
      onError?.(err);
    },
  );
}

export async function saveChamberQuiz(params: {
  chamberId: string;
  authorUid: string;
  quizId?: string;
  title: string;
  topic: string;
  cefrLevel: string;
  language: 'EN' | 'AR';
  dueDateKey: string;
  maxAttempts: number;
  linkedLessonId: string;
  status: TutorContentStatus;
  shareStudentAnswers?: boolean;
  questions: QuizQuestion[];
}): Promise<string> {
  const isEdit = Boolean(params.quizId);
  const id = params.quizId || makeDocId('qz');
  const ref = doc(db, 'tutor_chambers', params.chamberId, 'quizzes', id);
  const cleanQuestions = params.questions.slice(0, 60);
  if (cleanQuestions.length === 0) throw new Error('Quiz must contain at least 1 question.');

  const payload: Record<string, unknown> = {
    title: params.title.trim().slice(0, 80) || 'Chamber Quiz',
    topic: params.topic.trim().slice(0, 60),
    cefrLevel: safeCefr(params.cefrLevel),
    language: params.language === 'AR' ? 'AR' : 'EN',
    dueDateKey: params.dueDateKey.trim().slice(0, 10),
    maxAttempts: Math.max(1, Math.min(20, Math.round(params.maxAttempts || 3))),
    linkedLessonId: String(params.linkedLessonId || '').slice(0, 128),
    status: params.status,
    questions: cleanQuestions,
    updatedAt: serverTimestamp(),
  };
  if (typeof params.shareStudentAnswers === 'boolean') {
    payload.shareStudentAnswers = params.shareStudentAnswers;
  }

  try {
    if (isEdit) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, {
        chamberId: params.chamberId,
        authorUid: params.authorUid,
        ...payload,
        createdAt: serverTimestamp(),
      });
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, isEdit ? OperationType.UPDATE : OperationType.CREATE, `tutor_chambers/${params.chamberId}/quizzes/${id}`);
  }
}

export async function deleteChamberQuiz(chamberId: string, quizId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'tutor_chambers', chamberId, 'quizzes', quizId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `tutor_chambers/${chamberId}/quizzes/${quizId}`);
  }
}

export async function setChamberQuizShareAnswers(
  chamberId: string,
  quizId: string,
  shareStudentAnswers: boolean,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'tutor_chambers', chamberId, 'quizzes', quizId), {
      shareStudentAnswers: Boolean(shareStudentAnswers),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.UPDATE,
      `tutor_chambers/${chamberId}/quizzes/${quizId}`,
    );
  }
}

export async function listSharedQuizSubmissions(
  chamberId: string,
  quizId: string,
): Promise<TutorQuizSubmission[]> {
  try {
    const snap = await getDocs(
      query(
        collection(db, 'tutor_chambers', chamberId, 'quiz_submissions'),
        where('quizId', '==', quizId),
        limit(120),
      ),
    );
    return snap.docs
      .map((d) => mapSubmission(d.id, d.data()))
      .sort((a, b) => b.submittedAtMs - a.submittedAtMs);
  } catch {
    return [];
  }
}

function mapAssignedMap(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const rk = String(k || '').trim().slice(0, 48);
    const rv = String(v || '').trim().slice(0, 128);
    if (rk && rv) out[rk] = rv;
  }
  return out;
}

function mapRoleplay(id: string, d: Record<string, any>): TutorRoleplay {
  return {
    id,
    chamberId: String(d.chamberId || ''),
    authorUid: String(d.authorUid || ''),
    title: String(d.title || 'Roleplay'),
    goal: String(d.goal || ''),
    language: (d.language === 'AR' || d.language === 'EN' ? d.language : 'BILINGUAL') as TutorLanguageMode,
    roles: Array.isArray(d.roles) ? (d.roles as TutorRoleplayRole[]) : [],
    lines: Array.isArray(d.lines) ? (d.lines as TutorRoleplayLine[]) : [],
    plotTwists: Array.isArray(d.plotTwists) ? d.plotTwists.map(String) : [],
    assignedStudents: mapAssignedMap(d.assignedStudents),
    status: d.status === 'PUBLISHED' ? 'PUBLISHED' : 'DRAFT',
    createdAtMs: tsToMs(d.createdAt),
    updatedAtMs: tsToMs(d.updatedAt),
  };
}

function mapStudentRecord(id: string, d: Record<string, any>): TutorStudentRecord {
  const validStatuses = new Set<TutorStudentRecordStatus>(['NEW', 'ON_TRACK', 'STAR', 'NEEDS_SUPPORT']);
  const rawStatus = String(d.statusTag || 'NEW') as TutorStudentRecordStatus;
  const rawRoles = Array.isArray(d.assignedRoleplayRoles) ? d.assignedRoleplayRoles : [];
  const assignedRoleplayRoles: TutorRoleplayAssignmentEntry[] = rawRoles
    .filter((entry): entry is Record<string, unknown> => Boolean(entry && typeof entry === 'object'))
    .map((entry) => ({
      roleplayId: String(entry.roleplayId || '').slice(0, 80),
      roleplayTitle: String(entry.roleplayTitle || '').slice(0, 90),
      roleId: String(entry.roleId || '').slice(0, 48),
      roleName: String(entry.roleName || '').slice(0, 48),
      assignedAtMs: Number(entry.assignedAtMs) || 0,
    }))
    .filter((entry) => entry.roleplayId && entry.roleId)
    .slice(0, 50);
  return {
    id,
    chamberId: String(d.chamberId || ''),
    tutorUid: String(d.tutorUid || ''),
    studentUid: String(d.studentUid || id),
    studentName: String(d.studentName || 'Student'),
    tutorNotes: String(d.tutorNotes || ''),
    statusTag: validStatuses.has(rawStatus) ? rawStatus : 'NEW',
    attendanceCount: Math.max(0, Math.min(2000, Math.round(Number(d.attendanceCount) || 0))),
    completedLessonIds: Array.isArray(d.completedLessonIds) ? d.completedLessonIds.map(String).slice(0, 100) : [],
    quizAttemptsCount: Math.max(0, Math.round(Number(d.quizAttemptsCount) || 0)),
    avgQuizAccuracyPct:
      d.avgQuizAccuracyPct === null || d.avgQuizAccuracyPct === undefined
        ? null
        : Math.max(0, Math.min(100, Math.round(Number(d.avgQuizAccuracyPct) || 0))),
    bestQuizAccuracyPct:
      d.bestQuizAccuracyPct === null || d.bestQuizAccuracyPct === undefined
        ? null
        : Math.max(0, Math.min(100, Math.round(Number(d.bestQuizAccuracyPct) || 0))),
    assignedRoleplayRoles,
    lastSessionAtMs: Number(d.lastSessionAtMs) || 0,
    createdAtMs: tsToMs(d.createdAt),
    updatedAtMs: tsToMs(d.updatedAt),
  };
}

export function subscribeChamberStudentRecords(
  chamberId: string,
  onData: (records: TutorStudentRecord[]) => void,
  onError?: (err: unknown) => void,
): () => void {
  return onSnapshot(
    query(collection(db, 'tutor_chambers', chamberId, 'student_records'), limit(200)),
    (snap) => {
      onData(snap.docs.map((d) => mapStudentRecord(d.id, d.data())));
    },
    (err) => {
      onError?.(err);
    },
  );
}

export function subscribeMyStudentRecord(
  chamberId: string,
  studentUid: string,
  onData: (record: TutorStudentRecord | null) => void,
  onError?: (err: unknown) => void,
): () => void {
  return onSnapshot(
    doc(db, 'tutor_chambers', chamberId, 'student_records', studentUid),
    (snap) => {
      onData(snap.exists() ? mapStudentRecord(snap.id, snap.data()) : null);
    },
    (err) => {
      onError?.(err);
    },
  );
}

export async function upsertTutorStudentRecord(params: {
  chamberId: string;
  tutorUid: string;
  studentUid: string;
  studentName: string;
  existing?: TutorStudentRecord | null;
  tutorNotes?: string;
  statusTag?: TutorStudentRecordStatus;
  attendanceCount?: number;
  completedLessonIds?: string[];
  quizAttemptsCount?: number;
  avgQuizAccuracyPct?: number | null;
  bestQuizAccuracyPct?: number | null;
  assignedRoleplayRoles?: TutorRoleplayAssignmentEntry[];
  lastSessionAtMs?: number;
}): Promise<void> {
  const ref = doc(db, 'tutor_chambers', params.chamberId, 'student_records', params.studentUid);
  const existing = params.existing;
  const studentName = (params.studentName || existing?.studentName || 'Student').trim().slice(0, 60) || 'Student';
  const payload = {
    chamberId: params.chamberId,
    tutorUid: params.tutorUid.slice(0, 128),
    studentUid: params.studentUid,
    studentName,
    tutorNotes: String(params.tutorNotes ?? existing?.tutorNotes ?? '').slice(0, 2000),
    statusTag: params.statusTag ?? existing?.statusTag ?? 'NEW',
    attendanceCount: Math.max(
      0,
      Math.min(2000, Math.round(params.attendanceCount ?? existing?.attendanceCount ?? 0)),
    ),
    completedLessonIds: Array.from(
      new Set(params.completedLessonIds ?? existing?.completedLessonIds ?? []),
    ).slice(0, 100),
    quizAttemptsCount: Math.max(
      0,
      Math.min(5000, Math.round(params.quizAttemptsCount ?? existing?.quizAttemptsCount ?? 0)),
    ),
    avgQuizAccuracyPct:
      params.avgQuizAccuracyPct !== undefined
        ? params.avgQuizAccuracyPct === null
          ? null
          : Math.max(0, Math.min(100, Math.round(params.avgQuizAccuracyPct)))
        : existing?.avgQuizAccuracyPct ?? null,
    bestQuizAccuracyPct:
      params.bestQuizAccuracyPct !== undefined
        ? params.bestQuizAccuracyPct === null
          ? null
          : Math.max(0, Math.min(100, Math.round(params.bestQuizAccuracyPct)))
        : existing?.bestQuizAccuracyPct ?? null,
    assignedRoleplayRoles: (params.assignedRoleplayRoles ?? existing?.assignedRoleplayRoles ?? []).slice(0, 50),
    lastSessionAtMs: Math.max(0, Math.round(params.lastSessionAtMs ?? existing?.lastSessionAtMs ?? 0)),
    updatedAt: serverTimestamp(),
  };

  try {
    if (existing) {
      await updateDoc(ref, {
        tutorUid: payload.tutorUid,
        studentName: payload.studentName,
        tutorNotes: payload.tutorNotes,
        statusTag: payload.statusTag,
        attendanceCount: payload.attendanceCount,
        completedLessonIds: payload.completedLessonIds,
        quizAttemptsCount: payload.quizAttemptsCount,
        avgQuizAccuracyPct: payload.avgQuizAccuracyPct,
        bestQuizAccuracyPct: payload.bestQuizAccuracyPct,
        assignedRoleplayRoles: payload.assignedRoleplayRoles,
        lastSessionAtMs: payload.lastSessionAtMs,
        updatedAt: payload.updatedAt,
      });
    } else {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(
      err,
      existing ? OperationType.UPDATE : OperationType.CREATE,
      `tutor_chambers/${params.chamberId}/student_records/${params.studentUid}`,
    );
  }
}

export async function toggleChamberLessonStatus(
  chamberId: string,
  lessonId: string,
  nextStatus: TutorContentStatus,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'tutor_chambers', chamberId, 'lessons', lessonId), {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `tutor_chambers/${chamberId}/lessons/${lessonId}`);
  }
}

export async function reorderChamberLessons(
  chamberId: string,
  orderedLessons: Array<{ id: string; orderIndex: number }>,
): Promise<void> {
  try {
    const batch = writeBatch(db);
    for (const item of orderedLessons.slice(0, 100)) {
      batch.update(doc(db, 'tutor_chambers', chamberId, 'lessons', item.id), {
        orderIndex: Math.max(0, Math.min(500, Math.round(item.orderIndex))),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `tutor_chambers/${chamberId}/lessons`);
  }
}

export function subscribeChamberRoleplays(
  chamberId: string,
  isManager: boolean,
  onData: (roleplays: TutorRoleplay[]) => void,
  onError?: (err: unknown) => void,
): () => void {
  const baseCol = collection(db, 'tutor_chambers', chamberId, 'roleplays');
  const q = isManager
    ? query(baseCol, limit(100))
    : query(baseCol, where('status', '==', 'PUBLISHED'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapRoleplay(d.id, d.data()))
        .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
      onData(list);
    },
    (err) => {
      onError?.(err);
    },
  );
}

export async function saveChamberRoleplay(params: {
  chamberId: string;
  authorUid: string;
  roleplayId?: string;
  title: string;
  goal: string;
  language: TutorLanguageMode;
  roles: TutorRoleplayRole[];
  lines: TutorRoleplayLine[];
  plotTwists: string[];
  assignedStudents?: Record<string, string>;
  status: TutorContentStatus;
}): Promise<string> {
  const checked = sanitizeTutorRoleplayDraft({
    id: params.roleplayId,
    title: params.title,
    goal: params.goal,
    language: params.language,
    roles: params.roles,
    lines: params.lines,
    plotTwists: params.plotTwists,
  });
  if (!checked.ok) throw new Error(checked.error);
  const rp = checked.roleplay;
  const cleanAssigned = sanitizeRoleplayAssignments(rp.roles, params.assignedStudents);
  const isEdit = Boolean(params.roleplayId);
  const id = params.roleplayId || makeDocId('rp');
  const ref = doc(db, 'tutor_chambers', params.chamberId, 'roleplays', id);
  const payload = {
    title: rp.title,
    goal: rp.goal,
    language: rp.language,
    roles: rp.roles,
    lines: rp.lines,
    plotTwists: rp.plotTwists,
    assignedStudents: cleanAssigned,
    status: params.status,
    updatedAt: serverTimestamp(),
  };
  try {
    if (isEdit) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, {
        chamberId: params.chamberId,
        authorUid: params.authorUid,
        ...payload,
        createdAt: serverTimestamp(),
      });
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, isEdit ? OperationType.UPDATE : OperationType.CREATE, `tutor_chambers/${params.chamberId}/roleplays/${id}`);
  }
}

export async function saveRoleplayAssignmentsAndSyncRecords(params: {
  chamberId: string;
  tutorUid: string;
  roleplay: TutorRoleplay;
  assignedStudents: Record<string, string>;
  roster: TutorEnrollment[];
  existingRecords: TutorStudentRecord[];
}): Promise<Record<string, string>> {
  const approvedStudentUids = new Set(
    params.roster
      .filter((m) => m.status === 'APPROVED' && m.role === 'STUDENT')
      .map((m) => m.memberUid),
  );
  const cleanAssigned = sanitizeRoleplayAssignments(
    params.roleplay.roles,
    params.assignedStudents,
    approvedStudentUids,
  );
  const prevAssigned = params.roleplay.assignedStudents || {};
  const affectedUids = new Set<string>([
    ...Object.values(prevAssigned).filter(Boolean),
    ...Object.values(cleanAssigned).filter(Boolean),
  ]);

  try {
    await updateDoc(doc(db, 'tutor_chambers', params.chamberId, 'roleplays', params.roleplay.id), {
      assignedStudents: cleanAssigned,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.UPDATE,
      `tutor_chambers/${params.chamberId}/roleplays/${params.roleplay.id}`,
    );
  }

  const nowMs = Date.now();
  const recordByUid = new Map(params.existingRecords.map((r) => [r.studentUid, r]));
  const rosterByUid = new Map(params.roster.map((m) => [m.memberUid, m]));

  for (const studentUid of affectedUids) {
    const member = rosterByUid.get(studentUid);
    if (!member) continue;
    const existing = recordByUid.get(studentUid) || null;
    const otherRoles = (existing?.assignedRoleplayRoles || []).filter(
      (entry) => entry.roleplayId !== params.roleplay.id,
    );
    const assignedRoleEntry = Object.entries(cleanAssigned).find(([, uid]) => uid === studentUid);
    const roleObj = assignedRoleEntry
      ? params.roleplay.roles.find((r) => r.id === assignedRoleEntry[0])
      : undefined;
    const nextRoles = roleObj
      ? [
          ...otherRoles,
          {
            roleplayId: params.roleplay.id,
            roleplayTitle: params.roleplay.title,
            roleId: roleObj.id,
            roleName: roleObj.name,
            assignedAtMs: nowMs,
          },
        ]
      : otherRoles;

    try {
      await upsertTutorStudentRecord({
        chamberId: params.chamberId,
        tutorUid: params.tutorUid,
        studentUid,
        studentName: member.displayName,
        existing,
        completedLessonIds: existing?.completedLessonIds || member.completedLessonIds || [],
        assignedRoleplayRoles: nextRoles,
      });
    } catch {
      // Keep primary roleplay assignment persisted even if one student record sync fails offline
    }
  }

  return cleanAssigned;
}

export async function deleteChamberRoleplay(chamberId: string, roleplayId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'tutor_chambers', chamberId, 'roleplays', roleplayId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `tutor_chambers/${chamberId}/roleplays/${roleplayId}`);
  }
}

export function subscribeQuizSubmissions(
  chamberId: string,
  uid: string,
  isManager: boolean,
  onData: (rows: TutorQuizSubmission[]) => void,
  onError?: (err: unknown) => void,
): () => void {
  const baseCol = collection(db, 'tutor_chambers', chamberId, 'quiz_submissions');
  const q = isManager
    ? query(baseCol, limit(200))
    : query(baseCol, where('studentUid', '==', uid), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapSubmission(d.id, d.data()))
        .sort((a, b) => b.submittedAtMs - a.submittedAtMs);
      onData(list);
    },
    (err) => {
      onError?.(err);
    },
  );
}

export async function submitChamberQuizAttempt(params: {
  chamberId: string;
  quiz: TutorQuiz;
  studentUid: string;
  studentName: string;
  attemptNumber: number;
  score: number;
  correctCount: number;
  totalQuestions: number;
  answers: Array<string | number | number[]>;
}): Promise<void> {
  const id = makeDocId('sub');
  const total = Math.max(1, params.totalQuestions);
  const accuracyPct = Math.max(0, Math.min(100, Math.round((params.correctCount / total) * 100)));
  try {
    await setDoc(doc(db, 'tutor_chambers', params.chamberId, 'quiz_submissions', id), {
      chamberId: params.chamberId,
      quizId: params.quiz.id,
      quizTitle: params.quiz.title.slice(0, 80),
      studentUid: params.studentUid,
      studentName: params.studentName.slice(0, 50) || 'Student',
      attemptNumber: Math.max(1, Math.min(20, params.attemptNumber)),
      score: Math.max(0, Math.min(100_000, Math.round(params.score))),
      correctCount: Math.max(0, Math.min(100, params.correctCount)),
      totalQuestions: Math.min(100, total),
      accuracyPct,
      answers: params.answers.slice(0, 100).map(encodeQuizAnswerForStorage),
      submittedAtMs: Date.now(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `tutor_chambers/${params.chamberId}/quiz_submissions/${id}`);
  }
}

export function subscribeLiveSessions(
  chamberId: string,
  onData: (sessions: TutorLiveSession[]) => void,
  onError?: (err: unknown) => void,
): () => void {
  return onSnapshot(
    query(collection(db, 'tutor_chambers', chamberId, 'live_sessions'), limit(50)),
    (snap) => {
      const list = snap.docs
        .map((d) => mapLiveSession(d.id, d.data()))
        .sort((a, b) => b.startedAtMs - a.startedAtMs);
      onData(list);
    },
    (err) => {
      onError?.(err);
    },
  );
}

export async function createLiveSessionRecord(params: {
  chamberId: string;
  hostUid: string;
  hostName: string;
  title: string;
  studentCanWrite: boolean;
  playlistItems?: ClassroomPlaylistItem[];
}): Promise<TutorLiveSession> {
  const sessionId = makeDocId('ses');
  const title = params.title.trim().slice(0, 80) || 'Live Classroom Session';
  const startedAtMs = Date.now();
  const initialPlaylist = params.playlistItems?.length
    ? sanitizePlaylistPresetItems(params.playlistItems, params.hostUid)
    : [];
  try {
    const batch = writeBatch(db);
    const sessionDoc: Record<string, unknown> = {
      chamberId: params.chamberId,
      hostUid: params.hostUid,
      hostName: params.hostName.slice(0, 50) || 'Tutor',
      title,
      status: 'ACTIVE',
      sharedNotes: '',
      boardSnapshotJson: '',
      studentCanWrite: params.studentCanWrite,
      openMic: false,
      activeQuizId: '',
      attendeeNames: [params.hostName.slice(0, 50) || 'Tutor'],
      startedAtMs,
      endedAtMs: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (initialPlaylist.length > 0) {
      sessionDoc.playlistItems = initialPlaylist;
    }
    batch.set(doc(db, 'tutor_chambers', params.chamberId, 'live_sessions', sessionId), sessionDoc);
    batch.update(doc(db, 'tutor_chambers', params.chamberId), {
      activeSessionId: sessionId,
      activeSessionTitle: title,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return {
      id: sessionId,
      chamberId: params.chamberId,
      hostUid: params.hostUid,
      hostName: params.hostName,
      title,
      status: 'ACTIVE',
      sharedNotes: '',
      boardSnapshotJson: '',
      playlistItems: initialPlaylist,
      studentCanWrite: params.studentCanWrite,
      openMic: false,
      activeQuizId: '',
      attendeeNames: [params.hostName],
      startedAtMs,
      endedAtMs: 0,
      createdAtMs: startedAtMs,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `tutor_chambers/${params.chamberId}/live_sessions/${sessionId}`);
  }
}

export function subscribeChamberPlaylistPresets(
  chamberId: string,
  onData: (presets: TutorPlaylistPreset[]) => void,
  onError?: (err: unknown) => void,
): () => void {
  const q = query(
    collection(db, 'tutor_chambers', chamberId, 'playlist_presets'),
    orderBy('updatedAtMs', 'desc'),
    limit(50),
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: TutorPlaylistPreset[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          chamberId: String(d.chamberId || chamberId),
          authorUid: String(d.authorUid || ''),
          title: String(d.title || 'Session Preset'),
          linkedLessonId: typeof d.linkedLessonId === 'string' && d.linkedLessonId.trim() ? d.linkedLessonId.trim().slice(0, 128) : '',
          items: sanitizePlaylistItems(d.items),
          createdAtMs: Number(d.createdAtMs) || tsToMs(d.createdAt),
          updatedAtMs: Number(d.updatedAtMs) || tsToMs(d.updatedAt),
        };
      });
      onData(list);
    },
    (err) => {
      onError?.(err);
    },
  );
}

export async function saveChamberPlaylistPreset(params: {
  chamberId: string;
  authorUid: string;
  presetId?: string;
  title: string;
  linkedLessonId?: string;
  items: ClassroomPlaylistItem[];
}): Promise<string> {
  const cleanItems = sanitizePlaylistPresetItems(params.items, params.authorUid);
  if (cleanItems.length === 0) {
    throw new Error('Preset must contain at least 1 valid playlist item.');
  }
  const isEdit = Boolean(params.presetId);
  const id = params.presetId || makeDocId('pre');
  const title = params.title.trim().slice(0, 80) || 'Session Preset';
  const linkedLessonId = String(params.linkedLessonId || '').trim().slice(0, 128);
  const itemsWithLesson = linkedLessonId
    ? cleanItems.map((it) => (it.lessonId ? it : { ...it, lessonId: linkedLessonId }))
    : cleanItems;
  const now = Date.now();
  const ref = doc(db, 'tutor_chambers', params.chamberId, 'playlist_presets', id);
  try {
    if (isEdit) {
      await updateDoc(ref, {
        title,
        linkedLessonId,
        items: itemsWithLesson,
        updatedAtMs: now,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        chamberId: params.chamberId,
        authorUid: params.authorUid,
        title,
        linkedLessonId,
        items: itemsWithLesson,
        createdAtMs: now,
        updatedAtMs: now,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, isEdit ? OperationType.UPDATE : OperationType.CREATE, `tutor_chambers/${params.chamberId}/playlist_presets/${id}`);
  }
}

export async function deleteChamberPlaylistPreset(
  chamberId: string,
  presetId: string,
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'tutor_chambers', chamberId, 'playlist_presets', presetId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `tutor_chambers/${chamberId}/playlist_presets/${presetId}`);
  }
}

export async function checkpointLiveSession(params: {
  chamberId: string;
  sessionId: string;
  sharedNotes: string;
  boardSnapshotJson: string;
  boardVisible?: boolean;
  playlistItems?: ClassroomPlaylistItem[];
  spotlightItemId?: string;
  studentCanWrite: boolean;
  openMic: boolean;
  activeQuizId: string;
  attendeeNames: string[];
}): Promise<void> {
  try {
    const payload: Record<string, unknown> = {
      sharedNotes: params.sharedNotes.slice(0, 12_000),
      boardSnapshotJson: params.boardSnapshotJson.slice(0, 120_000),
      studentCanWrite: params.studentCanWrite,
      openMic: params.openMic,
      activeQuizId: params.activeQuizId.slice(0, 128),
      attendeeNames: Array.from(new Set(params.attendeeNames.map((n) => n.slice(0, 50)).filter(Boolean))).slice(0, 100),
      updatedAt: serverTimestamp(),
    };
    if (typeof params.boardVisible === 'boolean') {
      payload.boardVisible = params.boardVisible;
    }
    if (Array.isArray(params.playlistItems)) {
      payload.playlistItems = sanitizePlaylistItems(params.playlistItems);
    }
    if (typeof params.spotlightItemId === 'string') {
      payload.spotlightItemId = params.spotlightItemId.slice(0, 64);
    }
    await updateDoc(
      doc(db, 'tutor_chambers', params.chamberId, 'live_sessions', params.sessionId),
      payload,
    );
  } catch {
    // Non-fatal checkpoint miss; final save runs on end session
  }
}

export async function endLiveSessionRecord(params: {
  chamberId: string;
  sessionId: string;
  sharedNotes: string;
  boardSnapshotJson: string;
  boardVisible?: boolean;
  playlistItems?: ClassroomPlaylistItem[];
  spotlightItemId?: string;
  studentCanWrite: boolean;
  openMic: boolean;
  attendeeNames: string[];
}): Promise<void> {
  try {
    const batch = writeBatch(db);
    const sessionUpdate: Record<string, unknown> = {
      status: 'ENDED',
      sharedNotes: params.sharedNotes.slice(0, 12_000),
      boardSnapshotJson: params.boardSnapshotJson.slice(0, 120_000),
      studentCanWrite: params.studentCanWrite,
      openMic: params.openMic,
      activeQuizId: '',
      attendeeNames: Array.from(new Set(params.attendeeNames.map((n) => n.slice(0, 50)).filter(Boolean))).slice(0, 100),
      endedAtMs: Date.now(),
      updatedAt: serverTimestamp(),
    };
    if (typeof params.boardVisible === 'boolean') {
      sessionUpdate.boardVisible = params.boardVisible;
    }
    if (Array.isArray(params.playlistItems)) {
      sessionUpdate.playlistItems = sanitizePlaylistItems(params.playlistItems);
    }
    if (typeof params.spotlightItemId === 'string') {
      sessionUpdate.spotlightItemId = params.spotlightItemId.slice(0, 64);
    }
    batch.update(doc(db, 'tutor_chambers', params.chamberId, 'live_sessions', params.sessionId), sessionUpdate);
    batch.update(doc(db, 'tutor_chambers', params.chamberId), {
      activeSessionId: '',
      activeSessionTitle: '',
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `tutor_chambers/${params.chamberId}/live_sessions/${params.sessionId}`);
  }
}

export async function saveSessionAfterClassPlan(params: {
  chamberId: string;
  sessionId: string;
  afterClassSummary: string;
  homeworkItems: TutorHomeworkItem[];
}): Promise<{ afterClassSummary: string; homeworkItems: TutorHomeworkItem[] }> {
  const cleanSummary = sanitizeAfterClassSummary(params.afterClassSummary);
  const cleanHomework = sanitizeHomeworkItems(params.homeworkItems);
  try {
    await updateDoc(
      doc(db, 'tutor_chambers', params.chamberId, 'live_sessions', params.sessionId),
      {
        afterClassSummary: cleanSummary,
        homeworkItems: cleanHomework,
        updatedAt: serverTimestamp(),
      },
    );
    return { afterClassSummary: cleanSummary, homeworkItems: cleanHomework };
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.UPDATE,
      `tutor_chambers/${params.chamberId}/live_sessions/${params.sessionId}`,
    );
  }
}

export async function requestAiSessionRecap(params: {
  sessionTitle: string;
  sharedNotes: string;
  languageMode: TutorLanguageMode;
  playlistTitles?: string[];
  lessons: Array<{ id: string; title: string }>;
  quizzes: Array<{ id: string; title: string }>;
  roleplays: Array<{ id: string; title: string }>;
  games: Array<{ id: string; title: string }>;
}): Promise<AfterClassRecapDraft> {
  const res = await fetch('/api/ai/session-recap', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await parseJsonSafe<Record<string, unknown>>(res);
  if (!res.ok) {
    throw new Error(String(data?.error || 'Could not generate AI recap right now.'));
  }
  return validateAiRecapResponse(data, {
    lessonIds: new Set(params.lessons.map((x) => x.id)),
    quizIds: new Set(params.quizzes.map((x) => x.id)),
    roleplayIds: new Set(params.roleplays.map((x) => x.id)),
    gameIds: new Set(params.games.map((x) => x.id)),
  });
}

export async function countMyExistingAttempts(chamberId: string, quizId: string, uid: string): Promise<number> {
  const q = query(
    collection(db, 'tutor_chambers', chamberId, 'quiz_submissions'),
    where('studentUid', '==', uid),
    where('quizId', '==', quizId),
    limit(25),
  );
  const snap = await getDocs(q);
  return snap.size;
}

export async function fetchTutorAudioStatus(): Promise<{ provider: string; configured: boolean }> {
  try {
    const res = await fetch('/api/tutor/audio-status', { cache: 'no-store' });
    if (!res.ok) return { provider: 'agora', configured: false };
    return (await res.json()) as { provider: string; configured: boolean };
  } catch {
    return { provider: 'agora', configured: false };
  }
}

export async function startServerLiveSession(params: {
  chamberId: string;
  sessionId: string;
  initialNotes?: string;
  studentCanWrite?: boolean;
  initialPlaylistItems?: ClassroomPlaylistItem[];
}): Promise<{
  audioConfigured: boolean;
  provider?: string;
  appId?: string;
  channelName?: string;
  uid?: string;
  token?: string | null;
  code?: string;
  message?: string;
  error?: string;
}> {
  const send = async (forceRefresh: boolean) => {
    const idToken = await getCurrentIdToken(forceRefresh);
    return fetch('/api/tutor/session/start', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(params),
    });
  };

  let res = await send(false);
  if (res.status === 401) {
    res = await send(true);
  }
  const data = await parseJsonSafe<{
    audioConfigured?: boolean;
    provider?: string;
    appId?: string;
    channelName?: string;
    uid?: string;
    token?: string | null;
    code?: string;
    message?: string;
    error?: string;
  }>(res);
  if (!res.ok) {
    return {
      audioConfigured: false,
      code: data?.code || `HTTP_${res.status}`,
      error: data?.error || data?.message || `Request failed (${res.status})`,
    };
  }
  return {
    audioConfigured: Boolean(data?.audioConfigured),
    provider: data?.provider,
    appId: data?.appId,
    channelName: data?.channelName,
    uid: data?.uid,
    token: data?.token,
    code: data?.code,
    message: data?.message,
    error: data?.error,
  };
}

export async function fetchAudioJoinToken(params: {
  chamberId: string;
  sessionId: string;
}): Promise<{
  audioConfigured: boolean;
  provider?: string;
  appId?: string;
  channelName?: string;
  uid?: string;
  token?: string | null;
  code?: string;
  error?: string;
}> {
  const send = async (forceRefresh: boolean) => {
    const idToken = await getCurrentIdToken(forceRefresh);
    return fetch('/api/tutor/session/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(params),
    });
  };

  let res = await send(false);
  if (res.status === 401) {
    res = await send(true);
  }
  const data = await parseJsonSafe<{
    audioConfigured?: boolean;
    provider?: string;
    appId?: string;
    channelName?: string;
    uid?: string;
    token?: string | null;
    code?: string;
    error?: string;
  }>(res);
  if (!res.ok) {
    return {
      audioConfigured: false,
      code: data?.code || (res.status === 503 ? 'AUDIO_NOT_CONFIGURED' : `HTTP_${res.status}`),
      error: data?.error || `Audio token request failed (${res.status})`,
    };
  }
  return {
    audioConfigured: Boolean(data?.audioConfigured),
    provider: data?.provider,
    appId: data?.appId,
    channelName: data?.channelName,
    uid: data?.uid,
    token: data?.token,
    code: data?.code,
    error: data?.error,
  };
}

export async function endServerLiveSession(chamberId: string, sessionId: string): Promise<void> {
  try {
    const idToken = await getCurrentIdToken();
    await fetch('/api/tutor/session/end', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ chamberId, sessionId }),
    });
  } catch {
    // Ignore network race on close
  }
}

function mapGamePack(id: string, d: Record<string, any>): TutorGamePack {
  const kind: TutorGameKind = isValidTutorGameKind(d.gameKind) ? d.gameKind : 'VOCAB_MATCH';
  const lang: TutorLanguageMode =
    d.language === 'AR' || d.language === 'BILINGUAL' ? d.language : 'EN';
  const rawPairs: TutorGamePair[] = Array.isArray(d.pairs)
    ? d.pairs.map((p: Record<string, any>) => ({
        term: String(p?.term || ''),
        clue: String(p?.clue || ''),
        ...(p?.example ? { example: String(p.example) } : {}),
      }))
    : [];
  return {
    id,
    chamberId: String(d.chamberId || ''),
    authorUid: String(d.authorUid || ''),
    title: String(d.title || 'Chamber Game'),
    gameKind: kind,
    language: lang,
    linkedLessonId: String(d.linkedLessonId || ''),
    pairs: sanitizeGamePairs(rawPairs),
    timeLimitSec: clampGameTimeLimit(d.timeLimitSec),
    status: d.status === 'PUBLISHED' ? 'PUBLISHED' : 'DRAFT',
    createdAtMs: tsToMs(d.createdAt),
    updatedAtMs: tsToMs(d.updatedAt),
  };
}

function mapGameScore(id: string, d: Record<string, any>): TutorGameScore {
  const kind: TutorGameKind = isValidTutorGameKind(d.gameKind) ? d.gameKind : 'VOCAB_MATCH';
  return {
    id,
    chamberId: String(d.chamberId || ''),
    gameId: String(d.gameId || ''),
    gameTitle: String(d.gameTitle || 'Game'),
    gameKind: kind,
    studentUid: String(d.studentUid || ''),
    studentName: String(d.studentName || 'Learner'),
    score: Math.max(0, Number(d.score) || 0),
    bestStreak: Math.max(0, Number(d.bestStreak) || 0),
    accuracyPct: Math.max(0, Math.min(100, Number(d.accuracyPct) || 0)),
    timeTakenSec: Math.max(0, Number(d.timeTakenSec) || 0),
    playedAtMs: Number(d.playedAtMs) || 0,
    createdAtMs: tsToMs(d.createdAt),
  };
}

export function subscribeChamberGames(
  chamberId: string,
  isManager: boolean,
  onData: (games: TutorGamePack[]) => void,
  onError?: (err: unknown) => void,
): () => void {
  const colRef = collection(db, 'tutor_chambers', chamberId, 'games');
  const q = isManager
    ? query(colRef, limit(100))
    : query(colRef, where('status', '==', 'PUBLISHED'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapGamePack(d.id, d.data()))
        .sort((a, b) => (b.updatedAtMs || b.createdAtMs || 0) - (a.updatedAtMs || a.createdAtMs || 0));
      onData(list);
    },
    (err) => {
      onError?.(err);
    },
  );
}

export async function saveChamberGame(params: {
  chamberId: string;
  authorUid: string;
  gameId?: string;
  title: string;
  gameKind: TutorGameKind;
  language: TutorLanguageMode;
  linkedLessonId?: string;
  pairs: TutorGamePair[];
  timeLimitSec: number;
  status: TutorContentStatus;
}): Promise<string> {
  const cleanTitle = params.title.trim().slice(0, 80);
  const cleanPairs = sanitizeGamePairs(params.pairs);
  if (cleanTitle.length < 2) {
    throw new Error('Enter a game title (at least 2 characters).');
  }
  if (cleanPairs.length < 2) {
    throw new Error('Add at least 2 word/clue pairs.');
  }
  const timeLimitSec = clampGameTimeLimit(params.timeLimitSec);
  const linkedLessonId = String(params.linkedLessonId || '').trim().slice(0, 128);
  const id = params.gameId || makeDocId('gm');

  try {
    if (params.gameId) {
      await updateDoc(doc(db, 'tutor_chambers', params.chamberId, 'games', id), {
        title: cleanTitle,
        gameKind: params.gameKind,
        language: params.language,
        linkedLessonId,
        pairs: cleanPairs,
        timeLimitSec,
        status: params.status,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'tutor_chambers', params.chamberId, 'games', id), {
        chamberId: params.chamberId,
        authorUid: params.authorUid,
        title: cleanTitle,
        gameKind: params.gameKind,
        language: params.language,
        linkedLessonId,
        pairs: cleanPairs,
        timeLimitSec,
        status: params.status,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `tutor_chambers/${params.chamberId}/games/${id}`);
  }
}

export async function deleteChamberGame(chamberId: string, gameId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'tutor_chambers', chamberId, 'games', gameId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `tutor_chambers/${chamberId}/games/${gameId}`);
  }
}

export function subscribeChamberGameScores(
  chamberId: string,
  onData: (scores: TutorGameScore[]) => void,
  onError?: (err: unknown) => void,
): () => void {
  const q = query(collection(db, 'tutor_chambers', chamberId, 'game_scores'), limit(250));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapGameScore(d.id, d.data()))
        .sort((a, b) => b.playedAtMs - a.playedAtMs);
      onData(list);
    },
    (err) => {
      onError?.(err);
    },
  );
}

export async function submitChamberGameScore(params: {
  chamberId: string;
  gameId: string;
  gameTitle: string;
  gameKind: TutorGameKind;
  studentUid: string;
  studentName: string;
  score: number;
  bestStreak: number;
  accuracyPct: number;
  timeTakenSec: number;
}): Promise<void> {
  const id = makeDocId('gs');
  try {
    await setDoc(doc(db, 'tutor_chambers', params.chamberId, 'game_scores', id), {
      chamberId: params.chamberId,
      gameId: String(params.gameId || 'auto').slice(0, 128),
      gameTitle: String(params.gameTitle || 'Game').slice(0, 80),
      gameKind: params.gameKind,
      studentUid: params.studentUid,
      studentName: String(params.studentName || 'Learner').slice(0, 50) || 'Learner',
      score: Math.max(0, Math.min(100_000, Math.round(params.score))),
      bestStreak: Math.max(0, Math.min(100, Math.round(params.bestStreak))),
      accuracyPct: Math.max(0, Math.min(100, Math.round(params.accuracyPct))),
      timeTakenSec: Math.max(0, Math.min(3600, Math.round(params.timeTakenSec))),
      playedAtMs: Date.now(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `tutor_chambers/${params.chamberId}/game_scores/${id}`);
  }
}

export async function recordLiveSessionAttendance(params: {
  chamberId: string;
  tutorUid: string;
  roster: TutorEnrollment[];
  existingRecords: TutorStudentRecord[];
  attendeeUids: Iterable<string>;
  sessionEndedAtMs: number;
}): Promise<{ updatedCount: number; updatedNames: string[] }> {
  const targets = computeAttendanceUpdateTargets({
    roster: params.roster,
    existingRecords: params.existingRecords,
    attendeeUids: params.attendeeUids,
  });
  if (targets.length === 0) {
    return { updatedCount: 0, updatedNames: [] };
  }

  const chunkSize = 400;
  const endedAt = Math.max(0, Math.round(params.sessionEndedAtMs || Date.now()));
  try {
    for (let i = 0; i < targets.length; i += chunkSize) {
      const batch = writeBatch(db);
      for (const target of targets.slice(i, i + chunkSize)) {
        const ref = doc(db, 'tutor_chambers', params.chamberId, 'student_records', target.studentUid);
        if (target.existingRecord) {
          batch.update(ref, {
            tutorUid: params.tutorUid,
            studentName: target.studentName,
            attendanceCount: target.nextAttendanceCount,
            completedLessonIds: target.completedLessonIds,
            lastSessionAtMs: endedAt,
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.set(ref, {
            chamberId: params.chamberId,
            tutorUid: params.tutorUid,
            studentUid: target.studentUid,
            studentName: target.studentName,
            tutorNotes: '',
            statusTag: 'NEW',
            attendanceCount: target.nextAttendanceCount,
            completedLessonIds: target.completedLessonIds,
            quizAttemptsCount: 0,
            avgQuizAccuracyPct: null,
            bestQuizAccuracyPct: null,
            assignedRoleplayRoles: [],
            lastSessionAtMs: endedAt,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }
      await batch.commit();
    }
    return {
      updatedCount: targets.length,
      updatedNames: targets.map((t) => t.studentName),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `tutor_chambers/${params.chamberId}/student_records`);
  }
}

export async function generateChamberStarterPack(params: {
  topic: string;
  notes?: string;
  cefrLevel: string;
  languageMode: TutorLanguageMode;
  gameKind: TutorGameKind;
}): Promise<TutorStarterPackDraft> {
  const topic = params.topic.trim().slice(0, 140);
  if (topic.length < 2) {
    throw new Error('Enter a lesson topic (at least 2 characters).');
  }
  const res = await fetch('/api/ai/chamber-starter-pack', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      topic,
      notes: (params.notes || '').trim().slice(0, 1200),
      cefrLevel: params.cefrLevel,
      languageMode: params.languageMode,
      gameKind: params.gameKind,
    }),
  });

  const data = (await res.json().catch(() => ({}))) as {
    pack?: unknown;
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || `Failed to generate starter pack (${res.status}).`);
  }

  const clean = sanitizeStarterPack(data.pack ?? data, {
    topic,
    languageMode: params.languageMode,
    cefrLevel: params.cefrLevel,
    preferredGameKind: params.gameKind,
  });
  if (!clean) {
    throw new Error('Generated starter pack was incomplete. Please try again.');
  }
  return clean;
}

export async function saveChamberStarterPack(params: {
  chamberId: string;
  authorUid: string;
  pack: TutorStarterPackDraft;
  nextOrderIndex: number;
}): Promise<{ lessonId: string; quizId: string; gameId: string }> {
  const lessonId = makeDocId('lsn');
  const quizId = makeDocId('qz');
  const gameId = makeDocId('gm');

  const lessonRef = doc(db, 'tutor_chambers', params.chamberId, 'lessons', lessonId);
  const quizRef = doc(db, 'tutor_chambers', params.chamberId, 'quizzes', quizId);
  const gameRef = doc(db, 'tutor_chambers', params.chamberId, 'games', gameId);

  const safeVocab = params.pack.lesson.vocab
    .filter((v) => v.term.trim())
    .slice(0, 40)
    .map((v) => ({
      term: v.term.trim().slice(0, 60),
      meaningAr: String(v.meaningAr || '').trim().slice(0, 80),
      example: String(v.example || '').trim().slice(0, 180),
    }));

  const safePairs = sanitizeGamePairs(params.pack.game.pairs);
  if (safePairs.length < 2) {
    throw new Error('Generated game needs at least 2 valid word/clue pairs.');
  }

  try {
    const batch = writeBatch(db);
    batch.set(lessonRef, {
      chamberId: params.chamberId,
      authorUid: params.authorUid,
      title: params.pack.lesson.title.trim().slice(0, 100) || 'Starter Lesson',
      summary: params.pack.lesson.summary.trim().slice(0, 300),
      bodyEn: params.pack.lesson.bodyEn.trim().slice(0, 8000),
      bodyAr: params.pack.lesson.bodyAr.trim().slice(0, 8000),
      vocab: safeVocab,
      resourceUrl: '',
      boardSnapshotJson: '',
      status: 'DRAFT',
      orderIndex: Math.max(0, Math.min(500, Math.round(params.nextOrderIndex))),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(quizRef, {
      chamberId: params.chamberId,
      authorUid: params.authorUid,
      title: params.pack.quiz.title.trim().slice(0, 80) || 'Starter Quiz',
      topic: params.pack.quiz.topic.trim().slice(0, 60),
      cefrLevel: safeCefr(params.pack.quiz.cefrLevel),
      language: params.pack.quiz.language === 'AR' ? 'AR' : 'EN',
      dueDateKey: '',
      maxAttempts: 3,
      linkedLessonId: lessonId,
      status: 'DRAFT',
      questions: params.pack.quiz.questions.slice(0, 60),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(gameRef, {
      chamberId: params.chamberId,
      authorUid: params.authorUid,
      title: params.pack.game.title.trim().slice(0, 80) || 'Starter Game',
      gameKind: isValidTutorGameKind(params.pack.game.gameKind) ? params.pack.game.gameKind : 'VOCAB_MATCH',
      language: params.pack.game.language,
      linkedLessonId: lessonId,
      pairs: safePairs,
      timeLimitSec: clampGameTimeLimit(params.pack.game.timeLimitSec),
      status: 'DRAFT',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return { lessonId, quizId, gameId };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `tutor_chambers/${params.chamberId}/starter_pack`);
  }
}

// Keep unused import check clean
void increment;
