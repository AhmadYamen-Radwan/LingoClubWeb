import type {
  AfterClassRecapDraft,
  ClassroomPlaylistItem,
  TutorHomeworkItem,
  TutorHomeworkKind,
  TutorLiveSession,
  TutorQuizSubmission,
} from '../types/tutor';

export const MAX_AFTER_CLASS_SUMMARY_LEN = 1200;
export const MAX_HOMEWORK_ITEMS = 8;
export const MAX_HOMEWORK_TITLE_LEN = 90;
export const MAX_HOMEWORK_INSTRUCTIONS_LEN = 260;
export const MAX_HOMEWORK_REF_ID_LEN = 128;
export const MAX_HOMEWORK_DUE_LEN = 10;

const VALID_HOMEWORK_KINDS = new Set<TutorHomeworkKind>([
  'LESSON',
  'QUIZ',
  'ROLEPLAY',
  'GAME',
  'UNKNOWN_WORDS',
  'PRACTICE',
]);

export function sanitizeAfterClassSummary(raw: unknown): string {
  return String(raw ?? '')
    .replace(/\r\n/g, '\n')
    .trim()
    .slice(0, MAX_AFTER_CLASS_SUMMARY_LEN);
}

export function sanitizeHomeworkKind(raw: unknown): TutorHomeworkKind {
  const upper = String(raw ?? 'PRACTICE').trim().toUpperCase() as TutorHomeworkKind;
  return VALID_HOMEWORK_KINDS.has(upper) ? upper : 'PRACTICE';
}

export function makeHomeworkId(prefix = 'hw'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function sanitizeHomeworkItem(raw: unknown, fallbackIndex = 0): TutorHomeworkItem | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const title = String(obj.title ?? '').trim().slice(0, MAX_HOMEWORK_TITLE_LEN);
  if (!title) return null;
  const rawId = String(obj.id ?? '').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  const dueRaw = String(obj.dueDateKey ?? '').trim().slice(0, MAX_HOMEWORK_DUE_LEN);
  const dueDateKey = /^\d{4}-\d{2}-\d{2}$/.test(dueRaw) ? dueRaw : '';
  const kind = sanitizeHomeworkKind(obj.kind);
  const rawRef = String(obj.refId ?? '').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, MAX_HOMEWORK_REF_ID_LEN);

  return {
    id: rawId || `hw_${fallbackIndex + 1}_${Math.random().toString(36).slice(2, 6)}`,
    kind,
    title,
    refId: kind === 'UNKNOWN_WORDS' || kind === 'PRACTICE' ? '' : rawRef,
    instructions: String(obj.instructions ?? '').trim().slice(0, MAX_HOMEWORK_INSTRUCTIONS_LEN),
    dueDateKey,
  };
}

export function sanitizeHomeworkItems(raw: unknown): TutorHomeworkItem[] {
  if (!Array.isArray(raw)) return [];
  const seenIds = new Set<string>();
  const out: TutorHomeworkItem[] = [];
  for (let i = 0; i < raw.length && out.length < MAX_HOMEWORK_ITEMS; i++) {
    const item = sanitizeHomeworkItem(raw[i], i);
    if (!item) continue;
    let id = item.id;
    if (seenIds.has(id)) {
      id = `${id.slice(0, 56)}_${i + 1}`;
    }
    seenIds.add(id);
    out.push({ ...item, id });
  }
  return out;
}

export interface ChamberContentRefSets {
  lessonIds: ReadonlySet<string>;
  quizIds: ReadonlySet<string>;
  roleplayIds: ReadonlySet<string>;
  gameIds: ReadonlySet<string>;
}

/**
 * Validates AI-generated after-class recap JSON and strips any homework refId
 * that does not exist in the chamber's real lessons, quizzes, roleplays, or games.
 */
export function validateAiRecapResponse(
  raw: unknown,
  refs: ChamberContentRefSets,
): AfterClassRecapDraft {
  const obj = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const summaryEn = String(obj.summaryEn ?? '').trim().slice(0, 550);
  const summaryAr = String(obj.summaryAr ?? '').trim().slice(0, 550);
  const keyTakeaways = Array.isArray(obj.keyTakeaways)
    ? obj.keyTakeaways
        .map((t) => String(t ?? '').trim().slice(0, 140))
        .filter(Boolean)
        .slice(0, 5)
    : [];

  const sanitizedRawHw = sanitizeHomeworkItems(obj.suggestedHomework ?? obj.homeworkItems);
  const homeworkItems: TutorHomeworkItem[] = sanitizedRawHw.map((item) => {
    let refId = item.refId;
    if (item.kind === 'LESSON' && refId && !refs.lessonIds.has(refId)) refId = '';
    if (item.kind === 'QUIZ' && refId && !refs.quizIds.has(refId)) refId = '';
    if (item.kind === 'ROLEPLAY' && refId && !refs.roleplayIds.has(refId)) refId = '';
    if (item.kind === 'GAME' && refId && !refs.gameIds.has(refId)) refId = '';
    return { ...item, refId };
  });

  return {
    summaryEn,
    summaryAr,
    keyTakeaways,
    homeworkItems,
  };
}

