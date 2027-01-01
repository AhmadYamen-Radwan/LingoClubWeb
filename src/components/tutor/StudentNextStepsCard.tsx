import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Circle,
  ClipboardList,
  FileQuestion,
  Gamepad2,
  Sparkles,
  Theater,
} from 'lucide-react';
import type { TutorHomeworkItem, TutorLiveSession, TutorQuizSubmission } from '../../types/tutor';
import {
  buildSubmittedQuizIdSet,
  isHomeworkItemComplete,
  loadLocalHomeworkDoneIds,
  saveLocalHomeworkDoneIds,
} from '../../utils/afterClassHelpers';

export const StudentNextStepsCard: React.FC<{
  chamberId: string;
  currentUid: string;
  session: TutorLiveSession;
  completedLessonIds: string[];
  submissions: TutorQuizSubmission[];
  isManager: boolean;
  isArabic: boolean;
  onNavigateTab: (tab: 'LESSONS' | 'QUIZZES' | 'ROLEPLAYS' | 'GAMES') => void;
  onOpenUnknownWords?: () => void;
  onEditHomework?: (session: TutorLiveSession) => void;
}> = ({
  chamberId,
  currentUid,
  session,
  completedLessonIds,
  submissions,
  isManager,
  isArabic,
  onNavigateTab,
  onOpenUnknownWords,
  onEditHomework,
}) => {
  const [manualDoneIds, setManualDoneIds] = useState<string[]>(() =>
    loadLocalHomeworkDoneIds(chamberId, currentUid),
  );

  useEffect(() => {
    setManualDoneIds(loadLocalHomeworkDoneIds(chamberId, currentUid));
  }, [chamberId, currentUid]);

  const homeworkItems = useMemo(() => session.homeworkItems || [], [session.homeworkItems]);
  const summary = (session.afterClassSummary || '').trim();

  const completionCtx = useMemo(
    () => ({
      completedLessonIds: new Set(completedLessonIds),
      submittedQuizIds: buildSubmittedQuizIdSet(submissions, currentUid),
      manualDoneIds: new Set(manualDoneIds),
    }),
    [completedLessonIds, submissions, currentUid, manualDoneIds],
  );

  if (!summary && homeworkItems.length === 0) return null;

  const doneCount = homeworkItems.filter((item) => isHomeworkItemComplete(item, completionCtx)).length;
  const pct = homeworkItems.length > 0 ? Math.round((doneCount / homeworkItems.length) * 100) : 0;
  const GoIcon = isArabic ? ArrowLeft : ArrowRight;

  const toggleManualDone = (id: string) => {
    setManualDoneIds((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      saveLocalHomeworkDoneIds(chamberId, currentUid, next);
      return next;
    });
  };

  const handleOpenItem = (item: TutorHomeworkItem) => {
    if (item.kind === 'LESSON') onNavigateTab('LESSONS');
    else if (item.kind === 'QUIZ') onNavigateTab('QUIZZES');
    else if (item.kind === 'ROLEPLAY') onNavigateTab('ROLEPLAYS');
    else if (item.kind === 'GAME') onNavigateTab('GAMES');
    else if (item.kind === 'UNKNOWN_WORDS') onOpenUnknownWords?.();
  };

  const renderIcon = (kind: TutorHomeworkItem['kind']) => {
    if (kind === 'LESSON') return <BookOpen size={14} />;
    if (kind === 'QUIZ') return <FileQuestion size={14} />;
    if (kind === 'ROLEPLAY') return <Theater size={14} />;
    if (kind === 'GAME') return <Gamepad2 size={14} />;
    if (kind === 'UNKNOWN_WORDS') return <Sparkles size={14} />;
    return <ClipboardList size={14} />;
  };

  return (
    <div
      className="card stack-sm"
      data-testid="student-next-steps-card"
      style={{ borderColor: 'var(--primary)' }}
    >
      <div className="row-between" style={{ gap: 8, flexWrap: 'wrap' }}>
        <div className="row" style={{ gap: 8, alignItems: 'center', minWidth: 0 }}>
          <Sparkles size={17} style={{ color: 'var(--primary)', flexShrink: 0 }} />
          <div className="stack-xs" style={{ gap: 1, minWidth: 0 }}>
            <strong className="small">
              {isManager
                ? isArabic ? 'الواجبات المنشورة بعد آخر حصة' : 'Published After-Class Plan'
                : isArabic ? 'خطواتك التالية بعد الحصة' : 'Your Next Steps After Class'}
            </strong>
            <span className="xs muted" dir="auto">{session.title}</span>
          </div>
        </div>
        <div className="row" style={{ gap: 8, alignItems: 'center' }}>
          {homeworkItems.length > 0 && !isManager ? (
            <span className="xs strong mono tabular-nums" style={{ color: 'var(--primary)' }}>
              {doneCount}/{homeworkItems.length} ({pct}%)
            </span>
          ) : null}
          {isManager && onEditHomework ? (
            <button
              type="button"
              className="btn btn-outline"
              style={{ minHeight: 34, padding: '2px 10px', fontSize: 12 }}
              onClick={() => onEditHomework(session)}
            >
              <span>{isArabic ? 'تعديل الواجبات' : 'Edit Plan'}</span>
            </button>
          ) : null}
        </div>
      </div>

      {summary ? (
        <p
          dir="auto"
          className="small surface-soft"
          style={{
            margin: 0,
            padding: '10px 12px',
            borderRadius: 12,
            whiteSpace: 'pre-wrap',
            lineHeight: 1.55,
          }}
        >
          {summary}
        </p>
      ) : null}

      {homeworkItems.length > 0 ? (
        <>
          {!isManager ? (
            <div className="tutor-progress-track">
              <div className="tutor-progress-fill" style={{ width: `${pct}%` }} />
            </div>
          ) : null}
          <div className="stack-xs" style={{ gap: 6 }}>
            {homeworkItems.map((item) => {
              const done = !isManager && isHomeworkItemComplete(item, completionCtx);
              const canJump =
                item.kind === 'LESSON' ||
                item.kind === 'QUIZ' ||
                item.kind === 'ROLEPLAY' ||
                item.kind === 'GAME' ||
                (item.kind === 'UNKNOWN_WORDS' && Boolean(onOpenUnknownWords));
              return (
                <div
                  key={item.id}
                  className="row-between"
                  style={{
                    gap: 10,
                    padding: '9px 12px',
                    borderRadius: 12,
                    border: '1px solid var(--outline-soft)',
                    background: done ? 'var(--primary-soft)' : 'var(--surface-2)',
                    flexWrap: 'wrap',
                  }}
                >
                  <div className="row" style={{ gap: 8, alignItems: 'flex-start', minWidth: 0, flex: '1 1 200px' }}>
                    {!isManager ? (
                      <button
                        type="button"
                        aria-label={done ? (isArabic ? 'إلغاء الإكمال' : 'Mark incomplete') : (isArabic ? 'تحديد كمكتمل' : 'Mark done')}
                        style={{
                          background: 'none',
                          border: 'none',
                          padding: 2,
                          cursor: 'pointer',
                          color: done ? 'var(--primary)' : 'var(--muted)',
                          flexShrink: 0,
                        }}
                        onClick={() => toggleManualDone(item.id)}
                      >
                        {done ? <CheckCircle2 size={18} /> : <Circle size={18} />}
                      </button>
                    ) : (
                      <span style={{ color: 'var(--primary)', paddingTop: 2, flexShrink: 0 }}>
                        {renderIcon(item.kind)}
                      </span>
                    )}
                    <div className="stack-xs" style={{ gap: 2, minWidth: 0 }}>
                      <strong
                        className="small"
                        dir="auto"
                        style={{ textDecoration: done ? 'line-through' : 'none', opacity: done ? 0.8 : 1 }}
                      >
                        {item.title}
                      </strong>
                      {item.instructions ? (
                        <span className="xs muted" dir="auto">{item.instructions}</span>
                      ) : null}
                      {item.dueDateKey ? (
                        <span className="xs muted mono" dir="ltr">
                          {isArabic ? 'الموعد:' : 'Due:'} {item.dueDateKey}
                        </span>
                      ) : null}
                    </div>
                  </div>
                  {canJump ? (
                    <button
                      type="button"
                      className={done ? 'btn btn-outline' : 'btn btn-primary'}
                      style={{ minHeight: 34, padding: '2px 10px', fontSize: 12, flexShrink: 0 }}
                      onClick={() => handleOpenItem(item)}
                    >
                      {renderIcon(item.kind)}
                      <span>{done ? (isArabic ? 'مراجعة' : 'Review') : (isArabic ? 'ابدأ' : 'Start')}</span>
                      <GoIcon size={13} />
                    </button>
                  ) : null}
                </div>
              );
            })}
          </div>
        </>
      ) : null}
    </div>
  );
};
