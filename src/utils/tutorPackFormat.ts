import type { QuizQuestion, QuizQuestionType, SlideAccent, SlideLayout } from '../types';
import type {
  ClassroomPlaylistItem,
  TutorContentStatus,
  TutorLesson,
  TutorQuiz,
  TutorVocabItem,
} from '../types/tutor';
import {
  MAX_PLAYLIST_ITEMS,
  sanitizeMediaUrl,
  sanitizePlaylistItem,
  sanitizePlaylistItemId,
  sanitizePlaylistItems,
} from './classroomPlaylist';
import { sanitizeLessonResourceUrl } from './tutorChamber';

export const TUTOR_PACK_FORMAT = 'lingoclub-pack' as const;
export const TUTOR_PACK_VERSION = 1 as const;
export const TUTOR_PACK_EXTENSION = '.lingoclub.json' as const;
export const TUTOR_PACK_SCHEMA_PATH = '/schemas/lingoclub-pack.schema.json' as const;
export const MAX_PACK_FILE_BYTES = 1_500_000;
export const MAX_PACK_LESSONS = 40;
export const MAX_PACK_QUIZZES = 40;
export const MAX_QUIZ_QUESTIONS = 60;

export type TutorPackKind = 'LESSON' | 'PLAYLIST' | 'QUIZ' | 'BUNDLE';

export interface TutorPackLessonDraft {
  title: string;
  summary: string;
  bodyEn: string;
  bodyAr: string;
  vocab: TutorVocabItem[];
  resourceUrl: string;
  boardSnapshotJson?: string;
  status: TutorContentStatus;
}

export interface TutorPackQuizDraft {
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
}

export interface TutorPackEnvelope {
  $schema?: string;
  format: typeof TUTOR_PACK_FORMAT;
  version: typeof TUTOR_PACK_VERSION;
  kind: TutorPackKind;
  title: string;
  exportedAtMs: number;
  lessons?: TutorPackLessonDraft[];
  quizzes?: TutorPackQuizDraft[];
  playlistItems?: ClassroomPlaylistItem[];
}

export interface ParsedTutorPack {
  kind: TutorPackKind;
  title: string;
  exportedAtMs: number;
  lessons: TutorPackLessonDraft[];
  quizzes: TutorPackQuizDraft[];
  playlistItems: ClassroomPlaylistItem[];
}

export type ParseTutorPackResult =
  | { ok: true; pack: ParsedTutorPack; warnings: string[] }
  | { ok: false; error: string };

const ALLOWED_QUESTION_TYPES = new Set<QuizQuestionType>([
  'MULTIPLE_CHOICE',
  'TRUE_FALSE',
  'TYPE_ANSWER',
  'POLL',
  'SLIDE',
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

function slugifyFileName(raw: string, fallback: string): string {
  const clean = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\u0600-\u06ff]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return clean || fallback;
}

export function buildTutorPackFilename(title: string, kind: TutorPackKind): string {
  const fallback =
    kind === 'LESSON'
      ? 'lessons'
      : kind === 'PLAYLIST'
      ? 'session-playlist'
      : kind === 'QUIZ'
      ? 'quizzes'
      : 'session-bundle';
  return `${slugifyFileName(title, fallback)}${TUTOR_PACK_EXTENSION}`;
}

export function sanitizeLessonForPack(raw: unknown): TutorPackLessonDraft | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const title = String(obj.title ?? '').trim().slice(0, 100);
  if (!title) return null;

  const summary = String(obj.summary ?? '').trim().slice(0, 260);
  const bodyEn = String(obj.bodyEn ?? '').slice(0, 8_000);
  const bodyAr = String(obj.bodyAr ?? '').slice(0, 8_000);
  const resourceUrl = sanitizeLessonResourceUrl(String(obj.resourceUrl ?? '').trim());
  const boardSnapshotJson =
    typeof obj.boardSnapshotJson === 'string' && obj.boardSnapshotJson.length <= 120_000
      ? obj.boardSnapshotJson
      : undefined;
  const status: TutorContentStatus = obj.status === 'PUBLISHED' ? 'PUBLISHED' : 'DRAFT';

  const vocab: TutorVocabItem[] = [];
  if (Array.isArray(obj.vocab)) {
    for (const v of obj.vocab) {
      if (!v || typeof v !== 'object' || Array.isArray(v)) continue;
      const vo = v as Record<string, unknown>;
      const term = String(vo.term ?? '').trim().slice(0, 80);
      if (!term) continue;
      const entry: TutorVocabItem = {
        term,
        meaningAr: String(vo.meaningAr ?? '').trim().slice(0, 120),
      };
      const example = String(vo.example ?? '').trim().slice(0, 200);
      if (example) entry.example = example;
      vocab.push(entry);
      if (vocab.length >= 40) break;
    }
  }

  return {
    title,
    summary,
    bodyEn,
    bodyAr,
    vocab,
    resourceUrl,
    ...(boardSnapshotJson ? { boardSnapshotJson } : {}),
    status,
  };
}

