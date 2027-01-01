import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { BookOpen, Calendar, CheckCircle2, Copy, Eye, EyeOff, FileJson, FileQuestion, Library, Pencil, Play, Plus, Sparkles, Trash2, Users, X } from 'lucide-react';
import { ActivityType, type QuizPack } from '../../types';
import type { TutorLanguageMode, TutorLesson, TutorQuiz, TutorQuizSubmission } from '../../types/tutor';
import { useApp } from '../../context/AppContext';
import { getQuestionType } from '../../utils/quizLogic';
import {
  getQuestionMaxSelections,
  gradeQuestionResponse,
  sanitizeMediaUrl,
  toggleMultiSelectOption,
} from '../../utils/classroomPlaylist';
import {
  countMyExistingAttempts,
  deleteChamberQuiz,
  listSharedQuizSubmissions,
  saveChamberQuiz,
  setChamberQuizShareAnswers,
  submitChamberQuizAttempt,
} from '../../services/tutorChamberService';
import { getTutorCopy } from './tutorCopy';

const QuizEditorStudio = lazy(() =>
  import('../QuizEditorStudio').then((m) => ({ default: m.QuizEditorStudio })),
);
const ChamberQuizBuilderModal = lazy(() =>
  import('./ChamberQuizBuilderModal').then((m) => ({ default: m.ChamberQuizBuilderModal })),
);
const TutorPackIOModal = lazy(() =>
  import('./TutorPackIOModal').then((m) => ({ default: m.TutorPackIOModal })),
);