export function formatRecapSummaryBlock(draft: Pick<AfterClassRecapDraft, 'summaryEn' | 'summaryAr' | 'keyTakeaways'>, isArabic: boolean): string {
  const parts: string[] = [];
  if (isArabic) {
    if (draft.summaryAr) parts.push(draft.summaryAr);
    else if (draft.summaryEn) parts.push(draft.summaryEn);
    if (draft.summaryEn && draft.summaryAr) parts.push(draft.summaryEn);
  } else {
    if (draft.summaryEn) parts.push(draft.summaryEn);
    else if (draft.summaryAr) parts.push(draft.summaryAr);
    if (draft.summaryAr && draft.summaryEn) parts.push(draft.summaryAr);
  }
  if (draft.keyTakeaways.length > 0) {
    parts.push(draft.keyTakeaways.map((line) => `• ${line}`).join('\n'));
  }
  return sanitizeAfterClassSummary(parts.join('\n\n'));
}

export function isHomeworkItemComplete(
  item: TutorHomeworkItem,
  ctx: {
    completedLessonIds: ReadonlySet<string>;
    submittedQuizIds: ReadonlySet<string>;
    manualDoneIds: ReadonlySet<string>;
  },
): boolean {
  if (ctx.manualDoneIds.has(item.id)) return true;
  if (item.kind === 'LESSON' && item.refId && ctx.completedLessonIds.has(item.refId)) return true;
  if (item.kind === 'QUIZ' && item.refId && ctx.submittedQuizIds.has(item.refId)) return true;
  return false;
}

export function buildSubmittedQuizIdSet(submissions: TutorQuizSubmission[], studentUid: string): Set<string> {
  const set = new Set<string>();
  for (const sub of submissions) {
    if (!studentUid || sub.studentUid === studentUid) {
      if (sub.quizId) set.add(sub.quizId);
    }
  }
  return set;
}

export function getLatestSessionWithNextSteps(sessions: TutorLiveSession[]): TutorLiveSession | null {
  const ended = sessions
    .filter((s) => s.status === 'ENDED')
    .sort((a, b) => (b.endedAtMs || b.startedAtMs) - (a.endedAtMs || a.startedAtMs));
  return (
    ended.find(
      (s) =>
        Boolean(s.afterClassSummary && s.afterClassSummary.trim()) ||
        Boolean(s.homeworkItems && s.homeworkItems.length > 0),
    ) ||
    ended[0] ||
    null
  );
}

const HOMEWORK_DONE_KEY_PREFIX = 'lingoclub_hw_done_v1_';

export function loadLocalHomeworkDoneIds(chamberId: string, uid: string): string[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage || !chamberId || !uid) return [];
    const raw = window.localStorage.getItem(`${HOMEWORK_DONE_KEY_PREFIX}${chamberId}_${uid}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string').slice(0, 200) : [];
  } catch {
    return [];
  }
}

export function saveLocalHomeworkDoneIds(chamberId: string, uid: string, ids: string[]): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage || !chamberId || !uid) return;
    window.localStorage.setItem(
      `${HOMEWORK_DONE_KEY_PREFIX}${chamberId}_${uid}`,
      JSON.stringify(Array.from(new Set(ids)).slice(-200)),
    );
  } catch {
    // ignore storage errors
  }
}

export type LiveStageShortcutAction =
  | 'TOGGLE_MUTE'
  | 'TOGGLE_FOCUS'
  | 'TOGGLE_BOARD'
  | 'OPEN_POLL'
  | 'OPEN_TIMER'
  | 'OPEN_QUIZ'
  | 'OPEN_ROLEPLAY'
  | 'OPEN_GAME'
  | 'OPEN_SHORTCUTS'
  | 'EXIT_FOCUS'
  | 'SPOTLIGHT_PREV'
  | 'SPOTLIGHT_NEXT';

/**
 * Resolves single-key live classroom shortcuts when the user is not typing
 * inside a form field or interacting with an open modal dialog.
 */
export function resolveLiveStageShortcut(input: {
  key: string;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  isTyping: boolean;
  hasOpenModal: boolean;
  isManager: boolean;
  focusMode: boolean;
}): LiveStageShortcutAction | null {
  if (input.ctrlKey || input.metaKey || input.isTyping || input.hasOpenModal) return null;

  if (input.altKey) {
    if (!input.isManager) return null;
    if (input.key === 'ArrowLeft') return 'SPOTLIGHT_PREV';
    if (input.key === 'ArrowRight') return 'SPOTLIGHT_NEXT';
    return null;
  }

  if (input.key === 'Escape' && input.focusMode) return 'EXIT_FOCUS';
  if (input.key === '?') return 'OPEN_SHORTCUTS';

  const lower = input.key.toLowerCase();
  if (lower === 'm') return 'TOGGLE_MUTE';
  if (lower === 'f') return 'TOGGLE_FOCUS';

  if (!input.isManager) return null;
  if (lower === 'b') return 'TOGGLE_BOARD';
  if (lower === 'p') return 'OPEN_POLL';
  if (lower === 't') return 'OPEN_TIMER';
  if (lower === 'q') return 'OPEN_QUIZ';
  if (lower === 'r') return 'OPEN_ROLEPLAY';
  if (lower === 'g') return 'OPEN_GAME';
  return null;
}

export function getAdjacentSpotlightItemId(
  items: ClassroomPlaylistItem[],
  currentSpotlightId: string,
  direction: 'PREV' | 'NEXT',
): string | null {
  if (!items || items.length === 0) return null;
  const sorted = [...items].sort((a, b) => a.order - b.order);
  const idx = currentSpotlightId ? sorted.findIndex((it) => it.id === currentSpotlightId) : -1;
  if (direction === 'NEXT') {
    if (idx === -1) return sorted[0].id;
    return sorted[(idx + 1) % sorted.length].id;
  }
  if (idx === -1) return sorted[sorted.length - 1].id;
  return sorted[(idx - 1 + sorted.length) % sorted.length].id;
}
