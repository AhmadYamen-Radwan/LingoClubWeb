import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowDown, ArrowUp, Check, Copy, Plus, Trash2, X } from 'lucide-react';
import type {
  TutorContentStatus,
  TutorLanguageMode,
  TutorLesson,
  TutorQuiz,
} from '../../types/tutor';
import {
  sanitizeBuiltInQuizDraft,
  shouldShowCefr,
  type BuiltInQuizQuestionDraft,
} from '../../utils/tutorChamber';
import { saveChamberQuiz } from '../../services/tutorChamberService';
import { getQuestionType } from '../../utils/quizLogic';
import { getTutorCopy } from './tutorCopy';

function makeBlankQuestion(
  kind: BuiltInQuizQuestionDraft['questionType'],
  lang: 'EN' | 'AR' = 'EN',
): BuiltInQuizQuestionDraft {
  if (kind === 'TRUE_FALSE') {
    return {
      questionType: 'TRUE_FALSE',
      prompt: '',
      options: lang === 'AR' ? ['صح', 'خطأ'] : ['True', 'False'],
      correctIndex: 0,
      tip: '',
    };
  }
  if (kind === 'TYPE_ANSWER') {
    return { questionType: 'TYPE_ANSWER', prompt: '', options: [''], correctIndex: 0, acceptedAnswers: [''], tip: '' };
  }
  return { questionType: 'MCQ', prompt: '', options: ['', '', '', ''], correctIndex: 0, tip: '' };
}

function quizToDraftQuestions(quiz: TutorQuiz): BuiltInQuizQuestionDraft[] {
  return quiz.questions
    .filter((q) => getQuestionType(q) !== 'SLIDE')
    .map((q) => {
      const t = getQuestionType(q);
      if (t === 'TRUE_FALSE') {
        return {
          questionType: 'TRUE_FALSE' as const,
          prompt: q.prompt || '',
          options: q.options?.length === 2 ? q.options : ['True', 'False'],
          correctIndex: Number(q.correctIndex) === 1 ? 1 : 0,
          tip: q.tip || '',
        };
      }
      if (t === 'TYPE_ANSWER') {
        const list = q.acceptedAnswers?.length ? q.acceptedAnswers : [q.options?.[0] || ''];
        return {
          questionType: 'TYPE_ANSWER' as const,
          prompt: q.prompt || '',
          options: [list[0] || ''],
          correctIndex: 0,
          acceptedAnswers: list,
          tip: q.tip || '',
        };
      }
      const opts = [...(q.options || ['', ''])];
      while (opts.length < 2) opts.push('');
      const sliced = opts.slice(0, 4);
      const maxSel = Math.max(
        1,
        Math.min(sliced.length, Math.round(Number(q.maxSelections) || 1)),
      );
      const correctList =
        Array.isArray(q.correctIndices) && q.correctIndices.length > 0
          ? Array.from(
              new Set(
                q.correctIndices
                  .map((n) => Math.round(Number(n)))
                  .filter((n) => Number.isFinite(n) && n >= 0 && n < sliced.length),
              ),
            ).sort((a, b) => a - b)
          : [Math.max(0, Math.min(sliced.length - 1, Number(q.correctIndex) || 0))];
      return {
        questionType: 'MCQ' as const,
        prompt: q.prompt || '',
        options: sliced,
        correctIndex: correctList[0] ?? 0,
        ...(maxSel > 1 ? { maxSelections: maxSel, correctIndices: correctList.slice(0, maxSel) } : { maxSelections: 1 }),
        tip: q.tip || '',
      };
    });
}

