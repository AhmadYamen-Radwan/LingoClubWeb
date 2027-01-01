import type {
  ClassroomPlaylistItem,
  ClassroomPlaylistSlide,
  ClassroomPlaylistStepTag,
  TutorGamePack,
  TutorLesson,
  TutorPlaylistPreset,
  TutorQuiz,
  TutorRoleplay,
} from '../types/tutor';
import {
  MAX_PLAYLIST_BODY_LENGTH,
  MAX_PLAYLIST_ITEMS,
  MAX_PLAYLIST_SLIDES,
  MAX_PLAYLIST_TITLE_LENGTH,
  sanitizeMediaUrl,
  sanitizePlaylistItemId,
} from './classroomPlaylist';

export const PLAYLIST_STEP_ORDER: ClassroomPlaylistStepTag[] = [
  'WARMUP',
  'LEARN',
  'VOCAB',
  'PRACTICE',
  'QUIZ',
  'RECAP',
];

export interface StepTagMeta {
  tag: ClassroomPlaylistStepTag;
  labelEn: string;
  labelAr: string;
  phaseIndex: number;
  tone: 'primary' | 'tertiary' | 'accent' | 'secondary' | 'neutral';
}

const STEP_TAG_MAP: Record<ClassroomPlaylistStepTag, StepTagMeta> = {
  WARMUP: { tag: 'WARMUP', labelEn: 'Warm-up', labelAr: 'تمهيد', phaseIndex: 0, tone: 'accent' },
  LEARN: { tag: 'LEARN', labelEn: 'Lesson', labelAr: 'الشرح', phaseIndex: 1, tone: 'primary' },
  VOCAB: { tag: 'VOCAB', labelEn: 'Vocab', labelAr: 'مفردات', phaseIndex: 2, tone: 'tertiary' },
  PRACTICE: { tag: 'PRACTICE', labelEn: 'Practice', labelAr: 'تطبيق', phaseIndex: 3, tone: 'primary' },
  QUIZ: { tag: 'QUIZ', labelEn: 'Quiz', labelAr: 'اختبار', phaseIndex: 4, tone: 'secondary' },
  RECAP: { tag: 'RECAP', labelEn: 'Recap', labelAr: 'ملخص', phaseIndex: 5, tone: 'neutral' },
};

export function getStepTagMeta(tag?: ClassroomPlaylistStepTag): StepTagMeta | null {
  if (!tag) return null;
  return STEP_TAG_MAP[tag] || null;
}

export function inferStepTagFromKind(item: Pick<ClassroomPlaylistItem, 'kind' | 'stepTag'>): ClassroomPlaylistStepTag {
  if (item.stepTag && STEP_TAG_MAP[item.stepTag]) return item.stepTag;
  switch (item.kind) {
    case 'SLIDES':
      return 'LEARN';
    case 'TRANSCRIPT':
    case 'SPEAKING':
    case 'ROLEPLAY':
    case 'GAME':
      return 'PRACTICE';
    case 'QUIZ':
      return 'QUIZ';
    case 'MEDIA':
      return 'WARMUP';
    default:
      return 'RECAP';
  }
}

export function getQuizzesForLesson(quizzes: TutorQuiz[], lessonId: string): TutorQuiz[] {
  if (!lessonId) return [];
  return quizzes.filter((q) => q.linkedLessonId === lessonId);
}

export function getGamesForLesson(games: TutorGamePack[], lessonId: string): TutorGamePack[] {
  if (!lessonId) return [];
  return games.filter((g) => g.linkedLessonId === lessonId);
}

export function isDirectAudioUrl(url?: string): boolean {
  if (!url) return false;
  const clean = url.trim().toLowerCase().split('?')[0].split('#')[0];
  return (
    clean.endsWith('.mp3') ||
    clean.endsWith('.wav') ||
    clean.endsWith('.ogg') ||
    clean.endsWith('.m4a') ||
    clean.endsWith('.aac') ||
    clean.endsWith('.opus')
  );
}

export function getUnlinkedQuizzes(quizzes: TutorQuiz[]): TutorQuiz[] {
  return quizzes.filter((q) => !q.linkedLessonId);
}

