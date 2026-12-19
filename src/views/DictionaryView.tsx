import React, { useEffect, useMemo, useState } from 'react';
import { ActivityType, DictionaryEntry, FlashcardItem } from '../types';
import { useApp } from '../context/AppContext';
import {
  CURATED_DICTIONARY,
  getLoadedDictionarySync,
  loadFullDictionary,
} from '../data/dictionary';
import { CEFR_LEVELS } from '../utils/constants';
import { ttsSpeaker } from '../services/speechMedia';
import { CefrBadge } from '../components/CefrBadge';
import {
  buildDictionaryQuizRound,
  DictionaryQuizQuestion,
  getWordOfTheDay,
} from '../utils/studyChallenges';
import { getStudioCopy } from '../utils/studioStrings';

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

type DictTab = 'BROWSE' | 'SAVED' | 'QUIZ';

export const DictionaryView: React.FC = () => {
  const {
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

  const [entries, setEntries] = useState<DictionaryEntry[]>(() => {
    const sync = getLoadedDictionarySync();
    return sync.length > 0 ? sync : CURATED_DICTIONARY;
  });
  const [tab, setTab] = useState<DictTab>('BROWSE');
  const [query, setQuery] = useState('');
  const [cefrFilter, setCefrFilter] = useState('ALL');
  const [limit, setLimit] = useState(40);
  const [savedIds, setSavedIds] = useState<string[]>(() => readBookmarks());

  // Speed Quiz state
  const [quizDir, setQuizDir] = useState<'EN_AR' | 'AR_EN'>('EN_AR');
  const [quizQuestions, setQuizQuestions] = useState<DictionaryQuizQuestion[]>([]);
  const [quizIdx, setQuizIdx] = useState(0);
  const [quizScore, setQuizScore] = useState(0);
  const [quizPicked, setQuizPicked] = useState<number | null>(null);
  const [quizDone, setQuizDone] = useState(false);

  useEffect(() => {
    let mounted = true;
    void loadFullDictionary().then((all) => {
      if (mounted && all.length > 0) setEntries(all);
    });
    return () => {
      mounted = false;
    };
  }, []);

  const toggleSaved = (id: string) => {
    sfx.playClick();
    setSavedIds((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [id, ...prev];
      writeBookmarks(next);
      return next;
    });
  };

  const wordOfDay = useMemo(() => {
    const todayKey = new Date().toISOString().slice(0, 10);
    return getWordOfTheDay(entries, todayKey, cefrFilter);
  }, [cefrFilter, entries]);

  const savedEntries = useMemo(() => {
    const set = new Set(savedIds);
    return entries.filter((e) => set.has(e.id));
  }, [entries, savedIds]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return entries.filter((item) => {
      if (cefrFilter !== 'ALL' && item.cefrLevel !== cefrFilter) return false;
      if (!q) return true;
      return (
        item.english.toLowerCase().includes(q) ||
        item.arabic.includes(query.trim()) ||
        String(item.topic || item.category || '').toLowerCase().includes(q)
      );
    });
  }, [cefrFilter, entries, query]);

  const visible = filtered.slice(0, limit);

  const startQuizRound = (nextDir: 'EN_AR' | 'AR_EN' = quizDir) => {
    const round = buildDictionaryQuizRound(entries, {
      cefrFilter,
      direction: nextDir,
      size: 5,
      seed: `${Date.now()}_${Math.random()}`,
    });
    setQuizDir(nextDir);
    setQuizQuestions(round);
    setQuizIdx(0);
    setQuizScore(0);
    setQuizPicked(null);
    setQuizDone(false);
    sfx.playClick();
  };

  useEffect(() => {
    if (tab === 'QUIZ' && quizQuestions.length === 0 && entries.length >= 4) {
      startQuizRound(quizDir);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, entries.length]);

  const handleAnswerQuiz = (idx: number) => {
    if (quizPicked !== null) return;
    const cur = quizQuestions[quizIdx];
    if (!cur) return;
    setQuizPicked(idx);
    const correct = idx === cur.correctIndex;
    const nextScore = correct ? quizScore + 1 : quizScore;
    if (correct) {
      setQuizScore(nextScore);
      sfx.playSuccess();
    } else {
      sfx.playIncorrect();
    }
    window.setTimeout(() => {
      if (quizIdx + 1 < quizQuestions.length) {
        setQuizIdx((i) => i + 1);
        setQuizPicked(null);
      } else {
        setQuizDone(true);
        const xp = Math.max(15, nextScore * 12);
        if (nextScore >= 4) {
          triggerConfetti('QUIZ_WIN');
          sfx.playFanfare();
        }
        void awardActivity({
          activityType: ActivityType.CARDS,
          title: copy.quizTitle,
          cefrLevel: cefrFilter === 'ALL' ? 'B1' : cefrFilter,
          score: nextScore * 25,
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
      exampleSentence: e.exampleEn || e.example || '',
    }));
    await saveCustomDeck({
      title: isArabic ? 'كلمات القاموس المحفوظة' : 'Saved Dictionary Deck',
      subtitle: `${cards.length} words`,
      cefrLevel: cefrFilter === 'ALL' ? 'B1' : cefrFilter,
      cards,
    });
    sfx.playSuccess();
    toast(copy.savedDeckCreated(cards.length), 'info');
  };

  const renderEntryCard = (entry: DictionaryEntry) => {
    const isSaved = savedIds.includes(entry.id);
    return (
      <div key={entry.id} className="card bilingual-pair">
        <div className="row-between row-wrap" dir="ltr">
          <div className="row ltr-text" style={{ gap: 6, minWidth: 0, flexWrap: 'wrap' }}>
            <strong className="card-title" style={{ margin: 0 }}>
              {entry.english}
            </strong>
            {entry.partOfSpeech ? <span className="xs muted">({entry.partOfSpeech})</span> : null}
          </div>
          <div className="row" style={{ gap: 6 }}>
            <CefrBadge level={entry.cefrLevel} />
            <button
              type="button"
              className={`btn btn-sm ${isSaved ? 'btn-mint' : 'btn-outline'} ${isArabic ? 'arabic-text' : ''}`}
              style={{ minHeight: 32, padding: '2px 10px', fontSize: '0.75rem' }}
              onClick={() => toggleSaved(entry.id)}
            >
              {isSaved ? copy.savedBtn : copy.saveBtn}
            </button>
            <button
              type="button"
              className="btn-icon"
              aria-label={copy.pronounceAria(entry.english)}
              onClick={() => ttsSpeaker.speak(entry.english)}
            >
              🔊
            </button>
          </div>
        </div>
        <div className="small arabic-text" style={{ fontWeight: 700 }} dir="rtl">
          {entry.arabic}
        </div>
        {entry.exampleEn || entry.example ? (
          <div className="xs muted ltr-text" dir="ltr">
            {entry.exampleEn || entry.example}
          </div>
        ) : null}
      </div>
    );
  };

  const curQuizQ = quizQuestions[quizIdx];

  return (
    <div className="stack-lg" data-testid="dictionary-view">
      <div className="row-between row-wrap">
        <div className="stack-xs" style={{ gap: 2 }}>
          <h1 className={`display-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
            {v.dictionaryTitle}
          </h1>
          <span className={`small muted ${isArabic ? 'arabic-text' : ''}`}>
            {v.dictionarySubtitle(entries.length.toLocaleString())}
          </span>
        </div>
        <button
          type="button"
          className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
          onClick={() => navigate('home')}
        >
          {uiStrings.nav.backHomeBtn}
        </button>
      </div>

      {/* Word of the Day spotlight */}
      {wordOfDay ? (
        <section className="card card-soft-primary stack-xs" data-testid="word-of-the-day">
          <div className="row-between row-wrap">
            <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 800 }}>
              {copy.wordOfDayTag}
            </span>
            <div className="row" style={{ gap: 6 }}>
              <CefrBadge level={wordOfDay.cefrLevel} />
              <button
                type="button"
                className={`btn btn-sm ${savedIds.includes(wordOfDay.id) ? 'btn-mint' : 'btn-outline'} ${isArabic ? 'arabic-text' : ''}`}
                onClick={() => toggleSaved(wordOfDay.id)}
              >
                {savedIds.includes(wordOfDay.id) ? copy.savedBtn : copy.saveBtn}
              </button>
              <button
                type="button"
                className="btn-icon"
                aria-label={copy.pronounceAria(wordOfDay.english)}
                onClick={() => ttsSpeaker.speak(wordOfDay.english)}
              >
                🔊
              </button>
            </div>
          </div>
          <div className="row-between row-wrap" style={{ alignItems: 'baseline' }}>
            <strong className="section-title ltr-text" dir="ltr" style={{ margin: 0 }}>
              {wordOfDay.english}
            </strong>
            <span className="arabic-text" dir="rtl" style={{ fontSize: '1.2rem', fontWeight: 800 }}>
              {wordOfDay.arabic}
            </span>
          </div>
          {wordOfDay.exampleEn || wordOfDay.example ? (
            <span className="xs muted ltr-text" dir="ltr">
              {wordOfDay.exampleEn || wordOfDay.example}
            </span>
          ) : null}
        </section>
      ) : null}

      {/* Tabs + CEFR Filter */}
      <div className="row-between row-wrap">
        <div className="row-wrap">
          <button
            type="button"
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

        <div className="row-wrap">
          {['ALL', ...CEFR_LEVELS].map((lvl) => (
            <button
              key={lvl}
              type="button"
              className={`chip ${cefrFilter === lvl ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
              onClick={() => {
                sfx.playClick();
                setCefrFilter(lvl);
                setLimit(40);
              }}
            >
              {lvl === 'ALL' ? v.allChip : lvl}
            </button>
          ))}
        </div>
      </div>

      {tab === 'BROWSE' ? (
        <>
          <section className="card stack-sm">
            <input
              type="search"
              dir="auto"
              className="field"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setLimit(40);
              }}
              placeholder={v.dictionaryPlaceholder}
              aria-label={v.dictionaryAria}
            />
            <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
              {v.showingWords(visible.length, filtered.length.toLocaleString())}
            </span>
          </section>

          {visible.length === 0 ? (
            <div className="card" style={{ textAlign: 'center' }}>
              <span className={`small muted ${isArabic ? 'arabic-text' : ''}`}>
                {copy.emptySearch}
              </span>
            </div>
          ) : (
            <div className="grid-2">{visible.map(renderEntryCard)}</div>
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
        </>
      ) : tab === 'SAVED' ? (
        <div className="stack-sm">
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
              <div className="grid-2">{savedEntries.map(renderEntryCard)}</div>
            </>
          ) : (
            <div className="card stack-xs" style={{ textAlign: 'center', alignItems: 'center' }}>
              <strong className={`small ${isArabic ? 'arabic-text' : ''}`}>
                {copy.emptySavedTitle}
              </strong>
              <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
                {copy.emptySavedHint}
              </span>
            </div>
          )}
        </div>
      ) : (
        /* Speed Quiz Tab */
        <section
          className="card stack-md"
          style={{ maxWidth: 640, margin: '0 auto', width: '100%' }}
          data-testid="dict-speed-quiz"
        >
          <div className="row-between row-wrap">
            <div className="stack-xs" style={{ gap: 2 }}>
              <h2 className={`card-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
                {copy.quizTitle}
              </h2>
              <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
                {copy.quizSubtitle}
              </span>
            </div>
            <div className="row-wrap">
              <button
                type="button"
                className={`chip ${quizDir === 'EN_AR' ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
                onClick={() => startQuizRound('EN_AR')}
              >
                {copy.quizDirEnAr}
              </button>
              <button
                type="button"
                className={`chip ${quizDir === 'AR_EN' ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
                onClick={() => startQuizRound('AR_EN')}
              >
                {copy.quizDirArEn}
              </button>
            </div>
          </div>

          {quizDone ? (
            <div className="card card-soft-mint stack-sm" style={{ textAlign: 'center', alignItems: 'center' }}>
              <strong className={`section-title ${isArabic ? 'arabic-text' : ''}`}>
                {copy.quizScoreLabel(quizScore, quizQuestions.length)}
              </strong>
              <button
                type="button"
                className={`btn btn-primary btn-sm ${isArabic ? 'arabic-text' : ''}`}
                onClick={() => startQuizRound(quizDir)}
              >
                {copy.quizStartBtn}
              </button>
            </div>
          ) : curQuizQ ? (
            <div className="stack-sm">
              <div className="row-between">
                <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
                  {copy.quizQuestionLabel(quizIdx + 1, quizQuestions.length)}
                </span>
                <div className="row" style={{ gap: 6 }}>
                  <CefrBadge level={curQuizQ.cefrLevel} />
                  <button
                    type="button"
                    className="btn-icon"
                    aria-label={copy.pronounceAria(curQuizQ.audioWord)}
                    onClick={() => ttsSpeaker.speak(curQuizQ.audioWord)}
                  >
                    🔊
                  </button>
                </div>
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
    </div>
  );
};
