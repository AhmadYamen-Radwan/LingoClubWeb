import React from 'react';
import {
  DifficultyLevel,
  QuizQuestion,
  QuizRoom,
  RoomPlayer,
} from '../../types';
import { avatarColorForTag } from '../../utils/constants';
import { hasArabicChars, resolveTextDirection } from '../../utils/gameLogic';
import { isSlideQuestion, resolveQuestionLimitSec } from '../../utils/quizLogic';
import { stripRichTextFormatting } from '../../utils/richText';
import { ttsSpeaker } from '../../services/speechMedia';
import { FormattedText } from '../FormattedText';

export interface QuizSlideReadinessState {
  isSlidePhase: boolean;
  isStorylineSlide: boolean;
  readyCount: number;
  totalPlayers: number;
  pendingCount: number;
  allReady: boolean;
  readyPlayerUids: string[];
}

export interface QuizLobbyPanelProps {
  room: QuizRoom;
  players: RoomPlayer[];
  isHost: boolean;
  isArabic: boolean;
  currentUid: string | null | undefined;
  confirmKickUid: string | null;
  onToggleRoomLock: () => void;
  onStartQuiz: () => void;
  onSetConfirmKickUid: (uid: string | null) => void;
  onKickPlayer: (playerUid: string, nickname: string) => void;
}