export function getPlaylistItemsForLesson(
  items: ClassroomPlaylistItem[],
  lessonId: string,
  linkedQuizIds: Set<string> = new Set(),
): ClassroomPlaylistItem[] {
  if (!lessonId) return [];
  return items.filter(
    (item) =>
      item.lessonId === lessonId ||
      (item.kind === 'QUIZ' && Boolean(item.refId) && linkedQuizIds.has(item.refId!)),
  );
}

export function getMatchingPresetsForLesson(
  presets: TutorPlaylistPreset[],
  lessonId: string,
  linkedQuizIds: Set<string> = new Set(),
): TutorPlaylistPreset[] {
  if (!lessonId) return [];
  return presets.filter(
    (preset) =>
      preset.linkedLessonId === lessonId ||
      getPlaylistItemsForLesson(preset.items, lessonId, linkedQuizIds).length > 0,
  );
}

/**
 * Merges multiple reusable TutorPlaylistPreset records in order into a single
 * ClassroomPlaylistItem[] sequence ready for a live session. Ensures unique IDs,
 * sequential order indices, capped at MAX_PLAYLIST_ITEMS, and backfills each
 * item's lessonId from its source preset when missing.
 */
export function mergePlaylistPresets(
  presets: TutorPlaylistPreset[],
  authorUid = '',
  nowMs = Date.now(),
): ClassroomPlaylistItem[] {
  const merged: ClassroomPlaylistItem[] = [];
  const usedIds = new Set<string>();

  for (let pIdx = 0; pIdx < presets.length; pIdx += 1) {
    const preset = presets[pIdx];
    const sorted = [...preset.items].sort((a, b) => a.order - b.order || a.createdAtMs - b.createdAtMs);
    for (let iIdx = 0; iIdx < sorted.length; iIdx += 1) {
      if (merged.length >= MAX_PLAYLIST_ITEMS) return merged;
      const item = sorted[iIdx];
      let nextId = sanitizePlaylistItemId(item.id, `m_${pIdx}_${iIdx}_${merged.length}`);
      if (usedIds.has(nextId)) {
        nextId = sanitizePlaylistItemId(`${nextId.slice(0, 44)}_${pIdx}_${iIdx}_${merged.length}`);
      }
      usedIds.add(nextId);
      merged.push({
        ...item,
        id: nextId,
        lessonId: item.lessonId || preset.linkedLessonId || undefined,
        order: merged.length,
        createdByUid: authorUid || item.createdByUid,
        createdAtMs: nowMs + merged.length,
        updatedAtMs: nowMs + merged.length,
      });
    }
  }

  return merged;
}

export function buildCombinedPresetTitle(
  presets: TutorPlaylistPreset[],
  fallback = 'Live Session',
): string {
  const names = presets.map((p) => p.title.trim()).filter(Boolean);
  if (names.length === 0) return fallback.slice(0, 80);
  if (names.length === 1) return names[0].slice(0, 80);
  if (names.length === 2) return `${names[0]} + ${names[1]}`.slice(0, 80);
  return `${names[0]} + ${names[1]} (+${names.length - 2})`.slice(0, 80);
}

export interface PlaylistProgressSummary {
  total: number;
  visibleCount: number;
  activeIndex: number; // -1 if no spotlight
  pct: number;
  activeItem: ClassroomPlaylistItem | null;
  activePhase: StepTagMeta | null;
  phasesPresent: ClassroomPlaylistStepTag[];
}

export function getPlaylistProgressSummary(
  items: ClassroomPlaylistItem[],
  spotlightItemId: string,
): PlaylistProgressSummary {
  const sorted = [...items].sort((a, b) => a.order - b.order || a.createdAtMs - b.createdAtMs);
  const total = sorted.length;
  const visibleCount = sorted.filter((it) => it.visibleToStudents).length;
  const activeIndex = spotlightItemId
    ? sorted.findIndex((it) => it.id === spotlightItemId)
    : -1;
  const activeItem = activeIndex >= 0 ? sorted[activeIndex] : null;
  const pct =
    total === 0
      ? 0
      : activeIndex >= 0
        ? Math.round(((activeIndex + 1) / total) * 100)
        : Math.round((visibleCount / total) * 100);
  const activePhase = activeItem ? getStepTagMeta(inferStepTagFromKind(activeItem)) : null;

  const seenPhases = new Set<ClassroomPlaylistStepTag>();
  for (const it of sorted) {
    seenPhases.add(inferStepTagFromKind(it));
  }
  const phasesPresent = PLAYLIST_STEP_ORDER.filter((tag) => seenPhases.has(tag));

  return {
    total,
    visibleCount,
    activeIndex,
    pct,
    activeItem,
    activePhase,
    phasesPresent,
  };
}

