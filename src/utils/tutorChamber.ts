import type {
  BoardLessonCard,
  BoardPage,
  BoardStroke,
  BoardTool,
  ClassroomPoll,
  ClassroomPresenceUser,
  ClassroomQuizState,
  ClassroomQuizTurnEntry,
  ClassroomRoleplayQueueEntry,
  ClassroomRoleplayState,
  ClassroomTimer,
  TutorChamber,
  TutorEnrollment,
  TutorEnrollmentStatus,
  TutorLanguageMode,
  TutorLesson,
  TutorMemberRole,
  TutorQuiz,
  TutorQuizSubmission,
  TutorRoleplay,
  TutorRoleplayAssignmentEntry,
  TutorRoleplayLine,
  TutorRoleplayRole,
  AudioQualityLevel,
  LiveSessionRecapPayload,
  TutorGameKind,
  TutorGamePair,
  TutorStarterPackDraft,
  TutorStudentRecord,
  TutorStudentRecordStatus,
} from '../types/tutor';
import type { QuizQuestion } from '../types';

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

export const PENDING_JOIN_CODE_STORAGE_KEY = 'lingoclub_pending_join_code';

/** Resolve a valid 6-char chamber join code from URL search first, falling back to stored code. */
export function resolvePendingJoinCode(search: string, storedCode?: string | null): string | null {
  const fromUrl = extractJoinCodeFromSearch(search);
  if (fromUrl) return fromUrl;
  const cleanStored = normalizeJoinCode(String(storedCode || ''));
  return isValidJoinCode(cleanStored) ? cleanStored : null;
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

export function clampPollMaxSelections(raw: unknown, optionCount: number): number {
  const maxAllowed = Math.max(1, Math.min(MAX_POLL_OPTIONS, Math.round(Number(optionCount) || 1)));
  const n = Math.round(Number(raw));
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(maxAllowed, n);
}

export function sanitizePollDraft(raw: {
  question?: unknown;
  options?: unknown;
  maxSelections?: unknown;
}):
  | { ok: true; question: string; options: Array<{ id: string; label: string }>; maxSelections: number }
  | { ok: false; error: string } {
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
  const maxSelections = clampPollMaxSelections(raw.maxSelections, cleaned.length);
  return { ok: true, question, options: cleaned, maxSelections };
}

export function getPollVoterSelections(poll: ClassroomPoll, uid: string): string[] {
  const validIds = new Set(poll.options.map((o) => o.id));
  const multi = poll.multiVotes?.[uid];
  if (Array.isArray(multi)) {
    const maxSel = clampPollMaxSelections(poll.maxSelections, poll.options.length);
    return Array.from(new Set(multi.filter((id) => validIds.has(id)))).slice(0, maxSel);
  }
  const single = poll.votes?.[uid];
  return single && validIds.has(single) ? [single] : [];
}

export function computePollTally(poll: ClassroomPoll): {
  totalVotes: number;
  totalVoters: number;
  rows: Array<{ id: string; label: string; count: number; pct: number }>;
} {
  const counts = new Map<string, number>();
  for (const opt of poll.options) counts.set(opt.id, 0);
  const voterIds = new Set<string>([
    ...Object.keys(poll.votes || {}),
    ...Object.keys(poll.multiVotes || {}),
  ]);
  let totalVotes = 0;
  let totalVoters = 0;
  const maxSel = clampPollMaxSelections(poll.maxSelections, poll.options.length);
  for (const uid of voterIds) {
    const picks = getPollVoterSelections(poll, uid).slice(0, maxSel);
    if (picks.length > 0) {
      totalVoters += 1;
      for (const chosenId of picks) {
        if (counts.has(chosenId)) {
          counts.set(chosenId, (counts.get(chosenId) || 0) + 1);
          totalVotes += 1;
        }
      }
    }
  }
  const denom = maxSel > 1 ? totalVoters : totalVotes;
  const rows = poll.options.map((opt) => {
    const count = counts.get(opt.id) || 0;
    const pct = denom > 0 ? Math.min(100, Math.round((count / denom) * 100)) : 0;
    return { id: opt.id, label: opt.label, count, pct };
  });
  return { totalVotes, totalVoters, rows };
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

/** CEFR levels apply only to English/bilingual tracks — hide them for Arabic-only content & chambers. */
export function shouldShowCefr(languageOrMode?: string | null): boolean {
  return String(languageOrMode || 'EN').toUpperCase() !== 'AR';
}

export const MAX_ROLEPLAY_ROLES = 6;
export const MAX_ROLEPLAY_LINES = 40;
export const MAX_ROLEPLAY_TWISTS = 8;
export const MAX_ROLEPLAY_QUEUE = 60;

export const BUILT_IN_ROLEPLAY_TEMPLATES: Omit<TutorRoleplay, 'chamberId' | 'authorUid' | 'status'>[] = [
  {
    id: 'tpl_ar_damascus_cafe',
    title: 'في المقهى الدمشقي',
    goal: 'التدرّب على طلب المشروبات والترحيب بلباقة والحديث اليومي بالعربية.',
    language: 'AR',
    roles: [
      { id: 'role_host', name: 'صاحب المقهى', description: 'يرحّب بالضيف ويقترح المشروبات والحلويات.' },
      { id: 'role_guest', name: 'الضيف', description: 'يطلب مشروبه ويسأل عن أجواء المكان.' },
    ],
    lines: [
      { roleId: 'role_host', text: 'أهلاً وسهلاً! تفضّل بالجلوس. ماذا تحب أن تشرب اليوم؟', hint: 'ابدأ بترحيب دافئ.' },
      { roleId: 'role_guest', text: 'شكراً جزيلاً! أريد قهوة عربية سادة من فضلك، هل يوجد معمول؟', hint: 'اطلب بلباقة.' },
      { roleId: 'role_host', text: 'بكل سرور! عندنا معمول بالتمر والفستق طازج هذا الصباح.', hint: 'اذكر الخيارات المتاحة.' },
      { roleId: 'role_guest', text: 'ممتاز، أعطني قطعة بالفستق مع كوب ماء بارد.', hint: 'أكّد طلبك.' },
    ],
    plotTwists: [
      'نفد معمول الفستق، اقترح بديلاً مناسباً بلباقة!',
      'انضم صديق إضافي إلى الطاولة ويريد تغيير الطلب.',
    ],
  },
  {
    id: 'tpl_ar_job_interview',
    title: 'مقابلة عمل بالعربية',
    goal: 'التعريف بالنفس والخبرات والإجابة بثقة على أسئلة المقابلة.',
    language: 'AR',
    roles: [
      { id: 'role_interviewer', name: 'مدير التوظيف', description: 'يطرح أسئلة مهنية ويقيّم جاهزية المرشّح.' },
      { id: 'role_candidate', name: 'المرشّح', description: 'يعرّف بنفسه ويبرز مهاراته بوضوح.' },
      { id: 'role_observer', name: 'ملاحظ الأداء', description: 'يقدّم ملاحظة إيجابية ونصيحة في النهاية.' },
    ],
    lines: [
      { roleId: 'role_interviewer', text: 'مرحباً بك معنا، هل يمكنك أن تحدّثنا باختصار عن خبرتك؟' },
      { roleId: 'role_candidate', text: 'أهلاً بكم، أعمل في خدمة العملاء وتنظيم المشاريع منذ ثلاث سنوات.' },
      { roleId: 'role_interviewer', text: 'كيف تتعامل مع موقف ضغط أو خلاف داخل الفريق؟' },
      { roleId: 'role_candidate', text: 'أستمع للجميع بهدوء وأركّز على إيجاد حل عملي يرضي الفريق.' },
      { roleId: 'role_observer', text: 'أداء هادئ وواضح! أنصح بإضافة مثال واقعي قصير لتقوية الإجابة.' },
    ],
    plotTwists: [
      'اسأل المرشّح عن موعد جاهزيته لبدء العمل مع الفريق.',
      'اطلب منه اقتراح فكرة واحدة لتحسين العمل خلال أول شهر.',
    ],
  },
  {
    id: 'tpl_en_airport_checkin',
    title: 'Airport Check-In Desk',
    goal: 'Practice polite travel requests, baggage questions, and solving flight delays.',
    language: 'EN',
    roles: [
      { id: 'role_agent', name: 'Check-In Agent', description: 'Checks passport, luggage, and offers seating options.' },
      { id: 'role_traveler', name: 'Traveler', description: 'Requests a window seat and asks about the boarding gate.' },
    ],
    lines: [
      { roleId: 'role_agent', text: 'Good morning! May I see your passport and booking reference please?' },
      { roleId: 'role_traveler', text: 'Here you go. Could I possibly get a window seat for this flight?' },
      { roleId: 'role_agent', text: 'Let me check. Yes, seat 14A is open. Are you checking any bags today?' },
      { roleId: 'role_traveler', text: 'Just this suitcase. Also, which gate should I head to?' },
    ],
    plotTwists: [
      'Your suitcase is 3 kg over the weight limit!',
      'The flight is delayed by 45 minutes — ask about lounge or meal vouchers.',
    ],
  },
  {
    id: 'tpl_bi_doctor_visit',
    title: 'Doctor Visit · زيارة الطبيب',
    goal: 'Describe symptoms clearly and understand medical advice (bilingual support).',
    language: 'BILINGUAL',
    roles: [
      { id: 'role_doctor', name: 'Doctor / الطبيب', description: 'Asks follow-up questions and suggests rest or treatment.' },
      { id: 'role_patient', name: 'Patient / المريض', description: 'Explains symptoms and asks about recovery time.' },
    ],
    lines: [
      { roleId: 'role_doctor', text: 'Hello, what brings you in today? · مرحباً، ممَّ تشكو اليوم؟' },
      { roleId: 'role_patient', text: 'I have had a sore throat and mild fever since yesterday. · عندي التهاب حلق وحرارة خفيفة منذ أمس.' },
      { roleId: 'role_doctor', text: 'Drink warm fluids, rest well, and take this twice a day. · اشرب سوائل دافئة وارتَح جيداً.' },
      { roleId: 'role_patient', text: 'Thank you doctor! When can I return to class? · شكراً دكتور، متى أستطيع العودة للدرس؟' },
    ],
    plotTwists: [
      'Patient mentions an allergy to a common medication — adjust the advice!',
    ],
  },
];

function sanitizeRoleplayId(raw: unknown, fallback: string): string {
  const clean = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 48);
  return clean || fallback;
}

export function sanitizeTutorRoleplayDraft(raw: {
  id?: unknown;
  title?: unknown;
  goal?: unknown;
  language?: unknown;
  roles?: unknown;
  lines?: unknown;
  plotTwists?: unknown;
}):
  | {
      ok: true;
      roleplay: {
        id: string;
        title: string;
        goal: string;
        language: TutorLanguageMode;
        roles: TutorRoleplayRole[];
        lines: TutorRoleplayLine[];
        plotTwists: string[];
      };
    }
  | { ok: false; error: string } {
  const title = String(raw.title || '').trim().slice(0, 90);
  if (title.length < 2) {
    return { ok: false, error: 'Roleplay title must be at least 2 characters.' };
  }
  const goal = String(raw.goal || '').trim().slice(0, 260);
  const rawLang = String(raw.language || 'BILINGUAL').toUpperCase();
  const language: TutorLanguageMode =
    rawLang === 'AR' || rawLang === 'EN' ? rawLang : 'BILINGUAL';

  const rawRoles = Array.isArray(raw.roles) ? raw.roles : [];
  const seenRoleIds = new Set<string>();
  const roles: TutorRoleplayRole[] = [];
  for (let i = 0; i < rawRoles.length && roles.length < MAX_ROLEPLAY_ROLES; i += 1) {
    const r = rawRoles[i] as Partial<TutorRoleplayRole>;
    const name = String(r?.name || '').trim().slice(0, 48);
    if (!name) continue;
    let id = sanitizeRoleplayId(r?.id, `role_${roles.length + 1}`);
    if (seenRoleIds.has(id)) id = `${id}_${roles.length + 1}`;
    seenRoleIds.add(id);
    const description = String(r?.description || '').trim().slice(0, 140);
    roles.push({ id, name, ...(description ? { description } : {}) });
  }
  if (roles.length < 2) {
    return { ok: false, error: 'Provide at least 2 roles.' };
  }

  const fallbackRoleId = roles[0].id;
  const rawLines = Array.isArray(raw.lines) ? raw.lines : [];
  const lines: TutorRoleplayLine[] = [];
  for (let i = 0; i < rawLines.length && lines.length < MAX_ROLEPLAY_LINES; i += 1) {
    const l = rawLines[i] as Partial<TutorRoleplayLine>;
    const text = String(l?.text || '').trim().slice(0, 280);
    if (!text) continue;
    const roleId = seenRoleIds.has(String(l?.roleId || '')) ? String(l?.roleId) : fallbackRoleId;
    const hint = String(l?.hint || '').trim().slice(0, 140);
    lines.push({ roleId, text, ...(hint ? { hint } : {}) });
  }

  const plotTwists = Array.isArray(raw.plotTwists)
    ? raw.plotTwists
        .map((t) => String(t || '').trim().slice(0, 180))
        .filter(Boolean)
        .slice(0, MAX_ROLEPLAY_TWISTS)
    : [];

  return {
    ok: true,
    roleplay: {
      id: sanitizeRoleplayId(raw.id, `rp_${Date.now().toString(36)}`),
      title,
      goal,
      language,
      roles,
      lines,
      plotTwists,
    },
  };
}

/** Assign a student to a roleplay slot (moving them out of any previous slot so assignments stay unambiguous). */
export function assignRoleplaySlot(
  state: ClassroomRoleplayState,
  roleId: string,
  studentUid: string,
): ClassroomRoleplayState {
  if (!state.roles.some((r) => r.id === roleId)) return state;
  const cleanUid = String(studentUid || '').trim().slice(0, 128);
  const nextAssignments: Record<string, string> = {};
  for (const [existingRoleId, uid] of Object.entries(state.assignments || {})) {
    if (existingRoleId === roleId) continue;
    if (cleanUid && uid === cleanUid) continue;
    if (uid) nextAssignments[existingRoleId] = uid;
  }
  if (cleanUid) {
    nextAssignments[roleId] = cleanUid;
  }
  // Remove newly assigned student from waiting queue to avoid double-listing
  const nextQueue = cleanUid
    ? (state.turnQueue || []).filter((q) => q.uid !== cleanUid)
    : [...(state.turnQueue || [])];
  const nextActiveTurnUid =
    state.activeTurnUid && Object.values(nextAssignments).includes(state.activeTurnUid)
      ? state.activeTurnUid
      : nextAssignments[state.lines[state.activeLineIndex]?.roleId || ''] ||
        nextAssignments[roleId] ||
        Object.values(nextAssignments)[0] ||
        '';
  return {
    ...state,
    assignments: nextAssignments,
    turnQueue: nextQueue,
    activeTurnUid: nextActiveTurnUid,
    updatedAtMs: Date.now(),
  };
}

/** Add a student to the roleplay waiting/turn queue (idempotent by uid). */
export function enqueueRoleplayParticipant(
  state: ClassroomRoleplayState,
  entry: { uid: string; displayName: string; roleId?: string },
): ClassroomRoleplayState {
  const uid = String(entry.uid || '').trim().slice(0, 128);
  if (!uid) return state;
  const existing = (state.turnQueue || []).some((q) => q.uid === uid);
  if (existing) return state;
  if ((state.turnQueue || []).length >= MAX_ROLEPLAY_QUEUE) return state;
  const validRoleId =
    entry.roleId && state.roles.some((r) => r.id === entry.roleId)
      ? entry.roleId
      : state.roles[0]?.id || '';
  const nextEntry: ClassroomRoleplayQueueEntry = {
    id: `rq_${Date.now().toString(36)}_${uid.slice(0, 6)}`,
    uid,
    displayName: String(entry.displayName || 'Student').trim().slice(0, 50) || 'Student',
    roleId: validRoleId,
  };
  return {
    ...state,
    turnQueue: [...(state.turnQueue || []), nextEntry],
    updatedAtMs: Date.now(),
  };
}

/** Remove a student from the roleplay waiting/turn queue. */
export function removeRoleplayQueueEntry(
  state: ClassroomRoleplayState,
  uid: string,
): ClassroomRoleplayState {
  const cleanUid = String(uid || '').trim();
  const nextQueue = (state.turnQueue || []).filter((q) => q.uid !== cleanUid);
  if (nextQueue.length === (state.turnQueue || []).length) return state;
  return {
    ...state,
    turnQueue: nextQueue,
    updatedAtMs: Date.now(),
  };
}

/** Move a queued student up or down in the roleplay waiting queue. */
export function reorderRoleplayQueue(
  state: ClassroomRoleplayState,
  uid: string,
  direction: 'UP' | 'DOWN',
): ClassroomRoleplayState {
  const queue = [...(state.turnQueue || [])];
  const idx = queue.findIndex((q) => q.uid === uid);
  if (idx === -1) return state;
  const target = direction === 'UP' ? idx - 1 : idx + 1;
  if (target < 0 || target >= queue.length) return state;
  const tmp = queue[idx];
  queue[idx] = queue[target];
  queue[target] = tmp;
  return {
    ...state,
    turnQueue: queue,
    updatedAtMs: Date.now(),
  };
}

/** Advance active roleplay turn (moves to next script line and activates the student assigned to that role). */
export function advanceRoleplayTurn(
  state: ClassroomRoleplayState,
  opts?: { skip?: boolean },
): ClassroomRoleplayState {
  const roleIds = state.roles.map((r) => r.id);
  const lineCount = state.lines.length;
  let nextLineIndex = state.activeLineIndex;
  let nextTurnUid = state.activeTurnUid;

  if (lineCount > 0) {
    nextLineIndex = (Math.max(0, state.activeLineIndex) + 1) % lineCount;
    const nextRoleId = state.lines[nextLineIndex]?.roleId || '';
    if (!opts?.skip && nextRoleId && state.assignments[nextRoleId]) {
      nextTurnUid = state.assignments[nextRoleId];
    } else {
      const assignedUids = roleIds
        .map((id) => state.assignments[id])
        .filter((u): u is string => Boolean(u));
      if (assignedUids.length > 0) {
        const curIdx = assignedUids.indexOf(state.activeTurnUid);
        nextTurnUid = assignedUids[(curIdx + 1) % assignedUids.length];
      }
    }
  } else {
    const assignedUids = roleIds
      .map((id) => state.assignments[id])
      .filter((u): u is string => Boolean(u));
    if (assignedUids.length > 0) {
      const curIdx = assignedUids.indexOf(state.activeTurnUid);
      nextTurnUid = assignedUids[(curIdx + 1) % assignedUids.length];
    }
  }

  return {
    ...state,
    activeLineIndex: nextLineIndex,
    activeTurnUid: nextTurnUid,
    status: state.status === 'LOBBY' ? 'ACTIVE' : state.status,
    updatedAtMs: Date.now(),
  };
}

/** Rotate waiting students from the front of the queue into role slots, resetting script to line 0. */
export function rotateRoleplayCast(
  state: ClassroomRoleplayState,
  presenceLookup: Record<string, string> = {},
): ClassroomRoleplayState {
  const queue = [...(state.turnQueue || [])];
  if (queue.length === 0 || state.roles.length === 0) return state;

  const nextAssignments: Record<string, string> = { ...state.assignments };
  const cycledOut: ClassroomRoleplayQueueEntry[] = [];

  for (const role of state.roles) {
    if (queue.length === 0) break;
    const incoming = queue.shift()!;
    const outgoingUid = nextAssignments[role.id];
    if (outgoingUid && outgoingUid !== incoming.uid) {
      cycledOut.push({
        id: `rq_${Date.now().toString(36)}_${outgoingUid.slice(0, 6)}`,
        uid: outgoingUid,
        displayName: presenceLookup[outgoingUid] || 'Member',
        roleId: role.id,
      });
    }
    nextAssignments[role.id] = incoming.uid;
  }

  const nextQueue = [...queue, ...cycledOut].slice(0, MAX_ROLEPLAY_QUEUE);
  const firstRoleId = state.lines[0]?.roleId || state.roles[0]?.id || '';
  return {
    ...state,
    assignments: nextAssignments,
    turnQueue: nextQueue,
    activeLineIndex: 0,
    activeTurnUid: nextAssignments[firstRoleId] || Object.values(nextAssignments)[0] || '',
    status: 'ACTIVE',
    updatedAtMs: Date.now(),
  };
}

export function getStudentRoleplayStatus(
  state: ClassroomRoleplayState | null | undefined,
  uid: string,
): {
  assignedRole: TutorRoleplayRole | null;
  isMyTurn: boolean;
  queuePosition: number;
  currentLine: TutorRoleplayLine | null;
} {
  if (!state || !uid) {
    return { assignedRole: null, isMyTurn: false, queuePosition: -1, currentLine: null };
  }
  const assignedEntry = Object.entries(state.assignments || {}).find(([, assignedUid]) => assignedUid === uid);
  const assignedRole = assignedEntry
    ? state.roles.find((r) => r.id === assignedEntry[0]) || null
    : null;
  const queueIdx = (state.turnQueue || []).findIndex((q) => q.uid === uid);
  const currentLine = state.lines[state.activeLineIndex] || null;
  return {
    assignedRole,
    isMyTurn: state.status === 'ACTIVE' && state.activeTurnUid === uid,
    queuePosition: queueIdx >= 0 ? queueIdx + 1 : -1,
    currentLine,
  };
}

/** Add a student to the live quiz turn queue (idempotent). */
export function enqueueQuizTurnParticipant(
  state: ClassroomQuizState,
  entry: ClassroomQuizTurnEntry,
): ClassroomQuizState {
  const uid = String(entry.uid || '').trim().slice(0, 128);
  if (!uid) return state;
  if (state.queue.some((q) => q.uid === uid)) return state;
  if (state.queue.length >= MAX_ROLEPLAY_QUEUE) return state;
  const cleanEntry: ClassroomQuizTurnEntry = {
    uid,
    displayName: String(entry.displayName || 'Student').trim().slice(0, 50) || 'Student',
  };
  const nextQueue = [...state.queue, cleanEntry];
  return {
    ...state,
    queue: nextQueue,
    activeTurnUid: state.activeTurnUid || cleanEntry.uid,
  };
}

/** Remove a student from the live quiz turn queue, keeping activeTurnUid valid. */
export function removeQuizTurnParticipant(
  state: ClassroomQuizState,
  uid: string,
): ClassroomQuizState {
  const cleanUid = String(uid || '').trim();
  const nextQueue = state.queue.filter((q) => q.uid !== cleanUid);
  if (nextQueue.length === state.queue.length) return state;
  const nextActive =
    state.activeTurnUid === cleanUid ? nextQueue[0]?.uid || '' : state.activeTurnUid;
  return {
    ...state,
    queue: nextQueue,
    activeTurnUid: nextActive,
  };
}

/** Advance live quiz turn (rotates active student in queue and optionally moves to next question). */
export function advanceQuizTurn(
  state: ClassroomQuizState,
  opts?: { advanceQuestion?: boolean; nowMs?: number },
): ClassroomQuizState {
  const nowMs = opts?.nowMs ?? Date.now();
  const total = Math.max(1, state.totalQuestions || 1);
  let nextQuestionIndex = state.questionIndex;
  let nextRevealed = opts?.advanceQuestion ? false : state.revealed;
  if (opts?.advanceQuestion) {
    nextQuestionIndex = Math.min(total - 1, Math.max(0, state.questionIndex) + 1);
    nextRevealed = false;
  }
  let nextActiveUid = state.activeTurnUid;
  if (state.queue.length > 0) {
    const curIdx = state.queue.findIndex((q) => q.uid === state.activeTurnUid);
    nextActiveUid = state.queue[(curIdx + 1) % state.queue.length].uid;
  }
  return {
    ...state,
    questionIndex: nextQuestionIndex,
    activeTurnUid: nextActiveUid,
    turnStartedAtMs: nowMs,
    revealed: nextRevealed,
  };
}

/** Sanitize a roleId -> studentUid map against a roleplay's roles (and optional approved student UIDs). */
export function sanitizeRoleplayAssignments(
  roles: TutorRoleplayRole[],
  raw: Record<string, string> | null | undefined,
  allowedStudentUids?: Set<string>,
): Record<string, string> {
  if (!raw || typeof raw !== 'object') return {};
  const validRoleIds = new Set(roles.map((r) => r.id));
  const usedStudents = new Set<string>();
  const out: Record<string, string> = {};
  for (const role of roles) {
    if (!validRoleIds.has(role.id)) continue;
    const uid = String(raw[role.id] || '').trim().slice(0, 128);
    if (!uid) continue;
    if (allowedStudentUids && !allowedStudentUids.has(uid)) continue;
    if (usedStudents.has(uid)) continue;
    usedStudents.add(uid);
    out[role.id] = uid;
  }
  return out;
}

/** Derive saved roleplay role assignments for a specific student across chamber roleplays. */
export function extractStudentRoleAssignments(
  roleplays: TutorRoleplay[],
  studentUid: string,
): TutorRoleplayAssignmentEntry[] {
  if (!studentUid) return [];
  const out: TutorRoleplayAssignmentEntry[] = [];
  for (const rp of roleplays) {
    const map = rp.assignedStudents;
    if (!map) continue;
    for (const role of rp.roles) {
      if (map[role.id] === studentUid) {
        out.push({
          roleplayId: rp.id,
          roleplayTitle: rp.title,
          roleId: role.id,
          roleName: role.name,
          assignedAtMs: rp.updatedAtMs || rp.createdAtMs || Date.now(),
        });
        break;
      }
    }
  }
  return out.slice(0, 50);
}

/** Filter and sort chamber lessons by search query, completion/status filter, and orderIndex. */
export function filterAndSortChamberLessons(
  lessons: TutorLesson[],
  completedIds: string[],
  opts: {
    search?: string;
    filter?: 'ALL' | 'PUBLISHED' | 'DRAFT' | 'COMPLETED' | 'INCOMPLETE';
  } = {},
): TutorLesson[] {
  const q = String(opts.search || '').trim().toLowerCase();
  const filter = opts.filter || 'ALL';
  const doneSet = new Set(completedIds);

  return [...lessons]
    .filter((lesson) => {
      if (filter === 'PUBLISHED' && lesson.status !== 'PUBLISHED') return false;
      if (filter === 'DRAFT' && lesson.status !== 'DRAFT') return false;
      if (filter === 'COMPLETED' && !doneSet.has(lesson.id)) return false;
      if (filter === 'INCOMPLETE' && doneSet.has(lesson.id)) return false;
      if (!q) return true;
      const haystack = `${lesson.title} ${lesson.summary} ${lesson.bodyEn} ${lesson.bodyAr} ${(lesson.vocab || [])
        .map((v) => `${v.term} ${v.meaningAr}`)
        .join(' ')}`.toLowerCase();
      return haystack.includes(q);
    })
    .sort((a, b) => a.orderIndex - b.orderIndex || (a.createdAtMs || 0) - (b.createdAtMs || 0));
}

export interface BuiltInQuizQuestionDraft {
  questionType: 'MCQ' | 'TRUE_FALSE' | 'TYPE_ANSWER';
  prompt: string;
  options: string[];
  correctIndex: number;
  correctIndices?: number[];
  maxSelections?: number;
  acceptedAnswers?: string[];
  tip?: string;
}

/** Validate and normalize a built-in Chamber quiz draft into Firestore-safe QuizQuestion objects. */
export function sanitizeBuiltInQuizDraft(input: {
  title: string;
  topic?: string;
  language: 'EN' | 'AR';
  cefrLevel?: string;
  maxAttempts?: number;
  dueDateKey?: string;
  linkedLessonId?: string;
  questions: BuiltInQuizQuestionDraft[];
}):
  | {
      ok: true;
      title: string;
      topic: string;
      language: 'EN' | 'AR';
      cefrLevel: 'A1' | 'A2' | 'B1' | 'B2';
      maxAttempts: number;
      dueDateKey: string;
      linkedLessonId: string;
      questions: QuizQuestion[];
    }
  | { ok: false; error: string } {
  const title = String(input.title || '').trim().slice(0, 80);
  if (title.length < 2) {
    return { ok: false, error: 'Quiz title must be at least 2 characters.' };
  }
  const language: 'EN' | 'AR' = input.language === 'AR' ? 'AR' : 'EN';
  const rawCefr = String(input.cefrLevel || 'B1').toUpperCase();
  const cefrLevel: 'A1' | 'A2' | 'B1' | 'B2' =
    language === 'AR'
      ? 'B1'
      : rawCefr === 'A1' || rawCefr === 'A2' || rawCefr === 'B1' || rawCefr === 'B2'
      ? rawCefr
      : 'B1';
  const topic = String(input.topic || '').trim().slice(0, 60) || (language === 'AR' ? 'اختبار القاعة' : 'Chamber Quiz');
  const maxAttempts = Math.max(1, Math.min(20, Math.round(Number(input.maxAttempts) || 3)));
  const rawDue = String(input.dueDateKey || '').trim();
  const dueDateKey = /^\d{4}-\d{2}-\d{2}$/.test(rawDue) ? rawDue : '';
  const linkedLessonId = String(input.linkedLessonId || '').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);

  const normalized: QuizQuestion[] = [];
  for (let i = 0; i < (input.questions || []).length && normalized.length < 60; i += 1) {
    const q = input.questions[i];
    const prompt = String(q?.prompt || '').trim().slice(0, 260);
    if (!prompt) {
      return { ok: false, error: `Question ${i + 1} needs a prompt.` };
    }
    const tip = String(q?.tip || '').trim().slice(0, 200);
    if (q.questionType === 'TYPE_ANSWER') {
      const accepted = (q.acceptedAnswers || [])
        .map((a) => String(a || '').trim().slice(0, 100))
        .filter(Boolean);
      if (accepted.length === 0) {
        return { ok: false, error: `Question ${i + 1} needs at least one accepted answer.` };
      }
      normalized.push({
        type: 'TYPE_ANSWER',
        prompt,
        options: [accepted[0]],
        correctIndex: 0,
        acceptedAnswers: accepted.slice(0, 8),
        ...(tip ? { tip } : {}),
      });
    } else if (q.questionType === 'TRUE_FALSE') {
      const tfOptions =
        language === 'AR' ? ['صح', 'خطأ'] : ['True', 'False'];
      const correctIndex = Number(q.correctIndex) === 1 ? 1 : 0;
      normalized.push({
        type: 'TRUE_FALSE',
        prompt,
        options: tfOptions,
        correctIndex,
        ...(tip ? { tip } : {}),
      });
    } else {
      const options = (q.options || [])
        .map((o) => String(o || '').trim().slice(0, 140))
        .filter(Boolean)
        .slice(0, 4);
      if (options.length < 2) {
        return { ok: false, error: `Question ${i + 1} needs at least 2 answer options.` };
      }
      const correctIndex = Math.max(0, Math.min(options.length - 1, Math.round(Number(q.correctIndex) || 0)));
      const maxSelections = Math.max(
        1,
        Math.min(options.length, Math.round(Number(q.maxSelections) || 1)),
      );
      const rawCorrectList = Array.isArray(q.correctIndices) && q.correctIndices.length > 0
        ? Array.from(
            new Set(
              q.correctIndices
                .map((n) => Math.round(Number(n)))
                .filter((n) => Number.isFinite(n) && n >= 0 && n < options.length),
            ),
          ).sort((a, b) => a - b)
        : [correctIndex];
      const correctIndices =
        maxSelections > 1
          ? (rawCorrectList.length > 0 ? rawCorrectList.slice(0, maxSelections) : [correctIndex])
          : undefined;
      normalized.push({
        type: 'MULTIPLE_CHOICE',
        prompt,
        options,
        correctIndex: correctIndices ? correctIndices[0] : correctIndex,
        ...(maxSelections > 1 ? { maxSelections, correctIndices } : {}),
        ...(tip ? { tip } : {}),
      });
    }
  }

  if (normalized.length === 0) {
    return { ok: false, error: 'Add at least 1 question.' };
  }

  return {
    ok: true,
    title,
    topic,
    language,
    cefrLevel,
    maxAttempts,
    dueDateKey,
    linkedLessonId,
    questions: normalized,
  };
}

