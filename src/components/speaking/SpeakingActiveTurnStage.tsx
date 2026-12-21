import React, { useMemo, useState } from 'react';
import {
  CATEGORY_LABELS,
  CATEGORY_LABELS_AR,
  LiveVoiceAnalysis,
  SPEAKING_GOAL_OPTIONS,
  SpeakingChallenge,
  SpeakingCompetitor,
  TargetWordValidation,
  getSpeakingMilestoneTier,
} from '../../utils/speakingCompetition';
import { buildSentenceStarters } from '../../utils/speakingCoaching';
import { resolveTextDirection } from '../../utils/gameLogic';
import type { LiveSpeechSnapshot } from '../../services/speechMedia';
import { ttsSpeaker } from '../../services/speechMedia';

export interface SpeakingActiveTurnStageProps {
  isArabic: boolean;
  roundNumber: number;
  totalRounds: number;
  playerTurnIdx: number;
  playersCount: number;
  activePlayer: SpeakingCompetitor;
  timeLeftSec: number;
  timerRunning: boolean;
  currentChallenge: SpeakingChallenge;
  showArabicCue: boolean;
  selectedTargetWords: string[];
  validationByWord: Map<string, TargetWordValidation>;
  duelLiveAnalysis: LiveVoiceAnalysis;
  speechEngineSupported: boolean;
  speechSnapshot: LiveSpeechSnapshot;
  listening: boolean;
  micBands: number[];
  milestoneGoal: number;
  transcript: string;
  goalTierLabels: Record<number, string>;
  goalTierLabelsAr: Record<number, string>;
  onToggleTimer: () => void;
  onRerollScenario: () => void;
  onSelectAllWords: () => void;
  onToggleTargetWord: (word: string) => void;
  onSetMilestoneGoal: (goal: number) => void;
  onOpenCelebration: () => void;
  onTranscriptChange: (val: string) => void;
  onToggleMic: () => void;
  onSubmitTurn: () => void;
}

