import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookMarked,
  CheckCircle2,
  Layers,
  RotateCcw,
  Search,
  Trash2,
  Volume2,
  X,
  Zap,
} from 'lucide-react';
import { ActivityType } from '../types';
import type { UnknownWordStatus } from '../types/tutor';
import { useApp } from '../context/AppContext';
import { cycleUnknownWordStatus } from '../utils/classroomPlaylist';
import {
  buildUnknownWordsFlashcardDeck,
  buildUnknownWordsQuizRound,
  getNextStatusAfterQuizResult,
  getUnknownWordsReadyCount,
  type UnknownWordsQuizQuestion,
} from '../utils/unknownWordsStudy';
import { formatAmericanIpa } from '../utils/dictionaryCategories';
import { ttsSpeaker } from '../services/speechMedia';
import { useUnknownWords } from '../services/unknownWordsService';

export const UnknownWordsPanel: React.FC<{
  uid?: string;
  isArabic: boolean;
  onClose?: () => void;
  compact?: boolean;
}> = ({ uid, isArabic, onClose, compact = false }) => {
  const { saveCustomDeck, awardActivity, navigate, toast, sfx } = useApp();
  const { words, setStatus, remove } = useUnknownWords(uid);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | UnknownWordStatus>('ALL');
  const [creatingDeck, setCreatingDeck] = useState(false);
  const [deckCreated, setDeckCreated] = useState(false);

  // Speed Quiz inline drill state
  const [quizOpen, setQuizOpen] = useState(false);
  const [quizDir, setQuizDir] = useState<'EN_AR' | 'AR_EN'>('EN_AR');
  const [quizQuestions, setQuizQuestions] = useState<UnknownWordsQuizQuestion[]>([]);
  const [quizIdx, setQuizIdx] = useState(0);
  const [quizPicked, setQuizPicked] = useState<number | null>(null);
  const [quizScore, setQuizScore] = useState(0);
  const [quizStreak, setQuizStreak] = useState(0);
  const [quizMissed, setQuizMissed] = useState<UnknownWordsQuizQuestion[]>([]);
  const [quizDone, setQuizDone] = useState(false);

  const counts = useMemo(() => {
    const out = { ALL: words.length, UNKNOWN: 0, LEARNING: 0, MASTERED: 0 };
    for (const w of words) out[w.status] += 1;
    return out;
  }, [words]);

  const readyToStudyCount = useMemo(() => getUnknownWordsReadyCount(words), [words]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return words.filter((w) => {
      if (statusFilter !== 'ALL' && w.status !== statusFilter) return false;
      if (!q) return true;
      return (
        w.word.toLowerCase().includes(q) ||
        w.arabic.toLowerCase().includes(q) ||
        (w.contextSnippet || '').toLowerCase().includes(q)
      );
    });
  }, [words, search, statusFilter]);

  const statusLabel = (st: UnknownWordStatus) => {
    if (st === 'MASTERED') return isArabic ? 'متقَن' : 'Mastered';
    if (st === 'LEARNING') return isArabic ? 'قيد التعلم' : 'Learning';
    return isArabic ? 'غير معروف' : 'Unknown';
  };

  const statusColor = (st: UnknownWordStatus) => {
    if (st === 'MASTERED') return 'var(--tertiary)';
    if (st === 'LEARNING') return 'var(--accent)';
    return 'var(--secondary)';
  };

  const handleCreateFlashcardDeck = async () => {
    if (words.length === 0 || creatingDeck) return;
    setCreatingDeck(true);
    try {
      const deck = buildUnknownWordsFlashcardDeck(words, {
        includeMastered: readyToStudyCount === 0,
        maxCards: 30,
        isArabic,
      });
      await saveCustomDeck(deck);
      setDeckCreated(true);
      sfx.playSuccess();
      toast(
        isArabic
          ? `تم إنشاء مجموعة «${deck.title}» (${deck.cards.length} بطاقة)!`
          : `Created deck "${deck.title}" (${deck.cards.length} cards)!`,
        'badge',
      );
    } finally {
      setCreatingDeck(false);
    }
  };

  const startSpeedQuiz = async (nextDir: 'EN_AR' | 'AR_EN' = quizDir) => {
    if (words.length === 0) return;
    sfx.playClick();
    let fallbackDistractors: Array<{ id: string; word: string; arabic: string }> = [];
    if (words.length < 4) {
      try {
        const dictMod = await import('../data/dictionary');
        fallbackDistractors = dictMod.CURATED_DICTIONARY.slice(0, 40).map((d) => ({
          id: `fallback_${d.id}`,
          word: d.english,
          arabic: d.arabic,
        }));
      } catch {
        // Proceed with available words
      }
    }

    const round = buildUnknownWordsQuizRound(words, {
      direction: nextDir,
      size: Math.min(8, Math.max(4, words.length)),
      includeMastered: readyToStudyCount === 0,
      fallbackDistractors,
      seed: `${Date.now()}_${Math.random()}`,
    });
    if (round.length === 0) {
      toast(
        isArabic
          ? 'أضف كلمتين على الأقل لبدء الاختبار السريع.'
          : 'Save at least 2 words to start a speed quiz.',
        'info',
      );
      return;
    }
    setQuizDir(nextDir);
    setQuizQuestions(round);
    setQuizIdx(0);
    setQuizPicked(null);
    setQuizScore(0);
    setQuizStreak(0);
    setQuizMissed([]);
    setQuizDone(false);
    setQuizOpen(true);
  };

  const handleAnswer = (optIdx: number) => {
    if (quizPicked !== null) return;
    const cur = quizQuestions[quizIdx];
    if (!cur) return;
    setQuizPicked(optIdx);
    const isCorrect = optIdx === cur.correctIndex;
    if (isCorrect) {
      sfx.playSuccess();
      setQuizScore((s) => s + 1);
      setQuizStreak((st) => st + 1);
    } else {
      sfx.playClick();
      setQuizStreak(0);
      setQuizMissed((prev) =>
        prev.some((q) => q.wordId === cur.wordId) ? prev : [...prev, cur],
      );
    }
    const existing = words.find((w) => w.id === cur.wordId);
    if (existing) {
      const nextStatus = getNextStatusAfterQuizResult(existing.status, isCorrect);
      if (nextStatus !== existing.status) {
        void setStatus(existing.id, nextStatus);
      }
    }
  };

  const handleNextQuizStep = () => {
    if (quizIdx + 1 >= quizQuestions.length) {
      setQuizDone(true);
      const total = Math.max(1, quizQuestions.length);
      const accuracyPct = Math.round((quizScore / total) * 100);
      void awardActivity({
        activityType: ActivityType.QUIZ,
        title: isArabic ? 'اختبار الكلمات غير المعروفة' : 'Unknown Words Speed Quiz',
        cefrLevel: 'B1',
        score: quizScore * 120,
        xpDelta: Math.max(15, quizScore * 12),
        accuracyPct,
        wordsPracticed: total,
        durationMinutes: Math.max(1, Math.round(total / 3)),
        quizzesPlayedDelta: 1,
      });
      return;
    }
    setQuizIdx((i) => i + 1);
    setQuizPicked(null);
  };

  const handleRetryMissed = () => {
    if (quizMissed.length === 0) return;
    sfx.playClick();
    setQuizQuestions(quizMissed);
    setQuizIdx(0);
    setQuizPicked(null);
    setQuizScore(0);
    setQuizStreak(0);
    setQuizMissed([]);
    setQuizDone(false);
  };

  if (quizOpen) {
    const cur = quizQuestions[quizIdx];
    const total = Math.max(1, quizQuestions.length);
    const pct = quizDone ? 100 : Math.round(((quizIdx + (quizPicked !== null ? 1 : 0)) / total) * 100);
    const accuracyPct = Math.round((quizScore / total) * 100);

    return (
      <section
        className={compact ? 'stack-sm' : 'card stack-md'}
        dir={isArabic ? 'rtl' : 'ltr'}
        data-testid="unknown-words-quiz-panel"
      >
        <div className="row-between" style={{ gap: 8, flexWrap: 'wrap' }}>
          <div className="row" style={{ gap: 8, alignItems: 'center' }}>
            <button
              type="button"
              className="btn-icon"
              style={{ minWidth: 40, minHeight: 40 }}
              aria-label={isArabic ? 'رجوع للقائمة' : 'Back to list'}
              onClick={() => setQuizOpen(false)}
            >
              <ArrowLeft size={16} />
            </button>
            <strong className="small">
              {isArabic ? 'اختبار سريع للكلمات غير المعروفة' : 'Unknown Words Speed Quiz'}
            </strong>
          </div>
          <div className="row" style={{ gap: 6 }}>
            <button
              type="button"
              className={`chip ${quizDir === 'EN_AR' ? 'selected' : ''}`}
              style={{ minHeight: 36 }}
              onClick={() => void startSpeedQuiz('EN_AR')}
            >
              EN → AR
            </button>
            <button
              type="button"
              className={`chip ${quizDir === 'AR_EN' ? 'selected' : ''}`}
              style={{ minHeight: 36 }}
              onClick={() => void startSpeedQuiz('AR_EN')}
            >
              AR → EN
            </button>
            {onClose ? (
              <button
                type="button"
                className="btn-icon"
                aria-label={isArabic ? 'إغلاق' : 'Close'}
                onClick={onClose}
              >
                <X size={16} />
              </button>
            ) : null}
          </div>
        </div>

        <div className="progress-track" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
          <div className="progress-fill mint" style={{ width: `${pct}%` }} />
        </div>

        {quizDone ? (
          <div className="surface-soft stack-md" style={{ padding: 22, borderRadius: 16, textAlign: 'center', alignItems: 'center' }}>
            <CheckCircle2 size={42} style={{ color: 'var(--tertiary)' }} />
            <div className="stack-xs" style={{ gap: 4 }}>
              <strong className="mono tabular-nums" style={{ fontSize: '1.6rem' }}>
                {accuracyPct}%
              </strong>
              <span className="small muted">
                {quizScore} / {total}{' '}
                {isArabic ? 'إجابة صحيحة — تم تحديث حالة الكلمات تلقائياً!' : 'correct — word statuses updated automatically!'}
              </span>
            </div>
            <div className="row" style={{ gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
              {quizMissed.length > 0 ? (
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ minHeight: 42 }}
                  data-testid="unknown-quiz-retry-missed-btn"
                  onClick={handleRetryMissed}
                >
                  <RotateCcw size={15} />
                  <span>
                    {isArabic
                      ? `إعادة الأخطاء (${quizMissed.length})`
                      : `Retry Missed (${quizMissed.length})`}
                  </span>
                </button>
              ) : null}
              <button
                type="button"
                className="btn btn-outline"
                style={{ minHeight: 42 }}
                onClick={() => void startSpeedQuiz(quizDir)}
              >
                <Zap size={15} />
                <span>{isArabic ? 'جولة جديدة' : 'New Round'}</span>
              </button>
              <button
                type="button"
                className="btn btn-outline"
                style={{ minHeight: 42 }}
                onClick={() => setQuizOpen(false)}
              >
                {isArabic ? 'العودة للقائمة' : 'Back to List'}
              </button>
            </div>
          </div>
        ) : cur ? (
          <div className="surface-soft stack-sm" style={{ padding: 16, borderRadius: 14, border: '1px solid var(--outline)' }}>
            <div className="row-between" style={{ gap: 8 }}>
              <span className="xs muted mono tabular-nums">
                {quizIdx + 1} / {total}
              </span>
              <span className="xs strong" style={{ color: 'var(--tertiary)' }}>
                {isArabic ? `سلسلة: ${quizStreak}` : `Streak: ${quizStreak}`}
              </span>
            </div>

            <div className="row-between" style={{ gap: 8, alignItems: 'center' }}>
              <div className="stack-xs" style={{ gap: 2, minWidth: 0 }}>
                <strong
                  dir={cur.direction === 'EN_AR' ? 'ltr' : 'rtl'}
                  className={cur.direction === 'AR_EN' ? 'arabic-text' : 'ltr-text'}
                  style={{ fontSize: '1.35rem' }}
                >
                  {cur.prompt}
                </strong>
                {cur.direction === 'EN_AR' && cur.phonetic ? (
                  <span className="xs mono muted" dir="ltr">{formatAmericanIpa(cur.phonetic)}</span>
                ) : null}
              </div>
              <button
                type="button"
                className="btn-icon"
                style={{ minWidth: 44, minHeight: 44 }}
                aria-label={isArabic ? `استمع لـ ${cur.speakText}` : `Pronounce ${cur.speakText}`}
                onClick={() => ttsSpeaker.speak(cur.speakText, { lang: 'en-US', rate: 0.92 })}
              >
                <Volume2 size={18} />
              </button>
            </div>

            {cur.contextSnippet && cur.direction === 'EN_AR' ? (
              <span className="xs muted" dir="auto">“{cur.contextSnippet}”</span>
            ) : null}

            <div className="stack-xs" style={{ gap: 8, marginTop: 4 }}>
              {cur.options.map((opt, idx) => {
                const answered = quizPicked !== null;
                const isCorrect = idx === cur.correctIndex;
                const isWrongPick = answered && idx === quizPicked && !isCorrect;
                const cls = answered
                  ? isCorrect
                    ? 'live-quiz-option-btn is-correct'
                    : isWrongPick
                    ? 'live-quiz-option-btn'
                    : 'live-quiz-option-btn'
                  : 'live-quiz-option-btn';
                return (
                  <button
                    key={`${cur.id}-${idx}`}
                    type="button"
                    disabled={answered}
                    data-testid={`unknown-quiz-opt-${idx}`}
                    className={cls}
                    style={
                      isWrongPick
                        ? {
                            borderColor: 'var(--secondary)',
                            background: 'color-mix(in srgb, var(--secondary) 14%, transparent)',
                            opacity: 1,
                          }
                        : undefined
                    }
                    dir={cur.direction === 'EN_AR' ? 'rtl' : 'ltr'}
                    onClick={() => handleAnswer(idx)}
                  >
                    <span className={cur.direction === 'EN_AR' ? 'arabic-text' : 'ltr-text'}>
                      {opt}
                    </span>
                  </button>
                );
              })}
            </div>

            {quizPicked !== null ? (
              <div className="row" style={{ justifyContent: 'flex-end', marginTop: 4 }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ minHeight: 42 }}
                  data-testid="unknown-quiz-next-btn"
                  onClick={handleNextQuizStep}
                >
                  {quizIdx + 1 >= total
                    ? isArabic ? 'عرض النتيجة' : 'See Results'
                    : isArabic ? 'التالي' : 'Next'}
                </button>
              </div>
            ) : null}
          </div>
        ) : null}
      </section>
    );
  }

  return (
    <section
      className={compact ? 'stack-sm' : 'card stack-md'}
      dir={isArabic ? 'rtl' : 'ltr'}
      data-testid="unknown-words-panel"
    >
      <div className="row-between" style={{ gap: 8, flexWrap: 'wrap' }}>
        <div className="row" style={{ gap: 8, minWidth: 0 }}>
          <BookMarked size={18} style={{ color: 'var(--primary)', flexShrink: 0 }} />
          <div className="stack-xs" style={{ gap: 1 }}>
            <strong className={compact ? 'small' : 'card-title'} style={{ margin: 0 }}>
              {isArabic ? 'قائمة الكلمات غير المعروفة' : 'Unknown Words List'}
            </strong>
            <span className="xs muted">
              {isArabic
                ? `${words.length} كلمة محفوظة · ${readyToStudyCount} جاهزة للمراجعة`
                : `${words.length} saved · ${readyToStudyCount} ready to study`}
            </span>
          </div>
        </div>

        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          {words.length > 0 ? (
            <>
              <button
                type="button"
                className="btn btn-primary"
                style={{ minHeight: 40, padding: '4px 12px', fontSize: 12 }}
                data-testid="unknown-words-quiz-btn"
                onClick={() => void startSpeedQuiz(quizDir)}
              >
                <Zap size={14} aria-hidden="true" />
                <span>{isArabic ? 'اختبار سريع' : 'Speed Quiz'}</span>
              </button>
              <button
                type="button"
                className="btn btn-outline"
                style={{ minHeight: 40, padding: '4px 12px', fontSize: 12 }}
                disabled={creatingDeck}
                data-testid="unknown-words-deck-btn"
                onClick={() => void handleCreateFlashcardDeck()}
              >
                <Layers size={14} aria-hidden="true" />
                <span>
                  {creatingDeck
                    ? '...'
                    : isArabic ? 'بطاقات' : 'Make Deck'}
                </span>
              </button>
              {deckCreated ? (
                <button
                  type="button"
                  className="btn btn-mint"
                  style={{ minHeight: 40, padding: '4px 12px', fontSize: 12 }}
                  data-testid="unknown-words-open-cards-btn"
                  onClick={() => {
                    onClose?.();
                    navigate('cards');
                  }}
                >
                  {isArabic ? 'فتح البطاقات ←' : 'Open Cards →'}
                </button>
              ) : null}
            </>
          ) : null}
          {onClose ? (
            <button
              type="button"
              className="btn-icon"
              aria-label={isArabic ? 'إغلاق' : 'Close'}
              onClick={onClose}
            >
              <X size={16} />
            </button>
          ) : null}
        </div>
      </div>

      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <div style={{ position: 'relative', flex: '1 1 200px', minWidth: 0 }}>
          <Search
            size={15}
            aria-hidden="true"
            style={{
              position: 'absolute',
              insetInlineStart: 12,
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--muted)',
              pointerEvents: 'none',
            }}
          />
          <input
            type="search"
            className="field"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={isArabic ? 'ابحث في كلماتك...' : 'Search your unknown words...'}
            style={{ paddingInlineStart: 36, minHeight: 42 }}
            data-testid="unknown-words-search"
          />
        </div>
      </div>

      <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
        {(['ALL', 'UNKNOWN', 'LEARNING', 'MASTERED'] as const).map((st) => {
          const active = statusFilter === st;
          const label = st === 'ALL' ? (isArabic ? 'الكل' : 'All') : statusLabel(st);
          return (
            <button
              key={st}
              type="button"
              className={active ? 'btn btn-primary' : 'btn btn-outline'}
              style={{ minHeight: 38, padding: '4px 12px', fontSize: 12 }}
              onClick={() => setStatusFilter(st)}
            >
              <span>{label}</span>
              <bdi dir="ltr" className="mono tabular-nums" style={{ opacity: 0.85 }}>
                {counts[st]}
              </bdi>
            </button>
          );
        })}
      </div>

      {filtered.length === 0 ? (
        <div
          className="surface-soft stack-xs"
          style={{ padding: 20, borderRadius: 14, textAlign: 'center', alignItems: 'center' }}
        >
          <BookMarked size={26} style={{ color: 'var(--muted)', opacity: 0.7 }} />
          <strong className="small">
            {words.length === 0
              ? isArabic
                ? 'لا توجد كلمات محفوظة بعد'
                : 'No unknown words yet'
              : isArabic
              ? 'لا توجد نتائج مطابقة'
              : 'No matching words'}
          </strong>
          <span className="xs muted">
            {isArabic
              ? 'اضغط على أي كلمة داخل نص الجلسة المباشرة ثم اختر "إضافة إلى كلماتي غير المعروفة".'
              : 'Tap any word inside a live session transcript and choose "Add to Unknown Words".'}
          </span>
        </div>
      ) : (
        <div className="stack-xs" style={{ gap: 8 }}>
          {filtered.map((entry) => {
            const ipa = formatAmericanIpa(entry.phonetic || '');
            return (
              <article
                key={entry.id}
                className="surface-soft stack-xs"
                style={{
                  padding: '12px 14px',
                  borderRadius: 14,
                  border: '1px solid var(--outline)',
                  borderInlineStart: `3.5px solid ${statusColor(entry.status)}`,
                  gap: 6,
                }}
                data-testid={`unknown-word-row-${entry.id}`}
              >
                <div className="row-between" style={{ gap: 8, flexWrap: 'wrap' }}>
                  <div className="stack-xs" style={{ gap: 1, minWidth: 0 }}>
                    <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                      <strong className="small ltr-text" dir="ltr" style={{ fontSize: '1rem' }}>
                        {entry.word}
                      </strong>
                      {ipa ? (
                        <span className="xs mono muted ltr-text" dir="ltr">
                          {ipa}
                        </span>
                      ) : null}
                      {entry.partOfSpeech ? (
                        <span className="xs muted">{entry.partOfSpeech}</span>
                      ) : null}
                    </div>
                    <span className="arabic-text strong" dir="rtl" style={{ fontSize: '1.05rem', color: 'var(--primary)' }}>
                      {entry.arabic}
                    </span>
                  </div>

                  <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-outline"
                      style={{ minHeight: 38, padding: '2px 10px', fontSize: 12 }}
                      onClick={() => void setStatus(entry.id, cycleUnknownWordStatus(entry.status))}
                      title={isArabic ? 'تغيير حالة الحفظ' : 'Cycle learning status'}
                    >
                      <span
                        aria-hidden="true"
                        style={{
                          width: 8,
                          height: 8,
                          borderRadius: 999,
                          background: statusColor(entry.status),
                          display: 'inline-block',
                        }}
                      />
                      <span>{statusLabel(entry.status)}</span>
                    </button>
                    <button
                      type="button"
                      className="btn-icon"
                      style={{ minWidth: 38, minHeight: 38 }}
                      aria-label={isArabic ? `نطق ${entry.word}` : `Listen to ${entry.word}`}
                      onClick={() => ttsSpeaker.speak(entry.word, { lang: 'en-US', rate: 1.0 })}
                    >
                      <Volume2 size={15} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline"
                      style={{ minHeight: 38, padding: '2px 8px', fontSize: 11 }}
                      aria-label={isArabic ? `نطق بطيء لـ ${entry.word}` : `Slow pronunciation for ${entry.word}`}
                      onClick={() => ttsSpeaker.speak(entry.word, { lang: 'en-US', rate: 0.72 })}
                    >
                      0.72x
                    </button>
                    <button
                      type="button"
                      className="btn-icon"
                      style={{ minWidth: 38, minHeight: 38, color: 'var(--secondary)' }}
                      aria-label={isArabic ? `حذف ${entry.word}` : `Remove ${entry.word}`}
                      onClick={() => void remove(entry.id)}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>

                {entry.contextSnippet ? (
                  <p className="xs muted" dir="auto" style={{ margin: 0, lineHeight: 1.5 }}>
                    “{entry.contextSnippet}”
                  </p>
                ) : null}
                {entry.sourceSessionTitle ? (
                  <span className="xs muted" style={{ opacity: 0.85 }} dir="auto">
                    {isArabic ? 'الجلسة: ' : 'Session: '}
                    {entry.sourceSessionTitle}
                  </span>
                ) : null}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};
