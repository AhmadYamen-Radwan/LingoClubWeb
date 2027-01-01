import type { QuizQuestion, SlideAccent, SlideLayout } from '../types';
import type {
  ClassroomPlaylistAttachment,
  ClassroomPlaylistAttachmentType,
  ClassroomPlaylistItem,
  ClassroomPlaylistItemKind,
  ClassroomPlaylistSlide,
  ClassroomPlaylistStepTag,
  ClassroomQuizState,
  ClassroomQuizStudentResponse,
  ClassroomSpeakingAccess,
  UnknownWordEntry,
  UnknownWordStatus,
} from '../types/tutor';

export const MAX_PLAYLIST_ITEMS = 40;
export const MAX_PLAYLIST_TITLE_LENGTH = 100;
export const MAX_PLAYLIST_BODY_LENGTH = 8_000;
export const MAX_PLAYLIST_SPEAKER_LENGTH = 48;
export const MAX_PLAYLIST_URL_LENGTH = 1_000;
export const MAX_PLAYLIST_ATTACHMENTS = 12;
export const MAX_PLAYLIST_SLIDES = 30;
export const MAX_UNKNOWN_WORD_CONTEXT = 280;

const ALLOWED_KINDS = new Set<ClassroomPlaylistItemKind>([
  'TRANSCRIPT',
  'QUIZ',
  'SPEAKING',
  'NOTE',
  'ROLEPLAY',
  'GAME',
  'SLIDES',
  'MEDIA',
]);

const ALLOWED_STEP_TAGS = new Set<ClassroomPlaylistStepTag>([
  'WARMUP',
  'LEARN',
  'VOCAB',
  'PRACTICE',
  'QUIZ',
  'RECAP',
]);

const ALLOWED_ATTACHMENT_TYPES = new Set<ClassroomPlaylistAttachmentType>([
  'SLIDES',
  'PDF',
  'AUDIO',
  'VIDEO',
  'IMAGE',
  'DOC',
  'LINK',
  'FILE',
]);

const ALLOWED_SLIDE_LAYOUTS = new Set<SlideLayout>([
  'SPOTLIGHT',
  'KEY_TAKEAWAY',
  'VOCAB_CARD',
  'QUOTE',
]);

const ALLOWED_SLIDE_ACCENTS = new Set<SlideAccent>([
  'INDIGO',
  'MINT',
  'AMBER',
  'CORAL',
]);

const ALLOWED_SPEAKING_ACCESS = new Set<ClassroomSpeakingAccess>([
  'APPROVED_ONLY',
  'OPEN',
]);

