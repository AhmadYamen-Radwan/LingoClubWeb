import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileJson,
  FileQuestion,
  Gamepad2,
  Headphones,
  Layers,
  ListVideo,
  Pencil,
  Play,
  Plus,
  Presentation,
  RotateCcw,
  Search,
  Sparkles,
  Theater,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import type {
  TutorContentStatus,
  TutorGamePack,
  TutorGameScore,
  TutorLesson,
  TutorPlaylistPreset,
  TutorQuiz,
  TutorQuizSubmission,
  TutorRoleplay,
  TutorVocabItem,
} from '../../types/tutor';
import {
  buildLessonLearningPath,
  buildPlaylistFromLesson,
  getGamesForLesson,
  getQuizzesForLesson,
  getStepTagMeta,
  isDirectAudioUrl,
} from '../../utils/lessonPlaylistLinks';
import {
  type ChamberVocabMasteryMap,
  type LessonMasterySummary,
  computeChamberMasteryOverview,
  computeLessonMasterySummary,
  loadChamberVocabMastery,
  normalizeVocabTermKey,
  saveLessonVocabMastery,
} from '../../utils/lessonMastery';
import {
  filterAndSortChamberLessons,
  parseBoardSnapshot,
  sanitizeLessonResourceUrl,
} from '../../utils/tutorChamber';
import {
  deleteChamberLesson,
  reorderChamberLessons,
  saveChamberLesson,
  toggleChamberLessonStatus,
  toggleLessonCompleted,
} from '../../services/tutorChamberService';
import { ConfirmDeleteModal } from './ChamberModals';
import { LazyWhiteboardCanvas } from './LazyWhiteboardCanvas';
import { PlaylistMediaViewer } from './PlaylistMediaViewer';
import { ttsSpeaker } from '../../services/speechMedia';
import { exportLessonAsPdf } from '../../utils/lessonPdfExport';
import { getTutorCopy } from './tutorCopy';

const TutorPackIOModal = lazy(() =>
  import('./TutorPackIOModal').then((m) => ({ default: m.TutorPackIOModal })),
);

function hasBoardData(raw?: string | null): boolean {
  if (!raw || raw.length < 15) return false;
  return raw.includes('"points"') || raw.includes('"tool"');
}

function speakWord(text: string): void {
  const clean = String(text || '').trim();
  if (!clean) return;
  const lang = /[\u0600-\u06FF]/.test(clean) ? 'ar-SA' : 'en-US';
  ttsSpeaker.speak(clean, { lang, rate: 0.92 });
}

type LessonFilter = 'ALL' | 'PUBLISHED' | 'DRAFT' | 'COMPLETED' | 'INCOMPLETE';

