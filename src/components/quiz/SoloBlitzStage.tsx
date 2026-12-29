import React from 'react';
import type { QuizPack, QuizQuestion, QuizQuestionType, RevealStandingEntry } from '../../types';
import {
  computeQuizStreakBonus,
  getQuestionType,
  isSlideQuestion,
  summarizeQuizComposition,
} from '../../utils/quizLogic';
import { hasArabicChars, resolveTextDirection } from '../../utils/gameLogic';
import { ttsSpeaker } from '../../services/speechMedia';
import { FormattedText } from '../FormattedText';
import { stripRichTextFormatting } from '../../utils/richText';
import { CefrBadge } from '../CefrBadge';
import { TrophyCanvas } from '../Canvas3D';
import { PostQuestionLeaderboardPanel } from '../PostQuestionLeaderboardPanel';
import { computeSoloQuizGrade } from '../../utils/quizArenaInsights';

const KAHOOT_SHAPES = ['▲', '◆', '●', '■'];

function slideAccentClass(accent?: QuizQuestion['slideAccent']): string {
  switch (accent) {
    case 'MINT':
      return 'quiz-slide-accent-mint';
    case 'AMBER':
      return 'quiz-slide-accent-amber';
    case 'CORAL':
      return 'quiz-slide-accent-coral';
    default:
      return 'quiz-slide-accent-indigo';
  }
}

export interface SoloBlitzRunState {
  quiz: QuizPack;
  index: number;
  score: number;
  streak: number;
  bestStreak?: number;
  correctCount: number;
  selectedOption: number | null;
  revealed: boolean;
  lastPointsEarned: number;
  lastCorrect: boolean;
  timeRemaining: number;
  activeLimitSec: number;
  paused?: boolean;
  finished: boolean;
  missedIndices?: number[];
  eliminatedOptions?: number[];
  fiftyFiftyLeft?: number;
  hintsLeft?: number;
  hintVisible?: boolean;
}

export interface SoloBlitzStageProps {
  soloRun: SoloBlitzRunState;
  soloTypedAnswer: string;
  soloRevealStandings: RevealStandingEntry[];
  isArabic: boolean;
  typeMeta: Record<QuizQuestionType, { label: string; labelAr?: string; icon: string; badgeClass: string }>;
  renderQuestionMedia: (q: QuizQuestion) => React.ReactNode;
  onSetSoloTypedAnswer: (val: string) => void;
  onTogglePause: () => void;
  onResume: () => void;
  onQuit: () => void;
  onPlayAgain: (quiz: QuizPack) => void;
  onRetryMissed?: () => void;
  onUseFiftyFifty?: () => void;
  onUseHint?: () => void;
  onSelectOption: (idx: number) => void;
  onTypeSubmit: (e: React.FormEvent) => void;
  onNext: () => void;
  onShareRecap: () => void;
  onCopyRecap: () => void;
  onExportCsv: () => void;
  onClickSound: () => void;
}

const ARABIC_TYPE_LABELS: Record<QuizQuestionType, string> = {
  SLIDE: 'شريحة تعليمية',
  MULTIPLE_CHOICE: 'اختيار من متعدد',
  TRUE_FALSE: 'صح / خطأ',
  TYPE_ANSWER: 'اكتب الإجابة',
  POLL: 'تصويت مباشر',
};