export const ChamberQuizBuilderModal: React.FC<{
  chamberId: string;
  authorUid: string;
  defaultCefr: string;
  languageMode: TutorLanguageMode;
  lessons: TutorLesson[];
  initialQuiz: TutorQuiz | null;
  isArabic: boolean;
  onClose: () => void;
  onSaved: (quizId: string) => void;
}> = ({
  chamberId,
  authorUid,
  defaultCefr,
  languageMode,
  lessons,
  initialQuiz,
  isArabic,
  onClose,
  onSaved,
}) => {
  const copy = getTutorCopy(isArabic);
  const initialLang: 'EN' | 'AR' =
    initialQuiz?.language || (languageMode === 'AR' ? 'AR' : 'EN');
  const [title, setTitle] = useState(initialQuiz?.title || '');
  const [topic, setTopic] = useState(initialQuiz?.topic || '');
  const [language, setLanguage] = useState<'EN' | 'AR'>(initialLang);
  const [cefrLevel, setCefrLevel] = useState<string>(initialQuiz?.cefrLevel || defaultCefr || 'B1');
  const [linkedLessonId, setLinkedLessonId] = useState(initialQuiz?.linkedLessonId || '');
  const [maxAttempts, setMaxAttempts] = useState(initialQuiz?.maxAttempts || 3);
  const [dueDateKey, setDueDateKey] = useState(initialQuiz?.dueDateKey || '');
  const [status, setStatus] = useState<TutorContentStatus>(initialQuiz?.status || 'PUBLISHED');
  const [questions, setQuestions] = useState<BuiltInQuizQuestionDraft[]>(() => {
    if (initialQuiz) {
      const converted = quizToDraftQuestions(initialQuiz);
      if (converted.length > 0) return converted;
    }
    return [makeBlankQuestion('MCQ', initialLang)];
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const updateQuestion = (idx: number, patch: Partial<BuiltInQuizQuestionDraft>) => {
    setQuestions((prev) => prev.map((q, i) => (i === idx ? { ...q, ...patch } : q)));
  };

  const changeQuestionType = (idx: number, nextType: BuiltInQuizQuestionDraft['questionType']) => {
    setQuestions((prev) =>
      prev.map((q, i) => {
        if (i !== idx) return q;
        const fresh = makeBlankQuestion(nextType, language);
        return { ...fresh, prompt: q.prompt, tip: q.tip };
      }),
    );
  };

  const moveQuestion = (idx: number, dir: 'UP' | 'DOWN') => {
    const swapIdx = dir === 'UP' ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= questions.length) return;
    setQuestions((prev) => {
      const next = [...prev];
      const tmp = next[idx];
      next[idx] = next[swapIdx];
      next[swapIdx] = tmp;
      return next;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const checked = sanitizeBuiltInQuizDraft({
      title,
      topic,
      language,
      cefrLevel,
      maxAttempts,
      dueDateKey,
      linkedLessonId,
      questions,
    });
    if (!checked.ok) {
      setError(checked.error);
      return;
    }
    setSaving(true);
    try {
      const savedId = await saveChamberQuiz({
        chamberId,
        authorUid,
        quizId: initialQuiz?.id,
        title: checked.title,
        topic: checked.topic,
        cefrLevel: checked.cefrLevel,
        language: checked.language,
        dueDateKey: checked.dueDateKey,
        maxAttempts: checked.maxAttempts,
        linkedLessonId: checked.linkedLessonId,
        status,
        questions: checked.questions,
      });
      onSaved(savedId);
    } catch (err) {
      setError(err instanceof Error ? err.message : isArabic ? 'تعذّر حفظ الاختبار.' : 'Could not save quiz.');
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      className="modal-root"
      role="dialog"
      aria-modal="true"
      aria-labelledby="chamber-quiz-builder-title"
      dir={isArabic ? 'rtl' : 'ltr'}
      data-testid="chamber-quiz-builder-modal"
    >
      <div className="modal-card tutor-modal-card stack-md" style={{ maxWidth: 740 }}>
        <div className="row-between">
          <div className="stack-xs" style={{ gap: 2 }}>
            <h2 id="chamber-quiz-builder-title" className="card-title" style={{ margin: 0 }}>
              {initialQuiz
                ? isArabic ? 'تعديل الاختبار' : 'Edit Chamber Quiz'
                : isArabic ? 'إنشاء اختبار داخل القاعة' : 'Built-In Quiz Builder'}
            </h2>
            <span className="xs muted">
              {isArabic
                ? 'أضف أسئلة اختيار من متعدد أو صح/خطأ أو كتابة إجابة مباشرة دون مغادرة القاعة.'
                : 'Author multiple choice, true/false, or typed-answer questions right inside the chamber.'}
            </span>
          </div>
          <button type="button" className="btn-icon" aria-label={copy.cancel} onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="stack-md">
          <div className="grid-2" style={{ gap: 10 }}>
            <label className="stack-xs">
              <span className="small strong">{isArabic ? 'عنوان الاختبار' : 'Quiz Title'}</span>
              <input
                className="field"
                dir="auto"
                maxLength={80}
                required
                data-testid="quiz-builder-title-input"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={isArabic ? 'مثال: اختبار مفردات الدرس الأول' : 'e.g. Unit 1 Vocabulary Check'}
              />
            </label>
            <label className="stack-xs">
              <span className="small strong">{isArabic ? 'الموضوع (اختياري)' : 'Topic (optional)'}</span>
              <input
                className="field"
                dir="auto"
                maxLength={60}
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder={isArabic ? 'مفردات، محادثة، قواعد...' : 'Vocab, speaking, grammar...'}
              />
            </label>
          </div>

          <div className="grid-2" style={{ gap: 10 }}>
            <label className="stack-xs">
              <span className="small strong">{isArabic ? 'لغة الاختبار' : 'Quiz Language'}</span>
              <select
                className="field"
                value={language}
                onChange={(e) => setLanguage(e.target.value === 'AR' ? 'AR' : 'EN')}
              >
                <option value="AR">{copy.langModes.AR}</option>
                <option value="EN">{copy.langModes.EN}</option>
              </select>
            </label>

            {shouldShowCefr(language) ? (
              <label className="stack-xs">
                <span className="small strong">{isArabic ? 'المستوى' : 'Level (CEFR)'}</span>
                <select className="field" value={cefrLevel} onChange={(e) => setCefrLevel(e.target.value)}>
                  <option value="A1">A1</option>
                  <option value="A2">A2</option>
                  <option value="B1">B1</option>
                  <option value="B2">B2</option>
                </select>
              </label>
            ) : (
              <label className="stack-xs">
                <span className="small strong">{isArabic ? 'الحالة' : 'Status'}</span>
                <select className="field" value={status} onChange={(e) => setStatus(e.target.value as TutorContentStatus)}>
                  <option value="PUBLISHED">{copy.published}</option>
                  <option value="DRAFT">{copy.draft}</option>
                </select>
              </label>
            )}
          </div>

          <div className="grid-2" style={{ gap: 10 }}>
            <label className="stack-xs">
              <span className="small strong">{isArabic ? 'ربط بدرس (اختياري)' : 'Link to Lesson (optional)'}</span>
              <select className="field" value={linkedLessonId} onChange={(e) => setLinkedLessonId(e.target.value)}>
                <option value="">{isArabic ? 'بدون ربط' : 'No linked lesson'}</option>
                {lessons.map((l) => (
                  <option key={l.id} value={l.id}>{l.title}</option>
                ))}
              </select>
            </label>
            <div className="row" style={{ gap: 8 }}>
              <label className="stack-xs" style={{ flex: 1 }}>
                <span className="small strong">{isArabic ? 'المحاولات' : 'Max Attempts'}</span>
                <input
                  type="number"
                  className="field"
                  min={1}
                  max={20}
                  value={maxAttempts}
                  onChange={(e) => setMaxAttempts(Math.max(1, Math.min(20, Number(e.target.value) || 1)))}
                />
              </label>
              <label className="stack-xs" style={{ flex: 1.3 }}>
                <span className="small strong">{isArabic ? 'موعد التسليم' : 'Due Date'}</span>
                <input
                  type="date"
                  className="field"
                  value={dueDateKey}
                  onChange={(e) => setDueDateKey(e.target.value)}
                />
              </label>
            </div>
          </div>

          {shouldShowCefr(language) ? (
            <label className="stack-xs" style={{ maxWidth: 240 }}>
              <span className="small strong">{isArabic ? 'الحالة' : 'Status'}</span>
              <select className="field" value={status} onChange={(e) => setStatus(e.target.value as TutorContentStatus)}>
                <option value="PUBLISHED">{copy.published}</option>
                <option value="DRAFT">{copy.draft}</option>
              </select>
            </label>
          ) : null}

          {/* Questions list */}
          <div className="stack-sm">
            <div className="row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
              <span className="small strong">
                {isArabic ? `الأسئلة (${questions.length})` : `Questions (${questions.length})`}
              </span>
              <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-outline"
                  style={{ minHeight: 36, fontSize: 12 }}
                  onClick={() => setQuestions((prev) => [...prev, makeBlankQuestion('MCQ', language)])}
                >
                  <Plus size={13} />
                  <span>{isArabic ? 'اختيار من متعدد' : 'MCQ'}</span>
                </button>
                <button
                  type="button"
                  className="btn btn-outline"
                  style={{ minHeight: 36, fontSize: 12 }}
                  onClick={() => setQuestions((prev) => [...prev, makeBlankQuestion('TRUE_FALSE', language)])}
                >
                  <Plus size={13} />
                  <span>{isArabic ? 'صح / خطأ' : 'True / False'}</span>
                </button>
                <button
                  type="button"
                  className="btn btn-outline"
                  style={{ minHeight: 36, fontSize: 12 }}
                  onClick={() => setQuestions((prev) => [...prev, makeBlankQuestion('TYPE_ANSWER', language)])}
                >
                  <Plus size={13} />
                  <span>{isArabic ? 'إجابة مكتوبة' : 'Type Answer'}</span>
                </button>
              </div>
            </div>

            {questions.map((q, qIdx) => (
              <div key={qIdx} className="tutor-q-card stack-xs">
                <div className="row-between" style={{ gap: 6, flexWrap: 'wrap' }}>
                  <div className="row" style={{ gap: 6, alignItems: 'center' }}>
                    <span className="badge-pill mono tabular-nums" style={{ background: 'var(--primary-soft)', color: 'var(--primary)' }}>
                      Q{qIdx + 1}
                    </span>
                    <select
                      className="field"
                      style={{ minHeight: 36, paddingBlock: 4, paddingInlineStart: 10, paddingInlineEnd: 34, width: 'auto', fontSize: 13 }}
                      value={q.questionType}
                      onChange={(e) =>
                        changeQuestionType(qIdx, e.target.value as BuiltInQuizQuestionDraft['questionType'])
                      }
                    >
                      <option value="MCQ">{isArabic ? 'اختيار من متعدد' : 'Multiple Choice'}</option>
                      <option value="TRUE_FALSE">{isArabic ? 'صح / خطأ' : 'True / False'}</option>
                      <option value="TYPE_ANSWER">{isArabic ? 'إجابة مكتوبة' : 'Type Answer'}</option>
                    </select>
                  </div>

                  <div className="row" style={{ gap: 2 }}>
                    <button
                      type="button"
                      className="btn-icon"
                      aria-label={isArabic ? 'تحريك السؤال للأعلى' : 'Move question up'}
                      disabled={qIdx === 0}
                      onClick={() => moveQuestion(qIdx, 'UP')}
                    >
                      <ArrowUp size={14} />
                    </button>
                    <button
                      type="button"
                      className="btn-icon"
                      aria-label={isArabic ? 'تحريك السؤال للأسفل' : 'Move question down'}
                      disabled={qIdx === questions.length - 1}
                      onClick={() => moveQuestion(qIdx, 'DOWN')}
                    >
                      <ArrowDown size={14} />
                    </button>
                    <button
                      type="button"
                      className="btn-icon"
                      aria-label={isArabic ? 'نسخ السؤال' : 'Duplicate question'}
                      onClick={() =>
                        setQuestions((prev) => [
                          ...prev.slice(0, qIdx + 1),
                          {
                            ...q,
                            options: [...q.options],
                            correctIndices: q.correctIndices ? [...q.correctIndices] : undefined,
                            acceptedAnswers: q.acceptedAnswers ? [...q.acceptedAnswers] : undefined,
                          },
                          ...prev.slice(qIdx + 1),
                        ])
                      }
                    >
                      <Copy size={14} />
                    </button>
                    {questions.length > 1 ? (
                      <button
                        type="button"
                        className="btn-icon"
                        aria-label={copy.delete}
                        style={{ color: 'var(--secondary)' }}
                        onClick={() => setQuestions((prev) => prev.filter((_, i) => i !== qIdx))}
                      >
                        <Trash2 size={14} />
                      </button>
                    ) : null}
                  </div>
                </div>

                <input
                  className="field"
                  dir="auto"
                  maxLength={260}
                  data-testid={`quiz-builder-q-${qIdx}-prompt`}
                  value={q.prompt}
                  onChange={(e) => updateQuestion(qIdx, { prompt: e.target.value })}
                  placeholder={isArabic ? 'اكتب نص السؤال...' : 'Enter the question prompt...'}
                />

                {q.questionType === 'TRUE_FALSE' ? (
                  <div className="row" style={{ gap: 8 }}>
                    {(language === 'AR' ? ['صح', 'خطأ'] : ['True', 'False']).map((label, idx) => {
                      const active = q.correctIndex === idx;
                      return (
                        <button
                          key={label}
                          type="button"
                          className={active ? 'btn btn-primary' : 'btn btn-outline'}
                          style={{ flex: 1, minHeight: 40 }}
                          onClick={() => updateQuestion(qIdx, { correctIndex: idx })}
                        >
                          {active ? <Check size={14} /> : null}
                          <span>{label}</span>
                        </button>
                      );
                    })}
                  </div>
                ) : q.questionType === 'TYPE_ANSWER' ? (
                  <input
                    className="field"
                    dir="auto"
                    placeholder={isArabic ? 'الإجابات المقبولة (افصل بينها بفاصلة)' : 'Accepted answers (comma separated)'}
                    value={(q.acceptedAnswers || []).join(', ')}
                    onChange={(e) =>
                      updateQuestion(qIdx, {
                        acceptedAnswers: e.target.value.split(',').map((s) => s.trim()),
                      })
                    }
                  />
                ) : (() => {
                  const filledCount = Math.max(2, q.options.filter((o) => o.trim()).length || q.options.length);
                  const maxAllowed = Math.min(q.options.length, Math.max(2, filledCount));
                  const maxSel = Math.max(1, Math.min(q.options.length, Number(q.maxSelections) || 1));
                  const currentCorrectList =
                    maxSel > 1
                      ? (Array.isArray(q.correctIndices) && q.correctIndices.length > 0
                          ? q.correctIndices
                          : [q.correctIndex])
                      : [q.correctIndex];
                  return (
                    <div className="stack-xs" style={{ gap: 8 }}>
                      <div className="row-between" style={{ gap: 8, flexWrap: 'wrap' }}>
                        <label className="row xs strong" style={{ gap: 8, alignItems: 'center' }}>
                          <span>{isArabic ? 'أقصى عدد للاختيار:' : 'Max selections:'}</span>
                          <select
                            className="field"
                            style={{ minHeight: 34, width: 'auto', paddingBlock: 3, fontSize: 12 }}
                            data-testid={`quiz-builder-q-${qIdx}-max-sel`}
                            value={maxSel}
                            onChange={(e) => {
                              const nextMax = Math.max(1, Math.min(q.options.length, Number(e.target.value) || 1));
                              const base = Array.isArray(q.correctIndices) && q.correctIndices.length > 0
                                ? q.correctIndices
                                : [q.correctIndex];
                              const trimmed = base.slice(0, nextMax);
                              updateQuestion(qIdx, {
                                maxSelections: nextMax,
                                correctIndex: trimmed[0] ?? 0,
                                correctIndices: nextMax > 1 ? trimmed : undefined,
                              });
                            }}
                          >
                            {Array.from({ length: maxAllowed }, (_, k) => k + 1).map((n) => (
                              <option key={n} value={n}>
                                {n === 1
                                  ? (isArabic ? '1 (اختيار واحد)' : '1 (Single choice)')
                                  : (isArabic ? `${n} خيارات` : `${n} options`)}
                              </option>
                            ))}
                          </select>
                        </label>
                        {maxSel > 1 ? (
                          <span className="quiz-select-counter">
                            {isArabic
                              ? `الإجابات الصحيحة: ${currentCorrectList.length} / ${maxSel}`
                              : `Correct marked: ${currentCorrectList.length} / ${maxSel}`}
                          </span>
                        ) : null}
                      </div>

                      {q.options.map((opt, oIdx) => {
                        const isCorrect = currentCorrectList.includes(oIdx);
                        return (
                          <div key={oIdx} className="row" style={{ gap: 6, alignItems: 'center' }}>
                            <button
                              type="button"
                              className={isCorrect ? 'btn btn-mint' : 'btn btn-outline'}
                              style={{ minWidth: 44, minHeight: 44, padding: 0 }}
                              aria-pressed={isCorrect}
                              aria-label={isArabic ? `تحديد الخيار ${oIdx + 1} كإجابة صحيحة` : `Mark option ${oIdx + 1} as correct`}
                              onClick={() => {
                                if (maxSel === 1) {
                                  updateQuestion(qIdx, { correctIndex: oIdx, correctIndices: undefined });
                                  return;
                                }
                                let nextList: number[];
                                if (currentCorrectList.includes(oIdx)) {
                                  if (currentCorrectList.length <= 1) return;
                                  nextList = currentCorrectList.filter((i) => i !== oIdx);
                                } else {
                                  if (currentCorrectList.length >= maxSel) return;
                                  nextList = [...currentCorrectList, oIdx].sort((a, b) => a - b);
                                }
                                updateQuestion(qIdx, {
                                  correctIndex: nextList[0] ?? 0,
                                  correctIndices: nextList,
                                });
                              }}
                            >
                              <Check size={15} />
                            </button>
                            <input
                              className="field"
                              dir="auto"
                              maxLength={140}
                              data-testid={`quiz-builder-q-${qIdx}-opt-${oIdx}`}
                              placeholder={isArabic ? `الخيار ${oIdx + 1}${oIdx >= 2 ? ' (اختياري)' : ''}` : `Option ${oIdx + 1}${oIdx >= 2 ? ' (optional)' : ''}`}
                              value={opt}
                              onChange={(e) => {
                                const nextOpts = [...q.options];
                                nextOpts[oIdx] = e.target.value;
                                updateQuestion(qIdx, { options: nextOpts });
                              }}
                            />
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}

                <input
                  className="field"
                  dir="auto"
                  maxLength={200}
                  value={q.tip || ''}
                  onChange={(e) => updateQuestion(qIdx, { tip: e.target.value })}
                  placeholder={isArabic ? 'تلميح أو شرح بعد الإجابة (اختياري)' : 'Optional hint or explanation'}
                />
              </div>
            ))}
          </div>

          {error ? (
            <p className="small" style={{ color: 'var(--secondary)', margin: 0 }} role="alert">{error}</p>
          ) : null}

          <div className="tutor-modal-footer">
            <button type="button" className="btn btn-outline" onClick={onClose} disabled={saving}>
              {copy.cancel}
            </button>
            <button type="submit" className="btn btn-primary" data-testid="quiz-builder-save-btn" disabled={saving}>
              {saving ? '...' : copy.save}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
};