export const QuizLobbyPanel: React.FC<QuizLobbyPanelProps> = ({
  room,
  players,
  isHost,
  isArabic,
  currentUid,
  confirmKickUid,
  onToggleRoomLock,
  onStartQuiz,
  onSetConfirmKickUid,
  onKickPlayer,
}) => {
  const tr = (en: string, ar: string) => (isArabic ? ar : en);
  const firstIsSlide = isSlideQuestion(room.questions[0]);

  return (
    <div dir={isArabic ? 'rtl' : 'ltr'} className={`stack-md stage-enter ${isArabic ? 'arabic-text' : ''}`}>
      <div className="card stack-md">
        <div className="row-between row-wrap">
          <div>
            <h2 className="card-title" style={{ margin: 0 }}>
              {tr(`Waiting Lobby (${players.length} joined)`, `غرفة الانتظار (${players.length} منضم)`)}
            </h2>
            <span className="small muted">
              {isArabic ? (
                <>
                  {room.questions.length} عنصر جاهز · شارك الرمز <bdi dir="ltr" className="mono" style={{ fontWeight: 800 }}>{room.roomCode}</bdi>
                </>
              ) : (
                <>
                  {room.questions.length} items ready · Share PIN <strong className="mono" dir="ltr">{room.roomCode}</strong>
                </>
              )}
            </span>
          </div>
          {isHost ? (
            <div className="row-wrap" style={{ gap: 8 }}>
              <button
                type="button"
                className={`btn btn-sm ${room.locked ? 'btn-amber' : 'btn-outline'}`}
                data-testid="room-lock-toggle-lobby-btn"
                aria-pressed={Boolean(room.locked)}
                onClick={onToggleRoomLock}
              >
                {room.locked ? tr('🔒 Unlock Room', '🔒 فتح الغرفة') : tr('🔓 Lock Room', '🔓 قفل الغرفة')}
              </button>
              <button
                type="button"
                className="btn btn-mint"
                onClick={onStartQuiz}
              >
                {firstIsSlide
                  ? tr('▶ Start Deck (Slide 1)', '▶ بدء العرض (الشريحة 1)')
                  : tr('▶ Start Question 1', '▶ بدء السؤال 1')}
              </button>
            </div>
          ) : (
            <span className="badge-pill">
              {room.locked ? tr('🔒 Room locked · ', '🔒 الغرفة مقفلة · ') : ''}
              {isArabic ? (
                <>
                  بانتظار المضيف <bdi dir={resolveTextDirection(room.hostName)}>{room.hostName}</bdi> للبدء...
                </>
              ) : (
                `Waiting for host ${room.hostName} to start...`
              )}
            </span>
          )}
        </div>

        {players.length === 0 ? (
          <div className="card card-soft-primary" style={{ padding: 14 }}>
            <span className="small muted">
              {isArabic ? (
                <>
                  لا يوجد متسابقون بعد. ادعُ أصدقاءك باستخدام الرمز <bdi dir="ltr" className="mono" style={{ fontWeight: 800 }}>{room.roomCode}</bdi>!
                </>
              ) : (
                <>
                  No contenders in the lobby yet. Invite friends with PIN <strong className="mono" dir="ltr">{room.roomCode}</strong>!
                </>
              )}
            </span>
          </div>
        ) : (
          <div className="row-wrap">
            {players.map((p) => {
              const pUid = p.playerUid || p.uid;
              const isRowHost = pUid === room.hostUid;
              const canKick = isHost && !isRowHost && pUid !== currentUid;
              const isConfirming = confirmKickUid === pUid;
              return (
                <div
                  key={pUid}
                  className="badge-pill lobby-player-pill"
                  style={{ padding: canKick ? '4px 6px 4px 12px' : '8px 12px', gap: 6 }}
                >
                  <span
                    style={{
                      width: 10,
                      height: 10,
                      borderRadius: '50%',
                      background: avatarColorForTag(p.avatarColor),
                      display: 'inline-block',
                      flexShrink: 0,
                    }}
                  />
                  <span dir={resolveTextDirection(p.nickname)} className="bidi-auto">
                    {p.nickname}
                  </span>
                  {canKick ? (
                    <button
                      type="button"
                      className={`btn btn-sm lb-kick-btn ${isConfirming ? 'btn-danger-soft' : 'btn-ghost'}`}
                      data-testid={`lobby-kick-${pUid}`}
                      aria-label={
                        isConfirming
                          ? tr(`Confirm removing ${p.nickname}`, `تأكيد إزالة ${p.nickname}`)
                          : tr(`Remove ${p.nickname}`, `إزالة ${p.nickname}`)
                      }
                      onClick={() => {
                        if (isConfirming) {
                          onSetConfirmKickUid(null);
                          onKickPlayer(pUid, p.nickname);
                        } else {
                          onSetConfirmKickUid(pUid);
                        }
                      }}
                    >
                      {isConfirming ? tr('Kick?', 'إزالة؟') : '✕'}
                    </button>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export interface QuizQuestionPanelProps {
  room: QuizRoom;
  question: QuizQuestion;
  players: RoomPlayer[];
  isHost: boolean;
  isArabic: boolean;
  isSlide: boolean;
  isPoll: boolean;
  isTypeQ: boolean;
  isTfQ: boolean;
  typeMeta: { label: string; icon: string; badgeClass: string };
  kahootShapes: string[];
  amIJoinedPlayer: boolean;
  hasAnsweredCurrent: boolean;
  canSubmitRoomAnswer: boolean;
  roomPaused: boolean;
  selectedOptionIndex: number | null;
  answeredCount: number;
  roomTimeLeft: number;
  roomTypedAnswer: string;
  slideReadiness: QuizSlideReadinessState;
  renderQuestionMedia: (q: QuizQuestion) => React.ReactNode;
  onMarkSlideReady: () => void;
  onSlideNext: () => void;
  onSlidePodium: () => void;
  onTogglePause: () => void;
  onExtendTimer: () => void;
  onToggleLock: () => void;
  onRevealNow: () => void;
  onChangeTypedAnswer: (val: string) => void;
  onSubmitTypeAnswer: (e: React.FormEvent) => void;
  onSelectOption: (idx: number) => void;
}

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

export const QuizQuestionPanel: React.FC<QuizQuestionPanelProps> = ({
  room,
  question: q,
  players,
  isHost,
  isArabic,
  isSlide,
  isPoll,
  isTypeQ,
  isTfQ,
  typeMeta,
  kahootShapes,
  amIJoinedPlayer,
  hasAnsweredCurrent,
  canSubmitRoomAnswer,
  roomPaused,
  selectedOptionIndex,
  answeredCount,
  roomTimeLeft,
  roomTypedAnswer,
  slideReadiness,
  renderQuestionMedia,
  onMarkSlideReady,
  onSlideNext,
  onSlidePodium,
  onTogglePause,
  onExtendTimer,
  onToggleLock,
  onRevealNow,
  onChangeTypedAnswer,
  onSubmitTypeAnswer,
  onSelectOption,
}) => {
  const tr = (en: string, ar: string) => (isArabic ? ar : en);
  const arrow = isArabic ? '←' : '→';

  if (isSlide) {
    return (
      <div
        key={`room-slide-${room.currentQuestionIndex}`}
        dir={isArabic ? 'rtl' : 'ltr'}
        className={`quiz-slide-stage stage-enter ${slideAccentClass(q.slideAccent)} ${isArabic ? 'arabic-text' : ''}`}
      >
        <div className="row-between row-wrap">
          <span className="quiz-type-badge quiz-type-badge-slide">
            {q.slideEmoji || '📖'}{' '}
            {room.isStoryline
              ? tr('Story Slide ', 'شريحة قصة ')
              : tr('Slide ', 'شريحة ')}
            <bdi dir="ltr" className="mono tabular-nums">
              {room.currentQuestionIndex + 1} / {room.questions.length}
            </bdi>
          </span>
          <div className="row-wrap">
            {room.isStoryline ? (
              <span className="badge-pill card-soft-amber">
                {tr('📖 Storyline Chapter', '📖 فصل قصة')}
              </span>
            ) : null}
            <span className="badge-pill">
              {tr('Untimed Story / Briefing Slide', 'شريحة شرح بدون مؤقّت')}
            </span>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() =>
                ttsSpeaker.speak(stripRichTextFormatting(q.prompt), {
                  lang: hasArabicChars(q.prompt) ? 'ar-SA' : 'en-US',
                })
              }
            >
              {tr('🔊 Listen', '🔊 استمع')}
            </button>
          </div>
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
              <li
                key={bi}
                dir={resolveTextDirection(b)}
                className={hasArabicChars(b) ? 'arabic-text' : 'bidi-auto'}
              >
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
        {/* Player "Finished Reading" confirmation + Host readiness controls */}
        {!isHost || amIJoinedPlayer ? (
          hasAnsweredCurrent ? (
            <div
              className="card card-soft-mint row-between row-wrap"
              style={{ padding: '12px 16px', gap: 10 }}
              data-testid="slide-ready-confirmed"
            >
              <div className="stack-xs" style={{ gap: 2 }}>
                <span className="small" style={{ fontWeight: 800 }}>
                  {tr(
                    '✓ Finished reading — waiting for host to open the next item',
                    'أنهيت القراءة — بانتظار المضيف لفتح السؤال التالي'
                  )}
                </span>
                {!isArabic ? (
                  <span className="xs arabic-text" dir="rtl" style={{ fontWeight: 700 }}>
                    أنهيت القراءة — بانتظار المضيف لفتح السؤال التالي
                  </span>
                ) : null}
              </div>
              <span className="badge-pill card-soft-mint">
                {tr('✓ Ready', '✓ جاهز')}{' '}
                <bdi dir="ltr" className="mono tabular-nums">
                  ({slideReadiness.readyCount}/{Math.max(1, slideReadiness.totalPlayers)})
                </bdi>
              </span>
            </div>
          ) : (
            <button
              type="button"
              className="btn btn-mint btn-full"
              data-testid="slide-finished-reading-btn"
              style={{ minHeight: 50, fontSize: 15, fontWeight: 800 }}
              onClick={onMarkSlideReady}
            >
              <span>
                {isArabic ? (
                  '✓ أنهيت القراءة — جاهز'
                ) : (
                  <>
                    ✓ I Finished Reading — Ready{' '}
                    <bdi className="arabic-text" dir="rtl" style={{ fontWeight: 700 }}>
                      · أنهيت القراءة
                    </bdi>
                  </>
                )}
              </span>
            </button>
          )
        ) : null}

        {isHost ? (
          <div className="stack-sm">
            <div
              className={`card stack-xs ${slideReadiness.allReady ? 'card-soft-mint' : 'card-soft'}`}
              style={{ padding: '12px 14px' }}
              data-testid="host-slide-readiness-status"
            >
              <div className="row-between row-wrap" style={{ gap: 8 }}>
                <span className="small" style={{ fontWeight: 800 }}>
                  {tr('📖 Storyline Reader Progress', '📖 تقدّم قراءة القصة')}
                </span>
                <span className="badge-pill" style={{ fontWeight: 800 }}>
                  <bdi dir="ltr" className="mono tabular-nums">
                    {slideReadiness.readyCount} / {slideReadiness.totalPlayers}
                  </bdi>{' '}
                  {tr('finished reading', 'أنهوا القراءة')}
                </span>
              </div>
              {slideReadiness.totalPlayers > 0 ? (
                <div className="progress-track" aria-hidden="true">
                  <div
                    className="progress-fill"
                    style={{
                      width: `${Math.min(
                        100,
                        Math.round((slideReadiness.readyCount / slideReadiness.totalPlayers) * 100)
                      )}%`,
                    }}
                  />
                </div>
              ) : null}
              {slideReadiness.allReady ? (
                <div
                  className="row-between row-wrap"
                  data-testid="host-all-readers-ready"
                  style={{ gap: 6 }}
                >
                  <span className="small" style={{ fontWeight: 800 }}>
                    {tr(
                      '✓ All players finished reading! Ready for the next item.',
                      '✓ جميع اللاعبين أنهوا القراءة! جاهزون للعنصر التالي.'
                    )}
                  </span>
                  {!isArabic ? (
                    <span className="xs arabic-text" dir="rtl" style={{ fontWeight: 700 }}>
                      جميع اللاعبين أنهوا القراءة!
                    </span>
                  ) : null}
                </div>
              ) : (
                <span className="xs muted">
                  {slideReadiness.totalPlayers === 0
                    ? tr(
                        'Share the room PIN or advance whenever you are ready.',
                        'شارك رمز الغرفة أو انتقل للعنصر التالي عندما تكون جاهزاً.'
                      )
                    : tr(
                        `${slideReadiness.pendingCount} contender(s) still reading — you can wait for them or proceed anytime.`,
                        `لا يزال ${slideReadiness.pendingCount} متسابق يقرأ — يمكنك الانتظار أو المتابعة في أي وقت.`
                      )}
                </span>
              )}
            </div>

            <div className="row-wrap">
              {room.currentQuestionIndex + 1 < room.questions.length ? (
                <button
                  type="button"
                  className={`btn ${slideReadiness.allReady ? 'btn-mint' : 'btn-primary'}`}
                  data-testid="host-slide-next-btn"
                  style={{ minHeight: 48 }}
                  onClick={onSlideNext}
                >
                  {room.isStoryline
                    ? tr(
                        `Continue Story (Item ${room.currentQuestionIndex + 2}) ${arrow}`,
                        `متابعة القصة (عنصر ${room.currentQuestionIndex + 2}) ${arrow}`
                      )
                    : tr(
                        `Continue to Item ${room.currentQuestionIndex + 2} ${arrow}`,
                        `المتابعة إلى العنصر ${room.currentQuestionIndex + 2} ${arrow}`
                      )}
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-mint"
                  data-testid="host-slide-next-btn"
                  style={{ minHeight: 48 }}
                  onClick={onSlidePodium}
                >
                  {tr('🏆 Show Final Podium', '🏆 عرض المنصّة النهائية')}
                </button>
              )}
            </div>
          </div>
        ) : null}
      </div>
    );
  }

  const limitSec = Math.max(1, resolveQuestionLimitSec(q, DifficultyLevel.MEDIUM));
  const pct = Math.max(0, Math.min(100, Math.round((roomTimeLeft / limitSec) * 100)));
  const urgencyClass = roomTimeLeft <= 5 || pct <= 25 ? 'is-urgent' : pct <= 50 ? 'is-warning' : '';

  return (
    <div
      key={`room-question-${room.currentQuestionIndex}`}
      dir={isArabic ? 'rtl' : 'ltr'}
      className={`card stack-md stage-enter ${isArabic ? 'arabic-text' : ''}`}
    >
      <div className="row-between row-wrap">
        <div className="row-wrap">
          <span className="small" style={{ fontWeight: 800 }}>
            {tr('Item ', 'عنصر ')}
            <bdi dir="ltr" className="mono tabular-nums">
              {room.currentQuestionIndex + 1} / {room.questions.length}
            </bdi>
          </span>
          <span className={`quiz-type-badge ${typeMeta.badgeClass}`}>
            {typeMeta.icon} {typeMeta.label}
          </span>
        </div>
        <div className="row-wrap" style={{ gap: 8 }}>
          <span className="badge-pill">
            <bdi dir="ltr" className="mono tabular-nums">
              {answeredCount}/{players.length}
            </bdi>{' '}
            {tr('answered', 'أجابوا')}
          </span>
          {room.paused ? (
            <span className="quiz-pause-pill" data-testid="room-paused-badge">
              {tr('⏸ PAUSED', '⏸ متوقف مؤقتاً')}
            </span>
          ) : null}
          <span dir="ltr" className="mono badge-pill tabular-nums" style={{ fontWeight: 800 }}>
            ⏱ {roomTimeLeft}s
          </span>
        </div>
      </div>

      <div
        className="quiz-countdown-track"
        role="progressbar"
        aria-label={tr('Question countdown timer', 'مؤقّت السؤال')}
        aria-valuemin={0}
        aria-valuemax={limitSec}
        aria-valuenow={Math.max(0, Math.min(limitSec, roomTimeLeft))}
        data-testid="room-countdown-progress"
      >
        <div
          className={`quiz-countdown-fill ${urgencyClass} ${room.paused ? 'is-paused' : ''}`}
          style={{ width: `${pct}%` }}
        />
      </div>

      {isHost ? (
        <div className="row-wrap" style={{ gap: 8 }} data-testid="room-host-controls">
          <button
            type="button"
            className={`btn btn-sm ${room.paused ? 'btn-mint' : 'btn-outline'}`}
            data-testid="room-pause-toggle-btn"
            aria-pressed={Boolean(room.paused)}
            onClick={onTogglePause}
          >
            {room.paused ? tr('▶ Resume Quiz', '▶ استئناف') : tr('⏸ Pause Quiz', '⏸ إيقاف مؤقت')}
          </button>
          <button
            type="button"
            dir="ltr"
            className="btn btn-outline btn-sm mono"
            data-testid="room-extend-timer-btn"
            onClick={onExtendTimer}
          >
            +10s
          </button>
          <button
            type="button"
            className={`btn btn-sm ${room.locked ? 'btn-amber' : 'btn-outline'}`}
            data-testid="room-lock-toggle-btn"
            aria-pressed={Boolean(room.locked)}
            onClick={onToggleLock}
          >
            {room.locked ? tr('🔒 Unlock', '🔒 فتح') : tr('🔓 Lock', '🔓 قفل')}
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            data-testid="room-reveal-now-btn"
            onClick={onRevealNow}
          >
            {isPoll
              ? tr(`Reveal Poll Results ${arrow}`, `كشف نتائج التصويت ${arrow}`)
              : tr(`Reveal Answer ${arrow}`, `كشف الإجابة ${arrow}`)}
          </button>
        </div>
      ) : null}

      {room.paused ? (
        <div
          className="card card-soft-amber row-between row-wrap"
          style={{ padding: 12 }}
          data-testid="room-paused-banner"
        >
          <span className="small" style={{ fontWeight: 700 }}>
            {tr(
              '⏸ Quiz paused by host — timer and answer submissions are frozen.',
              '⏸ تم إيقاف الاختبار مؤقتاً من قِبل المضيف.'
            )}
          </span>
          {isHost ? (
            <button
              type="button"
              className="btn btn-mint btn-sm"
              onClick={onTogglePause}
            >
              {tr('▶ Resume Quiz', '▶ استئناف')}
            </button>
          ) : null}
        </div>
      ) : null}

      <h2
        dir={resolveTextDirection(q.prompt)}
        className={`section-title bidi-auto ${hasArabicChars(q.prompt) ? 'arabic-text' : ''}`}
        style={{ margin: 0 }}
      >
        <FormattedText text={q.prompt} />
      </h2>

      {renderQuestionMedia(q)}

      {isTypeQ ? (
        <form onSubmit={onSubmitTypeAnswer} className="type-answer-stage">
          <label htmlFor="room-type-answer-input" className="field-label" style={{ margin: 0 }}>
            {tr('Type your short exact answer:', 'اكتب إجابتك القصيرة:')}
          </label>
          <div className="row-wrap">
            <input
              id="room-type-answer-input"
              type="text"
              dir="auto"
              disabled={!canSubmitRoomAnswer}
              className="field flex-1"
              style={{ minWidth: 180 }}
              value={roomTypedAnswer}
              onChange={(e) => onChangeTypedAnswer(e.target.value)}
              placeholder={
                roomPaused
                  ? tr('Quiz paused by host...', 'الاختبار متوقف مؤقتاً...')
                  : tr('Type answer here...', 'اكتب الإجابة هنا...')
              }
            />
            <button
              type="submit"
              className="btn btn-primary"
              disabled={!canSubmitRoomAnswer || !roomTypedAnswer.trim()}
            >
              {tr(`Submit Answer ${arrow}`, `إرسال الإجابة ${arrow}`)}
            </button>
          </div>
        </form>
      ) : isTfQ ? (
        <div className="tf-duel-grid" key={`room-tf-${room.currentQuestionIndex}`}>
          {q.options.slice(0, 2).map((opt, idx) => (
            <button
              key={`room-tf-${room.currentQuestionIndex}-${idx}`}
              type="button"
              dir={resolveTextDirection(opt)}
              disabled={!canSubmitRoomAnswer}
              onClick={(e) => {
                e.currentTarget.blur();
                onSelectOption(idx);
              }}
              className={`tf-tile ${idx === 0 ? 'tf-tile-true' : 'tf-tile-false'} ${
                hasArabicChars(opt) ? 'arabic-text' : 'bidi-auto'
              } ${!canSubmitRoomAnswer && selectedOptionIndex !== idx ? 'dimmed' : ''} ${
                selectedOptionIndex === idx ? 'selected-ring' : ''
              }`}
            >
              <span className="tf-tile-badge" aria-hidden="true">
                {idx === 0 ? '✓' : '✕'}
              </span>
              <span>{opt}</span>
            </button>
          ))}
        </div>
      ) : (
        <div className="kahoot-grid" key={`room-q-${room.currentQuestionIndex}`}>
          {q.options.map((opt, idx) => (
            <button
              key={`room-${room.currentQuestionIndex}-${idx}`}
              type="button"
              dir={resolveTextDirection(opt)}
              disabled={!canSubmitRoomAnswer}
              onClick={(e) => {
                e.currentTarget.blur();
                onSelectOption(idx);
              }}
              className={`kahoot-tile c-${idx % 4} ${hasArabicChars(opt) ? 'arabic-text' : 'bidi-auto'} ${
                !canSubmitRoomAnswer && selectedOptionIndex !== idx ? 'dimmed' : ''
              } ${selectedOptionIndex === idx ? 'selected-ring' : ''}`}
            >
              <span className="kahoot-shape-badge" aria-hidden="true">
                {kahootShapes[idx % 4]}
              </span>
              <span>{opt}</span>
            </button>
          ))}
        </div>
      )}

      {hasAnsweredCurrent ? (
        <div className="card card-soft-primary" style={{ padding: 12 }}>
          <span className="small" style={{ fontWeight: 700 }}>
            {isPoll
              ? tr(
                  'Vote recorded! Auto-reveals when everyone answers or time hits 0s.',
                  'تم تسجيل تصويتك! تُعرض النتائج تلقائياً عند انتهاء الجميع أو الوقت.'
                )
              : tr(
                  'Answer locked in! Auto-reveals when everyone answers or time hits 0s.',
                  'تم تثبيت إجابتك! تُكشف الإجابة تلقائياً عند انتهاء الجميع أو الوقت.'
                )}
          </span>
        </div>
      ) : isHost && !amIJoinedPlayer && !roomPaused ? (
        <div className="card card-soft-primary" style={{ padding: 12 }}>
          <span className="small" style={{ fontWeight: 700 }}>
            {isArabic ? (
              <>
                بانتظار المتسابقين (<bdi dir="ltr" className="mono tabular-nums">{answeredCount}/{players.length}</bdi>) — تُكشف الإجابة تلقائياً عند انتهاء الجميع أو الوقت.
              </>
            ) : (
              `Waiting for contenders (${answeredCount}/${players.length}) — auto-reveals when everyone answers or timer hits 0s.`
            )}
          </span>
        </div>
      ) : null}
    </div>
  );
};
