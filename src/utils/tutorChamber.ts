import type {
  BoardLessonCard,
  BoardPage,
  BoardStroke,
  BoardTool,
  ClassroomPoll,
  ClassroomPresenceUser,
  ClassroomTimer,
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
export const DEFAULT_BOARD_PAGE_ID = 'page_1';
export const MAX_BOARD_PAGES = 12;
export const MAX_BOARD_TEXT_LENGTH = 240;
export const MAX_BOARD_IMAGE_DATA_URL_LEN = 48_000;

const VALID_PERSISTED_TOOLS = new Set<BoardTool>([
  'pen',
  'highlighter',
  'eraser',
  'line',
  'arrow',
  'rect',
  'ellipse',
  'text',
]);

const SAFE_DATA_IMAGE_RE = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/;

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

/** Return default initial slide list for a whiteboard session. */
export function createDefaultBoardPages(): BoardPage[] {
  return [{ id: DEFAULT_BOARD_PAGE_ID, label: 'Slide 1' }];
}

/** Validate compressed slide background image data URLs (rejecting SVG/HTML/external URLs). */
export function sanitizeBoardImageUrl(raw?: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > MAX_BOARD_IMAGE_DATA_URL_LEN) return '';
  return SAFE_DATA_IMAGE_RE.test(trimmed) ? trimmed : '';
}

/** Sanitize a lesson card overlay placed onto a whiteboard slide background. */
export function sanitizeBoardLessonCard(raw?: unknown): BoardLessonCard | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const c = raw as Partial<BoardLessonCard>;
  const title = String(c.title || '').trim().slice(0, 100);
  if (!title) return undefined;
  const subtitle = String(c.subtitle || '').trim().slice(0, 160);
  const body = String(c.body || '').trim().slice(0, 600);
  return {
    title,
    ...(subtitle ? { subtitle } : {}),
    ...(body ? { body } : {}),
  };
}

/** Sanitize a single board page ID. */
export function sanitizeBoardPageId(raw?: unknown): string {
  const id = String(raw || '').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
  return id || DEFAULT_BOARD_PAGE_ID;
}

/** Sanitize an array of board pages, ensuring at least one page exists. */
export function sanitizeBoardPages(raw?: unknown): BoardPage[] {
  if (!Array.isArray(raw)) return createDefaultBoardPages();
  const seen = new Set<string>();
  const out: BoardPage[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const p = item as Partial<BoardPage>;
    const id = sanitizeBoardPageId(p.id);
    if (seen.has(id)) continue;
    seen.add(id);
    const label = String(p.label || '').trim().slice(0, 40);
    const backgroundImageUrl = sanitizeBoardImageUrl(p.backgroundImageUrl);
    const lessonCard = sanitizeBoardLessonCard(p.lessonCard);
    out.push({
      id,
      ...(label ? { label } : {}),
      ...(backgroundImageUrl ? { backgroundImageUrl } : {}),
      ...(lessonCard ? { lessonCard } : {}),
    });
    if (out.length >= MAX_BOARD_PAGES) break;
  }
  return out.length > 0 ? out : createDefaultBoardPages();
}

/** Sanitize a persisted whiteboard stroke/shape/text entry. */
export function sanitizeBoardStroke(
  raw: unknown,
  authorUid: string,
  authorName: string,
  createdAtMs = Date.now(),
): BoardStroke | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as Partial<BoardStroke>;
  if (typeof s.id !== 'string' || !s.id || !Array.isArray(s.points) || s.points.length < 2) {
    return null;
  }
  const rawTool = String(s.tool || 'pen') as BoardTool;
  const tool: BoardTool = VALID_PERSISTED_TOOLS.has(rawTool) ? rawTool : 'pen';
  const text = tool === 'text' ? String(s.text || '').trim().slice(0, MAX_BOARD_TEXT_LENGTH) : undefined;
  if (tool === 'text' && !text) return null;
  const pageId = sanitizeBoardPageId(s.pageId);
  return {
    id: s.id.slice(0, 80),
    authorUid: String(authorUid || s.authorUid || '').slice(0, 128),
    authorName: String(authorName || s.authorName || 'Member').slice(0, 50),
    tool,
    color: typeof s.color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(s.color) ? s.color : '#563AE4',
    width: Math.max(1, Math.min(40, Number(s.width) || 4)),
    points: s.points
      .slice(0, MAX_STROKE_POINTS)
      .map((n) => (Number.isFinite(Number(n)) ? Math.round(Number(n) * 10) / 10 : 0)),
    ...(text ? { text } : {}),
    pageId,
    createdAtMs: Number(createdAtMs) || 0,
  };
}