export function sanitizeQuizQuestionForPack(raw: unknown): QuizQuestion | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const prompt = String(obj.prompt ?? '').trim().slice(0, 400);
  if (!prompt) return null;

  const rawType = String(obj.type ?? 'MULTIPLE_CHOICE').trim().toUpperCase() as QuizQuestionType;
  const type: QuizQuestionType = ALLOWED_QUESTION_TYPES.has(rawType) ? rawType : 'MULTIPLE_CHOICE';

  let options: string[] = Array.isArray(obj.options)
    ? obj.options
        .map((opt) => String(opt ?? '').trim().slice(0, 200))
        .filter(Boolean)
        .slice(0, 12)
    : [];

  if (type === 'TRUE_FALSE' && options.length === 0) {
    options = ['True', 'False'];
  }
  if ((type === 'MULTIPLE_CHOICE' || type === 'POLL') && options.length < 2) {
    return null;
  }
  if (type === 'TYPE_ANSWER' && options.length === 0) {
    const accepted = Array.isArray(obj.acceptedAnswers)
      ? obj.acceptedAnswers.map((a) => String(a ?? '').trim()).filter(Boolean)
      : [];
    if (accepted.length === 0) return null;
    options = [accepted[0].slice(0, 200)];
  }

  const maxIdx = Math.max(0, options.length - 1);
  const correctIndex =
    type === 'SLIDE' || type === 'POLL'
      ? 0
      : Math.max(0, Math.min(maxIdx, Math.round(Number(obj.correctIndex) || 0)));

  const q: QuizQuestion = {
    prompt,
    type,
    options,
    correctIndex,
  };

  if (type === 'MULTIPLE_CHOICE' || type === 'POLL') {
    if (Number.isFinite(Number(obj.maxSelections))) {
      q.maxSelections = Math.max(1, Math.min(options.length, Math.round(Number(obj.maxSelections))));
    }
    if (Array.isArray(obj.correctIndices) && type === 'MULTIPLE_CHOICE') {
      const cleanCorrect = Array.from(
        new Set(
          obj.correctIndices
            .map((n) => Math.round(Number(n)))
            .filter((n) => Number.isFinite(n) && n >= 0 && n < options.length),
        ),
      ).sort((a, b) => a - b);
      if (cleanCorrect.length > 0) {
        q.correctIndices = cleanCorrect;
        q.correctIndex = cleanCorrect[0];
        if (!q.maxSelections && cleanCorrect.length > 1) {
          q.maxSelections = cleanCorrect.length;
        }
      }
    }
  }

  if (type === 'TYPE_ANSWER' && Array.isArray(obj.acceptedAnswers)) {
    const accepted = Array.from(
      new Set(
        obj.acceptedAnswers
          .map((a) => String(a ?? '').trim().slice(0, 120))
          .filter(Boolean),
      ),
    ).slice(0, 12);
    if (accepted.length > 0) q.acceptedAnswers = accepted;
  }

  if (Number.isFinite(Number(obj.timeLimitSec))) {
    q.timeLimitSec = Math.max(5, Math.min(300, Math.round(Number(obj.timeLimitSec))));
  }

  const tip = String(obj.tip ?? '').trim().slice(0, 300);
  if (tip) q.tip = tip;

  const slideSubtitle = String(obj.slideSubtitle ?? '').trim().slice(0, 200);
  if (slideSubtitle) q.slideSubtitle = slideSubtitle;

  const rawLayout = String(obj.slideLayout ?? '').trim().toUpperCase() as SlideLayout;
  if (ALLOWED_SLIDE_LAYOUTS.has(rawLayout)) q.slideLayout = rawLayout;

  if (Array.isArray(obj.bullets)) {
    const bullets = obj.bullets
      .map((b) => String(b ?? '').trim().slice(0, 220))
      .filter(Boolean)
      .slice(0, 10);
    if (bullets.length > 0) q.bullets = bullets;
  }

  const slideEmoji = String(obj.slideEmoji ?? '').trim().slice(0, 12);
  if (slideEmoji) q.slideEmoji = slideEmoji;

  const rawAccent = String(obj.slideAccent ?? '').trim().toUpperCase() as SlideAccent;
  if (ALLOWED_SLIDE_ACCENTS.has(rawAccent)) q.slideAccent = rawAccent;

  const slideArabicNote = String(obj.slideArabicNote ?? '').trim().slice(0, 600);
  if (slideArabicNote) q.slideArabicNote = slideArabicNote;

  const imageUrl = sanitizeMediaUrl(obj.imageUrl);
  if (imageUrl) q.imageUrl = imageUrl;

  const imageCaption = String(obj.imageCaption ?? '').trim().slice(0, 180);
  if (imageCaption) q.imageCaption = imageCaption;

  return q;
}