function splitParagraphChunks(text: string, maxChars = 480): string[] {
  const normalized = text.trim();
  if (!normalized) return [];
  const paragraphs = normalized
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
  const chunks: string[] = [];
  let current = '';
  for (const p of paragraphs) {
    if (!current) {
      current = p;
    } else if (current.length + p.length + 2 <= maxChars) {
      current = `${current}\n\n${p}`;
    } else {
      chunks.push(current);
      current = p;
    }
  }
  if (current) chunks.push(current);
  return chunks.slice(0, 4).map((c) => c.slice(0, 650));
}

export interface BuildPlaylistFromLessonOptions {
  authorUid?: string;
  startOrder?: number;
  revealImmediately?: boolean;
  includeSpeaking?: boolean;
  includeTranscript?: boolean;
  includeRecap?: boolean;
  linkedGames?: TutorGamePack[];
  linkedRoleplays?: TutorRoleplay[];
  isArabic?: boolean;
  nowMs?: number;
}

/**
 * Generates a structured, interactive, bilingual ClassroomPlaylistItem[] sequence
 * from a TutorLesson and its linked TutorQuiz, TutorRoleplay, and TutorGamePack items.
 */
export function buildPlaylistFromLesson(
  lesson: TutorLesson,
  linkedQuizzes: TutorQuiz[],
  options: BuildPlaylistFromLessonOptions = {},
): ClassroomPlaylistItem[] {
  const {
    authorUid = '',
    startOrder = 0,
    revealImmediately = true,
    includeSpeaking = true,
    includeTranscript = true,
    includeRecap = true,
    linkedGames = [],
    linkedRoleplays = [],
    isArabic = false,
    nowMs = Date.now(),
  } = options;

  const items: ClassroomPlaylistItem[] = [];
  let order = startOrder;

  const pushItem = (
    draft: Omit<ClassroomPlaylistItem, 'id' | 'order' | 'createdByUid' | 'createdAtMs' | 'updatedAtMs'> & {
      idSeed: string;
    },
  ) => {
    if (items.length >= MAX_PLAYLIST_ITEMS) return;
    const { idSeed, ...rest } = draft;
    const safeId = sanitizePlaylistItemId(`lsn_${lesson.id.slice(0, 18)}_${idSeed}_${order}`);
    items.push({
      ...rest,
      id: safeId,
      title: rest.title.slice(0, MAX_PLAYLIST_TITLE_LENGTH),
      lessonId: lesson.id,
      order,
      createdByUid: authorUid,
      createdAtMs: nowMs + items.length,
      updatedAtMs: nowMs + items.length,
    });
    order += 1;
  };

  // 1. Build structured interactive Slide Deck (Cover + Explanation + Vocab chunks)
  const slides: ClassroomPlaylistSlide[] = [];
  const objectives: string[] = [];
  if (lesson.bodyEn || lesson.bodyAr) {
    objectives.push(
      isArabic ? 'فهم الشرح والأفكار الأساسية للدرس' : 'Understand the core explanation & key takeaways',
    );
  }
  if (lesson.vocab.length > 0) {
    objectives.push(
      isArabic
        ? `إتقان ${lesson.vocab.length} مفردة أساسية مع النطق والأمثلة`
        : `Master ${lesson.vocab.length} key vocabulary word${lesson.vocab.length === 1 ? '' : 's'} with examples`,
    );
  }
  if (includeSpeaking) {
    objectives.push(
      isArabic ? 'تطبيق المفردات في محادثة تفاعلية' : 'Practice using the target language aloud',
    );
  }
  if (linkedQuizzes.length > 0) {
    objectives.push(
      isArabic
        ? `اجتياز ${linkedQuizzes.length} اختبار مرتبط بالدرس`
        : `Complete ${linkedQuizzes.length} linked quiz${linkedQuizzes.length === 1 ? '' : 'zes'}`,
    );
  }

  slides.push({
    emoji: '📘',
    title: lesson.title.slice(0, 90),
    subtitle: lesson.summary
      ? lesson.summary.slice(0, 160)
      : isArabic
        ? 'أهداف الجلسة التفاعلية'
        : 'Interactive Lesson Objectives',
    bullets: objectives.slice(0, 4),
    layout: 'SPOTLIGHT',
    accent: 'INDIGO',
    notes: isArabic
      ? 'ابدأ بسؤال تمهيدي سريع حول عنوان الدرس قبل الانتقال للشرح.'
      : 'Open with a 60-second warm-up question about the lesson title before advancing.',
  });

  const enChunks = splitParagraphChunks(lesson.bodyEn || '');
  const arChunks = splitParagraphChunks(lesson.bodyAr || '');
  const maxChunks = Math.max(enChunks.length, arChunks.length);
  for (let i = 0; i < maxChunks && slides.length < MAX_PLAYLIST_SLIDES - 3; i += 1) {
    const en = enChunks[i] || '';
    const ar = arChunks[i] || '';
    slides.push({
      title:
        maxChunks > 1
          ? `${isArabic ? 'الشرح' : 'Explanation'} (${i + 1}/${maxChunks})`
          : isArabic
            ? 'الشرح الأساسي'
            : 'Core Explanation',
      body: en || undefined,
      arabicNote: ar || undefined,
      layout: 'KEY_TAKEAWAY',
      accent: 'INDIGO',
    });
  }

  // Vocabulary cards inside slides (4 words per card for clean legibility)
  if (lesson.vocab.length > 0) {
    const vocabChunkSize = 4;
    for (let i = 0; i < lesson.vocab.length && slides.length < MAX_PLAYLIST_SLIDES; i += vocabChunkSize) {
      const slice = lesson.vocab.slice(i, i + vocabChunkSize);
      const batchNo = Math.floor(i / vocabChunkSize) + 1;
      const totalBatches = Math.ceil(lesson.vocab.length / vocabChunkSize);
      slides.push({
        emoji: '🗂️',
        title:
          totalBatches > 1
            ? isArabic
              ? `المفردات (${batchNo}/${totalBatches})`
              : `Key Vocabulary (${batchNo}/${totalBatches})`
            : isArabic
              ? 'المفردات الأساسية'
              : 'Key Vocabulary',
        bullets: slice.map((v) =>
          v.meaningAr ? `${v.term} — ${v.meaningAr}` : v.term,
        ),
        arabicNote: slice
          .filter((v) => v.example)
          .map((v) => `• ${v.example}`)
          .join('\n')
          .slice(0, 420) || undefined,
        layout: 'VOCAB_CARD',
        accent: 'MINT',
        notes: isArabic
          ? 'اطلب من الطلاب نطق كل كلمة وتكوين جملة قصيرة من اختيارهم.'
          : 'Have students repeat each term aloud and invent one quick sentence.',
      });
    }
  }

  pushItem({
    idSeed: 'slides',
    kind: 'SLIDES',
    stepTag: 'LEARN',
    title: isArabic ? `شرائح: ${lesson.title}` : `Lesson Slides: ${lesson.title}`,
    body: lesson.summary || undefined,
    slides,
    visibleToStudents: revealImmediately,
  });

  // 2. Interactive Tap-to-Translate Reading Practice (uses 19K+ dictionary & Unknown Words)
  if (includeTranscript && lesson.bodyEn && lesson.bodyEn.trim().length >= 20) {
    pushItem({
      idSeed: 'reading',
      kind: 'TRANSCRIPT',
      stepTag: 'VOCAB',
      speaker: isArabic ? 'نص القراءة' : 'Reading Passage',
      title: isArabic ? `قراءة تفاعلية: ${lesson.title}` : `Interactive Reading: ${lesson.title}`,
      body: lesson.bodyEn.trim().slice(0, MAX_PLAYLIST_BODY_LENGTH),
      visibleToStudents: revealImmediately,
    });
  }

  // 3. Guided Speaking Prompt referencing target vocabulary
  if (includeSpeaking) {
    const sampleTerms = lesson.vocab
      .slice(0, 4)
      .map((v) => v.term)
      .filter(Boolean);
    const promptBody =
      sampleTerms.length > 0
        ? isArabic
          ? `تحدّث لمدة 45 ثانية حول "${lesson.title}" واستخدم كلمتين على الأقل من: ${sampleTerms.join('، ')}.`
          : `Speak for 45 seconds about "${lesson.title}". Try using at least two target words: ${sampleTerms.join(', ')}.`
        : isArabic
          ? `لخّص الفكرة الأهم من درس "${lesson.title}" بأسلوبك في جملتين أو ثلاث.`
          : `In 2–3 sentences, explain the main takeaway from "${lesson.title}" in your own words.`;

    pushItem({
      idSeed: 'speaking',
      kind: 'SPEAKING',
      stepTag: 'PRACTICE',
      speakingAccess: 'APPROVED_ONLY',
      title: isArabic ? `مهمة تحدث: ${lesson.title}` : `Speaking Practice: ${lesson.title}`,
      body: promptBody,
      visibleToStudents: false, // tutor reveals when moving to speaking phase
    });
  }

  // 4. Optional Linked Roleplays (interactive live speaking scenes)
  linkedRoleplays.forEach((rp, ri) => {
    const metaParts: string[] = [
      isArabic ? `${rp.roles.length} أدوار` : `${rp.roles.length} role${rp.roles.length === 1 ? '' : 's'}`,
      isArabic ? `${rp.lines.length} أسطر` : `${rp.lines.length} line${rp.lines.length === 1 ? '' : 's'}`,
    ];
    pushItem({
      idSeed: `rp${ri}`,
      kind: 'ROLEPLAY',
      stepTag: 'PRACTICE',
      refId: rp.id,
      title: rp.title,
      body: rp.goal ? `${rp.goal}\n${metaParts.join(' · ')}` : metaParts.join(' · '),
      visibleToStudents: false,
    });
  });

  // 5. Linked Chamber Games (interactive live vocab review!)
  linkedGames.forEach((gm, gi) => {
    const metaParts: string[] = [
      isArabic ? `${gm.pairs.length} أزواج` : `${gm.pairs.length} pair${gm.pairs.length === 1 ? '' : 's'}`,
      `${gm.timeLimitSec}s`,
    ];
    pushItem({
      idSeed: `gm${gi}`,
      kind: 'GAME',
      stepTag: 'PRACTICE',
      refId: gm.id,
      title: gm.title,
      body: metaParts.join(' · '),
      visibleToStudents: false,
    });
  });

  // 6. Linked Quizzes (real chamber quiz references!)
  linkedQuizzes.forEach((quiz, qi) => {
    const metaParts: string[] = [
      isArabic ? `${quiz.questions.length} سؤال` : `${quiz.questions.length} question${quiz.questions.length === 1 ? '' : 's'}`,
    ];
    if (quiz.cefrLevel && quiz.language !== 'AR') metaParts.push(quiz.cefrLevel);
    if (quiz.dueDateKey) {
      metaParts.push(isArabic ? `موعد التسليم: ${quiz.dueDateKey}` : `Due ${quiz.dueDateKey}`);
    }
    pushItem({
      idSeed: `quiz${qi}`,
      kind: 'QUIZ',
      stepTag: 'QUIZ',
      refId: quiz.id,
      title: quiz.title,
      body: metaParts.join(' · '),
      visibleToStudents: false, // tutor reveals right before launching the quiz
    });
  });

  // 7. Wrap-up & Resource / Audio Recap Card
  if (includeRecap) {
    const safeResource = sanitizeMediaUrl(lesson.resourceUrl);
    const recapLines: string[] = [];
    if (lesson.summary) recapLines.push(lesson.summary);
    if (linkedQuizzes.length > 0) {
      recapLines.push(
        isArabic
          ? `راجع الكلمات المحفوظة ثم أكمل الاختبار المرتبط (${linkedQuizzes.map((q) => q.title).join('، ')}).`
          : `Review any saved Unknown Words and complete: ${linkedQuizzes.map((q) => q.title).join(', ')}.`,
      );
    } else if (lesson.vocab.length > 0) {
      recapLines.push(
        isArabic
          ? `راجع مفردات الدرس (${lesson.vocab.length}) قبل الجلسة القادمة.`
          : `Review all ${lesson.vocab.length} vocabulary word${lesson.vocab.length === 1 ? '' : 's'} before next class.`,
      );
    }

    pushItem({
      idSeed: 'recap',
      kind: 'NOTE',
      stepTag: 'RECAP',
      title: isArabic ? `ملخص الدرس: ${lesson.title}` : `Lesson Recap: ${lesson.title}`,
      body: recapLines.join('\n\n') || (isArabic ? 'عمل رائع! شارك أي سؤال قبل إنهاء الجلسة.' : 'Great work! Share any final questions before wrap-up.'),
      attachments: safeResource
        ? [
            {
              label: isDirectAudioUrl(safeResource)
                ? (isArabic ? 'تسجيل صوتي للدرس' : 'Lesson Audio Clip')
                : (isArabic ? 'مصدر الدرس' : 'Lesson Resource'),
              url: safeResource,
              type: isDirectAudioUrl(safeResource) ? 'AUDIO' : 'LINK',
            },
          ]
        : undefined,
      visibleToStudents: false,
    });
  }

  return items;
}

