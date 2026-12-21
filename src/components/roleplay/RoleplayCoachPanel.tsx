import React, { useMemo } from 'react';
import type { SpeechEvaluationResult } from '../../types';
import { computeWordDiff, getRoleplayStars } from '../../utils/speakingCoaching';
import { ttsSpeaker } from '../../services/speechMedia';
import { resolveTextDirection } from '../../utils/gameLogic';

export interface RoleplayCoachPanelProps {
  isArabic: boolean;
  targetLine: string;
  targetLineIndex: number;
  totalLines: number;
  practicedLineIndices: number[];
  scenarioBestScore: number;
  spokenText: string;
  listening: boolean;
  micLevel: number;
  evaluating: boolean;
  evalResult: SpeechEvaluationResult | null;
  onSpokenTextChange: (val: string) => void;
  onToggleMic: () => void;
  onEvaluate: () => void;
  onRetryLine: () => void;
  onNextLine: () => void;
  onReplayScene: () => void;
  onTriggerTwist?: () => void;
  onGoSpeakingClash: () => void;
}

export const RoleplayCoachPanel: React.FC<RoleplayCoachPanelProps> = ({
  isArabic,
  targetLine,
  targetLineIndex,
  totalLines,
  practicedLineIndices,
  scenarioBestScore,
  spokenText,
  listening,
  micLevel,
  evaluating,
  evalResult,
  onSpokenTextChange,
  onToggleMic,
  onEvaluate,
  onRetryLine,
  onNextLine,
  onReplayScene,
  onTriggerTwist,
  onGoSpeakingClash,
}) => {
  const tr = (en: string, ar: string) => (isArabic ? ar : en);

  const wordDiff = useMemo(() => {
    if (!evalResult || !targetLine) return [];
    return computeWordDiff(targetLine, spokenText);
  }, [evalResult, spokenText, targetLine]);

  const missedOrClose = useMemo(
    () => wordDiff.filter((t) => t.status !== 'MATCHED'),
    [wordDiff]
  );

  const scenePct = totalLines > 0
    ? Math.min(100, Math.round((practicedLineIndices.length / totalLines) * 100))
    : 0;
  const sceneDone = totalLines > 0 && practicedLineIndices.length >= totalLines;
  const starsEarned = getRoleplayStars(scenarioBestScore);

  return (
    <section
      className="card stack-sm"
      dir={isArabic ? 'rtl' : 'ltr'}
      data-testid="roleplay-coach-panel"
    >
      <div className="row-between row-wrap" style={{ gap: 8 }}>
        <h3 className={`card-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
          {tr('Speaking & Pronunciation Coach', 'مدرّب المحادثة والنطق')}
        </h3>
        <div className="row" style={{ gap: 8 }}>
          <span className="arcade-card-stars" aria-label={`${starsEarned} of 3 stars`}>
            {[0, 1, 2].map((i) => (
              <span key={i} className={i < starsEarned ? 'is-lit' : 'is-dim'}>
                ★
              </span>
            ))}
          </span>
          <span className="xs muted mono" dir="ltr">
            {practicedLineIndices.length}/{totalLines}
          </span>
        </div>
      </div>

      {/* Scene completion meter */}
      <div className="rp-scene-progress" aria-label={tr('Scene progress', 'تقدّم المشهد')}>
        <div
          className="arcade-mini-fill"
          style={{ transform: `scaleX(${Math.max(0.02, scenePct / 100)})` }}
        />
      </div>

      <div className="row-between row-wrap" style={{ gap: 8 }}>
        <p className="small muted" style={{ margin: 0, flex: '1 1 220px' }}>
          <strong className={isArabic ? 'arabic-text' : ''}>
            {tr('Target line:', 'الجملة المستهدفة:')}
          </strong>{' '}
          <span
            dir="ltr"
            className="ltr-text"
            style={{ display: 'inline-block', maxWidth: '100%' }}
          >
            &ldquo;{targetLine}&rdquo;
          </span>
        </p>
        <div className="row" style={{ gap: 6 }}>
          <button
            type="button"
            className="btn-icon"
            style={{ width: 34, height: 34, minWidth: 34, minHeight: 34, padding: 0 }}
            aria-label={tr('Listen to target line', 'استمع للجملة المستهدفة')}
            onClick={() => ttsSpeaker.speak(targetLine, { lang: 'en-US', rate: 0.96 })}
          >
            🔊
          </button>
          <button
            type="button"
            dir="ltr"
            className="chip"
            style={{ minHeight: 32, padding: '2px 9px' }}
            aria-label={tr('Listen slowly to target line', 'استمع ببطء للجملة المستهدفة')}
            onClick={() => ttsSpeaker.speak(targetLine, { lang: 'en-US', rate: 0.72 })}
          >
            🐢 <span className="mono xs">0.72×</span>
          </button>
        </div>
      </div>

      <div className="mic-meter" aria-hidden="true">
        <div
          className="mic-meter-bar"
          style={{ width: `${Math.round(micLevel * 100)}%` }}
        />
      </div>

      <textarea
        dir="auto"
        className="field"
        rows={3}
        value={spokenText}
        onChange={(e) => onSpokenTextChange(e.target.value)}
        placeholder={tr(
          'Tap Start Microphone or type what you spoke to get word-by-word coaching...',
          'اضغط تشغيل الميكروفون أو اكتب ما قلته للحصول على تقييم كل كلمة...'
        )}
        aria-label={tr('Spoken transcript', 'النص المنطوق')}
        data-testid="roleplay-spoken-input"
      />

      <div className="row-between row-wrap" style={{ gap: 8 }}>
        <button
          type="button"
          className={`btn ${listening ? 'btn-secondary' : 'btn-outline'} ${isArabic ? 'arabic-text' : ''}`}
          onClick={onToggleMic}
        >
          {listening
            ? tr('⏹ Stop Microphone', '⏹ إيقاف الميكروفون')
            : tr('🎤 Start Microphone', '🎤 تشغيل الميكروفون')}
        </button>
        <button
          type="button"
          className={`btn btn-primary ${isArabic ? 'arabic-text' : ''}`}
          disabled={evaluating}
          onClick={onEvaluate}
          data-testid="roleplay-check-delivery-btn"
        >
          {evaluating ? (
            tr('Scoring...', 'جارٍ التقييم...')
          ) : isArabic ? (
            <>تقييم الأداء <bdi dir="ltr">(5–40 XP)</bdi></>
          ) : (
            'Check Delivery (5–40 XP)'
          )}
        </button>
      </div>

      {evalResult ? (
        <div className="rp-eval-card stack-sm" data-testid="roleplay-eval-result">
          <div className="row-between row-wrap" style={{ gap: 8 }}>
            <strong className="tabular-nums">
              {isArabic ? (
                <>النتيجة: <bdi dir="ltr">{evalResult.score}%</bdi></>
              ) : (
                `Score: ${evalResult.score}%`
              )}
            </strong>
            <span className="small" dir={resolveTextDirection(evalResult.summary)}>
              {evalResult.summary}
            </span>
          </div>

          {/* Interactive Word-by-Word Pronunciation Diff */}
          {wordDiff.length > 0 ? (
            <div className="stack-xs">
              <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 700 }}>
                {tr(
                  'Tap any missed or close word to hear slow US pronunciation:',
                  'اضغط على أي كلمة فاتتك أو القريبة لسماع نطقها البطيء:'
                )}
              </span>
              <div className="rp-word-diff" dir="ltr" data-testid="roleplay-word-diff">
                {wordDiff.map((tok, i) => (
                  <button
                    key={`${tok.cleanWord}_${i}`}
                    type="button"
                    className={`rp-diff-chip is-${tok.status.toLowerCase()}`}
                    onClick={() =>
                      ttsSpeaker.speak(tok.cleanWord || tok.word, { lang: 'en-US', rate: 0.72 })
                    }
                    title={
                      tok.status === 'MATCHED'
                        ? tr('Matched! Tap to replay.', 'مطابقة! اضغط للاستماع.')
                        : tok.status === 'CLOSE'
                        ? tr('Close pronunciation — tap to hear slowly.', 'قريبة — اضغط لسماع النطق البطيء.')
                        : tr('Missed word — tap to hear slowly.', 'فاتتك — اضغط لسماع النطق البطيء.')
                    }
                  >
                    {tok.status === 'MATCHED' ? '✓ ' : tok.status === 'CLOSE' ? '~ ' : '○ '}
                    {tok.word}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          <span className="xs muted" dir={resolveTextDirection(evalResult.clarityFeedback)}>
            {evalResult.clarityFeedback}
          </span>
          <span className="xs muted" dir={isArabic ? 'rtl' : 'ltr'} style={{ display: 'flex', flexWrap: 'wrap', gap: 5, alignItems: 'baseline' }}>
            <strong className={isArabic ? 'arabic-text' : ''}>{tr('Tip:', 'نصيحة:')}</strong>
            <span dir={resolveTextDirection(evalResult.practiceTip)} style={{ unicodeBidi: 'isolate' }}>
              {evalResult.practiceTip}
            </span>
          </span>

          <div className="row-wrap" style={{ gap: 8 }}>
            {missedOrClose.length > 0 ? (
              <button
                type="button"
                className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
                onClick={onRetryLine}
              >
                {tr('↺ Retry Line', '↺ إعادة المحاولة')}
              </button>
            ) : null}
            {targetLineIndex + 1 < totalLines ? (
              <button
                type="button"
                className={`btn btn-mint btn-sm ${isArabic ? 'arabic-text' : ''}`}
                onClick={onNextLine}
                data-testid="roleplay-next-line-btn"
              >
                {tr('Next Line →', 'الجملة التالية ←')}
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* End-of-Scene Recap Banner */}
      {sceneDone ? (
        <div className="rp-recap-banner stack-xs" data-testid="roleplay-scene-recap">
          <div className="row-between row-wrap" style={{ gap: 8 }}>
            <strong className={`small ${isArabic ? 'arabic-text' : ''}`}>
              🎉 {tr('Scene Complete!', 'أنهيت المشهد بالكامل!')}
            </strong>
            <span className={`xs ${isArabic ? 'arabic-text' : 'mono'}`}>
              {isArabic ? (
                <>الأفضل <bdi dir="ltr" className="mono">{scenarioBestScore}%</bdi></>
              ) : (
                `Best ${scenarioBestScore}%`
              )}
            </span>
          </div>
          <div className="row-wrap" style={{ gap: 8 }}>
            <button
              type="button"
              className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
              onClick={onReplayScene}
            >
              {tr('🔁 Replay Scene', '🔁 إعادة المشهد')}
            </button>
            {onTriggerTwist ? (
              <button
                type="button"
                className={`btn btn-secondary btn-sm ${isArabic ? 'arabic-text' : ''}`}
                onClick={onTriggerTwist}
              >
                {tr('🎭 Try Plot Twist', '🎭 جرّب مفاجأة القصة')}
              </button>
            ) : null}
            <button
              type="button"
              className={`btn btn-primary btn-sm ${isArabic ? 'arabic-text' : ''}`}
              onClick={onGoSpeakingClash}
            >
              {tr('⚡ Play Speaking Clash', '⚡ تحدي المحادثة')}
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
};
