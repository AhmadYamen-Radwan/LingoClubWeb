import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { BookOpen, Calendar, CheckCircle2, Copy, Library, Pencil, Play, Plus, Sparkles, Trash2, X } from 'lucide-react';
import { ActivityType, type QuizPack } from '../../types';
import type { TutorLanguageMode, TutorLesson, TutorQuiz, TutorQuizSubmission } from '../../types/tutor';
import { useApp } from '../../context/AppContext';
import { getQuestionType } from '../../utils/quizLogic';
import {
  countMyExistingAttempts,
  deleteChamberQuiz,
  saveChamberQuiz,
  submitChamberQuizAttempt,
} from '../../services/tutorChamberService';
import { getTutorCopy } from './tutorCopy';

const QuizEditorStudio = lazy(() =>
  import('../QuizEditorStudio').then((m) => ({ default: m.QuizEditorStudio })),
);
const ChamberQuizBuilderModal = lazy(() =>
  import('./ChamberQuizBuilderModal').then((m) => ({ default: m.ChamberQuizBuilderModal })),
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
  const [curatedPacks, setCuratedPacks] = useState<{ ar: QuizPack[]; en: QuizPack[] } | null>(null);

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
      <div className="card stack-sm" style={{ padding: '14px 16px' }}>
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

      {quizzes.length === 0 ? (
        <div className="card stack-sm" style={{ textAlign: 'center', padding: 30 }}>
          <p className="small muted" style={{ margin: 0 }}>{copy.noQuizzes}</p>
          {isManager ? (
            <button
              type="button"
              className="btn btn-primary"
              style={{ alignSelf: 'center' }}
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
      ) : (
        <div className="stack-sm">
          {quizzes.map((qz) => {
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
              <div key={qz.id} className="card stack-xs" style={{ gap: 10 }}>
                <div className="row-between" style={{ gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
                  <div className="stack-xs" style={{ gap: 4, flex: 1, minWidth: 210 }}>
                    <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                      <strong dir="auto">{qz.title}</strong>
                      {qz.status === 'DRAFT' ? (
                        <span className="badge-pill" style={{ background: 'var(--accent-soft)', color: 'var(--on-accent-soft)' }}>
                          {copy.draft}
                        </span>
                      ) : null}
                    </div>
                    <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                      {qz.language !== 'AR' ? (
                        <span className="xs surface-soft" style={{ padding: '2px 8px', borderRadius: 999 }}>
                          <bdi dir="ltr">{qz.cefrLevel}</bdi>
                        </span>
                      ) : (
                        <span className="xs surface-soft" style={{ padding: '2px 8px', borderRadius: 999 }}>
                          {copy.langModes.AR}
                        </span>
                      )}
                      <span className="xs surface-soft" style={{ padding: '2px 8px', borderRadius: 999 }}>
                        {qz.questions.length} {isArabic ? 'سؤال' : 'items'}
                      </span>
                      {linkedLessonTitle ? (
                        <span className="xs surface-soft" style={{ padding: '2px 8px', borderRadius: 999, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <BookOpen size={11} />
                          <span dir="auto">{linkedLessonTitle}</span>
                        </span>
                      ) : null}
                      {qz.dueDateKey ? (
                        <span className="xs surface-soft" style={{ padding: '2px 8px', borderRadius: 999, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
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
                    {isManager ? (
                      <>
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
          <div className="modal-card stack-md" style={{ maxWidth: 540, width: '100%', maxHeight: '85vh', overflowY: 'auto' }}>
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
                <div key={pack.id} className="row-between" style={{ padding: '10px 12px', border: '1px solid var(--outline)', borderRadius: 12, gap: 10 }}>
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
            toast(
              isArabic
                ? `أحسنت! نتيجتك ${accuracyPct}%`
                : `Submitted! Accuracy: ${accuracyPct}%`,
              'badge',
            );
          }}
        />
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
  const [answers, setAnswers] = useState<Array<string | number>>(() => gradable.map(() => ''));
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{ correct: number; total: number; accuracyPct: number } | null>(null);

  const handleSubmit = async () => {
    setSubmitting(true);
    try {
      let correct = 0;
      for (let i = 0; i < gradable.length; i += 1) {
        const q = gradable[i];
        const t = getQuestionType(q);
        const ans = answers[i];
        if (t === 'POLL') {
          correct += 1;
        } else if (t === 'TYPE_ANSWER') {
          const clean = String(ans || '').trim().toLowerCase();
          const accepted = new Set(
            [q.options?.[0] || '', ...(q.acceptedAnswers || [])]
              .map((v) => String(v || '').trim().toLowerCase())
              .filter(Boolean),
          );
          if (clean && accepted.has(clean)) correct += 1;
        } else if (Number(ans) === Number(q.correctIndex) && ans !== '') {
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
      <div className="modal-card stack-md" style={{ maxWidth: 660, width: '100%', maxHeight: '88vh', overflowY: 'auto' }}>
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
              return (
                <div key={idx} className="stack-xs" style={{ padding: 14, borderRadius: 12, border: '1px solid var(--outline)' }}>
                  <strong className="small" dir="auto">
                    <span className="mono tabular-nums muted">{idx + 1}.</span> {q.prompt}
                  </strong>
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
                        const selected = answers[idx] === oIdx;
                        return (
                          <button
                            key={oIdx}
                            type="button"
                            className={selected ? 'btn btn-primary' : 'btn btn-outline'}
                            style={{ justifyContent: 'flex-start', textAlign: 'start' }}
                            onClick={() => {
                              const next = [...answers];
                              next[idx] = oIdx;
                              setAnswers(next);
                            }}
                          >
                            <span dir="auto">{opt}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}

            <div className="row-end" style={{ gap: 8 }}>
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
