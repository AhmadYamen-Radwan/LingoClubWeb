import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityType, CefrLevel, FlashcardDeck, FlashcardItem, SrsRating } from '../types';
import { useApp } from '../context/AppContext';
import { FLASHCARD_DECKS } from '../data/curatedContent';
import { WEEKLY_CURRICULUM } from '../data/weeklyCurriculum';
import { CEFR_LEVELS } from '../utils/constants';
import { ttsSpeaker } from '../services/speechMedia';
import { CefrBadge } from '../components/CefrBadge';
import { hasArabicChars, resolveTextDirection } from '../utils/gameLogic';
import { VOICE_PENDING_DRILL_STORAGE_KEY, buildVoiceDrillFromText } from '../utils/voiceTraining';
import {
  LEARNED_WEEKLY_DECK_ID,
  MISTAKES_SRS_DECK_ID,
  SMART_DUE_QUEUE_ID,
  TypedRecallEvaluation,
  buildLearnedWeeklyDeck,
  buildMistakeSrsDeck,
  buildUnifiedSrsQueue,
  evaluateTypedRecall,
  formatSrsInterval,
  previewSrsIntervals,
  summarizeSrsProgress,
} from '../utils/srsFlashcards';

export const CardsView: React.FC = () => {
  const {
    customDecks,
    saveCustomDeck,
    deleteCustomDeck,
    awardActivity,
    cardMasteryMap,
    weeklyProgress,
    mistakes,
    resolveMistake,
    recordCardMastery,
    profile,
    sfx,
    triggerHaptic,
    toast,
    triggerConfetti,
    navigate,
    uiLanguage,
    tr,
  } = useApp();

  const learnedWeeklyDeck = useMemo(
    () => buildLearnedWeeklyDeck(weeklyProgress, WEEKLY_CURRICULUM, uiLanguage),
    [weeklyProgress, uiLanguage]
  );

  const mistakeSrsDeck = useMemo(
    () => buildMistakeSrsDeck(mistakes, uiLanguage),
    [mistakes, uiLanguage]
  );

  const deckList = useMemo(
    () => [...customDecks, ...FLASHCARD_DECKS],
    [customDecks]
  );

  const [selectedScope, setSelectedScope] = useState<string>(SMART_DUE_QUEUE_ID);
  const [cardIdx, setCardIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [dueOnly, setDueOnly] = useState(true);
  const [reverseMode, setReverseMode] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(false);
  const [typeRecallMode, setTypeRecallMode] = useState(false);
  const [audioOnlyMode, setAudioOnlyMode] = useState(false);
  const [typedInput, setTypedInput] = useState('');
  const [recallResult, setRecallResult] = useState<TypedRecallEvaluation | null>(null);
  const [sessionReviewed, setSessionReviewed] = useState(0);
  const [sessionMastered, setSessionMastered] = useState(0);
  const [nowTickMs, setNowTickMs] = useState(() => Date.now());

  // Create deck drawer
  const [creating, setCreating] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newLevel, setNewLevel] = useState<string>(profile.learningLevel || CefrLevel.B1);
  const [newCardsText, setNewCardsText] = useState(
    'resilient | مرن وقوي | Teams stay resilient under pressure.\nclarify | يوضح | Please clarify the deadline.'
  );

  // Scope cards (all in selected scope) + filtered active queue
  const scopeAllCards = useMemo(
    () =>
      buildUnifiedSrsQueue({
        decks: deckList,
        weeklyProgress,
        weekCurriculum: WEEKLY_CURRICULUM,
        masteryMap: cardMasteryMap,
        mistakes,
        scope: selectedScope,
        onlyDue: false,
        nowMs: nowTickMs,
        lang: uiLanguage,
      }),
    [cardMasteryMap, deckList, mistakes, nowTickMs, selectedScope, uiLanguage, weeklyProgress]
  );

  const queueCards = useMemo(
    () => (dueOnly ? scopeAllCards.filter((item) => item.isDue) : scopeAllCards),
    [dueOnly, scopeAllCards]
  );

  const summary = useMemo(
    () => summarizeSrsProgress(scopeAllCards, nowTickMs),
    [nowTickMs, scopeAllCards]
  );

  const safeIdx = queueCards.length > 0 ? cardIdx % queueCards.length : 0;
  const curItem = queueCards[safeIdx];
  const curCard = curItem?.card;
  const curState = curItem?.state;
  const curIsDue = curItem?.isDue ?? false;

  const intervalPreviews = useMemo(
    () => previewSrsIntervals(curState, nowTickMs, uiLanguage),
    [curState, nowTickMs, uiLanguage]
  );

  const isCustomDeckSelected =
    selectedScope !== SMART_DUE_QUEUE_ID &&
    selectedScope !== LEARNED_WEEKLY_DECK_ID &&
    selectedScope !== MISTAKES_SRS_DECK_ID &&
    customDecks.some((d) => d.id === selectedScope);

  const flipCard = useCallback(() => {
    sfx.playFlip();
    triggerHaptic('soft');
    setFlipped((prev) => {
      const next = !prev;
      if ((autoSpeak || audioOnlyMode) && curCard?.term && ((reverseMode && next) || (!reverseMode && !next))) {
        ttsSpeaker.speak(curCard.term);
      }
      return next;
    });
  }, [audioOnlyMode, autoSpeak, curCard?.term, reverseMode, sfx, triggerHaptic]);

  const moveCard = useCallback(
    (delta: number) => {
      if (queueCards.length === 0) return;
      sfx.playClick();
      setFlipped(false);
      setTypedInput('');
      setRecallResult(null);
      setCardIdx((i) => {
        const nextIdx = (i + delta + queueCards.length) % queueCards.length;
        const nextTerm = queueCards[nextIdx]?.card.term;
        if ((autoSpeak || audioOnlyMode) && !reverseMode && nextTerm) {
          ttsSpeaker.speak(nextTerm);
        }
        return nextIdx;
      });
    },
    [audioOnlyMode, autoSpeak, queueCards, reverseMode, sfx]
  );

  const handleRateCard = useCallback(
    async (rating: SrsRating) => {
      if (!curItem) return;
      const now = Date.now();
      setNowTickMs(now);
      const isPositive = rating === 'GOOD' || rating === 'EASY';

      if (rating === 'AGAIN') {
        sfx.playClick();
        triggerHaptic('error');
      } else if (rating === 'HARD') {
        sfx.playClick();
        triggerHaptic('soft');
      } else {
        sfx.playSuccess();
        triggerHaptic('success');
      }

      const willClearDueQueue = dueOnly && queueCards.length === 1 && curIsDue;

      const { state: nextState, awardXpEligible } = await recordCardMastery({
        cardKey: curItem.cardKey,
        deckId: curItem.deckId,
        known: rating !== 'AGAIN',
        rating,
      });

      const nextReviewed = sessionReviewed + 1;
      setSessionReviewed(nextReviewed);
      setFlipped(false);
      setTypedInput('');
      setRecallResult(null);

      if (rating === 'EASY' && curItem.source === 'MISTAKE_SYNC' && curItem.mistakeId) {
        resolveMistake(curItem.mistakeId);
      }

      // Advance index cleanly: in dueOnly mode the rated card drops out of dueNow, so clamp index;
      // in all-cards mode move to the next card.
      if (dueOnly) {
        setCardIdx((i) => (queueCards.length > 1 ? i % (queueCards.length - 1) : 0));
      } else if (queueCards.length > 1) {
        const nextIdx = (safeIdx + 1) % queueCards.length;
        setCardIdx(nextIdx);
        if ((autoSpeak || audioOnlyMode) && !reverseMode && queueCards[nextIdx]?.card.term) {
          ttsSpeaker.speak(queueCards[nextIdx].card.term);
        }
      }

      const nextIntervalStr = formatSrsInterval(
        Math.max(60000, nextState.nextReviewAtMs - now),
        uiLanguage
      );

      if (isPositive && (awardXpEligible || curIsDue)) {
        const xpDelta = rating === 'EASY' ? 20 : 15;
        const nextMastered = sessionMastered + 1;
        setSessionMastered(nextMastered);

        if (willClearDueQueue) {
          triggerConfetti({
            variant: 'victory',
            title: 'SRS Review Queue Cleared!',
            arTitle: 'خلّصت كل البطاقات المستحقّة!',
            subtitle: `${nextReviewed} ${tr('cards reviewed this session', 'بطاقة تمت مراجعتها بهالجلسة')}`,
            xp: xpDelta,
          });
        } else if (nextMastered % 5 === 0) {
          triggerConfetti({
            variant: 'lesson',
            title: `${nextMastered} Cards Strengthened!`,
            arTitle: `ثبّتت ${nextMastered} بطاقات!`,
            subtitle: curItem.deckTitle,
            xp: xpDelta,
          });
        }

        void awardActivity({
          activityType: ActivityType.CARDS,
          title: `${curItem.deckTitle} · SRS ${rating}`,
          cefrLevel: curItem.cefrLevel,
          score: rating === 'EASY' ? 35 : 25,
          xpDelta,
          cardsMasteredDelta: curState?.mastered ? 0 : 1,
          wordsPracticed: 1,
        });

        toast(
          tr(
            `Box ${nextState.srsBox}/5 · Next review in ${nextIntervalStr} (+${xpDelta} XP)`,
            `صندوق ${nextState.srsBox}/5 · المراجعة الجاية بعد ${nextIntervalStr} (+${xpDelta} XP)`
          ),
          'info'
        );
      } else if (rating === 'AGAIN') {
        toast(
          tr(
            `Reset to Box 1 · Re-queued in ${nextIntervalStr}`,
            `رجعت للصندوق 1 · بتنفتح بعد ${nextIntervalStr}`
          ),
          'info'
        );
      } else {
        toast(
          tr(
            `Scheduled in ${nextIntervalStr} (Box ${nextState.srsBox}/5)`,
            `تجدولت بعد ${nextIntervalStr} (صندوق ${nextState.srsBox}/5)`
          ),
          'info'
        );
      }
    },
    [
      audioOnlyMode,
      autoSpeak,
      awardActivity,
      curIsDue,
      curItem,
      curState?.mastered,
      dueOnly,
      queueCards,
      recordCardMastery,
      resolveMistake,
      reverseMode,
      safeIdx,
      sessionMastered,
      sessionReviewed,
      sfx,
      toast,
      tr,
      triggerConfetti,
      triggerHaptic,
      uiLanguage,
    ]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (creating) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if ((e.key === ' ' || e.key === 'Enter') && curCard) {
        if (tag === 'BUTTON' || target?.getAttribute('role') === 'button') return;
        e.preventDefault();
        flipCard();
        return;
      }

      if (!curCard) return;
      if (e.key === '1') {
        e.preventDefault();
        void handleRateCard('AGAIN');
      } else if (e.key === '2') {
        e.preventDefault();
        void handleRateCard('HARD');
      } else if (e.key === '3') {
        e.preventDefault();
        void handleRateCard('GOOD');
      } else if (e.key === '4') {
        e.preventDefault();
        void handleRateCard('EASY');
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        moveCard(1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        moveCard(-1);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [creating, curCard, flipCard, handleRateCard, moveCard]);

  const handleCreateDeck = async (e: React.FormEvent) => {
    e.preventDefault();
    const lines = newCardsText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const parsed: FlashcardItem[] = lines
      .map((l) => {
        const [term, translation, example] = l.split('|').map((s) => s.trim());
        return { term: term || '', translation: translation || '', exampleSentence: example || '' };
      })
      .filter((c) => c.term && c.translation);

    if (!newTitle.trim() || parsed.length === 0) {
      toast(
        tr(
          'Add a title and at least one "Term | Meaning | Example" line.',
          'حط عنوان وعلى الأقل سطر واحد بصيغة: الكلمة | المعنى | مثال.'
        ),
        'error'
      );
      return;
    }

    await saveCustomDeck({
      title: newTitle.trim(),
      subtitle: tr(`${parsed.length} custom cards`, `${parsed.length} بطاقة مخصّصة`),
      cefrLevel: newLevel,
      cards: parsed,
    });
    sfx.playSuccess();
    triggerHaptic('success');
    setCreating(false);
    setNewTitle('');
  };

  const isMistakeFrontPrompt = curItem?.source === 'MISTAKE_SYNC';
  const showMeaningOnFront = isMistakeFrontPrompt ? !reverseMode : reverseMode;

  const frontMainText = curCard
    ? showMeaningOnFront
      ? curCard.translation || curCard.meaning || curCard.term
      : curCard.term
    : '';
  const backMainText = curCard
    ? showMeaningOnFront
      ? curCard.term
      : curCard.translation || curCard.meaning || ''
    : '';

  const maxBoxCount = Math.max(1, ...summary.boxCounts);

  return (
    <div className="stack-sm" data-testid="cards-view">
      {/* Header */}
      <div className="row-between row-wrap">
        <div className="stack-xs" style={{ gap: 2 }}>
          <h1 className="display-title" style={{ margin: 0 }}>
            {tr('🧠 SRS Flashcards', '🧠 بطاقات التكرار المتباعد')}
          </h1>
          <span className="small muted">
            {tr(
              'Smart spaced repetition across decks & learned Weekly words with 3D flip recall',
              'مراجعة ذكية بالتكرار المتباعد للمجموعات وكلمات الأسبوع المتعلَّمة مع قلب ثلاثي الأبعاد'
            )}
          </span>
        </div>
        <div className="row">
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => {
              sfx.playClick();
              setCreating((v) => !v);
            }}
          >
            {creating ? tr('Cancel', 'إلغاء') : tr('+ New Deck', '+ مجموعة جديدة')}
          </button>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => navigate('home')}>
            {tr('← Home', '← الرئيسية')}
          </button>
        </div>
      </div>

      {/* SRS KPI Strip */}
      <div className="srs-stats-grid" data-testid="srs-stats-grid">
        <div className={`srs-stat-card ${summary.dueNow > 0 ? 'is-due' : ''}`}>
          <span className="srs-stat-value mono">{summary.dueNow}</span>
          <span className="srs-stat-label">{tr('Due Now', 'مستحقّة الآن')}</span>
        </div>
        <div className="srs-stat-card">
          <span className="srs-stat-value mono">{summary.learning + summary.newCount}</span>
          <span className="srs-stat-label">{tr('New & Learning', 'جديدة وقيد التعلّم')}</span>
        </div>
        <div className="srs-stat-card">
          <span className="srs-stat-value mono">
            {summary.mastered} <span className="xs muted">({summary.masteryPct}%)</span>
          </span>
          <span className="srs-stat-label">{tr('Mastered', 'مُتقَنة')}</span>
        </div>
        <div className="srs-stat-card">
          <span className="srs-stat-value mono">{sessionReviewed}</span>
          <span className="srs-stat-label">{tr('Reviewed Today', 'مراجَعة بهالجلسة')}</span>
        </div>
      </div>

      {/* 5-Box Leitner / SM-2 Distribution Meter */}
      <div className="srs-box-meter" aria-label={tr('SRS Box Distribution', 'توزيع صناديق التكرار')}>
        {summary.boxCounts.map((count, idx) => {
          const boxNum = idx + 1;
          const isCurBox = (curState?.srsBox || 0) === boxNum;
          const pct = Math.round((count / maxBoxCount) * 100);
          return (
            <div key={boxNum} className={`srs-box-segment ${isCurBox ? 'is-active' : ''}`}>
              <div className="row-between">
                <span className="xs muted" style={{ fontWeight: 800 }}>
                  {tr(`Box ${boxNum}`, `صندوق ${boxNum}`)}
                </span>
                <span className="xs mono" style={{ fontWeight: 900 }}>
                  {count}
                </span>
              </div>
              <div className="srs-box-bar">
                <div className="srs-box-bar-fill" style={{ width: `${count > 0 ? Math.max(18, pct) : 0}%` }} />
              </div>
            </div>
          );
        })}
      </div>

      {creating ? (
        <form onSubmit={handleCreateDeck} className="card card-soft-primary stack-sm">
          <h2 className="card-title" style={{ margin: 0 }}>
            {tr('Create Custom Flashcard Deck', 'إنشاء مجموعة بطاقات خاصّة')}
          </h2>
          <div className="grid-2">
            <input
              type="text"
              dir="auto"
              className="field"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder={tr('Deck title (e.g. Medical Clinic Verbs)', 'عنوان المجموعة (متل: أفعال العيادة الطبية)')}
            />
            <select
              className="field"
              value={newLevel}
              onChange={(e) => setNewLevel(e.target.value)}
              aria-label={tr('Custom deck CEFR level', 'مستوى المجموعة')}
            >
              {CEFR_LEVELS.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
          </div>
          <textarea
            className="field"
            dir="auto"
            value={newCardsText}
            onChange={(e) => setNewCardsText(e.target.value)}
            placeholder={tr('Term | Arabic meaning | Example sentence', 'الكلمة | المعنى بالعربي | جملة مثال')}
          />
          <button type="submit" className="btn btn-primary">
            {tr('Save Custom Deck', 'احفظ المجموعة')}
          </button>
        </form>
      ) : null}

      {/* Scope & Deck Picker */}
      <div className="scroll-x" role="tablist" aria-label={tr('Flashcard Decks', 'مجموعات البطاقات')}>
        <button
          type="button"
          className={`chip ${selectedScope === SMART_DUE_QUEUE_ID ? 'selected' : ''}`}
          onClick={() => {
            sfx.playClick();
            setSelectedScope(SMART_DUE_QUEUE_ID);
            setCardIdx(0);
            setFlipped(false);
          }}
        >
          ⚡ {tr('Smart SRS Queue', 'قائمة التكرار الذكية')}
        </button>

        {mistakeSrsDeck ? (
          <button
            type="button"
            className={`chip ${selectedScope === MISTAKES_SRS_DECK_ID ? 'selected' : ''}`}
            onClick={() => {
              sfx.playClick();
              setSelectedScope(MISTAKES_SRS_DECK_ID);
              setCardIdx(0);
              setFlipped(false);
              setTypedInput('');
              setRecallResult(null);
            }}
            data-testid="srs-mistake-sync-chip"
          >
            📝 {mistakeSrsDeck.title} ({mistakeSrsDeck.cards.length})
          </button>
        ) : null}

        {learnedWeeklyDeck ? (
          <button
            type="button"
            className={`chip ${selectedScope === LEARNED_WEEKLY_DECK_ID ? 'selected' : ''}`}
            onClick={() => {
              sfx.playClick();
              setSelectedScope(LEARNED_WEEKLY_DECK_ID);
              setCardIdx(0);
              setFlipped(false);
              setTypedInput('');
              setRecallResult(null);
            }}
          >
            🌱 {learnedWeeklyDeck.title} ({learnedWeeklyDeck.cards.length})
          </button>
        ) : null}

        {deckList.map((deck: FlashcardDeck) => (
          <button
            key={deck.id}
            type="button"
            className={`chip ${selectedScope === deck.id ? 'selected' : ''}`}
            onClick={() => {
              sfx.playClick();
              setSelectedScope(deck.id);
              setCardIdx(0);
              setFlipped(false);
              setTypedInput('');
              setRecallResult(null);
            }}
          >
            {deck.title} ({deck.cards.length})
          </button>
        ))}
      </div>

      {/* Study Mode Controls */}
      <div className="row-between row-wrap">
        <div className="row-wrap">
          <button
            type="button"
            className={`chip ${dueOnly ? 'selected' : ''}`}
            aria-pressed={dueOnly}
            onClick={() => {
              sfx.playClick();
              setDueOnly((v) => !v);
              setCardIdx(0);
              setFlipped(false);
              setTypedInput('');
              setRecallResult(null);
            }}
            data-testid="srs-due-toggle"
          >
            {dueOnly
              ? tr(`Due Only (${summary.dueNow})`, `المستحقّة فقط (${summary.dueNow})`)
              : tr(`All Cards (${scopeAllCards.length})`, `كل البطاقات (${scopeAllCards.length})`)}
          </button>

          <button
            type="button"
            className={`chip ${reverseMode ? 'selected' : ''}`}
            aria-pressed={reverseMode}
            onClick={() => {
              sfx.playClick();
              setReverseMode((v) => !v);
              setFlipped(false);
              setTypedInput('');
              setRecallResult(null);
            }}
            data-testid="srs-reverse-toggle"
          >
            ⇄ {reverseMode ? tr('AR → EN', 'عربي ← إنجليزي') : tr('EN → AR', 'إنجليزي ← عربي')}
          </button>

          <button
            type="button"
            className={`chip ${typeRecallMode ? 'selected' : ''}`}
            aria-pressed={typeRecallMode}
            onClick={() => {
              sfx.playClick();
              setTypeRecallMode((v) => !v);
              setTypedInput('');
              setRecallResult(null);
            }}
            data-testid="srs-type-recall-toggle"
          >
            ⌨️ {tr('Type Recall', 'كتابة التذكّر')}
          </button>

          <button
            type="button"
            className={`chip ${audioOnlyMode ? 'selected' : ''}`}
            aria-pressed={audioOnlyMode}
            onClick={() => {
              sfx.playClick();
              setAudioOnlyMode((v) => {
                const next = !v;
                if (next && curCard?.term) {
                  ttsSpeaker.speak(curCard.term);
                }
                return next;
              });
            }}
            data-testid="srs-audio-only-toggle"
          >
            🎧 {tr('Audio-Only', 'سمعي فقط')}
          </button>

          <button
            type="button"
            className={`chip ${autoSpeak ? 'selected' : ''}`}
            aria-pressed={autoSpeak}
            onClick={() => {
              sfx.playClick();
              setAutoSpeak((v) => !v);
            }}
          >
            🔊 {tr('Auto-Speak', 'نطق تلقائي')}
          </button>
        </div>

        <div className="row">
          {!learnedWeeklyDeck ? (
            <button
              type="button"
              className="btn btn-soft btn-sm"
              onClick={() => navigate('curriculum')}
            >
              {tr('+ Learn Weekly Words', '+ تعلّم كلمات الأسبوع')}
            </button>
          ) : null}
          {isCustomDeckSelected ? (
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => {
                void deleteCustomDeck(selectedScope);
                setSelectedScope(SMART_DUE_QUEUE_ID);
              }}
            >
              {tr('Delete Deck', 'احذف المجموعة')}
            </button>
          ) : null}
        </div>
      </div>

      {/* Active 3D Flip Stage or All Caught Up Screen */}
      {curItem && curCard ? (
        <div className="stack-md" style={{ maxWidth: 660, margin: '0 auto', width: '100%' }}>
          <div className="row-between row-wrap">
            <div className="row-wrap">
              <CefrBadge level={curItem.cefrLevel} />
              <span className="small muted mono">
                {tr('Card', 'بطاقة')} {safeIdx + 1} / {queueCards.length}
              </span>
              <span className={`srs-pill ${curIsDue ? 'srs-due' : ''}`}>
                {tr('Box', 'صندوق')} {curState?.srsBox || 0}/5 ·{' '}
                {curIsDue
                  ? tr('Due Now', 'مستحقّة الآن')
                  : tr(
                      `Due in ${formatSrsInterval(Math.max(60000, (curState?.nextReviewAtMs || nowTickMs) - nowTickMs), 'en')}`,
                      `تُفتح بعد ${formatSrsInterval(Math.max(60000, (curState?.nextReviewAtMs || nowTickMs) - nowTickMs), 'ar')}`
                    )}
              </span>
              {curState?.easeFactor ? (
                <span className="xs muted mono">
                  EF {curState.easeFactor.toFixed(2)}
                </span>
              ) : null}
            </div>

            <div className="row">
              <button
                type="button"
                className="btn-icon"
                aria-label={tr('Pronounce card term', 'انطق الكلمة')}
                onClick={() => ttsSpeaker.speak(curCard.term)}
              >
                🔊
              </button>
              <button
                type="button"
                className="btn btn-soft btn-sm"
                aria-label={tr(`Train voice for ${curCard.term}`, `تدرّب على نطق ${curCard.term}`)}
                onClick={() => {
                  sfx.playClick();
                  const drill = buildVoiceDrillFromText({
                    term: curCard.term,
                    meaning: curCard.translation || curCard.meaning || '',
                    phonetic: curCard.phonetic || curCard.pronunciation || '',
                    cefrLevel: curItem.cefrLevel,
                    exampleSentence: curCard.exampleSentence || curCard.example || '',
                  });
                  try {
                    sessionStorage.setItem(VOICE_PENDING_DRILL_STORAGE_KEY, JSON.stringify(drill));
                  } catch {
                    // Ignore storage failures
                  }
                  navigate('voice');
                }}
                data-testid="card-voice-drill-btn"
              >
                🎙️ {tr('Voice Drill', 'تدرّب نطق')}
              </button>
            </div>
          </div>

          {/* 3D Front/Back Flip Card */}
          <button
            type="button"
            className="flip-scene"
            style={{ border: 'none', background: 'transparent', padding: 0, textAlign: 'start', cursor: 'pointer' }}
            onClick={flipCard}
            aria-label={tr('Flip flashcard', 'اقلب البطاقة')}
            aria-expanded={flipped}
            data-testid="srs-flip-card-btn"
          >
            <div className={`flip-card srs-flip-card ${flipped ? 'flipped' : ''}`}>
              <div className="flip-face flip-front" aria-hidden={flipped}>
                <div className="row-between" style={{ width: '100%' }}>
                  <span className="xs muted" style={{ fontWeight: 800 }}>
                    {curItem.deckTitle}
                  </span>
                  <span className="xs muted" style={{ fontWeight: 800 }}>
                    {curCard.partOfSpeech || tr('VOCABULARY', 'مفردات')}
                  </span>
                </div>

                <div
                  dir={audioOnlyMode && !flipped ? 'auto' : resolveTextDirection(frontMainText)}
                  className={`display-title ${
                    audioOnlyMode && !flipped
                      ? ''
                      : hasArabicChars(frontMainText)
                        ? 'arabic-text'
                        : 'ltr-text'
                  }`}
                  style={{ fontSize: audioOnlyMode && !flipped ? '1.35rem' : '2.05rem', textAlign: 'center', width: '100%' }}
                  data-testid="srs-card-front-text"
                >
                  {audioOnlyMode && !flipped
                    ? tr('🎧 Audio Prompt Hidden — Press 🔊 to Listen & Recall', '🎧 النص مخفي — اكبس 🔊 لتسمع وتذكّر المعنى')
                    : frontMainText}
                </div>

                <div className="row-between" style={{ width: '100%' }}>
                  {curItem.source === 'MISTAKE_SYNC' ? (
                    <span className="xs" style={{ fontWeight: 800, color: 'var(--secondary)' }}>
                      📝 {tr('Synced from Mistakes', 'مزامَن من الأخطاء')}
                    </span>
                  ) : !audioOnlyMode && !reverseMode && (curCard.phonetic || curCard.pronunciation) ? (
                    <span className="mono small muted ltr-text">
                      {curCard.phonetic || curCard.pronunciation}
                    </span>
                  ) : (
                    <span className="xs muted">
                      {reverseMode ? tr('Recall the English word', 'تذكّر الكلمة بالإنجليزي') : tr('Recall meaning & example', 'تذكّر المعنى والمثال')}
                    </span>
                  )}
                  <span className="xs muted" style={{ fontWeight: 800 }}>
                    {tr('Tap or Space ↻', 'اكبس أو Space ↻')}
                  </span>
                </div>
              </div>

              <div className="flip-face flip-back" aria-hidden={!flipped}>
                <div className="row-between" style={{ width: '100%' }}>
                  <span className="xs muted" style={{ fontWeight: 800 }}>
                    {isMistakeFrontPrompt && !reverseMode
                      ? tr('CORRECT ANSWER', 'الإجابة الصحيحة')
                      : reverseMode
                        ? tr('ENGLISH TARGET', 'الكلمة بالإنجليزي')
                        : hasArabicChars(backMainText)
                          ? tr('ARABIC & USAGE', 'المعنى والاستعمال')
                          : tr('MEANING & USAGE', 'المعنى والاستعمال')}
                  </span>
                  <span className="xs muted" style={{ fontWeight: 800 }}>
                    {tr('Rate recall below ↓', 'قيّم تذكّرك تحت ↓')}
                  </span>
                </div>

                <div
                  className={`display-title ${hasArabicChars(backMainText) ? 'arabic-text' : 'ltr-text'}`}
                  dir={resolveTextDirection(backMainText)}
                  style={{ color: 'inherit', fontSize: '1.8rem', textAlign: 'center', width: '100%' }}
                >
                  {backMainText}
                </div>

                <div className="stack-xs" style={{ width: '100%', alignItems: 'center' }}>
                  {curCard.exampleSentence || curCard.example ? (
                    <p
                      className="small bidi-auto"
                      dir={resolveTextDirection(curCard.exampleSentence || curCard.example)}
                      style={{ margin: 0, textAlign: 'center' }}
                    >
                      &ldquo;{curCard.exampleSentence || curCard.example}&rdquo;
                    </p>
                  ) : null}
                  {curCard.teachingTip ? (
                    <span
                      className="xs muted bidi-auto"
                      dir={resolveTextDirection(curCard.teachingTip)}
                      style={{ textAlign: 'center' }}
                    >
                      💡 {curCard.teachingTip}
                    </span>
                  ) : null}
                </div>
              </div>
            </div>
          </button>

          {/* Optional Typed Recall Verification Input */}
          {typeRecallMode && !flipped ? (
            <form
              className="srs-type-recall-box"
              onSubmit={(e) => {
                e.preventDefault();
                if (!typedInput.trim()) return;
                const evaluated = evaluateTypedRecall(typedInput, backMainText);
                setRecallResult(evaluated);
                if (evaluated.isMatch) {
                  sfx.playSuccess();
                  triggerHaptic('success');
                } else {
                  sfx.playClick();
                  triggerHaptic('soft');
                }
                setFlipped(true);
              }}
              data-testid="srs-type-recall-form"
            >
              <input
                type="text"
                dir="auto"
                className="field flex-1"
                value={typedInput}
                onChange={(e) => setTypedInput(e.target.value)}
                placeholder={
                  isMistakeFrontPrompt && !reverseMode
                    ? tr('Type the correct answer...', 'اكتب الإجابة الصحيحة...')
                    : reverseMode
                      ? tr('Type the English target word...', 'اكتب الكلمة بالإنجليزي...')
                      : tr('Type the meaning you recall...', 'اكتب المعنى اللي بتتذكّره...')
                }
                data-testid="srs-type-recall-input"
              />
              <button type="submit" className="btn btn-primary btn-sm" data-testid="srs-type-recall-submit">
                {tr('Check & Flip', 'افحص واقلب')}
              </button>
            </form>
          ) : null}

          {recallResult && flipped ? (
            <div
              className={`srs-recall-banner ${recallResult.isMatch ? 'is-pass' : 'is-retry'}`}
              data-testid="srs-type-recall-feedback"
            >
              <strong>
                {recallResult.feedbackKind === 'EXACT'
                  ? tr('✓ Exact Recall!', '✓ تذكّر دقيق تماماً!')
                  : recallResult.feedbackKind === 'CLOSE'
                    ? tr('✓ Close Match!', '✓ قريب جداً وممتاز!')
                    : tr('Keep practicing — compare with the answer above', 'كمل تدريب — قارن جوابك بالإجابة فوق')}
              </strong>
              <span className="xs muted">
                {tr('You typed:', 'كتبت:')} &ldquo;{typedInput}&rdquo;
              </span>
            </div>
          ) : null}

          {/* Reveal / 4-Tier SM-2 Spaced Repetition Grading Bar */}
          {!flipped ? (
            <div className="row-between row-wrap">
              <button type="button" className="btn btn-outline" onClick={() => moveCard(-1)}>
                {tr('← Prev', '← السابقة')}
              </button>
              <button type="button" className="btn btn-primary" onClick={flipCard}>
                {tr('Show Answer', 'اعرض الإجابة')} <span className="srs-kbd">Space</span>
              </button>
              <button type="button" className="btn btn-outline" onClick={() => moveCard(1)}>
                {tr('Next →', 'التالية →')}
              </button>
            </div>
          ) : (
            <div className="stack-sm">
              <div className="srs-rating-grid" role="group" aria-label={tr('Spaced repetition rating', 'تقييم التكرار المتباعد')}>
                <button
                  type="button"
                  className="srs-rate-btn srs-rate-again"
                  onClick={() => void handleRateCard('AGAIN')}
                  data-testid="srs-rate-again"
                >
                  <span className="srs-rate-title">🔄 {tr('Again', 'أعدها')}</span>
                  <span className="srs-rate-interval">
                    {intervalPreviews.AGAIN.intervalLabel} <span className="srs-kbd">1</span>
                  </span>
                </button>
                <button
                  type="button"
                  className="srs-rate-btn srs-rate-hard"
                  onClick={() => void handleRateCard('HARD')}
                  data-testid="srs-rate-hard"
                >
                  <span className="srs-rate-title">😓 {tr('Hard', 'صعبة')}</span>
                  <span className="srs-rate-interval">
                    {intervalPreviews.HARD.intervalLabel} <span className="srs-kbd">2</span>
                  </span>
                </button>
                <button
                  type="button"
                  className="srs-rate-btn srs-rate-good"
                  onClick={() => void handleRateCard('GOOD')}
                  data-testid="srs-rate-good"
                >
                  <span className="srs-rate-title">👍 {tr('Good', 'جيدة')}</span>
                  <span className="srs-rate-interval">
                    {intervalPreviews.GOOD.intervalLabel} <span className="srs-kbd">3</span>
                  </span>
                </button>
                <button
                  type="button"
                  className="srs-rate-btn srs-rate-easy"
                  onClick={() => void handleRateCard('EASY')}
                  data-testid="srs-rate-easy"
                >
                  <span className="srs-rate-title">🚀 {tr('Easy', 'سهلة')}</span>
                  <span className="srs-rate-interval">
                    {intervalPreviews.EASY.intervalLabel} <span className="srs-kbd">4</span>
                  </span>
                </button>
              </div>
              <div className="row-between">
                <button type="button" className="btn btn-outline btn-sm" onClick={() => moveCard(-1)}>
                  {tr('← Skip Prev', '← السابقة')}
                </button>
                <span className="xs muted">
                  {tr('Shortcuts: 1–4 rate · Space flip', 'اختصارات: 1–4 للتقييم · Space للقلب')}
                </span>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => moveCard(1)}>
                  {tr('Skip Next →', 'تخطي →')}
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div
          className="card card-soft-primary stack-md"
          style={{ maxWidth: 560, margin: '0 auto', width: '100%', textAlign: 'center', alignItems: 'center' }}
          data-testid="srs-caught-up"
        >
          <div style={{ fontSize: '2.5rem' }}>🎉</div>
          <h2 className="card-title" style={{ margin: 0 }}>
            {tr('All Due Cards Caught Up!', 'خلصت كل البطاقات المستحقّة!')}
          </h2>
          <p className="small muted" style={{ margin: 0 }}>
            {summary.nextUpcomingAtMs
              ? tr(
                  `Next scheduled review unlocks in ${formatSrsInterval(summary.nextUpcomingAtMs - nowTickMs, 'en')}.`,
                  `المراجعة المجدولة الجاية بتفتح بعد ${formatSrsInterval(summary.nextUpcomingAtMs - nowTickMs, 'ar')}.`
                )
              : tr(
                  'Switch to All Cards to practice ahead or create a custom deck.',
                  'بدّل لكل البطاقات لتتدرّب مسبقاً أو أضف مجموعة جديدة.'
                )}
          </p>
          <div className="row-wrap" style={{ justifyContent: 'center' }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                sfx.playClick();
                setDueOnly(false);
                setCardIdx(0);
                setFlipped(false);
              }}
            >
              {tr(`Practice All ${scopeAllCards.length} Cards`, `تدرّب على كل البطاقات (${scopeAllCards.length})`)}
            </button>
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => {
                sfx.playClick();
                setCreating(true);
              }}
            >
              {tr('+ Create Deck', '+ أنشئ مجموعة')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