export const ChamberQuizzesTab: React.FC<{
  chamberId: string;
  currentUid: string;
  displayName: string;
  cefrLevel: string;
  languageMode?: TutorLanguageMode;
  isManager: boolean;
  isArabic: boolean;
  lessons?: TutorLesson[];
  quizzes: TutorQuiz[];
  submissions: TutorQuizSubmission[];
  filterLessonId?: string;
  onFilterLessonChange?: (lessonId: string) => void;
  onAutoCompleteLesson?: (lessonId: string, reason: 'QUIZ' | 'VOCAB') => Promise<void>;
  toast: (msg: string, kind?: 'info' | 'badge' | 'error') => void;
}> = ({
  chamberId,
  currentUid,
  displayName,
  cefrLevel,
  languageMode = 'BILINGUAL',
  isManager,
  isArabic,
  lessons = [],
  quizzes,
  submissions,
  filterLessonId = '',
  onFilterLessonChange,
  onAutoCompleteLesson,
  toast,
}) => {
  const copy = getTutorCopy(isArabic);
  const { customQuizzes, awardActivity } = useApp();
  const [builderOpen, setBuilderOpen] = useState(false);
  const [studioOpen, setStudioOpen] = useState(false);
  const [editingQuiz, setEditingQuiz] = useState<TutorQuiz | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerFilter, setPickerFilter] = useState<'ALL' | 'AR' | 'EN'>(
    languageMode === 'AR' ? 'AR' : languageMode === 'EN' ? 'EN' : 'ALL',
  );
  const [activeQuiz, setActiveQuiz] = useState<TutorQuiz | null>(null);
  const [sharedViewQuiz, setSharedViewQuiz] = useState<TutorQuiz | null>(null);
  const [sharedSubs, setSharedSubs] = useState<TutorQuizSubmission[]>([]);
  const [sharedLoading, setSharedLoading] = useState(false);
  const [curatedPacks, setCuratedPacks] = useState<{ ar: QuizPack[]; en: QuizPack[] } | null>(null);
  const [packModalOpen, setPackModalOpen] = useState(false);

  const openSharedAnswers = async (qz: TutorQuiz) => {
    setSharedViewQuiz(qz);
    setSharedLoading(true);
    try {
      const list = await listSharedQuizSubmissions(chamberId, qz.id);
      setSharedSubs(list);
    } finally {
      setSharedLoading(false);
    }
  };

  const handleToggleShareAnswers = async (qz: TutorQuiz) => {
    const next = !qz.shareStudentAnswers;
    try {
      await setChamberQuizShareAnswers(chamberId, qz.id, next);
      toast(
        next
          ? (isArabic ? 'تمت مشاركة إجابات الطلاب.' : 'Student answers are now shared.')
          : (isArabic ? 'تم إخفاء إجابات الطلاب.' : 'Student answers are now private.'),
        'info',
      );
    } catch {
      toast(isArabic ? 'تعذّر تحديث المشاركة.' : 'Could not update answer sharing.', 'error');
    }
  };

  useEffect(() => {
    if (!pickerOpen || curatedPacks) return;
    let active = true;
    void import('../../data/curatedContent').then((m) => {
      if (!active) return;
      setCuratedPacks({
        ar: m.ARABIC_QUIZ_PACKS.slice(0, 12),
        en: m.QUIZ_PACKS.slice(0, 12),
      });
    });
    return () => {
      active = false;
    };
  }, [pickerOpen, curatedPacks]);

  const lessonTitleById = useMemo(
    () => new Map(lessons.map((l) => [l.id, l.title])),
    [lessons],
  );

  const visibleQuizzes = useMemo(() => {
    if (!filterLessonId) return quizzes;
    return quizzes.filter((q) => q.linkedLessonId === filterLessonId);
  }, [quizzes, filterLessonId]);

  const submissionsByQuiz = useMemo(() => {
    const map = new Map<string, { all: TutorQuizSubmission[]; mine: TutorQuizSubmission[] }>();
    for (const sub of submissions) {
      let bucket = map.get(sub.quizId);
      if (!bucket) {
        bucket = { all: [], mine: [] };
        map.set(sub.quizId, bucket);
      }
      bucket.all.push(sub);
      if (sub.studentUid === currentUid) {
        bucket.mine.push(sub);
      }
    }
    return map;
  }, [submissions, currentUid]);

  const attachablePacks = useMemo(() => {
    if (!pickerOpen) return [];
    const arPacks = curatedPacks?.ar || [];
    const enPacks = curatedPacks?.en || [];
    const combined =
      languageMode === 'AR'
        ? [...customQuizzes, ...arPacks, ...enPacks]
        : [...customQuizzes, ...enPacks, ...arPacks];
    if (pickerFilter === 'AR') return combined.filter((p) => p.language === 'AR');
    if (pickerFilter === 'EN') return combined.filter((p) => p.language !== 'AR');
    return combined;
  }, [pickerOpen, curatedPacks, customQuizzes, languageMode, pickerFilter]);

  const handleSavedFromStudio = async (pack: QuizPack) => {
    await saveChamberQuiz({
      chamberId,
      authorUid: currentUid,
      quizId: editingQuiz?.id,
      title: pack.title,
      topic: pack.topic || 'Chamber Quiz',
      cefrLevel: pack.cefrLevel || cefrLevel,
      language: pack.language === 'AR' ? 'AR' : 'EN',
      dueDateKey: editingQuiz?.dueDateKey || '',
      maxAttempts: editingQuiz?.maxAttempts || 3,
      linkedLessonId: editingQuiz?.linkedLessonId || '',
      status: 'PUBLISHED',
      questions: pack.questions,
    });
    setEditingQuiz(null);
    setStudioOpen(false);
    toast(isArabic ? 'تم حفظ الاختبار في القاعة!' : 'Quiz saved to chamber!', 'badge');
  };

  const handleAttachPack = async (pack: QuizPack) => {
    await saveChamberQuiz({
      chamberId,
      authorUid: currentUid,
      title: pack.title,
      topic: pack.topic || 'Club Pack',
      cefrLevel: pack.cefrLevel || cefrLevel,
      language: pack.language === 'AR' ? 'AR' : 'EN',
      dueDateKey: '',
      maxAttempts: 3,
      linkedLessonId: '',
      status: 'PUBLISHED',
      questions: pack.questions,
    });
    setPickerOpen(false);
    toast(isArabic ? 'تم إرفاق الاختبار بالقاعة!' : 'Quiz attached to chamber!', 'badge');
  };

  const handleDuplicate = async (qz: TutorQuiz) => {
    await saveChamberQuiz({
      chamberId,
      authorUid: currentUid,
      title: `${qz.title} (${isArabic ? 'نسخة' : 'Copy'})`.slice(0, 80),
      topic: qz.topic,
      cefrLevel: qz.cefrLevel,
      language: qz.language,
      dueDateKey: qz.dueDateKey,
      maxAttempts: qz.maxAttempts,
      linkedLessonId: qz.linkedLessonId,
      status: 'DRAFT',
      questions: qz.questions,
    });
    toast(isArabic ? 'تم نسخ الاختبار كمسودة.' : 'Quiz duplicated as draft.', 'badge');
  };

  if (studioOpen) {
    const initialPack: QuizPack | null = editingQuiz
      ? {
          id: editingQuiz.id,
          title: editingQuiz.title,
          topic: editingQuiz.topic,
          cefrLevel: editingQuiz.cefrLevel,
          language: editingQuiz.language,
          questions: editingQuiz.questions,
          source: 'CUSTOM',
        }
      : null;

    return (
      <div className="stack-sm">
        <Suspense fallback={<div className="card" style={{ padding: 24, textAlign: 'center' }}><span className="small muted">...</span></div>}>
          <QuizEditorStudio
            initialPack={initialPack}
            onClose={() => {
              setStudioOpen(false);
              setEditingQuiz(null);
            }}
            onSaved={handleSavedFromStudio}
          />
        </Suspense>
      </div>
    );
  }

  return (
    <div className="stack-md" data-testid="chamber-quizzes-tab">
      <div className="card stack-sm tutor-section-head">
        <div className="row-between" style={{ flexWrap: 'wrap', gap: 10 }}>
          <div className="stack-xs" style={{ gap: 2 }}>
            <h3 className="card-title" style={{ margin: 0 }}>{copy.tabs.quizzes}</h3>
            <span className="xs muted">
              {quizzes.length} {isArabic ? 'اختبارات' : quizzes.length === 1 ? 'quiz' : 'quizzes'}
              {submissions.length > 0
                ? ` · ${submissions.length} ${isArabic ? 'محاولة مسجلة' : 'submissions'}`
                : ''}
            </span>
          </div>
          {isManager ? (
            <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-primary"
                data-testid="open-quiz-builder-btn"
                onClick={() => {
                  setEditingQuiz(null);
                  setBuilderOpen(true);
                }}
              >
                <Plus size={16} />
                <span>{isArabic ? 'إنشاء اختبار' : 'Build Quiz'}</span>
              </button>
              <button type="button" className="btn btn-outline" onClick={() => setPickerOpen(true)}>
                <Library size={15} />
                <span>{copy.attachExistingQuiz}</span>
              </button>
              <button
                type="button"
                className="btn btn-outline"
                data-testid="quizzes-pack-io-btn"
                onClick={() => setPackModalOpen(true)}
              >
                <FileJson size={15} aria-hidden="true" />
                <span>{isArabic ? 'استيراد / تصدير' : 'Import / Export'}</span>
              </button>
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => {
                  setEditingQuiz(null);
                  setStudioOpen(true);
                }}
              >
                <Sparkles size={15} />
                <span>{isArabic ? 'الاستوديو الكامل' : 'Full Studio'}</span>
              </button>
            </div>
          ) : null}
        </div>
      </div>

      {filterLessonId ? (
        <div className="row-between surface-soft" style={{ padding: '8px 12px', borderRadius: 12, gap: 8, flexWrap: 'wrap' }}>
          <span className="xs strong row" style={{ gap: 6, alignItems: 'center' }}>
            <BookOpen size={13} style={{ color: 'var(--primary)' }} aria-hidden="true" />
            <span>
              {isArabic
                ? `تصفية حسب الدرس: ${lessonTitleById.get(filterLessonId) || filterLessonId}`
                : `Filtered by lesson: ${lessonTitleById.get(filterLessonId) || filterLessonId}`}
            </span>
          </span>
          <button
            type="button"
            className="btn btn-outline"
            style={{ minHeight: 32, padding: '2px 10px', fontSize: 12 }}
            onClick={() => onFilterLessonChange?.('')}
          >
            <X size={13} />
            <span>{isArabic ? 'عرض كل الاختبارات' : 'Show all quizzes'}</span>
          </button>
        </div>
      ) : null}

      {quizzes.length === 0 ? (
        <div className="card tutor-empty-card" data-testid="quizzes-empty-state">
          <FileQuestion size={32} style={{ color: 'var(--primary)' }} aria-hidden="true" />
          <div className="stack-xs" style={{ gap: 4, maxWidth: 420 }}>
            <strong className="small">{isArabic ? 'لا توجد اختبارات بعد' : 'No quizzes yet'}</strong>
            <p className="xs muted" style={{ margin: 0, lineHeight: 1.6 }}>
              {isManager
                ? (isArabic
                    ? 'أنشئ اختباراً واربطه بأحد الدروس ليظهر تلقائياً في قائمة الجلسة المباشرة ويُحسب في تقدّم الطلاب.'
                    : 'Build a quiz and link it to a lesson so it appears in live playlists and auto-tracks student mastery.')
                : copy.noQuizzes}
            </p>
          </div>
          {isManager ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setEditingQuiz(null);
                setBuilderOpen(true);
              }}
            >
              <Plus size={15} />
              <span>{isArabic ? 'أنشئ أول اختبار داخل القاعة' : 'Build First Quiz'}</span>
            </button>
          ) : null}
        </div>
      ) : visibleQuizzes.length === 0 ? (
        <div className="card tutor-empty-card">
          <FileQuestion size={26} style={{ color: 'var(--muted)' }} aria-hidden="true" />
          <p className="small muted" style={{ margin: 0 }}>
            {isArabic ? 'لا توجد اختبارات مرتبطة بهذا الدرس بعد.' : 'No quizzes linked to this lesson yet.'}
          </p>
          {onFilterLessonChange ? (
            <button
              type="button"
              className="btn btn-outline"
              style={{ minHeight: 34, fontSize: 12 }}
              onClick={() => onFilterLessonChange('')}
            >
              {isArabic ? 'عرض كل الاختبارات' : 'Show all quizzes'}
            </button>
          ) : null}
        </div>
      ) : (
        <div className="stack-sm">
          {visibleQuizzes.map((qz) => {
            const bucket = submissionsByQuiz.get(qz.id);
            const mySubs = bucket?.mine || [];
            const allQuizSubs = bucket?.all || [];
            const best = mySubs.length ? Math.max(...mySubs.map((s) => s.accuracyPct)) : null;
            const classAvg =
              isManager && allQuizSubs.length > 0
                ? Math.round(allQuizSubs.reduce((sum, s) => sum + s.accuracyPct, 0) / allQuizSubs.length)
                : null;
            const linkedLessonTitle = qz.linkedLessonId ? lessonTitleById.get(qz.linkedLessonId) : undefined;

            return (
              <div key={qz.id} className="card stack-xs" style={{ gap: 10, padding: '16px 18px', borderInlineStart: '4px solid var(--tertiary)' }}>
                <div className="row-between" style={{ gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
                  <div className="stack-xs" style={{ gap: 6, flex: 1, minWidth: 200 }}>
                    <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                      <strong dir="auto" style={{ overflowWrap: 'anywhere' }}>{qz.title}</strong>
                      {qz.status === 'DRAFT' ? (
                        <span className="badge-pill" style={{ background: 'var(--accent-soft)', color: 'var(--on-accent-soft)' }}>
                          {copy.draft}
                        </span>
                      ) : null}
                    </div>
                    <div className="tutor-meta-chips">
                      {qz.language !== 'AR' ? (
                        <span className="tutor-meta-chip">
                          <bdi dir="ltr">{qz.cefrLevel}</bdi>
                        </span>
                      ) : (
                        <span className="tutor-meta-chip">
                          {copy.langModes.AR}
                        </span>
                      )}
                      <span className="tutor-meta-chip">
                        {qz.questions.length} {isArabic ? 'سؤال' : 'items'}
                      </span>
                      {linkedLessonTitle ? (
                        <button
                          type="button"
                          className="tutor-meta-chip tutor-meta-chip-action"
                          onClick={() => onFilterLessonChange?.(qz.linkedLessonId || '')}
                        >
                          <BookOpen size={11} />
                          <span dir="auto">{linkedLessonTitle}</span>
                        </button>
                      ) : null}
                      {qz.dueDateKey ? (
                        <span className="tutor-meta-chip">
                          <Calendar size={11} />
                          <bdi dir="ltr">{qz.dueDateKey}</bdi>
                        </span>
                      ) : null}
                      {best !== null ? (
                        <span className="badge-pill" style={{ background: 'var(--tertiary-soft)', color: 'var(--on-tertiary-soft)' }}>
                          {isArabic ? `أفضل نتيجة ${best}%` : `Best ${best}%`}
                        </span>
                      ) : null}
                      {classAvg !== null ? (
                        <span className="badge-pill" style={{ background: 'var(--primary-soft)', color: 'var(--primary)' }}>
                          {isArabic ? `متوسط الصف ${classAvg}% (${allQuizSubs.length})` : `Class avg ${classAvg}% (${allQuizSubs.length})`}
                        </span>
                      ) : null}
                      {!isManager ? (
                        <span className="xs muted mono tabular-nums">
                          {mySubs.length}/{qz.maxAttempts} {isArabic ? 'محاولات' : 'tries'}
                        </span>
                      ) : null}
                    </div>
                  </div>

                  <div className="row" style={{ gap: 4, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={!isManager && mySubs.length >= qz.maxAttempts}
                      onClick={() => setActiveQuiz(qz)}
                    >
                      <Play size={15} />
                      <span>{copy.takeQuiz}</span>
                    </button>
                    {isManager || qz.shareStudentAnswers ? (
                      <button
                        type="button"
                        className="btn btn-outline"
                        style={{ minHeight: 40, fontSize: 12 }}
                        data-testid={`quiz-view-answers-${qz.id}`}
                        onClick={() => void openSharedAnswers(qz)}
                      >
                        <Users size={14} aria-hidden="true" />
                        <span>{isArabic ? 'إجابات الطلاب' : 'Answers'}</span>
                      </button>
                    ) : null}
                    {isManager ? (
                      <>
                        <button
                          type="button"
                          className={qz.shareStudentAnswers ? 'btn btn-soft' : 'btn-icon'}
                          style={qz.shareStudentAnswers ? { minHeight: 40, fontSize: 12, padding: '0 10px' } : undefined}
                          aria-pressed={Boolean(qz.shareStudentAnswers)}
                          aria-label={qz.shareStudentAnswers ? (isArabic ? 'إخفاء إجابات الطلاب' : 'Hide student answers') : (isArabic ? 'مشاركة إجابات الطلاب' : 'Share student answers')}
                          title={qz.shareStudentAnswers ? (isArabic ? 'إخفاء إجابات الطلاب' : 'Hide student answers') : (isArabic ? 'مشاركة إجابات الطلاب' : 'Share student answers')}
                          data-testid={`quiz-share-answers-btn-${qz.id}`}
                          onClick={() => void handleToggleShareAnswers(qz)}
                        >
                          {qz.shareStudentAnswers ? <Eye size={15} /> : <EyeOff size={15} />}
                          {qz.shareStudentAnswers ? (
                            <span className="hide-mobile">{isArabic ? 'مشارك' : 'Shared'}</span>
                          ) : null}
                        </button>
                        <button
                          type="button"
                          className="btn-icon"
                          aria-label={isArabic ? 'نسخ الاختبار' : 'Duplicate quiz'}
                          onClick={() => void handleDuplicate(qz)}
                        >
                          <Copy size={15} />
                        </button>
                        <button
                          type="button"
                          className="btn-icon"
                          aria-label={copy.edit}
                          onClick={() => {
                            setEditingQuiz(qz);
                            setBuilderOpen(true);
                          }}
                        >
                          <Pencil size={15} />
                        </button>
                        <button
                          type="button"
                          className="btn-icon"
                          aria-label={copy.delete}
                          style={{ color: 'var(--secondary)' }}
                          onClick={() => {
                            void deleteChamberQuiz(chamberId, qz.id);
                            toast(isArabic ? 'تم حذف الاختبار.' : 'Quiz removed.', 'info');
                          }}
                        >
                          <Trash2 size={15} />
                        </button>
                      </>
                    ) : null}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {builderOpen ? (
        <Suspense fallback={null}>
          <ChamberQuizBuilderModal
            chamberId={chamberId}
            authorUid={currentUid}
            defaultCefr={cefrLevel}
            languageMode={languageMode}
            lessons={lessons}
            initialQuiz={editingQuiz}
            isArabic={isArabic}
            onClose={() => {
              setBuilderOpen(false);
              setEditingQuiz(null);
            }}
            onSaved={() => {
              setBuilderOpen(false);
              setEditingQuiz(null);
              toast(isArabic ? 'تم حفظ الاختبار داخل القاعة!' : 'Quiz saved to chamber!', 'badge');
            }}
          />
        </Suspense>
      ) : null}

      {pickerOpen ? createPortal(
        <div className="modal-root" role="dialog" aria-modal="true" aria-labelledby="attach-quiz-title" dir={isArabic ? 'rtl' : 'ltr'}>
          <div className="modal-card tutor-modal-card stack-md" style={{ maxWidth: 540 }}>
            <div className="row-between">
              <h2 id="attach-quiz-title" className="card-title" style={{ margin: 0 }}>{copy.attachExistingQuiz}</h2>
              <button type="button" className="btn-icon" aria-label={copy.cancel} onClick={() => setPickerOpen(false)}>
                <X size={18} />
              </button>
            </div>
            <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
              {([
                { id: 'ALL', label: isArabic ? 'الكل' : 'All' },
                { id: 'AR', label: copy.langModes.AR },
                { id: 'EN', label: copy.langModes.EN },
              ] as Array<{ id: 'ALL' | 'AR' | 'EN'; label: string }>).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  className={pickerFilter === f.id ? 'btn btn-primary' : 'btn btn-outline'}
                  style={{ minHeight: 34, padding: '4px 12px', fontSize: 12 }}
                  onClick={() => setPickerFilter(f.id)}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <div className="stack-xs">
              {attachablePacks.map((pack) => (
                <div key={pack.id} className="tutor-picker-row">
                  <div className="stack-xs" style={{ gap: 2 }}>
                    <strong className="small" dir="auto">{pack.title}</strong>
                    <span className="xs muted">
                      {pack.language !== 'AR' ? (
                        <>
                          <bdi dir="ltr">{pack.cefrLevel}</bdi> ·{' '}
                        </>
                      ) : (
                        <>
                          {copy.langModes.AR} ·{' '}
                        </>
                      )}
                      {pack.questions.length} {isArabic ? 'عنصر' : 'items'}
                    </span>
                  </div>
                  <button type="button" className="btn btn-outline" onClick={() => void handleAttachPack(pack)}>
                    {isArabic ? 'إرفاق' : 'Attach'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>,
        document.body,
      ) : null}

      {activeQuiz ? (
        <ChamberQuizRunnerModal
          chamberId={chamberId}
          quiz={activeQuiz}
          studentUid={currentUid}
          studentName={displayName}
          isArabic={isArabic}
          onClose={() => setActiveQuiz(null)}
          onCompleted={(accuracyPct, score) => {
            void awardActivity({
              activityType: ActivityType.QUIZ,
              title: activeQuiz.title,
              cefrLevel: activeQuiz.cefrLevel,
              score,
              xpDelta: Math.max(25, Math.round(score / 10)),
              accuracyPct,
              wordsPracticed: activeQuiz.questions.length,
              durationMinutes: Math.max(1, Math.round(activeQuiz.questions.length / 2)),
              quizzesPlayedDelta: 1,
            });
            if (!isManager && activeQuiz.linkedLessonId && accuracyPct >= 70 && onAutoCompleteLesson) {
              void onAutoCompleteLesson(activeQuiz.linkedLessonId, 'QUIZ');
            }
            toast(
              isArabic
                ? `أحسنت! نتيجتك ${accuracyPct}%`
                : `Submitted! Accuracy: ${accuracyPct}%`,
              'badge',
            );
          }}
        />
      ) : null}

      {sharedViewQuiz ? createPortal(
        <div
          className="modal-root"
          role="dialog"
          aria-modal="true"
          aria-labelledby="shared-quiz-answers-title"
          dir={isArabic ? 'rtl' : 'ltr'}
          data-testid="chamber-quiz-shared-answers-modal"
        >
          <div className="modal-card tutor-modal-card stack-md" style={{ maxWidth: 680 }}>
            <div className="row-between">
              <div className="stack-xs" style={{ gap: 2 }}>
                <h2 id="shared-quiz-answers-title" className="card-title" style={{ margin: 0 }} dir="auto">
                  {sharedViewQuiz.title} — {isArabic ? 'إجابات الطلاب' : 'Student Answers'}
                </h2>
                <span className="xs muted">
                  {sharedViewQuiz.shareStudentAnswers
                    ? (isArabic ? 'مرئي لجميع الطلاب بموافقة المعلم.' : 'Visible to students (shared by tutor).')
                    : (isArabic ? 'مرئي للمعلم فقط حالياً.' : 'Private — visible to tutors only.')}
                </span>
              </div>
              <button
                type="button"
                className="btn-icon"
                aria-label={copy.cancel}
                onClick={() => {
                  setSharedViewQuiz(null);
                  setSharedSubs([]);
                }}
              >
                <X size={18} />
              </button>
            </div>

            {sharedLoading ? (
              <p className="small muted" style={{ margin: 0 }}>{isArabic ? 'جارٍ التحميل...' : 'Loading...'}</p>
            ) : sharedSubs.length === 0 ? (
              <p className="small muted" style={{ margin: 0 }}>
                {isArabic ? 'لا توجد تسليمات بعد.' : 'No submissions yet.'}
              </p>
            ) : (
              <div className="stack-sm">
                {sharedSubs.map((sub) => {
                  const gradable = sharedViewQuiz.questions.filter((q) => getQuestionType(q) !== 'SLIDE');
                  return (
                    <div
                      key={sub.id}
                      className="surface-soft stack-xs"
                      style={{ padding: 12, borderRadius: 12, border: '1px solid var(--outline)' }}
                    >
                      <div className="row-between" style={{ gap: 8, flexWrap: 'wrap' }}>
                        <strong className="small" dir="auto">{sub.studentName}</strong>
                        <span className="badge-pill mono tabular-nums" style={{ background: 'var(--tertiary-soft)', color: 'var(--on-tertiary-soft)' }}>
                          {sub.accuracyPct}% ({sub.correctCount}/{sub.totalQuestions})
                        </span>
                      </div>
                      <div className="stack-xs" style={{ gap: 4 }}>
                        {gradable.map((q, qIdx) => {
                          const rawAns = sub.answers[qIdx];
                          const label = Array.isArray(rawAns)
                            ? rawAns.map((i) => q.options?.[i] || `#${i + 1}`).join(', ')
                            : getQuestionType(q) === 'TYPE_ANSWER'
                            ? String(rawAns || '—')
                            : rawAns === '' || rawAns === undefined
                            ? '—'
                            : q.options?.[Number(rawAns)] || String(rawAns);
                          return (
                            <div key={qIdx} className="xs" dir="auto">
                              <span className="muted mono tabular-nums">Q{qIdx + 1}:</span>{' '}
                              <strong>{label || '—'}</strong>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>,
        document.body,
      ) : null}

      {packModalOpen ? (
        <Suspense fallback={null}>
          <TutorPackIOModal
            mode="QUIZZES"
            isArabic={isArabic}
            authorUid={currentUid}
            quizzes={quizzes}
            onNotify={toast}
            onClose={() => setPackModalOpen(false)}
            onImportQuizzes={async (importedQuizzes, importAsDraft) => {
              for (const q of importedQuizzes) {
                await saveChamberQuiz({
                  chamberId,
                  authorUid: currentUid,
                  title: q.title,
                  topic: q.topic,
                  cefrLevel: q.cefrLevel,
                  language: q.language,
                  dueDateKey: q.dueDateKey,
                  maxAttempts: q.maxAttempts,
                  linkedLessonId: q.linkedLessonId,
                  status: importAsDraft ? 'DRAFT' : q.status,
                  shareStudentAnswers: q.shareStudentAnswers,
                  questions: q.questions,
                });
              }
            }}
          />
        </Suspense>
      ) : null}
    </div>
  );
};

export const ChamberQuizRunnerModal: React.FC<{
  chamberId: string;
  quiz: TutorQuiz;
  studentUid: string;
  studentName: string;
  isArabic: boolean;
  onClose: () => void;
  onCompleted: (accuracyPct: number, score: number) => void;
}> = ({ chamberId, quiz, studentUid, studentName, isArabic, onClose, onCompleted }) => {
  const copy = getTutorCopy(isArabic);
  const gradable = useMemo(
    () => quiz.questions.filter((q) => getQuestionType(q) !== 'SLIDE'),
    [quiz.questions],
  );
  const [answers, setAnswers] = useState<Array<string | number | number[]>>(() =>
    gradable.map((q) => (getQuestionMaxSelections(q) > 1 ? [] : '')),
  );
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{ correct: number; total: number; accuracyPct: number } | null>(null);

  const handleSubmit = async () => {
    setSubmitting(true);
    try {
      let correct = 0;
      for (let i = 0; i < gradable.length; i += 1) {
        if (gradeQuestionResponse(gradable[i], answers[i])) {
          correct += 1;
        }
      }
      const total = Math.max(1, gradable.length);
      const accuracyPct = Math.round((correct / total) * 100);
      const score = correct * 200;
      const existingAttempts = await countMyExistingAttempts(chamberId, quiz.id, studentUid).catch(() => 0);

      await submitChamberQuizAttempt({
        chamberId,
        quiz,
        studentUid,
        studentName,
        attemptNumber: existingAttempts + 1,
        score,
        correctCount: correct,
        totalQuestions: total,
        answers,
      });

      setResult({ correct, total, accuracyPct });
      onCompleted(accuracyPct, score);
    } finally {
      setSubmitting(false);
    }
  };

  return createPortal(
    <div className="modal-root" role="dialog" aria-modal="true" aria-labelledby="runner-quiz-title" dir={isArabic ? 'rtl' : 'ltr'}>
      <div className="modal-card tutor-modal-card stack-md" style={{ maxWidth: 660 }}>
        <div className="row-between">
          <h2 id="runner-quiz-title" className="card-title" style={{ margin: 0 }} dir="auto">{quiz.title}</h2>
          <button type="button" className="btn-icon" aria-label={copy.cancel} onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        {result ? (
          <div className="stack-md" style={{ textAlign: 'center', padding: 20 }}>
            <CheckCircle2 size={44} style={{ margin: '0 auto', color: 'var(--tertiary)' }} />
            <div className="stack-xs">
              <strong style={{ fontSize: '1.6rem' }} className="mono tabular-nums">{result.accuracyPct}%</strong>
              <span className="small muted">
                {result.correct}/{result.total} {isArabic ? 'إجابة صحيحة' : 'correct'}
              </span>
            </div>
            <button type="button" className="btn btn-primary" style={{ alignSelf: 'center' }} onClick={onClose}>
              {isArabic ? 'العودة للقاعة' : 'Back to Chamber'}
            </button>
          </div>
        ) : (
          <div className="stack-md">
            {gradable.map((q, idx) => {
              const t = getQuestionType(q);
              const maxSel = t === 'TYPE_ANSWER' ? 1 : getQuestionMaxSelections(q);
              const multiPicked = Array.isArray(answers[idx]) ? (answers[idx] as number[]) : [];
              const atCap = maxSel > 1 && multiPicked.length >= maxSel;
              return (
                <div key={idx} className="stack-xs" style={{ padding: 14, borderRadius: 12, border: '1px solid var(--outline)' }}>
                  <div className="row-between" style={{ gap: 8, flexWrap: 'wrap' }}>
                    <strong className="small" dir="auto">
                      <span className="mono tabular-nums muted">{idx + 1}.</span> {q.prompt}
                    </strong>
                    {maxSel > 1 ? (
                      <span className={`quiz-select-counter${atCap ? ' is-full' : ''}`} data-testid={`runner-q-${idx}-counter`}>
                        {isArabic
                          ? `اخترت ${multiPicked.length} / ${maxSel}`
                          : `Selected ${multiPicked.length} / ${maxSel}`}
                      </span>
                    ) : null}
                  </div>
                  {(() => {
                    const safeImg = sanitizeMediaUrl(q.imageUrl);
                    if (!safeImg) return null;
                    return (
                      <figure className="playlist-media-frame" style={{ margin: '4px 0' }}>
                        <img
                          src={safeImg}
                          alt={q.imageCaption || q.prompt}
                          loading="lazy"
                          className="playlist-media-img"
                        />
                        {q.imageCaption ? (
                          <figcaption className="xs muted" dir="auto" style={{ padding: '6px 10px' }}>
                            {q.imageCaption}
                          </figcaption>
                        ) : null}
                      </figure>
                    );
                  })()}
                  {t === 'TYPE_ANSWER' ? (
                    <input
                      className="field"
                      value={String(answers[idx] || '')}
                      onChange={(e) => {
                        const next = [...answers];
                        next[idx] = e.target.value;
                        setAnswers(next);
                      }}
                      placeholder={isArabic ? 'اكتب إجابتك...' : 'Type your answer...'}
                    />
                  ) : (
                    <div className="stack-xs" style={{ gap: 6 }}>
                      {(q.options || []).map((opt, oIdx) => {
                        const selected = maxSel > 1 ? multiPicked.includes(oIdx) : answers[idx] === oIdx;
                        const disabled = maxSel > 1 && !selected && atCap;
                        return (
                          <button
                            key={oIdx}
                            type="button"
                            disabled={disabled}
                            aria-pressed={selected}
                            className={`live-quiz-option-btn${selected ? ' is-selected' : ''}`}
                            onClick={() => {
                              const next = [...answers];
                              if (maxSel > 1) {
                                next[idx] = toggleMultiSelectOption(multiPicked, oIdx, maxSel).next;
                              } else {
                                next[idx] = oIdx;
                              }
                              setAnswers(next);
                            }}
                          >
                            <input
                              type={maxSel > 1 ? 'checkbox' : 'radio'}
                              checked={selected}
                              readOnly
                              tabIndex={-1}
                              aria-hidden="true"
                            />
                            <span dir="auto">{opt}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}

            <div className="tutor-modal-footer">
              <button type="button" className="btn btn-outline" onClick={onClose} disabled={submitting}>
                {copy.cancel}
              </button>
              <button type="button" className="btn btn-primary" disabled={submitting} onClick={() => void handleSubmit()}>
                {submitting ? '...' : copy.submitQuiz}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
};
