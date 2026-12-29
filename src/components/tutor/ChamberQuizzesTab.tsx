import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, Library, Pencil, Play, Plus, Trash2, X } from 'lucide-react';
import { ActivityType, type QuizPack } from '../../types';
import type { TutorQuiz, TutorQuizSubmission } from '../../types/tutor';
import { QUIZ_PACKS } from '../../data/curatedContent';
import { useApp } from '../../context/AppContext';
import { QuizEditorStudio } from '../QuizEditorStudio';
import { getQuestionType } from '../../utils/quizLogic';
import {
  countMyExistingAttempts,
  deleteChamberQuiz,
  saveChamberQuiz,
  submitChamberQuizAttempt,
} from '../../services/tutorChamberService';
import { getTutorCopy } from './tutorCopy';

export const ChamberQuizzesTab: React.FC<{
  chamberId: string;
  currentUid: string;
  displayName: string;
  cefrLevel: string;
  isManager: boolean;
  isArabic: boolean;
  quizzes: TutorQuiz[];
  submissions: TutorQuizSubmission[];
  toast: (msg: string, kind?: 'info' | 'badge' | 'error') => void;
}> = ({ chamberId, currentUid, displayName, cefrLevel, isManager, isArabic, quizzes, submissions, toast }) => {
  const copy = getTutorCopy(isArabic);
  const { customQuizzes, awardActivity } = useApp();
  const [studioOpen, setStudioOpen] = useState(false);
  const [editingQuiz, setEditingQuiz] = useState<TutorQuiz | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [activeQuiz, setActiveQuiz] = useState<TutorQuiz | null>(null);

  const attachablePacks = useMemo(
    () => [...customQuizzes, ...QUIZ_PACKS.slice(0, 12)],
    [customQuizzes],
  );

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
        <QuizEditorStudio
          initialPack={initialPack}
          onClose={() => {
            setStudioOpen(false);
            setEditingQuiz(null);
          }}
          onSaved={handleSavedFromStudio}
        />
      </div>
    );
  }

  return (
    <div className="stack-md">
      <div className="row-between" style={{ flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h3 className="card-title" style={{ margin: 0 }}>{copy.tabs.quizzes}</h3>
          <span className="xs muted">
            {quizzes.length} {isArabic ? 'اختبارات' : quizzes.length === 1 ? 'quiz' : 'quizzes'}
          </span>
        </div>
        {isManager ? (
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-outline" onClick={() => setPickerOpen(true)}>
              <Library size={15} />
              <span>{copy.attachExistingQuiz}</span>
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setEditingQuiz(null);
                setStudioOpen(true);
              }}
            >
              <Plus size={16} />
              <span>{copy.createQuiz}</span>
            </button>
          </div>
        ) : null}
      </div>

      {quizzes.length === 0 ? (
        <div className="card stack-sm" style={{ textAlign: 'center', padding: 28 }}>
          <p className="small muted" style={{ margin: 0 }}>{copy.noQuizzes}</p>
        </div>
      ) : (
        <div className="stack-sm">
          {quizzes.map((qz) => {
            const mySubs = submissions.filter((s) => s.quizId === qz.id && s.studentUid === currentUid);
            const best = mySubs.length ? Math.max(...mySubs.map((s) => s.accuracyPct)) : null;
            return (
              <div key={qz.id} className="card row-between" style={{ gap: 12, flexWrap: 'wrap' }}>
                <div className="stack-xs" style={{ gap: 3, flex: 1, minWidth: 200 }}>
                  <strong dir="auto">{qz.title}</strong>
                  <span className="xs muted">
                    <bdi dir="ltr">{qz.cefrLevel}</bdi> · {qz.questions.length} {isArabic ? 'سؤال' : 'items'} · {qz.status === 'DRAFT' ? copy.draft : copy.published}
                    {best !== null ? ` · ${isArabic ? 'الأفضل' : 'Best'} ${best}%` : ''}
                    {!isManager ? ` · ${mySubs.length}/${qz.maxAttempts}` : ''}
                  </span>
                </div>

                <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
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
                        aria-label={copy.edit}
                        onClick={() => {
                          setEditingQuiz(qz);
                          setStudioOpen(true);
                        }}
                      >
                        <Pencil size={16} />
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
                        <Trash2 size={16} />
                      </button>
                    </>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {pickerOpen ? createPortal(
        <div className="modal-root" role="dialog" aria-modal="true" aria-labelledby="attach-quiz-title" dir={isArabic ? 'rtl' : 'ltr'}>
          <div className="modal-card stack-md" style={{ maxWidth: 540, width: '100%', maxHeight: '85vh', overflowY: 'auto' }}>
            <div className="row-between">
              <h2 id="attach-quiz-title" className="card-title" style={{ margin: 0 }}>{copy.attachExistingQuiz}</h2>
              <button type="button" className="btn-icon" aria-label={copy.cancel} onClick={() => setPickerOpen(false)}>
                <X size={18} />
              </button>
            </div>
            <div className="stack-xs">
              {attachablePacks.map((pack) => (
                <div key={pack.id} className="row-between" style={{ padding: '10px 12px', border: '1px solid var(--outline)', borderRadius: 12, gap: 10 }}>
                  <div className="stack-xs" style={{ gap: 2 }}>
                    <strong className="small" dir="auto">{pack.title}</strong>
                    <span className="xs muted"><bdi dir="ltr">{pack.cefrLevel}</bdi> · {pack.questions.length} items</span>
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
