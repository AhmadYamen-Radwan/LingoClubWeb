import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { ActivityType, DictionaryEntry, FlashcardItem } from '../types';
import { useApp } from '../context/AppContext';
import {
  CURATED_DICTIONARY,
  getLoadedDictionarySync,
  loadFullDictionary,
  setCustomDictionaryEntries,
} from '../data/dictionary';
import { ttsSpeaker } from '../services/speechMedia';
import { CefrBadge } from '../components/CefrBadge';
import { AmericanPronunciationControls } from '../components/AmericanPronunciationControls';
import { DictionaryPronunciationPractice } from '../components/DictionaryPronunciationPractice';
import { DictionaryEntryCard } from '../components/dictionary/DictionaryEntryCard';
import { AddDictionaryWordModal } from '../components/dictionary/AddDictionaryWordModal';
import { useUnknownWords } from '../services/unknownWordsService';
import { useCustomDictionaryWords } from '../services/customDictionaryService';
import {
  type CustomDictionaryDraft,
  type CustomDictionaryWord,
  customWordToDictionaryEntry,
  mergeCustomDictionaryEntries,
} from '../utils/customDictionary';

const UnknownWordsPanel = lazy(() =>
  import('../components/UnknownWordsPanel').then((m) => ({ default: m.UnknownWordsPanel })),
);
import {
  buildDictionaryQuizRound,
  DictionaryQuizQuestion,
  getWordOfTheDay,
} from '../utils/studyChallenges';
import {
  collectMissedQuizQuestions,
  isStreakMilestone,
  loadDictQuizStats,
  saveDictQuizStats,
  updateDictQuizStats,
} from '../utils/coreLearningStats';
import { getStudioCopy } from '../utils/studioStrings';
import {
  DICTIONARY_CATEGORIES,
  getDictionaryCategoryMeta,
} from '../utils/dictionaryCategories';
import {
  buildCategoryFlashcardDeck,
  buildSynonymsIndex,
  DICTIONARY_LEVEL_FILTERS,
  entryMatchesLevel,
  getContextualExample,
  getEntryCategoryId,
  getEntryDisplayLevel,
  getRelatedSynonyms,
} from '../utils/dictionaryStudyHelpers';

const BOOKMARKS_KEY = 'lingoclub_v1_dict_bookmarks';

