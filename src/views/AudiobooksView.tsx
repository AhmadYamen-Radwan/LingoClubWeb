import React, { useEffect, useMemo, useState } from 'react';
import { ActivityType, AudiobookItem, AudiobookParagraph, FlashcardItem } from '../types';
import { useApp } from '../context/AppContext';
import { CURATED_AUDIOBOOKS } from '../data/audiobooks';
import { lookupGlossaryWord } from '../data/dictionary';
import { ttsSpeaker } from '../services/speechMedia';
import { CefrBadge } from '../components/CefrBadge';
import { TranslatableText } from '../components/TranslatableText';
import { CEFR_LEVELS } from '../utils/constants';
import { buildChapterComprehensionQuestions } from '../utils/studyChallenges';
import { computeChallengeXp } from '../utils/activityRewards';
import { getStudioCopy } from '../utils/studioStrings';
import { clampFirestoreCefrLevel } from '../utils/weeklyIpa';

const AUDIOBOOK_LEVEL_FILTERS: readonly string[] = [...CEFR_LEVELS, 'C1', 'C2'];

export const AudiobooksView: React.FC = () => {
  const {
    profile,
    awardActivity,
    markAudiobookChapterDone,
    saveCustomDeck,
    sfx,
    toast,
    triggerConfetti,
    navigate,
    language,
    isArabic,
    uiStrings,
  } = useApp();

  const copy = useMemo(() => getStudioCopy(language).audiobooks, [language]);

  const [cefrFilter, setCefrFilter] = useState<string>('ALL');
  const [bookId, setBookId] = useState(CURATED_AUDIOBOOKS[0]?.id || '');
  const [chapIdx, setChapIdx] = useState(0);
  const [rate, setRate] = useState(1.0);
  const [showArabic, setShowArabic] = useState(true);
  const [activeParaIdx, setActiveParaIdx] = useState<number | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);

  // Interactive chapter comprehension challenge state
  const [challengeOpen, setChallengeOpen] = useState(false);
  const [qIdx, setQIdx] = useState(0);
  const [selectedOpt, setSelectedOpt] = useState<number | null>(null);
  const [challengeScore, setChallengeScore] = useState(0);
  const [challengeDone, setChallengeDone] = useState(false);
  const [completedChallenges, setCompletedChallenges] = useState<string[]>([]);

  const completedChapterIds = useMemo(
    () => profile.completedAudiobookChapters || [],
    [profile.completedAudiobookChapters]
  );

  const filteredBooks = useMemo(() => {
    if (cefrFilter === 'ALL') return CURATED_AUDIOBOOKS;
    return CURATED_AUDIOBOOKS.filter((b) => b.cefrLevel === cefrFilter);
  }, [cefrFilter]);

  const totalChaptersCount = useMemo(
    () => CURATED_AUDIOBOOKS.reduce((sum, b) => sum + b.chapters.length, 0),
    []
  );

  const book: AudiobookItem =
    filteredBooks.find((b) => b.id === bookId) ||
    filteredBooks[0] ||
    CURATED_AUDIOBOOKS[0];

  const safeChapIdx = Math.min(chapIdx, Math.max(0, (book?.chapters.length || 1) - 1));
  const chapter = book?.chapters[safeChapIdx];
  const chapKey = chapter?.id || `${book.id}_ch_${safeChapIdx}`;

  useEffect(() => {
    return () => {
      ttsSpeaker.stop();
    };
  }, []);

  const paragraphs: AudiobookParagraph[] = useMemo(
    () =>
      (chapter?.paragraphs || []).map((p, idx) =>
        typeof p === 'string' ? { id: `p_${idx}`, english: p, arabic: '' } : p
      ),
    [chapter?.paragraphs]
  );

  const challengeQuestions = useMemo(() => {
    if (!chapter) return [];
    const allChapters = CURATED_AUDIOBOOKS.flatMap((b) => b.chapters);
    return buildChapterComprehensionQuestions(chapter, allChapters, `${chapKey}_${language}`);
  }, [chapKey, chapter, language]);

  const resetChallenge = () => {
    setQIdx(0);
    setSelectedOpt(null);
    setChallengeScore(0);
    setChallengeDone(false);
  };

  const selectBook = (nextId: string) => {
    ttsSpeaker.stop();
    setIsPlaying(false);
    setActiveParaIdx(null);
    setBookId(nextId);
    setChapIdx(0);
    setChallengeOpen(false);
    resetChallenge();
    sfx.playClick();
  };

  const selectChapter = (nextIdx: number) => {
    ttsSpeaker.stop();
    setIsPlaying(false);
    setActiveParaIdx(null);
    setChapIdx(nextIdx);
    setChallengeOpen(false);
    resetChallenge();
    sfx.playClick();
  };

  const handleTogglePlay = (customRate?: number) => {
    const playRate = customRate ?? rate;
    if (isPlaying && customRate === undefined) {
      ttsSpeaker.stop();
      setIsPlaying(false);
      setActiveParaIdx(null);
      return;
    }
    if (paragraphs.length === 0) return;
    if (customRate !== undefined) setRate(customRate);
    sfx.playClick();
    setIsPlaying(true);
    ttsSpeaker.speakParagraphs(
      paragraphs.map((p) => p.english),
      {
        startIndex: activeParaIdx ?? 0,
        rate: playRate,
        lang: 'en-US',
        onParagraphStart: (idx) => setActiveParaIdx(idx),
        onComplete: () => {
          setIsPlaying(false);
          setActiveParaIdx(null);
        },
      }
    );
  };

  const handleSaveChapterVocab = async () => {
    const vocabWords = Array.from(
      new Set(paragraphs.flatMap((p) => p.keyVocabulary || []).map((w) => w.trim()).filter(Boolean))
    );
    if (vocabWords.length === 0) {
      toast(copy.noVocabToast, 'info');
      return;
    }
    const cards: FlashcardItem[] = vocabWords.map((word) => {
      const match = lookupGlossaryWord(word);
      const examplePara = paragraphs.find((p) =>
        p.english.toLowerCase().includes(word.toLowerCase())
      );
      return {
        term: word,
        translation: match?.arabic || (isArabic ? `مفردة من: ${chapter?.title}` : `From: ${chapter?.title}`),
        exampleSentence: examplePara?.english || '',
      };
    });
    await saveCustomDeck({
      title: `${book.title} · Ch ${safeChapIdx + 1}`,
      subtitle: `${cards.length} ${isArabic ? 'كلمات من القصة' : 'story words'}`,
      cefrLevel: clampFirestoreCefrLevel(book.cefrLevel),
      cards,
    });
    sfx.playSuccess();
    toast(copy.vocabSavedToast(cards.length), 'info');
  };

  const handleAnswerChallenge = (idx: number) => {
    if (selectedOpt !== null) return;
    const curQ = challengeQuestions[qIdx];
    if (!curQ) return;
    setSelectedOpt(idx);
    if (idx === curQ.correctIndex) {
      setChallengeScore((s) => s + 1);
      sfx.playSuccess();
    } else {
      sfx.playIncorrect();
    }
  };

  const handleNextChallengeStep = () => {
    if (qIdx + 1 < challengeQuestions.length) {
      setQIdx((i) => i + 1);
      setSelectedOpt(null);
      sfx.playClick();
      return;
    }
    setChallengeDone(true);
    const total = challengeQuestions.length;
    if (!completedChallenges.includes(chapKey)) {
      setCompletedChallenges((prev) => [...prev, chapKey]);
      if (challengeScore >= Math.ceil(total / 2)) {
        triggerConfetti('QUIZ_WIN');
        sfx.playFanfare();
      }
      const accuracyPct = Math.round((challengeScore / Math.max(1, total)) * 100);
      void awardActivity({
        activityType: ActivityType.AUDIOBOOK,
        title: `${book.title} · ${copy.challengeTitle}`,
        cefrLevel: clampFirestoreCefrLevel(book.cefrLevel),
        score: accuracyPct,
        xpDelta: computeChallengeXp(challengeScore, total, 40),
        accuracyPct,
      });
    }
    toast(copy.challengePassedToast(challengeScore, total), 'info');
  };

  const handleFinishChapter = async () => {
    if (completedChapterIds.includes(chapKey)) {
      sfx.playClick();
      toast(copy.alreadyCompletedToast, 'info');
      return;
    }
    sfx.playFanfare();
    triggerConfetti();
    await markAudiobookChapterDone(chapKey);
    await awardActivity({
      activityType: ActivityType.AUDIOBOOK,
      title: `${book.title} · ${chapter?.title || 'Chapter'}`,
      cefrLevel: clampFirestoreCefrLevel(book.cefrLevel),
      score: 120,
      xpDelta: 55,
      audiobooksFinishedDelta: 1,
      wordsPracticed: paragraphs.length * 12,
    });
    toast(copy.finishedToast, 'info');
  };

  const currentQuestion = challengeQuestions[qIdx];

  return (
    <div className="stack-lg" dir={isArabic ? 'rtl' : 'ltr'} data-testid="audiobooks-view">
      <div className="row-between row-wrap">
        <div className="stack-xs" style={{ gap: 2 }}>
          <h1 className={`display-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
            {uiStrings.views.audiobooksTitle}
          </h1>
          <span className={`small muted ${isArabic ? 'arabic-text' : ''}`}>
            {uiStrings.views.audiobooksSubtitle(CURATED_AUDIOBOOKS.length, totalChaptersCount)}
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

      {/* Filter & Story Picker */}
      <section className="card stack-sm" aria-label={copy.storyLibraryAria}>
        <div className="row-between row-wrap">
          <div className="row-wrap">
            {(['ALL', ...AUDIOBOOK_LEVEL_FILTERS] as string[]).map((lvl) => (
              <button
                key={lvl}
                type="button"
                aria-pressed={cefrFilter === lvl}
                data-testid={`audiobook-filter-${lvl}`}
                className={`chip ${cefrFilter === lvl ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
                onClick={() => {
                  sfx.playClick();
                  setCefrFilter(lvl);
                  const nextList =
                    lvl === 'ALL'
                      ? CURATED_AUDIOBOOKS
                      : CURATED_AUDIOBOOKS.filter((b) => b.cefrLevel === lvl);
                  if (nextList.length > 0 && !nextList.some((b) => b.id === bookId)) {
                    selectBook(nextList[0].id);
                  }
                }}
              >
                {lvl === 'ALL' ? uiStrings.views.allWithCount(CURATED_AUDIOBOOKS.length) : lvl}
              </button>
            ))}
          </div>

          <div className="select-row" style={{ width: 'auto', minWidth: 230 }}>
            <label htmlFor="audiobook-story-select" className="sr-only">
              {copy.chooseStoryLabel}
            </label>
            <select
              id="audiobook-story-select"
              className="field field-compact"
              style={{ minWidth: 220 }}
              value={book.id}
              onChange={(e) => selectBook(e.target.value)}
            >
              {filteredBooks.map((b) => (
                <option key={b.id} value={b.id}>
                  [{b.cefrLevel}] {b.title} ({b.chapters.length})
                </option>
              ))}
            </select>
          </div>
        </div>

        {filteredBooks.length === 0 ? (
          <div className="card stack-xs stage-enter" style={{ textAlign: 'center', alignItems: 'center', padding: '20px 14px' }}>
            <strong className={`small ${isArabic ? 'arabic-text' : ''}`}>
              {isArabic ? `لا قصص بمستوى ${cefrFilter} حالياً.` : `No ${cefrFilter} stories yet.`}
            </strong>
            <button
              type="button"
              className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
              onClick={() => {
                sfx.playClick();
                setCefrFilter('ALL');
              }}
            >
              {isArabic ? 'عرض كل المستويات' : 'Show All Levels'}
            </button>
          </div>
        ) : (
        <div className="grid-2">
          {filteredBooks.map((b) => {
            const doneCount = b.chapters.filter((ch, i) =>
              completedChapterIds.includes(ch.id || `${b.id}_ch_${i}`)
            ).length;
            const active = book.id === b.id;
            return (
              <button
                key={b.id}
                type="button"
                className={`card tactile-card stack-xs ${active ? 'card-soft-primary' : ''}`}
                style={{
                  textAlign: 'start',
                  padding: '11px 14px',
                  minHeight: 'auto',
                  justifyContent: 'flex-start',
                  gap: 4,
                  borderColor: active ? 'var(--primary)' : 'var(--outline-soft)',
                }}
                onClick={() => selectBook(b.id)}
              >
                <div className="row-between" style={{ width: '100%', gap: 8 }}>
                  <div className="stack-xs" style={{ gap: 2, minWidth: 0 }}>
                    <strong className="small ltr-text" dir="ltr">{b.title}</strong>
                    {isArabic && b.arabicTitle ? (
                      <span className="xs muted arabic-text" dir="rtl" style={{ fontWeight: 700 }}>
                        {b.arabicTitle}
                      </span>
                    ) : null}
                  </div>
                  <CefrBadge level={b.cefrLevel} />
                </div>
                <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
                  <bdi dir="ltr">{b.genre}</bdi> · {copy.chaptersLabel(b.chapters.length)}
                  {doneCount > 0 ? ` · ${copy.completedRatio(doneCount, b.chapters.length)}` : ''}
                </span>
              </button>
            );
          })}
        </div>
        )}
      </section>

      {/* Player Card */}
      <section className="card card-soft-primary stack-sm">
        <div className="row-between row-wrap">
          <div className="stack-xs" style={{ gap: 2, minWidth: 0 }}>
            <h2 className="card-title ltr-text" dir="ltr" style={{ margin: 0 }}>
              {book.title}
            </h2>
            {isArabic && book.arabicTitle ? (
              <span className="small arabic-text" dir="rtl" style={{ fontWeight: 700 }}>
                {book.arabicTitle}
              </span>
            ) : null}
            <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
              <bdi dir="ltr">{book.subtitle || book.genre}</bdi> · {copy.narratedBy(book.narrator || 'Lingo Studio')}
            </span>
          </div>
          <div className="row">
            <CefrBadge level={book.cefrLevel} />
            <div className={`eq-bars ${isPlaying ? 'active' : ''}`} aria-hidden="true">
              <div className="eq-bar" />
              <div className="eq-bar" />
              <div className="eq-bar" />
              <div className="eq-bar" />
            </div>
          </div>
        </div>

        {/* Chapters */}
        <div className="row-wrap">
          {book.chapters.map((ch, idx) => {
            const key = ch.id || `${book.id}_ch_${idx}`;
            const done = completedChapterIds.includes(key);
            return (
              <button
                key={ch.id || idx}
                type="button"
                aria-pressed={idx === safeChapIdx}
                className={`chip ${idx === safeChapIdx ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
                onClick={() => selectChapter(idx)}
              >
                {done ? '✓ ' : ''}
                {copy.chapterShort(idx + 1, ch.title)}
              </button>
            );
          })}
        </div>

        {/* Playback Controls */}
        <div className="row-between row-wrap">
          <div className="row-wrap">
            <button
              type="button"
              className={`btn btn-primary ${isArabic ? 'arabic-text' : ''}`}
              onClick={() => handleTogglePlay()}
            >
              {isPlaying ? `⏹ ${copy.stopReading}` : `▶ ${copy.listenChapter}`}
            </button>
            <button
              type="button"
              className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
              onClick={() => handleTogglePlay(0.72)}
            >
              {copy.shadowSlowBtn}
            </button>
            <button
              type="button"
              aria-pressed={showArabic}
              className={`chip ${showArabic ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
              onClick={() => setShowArabic((v) => !v)}
            >
              {showArabic ? copy.arabicOn : copy.arabicOff}
            </button>
          </div>
          <div className="row" dir="ltr">
            {[0.72, 1.0, 1.2].map((spd) => (
              <button
                key={spd}
                type="button"
                aria-pressed={rate === spd}
                className={`chip ${rate === spd ? 'selected' : ''}`}
                onClick={() => setRate(spd)}
              >
                {spd}x
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Chapter Paragraphs */}
      {chapter ? (
        <div key={`ab-ch-${book.id}-${safeChapIdx}`} className="stack-sm stage-enter">
          <div className="row-between row-wrap">
            <span className={`small ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 800 }}>
              {copy.chapterProgress(safeChapIdx + 1, book.chapters.length, chapter.title)}
            </span>
            <div className="row-wrap">
              <span className={`xs muted tabular-nums ${isArabic ? 'arabic-text' : ''}`}>
                {copy.readMeta(chapter.durationMin || 3, paragraphs.length)}
              </span>
              <button
                type="button"
                className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
                onClick={() => void handleSaveChapterVocab()}
              >
                {copy.saveVocabBtn}
              </button>
            </div>
          </div>

          {paragraphs.map((para, idx) => (
            <div
              key={para.id || idx}
              className={`card stack-xs ${activeParaIdx === idx ? 'card-soft-mint' : ''}`}
            >
              <div className="row-between row-wrap">
                <span className={`xs muted ${isArabic ? 'arabic-text' : 'mono'}`}>
                  {copy.paragraphLabel(idx + 1)}
                  {para.keyVocabulary && para.keyVocabulary.length > 0 ? (
                    <>
                      {' · '}
                      {copy.keyWordsLabel}:{' '}
                      <bdi dir="ltr" className="mono">{para.keyVocabulary.join(', ')}</bdi>
                    </>
                  ) : null}
                </span>
                <div className="row" style={{ gap: 5 }}>
                  <button
                    type="button"
                    className="btn-icon"
                    style={{ width: 32, height: 32, minWidth: 32, minHeight: 32, padding: 0, fontSize: '0.86rem', flexShrink: 0 }}
                    aria-label={isArabic ? `قراءة بطيئة للفقرة ${idx + 1}` : `Read paragraph ${idx + 1} slowly (0.72x)`}
                    title={isArabic ? 'قراءة أمريكية بطيئة (0.72x)' : 'Slow US (0.72x)'}
                    onClick={() => {
                      setActiveParaIdx(idx);
                      ttsSpeaker.speak(para.english, {
                        lang: 'en-US',
                        rate: 0.72,
                        onEnd: () => setActiveParaIdx(null),
                      });
                    }}
                  >
                    🐢
                  </button>
                  <button
                    type="button"
                    className="btn-icon"
                    style={{ width: 32, height: 32, minWidth: 32, minHeight: 32, padding: 0, flexShrink: 0 }}
                    aria-label={isArabic ? `قراءة الفقرة ${idx + 1}` : `Read paragraph ${idx + 1}`}
                    title={isArabic ? 'قراءة أمريكية' : 'US pronunciation'}
                    onClick={() => {
                      setActiveParaIdx(idx);
                      ttsSpeaker.speak(para.english, {
                        lang: 'en-US',
                        rate,
                        onEnd: () => setActiveParaIdx(null),
                      });
                    }}
                  >
                    🔊
                  </button>
                </div>
              </div>
              <div dir="ltr" className="ltr-text" style={{ textAlign: 'left' }}>
                <TranslatableText text={para.english} />
              </div>
              {showArabic && para.arabic ? (
                <p
                  className="small muted arabic-text"
                  dir="rtl"
                  style={{
                    margin: '4px 0 0',
                    paddingTop: 8,
                    borderTop: '1px solid var(--outline-soft)',
                  }}
                >
                  {para.arabic}
                </p>
              ) : null}
            </div>
          ))}

          {/* Interactive Comprehension Challenge */}
          {challengeQuestions.length > 0 ? (
            <section className="card card-soft-primary stack-sm" data-testid="audiobook-challenge-panel">
              <div className="row-between row-wrap">
                <div className="stack-xs" style={{ gap: 2 }}>
                  <h3 className={`card-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
                    {copy.challengeTitle}
                  </h3>
                  <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
                    {copy.challengeSubtitle}
                  </span>
                </div>
                <button
                  type="button"
                  data-testid="toggle-chapter-challenge"
                  className={`btn btn-sm ${challengeOpen ? 'btn-outline' : 'btn-secondary'} ${isArabic ? 'arabic-text' : ''}`}
                  onClick={() => {
                    sfx.playClick();
                    if (!challengeOpen) resetChallenge();
                    setChallengeOpen((v) => !v);
                  }}
                >
                  {challengeOpen ? copy.hideChallengeBtn : copy.startChallengeBtn}
                </button>
              </div>

              {challengeOpen ? (
                challengeDone ? (
                  <div className="card card-soft-mint stack-xs stage-enter" style={{ alignItems: 'center', textAlign: 'center' }}>
                    <strong className={`small ${isArabic ? 'arabic-text' : ''}`}>
                      {copy.challengeScore(challengeScore, challengeQuestions.length)}
                    </strong>
                    <button
                      type="button"
                      className={`btn btn-primary btn-sm ${isArabic ? 'arabic-text' : ''}`}
                      onClick={resetChallenge}
                    >
                      {copy.challengeRetryBtn}
                    </button>
                  </div>
                ) : currentQuestion ? (
                  <div key={`ch-q-${qIdx}`} className="stack-sm stage-enter">
                    <div className="row-between">
                      <span className="xs muted mono tabular-nums" dir="ltr">
                        {qIdx + 1} / {challengeQuestions.length}
                      </span>
                      <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
                        {copy.challengeScore(challengeScore, challengeQuestions.length)}
                      </span>
                    </div>
                    <p className="small ltr-text" dir="ltr" style={{ margin: 0, fontWeight: 700, whiteSpace: 'pre-line' }}>
                      {currentQuestion.prompt}
                    </p>
                    {showArabic && currentQuestion.promptArabic ? (
                      <p className="xs muted arabic-text" dir="rtl" style={{ margin: 0 }}>
                        {currentQuestion.promptArabic}
                      </p>
                    ) : null}
                    <div className="grid-2" style={{ gap: 8 }}>
                      {currentQuestion.options.map((opt, idx) => {
                        const isPicked = selectedOpt === idx;
                        const isCorrect = idx === currentQuestion.correctIndex;
                        const reveal = selectedOpt !== null;
                        return (
                          <button
                            key={idx}
                            type="button"
                            dir={currentQuestion.kind === 'MEANING' ? 'rtl' : 'ltr'}
                            onClick={() => handleAnswerChallenge(idx)}
                            className={`card small ${
                              reveal && isCorrect
                                ? 'card-soft-mint'
                                : reveal && isPicked && !isCorrect
                                  ? 'card-soft-coral'
                                  : ''
                            } ${currentQuestion.kind === 'MEANING' ? 'arabic-text' : 'ltr-text'}`}
                            style={{
                              minHeight: 52,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'flex-start',
                              textAlign: 'start',
                              padding: '12px 14px',
                              lineHeight: 1.4,
                              fontWeight: 700,
                              cursor: selectedOpt === null ? 'pointer' : 'default',
                              borderColor:
                                reveal && isCorrect
                                  ? 'var(--tertiary)'
                                  : reveal && isPicked
                                    ? 'var(--secondary)'
                                    : 'var(--outline)',
                            }}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                    {selectedOpt !== null ? (
                      <div className="row-between row-wrap">
                        <span
                          className={`small ${isArabic ? 'arabic-text' : ''}`}
                          style={{
                            fontWeight: 700,
                            color: selectedOpt === currentQuestion.correctIndex ? 'var(--tertiary)' : 'var(--secondary)',
                          }}
                        >
                          {selectedOpt === currentQuestion.correctIndex ? copy.correctTag : copy.wrongTag}
                        </span>
                        <button
                          type="button"
                          className={`btn btn-primary btn-sm ${isArabic ? 'arabic-text' : ''}`}
                          onClick={handleNextChallengeStep}
                        >
                          {qIdx + 1 < challengeQuestions.length ? copy.nextQuestionBtn : copy.finishChallengeBtn}
                        </button>
                      </div>
                    ) : null}
                  </div>
                ) : null
              ) : null}
            </section>
          ) : null}

          {chapter.reflectionPrompt ? (
            <div className="card card-soft-amber stack-xs">
              <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 800 }}>
                {copy.discussionTitle}
              </span>
              <p className="small ltr-text" dir="ltr" style={{ margin: 0 }}>
                {chapter.reflectionPrompt}
              </p>
            </div>
          ) : null}

          <div className="row-between row-wrap">
            <div className="row-wrap">
              <button
                type="button"
                className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
                disabled={safeChapIdx === 0}
                onClick={() => selectChapter(Math.max(0, safeChapIdx - 1))}
              >
                {isArabic ? '→ ' : '← '}
                {copy.prevChapterBtn}
              </button>
              <button
                type="button"
                className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
                disabled={safeChapIdx >= book.chapters.length - 1}
                onClick={() => selectChapter(Math.min(book.chapters.length - 1, safeChapIdx + 1))}
              >
                {copy.nextChapterBtn}
                {isArabic ? ' ←' : ' →'}
              </button>
            </div>
            {(() => {
              const alreadyDone = completedChapterIds.includes(chapKey);
              return (
                <button
                  type="button"
                  className={`btn ${alreadyDone ? 'btn-mint' : 'btn-primary'} ${isArabic ? 'arabic-text' : ''}`}
                  onClick={() => void handleFinishChapter()}
                >
                  {alreadyDone ? `✓ ${copy.completedBtn}` : `✓ ${copy.completeBtn}`}
                </button>
              );
            })()}
          </div>
        </div>
      ) : null}
    </div>
  );
};
