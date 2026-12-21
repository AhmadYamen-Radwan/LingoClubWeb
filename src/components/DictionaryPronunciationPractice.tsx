import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  isSpeechRecognitionAvailable,
  SpeechInputController,
  ttsSpeaker,
} from '../services/speechMedia';
import { evaluateVoiceTrainingAttempt } from '../utils/voiceTraining';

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
  const supported = useMemo(() => isSpeechRecognitionAvailable(), []);

  useEffect(() => {
    setRecording(false);
    setTranscript('');
    setErrorMsg('');
    setSubmitted(false);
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

  const scorePct = evaluation?.pronunciationScore ?? 0;
  const passed = scorePct >= 80;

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
        <span
          className={`xs ${isArabic ? 'arabic-text' : ''}`}
          style={{ fontWeight: 800 }}
        >
          {isArabic ? '🎤 تمرين النطق الأمريكي' : '🎤 US Pronunciation Check'}
        </span>
        <div className="row" style={{ gap: 5 }}>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            style={{ minHeight: 28, padding: '2px 8px', fontSize: '0.72rem' }}
            onClick={() => ttsSpeaker.speak(word, { lang: 'en-US', rate: 0.72 })}
          >
            🐢 0.72x
          </button>
          <button
            type="button"
            className={`btn btn-sm ${recording ? 'btn-secondary' : 'btn-primary'} ${isArabic ? 'arabic-text' : ''}`}
            style={{ minHeight: 28, padding: '2px 10px', fontSize: '0.72rem' }}
            onClick={recording ? stopRecording : startRecording}
          >
            {recording
              ? isArabic
                ? '⏹ إيقاف'
                : '⏹ Stop'
              : isArabic
                ? '🎤 سجّل'
                : '🎤 Record'}
          </button>
          {onClose ? (
            <button
              type="button"
              className="btn-icon"
              style={{
                width: 28,
                height: 28,
                minWidth: 28,
                minHeight: 28,
                padding: 0,
                fontSize: '0.78rem',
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

      {!supported || errorMsg ? (
        <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
          {errorMsg ||
            (isArabic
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
          style={{ minHeight: 36, padding: '4px 10px', fontSize: '0.8rem', flex: 1 }}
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
          className="row-between row-wrap"
          style={{
            gap: 6,
            padding: '6px 10px',
            borderRadius: 'var(--r-sm)',
            background: passed ? 'var(--tertiary-soft)' : 'var(--accent-soft)',
            color: passed ? 'var(--on-tertiary-soft)' : 'var(--on-accent-soft)',
          }}
        >
          <span
            className={`xs ${isArabic ? 'arabic-text' : ''}`}
            style={{ fontWeight: 800 }}
          >
            {passed
              ? isArabic
                ? `نطق ممتاز (${scorePct}%)`
                : `Great pronunciation (${scorePct}%)`
              : isArabic
                ? `جرّب مرة أخرى (${scorePct}%)`
                : `Keep practicing (${scorePct}%)`}
          </span>
          <span className="xs" dir="ltr">
            {evaluation.wordResults
              .map((r) =>
                r.status === 'MATCHED'
                  ? `✓ ${r.targetWord}`
                  : r.status === 'CLOSE'
                    ? `~ ${r.targetWord}`
                    : `× ${r.targetWord}`
              )
              .join(' · ')}
          </span>
        </div>
      ) : null}
    </div>
  );
};
