import React from 'react';
import {
  QuizQuestion,
  QuizRoom,
  RevealStandingEntry,
  RoomStatus,
} from '../../types';
import { hasArabicChars, resolveTextDirection } from '../../utils/gameLogic';
import { FormattedText } from '../FormattedText';
import { PostQuestionLeaderboardPanel } from '../PostQuestionLeaderboardPanel';
import { TrophyCanvas } from '../Canvas3D';

export interface QuizRevealPhaseProps {
  room: QuizRoom;
  question: QuizQuestion;
  isHost: boolean;
  isArabic: boolean;
  isPoll: boolean;
  isTypeQ: boolean;
  isTfQ: boolean;
  typeMeta: { label: string; icon: string; badgeClass: string };
  kahootShapes: string[];
  optionVotes: number[];
  totalVotes: number;
  typedResponses: Array<{ text: string; count: number; correct: boolean }>;
  revealStandings: RevealStandingEntry[];
  renderQuestionMedia: (q: QuizQuestion) => React.ReactNode;
  onNextQuestion: () => void;
  onShowPodium: () => void;
  onKickPlayer?: (playerUid: string, nickname: string) => void;
}

export const QuizRevealPhase: React.FC<QuizRevealPhaseProps> = ({
  room,
  question: q,
  isHost,
  isArabic,
  isPoll,
  isTypeQ,
  isTfQ,
  typeMeta,
  kahootShapes,
  optionVotes,
  totalVotes,
  typedResponses,
  revealStandings,
  renderQuestionMedia,
  onNextQuestion,
  onShowPodium,
  onKickPlayer,
}) => {
  const tr = (en: string, ar: string) => (isArabic ? ar : en);

  return (
    <div dir={isArabic ? 'rtl' : 'ltr'} className={`stack-md ${isArabic ? 'arabic-text' : ''}`}>
      <div className="card stack-md">
        <div className="row-between row-wrap">
          <div className="row-wrap">
            <span className="mono small" style={{ fontWeight: 800 }}>
              {isPoll
                ? tr(
                    `Poll Results · #${room.currentQuestionIndex + 1}`,
                    `نتائج التصويت · #${room.currentQuestionIndex + 1}`
                  )
                : tr(
                    `Answer Revealed · #${room.currentQuestionIndex + 1}`,
                    `كشف الإجابة · #${room.currentQuestionIndex + 1}`
                  )}
            </span>
            <span className={`quiz-type-badge ${typeMeta.badgeClass}`}>
              {typeMeta.icon} {typeMeta.label}
            </span>
          </div>
          {isPoll ? (
            <span className="badge-pill card-soft-mint">
              {tr('Open Community Vote', 'تصويت مفتوح للمجموعة')}
            </span>
          ) : isTypeQ ? (
            <span
              dir={resolveTextDirection(q.acceptedAnswers?.[0] || q.options?.[0])}
              className={`badge-pill ${hasArabicChars(q.acceptedAnswers?.[0] || q.options?.[0]) ? 'arabic-text' : ''}`}
              style={{ background: 'var(--tertiary-soft)', color: 'var(--on-tertiary-soft)' }}
            >
              ✓ {q.acceptedAnswers?.[0] || q.options?.[0]}
            </span>
          ) : (() => {
            const correctOpt = q.options[Number(q.correctIndex)] ?? q.options[0] ?? '';
            return (
              <span
                dir={resolveTextDirection(correctOpt)}
                className={`badge-pill ${hasArabicChars(correctOpt) ? 'arabic-text' : ''}`}
                style={{ background: 'var(--tertiary-soft)', color: 'var(--on-tertiary-soft)' }}
              >
                ✓ <bdi dir={resolveTextDirection(correctOpt)}>{correctOpt}</bdi>
              </span>
            );
          })()}
        </div>

        <h2
          dir={resolveTextDirection(q.prompt)}
          className={`section-title bidi-auto ${hasArabicChars(q.prompt) ? 'arabic-text' : ''}`}
          style={{ margin: 0 }}
        >
          <FormattedText text={q.prompt} />
        </h2>

        {renderQuestionMedia(q)}

        {isTypeQ ? (
          <div className="stack-xs">
            <span className="xs muted" style={{ fontWeight: 800 }}>
              {tr('ACCEPTED ANSWERS & CONTENDER RESPONSES', 'الإجابات المقبولة وردود المتنافسين')}
            </span>
            <div className="row-wrap">
              {(q.acceptedAnswers || q.options || []).map((ans, ai) => (
                <span
                  key={ai}
                  dir={resolveTextDirection(ans)}
                  className={`type-answer-chip is-hit ${hasArabicChars(ans) ? 'arabic-text' : ''}`}
                >
                  ✓ <bdi dir={resolveTextDirection(ans)}>{ans}</bdi>
                </span>
              ))}
            </div>
            {typedResponses.length > 0 ? (
              <div className="row-wrap">
                {typedResponses.map((resp, ri) => (
                  <span
                    key={ri}
                    dir={resolveTextDirection(resp.text)}
                    className={`type-answer-chip ${resp.correct ? 'is-hit' : ''} ${hasArabicChars(resp.text) ? 'arabic-text' : ''}`}
                  >
                    {resp.correct ? '✓' : '·'} <bdi dir={resolveTextDirection(resp.text)}>{resp.text}</bdi> ({resp.count})
                  </span>
                ))}
              </div>
            ) : (
              <span className="xs muted">
                {tr('No typed responses submitted this round.', 'لم تُرسل أي إجابات مكتوبة في هذه الجولة.')}
              </span>
            )}
          </div>
        ) : isPoll ? (() => {
          const pollTotalVotes = optionVotes.reduce((sum, n) => sum + n, 0);
          return (
            <div className="stack-xs" data-testid="poll-distribution-bars">
              <span className="xs muted" style={{ fontWeight: 800 }}>
                {tr(
                  `LIVE POLL RESULTS (${pollTotalVotes} ${pollTotalVotes === 1 ? 'vote' : 'votes'})`,
                  `نتائج التصويت المباشر (${pollTotalVotes} صوت)`
                )}
              </span>
              {q.options.map((opt, idx) => {
                const votes = optionVotes[idx] || 0;
                const pct = pollTotalVotes > 0 ? Math.round((votes / pollTotalVotes) * 100) : 0;
                const colors = ['#E21B3C', '#1368CE', '#D89E00', '#26890C'];
                return (
                  <div key={idx} className="poll-bar-row">
                    <div className="row-between">
                      <span dir={resolveTextDirection(opt)} className={`small ${hasArabicChars(opt) ? 'arabic-text' : ''}`} style={{ fontWeight: 700 }}>
                        {kahootShapes[idx % 4]} {opt}
                      </span>
                      <span className="mono xs tabular-nums" dir="ltr" style={{ fontWeight: 800 }}>
                        {votes} ({pct}%)
                      </span>
                    </div>
                    <div className="poll-bar-track">
                      <div className="poll-bar-fill" style={{ width: `${Math.max(4, pct)}%`, background: colors[idx % 4] }} />
                    </div>
                  </div>
                );
              })}
            </div>
          );
        })() : (
          <div className="stack-xs">
            <span className="xs muted" style={{ fontWeight: 800 }}>
              {tr('LIVE ANSWER DISTRIBUTION', 'توزيع الإجابات المباشر')}
            </span>
            <div
              className="dist-chart"
              style={isTfQ ? { gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' } : undefined}
              data-testid="answer-distribution-chart"
            >
              {q.options.slice(0, isTfQ ? 2 : 4).map((opt, idx) => {
                const votes = optionVotes[idx] || 0;
                const pct = Math.round((votes / totalVotes) * 100);
                const isRight = idx === Number(q.correctIndex);
                return (
                  <div key={idx} className="dist-col">
                    <span className="xs mono tabular-nums" dir="ltr" style={{ fontWeight: 800 }}>
                      {votes} {isRight ? '✓' : ''}
                    </span>
                    <div className="dist-bar-wrap">
                      <div
                        className={`dist-bar-fill c-${idx % 4} ${isRight ? 'is-correct' : ''}`}
                        style={{ height: `${Math.max(8, votes > 0 ? pct : 8)}%` }}
                      />
                    </div>
                    <span
                      dir={resolveTextDirection(opt)}
                      className={`xs ${hasArabicChars(opt) ? 'arabic-text' : 'bidi-auto'}`}
                      style={{
                        fontWeight: isRight ? 800 : 600,
                        textAlign: 'center',
                        maxWidth: '100%',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {kahootShapes[idx % 4]} {opt}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {q.tip ? (
          <div className="card card-soft-mint" style={{ padding: 12 }}>
            <span
              dir={resolveTextDirection(q.tip)}
              className={`small bidi-auto ${hasArabicChars(q.tip) ? 'arabic-text' : ''}`}
              style={{ display: 'block' }}
            >
              💡 <bdi dir={resolveTextDirection(q.tip)}><FormattedText text={q.tip} /></bdi>
            </span>
          </div>
        ) : null}

        {isHost ? (
          <div className="row-wrap">
            {room.currentQuestionIndex + 1 < room.questions.length ? (
              <button
                type="button"
                className="btn btn-primary"
                onClick={onNextQuestion}
              >
                {tr(
                  `Next Item (${room.currentQuestionIndex + 2}/${room.questions.length}) →`,
                  `السؤال التالي (${room.currentQuestionIndex + 2}/${room.questions.length}) ←`
                )}
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-mint"
                onClick={onShowPodium}
              >
                {tr('🏆 Show Final Podium', '🏆 عرض المنصة النهائية')}
              </button>
            )}
          </div>
        ) : (
          <span className="small muted">
            {tr(
              'Waiting for host to advance to the next item...',
              'بانتظار انتقال المضيف إلى السؤال التالي...'
            )}
          </span>
        )}
      </div>

      <PostQuestionLeaderboardPanel
        title={tr(
          `Leaderboard After Item ${room.currentQuestionIndex + 1}`,
          `لوحة الترتيب بعد السؤال ${room.currentQuestionIndex + 1}`
        )}
        standings={revealStandings}
        hostUid={room.hostUid}
        isArabic={isArabic}
        onKickPlayer={onKickPlayer}
      />
    </div>
  );
};

export interface QuizPodiumPhaseProps {
  room: QuizRoom;
  isArabic: boolean;
  revealStandings: RevealStandingEntry[];
  onShareRecap: () => void;
  onCopyRecap: () => void;
  onExportCsv: () => void;
  onExitPodium: () => void;
}

export const QuizPodiumPhase: React.FC<QuizPodiumPhaseProps> = ({
  room,
  isArabic,
  revealStandings,
  onShareRecap,
  onCopyRecap,
  onExportCsv,
  onExitPodium,
}) => {
  if (room.status !== RoomStatus.PODIUM) return null;
  const tr = (en: string, ar: string) => (isArabic ? ar : en);

  return (
    <div
      dir={isArabic ? 'rtl' : 'ltr'}
      className={`card stack-md ${isArabic ? 'arabic-text' : ''}`}
      style={{ alignItems: 'center', textAlign: 'center' }}
    >
      <TrophyCanvas size={112} />
      <h2 className="display-title" style={{ margin: 0 }}>
        {tr('Final Club Podium!', 'منصة التتويج النهائية!')}
      </h2>
      <div style={{ width: '100%' }}>
        <PostQuestionLeaderboardPanel
          title={tr('Final Rankings', 'الترتيب النهائي')}
          standings={revealStandings}
          hostUid={room.hostUid}
          isArabic={isArabic}
        />
      </div>
      <div className="recap-action-bar row-wrap" style={{ justifyContent: 'center', gap: 8 }} data-testid="live-podium-recap-bar">
        <button
          type="button"
          className="btn btn-mint btn-sm"
          data-testid="live-recap-share-btn"
          onClick={onShareRecap}
        >
          {tr('📤 Share Recap', '📤 مشاركة النتائج')}
        </button>
        <button
          type="button"
          className="btn btn-outline btn-sm"
          data-testid="live-recap-copy-btn"
          onClick={onCopyRecap}
        >
          {tr('📋 Copy Summary', '📋 نسخ الملخص')}
        </button>
        <button
          type="button"
          className="btn btn-outline btn-sm"
          data-testid="live-recap-csv-btn"
          onClick={onExportCsv}
        >
          {tr('⬇️ Download CSV', '⬇️ تصدير CSV')}
        </button>
      </div>
      <button type="button" className="btn btn-primary" onClick={onExitPodium}>
        {tr('Exit Podium', 'الخروج من المنصة')}
      </button>
    </div>
  );
};
