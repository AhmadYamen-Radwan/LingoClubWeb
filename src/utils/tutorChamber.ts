import type {
  BoardStroke,
  TutorChamber,
  TutorEnrollment,
  TutorEnrollmentStatus,
  TutorLesson,
  TutorMemberRole,
  TutorQuiz,
  TutorQuizSubmission,
} from '../types/tutor';

export const BOARD_VIRTUAL_WIDTH = 1200;
export const BOARD_VIRTUAL_HEIGHT = 700;
export const MAX_BOARD_STROKES = 400;
export const MAX_STROKE_POINTS = 1200;
export const MAX_BOARD_SNAPSHOT_BYTES = 110_000;

const JOIN_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** Normalize user-typed or URL join code to 6 uppercase alphanumeric chars. */
export function normalizeJoinCode(raw: string): string {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6);
}

/** Validate a normalized 6-character join code. */
export function isValidJoinCode(raw: string): boolean {
  return /^[A-Z0-9]{6}$/.test(normalizeJoinCode(raw));
}

/** Generate a readable 6-character join code avoiding ambiguous O/0/I/1 chars. */
export function generateJoinCode(randomFn: () => number = Math.random): string {
  let code = '';
  for (let i = 0; i < 6; i += 1) {
    const idx = Math.floor(Math.max(0, Math.min(0.999999, randomFn())) * JOIN_CODE_ALPHABET.length);
    code += JOIN_CODE_ALPHABET[idx];
  }
  return code;
}

/** Build a shareable Tutor Chamber invite link relative to the current app origin. */
export function buildChamberInviteUrl(origin: string, joinCode: string): string {
  const safeOrigin = String(origin || '').replace(/\/+$/, '');
  const code = normalizeJoinCode(joinCode);
  if (!safeOrigin || !isValidJoinCode(code)) return '';
  return `${safeOrigin}/?view=tutor&join=${encodeURIComponent(code)}`;
}

/** Extract join code from URL search string (`?view=tutor&join=ABC123`). */
export function extractJoinCodeFromSearch(search: string): string | null {
  const params = new URLSearchParams(String(search || ''));
  const raw = params.get('join');
  if (!raw) return null;
  const code = normalizeJoinCode(raw);
  return isValidJoinCode(code) ? code : null;
}

/** Sanitize external resource URLs so javascript:/data: schemes are rejected. */
export function sanitizeLessonResourceUrl(raw: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString().slice(0, 500);
    }
    return '';
  } catch {
    return '';
  }
}

/** Check whether an enrollment role has moderation / authoring authority. */
export function isChamberManagerRole(role?: TutorMemberRole | string | null): boolean {
  return role === 'TUTOR' || role === 'CO_HOST';
}

/** Guard valid enrollment status transitions so removed/declined tutors cannot happen. */
export function canTransitionEnrollmentStatus(
  actorRole: TutorMemberRole,
  targetRole: TutorMemberRole,
  currentStatus: TutorEnrollmentStatus,
  nextStatus: TutorEnrollmentStatus,
): boolean {
  if (!isChamberManagerRole(actorRole)) return false;
  if (targetRole === 'TUTOR') return false;
  if (actorRole === 'CO_HOST' && targetRole === 'CO_HOST') return false;
  if (currentStatus === nextStatus) return true;
  if (currentStatus === 'PENDING') {
    return nextStatus === 'APPROVED' || nextStatus === 'DECLINED';
  }
  if (currentStatus === 'APPROVED') {
    return nextStatus === 'REMOVED';
  }
  if (currentStatus === 'DECLINED' || currentStatus === 'REMOVED') {
    return nextStatus === 'APPROVED';
  }
  return false;
}

