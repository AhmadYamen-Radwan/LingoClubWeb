import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityType, CefrLevel, DictionaryEntry, FlashcardDeck, FlashcardItem, SrsRating } from '../types';
import { useApp } from '../context/AppContext';
import { formatAmericanIpa } from '../utils/dictionaryCategories';
import { FLASHCARD_DECKS } from '../data/curatedContent';
import { CURATED_DICTIONARY, getLoadedDictionarySync, loadFullDictionary } from '../data/dictionary';
import { WEEKLY_CURRICULUM } from '../data/weeklyCurriculum';
import { CEFR_LEVELS } from '../utils/constants';
import {
  buildUnifiedSrsQueue,
  computeSrsReview,
  evaluateTypedRecall,
  formatSrsInterval,
  LEARNED_WEEKLY_DECK_ID,
  MISTAKES_SRS_DECK_ID,
  SAVED_WORDS_SRS_DECK_ID,
  SMART_DUE_QUEUE_ID,
  SrsQueueCard,
  summarizeSrsProgress,
  UNKNOWN_WORDS_SRS_DECK_ID,
} from '../utils/srsFlashcards';
import { updateUnknownWordStatus, useUnknownWords } from '../services/unknownWordsService';
import { useCustomDictionaryWords } from '../services/customDictionaryService';
import { customWordToDictionaryEntry } from '../utils/customDictionary';
import { buildSpeedMatchPairs, SpeedMatchTile } from '../utils/studyChallenges';
import {
  isStreakMilestone,
  loadSpeedMatchStats,
  saveSpeedMatchStats,
  updateSpeedMatchRecord,
} from '../utils/coreLearningStats';
import { getStudioCopy } from '../utils/studioStrings';
import { ttsSpeaker } from '../services/speechMedia';
import { CefrBadge } from '../components/CefrBadge';
import { DailySrsSummaryCard } from '../components/DailySrsSummaryCard';
import { CardsSpeedMatchPanel } from '../components/cards/CardsSpeedMatchPanel';
import { hasArabicChars, resolveTextDirection } from '../utils/gameLogic';
import { clampFirestoreCefrLevel } from '../utils/weeklyIpa';

const CARD_LEVEL_FILTERS: readonly string[] = ['ALL', ...CEFR_LEVELS, 'C1', 'C2'];
const DECK_CREATE_LEVELS: readonly string[] = [...CEFR_LEVELS, 'C1', 'C2'];

type StudyMode = 'FLIP' | 'TYPE' | 'AUDIO' | 'MATCH';

const RATINGS: { id: SrsRating; keyHint: string; cls: string; style?: React.CSSProperties }[] = [
  { id: 'AGAIN', keyHint: '1', cls: 'btn-outline', style: { borderColor: 'rgba(255, 90, 95, 0.5)', color: 'var(--secondary)' } },
  { id: 'HARD', keyHint: '2', cls: 'btn-outline' },
  { id: 'GOOD', keyHint: '3', cls: 'btn-primary' },
  { id: 'EASY', keyHint: '4', cls: 'btn-mint' },
];