export function sanitizeQuizForPack(raw: unknown): TutorPackQuizDraft | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const title = String(obj.title ?? '').trim().slice(0, 80);
  if (!title) return null;

  const rawQuestions = Array.isArray(obj.questions) ? obj.questions : [];
  const questions: QuizQuestion[] = [];
  for (const rq of rawQuestions) {
    const clean = sanitizeQuizQuestionForPack(rq);
    if (clean) questions.push(clean);
    if (questions.length >= MAX_QUIZ_QUESTIONS) break;
  }
  if (questions.length === 0) return null;

  const topic = String(obj.topic ?? '').trim().slice(0, 60);
  const rawCefr = String(obj.cefrLevel ?? 'A2').trim().toUpperCase();
  const cefrLevel =
    rawCefr === 'A1' || rawCefr === 'A2' || rawCefr === 'B1' || rawCefr === 'B2' ? rawCefr : 'A2';
  const language: 'EN' | 'AR' = String(obj.language ?? 'EN').toUpperCase() === 'AR' ? 'AR' : 'EN';
  const dueDateKey = String(obj.dueDateKey ?? '').trim().slice(0, 10);
  const maxAttempts = Math.max(1, Math.min(20, Math.round(Number(obj.maxAttempts) || 3)));
  const linkedLessonId = String(obj.linkedLessonId ?? '').trim().slice(0, 128);
  const status: TutorContentStatus = obj.status === 'PUBLISHED' ? 'PUBLISHED' : 'DRAFT';

  const quiz: TutorPackQuizDraft = {
    title,
    topic,
    cefrLevel,
    language,
    dueDateKey,
    maxAttempts,
    linkedLessonId,
    status,
    questions,
  };
  if (typeof obj.shareStudentAnswers === 'boolean') {
    quiz.shareStudentAnswers = obj.shareStudentAnswers;
  }
  return quiz;
}

export function serializeLessonPack(
  lessons: Array<TutorLesson | TutorPackLessonDraft>,
  title = 'Chamber Lessons',
): string {
  const cleanLessons = lessons
    .map(sanitizeLessonForPack)
    .filter((l): l is TutorPackLessonDraft => Boolean(l))
    .slice(0, MAX_PACK_LESSONS);

  const envelope: TutorPackEnvelope = {
    format: TUTOR_PACK_FORMAT,
    version: TUTOR_PACK_VERSION,
    kind: 'LESSON',
    title: String(title || 'Chamber Lessons').trim().slice(0, 80) || 'Chamber Lessons',
    exportedAtMs: Date.now(),
    lessons: cleanLessons,
  };
  return JSON.stringify(envelope, null, 2);
}

export function serializeQuizPack(
  quizzes: Array<TutorQuiz | TutorPackQuizDraft>,
  title = 'Chamber Quizzes',
): string {
  const cleanQuizzes = quizzes
    .map(sanitizeQuizForPack)
    .filter((q): q is TutorPackQuizDraft => Boolean(q))
    .slice(0, MAX_PACK_QUIZZES);

  const envelope: TutorPackEnvelope = {
    format: TUTOR_PACK_FORMAT,
    version: TUTOR_PACK_VERSION,
    kind: 'QUIZ',
    title: String(title || 'Chamber Quizzes').trim().slice(0, 80) || 'Chamber Quizzes',
    exportedAtMs: Date.now(),
    quizzes: cleanQuizzes,
  };
  return JSON.stringify(envelope, null, 2);
}

export function serializePlaylistPack(
  items: ClassroomPlaylistItem[],
  title = 'Live Session Playlist',
): string {
  const cleanItems = sanitizePlaylistItems(items).slice(0, MAX_PLAYLIST_ITEMS);
  const envelope: TutorPackEnvelope = {
    format: TUTOR_PACK_FORMAT,
    version: TUTOR_PACK_VERSION,
    kind: 'PLAYLIST',
    title: String(title || 'Live Session Playlist').trim().slice(0, 80) || 'Live Session Playlist',
    exportedAtMs: Date.now(),
    playlistItems: cleanItems,
  };
  return JSON.stringify(envelope, null, 2);
}