/** Idempotently add a stroke (guards reconnect/duplicate broadcast races). */
export function applyStrokeAdd(strokes: BoardStroke[], incoming: BoardStroke): BoardStroke[] {
  if (!incoming || !incoming.id || !Array.isArray(incoming.points) || incoming.points.length < 2) {
    return strokes;
  }
  if (strokes.some((s) => s.id === incoming.id)) {
    return strokes;
  }
  const clamped: BoardStroke = {
    ...incoming,
    points: incoming.points
      .slice(0, MAX_STROKE_POINTS)
      .map((n) => (Number.isFinite(n) ? Math.round(n * 10) / 10 : 0)),
    width: Math.max(1, Math.min(40, Number(incoming.width) || 4)),
  };
  const next = [...strokes, clamped];
  return next.length > MAX_BOARD_STROKES ? next.slice(next.length - MAX_BOARD_STROKES) : next;
}

/** Remove a stroke by ID (for idempotent undo). */
export function applyStrokeRemove(strokes: BoardStroke[], strokeId: string): BoardStroke[] {
  if (!strokeId) return strokes;
  const idx = strokes.findIndex((s) => s.id === strokeId);
  if (idx === -1) return strokes;
  return [...strokes.slice(0, idx), ...strokes.slice(idx + 1)];
}

/** Find the latest stroke eligible for undo (own stroke for student, any stroke for manager). */
export function findUndoTargetStroke(
  strokes: BoardStroke[],
  actorUid: string,
  canUndoAny: boolean,
): BoardStroke | null {
  for (let i = strokes.length - 1; i >= 0; i -= 1) {
    if (canUndoAny || strokes[i].authorUid === actorUid) {
      return strokes[i];
    }
  }
  return null;
}

/** Safely serialize whiteboard strokes while enforcing Firestore max string size. */
export function serializeBoardSnapshot(strokes: BoardStroke[]): string {
  let working = strokes.slice(-MAX_BOARD_STROKES);
  let json = JSON.stringify({ v: 1, w: BOARD_VIRTUAL_WIDTH, h: BOARD_VIRTUAL_HEIGHT, strokes: working });
  while (json.length > MAX_BOARD_SNAPSHOT_BYTES && working.length > 0) {
    working = working.slice(Math.max(1, Math.floor(working.length * 0.15)));
    json = JSON.stringify({ v: 1, w: BOARD_VIRTUAL_WIDTH, h: BOARD_VIRTUAL_HEIGHT, strokes: working });
  }
  return json.length <= MAX_BOARD_SNAPSHOT_BYTES ? json : JSON.stringify({ v: 1, w: BOARD_VIRTUAL_WIDTH, h: BOARD_VIRTUAL_HEIGHT, strokes: [] });
}

/** Safely deserialize a saved whiteboard snapshot JSON string. */
export function parseBoardSnapshot(raw?: string | null): BoardStroke[] {
  if (!raw || typeof raw !== 'string') return [];
  try {
    const parsed = JSON.parse(raw) as { strokes?: unknown };
    if (!parsed || !Array.isArray(parsed.strokes)) return [];
    const out: BoardStroke[] = [];
    for (const item of parsed.strokes) {
      if (!item || typeof item !== 'object') continue;
      const s = item as Partial<BoardStroke>;
      if (typeof s.id !== 'string' || !s.id || !Array.isArray(s.points) || s.points.length < 2) {
        continue;
      }
      const tool = s.tool === 'highlighter' || s.tool === 'eraser' ? s.tool : 'pen';
      out.push({
        id: s.id.slice(0, 80),
        authorUid: String(s.authorUid || '').slice(0, 128),
        authorName: String(s.authorName || 'Member').slice(0, 50),
        tool,
        color: typeof s.color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(s.color) ? s.color : '#563AE4',
        width: Math.max(1, Math.min(40, Number(s.width) || 4)),
        points: s.points
          .slice(0, MAX_STROKE_POINTS)
          .map((n) => (Number.isFinite(Number(n)) ? Math.round(Number(n) * 10) / 10 : 0)),
        createdAtMs: Number(s.createdAtMs) || 0,
      });
    }
    return out.slice(-MAX_BOARD_STROKES);
  } catch {
    return [];
  }
}

