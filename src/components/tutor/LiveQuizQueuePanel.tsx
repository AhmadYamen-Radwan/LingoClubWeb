import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  ListOrdered,
  Play,
  SkipForward,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import type {
  ClassroomPresenceUser,
  ClassroomQuizState,
  TutorQuiz,
} from '../../types/tutor';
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

  const isArQuiz = state.language === 'AR' || isArabic;
  const currentQuestion = quiz?.questions?.[state.questionIndex] || null;
  const activePlayer = state.queue.find((q) => q.uid === state.activeTurnUid) || null;
  const amInQueue = state.queue.some((q) => q.uid === currentUid);
  const isMyTurn = state.activeTurnUid === currentUid && currentUid !== '';
  const totalQ = Math.max(1, state.totalQuestions);
  const progressPct = Math.min(100, Math.round(((state.questionIndex + 1) / totalQ) * 100));

  const unqueued = useMemo(() => {
    const inQ = new Set(state.queue.map((q) => q.uid));
    return presence.filter((p) => !inQ.has(p.uid));
  }, [presence, state.queue]);

  return (
    <section
      className="card stack-sm rp-stage-panel"
      dir={isArQuiz ? 'rtl' : 'ltr'}
      data-testid="live-quiz-queue-panel"
      style={{ borderColor: 'var(--accent)', padding: '14px 16px' }}
    >
      {/* Header */}
      <div className="row-between" style={{ gap: 8, flexWrap: 'wrap' }}>
        <div className="row" style={{ gap: 8, alignItems: 'center', minWidth: 0 }}>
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

        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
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
                onClick={() => sendWs({ type: 'quiz:turn:next', advanceQuestion: false })}
              >
                <Play size={14} />
                <span>{copy.nextTurn}</span>
              </button>
              <button
                type="button"
                className="btn btn-outline"
                style={{ minHeight: 38 }}
                onClick={() => sendWs({ type: 'quiz:turn:next', advanceQuestion: true })}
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

      {/* Question preview */}
      {currentQuestion ? (
        <div
          key={`quiz-q-${state.questionIndex}`}
          className="surface-soft stack-xs rp-line-card"
          style={{ padding: '12px 14px', borderRadius: 12, gap: 8 }}
        >
          <strong className="small" style={{ lineHeight: 1.6, fontSize: '0.96rem' }} dir="auto">
            {currentQuestion.prompt}
          </strong>
          {Array.isArray(currentQuestion.options) && currentQuestion.options.length > 0 ? (
            <div className="grid-2" style={{ gap: 6 }}>
              {currentQuestion.options.map((opt, idx) => {
                const isCorrect = state.revealed && idx === currentQuestion.correctIndex;
                return (
                  <div
                    key={`${idx}-${state.revealed ? 'r' : 'h'}`}
                    className={isCorrect ? 'quiz-option-revealed' : undefined}
                    style={{
                      padding: '8px 11px',
                      borderRadius: 10,
                      fontSize: 13,
                      border: isCorrect ? '1.5px solid #0E9F6E' : '1px solid var(--outline)',
                      background: isCorrect ? 'rgba(14, 159, 110, 0.12)' : 'var(--surface)',
                      textAlign: 'start',
                    }}
                    dir="auto"
                  >
                    {isCorrect ? (
                      <CheckCircle2
                        size={14}
                        style={{ color: '#0E9F6E', display: 'inline', verticalAlign: '-2px', marginInlineEnd: 5 }}
                      />
                    ) : null}
                    <span>{opt}</span>
                  </div>
                );
              })}
            </div>
          ) : null}
          {state.revealed && currentQuestion.tip ? (
            <span className="xs muted" dir="auto">💡 {currentQuestion.tip}</span>
          ) : null}
        </div>
      ) : null}

      {/* Queue strip */}
      <div className="stack-xs" style={{ gap: 6 }}>
        <div className="row-between" style={{ gap: 8, flexWrap: 'wrap' }}>
          <span className="xs strong muted">
            {copy.turnQueue} (<bdi dir="ltr" className="mono tabular-nums">{state.queue.length}</bdi>)
          </span>
          {isManager && unqueued.length > 0 ? (
            <div className="row" style={{ gap: 4 }}>
              <select
                className="field"
                style={{ minHeight: 34, fontSize: 12, padding: '2px 8px' }}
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
                className="row"
                style={{
                  gap: 5,
                  padding: '4px 10px',
                  borderRadius: 999,
                  fontSize: 12,
                  border: active ? '1.5px solid var(--accent)' : '1px solid var(--outline)',
                  background: active ? 'var(--accent-soft)' : 'var(--surface-soft)',
                  fontWeight: active ? 700 : 500,
                }}
              >
                <bdi dir="ltr" className="mono tabular-nums">#{idx + 1}</bdi>
                <span dir="auto">{entry.displayName}</span>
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
                      minWidth: 24,
                      minHeight: 24,
                    }}
                    onClick={() => sendWs({ type: 'quiz:turn:queue', action: 'REMOVE', uid: entry.uid })}
                  >
                    <Trash2 size={12} />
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
