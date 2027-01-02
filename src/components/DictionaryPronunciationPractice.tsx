import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  isIosPwaDictationUnavailable,
  isSpeechRecognitionAvailable,
  SpeechInputController,
  ttsSpeaker,
} from '../services/speechMedia';
import {
  buildPronunciationCoaching,
  evaluateVoiceTrainingAttempt,
  loadBestPronunciationScores,
  saveBestPronunciationScore,
} from '../utils/voiceTraining';

interface DictionaryPronunciationPracticeProps {
  word: string;
  isArabic: boolean;
  onClose?: () => void;
}

export const DictionaryPronunciationPractice: React.FC<
  DictionaryPronunciationPracticeProps
> = ({ word, isArabic, onClose }) => {
  const controllerRef = useRef<SpeechInputController | null>(null);
  const [recording, setRecording] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [bestScore, setBestScore] = useState<number>(() => {
    const key = String(word || '').trim().toLowerCase();
    return loadBestPronunciationScores()[key] || 0;
  });
  const supported = useMemo(() => isSpeechRecognitionAvailable(), []);
  const iosStandaloneNoMic = useMemo(() => isIosPwaDictationUnavailable(), []);

  useEffect(() => {
    setRecording(false);
    setTranscript('');
    setErrorMsg('');
    setSubmitted(false);
    const key = String(word || '').trim().toLowerCase();
    setBestScore(loadBestPronunciationScores()[key] || 0);
    return () => {
      controllerRef.current?.stop();
    };
  }, [word]);

  const stopRecording = () => {
    controllerRef.current?.stop();
    setRecording(false);
    if (transcript.trim()) {
      setSubmitted(true);
    }
  };

  const startRecording = () => {
    setErrorMsg('');
    setTranscript('');
    setSubmitted(false);
    if (!controllerRef.current) {
      controllerRef.current = new SpeechInputController();
    }
    if (!supported) {
      setErrorMsg(
        isArabic
          ? 'التعرّف الصوتي المباشر غير متوفر في هذا المتصفح. استمع للنطق الأمريكي أو اكتب ما قلته أدناه.'
          : 'Live speech recognition is unavailable in this browser. Listen to the US model or type below to check.'
      );
      return;
    }
    setRecording(true);
    void controllerRef.current.start({
      lang: 'en-US',
      onTranscript: (text) => {
        setTranscript(text);
        if (text.trim()) setSubmitted(true);
      },
      onError: (msg) => {
        setErrorMsg(
          isArabic
            ? 'تعذّر تشغيل الميكروفون. تحقّق من الإذن أو اكتب الكلمة أدناه.'
            : msg
        );
      },
      onEnd: () => {
        setRecording(false);
      },
    });
  };

  const evaluation = useMemo(() => {
    if (!submitted && !transcript.trim()) return null;
    return evaluateVoiceTrainingAttempt({
      targetPhrase: word,
      spokenText: transcript,
      lang: isArabic ? 'ar' : 'en',
      isFinalCheck: true,
    });
  }, [isArabic, submitted, transcript, word]);

  const coaching = useMemo(
    () => buildPronunciationCoaching(word, evaluation, isArabic),
    [word, evaluation, isArabic]
  );

  const scorePct = evaluation?.pronunciationScore ?? 0;
  const passed = scorePct >= 80;

  useEffect(() => {
    if (evaluation && transcript.trim()) {
      const updated = saveBestPronunciationScore(word, evaluation.pronunciationScore);
      setBestScore(updated);
    }
  }, [evaluation, transcript, word]);

  return (
    <div
      className="stack-xs"
      data-testid="dict-pronunciation-recorder"
      style={{
        padding: '10px 12px',
        borderRadius: 'var(--r-md)',
        background: 'var(--surface-soft)',
        border: '1px solid var(--outline-soft)',
        marginTop: 6,
      }}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="row-between row-wrap" style={{ gap: 6 }}>
        <div className="row-wrap" style={{ gap: 6, alignItems: 'center' }}>
          <span
            className={`xs ${isArabic ? 'arabic-text' : ''}`}
            style={{ fontWeight: 800 }}
          >
            {isArabic ? 'تمرين النطق الأمريكي' : 'US Pronunciation Check'}
          </span>
          {coaching.syllableBeats > 0 ? (
            <span className="xs muted mono" dir="ltr" data-testid="pron-syllable-badge">
              {coaching.syllableBeats} {coaching.syllableBeats === 1 ? 'beat' : 'beats'}
            </span>
          ) : null}
          {bestScore > 0 ? (
            <span
              className="badge-pill card-soft-mint xs mono"
              dir="ltr"
              data-testid="pron-best-badge"
              style={{ padding: '1px 7px', fontSize: '0.68rem' }}
            >
              {isArabic ? `الأفضل ${bestScore}%` : `Best ${bestScore}%`}
            </span>
          ) : null}
        </div>
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            style={{ minHeight: 40, minWidth: 44, padding: '4px 10px', fontSize: '0.78rem' }}
            onClick={() => ttsSpeaker.speak(word, { lang: 'en-US', rate: 0.72 })}
          >
            0.72x
          </button>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            style={{ minHeight: 40, minWidth: 44, padding: '4px 10px', fontSize: '0.78rem' }}
            onClick={() => ttsSpeaker.speak(word, { lang: 'en-US', rate: 1.0 })}
          >
            1.0x
          </button>
          <button
            type="button"
            className={`btn btn-sm ${recording ? 'btn-secondary' : 'btn-primary'} ${isArabic ? 'arabic-text' : ''}`}
            style={{ minHeight: 40, padding: '4px 12px', fontSize: '0.78rem' }}
            onClick={recording ? stopRecording : startRecording}
          >
            {recording
              ? isArabic
                ? 'إيقاف'
                : 'Stop'
              : isArabic
                ? 'سجّل'
                : 'Record'}
          </button>
          {onClose ? (
            <button
              type="button"
              className="btn-icon"
              style={{
                width: 40,
                height: 40,
                minWidth: 40,
                minHeight: 40,
                padding: 0,
                fontSize: '0.9rem',
                flexShrink: 0,
              }}
              aria-label={isArabic ? 'إغلاق المسجّل' : 'Close recorder'}
              onClick={onClose}
            >
              ✕
            </button>
          ) : null}
        </div>
      </div>

      {coaching.focusTips.length > 0 && !transcript.trim() ? (
        <div className="row-wrap" style={{ gap: 6, alignItems: 'center' }}>
          {coaching.focusTips.map((tip) => (
            <span
              key={tip.id}
              className="xs"
              style={{
                padding: '2px 8px',
                borderRadius: 999,
                background: 'var(--surface)',
                border: '1px solid var(--outline-soft)',
                fontWeight: 700,
              }}
            >
              {tip.label}
            </span>
          ))}
          <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
            {coaching.actionTip}
          </span>
        </div>
      ) : null}

      {!supported || errorMsg ? (
        <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ lineHeight: 1.45 }}>
          {errorMsg ||
            (iosStandaloneNoMic
              ? isArabic
                ? 'في تطبيق الشاشة الرئيسية على آيفون يوقف Safari الإملاء الصوتي. افتح الصفحة في Safari للتسجيل أو اكتب الكلمة أدناه.'
                : 'iPhone Home Screen mode disables live dictation. Open in Safari to record, or type below to check.'
              : isArabic
                ? 'متصفحك لا يدعم التقاط الصوت المباشر — يمكنك كتابة الكلمة للتحقّق.'
                : 'Live mic capture is not supported here — type what you said to check.')}
        </span>
      ) : recording ? (
        <span
          className={`xs ${isArabic ? 'arabic-text' : ''}`}
          style={{ color: 'var(--primary)', fontWeight: 700 }}
        >
          {isArabic
            ? `جارٍ الاستماع... انطق "${word}" بوضوح.`
            : `Listening... say "${word}" clearly.`}
        </span>
      ) : null}

      <div className="row" style={{ gap: 6 }}>
        <input
          type="text"
          dir={isArabic && !transcript.trim() ? 'rtl' : 'ltr'}
          className="field"
          style={{ minHeight: 44, padding: '6px 12px', fontSize: '1rem', flex: 1 }}
          value={transcript}
          onChange={(e) => {
            setTranscript(e.target.value);
            if (e.target.value.trim()) setSubmitted(true);
            else setSubmitted(false);
          }}
          placeholder={isArabic ? `اكتب الكلمة بالإنجليزية: ${word}` : `Speak or type: ${word}`}
          aria-label={isArabic ? 'نتيجة النطق' : 'Pronunciation transcript'}
        />
        {transcript.trim() ? (
          <button
            type="button"
            className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
            style={{ minHeight: 34, padding: '2px 10px', fontSize: '0.72rem' }}
            onClick={() => {
              setTranscript('');
              setSubmitted(false);
              setErrorMsg('');
            }}
          >
            {isArabic ? 'إعادة' : 'Retry'}
          </button>
        ) : null}
      </div>

      {evaluation && transcript.trim() ? (
        <div
          className="stack-xs"
          data-testid="pron-feedback-card"
          style={{
            gap: 6,
            padding: '8px 10px',
            borderRadius: 'var(--r-sm)',
            background: passed ? 'var(--tertiary-soft)' : 'var(--accent-soft)',
            color: passed ? 'var(--on-tertiary-soft)' : 'var(--on-accent-soft)',
          }}
        >
          <div className="row-between row-wrap" style={{ gap: 6 }}>
            <span
              className={`xs ${isArabic ? 'arabic-text' : ''}`}
              style={{ fontWeight: 800 }}
            >
              {passed
                ? isArabic
                  ? `نطق ممتاز (${scorePct}%)`
                  : `Clear pronunciation (${scorePct}%)`
                : isArabic
                  ? `قريب جداً — أعد المحاولة (${scorePct}%)`
                  : `Getting close — try again (${scorePct}%)`}
            </span>
            {coaching.missedWords.length > 0 ? (
              <button
                type="button"
                className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
                style={{ minHeight: 24, padding: '1px 8px', fontSize: '0.68rem', background: 'var(--surface)' }}
                onClick={() =>
                  ttsSpeaker.speak(coaching.missedWords.join(' '), { lang: 'en-US', rate: 0.72 })
                }
              >
                {isArabic ? 'اسمع الكلمات الفائتة' : 'Hear missed'}
              </button>
            ) : null}
          </div>

          <div
            aria-hidden="true"
            style={{
              height: 5,
              borderRadius: 999,
              background: 'rgba(15, 23, 42, 0.12)',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                width: `${Math.max(4, scorePct)}%`,
                height: '100%',
                borderRadius: 999,
                background: passed ? 'var(--tertiary)' : 'var(--primary)',
                transition: 'width 200ms ease',
              }}
            />
          </div>

          <div className="row-wrap" style={{ gap: 4 }} dir="ltr">
            {evaluation.wordResults.map((r) => (
              <span
                key={`${r.targetWord}-${r.index}`}
                className="xs mono"
                style={{
                  padding: '2px 7px',
                  borderRadius: 6,
                  background: 'rgba(255,255,255,0.65)',
                  fontWeight: 700,
                }}
              >
                {r.status === 'MATCHED' ? '✓' : r.status === 'CLOSE' ? '~' : '×'} {r.targetWord}
              </span>
            ))}
          </div>

          <span className={`xs ${isArabic ? 'arabic-text' : ''}`} style={{ opacity: 0.92, lineHeight: 1.45 }}>
            {coaching.actionTip}
          </span>
        </div>
      ) : null}
    </div>
  );
};