export interface StudentProgressRow {
  memberUid: string;
  displayName: string;
  role: TutorMemberRole;
  lessonsCompleted: number;
  lessonsTotal: number;
  lessonsPct: number;
  quizzesAttempted: number;
  quizzesTotal: number;
  avgAccuracyPct: number | null;
  totalPoints: number;
}

/** Build the tutor Class Progress matrix from approved roster, published lessons/quizzes, and submissions. */
export function buildClassProgressRows(
  roster: TutorEnrollment[],
  lessons: TutorLesson[],
  quizzes: TutorQuiz[],
  submissions: TutorQuizSubmission[],
): StudentProgressRow[] {
  const publishedLessons = lessons.filter((l) => l.status === 'PUBLISHED');
  const publishedLessonIds = new Set(publishedLessons.map((l) => l.id));
  const publishedQuizzes = quizzes.filter((q) => q.status === 'PUBLISHED');
  const publishedQuizIds = new Set(publishedQuizzes.map((q) => q.id));

  const students = roster
    .filter((m) => m.status === 'APPROVED' && m.role === 'STUDENT')
    .sort((a, b) => a.displayName.localeCompare(b.displayName));

  return students.map((student) => {
    const completedSet = new Set(
      (student.completedLessonIds || []).filter((id) => publishedLessonIds.has(id))
    );
    const studentSubs = submissions.filter(
      (sub) => sub.studentUid === student.memberUid && publishedQuizIds.has(sub.quizId)
    );
    const bestByQuiz = new Map<string, TutorQuizSubmission>();
    for (const sub of studentSubs) {
      const prev = bestByQuiz.get(sub.quizId);
      if (!prev || sub.accuracyPct > prev.accuracyPct || (sub.accuracyPct === prev.accuracyPct && sub.score > prev.score)) {
        bestByQuiz.set(sub.quizId, sub);
      }
    }
    const bestList = Array.from(bestByQuiz.values());
    const avgAccuracyPct =
      bestList.length > 0
        ? Math.round(bestList.reduce((sum, s) => sum + s.accuracyPct, 0) / bestList.length)
        : null;
    const totalPoints = bestList.reduce((sum, s) => sum + s.score, 0);
    const lessonsTotal = publishedLessons.length;
    const lessonsCompleted = completedSet.size;
    return {
      memberUid: student.memberUid,
      displayName: student.displayName,
      role: student.role,
      lessonsCompleted,
      lessonsTotal,
      lessonsPct: lessonsTotal > 0 ? Math.round((lessonsCompleted / lessonsTotal) * 100) : 0,
      quizzesAttempted: bestList.length,
      quizzesTotal: publishedQuizzes.length,
      avgAccuracyPct,
      totalPoints,
    };
  });
}

/** Format a safe validation error for chamber creation. */
export function validateChamberInput(input: {
  title: string;
  description?: string;
  scheduleNote?: string;
}): { ok: true; title: string; description: string; scheduleNote: string } | { ok: false; error: string } {
  const title = String(input.title || '').trim().slice(0, 80);
  if (title.length < 2) {
    return { ok: false, error: 'Chamber title must be at least 2 characters.' };
  }
  return {
    ok: true,
    title,
    description: String(input.description || '').trim().slice(0, 400),
    scheduleNote: String(input.scheduleNote || '').trim().slice(0, 120),
  };
}

/** Filter chambers visibly distinguishing owned/teaching vs enrolled/pending. */
export function sortChambersByActivity(chambers: TutorChamber[]): TutorChamber[] {
  return [...chambers].sort((a, b) => {
    const aLive = a.activeSessionId ? 1 : 0;
    const bLive = b.activeSessionId ? 1 : 0;
    if (aLive !== bLive) return bLive - aLive;
    return (b.updatedAtMs || b.createdAtMs || 0) - (a.updatedAtMs || a.createdAtMs || 0);
  });
}