export const ChamberLessonsTab: React.FC<{
  chamberId: string;
  chamberTitle?: string;
  currentUid: string;
  displayName: string;
  isManager: boolean;
  isArabic: boolean;
  lessons: TutorLesson[];
  quizzes?: TutorQuiz[];
  games?: TutorGamePack[];
  roleplays?: TutorRoleplay[];
  presets?: TutorPlaylistPreset[];
  submissions?: TutorQuizSubmission[];
  gameScores?: TutorGameScore[];
  completedLessonIds: string[];
  onOpenQuizzes?: (lessonId?: string) => void;
  onOpenGames?: () => void;
  onAutoCompleteLesson?: (lessonId: string, reason: 'QUIZ' | 'VOCAB') => Promise<void>;
  onStartLiveWithLesson?: (
    lesson: TutorLesson,
    linkedQuizzes: TutorQuiz[],
    linkedGames: TutorGamePack[],
    linkedRoleplays: TutorRoleplay[],
  ) => void;
  onSaveLessonPreset?: (
    lesson: TutorLesson,
    linkedQuizzes: TutorQuiz[],
    linkedGames: TutorGamePack[],
    linkedRoleplays: TutorRoleplay[],
  ) => Promise<void>;
  toast: (msg: string, kind?: 'info' | 'badge' | 'error') => void;
}> = ({
  chamberId,
  chamberTitle = '',
  currentUid,
  displayName,
  isManager,
  isArabic,
  lessons,
  quizzes = [],
  games = [],
  roleplays = [],
  presets = [],
  submissions = [],
  gameScores = [],
  completedLessonIds,
  onOpenQuizzes,
  onOpenGames,
  onAutoCompleteLesson,
  onStartLiveWithLesson,
  onSaveLessonPreset,
  toast,
}) => {
  const copy = getTutorCopy(isArabic);
  const [selectedLesson, setSelectedLesson] = useState<TutorLesson | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingLesson, setEditingLesson] = useState<TutorLesson | null>(null);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<LessonFilter>('ALL');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteLesson, setConfirmDeleteLesson] = useState<TutorLesson | null>(null);
  const [packModalOpen, setPackModalOpen] = useState(false);
  const [vocabMasteryMap, setVocabMasteryMap] = useState<ChamberVocabMasteryMap>(() =>
    loadChamberVocabMastery(currentUid, chamberId),
  );

  useEffect(() => {
    setVocabMasteryMap(loadChamberVocabMastery(currentUid, chamberId));
  }, [currentUid, chamberId]);

  const handleMasteredTermsChange = (lessonId: string, masteredTerms: string[]) => {
    const updated = saveLessonVocabMastery(currentUid, chamberId, lessonId, masteredTerms);
    setVocabMasteryMap(updated);
  };

  const learningPathByLesson = useMemo(() => {
    const map = new Map<string, ReturnType<typeof buildLessonLearningPath>>();
    for (const l of lessons) {
      map.set(l.id, buildLessonLearningPath(l, quizzes, presets, games));
    }
    return map;
  }, [lessons, quizzes, presets, games]);

  const masteryByLesson = useMemo(() => {
    const map = new Map<string, LessonMasterySummary>();
    for (const l of lessons) {
      map.set(
        l.id,
        computeLessonMasterySummary({
          lesson: l,
          quizzes,
          submissions,
          games,
          gameScores,
          vocabMasteryMap,
          completedLessonIds,
          currentUid,
        }),
      );
    }
    return map;
  }, [lessons, quizzes, submissions, games, gameScores, vocabMasteryMap, completedLessonIds, currentUid]);

  const chamberOverview = useMemo(() => {
    const publishedSummaries = lessons
      .filter((l) => l.status === 'PUBLISHED')
      .map((l) => masteryByLesson.get(l.id))
      .filter((s): s is LessonMasterySummary => Boolean(s));
    return computeChamberMasteryOverview(publishedSummaries);
  }, [lessons, masteryByLesson]);

  const boardPresenceByLesson = useMemo(() => {
    const map = new Map<string, boolean>();
    for (const l of lessons) {
      map.set(l.id, hasBoardData(l.boardSnapshotJson));
    }
    return map;
  }, [lessons]);

  const sortedAll = useMemo(
    () => filterAndSortChamberLessons(lessons, completedLessonIds, {}),
    [lessons, completedLessonIds],
  );

  const visibleLessons = useMemo(
    () => filterAndSortChamberLessons(lessons, completedLessonIds, { search, filter }),
    [lessons, completedLessonIds, search, filter],
  );

  const { publishedCount, completedPublishedCount, completionPct } = useMemo(() => {
    const completedSet = new Set(completedLessonIds);
    let pub = 0;
    let done = 0;
    for (const l of lessons) {
      if (l.status === 'PUBLISHED') {
        pub += 1;
        if (completedSet.has(l.id)) done += 1;
      }
    }
    return {
      publishedCount: pub,
      completedPublishedCount: done,
      completionPct: pub > 0 ? Math.round((done / pub) * 100) : 0,
    };
  }, [lessons, completedLessonIds]);

  const openNew = () => {
    setEditingLesson(null);
    setEditorOpen(true);
  };

  const openEdit = (lesson: TutorLesson) => {
    setEditingLesson(lesson);
    setEditorOpen(true);
  };

  const handleConfirmDelete = async () => {
    const target = confirmDeleteLesson;
    if (!target) return;
    setBusyId(target.id);
    try {
      await deleteChamberLesson(chamberId, target.id);
      if (selectedLesson?.id === target.id) setSelectedLesson(null);
      if (editingLesson?.id === target.id) {
        setEditorOpen(false);
        setEditingLesson(null);
      }
      setConfirmDeleteLesson(null);
      toast(isArabic ? 'تم حذف الدرس.' : 'Lesson removed.', 'info');
    } catch {
      toast(isArabic ? 'تعذّر حذف الدرس.' : 'Could not remove lesson.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleStatus = async (lesson: TutorLesson) => {
    const nextStatus: TutorContentStatus = lesson.status === 'PUBLISHED' ? 'DRAFT' : 'PUBLISHED';
    setBusyId(lesson.id);
    try {
      await toggleChamberLessonStatus(chamberId, lesson.id, nextStatus);
      toast(
        nextStatus === 'PUBLISHED'
          ? isArabic ? 'تم نشر الدرس للطلاب!' : 'Lesson published!'
          : isArabic ? 'تم تحويل الدرس لمسودة.' : 'Lesson moved to draft.',
        'badge',
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleDuplicate = async (lesson: TutorLesson) => {
    setBusyId(lesson.id);
    try {
      await saveChamberLesson({
        chamberId,
        authorUid: currentUid,
        title: `${lesson.title} (${isArabic ? 'نسخة' : 'Copy'})`.slice(0, 100),
        summary: lesson.summary,
        bodyEn: lesson.bodyEn,
        bodyAr: lesson.bodyAr,
        vocab: lesson.vocab,
        resourceUrl: lesson.resourceUrl,
        boardSnapshotJson: lesson.boardSnapshotJson,
        status: 'DRAFT',
        orderIndex: lessons.length,
      });
      toast(isArabic ? 'تم نسخ الدرس كمسودة.' : 'Lesson duplicated as draft.', 'badge');
    } finally {
      setBusyId(null);
    }
  };

  const handleMove = async (lesson: TutorLesson, direction: 'UP' | 'DOWN') => {
    const idx = sortedAll.findIndex((l) => l.id === lesson.id);
    if (idx === -1) return;
    const swapIdx = direction === 'UP' ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= sortedAll.length) return;
    const reordered = [...sortedAll];
    const tmp = reordered[idx];
    reordered[idx] = reordered[swapIdx];
    reordered[swapIdx] = tmp;
    setBusyId(lesson.id);
    try {
      await reorderChamberLessons(
        chamberId,
        reordered.map((item, i) => ({ id: item.id, orderIndex: i })),
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleComplete = async (lesson: TutorLesson) => {
    const next = await toggleLessonCompleted({
      chamberId,
      memberUid: currentUid,
      displayName,
      currentCompletedIds: completedLessonIds,
      lessonId: lesson.id,
    });
    const marked = next.includes(lesson.id);
    toast(
      marked
        ? isArabic ? 'تم تسجيل إكمال الدرس!' : 'Marked lesson as completed!'
        : isArabic ? 'تم إلغاء علامة الإكمال.' : 'Removed completed mark.',
      'badge',
    );
  };

  const canReorder = isManager && !search.trim() && filter === 'ALL' && sortedAll.length > 1;

  return (
    <div className="stack-md" data-testid="chamber-lessons-tab">
      <div className="card stack-sm tutor-section-head">
        <div className="row-between" style={{ flexWrap: 'wrap', gap: 10 }}>
          <div className="stack-xs" style={{ gap: 2 }}>
            <h3 className="card-title" style={{ margin: 0 }}>{copy.tabs.lessons}</h3>
            <span className="xs muted">
              {isManager
                ? isArabic
                  ? `${publishedCount} منشور · ${lessons.length - publishedCount} مسودة`
                  : `${publishedCount} published · ${lessons.length - publishedCount} draft`
                : isArabic
                ? `أكملت ${completedPublishedCount} من ${publishedCount} درس (${completionPct}%)`
                : `Completed ${completedPublishedCount} of ${publishedCount} lessons (${completionPct}%)`}
            </span>
          </div>
          {isManager ? (
            <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-outline"
                data-testid="lessons-pack-io-btn"
                onClick={() => setPackModalOpen(true)}
              >
                <FileJson size={16} aria-hidden="true" />
                <span>{isArabic ? 'استيراد / تصدير' : 'Import / Export'}</span>
              </button>
              <button type="button" className="btn btn-primary" data-testid="add-lesson-btn" onClick={openNew}>
                <Plus size={16} />
                <span>{copy.addLesson}</span>
              </button>
            </div>
          ) : null}
        </div>

        {!isManager && publishedCount > 0 ? (
          <div className="chamber-mastery-overview" data-testid="chamber-mastery-overview">
            <div className="row-between" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <span className="xs strong">
                {isArabic ? 'تقدّمك التلقائي عبر الجلسات' : 'Automatic Progress Across Sessions'}
              </span>
              <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <span className="lesson-mastery-pill is-mastered">
                  {isArabic
                    ? `${chamberOverview.masteredLessons}/${chamberOverview.totalLessons} مُتقَن`
                    : `${chamberOverview.masteredLessons}/${chamberOverview.totalLessons} mastered`}
                </span>
                {chamberOverview.totalVocabCount > 0 ? (
                  <span className="lesson-mastery-pill">
                    {isArabic
                      ? `المفردات ${chamberOverview.totalVocabMastered}/${chamberOverview.totalVocabCount}`
                      : `Vocab ${chamberOverview.totalVocabMastered}/${chamberOverview.totalVocabCount}`}
                  </span>
                ) : null}
                <span className="xs strong mono tabular-nums" style={{ color: 'var(--primary)' }}>
                  {chamberOverview.avgMasteryPct}%
                </span>
              </div>
            </div>
            <div className="tutor-progress-track" aria-label={isArabic ? 'نسبة إتقان الدروس' : 'Overall lesson mastery'}>
              <div className="tutor-progress-fill" style={{ width: `${chamberOverview.avgMasteryPct}%` }} />
            </div>
          </div>
        ) : null}

        {lessons.length > 0 ? (
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <div style={{ position: 'relative', flex: '1 1 200px', minWidth: 160 }}>
              <Search
                size={15}
                style={{
                  position: 'absolute',
                  top: '50%',
                  insetInlineStart: 12,
                  transform: 'translateY(-50%)',
                  color: 'var(--muted)',
                  pointerEvents: 'none',
                }}
              />
              <input
                type="search"
                className="field"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={isArabic ? 'ابحث في الدروس أو المفردات...' : 'Search lessons or vocab...'}
                style={{ paddingInlineStart: 36, minHeight: 40 }}
              />
            </div>

            <div className="row wb-scroll-rail" style={{ gap: 6, overflowX: 'auto' }}>
              {(isManager
                ? ([
                    { id: 'ALL', label: isArabic ? 'الكل' : 'All' },
                    { id: 'PUBLISHED', label: copy.published },
                    { id: 'DRAFT', label: copy.draft },
                  ] as Array<{ id: LessonFilter; label: string }>)
                : ([
                    { id: 'ALL', label: isArabic ? 'الكل' : 'All' },
                    { id: 'INCOMPLETE', label: isArabic ? 'غير مكتمل' : 'Remaining' },
                    { id: 'COMPLETED', label: copy.completed },
                  ] as Array<{ id: LessonFilter; label: string }>)
              ).map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  className={filter === chip.id ? 'tutor-tab-pill is-active' : 'tutor-tab-pill'}
                  style={{ minHeight: 36, padding: '4px 12px', fontSize: '0.8rem' }}
                  onClick={() => setFilter(chip.id)}
                >
                  {chip.label}
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </div>

      {lessons.length === 0 ? (
        <div className="card tutor-empty-card" data-testid="lessons-empty-state">
          <BookOpen size={34} style={{ color: 'var(--primary)' }} aria-hidden="true" />
          <div className="stack-xs" style={{ gap: 4, maxWidth: 420 }}>
            <strong className="small">
              {isArabic ? 'لا توجد دروس بعد' : 'No lessons yet'}
            </strong>
            <p className="xs muted" style={{ margin: 0, lineHeight: 1.6 }}>
              {isManager
                ? (isArabic
                    ? 'ابدأ بإضافة أول درس أو استيراد حزمة JSON لتوليد الشرائح والمفردات والاختبارات تلقائياً في البث المباشر.'
                    : 'Create your first lesson or import a JSON pack to automatically generate live slides, vocab lab cards, and linked playlists.')
                : (isArabic
                    ? 'سيشارك معلمك الدروس والمفردات هنا قريباً. كل تقدّمك يُحفظ تلقائياً عبر الجلسات.'
                    : 'Your tutor will publish lessons and vocabulary here soon. All your progress saves automatically across sessions.')}
            </p>
          </div>
          {isManager ? (
            <div className="row" style={{ gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
              <button type="button" className="btn btn-primary" onClick={openNew}>
                <Plus size={15} />
                <span>{copy.addLesson}</span>
              </button>
              <button type="button" className="btn btn-outline" onClick={() => setPackModalOpen(true)}>
                <FileJson size={15} />
                <span>{isArabic ? 'استيراد حزمة' : 'Import Pack'}</span>
              </button>
            </div>
          ) : null}
        </div>
      ) : visibleLessons.length === 0 ? (
        <div className="card tutor-empty-card" style={{ padding: 24 }}>
          <Search size={24} style={{ color: 'var(--muted)' }} aria-hidden="true" />
          <p className="small muted" style={{ margin: 0 }}>
            {isArabic ? 'لا توجد دروس مطابقة لبحثك.' : 'No lessons match your filter.'}
          </p>
          <button
            type="button"
            className="btn btn-outline"
            style={{ minHeight: 34, fontSize: 12 }}
            onClick={() => {
              setSearch('');
              setFilter('ALL');
            }}
          >
            <RotateCcw size={13} />
            <span>{isArabic ? 'إعادة تعيين البحث' : 'Reset filters'}</span>
          </button>
        </div>
      ) : (
        <div className="stack-sm">
          {visibleLessons.map((lesson, idx) => {
            const isDone = completedLessonIds.includes(lesson.id);
            const hasBoard = boardPresenceByLesson.get(lesson.id) || false;
            const pathInfo = learningPathByLesson.get(lesson.id);
            const mastery = masteryByLesson.get(lesson.id);
            const linkedQuizCount = pathInfo?.linkedQuizzes.length || 0;
            const linkedGameCount = pathInfo?.linkedGames.length || 0;
            const presetCount = pathInfo?.matchingPresets.length || 0;
            const busy = busyId === lesson.id;
            const cardTone = isDone || mastery?.tier === 'MASTERED' ? 'is-done' : lesson.status === 'DRAFT' ? 'is-draft' : '';

            return (
              <div
                key={lesson.id}
                className={`card tutor-lesson-card ${cardTone}`}
                style={{ opacity: busy ? 0.65 : 1 }}
              >
                <div className="stack-xs" style={{ flex: 1, minWidth: 0, gap: 6 }}>
                  <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                    <span className="badge-pill mono tabular-nums" style={{ background: 'var(--primary-soft)', color: 'var(--primary)' }}>
                      #{idx + 1}
                    </span>
                    <button
                      type="button"
                      style={{
                        fontWeight: 800,
                        fontSize: '1.02rem',
                        textAlign: 'start',
                        background: 'none',
                        border: 'none',
                        padding: 0,
                        cursor: 'pointer',
                        color: 'var(--ink)',
                        overflowWrap: 'anywhere',
                      }}
                      onClick={() => setSelectedLesson(lesson)}
                    >
                      <bdi dir="auto">{lesson.title}</bdi>
                    </button>
                    {lesson.status === 'DRAFT' ? (
                      <span className="badge-pill" style={{ background: 'var(--accent-soft)', color: 'var(--on-accent-soft)' }}>
                        {copy.draft}
                      </span>
                    ) : isDone ? (
                      <span className="badge-pill" style={{ background: 'var(--tertiary-soft)', color: 'var(--on-tertiary-soft)' }}>
                        <CheckCircle2 size={12} /> {copy.completed}
                      </span>
                    ) : null}
                  </div>

                  {lesson.summary ? (
                    <p className="small muted" style={{ margin: 0, lineHeight: 1.5 }} dir="auto">{lesson.summary}</p>
                  ) : null}

                  <div className="tutor-meta-chips">
                    {lesson.vocab.length > 0 ? (
                      <span className="tutor-meta-chip">
                        {lesson.vocab.length} {isArabic ? 'مفردات' : 'vocab'}
                      </span>
                    ) : null}
                    {lesson.bodyAr ? (
                      <span className="tutor-meta-chip">
                        {isArabic ? 'شرح عربي' : 'AR notes'}
                      </span>
                    ) : null}
                    {lesson.bodyEn ? (
                      <span className="tutor-meta-chip">
                        {isArabic ? 'شرح إنجليزي' : 'EN notes'}
                      </span>
                    ) : null}
                    {hasBoard ? (
                      <span className="tutor-meta-chip">
                        {isArabic ? 'لقطة سبورة' : 'Board attached'}
                      </span>
                    ) : null}
                    {pathInfo ? (
                      <span className="tutor-meta-chip">
                        <Clock size={11} />
                        <span>~{pathInfo.estimatedMinutes} {isArabic ? 'د' : 'min'}</span>
                      </span>
                    ) : null}
                    {linkedQuizCount > 0 ? (
                      <button
                        type="button"
                        className="tutor-meta-chip tutor-meta-chip-action"
                        onClick={() => onOpenQuizzes?.(lesson.id)}
                      >
                        <FileQuestion size={11} />
                        <span>{linkedQuizCount} {isArabic ? 'اختبار مرتبط' : linkedQuizCount === 1 ? 'linked quiz' : 'linked quizzes'}</span>
                      </button>
                    ) : null}
                    {linkedGameCount > 0 ? (
                      <button
                        type="button"
                        className="tutor-meta-chip tutor-meta-chip-action"
                        onClick={() => onOpenGames?.()}
                      >
                        <Gamepad2 size={11} />
                        <span>{linkedGameCount} {isArabic ? 'لعبة مرتبطة' : linkedGameCount === 1 ? 'game' : 'games'}</span>
                      </button>
                    ) : null}
                    {lesson.resourceUrl && isDirectAudioUrl(lesson.resourceUrl) ? (
                      <span className="tutor-meta-chip">
                        <Headphones size={11} />
                        <span>{isArabic ? 'صوت مرفق' : 'Audio clip'}</span>
                      </span>
                    ) : null}
                    {isManager && presetCount > 0 ? (
                      <span className="tutor-meta-chip" style={{ borderColor: 'var(--tertiary)', color: 'var(--tertiary)' }}>
                        <ListVideo size={11} />
                        <span>{isArabic ? `${presetCount} قائمة محفوظة` : `${presetCount} saved playlist${presetCount === 1 ? '' : 's'}`}</span>
                      </span>
                    ) : isManager && pathInfo ? (
                      <span className="tutor-meta-chip">
                        <Layers size={11} />
                        <span>{pathInfo.estimatedStepCount} {isArabic ? 'خطوات جاهزة' : 'live steps'}</span>
                      </span>
                    ) : null}
                  </div>

                  {!isManager && mastery && (mastery.vocabMastered > 0 || mastery.bestQuizPct !== null || mastery.bestGamePct !== null) ? (
                    <div className="lesson-mastery-strip">
                      {mastery.vocabTotal > 0 ? (
                        <span className={`lesson-mastery-pill${mastery.vocabPct === 100 ? ' is-mastered' : ''}`}>
                          {isArabic
                            ? `مفردات ${mastery.vocabMastered}/${mastery.vocabTotal}`
                            : `Vocab ${mastery.vocabMastered}/${mastery.vocabTotal}`}
                        </span>
                      ) : null}
                      {mastery.bestQuizPct !== null ? (
                        <span className={`lesson-mastery-pill${mastery.passedQuiz ? ' is-mastered' : ''}`}>
                          {isArabic ? `أفضل اختبار ${mastery.bestQuizPct}%` : `Quiz ${mastery.bestQuizPct}%`}
                        </span>
                      ) : null}
                      {mastery.bestGamePct !== null ? (
                        <span className="lesson-mastery-pill">
                          {isArabic ? `لعبة ${mastery.bestGamePct}%` : `Game ${mastery.bestGamePct}%`}
                        </span>
                      ) : null}
                      <div className="lesson-progress-track" style={{ flex: '1 1 80px', maxWidth: 140, height: 6 }} aria-hidden="true">
                        <div className="lesson-progress-fill" style={{ width: `${mastery.overallPct}%` }} />
                      </div>
                      <span className="xs mono tabular-nums strong" style={{ color: mastery.tier === 'MASTERED' ? 'var(--tertiary)' : 'var(--primary)' }}>
                        {mastery.overallPct}%
                      </span>
                    </div>
                  ) : null}
                </div>

                <div className="row" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                  <button type="button" className="btn btn-outline" onClick={() => setSelectedLesson(lesson)}>
                    <BookOpen size={14} />
                    <span>{isArabic ? 'استكشاف' : 'Open'}</span>
                  </button>
                  {isManager && onStartLiveWithLesson ? (
                    <button
                      type="button"
                      className="btn btn-primary"
                      data-testid={`teach-lesson-live-${lesson.id}`}
                      onClick={() =>
                        onStartLiveWithLesson(
                          lesson,
                          pathInfo?.linkedQuizzes || [],
                          pathInfo?.linkedGames || [],
                          [],
                        )
                      }
                    >
                      <Play size={14} />
                      <span>{isArabic ? 'بث مباشر' : 'Teach Live'}</span>
                    </button>
                  ) : null}
                  {!isManager ? (
                    <button
                      type="button"
                      className={isDone ? 'btn btn-outline' : 'btn btn-primary'}
                      onClick={() => void handleToggleComplete(lesson)}
                    >
                      <CheckCircle2 size={15} />
                      <span>{isDone ? copy.completed : copy.markComplete}</span>
                    </button>
                  ) : (
                    <>
                      {canReorder ? (
                        <>
                          <button
                            type="button"
                            className="btn-icon"
                            aria-label={isArabic ? 'تحريك للأعلى' : 'Move up'}
                            disabled={busy || idx === 0}
                            onClick={() => void handleMove(lesson, 'UP')}
                          >
                            <ArrowUp size={15} />
                          </button>
                          <button
                            type="button"
                            className="btn-icon"
                            aria-label={isArabic ? 'تحريك للأسفل' : 'Move down'}
                            disabled={busy || idx === visibleLessons.length - 1}
                            onClick={() => void handleMove(lesson, 'DOWN')}
                          >
                            <ArrowDown size={15} />
                          </button>
                        </>
                      ) : null}
                      <button
                        type="button"
                        className="btn-icon"
                        aria-label={lesson.status === 'PUBLISHED' ? (isArabic ? 'تحويل لمسودة' : 'Move to draft') : copy.publish}
                        disabled={busy}
                        onClick={() => void handleToggleStatus(lesson)}
                      >
                        {lesson.status === 'PUBLISHED' ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                      <button
                        type="button"
                        className="btn-icon"
                        aria-label={isArabic ? 'نسخ الدرس' : 'Duplicate lesson'}
                        disabled={busy}
                        onClick={() => void handleDuplicate(lesson)}
                      >
                        <Copy size={15} />
                      </button>
                      <button type="button" className="btn-icon" aria-label={copy.edit} disabled={busy} onClick={() => openEdit(lesson)}>
                        <Pencil size={15} />
                      </button>
                      <button
                        type="button"
                        className="btn-icon"
                        data-testid={`delete-lesson-btn-${lesson.id}`}
                        aria-label={`${copy.delete} ${lesson.title}`}
                        style={{ color: 'var(--secondary)' }}
                        disabled={busy}
                        onClick={() => setConfirmDeleteLesson(lesson)}
                      >
                        <Trash2 size={15} />
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {selectedLesson ? (
        <LessonReaderModal
          chamberTitle={chamberTitle}
          lesson={selectedLesson}
          linkedQuizzes={getQuizzesForLesson(quizzes, selectedLesson.id)}
          linkedGames={getGamesForLesson(games, selectedLesson.id)}
          roleplays={roleplays}
          matchingPresets={learningPathByLesson.get(selectedLesson.id)?.matchingPresets || []}
          submissions={submissions}
          gameScores={gameScores}
          currentUid={currentUid}
          masterySummary={masteryByLesson.get(selectedLesson.id)}
          savedMasteredTerms={vocabMasteryMap[selectedLesson.id]?.masteredTerms || []}
          onMasteredTermsChange={(terms) => handleMasteredTermsChange(selectedLesson.id, terms)}
          onAutoCompleteLesson={onAutoCompleteLesson}
          isArabic={isArabic}
          isDone={completedLessonIds.includes(selectedLesson.id)}
          isManager={isManager}
          toast={toast}
          onClose={() => setSelectedLesson(null)}
          onOpenQuizzes={
            onOpenQuizzes
              ? () => {
                  const id = selectedLesson.id;
                  setSelectedLesson(null);
                  onOpenQuizzes(id);
                }
              : undefined
          }
          onOpenGames={
            onOpenGames
              ? () => {
                  setSelectedLesson(null);
                  onOpenGames();
                }
              : undefined
          }
          onStartLiveWithLesson={
            onStartLiveWithLesson
              ? (selectedRps) => {
                  const target = selectedLesson;
                  const lq = getQuizzesForLesson(quizzes, target.id);
                  const lg = getGamesForLesson(games, target.id);
                  setSelectedLesson(null);
                  onStartLiveWithLesson(target, lq, lg, selectedRps);
                }
              : undefined
          }
          onSaveLessonPreset={
            onSaveLessonPreset
              ? async (selectedRps) => {
                  const lq = getQuizzesForLesson(quizzes, selectedLesson.id);
                  const lg = getGamesForLesson(games, selectedLesson.id);
                  await onSaveLessonPreset(selectedLesson, lq, lg, selectedRps);
                }
              : undefined
          }
          onEdit={
            isManager
              ? () => {
                  const target = selectedLesson;
                  setSelectedLesson(null);
                  openEdit(target);
                }
              : undefined
          }
          onDelete={isManager ? () => setConfirmDeleteLesson(selectedLesson) : undefined}
          onToggleComplete={() => void handleToggleComplete(selectedLesson)}
        />
      ) : null}

      {editorOpen ? (
        <LessonEditorModal
          chamberId={chamberId}
          authorUid={currentUid}
          initialLesson={editingLesson}
          nextOrderIndex={lessons.length}
          isArabic={isArabic}
          onClose={() => setEditorOpen(false)}
          onDelete={
            editingLesson
              ? () => setConfirmDeleteLesson(editingLesson)
              : undefined
          }
          onSaved={() => {
            setEditorOpen(false);
            toast(isArabic ? 'تم حفظ الدرس بنجاح!' : 'Lesson saved!', 'badge');
          }}
        />
      ) : null}

      {confirmDeleteLesson ? (
        <ConfirmDeleteModal
          isArabic={isArabic}
          title={copy.deleteLessonTitle}
          description={copy.deleteLessonDesc(confirmDeleteLesson.title)}
          confirmLabel={copy.deleteLessonConfirm}
          busy={busyId === confirmDeleteLesson.id}
          testId="confirm-delete-lesson-modal"
          onCancel={() => setConfirmDeleteLesson(null)}
          onConfirm={handleConfirmDelete}
        />
      ) : null}

      {packModalOpen ? (
        <Suspense fallback={null}>
          <TutorPackIOModal
            mode="LESSONS"
            isArabic={isArabic}
            authorUid={currentUid}
            lessons={sortedAll}
            onNotify={toast}
            onClose={() => setPackModalOpen(false)}
            onImportLessons={async (importedLessons, importAsDraft) => {
              for (let i = 0; i < importedLessons.length; i += 1) {
                const l = importedLessons[i];
                await saveChamberLesson({
                  chamberId,
                  authorUid: currentUid,
                  title: l.title,
                  summary: l.summary,
                  bodyEn: l.bodyEn,
                  bodyAr: l.bodyAr,
                  vocab: l.vocab,
                  resourceUrl: l.resourceUrl,
                  boardSnapshotJson: l.boardSnapshotJson,
                  status: importAsDraft ? 'DRAFT' : l.status,
                  orderIndex: lessons.length + i,
                });
              }
            }}
          />
        </Suspense>
      ) : null}
    </div>
  );
};

type ReaderTab = 'OVERVIEW' | 'VOCAB' | 'QUIZZES';

const LessonReaderModal: React.FC<{
  chamberTitle?: string;
  lesson: TutorLesson;
  linkedQuizzes: TutorQuiz[];
  linkedGames: TutorGamePack[];
  roleplays: TutorRoleplay[];
  matchingPresets: TutorPlaylistPreset[];
  submissions: TutorQuizSubmission[];
  gameScores: TutorGameScore[];
  currentUid: string;
  masterySummary?: LessonMasterySummary;
  savedMasteredTerms: string[];
  onMasteredTermsChange: (terms: string[]) => void;
  onAutoCompleteLesson?: (lessonId: string, reason: 'QUIZ' | 'VOCAB') => Promise<void>;
  isArabic: boolean;
  isDone: boolean;
  isManager: boolean;
  toast: (msg: string, kind?: 'info' | 'badge' | 'error') => void;
  onClose: () => void;
  onOpenQuizzes?: () => void;
  onOpenGames?: () => void;
  onStartLiveWithLesson?: (selectedRoleplays: TutorRoleplay[]) => void;
  onSaveLessonPreset?: (selectedRoleplays: TutorRoleplay[]) => Promise<void>;
  onEdit?: () => void;
  onDelete?: () => void;
  onToggleComplete: () => void;
}> = ({
  chamberTitle = '',
  lesson,
  linkedQuizzes,
  linkedGames,
  roleplays,
  matchingPresets,
  submissions,
  gameScores,
  currentUid,
  masterySummary,
  savedMasteredTerms,
  onMasteredTermsChange,
  onAutoCompleteLesson,
  isArabic,
  isDone,
  isManager,
  toast,
  onClose,
  onOpenQuizzes,
  onOpenGames,
  onStartLiveWithLesson,
  onSaveLessonPreset,
  onEdit,
  onDelete,
  onToggleComplete,
}) => {
  const copy = getTutorCopy(isArabic);
  const safeUrl = sanitizeLessonResourceUrl(lesson.resourceUrl);
  const boardStrokes = parseBoardSnapshot(lesson.boardSnapshotJson);
  const [readerTab, setReaderTab] = useState<ReaderTab>('OVERVIEW');
  const [practiceHideMeanings, setPracticeHideMeanings] = useState(false);
  const [revealedIndices, setRevealedIndices] = useState<Set<number>>(() => new Set());
  const [showSlidePreview, setShowSlidePreview] = useState(false);
  const [attachedRoleplayId, setAttachedRoleplayId] = useState<string>('');
  const [savingPreset, setSavingPreset] = useState(false);
  const autoCompletedRef = useRef(false);

  const selectedRoleplays = useMemo(() => {
    if (!attachedRoleplayId) return [];
    const found = roleplays.find((r) => r.id === attachedRoleplayId);
    return found ? [found] : [];
  }, [attachedRoleplayId, roleplays]);

  const masteredKeySet = useMemo(
    () => new Set(savedMasteredTerms.map((t) => normalizeVocabTermKey(t)).filter(Boolean)),
    [savedMasteredTerms],
  );

  const masteredCount = useMemo(() => {
    const keys = new Set(lesson.vocab.map((v) => normalizeVocabTermKey(v.term)).filter(Boolean));
    let count = 0;
    keys.forEach((k) => {
      if (masteredKeySet.has(k)) count += 1;
    });
    return count;
  }, [lesson.vocab, masteredKeySet]);

  const previewSteps = useMemo(
    () =>
      buildPlaylistFromLesson(lesson, linkedQuizzes, {
        linkedGames,
        linkedRoleplays: selectedRoleplays,
        isArabic,
      }),
    [lesson, linkedQuizzes, linkedGames, selectedRoleplays, isArabic],
  );

  const bestQuizPctById = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of submissions) {
      if (s.studentUid !== currentUid) continue;
      const cur = map.get(s.quizId);
      const pct = Math.round(s.accuracyPct);
      if (cur === undefined || pct > cur) map.set(s.quizId, pct);
    }
    return map;
  }, [submissions, currentUid]);

  const bestGamePctById = useMemo(() => {
    const map = new Map<string, number>();
    for (const gs of gameScores) {
      if (gs.studentUid !== currentUid) continue;
      const cur = map.get(gs.gameId);
      const pct = Math.round(gs.accuracyPct);
      if (cur === undefined || pct > cur) map.set(gs.gameId, pct);
    }
    return map;
  }, [gameScores, currentUid]);

  const toggleReveal = (idx: number) => {
    setRevealedIndices((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  const toggleMasteredTerm = (term: string) => {
    const key = normalizeVocabTermKey(term);
    if (!key) return;
    const next = new Set(masteredKeySet);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    const list = Array.from(next);
    onMasteredTermsChange(list);

    if (!isManager && !isDone && !autoCompletedRef.current && onAutoCompleteLesson) {
      const uniqueLessonKeys = Array.from(
        new Set(lesson.vocab.map((v) => normalizeVocabTermKey(v.term)).filter(Boolean)),
      );
      if (uniqueLessonKeys.length >= 2 && uniqueLessonKeys.every((k) => next.has(k))) {
        autoCompletedRef.current = true;
        void onAutoCompleteLesson(lesson.id, 'VOCAB');
      }
    }
  };

  const handleSavePreset = async () => {
    if (!onSaveLessonPreset) return;
    setSavingPreset(true);
    try {
      await onSaveLessonPreset(selectedRoleplays);
    } finally {
      setSavingPreset(false);
    }
  };

  const uniqueVocabTotal = new Set(
    lesson.vocab.map((v) => normalizeVocabTermKey(v.term)).filter(Boolean),
  ).size;
  const vocabMasteredPct =
    uniqueVocabTotal > 0 ? Math.round((masteredCount / uniqueVocabTotal) * 100) : 0;
  const practiceCount = linkedQuizzes.length + linkedGames.length;
  const resourceIsAudio = Boolean(safeUrl && isDirectAudioUrl(safeUrl));

  const handleDownloadPdf = () => {
    const result = exportLessonAsPdf({
      chamberTitle,
      lesson,
      quizzes: linkedQuizzes.filter((qz) => isManager || qz.status === 'PUBLISHED'),
      games: linkedGames.filter((gm) => isManager || gm.status === 'PUBLISHED'),
      roleplays: selectedRoleplays.length > 0
        ? selectedRoleplays
        : roleplays.filter((rp) => isManager || rp.status === 'PUBLISHED'),
      presets: matchingPresets,
      isArabic,
      includeAnswers: isManager,
    });
    toast(
      result === 'PRINT'
        ? isArabic
          ? 'اختر "حفظ كـ PDF" من نافذة الطباعة.'
          : 'Choose "Save as PDF" in the print dialog.'
        : isArabic
          ? 'تم تحميل ملف المراجعة الجاهز للطباعة.'
          : 'Downloaded printable review sheet.',
      'badge',
    );
  };

  return createPortal(
    <div className="modal-root" role="dialog" aria-modal="true" aria-labelledby="lesson-reader-title" dir={isArabic ? 'rtl' : 'ltr'}>
      <div className="modal-card tutor-modal-card stack-md" style={{ maxWidth: 840 }}>
        <div className="row-between" style={{ gap: 12, alignItems: 'flex-start' }}>
          <div className="stack-xs" style={{ gap: 4, minWidth: 0 }}>
            <h2 id="lesson-reader-title" className="card-title" style={{ margin: 0 }} dir="auto">{lesson.title}</h2>
            <div className="row" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              <span className="xs muted">{lesson.status === 'DRAFT' ? copy.draft : copy.published}</span>
              <span className="xs muted">·</span>
              <span className="xs muted">{lesson.vocab.length} {isArabic ? 'مفردة' : 'vocab'}</span>
              <span className="xs muted">·</span>
              <span className="xs muted">
                {linkedQuizzes.length} {isArabic ? 'اختبار' : linkedQuizzes.length === 1 ? 'quiz' : 'quizzes'}
              </span>
              {linkedGames.length > 0 ? (
                <>
                  <span className="xs muted">·</span>
                  <span className="xs muted">
                    {linkedGames.length} {isArabic ? 'ألعاب' : linkedGames.length === 1 ? 'game' : 'games'}
                  </span>
                </>
              ) : null}
              {!isManager && masterySummary ? (
                <span className={`lesson-mastery-pill${masterySummary.tier === 'MASTERED' ? ' is-mastered' : ''}`}>
                  {isArabic ? `إتقان ${masterySummary.overallPct}%` : `${masterySummary.overallPct}% mastery`}
                </span>
              ) : null}
            </div>
          </div>
          <button type="button" className="btn-icon" aria-label={copy.cancel} onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        {/* Interactive 3-tab learning bar */}
        <div className="lesson-reader-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={readerTab === 'OVERVIEW'}
            className={`lesson-reader-tab${readerTab === 'OVERVIEW' ? ' is-active' : ''}`}
            onClick={() => setReaderTab('OVERVIEW')}
          >
            <BookOpen size={14} aria-hidden="true" />
            <span>{isArabic ? 'نظرة عامة' : 'Overview'}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={readerTab === 'VOCAB'}
            className={`lesson-reader-tab${readerTab === 'VOCAB' ? ' is-active' : ''}`}
            onClick={() => setReaderTab('VOCAB')}
          >
            <Sparkles size={14} aria-hidden="true" />
            <span>
              {isArabic
                ? `المفردات (${masteredCount}/${lesson.vocab.length})`
                : `Vocab Lab (${masteredCount}/${lesson.vocab.length})`}
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={readerTab === 'QUIZZES'}
            className={`lesson-reader-tab${readerTab === 'QUIZZES' ? ' is-active' : ''}`}
            onClick={() => setReaderTab('QUIZZES')}
          >
            <ListVideo size={14} aria-hidden="true" />
            <span>
              {isArabic
                ? `التدريب والقائمة (${practiceCount})`
                : `Practice & Playlist (${practiceCount})`}
            </span>
          </button>
        </div>

        {readerTab === 'OVERVIEW' ? (
          <div className="stack-md">
            {/* Learning journey strip */}
            <div className="lesson-path-strip" aria-label={isArabic ? 'مسار الدرس' : 'Lesson flow'}>
              <span className="lesson-path-node is-ready">1. {isArabic ? 'الشرح' : 'Notes'}</span>
              <span className="lesson-path-arrow" aria-hidden="true">{isArabic ? '←' : '→'}</span>
              <button type="button" className={`lesson-path-node${lesson.vocab.length > 0 ? ' is-ready' : ''}`} onClick={() => setReaderTab('VOCAB')}>
                2. {isArabic ? 'المفردات' : 'Vocab'} ({masteredCount}/{lesson.vocab.length})
              </button>
              <span className="lesson-path-arrow" aria-hidden="true">{isArabic ? '←' : '→'}</span>
              <button type="button" className={`lesson-path-node${practiceCount > 0 ? ' is-ready' : ''}`} onClick={() => setReaderTab('QUIZZES')}>
                3. {isArabic ? 'التدريب' : 'Practice'} ({practiceCount})
              </button>
            </div>

            {lesson.summary ? (
              <div className="surface-soft" style={{ padding: '10px 14px', borderRadius: 12 }}>
                <p className="small" style={{ margin: 0, lineHeight: 1.6 }} dir="auto">{lesson.summary}</p>
              </div>
            ) : null}

            {/* Inline Slide Deck Preview Toggle */}
            {previewSteps[0]?.slides?.length ? (
              <div className="stack-xs">
                <div className="row-between" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                  <button
                    type="button"
                    className={showSlidePreview ? 'btn btn-primary' : 'btn btn-outline'}
                    style={{ minHeight: 36, fontSize: 12 }}
                    data-testid="toggle-lesson-slide-preview-btn"
                    onClick={() => setShowSlidePreview((v) => !v)}
                  >
                    <Presentation size={14} aria-hidden="true" />
                    <span>
                      {showSlidePreview
                        ? (isArabic ? 'إخفاء شرائح العرض' : 'Hide Interactive Slides')
                        : (isArabic
                            ? `معاينة الشرائح التفاعلية (${previewSteps[0].slides.length})`
                            : `Preview Interactive Slides (${previewSteps[0].slides.length})`)}
                    </span>
                  </button>
                </div>
                {showSlidePreview ? (
                  <PlaylistMediaViewer
                    item={previewSteps[0]}
                    isManager={isManager}
                    isArabic={isArabic}
                    sessionTitle={lesson.title}
                  />
                ) : null}
              </div>
            ) : null}

            {lesson.bodyAr || lesson.bodyEn ? (
              <div className={lesson.bodyAr && lesson.bodyEn ? 'grid-2' : 'stack-xs'} style={{ gap: 12 }}>
                {lesson.bodyEn ? (
                  <div className="surface-soft stack-xs" style={{ padding: 14, borderRadius: 12 }} dir="ltr">
                    <div className="row-between" style={{ alignItems: 'center' }}>
                      <span className="xs muted strong">English Notes</span>
                      <button
                        type="button"
                        className="btn-icon"
                        aria-label={isArabic ? 'قراءة الشرح الإنجليزي' : 'Read English notes aloud'}
                        onClick={() => speakWord(lesson.bodyEn)}
                      >
                        <Volume2 size={14} />
                      </button>
                    </div>
                    <p className="small" style={{ whiteSpace: 'pre-wrap', margin: 0, lineHeight: 1.65 }}>{lesson.bodyEn}</p>
                  </div>
                ) : null}

                {lesson.bodyAr ? (
                  <div className="surface-soft stack-xs arabic-text" style={{ padding: 14, borderRadius: 12 }} dir="rtl">
                    <div className="row-between" style={{ alignItems: 'center' }}>
                      <span className="xs muted strong">الشرح بالعربية</span>
                      <button
                        type="button"
                        className="btn-icon"
                        aria-label={isArabic ? 'قراءة الشرح العربي' : 'Read Arabic notes aloud'}
                        onClick={() => speakWord(lesson.bodyAr)}
                      >
                        <Volume2 size={14} />
                      </button>
                    </div>
                    <p className="small" style={{ whiteSpace: 'pre-wrap', margin: 0, lineHeight: 1.78 }}>{lesson.bodyAr}</p>
                  </div>
                ) : null}
              </div>
            ) : (
              <div className="surface-soft" style={{ padding: 16, borderRadius: 12, textAlign: 'center' }}>
                <span className="small muted">
                  {isArabic ? 'لا يوجد شرح نصي مضاف بعد.' : 'No written lesson notes added yet.'}
                </span>
              </div>
            )}

            {boardStrokes.length > 0 ? (
              <div className="stack-xs">
                <span className="small strong">{isArabic ? 'لقطة السبورة المحفوظة' : 'Saved Whiteboard Snapshot'}</span>
                <LazyWhiteboardCanvas
                  strokes={boardStrokes}
                  canWrite={false}
                  canClear={false}
                  isArabic={isArabic}
                  authorUid=""
                  authorName=""
                  onCommitStroke={() => {}}
                  onUndo={() => {}}
                  onRedo={() => {}}
                  canUndo={false}
                  canRedo={false}
                  onClear={() => {}}
                  readOnly
                  compact
                />
              </div>
            ) : null}

            {safeUrl ? (
              resourceIsAudio ? (
                <div className="playlist-audio-card">
                  <div className="row-between" style={{ gap: 8, alignItems: 'center' }}>
                    <span className="xs strong row" style={{ gap: 6, alignItems: 'center' }}>
                      <Headphones size={14} style={{ color: 'var(--primary)' }} aria-hidden="true" />
                      <span>{isArabic ? 'التسجيل الصوتي للدرس' : 'Lesson Audio Clip'}</span>
                    </span>
                    <a href={safeUrl} target="_blank" rel="noopener noreferrer" className="xs muted row" style={{ gap: 4, textDecoration: 'none' }}>
                      <span>{isArabic ? 'فتح' : 'Open'}</span>
                      <ExternalLink size={11} aria-hidden="true" />
                    </a>
                  </div>
                  <audio controls preload="metadata" src={safeUrl} className="playlist-audio-el" />
                </div>
              ) : (
                <a
                  href={safeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-outline"
                  style={{ alignSelf: 'flex-start' }}
                >
                  <ExternalLink size={15} />
                  <span>{isArabic ? 'فتح المصدر الخارجي' : 'Open External Resource'}</span>
                </a>
              )
            ) : null}
          </div>
        ) : null}

        {readerTab === 'VOCAB' ? (
          <div className="stack-sm">
            {lesson.vocab.length === 0 ? (
              <div className="surface-soft" style={{ padding: 20, borderRadius: 12, textAlign: 'center' }}>
                <span className="small muted">
                  {isArabic ? 'لا توجد مفردات مضافة لهذا الدرس بعد.' : 'No vocabulary items added to this lesson yet.'}
                </span>
              </div>
            ) : (
              <>
                <div className="row-between" style={{ gap: 8, flexWrap: 'wrap' }}>
                  <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                    <button
                      type="button"
                      className={practiceHideMeanings ? 'btn btn-primary' : 'btn btn-outline'}
                      style={{ minHeight: 36, fontSize: 12 }}
                      onClick={() => {
                        setPracticeHideMeanings((v) => !v);
                        setRevealedIndices(new Set());
                      }}
                    >
                      {practiceHideMeanings ? <Eye size={14} /> : <EyeOff size={14} />}
                      <span>
                        {practiceHideMeanings
                          ? (isArabic ? 'إظهار كل المعاني' : 'Show All Meanings')
                          : (isArabic ? 'وضع الاختبار الذاتي' : 'Self-Check Mode')}
                      </span>
                    </button>
                    {masteredCount > 0 ? (
                      <button
                        type="button"
                        className="btn btn-outline"
                        style={{ minHeight: 36, fontSize: 12 }}
                        onClick={() => {
                          onMasteredTermsChange([]);
                          setRevealedIndices(new Set());
                        }}
                      >
                        <RotateCcw size={13} />
                        <span>{isArabic ? 'إعادة التعيين' : 'Reset'}</span>
                      </button>
                    ) : null}
                  </div>
                  <span className="xs strong" style={{ color: vocabMasteredPct === 100 ? 'var(--tertiary)' : 'var(--muted)' }}>
                    {isArabic
                      ? `محفوظ تلقائياً: ${masteredCount}/${uniqueVocabTotal}`
                      : `Auto-saved: ${masteredCount}/${uniqueVocabTotal} (${vocabMasteredPct}%)`}
                  </span>
                </div>

                <div className="lesson-progress-track" aria-hidden="true">
                  <div className="lesson-progress-fill" style={{ width: `${vocabMasteredPct}%` }} />
                </div>

                <div className="grid-2" style={{ gap: 8 }}>
                  {lesson.vocab.map((v, i) => {
                    const isHidden = practiceHideMeanings && !revealedIndices.has(i);
                    const isMastered = masteredKeySet.has(normalizeVocabTermKey(v.term));
                    return (
                      <div
                        key={`${v.term}_${i}`}
                        className={`lesson-vocab-card${isMastered ? ' is-mastered' : ''}`}
                      >
                        <div className="row-between" style={{ gap: 6, alignItems: 'flex-start' }}>
                          <strong dir="auto" style={{ fontSize: '0.96rem' }}>{v.term}</strong>
                          <div className="row" style={{ gap: 2 }}>
                            <button
                              type="button"
                              className="btn-icon"
                              aria-label={`${isArabic ? 'نطق' : 'Pronounce'} ${v.term}`}
                              onClick={() => speakWord(v.term)}
                            >
                              <Volume2 size={15} />
                            </button>
                            <button
                              type="button"
                              className="btn-icon"
                              aria-pressed={isMastered}
                              aria-label={isArabic ? 'أتقنت هذه الكلمة' : 'Mark mastered'}
                              style={{ color: isMastered ? 'var(--tertiary)' : 'var(--muted)' }}
                              onClick={() => toggleMasteredTerm(v.term)}
                            >
                              <CheckCircle2 size={16} />
                            </button>
                          </div>
                        </div>

                        {v.meaningAr ? (
                          isHidden ? (
                            <button
                              type="button"
                              className="btn btn-outline"
                              style={{ minHeight: 34, fontSize: 12, alignSelf: 'flex-start', padding: '2px 10px' }}
                              onClick={() => toggleReveal(i)}
                            >
                              <Eye size={13} />
                              <span>{isArabic ? 'إظهار المعنى' : 'Reveal meaning'}</span>
                            </button>
                          ) : (
                            <span
                              className="xs strong arabic-text"
                              dir="rtl"
                              style={{ color: 'var(--primary)', cursor: practiceHideMeanings ? 'pointer' : 'default' }}
                              onClick={() => { if (practiceHideMeanings) toggleReveal(i); }}
                            >
                              {v.meaningAr}
                            </span>
                          )
                        ) : null}

                        {v.example && !isHidden ? (
                          <span className="xs muted" style={{ fontStyle: 'italic' }} dir="auto">
                            {v.example}
                          </span>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        ) : null}

        {readerTab === 'QUIZZES' ? (
          <div className="stack-md">
            {/* Linked Quizzes Section */}
            <div className="stack-xs">
              <div className="row-between" style={{ gap: 8, flexWrap: 'wrap' }}>
                <span className="small strong">
                  {isArabic ? `الاختبارات المرتبطة (${linkedQuizzes.length})` : `Linked Quizzes (${linkedQuizzes.length})`}
                </span>
                {onOpenQuizzes ? (
                  <button type="button" className="btn btn-outline" style={{ minHeight: 34, fontSize: 12 }} onClick={onOpenQuizzes}>
                    <FileQuestion size={13} />
                    <span>{isArabic ? 'فتح تبويب الاختبارات' : 'Open Quizzes Tab'}</span>
                  </button>
                ) : null}
              </div>

              {linkedQuizzes.length === 0 ? (
                <div className="surface-soft" style={{ padding: 14, borderRadius: 12 }}>
                  <span className="xs muted">
                    {isArabic
                      ? 'لا توجد اختبارات مرتبطة بهذا الدرس بعد. اربط اختباراً من تبويب الاختبارات ليظهر تلقائياً هنا وفي قائمة البث المباشر.'
                      : 'No quizzes linked yet. Link a quiz to this lesson in the Quizzes tab and it will appear automatically here and in live playlists.'}
                  </span>
                </div>
              ) : (
                <div className="stack-xs">
                  {linkedQuizzes.map((qz) => {
                    const bestPct = bestQuizPctById.get(qz.id);
                    const passed = bestPct !== undefined && bestPct >= 70;
                    return (
                      <div
                        key={qz.id}
                        className="row-between surface-soft"
                        style={{ padding: '10px 12px', borderRadius: 12, gap: 8, flexWrap: 'wrap' }}
                      >
                        <div className="stack-xs" style={{ gap: 2, minWidth: 0 }}>
                          <div className="row" style={{ gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                            <strong className="small" dir="auto">{qz.title}</strong>
                            {bestPct !== undefined ? (
                              <span className={`lesson-mastery-pill${passed ? ' is-mastered' : ''}`}>
                                {passed
                                  ? (isArabic ? `ناجح ${bestPct}%` : `Passed ${bestPct}%`)
                                  : (isArabic ? `أفضل ${bestPct}%` : `Best ${bestPct}%`)}
                              </span>
                            ) : null}
                          </div>
                          <span className="xs muted">
                            {qz.questions.length} {isArabic ? 'سؤال' : 'questions'}
                            {qz.language !== 'AR' ? ` · ${qz.cefrLevel}` : ''}
                            {qz.dueDateKey ? ` · ${isArabic ? 'التسليم' : 'Due'} ${qz.dueDateKey}` : ''}
                          </span>
                        </div>
                        {onOpenQuizzes ? (
                          <button type="button" className="btn btn-primary" style={{ minHeight: 36, fontSize: 12 }} onClick={onOpenQuizzes}>
                            <Play size={13} />
                            <span>{isArabic ? 'ابدأ الاختبار' : 'Go to Quiz'}</span>
                          </button>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Linked Games Section */}
            <div className="stack-xs">
              <div className="row-between" style={{ gap: 8, flexWrap: 'wrap' }}>
                <span className="small strong">
                  {isArabic ? `الألعاب المرتبطة (${linkedGames.length})` : `Linked Games (${linkedGames.length})`}
                </span>
                {onOpenGames ? (
                  <button type="button" className="btn btn-outline" style={{ minHeight: 34, fontSize: 12 }} onClick={onOpenGames}>
                    <Gamepad2 size={13} />
                    <span>{isArabic ? 'فتح الألعاب' : 'Open Games Tab'}</span>
                  </button>
                ) : null}
              </div>

              {linkedGames.length === 0 ? (
                <div className="surface-soft" style={{ padding: 14, borderRadius: 12 }}>
                  <span className="xs muted">
                    {isArabic
                      ? 'لا توجد ألعاب مخصصة مرتبطة بهذا الدرس بعد. يمكنك ربط لعبة من تبويب الألعاب لتدرج تلقائياً في قائمة الجلسة.'
                      : 'No custom games linked to this lesson yet. Link one from the Games tab to include it automatically in live session playlists.'}
                  </span>
                </div>
              ) : (
                <div className="stack-xs">
                  {linkedGames.map((gm) => {
                    const bestPct = bestGamePctById.get(gm.id);
                    return (
                      <div
                        key={gm.id}
                        className="row-between surface-soft"
                        style={{ padding: '10px 12px', borderRadius: 12, gap: 8, flexWrap: 'wrap' }}
                      >
                        <div className="stack-xs" style={{ gap: 2, minWidth: 0 }}>
                          <div className="row" style={{ gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                            <strong className="small" dir="auto">{gm.title}</strong>
                            {bestPct !== undefined ? (
                              <span className="lesson-mastery-pill">
                                {isArabic ? `أفضل ${bestPct}%` : `Best ${bestPct}%`}
                              </span>
                            ) : null}
                          </div>
                          <span className="xs muted">
                            {gm.pairs.length} {isArabic ? 'أزواج' : 'pairs'} · {gm.timeLimitSec}s
                          </span>
                        </div>
                        {onOpenGames ? (
                          <button type="button" className="btn btn-outline" style={{ minHeight: 36, fontSize: 12 }} onClick={onOpenGames}>
                            <Play size={13} />
                            <span>{isArabic ? 'العب' : 'Play'}</span>
                          </button>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Optional Roleplay Attachment (Manager only) */}
            {isManager && roleplays.length > 0 ? (
              <div className="surface-soft stack-xs" style={{ padding: 12, borderRadius: 12 }}>
                <label className="stack-xs">
                  <span className="xs strong row" style={{ gap: 6, alignItems: 'center' }}>
                    <Theater size={13} style={{ color: 'var(--primary)' }} aria-hidden="true" />
                    <span>
                      {isArabic ? 'إرفاق تمثيل أدوار داخل القائمة (اختياري)' : 'Attach a Roleplay into the Playlist (optional)'}
                    </span>
                  </span>
                  <select
                    className="field"
                    value={attachedRoleplayId}
                    onChange={(e) => setAttachedRoleplayId(e.target.value)}
                  >
                    <option value="">{isArabic ? 'بدون تمثيل أدوار' : 'None'}</option>
                    {roleplays.map((rp) => (
                      <option key={rp.id} value={rp.id}>
                        {rp.title} ({rp.roles.length} {isArabic ? 'أدوار' : 'roles'})
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            ) : null}

            {/* Interactive Playlist Flow Preview */}
            <div className="stack-xs">
              <div className="row-between" style={{ gap: 8, flexWrap: 'wrap' }}>
                <span className="small strong">
                  {isArabic ? 'خطة قائمة الجلسة المباشرة التفاعلية' : 'Generated Live Session Playlist Flow'}
                </span>
                {matchingPresets.length > 0 ? (
                  <span className="tutor-meta-chip" style={{ borderColor: 'var(--tertiary)', color: 'var(--tertiary)' }}>
                    {isArabic ? `${matchingPresets.length} قائمة محفوظة` : `${matchingPresets.length} preset saved`}
                  </span>
                ) : null}
              </div>

              <div className="stack-xs">
                {previewSteps.map((step, si) => {
                  const tagMeta = getStepTagMeta(step.stepTag);
                  return (
                    <div
                      key={step.id}
                      className="lesson-playlist-preview-row"
                    >
                      <span className="badge-pill mono tabular-nums" style={{ minWidth: 26, justifyContent: 'center', background: 'var(--primary-soft)', color: 'var(--primary)' }}>
                        {si + 1}
                      </span>
                      {tagMeta ? (
                        <span className={`playlist-phase-pill tone-${tagMeta.tone}`}>
                          {isArabic ? tagMeta.labelAr : tagMeta.labelEn}
                        </span>
                      ) : null}
                      <span className="small" style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }} dir="auto">
                        {step.title}
                      </span>
                      <span className="xs muted mono">
                        {step.slides?.length
                          ? `${step.slides.length} ${isArabic ? 'شرائح' : 'slides'}`
                          : step.kind}
                      </span>
                    </div>
                  );
                })}
              </div>

              {isManager && (onSaveLessonPreset || onStartLiveWithLesson) ? (
                <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
                  {onSaveLessonPreset ? (
                    <button
                      type="button"
                      className="btn btn-outline"
                      disabled={savingPreset}
                      onClick={() => void handleSavePreset()}
                    >
                      <ListVideo size={15} />
                      <span>
                        {savingPreset
                          ? '...'
                          : isArabic
                            ? 'حفظ كقائمة جاهزة'
                            : 'Save as Playlist Preset'}
                      </span>
                    </button>
                  ) : null}
                  {onStartLiveWithLesson ? (
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => onStartLiveWithLesson(selectedRoleplays)}
                    >
                      <Play size={15} />
                      <span>{isArabic ? 'تشغيل في البث المباشر' : 'Teach Live with Playlist'}</span>
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>
        ) : null}

        <div className="tutor-modal-footer">
          {onDelete ? (
            <button
              type="button"
              className="btn btn-outline"
              style={{ color: 'var(--secondary)', marginInlineEnd: 'auto' }}
              onClick={onDelete}
            >
              <Trash2 size={15} />
              <span>{copy.delete}</span>
            </button>
          ) : null}
          <button
            type="button"
            className="btn btn-outline"
            data-testid={`lesson-download-pdf-btn-${lesson.id}`}
            onClick={handleDownloadPdf}
          >
            <Download size={15} aria-hidden="true" />
            <span>{isArabic ? 'تحميل PDF' : 'Download PDF'}</span>
          </button>
          {onEdit ? (
            <button type="button" className="btn btn-outline" onClick={onEdit}>
              <Pencil size={15} />
              <span>{copy.edit}</span>
            </button>
          ) : null}
          {!isManager ? (
            <button type="button" className={isDone ? 'btn btn-outline' : 'btn btn-primary'} onClick={onToggleComplete}>
              <CheckCircle2 size={16} />
              <span>{isDone ? copy.completed : copy.markComplete}</span>
            </button>
          ) : null}
          <button type="button" className="btn btn-outline" onClick={onClose}>
            {isArabic ? 'إغلاق' : 'Close'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
};

const LessonEditorModal: React.FC<{
  chamberId: string;
  authorUid: string;
  initialLesson: TutorLesson | null;
  nextOrderIndex: number;
  isArabic: boolean;
  onClose: () => void;
  onDelete?: () => void;
  onSaved: () => void;
}> = ({ chamberId, authorUid, initialLesson, nextOrderIndex, isArabic, onClose, onDelete, onSaved }) => {
  const copy = getTutorCopy(isArabic);
  const [title, setTitle] = useState(initialLesson?.title || '');
  const [summary, setSummary] = useState(initialLesson?.summary || '');
  const [bodyEn, setBodyEn] = useState(initialLesson?.bodyEn || '');
  const [bodyAr, setBodyAr] = useState(initialLesson?.bodyAr || '');
  const [resourceUrl, setResourceUrl] = useState(initialLesson?.resourceUrl || '');
  const [status, setStatus] = useState<TutorContentStatus>(initialLesson?.status || 'PUBLISHED');
  const [vocab, setVocab] = useState<TutorVocabItem[]>(initialLesson?.vocab || []);
  const [saving, setSaving] = useState(false);

  const addVocabRow = () => {
    if (vocab.length >= 40) return;
    setVocab((prev) => [...prev, { term: '', meaningAr: '', example: '' }]);
  };

  const updateVocab = (idx: number, patch: Partial<TutorVocabItem>) => {
    setVocab((prev) => prev.map((row, i) => (i === idx ? { ...row, ...patch } : row)));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    try {
      await saveChamberLesson({
        chamberId,
        authorUid,
        lessonId: initialLesson?.id,
        title,
        summary,
        bodyEn,
        bodyAr,
        vocab,
        resourceUrl,
        boardSnapshotJson: initialLesson?.boardSnapshotJson || '',
        status,
        orderIndex: initialLesson?.orderIndex ?? nextOrderIndex,
      });
      onSaved();
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div className="modal-root" role="dialog" aria-modal="true" aria-labelledby="lesson-editor-title" dir={isArabic ? 'rtl' : 'ltr'}>
      <div className="modal-card tutor-modal-card stack-md" style={{ maxWidth: 720 }}>
        <div className="row-between">
          <h2 id="lesson-editor-title" className="card-title" style={{ margin: 0 }}>
            {initialLesson ? copy.edit : copy.addLesson}
          </h2>
          <button type="button" className="btn-icon" aria-label={copy.cancel} onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="stack-sm">
          <label className="stack-xs">
            <span className="small strong">{isArabic ? 'عنوان الدرس' : 'Lesson Title'}</span>
            <input className="field" dir="auto" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100} required />
          </label>

          <label className="stack-xs">
            <span className="small strong">{isArabic ? 'ملخص سريع' : 'Short Summary'}</span>
            <input className="field" dir="auto" value={summary} onChange={(e) => setSummary(e.target.value)} maxLength={300} />
          </label>

          <div className="grid-2" style={{ gap: 10 }}>
            <label className="stack-xs" dir="ltr">
              <span className="small strong">English Explanation</span>
              <textarea className="field" rows={4} value={bodyEn} onChange={(e) => setBodyEn(e.target.value)} maxLength={8000} />
            </label>
            <label className="stack-xs arabic-text" dir="rtl">
              <span className="small strong">الشرح بالعربية</span>
              <textarea className="field" rows={4} value={bodyAr} onChange={(e) => setBodyAr(e.target.value)} maxLength={8000} />
            </label>
          </div>

          <div className="stack-xs">
            <div className="row-between">
              <span className="small strong">{isArabic ? 'قائمة المفردات' : 'Vocabulary List'}</span>
              <button type="button" className="btn btn-outline" style={{ minHeight: 36 }} onClick={addVocabRow}>
                <Plus size={14} />
                <span>{isArabic ? 'إضافة كلمة' : 'Add Word'}</span>
              </button>
            </div>
            {vocab.map((row, idx) => (
              <div key={idx} className="surface-soft stack-xs" style={{ padding: 10, borderRadius: 12, gap: 6 }}>
                <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                  <input
                    className="field"
                    dir="auto"
                    placeholder={isArabic ? 'الكلمة أو العبارة' : 'Word / phrase'}
                    value={row.term}
                    maxLength={60}
                    onChange={(e) => updateVocab(idx, { term: e.target.value })}
                    style={{ flex: '1 1 140px' }}
                  />
                  <input
                    className="field arabic-text"
                    dir="rtl"
                    placeholder="المعنى بالعربية"
                    value={row.meaningAr}
                    maxLength={80}
                    onChange={(e) => updateVocab(idx, { meaningAr: e.target.value })}
                    style={{ flex: '1 1 140px' }}
                  />
                  <button
                    type="button"
                    className="btn-icon"
                    aria-label={copy.delete}
                    onClick={() => setVocab((prev) => prev.filter((_, i) => i !== idx))}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
                <input
                  className="field"
                  dir="auto"
                  placeholder={isArabic ? 'مثال في جملة (اختياري)' : 'Example sentence (optional)'}
                  value={row.example || ''}
                  maxLength={140}
                  onChange={(e) => updateVocab(idx, { example: e.target.value })}
                />
              </div>
            ))}
          </div>

          <div className="grid-2" style={{ gap: 10 }}>
            <label className="stack-xs">
              <span className="small strong">{isArabic ? 'رابط مصدر (https://)' : 'Resource URL (optional)'}</span>
              <input className="field" dir="ltr" type="url" value={resourceUrl} onChange={(e) => setResourceUrl(e.target.value)} placeholder="https://..." />
            </label>
            <label className="stack-xs">
              <span className="small strong">{isArabic ? 'الحالة' : 'Status'}</span>
              <select className="field" value={status} onChange={(e) => setStatus(e.target.value as TutorContentStatus)}>
                <option value="PUBLISHED">{copy.published}</option>
                <option value="DRAFT">{copy.draft}</option>
              </select>
            </label>
          </div>

          <div className="tutor-modal-footer">
            {onDelete ? (
              <button
                type="button"
                className="btn btn-outline"
                disabled={saving}
                style={{ color: 'var(--secondary)', marginInlineEnd: 'auto' }}
                onClick={onDelete}
              >
                <Trash2 size={15} />
                <span>{copy.delete}</span>
              </button>
            ) : null}
            <button type="button" className="btn btn-outline" onClick={onClose} disabled={saving}>{copy.cancel}</button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? '...' : copy.save}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
};
