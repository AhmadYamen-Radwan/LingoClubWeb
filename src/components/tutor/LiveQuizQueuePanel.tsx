import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  ListOrdered,
  Lock,
  Play,
  SkipForward,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type {
  ClassroomPresenceUser,
  ClassroomQuizState,
  TutorQuiz,
} from '../../types/tutor';
import {
  getQuestionCorrectIndices,
  getQuestionMaxSelections,
  toggleMultiSelectOption,
} from '../../utils/classroomPlaylist';
import { getTutorCopy } from './tutorCopy';

export const LiveQuizQueuePanel: React.FC<{
  state: ClassroomQuizState;
  quiz: TutorQuiz | null;
  presence: ClassroomPresenceUser[];
  currentUid: string;
  isManager: boolean;
  isArabic: boolean;
  sendWs: (payload: Record<string, unknown>) => void;
}> = ({ state, quiz, presence, currentUid, isManager, isArabic, sendWs }) => {
  const copy = getTutorCopy(isArabic);
  const [pickUid, setPickUid] = useState('');
  const [localDraft, setLocalDraft] = useState<number[]>([]);

  const isArQuiz = state.language === 'AR' || isArabic;
  const currentQuestion = quiz?.questions?.[state.questionIndex] || null;
  const nextQuestion = quiz?.questions?.[state.questionIndex + 1] || null;
  const activePlayer = state.queue.find((q) => q.uid === state.activeTurnUid) || null;
  const amInQueue = state.queue.some((q) => q.uid === currentUid);
  const isMyTurn = state.activeTurnUid === currentUid && currentUid !== '';
  const totalQ = Math.max(1, state.totalQuestions);
  const progressPct = Math.min(100, Math.round(((state.questionIndex + 1) / totalQ) * 100));

  const maxSel = currentQuestion
    ? getQuestionMaxSelections(currentQuestion)
    : Math.max(1, Number(state.currentMaxSelections) || 1);
  const correctIndices = currentQuestion ? getQuestionCorrectIndices(currentQuestion) : [];
  const allResponses = useMemo(() => state.responses || {}, [state.responses]);
  const myServerResponse = currentUid ? allResponses[currentUid] : undefined;
  const responseList = useMemo(
    () =>
      Object.entries(allResponses)
        .map(([uid, resp]) => ({ uid, ...resp }))
        .sort((a, b) => a.submittedAtMs - b.submittedAtMs),
    [allResponses],
  );
  const canSeeOthers = isManager || Boolean(state.shareStudentAnswers);
  const lastQuestionIdxRef = React.useRef<number>(state.questionIndex);
  const serverSelectedKey = (myServerResponse?.selectedIndices || []).join(',');

  useEffect(() => {
    if (lastQuestionIdxRef.current !== state.questionIndex) {
      lastQuestionIdxRef.current = state.questionIndex;
      setLocalDraft(myServerResponse?.selectedIndices || []);
      return;
    }
    // Only sync from server when there is a real saved response and the local draft is empty
    // so rapid multi-select clicks before the WS echo arrives are never clobbered.
    setLocalDraft((prev) =>
      prev.length === 0 && myServerResponse?.selectedIndices?.length
        ? myServerResponse.selectedIndices
        : prev,
    );
  }, [state.questionIndex, serverSelectedKey, myServerResponse?.selectedIndices]);

  const voteCounts = useMemo(() => {
    const counts = new Map<number, number>();
    if (!canSeeOthers) return counts;
    for (const resp of responseList) {
      for (const idx of resp.selectedIndices || []) {
        counts.set(idx, (counts.get(idx) || 0) + 1);
      }
    }
    return counts;
  }, [canSeeOthers, responseList]);

  const unqueued = useMemo(() => {
    const inQ = new Set(state.queue.map((q) => q.uid));
    return presence.filter((p) => !inQ.has(p.uid));
  }, [presence, state.queue]);

  const atCap = maxSel > 1 && localDraft.length >= maxSel;

  const handleOptionToggle = (idx: number) => {
    if (isManager || state.revealed) return;
    const { next } = toggleMultiSelectOption(localDraft, idx, maxSel);
    setLocalDraft(next);
    sendWs({ type: 'quiz:turn:submit', selectedIndices: next });
  };

  return (
    <section
      className="card stack-sm rp-stage-panel tutor-live-panel tutor-live-panel--accent"
      dir={isArQuiz ? 'rtl' : 'ltr'}
      data-testid="live-quiz-queue-panel"
    >
      {/* Header */}
      <div className="tutor-live-panel-head">
        <div className="tutor-live-panel-identity">
          <ListOrdered size={18} style={{ color: 'var(--accent)', flexShrink: 0 }} />
          <div className="stack-xs" style={{ gap: 1, minWidth: 0 }}>
            <strong className="small" dir="auto">{state.title}</strong>
            <span className="xs muted">
              {isArQuiz ? 'سؤال ' : 'Q '}
              <bdi dir="ltr" className="mono tabular-nums">
                {state.questionIndex + 1} / {state.totalQuestions}
              </bdi>
              {activePlayer ? (
                <>
                  {' · '}
                  <span dir="auto">{activePlayer.displayName}</span>
                </>
              ) : null}
            </span>
          </div>
        </div>

        <div className="tutor-live-panel-actions">
          {!isManager ? (
            amInQueue ? (
              <button
                type="button"
                className="btn btn-outline"
                style={{ minHeight: 38 }}
                onClick={() => sendWs({ type: 'quiz:turn:queue', action: 'LEAVE' })}
              >
                {copy.leaveQueue}
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary"
                style={{ minHeight: 38 }}
                data-testid="quiz-join-queue-btn"
                onClick={() => sendWs({ type: 'quiz:turn:queue', action: 'JOIN' })}
              >
                {copy.joinQueue}
              </button>
            )
          ) : (
            <>
              <button
                type="button"
                className="btn btn-primary"
                style={{ minHeight: 38 }}
                data-testid="quiz-next-turn-btn"
                onClick={() =>
                  sendWs({
                    type: 'quiz:turn:next',
                    advanceQuestion: false,
                    currentMaxSelections: maxSel,
                  })
                }
              >
                <Play size={14} />
                <span>{copy.nextTurn}</span>
              </button>
              <button
                type="button"
                className="btn btn-outline"
                style={{ minHeight: 38 }}
                onClick={() =>
                  sendWs({
                    type: 'quiz:turn:next',
                    advanceQuestion: true,
                    currentMaxSelections: nextQuestion ? getQuestionMaxSelections(nextQuestion) : 1,
                  })
                }
              >
                <SkipForward size={14} />
                <span>{copy.nextQuestion}</span>
              </button>
              <button
                type="button"
                className="btn btn-outline"
                style={{ minHeight: 38 }}
                onClick={() => sendWs({ type: 'quiz:turn:reveal', revealed: !state.revealed })}
              >
                {state.revealed ? <EyeOff size={14} /> : <Eye size={14} />}
                <span>{state.revealed ? copy.hideAnswer : copy.revealAnswer}</span>
              </button>
              <button
                type="button"
                className={state.shareStudentAnswers ? 'btn btn-soft' : 'btn btn-outline'}
                style={{ minHeight: 38 }}
                aria-pressed={Boolean(state.shareStudentAnswers)}
                data-testid="live-quiz-share-answers-btn"
                onClick={() =>
                  sendWs({
                    type: 'quiz:turn:shareAnswers',
                    shared: !state.shareStudentAnswers,
                  })
                }
              >
                <Users size={14} />
                <span>
                  {state.shareStudentAnswers
                    ? (isArabic ? 'إخفاء إجابات الطلاب' : 'Hide Student Answers')
                    : (isArabic ? 'مشاركة إجابات الطلاب' : 'Share Student Answers')}
                </span>
              </button>
              <button
                type="button"
                className="btn-icon"
                style={{ minWidth: 38, minHeight: 38 }}
                aria-label={copy.endTurnQuiz}
                title={copy.endTurnQuiz}
                onClick={() => sendWs({ type: 'quiz:turn:end' })}
              >
                <X size={16} />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Round progress bar */}
      <div
        className="tutor-progress-track"
        role="progressbar"
        aria-valuenow={progressPct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={copy.roundProgress}
      >
        <div className="tutor-progress-fill is-accent" style={{ width: `${progressPct}%` }} />
      </div>

      {/* Turn banner */}
      {activePlayer ? (
        <div
          className={`surface-soft row-between ${isMyTurn ? 'rp-turn-banner-active' : ''}`}
          style={{
            padding: '10px 12px',
            borderRadius: 12,
            border: isMyTurn ? '1.5px solid var(--accent)' : '1px solid var(--outline)',
            background: isMyTurn ? 'var(--accent-soft)' : undefined,
          }}
        >
          <span className="small strong" dir="auto">
            {isMyTurn
              ? copy.yourTurnNow
              : isArabic
              ? `الدور الآن على: ${activePlayer.displayName}`
              : `Current turn: ${activePlayer.displayName}`}
          </span>
        </div>
      ) : null}

      {/* Question options with multi-select cap enforcement */}
      {currentQuestion ? (
        <div
          key={`quiz-q-${state.questionIndex}`}
          className="surface-soft stack-xs rp-line-card"
          style={{ padding: '12px 14px', borderRadius: 12, gap: 8 }}
        >
          <div className="row-between" style={{ gap: 8, flexWrap: 'wrap' }}>
            <strong className="small" style={{ lineHeight: 1.6, fontSize: '0.96rem' }} dir="auto">
              {currentQuestion.prompt}
            </strong>
            {maxSel > 1 ? (
              <span
                className={`quiz-select-counter${atCap ? ' is-full' : ''}`}
                data-testid="live-quiz-select-counter"
              >
                {isArabic
                  ? `اخترت ${localDraft.length} / ${maxSel}`
                  : `Selected ${localDraft.length} / ${maxSel}`}
              </span>
            ) : null}
          </div>

          {Array.isArray(currentQuestion.options) && currentQuestion.options.length > 0 ? (
            <div className="grid-2" style={{ gap: 6 }}>
              {currentQuestion.options.map((opt, idx) => {
                const isCorrect = state.revealed && correctIndices.includes(idx);
                const isSelected = localDraft.includes(idx);
                const isDisabled = maxSel > 1 && !isSelected && atCap;
                const count = voteCounts.get(idx) || 0;
                return (
                  <button
                    key={`${idx}-${state.revealed ? 'r' : 'h'}`}
                    type="button"
                    disabled={isDisabled}
                    aria-pressed={isSelected}
                    data-testid={`live-quiz-opt-${idx}`}
                    className={`live-quiz-option-btn${isSelected ? ' is-selected' : ''}${isCorrect ? ' is-correct' : ''}`}
                    onClick={() => handleOptionToggle(idx)}
                  >
                    <input
                      type={maxSel > 1 ? 'checkbox' : 'radio'}
                      checked={isSelected}
                      readOnly
                      tabIndex={-1}
                      aria-hidden="true"
                    />
                    <span dir="auto" style={{ flex: 1 }}>{opt}</span>
                    {canSeeOthers && count > 0 ? (
                      <span className="badge-pill mono tabular-nums" style={{ background: 'var(--primary-soft)', color: 'var(--primary)' }}>
                        {count}
                      </span>
                    ) : null}
                    {isCorrect ? (
                      <CheckCircle2 size={15} style={{ color: 'var(--tertiary)', flexShrink: 0 }} aria-hidden="true" />
                    ) : null}
                  </button>
                );
              })}
            </div>
          ) : null}

          {state.revealed && currentQuestion.tip ? (
            <span className="xs muted" dir="auto">💡 {currentQuestion.tip}</span>
          ) : null}

          {/* Peer answer visibility gate */}
          {canSeeOthers ? (
            <div
              className="stack-xs"
              style={{ marginTop: 4, paddingTop: 8, borderTop: '1px solid var(--outline-soft)', gap: 6 }}
              data-testid="live-quiz-responses-panel"
            >
              <span className="xs strong muted">
                {isArabic
                  ? `إجابات المشاركين (${responseList.length})`
                  : `Student responses (${responseList.length})`}
                {isManager && !state.shareStudentAnswers
                  ? (isArabic ? ' · مرئي للمعلم فقط' : ' · Private to tutors')
                  : (isArabic ? ' · مشارك مع الجميع' : ' · Shared with class')}
              </span>
              {responseList.length === 0 ? (
                <span className="xs muted">
                  {isArabic ? 'لم يرسل أحد إجابته بعد.' : 'No responses yet for this question.'}
                </span>
              ) : (
                <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                  {responseList.map((resp) => {
                    const chosenLabels = (resp.selectedIndices || [])
                      .map((i) => currentQuestion.options?.[i] || `#${i + 1}`)
                      .join(', ');
                    return (
                      <span
                        key={resp.uid}
                        className="tutor-live-queue-chip"
                        style={{ maxWidth: '100%' }}
                      >
                        <strong dir="auto">{resp.displayName}:</strong>{' '}
                        <span dir="auto">{chosenLabels || '—'}</span>
                      </span>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <div
              className="row xs muted"
              style={{ gap: 6, marginTop: 4, paddingTop: 8, borderTop: '1px solid var(--outline-soft)' }}
              data-testid="live-quiz-answers-private-note"
            >
              <Lock size={12} aria-hidden="true" />
              <span>
                {isArabic
                  ? 'إجابات زملائك مخفية حتى يسمح المعلم بمشاركتها.'
                  : 'Other students’ answers stay hidden until the tutor shares them.'}
              </span>
            </div>
          )}
        </div>
      ) : null}

      {/* Queue strip */}
      <div className="stack-xs" style={{ gap: 6 }}>
        <div className="row-between" style={{ gap: 8, flexWrap: 'wrap' }}>
          <span className="xs strong muted">
            {copy.turnQueue} (<bdi dir="ltr" className="mono tabular-nums">{state.queue.length}</bdi>)
          </span>
          {isManager && unqueued.length > 0 ? (
            <div className="tutor-live-panel-add-row" style={{ flex: '1 1 200px', justifyContent: 'flex-end' }}>
              <select
                className="field"
                value={pickUid}
                onChange={(e) => setPickUid(e.target.value)}
              >
                <option value="">{isArabic ? 'أضف طالباً...' : 'Add student...'}</option>
                {unqueued.map((u) => (
                  <option key={u.uid} value={u.uid}>{u.displayName}</option>
                ))}
              </select>
              <button
                type="button"
                className="btn btn-outline"
                style={{ minHeight: 34, minWidth: 36, padding: '2px 8px', fontSize: 12 }}
                aria-label={isArabic ? 'إضافة للقائمة' : 'Add to queue'}
                disabled={!pickUid}
                onClick={() => {
                  const u = unqueued.find((p) => p.uid === pickUid);
                  if (!u) return;
                  sendWs({ type: 'quiz:turn:queue', action: 'JOIN', uid: u.uid, displayName: u.displayName });
                  setPickUid('');
                }}
              >
                <UserPlus size={14} />
              </button>
            </div>
          ) : null}
        </div>

        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          {state.queue.map((entry, idx) => {
            const active = entry.uid === state.activeTurnUid;
            return (
              <span
                key={entry.uid}
                className={`tutor-live-queue-chip${active ? ' is-active' : ''}${isManager ? ' has-remove' : ''}`}
              >
                <bdi dir="ltr" className="mono tabular-nums">#{idx + 1}</bdi>
                <span dir="auto" style={{ overflowWrap: 'anywhere' }}>{entry.displayName}</span>
                {isManager ? (
                  <button
                    type="button"
                    aria-label={copy.remove}
                    style={{
                      background: 'none',
                      border: 'none',
                      padding: 4,
                      cursor: 'pointer',
                      color: 'var(--muted)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      minWidth: 28,
                      minHeight: 28,
                      borderRadius: 999,
                      flexShrink: 0,
                    }}
                    onClick={() => sendWs({ type: 'quiz:turn:queue', action: 'REMOVE', uid: entry.uid })}
                  >
                    <Trash2 size={13} />
                  </button>
                ) : null}
              </span>
            );
          })}
          {state.queue.length === 0 ? (
            <span className="xs muted">
              {isArabic ? 'القائمة فارغة — اضغط انضم للدور.' : 'Queue is empty — students can tap Join Queue.'}
            </span>
          ) : null}
        </div>
      </div>
    </section>
  );
};