function readBookmarks(): string[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(BOOKMARKS_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

function writeBookmarks(ids: string[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(ids));
  } catch {
    // Ignore storage issues
  }
}

type DictTab = 'BROWSE' | 'SAVED' | 'CUSTOM' | 'UNKNOWN' | 'QUIZ';

export const DictionaryView: React.FC = () => {
  const {
    currentUid,
    navigate,
    saveCustomDeck,
    awardActivity,
    triggerConfetti,
    toast,
    sfx,
    language,
    isArabic,
    uiStrings,
  } = useApp();
  const v = uiStrings.views;
  const copy = useMemo(() => getStudioCopy(language).dictionary, [language]);
  const { words: unknownWords } = useUnknownWords(currentUid || undefined);
  const {
    words: customWords,
    saveWord: saveCustomWord,
    removeWord: removeCustomWord,
  } = useCustomDictionaryWords(currentUid || undefined);

  const [baseEntries, setBaseEntries] = useState<DictionaryEntry[]>(() => {
    const sync = getLoadedDictionarySync();
    return sync.length > 0 ? sync : CURATED_DICTIONARY;
  });
  const [tab, setTab] = useState<DictTab>('BROWSE');
  const [query, setQuery] = useState('');
  const [cefrFilter, setCefrFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [limit, setLimit] = useState(40);
  const [savedIds, setSavedIds] = useState<string[]>(() => readBookmarks());
  const [practiceWordId, setPracticeWordId] = useState<string | null>(null);
  const [lastCreatedDeckTitle, setLastCreatedDeckTitle] = useState<string | null>(null);

  // Add / edit / delete custom word state
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [editingCustomWord, setEditingCustomWord] = useState<CustomDictionaryWord | null>(null);
  const [prefillEnglish, setPrefillEnglish] = useState('');
  const [confirmDeleteWord, setConfirmDeleteWord] = useState<DictionaryEntry | null>(null);

  // Speed Quiz state
  const [quizDir, setQuizDir] = useState<'EN_AR' | 'AR_EN'>('EN_AR');
  const [quizQuestions, setQuizQuestions] = useState<DictionaryQuizQuestion[]>([]);
  const [quizIdx, setQuizIdx] = useState(0);
  const [quizScore, setQuizScore] = useState(0);
  const [quizStreak, setQuizStreak] = useState(0);
  const [quizRoundBestStreak, setQuizRoundBestStreak] = useState(0);
  const [quizMissedIds, setQuizMissedIds] = useState<string[]>([]);
  const [quizStats, setQuizStats] = useState(() => loadDictQuizStats());
  const [quizIsRetryRound, setQuizIsRetryRound] = useState(false);
  const [quizPicked, setQuizPicked] = useState<number | null>(null);
  const [quizDone, setQuizDone] = useState(false);
  const [quizScopeLabel, setQuizScopeLabel] = useState('');

  useEffect(() => {
    let mounted = true;
    void loadFullDictionary().then((all) => {
      if (mounted && all.length > 0) setBaseEntries(all);
    });
    return () => {
      mounted = false;
      ttsSpeaker.stop();
    };
  }, []);

  useEffect(() => {
    setCustomDictionaryEntries(customWords.map(customWordToDictionaryEntry));
  }, [customWords]);

  const entries = useMemo(
    () => mergeCustomDictionaryEntries(baseEntries, customWords),
    [baseEntries, customWords],
  );

  const customEntries = useMemo(
    () => customWords.map(customWordToDictionaryEntry),
    [customWords],
  );

  const openAddWordModal = (prefill = '') => {
    sfx.playClick();
    setEditingCustomWord(null);
    setPrefillEnglish(prefill);
    setAddModalOpen(true);
  };

  const handleEditCustomEntry = (entry: DictionaryEntry) => {
    const found = customWords.find((w) => w.id === entry.id);
    if (!found) return;
    sfx.playClick();
    setPrefillEnglish('');
    setEditingCustomWord(found);
    setAddModalOpen(true);
  };

  const handleSaveCustomWord = async (draft: CustomDictionaryDraft, alsoBookmark: boolean) => {
    const saved = await saveCustomWord(draft);
    if (!saved) {
      toast(
        isArabic ? 'تعذّر حفظ الكلمة. حاول مرة أخرى.' : 'Could not save this word. Please try again.',
        'error',
      );
      return;
    }
    if (alsoBookmark) {
      setSavedIds((prev) => {
        if (prev.includes(saved.id)) return prev;
        const next = [saved.id, ...prev];
        writeBookmarks(next);
        return next;
      });
    }
    sfx.playSuccess();
    toast(
      draft.id
        ? (isArabic ? `تم تحديث «${saved.english}» في القاموس.` : `Updated "${saved.english}" in your dictionary.`)
        : (isArabic ? `تمت إضافة «${saved.english}» إلى القاموس.` : `Added "${saved.english}" to your dictionary.`),
      'info',
    );
    setAddModalOpen(false);
    setEditingCustomWord(null);
    setPrefillEnglish('');
  };

  const handleConfirmDeleteCustomWord = async () => {
    if (!confirmDeleteWord) return;
    const target = confirmDeleteWord;
    setConfirmDeleteWord(null);
    await removeCustomWord(target.id);
    setSavedIds((prev) => {
      if (!prev.includes(target.id)) return prev;
      const next = prev.filter((id) => id !== target.id);
      writeBookmarks(next);
      return next;
    });
    sfx.playClick();
    toast(
      isArabic ? `تم حذف «${target.english}» من كلماتك.` : `Removed "${target.english}" from your dictionary.`,
      'info',
    );
  };

  const handleCreateDeckFromCustom = async () => {
    if (customEntries.length === 0) return;
    const cards: FlashcardItem[] = customEntries.map((e) => ({
      term: e.english,
      translation: e.arabic,
      phonetic: e.phonetic,
      exampleSentence: getContextualExample(e).en,
    }));
    const safeLevel =
      cefrFilter === 'A1' || cefrFilter === 'A2' || cefrFilter === 'B1' || cefrFilter === 'B2'
        ? cefrFilter
        : 'B1';
    await saveCustomDeck({
      title: isArabic ? 'كلماتي المخصّصة' : 'My Custom Dictionary',
      subtitle: `${cards.length} words`,
      cefrLevel: safeLevel,
      cards,
    });
    sfx.playSuccess();
    toast(
      isArabic
        ? `تم إنشاء مجموعة من ${cards.length} كلمة مخصّصة.`
        : `Created deck with ${cards.length} custom words.`,
      'info',
    );
  };

  const toggleSaved = (id: string) => {
    sfx.playClick();
    setSavedIds((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [id, ...prev];
      writeBookmarks(next);
      return next;
    });
  };

  const synonymsIndex = useMemo(() => buildSynonymsIndex(entries), [entries]);

  const wordOfDay = useMemo(() => {
    const todayKey = new Date().toISOString().slice(0, 10);
    return getWordOfTheDay(entries, todayKey, cefrFilter, categoryFilter);
  }, [categoryFilter, cefrFilter, entries]);

  const savedEntries = useMemo(() => {
    const set = new Set(savedIds);
    return entries.filter((e) => set.has(e.id));
  }, [entries, savedIds]);

  const levelCounts = useMemo(() => {
    const counts: Record<string, number> = { ALL: 0 };
    for (const item of entries) {
      const cid = getEntryCategoryId(item);
      if (categoryFilter !== 'ALL' && cid !== categoryFilter) continue;
      counts.ALL += 1;
      const lvl = getEntryDisplayLevel(item);
      counts[lvl] = (counts[lvl] || 0) + 1;
    }
    return counts;
  }, [categoryFilter, entries]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const item of entries) {
      if (!entryMatchesLevel(item, cefrFilter)) continue;
      const cid = getEntryCategoryId(item);
      counts[cid] = (counts[cid] || 0) + 1;
    }
    return counts;
  }, [cefrFilter, entries]);

  const activeLevelTotal = useMemo(
    () => entries.filter((e) => entryMatchesLevel(e, cefrFilter)).length,
    [cefrFilter, entries]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const rawQ = query.trim();
    return entries.filter((item) => {
      if (!entryMatchesLevel(item, cefrFilter)) return false;
      const cid = getEntryCategoryId(item);
      if (categoryFilter !== 'ALL' && cid !== categoryFilter) return false;
      if (!q) return true;
      const meta = getDictionaryCategoryMeta(cid);
      return (
        item.english.toLowerCase().includes(q) ||
        item.arabic.includes(rawQ) ||
        meta.labelEn.toLowerCase().includes(q) ||
        meta.labelAr.includes(rawQ)
      );
    });
  }, [categoryFilter, cefrFilter, entries, query]);

  const visible = filtered.slice(0, limit);

  const buildScopeLabel = (lvl: string, cat: string) => {
    const parts: string[] = [];
    if (cat !== 'ALL') {
      const meta = getDictionaryCategoryMeta(cat);
      parts.push(`${meta.icon} ${isArabic ? meta.labelAr : meta.labelEn}`);
    }
    if (lvl !== 'ALL') {
      parts.push(lvl);
    }
    return parts.join(' · ');
  };

  const startQuizRound = (
    nextDir: 'EN_AR' | 'AR_EN' = quizDir,
    nextLvl: string = cefrFilter,
    nextCat: string = categoryFilter
  ) => {
    const round = buildDictionaryQuizRound(entries, {
      cefrFilter: nextLvl,
      categoryFilter: nextCat,
      direction: nextDir,
      size: 5,
      seed: `${Date.now()}_${Math.random()}`,
    });
    setQuizDir(nextDir);
    setQuizQuestions(round);
    setQuizIdx(0);
    setQuizScore(0);
    setQuizStreak(0);
    setQuizRoundBestStreak(0);
    setQuizMissedIds([]);
    setQuizIsRetryRound(false);
    setQuizPicked(null);
    setQuizDone(false);
    setQuizScopeLabel(buildScopeLabel(nextLvl, nextCat));
    sfx.playClick();
  };

  const handleRetryMissedQuiz = () => {
    const missedQs = collectMissedQuizQuestions(quizQuestions, quizMissedIds);
    if (missedQs.length === 0) return;
    setQuizQuestions(missedQs);
    setQuizIdx(0);
    setQuizScore(0);
    setQuizStreak(0);
    setQuizRoundBestStreak(0);
    setQuizMissedIds([]);
    setQuizIsRetryRound(true);
    setQuizPicked(null);
    setQuizDone(false);
    sfx.playClick();
  };

  useEffect(() => {
    if (tab === 'QUIZ' && quizQuestions.length === 0 && entries.length >= 4) {
      startQuizRound(quizDir, cefrFilter, categoryFilter);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, entries.length]);

  const handlePracticeQuizCategory = () => {
    setTab('QUIZ');
    startQuizRound(quizDir, cefrFilter, categoryFilter);
  };

  const handleCreateDeckFromCategory = async () => {
    const deckPayload = buildCategoryFlashcardDeck(filtered.length >= 4 ? filtered : entries, {
      levelFilter: cefrFilter,
      categoryFilter,
      size: 12,
      isArabic,
    });
    await saveCustomDeck(deckPayload);
    setLastCreatedDeckTitle(deckPayload.title);
    sfx.playSuccess();
    toast(
      isArabic
        ? `تم إنشاء مجموعة «${deckPayload.title}» (${deckPayload.cards.length} بطاقة).`
        : `Created deck "${deckPayload.title}" (${deckPayload.cards.length} cards).`,
      'info'
    );
  };

  const handleLookupSynonym = (word: string) => {
    sfx.playClick();
    setTab('BROWSE');
    setCategoryFilter('ALL');
    setCefrFilter('ALL');
    setQuery(word);
    setLimit(40);
    setPracticeWordId(null);
  };

  const handleAnswerQuiz = (idx: number) => {
    if (quizPicked !== null) return;
    const cur = quizQuestions[quizIdx];
    if (!cur) return;
    setQuizPicked(idx);
    const correct = idx === cur.correctIndex;
    const nextScore = correct ? quizScore + 1 : quizScore;
    const nextStreak = correct ? quizStreak + 1 : 0;
    const nextBestStreak = Math.max(quizRoundBestStreak, nextStreak);
    const nextMissedIds = correct
      ? quizMissedIds
      : quizMissedIds.includes(cur.id)
        ? quizMissedIds
        : [...quizMissedIds, cur.id];

    setQuizStreak(nextStreak);
    setQuizRoundBestStreak(nextBestStreak);

    if (correct) {
      setQuizScore(nextScore);
      if (isStreakMilestone(nextStreak) && quizIdx + 1 < quizQuestions.length) {
        triggerConfetti('STREAK');
      } else {
        sfx.playSuccess();
      }
    } else {
      setQuizMissedIds(nextMissedIds);
      sfx.playIncorrect();
    }
    window.setTimeout(() => {
      if (quizIdx + 1 < quizQuestions.length) {
        setQuizIdx((i) => i + 1);
        setQuizPicked(null);
      } else {
        setQuizDone(true);
        const updatedStats = updateDictQuizStats(quizStats, nextBestStreak);
        setQuizStats(updatedStats);
        saveDictQuizStats(updatedStats);
        const xp = Math.max(15, nextScore * 12);
        if (nextScore >= Math.ceil(quizQuestions.length * 0.75)) {
          triggerConfetti(nextScore === quizQuestions.length ? 'MILESTONE' : 'QUIZ_WIN');
        }
        const safeAwardLevel =
          cefrFilter === 'A1' || cefrFilter === 'A2' || cefrFilter === 'B1' || cefrFilter === 'B2'
            ? cefrFilter
            : cefrFilter === 'C1' || cefrFilter === 'C2'
              ? 'B2'
              : 'B1';
        void awardActivity({
          activityType: ActivityType.CARDS,
          title: copy.quizTitle,
          cefrLevel: safeAwardLevel,
          score: Math.round((nextScore / Math.max(1, quizQuestions.length)) * 100),
          xpDelta: xp,
          accuracyPct: Math.round((nextScore / Math.max(1, quizQuestions.length)) * 100),
          wordsPracticed: quizQuestions.length,
        });
        toast(copy.quizDoneToast(xp), 'info');
      }
    }, 650);
  };

  const handleCreateDeckFromSaved = async () => {
    if (savedEntries.length === 0) return;
    const cards: FlashcardItem[] = savedEntries.map((e) => ({
      term: e.english,
      translation: e.arabic,
      phonetic: e.phonetic,
      exampleSentence: getContextualExample(e).en,
    }));
    const safeLevel =
      cefrFilter === 'A1' || cefrFilter === 'A2' || cefrFilter === 'B1' || cefrFilter === 'B2'
        ? cefrFilter
        : cefrFilter === 'C1' || cefrFilter === 'C2'
          ? 'B2'
          : 'B1';
    await saveCustomDeck({
      title: isArabic ? 'كلمات القاموس المحفوظة' : 'Saved Dictionary Deck',
      subtitle: `${cards.length} words`,
      cefrLevel: safeLevel,
      cards,
    });
    sfx.playSuccess();
    toast(copy.savedDeckCreated(cards.length), 'info');
  };

  const renderEntryCard = (entry: DictionaryEntry, scopePrefix = 'list') => (
    <DictionaryEntryCard
      key={entry.id}
      entry={entry}
      scopePrefix={scopePrefix}
      isSaved={savedIds.includes(entry.id)}
      isArabic={isArabic}
      isPracticing={practiceWordId === `${scopePrefix}:${entry.id}`}
      synonymsIndex={synonymsIndex}
      saveBtnLabel={copy.saveBtn}
      savedBtnLabel={copy.savedBtn}
      onToggleSave={toggleSaved}
      onTogglePractice={(practiceKey) =>
        setPracticeWordId((cur) => (cur === practiceKey ? null : practiceKey))
      }
      onClosePractice={() => setPracticeWordId(null)}
      onLookupSynonym={handleLookupSynonym}
      onPlayClick={() => sfx.playClick()}
      onEditCustom={entry.isCustom ? handleEditCustomEntry : undefined}
      onDeleteCustom={entry.isCustom ? (item) => setConfirmDeleteWord(item) : undefined}
    />
  );

  const curQuizQ = quizQuestions[quizIdx];
  const activeScopeLabel = buildScopeLabel(cefrFilter, categoryFilter);

  return (
    <div className="stack-lg" dir={isArabic ? 'rtl' : 'ltr'} data-testid="dictionary-view">
      <div className="row-between row-wrap" style={{ gap: 8 }}>
        <div className="stack-xs" style={{ gap: 2 }}>
          <h1 className={`display-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
            {v.dictionaryTitle}
          </h1>
          <span className={`small muted ${isArabic ? 'arabic-text' : ''}`}>
            {v.dictionarySubtitle(entries.length.toLocaleString())}
          </span>
        </div>
        <div className="row-wrap" style={{ gap: 8 }}>
          <button
            type="button"
            data-testid="dict-add-word-btn"
            className={`btn btn-primary btn-sm ${isArabic ? 'arabic-text' : ''}`}
            onClick={() => openAddWordModal(query.trim())}
          >
            {isArabic ? '+ إضافة كلمة' : '+ Add Word'}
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

      {/* Word of the Day spotlight */}
      {wordOfDay ? (() => {
        const wotdCat = getDictionaryCategoryMeta(getEntryCategoryId(wordOfDay));
        const wotdLevel = getEntryDisplayLevel(wordOfDay);
        const wotdExample = getContextualExample(wordOfDay);
        const wotdSynonyms = getRelatedSynonyms(wordOfDay, synonymsIndex, 4);
        const wotdPracticeKey = `wotd:${wordOfDay.id}`;
        const wotdPracticing = practiceWordId === wotdPracticeKey;

        return (
          <section className="card card-soft-primary stack-xs stage-enter" data-testid="word-of-the-day">
            <div className="row-between row-wrap" style={{ gap: 6 }}>
              <div className="row" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 800 }}>
                  {copy.wordOfDayTag}
                </span>
                <span
                  className={`xs muted ${isArabic ? 'arabic-text' : ''}`}
                  style={{
                    padding: '2px 8px',
                    borderRadius: 999,
                    background: 'var(--surface)',
                    border: '1px solid var(--outline-soft)',
                    fontWeight: 700,
                  }}
                >
                  {wotdCat.icon} {isArabic ? wotdCat.labelAr : wotdCat.labelEn}
                </span>
              </div>
              <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                <CefrBadge level={wotdLevel} />
                <button
                  type="button"
                  className={`btn btn-sm ${wotdPracticing ? 'btn-primary' : 'btn-outline'} ${isArabic ? 'arabic-text' : ''}`}
                  style={{ minHeight: 30, padding: '2px 9px', fontSize: '0.74rem' }}
                  onClick={() => {
                    sfx.playClick();
                    setPracticeWordId((cur) => (cur === wotdPracticeKey ? null : wotdPracticeKey));
                  }}
                >
                  {isArabic ? '🎤 تمرين' : '🎤 Practice'}
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${savedIds.includes(wordOfDay.id) ? 'btn-mint' : 'btn-outline'} ${isArabic ? 'arabic-text' : ''}`}
                  style={{ minHeight: 30, padding: '2px 9px', fontSize: '0.74rem' }}
                  onClick={() => toggleSaved(wordOfDay.id)}
                >
                  {savedIds.includes(wordOfDay.id) ? copy.savedBtn : copy.saveBtn}
                </button>
              </div>
            </div>

            <div className="row-between row-wrap" style={{ alignItems: 'baseline', gap: 8 }}>
              <div className="stack-xs" style={{ gap: 2 }}>
                <strong className="section-title ltr-text" dir="ltr" style={{ margin: 0 }}>
                  {wordOfDay.english}
                </strong>
                <AmericanPronunciationControls
                  text={wordOfDay.english}
                  phonetic={wordOfDay.phonetic}
                  isArabic={isArabic}
                  compact
                />
              </div>
              <span className="arabic-text" dir="rtl" style={{ fontSize: '1.2rem', fontWeight: 800 }}>
                {wordOfDay.arabic}
              </span>
            </div>

            <div
              className="stack-xs"
              style={{
                gap: 2,
                padding: '6px 10px',
                borderRadius: 'var(--r-sm)',
                background: 'var(--surface)',
                borderInlineStart: '3px solid var(--primary)',
                alignItems: 'flex-start',
              }}
            >
              <span className="xs muted ltr-text" dir="ltr" style={{ fontStyle: 'italic', textAlign: 'start' }}>
                &ldquo;{wotdExample.en}&rdquo;
              </span>
              {wotdExample.ar ? (
                <span className="xs muted arabic-text" dir="rtl" style={{ opacity: 0.9, textAlign: 'start' }}>
                  {wotdExample.ar}
                </span>
              ) : null}
            </div>

            {wotdSynonyms.length > 0 ? (
              <div className="row row-wrap" style={{ gap: 5, alignItems: 'center' }}>
                <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 700 }}>
                  {isArabic ? 'كلمات قريبة:' : 'Related:'}
                </span>
                {wotdSynonyms.map((syn) => (
                  <button
                    key={syn.id}
                    type="button"
                    className="chip"
                    dir="ltr"
                    style={{ fontSize: '0.72rem', padding: '2px 9px', minHeight: 25 }}
                    onClick={() => handleLookupSynonym(syn.english)}
                    title={syn.arabic}
                  >
                    {syn.english}
                  </button>
                ))}
              </div>
            ) : null}

            {wotdPracticing ? (
              <DictionaryPronunciationPractice
                word={wordOfDay.english}
                isArabic={isArabic}
                onClose={() => setPracticeWordId(null)}
              />
            ) : null}
          </section>
        );
      })() : null}

      {/* Tabs + Split A1–C2 Level Filter */}
      <div className="row-between row-wrap" style={{ gap: 8 }}>
        <div className="row-wrap" role="tablist" aria-label={isArabic ? 'أقسام القاموس' : 'Dictionary sections'}>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'BROWSE'}
            className={`chip ${tab === 'BROWSE' ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
            onClick={() => {
              sfx.playClick();
              setTab('BROWSE');
            }}
          >
            {copy.tabBrowse}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'SAVED'}
            data-testid="dict-tab-saved"
            className={`chip ${tab === 'SAVED' ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
            onClick={() => {
              sfx.playClick();
              setTab('SAVED');
            }}
          >
            {copy.tabSaved(savedEntries.length)}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'CUSTOM'}
            data-testid="dict-tab-custom"
            className={`chip ${tab === 'CUSTOM' ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
            onClick={() => {
              sfx.playClick();
              setTab('CUSTOM');
            }}
          >
            {isArabic
              ? `كلماتي (${customEntries.length})`
              : `My Words (${customEntries.length})`}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'UNKNOWN'}
            data-testid="dict-tab-unknown"
            className={`chip ${tab === 'UNKNOWN' ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
            onClick={() => {
              sfx.playClick();
              setTab('UNKNOWN');
            }}
          >
            {isArabic
              ? `غير معروفة (${unknownWords.length})`
              : `Unknown (${unknownWords.length})`}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'QUIZ'}
            data-testid="dict-tab-quiz"
            className={`chip ${tab === 'QUIZ' ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
            onClick={() => {
              sfx.playClick();
              setTab('QUIZ');
            }}
          >
            {copy.tabQuiz}
          </button>
        </div>

        <div className="row-wrap" data-testid="dict-level-filters">
          {DICTIONARY_LEVEL_FILTERS.map((lvl) => {
            const count = levelCounts[lvl] || 0;
            return (
              <button
                key={lvl}
                type="button"
                aria-pressed={cefrFilter === lvl}
                data-testid={`dict-level-${lvl}`}
                className={`chip ${cefrFilter === lvl ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
                onClick={() => {
                  sfx.playClick();
                  setCefrFilter(lvl);
                  setLimit(40);
                }}
              >
                {lvl === 'ALL' ? v.allChip : lvl} ({count.toLocaleString()})
              </button>
            );
          })}
        </div>
      </div>

      {tab === 'BROWSE' ? (
        <div key="dict-browse-tab" className="stack-lg stage-enter">
          <section className="card stack-sm">
            <input
              type="search"
              dir={isArabic ? 'rtl' : 'ltr'}
              className="field"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setLimit(40);
              }}
              placeholder={v.dictionaryPlaceholder}
              aria-label={v.dictionaryAria}
            />
            <div
              className="row dict-category-chips"
              data-testid="dict-category-chips"
              style={{
                gap: 6,
                overflowX: 'auto',
                paddingBottom: 4,
                WebkitOverflowScrolling: 'touch',
                scrollbarWidth: 'thin',
              }}
            >
              <button
                type="button"
                aria-pressed={categoryFilter === 'ALL'}
                className={`chip ${categoryFilter === 'ALL' ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
                style={{ flexShrink: 0, fontSize: '0.78rem', padding: '5px 11px' }}
                onClick={() => {
                  sfx.playClick();
                  setCategoryFilter('ALL');
                  setLimit(40);
                }}
              >
                {v.allChip} ({activeLevelTotal.toLocaleString()})
              </button>
              {DICTIONARY_CATEGORIES.map((cat) => {
                const count = categoryCounts[cat.id] || 0;
                if (count === 0) return null;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    aria-pressed={categoryFilter === cat.id}
                    data-testid={`dict-cat-${cat.id}`}
                    className={`chip ${categoryFilter === cat.id ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
                    style={{ flexShrink: 0, fontSize: '0.78rem', padding: '5px 11px' }}
                    onClick={() => {
                      sfx.playClick();
                      setCategoryFilter(cat.id);
                      setLimit(40);
                    }}
                  >
                    {cat.icon} {isArabic ? cat.labelAr : cat.labelEn} ({count.toLocaleString()})
                  </button>
                );
              })}
            </div>

            {/* Practice Category action bar */}
            <div
              className="row-between row-wrap"
              data-testid="dict-practice-bar"
              style={{
                gap: 8,
                paddingTop: 8,
                borderTop: '1px solid var(--outline-soft)',
              }}
            >
              <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
                {v.showingWords(visible.length, filtered.length.toLocaleString())}
                {activeScopeLabel ? ` · ${activeScopeLabel}` : ''}
              </span>
              <div className="row-wrap" style={{ gap: 6 }}>
                <button
                  type="button"
                  data-testid="dict-practice-quiz-btn"
                  className={`btn btn-primary btn-sm ${isArabic ? 'arabic-text' : ''}`}
                  disabled={entries.length < 4}
                  onClick={handlePracticeQuizCategory}
                >
                  {isArabic ? '⚡ اختبار الفئة' : '⚡ Quiz Category'}
                </button>
                <button
                  type="button"
                  data-testid="dict-practice-deck-btn"
                  className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
                  disabled={filtered.length === 0}
                  onClick={() => void handleCreateDeckFromCategory()}
                >
                  {isArabic ? '🗂 إنشاء مجموعة' : '🗂 Make Deck'}
                </button>
                {lastCreatedDeckTitle ? (
                  <button
                    type="button"
                    className={`btn btn-mint btn-sm ${isArabic ? 'arabic-text' : ''}`}
                    onClick={() => navigate('cards')}
                  >
                    {isArabic ? 'فتح البطاقات ←' : 'Open Cards →'}
                  </button>
                ) : null}
              </div>
            </div>
          </section>

          {visible.length === 0 ? (
            <div className="card stack-sm" style={{ textAlign: 'center', alignItems: 'center', padding: '28px 18px' }}>
              <span aria-hidden="true" style={{ fontSize: '1.8rem' }}>🔍</span>
              <strong className={`small ${isArabic ? 'arabic-text' : ''}`}>
                {copy.emptySearch}
              </strong>
              <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
                {isArabic
                  ? 'جرّب كلمة أخرى أو أعد ضبط الفلاتر.'
                  : 'Try another word or clear active filters.'}
              </span>
              <div className="row-wrap" style={{ gap: 8, justifyContent: 'center' }}>
                {query.trim() ? (
                  <button
                    type="button"
                    data-testid="dict-empty-add-word-btn"
                    className={`btn btn-primary btn-sm ${isArabic ? 'arabic-text' : ''}`}
                    onClick={() => openAddWordModal(query.trim())}
                  >
                    {isArabic
                      ? `+ إضافة «${query.trim()}» للقاموس`
                      : `+ Add "${query.trim()}" to Dictionary`}
                  </button>
                ) : null}
                {(query || cefrFilter !== 'ALL' || categoryFilter !== 'ALL') ? (
                  <button
                    type="button"
                    data-testid="dict-reset-filters-btn"
                    className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
                    onClick={() => {
                      sfx.playClick();
                      setQuery('');
                      setCefrFilter('ALL');
                      setCategoryFilter('ALL');
                      setLimit(40);
                    }}
                  >
                    {isArabic ? 'إعادة ضبط الفلاتر' : 'Reset Filters'}
                  </button>
                ) : null}
              </div>
            </div>
          ) : (
            <div className="grid-2">{visible.map((e) => renderEntryCard(e, 'browse'))}</div>
          )}

          {filtered.length > visible.length ? (
            <div style={{ display: 'flex', justifyContent: 'center' }}>
              <button
                type="button"
                className={`btn btn-outline ${isArabic ? 'arabic-text' : ''}`}
                onClick={() => setLimit((n) => n + 40)}
              >
                {v.loadMoreWords(filtered.length - visible.length)}
              </button>
            </div>
          ) : null}
        </div>
      ) : tab === 'SAVED' ? (
        <div key="dict-saved-tab" className="stack-sm stage-enter">
          {savedEntries.length > 0 ? (
            <>
              <div className="row-between row-wrap">
                <span className={`small muted ${isArabic ? 'arabic-text' : ''}`}>
                  {copy.tabSaved(savedEntries.length)}
                </span>
                <button
                  type="button"
                  className={`btn btn-primary btn-sm ${isArabic ? 'arabic-text' : ''}`}
                  onClick={() => void handleCreateDeckFromSaved()}
                >
                  {copy.savedDeckBtn}
                </button>
              </div>
              <div className="grid-2">{savedEntries.map((e) => renderEntryCard(e, 'saved'))}</div>
            </>
          ) : (
            <div className="card stack-sm" style={{ textAlign: 'center', alignItems: 'center', padding: '28px 18px' }}>
              <span aria-hidden="true" style={{ fontSize: '1.8rem' }}>🔖</span>
              <strong className={`small ${isArabic ? 'arabic-text' : ''}`}>
                {copy.emptySavedTitle}
              </strong>
              <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
                {copy.emptySavedHint}
              </span>
              <button
                type="button"
                data-testid="dict-saved-browse-btn"
                className={`btn btn-primary btn-sm ${isArabic ? 'arabic-text' : ''}`}
                onClick={() => {
                  sfx.playClick();
                  setTab('BROWSE');
                }}
              >
                {isArabic ? 'تصفح الكلمات' : 'Browse Words'}
              </button>
            </div>
          )}
        </div>
      ) : tab === 'CUSTOM' ? (
        <div key="dict-custom-tab" className="stack-sm stage-enter" data-testid="dict-custom-panel">
          {customEntries.length > 0 ? (
            <>
              <div className="row-between row-wrap" style={{ gap: 8 }}>
                <span className={`small muted ${isArabic ? 'arabic-text' : ''}`}>
                  {isArabic
                    ? `${customEntries.length} كلمة مضافة بواسطتك (متاحة في البحث والاختبارات والترجمة الفورية)`
                    : `${customEntries.length} custom word${customEntries.length === 1 ? '' : 's'} (live in Browse, Quiz & tap-to-translate)`}
                </span>
                <div className="row-wrap" style={{ gap: 6 }}>
                  <button
                    type="button"
                    className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
                    onClick={() => void handleCreateDeckFromCustom()}
                  >
                    {isArabic ? '🗂 إنشاء مجموعة' : '🗂 Make Deck'}
                  </button>
                  <button
                    type="button"
                    className={`btn btn-primary btn-sm ${isArabic ? 'arabic-text' : ''}`}
                    onClick={() => openAddWordModal('')}
                  >
                    {isArabic ? '+ إضافة كلمة' : '+ Add Word'}
                  </button>
                </div>
              </div>
              <div className="grid-2">{customEntries.map((e) => renderEntryCard(e, 'custom'))}</div>
            </>
          ) : (
            <div className="card stack-sm" style={{ textAlign: 'center', alignItems: 'center', padding: '28px 18px' }}>
              <span aria-hidden="true" style={{ fontSize: '1.8rem' }}>✍️</span>
              <strong className={`small ${isArabic ? 'arabic-text' : ''}`}>
                {isArabic ? 'لا توجد كلمات مخصّصة بعد' : 'No custom words yet'}
              </strong>
              <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ maxWidth: 420 }}>
                {isArabic
                  ? 'أضف أي كلمة أو عبارة أو اصطلاح مع عدة معانٍ عربية ومثال ونطق، وستُحفظ تلقائياً وتظهر في كامل التطبيق.'
                  : 'Add any word, phrase, or idiom with multiple Arabic meanings, IPA, and examples. Saved automatically across sessions.'}
              </span>
              <button
                type="button"
                data-testid="dict-custom-empty-add-btn"
                className={`btn btn-primary btn-sm ${isArabic ? 'arabic-text' : ''}`}
                onClick={() => openAddWordModal('')}
              >
                {isArabic ? '+ إضافة أول كلمة' : '+ Add First Word'}
              </button>
            </div>
          )}
        </div>
      ) : tab === 'UNKNOWN' ? (
        <div key="dict-unknown-tab" className="stage-enter">
          <Suspense
            fallback={
              <div className="card" style={{ padding: 24, textAlign: 'center' }} role="status">
                <span className="small muted">...</span>
              </div>
            }
          >
            <UnknownWordsPanel isArabic={isArabic} />
          </Suspense>
        </div>
      ) : (
        /* Speed Quiz Tab */
        <section
          key="dict-quiz-tab"
          className="card stack-md stage-enter"
          style={{ maxWidth: 640, margin: '0 auto', width: '100%' }}
          data-testid="dict-speed-quiz"
        >
          <div className="row-between row-wrap">
            <div className="stack-xs" style={{ gap: 2 }}>
              <h2 className={`card-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
                {copy.quizTitle}
              </h2>
              <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
                {quizScopeLabel || copy.quizSubtitle}
              </span>
            </div>
            <div className="row-wrap">
              <button
                type="button"
                aria-pressed={quizDir === 'EN_AR'}
                className={`chip ${quizDir === 'EN_AR' ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
                onClick={() => startQuizRound('EN_AR', cefrFilter, categoryFilter)}
              >
                {copy.quizDirEnAr}
              </button>
              <button
                type="button"
                aria-pressed={quizDir === 'AR_EN'}
                className={`chip ${quizDir === 'AR_EN' ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
                onClick={() => startQuizRound('AR_EN', cefrFilter, categoryFilter)}
              >
                {copy.quizDirArEn}
              </button>
            </div>
          </div>

          {quizDone ? (
            <div
              className="card card-soft-mint stack-sm stage-enter"
              style={{ textAlign: 'center', alignItems: 'center', padding: '22px 16px' }}
              data-testid="dict-quiz-recap"
            >
              <strong className={`section-title ${isArabic ? 'arabic-text' : ''}`}>
                {copy.quizScoreLabel(quizScore, quizQuestions.length)}
              </strong>
              <div className="row-wrap" style={{ gap: 8, justifyContent: 'center' }}>
                <span className="badge-pill card-soft-primary xs tabular-nums">
                  <bdi dir="ltr" className="mono">
                    {Math.round((quizScore / Math.max(1, quizQuestions.length)) * 100)}%
                  </bdi>{' '}
                  {isArabic ? 'دقة' : 'accuracy'}
                </span>
                {quizRoundBestStreak >= 2 ? (
                  <span className="badge-pill card-soft-amber xs">
                    🔥 {isArabic ? `سلسلة الجولة: ${quizRoundBestStreak}` : `Round streak: ${quizRoundBestStreak}`}
                  </span>
                ) : null}
                {quizStats.bestStreak >= 2 ? (
                  <span className="badge-pill xs" style={{ background: 'var(--surface)' }}>
                    ⭐ {isArabic ? `الأفضل: ${quizStats.bestStreak}` : `Best: ${quizStats.bestStreak}`}
                  </span>
                ) : null}
              </div>
              {quizMissedIds.length > 0 ? (
                <div className="row-wrap" style={{ gap: 6, justifyContent: 'center' }}>
                  {collectMissedQuizQuestions(quizQuestions, quizMissedIds).map((mq) => (
                    <span
                      key={mq.id}
                      className="badge-pill xs"
                      style={{ background: 'var(--surface)', border: '1px solid var(--outline-soft)' }}
                    >
                      <bdi dir="ltr">{mq.audioWord}</bdi>
                    </span>
                  ))}
                </div>
              ) : null}
              <div className="row-wrap" style={{ gap: 8, justifyContent: 'center' }}>
                {quizMissedIds.length > 0 ? (
                  <button
                    type="button"
                    data-testid="dict-quiz-retry-missed-btn"
                    className={`btn btn-secondary btn-sm ${isArabic ? 'arabic-text' : ''}`}
                    onClick={handleRetryMissedQuiz}
                  >
                    {isArabic
                      ? `↻ راجع الكلمات الفائتة (${quizMissedIds.length})`
                      : `↻ Practice Missed (${quizMissedIds.length})`}
                  </button>
                ) : null}
                <button
                  type="button"
                  data-testid="dict-quiz-new-round-btn"
                  className={`btn btn-primary btn-sm ${isArabic ? 'arabic-text' : ''}`}
                  onClick={() => startQuizRound(quizDir, cefrFilter, categoryFilter)}
                >
                  {copy.quizStartBtn}
                </button>
              </div>
            </div>
          ) : curQuizQ ? (
            <div className="stack-sm">
              <div className="row-between row-wrap" style={{ gap: 8 }}>
                <div className="row-wrap" style={{ gap: 8, alignItems: 'center' }}>
                  <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
                    {copy.quizQuestionLabel(quizIdx + 1, quizQuestions.length)}
                  </span>
                  {quizIsRetryRound ? (
                    <span className="badge-pill card-soft-coral xs">
                      {isArabic ? 'مراجعة الأخطاء' : 'Missed Review'}
                    </span>
                  ) : null}
                  {quizStreak >= 2 ? (
                    <span className="badge-pill card-soft-amber xs" data-testid="dict-quiz-streak">
                      🔥 {isArabic ? `سلسلة ${quizStreak}` : `${quizStreak} streak`}
                    </span>
                  ) : quizStats.bestStreak >= 3 ? (
                    <span className="badge-pill xs muted" style={{ background: 'var(--surface-soft)' }}>
                      ⭐ {isArabic ? `الأفضل ${quizStats.bestStreak}` : `Best ${quizStats.bestStreak}`}
                    </span>
                  ) : null}
                </div>
                <div className="row" style={{ gap: 6 }}>
                  <CefrBadge level={curQuizQ.cefrLevel} />
                  <AmericanPronunciationControls
                    text={curQuizQ.audioWord}
                    showIpa={false}
                    isArabic={isArabic}
                    compact
                  />
                </div>
              </div>
              <div className="progress-track" aria-hidden="true" style={{ height: 6 }}>
                <div
                  className="progress-fill"
                  style={{ width: `${Math.round(((quizIdx + (quizPicked !== null ? 1 : 0)) / Math.max(1, quizQuestions.length)) * 100)}%` }}
                />
              </div>

              <div
                className={`card card-soft-primary ${curQuizQ.promptDir === 'rtl' ? 'arabic-text' : 'ltr-text'}`}
                dir={curQuizQ.promptDir}
                style={{ textAlign: 'center', fontSize: '1.55rem', fontWeight: 800, padding: '22px 16px' }}
              >
                {curQuizQ.prompt}
              </div>

              <div className="grid-2" style={{ gap: 10 }}>
                {curQuizQ.options.map((opt, idx) => {
                  const reveal = quizPicked !== null;
                  const isCorrect = idx === curQuizQ.correctIndex;
                  const isPicked = quizPicked === idx;
                  return (
                    <button
                      key={idx}
                      type="button"
                      dir={curQuizQ.optionDir}
                      onClick={() => handleAnswerQuiz(idx)}
                      className={`card ${
                        reveal && isCorrect
                          ? 'card-soft-mint'
                          : reveal && isPicked && !isCorrect
                            ? 'card-soft-coral'
                            : ''
                      } ${curQuizQ.optionDir === 'rtl' ? 'arabic-text' : 'ltr-text'}`}
                      style={{
                        textAlign: 'center',
                        minHeight: 54,
                        fontWeight: 700,
                        borderColor:
                          reveal && isCorrect
                            ? 'var(--tertiary)'
                            : reveal && isPicked
                              ? 'var(--secondary)'
                              : 'var(--outline-soft)',
                      }}
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}
        </section>
      )}

      {addModalOpen ? (
        <AddDictionaryWordModal
          isArabic={isArabic}
          initialWord={editingCustomWord}
          prefillEnglish={prefillEnglish}
          onClose={() => {
            setAddModalOpen(false);
            setEditingCustomWord(null);
            setPrefillEnglish('');
          }}
          onSave={handleSaveCustomWord}
        />
      ) : null}

      {confirmDeleteWord
        ? createPortal(
            <div
              className="modal-root"
              role="dialog"
              aria-modal="true"
              aria-labelledby="confirm-del-dict-title"
              dir={isArabic ? 'rtl' : 'ltr'}
              data-testid="dict-confirm-delete-modal"
              onClick={() => setConfirmDeleteWord(null)}
            >
              <div
                className="modal-card stack-md"
                style={{ maxWidth: 420 }}
                onClick={(e) => e.stopPropagation()}
              >
                <div className="stack-xs" style={{ gap: 4 }}>
                  <h2 id="confirm-del-dict-title" className={`card-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
                    {isArabic ? 'حذف الكلمة المخصّصة؟' : 'Delete custom word?'}
                  </h2>
                  <p className={`small muted ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0, lineHeight: 1.55 }}>
                    {isArabic
                      ? `سيتم حذف «${confirmDeleteWord.english}» من كلماتك المخصّصة.`
                      : `Remove "${confirmDeleteWord.english}" from your custom dictionary words?`}
                  </p>
                </div>
                <div className="row" style={{ gap: 8, justifyContent: 'flex-end' }}>
                  <button
                    type="button"
                    className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
                    onClick={() => setConfirmDeleteWord(null)}
                  >
                    {isArabic ? 'إلغاء' : 'Cancel'}
                  </button>
                  <button
                    type="button"
                    data-testid="dict-confirm-delete-btn"
                    className={`btn btn-sm ${isArabic ? 'arabic-text' : ''}`}
                    style={{
                      background: 'var(--secondary)',
                      color: '#FFFFFF',
                      borderColor: 'var(--secondary)',
                    }}
                    onClick={() => void handleConfirmDeleteCustomWord()}
                  >
                    {isArabic ? 'حذف' : 'Delete'}
                  </button>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
};