export function sanitizeMediaUrl(raw: unknown): string {
  const trimmed = String(raw ?? '').trim().slice(0, MAX_PLAYLIST_URL_LENGTH);
  if (!trimmed) return '';
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

export function sanitizePlaylistAttachments(raw: unknown): ClassroomPlaylistAttachment[] {
  if (!Array.isArray(raw)) return [];
  const out: ClassroomPlaylistAttachment[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const obj = entry as Record<string, unknown>;
    const url = sanitizeMediaUrl(obj.url);
    if (!url) continue;
    const label = String(obj.label ?? '').trim().slice(0, 80) || 'Material';
    const rawType = String(obj.type ?? '').trim().toUpperCase() as ClassroomPlaylistAttachmentType;
    const clean: ClassroomPlaylistAttachment = { label, url };
    if (ALLOWED_ATTACHMENT_TYPES.has(rawType)) {
      clean.type = rawType;
    }
    out.push(clean);
    if (out.length >= MAX_PLAYLIST_ATTACHMENTS) break;
  }
  return out;
}

export function sanitizePlaylistSlides(raw: unknown): ClassroomPlaylistSlide[] {
  if (!Array.isArray(raw)) return [];
  const out: ClassroomPlaylistSlide[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const obj = entry as Record<string, unknown>;
    const title = String(obj.title ?? '').trim().slice(0, 120);
    const subtitle = String(obj.subtitle ?? '').trim().slice(0, 180);
    const body = String(obj.body ?? '').slice(0, 4_000);
    const arabicNote = String(obj.arabicNote ?? '').trim().slice(0, 800);
    const imageUrl = sanitizeMediaUrl(obj.imageUrl);
    const imageCaption = String(obj.imageCaption ?? '').trim().slice(0, 180);
    const notes = String(obj.notes ?? '').trim().slice(0, 1_500);
    const emoji = String(obj.emoji ?? '').trim().slice(0, 12);
    const rawLayout = String(obj.layout ?? '').trim().toUpperCase() as SlideLayout;
    const rawAccent = String(obj.accent ?? '').trim().toUpperCase() as SlideAccent;
    const bullets = Array.isArray(obj.bullets)
      ? obj.bullets
          .map((b) => String(b ?? '').trim().slice(0, 220))
          .filter(Boolean)
          .slice(0, 10)
      : [];

    if (!title && !subtitle && !body.trim() && !imageUrl && bullets.length === 0 && !arabicNote) {
      continue;
    }

    const clean: ClassroomPlaylistSlide = {};
    if (title) clean.title = title;
    if (subtitle) clean.subtitle = subtitle;
    if (body.trim()) clean.body = body;
    if (bullets.length > 0) clean.bullets = bullets;
    if (arabicNote) clean.arabicNote = arabicNote;
    if (imageUrl) clean.imageUrl = imageUrl;
    if (imageCaption) clean.imageCaption = imageCaption;
    if (notes) clean.notes = notes;
    if (emoji) clean.emoji = emoji;
    if (ALLOWED_SLIDE_LAYOUTS.has(rawLayout)) clean.layout = rawLayout;
    if (ALLOWED_SLIDE_ACCENTS.has(rawAccent)) clean.accent = rawAccent;
    out.push(clean);
    if (out.length >= MAX_PLAYLIST_SLIDES) break;
  }
  return out;
}

const ALLOWED_WORD_STATUS = new Set<UnknownWordStatus>([
  'UNKNOWN',
  'LEARNING',
  'MASTERED',
]);

export function sanitizePlaylistItemId(raw: unknown, fallback?: string): string {
  const clean = String(raw ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 64);
  if (clean.length >= 2) return clean;
  if (fallback) return fallback;
  return `pli_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function sanitizePlaylistItem(
  raw: unknown,
  fallbackOrder = 0,
  fallbackAuthorUid = '',
): ClassroomPlaylistItem | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const rawKind = String(obj.kind ?? '').toUpperCase() as ClassroomPlaylistItemKind;
  if (!ALLOWED_KINDS.has(rawKind)) return null;

  const title = String(obj.title ?? '').trim().slice(0, MAX_PLAYLIST_TITLE_LENGTH);
  if (!title) return null;

  const now = Date.now();
  const id = sanitizePlaylistItemId(obj.id);
  const body = String(obj.body ?? '').slice(0, MAX_PLAYLIST_BODY_LENGTH);
  const speaker = String(obj.speaker ?? '').trim().slice(0, MAX_PLAYLIST_SPEAKER_LENGTH);
  const refId = String(obj.refId ?? '').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  const rawAccess = String(obj.speakingAccess ?? 'APPROVED_ONLY').toUpperCase() as ClassroomSpeakingAccess;
  const speakingAccess: ClassroomSpeakingAccess = ALLOWED_SPEAKING_ACCESS.has(rawAccess)
    ? rawAccess
    : 'APPROVED_ONLY';
  const visibleToStudents =
    typeof obj.visibleToStudents === 'boolean' ? obj.visibleToStudents : false;
  const order = Number.isFinite(Number(obj.order))
    ? Math.max(0, Math.round(Number(obj.order)))
    : fallbackOrder;
  const createdByUid = String(obj.createdByUid ?? fallbackAuthorUid).trim().slice(0, 128);
  const createdAtMs = Number.isFinite(Number(obj.createdAtMs)) && Number(obj.createdAtMs) > 0
    ? Number(obj.createdAtMs)
    : now;
  const updatedAtMs = Number.isFinite(Number(obj.updatedAtMs)) && Number(obj.updatedAtMs) > 0
    ? Number(obj.updatedAtMs)
    : now;

  const item: ClassroomPlaylistItem = {
    id,
    kind: rawKind,
    title,
    visibleToStudents,
    order,
    createdByUid,
    createdAtMs,
    updatedAtMs,
  };
  if (body) item.body = body;
  if (speaker) item.speaker = speaker;
  if (refId) item.refId = refId;
  const lessonId = String(obj.lessonId ?? '').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  if (lessonId) item.lessonId = lessonId;
  const rawStepTag = String(obj.stepTag ?? '').trim().toUpperCase() as ClassroomPlaylistStepTag;
  if (ALLOWED_STEP_TAGS.has(rawStepTag)) item.stepTag = rawStepTag;
  const imageUrl = sanitizeMediaUrl(obj.imageUrl);
  if (imageUrl) item.imageUrl = imageUrl;
  const mediaCaption = String(obj.mediaCaption ?? '').trim().slice(0, 200);
  if (mediaCaption) item.mediaCaption = mediaCaption;
  const attachments = sanitizePlaylistAttachments(obj.attachments);
  if (attachments.length > 0) item.attachments = attachments;
  const slides = sanitizePlaylistSlides(obj.slides);
  if (slides.length > 0) item.slides = slides;
  if (rawKind === 'SPEAKING') item.speakingAccess = speakingAccess;
  return item;
}

export function sanitizePlaylistItems(raw: unknown): ClassroomPlaylistItem[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: ClassroomPlaylistItem[] = [];
  for (let i = 0; i < raw.length && out.length < MAX_PLAYLIST_ITEMS; i += 1) {
    const clean = sanitizePlaylistItem(raw[i], i);
    if (!clean || seen.has(clean.id)) continue;
    seen.add(clean.id);
    out.push(clean);
  }
  return out
    .sort((a, b) => a.order - b.order || a.createdAtMs - b.createdAtMs)
    .map((item, idx) => ({ ...item, order: idx }));
}

export function upsertPlaylistItem(
  items: ClassroomPlaylistItem[],
  incoming: ClassroomPlaylistItem,
): ClassroomPlaylistItem[] {
  const idx = items.findIndex((it) => it.id === incoming.id);
  if (idx >= 0) {
    const next = [...items];
    next[idx] = {
      ...items[idx],
      ...incoming,
      order: items[idx].order,
      createdAtMs: items[idx].createdAtMs,
      createdByUid: items[idx].createdByUid || incoming.createdByUid,
      updatedAtMs: Date.now(),
    };
    return next;
  }
  if (items.length >= MAX_PLAYLIST_ITEMS) return items;
  return [
    ...items,
    {
      ...incoming,
      order: items.length,
    },
  ];
}

export function reorderPlaylistItem(
  items: ClassroomPlaylistItem[],
  itemId: string,
  direction: 'UP' | 'DOWN',
): ClassroomPlaylistItem[] {
  const sorted = [...items].sort((a, b) => a.order - b.order);
  const idx = sorted.findIndex((it) => it.id === itemId);
  if (idx < 0) return items;
  const swapIdx = direction === 'UP' ? idx - 1 : idx + 1;
  if (swapIdx < 0 || swapIdx >= sorted.length) return items;
  const tmp = sorted[idx];
  sorted[idx] = sorted[swapIdx];
  sorted[swapIdx] = tmp;
  return sorted.map((it, i) => ({ ...it, order: i }));
}

export function filterPlaylistForViewer(
  items: ClassroomPlaylistItem[],
  spotlightItemId: string,
  isManager: boolean,
): {
  visibleItems: ClassroomPlaylistItem[];
  spotlightItem: ClassroomPlaylistItem | null;
  isSpotlightMode: boolean;
} {
  const sorted = [...items].sort((a, b) => a.order - b.order || a.createdAtMs - b.createdAtMs);
  const spotlightItem = spotlightItemId
    ? sorted.find((it) => it.id === spotlightItemId) || null
    : null;

  if (isManager) {
    return {
      visibleItems: sorted,
      spotlightItem,
      isSpotlightMode: Boolean(spotlightItem),
    };
  }

  if (spotlightItem && spotlightItem.visibleToStudents) {
    return {
      visibleItems: [spotlightItem],
      spotlightItem,
      isSpotlightMode: true,
    };
  }

  const unlocked = sorted.filter((it) => it.visibleToStudents);
  return {
    visibleItems: unlocked,
    spotlightItem: null,
    isSpotlightMode: false,
  };
}

export function getQuestionMaxSelections(question: Pick<QuizQuestion, 'options' | 'maxSelections'>): number {
  const optionCount = Array.isArray(question.options) ? question.options.length : 0;
  const maxAllowed = Math.max(1, optionCount);
  const raw = Math.round(Number(question.maxSelections) || 1);
  return Math.max(1, Math.min(maxAllowed, raw));
}

export function getQuestionCorrectIndices(
  question: Pick<QuizQuestion, 'options' | 'correctIndex' | 'correctIndices'>,
): number[] {
  const optionCount = Array.isArray(question.options) ? question.options.length : 0;
  if (optionCount === 0) return [];
  if (Array.isArray(question.correctIndices) && question.correctIndices.length > 0) {
    const clean = Array.from(
      new Set(
        question.correctIndices
          .map((n) => Math.round(Number(n)))
          .filter((n) => Number.isFinite(n) && n >= 0 && n < optionCount),
      ),
    ).sort((a, b) => a - b);
    if (clean.length > 0) return clean;
  }
  const fallback = Math.max(0, Math.min(optionCount - 1, Math.round(Number(question.correctIndex) || 0)));
  return [fallback];
}

export function toggleMultiSelectOption(
  current: number[],
  optionIndex: number,
  maxSelections: number,
): { next: number[]; capped: boolean } {
  const cap = Math.max(1, Math.round(Number(maxSelections) || 1));
  const cleanCurrent = Array.from(
    new Set(current.map((n) => Math.round(Number(n))).filter((n) => Number.isFinite(n) && n >= 0)),
  ).sort((a, b) => a - b);

  if (cleanCurrent.includes(optionIndex)) {
    return { next: cleanCurrent.filter((n) => n !== optionIndex), capped: false };
  }
  if (cap === 1) {
    return { next: [optionIndex], capped: false };
  }
  if (cleanCurrent.length >= cap) {
    return { next: cleanCurrent, capped: true };
  }
  return {
    next: [...cleanCurrent, optionIndex].sort((a, b) => a - b),
    capped: false,
  };
}

export function gradeQuestionResponse(
  question: QuizQuestion,
  rawAnswer: string | number | number[] | undefined,
): boolean {
  const kind = String(question.type || 'MULTIPLE_CHOICE').toUpperCase();
  if (kind === 'POLL') return true;
  if (kind === 'TYPE_ANSWER') {
    const clean = String(rawAnswer ?? '').trim().toLowerCase();
    if (!clean) return false;
    const accepted = new Set(
      [question.options?.[0] || '', ...(question.acceptedAnswers || [])]
        .map((v) => String(v || '').trim().toLowerCase())
        .filter(Boolean),
    );
    return accepted.has(clean);
  }
  const maxSel = getQuestionMaxSelections(question);
  const expected = getQuestionCorrectIndices(question);
  if (maxSel > 1 || Array.isArray(rawAnswer)) {
    const picked = Array.isArray(rawAnswer)
      ? Array.from(
          new Set(rawAnswer.map((n) => Math.round(Number(n))).filter((n) => Number.isFinite(n) && n >= 0)),
        ).sort((a, b) => a - b)
      : rawAnswer === '' || rawAnswer === undefined || rawAnswer === null
      ? []
      : [Math.round(Number(rawAnswer))];
    if (picked.length === 0 || picked.length !== expected.length) return false;
    return picked.every((v, i) => v === expected[i]);
  }
  if (rawAnswer === '' || rawAnswer === undefined || rawAnswer === null) return false;
  return Number(rawAnswer) === expected[0];
}

export function sanitizeSelectedIndices(
  raw: unknown,
  maxSelections: number,
  maxOptionCount = 12,
): number[] {
  if (!Array.isArray(raw)) return [];
  const cap = Math.max(1, Math.round(Number(maxSelections) || 1));
  const out = new Set<number>();
  for (const val of raw) {
    const idx = Math.round(Number(val));
    if (!Number.isFinite(idx) || idx < 0 || idx >= maxOptionCount) continue;
    out.add(idx);
    if (out.size >= cap) break;
  }
  return Array.from(out).sort((a, b) => a - b);
}

/**
 * Enforces tutor-controlled answer visibility on the server before broadcasting or sending snapshots.
 * Managers always see every student's response. Students see only their own response unless
 * `shareStudentAnswers` is explicitly true.
 */
export function sanitizeLiveQuizForViewer(
  liveQuiz: ClassroomQuizState | null | undefined,
  viewerUid: string,
  isManager: boolean,
): ClassroomQuizState | null {
  if (!liveQuiz) return null;
  const allResponses = liveQuiz.responses || {};
  if (isManager || liveQuiz.shareStudentAnswers) {
    return {
      ...liveQuiz,
      shareStudentAnswers: Boolean(liveQuiz.shareStudentAnswers),
      responses: allResponses,
    };
  }
  const ownOnly: Record<string, ClassroomQuizStudentResponse> = {};
  if (viewerUid && allResponses[viewerUid]) {
    ownOnly[viewerUid] = allResponses[viewerUid];
  }
  return {
    ...liveQuiz,
    shareStudentAnswers: false,
    responses: ownOnly,
  };
}

export function normalizeUnknownWordKey(rawWord: string): string {
  return String(rawWord || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '_')
    .slice(0, 80);
}

export function cycleUnknownWordStatus(status: UnknownWordStatus): UnknownWordStatus {
  if (status === 'UNKNOWN') return 'LEARNING';
  if (status === 'LEARNING') return 'MASTERED';
  return 'UNKNOWN';
}

export function sanitizeUnknownWordEntry(raw: unknown): UnknownWordEntry | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const word = String(obj.word ?? '').trim().slice(0, 80);
  const arabic = String(obj.arabic ?? '').trim().slice(0, 160);
  if (!word || !arabic) return null;
  const id = normalizeUnknownWordKey(String(obj.id ?? word));
  if (!id) return null;
  const rawStatus = String(obj.status ?? 'UNKNOWN').toUpperCase() as UnknownWordStatus;
  const status: UnknownWordStatus = ALLOWED_WORD_STATUS.has(rawStatus) ? rawStatus : 'UNKNOWN';
  const now = Date.now();
  return {
    id,
    word,
    arabic,
    phonetic: String(obj.phonetic ?? '').trim().slice(0, 80),
    partOfSpeech: String(obj.partOfSpeech ?? '').trim().slice(0, 40),
    levelLabel: String(obj.levelLabel ?? '').trim().slice(0, 12),
    topic: String(obj.topic ?? '').trim().slice(0, 60),
    contextSnippet: String(obj.contextSnippet ?? '').trim().slice(0, MAX_UNKNOWN_WORD_CONTEXT),
    sourceSessionTitle: String(obj.sourceSessionTitle ?? '').trim().slice(0, 80),
    status,
    savedAtMs: Number.isFinite(Number(obj.savedAtMs)) && Number(obj.savedAtMs) > 0 ? Number(obj.savedAtMs) : now,
    updatedAtMs: Number.isFinite(Number(obj.updatedAtMs)) && Number(obj.updatedAtMs) > 0 ? Number(obj.updatedAtMs) : now,
  };
}

const MULTI_SELECT_STORAGE_PREFIX = 'multi:';

/**
 * Encodes multi-select answer arrays as flat strings ("multi:0,2") before writing
 * to Firestore because Firestore forbids arrays nested directly inside arrays.
 */
export function encodeQuizAnswerForStorage(
  answer: string | number | number[] | undefined,
): string | number {
  if (Array.isArray(answer)) {
    const clean = Array.from(
      new Set(
        answer
          .map((n) => Math.round(Number(n)))
          .filter((n) => Number.isFinite(n) && n >= 0),
      ),
    ).sort((a, b) => a - b);
    return `${MULTI_SELECT_STORAGE_PREFIX}${clean.join(',')}`;
  }
  if (typeof answer === 'number' && Number.isFinite(answer)) return answer;
  return String(answer ?? '');
}

export function decodeQuizAnswerFromStorage(
  raw: unknown,
): string | number | number[] {
  if (Array.isArray(raw)) {
    return Array.from(
      new Set(
        raw
          .map((n) => Math.round(Number(n)))
          .filter((n) => Number.isFinite(n) && n >= 0),
      ),
    ).sort((a, b) => a - b);
  }
  if (typeof raw === 'string' && raw.startsWith(MULTI_SELECT_STORAGE_PREFIX)) {
    const body = raw.slice(MULTI_SELECT_STORAGE_PREFIX.length).trim();
    if (!body) return [];
    return Array.from(
      new Set(
        body
          .split(',')
          .map((part) => Math.round(Number(part)))
          .filter((n) => Number.isFinite(n) && n >= 0),
      ),
    ).sort((a, b) => a - b);
  }
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  return String(raw ?? '');
}

export function parseSlideBulletsText(raw: string): string[] {
  return String(raw || '')
    .split('\n')
    .map((line) => line.trim().slice(0, 220))
    .filter(Boolean)
    .slice(0, 10);
}

export function formatSlideBulletsText(bullets?: string[]): string {
  if (!Array.isArray(bullets) || bullets.length === 0) return '';
  return bullets.join('\n');
}

export function createEmptySlide(accent: SlideAccent = 'INDIGO'): ClassroomPlaylistSlide {
  return {
    title: '',
    subtitle: '',
    body: '',
    bullets: [],
    arabicNote: '',
    imageUrl: '',
    imageCaption: '',
    notes: '',
    layout: 'SPOTLIGHT',
    accent,
    emoji: '',
  };
}

export function moveItemInArray<T>(list: T[], index: number, direction: 'UP' | 'DOWN'): T[] {
  const target = direction === 'UP' ? index - 1 : index + 1;
  if (index < 0 || index >= list.length || target < 0 || target >= list.length) {
    return list;
  }
  const next = [...list];
  const temp = next[index];
  next[index] = next[target];
  next[target] = temp;
  return next;
}

export function sanitizePlaylistPresetItems(
  raw: unknown,
  authorUid = '',
): ClassroomPlaylistItem[] {
  const clean = sanitizePlaylistItems(raw);
  const now = Date.now();
  return clean.slice(0, MAX_PLAYLIST_ITEMS).map((item, idx) => ({
    ...item,
    id: sanitizePlaylistItemId(
      '',
      `pre_${now.toString(36)}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
    ),
    order: idx,
    createdByUid: authorUid || item.createdByUid,
    createdAtMs: now,
    updatedAtMs: now,
  }));
}
