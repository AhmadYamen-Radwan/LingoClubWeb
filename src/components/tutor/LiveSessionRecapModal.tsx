import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  Copy,
  FileQuestion,
  Gamepad2,
  History,
  Plus,
  Sparkles,
  Theater,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type {
  LiveSessionRecapPayload,
  TutorGamePack,
  TutorHomeworkItem,
  TutorHomeworkKind,
  TutorLanguageMode,
  TutorLesson,
  TutorQuiz,
  TutorRoleplay,
} from '../../types/tutor';
import {
  MAX_AFTER_CLASS_SUMMARY_LEN,
  MAX_HOMEWORK_ITEMS,
  formatRecapSummaryBlock,
  makeHomeworkId,
  sanitizeAfterClassSummary,
  sanitizeHomeworkItems,
} from '../../utils/afterClassHelpers';
import { formatLiveSessionRecapText, formatSessionDuration } from '../../utils/tutorChamber';
import { requestAiSessionRecap, saveSessionAfterClassPlan } from '../../services/tutorChamberService';

function getHomeworkKindLabel(kind: TutorHomeworkKind, isArabic: boolean): string {
  switch (kind) {
    case 'LESSON':
      return isArabic ? 'درس' : 'Lesson';
    case 'QUIZ':
      return isArabic ? 'اختبار' : 'Quiz';
    case 'ROLEPLAY':
      return isArabic ? 'تمثيل أدوار' : 'Roleplay';
    case 'GAME':
      return isArabic ? 'لعبة' : 'Game';
    case 'UNKNOWN_WORDS':
      return isArabic ? 'مفردات صعبة' : 'Unknown Words';
    default:
      return isArabic ? 'تدريب' : 'Practice';
  }
}

function getHomeworkKindIcon(kind: TutorHomeworkKind) {
  switch (kind) {
    case 'LESSON':
      return <BookOpen size={13} />;
    case 'QUIZ':
      return <FileQuestion size={13} />;
    case 'ROLEPLAY':
      return <Theater size={13} />;
    case 'GAME':
      return <Gamepad2 size={13} />;
    default:
      return <ClipboardList size={13} />;
  }
}

