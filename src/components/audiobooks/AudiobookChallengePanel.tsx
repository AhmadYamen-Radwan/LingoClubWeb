import React from 'react';
import { ChapterQuestion } from '../../utils/studyChallenges';
import { TranslatableText } from '../TranslatableText';

interface AudiobookChallengePanelProps {
  questions: ChapterQuestion[];
  qIdx: number;
  selectedOpt: number | null;
  challengeStreak: number;
  challengeBestStreak: number;
  challengeOpen: boolean;
  challengeDone: boolean;
  showArabic: boolean;
  isArabic: boolean;
  hasNextChapter: boolean;
  bestQuizForChap?: { score: number; total: number };
  title: string;
  subtitle: string;
  startBtnLabel: string;
  hideBtnLabel: string;
  retryBtnLabel: string;
  nextChapterBtnLabel: string;
  scoreLabel: string;
  correctTag: string;
  wrongTag: string;
  nextQuestionBtnLabel: string;
  finishChallengeBtnLabel: string;
  onToggleOpen: () => void;
  onAnswer: (idx: number) => void;
  onNextStep: () => void;
  onRetry: () => void;
  onNextChapter: () => void;
}

export const AudiobookChallengePanel: React.FC<AudiobookChallengePanelProps> = ({
  questions,
  qIdx,
  selectedOpt,
  challengeStreak,
  challengeBestStreak,
  challengeOpen,
  challengeDone,
  showArabic,
  isArabic,
  hasNextChapter,
  bestQuizForChap,
  title,
  subtitle,
  startBtnLabel,
  hideBtnLabel,
  retryBtnLabel,
  nextChapterBtnLabel,
  scoreLabel,
  correctTag,
  wrongTag,
  nextQuestionBtnLabel,
  finishChallengeBtnLabel,
  onToggleOpen,
  onAnswer,
  onNextStep,
  onRetry,
  onNextChapter,
}) => {
  if (questions.length === 0) return null;
  const currentQuestion = questions[qIdx];

  return (
    <section className="card card-soft-primary stack-sm" data-testid="audiobook-challenge-panel">
      <div className="row-between row-wrap" style={{ gap: 10 }}>
        <div className="stack-xs" style={{ gap: 2 }}>
          <div className="row-wrap" style={{ gap: 8, alignItems: 'center' }}>
            <h3 className={`card-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
              {title}
            </h3>
            {bestQuizForChap ? (
              <span className="badge-pill card-soft-mint xs" data-testid="audiobook-best-score">
                ⭐ {isArabic ? 'الأفضل' : 'Best'}:{' '}
                <bdi dir="ltr" className="mono">
                  {bestQuizForChap.score}/{bestQuizForChap.total}
                </bdi>
              </span>
            ) : null}
            {challengeOpen && !challengeDone && challengeStreak >= 2 ? (
              <span className="badge-pill card-soft-amber xs" data-testid="audiobook-challenge-streak">
                🔥 {isArabic ? `سلسلة ${challengeStreak}` : `${challengeStreak} streak`}
              </span>
            ) : null}
          </div>
          <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
            {subtitle}
          </span>
        </div>
        <button
          type="button"
          data-testid="toggle-chapter-challenge"
          className={`btn btn-sm ${challengeOpen ? 'btn-outline' : 'btn-secondary'} ${isArabic ? 'arabic-text' : ''}`}
          onClick={onToggleOpen}
        >
          {challengeOpen ? hideBtnLabel : startBtnLabel}
        </button>
      </div>

      {challengeOpen ? (
        challengeDone ? (
          <div
            className="card card-soft-mint stack-sm stage-enter"
            style={{ alignItems: 'center', textAlign: 'center', padding: '18px 14px' }}
          >
            <strong className={`small ${isArabic ? 'arabic-text' : ''}`}>
              {scoreLabel}
            </strong>
            {challengeBestStreak >= 2 ? (
              <span className="badge-pill card-soft-amber xs">
                🔥 {isArabic ? `أفضل سلسلة: ${challengeBestStreak}` : `Best streak: ${challengeBestStreak}`}
              </span>
            ) : null}
            <div className="row-wrap" style={{ gap: 8, justifyContent: 'center' }}>
              <button
                type="button"
                data-testid="audiobook-challenge-retry-btn"
                className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
                onClick={onRetry}
              >
                {retryBtnLabel}
              </button>
              {hasNextChapter ? (
                <button
                  type="button"
                  className={`btn btn-primary btn-sm ${isArabic ? 'arabic-text' : ''}`}
                  onClick={onNextChapter}
                >
                  {nextChapterBtnLabel} {isArabic ? '←' : '→'}
                </button>
              ) : null}
            </div>
          </div>
        ) : currentQuestion ? (
          <div key={`ch-q-${qIdx}`} className="stack-sm stage-enter">
            <div className="row-between row-wrap" style={{ gap: 8 }}>
              <span className="xs muted mono tabular-nums" dir="ltr">
                {qIdx + 1} / {questions.length}
              </span>
              <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
                {scoreLabel}
              </span>
            </div>
            <div className="progress-track" aria-hidden="true" style={{ height: 6 }}>
              <div
                className="progress-fill"
                style={{ width: `${Math.round(((qIdx + (selectedOpt !== null ? 1 : 0)) / Math.max(1, questions.length)) * 100)}%` }}
              />
            </div>
            <div
              className="small ltr-text"
              dir="ltr"
              data-testid="audiobook-quiz-prompt"
              style={{ margin: 0, fontWeight: 700, whiteSpace: 'pre-line', overflowWrap: 'anywhere', lineHeight: 1.65 }}
            >
              <TranslatableText
                text={currentQuestion.prompt}
                bindFullDictionary
                allowSaveUnknown
                sourceSessionTitle={title}
              />
            </div>
            <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ opacity: 0.85 }}>
              {isArabic ? 'اضغط على أي كلمة إنجليزية لترجمتها أو حفظها في بطاقاتك.' : 'Tap any English word above to translate or save to flashcards.'}
            </span>
            {showArabic && currentQuestion.promptArabic ? (
              <p className="xs muted arabic-text" dir="rtl" style={{ margin: 0 }}>
                {currentQuestion.promptArabic}
              </p>
            ) : null}
            <div className="grid-2" style={{ gap: 8 }}>
              {currentQuestion.options.map((opt, idx) => {
                const isPicked = selectedOpt === idx;
                const isCorrect = idx === currentQuestion.correctIndex;
                const reveal = selectedOpt !== null;
                return (
                  <button
                    key={idx}
                    type="button"
                    dir={currentQuestion.kind === 'MEANING' ? 'rtl' : 'ltr'}
                    onClick={() => onAnswer(idx)}
                    className={`card small ${
                      reveal && isCorrect
                        ? 'card-soft-mint'
                        : reveal && isPicked && !isCorrect
                          ? 'card-soft-coral'
                          : ''
                    } ${currentQuestion.kind === 'MEANING' ? 'arabic-text' : 'ltr-text'}`}
                    style={{
                      minHeight: 52,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'flex-start',
                      textAlign: 'start',
                      padding: '12px 14px',
                      lineHeight: 1.4,
                      fontWeight: 700,
                      minWidth: 0,
                      overflowWrap: 'anywhere',
                      cursor: selectedOpt === null ? 'pointer' : 'default',
                      borderColor:
                        reveal && isCorrect
                          ? 'var(--tertiary)'
                          : reveal && isPicked
                            ? 'var(--secondary)'
                            : 'var(--outline)',
                    }}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>
            {selectedOpt !== null ? (
              <div className="stack-xs" style={{ gap: 8 }}>
                {currentQuestion.kind !== 'MEANING' && currentQuestion.options[currentQuestion.correctIndex] ? (
                  <div
                    className="surface-soft xs ltr-text"
                    dir="ltr"
                    style={{ padding: '6px 10px', borderRadius: 10, lineHeight: 1.5 }}
                  >
                    <TranslatableText
                      text={currentQuestion.options[currentQuestion.correctIndex]}
                      bindFullDictionary
                      allowSaveUnknown
                      sourceSessionTitle={title}
                    />
                  </div>
                ) : null}
                <div className="row-between row-wrap" style={{ gap: 8 }}>
                  <span
                    className={`small ${isArabic ? 'arabic-text' : ''}`}
                    style={{
                      fontWeight: 700,
                      color: selectedOpt === currentQuestion.correctIndex ? 'var(--tertiary)' : 'var(--secondary)',
                    }}
                  >
                    {selectedOpt === currentQuestion.correctIndex ? correctTag : wrongTag}
                  </span>
                  <button
                    type="button"
                    className={`btn btn-primary btn-sm ${isArabic ? 'arabic-text' : ''}`}
                    onClick={onNextStep}
                  >
                    {qIdx + 1 < questions.length ? nextQuestionBtnLabel : finishChallengeBtnLabel}
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        ) : null
      ) : null}
    </section>
  );
};
