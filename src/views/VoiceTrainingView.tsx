import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityType } from '../types';
import { useApp } from '../context/AppContext';
import { CEFR_LEVELS } from '../utils/constants';
import { CefrBadge } from '../components/CefrBadge';
import {
  LiveSpeechSnapshot,
  SpeechInputController,
  isSpeechRecognitionAvailable,
  ttsSpeaker,
} from '../services/speechMedia';
import { useHaptics } from '../hooks/useHaptics';
import { useSoundEffects } from '../hooks/useSoundEffects';
import {
  VOICE_PENDING_DRILL_STORAGE_KEY,
  VOICE_RATE_STORAGE_KEY,
  VOICE_SPEED_PRESETS,
  VoiceAttemptEvaluation,
  VoiceAttemptRecord,
  VoiceTrainingCategory,
  VoiceTrainingDrill,
  buildVoiceDrillFromText,
  computeVoiceSessionStats,
  evaluateVoiceTrainingAttempt,
  filterVoiceDrills,
  getVoiceCategoryLabel,
  normalizeVoiceCoachRate,
} from '../utils/voiceTraining';

const EMPTY_SNAPSHOT: LiveSpeechSnapshot = {
  finalText: '',
  interimText: '',
  combinedText: '',
  lastConfidence: null,
  confidenceSamples: [],
  averageConfidence: null,
  utteranceCount: 0,
  speechApiSupported: isSpeechRecognitionAvailable(),
};

const CATEGORIES: Array<'ALL' | VoiceTrainingCategory> = ['ALL', 'PHONICS', 'FLUENCY', 'CLARITY'];

function readInitialCoachRate(): number {
  try {
    if (typeof localStorage === 'undefined') return 0.9;
    const raw = localStorage.getItem(VOICE_RATE_STORAGE_KEY);
    return raw ? normalizeVoiceCoachRate(raw) : 0.9;
  } catch {
    return 0.9;
  }
}