export const CardsView: React.FC = () => {
  const {
    customDecks,
    saveCustomDeck,
    deleteCustomDeck,
    awardActivity,
    cardMasteryMap,
    recordCardMastery,
    weeklyProgress,
    mistakes,
    resolveMistake,
    profile,
    currentUid,
    sfx,
    toast,
    triggerConfetti,
    navigate,
    language,
    isArabic,
    uiStrings,
  } = useApp();

  const { words: unknownWords } = useUnknownWords(currentUid || undefined);
  const { words: customDictWords } = useCustomDictionaryWords(currentUid || undefined);
  const [savedWordIds, setSavedWordIds] = useState<string[]>(() => {
    try {
      if (typeof localStorage === 'undefined') return [];
      const raw = localStorage.getItem('lingoclub_v1_dict_bookmarks');
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
    } catch {
      return [];
    }
  });
  const [dictPool, setDictPool] = useState<DictionaryEntry[]>(() => {
    const loaded = getLoadedDictionarySync();
    return loaded.length > 0 ? loaded : CURATED_DICTIONARY;
  });

  useEffect(() => {
    if (savedWordIds.length === 0) return;
    let active = true;
    void loadFullDictionary().then((all) => {
      if (active && all.length > 0) setDictPool(all);
    });
    return () => {
      active = false;
    };
  }, [savedWordIds.length]);

  useEffect(() => {
    const onFocus = () => {
      try {
        const raw = localStorage.getItem('lingoclub_v1_dict_bookmarks');
        const parsed = raw ? JSON.parse(raw) : [];
        if (Array.isArray(parsed)) {
          setSavedWordIds(parsed.filter((x): x is string => typeof x === 'string'));
        }
      } catch {
        // ignore storage errors
      }
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, []);

  const savedEntries = useMemo(() => {
    if (savedWordIds.length === 0) return [];
    const customEntries = customDictWords.map(customWordToDictionaryEntry);
    const byId = new Map<string, DictionaryEntry>();
    for (const e of dictPool) byId.set(e.id, e);
    for (const e of customEntries) byId.set(e.id, e);
    return savedWordIds.map((id) => byId.get(id)).filter((e): e is DictionaryEntry => Boolean(e));
  }, [customDictWords, dictPool, savedWordIds]);

  const activeUnknownCount = useMemo(
    () => unknownWords.filter((w) => w.status !== 'MASTERED').length,
    [unknownWords]
  );

  const copy = useMemo(() => getStudioCopy(language).cards, [language]);
  const allDecks = useMemo(() => [...customDecks, ...FLASHCARD_DECKS], [customDecks]);

  const [scope, setScope] = useState<string>(SMART_DUE_QUEUE_ID);
  const [deckLevelFilter, setDeckLevelFilter] = useState<string>('ALL');
  const [studyMode, setStudyMode] = useState<StudyMode>('FLIP');
  const [dueOnly, setDueOnly] = useState<boolean>(false);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [reverseDir, setReverseDir] = useState<boolean>(false);
  const [cardIdx, setCardIdx] = useState<number>(0);
  const [flipped, setFlipped] = useState<boolean>(false);
  const [sessionReviewed, setSessionReviewed] = useState<number>(0);

  // Type recall state
  const [typedAnswer, setTypedAnswer] = useState<string>('');
  const [typedResult, setTypedResult] = useState<{
    isMatch: boolean;
    isExact: boolean;
    feedbackKind: 'EXACT' | 'CLOSE' | 'RETRY';
    expectedText: string;
  } | null>(null);

  // Speed Match state
  const [matchSeed, setMatchSeed] = useState<string>(() => `m_${Date.now()}`);
  const [selectedTileId, setSelectedTileId] = useState<string | null>(null);
  const [matchedPairs, setMatchedPairs] = useState<string[]>([]);
  const [wrongPairIds, setWrongPairIds] = useState<string[]>([]);
  const [matchMisses, setMatchMisses] = useState<number>(0);
  const [matchCombo, setMatchCombo] = useState<number>(0);
  const [matchStats, setMatchStats] = useState(() => loadSpeedMatchStats());
  const [matchIsNewBest, setMatchIsNewBest] = useState<boolean>(false);
  const [matchStartedAtMs, setMatchStartedAtMs] = useState<number>(() => Date.now());
  const [matchElapsedSec, setMatchElapsedSec] = useState<number>(0);
  const [matchFinished, setMatchFinished] = useState<boolean>(false);
  const matchRewardedRef = useRef<string>('');

  // Create deck drawer
  const [creating, setCreating] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newLevel, setNewLevel] = useState<string>(profile.learningLevel || CefrLevel.B1);
  const [newCardsText, setNewCardsText] = useState(
    'resilient | مرن وقوي | Teams stay resilient under pressure.\nclarify | يوضح | Please clarify the deadline.'
  );

  const nowMs = Date.now();
  const fullScopeQueue = useMemo(
    () =>
      buildUnifiedSrsQueue({
        decks: allDecks,
        weeklyProgress,
        weekCurriculum: WEEKLY_CURRICULUM,
        masteryMap: cardMasteryMap,
        mistakes,
        savedEntries,
        unknownWords,
        scope,
        onlyDue: false,
        nowMs,
        lang: language,
      }),
    [allDecks, cardMasteryMap, language, mistakes, nowMs, savedEntries, scope, unknownWords, weeklyProgress]
  );

  const queue = useMemo(() => {
    if (!dueOnly) return fullScopeQueue;
    return fullScopeQueue.filter((item) => item.isDue);
  }, [dueOnly, fullScopeQueue]);

  const summary = useMemo(() => summarizeSrsProgress(fullScopeQueue, nowMs), [fullScopeQueue, nowMs]);

  const safeIdx = queue.length > 0 ? cardIdx % queue.length : 0;
  const curItem: SrsQueueCard | undefined = queue[safeIdx];
  const curCard = curItem?.card;
  const curState = curItem ? cardMasteryMap[curItem.cardKey] : undefined;
  const curIsDue = !curState || curState.nextReviewAtMs <= nowMs;
  const isCustomDeck = customDecks.some((d) => d.id === scope);
  const activeCustomDeck = customDecks.find((d) => d.id === scope);

  const frontText = curCard
    ? reverseDir
      ? curCard.translation || curCard.meaning || curCard.term
      : curCard.term
    : '';
  const backText = curCard
    ? reverseDir
      ? curCard.term
      : curCard.translation || curCard.meaning || ''
    : '';

  const intervalPreviews = useMemo(() => {
    const out: Record<SrsRating, string> = { AGAIN: '10m', HARD: '12h', GOOD: '1d', EASY: '4d' };
    if (!curItem) return out;
    const baseNow = Date.now();
    for (const r of ['AGAIN', 'HARD', 'GOOD', 'EASY'] as SrsRating[]) {
      const next = computeSrsReview(curState, r, baseNow, curItem.cardKey);
      out[r] = formatSrsInterval(next.nextReviewAtMs - baseNow, language);
    }
    return out;
  }, [curItem, curState, language]);

  const resetCardInteraction = useCallback(() => {
    setFlipped(false);
    setTypedAnswer('');
    setTypedResult(null);
  }, []);

  const handleSelectScope = (nextScope: string) => {
    sfx.playClick();
    setScope(nextScope);
    setCardIdx(0);
    resetCardInteraction();
    setMatchSeed(`m_${nextScope}_${Date.now()}`);
    setMatchedPairs([]);
    setSelectedTileId(null);
    setMatchMisses(0);
    setMatchCombo(0);
    setMatchIsNewBest(false);
    setMatchFinished(false);
    setMatchStartedAtMs(Date.now());
    setMatchElapsedSec(0);
  };

  const handleRateCard = useCallback(
    async (rating: SrsRating) => {
      if (!curItem || !curCard) return;
      const xpEligible = curIsDue;
      const isPositive = rating === 'GOOD' || rating === 'EASY';
      if (isPositive) {
        sfx.playSuccess();
      } else {
        sfx.playClick();
      }

      const res = await recordCardMastery({
        cardKey: curItem.cardKey,
        deckId: curItem.deckId,
        known: rating !== 'AGAIN',
        rating,
      });

      if (curItem.source === 'MISTAKE_SYNC' && curItem.mistakeId && rating === 'EASY') {
        resolveMistake(curItem.mistakeId);
        toast(copy.mistakeResolvedToast, 'info');
      } else if (curItem.source === 'UNKNOWN_WORDS' && curItem.unknownWordId && rating === 'EASY') {
        void updateUnknownWordStatus(curItem.unknownWordId, 'MASTERED', currentUid || undefined);
        toast(
          isArabic ? 'تم وسم الكلمة كمتقنة!' : 'Unknown word marked mastered!',
          'info'
        );
      }

      setSessionReviewed((c) => c + 1);
      resetCardInteraction();
      setCardIdx((i) => (queue.length > 1 ? (i + 1) % queue.length : 0));

      if (xpEligible && isPositive) {
        const xpDelta = rating === 'EASY' ? 20 : 15;
        await awardActivity({
          activityType: ActivityType.CARDS,
          title: `${curItem.deckTitle} · ${curCard.term}`,
          cefrLevel: clampFirestoreCefrLevel(curItem.cefrLevel),
          score: xpDelta * 2,
          xpDelta,
          cardsMasteredDelta: 1,
          wordsPracticed: 1,
        });
        toast(
          `${copy.boxLabel(res.state.srsBox)} · +${xpDelta} XP`,
          'info'
        );
      } else {
        const nextIn = formatSrsInterval(Math.max(60000, res.state.nextReviewAtMs - Date.now()), language);
        toast(`${copy.boxLabel(res.state.srsBox)} · ${copy.dueIn(nextIn)}`, 'info');
      }
    },
    [
      awardActivity,
      copy,
      curCard,
      curIsDue,
      curItem,
      currentUid,
      isArabic,
      language,
      queue.length,
      recordCardMastery,
      resetCardInteraction,
      resolveMistake,
      sfx,
      toast,
    ]
  );

  // Audio-only auto-pronounce on card switch
  useEffect(() => {
    if (studyMode === 'AUDIO' && curCard && !flipped) {
      ttsSpeaker.speak(curCard.term, { lang: 'en-US' });
    }
  }, [curCard, flipped, studyMode]);

  // Keyboard shortcuts
  useEffect(() => {
    if (studyMode === 'MATCH' || creating) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'Space') {
        e.preventDefault();
        sfx.playFlip();
        setFlipped((f) => !f);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        resetCardInteraction();
        setCardIdx((i) => (queue.length > 0 ? (i + (isArabic ? -1 : 1) + queue.length) % queue.length : 0));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        resetCardInteraction();
        setCardIdx((i) => (queue.length > 0 ? (i + (isArabic ? 1 : -1) + queue.length) % queue.length : 0));
      } else if (flipped && ['1', '2', '3', '4'].includes(e.key)) {
        e.preventDefault();
        const map: Record<string, SrsRating> = { '1': 'AGAIN', '2': 'HARD', '3': 'GOOD', '4': 'EASY' };
        void handleRateCard(map[e.key]);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [creating, flipped, handleRateCard, isArabic, queue.length, resetCardInteraction, sfx, studyMode]);

  // Speed Match board
  const matchSourceCards = useMemo(() => {
    const cards = fullScopeQueue.map((q) => q.card);
    if (cards.length >= 4) return cards;
    return FLASHCARD_DECKS.flatMap((d) => d.cards);
  }, [fullScopeQueue]);

  const matchBoard = useMemo(
    () => buildSpeedMatchPairs(matchSourceCards, 6, matchSeed),
    [matchSeed, matchSourceCards]
  );

  useEffect(() => {
    if (studyMode !== 'MATCH' || matchFinished) return;
    const timer = window.setInterval(() => {
      setMatchElapsedSec(Math.max(0, Math.floor((Date.now() - matchStartedAtMs) / 1000)));
    }, 500);
    return () => window.clearInterval(timer);
  }, [matchFinished, matchStartedAtMs, studyMode]);

  const handleRestartMatch = () => {
    sfx.playClick();
    setMatchSeed(`m_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
    setSelectedTileId(null);
    setMatchedPairs([]);
    setWrongPairIds([]);
    setMatchMisses(0);
    setMatchCombo(0);
    setMatchIsNewBest(false);
    setMatchStartedAtMs(Date.now());
    setMatchElapsedSec(0);
    setMatchFinished(false);
  };

  const handleTileClick = (tile: SpeedMatchTile) => {
    if (matchFinished || matchedPairs.includes(tile.pairId)) return;
    sfx.playClick();
    if (!selectedTileId) {
      setSelectedTileId(tile.id);
      return;
    }
    if (selectedTileId === tile.id) {
      setSelectedTileId(null);
      return;
    }
    const first = matchBoard.tiles.find((t) => t.id === selectedTileId);
    if (!first) {
      setSelectedTileId(tile.id);
      return;
    }
    if (first.pairId === tile.pairId && first.side !== tile.side) {
      const nextMatched = [...matchedPairs, tile.pairId];
      const nextCombo = matchCombo + 1;
      setMatchedPairs(nextMatched);
      setMatchCombo(nextCombo);
      setSelectedTileId(null);
      if (nextMatched.length >= matchBoard.pairCount) {
        const finalSec = Math.max(1, Math.floor((Date.now() - matchStartedAtMs) / 1000));
        setMatchElapsedSec(finalSec);
        setMatchFinished(true);
        const updated = updateSpeedMatchRecord(matchStats, scope, finalSec, matchMisses);
        setMatchStats(updated.next);
        setMatchIsNewBest(updated.isNewBest);
        saveSpeedMatchStats(updated.next);
        triggerConfetti(updated.isNewBest && updated.record.wins > 1 ? 'MILESTONE' : 'QUIZ_WIN');
        if (matchRewardedRef.current !== matchSeed) {
          matchRewardedRef.current = matchSeed;
          void awardActivity({
            activityType: ActivityType.CARDS,
            title: copy.speedMatchTitle,
            cefrLevel: clampFirestoreCefrLevel(profile.learningLevel || CefrLevel.B1),
            score: Math.max(60, 200 - finalSec * 2 - matchMisses * 10),
            xpDelta: 40,
            wordsPracticed: matchBoard.pairCount,
          });
        }
        toast(copy.speedMatchDone(finalSec, matchMisses), 'info');
      } else if (isStreakMilestone(nextCombo)) {
        triggerConfetti('STREAK');
      } else {
        sfx.playSuccess();
      }
    } else {
      setMatchMisses((m) => m + 1);
      setMatchCombo(0);
      setWrongPairIds([first.id, tile.id]);
      setSelectedTileId(null);
      sfx.playIncorrect();
      window.setTimeout(() => setWrongPairIds([]), 450);
    }
  };

  const handleCheckTyped = (e: React.FormEvent) => {
    e.preventDefault();
    if (!curCard || !typedAnswer.trim()) return;
    const evaluation = evaluateTypedRecall(typedAnswer, backText);
    setTypedResult(evaluation);
    setFlipped(true);
    if (evaluation.isMatch) {
      sfx.playSuccess();
    } else {
      sfx.playIncorrect();
    }
  };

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
      toast(copy.deckValidationErr, 'error');
      return;
    }

    await saveCustomDeck({
      title: newTitle.trim(),
      subtitle: `${parsed.length} cards`,
      cefrLevel: clampFirestoreCefrLevel(newLevel),
      cards: parsed,
    });
    sfx.playSuccess();
    setCreating(false);
    setNewTitle('');
  };

  const filteredDecks = useMemo(() => {
    if (deckLevelFilter === 'ALL') return allDecks;
    return allDecks.filter((d) => String(d.cefrLevel || '').toUpperCase() === deckLevelFilter);
  }, [allDecks, deckLevelFilter]);

  const scopeOptions: { id: string; label: string }[] = useMemo(
    () => [
      { id: SMART_DUE_QUEUE_ID, label: copy.smartQueueLabel },
      {
        id: UNKNOWN_WORDS_SRS_DECK_ID,
        label: isArabic
          ? `غير معروفة (${activeUnknownCount})`
          : `Unknown Words (${activeUnknownCount})`,
      },
      {
        id: SAVED_WORDS_SRS_DECK_ID,
        label: isArabic
          ? `المحفوظة (${savedEntries.length})`
          : `Saved Words (${savedEntries.length})`,
      },
      { id: MISTAKES_SRS_DECK_ID, label: `${copy.mistakeBankLabel} (${mistakes.length})` },
      { id: LEARNED_WEEKLY_DECK_ID, label: copy.weeklyLearnedLabel },
      ...filteredDecks.map((d: FlashcardDeck) => ({
        id: d.id,
        label: `[${d.cefrLevel}] ${d.title} (${d.cards.length})`,
      })),
    ],
    [
      activeUnknownCount,
      copy.mistakeBankLabel,
      copy.smartQueueLabel,
      copy.weeklyLearnedLabel,
      filteredDecks,
      isArabic,
      mistakes.length,
      savedEntries.length,
    ]
  );

  const handleStartDueReview = () => {
    sfx.playClick();
    setDeckLevelFilter('ALL');
    setScope(SMART_DUE_QUEUE_ID);
    setDueOnly(true);
    setStudyMode('FLIP');
    setCardIdx(0);
    resetCardInteraction();
    window.setTimeout(() => {
      stageRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 80);
  };

  const ratingLabels: Record<SrsRating, string> = {
    AGAIN: copy.rateAgain,
    HARD: copy.rateHard,
    GOOD: copy.rateGood,
    EASY: copy.rateEasy,
  };

  const maxBoxCount = Math.max(1, ...summary.boxCounts);

  return (
    <div className="stack-lg" dir={isArabic ? 'rtl' : 'ltr'} data-testid="cards-view">
      {/* Header */}
      <div className="row-between row-wrap">
        <div className="stack-xs" style={{ gap: 2 }}>
          <h1 className={`display-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
            {uiStrings.views.cardsTitle}
          </h1>
          <span className={`small muted ${isArabic ? 'arabic-text' : ''}`}>
            {uiStrings.views.cardsSubtitle}
          </span>
        </div>
        <div className="row-wrap">
          <button
            type="button"
            className={`btn btn-primary btn-sm ${isArabic ? 'arabic-text' : ''}`}
            onClick={() => {
              sfx.playClick();
              setCreating((v) => !v);
            }}
          >
            {creating ? copy.cancelBtn : copy.newDeckBtn}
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

      {/* Daily SRS Due Summary Card */}
      <DailySrsSummaryCard compact onStartReview={handleStartDueReview} />

      {/* Create custom deck form */}
      {creating ? (
        <form onSubmit={handleCreateDeck} className="card card-soft-primary stack-sm stage-enter">
          <h2 className={`card-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
            {copy.createDeckTitle}
          </h2>
          <div className="grid-2">
            <input
              type="text"
              dir="auto"
              className="field"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder={copy.deckTitlePlaceholder}
            />
            <select
              className="field"
              value={newLevel}
              onChange={(e) => setNewLevel(e.target.value)}
              aria-label={copy.deckLevelAria}
            >
              {DECK_CREATE_LEVELS.map((l) => (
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
            placeholder={copy.deckCardsPlaceholder}
          />
          <button type="submit" className={`btn btn-primary ${isArabic ? 'arabic-text' : ''}`}>
            {copy.saveDeckBtn}
          </button>
        </form>
      ) : null}

      {/* CEFR Level Picker (A1–C2) */}
      <div className="row-wrap" data-testid="cards-level-filters" style={{ gap: 6 }}>
        {CARD_LEVEL_FILTERS.map((lvl) => (
          <button
            key={lvl}
            type="button"
            aria-pressed={deckLevelFilter === lvl}
            data-testid={`cards-level-${lvl}`}
            className={`chip ${deckLevelFilter === lvl ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
            onClick={() => {
              sfx.playClick();
              setDeckLevelFilter(lvl);
              if (lvl !== 'ALL') {
                const firstMatch = allDecks.find(
                  (d) => String(d.cefrLevel || '').toUpperCase() === lvl
                );
                if (firstMatch) handleSelectScope(firstMatch.id);
              }
            }}
          >
            {lvl === 'ALL' ? uiStrings.views.allChip : lvl}
          </button>
        ))}
      </div>

      {/* Deck / Smart Queue selector */}
      <div className="scroll-x">
        {scopeOptions.map((opt) => (
          <button
            key={opt.id}
            type="button"
            aria-pressed={scope === opt.id}
            className={`chip ${scope === opt.id ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
            onClick={() => handleSelectScope(opt.id)}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {/* Compact 5-Box SRS Meter + Mode Switcher */}
      <section className="card stack-sm" aria-label="SRS progress and study modes">
        <div className="row-between row-wrap">
          <div className="row-wrap" style={{ gap: 14 }}>
            <div className="stack-xs" style={{ gap: 0 }}>
              <span className="xs muted">{copy.summaryDue}</span>
              <strong className="tabular-nums">{summary.dueNow}</strong>
            </div>
            <div className="stack-xs" style={{ gap: 0 }}>
              <span className="xs muted">{copy.summaryMastered}</span>
              <strong className="tabular-nums">{summary.mastered}</strong>
            </div>
            <div className="stack-xs" style={{ gap: 0 }}>
              <span className="xs muted">{copy.summaryLearning}</span>
              <strong className="tabular-nums">{summary.learning}</strong>
            </div>
            <div className="stack-xs" style={{ gap: 0 }}>
              <span className="xs muted">{copy.summaryNew}</span>
              <strong className="tabular-nums">{summary.newCount}</strong>
            </div>
          </div>

          {/* 5-box bar meter */}
          <div
            className="row"
            style={{ gap: 6, alignItems: 'flex-end', height: 34 }}
            aria-label={`Mastery boxes ${summary.boxCounts.join(', ')}`}
          >
            {summary.boxCounts.map((count, idx) => (
              <div
                key={idx}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 2,
                  width: 24,
                }}
              >
                <div
                  style={{
                    width: '100%',
                    height: Math.max(4, Math.round((count / maxBoxCount) * 22)),
                    borderRadius: 4,
                    background:
                      idx >= 3 ? 'var(--tertiary)' : idx >= 1 ? 'var(--primary)' : 'var(--outline)',
                  }}
                />
                <span className="xs muted mono" style={{ fontSize: '0.62rem', lineHeight: 1 }}>
                  B{idx + 1}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="row-between row-wrap">
          <div className="row-wrap" role="tablist" aria-label={isArabic ? 'أوضاع المراجعة' : 'Study modes'}>
            {([
              ['FLIP', copy.modeFlip],
              ['TYPE', copy.modeType],
              ['AUDIO', copy.modeAudio],
              ['MATCH', copy.modeMatch],
            ] as [StudyMode, string][]).map(([m, label]) => (
              <button
                key={m}
                type="button"
                role="tab"
                aria-selected={studyMode === m}
                data-testid={`cards-mode-${m.toLowerCase()}`}
                className={`chip ${studyMode === m ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
                onClick={() => {
                  sfx.playClick();
                  setStudyMode(m);
                  resetCardInteraction();
                  if (m === 'MATCH') handleRestartMatch();
                }}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="row-wrap">
            {studyMode !== 'MATCH' ? (
              <>
                <button
                  type="button"
                  aria-pressed={dueOnly}
                  className={`chip ${dueOnly ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
                  onClick={() => {
                    setDueOnly((v) => !v);
                    setCardIdx(0);
                    resetCardInteraction();
                  }}
                >
                  {copy.allDueOnly(summary.dueNow, summary.total)}
                </button>
                <button
                  type="button"
                  aria-pressed={reverseDir}
                  className={`chip ${reverseDir ? 'selected' : ''}`}
                  dir="ltr"
                  onClick={() => {
                    sfx.playClick();
                    setReverseDir((v) => !v);
                    resetCardInteraction();
                  }}
                >
                  {reverseDir ? copy.reverseDirArEn : copy.reverseDirEnAr}
                </button>
              </>
            ) : null}
          </div>
        </div>
      </section>

      {/* SPEED MATCH SPRINT */}
      {studyMode === 'MATCH' ? (
        <CardsSpeedMatchPanel
          title={copy.speedMatchTitle}
          subtitle={copy.speedMatchSubtitle}
          timeLabel={copy.speedMatchTime}
          pairsLabel={copy.speedMatchPairs}
          missesLabel={copy.speedMatchMisses}
          replayLabel={copy.speedMatchReplay}
          doneText={copy.speedMatchDone(matchElapsedSec, matchMisses)}
          isArabic={isArabic}
          elapsedSec={matchElapsedSec}
          pairCount={matchBoard.pairCount}
          matchedPairs={matchedPairs}
          selectedTileId={selectedTileId}
          wrongPairIds={wrongPairIds}
          misses={matchMisses}
          matchCombo={matchCombo}
          finished={matchFinished}
          isNewBest={matchIsNewBest}
          bestRecord={matchStats.byScope[scope]}
          winStreak={matchStats.currentWinStreak}
          tiles={matchBoard.tiles}
          onTileClick={handleTileClick}
          onRestart={handleRestartMatch}
        />
      ) : curItem && curCard ? (
        /* FLIP / TYPE / AUDIO STAGE */
        <div
          key={`cards-stage-${studyMode}`}
          ref={stageRef}
          className="stack-md stage-enter"
          style={{ maxWidth: 640, margin: '0 auto', width: '100%' }}
        >
          <div className="row-between row-wrap">
            <div className="row-wrap">
              <CefrBadge level={curItem.cefrLevel} />
              <span className={`small muted tabular-nums ${isArabic ? 'arabic-text' : ''}`}>
                {copy.cardCounter(safeIdx + 1, queue.length)}
              </span>
              <span className={`srs-pill ${curIsDue ? 'srs-due' : ''}`}>
                {copy.boxLabel(curState?.srsBox || 1)} ·{' '}
                {curIsDue
                  ? copy.dueNow
                  : copy.dueIn(formatSrsInterval(Math.max(60000, (curState?.nextReviewAtMs || nowMs) - nowMs), language))}
              </span>
            </div>
            <div className="row">
              <button
                type="button"
                className="btn-icon"
                aria-label="Pronounce term"
                onClick={() => ttsSpeaker.speak(curCard.term, { lang: 'en-US' })}
              >
                🔊
              </button>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => ttsSpeaker.speak(curCard.term, { lang: 'en-US', rate: 0.72 })}
              >
                {copy.slowListenBtn}
              </button>
              {isCustomDeck && activeCustomDeck ? (
                <button
                  type="button"
                  className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
                  onClick={() => void deleteCustomDeck(activeCustomDeck.id)}
                >
                  {copy.deleteDeckBtn}
                </button>
              ) : null}
            </div>
          </div>

          <button
            type="button"
            className="flip-scene"
            style={{ border: 'none', background: 'transparent', padding: 0, textAlign: 'start', cursor: 'pointer' }}
            onClick={() => {
              sfx.playFlip();
              setFlipped((f) => !f);
            }}
            aria-label="Flip flashcard"
          >
            <div className={`flip-card ${flipped ? 'flipped' : ''}`}>
              <div className="flip-face flip-front">
                <span className={`xs muted ${isArabic ? 'arabic-text' : 'ltr-text'}`} style={{ fontWeight: 800, textAlign: 'center' }}>
                  {studyMode === 'AUDIO' ? copy.audioPromptHint : copy.tapToFlip}
                </span>
                {studyMode === 'AUDIO' && !flipped ? (
                  <div className="stack-xs" style={{ alignItems: 'center' }}>
                    <div style={{ fontSize: '2.5rem' }} aria-hidden="true">🎧</div>
                    <span className={`small muted ${isArabic ? 'arabic-text' : ''}`}>
                      {copy.listenAgainBtn}
                    </span>
                  </div>
                ) : (
                  <div
                    dir={resolveTextDirection(frontText)}
                    className={`display-title ${hasArabicChars(frontText) ? 'arabic-text' : 'ltr-text'}`}
                    style={{ fontSize: '2rem', textAlign: 'center' }}
                  >
                    {frontText}
                  </div>
                )}
                {studyMode !== 'AUDIO' && !reverseDir && (curCard.phonetic || curCard.pronunciation) ? (
                  <span className="mono small muted ltr-text" dir="ltr" style={{ textAlign: 'center' }}>
                    {(() => {
                      const raw = String(curCard.phonetic || curCard.pronunciation || '');
                      const ipa = formatAmericanIpa(raw.replace(/^US\s+/i, ''));
                      return ipa ? `US ${ipa}` : raw;
                    })()}
                  </span>
                ) : (
                  <span className="xs muted">{curItem.deckTitle}</span>
                )}
              </div>

              <div className="flip-face flip-back">
                <span className={`xs ${isArabic ? 'arabic-text' : 'ltr-text'}`} style={{ opacity: 0.85, textAlign: 'center' }}>
                  {copy.answerSideLabel}
                </span>
                <div
                  className={`display-title ${hasArabicChars(backText) ? 'arabic-text' : 'ltr-text'}`}
                  dir={resolveTextDirection(backText)}
                  style={{ color: 'inherit', fontSize: '1.75rem', textAlign: 'center', width: '100%' }}
                >
                  {backText}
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
                    {curCard.teachingTip}
                  </span>
                ) : null}
              </div>
            </div>
          </button>

          {/* Type Recall input */}
          {studyMode === 'TYPE' ? (
            <form onSubmit={handleCheckTyped} className="card stack-xs" data-testid="type-recall-form">
              <div className="row">
                <input
                  type="text"
                  dir={reverseDir ? 'ltr' : 'rtl'}
                  className="field flex-1"
                  value={typedAnswer}
                  onChange={(e) => setTypedAnswer(e.target.value)}
                  placeholder={reverseDir ? copy.typePlaceholderEn : copy.typePlaceholderAr}
                />
                <button type="submit" className={`btn btn-primary btn-sm ${isArabic ? 'arabic-text' : ''}`}>
                  {copy.checkAnswerBtn}
                </button>
              </div>
              {typedResult ? (
                <span
                  className={`small ${isArabic ? 'arabic-text' : ''}`}
                  style={{
                    fontWeight: 700,
                    color: typedResult.isMatch ? 'var(--tertiary)' : 'var(--secondary)',
                  }}
                >
                  {typedResult.feedbackKind === 'EXACT'
                    ? copy.exactMatchMsg
                    : typedResult.feedbackKind === 'CLOSE'
                      ? copy.closeMatchMsg
                      : copy.retryMatchMsg(typedResult.expectedText)}
                </span>
              ) : null}
            </form>
          ) : null}

          {/* 4-button SRS Rating Bar */}
          <div className="card stack-xs" style={{ padding: 12 }}>
            <div className="row-between row-wrap">
              <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 700 }}>
                {copy.ratePrompt}
              </span>
              {sessionReviewed > 0 ? (
                <span className="xs muted mono tabular-nums">{sessionReviewed} ✓</span>
              ) : null}
            </div>
            <div className="grid-2" style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 8 }}>
              {RATINGS.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  data-testid={`srs-rate-${r.id.toLowerCase()}`}
                  className={`btn btn-sm ${r.cls} ${isArabic ? 'arabic-text' : ''}`}
                  style={{ ...r.style, flexDirection: 'column', gap: 2, minHeight: 50, padding: '6px 8px' }}
                  onClick={() => void handleRateCard(r.id)}
                >
                  <span>{ratingLabels[r.id]}</span>
                  <span className="xs mono" style={{ opacity: 0.78 }}>
                    {intervalPreviews[r.id]} · [{r.keyHint}]
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="row-between row-wrap">
            <button
              type="button"
              className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
              onClick={() => {
                sfx.playClick();
                resetCardInteraction();
                setCardIdx((i) => (i - 1 + queue.length) % queue.length);
              }}
            >
              {isArabic ? '→ ' : '← '}
              {copy.prevBtn}
            </button>
            <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ textAlign: 'center' }}>
              {copy.shortcutHint}
            </span>
            <button
              type="button"
              className={`btn btn-primary btn-sm ${isArabic ? 'arabic-text' : ''}`}
              onClick={() => {
                sfx.playClick();
                resetCardInteraction();
                setCardIdx((i) => (i + 1) % queue.length);
              }}
            >
              {copy.nextBtn}
              {isArabic ? ' ←' : ' →'}
            </button>
          </div>
        </div>
      ) : (
        <div className="card card-soft-mint stack-sm stage-enter" style={{ textAlign: 'center', alignItems: 'center', padding: '28px 18px' }}>
          <span aria-hidden="true" style={{ fontSize: '1.9rem' }}>✨</span>
          <h2 className={`card-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
            {copy.emptyQueueTitle}
          </h2>
          <p className={`small muted ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
            {copy.emptyQueueHint}
          </p>
          <div className="row-wrap" style={{ justifyContent: 'center' }}>
            <button
              type="button"
              className={`btn btn-primary btn-sm ${isArabic ? 'arabic-text' : ''}`}
              onClick={() => {
                setDueOnly(false);
                setScope(SMART_DUE_QUEUE_ID);
              }}
            >
              {copy.showAllBtn}
            </button>
            <button
              type="button"
              className={`btn btn-mint btn-sm ${isArabic ? 'arabic-text' : ''}`}
              onClick={() => {
                setStudyMode('MATCH');
                handleRestartMatch();
              }}
            >
              {copy.modeMatch}
            </button>
            <button
              type="button"
              className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
              onClick={() => navigate('dictionary')}
            >
              {isArabic ? 'القاموس' : 'Dictionary'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
