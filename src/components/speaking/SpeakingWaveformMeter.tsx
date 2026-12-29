import React from 'react';
import { getSpeakingMilestoneTier } from '../../utils/speakingCompetition';

export interface SpeakingWaveformMeterProps {
  micBands: number[];
  listening: boolean;
  hasTranscript: boolean;
  isArabic: boolean;
  wpm?: number;
  wordCount?: number;
  matchedCount?: number;
  milestoneGoal?: number;
  pronunciationAccuracyPct?: number;
  testId?: string;
}

export function getFluencyPaceMeta(
  wpm: number,
  wordCount: number,
  isArabic: boolean
): { key: 'idle' | 'slow' | 'ideal' | 'fast'; label: string } {
  if (wordCount < 3 || wpm <= 0) {
    return {
      key: 'idle',
      label: isArabic ? 'بانتظار صوتك' : 'Ready to listen',
    };
  }
  if (wpm < 85) {
    return {
      key: 'slow',
      label: isArabic ? 'إيقاع هادئ · زد السرعة قليلاً' : 'Warm-up pace',
    };
  }
  if (wpm <= 165) {
    return {
      key: 'ideal',
      label: isArabic ? 'إيقاع ممتاز وواضح' : 'Sweet spot pace',
    };
  }
  return {
    key: 'fast',
    label: isArabic ? 'سريع قليلاً · تمهّل' : 'Brisk pace · slow slightly',
  };
}

export const SpeakingWaveformMeter: React.FC<SpeakingWaveformMeterProps> = ({
  micBands,
  listening,
  hasTranscript,
  isArabic,
  wpm = 0,
  wordCount = 0,
  matchedCount,
  milestoneGoal,
  pronunciationAccuracyPct = 0,
  testId,
}) => {
  const paceMeta = getFluencyPaceMeta(wpm, wordCount, isArabic);
  const showGoalProgress =
    typeof matchedCount === 'number' && typeof milestoneGoal === 'number' && milestoneGoal > 0;
  const goalPct = showGoalProgress
    ? Math.min(100, Math.round((matchedCount / milestoneGoal) * 100))
    : 0;
  const reachedGoal = showGoalProgress && matchedCount >= milestoneGoal;
  const activeTier = reachedGoal
    ? getSpeakingMilestoneTier(milestoneGoal, pronunciationAccuracyPct)
    : null;

  return (
    <div className="speaking-meter-stack">
      <div className="row-between row-wrap" style={{ gap: 8 }}>
        <div
          className={`voice-waveform ${listening ? 'is-listening' : ''} ${
            hasTranscript ? 'has-signal' : ''
          }`}
          aria-hidden="true"
          data-testid={testId}
        >
          {micBands.map((band, idx) => {
            const effective = listening
              ? Math.max(0.16, band)
              : hasTranscript
              ? 0.24 + (idx % 3) * 0.14
              : 0.14 + (idx % 2) * 0.08;
            return (
              <div
                key={idx}
                className="voice-wave-bar"
                style={{
                  height: `${Math.max(4, Math.round(effective * 26))}px`,
                  animationDelay: `${idx * 70}ms`,
                }}
              />
            );
          })}
        </div>

        <span
          className={`speaking-pace-pill is-${paceMeta.key} ${isArabic ? 'arabic-text' : ''}`}
          aria-live="polite"
        >
          <span className="speaking-pace-dot" aria-hidden="true" />
          <span>{paceMeta.label}</span>
          {wordCount >= 3 && wpm > 0 ? (
            <bdi dir="ltr" className="mono tabular-nums">
              {wpm} WPM
            </bdi>
          ) : null}
        </span>
      </div>

      {showGoalProgress ? (
        <div className="speaking-goal-progress">
          <div className="row-between" style={{ gap: 8 }}>
            <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 700 }}>
              {isArabic ? (
                <>
                  التقدّم نحو الهدف (<bdi dir="ltr">{matchedCount}/{milestoneGoal}</bdi>)
                </>
              ) : (
                `Milestone progress (${matchedCount}/${milestoneGoal})`
              )}
            </span>
            <span
              className={`xs mono tabular-nums ${reachedGoal ? 'speaking-goal-hit-txt' : 'muted'}`}
              dir="ltr"
            >
              {reachedGoal && activeTier ? `★ ${activeTier}` : `${goalPct}%`}
            </span>
          </div>
          <div className="progress-track speaking-goal-track">
            <div
              className={`progress-fill ${reachedGoal ? 'mint is-goal-reached' : ''}`}
              style={{ width: `${goalPct}%` }}
            />
          </div>
        </div>
      ) : null}
    </div>
  );
};