function consumePendingCustomDrill(): VoiceTrainingDrill | null {
  try {
    if (typeof sessionStorage === 'undefined') return null;
    const raw = sessionStorage.getItem(VOICE_PENDING_DRILL_STORAGE_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(VOICE_PENDING_DRILL_STORAGE_KEY);
    const parsed = JSON.parse(raw) as Partial<VoiceTrainingDrill>;
    if (!parsed || typeof parsed.targetPhrase !== 'string' || !parsed.targetPhrase.trim()) {
      return null;
    }
    return buildVoiceDrillFromText({
      term: parsed.title?.replace(/^Word Spotlight:\s*/i, '') || parsed.focusSounds?.[0] || 'Custom Phrase',
      meaning: parsed.arabicMeaning || '',
      phonetic: parsed.ipa || '',
      cefrLevel: parsed.cefrLevel || 'B1',
      exampleSentence: parsed.targetPhrase,
    });
  } catch {
    return null;
  }
}

export const VoiceTrainingView: React.FC = () => {
  const {
    profile,
    awardActivity,
    sfx,
    toast,
    triggerConfetti,
    navigate,
    uiLanguage,
    isArabic,
    tr,
  } = useApp();
  const { trigger: triggerHaptic } = useHaptics();
  const { playEvent } = useSoundEffects();

  const [cefrFilter, setCefrFilter] = useState<string>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | VoiceTrainingCategory>('ALL');
  const [coachRate, setCoachRate] = useState<number>(() => readInitialCoachRate());
  const [showArabicCue, setShowArabicCue] = useState<boolean>(true);
  const [customDrills, setCustomDrills] = useState<VoiceTrainingDrill[]>(() => {
    const pending = consumePendingCustomDrill();
    return pending ? [pending] : [];
  });
  const [drillIdx, setDrillIdx] = useState<number>(0);

  // Custom sentence trainer state
  const [customComposerOpen, setCustomComposerOpen] = useState<boolean>(false);
  const [customPhraseInput, setCustomPhraseInput] = useState<string>('');
  const [customMeaningInput, setCustomMeaningInput] = useState<string>('');

  // Mic + TTS playback state
  const speechCtrlRef = useRef<SpeechInputController | null>(null);
  const [listening, setListening] = useState<boolean>(false);
  const [modelSpeaking, setModelSpeaking] = useState<'NORMAL' | 'SLOW' | null>(null);
  const [micBands, setMicBands] = useState<number[]>(() => new Array(10).fill(0.1));
  const [spokenText, setSpokenText] = useState<string>('');
  const [speechSnapshot, setSpeechSnapshot] = useState<LiveSpeechSnapshot>(EMPTY_SNAPSHOT);
  const [submittedEval, setSubmittedEval] = useState<VoiceAttemptEvaluation | null>(null);

  // Session progress state
  const [sessionStreak, setSessionStreak] = useState<number>(0);
  const [attempts, setAttempts] = useState<VoiceAttemptRecord[]>([]);

  const speechApiSupported = isSpeechRecognitionAvailable();

  const drillsPool = useMemo(() => {
    const curated = filterVoiceDrills({ cefrFilter, categoryFilter });
    if (customDrills.length > 0 && cefrFilter === 'ALL' && categoryFilter === 'ALL') {
      return [...customDrills, ...curated];
    }
    return customDrills.length > 0 && categoryFilter === 'CLARITY'
      ? [...customDrills, ...curated]
      : curated;
  }, [cefrFilter, categoryFilter, customDrills]);

  const safeIdx = drillsPool.length > 0 ? drillIdx % drillsPool.length : 0;
  const activeDrill = drillsPool[safeIdx] || drillsPool[0];

  const sessionStats = useMemo(() => computeVoiceSessionStats(attempts), [attempts]);

  const livePreview = useMemo(() => {
    const candidate = spokenText.trim() || speechSnapshot.combinedText.trim();
    return evaluateVoiceTrainingAttempt({
      targetPhrase: activeDrill.targetPhrase,
      spokenText: candidate,
      confidenceSamples: speechSnapshot.confidenceSamples,
      lang: uiLanguage,
      isFinalCheck: false,
    });
  }, [activeDrill.targetPhrase, speechSnapshot.combinedText, speechSnapshot.confidenceSamples, spokenText, uiLanguage]);

  const displayEval = submittedEval || livePreview;

  useEffect(() => {
    return () => {
      speechCtrlRef.current?.stop();
      ttsSpeaker.stop();
    };
  }, []);

  const stopAudioAndMic = useCallback(() => {
    speechCtrlRef.current?.stop();
    setListening(false);
    setMicBands(new Array(10).fill(0.1));
    ttsSpeaker.stop();
    setModelSpeaking(null);
  }, []);

  const handleRateChange = (nextRate: number) => {
    const normalized = normalizeVoiceCoachRate(nextRate);
    setCoachRate(normalized);
    sfx.playClick();
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(VOICE_RATE_STORAGE_KEY, String(normalized));
      }
    } catch {
      // Ignore storage failures
    }
  };

  const handleSelectDrill = (index: number) => {
    stopAudioAndMic();
    setDrillIdx(index);
    setSpokenText('');
    setSubmittedEval(null);
    setSpeechSnapshot({ ...EMPTY_SNAPSHOT, speechApiSupported });
    sfx.playClick();
  };

  const handlePlayModel = (slowMode = false) => {
    if (listening) {
      speechCtrlRef.current?.stop();
      setListening(false);
    }
    if (modelSpeaking) {
      ttsSpeaker.stop();
      setModelSpeaking(null);
      return;
    }
    const rate = slowMode ? 0.72 : coachRate;
    setModelSpeaking(slowMode ? 'SLOW' : 'NORMAL');
    sfx.playClick();
    ttsSpeaker.speak(activeDrill.targetPhrase, {
      lang: 'en-US',
      rate,
      onEnd: () => setModelSpeaking(null),
    });
  };

  const handleToggleMic = async () => {
    if (listening) {
      speechCtrlRef.current?.stop();
      setListening(false);
      setMicBands(new Array(10).fill(0.1));
      sfx.playClick();
      return;
    }

    ttsSpeaker.stop();
    setModelSpeaking(null);
    setSubmittedEval(null);

    if (!speechCtrlRef.current) {
      speechCtrlRef.current = new SpeechInputController();
    }

    setListening(true);
    await speechCtrlRef.current.start({
      lang: 'en-US',
      existingText: '',
      onTranscript: (text) => {
        setSpokenText(text);
      },
      onAnalysis: (snapshot) => {
        setSpeechSnapshot(snapshot);
      },
      onFrequencyBands: (bands) => {
        setMicBands(bands);
      },
      onError: (msg) => {
        setListening(false);
        setMicBands(new Array(10).fill(0.1));
        toast(msg, 'info');
      },
      onEnd: () => {
        setListening(false);
        setMicBands(new Array(10).fill(0.1));
      },
    });
  };

  const handleEvaluateAttempt = async () => {
    if (listening) {
      speechCtrlRef.current?.stop();
      setListening(false);
      setMicBands(new Array(10).fill(0.1));
    }

    const candidate = (spokenText.trim() || speechSnapshot.combinedText.trim());
    const result = evaluateVoiceTrainingAttempt({
      targetPhrase: activeDrill.targetPhrase,
      spokenText: candidate,
      confidenceSamples: speechSnapshot.confidenceSamples,
      lang: uiLanguage,
      isFinalCheck: true,
    });

    if (!candidate) {
      toast(
        tr(
          'Speak into the microphone or type your practice phrase first.',
          'احكي بالمايك أو اكتب الجملة تحت بالأول لتفحص نطقك.'
        ),
        'info'
      );
      setSubmittedEval(result);
      triggerHaptic('error');
      return;
    }

    setSubmittedEval(result);
    const nextStreak = result.passed ? sessionStreak + 1 : 0;
    setSessionStreak(nextStreak);

    setAttempts((prev) => [
      ...prev,
      {
        drillId: activeDrill.id,
        accuracyPct: result.accuracyPct,
        passed: result.passed,
        xpEarned: result.xpEarned,
        wordsCount: result.totalWords,
      },
    ]);

    if (result.passed) {
      playEvent(result.accuracyPct >= 90 ? 'game-win' : 'answer-reveal');
      sfx.playSuccess();
      triggerHaptic('success');
      if (result.accuracyPct >= 85) {
        triggerConfetti({
          variant: result.accuracyPct >= 90 ? 'victory' : 'lesson',
          title: result.accuracyPct >= 90 ? 'Crystal Pronunciation!' : 'Voice Drill Mastered!',
          arTitle: result.accuracyPct >= 90 ? 'نطق صافي مية بالمية!' : 'أتقنت تدريب الصوت!',
          subtitle: `${result.accuracyPct}% clarity · ${activeDrill.title}`,
          arSubtitle: `دقّة ${result.accuracyPct}% · ${activeDrill.arTitle}`,
          xp: result.xpEarned,
        });
      }
    } else {
      sfx.playError();
      triggerHaptic('error');
    }

    await awardActivity({
      activityType: ActivityType.SPEAKING,
      title: `Voice Training · ${activeDrill.title}`,
      cefrLevel: activeDrill.cefrLevel,
      score: result.accuracyPct,
      xpDelta: result.xpEarned,
      accuracyPct: result.accuracyPct,
      wordsPracticed: result.totalWords,
      highCombo: nextStreak,
      roleplayCompleted: true,
      gameMode: 'VOICE_TRAINING',
    });
  };

  const handleRetryDrill = () => {
    stopAudioAndMic();
    setSpokenText('');
    setSubmittedEval(null);
    setSpeechSnapshot({ ...EMPTY_SNAPSHOT, speechApiSupported });
    sfx.playClick();
  };

  const handleNextDrill = () => {
    const nextIdx = (safeIdx + 1) % drillsPool.length;
    handleSelectDrill(nextIdx);
  };

  const handleCreateCustomDrill = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = customPhraseInput.trim();
    if (clean.split(/\s+/).length < 2) {
      toast(
        tr('Enter at least 2 English words to train.', 'اكتب كلمتين إنجليزي على الأقل للتدريب.'),
        'error'
      );
      return;
    }
    const created = buildVoiceDrillFromText({
      term: clean.split(/\s+/).slice(0, 3).join(' '),
      meaning: customMeaningInput.trim() || tr('Custom pronunciation phrase', 'جملة نطق مخصّصة'),
      cefrLevel: profile.learningLevel,
      exampleSentence: clean,
    });
    setCustomDrills((prev) => [created, ...prev.filter((d) => d.targetPhrase !== created.targetPhrase)]);
    setCefrFilter('ALL');
    setCategoryFilter('ALL');
    setDrillIdx(0);
    setSpokenText('');
    setSubmittedEval(null);
    setCustomPhraseInput('');
    setCustomMeaningInput('');
    setCustomComposerOpen(false);
    sfx.playSuccess();
    toast(tr('Custom voice drill ready!', 'صار تدريبك الخاص جاهز!'), 'info');
  };

  const bestStreakDisplay = Math.max(sessionStreak, Number(profile.pronunciationStreak || 0));

  return (
    <div className="stack-lg" data-testid="voice-training-view">
      {/* Header */}
      <div className="row-between row-wrap">
        <div className="stack-xs" style={{ gap: 2 }}>
          <h1 className="display-title" style={{ margin: 0 }}>
            🎙️ {tr('Voice Training Studio', 'استوديو تدريب النطق والصوت')}
          </h1>
          <span className="small muted">
            {tr(
              'Guided shadow playback, phonetic clarity coaching, and live word-by-word pronunciation feedback',
              'تدريب نطق موجّه مع سرعة بطيئة، تحليل مخارج الحروف، وتقييم فوري لكل كلمة'
            )}
          </span>
        </div>
        <div className="row-wrap">
          <button
            type="button"
            className="btn btn-soft btn-sm"
            onClick={() => {
              stopAudioAndMic();
              navigate('speaking');
            }}
          >
            🗣️ {tr('Speaking Clash', 'تحدّي الحكي')}
          </button>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => {
              stopAudioAndMic();
              navigate('home');
            }}
          >
            {tr('← Home', '→ الرئيسية')}
          </button>
        </div>
      </div>

      {/* Session KPI Strip */}
      <div className="kpi-strip" data-testid="voice-kpi-strip">
        <div className="kpi-cell">
          <span className="xs muted" style={{ fontWeight: 700 }}>{tr('Active Drill', 'التدريب الحالي')}</span>
          <strong className="tabular-nums" style={{ fontSize: '1.15rem' }}>
            {safeIdx + 1}/{drillsPool.length}
          </strong>
        </div>
        <div className="kpi-cell">
          <span className="xs muted" style={{ fontWeight: 700 }}>{tr('Session Avg', 'معدّل الدقّة')}</span>
          <strong className="tabular-nums" style={{ fontSize: '1.15rem' }}>
            {sessionStats.attemptsCount > 0 ? `${sessionStats.averageAccuracyPct}%` : '—'}
          </strong>
        </div>
        <div className="kpi-cell">
          <span className="xs muted" style={{ fontWeight: 700 }}>{tr('Voice Streak', 'سلسلة النطق')}</span>
          <strong className="tabular-nums" style={{ fontSize: '1.15rem' }}>🔥 {bestStreakDisplay}</strong>
        </div>
        <div className="kpi-cell">
          <span className="xs muted" style={{ fontWeight: 700 }}>{tr('Session XP', 'نقاط الجلسة')}</span>
          <strong className="tabular-nums" style={{ fontSize: '1.15rem' }}>+{sessionStats.totalXpEarned} XP</strong>
        </div>
      </div>

      {/* Filters + Coach Speed + Custom Phrase Toggle */}
      <div className="card stack-sm">
        <div className="row-between row-wrap">
          <div className="row-wrap" role="group" aria-label={tr('Filter by CEFR level', 'تصفية حسب المستوى')}>
            {['ALL', ...CEFR_LEVELS].map((lvl) => (
              <button
                key={lvl}
                type="button"
                className={`chip ${cefrFilter === lvl ? 'selected' : ''}`}
                aria-pressed={cefrFilter === lvl}
                onClick={() => {
                  setCefrFilter(lvl);
                  setDrillIdx(0);
                  setSubmittedEval(null);
                  sfx.playClick();
                }}
              >
                {lvl === 'ALL' ? tr('All Levels', 'كل المستويات') : lvl}
              </button>
            ))}
          </div>

          <div className="row-wrap">
            <button
              type="button"
              className={`chip ${showArabicCue ? 'selected' : ''}`}
              aria-pressed={showArabicCue}
              onClick={() => {
                setShowArabicCue((v) => !v);
                sfx.playClick();
              }}
            >
              🌙 {tr('Arabic Cue', 'ترجمة ونصيحة عربي')}
            </button>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              aria-expanded={customComposerOpen}
              onClick={() => {
                setCustomComposerOpen((v) => !v);
                sfx.playClick();
              }}
              data-testid="toggle-custom-drill-btn"
            >
              ✨ {tr('Train Own Sentence', 'تدرّب على جملتك')}
            </button>
          </div>
        </div>

        <div className="row-between row-wrap">
          <div className="row-wrap" role="group" aria-label={tr('Filter by drill focus', 'تصفية نوع التدريب')}>
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                className={`chip ${categoryFilter === cat ? 'selected' : ''}`}
                aria-pressed={categoryFilter === cat}
                onClick={() => {
                  setCategoryFilter(cat);
                  setDrillIdx(0);
                  setSubmittedEval(null);
                  sfx.playClick();
                }}
              >
                {getVoiceCategoryLabel(cat, uiLanguage)}
              </button>
            ))}
          </div>

          <div className="row-wrap" role="group" aria-label={tr('Voice coach playback speed', 'سرعة صوت المدرّب')}>
            <span className="xs muted" style={{ fontWeight: 700 }}>
              {tr('Coach Speed:', 'سرعة الصوت:')}
            </span>
            {VOICE_SPEED_PRESETS.map((preset) => {
              const active = Math.abs(coachRate - preset.rate) < 0.03;
              return (
                <button
                  key={preset.rate}
                  type="button"
                  className={`chip ${active ? 'selected' : ''}`}
                  aria-pressed={active}
                  onClick={() => handleRateChange(preset.rate)}
                  data-testid={`voice-rate-${preset.rate}`}
                >
                  {preset.icon} {isArabic ? preset.arLabel : preset.label}
                </button>
              );
            })}
          </div>
        </div>

        {customComposerOpen ? (
          <form onSubmit={handleCreateCustomDrill} className="card-soft-primary stack-sm" style={{ padding: 12, borderRadius: 14 }}>
            <div className="row-between">
              <strong className="small">{tr('Create Your Own Voice Drill', 'اعمل تدريب نطق خاص فيك')}</strong>
              <span className="xs muted">{tr('Great for work, interviews & presentations', 'ممتاز للشغل والمقابلات')}</span>
            </div>
            <div className="grid-2">
              <div className="stack-xs">
                <label htmlFor="custom-voice-phrase" className="xs muted">
                  {tr('English sentence to practice', 'الجملة الإنجليزية يلي بدك تتدرّب عليها')}
                </label>
                <input
                  id="custom-voice-phrase"
                  type="text"
                  dir="ltr"
                  className="field ltr-text"
                  value={customPhraseInput}
                  onChange={(e) => setCustomPhraseInput(e.target.value)}
                  placeholder="I appreciate your feedback on the schedule."
                />
              </div>
              <div className="stack-xs">
                <label htmlFor="custom-voice-meaning" className="xs muted">
                  {tr('Meaning or note (optional)', 'المعنى أو ملاحظة (اختياري)')}
                </label>
                <input
                  id="custom-voice-meaning"
                  type="text"
                  className="field bidi-auto"
                  value={customMeaningInput}
                  onChange={(e) => setCustomMeaningInput(e.target.value)}
                  placeholder={tr('أقدر ملاحظاتك حول الجدول', 'أقدّر ملاحظاتك حول الجدول')}
                />
              </div>
            </div>
            <div className="row-end" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setCustomComposerOpen(false)}>
                {tr('Cancel', 'إلغاء')}
              </button>
              <button type="submit" className="btn btn-primary btn-sm">
                {tr('Load Drill', 'حمّل التدريب')}
              </button>
            </div>
          </form>
        ) : null}
      </div>

      {/* Main Active Drill + Live Mic Studio */}
      <div className="card stack-md">
        <div className="row-between row-wrap">
          <div className="row-wrap" style={{ gap: 8 }}>
            <CefrBadge level={activeDrill.cefrLevel} />
            <span className="badge-pill card-soft-primary">
              {getVoiceCategoryLabel(activeDrill.category, uiLanguage)}
            </span>
            {activeDrill.isCustom ? (
              <span className="badge-pill card-soft-amber">✨ {tr('Custom', 'مخصّص')}</span>
            ) : null}
            {activeDrill.focusSounds.map((sound) => (
              <span key={sound} className="badge-pill mono ltr-text" style={{ fontSize: '0.75rem' }}>
                /{sound}/
              </span>
            ))}
          </div>

          <div className="row-wrap">
            <button
              type="button"
              className={`btn btn-sm ${modelSpeaking === 'NORMAL' ? 'btn-secondary' : 'btn-primary'}`}
              onClick={() => handlePlayModel(false)}
              data-testid="voice-play-model-btn"
            >
              {modelSpeaking === 'NORMAL'
                ? tr('⏹ Stop Audio', '⏹ إيقاف الصوت')
                : `🔊 ${tr('Play Model', 'اسمع النموذج')}`}
            </button>
            <button
              type="button"
              className={`btn btn-sm ${modelSpeaking === 'SLOW' ? 'btn-secondary' : 'btn-outline'}`}
              onClick={() => handlePlayModel(true)}
              data-testid="voice-play-slow-btn"
            >
              🐢 {modelSpeaking === 'SLOW' ? tr('Stop Slow', 'إيقاف البطيء') : tr('Slow 0.72x', 'بطيء 0.72x')}
            </button>
          </div>
        </div>

        {/* Target Phrase Display */}
        <div className="card-soft-primary stack-xs" style={{ padding: 16, borderRadius: 16 }}>
          <span className="xs muted" style={{ fontWeight: 800, textTransform: 'uppercase' }}>
            {isArabic ? activeDrill.arTitle : activeDrill.title}
          </span>
          <p
            dir="ltr"
            className="ltr-text"
            style={{
              margin: 0,
              fontSize: 'clamp(1.22rem, 2.5vw, 1.55rem)',
              fontWeight: 800,
              lineHeight: 1.4,
            }}
            data-testid="voice-target-phrase"
          >
            {activeDrill.targetPhrase}
          </p>
          <span className="mono small muted ltr-text" dir="ltr">
            {activeDrill.ipa}
          </span>
          {showArabicCue ? (
            <div className="stack-xs" style={{ paddingTop: 6, gap: 4 }}>
              <span className="small arabic-text" dir="rtl" style={{ fontWeight: 700 }}>
                🌙 {activeDrill.arabicMeaning}
              </span>
              <span className="xs muted bidi-auto" dir={isArabic ? 'rtl' : 'ltr'}>
                💡 {isArabic ? activeDrill.arCoachNote : activeDrill.coachNote}
              </span>
            </div>
          ) : (
            <span className="xs muted">💡 {activeDrill.coachNote}</span>
          )}
        </div>

        {/* Word-by-Word Interactive Breakdown */}
        <div className="pronunciation-lab">
          <div className="row-between row-wrap">
            <strong className="small">
              {tr('Word-by-Word Clarity Check (tap any word to hear it)', 'فحص وضوح كل كلمة لحالها (اكبس على أي كلمة لتسمعها)')}
            </strong>
            <span className="badge-pill card-soft-mint mono tabular-nums">
              {displayEval.matchedCount}/{displayEval.totalWords} {tr('Matched', 'مطابق')}
              {displayEval.closeCount > 0 ? ` · ${displayEval.closeCount} ${tr('Close', 'قريب')}` : ''}
            </span>
          </div>

          <div className="target-word-grid" data-testid="voice-word-grid">
            {displayEval.wordResults.map((wordRes) => {
              const statusClass =
                wordRes.status === 'MATCHED'
                  ? 'status-MATCHED'
                  : wordRes.status === 'CLOSE'
                  ? 'status-CLOSE'
                  : '';
              const statusGlyph =
                wordRes.status === 'MATCHED'
                  ? '✓'
                  : wordRes.status === 'CLOSE'
                  ? '~'
                  : wordRes.status === 'MISSED'
                  ? '✕'
                  : '○';
              return (
                <div
                  key={`${activeDrill.id}_${wordRes.index}_${wordRes.targetWord}`}
                  className={`target-word-item ${statusClass}`}
                >
                  <button
                    type="button"
                    className="target-word-tts"
                    aria-label={tr(`Listen to word ${wordRes.targetWord}`, `اسمع نطق كلمة ${wordRes.targetWord}`)}
                    onClick={() => {
                      sfx.playClick();
                      ttsSpeaker.speak(wordRes.targetWord, { lang: 'en-US', rate: 0.78 });
                    }}
                  >
                    🔊
                  </button>
                  <button
                    type="button"
                    className="target-word-toggle ltr-text"
                    dir="ltr"
                    onClick={() => {
                      sfx.playClick();
                      ttsSpeaker.speak(wordRes.targetWord, { lang: 'en-US', rate: 0.72 });
                    }}
                  >
                    <span>{statusGlyph}</span>
                    <span>{wordRes.targetWord}</span>
                    {wordRes.status === 'CLOSE' && wordRes.heardAs ? (
                      <span className="xs muted" style={{ fontWeight: 600 }}>
                        ({wordRes.heardAs})
                      </span>
                    ) : null}
                  </button>
                </div>
              );
            })}
          </div>

          {/* Live Microphone Controls + Waveform */}
          <div className="row-between row-wrap">
            <div className="row-wrap">
              <button
                type="button"
                className={`btn ${listening ? 'btn-secondary' : 'btn-primary'}`}
                aria-pressed={listening}
                onClick={() => void handleToggleMic()}
                data-testid="voice-train-mic-btn"
              >
                {listening
                  ? tr('⏹ Stop Recording', '⏹ إيقاف التسجيل')
                  : tr('🎙️ Start Voice Training', '🎙️ بلّش تدريب الصوت')}
              </button>
              <button
                type="button"
                className="btn btn-mint"
                onClick={() => void handleEvaluateAttempt()}
                data-testid="voice-train-check-btn"
              >
                {tr('✓ Check Pronunciation', '✓ افحص نطقي')}
              </button>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={handleRetryDrill}
              >
                ↻ {tr('Retry', 'إعادة')}
              </button>
            </div>

            <div
              className="voice-waveform"
              aria-hidden="true"
              title={listening ? tr('Listening to microphone', 'المايك عم يسمع') : tr('Microphone idle', 'المايك جاهز')}
            >
              {micBands.map((band, i) => (
                <span
                  key={i}
                  className="voice-wave-bar"
                  style={{
                    height: `${Math.round(6 + (listening ? Math.max(0.16, band) : 0.08) * 22)}px`,
                    opacity: listening ? 0.95 : 0.45,
                  }}
                />
              ))}
            </div>
          </div>

          {listening && speechSnapshot.interimText ? (
            <div className="live-interim-box ltr-text" dir="ltr" aria-live="polite">
              <span className="xs muted" style={{ fontWeight: 700, marginInlineEnd: 8 }}>
                {tr('Listening live:', 'المايك عم يلتقط:')}
              </span>
              <span>{speechSnapshot.interimText}</span>
            </div>
          ) : null}

          {/* Transcript Box (works both with live Web Speech API and manual dictation/testing) */}
          <div className="stack-xs">
            <div className="row-between">
              <label htmlFor="voice-train-transcript" className="xs muted" style={{ fontWeight: 700 }}>
                {speechApiSupported
                  ? tr('Captured Speech Transcript (live mic or edit manually)', 'نص الكلام الملتقط (من المايك مباشرة أو تعديل يدوي)')
                  : tr('Speech Practice Input (type or paste what you read aloud)', 'نص التمرين (اكتب أو الصق الجملة يلي قرأتها)')}
              </label>
              {spokenText.trim() ? (
                <span className="xs mono tabular-nums">
                  {tr('Live Match:', 'التطابق الفوري:')} {livePreview.accuracyPct}%
                </span>
              ) : null}
            </div>
            <textarea
              id="voice-train-transcript"
              dir="ltr"
              rows={2}
              className="field ltr-text"
              value={spokenText}
              onChange={(e) => {
                setSpokenText(e.target.value);
                if (submittedEval) setSubmittedEval(null);
              }}
              placeholder={tr(
                'Tap Start Voice Training and speak clearly, or type the sentence above to test scoring...',
                'اكبس بلّش تدريب الصوت واحكي الجملة بوضوح، أو اكتبها هون لتجرّب التقييم...'
              )}
              data-testid="voice-train-input"
            />
          </div>
        </div>

        {/* Locked Result Card */}
        {submittedEval ? (
          <div
            className={`card stack-sm ${submittedEval.passed ? 'card-soft-mint' : 'card-soft-amber'}`}
            style={{ padding: 16 }}
            aria-live="polite"
            data-testid="voice-result-card"
          >
            <div className="row-between row-wrap">
              <div className="row-wrap" style={{ gap: 10 }}>
                <span style={{ fontSize: '1.35rem' }} aria-label={`${submittedEval.stars} stars`}>
                  {'⭐'.repeat(submittedEval.stars)}
                </span>
                <strong style={{ fontSize: '1.08rem' }}>
                  {submittedEval.passed
                    ? tr(`Drill Passed! ${submittedEval.accuracyPct}%`, `ممتاز! نجحت بنسبة ${submittedEval.accuracyPct}%`)
                    : tr(`Keep Practicing · ${submittedEval.accuracyPct}%`, `استمر بالتدريب · ${submittedEval.accuracyPct}%`)}
                </strong>
              </div>
              <div className="row-wrap" style={{ gap: 6 }}>
                <span className="badge-pill card-soft-primary mono tabular-nums">
                  +{submittedEval.xpEarned} XP
                </span>
                {submittedEval.confidencePct !== null ? (
                  <span className="badge-pill mono tabular-nums">
                    {tr('Mic Clarity', 'وضوح المايك')}: {submittedEval.confidencePct}%
                  </span>
                ) : null}
              </div>
            </div>

            <p className="small" style={{ margin: 0, fontWeight: 700 }}>
              {submittedEval.feedbackSummary}
            </p>
            <p className="xs muted" style={{ margin: 0 }}>
              🎯 {submittedEval.coachTip}
            </p>

            <div className="row-between row-wrap" style={{ paddingTop: 4 }}>
              <button type="button" className="btn btn-outline btn-sm" onClick={handleRetryDrill}>
                ↻ {tr('Practice Again', 'عيد التدريب')}
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={handleNextDrill}
                data-testid="voice-next-drill-btn"
              >
                {tr('Next Drill →', 'التدريب التالي ←')}
              </button>
            </div>
          </div>
        ) : (
          <div className="row-between row-wrap">
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => handleSelectDrill((safeIdx - 1 + drillsPool.length) % drillsPool.length)}
            >
              {tr('← Previous Drill', '← التدريب السابق')}
            </button>
            <button
              type="button"
              className="btn btn-soft btn-sm"
              onClick={handleNextDrill}
              data-testid="voice-skip-drill-btn"
            >
              {tr('Skip / Next Drill →', 'تخطّي / التدريب التالي ←')}
            </button>
          </div>
        )}
      </div>

      {/* Curated Drill Queue */}
      <section className="card stack-sm" aria-label={tr('Voice drill playlist', 'قائمة تدريبات الصوت')}>
        <div className="row-between row-wrap">
          <h2 className="card-title" style={{ margin: 0 }}>
            📋 {tr('Drill Playlist', 'قائمة التدريبات')} ({drillsPool.length})
          </h2>
          <span className="xs muted">
            {sessionStats.passedCount > 0
              ? tr(`${sessionStats.passedCount} passed this session`, `${sessionStats.passedCount} تدريب ناجح بهالجلسة`)
              : tr('Select any drill to jump right in', 'اختار أي تدريب لتبلّش فيه فوراً')}
          </span>
        </div>

        <div className="grid-modes">
          {drillsPool.map((drill, idx) => {
            const isActive = idx === safeIdx;
            const bestPct = sessionStats.bestAccuracyByDrill[drill.id];
            return (
              <button
                key={drill.id}
                type="button"
                className={`card tactile-card stack-xs ${isActive ? 'card-soft-primary' : ''}`}
                style={{
                  textAlign: 'start',
                  padding: 12,
                  width: '100%',
                  borderColor: isActive ? 'var(--primary)' : undefined,
                }}
                aria-current={isActive ? 'true' : undefined}
                onClick={() => handleSelectDrill(idx)}
              >
                <div className="row-between" style={{ width: '100%' }}>
                  <div className="row" style={{ gap: 6 }}>
                    <CefrBadge level={drill.cefrLevel} />
                    <span className="xs muted" style={{ fontWeight: 700 }}>
                      {getVoiceCategoryLabel(drill.category, uiLanguage)}
                    </span>
                  </div>
                  {bestPct ? (
                    <span className="badge-pill card-soft-mint mono tabular-nums" style={{ fontSize: '0.72rem' }}>
                      ✓ {bestPct}%
                    </span>
                  ) : null}
                </div>
                <strong className="small">{isArabic ? drill.arTitle : drill.title}</strong>
                <span className="xs muted ltr-text" dir="ltr" style={{ opacity: 0.9 }}>
                  {drill.targetPhrase.length > 52 ? `${drill.targetPhrase.slice(0, 52)}...` : drill.targetPhrase}
                </span>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
};