export const SpeakingActiveTurnStage: React.FC<SpeakingActiveTurnStageProps> = ({
  isArabic,
  roundNumber,
  totalRounds,
  playerTurnIdx,
  playersCount,
  activePlayer,
  timeLeftSec,
  timerRunning,
  currentChallenge,
  showArabicCue,
  selectedTargetWords,
  validationByWord,
  duelLiveAnalysis,
  speechEngineSupported,
  speechSnapshot,
  listening,
  micBands,
  milestoneGoal,
  transcript,
  goalTierLabels,
  goalTierLabelsAr,
  onToggleTimer,
  onRerollScenario,
  onSelectAllWords,
  onToggleTargetWord,
  onSetMilestoneGoal,
  onOpenCelebration,
  onTranscriptChange,
  onToggleMic,
  onSubmitTurn,
}) => {
  const [showStarters, setShowStarters] = useState(false);

  const starters = useMemo(
    () =>
      buildSentenceStarters({
        category: currentChallenge.category,
        targetWords: currentChallenge.targetWords,
      }),
    [currentChallenge.category, currentChallenge.targetWords]
  );

  const handleInsertStarter = (insertText: string) => {
    const trimmed = transcript.trimEnd();
    const next = trimmed ? `${trimmed} ${insertText}` : insertText;
    onTranscriptChange(next);
  };

  return (
    <div className="stack-md" dir={isArabic ? 'rtl' : 'ltr'} data-testid="speaking-active-turn">
      <div className="speaker-turn-banner row-between row-wrap">
        <div className="stack-xs" style={{ gap: 2 }}>
          <span className="xs" style={{ opacity: 0.88, fontWeight: 800 }}>
            {isArabic ? (
              <>
                الجولة <bdi dir="ltr">{roundNumber}/{totalRounds}</bdi> · المتحدث{' '}
                <bdi dir="ltr">{playerTurnIdx + 1}/{playersCount}</bdi>
              </>
            ) : (
              `ROUND ${roundNumber} OF ${totalRounds} · SPEAKER ${playerTurnIdx + 1} OF ${playersCount}`
            )}
          </span>
          <h2 className="display-title" style={{ color: '#FFFFFF', margin: 0 }}>
            {isArabic ? (
              <>
                دور <bdi dir={resolveTextDirection(activePlayer.name)}>{activePlayer.name}</bdi>
              </>
            ) : (
              `${activePlayer.name}'s Turn`
            )}
          </h2>
        </div>
        <div className="row" style={{ gap: 10 }}>
          <span
            className="mono tabular-nums"
            dir="ltr"
            style={{
              fontSize: '1.45rem',
              fontWeight: 900,
              padding: '6px 14px',
              borderRadius: 12,
              background: 'rgba(255,255,255,0.2)',
              color: '#FFFFFF',
            }}
          >
            {timeLeftSec}s
          </span>
          <button
            type="button"
            className={`btn btn-sm ${isArabic ? 'arabic-text' : ''}`}
            style={{
              background: 'rgba(255,255,255,0.22)',
              color: '#FFFFFF',
              border: '1px solid rgba(255,255,255,0.42)',
            }}
            onClick={onToggleTimer}
          >
            {timerRunning
              ? isArabic ? '⏸ إيقاف مؤقت' : '⏸ Pause'
              : isArabic ? '▶ تشغيل المؤقت' : '▶ Timer'}
          </button>
        </div>
      </div>

      {/* Random Topic & Scenario Card */}
      <section className="card stack-sm" data-testid="active-speaking-prompt">
        <div className="row-between row-wrap">
          <div className="stack-xs" style={{ gap: 2 }}>
            <span className="xs muted" style={{ fontWeight: 800 }}>
              {isArabic
                ? CATEGORY_LABELS_AR[currentChallenge.category] || CATEGORY_LABELS[currentChallenge.category]
                : CATEGORY_LABELS[currentChallenge.category]}{' '}
              · <bdi dir="ltr">{currentChallenge.cefrLevel}</bdi>
            </span>
            <h3 className="section-title" style={{ margin: 0 }} dir={resolveTextDirection(currentChallenge.title)}>
              {currentChallenge.title}
            </h3>
          </div>
          <div className="row-wrap" style={{ gap: 6 }}>
            <button
              type="button"
              className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
              onClick={() =>
                ttsSpeaker.speak(`${currentChallenge.topicPrompt} ${currentChallenge.scenarioTwist}`, {
                  lang: 'en-US',
                  rate: 0.96,
                })
              }
            >
              {isArabic ? '🔊 استماع' : '🔊 Listen'}
            </button>
            <button
              type="button"
              className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
              title={isArabic ? 'استماع بطيء' : 'Slow US audio (0.72x)'}
              onClick={() =>
                ttsSpeaker.speak(`${currentChallenge.topicPrompt} ${currentChallenge.scenarioTwist}`, {
                  lang: 'en-US',
                  rate: 0.72,
                })
              }
            >
              🐢 <bdi dir="ltr">0.72×</bdi>
            </button>
            <button
              type="button"
              className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
              onClick={onRerollScenario}
              data-testid="reroll-turn-scenario-btn"
            >
              {isArabic ? '🎲 سيناريو جديد' : '🎲 Re-roll'}
            </button>
          </div>
        </div>

        <p dir="ltr" style={{ margin: 0, fontWeight: 600 }}>{currentChallenge.topicPrompt}</p>
        <div className="card card-soft-amber small" dir="ltr" style={{ padding: 12, fontWeight: 700 }}>
          {currentChallenge.scenarioTwist}
        </div>
        {showArabicCue ? (
          <p className="small muted arabic-text" dir="rtl" style={{ margin: 0 }}>
            {currentChallenge.arabicCue}
          </p>
        ) : null}

        {/* Interactive Sentence Starters & Coaching Hints */}
        <div className="stack-xs">
          <button
            type="button"
            className={`chip ${showStarters ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
            style={{ alignSelf: 'flex-start' }}
            aria-expanded={showStarters}
            onClick={() => setShowStarters((v) => !v)}
            data-testid="speaking-starters-toggle"
          >
            {showStarters
              ? isArabic ? '💡 إخفاء بدايات الجمل المقترحة' : '💡 Hide Sentence Starters'
              : isArabic ? '💡 تحتاج فكرة؟ بدايات جمل مساعدة' : '💡 Stuck? Show Sentence Starters'}
          </button>
          {showStarters ? (
            <div className="speaking-starters-grid" data-testid="speaking-starters-panel">
              {starters.map((st, idx) => (
                <button
                  key={idx}
                  type="button"
                  className="speaking-starter-card"
                  onClick={() => handleInsertStarter(st.insertText)}
                  data-testid={`speaking-starter-${idx}`}
                >
                  <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 800 }}>
                    {isArabic ? st.labelAr : st.labelEn} · +
                  </span>
                  <span className="small ltr-text" dir="ltr">
                    &ldquo;{st.insertText.trim()}...&rdquo;
                  </span>
                </button>
              ))}
            </div>
          ) : null}
        </div>

        {/* Selectable Target Words + Real-Time Phonetic Validation */}
        <div className="stack-xs">
          <div className="row-between row-wrap">
            <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 700 }}>
              {isArabic ? (
                <>
                  كلمات النطق المستهدفة (<bdi dir="ltr">{duelLiveAnalysis.matchedCount}/{duelLiveAnalysis.selectedWords.length}</bdi> مطابقة
                  {duelLiveAnalysis.closeCount > 0 ? (
                    <> · <bdi dir="ltr">{duelLiveAnalysis.closeCount}</bdi> قريبة</>
                  ) : null}
                  ):
                </>
              ) : (
                `Target Words to Validate (${duelLiveAnalysis.matchedCount}/${duelLiveAnalysis.selectedWords.length} matched${duelLiveAnalysis.closeCount > 0 ? ` · ${duelLiveAnalysis.closeCount} close` : ''}):`
              )}
            </span>
            <button
              type="button"
              className={`btn btn-ghost btn-sm ${isArabic ? 'arabic-text' : ''}`}
              style={{ minHeight: 30, padding: '2px 8px' }}
              onClick={onSelectAllWords}
            >
              {isArabic ? 'تحديد الكل' : 'Select All'}
            </button>
          </div>
          <div className="target-word-grid" dir="ltr" data-testid="target-words-selector">
            {currentChallenge.targetWords.map((w) => {
              const isSelected = selectedTargetWords.includes(w);
              const validation = validationByWord.get(w);
              const statusClass =
                isSelected && validation
                  ? `status-${validation.status}`
                  : '';
              return (
                <div
                  key={w}
                  className={`target-word-item ${isSelected ? 'is-selected' : 'is-muted'} ${statusClass}`}
                  data-testid={`target-word-${w}`}
                >
                  <button
                    type="button"
                    className="target-word-toggle"
                    aria-pressed={isSelected}
                    onClick={() => onToggleTargetWord(w)}
                  >
                    <span>
                      {!isSelected
                        ? '+'
                        : validation?.status === 'MATCHED'
                        ? '✓'
                        : validation?.status === 'CLOSE'
                        ? '~'
                        : '○'}
                    </span>
                    <span>{w}</span>
                    {isSelected && validation?.status === 'MATCHED' ? (
                      <span className="xs mono tabular-nums">
                        {validation.similarityPct}%
                      </span>
                    ) : isSelected && validation?.status === 'CLOSE' && validation.heardAs ? (
                      <span className="xs muted">
                        ({validation.heardAs})
                      </span>
                    ) : null}
                  </button>
                  <button
                    type="button"
                    className="target-word-tts"
                    aria-label={isArabic ? `نطق ${w}` : `Pronounce ${w}`}
                    onClick={() => ttsSpeaker.speak(w, { lang: 'en-US', rate: 0.95 })}
                  >
                    🔊
                  </button>
                  <button
                    type="button"
                    className="target-word-replay-slow"
                    aria-label={isArabic ? `نطق ${w} ببطء` : `Pronounce ${w} slowly`}
                    onClick={() => ttsSpeaker.speak(w, { lang: 'en-US', rate: 0.72 })}
                  >
                    🐢 0.72x
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Real-Time Voice-to-Text Pronunciation Analysis Layer */}
      <section className="card stack-sm" data-testid="voice-analysis-panel">
        <div className="row-between row-wrap">
          <div className="stack-xs" style={{ gap: 2 }}>
            <h3 className={`card-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
              {isArabic ? '🎙️ مختبر تحليل النطق المباشر' : '🎙️ Real-Time Voice-to-Text Pronunciation Lab'}
            </h3>
            <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
              {listening
                ? isArabic
                  ? 'الميكروفون يلتقط صوتك ويحلّل النطق مباشرةً الآن'
                  : 'Web Speech API actively capturing & validating pronunciation live'
                : speechEngineSupported
                ? isArabic
                  ? 'التعرّف الصوتي جاهز — اضغط تشغيل الميكروفون أو اكتب للتحقق المباشر'
                  : 'Web Speech API ready — tap Start Microphone or type to run live validation'
                : isArabic
                ? 'محلّل النطق جاهز — اكتب أو أملِ إجابتك للتقييم الفوري'
                : 'Live speech validation ready — type or dictate to score pronunciation in real time'}
            </span>
          </div>
          <span className={`badge-pill ${listening ? 'card-soft-secondary' : 'card-soft-primary'} mono`}>
            {listening
              ? isArabic ? '● بث مباشر' : '● LIVE MIC'
              : speechEngineSupported
              ? 'WEB SPEECH API'
              : isArabic ? 'محلّل فوري' : 'INSTANT ANALYZER'}
          </span>
        </div>

        <div className="row-between row-wrap">
          <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 700 }}>
            {isArabic ? 'هدف الإنجاز:' : 'Milestone Goal:'}
          </span>
          <div className="row-wrap" style={{ gap: 6 }}>
            {SPEAKING_GOAL_OPTIONS.map((goalOpt) => (
              <button
                key={goalOpt}
                type="button"
                className={`chip ${milestoneGoal === goalOpt ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
                onClick={() => onSetMilestoneGoal(goalOpt)}
                data-testid={`speaking-goal-${goalOpt}`}
              >
                {isArabic
                  ? goalTierLabelsAr[goalOpt] || `${goalOpt} كلمات`
                  : goalTierLabels[goalOpt] || `${goalOpt} Words`}
              </button>
            ))}
          </div>
        </div>

        <div className="voice-waveform" aria-hidden="true" data-testid="voice-waveform">
          {micBands.map((band, idx) => {
            const effective = listening
              ? Math.max(0.14, band)
              : transcript.trim()
              ? 0.22 + ((idx % 3) * 0.14)
              : 0.14 + ((idx % 2) * 0.08);
            return (
              <div
                key={idx}
                className="voice-wave-bar"
                style={{ height: `${Math.max(4, Math.round(effective * 24))}px` }}
              />
            );
          })}
        </div>

        <div className="pronunciation-lab">
          <div className="kpi-strip">
            <div className="kpi-cell" style={{ background: 'var(--surface)' }}>
              <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
                {isArabic ? 'النطق' : 'Pronunciation'}
              </span>
              <strong className="section-title mono tabular-nums" dir="ltr" data-testid="live-pronunciation-pct">
                {duelLiveAnalysis.pronunciationAccuracyPct}%
              </strong>
            </div>
            <div className="kpi-cell" style={{ background: 'var(--surface)' }}>
              <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
                {isArabic ? 'كلمات مطابقة' : 'Words Validated'}
              </span>
              <strong className="section-title mono tabular-nums" dir="ltr" data-testid="live-words-validated">
                {duelLiveAnalysis.matchedCount}/{duelLiveAnalysis.selectedWords.length}
              </strong>
            </div>
            <div className="kpi-cell" style={{ background: 'var(--surface)' }}>
              <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
                {isArabic ? 'سرعة الطلاقة' : 'Fluency Pace'}
              </span>
              <strong className="section-title mono tabular-nums" dir="ltr">
                {duelLiveAnalysis.wpm} WPM
              </strong>
            </div>
            <div className="kpi-cell" style={{ background: 'var(--surface)' }}>
              <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
                {isArabic ? 'النتيجة المتوقعة' : 'Projected Score'}
              </span>
              <strong className="section-title mono tabular-nums" dir="ltr" data-testid="live-projected-score">
                {duelLiveAnalysis.projectedScore}/100
              </strong>
            </div>
          </div>

          <div className="stack-xs">
            <div className="row-between">
              <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 700 }}>
                {isArabic ? 'مقياس دقة النطق' : 'Pronunciation Match Meter'}
              </span>
              <span className="xs mono tabular-nums muted">
                {duelLiveAnalysis.speechConfidencePct !== null
                  ? isArabic
                    ? <>ثقة التعرّف <bdi dir="ltr">{duelLiveAnalysis.speechConfidencePct}%</bdi></>
                    : `ASR Confidence ${duelLiveAnalysis.speechConfidencePct}%`
                  : isArabic
                  ? <><bdi dir="ltr">{duelLiveAnalysis.wordCount}</bdi> كلمة ملتقطة</>
                  : `${duelLiveAnalysis.wordCount} words captured`}
              </span>
            </div>
            <div className="progress-track">
              <div
                className="progress-fill mint"
                style={{ width: `${duelLiveAnalysis.pronunciationAccuracyPct}%` }}
              />
            </div>
          </div>

          {speechSnapshot.interimText ? (
            <div className="live-interim-box">
              <span className="xs muted" style={{ fontWeight: 800 }}>
                {isArabic ? 'التقاط مؤقت: ' : 'INTERIM CAPTURE: '}
              </span>
              <span dir="auto">{speechSnapshot.interimText}</span>
            </div>
          ) : null}

          <div className="small" dir={resolveTextDirection(duelLiveAnalysis.liveCoachCue)} style={{ fontWeight: 600 }} data-testid="live-coach-cue">
            💡 {duelLiveAnalysis.liveCoachCue}
          </div>

          {duelLiveAnalysis.matchedCount >= milestoneGoal ? (
            <div className="lab-milestone-banner" data-testid="duel-lab-milestone-banner">
              <span className="small" style={{ fontWeight: 800 }}>
                {isArabic ? (
                  <>
                    <bdi dir="ltr">{duelLiveAnalysis.matchedCount}/{milestoneGoal}</bdi> كلمات مطابقة — إنجاز{' '}
                    {getSpeakingMilestoneTier(milestoneGoal, duelLiveAnalysis.pronunciationAccuracyPct)}!
                  </>
                ) : (
                  `${duelLiveAnalysis.matchedCount}/${milestoneGoal} Target Words Matched — ${getSpeakingMilestoneTier(milestoneGoal, duelLiveAnalysis.pronunciationAccuracyPct)} Milestone!`
                )}
              </span>
              <button
                type="button"
                className={`btn btn-mint btn-sm whitespace-nowrap shrink-0 ${isArabic ? 'arabic-text' : ''}`}
                onClick={onOpenCelebration}
              >
                {isArabic ? 'عرض الاحتفال' : 'View Celebration'}
              </button>
            </div>
          ) : null}
        </div>

        <textarea
          dir="auto"
          className="field"
          rows={4}
          value={transcript}
          onChange={(e) => onTranscriptChange(e.target.value)}
          placeholder={
            isArabic
              ? `تحدّث عبر الميكروفون أو اكتب إجابة ${activePlayer.name}...`
              : `Speak into your microphone or type ${activePlayer.name}'s response...`
          }
          aria-label={isArabic ? 'نص منافسة المحادثة' : 'Speaking competition transcript'}
          data-testid="speaking-transcript-input"
        />
        <div className="row-between row-wrap">
          <div className="row-wrap" style={{ gap: 6 }}>
            <button
              type="button"
              className={`btn ${listening ? 'btn-secondary' : 'btn-outline'} ${isArabic ? 'arabic-text' : ''}`}
              onClick={onToggleMic}
            >
              {listening
                ? isArabic ? '⏹ إيقاف الميكروفون' : '⏹ Stop Microphone'
                : isArabic ? '🎤 تشغيل الميكروفون' : '🎤 Start Microphone'}
            </button>
            {transcript.trim() ? (
              <button
                type="button"
                className={`btn btn-ghost btn-sm ${isArabic ? 'arabic-text' : ''}`}
                onClick={() => onTranscriptChange('')}
              >
                {isArabic ? 'مسح' : 'Clear'}
              </button>
            ) : null}
          </div>
          <button
            type="button"
            className={`btn btn-primary ${isArabic ? 'arabic-text' : ''}`}
            onClick={onSubmitTurn}
            data-testid="submit-speaking-turn-btn"
          >
            {isArabic ? 'إرسال وتقييم الدور ←' : 'Submit & Score Turn →'}
          </button>
        </div>
      </section>
    </div>
  );
};