export function serializeSessionBundlePack(input: {
  title?: string;
  lessons: Array<TutorLesson | TutorPackLessonDraft>;
  quizzes?: Array<TutorQuiz | TutorPackQuizDraft>;
  playlistItems: ClassroomPlaylistItem[];
  includeSchemaRef?: boolean;
}): string {
  const cleanLessons = input.lessons
    .map(sanitizeLessonForPack)
    .filter((l): l is TutorPackLessonDraft => Boolean(l))
    .slice(0, MAX_PACK_LESSONS);
  const cleanQuizzes = (input.quizzes || [])
    .map(sanitizeQuizForPack)
    .filter((q): q is TutorPackQuizDraft => Boolean(q))
    .slice(0, MAX_PACK_QUIZZES);
  const cleanItems = sanitizePlaylistItems(input.playlistItems).slice(0, MAX_PLAYLIST_ITEMS);
  const envelope: TutorPackEnvelope = {
    ...(input.includeSchemaRef ? { $schema: `.${TUTOR_PACK_SCHEMA_PATH}` } : {}),
    format: TUTOR_PACK_FORMAT,
    version: TUTOR_PACK_VERSION,
    kind: 'BUNDLE',
    title: String(input.title || 'Session Bundle').trim().slice(0, 80) || 'Session Bundle',
    exportedAtMs: Date.now(),
    lessons: cleanLessons,
    ...(cleanQuizzes.length > 0 ? { quizzes: cleanQuizzes } : {}),
    playlistItems: cleanItems,
  };
  return JSON.stringify(envelope, null, 2);
}