/** Filter strokes belonging to a specific slide page (legacy strokes map to page_1). */
export function getBoardStrokesForPage(strokes: BoardStroke[], pageId: string): BoardStroke[] {
  const target = sanitizeBoardPageId(pageId);
  return strokes.filter((s) => sanitizeBoardPageId(s.pageId) === target);
}

export interface HandwritingBounds {
  x: number;
  y: number;
  width: number;
  height: number;
  strokeIds: string[];
  color: string;
}

/** Compute a padded virtual-canvas bounding box around freehand pen/highlighter strokes. */
export function getHandwritingStrokesBounds(strokes: BoardStroke[]): HandwritingBounds | null {
  const handwritten = strokes.filter(
    (s) => (s.tool === 'pen' || s.tool === 'highlighter') && Array.isArray(s.points) && s.points.length >= 2,
  );
  if (handwritten.length === 0) return null;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const s of handwritten) {
    const padStroke = Math.max(4, (Number(s.width) || 4) / 2);
    for (let i = 0; i + 1 < s.points.length; i += 2) {
      const px = s.points[i];
      const py = s.points[i + 1];
      if (!Number.isFinite(px) || !Number.isFinite(py)) continue;
      if (px - padStroke < minX) minX = px - padStroke;
      if (py - padStroke < minY) minY = py - padStroke;
      if (px + padStroke > maxX) maxX = px + padStroke;
      if (py + padStroke > maxY) maxY = py + padStroke;
    }
  }

  if (!Number.isFinite(minX) || !Number.isFinite(minY)) return null;

  const pad = 24;
  const x = Math.max(0, Math.floor(minX - pad));
  const y = Math.max(0, Math.floor(minY - pad));
  const right = Math.min(BOARD_VIRTUAL_WIDTH, Math.ceil(maxX + pad));
  const bottom = Math.min(BOARD_VIRTUAL_HEIGHT, Math.ceil(maxY + pad));

  return {
    x,
    y,
    width: Math.max(32, right - x),
    height: Math.max(32, bottom - y),
    strokeIds: handwritten.map((s) => s.id),
    color: handwritten[handwritten.length - 1].color || '#1E293B',
  };
}

/** Return raised hands ordered oldest-first so the tutor calls on students fairly. */
export function buildRaisedHandQueue(users: ClassroomPresenceUser[]): ClassroomPresenceUser[] {
  return users
    .filter((u) => u.handRaised)
    .sort((a, b) => (a.handRaisedAtMs || 0) - (b.handRaisedAtMs || 0) || a.displayName.localeCompare(b.displayName));
}