export interface UnifiedStudentRecordSummary {
  studentUid: string;
  displayName: string;
  role: TutorMemberRole;
  statusTag: TutorStudentRecordStatus;
  tutorNotes: string;
  attendanceCount: number;
  completedLessonIds: string[];
  lessonsCompleted: number;
  lessonsTotal: number;
  lessonsPct: number;
  quizAttemptsCount: number;
  quizzesAttempted: number;
  quizzesTotal: number;
  avgQuizAccuracyPct: number | null;
  bestQuizAccuracyPct: number | null;
  totalPoints: number;
  assignedRoleplayRoles: TutorRoleplayAssignmentEntry[];
  lastSessionAtMs: number;
  updatedAtMs: number;
  hasSavedRecord: boolean;
}

/** Combine live chamber data with persisted tutor_student_records docs into unified summaries. */
export function buildStudentRecordSummary(params: {
  student: TutorEnrollment;
  lessons: TutorLesson[];
  quizzes: TutorQuiz[];
  submissions: TutorQuizSubmission[];
  roleplays: TutorRoleplay[];
  savedRecord?: TutorStudentRecord | null;
}): UnifiedStudentRecordSummary {
  const { student, lessons, quizzes, submissions, roleplays, savedRecord } = params;
  const publishedLessons = lessons.filter((l) => l.status === 'PUBLISHED');
  const publishedLessonIds = new Set(publishedLessons.map((l) => l.id));
  const publishedQuizzes = quizzes.filter((q) => q.status === 'PUBLISHED');
  const publishedQuizIds = new Set(publishedQuizzes.map((q) => q.id));

  const completedIds = Array.from(
    new Set([...(student.completedLessonIds || []), ...(savedRecord?.completedLessonIds || [])]),
  ).filter((id) => publishedLessonIds.has(id));

  const studentSubs = submissions.filter(
    (sub) => sub.studentUid === student.memberUid && publishedQuizIds.has(sub.quizId),
  );
  const bestByQuiz = new Map<string, TutorQuizSubmission>();
  for (const sub of studentSubs) {
    const prev = bestByQuiz.get(sub.quizId);
    if (!prev || sub.accuracyPct > prev.accuracyPct || (sub.accuracyPct === prev.accuracyPct && sub.score > prev.score)) {
      bestByQuiz.set(sub.quizId, sub);
    }
  }
  const bestList = Array.from(bestByQuiz.values());
  const avgQuizAccuracyPct =
    bestList.length > 0
      ? Math.round(bestList.reduce((sum, s) => sum + s.accuracyPct, 0) / bestList.length)
      : savedRecord?.avgQuizAccuracyPct ?? null;
  const bestQuizAccuracyPct =
    studentSubs.length > 0
      ? Math.max(...studentSubs.map((s) => s.accuracyPct))
      : savedRecord?.bestQuizAccuracyPct ?? null;
  const totalPoints = bestList.reduce((sum, s) => sum + s.score, 0);

  const liveAssigned = extractStudentRoleAssignments(roleplays, student.memberUid);
  const mergedAssigned =
    liveAssigned.length > 0 ? liveAssigned : savedRecord?.assignedRoleplayRoles || [];

  const lessonsTotal = publishedLessons.length;
  const lessonsCompleted = completedIds.length;

  return {
    studentUid: student.memberUid,
    displayName: student.displayName || savedRecord?.studentName || 'Student',
    role: student.role,
    statusTag: savedRecord?.statusTag || 'NEW',
    tutorNotes: savedRecord?.tutorNotes || '',
    attendanceCount: savedRecord?.attendanceCount || 0,
    completedLessonIds: completedIds,
    lessonsCompleted,
    lessonsTotal,
    lessonsPct: lessonsTotal > 0 ? Math.round((lessonsCompleted / lessonsTotal) * 100) : 0,
    quizAttemptsCount: Math.max(studentSubs.length, savedRecord?.quizAttemptsCount || 0),
    quizzesAttempted: bestList.length,
    quizzesTotal: publishedQuizzes.length,
    avgQuizAccuracyPct,
    bestQuizAccuracyPct,
    totalPoints,
    assignedRoleplayRoles: mergedAssigned,
    lastSessionAtMs: savedRecord?.lastSessionAtMs || 0,
    updatedAtMs: savedRecord?.updatedAtMs || student.updatedAtMs || 0,
    hasSavedRecord: Boolean(savedRecord),
  };
}

