import React, { useMemo, useState } from 'react';
import { ActivityType, CefrLevel, FlashcardDeck, FlashcardItem } from '../types';
import { useApp } from '../context/AppContext';
import { FLASHCARD_DECKS } from '../data/curatedContent';
import { CEFR_LEVELS, sanitizeId } from '../utils/constants';
import { ttsSpeaker } from '../services/speechMedia';
import { CefrBadge } from '../components/CefrBadge';
import { hasArabicChars, resolveTextDirection } from '../utils/gameLogic';

export const CardsView: React.FC = () => {
  const {
    customDecks,
    saveCustomDeck,
    deleteCustomDeck,
    awardActivity,
    cardMasteryMap,
    recordCardMastery,
    profile,
    sfx,
    toast,
    navigate,
    isArabic,
    uiStrings,
  } = useApp();

  const allDecks = useMemo(() => [...customDecks, ...FLASHCARD_DECKS], [customDecks]);
  const [selectedDeckId, setSelectedDeckId] = useState(allDecks[0]?.id || '');
  const [cardIdx, setCardIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [masteredCount, setMasteredCount] = useState(0);
  const [dueOnly, setDueOnly] = useState(false);

  // Create deck drawer
  const [creating, setCreating] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newLevel, setNewLevel] = useState<string>(profile.learningLevel || CefrLevel.B1);
  const [newCardsText, setNewCardsText] = useState(
    'resilient | مرن وقوي | Teams stay resilient under pressure.\nclarify | يوضح | Please clarify the deadline.'
  );

  const activeDeck = allDecks.find((d) => d.id === selectedDeckId) || allDecks[0];
  const rawCards = useMemo(() => activeDeck?.cards || [], [activeDeck]);
  const dueCards = useMemo(() => {
    const now = Date.now();
    return rawCards.filter((card) => {
      const key = sanitizeId(`${activeDeck?.id || 'deck'}::${card.term}`);
      const st = cardMasteryMap[key];
      return !st || st.nextReviewAtMs <= now;
    });
  }, [activeDeck?.id, cardMasteryMap, rawCards]);

  const cards = dueOnly && dueCards.length > 0 ? dueCards : rawCards;
  const curCard: FlashcardItem | undefined = cards[cardIdx % Math.max(1, cards.length)];
  const curCardKey =
    activeDeck && curCard ? sanitizeId(`${activeDeck.id}::${curCard.term}`) : '';
  const curCardState = curCardKey ? cardMasteryMap[curCardKey] : undefined;
  const curIsDue = !curCardState || curCardState.nextReviewAtMs <= Date.now();
  const isCustom = customDecks.some((d) => d.id === activeDeck?.id);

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
      toast('Add a title and at least one "Term | Meaning | Example" line.', 'error');
      return;
    }

    await saveCustomDeck({
      title: newTitle.trim(),
      subtitle: `${parsed.length} custom cards`,
      cefrLevel: newLevel,
      cards: parsed,
    });
    sfx.playSuccess();
    setCreating(false);
    setNewTitle('');
  };

  return (
    <div className="stack-lg" data-testid="cards-view">
      <div className="row-between row-wrap">
        <div className="stack-xs" style={{ gap: 2 }}>
          <h1 className={`display-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
            {uiStrings.views.cardsTitle}
          </h1>
          <span className={`small muted ${isArabic ? 'arabic-text' : ''}`}>
            {uiStrings.views.cardsSubtitle}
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
            {creating ? uiStrings.views.cancelBtn : '+ New Deck'}
          </button>
          <button
            type="button"
            className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
            onClick={() => navigate('home')}
          >
            {uiStrings.nav.backHomeBtn}
          </button>
        </div>
      </div>

      {creating ? (
        <form onSubmit={handleCreateDeck} className="card card-soft-primary stack-sm">
          <h2 className="card-title" style={{ margin: 0 }}>
            Create Custom Flashcard Deck
          </h2>
          <div className="grid-2">
            <input
              type="text"
              className="field"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Deck title (e.g. Medical Clinic Verbs)"
            />
            <select
              className="field"
              value={newLevel}
              onChange={(e) => setNewLevel(e.target.value)}
              aria-label="Custom deck CEFR level"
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
            placeholder="Term | Arabic meaning | Example sentence"
          />
          <button type="submit" className="btn btn-primary">
            Save Custom Deck
          </button>
        </form>
      ) : null}

      {/* Deck Picker */}
      <div className="scroll-x">
        {allDecks.map((deck: FlashcardDeck) => (
          <button
            key={deck.id}
            type="button"
            className={`chip ${activeDeck?.id === deck.id ? 'selected' : ''}`}
            onClick={() => {
              sfx.playClick();
              setSelectedDeckId(deck.id);
              setCardIdx(0);
              setFlipped(false);
            }}
          >
            {deck.title} ({deck.cards.length})
          </button>
        ))}
      </div>

      {/* Active 3D Flip Stage */}
      {activeDeck && curCard ? (
        <div className="stack-md" style={{ maxWidth: 620, margin: '0 auto', width: '100%' }}>
          <div className="row-between row-wrap">
            <div className="row-wrap">
              <CefrBadge level={activeDeck.cefrLevel} />
              <span className="small muted mono">
                Card {(cardIdx % cards.length) + 1} / {cards.length}
              </span>
              <span className={`srs-pill ${curIsDue ? 'srs-due' : ''}`}>
                Box {curCardState?.srsBox || 1}/5 ·{' '}
                {curIsDue
                  ? 'Due Now'
                  : `Due in ${Math.max(1, Math.round((curCardState.nextReviewAtMs - Date.now()) / (60 * 60 * 1000)))}h`}
              </span>
              <button
                type="button"
                className={`chip ${dueOnly ? 'selected' : ''}`}
                style={{ minHeight: 32, padding: '3px 10px', fontSize: '0.76rem' }}
                onClick={() => {
                  setDueOnly((v) => !v);
                  setCardIdx(0);
                  setFlipped(false);
                }}
              >
                Due ({dueCards.length}/{rawCards.length})
              </button>
            </div>
            <div className="row">
              <button
                type="button"
                className="btn-icon"
                aria-label="Pronounce card term"
                onClick={() => ttsSpeaker.speak(curCard.term)}
              >
                🔊
              </button>
              {isCustom ? (
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => void deleteCustomDeck(activeDeck.id)}
                >
                  Delete Deck
                </button>
              ) : null}
            </div>
          </div>

          <button
            type="button"
            className="flip-scene"
            style={{ border: 'none', background: 'transparent', padding: 0, textAlign: 'left', cursor: 'pointer' }}
            onClick={() => {
              sfx.playFlip();
              setFlipped((f) => !f);
            }}
            aria-label="Flip flashcard"
          >
            <div className={`flip-card ${flipped ? 'flipped' : ''}`}>
              <div className="flip-face flip-front">
                <span className="xs muted ltr-text" style={{ fontWeight: 800, textAlign: 'center' }}>
                  {curCard.partOfSpeech || 'VOCABULARY'} · TAP TO FLIP
                </span>
                <div
                  dir={resolveTextDirection(curCard.term)}
                  className={`display-title ${hasArabicChars(curCard.term) ? 'arabic-text' : 'ltr-text'}`}
                  style={{ fontSize: '2rem', textAlign: 'center' }}
                >
                  {curCard.term}
                </div>
                {curCard.phonetic || curCard.pronunciation ? (
                  <span className="mono small muted ltr-text" style={{ textAlign: 'center' }}>
                    {curCard.phonetic || curCard.pronunciation}
                  </span>
                ) : (
                  <span />
                )}
              </div>

              <div className="flip-face flip-back">
                <span className="xs ltr-text" style={{ opacity: 0.85, textAlign: 'center' }}>
                  ARABIC & USAGE
                </span>
                <div
                  className="display-title arabic-text"
                  dir="rtl"
                  style={{ color: 'inherit', fontSize: '1.75rem', textAlign: 'center', width: '100%' }}
                >
                  {curCard.translation || curCard.meaning}
                </div>
                {curCard.exampleSentence || curCard.example ? (
                  <p
                    className="small bidi-auto"
                    dir={resolveTextDirection(curCard.exampleSentence || curCard.example)}
                    style={{ margin: 0, textAlign: 'center', opacity: 0.94 }}
                  >
                    &ldquo;{curCard.exampleSentence || curCard.example}&rdquo;
                  </p>
                ) : null}
                {curCard.teachingTip ? (
                  <span
                    className="xs bidi-auto"
                    dir={resolveTextDirection(curCard.teachingTip)}
                    style={{ opacity: 0.86, textAlign: 'center' }}
                  >
                    💡 {curCard.teachingTip}
                  </span>
                ) : null}
              </div>
            </div>
          </button>

          <div className="row-between row-wrap">
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => {
                sfx.playClick();
                setFlipped(false);
                setCardIdx((i) => (i - 1 + cards.length) % cards.length);
              }}
            >
              ← Prev
            </button>
            <div className="row-wrap">
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => {
                  sfx.playClick();
                  void recordCardMastery({
                    cardKey: curCardKey,
                    deckId: activeDeck.id,
                    known: false,
                  });
                  setFlipped(false);
                  setCardIdx((i) => (i + 1) % cards.length);
                  toast('Card scheduled for quick repeat (Box 1).', 'info');
                }}
              >
                🔄 Still Learning
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  sfx.playSuccess();
                  const xpEligible = curIsDue;
                  void recordCardMastery({
                    cardKey: curCardKey,
                    deckId: activeDeck.id,
                    known: true,
                  });
                  setFlipped(false);
                  setCardIdx((i) => (i + 1) % cards.length);
                  if (xpEligible) {
                    const nextMastered = masteredCount + 1;
                    setMasteredCount(nextMastered);
                    void awardActivity({
                      activityType: ActivityType.CARDS,
                      title: `${activeDeck.title} · Card Mastered`,
                      cefrLevel: activeDeck.cefrLevel,
                      score: 30,
                      xpDelta: 15,
                      cardsMasteredDelta: 1,
                      wordsPracticed: 1,
                    });
                    toast(`SRS Box ${Math.min(5, (curCardState?.srsBox || 0) + 1)} unlocked! +15 XP`, 'info');
                  } else {
                    toast('Reviewed ahead of schedule (SRS interval updated).', 'info');
                  }
                }}
              >
                {curIsDue ? '✓ Mark Mastered (+15 XP)' : '✓ Reviewed'}
              </button>
            </div>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                sfx.playClick();
                setFlipped(false);
                setCardIdx((i) => (i + 1) % cards.length);
              }}
            >
              Next →
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
};