/** Idempotently add a stroke (guards reconnect/duplicate broadcast races). */
export function applyStrokeAdd(strokes: BoardStroke[], incoming: BoardStroke): BoardStroke[] {
  if (!incoming || !incoming.id || !Array.isArray(incoming.points) || incoming.points.length < 2) {
    return strokes;
  }
  if (strokes.some((s) => s.id === incoming.id)) {
    return strokes;
  }
  const clamped = sanitizeBoardStroke(incoming, incoming.authorUid, incoming.authorName, incoming.createdAtMs);
  if (!clamped) return strokes;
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

/** Safely serialize whiteboard strokes + pages while enforcing Firestore max string size. */
export function serializeBoardSnapshot(strokes: BoardStroke[], pages?: BoardPage[]): string {
  const safePages = sanitizeBoardPages(pages);
  // Keep lightweight page metadata + lesson cards; drop oversized images only if snapshot hits Firestore cap
  let pagesToSave: BoardPage[] = safePages;
  let working = strokes.slice(-MAX_BOARD_STROKES);
  const build = () =>
    JSON.stringify({ v: 2, w: BOARD_VIRTUAL_WIDTH, h: BOARD_VIRTUAL_HEIGHT, pages: pagesToSave, strokes: working });

  let json = build();
  if (json.length > MAX_BOARD_SNAPSHOT_BYTES) {
    pagesToSave = safePages.map(({ backgroundImageUrl: _img, ...rest }) => rest);
    json = build();
  }
  while (json.length > MAX_BOARD_SNAPSHOT_BYTES && working.length > 0) {
    working = working.slice(Math.max(1, Math.floor(working.length * 0.15)));
    json = build();
  }
  return json.length <= MAX_BOARD_SNAPSHOT_BYTES
    ? json
    : JSON.stringify({ v: 2, w: BOARD_VIRTUAL_WIDTH, h: BOARD_VIRTUAL_HEIGHT, pages: createDefaultBoardPages(), strokes: [] });
}

/** Parse either legacy v1 strokes-only snapshot or v2 multi-page board state. */
export function parseBoardState(raw?: string | null): { strokes: BoardStroke[]; pages: BoardPage[] } {
  if (!raw || typeof raw !== 'string') {
    return { strokes: [], pages: createDefaultBoardPages() };
  }
  try {
    const parsed = JSON.parse(raw) as { strokes?: unknown; pages?: unknown };
    if (!parsed || !Array.isArray(parsed.strokes)) {
      return { strokes: [], pages: createDefaultBoardPages() };
    }
    const out: BoardStroke[] = [];
    for (const item of parsed.strokes) {
      const s = item as Partial<BoardStroke>;
      const clean = sanitizeBoardStroke(item, String(s?.authorUid || ''), String(s?.authorName || 'Member'), Number(s?.createdAtMs) || 0);
      if (clean) out.push(clean);
    }
    return {
      strokes: out.slice(-MAX_BOARD_STROKES),
      pages: sanitizeBoardPages(parsed.pages),
    };
  } catch {
    return { strokes: [], pages: createDefaultBoardPages() };
  }
}

/** Safely deserialize a saved whiteboard snapshot JSON string (strokes only). */
export function parseBoardSnapshot(raw?: string | null): BoardStroke[] {
  return parseBoardState(raw).strokes;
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

export const ALLOWED_CLASSROOM_REACTIONS = ['👍', '❤️', '🎉', '👏', '🤔', '❓'] as const;
export const MAX_POLL_OPTIONS = 4;
export const MIN_POLL_OPTIONS = 2;
export const MAX_TIMER_DURATION_SEC = 3600;

export function sanitizeClassroomReaction(raw?: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return (ALLOWED_CLASSROOM_REACTIONS as readonly string[]).includes(trimmed) ? trimmed : null;
}

export function sanitizePollDraft(raw: {
  question?: unknown;
  options?: unknown;
}): { ok: true; question: string; options: Array<{ id: string; label: string }> } | { ok: false; error: string } {
  const question = String(raw.question || '').trim().slice(0, 140);
  if (question.length < 2) {
    return { ok: false, error: 'Poll question must be at least 2 characters.' };
  }
  const rawOptions = Array.isArray(raw.options) ? raw.options : [];
  const cleaned: Array<{ id: string; label: string }> = [];
  for (let i = 0; i < rawOptions.length && cleaned.length < MAX_POLL_OPTIONS; i += 1) {
    const label = String(rawOptions[i] ?? '').trim().slice(0, 60);
    if (label) {
      cleaned.push({ id: `opt_${cleaned.length + 1}`, label });
    }
  }
  if (cleaned.length < MIN_POLL_OPTIONS) {
    return { ok: false, error: 'Provide at least 2 poll options.' };
  }
  return { ok: true, question, options: cleaned };
}

export function computePollTally(poll: ClassroomPoll): {
  totalVotes: number;
  rows: Array<{ id: string; label: string; count: number; pct: number }>;
} {
  const counts = new Map<string, number>();
  for (const opt of poll.options) counts.set(opt.id, 0);
  let totalVotes = 0;
  for (const chosenId of Object.values(poll.votes || {})) {
    if (counts.has(chosenId)) {
      counts.set(chosenId, (counts.get(chosenId) || 0) + 1);
      totalVotes += 1;
    }
  }
  const rows = poll.options.map((opt) => {
    const count = counts.get(opt.id) || 0;
    const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
    return { id: opt.id, label: opt.label, count, pct };
  });
  return { totalVotes, rows };
}

export function clampTimerDurationSec(raw: unknown): number {
  const n = Math.round(Number(raw));
  if (!Number.isFinite(n)) return 60;
  return Math.max(5, Math.min(MAX_TIMER_DURATION_SEC, n));
}

export function getRemainingTimerMs(timer: ClassroomTimer | null | undefined, nowMs = Date.now()): number {
  if (!timer) return 0;
  if (timer.paused) return Math.max(0, Math.round(timer.remainingMs || 0));
  return Math.max(0, Math.round((timer.endsAtMs || 0) - nowMs));
}

export function formatCountdownMmSs(remainingMs: number): string {
  const totalSec = Math.max(0, Math.ceil(remainingMs / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

