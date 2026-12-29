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
  TutorChamber,
  TutorContentStatus,
  TutorEnrollment,
  TutorEnrollmentStatus,
  TutorJoinCodePreview,
  TutorLanguageMode,
  TutorLesson,
  TutorLiveSession,
  TutorMemberRole,
  TutorMembershipPointer,
  TutorQuiz,
  TutorQuizSubmission,
  TutorRoleplay,
  TutorRoleplayAssignmentEntry,
  TutorRoleplayLine,
  TutorRoleplayRole,
  TutorStudentRecord,
  TutorStudentRecordStatus,
  TutorVocabItem,
} from '../types/tutor';
import {
  generateJoinCode,
  isValidJoinCode,
  normalizeJoinCode,
  sanitizeLessonResourceUrl,
  sanitizeRoleplayAssignments,
  sanitizeTutorRoleplayDraft,
  validateChamberInput,
} from '../utils/tutorChamber';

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
    answers: Array.isArray(d.answers) ? d.answers : [],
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
    studentCanWrite: Boolean(d.studentCanWrite),
    openMic: Boolean(d.openMic),
    activeQuizId: String(d.activeQuizId || ''),
    attendeeNames: Array.isArray(d.attendeeNames) ? d.attendeeNames.map(String) : [],
    startedAtMs: Number(d.startedAtMs) || 0,
    endedAtMs: Number(d.endedAtMs) || 0,
    createdAtMs: tsToMs(d.createdAt),
  };
}