/** Format a plain-text report for copying or sharing a tutor-student record. */
export function formatStudentRecordSummaryText(
  chamberTitle: string,
  record: UnifiedStudentRecordSummary,
  isArabic: boolean,
): string {
  const statusMap: Record<TutorStudentRecordStatus, string> = isArabic
    ? { NEW: 'جديد', ON_TRACK: 'على المسار', STAR: 'متميّز', NEEDS_SUPPORT: 'يحتاج دعماً' }
    : { NEW: 'New', ON_TRACK: 'On Track', STAR: 'Star Learner', NEEDS_SUPPORT: 'Needs Support' };
  const rolesLine = record.assignedRoleplayRoles.length
    ? record.assignedRoleplayRoles.map((r) => `${r.roleplayTitle}: ${r.roleName}`).join(' | ')
    : isArabic
    ? 'لا توجد أدوار معيّنة'
    : 'None assigned';

  if (isArabic) {
    return [
      `سجل الطالب — ${record.displayName} (${chamberTitle})`,
      `الحالة: ${statusMap[record.statusTag]}`,
      `الحضور: ${record.attendanceCount} جلسة`,
      `الدروس المكتملة: ${record.lessonsCompleted}/${record.lessonsTotal} (${record.lessonsPct}%)`,
      `الاختبارات: ${record.quizzesAttempted}/${record.quizzesTotal} (متوسط الدقة: ${record.avgQuizAccuracyPct === null ? '—' : `${record.avgQuizAccuracyPct}%`})`,
      `أدوار تمثيل الأدوار: ${rolesLine}`,
      record.tutorNotes ? `ملاحظات المعلم: ${record.tutorNotes}` : '',
    ]
      .filter(Boolean)
      .join('\n');
  }

  return [
    `Student Record — ${record.displayName} (${chamberTitle})`,
    `Status: ${statusMap[record.statusTag]}`,
    `Attendance: ${record.attendanceCount} sessions`,
    `Lessons: ${record.lessonsCompleted}/${record.lessonsTotal} (${record.lessonsPct}%)`,
    `Quizzes: ${record.quizzesAttempted}/${record.quizzesTotal} (Avg accuracy: ${record.avgQuizAccuracyPct === null ? '—' : `${record.avgQuizAccuracyPct}%`})`,
    `Assigned Roleplay Roles: ${rolesLine}`,
    record.tutorNotes ? `Tutor Notes: ${record.tutorNotes}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export const SPEAKING_ONSET_LEVEL = 0.06;
export const SPEAKING_HOLD_MS = 400;
export const SPEAKING_SAMPLE_INTERVAL_MS = 160;

export interface SpeakingTransitionResult {
  speaking: boolean;
  changed: boolean;
  lastVoiceAtMs: number;
}

/**
 * Evaluate local speaking state with instant onset and a short quiet hold
 * to eliminate multi-second indicator lag and syllable flicker.
 */
export function evaluateSpeakingTransition(params: {
  muted: boolean;
  level: number;
  wasSpeaking: boolean;
  lastVoiceAtMs: number;
  nowMs: number;
  threshold?: number;
  holdMs?: number;
}): SpeakingTransitionResult {
  const {
    muted,
    level,
    wasSpeaking,
    lastVoiceAtMs,
    nowMs,
    threshold = SPEAKING_ONSET_LEVEL,
    holdMs = SPEAKING_HOLD_MS,
  } = params;

  if (muted) {
    return {
      speaking: false,
      changed: wasSpeaking,
      lastVoiceAtMs: 0,
    };
  }

  const safeLevel = Number.isFinite(level) ? level : 0;
  if (safeLevel >= threshold) {
    return {
      speaking: true,
      changed: !wasSpeaking,
      lastVoiceAtMs: nowMs,
    };
  }

  if (wasSpeaking && lastVoiceAtMs > 0 && nowMs - lastVoiceAtMs < holdMs) {
    return {
      speaking: true,
      changed: false,
      lastVoiceAtMs,
    };
  }

  return {
    speaking: false,
    changed: wasSpeaking,
    lastVoiceAtMs: 0,
  };
}

/** Extract clean, human-readable bilingual text from raw Firestore or HTTP/WS errors. */
export function formatTutorChamberError(
  err: unknown,
  isArabic: boolean,
  fallback?: string,
  options?: { isManager?: boolean; context?: 'MEMBERSHIPS' | 'JOIN_LOOKUP' | 'JOIN_REQUEST' | 'CLASSROOM' },
): string {
  const defaultFallback =
    fallback ||
    (isArabic
      ? 'حدث خطأ أثناء المزامنة. حاول مرة أخرى.'
      : 'Something went wrong while syncing. Please try again.');

  let rawCode = '';
  let rawMessage = '';

  if (err && typeof err === 'object') {
    const rec = err as { code?: unknown; message?: unknown; error?: unknown };
    if (typeof rec.code === 'string') rawCode = rec.code;
    if (typeof rec.message === 'string') rawMessage = rec.message;
    else if (typeof rec.error === 'string') rawMessage = rec.error;
  } else if (typeof err === 'string') {
    rawMessage = err;
  }

  // Unwrap JSON error strings produced by handleFirestoreError
  if (rawMessage.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(rawMessage) as { error?: unknown; code?: unknown };
      if (typeof parsed.code === 'string' && !rawCode) rawCode = parsed.code;
      if (typeof parsed.error === 'string') rawMessage = parsed.error;
    } catch {
      // Keep original rawMessage if not valid JSON
    }
  }

  const combined = `${rawCode} ${rawMessage}`.toLowerCase();

  if (
    combined.includes('permission-denied') ||
    combined.includes('missing or insufficient permissions') ||
    combined.includes('forbidden') ||
    combined.includes('not_enrolled')
  ) {
    if (options?.isManager) {
      return isArabic
        ? 'تم رفض هذا الإجراء أو مزامنة جزء من بيانات القاعة. أعد المحاولة أو حدّث الصفحة.'
        : 'Firestore blocked this classroom action or sync. Retry or refresh — your tutor role is active.';
    }
    if (options?.context === 'MEMBERSHIPS') {
      return isArabic
        ? 'تعذّر تحميل قائمة قاعاتك الآن بسبب صلاحيات قاعدة البيانات. حدّث الصفحة أو أعد تسجيل الدخول.'
        : 'Could not load your classrooms due to database permissions. Refresh or sign in again.';
    }
    if (options?.context === 'JOIN_LOOKUP') {
      return isArabic
        ? 'تعذّر التحقق من رمز الانضمام الآن بسبب صلاحيات قاعدة البيانات. حاول مرة أخرى.'
        : 'Could not verify this join code due to database permissions. Please try again.';
    }
    if (options?.context === 'JOIN_REQUEST') {
      return isArabic
        ? 'تعذّر إرسال طلب الانضمام الآن. تحقق من الرمز وحالة تسجيل دخولك ثم أعد المحاولة.'
        : 'Could not submit your join request right now. Check the code and your sign-in, then try again.';
    }
    return isArabic
      ? 'ليس لديك صلاحية للوصول إلى هذه القاعة أو لم تتم الموافقة على انضمامك بعد.'
      : 'You do not have access to this classroom yet. Ask the tutor to approve your enrollment.';
  }

  if (combined.includes('pending_approval')) {
    return isArabic
      ? 'طلب انضمامك ما زال بانتظار موافقة المعلم.'
      : 'Your join request is still waiting for tutor approval.';
  }

  if (
    combined.includes('unauthenticated') ||
    combined.includes('unauthorized') ||
    combined.includes('sign in with google')
  ) {
    return isArabic
      ? 'انتهت جلسة تسجيل الدخول. يرجى تسجيل الدخول مرة أخرى.'
      : 'Your sign-in session expired. Please sign in again.';
  }

  if (
    combined.includes('not-found') ||
    combined.includes('no document to update') ||
    combined.includes('chamber_unavailable')
  ) {
    return isArabic
      ? 'تعذّر العثور على القاعة المطلوبة أو ربما تم حذفها.'
      : 'This classroom could not be found or may have been removed.';
  }

  if (
    combined.includes('unavailable') ||
    combined.includes('failed to fetch') ||
    combined.includes('network') ||
    combined.includes('offline') ||
    combined.includes('auth_check_failed') ||
    combined.includes('timed out')
  ) {
    return isArabic
      ? 'تعذّر الاتصال بالخادم الآن. تحقق من اتصالك بالإنترنت وأعد المحاولة.'
      : 'Could not reach the server right now. Check your connection and retry.';
  }

  if (combined.includes('failed-precondition') || combined.includes('requires an index')) {
    return isArabic
      ? 'يلزم تحديث إعدادات المزامنة للقاعة. حاول مرة أخرى بعد لحظات.'
      : 'Classroom sync could not complete right now. Please try again in a moment.';
  }

  const trimmed = rawMessage.trim();
  if (trimmed && trimmed.length <= 160 && !trimmed.startsWith('{') && !trimmed.includes('firestore/')) {
    return trimmed;
  }
  return defaultFallback;
}

const FATAL_CLASSROOM_WS_ERROR_CODES = new Set([
  'FORBIDDEN',
  'PENDING_APPROVAL',
  'NOT_FOUND',
  'ROOM_CLOSED',
  'INVALID_ROOM',
  'ROOM_MISMATCH',
]);

/** Determine whether a server WebSocket error should stop automatic reconnect loops. */
export function isFatalClassroomWsErrorCode(code: string): boolean {
  return FATAL_CLASSROOM_WS_ERROR_CODES.has(String(code || '').trim().toUpperCase());
}

/**
 * Only attach protected classroom subcollection listeners once the user is
 * confirmed to be the chamber owner or an approved member.
 */
export function shouldAttachChamberContentListeners(params: {
  isSignedIn: boolean;
  chamberId: string | null;
  isOwner: boolean;
  pointerStatus?: TutorEnrollmentStatus | null;
  enrollmentStatus?: TutorEnrollmentStatus | null;
}): boolean {
  if (!params.isSignedIn || !params.chamberId) return false;
  if (params.isOwner) return true;
  if (params.enrollmentStatus === 'APPROVED') return true;
  if (params.pointerStatus === 'APPROVED' && params.enrollmentStatus !== 'DECLINED' && params.enrollmentStatus !== 'REMOVED' && params.enrollmentStatus !== 'PENDING') {
    return true;
  }
  return false;
}

/** Classify Agora last-mile uplink/downlink quality (0..6) and RTT into a concise status. */
export function classifyAudioNetworkQuality(
  uplink: number,
  downlink: number,
  rttMs: number,
): AudioQualityLevel {
  const up = Number.isFinite(uplink) ? Math.max(0, Math.min(6, Math.round(uplink))) : 0;
  const down = Number.isFinite(downlink) ? Math.max(0, Math.min(6, Math.round(downlink))) : 0;
  const rtt = Number.isFinite(rttMs) ? Math.max(0, Math.round(rttMs)) : 0;
  const worst = Math.max(up, down);
  if (worst === 0 && rtt === 0) return 'UNKNOWN';
  if (worst >= 4 || rtt >= 350) return 'POOR';
  if (worst === 3 || rtt >= 180) return 'FAIR';
  return 'GOOD';
}

/** Format elapsed live session duration as a concise bilingual label. */
export function formatSessionDuration(
  startedAtMs: number,
  endedAtMs: number,
  isArabic: boolean,
): string {
  const totalSec = Math.max(0, Math.round(((endedAtMs || Date.now()) - (startedAtMs || 0)) / 1000));
  if (!startedAtMs || totalSec < 60) {
    return isArabic ? 'أقل من دقيقة' : '< 1 min';
  }
  const mins = Math.floor(totalSec / 60);
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  if (hours > 0) {
    return isArabic
      ? remMins > 0 ? `${hours} س ${remMins} د` : `${hours} س`
      : remMins > 0 ? `${hours}h ${remMins}m` : `${hours}h`;
  }
  return isArabic ? `${mins} دقيقة` : `${mins} min`;
}

/** Build a shareable plain-text recap for a completed live classroom session. */
export function formatLiveSessionRecapText(
  chamberTitle: string,
  recap: Pick<
    LiveSessionRecapPayload,
    'title' | 'startedAtMs' | 'endedAtMs' | 'attendeeNames' | 'sharedNotes' | 'updatedStudentCount'
  >,
  isArabic: boolean,
): string {
  const duration = formatSessionDuration(recap.startedAtMs, recap.endedAtMs, isArabic);
  const attendeesLine = recap.attendeeNames.length > 0 ? recap.attendeeNames.join(', ') : isArabic ? 'لا يوجد' : 'None';
  const notesSnippet = recap.sharedNotes.trim();
  if (isArabic) {
    return [
      `ملخص الجلسة — ${recap.title} (${chamberTitle})`,
      `المدة: ${duration}`,
      `الحضور (${recap.attendeeNames.length}): ${attendeesLine}`,
      recap.updatedStudentCount > 0 ? `تم تحديث حضور ${recap.updatedStudentCount} طالب تلقائياً في السجلات.` : '',
      notesSnippet ? `الملاحظات:\n${notesSnippet}` : '',
    ]
      .filter(Boolean)
      .join('\n');
  }
  return [
    `Session Recap — ${recap.title} (${chamberTitle})`,
    `Duration: ${duration}`,
    `Attendees (${recap.attendeeNames.length}): ${attendeesLine}`,
    recap.updatedStudentCount > 0
      ? `Auto-updated attendance for ${recap.updatedStudentCount} ${recap.updatedStudentCount === 1 ? 'student' : 'students'} in Student Records.`
      : '',
    notesSnippet ? `Shared Notes:\n${notesSnippet}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export interface AttendanceUpdateTarget {
  studentUid: string;
  studentName: string;
  existingRecord: TutorStudentRecord | null;
  nextAttendanceCount: number;
  completedLessonIds: string[];
}

/**
 * Determine which approved students should have their Student Record attendance
 * auto-incremented when a tutor ends a live session.
 */
export function computeAttendanceUpdateTargets(params: {
  roster: TutorEnrollment[];
  existingRecords: TutorStudentRecord[];
  attendeeUids: Iterable<string>;
}): AttendanceUpdateTarget[] {
  const joinedSet = new Set(Array.from(params.attendeeUids).map((id) => String(id || '').trim()).filter(Boolean));
  const recordByUid = new Map(params.existingRecords.map((r) => [r.studentUid, r]));
  const targets: AttendanceUpdateTarget[] = [];

  for (const member of params.roster) {
    if (member.status !== 'APPROVED' || member.role !== 'STUDENT') continue;
    if (!joinedSet.has(member.memberUid)) continue;
    const existingRecord = recordByUid.get(member.memberUid) || null;
    const prevCount = Math.max(0, Math.min(2000, Math.round(existingRecord?.attendanceCount || 0)));
    const mergedCompleted = Array.from(
      new Set([...(existingRecord?.completedLessonIds || []), ...(member.completedLessonIds || [])]),
    ).slice(0, 100);
    targets.push({
      studentUid: member.memberUid,
      studentName: (member.displayName || existingRecord?.studentName || 'Student').trim().slice(0, 60) || 'Student',
      existingRecord,
      nextAttendanceCount: Math.min(2000, prevCount + 1),
      completedLessonIds: mergedCompleted,
    });
  }

  return targets;
}

const VALID_STARTER_GAME_KINDS = new Set<TutorGameKind>([
  'VOCAB_MATCH',
  'WORD_SCRAMBLE',
  'SPEED_BLITZ',
  'MISSING_WORD',
]);

/**
 * Strictly sanitize AI-generated chamber starter pack JSON so it always satisfies
 * Firestore security rules before batch saving draft lesson, quiz, and game docs.
 */
export function sanitizeStarterPack(
  raw: unknown,
  options: {
    topic: string;
    languageMode: TutorLanguageMode;
    cefrLevel: string;
    preferredGameKind?: TutorGameKind;
  },
): TutorStarterPackDraft | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, any>;
  const safeCefr = ['A1', 'A2', 'B1', 'B2'].includes(String(options.cefrLevel || '').toUpperCase())
    ? String(options.cefrLevel).toUpperCase()
    : 'B1';
  const fallbackTitle = options.topic.trim().slice(0, 80) || 'Starter Lesson';
  const langMode: TutorLanguageMode =
    options.languageMode === 'AR' || options.languageMode === 'BILINGUAL' ? options.languageMode : 'EN';
  const quizLang: 'EN' | 'AR' = langMode === 'AR' ? 'AR' : 'EN';

  const rawLesson = obj.lesson && typeof obj.lesson === 'object' ? (obj.lesson as Record<string, any>) : {};
  const lessonTitle = String(rawLesson.title || fallbackTitle).trim().slice(0, 100) || fallbackTitle;
  const lessonSummary = String(rawLesson.summary || '').trim().slice(0, 300);
  const bodyEn = String(rawLesson.bodyEn || '').trim().slice(0, 8000);
  const bodyAr = String(rawLesson.bodyAr || '').trim().slice(0, 8000);

  const rawVocab = Array.isArray(rawLesson.vocab) ? rawLesson.vocab : [];
  const vocab = rawVocab
    .filter((v): v is Record<string, any> => Boolean(v && typeof v === 'object'))
    .map((v) => ({
      term: String(v.term || '').trim().slice(0, 60),
      meaningAr: String(v.meaningAr || '').trim().slice(0, 80),
      example: String(v.example || '').trim().slice(0, 180),
    }))
    .filter((v) => v.term.length > 0)
    .slice(0, 12);

  if (vocab.length < 2) return null;

  const rawQuiz = obj.quiz && typeof obj.quiz === 'object' ? (obj.quiz as Record<string, any>) : {};
  const quizTitle =
    String(rawQuiz.title || `${lessonTitle} Quiz`).trim().slice(0, 80) || `${fallbackTitle} Quiz`;
  const rawQuestions = Array.isArray(rawQuiz.questions) ? rawQuiz.questions : [];
  const questions: QuizQuestion[] = [];
  for (let i = 0; i < rawQuestions.length && questions.length < 15; i += 1) {
    const q = rawQuestions[i] as Record<string, any> | null;
    if (!q || typeof q !== 'object') continue;
    const prompt = String(q.prompt || '').trim().slice(0, 260);
    if (prompt.length < 4) continue;
    const rawOpts = Array.isArray(q.options) ? q.options.map((o) => String(o || '').trim().slice(0, 120)).filter(Boolean) : [];
    const isTf = String(q.type || '').toUpperCase() === 'TRUE_FALSE' && rawOpts.length === 2;
    const optionsList = isTf ? rawOpts.slice(0, 2) : rawOpts.slice(0, 4);
    if (optionsList.length < 2) continue;
    const rawIdx = Number(q.correctIndex);
    const correctIndex = Number.isInteger(rawIdx) && rawIdx >= 0 && rawIdx < optionsList.length ? rawIdx : 0;
    const tip = String(q.explanation || q.tip || '').trim().slice(0, 220);
    questions.push({
      type: isTf ? 'TRUE_FALSE' : 'MULTIPLE_CHOICE',
      prompt,
      options: optionsList,
      correctIndex,
      ...(tip ? { tip } : {}),
      timeLimitSec: 20,
    });
  }
  if (questions.length === 0) return null;

  const rawGame = obj.game && typeof obj.game === 'object' ? (obj.game as Record<string, any>) : {};
  const gameTitle =
    String(rawGame.title || `${lessonTitle} Game`).trim().slice(0, 80) || `${fallbackTitle} Game`;
  const requestedKind = options.preferredGameKind || (String(rawGame.gameKind || '').toUpperCase() as TutorGameKind);
  const gameKind: TutorGameKind = VALID_STARTER_GAME_KINDS.has(requestedKind) ? requestedKind : 'VOCAB_MATCH';
  const rawPairs = Array.isArray(rawGame.pairs) ? rawGame.pairs : [];
  let pairs: TutorGamePair[] = rawPairs
    .filter((p): p is Record<string, any> => Boolean(p && typeof p === 'object'))
    .map((p) => ({
      term: String(p.term || '').trim().slice(0, 60),
      clue: String(p.clue || '').trim().slice(0, 140),
      ...(p.example ? { example: String(p.example).trim().slice(0, 160) } : {}),
    }))
    .filter((p) => p.term.length > 0 && p.clue.length > 0)
    .slice(0, 12);

  if (pairs.length < 2) {
    pairs = vocab
      .map((v) => ({
        term: v.term,
        clue: v.meaningAr || v.example || v.term,
        ...(v.example ? { example: v.example } : {}),
      }))
      .slice(0, 8);
  }

  return {
    lesson: {
      title: lessonTitle,
      summary: lessonSummary,
      bodyEn,
      bodyAr,
      vocab,
    },
    quiz: {
      title: quizTitle,
      topic: options.topic.trim().slice(0, 60),
      cefrLevel: safeCefr,
      language: quizLang,
      questions,
    },
    game: {
      title: gameTitle,
      gameKind,
      language: langMode,
      pairs,
      timeLimitSec: 90,
    },
  };
}