export function parseTutorPack(
  rawText: string,
  options: { regeneratePlaylistIds?: boolean; authorUid?: string } = {},
): ParseTutorPackResult {
  const trimmed = String(rawText || '').trim();
  if (!trimmed) {
    return { ok: false, error: 'File is empty. Paste or upload a valid .lingoclub.json file.' };
  }
  const byteSize =
    typeof TextEncoder !== 'undefined'
      ? new TextEncoder().encode(trimmed).length
      : trimmed.length;
  if (byteSize > MAX_PACK_FILE_BYTES) {
    return { ok: false, error: 'File is too large (max 1.5 MB).' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return { ok: false, error: 'Invalid JSON syntax. Please check the file contents.' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Invalid pack structure. Expected a LingoClub pack object.' };
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.format !== TUTOR_PACK_FORMAT) {
    return {
      ok: false,
      error: `Unrecognized format. Expected "${TUTOR_PACK_FORMAT}" (.lingoclub.json).`,
    };
  }
  const version = Number(obj.version);
  if (version !== TUTOR_PACK_VERSION) {
    return {
      ok: false,
      error: `Unsupported pack version (${String(obj.version)}). Expected version ${TUTOR_PACK_VERSION}.`,
    };
  }

  const warnings: string[] = [];
  const rawLessons = Array.isArray(obj.lessons) ? obj.lessons : [];
  const lessons: TutorPackLessonDraft[] = [];
  for (let i = 0; i < rawLessons.length; i += 1) {
    if (lessons.length >= MAX_PACK_LESSONS) {
      warnings.push(`Lesson limit reached (${MAX_PACK_LESSONS}); extra lessons were skipped.`);
      break;
    }
    const clean = sanitizeLessonForPack(rawLessons[i]);
    if (!clean) {
      warnings.push(`Skipped invalid lesson at index ${i + 1}.`);
      continue;
    }
    lessons.push(clean);
  }

  const rawQuizzes = Array.isArray(obj.quizzes) ? obj.quizzes : [];
  const quizzes: TutorPackQuizDraft[] = [];
  for (let i = 0; i < rawQuizzes.length; i += 1) {
    if (quizzes.length >= MAX_PACK_QUIZZES) {
      warnings.push(`Quiz limit reached (${MAX_PACK_QUIZZES}); extra quizzes were skipped.`);
      break;
    }
    const clean = sanitizeQuizForPack(rawQuizzes[i]);
    if (!clean) {
      warnings.push(`Skipped invalid quiz at index ${i + 1}.`);
      continue;
    }
    quizzes.push(clean);
  }

  const rawItems = Array.isArray(obj.playlistItems) ? obj.playlistItems : [];
  const playlistItems: ClassroomPlaylistItem[] = [];
  const seenIds = new Set<string>();
  for (let i = 0; i < rawItems.length; i += 1) {
    if (playlistItems.length >= MAX_PLAYLIST_ITEMS) {
      warnings.push(`Playlist limit reached (${MAX_PLAYLIST_ITEMS}); extra items were skipped.`);
      break;
    }
    const clean = sanitizePlaylistItem(rawItems[i], i, options.authorUid || '');
    if (!clean) {
      warnings.push(`Skipped invalid playlist item at index ${i + 1}.`);
      continue;
    }
    let nextId = clean.id;
    if (options.regeneratePlaylistIds || seenIds.has(nextId)) {
      nextId = sanitizePlaylistItemId(
        '',
        `pli_${Date.now().toString(36)}_${i}_${Math.random().toString(36).slice(2, 6)}`,
      );
    }
    seenIds.add(nextId);
    playlistItems.push({
      ...clean,
      id: nextId,
      order: playlistItems.length,
      createdByUid: options.authorUid || clean.createdByUid,
    });
  }

  if (lessons.length === 0 && quizzes.length === 0 && playlistItems.length === 0) {
    return {
      ok: false,
      error: 'Pack contains no valid lessons, quizzes, or playlist items to import.',
    };
  }

  const rawKind = String(obj.kind || '').toUpperCase();
  const nonEmptyBuckets =
    (lessons.length > 0 ? 1 : 0) +
    (quizzes.length > 0 ? 1 : 0) +
    (playlistItems.length > 0 ? 1 : 0);

  const kind: TutorPackKind =
    rawKind === 'LESSON' || rawKind === 'PLAYLIST' || rawKind === 'QUIZ' || rawKind === 'BUNDLE'
      ? rawKind
      : nonEmptyBuckets > 1
      ? 'BUNDLE'
      : lessons.length > 0
      ? 'LESSON'
      : quizzes.length > 0
      ? 'QUIZ'
      : 'PLAYLIST';

  return {
    ok: true,
    pack: {
      kind,
      title: String(obj.title || 'Imported Pack').trim().slice(0, 80) || 'Imported Pack',
      exportedAtMs: Number(obj.exportedAtMs) || Date.now(),
      lessons,
      quizzes,
      playlistItems,
    },
    warnings,
  };
}

export function buildStarterLessonTemplateJson(): string {
  return serializeLessonPack(
    [
      {
        title: 'Airport Check-In Conversation',
        summary: 'Essential travel phrases and polite requests for international flights.',
        bodyEn: 'Practice asking for a window seat, checking luggage, and finding your boarding gate.',
        bodyAr: 'تدرّب على طلب مقعد بجانب النافذة، تسليم الأمتعة، وإيجاد بوابة الصعود.',
        vocab: [
          { term: 'boarding pass', meaningAr: 'بطاقة صعود الطائرة', example: 'Please show your boarding pass.' },
          { term: 'luggage', meaningAr: 'أمتعة السفر', example: 'My luggage is under twenty kilograms.' },
        ],
        resourceUrl: 'https://example.com/airport-slides',
        status: 'DRAFT',
      },
    ],
    'Starter Lesson Template',
  );
}

export function buildStarterQuizTemplateJson(): string {
  return serializeQuizPack(
    [
      {
        title: 'Travel & Check-In Quiz (All Types)',
        topic: 'Travel',
        cefrLevel: 'B1',
        language: 'EN',
        dueDateKey: '',
        maxAttempts: 3,
        linkedLessonId: '',
        status: 'DRAFT',
        shareStudentAnswers: false,
        questions: [
          {
            type: 'SLIDE',
            prompt: 'Airport Check-In Quick Review',
            slideSubtitle: 'Read the key expressions before answering',
            slideLayout: 'KEY_TAKEAWAY',
            slideAccent: 'INDIGO',
            slideEmoji: '✈️',
            bullets: [
              'Boarding pass = ticket to enter the gate',
              'Aisle seat vs. Window seat',
            ],
            slideArabicNote: 'راجع المصطلحات الأساسية قبل بدء الأسئلة.',
            options: [],
            correctIndex: 0,
          },
          {
            type: 'MULTIPLE_CHOICE',
            prompt: 'Which two items do you show at check-in?',
            options: ['Passport', 'Boarding pass', 'Driver license', 'Library card'],
            correctIndex: 0,
            correctIndices: [0, 1],
            maxSelections: 2,
            timeLimitSec: 30,
            tip: 'Choose exactly 2 options.',
          },
          {
            type: 'TRUE_FALSE',
            prompt: 'An aisle seat is right next to the airplane window.',
            options: ['True', 'False'],
            correctIndex: 1,
            timeLimitSec: 20,
          },
          {
            type: 'TYPE_ANSWER',
            prompt: 'Type the word for bags you take when traveling:',
            options: ['luggage'],
            acceptedAnswers: ['luggage', 'baggage', 'suitcases'],
            correctIndex: 0,
            timeLimitSec: 25,
          },
          {
            type: 'POLL',
            prompt: 'Which seat do you prefer on a long flight?',
            options: ['Window', 'Aisle', 'Middle'],
            maxSelections: 1,
            correctIndex: 0,
            timeLimitSec: 20,
          },
        ],
      },
    ],
    'Starter Quiz Template',
  );
}

export function buildStarterPlaylistTemplateJson(): string {
  const now = Date.now();
  return serializePlaylistPack(
    [
      {
        id: 'tpl_slides_1',
        kind: 'SLIDES',
        title: 'Lesson Slides — Airport Check-In',
        body: 'Walk through the slides together before starting the dialogue.',
        visibleToStudents: true,
        order: 0,
        createdByUid: '',
        createdAtMs: now,
        updatedAtMs: now,
        slides: [
          {
            title: 'At the Check-In Desk',
            subtitle: 'Polite Travel English',
            emoji: '🛫',
            layout: 'SPOTLIGHT',
            accent: 'INDIGO',
            body: 'Focus on polite requests using "Could I..." and "May I...".',
            bullets: [
              'May I see your passport?',
              'Would you like a window or aisle seat?',
              'Please place your bag on the scale.',
            ],
            arabicNote: 'استخدم صيغ الطلب المؤدبة أثناء المحادثة.',
            notes: 'Tutor tip: Read each line slowly once before asking students to repeat.',
          },
          {
            title: 'Key Vocabulary',
            layout: 'VOCAB_CARD',
            accent: 'MINT',
            bullets: [
              'boarding pass — بطاقة صعود الطائرة',
              'carry-on bag — حقيبة اليد',
              'departure gate — بوابة المغادرة',
            ],
          },
        ],
        attachments: [
          { label: 'Google Slides Deck', url: 'https://docs.google.com/presentation/', type: 'SLIDES' },
          { label: 'Travel Phrase PDF', url: 'https://example.com/phrases.pdf', type: 'PDF' },
        ],
      },
      {
        id: 'tpl_transcript_1',
        kind: 'TRANSCRIPT',
        title: 'Dialogue Clip 1 — Check-In Desk',
        speaker: 'Tutor',
        body: 'Good morning! May I see your passport and boarding pass, please? Would you prefer a window or aisle seat?',
        visibleToStudents: true,
        order: 1,
        createdByUid: '',
        createdAtMs: now,
        updatedAtMs: now,
      },
      {
        id: 'tpl_speaking_1',
        kind: 'SPEAKING',
        title: 'Roleplay Practice — Request a Seat',
        body: 'Raise your hand when ready to politely ask for a seat change and check one bag.',
        speakingAccess: 'APPROVED_ONLY',
        visibleToStudents: false,
        order: 2,
        createdByUid: '',
        createdAtMs: now,
        updatedAtMs: now,
      },
      {
        id: 'tpl_note_1',
        kind: 'NOTE',
        title: 'Key Expression Wrap-Up',
        body: 'Remember: "Could I have..." sounds more polite than "Give me...".',
        visibleToStudents: true,
        order: 3,
        createdByUid: '',
        createdAtMs: now,
        updatedAtMs: now,
      },
    ],
    'Starter Playlist Template',
  );
}

export function formatPackSizeBytes(byteLength: number): string {
  if (byteLength < 1024) return `${byteLength} B`;
  if (byteLength < 1024 * 1024) return `${(byteLength / 1024).toFixed(1)} KB`;
  return `${(byteLength / (1024 * 1024)).toFixed(2)} MB`;
}

export function downloadTutorPackFile(filename: string, jsonContent: string): void {
  if (typeof document === 'undefined' || typeof Blob === 'undefined') return;
  const blob = new Blob([jsonContent], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith(TUTOR_PACK_EXTENSION)
    ? filename
    : `${filename}${TUTOR_PACK_EXTENSION}`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export interface TutorPackValidationCheck {
  key: 'size' | 'syntax' | 'format' | 'version' | 'content';
  label: string;
  ok: boolean;
  detail?: string;
}

export interface TutorPackValidationCounts {
  lessons: number;
  vocab: number;
  quizzes: number;
  questions: number;
  playlistItems: number;
  slides: number;
  attachments: number;
}

export interface TutorPackValidationReport {
  valid: boolean;
  byteSize: number;
  checks: TutorPackValidationCheck[];
  errors: string[];
  warnings: string[];
  counts: TutorPackValidationCounts;
  pack: ParsedTutorPack | null;
}

function getLineAndColumn(source: string, index: number): { line: number; column: number } {
  const clamped = Math.max(0, Math.min(source.length, index));
  const slice = source.slice(0, clamped);
  const lines = slice.split('\n');
  return {
    line: lines.length,
    column: (lines[lines.length - 1]?.length ?? 0) + 1,
  };
}

function describeJsonSyntaxError(source: string, err: unknown): string {
  const rawMsg = err instanceof Error ? err.message : 'Invalid JSON syntax.';
  const lineColMatch = rawMsg.match(/line\s+(\d+)\s+column\s+(\d+)/i);
  if (lineColMatch) {
    return `Invalid JSON syntax at line ${lineColMatch[1]}, column ${lineColMatch[2]}: ${rawMsg}`;
  }
  const posMatch = rawMsg.match(/position\s+(\d+)/i);
  if (posMatch) {
    const pos = Number(posMatch[1]);
    if (Number.isFinite(pos)) {
      const { line, column } = getLineAndColumn(source, pos);
      return `Invalid JSON syntax at line ${line}, column ${column}: ${rawMsg}`;
    }
  }
  return `Invalid JSON syntax: ${rawMsg}`;
}

function collectUnsafeUrlWarnings(obj: Record<string, unknown>, warnings: string[]): void {
  const isUnsafe = (val: unknown): boolean => {
    if (typeof val !== 'string') return false;
    const trimmed = val.trim();
    if (!trimmed) return false;
    return !sanitizeMediaUrl(trimmed);
  };

  if (Array.isArray(obj.lessons)) {
    obj.lessons.forEach((raw, i) => {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return;
      const l = raw as Record<string, unknown>;
      if (typeof l.resourceUrl === 'string' && l.resourceUrl.trim() && !sanitizeLessonResourceUrl(l.resourceUrl.trim())) {
        warnings.push(`Lesson #${i + 1}: stripped unsupported resourceUrl.`);
      }
    });
  }

  if (Array.isArray(obj.quizzes)) {
    obj.quizzes.forEach((raw, qi) => {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return;
      const qz = raw as Record<string, unknown>;
      if (!Array.isArray(qz.questions)) return;
      qz.questions.forEach((rq, qIdx) => {
        if (!rq || typeof rq !== 'object' || Array.isArray(rq)) return;
        const q = rq as Record<string, unknown>;
        if (isUnsafe(q.imageUrl)) {
          warnings.push(`Quiz #${qi + 1} Q${qIdx + 1}: stripped unsupported imageUrl.`);
        }
      });
    });
  }

  if (Array.isArray(obj.playlistItems)) {
    obj.playlistItems.forEach((raw, pi) => {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return;
      const it = raw as Record<string, unknown>;
      if (isUnsafe(it.imageUrl)) {
        warnings.push(`Playlist item #${pi + 1}: stripped unsupported imageUrl.`);
      }
      if (Array.isArray(it.attachments)) {
        it.attachments.forEach((att, ai) => {
          if (!att || typeof att !== 'object' || Array.isArray(att)) return;
          if (isUnsafe((att as Record<string, unknown>).url)) {
            warnings.push(`Playlist item #${pi + 1} attachment #${ai + 1}: stripped unsupported URL.`);
          }
        });
      }
      if (Array.isArray(it.slides)) {
        it.slides.forEach((sl, si) => {
          if (!sl || typeof sl !== 'object' || Array.isArray(sl)) return;
          if (isUnsafe((sl as Record<string, unknown>).imageUrl)) {
            warnings.push(`Playlist item #${pi + 1} slide #${si + 1}: stripped unsupported imageUrl.`);
          }
        });
      }
    });
  }
}

export function validateTutorPackJson(
  rawText: string,
  options: {
    regeneratePlaylistIds?: boolean;
    authorUid?: string;
    expectedBucket?: 'LESSONS' | 'QUIZZES' | 'PLAYLIST' | 'BUNDLE';
  } = {},
): TutorPackValidationReport {
  const emptyCounts: TutorPackValidationCounts = {
    lessons: 0,
    vocab: 0,
    quizzes: 0,
    questions: 0,
    playlistItems: 0,
    slides: 0,
    attachments: 0,
  };
  const source = String(rawText ?? '');
  const trimmed = source.trim();
  const byteSize =
    typeof TextEncoder !== 'undefined'
      ? new TextEncoder().encode(source).length
      : source.length;

  const sizeOk = byteSize > 0 && byteSize <= MAX_PACK_FILE_BYTES;
  const checks: TutorPackValidationCheck[] = [
    {
      key: 'size',
      label: 'Size',
      ok: sizeOk,
      detail: formatPackSizeBytes(byteSize),
    },
  ];

  if (!trimmed) {
    return {
      valid: false,
      byteSize,
      checks: [
        { key: 'size', label: 'Size', ok: false, detail: 'Empty' },
        { key: 'syntax', label: 'JSON', ok: false },
        { key: 'format', label: 'Format', ok: false },
        { key: 'version', label: 'Version', ok: false },
        { key: 'content', label: 'Content', ok: false },
      ],
      errors: ['File is empty. Drop a .lingoclub.json file or paste valid JSON.'],
      warnings: [],
      counts: emptyCounts,
      pack: null,
    };
  }

  if (byteSize > MAX_PACK_FILE_BYTES) {
    return {
      valid: false,
      byteSize,
      checks: [
        { key: 'size', label: 'Size', ok: false, detail: `${formatPackSizeBytes(byteSize)} > 1.5 MB` },
        { key: 'syntax', label: 'JSON', ok: false },
        { key: 'format', label: 'Format', ok: false },
        { key: 'version', label: 'Version', ok: false },
        { key: 'content', label: 'Content', ok: false },
      ],
      errors: [`File exceeds the 1.5 MB limit (${formatPackSizeBytes(byteSize)}). Host large media externally and link via URL.`],
      warnings: [],
      counts: emptyCounts,
      pack: null,
    };
  }

  let rawParsed: unknown;
  try {
    rawParsed = JSON.parse(trimmed);
  } catch (err) {
    return {
      valid: false,
      byteSize,
      checks: [
        ...checks,
        { key: 'syntax', label: 'JSON', ok: false, detail: 'Syntax error' },
        { key: 'format', label: 'Format', ok: false },
        { key: 'version', label: 'Version', ok: false },
        { key: 'content', label: 'Content', ok: false },
      ],
      errors: [describeJsonSyntaxError(trimmed, err)],
      warnings: [],
      counts: emptyCounts,
      pack: null,
    };
  }

  checks.push({ key: 'syntax', label: 'JSON', ok: true, detail: 'Valid' });

  if (!rawParsed || typeof rawParsed !== 'object' || Array.isArray(rawParsed)) {
    return {
      valid: false,
      byteSize,
      checks: [
        ...checks,
        { key: 'format', label: 'Format', ok: false },
        { key: 'version', label: 'Version', ok: false },
        { key: 'content', label: 'Content', ok: false },
      ],
      errors: ['Root JSON value must be an object ({ ... }).'],
      warnings: [],
      counts: emptyCounts,
      pack: null,
    };
  }

  const obj = rawParsed as Record<string, unknown>;
  const formatOk = obj.format === TUTOR_PACK_FORMAT;
  const versionOk = Number(obj.version) === TUTOR_PACK_VERSION;
  checks.push({
    key: 'format',
    label: 'Format',
    ok: formatOk,
    detail: formatOk ? TUTOR_PACK_FORMAT : String(obj.format ?? 'missing'),
  });
  checks.push({
    key: 'version',
    label: 'Version',
    ok: versionOk,
    detail: versionOk ? `v${TUTOR_PACK_VERSION}` : String(obj.version ?? 'missing'),
  });

  const errors: string[] = [];
  if (!formatOk) {
    errors.push(`Expected "format": "${TUTOR_PACK_FORMAT}" (got "${String(obj.format ?? 'missing')}").`);
  }
  if (!versionOk) {
    errors.push(`Expected "version": ${TUTOR_PACK_VERSION} (got "${String(obj.version ?? 'missing')}").`);
  }

  if (errors.length > 0) {
    checks.push({ key: 'content', label: 'Content', ok: false });
    return {
      valid: false,
      byteSize,
      checks,
      errors,
      warnings: [],
      counts: emptyCounts,
      pack: null,
    };
  }

  const result = parseTutorPack(trimmed, {
    regeneratePlaylistIds: options.regeneratePlaylistIds,
    authorUid: options.authorUid,
  });

  if (!result.ok) {
    checks.push({ key: 'content', label: 'Content', ok: false, detail: 'Empty' });
    return {
      valid: false,
      byteSize,
      checks,
      errors: [result.error],
      warnings: [],
      counts: emptyCounts,
      pack: null,
    };
  }

  const warnings = [...result.warnings];
  collectUnsafeUrlWarnings(obj, warnings);

  const pack = result.pack;
  const counts: TutorPackValidationCounts = {
    lessons: pack.lessons.length,
    vocab: pack.lessons.reduce((sum, l) => sum + l.vocab.length, 0),
    quizzes: pack.quizzes.length,
    questions: pack.quizzes.reduce((sum, q) => sum + q.questions.length, 0),
    playlistItems: pack.playlistItems.length,
    slides:
      pack.playlistItems.reduce((sum, p) => sum + (p.slides?.length || 0), 0) +
      pack.quizzes.reduce((sum, q) => sum + q.questions.filter((item) => item.type === 'SLIDE').length, 0),
    attachments: pack.playlistItems.reduce((sum, p) => sum + (p.attachments?.length || 0), 0),
  };

  if (options.expectedBucket === 'LESSONS' && counts.lessons === 0) {
    checks.push({ key: 'content', label: 'Content', ok: false, detail: '0 lessons' });
    return {
      valid: false,
      byteSize,
      checks,
      errors: ['This pack is valid, but contains no lessons to import here.'],
      warnings,
      counts,
      pack: null,
    };
  }
  if (options.expectedBucket === 'QUIZZES' && counts.quizzes === 0) {
    checks.push({ key: 'content', label: 'Content', ok: false, detail: '0 quizzes' });
    return {
      valid: false,
      byteSize,
      checks,
      errors: ['This pack is valid, but contains no quizzes to import here.'],
      warnings,
      counts,
      pack: null,
    };
  }
  if (options.expectedBucket === 'PLAYLIST' && counts.playlistItems === 0) {
    checks.push({ key: 'content', label: 'Content', ok: false, detail: '0 playlist items' });
    return {
      valid: false,
      byteSize,
      checks,
      errors: ['This pack is valid, but contains no playlist items to import here.'],
      warnings,
      counts,
      pack: null,
    };
  }

  const totalItems = counts.lessons + counts.quizzes + counts.playlistItems;
  checks.push({ key: 'content', label: 'Content', ok: true, detail: `${totalItems} ready` });

  return {
    valid: true,
    byteSize,
    checks,
    errors: [],
    warnings,
    counts,
    pack,
  };
}