export interface LessonLearningPathSummary {
  hasNotes: boolean;
  vocabCount: number;
  linkedQuizzes: TutorQuiz[];
  linkedGames: TutorGamePack[];
  matchingPresets: TutorPlaylistPreset[];
  estimatedStepCount: number;
  estimatedMinutes: number;
  readinessPct: number;
}

export function buildLessonLearningPath(
  lesson: TutorLesson,
  quizzes: TutorQuiz[],
  presets: TutorPlaylistPreset[] = [],
  games: TutorGamePack[] = [],
): LessonLearningPathSummary {
  const linkedQuizzes = getQuizzesForLesson(quizzes, lesson.id);
  const linkedGames = getGamesForLesson(games, lesson.id);
  const linkedQuizIds = new Set(linkedQuizzes.map((q) => q.id));
  const matchingPresets = getMatchingPresetsForLesson(presets, lesson.id, linkedQuizIds);
  const hasNotes = Boolean(lesson.bodyEn.trim() || lesson.bodyAr.trim());
  const vocabCount = lesson.vocab.length;

  let estimatedStepCount = 2; // slides + speaking
  if (lesson.bodyEn.trim().length >= 20) estimatedStepCount += 1;
  estimatedStepCount += linkedGames.length;
  estimatedStepCount += linkedQuizzes.length;
  estimatedStepCount += 1; // recap

  const estimatedMinutes = Math.max(
    10,
    6 +
      (hasNotes ? 6 : 0) +
      Math.min(12, Math.ceil(vocabCount * 0.8)) +
      linkedGames.length * 4 +
      linkedQuizzes.reduce((sum, q) => sum + Math.max(4, Math.ceil(q.questions.length * 1.2)), 0),
  );

  let readinessScore = 25; // title/lesson exists
  if (hasNotes) readinessScore += 25;
  if (vocabCount > 0) readinessScore += 25;
  if (linkedQuizzes.length > 0 || linkedGames.length > 0) readinessScore += 25;

  return {
    hasNotes,
    vocabCount,
    linkedQuizzes,
    linkedGames,
    matchingPresets,
    estimatedStepCount,
    estimatedMinutes,
    readinessPct: readinessScore,
  };
}

export function groupPlaylistItemsByLesson(
  items: ClassroomPlaylistItem[],
  lessons: TutorLesson[],
): Array<{
  lessonId: string | null;
  lesson: TutorLesson | null;
  items: ClassroomPlaylistItem[];
}> {
  const lessonById = new Map(lessons.map((l) => [l.id, l]));
  const groups = new Map<string, ClassroomPlaylistItem[]>();
  const orderKeys: string[] = [];

  for (const item of [...items].sort((a, b) => a.order - b.order)) {
    const key = item.lessonId && lessonById.has(item.lessonId) ? item.lessonId : '__general__';
    if (!groups.has(key)) {
      groups.set(key, []);
      orderKeys.push(key);
    }
    groups.get(key)!.push(item);
  }

  return orderKeys.map((key) => ({
    lessonId: key === '__general__' ? null : key,
    lesson: key === '__general__' ? null : lessonById.get(key) || null,
    items: groups.get(key) || [],
  }));
}
