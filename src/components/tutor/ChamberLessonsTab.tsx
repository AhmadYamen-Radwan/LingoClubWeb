import React, { Suspense, lazy, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  FileJson,
  FileQuestion,
  Pencil,
  Plus,
  Search,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import type { TutorContentStatus, TutorLesson, TutorQuiz, TutorVocabItem } from '../../types/tutor';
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
import { getTutorCopy } from './tutorCopy';

const TutorPackIOModal = lazy(() =>
  import('./TutorPackIOModal').then((m) => ({ default: m.TutorPackIOModal })),
);

function hasBoardData(raw?: string | null): boolean {
  if (!raw || raw.length < 15) return false;
  return raw.includes('"points"') || raw.includes('"tool"');
}

function speakWord(text: string): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = /[\u0600-\u06FF]/.test(text) ? 'ar-SA' : 'en-US';
    utter.rate = 0.92;
    window.speechSynthesis.speak(utter);
  } catch {
    // ignore speech synthesis failures
  }
}

type LessonFilter = 'ALL' | 'PUBLISHED' | 'DRAFT' | 'COMPLETED' | 'INCOMPLETE';

export const ChamberLessonsTab: React.FC<{
  chamberId: string;
  currentUid: string;
  displayName: string;
  isManager: boolean;
  isArabic: boolean;
  lessons: TutorLesson[];
  quizzes?: TutorQuiz[];
  completedLessonIds: string[];
  onOpenQuizzes?: () => void;
  toast: (msg: string, kind?: 'info' | 'badge' | 'error') => void;
}> = ({
  chamberId,
  currentUid,
  displayName,
  isManager,
  isArabic,
  lessons,
  quizzes = [],
  completedLessonIds,
  onOpenQuizzes,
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

  const quizCountByLesson = useMemo(() => {
    const map = new Map<string, number>();
    for (const q of quizzes) {
      if (q.linkedLessonId) {
        map.set(q.linkedLessonId, (map.get(q.linkedLessonId) || 0) + 1);
      }
    }
    return map;
  }, [quizzes]);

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
          <div className="tutor-progress-track" aria-label={isArabic ? 'نسبة إكمال الدروس' : 'Lesson completion progress'}>
            <div className="tutor-progress-fill" style={{ width: `${completionPct}%` }} />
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
        <div className="card tutor-empty-card">
          <BookOpen size={30} style={{ color: 'var(--primary)' }} />
          <p className="small muted" style={{ margin: 0 }}>{copy.noLessons}</p>
          {isManager ? (
            <button type="button" className="btn btn-primary" onClick={openNew}>
              <Plus size={15} />
              <span>{copy.addLesson}</span>
            </button>
          ) : null}
        </div>
      ) : visibleLessons.length === 0 ? (
        <div className="card tutor-empty-card" style={{ padding: 24 }}>
          <p className="small muted" style={{ margin: 0 }}>
            {isArabic ? 'لا توجد دروس مطابقة لبحثك.' : 'No lessons match your filter.'}
          </p>
        </div>
      ) : (
        <div className="stack-sm">
          {visibleLessons.map((lesson, idx) => {
            const isDone = completedLessonIds.includes(lesson.id);
            const hasBoard = boardPresenceByLesson.get(lesson.id) || false;
            const linkedQuizCount = quizCountByLesson.get(lesson.id) || 0;
            const busy = busyId === lesson.id;
            const cardTone = isDone ? 'is-done' : lesson.status === 'DRAFT' ? 'is-draft' : '';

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
                    {linkedQuizCount > 0 ? (
                      <button
                        type="button"
                        className="tutor-meta-chip"
                        style={{
                          borderColor: 'var(--outline)',
                          background: 'var(--surface)',
                          cursor: onOpenQuizzes ? 'pointer' : 'default',
                          color: 'var(--primary)',
                        }}
                        onClick={() => onOpenQuizzes?.()}
                      >
                        <FileQuestion size={11} />
                        <span>{linkedQuizCount} {isArabic ? 'اختبار' : linkedQuizCount === 1 ? 'quiz' : 'quizzes'}</span>
                      </button>
                    ) : null}
                  </div>
                </div>

                <div className="row" style={{ gap: 4, flexWrap: 'wrap', alignItems: 'center' }}>
                  <button type="button" className="btn btn-outline" onClick={() => setSelectedLesson(lesson)}>
                    {isArabic ? 'قراءة' : 'Read'}
                  </button>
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
          lesson={selectedLesson}
          isArabic={isArabic}
          isDone={completedLessonIds.includes(selectedLesson.id)}
          isManager={isManager}
          onClose={() => setSelectedLesson(null)}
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

const LessonReaderModal: React.FC<{
  lesson: TutorLesson;
  isArabic: boolean;
  isDone: boolean;
  isManager: boolean;
  onClose: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
  onToggleComplete: () => void;
}> = ({ lesson, isArabic, isDone, isManager, onClose, onEdit, onDelete, onToggleComplete }) => {
  const copy = getTutorCopy(isArabic);
  const safeUrl = sanitizeLessonResourceUrl(lesson.resourceUrl);
  const boardStrokes = parseBoardSnapshot(lesson.boardSnapshotJson);

  return createPortal(
    <div className="modal-root" role="dialog" aria-modal="true" aria-labelledby="lesson-reader-title" dir={isArabic ? 'rtl' : 'ltr'}>
      <div className="modal-card tutor-modal-card stack-md" style={{ maxWidth: 760 }}>
        <div className="row-between">
          <div className="stack-xs" style={{ gap: 2 }}>
            <h2 id="lesson-reader-title" className="card-title" style={{ margin: 0 }} dir="auto">{lesson.title}</h2>
            <span className="xs muted">{lesson.status === 'DRAFT' ? copy.draft : copy.published}</span>
          </div>
          <button type="button" className="btn-icon" aria-label={copy.cancel} onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        {lesson.summary ? (
          <div className="surface-soft" style={{ padding: '10px 14px', borderRadius: 12 }}>
            <p className="small" style={{ margin: 0, lineHeight: 1.6 }} dir="auto">{lesson.summary}</p>
          </div>
        ) : null}

        {lesson.bodyAr || lesson.bodyEn ? (
          <div className={lesson.bodyAr && lesson.bodyEn ? 'grid-2' : 'stack-xs'} style={{ gap: 12 }}>
            {lesson.bodyEn ? (
              <div className="surface-soft stack-xs" style={{ padding: 14, borderRadius: 12 }} dir="ltr">
                <span className="xs muted strong">English Notes</span>
                <p className="small" style={{ whiteSpace: 'pre-wrap', margin: 0, lineHeight: 1.65 }}>{lesson.bodyEn}</p>
              </div>
            ) : null}

            {lesson.bodyAr ? (
              <div className="surface-soft stack-xs arabic-text" style={{ padding: 14, borderRadius: 12 }} dir="rtl">
                <span className="xs muted strong">الشرح بالعربية</span>
                <p className="small" style={{ whiteSpace: 'pre-wrap', margin: 0, lineHeight: 1.78 }}>{lesson.bodyAr}</p>
              </div>
            ) : null}
          </div>
        ) : null}

        {lesson.vocab.length > 0 ? (
          <div className="stack-xs">
            <span className="small strong">
              {isArabic ? `المفردات الأساسية (${lesson.vocab.length})` : `Key Vocabulary (${lesson.vocab.length})`}
            </span>
            <div className="grid-2" style={{ gap: 8 }}>
              {lesson.vocab.map((v, i) => (
                <div
                  key={`${v.term}_${i}`}
                  className="row-between"
                  style={{ padding: '10px 12px', borderRadius: 12, border: '1px solid var(--outline)', gap: 8 }}
                >
                  <div className="stack-xs" style={{ gap: 2, minWidth: 0 }}>
                    <strong dir="auto">{v.term}</strong>
                    {v.meaningAr ? <span className="xs muted arabic-text" dir="rtl">{v.meaningAr}</span> : null}
                    {v.example ? (
                      <span className="xs muted" style={{ fontStyle: 'italic' }} dir="auto">
                        {v.example}
                      </span>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    className="btn-icon"
                    aria-label={`${isArabic ? 'نطق' : 'Pronounce'} ${v.term}`}
                    onClick={() => speakWord(v.term)}
                  >
                    <Volume2 size={16} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        ) : null}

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