export const LiveSessionRecapModal: React.FC<{
  chamberId?: string;
  chamberTitle: string;
  languageMode?: TutorLanguageMode;
  recap: LiveSessionRecapPayload;
  isManager?: boolean;
  isArabic: boolean;
  lessons?: TutorLesson[];
  quizzes?: TutorQuiz[];
  roleplays?: TutorRoleplay[];
  games?: TutorGamePack[];
  onClose: () => void;
  onOpenStudentRecords: () => void;
  onOpenHistory: () => void;
  onOpenOverview?: () => void;
  toast: (msg: string, kind?: 'info' | 'badge' | 'error') => void;
}> = ({
  chamberId,
  chamberTitle,
  languageMode = 'BILINGUAL',
  recap,
  isManager = false,
  isArabic,
  lessons = [],
  quizzes = [],
  roleplays = [],
  games = [],
  onClose,
  onOpenStudentRecords,
  onOpenHistory,
  onOpenOverview,
  toast,
}) => {
  const durationLabel = formatSessionDuration(recap.startedAtMs, recap.endedAtMs, isArabic);
  const canEditHomework = Boolean(isManager && !recap.isStudentView && chamberId);

  const [summaryDraft, setSummaryDraft] = useState(recap.afterClassSummary || '');
  const [hwItems, setHwItems] = useState<TutorHomeworkItem[]>(() => recap.homeworkItems || []);
  const [addKind, setAddKind] = useState<TutorHomeworkKind>('QUIZ');
  const [addRefId, setAddRefId] = useState('');
  const [addTitle, setAddTitle] = useState('');
  const [addDue, setAddDue] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [saveBusy, setSaveBusy] = useState(false);
  const [savedOk, setSavedOk] = useState(false);
  const [aiError, setAiError] = useState('');

  const refOptions = useMemo(() => {
    if (addKind === 'LESSON') return lessons.map((l) => ({ id: l.id, title: l.title }));
    if (addKind === 'QUIZ') return quizzes.map((q) => ({ id: q.id, title: q.title }));
    if (addKind === 'ROLEPLAY') return roleplays.map((r) => ({ id: r.id, title: r.title }));
    if (addKind === 'GAME') return games.map((g) => ({ id: g.id, title: g.title }));
    return [];
  }, [addKind, lessons, quizzes, roleplays, games]);

  const handleCopy = async () => {
    try {
      const base = formatLiveSessionRecapText(chamberTitle, recap, isArabic);
      const extra = [
        summaryDraft.trim() ? `\n${isArabic ? 'ملخص ما بعد الحصة' : 'After-Class Recap'}:\n${summaryDraft.trim()}` : '',
        hwItems.length > 0
          ? `\n${isArabic ? 'الواجبات والخطوات التالية' : 'Next Steps / Homework'}:\n${hwItems
              .map((h) => `- ${h.title}${h.dueDateKey ? ` (${h.dueDateKey})` : ''}${h.instructions ? `: ${h.instructions}` : ''}`)
              .join('\n')}`
          : '',
      ]
        .filter(Boolean)
        .join('\n');
      await navigator.clipboard.writeText(`${base}${extra}`);
      toast(isArabic ? 'تم نسخ ملخص الجلسة!' : 'Session recap copied!', 'badge');
    } catch {
      toast(isArabic ? 'تعذّر النسخ التلقائي.' : 'Could not copy recap.', 'error');
    }
  };

  const handleDraftWithAi = async () => {
    if (aiBusy) return;
    setAiBusy(true);
    setAiError('');
    try {
      const draft = await requestAiSessionRecap({
        sessionTitle: recap.title,
        sharedNotes: recap.sharedNotes,
        languageMode,
        lessons: lessons.map((l) => ({ id: l.id, title: l.title })),
        quizzes: quizzes.map((q) => ({ id: q.id, title: q.title })),
        roleplays: roleplays.map((r) => ({ id: r.id, title: r.title })),
        games: games.map((g) => ({ id: g.id, title: g.title })),
      });
      const mergedSummary = formatRecapSummaryBlock(draft, isArabic);
      if (mergedSummary) setSummaryDraft(mergedSummary);
      if (draft.homeworkItems.length > 0) {
        setHwItems(sanitizeHomeworkItems(draft.homeworkItems));
      }
      setSavedOk(false);
      toast(isArabic ? 'تم تجهيز مسودة الملخص والواجبات!' : 'AI recap & homework draft ready!', 'badge');
    } catch (err) {
      const msg = err instanceof Error ? err.message : (isArabic ? 'تعذّر توليد الملخص الآن.' : 'Could not draft recap right now.');
      setAiError(msg);
    } finally {
      setAiBusy(false);
    }
  };

  const handleAddHomework = () => {
    if (hwItems.length >= MAX_HOMEWORK_ITEMS) return;
    const pickedRef = refOptions.find((o) => o.id === addRefId);
    const title =
      addTitle.trim() ||
      pickedRef?.title ||
      (addKind === 'UNKNOWN_WORDS'
        ? isArabic ? 'مراجعة كلماتك الصعبة من الحصة' : 'Review your unknown words from class'
        : isArabic ? 'واجب منزلي' : 'Practice Task');
    if (!title.trim()) return;
    const nextItem: TutorHomeworkItem = {
      id: makeHomeworkId(),
      kind: addKind,
      title: title.slice(0, 90),
      refId: addKind === 'UNKNOWN_WORDS' || addKind === 'PRACTICE' ? '' : pickedRef?.id || '',
      instructions: '',
      dueDateKey: /^\d{4}-\d{2}-\d{2}$/.test(addDue) ? addDue : '',
    };
    setHwItems((prev) => sanitizeHomeworkItems([...prev, nextItem]));
    setAddRefId('');
    setAddTitle('');
    setAddDue('');
    setSavedOk(false);
  };

  const handlePublishHomework = async () => {
    if (!chamberId || saveBusy) return;
    setSaveBusy(true);
    try {
      await saveSessionAfterClassPlan({
        chamberId,
        sessionId: recap.sessionId,
        afterClassSummary: sanitizeAfterClassSummary(summaryDraft),
        homeworkItems: sanitizeHomeworkItems(hwItems),
      });
      setSavedOk(true);
      toast(
        isArabic ? 'تم نشر الملخص والواجبات للطلاب في نظرة عامة!' : 'Published recap & homework to students!',
        'badge',
      );
    } catch (err) {
      toast(
        err instanceof Error ? err.message : isArabic ? 'تعذّر حفظ الواجبات.' : 'Could not save homework.',
        'error',
      );
    } finally {
      setSaveBusy(false);
    }
  };

  return (
    <div
      className="modal-root"
      role="dialog"
      aria-modal="true"
      aria-labelledby="session-recap-modal-title"
      data-testid="live-session-recap-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="modal-card tutor-modal-card stack-md"
        dir={isArabic ? 'rtl' : 'ltr'}
        style={{ maxWidth: canEditHomework ? 580 : 500, maxHeight: '90vh', overflowY: 'auto' }}
      >
        <div className="row-between" style={{ gap: 8 }}>
          <div className="row" style={{ gap: 8, alignItems: 'center' }}>
            <CheckCircle2 size={20} style={{ color: 'var(--tertiary)' }} />
            <h2 id="session-recap-modal-title" className="card-title" style={{ margin: 0 }}>
              {recap.isStudentView
                ? isArabic ? 'انتهت الحصة — خطواتك التالية' : 'Class Finished — Next Steps'
                : isArabic ? 'ملخص الجلسة والواجبات' : 'Live Session Recap & Homework'}
            </h2>
          </div>
          <button
            type="button"
            className="btn-icon"
            aria-label={isArabic ? 'إغلاق' : 'Close'}
            onClick={onClose}
          >
            <X size={16} />
          </button>
        </div>

        <div className="stack-xs" style={{ gap: 4 }}>
          <strong dir="auto">{recap.title}</strong>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <span className="xs surface-soft row" style={{ gap: 4, padding: '3px 9px', borderRadius: 999 }}>
              <Clock size={12} />
              <span>{durationLabel}</span>
            </span>
            <span className="xs surface-soft row" style={{ gap: 4, padding: '3px 9px', borderRadius: 999 }}>
              <Users size={12} />
              <span>
                {recap.attendeeNames.length} {isArabic ? 'حضور' : 'attendees'}
              </span>
            </span>
            {recap.boardStrokeCount > 0 ? (
              <span className="xs surface-soft" style={{ padding: '3px 9px', borderRadius: 999 }}>
                {recap.boardStrokeCount} {isArabic ? 'رسمة سبورة' : 'board strokes'}
              </span>
            ) : null}
          </div>
        </div>

        {recap.updatedStudentCount > 0 ? (
          <div
            className="surface-soft row"
            style={{ gap: 8, padding: '10px 12px', borderRadius: 12, alignItems: 'center' }}
          >
            <ClipboardList size={16} style={{ color: 'var(--primary)', flexShrink: 0 }} />
            <span className="xs strong">
              {isArabic
                ? `تم تحديث عدّاد الحضور تلقائياً لـ ${recap.updatedStudentCount} طالب في سجلات الطلاب.`
                : `Auto-incremented attendance for ${recap.updatedStudentCount} ${recap.updatedStudentCount === 1 ? 'student' : 'students'} in Student Records.`}
            </span>
          </div>
        ) : null}

        {recap.sharedNotes.trim() ? (
          <div className="stack-xs" style={{ gap: 4 }}>
            <span className="xs muted strong">{isArabic ? 'الملاحظات المشتركة' : 'Shared Notes'}</span>
            <p
              dir="auto"
              className="xs surface-soft"
              style={{
                margin: 0,
                padding: '10px 12px',
                borderRadius: 12,
                whiteSpace: 'pre-wrap',
                maxHeight: 120,
                overflowY: 'auto',
                lineHeight: 1.55,
              }}
            >
              {recap.sharedNotes.trim()}
            </p>
          </div>
        ) : null}

        {canEditHomework ? (
          <div className="surface-soft stack-sm" style={{ padding: 12, borderRadius: 14 }} data-testid="recap-homework-editor">
            <div className="row-between" style={{ gap: 8, flexWrap: 'wrap' }}>
              <strong className="small">
                {isArabic ? 'ملخص ما بعد الحصة والواجبات للطلاب' : 'After-Class Summary & Homework'}
              </strong>
              <button
                type="button"
                className="btn btn-outline"
                style={{ minHeight: 34, padding: '2px 10px', fontSize: 12 }}
                disabled={aiBusy}
                data-testid="recap-draft-ai-btn"
                onClick={() => void handleDraftWithAi()}
              >
                <Sparkles size={13} />
                <span>
                  {aiBusy
                    ? isArabic ? 'جارٍ التجهيز...' : 'Drafting...'
                    : isArabic ? 'مسودة بالذكاء الاصطناعي' : 'Draft with AI'}
                </span>
              </button>
            </div>

            {aiError ? (
              <p className="xs" style={{ margin: 0, color: 'var(--secondary)' }} role="alert">
                {aiError}
              </p>
            ) : null}

            <textarea
              className="field"
              dir="auto"
              rows={3}
              maxLength={MAX_AFTER_CLASS_SUMMARY_LEN}
              value={summaryDraft}
              onChange={(e) => {
                setSummaryDraft(e.target.value);
                setSavedOk(false);
              }}
              placeholder={
                isArabic
                  ? 'اكتب ملخصاً قصيراً لما تدربتم عليه اليوم (يظهر مباشرة للطلاب)...'
                  : 'Short recap of what the class practiced today (shown to students)...'
              }
              style={{ fontSize: 13, lineHeight: 1.5, resize: 'vertical' }}
            />

            {hwItems.length > 0 ? (
              <div className="stack-xs" style={{ gap: 6 }}>
                {hwItems.map((item) => (
                  <div
                    key={item.id}
                    className="row-between"
                    style={{
                      gap: 8,
                      padding: '8px 10px',
                      borderRadius: 10,
                      border: '1px solid var(--outline-soft)',
                      background: 'var(--surface)',
                    }}
                  >
                    <div className="stack-xs" style={{ gap: 2, minWidth: 0, flex: '1 1 auto' }}>
                      <div className="row" style={{ gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                        <span className="xs strong" style={{ color: 'var(--primary)' }}>
                          {getHomeworkKindIcon(item.kind)} {getHomeworkKindLabel(item.kind, isArabic)}
                        </span>
                        {item.dueDateKey ? (
                          <span className="xs muted mono" dir="ltr">· {item.dueDateKey}</span>
                        ) : null}
                      </div>
                      <strong className="xs" dir="auto">{item.title}</strong>
                      {item.instructions ? (
                        <span className="xs muted" dir="auto">{item.instructions}</span>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      className="btn-icon"
                      aria-label={isArabic ? 'حذف الواجب' : 'Remove task'}
                      style={{ color: 'var(--secondary)', width: 32, height: 32, minHeight: 32 }}
                      onClick={() => {
                        setHwItems((prev) => prev.filter((x) => x.id !== item.id));
                        setSavedOk(false);
                      }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            ) : null}

            {hwItems.length < MAX_HOMEWORK_ITEMS ? (
              <div className="stack-xs" style={{ gap: 6 }}>
                <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                  <select
                    className="field"
                    value={addKind}
                    onChange={(e) => {
                      setAddKind(e.target.value as TutorHomeworkKind);
                      setAddRefId('');
                    }}
                    aria-label={isArabic ? 'نوع الواجب' : 'Homework type'}
                    style={{ minHeight: 36, fontSize: 12, flex: '0 1 135px' }}
                  >
                    <option value="QUIZ">{getHomeworkKindLabel('QUIZ', isArabic)}</option>
                    <option value="LESSON">{getHomeworkKindLabel('LESSON', isArabic)}</option>
                    <option value="ROLEPLAY">{getHomeworkKindLabel('ROLEPLAY', isArabic)}</option>
                    <option value="GAME">{getHomeworkKindLabel('GAME', isArabic)}</option>
                    <option value="UNKNOWN_WORDS">{getHomeworkKindLabel('UNKNOWN_WORDS', isArabic)}</option>
                    <option value="PRACTICE">{getHomeworkKindLabel('PRACTICE', isArabic)}</option>
                  </select>
                  {refOptions.length > 0 ? (
                    <select
                      className="field"
                      value={addRefId}
                      onChange={(e) => setAddRefId(e.target.value)}
                      aria-label={isArabic ? 'اختر المحتوى' : 'Pick classroom item'}
                      style={{ minHeight: 36, fontSize: 12, flex: '1 1 160px' }}
                    >
                      <option value="">{isArabic ? '— اختر من القاعة —' : '— Link chamber item —'}</option>
                      {refOptions.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.title}
                        </option>
                      ))}
                    </select>
                  ) : null}
                </div>
                <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                  <input
                    type="text"
                    className="field"
                    dir="auto"
                    value={addTitle}
                    onChange={(e) => setAddTitle(e.target.value)}
                    placeholder={isArabic ? 'عنوان الواجب (اختياري عند اختيار عنصر)' : 'Task title (optional if linked)'}
                    style={{ minHeight: 36, fontSize: 12, flex: '1 1 170px' }}
                  />
                  <input
                    type="date"
                    className="field"
                    value={addDue}
                    onChange={(e) => setAddDue(e.target.value)}
                    aria-label={isArabic ? 'تاريخ التسليم' : 'Due date'}
                    style={{ minHeight: 36, fontSize: 12, flex: '0 1 135px' }}
                  />
                  <button
                    type="button"
                    className="btn btn-outline"
                    style={{ minHeight: 36, padding: '2px 10px', fontSize: 12 }}
                    onClick={handleAddHomework}
                  >
                    <Plus size={14} />
                    <span>{isArabic ? 'إضافة' : 'Add'}</span>
                  </button>
                </div>
              </div>
            ) : null}

            <div className="row-between" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <span className="xs muted">
                {savedOk
                  ? isArabic ? 'تم النشر في بطاقة «خطواتك التالية» للطلاب.' : 'Published to students’ Next Steps card.'
                  : `${hwItems.length}/${MAX_HOMEWORK_ITEMS} ${isArabic ? 'واجبات' : 'tasks'}`}
              </span>
              <button
                type="button"
                className="btn btn-primary"
                style={{ minHeight: 38 }}
                disabled={saveBusy}
                data-testid="recap-publish-homework-btn"
                onClick={() => void handlePublishHomework()}
              >
                {savedOk ? <Check size={14} /> : <ClipboardList size={14} />}
                <span>
                  {saveBusy
                    ? '...'
                    : savedOk
                    ? isArabic ? 'تم النشر' : 'Published'
                    : isArabic ? 'نشر للطلاب' : 'Publish to Students'}
                </span>
              </button>
            </div>
          </div>
        ) : recap.isStudentView ? (
          <div className="surface-soft stack-xs" style={{ padding: 12, borderRadius: 12 }}>
            <strong className="xs" style={{ color: 'var(--primary)' }}>
              {isArabic ? 'أين أجد الواجبات والخطوات التالية؟' : 'Where are my next steps?'}
            </strong>
            <p className="xs muted" style={{ margin: 0, lineHeight: 1.55 }}>
              {isArabic
                ? 'ستظهر بطاقة «خطواتك التالية» مباشرة في نظرة عامة على القاعة فور نشر المعلم للملخص والواجبات.'
                : 'Your Next Steps card appears at the top of the classroom Overview as soon as your tutor publishes the recap & homework.'}
            </p>
          </div>
        ) : null}

        <div className="tutor-modal-footer">
          <button type="button" className="btn btn-outline" onClick={() => void handleCopy()}>
            <Copy size={14} />
            <span>{isArabic ? 'نسخ الملخص' : 'Copy Recap'}</span>
          </button>
          {recap.isStudentView ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                onOpenOverview?.();
                onClose();
              }}
            >
              <CheckCircle2 size={14} />
              <span>{isArabic ? 'عرض خطواتي التالية' : 'See My Next Steps'}</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => {
                  onOpenStudentRecords();
                  onClose();
                }}
              >
                <ClipboardList size={14} />
                <span>{isArabic ? 'سجلات الطلاب' : 'Student Records'}</span>
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  onOpenHistory();
                  onClose();
                }}
              >
                <History size={14} />
                <span>{isArabic ? 'السجل' : 'History'}</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