export async function getCurrentIdToken(): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in with Google first.');
  return user.getIdToken();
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
      handleFirestoreError(err, OperationType.LIST, `users/${uid}/tutor_memberships`);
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

  const enrollRef = doc(db, 'tutor_chambers', chamberId, 'enrollments', uid);
  const pointerRef = doc(db, 'users', uid, 'tutor_memberships', chamberId);

  try {
    const existing = await getDoc(enrollRef).catch(() => null);
    if (existing && existing.exists()) {
      const data = existing.data();
      if (data.status === 'APPROVED') return;
      if (data.status === 'PENDING') return;
      const batch = writeBatch(db);
      batch.update(enrollRef, {
        displayName,
        note,
        status: 'PENDING',
        updatedAt: serverTimestamp(),
      });
      batch.set(
        pointerRef,
        {
          chamberId,
          title: preview.title,
          tutorName: preview.tutorName,
          cefrLevel: safeCefr(preview.cefrLevel),
          languageMode: preview.languageMode,
          joinCode: preview.joinCode,
          role: 'STUDENT',
          status: 'PENDING',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );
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
    batch.set(pointerRef, {
      chamberId,
      title: preview.title,
      tutorName: preview.tutorName,
      cefrLevel: safeCefr(preview.cefrLevel),
      languageMode: preview.languageMode,
      joinCode: preview.joinCode,
      role: 'STUDENT',
      status: 'PENDING',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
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

export function subscribeMyEnrollment(
  chamberId: string,
  uid: string,
  onData: (row: TutorEnrollment | null) => void,
): () => void {
  return onSnapshot(
    doc(db, 'tutor_chambers', chamberId, 'enrollments', uid),
    (snap) => {
      onData(snap.exists() ? mapEnrollment(snap.data()) : null);
    },
    () => {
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
    const batch = writeBatch(db);
    batch.update(enrollRef, {
      status: nextStatus,
      role: nextRole,
      updatedAt: serverTimestamp(),
    });
    batch.update(pointerRef, {
      status: nextStatus,
      role: nextRole,
      title: chamber.title,
      tutorName: chamber.ownerName,
      cefrLevel: safeCefr(chamber.cefrLevel),
      languageMode: chamber.languageMode,
      updatedAt: serverTimestamp(),
    });
    if (countDelta !== 0) {
      batch.update(chamberRef, {
        memberCount: Math.max(1, chamber.memberCount + countDelta),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `tutor_chambers/${chamber.id}/enrollments/${member.memberUid}`);
  }
}

export async function leaveChamber(chamberId: string, uid: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'tutor_chambers', chamberId, 'enrollments', uid));
    await deleteDoc(doc(db, 'users', uid, 'tutor_memberships', chamberId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/tutor_memberships/${chamberId}`);
  }
}

export function subscribeChamberLessons(
  chamberId: string,
  isManager: boolean,
  onData: (lessons: TutorLesson[]) => void,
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
    () => {
      onData([]);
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
    () => {
      onData([]);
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
  questions: QuizQuestion[];
}): Promise<string> {
  const isEdit = Boolean(params.quizId);
  const id = params.quizId || makeDocId('qz');
  const ref = doc(db, 'tutor_chambers', params.chamberId, 'quizzes', id);
  const cleanQuestions = params.questions.slice(0, 60);
  if (cleanQuestions.length === 0) throw new Error('Quiz must contain at least 1 question.');

  const payload = {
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
): () => void {
  return onSnapshot(
    query(collection(db, 'tutor_chambers', chamberId, 'student_records'), limit(200)),
    (snap) => {
      onData(snap.docs.map((d) => mapStudentRecord(d.id, d.data())));
    },
    () => {
      onData([]);
    },
  );
}

export function subscribeMyStudentRecord(
  chamberId: string,
  studentUid: string,
  onData: (record: TutorStudentRecord | null) => void,
): () => void {
  return onSnapshot(
    doc(db, 'tutor_chambers', chamberId, 'student_records', studentUid),
    (snap) => {
      onData(snap.exists() ? mapStudentRecord(snap.id, snap.data()) : null);
    },
    () => {
      onData(null);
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
    () => {
      onData([]);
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
    () => {
      onData([]);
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
  answers: Array<string | number>;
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
      answers: params.answers.slice(0, 100),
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
): () => void {
  return onSnapshot(
    query(collection(db, 'tutor_chambers', chamberId, 'live_sessions'), limit(50)),
    (snap) => {
      const list = snap.docs
        .map((d) => mapLiveSession(d.id, d.data()))
        .sort((a, b) => b.startedAtMs - a.startedAtMs);
      onData(list);
    },
    () => {
      onData([]);
    },
  );
}

export async function createLiveSessionRecord(params: {
  chamberId: string;
  hostUid: string;
  hostName: string;
  title: string;
  studentCanWrite: boolean;
}): Promise<TutorLiveSession> {
  const sessionId = makeDocId('ses');
  const title = params.title.trim().slice(0, 80) || 'Live Classroom Session';
  const startedAtMs = Date.now();
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'tutor_chambers', params.chamberId, 'live_sessions', sessionId), {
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
    });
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

export async function checkpointLiveSession(params: {
  chamberId: string;
  sessionId: string;
  sharedNotes: string;
  boardSnapshotJson: string;
  studentCanWrite: boolean;
  openMic: boolean;
  activeQuizId: string;
  attendeeNames: string[];
}): Promise<void> {
  try {
    await updateDoc(doc(db, 'tutor_chambers', params.chamberId, 'live_sessions', params.sessionId), {
      sharedNotes: params.sharedNotes.slice(0, 12_000),
      boardSnapshotJson: params.boardSnapshotJson.slice(0, 120_000),
      studentCanWrite: params.studentCanWrite,
      openMic: params.openMic,
      activeQuizId: params.activeQuizId.slice(0, 128),
      attendeeNames: Array.from(new Set(params.attendeeNames.map((n) => n.slice(0, 50)).filter(Boolean))).slice(0, 100),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-fatal checkpoint miss; final save runs on end session
  }
}

export async function endLiveSessionRecord(params: {
  chamberId: string;
  sessionId: string;
  sharedNotes: string;
  boardSnapshotJson: string;
  studentCanWrite: boolean;
  openMic: boolean;
  attendeeNames: string[];
}): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'tutor_chambers', params.chamberId, 'live_sessions', params.sessionId), {
      status: 'ENDED',
      sharedNotes: params.sharedNotes.slice(0, 12_000),
      boardSnapshotJson: params.boardSnapshotJson.slice(0, 120_000),
      studentCanWrite: params.studentCanWrite,
      openMic: params.openMic,
      activeQuizId: '',
      attendeeNames: Array.from(new Set(params.attendeeNames.map((n) => n.slice(0, 50)).filter(Boolean))).slice(0, 100),
      endedAtMs: Date.now(),
      updatedAt: serverTimestamp(),
    });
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
}): Promise<{
  audioConfigured: boolean;
  provider?: string;
  appId?: string;
  channelName?: string;
  uid?: string;
  token?: string | null;
  message?: string;
  error?: string;
}> {
  const idToken = await getCurrentIdToken();
  const res = await fetch('/api/tutor/session/start', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify(params),
  });
  return (await res.json()) as {
    audioConfigured: boolean;
    provider?: string;
    appId?: string;
    channelName?: string;
    uid?: string;
    token?: string | null;
    message?: string;
    error?: string;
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
  const idToken = await getCurrentIdToken();
  const res = await fetch('/api/tutor/session/token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify(params),
  });
  return (await res.json()) as {
    audioConfigured: boolean;
    provider?: string;
    appId?: string;
    channelName?: string;
    uid?: string;
    token?: string | null;
    code?: string;
    error?: string;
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

// Keep unused import check clean
void increment;