export const SoloBlitzStage: React.FC<SoloBlitzStageProps> = ({
  soloRun,
  soloTypedAnswer,
  soloRevealStandings,
  isArabic,
  typeMeta,
  renderQuestionMedia,
  onSetSoloTypedAnswer,
  onTogglePause,
  onResume,
  onQuit,
  onPlayAgain,
  onRetryMissed,
  onUseFiftyFifty,
  onUseHint,
  onSelectOption,
  onTypeSubmit,
  onNext,
  onShareRecap,
  onCopyRecap,
  onExportCsv,
  onClickSound,
}) => {
  const tr = (en: string, ar: string) => (isArabic ? ar : en);
  const q = soloRun.quiz.questions[soloRun.index];
  const qType = getQuestionType(q);
  const isSlide = qType === 'SLIDE';
  const isPoll = qType === 'POLL';
  const isTypeQ = qType === 'TYPE_ANSWER';
  const isTfQ = qType === 'TRUE_FALSE';
  const meta = typeMeta[qType];
  const limit = soloRun.activeLimitSec;
  const compSummary = summarizeQuizComposition(soloRun.quiz.questions);
  const nonSlideTotal = Math.max(1, soloRun.quiz.questions.filter((item) => !isSlideQuestion(item)).length);

  if (soloRun.finished) {
    const accuracy =
      compSummary.total === compSummary.slides
        ? 100
        : Math.min(100, Math.round((soloRun.correctCount / nonSlideTotal) * 100));
    const bestStreak = Math.max(soloRun.bestStreak || 0, soloRun.streak || 0);
    const missedCount = soloRun.missedIndices?.length || 0;
    const gradeInfo = computeSoloQuizGrade(accuracy, bestStreak);
    return (
      <div className="stack-lg" dir={isArabic ? 'rtl' : 'ltr'}>
        <div className="card stack-md" style={{ alignItems: 'center', textAlign: 'center' }}>
          <TrophyCanvas size={110} />
          <div className="row-wrap" style={{ justifyContent: 'center', gap: 8 }}>
            <span
              className={`badge-pill ${gradeInfo.badgeClass} ${isArabic ? 'arabic-text' : ''}`}
              data-testid="solo-grade-badge"
            >
              <bdi dir="ltr" className="mono">{gradeInfo.grade}</bdi> ·{' '}
              {isArabic ? gradeInfo.labelAr : gradeInfo.labelEn}
            </span>
            {bestStreak >= 2 ? (
              <span className={`badge-pill card-soft-amber ${isArabic ? 'arabic-text' : ''}`}>
                🔥 {tr('Best Streak:', 'أفضل سلسلة:')}{' '}
                <bdi dir="ltr" className="mono tabular-nums">{bestStreak}×</bdi>
              </span>
            ) : null}
          </div>
          <h1 className={`display-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
            {tr('Blitz Complete!', 'انتهى التحدي!')}
          </h1>
          <p className={`small muted ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
            <bdi
              dir={resolveTextDirection(soloRun.quiz.title)}
              className={hasArabicChars(soloRun.quiz.title) ? 'arabic-text' : ''}
            >
              {soloRun.quiz.title}
            </bdi>{' '}
            ·{' '}
            {isArabic ? (
              <>
                <bdi dir="ltr" className="mono tabular-nums">{soloRun.correctCount}/{nonSlideTotal}</bdi> إجابة صحيحة (
                <bdi dir="ltr" className="mono tabular-nums">{accuracy}%</bdi>)
              </>
            ) : (
              `${soloRun.correctCount}/${nonSlideTotal} scored (${accuracy}%)`
            )}
            {compSummary.slides > 0
              ? isArabic
                ? ` · ${compSummary.slides} شريحة تمت مراجعتها`
                : ` · ${compSummary.slides} teaching slide(s) reviewed`
              : ''}
          </p>
          <div className={`badge-pill ${isArabic ? 'arabic-text' : ''}`} style={{ fontSize: '1.1rem', padding: '10px 18px' }}>
            {tr('Final Score:', 'النتيجة النهائية:')}{' '}
            <bdi className="mono tabular-nums" dir="ltr">{soloRun.score.toLocaleString()}</bdi>{' '}
            {tr('pts', 'نقطة')}
          </div>
          <div style={{ width: '100%', textAlign: isArabic ? 'right' : 'left' }}>
            <PostQuestionLeaderboardPanel
              title={tr('Club Standings Comparison', 'مقارنة ترتيب النادي')}
              standings={soloRevealStandings}
              isArabic={isArabic}
            />
          </div>
          <div
            className="recap-action-bar row-wrap"
            style={{ justifyContent: 'center', gap: 8 }}
            data-testid="solo-podium-recap-bar"
          >
            <button
              type="button"
              className={`btn btn-mint btn-sm ${isArabic ? 'arabic-text' : ''}`}
              data-testid="solo-recap-share-btn"
              onClick={onShareRecap}
            >
              {tr('📤 Share Recap', '📤 مشاركة النتائج')}
            </button>
            <button
              type="button"
              className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
              data-testid="solo-recap-copy-btn"
              onClick={onCopyRecap}
            >
              {tr('📋 Copy Summary', '📋 نسخ الملخص')}
            </button>
            <button
              type="button"
              className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
              data-testid="solo-recap-csv-btn"
              onClick={onExportCsv}
            >
              {tr('⬇️ Download CSV', '⬇️ تصدير CSV')}
            </button>
          </div>
          <div className="row-wrap" style={{ justifyContent: 'center' }}>
            {missedCount > 0 && onRetryMissed ? (
              <button
                type="button"
                className={`btn btn-mint ${isArabic ? 'arabic-text' : ''}`}
                data-testid="solo-retry-missed-btn"
                onClick={onRetryMissed}
              >
                {isArabic ? (
                  <>↻ أعد الأخطاء (<bdi dir="ltr" className="mono">{missedCount}</bdi>)</>
                ) : (
                  `↻ Retry Missed (${missedCount})`
                )}
              </button>
            ) : null}
            <button
              type="button"
              className={`btn btn-primary ${isArabic ? 'arabic-text' : ''}`}
              onClick={() => onPlayAgain(soloRun.quiz)}
            >
              {tr('Play Again', 'العب مجدداً')}
            </button>
            <button
              type="button"
              className={`btn btn-outline ${isArabic ? 'arabic-text' : ''}`}
              onClick={onQuit}
            >
              {tr('Back to Quiz Clash', 'العودة لساحة الاختبارات')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="stack-lg" dir={isArabic ? 'rtl' : 'ltr'}>
      <div className="card row-between row-wrap">
        <div className="row-wrap">
          <span className={`mono small ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 800 }}>
            {isSlide ? tr('Slide', 'شريحة') : tr('Item', 'سؤال')} {soloRun.index + 1} / {soloRun.quiz.questions.length}
          </span>
          <span className={`quiz-type-badge ${meta.badgeClass} ${isArabic ? 'arabic-text' : ''}`}>
            {meta.icon} {isArabic ? ARABIC_TYPE_LABELS[qType] : meta.label}
          </span>
          {soloRun.quiz.language !== 'AR' ? <CefrBadge level={soloRun.quiz.cefrLevel} /> : null}
          {soloRun.quiz.isOfflineFallback ? (
            <span className={`badge-pill card-soft-amber ${isArabic ? 'arabic-text' : ''}`}>
              {tr('Offline Draft Mode', 'وضع المسودة دون اتصال')}
            </span>
          ) : null}
          <span className={`badge-pill tabular-nums ${isArabic ? 'arabic-text' : ''}`}>
            {tr('Score:', 'النقاط:')} <bdi dir="ltr">{soloRun.score.toLocaleString()}</bdi>
          </span>
          {soloRun.streak >= 2 ? (
            <span
              className={`badge-pill ${isArabic ? 'arabic-text' : ''}`}
              style={{ background: 'var(--accent-soft)', color: 'var(--on-accent-soft)' }}
            >
              {isArabic ? `🔥 سلسلة ${soloRun.streak}` : `🔥 ${soloRun.streak}x streak`}
            </span>
          ) : null}
        </div>
        <div className="row-wrap" style={{ gap: 8 }}>
          {!isSlide && soloRun.paused ? (
            <span className={`quiz-pause-pill ${isArabic ? 'arabic-text' : ''}`} data-testid="solo-paused-badge">
              {tr('⏸ PAUSED', '⏸ متوقف مؤقتاً')}
            </span>
          ) : null}
          <span className={`mono badge-pill tabular-nums ${isArabic ? 'arabic-text' : ''}`} dir="ltr">
            {isSlide ? tr('📖 Untimed', '📖 بلا مؤقت') : `⏱ ${soloRun.timeRemaining}s`}
          </span>
          {!isSlide && !soloRun.revealed && !soloRun.finished ? (
            <button
              type="button"
              className={`btn btn-sm ${soloRun.paused ? 'btn-mint' : 'btn-outline'} ${isArabic ? 'arabic-text' : ''}`}
              data-testid="solo-pause-toggle-btn"
              onClick={() => {
                onClickSound();
                onTogglePause();
              }}
            >
              {soloRun.paused ? tr('▶ Resume', '▶ استئناف') : tr('⏸ Pause', '⏸ إيقاف مؤقت')}
            </button>
          ) : null}
          <button
            type="button"
            className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
            onClick={onQuit}
          >
            {tr('Quit', 'خروج')}
          </button>
        </div>
      </div>

      {!isSlide ? (() => {
        const limitSec = Math.max(1, limit);
        const pct = Math.max(0, Math.min(100, Math.round((soloRun.timeRemaining / limitSec) * 100)));
        const urgencyClass = soloRun.timeRemaining <= 5 || pct <= 25 ? 'is-urgent' : pct <= 50 ? 'is-warning' : '';
        return (
          <div
            className="quiz-countdown-track"
            role="progressbar"
            aria-label={tr('Question countdown timer', 'مؤقت السؤال التنازلي')}
            aria-valuemin={0}
            aria-valuemax={limitSec}
            aria-valuenow={Math.max(0, Math.min(limitSec, soloRun.timeRemaining))}
            data-testid="solo-countdown-progress"
          >
            <div
              className={`quiz-countdown-fill ${urgencyClass} ${soloRun.paused || soloRun.revealed ? 'is-paused' : ''}`}
              style={{ width: `${pct}%` }}
            />
          </div>
        );
      })() : null}

      {!isSlide && soloRun.paused ? (
        <div
          className="card card-soft-amber row-between row-wrap"
          style={{ padding: 12 }}
          data-testid="solo-paused-banner"
        >
          <span className={`small ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 700 }}>
            {tr(
              '⏸ Quiz paused — tap Resume to continue countdown.',
              '⏸ الاختبار متوقف مؤقتاً — اضغط استئناف لإكمال العد التنازلي.'
            )}
          </span>
          <button
            type="button"
            className={`btn btn-mint btn-sm ${isArabic ? 'arabic-text' : ''}`}
            onClick={() => {
              onClickSound();
              onResume();
            }}
          >
            {tr('▶ Resume Quiz', '▶ استئناف الاختبار')}
          </button>
        </div>
      ) : null}

      {isSlide ? (
        <div className={`quiz-slide-stage ${slideAccentClass(q.slideAccent)}`} data-testid="solo-slide-stage">
          <div className="row-between row-wrap">
            <div className="row-wrap" style={{ gap: 6 }}>
              <span className={`quiz-type-badge quiz-type-badge-slide ${isArabic ? 'arabic-text' : ''}`}>
                {q.slideEmoji || '📖'}{' '}
                {soloRun.quiz.isStoryline
                  ? tr('Storyline Slide · No Penalty', 'شريحة قصة · بلا خصم')
                  : tr('Teaching Slide · No Penalty', 'شريحة تعليمية · بلا خصم')}
              </span>
              {soloRun.quiz.isStoryline ? (
                <span className={`badge-pill card-soft-amber ${isArabic ? 'arabic-text' : ''}`}>
                  {tr('📖 Storyline', '📖 نمط القصة')}
                </span>
              ) : null}
            </div>
            <button
              type="button"
              className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
              onClick={() =>
                ttsSpeaker.speak(stripRichTextFormatting(q.prompt), {
                  lang: hasArabicChars(q.prompt) ? 'ar-SA' : 'en-US',
                })
              }
            >
              {tr('🔊 Listen', '🔊 استمع')}
            </button>
          </div>
          <div className="row" style={{ gap: 14, alignItems: 'flex-start' }}>
            <div className="quiz-slide-emoji" aria-hidden="true">
              {q.slideEmoji || '📖'}
            </div>
            <div className="stack-xs" style={{ flex: 1 }}>
              <h2
                dir={resolveTextDirection(q.prompt)}
                className={`section-title bidi-auto ${hasArabicChars(q.prompt) ? 'arabic-text' : ''}`}
                style={{ margin: 0 }}
              >
                <FormattedText text={q.prompt} />
              </h2>
              {q.slideSubtitle ? (
                <p
                  dir={resolveTextDirection(q.slideSubtitle)}
                  className={`small muted bidi-auto ${hasArabicChars(q.slideSubtitle) ? 'arabic-text' : ''}`}
                  style={{ margin: 0 }}
                >
                  <FormattedText text={q.slideSubtitle} />
                </p>
              ) : null}
            </div>
          </div>
          {renderQuestionMedia(q)}
          {q.bullets && q.bullets.length > 0 ? (
            <ul className="quiz-slide-bullets">
              {q.bullets.map((b, bi) => (
                <li key={bi} dir={resolveTextDirection(b)} className={hasArabicChars(b) ? 'arabic-text' : 'bidi-auto'}>
                  <FormattedText text={b} />
                </li>
              ))}
            </ul>
          ) : null}
          {q.slideArabicNote ? (
            <div className="quiz-slide-arabic-note arabic-text" dir="rtl">
              <FormattedText text={q.slideArabicNote} />
            </div>
          ) : null}
          {q.tip ? (
            <span
              dir={resolveTextDirection(q.tip)}
              className={`xs muted bidi-auto ${hasArabicChars(q.tip) ? 'arabic-text' : ''}`}
            >
              💡 <bdi dir={resolveTextDirection(q.tip)}><FormattedText text={q.tip} /></bdi>
            </span>
          ) : null}
          <button
            type="button"
            className={`btn btn-primary btn-full ${isArabic ? 'arabic-text' : ''}`}
            style={{ minHeight: 48 }}
            onClick={onNext}
          >
            {soloRun.index + 1 >= soloRun.quiz.questions.length
              ? soloRun.quiz.isStoryline
                ? tr('✓ Finished Reading — View Podium →', '✓ أنهيت القراءة — عرض المنصة ←')
                : tr('View Final Podium →', 'عرض المنصة النهائية ←')
              : soloRun.quiz.isStoryline
              ? tr('✓ Finished Reading — Continue Story →', '✓ أنهيت القراءة — متابعة القصة ←')
              : tr('Continue →', 'متابعة ←')}
          </button>
        </div>
      ) : (
        <div className="card stack-md">
          <h2
            dir={resolveTextDirection(q.prompt)}
            className={`section-title bidi-auto ${hasArabicChars(q.prompt) ? 'arabic-text' : ''}`}
            style={{ margin: 0 }}
          >
            <FormattedText text={q.prompt} />
          </h2>

          {renderQuestionMedia(q)}

          {!soloRun.revealed && !isPoll && (onUseFiftyFifty || onUseHint) ? (
            <div className="row-wrap" style={{ gap: 8 }}>
              {qType === 'MULTIPLE_CHOICE' && q.options.length >= 4 && onUseFiftyFifty ? (
                <button
                  type="button"
                  disabled={
                    soloRun.paused ||
                    (soloRun.fiftyFiftyLeft ?? 0) <= 0 ||
                    (soloRun.eliminatedOptions?.length || 0) > 0
                  }
                  className={`chip ${(soloRun.fiftyFiftyLeft ?? 0) > 0 && !(soloRun.eliminatedOptions?.length) ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
                  data-testid="solo-lifeline-fifty"
                  onClick={() => {
                    onClickSound();
                    onUseFiftyFifty();
                  }}
                >
                  ✂️ <bdi dir="ltr" className="mono">50/50</bdi> (<bdi dir="ltr" className="mono">{soloRun.fiftyFiftyLeft ?? 0}</bdi>)
                </button>
              ) : null}
              {q.tip && onUseHint ? (
                <button
                  type="button"
                  disabled={soloRun.paused || (soloRun.hintsLeft ?? 0) <= 0 || Boolean(soloRun.hintVisible)}
                  className={`chip ${(soloRun.hintsLeft ?? 0) > 0 && !soloRun.hintVisible ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
                  data-testid="solo-lifeline-hint"
                  onClick={() => {
                    onClickSound();
                    onUseHint();
                  }}
                >
                  💡 {tr('Hint', 'تلميح')} (<bdi dir="ltr" className="mono">{soloRun.hintsLeft ?? 0}</bdi>)
                </button>
              ) : null}
            </div>
          ) : null}

          {!soloRun.revealed && soloRun.hintVisible && q.tip ? (
            <div
              className="card card-soft-amber"
              style={{ padding: 12 }}
              data-testid="solo-hint-box"
            >
              <p
                dir={resolveTextDirection(q.tip)}
                className={`small bidi-auto ${hasArabicChars(q.tip) ? 'arabic-text' : ''}`}
                style={{ margin: 0, fontWeight: 700 }}
              >
                💡 <bdi dir={resolveTextDirection(q.tip)}><FormattedText text={q.tip} /></bdi>
              </p>
            </div>
          ) : null}

          {isTypeQ ? (
            <form onSubmit={onTypeSubmit} className="type-answer-stage" key={`solo-type-${soloRun.index}`}>
              <label
                htmlFor="solo-type-answer-input"
                className={`field-label ${isArabic ? 'arabic-text' : ''}`}
                style={{ margin: 0 }}
              >
                {tr(
                  'Type your answer (flexible punctuation & Arabic spelling):',
                  'اكتب إجابتك (مرونة في الهمزات وعلامات الترقيم):'
                )}
              </label>
              <div className="row-wrap">
                <input
                  id="solo-type-answer-input"
                  type="text"
                  dir="auto"
                  disabled={soloRun.revealed || soloRun.paused}
                  className="field flex-1"
                  style={{ minWidth: 180 }}
                  value={soloTypedAnswer}
                  onChange={(e) => onSetSoloTypedAnswer(e.target.value)}
                  placeholder={
                    soloRun.paused
                      ? tr('Quiz paused...', 'الاختبار متوقف مؤقتاً...')
                      : tr('Type answer here...', 'اكتب إجابتك هنا...')
                  }
                />
                <button
                  type="submit"
                  className={`btn btn-primary ${isArabic ? 'arabic-text' : ''}`}
                  disabled={soloRun.revealed || soloRun.paused || !soloTypedAnswer.trim()}
                >
                  {tr('Check Answer →', 'تحقق من الإجابة ←')}
                </button>
              </div>
              {soloRun.revealed ? (
                <div className="row-wrap">
                  {(q.acceptedAnswers || q.options || []).map((ans, ai) => (
                    <span
                      key={ai}
                      dir={resolveTextDirection(ans)}
                      className={`type-answer-chip is-hit ${hasArabicChars(ans) ? 'arabic-text' : ''}`}
                    >
                      {tr('✓ Accepted:', '✓ مقبولة:')} <bdi dir={resolveTextDirection(ans)}>{ans}</bdi>
                    </span>
                  ))}
                </div>
              ) : null}
            </form>
          ) : isTfQ ? (
            <div className="tf-duel-grid" key={`solo-tf-${soloRun.index}`}>
              {q.options.slice(0, 2).map((opt, idx) => {
                const isCorrectOption = idx === Number(q.correctIndex);
                const isSelected = idx === soloRun.selectedOption;
                return (
                  <button
                    key={`solo-tf-${soloRun.index}-${idx}`}
                    type="button"
                    dir={resolveTextDirection(opt)}
                    disabled={soloRun.revealed || soloRun.paused}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onSelectOption(idx);
                    }}
                    className={`tf-tile ${idx === 0 ? 'tf-tile-true' : 'tf-tile-false'} ${
                      hasArabicChars(opt) ? 'arabic-text' : 'bidi-auto'
                    } ${(soloRun.revealed && !isCorrectOption) || soloRun.paused ? 'dimmed' : ''} ${
                      isSelected ? 'selected-ring' : ''
                    }`}
                  >
                    <span className="tf-tile-badge" aria-hidden="true">
                      {idx === 0 ? '✓' : '✕'}
                    </span>
                    <span>{opt}</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="kahoot-grid" key={`solo-q-${soloRun.index}`}>
              {q.options.map((opt, idx) => {
                const isCorrectOption = isPoll || idx === Number(q.correctIndex);
                const isSelected = idx === soloRun.selectedOption;
                const isEliminated = (soloRun.eliminatedOptions || []).includes(idx);
                return (
                  <button
                    key={`solo-${soloRun.index}-${idx}`}
                    type="button"
                    dir={resolveTextDirection(opt)}
                    disabled={soloRun.revealed || soloRun.paused || isEliminated}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onSelectOption(idx);
                    }}
                    className={`kahoot-tile c-${idx % 4} ${hasArabicChars(opt) ? 'arabic-text' : 'bidi-auto'} ${
                      (soloRun.revealed && !isCorrectOption) || soloRun.paused || isEliminated ? 'dimmed' : ''
                    } ${isSelected ? 'selected-ring' : ''}`}
                    style={isEliminated ? { opacity: 0.35, textDecoration: 'line-through' } : undefined}
                  >
                    <span className="kahoot-shape-badge" aria-hidden="true">
                      {isEliminated ? '✕' : KAHOOT_SHAPES[idx % 4]}
                    </span>
                    <span>{opt}</span>
                  </button>
                );
              })}
            </div>
          )}

          {soloRun.revealed ? (
            <div className="stack-md">
              {isPoll ? (
                <div className="card card-soft-mint stack-xs" style={{ padding: 14 }}>
                  <strong className={isArabic ? 'arabic-text' : ''}>
                    {isArabic
                      ? `📊 تم تسجيل صوتك! +${soloRun.lastPointsEarned} نقطة مشاركة`
                      : `📊 Vote recorded! +${soloRun.lastPointsEarned} pts participation bonus`}
                  </strong>
                  {q.tip ? (
                    <p
                      dir={resolveTextDirection(q.tip)}
                      className={`small bidi-auto ${hasArabicChars(q.tip) ? 'arabic-text' : ''}`}
                      style={{ margin: 0 }}
                    >
                      💡 <bdi dir={resolveTextDirection(q.tip)}><FormattedText text={q.tip} /></bdi>
                    </p>
                  ) : null}
                </div>
              ) : (
                <div
                  className={`card ${soloRun.lastCorrect ? 'card-soft-mint' : 'card-soft-secondary'}`}
                  style={{ padding: 14 }}
                >
                  <div className="row-between row-wrap" style={{ gap: 8 }}>
                    <strong
                      className={isArabic ? 'arabic-text' : ''}
                      dir={
                        soloRun.lastCorrect
                          ? isArabic
                            ? 'rtl'
                            : 'ltr'
                          : resolveTextDirection(q.acceptedAnswers?.[0] || q.options[q.correctIndex])
                      }
                    >
                      {soloRun.lastCorrect ? (
                        isArabic
                          ? `✓ إجابة ممتازة! +${soloRun.lastPointsEarned} نقطة`
                          : `✓ Spot on! +${soloRun.lastPointsEarned} pts`
                      ) : (
                        <>
                          <bdi dir={isArabic ? 'rtl' : 'ltr'}>
                            {tr('✕ Correct answer:', '✕ الإجابة الصحيحة:')}
                          </bdi>{' '}
                          <bdi dir={resolveTextDirection(q.acceptedAnswers?.[0] || q.options[q.correctIndex])}>
                            {q.acceptedAnswers?.[0] || q.options[q.correctIndex]}
                          </bdi>
                        </>
                      )}
                    </strong>
                    {soloRun.lastCorrect && computeQuizStreakBonus(soloRun.streak, true) > 0 ? (
                      <span className="lb-streak-bonus-badge" data-testid="solo-streak-bonus-badge">
                        🔥 +{computeQuizStreakBonus(soloRun.streak, true)} {tr('streak bonus!', 'مكافأة سلسلة!')}
                      </span>
                    ) : null}
                  </div>
                  {q.tip ? (
                    <p
                      dir={resolveTextDirection(q.tip)}
                      className={`small bidi-auto ${hasArabicChars(q.tip) ? 'arabic-text' : ''}`}
                      style={{ margin: '6px 0 0' }}
                    >
                      💡 <bdi dir={resolveTextDirection(q.tip)}><FormattedText text={q.tip} /></bdi>
                    </p>
                  ) : null}
                </div>
              )}

              <PostQuestionLeaderboardPanel
                title={
                  isArabic
                    ? `الترتيب بعد السؤال ${soloRun.index + 1}`
                    : `Standings After Item ${soloRun.index + 1}`
                }
                standings={soloRevealStandings}
                isArabic={isArabic}
              />

              <button
                type="button"
                className={`btn btn-primary btn-full ${isArabic ? 'arabic-text' : ''}`}
                onClick={onNext}
              >
                {soloRun.index + 1 >= soloRun.quiz.questions.length
                  ? tr('View Final Podium →', 'عرض المنصة النهائية ←')
                  : tr('Next Item →', 'السؤال التالي ←')}
              </button>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
};
