import React, { useState } from 'react';
import { BookOpen, CheckCircle2, FileQuestion, Gamepad2, Loader2, Sparkles, X } from 'lucide-react';
import type { TutorGameKind, TutorLanguageMode, TutorStarterPackDraft } from '../../types/tutor';
import { generateChamberStarterPack, saveChamberStarterPack } from '../../services/tutorChamberService';
import { formatTutorChamberError } from '../../utils/tutorChamber';

const GAME_KIND_OPTIONS: Array<{ value: TutorGameKind; en: string; ar: string }> = [
  { value: 'VOCAB_MATCH', en: 'Vocab Match', ar: 'مطابقة المفردات' },
  { value: 'WORD_SCRAMBLE', en: 'Word Scramble', ar: 'ترتيب الحروف' },
  { value: 'SPEED_BLITZ', en: 'Speed Blitz', ar: 'التحدي السريع' },
  { value: 'MISSING_WORD', en: 'Missing Word', ar: 'الكلمة الناقصة' },
];

export const ChamberStarterPackModal: React.FC<{
  chamberId: string;
  authorUid: string;
  cefrLevel: string;
  languageMode: TutorLanguageMode;
  nextOrderIndex: number;
  isArabic: boolean;
  onClose: () => void;
  onNavigateTab: (tab: 'LESSONS' | 'QUIZZES' | 'GAMES') => void;
  toast: (msg: string, kind?: 'info' | 'badge' | 'error') => void;
}> = ({
  chamberId,
  authorUid,
  cefrLevel,
  languageMode,
  nextOrderIndex,
  isArabic,
  onClose,
  onNavigateTab,
  toast,
}) => {
  const [topic, setTopic] = useState('');
  const [notes, setNotes] = useState('');
  const [gameKind, setGameKind] = useState<TutorGameKind>('VOCAB_MATCH');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [createdPack, setCreatedPack] = useState<TutorStarterPackDraft | null>(null);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (topic.trim().length < 2) {
      setError(isArabic ? 'أدخل موضوع الدرس أولاً (حرفين على الأقل).' : 'Enter a lesson topic (at least 2 characters).');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const pack = await generateChamberStarterPack({
        topic,
        notes,
        cefrLevel,
        languageMode,
        gameKind,
      });
      await saveChamberStarterPack({
        chamberId,
        authorUid,
        pack,
        nextOrderIndex,
      });
      setCreatedPack(pack);
      toast(
        isArabic
          ? 'تم إنشاء حزمة المسودات: درس + اختبار + لعبة!'
          : 'Draft lesson, quiz, and game created together!',
        'badge',
      );
    } catch (err) {
      setError(formatTutorChamberError(err, isArabic, undefined, { isManager: true }));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="modal-root"
      role="dialog"
      aria-modal="true"
      aria-labelledby="starter-pack-modal-title"
      data-testid="chamber-starter-pack-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div className="modal-card tutor-modal-card stack-md" dir={isArabic ? 'rtl' : 'ltr'} style={{ maxWidth: 520 }}>
        <div className="row-between" style={{ gap: 8 }}>
          <div className="row" style={{ gap: 8, alignItems: 'center' }}>
            <Sparkles size={18} style={{ color: 'var(--primary)' }} />
            <h2 id="starter-pack-modal-title" className="card-title" style={{ margin: 0 }}>
              {isArabic ? 'مولّد الحزمة الدراسية بالذكاء الاصطناعي' : 'AI Starter Pack Generator'}
            </h2>
          </div>
          <button
            type="button"
            className="btn-icon"
            aria-label={isArabic ? 'إغلاق' : 'Close'}
            disabled={busy}
            onClick={onClose}
          >
            <X size={16} />
          </button>
        </div>

        {createdPack ? (
          <div className="stack-md" data-testid="starter-pack-created-summary">
            <div
              className="surface-soft row"
              style={{ gap: 10, padding: '12px 14px', borderRadius: 12, alignItems: 'flex-start' }}
            >
              <CheckCircle2 size={20} style={{ color: 'var(--tertiary)', flexShrink: 0, marginTop: 2 }} />
              <div className="stack-xs" style={{ gap: 2 }}>
                <strong className="small">
                  {isArabic
                    ? 'تم حفظ المسودات الثلاث المرتبطة بنجاح!'
                    : 'Saved 3 linked drafts to your chamber!'}
                </strong>
                <span className="xs muted">
                  {isArabic
                    ? 'راجعها وعدّلها ثم انشرها للطلاب عندما تكون جاهزاً.'
                    : 'Review, edit, and publish each draft whenever you are ready.'}
                </span>
              </div>
            </div>

            <div className="stack-xs" style={{ gap: 8 }}>
              <button
                type="button"
                className="card row-between tactile-card"
                style={{ padding: '10px 14px', width: '100%', textAlign: 'start' }}
                onClick={() => {
                  onNavigateTab('LESSONS');
                  onClose();
                }}
              >
                <span className="row" style={{ gap: 8, minWidth: 0, flex: '1 1 160px' }}>
                  <BookOpen size={16} style={{ color: 'var(--primary)', flexShrink: 0 }} />
                  <span className="small strong" dir="auto" style={{ overflowWrap: 'anywhere' }}>{createdPack.lesson.title}</span>
                </span>
                <span className="xs muted">
                  {createdPack.lesson.vocab.length} {isArabic ? 'مفردة · مسودة' : 'words · Draft'}
                </span>
              </button>

              <button
                type="button"
                className="card row-between tactile-card"
                style={{ padding: '10px 14px', width: '100%', textAlign: 'start', gap: 10, flexWrap: 'wrap' }}
                onClick={() => {
                  onNavigateTab('QUIZZES');
                  onClose();
                }}
              >
                <span className="row" style={{ gap: 8, minWidth: 0, flex: '1 1 160px' }}>
                  <FileQuestion size={16} style={{ color: 'var(--tertiary)', flexShrink: 0 }} />
                  <span className="small strong" dir="auto" style={{ overflowWrap: 'anywhere' }}>{createdPack.quiz.title}</span>
                </span>
                <span className="xs muted">
                  {createdPack.quiz.questions.length} {isArabic ? 'سؤال · مسودة' : 'Qs · Draft'}
                </span>
              </button>

              <button
                type="button"
                className="card row-between tactile-card"
                style={{ padding: '10px 14px', width: '100%', textAlign: 'start', gap: 10, flexWrap: 'wrap' }}
                onClick={() => {
                  onNavigateTab('GAMES');
                  onClose();
                }}
              >
                <span className="row" style={{ gap: 8, minWidth: 0, flex: '1 1 160px' }}>
                  <Gamepad2 size={16} style={{ color: 'var(--accent)', flexShrink: 0 }} />
                  <span className="small strong" dir="auto" style={{ overflowWrap: 'anywhere' }}>{createdPack.game.title}</span>
                </span>
                <span className="xs muted">
                  {createdPack.game.pairs.length} {isArabic ? 'بطاقة · مسودة' : 'pairs · Draft'}
                </span>
              </button>
            </div>

            <div className="tutor-modal-footer">
              <button type="button" className="btn btn-primary" onClick={onClose}>
                {isArabic ? 'تم' : 'Done'}
              </button>
            </div>
          </div>
        ) : (
          <form className="stack-sm" onSubmit={(e) => void handleGenerate(e)}>
            <p className="xs muted" style={{ margin: 0, lineHeight: 1.55 }}>
              {isArabic
                ? 'ينشئ درساً + اختباراً مرتبطاً + لعبة مفردات معاً كمسودات جاهزة للمراجعة في نقرة واحدة.'
                : 'Generates a linked draft lesson, quiz, and vocabulary game in one pack ready for review.'}
            </p>

            <label className="stack-xs" style={{ gap: 4 }}>
              <span className="xs strong">{isArabic ? 'موضوع الدرس' : 'Lesson topic'}</span>
              <input
                type="text"
                className="field"
                dir="auto"
                maxLength={140}
                required
                disabled={busy}
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder={isArabic ? 'مثال: طلب الطعام في المطار' : 'e.g., Ordering food at the airport'}
              />
            </label>

            <label className="stack-xs" style={{ gap: 4 }}>
              <span className="xs strong">{isArabic ? 'ملاحظات أو أهداف (اختياري)' : 'Focus notes or outline (optional)'}</span>
              <textarea
                className="field"
                dir="auto"
                rows={3}
                maxLength={1200}
                disabled={busy}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={
                  isArabic
                    ? 'أضف كلمات معينة أو نقاط قواعد تريد تضمينها...'
                    : 'Add target words, grammar points, or class level hints...'
                }
              />
            </label>

            <label className="stack-xs" style={{ gap: 4 }}>
              <span className="xs strong">{isArabic ? 'نوع لعبة المفردات المرفقة' : 'Included game type'}</span>
              <select
                className="field"
                disabled={busy}
                value={gameKind}
                onChange={(e) => setGameKind(e.target.value as TutorGameKind)}
              >
                {GAME_KIND_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {isArabic ? opt.ar : opt.en}
                  </option>
                ))}
              </select>
            </label>

            {error ? (
              <div className="xs" role="alert" style={{ color: 'var(--secondary)' }}>
                {error}
              </div>
            ) : null}

            <div className="tutor-modal-footer">
              <button type="button" className="btn btn-outline" disabled={busy} onClick={onClose}>
                {isArabic ? 'إلغاء' : 'Cancel'}
              </button>
              <button type="submit" className="btn btn-primary" disabled={busy}>
                {busy ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />}
                <span>
                  {busy
                    ? isArabic ? 'جارٍ التوليد...' : 'Generating...'
                    : isArabic ? 'إنشاء الحزمة' : 'Create Starter Pack'}
                </span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
