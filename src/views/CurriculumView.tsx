import React, { useMemo, useState } from 'react';
import { QuizPack, WeeklyWord } from '../types';
import { useApp } from '../context/AppContext';
import { WEEKLY_CURRICULUM } from '../data/weeklyCurriculum';
import { VOCAB_DOMAIN_LABELS } from '../utils/constants';
import { ttsSpeaker } from '../services/speechMedia';
import { CefrBadge } from '../components/CefrBadge';
import { TranslatableText } from '../components/TranslatableText';

type LessonViewMode = 'LESSON' | 'DRILL';

export const CurriculumView: React.FC = () => {
  const {
    weeklyProgress,
    toggleWeeklyWordMastered,
    completeWeeklySession,
    recordWeeklyGamePlayed,
    saveCustomQuiz,
    awardActivity,
    sfx,
    toast,
    navigate,
    isArabic,
    uiStrings,
  } = useApp();

  const [weekIdx, setWeekIdx] = useState(0);
  const [sessionNum, setSessionNum] = useState(1);
  const [domainFilter, setDomainFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [lessonMode, setLessonMode] = useState<LessonViewMode>('LESSON');
  const [drillIdx, setDrillIdx] = useState(0);
  const [drillRevealed, setDrillRevealed] = useState(false);
  const [readingStory, setReadingStory] = useState(false);
  const [quickQuizIdx, setQuickQuizIdx] = useState<number | null>(null);
  const [quickScore, setQuickScore] = useState(0);
  const [quickMissed, setQuickMissed] = useState<Array<{ word: string; answer: string }>>([]);
  const [quickSummaryOpen, setQuickSummaryOpen] = useState(false);
  const [savingQuiz, setSavingQuiz] = useState(false);

  const week = WEEKLY_CURRICULUM[weekIdx] || WEEKLY_CURRICULUM[0];
  const progress = weeklyProgress[String(week.weekNumber)] || {
    weekNumber: week.weekNumber,
    masteredWordIds: [],
    completedSessions: [],
    gamesPlayed: 0,
  };
  const masteredSet = useMemo(() => new Set(progress.masteredWordIds), [progress.masteredWordIds]);

  const activeSessionInfo =
    week.sessions.find((s) => s.sessionNumber === sessionNum) || week.sessions[0];

  const sessionWords = useMemo(
    () => week.words.filter((w) => w.sessionNumber === sessionNum),
    [sessionNum, week.words]
  );

  const domainsInSession = useMemo(() => {
    const set = new Set(sessionWords.map((w) => String(w.domain || 'EVERYDAY')));
    return ['ALL', ...Array.from(set)];
  }, [sessionWords]);

  const filteredWords = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sessionWords.filter((w) => {
      const domOk = domainFilter === 'ALL' || String(w.domain) === domainFilter;
      if (!domOk) return false;
      if (!q) return true;
      const wordText = String(w.word || w.english || '').toLowerCase();
      return (
        wordText.includes(q) ||
        w.arabic.includes(search.trim()) ||
        String(w.meaning || '').toLowerCase().includes(q)
      );
    });
  }, [domainFilter, search, sessionWords]);

  const weekMasteredCount = progress.masteredWordIds.length;
  const weekPct = Math.min(100, Math.round((weekMasteredCount / Math.max(1, week.words.length)) * 100));
  const sessionMasteredCount = useMemo(
    () => sessionWords.filter((w) => masteredSet.has(w.id)).length,
    [masteredSet, sessionWords]
  );
  const sessionPct = Math.min(
    100,
    Math.round((sessionMasteredCount / Math.max(1, sessionWords.length)) * 100)
  );

  const safeDrillIdx =
    filteredWords.length > 0 ? Math.min(drillIdx, filteredWords.length - 1) : 0;
  const activeDrillWord = filteredWords[safeDrillIdx];

  // Quick 5-word practice quiz derived from current session
  const practiceQuestions = useMemo(() => {
    const sample = sessionWords.slice(0, 8);
    return sample.slice(0, 5).map((w, idx) => {
      const label = String(w.word || w.english || '');
      const others = week.words
        .filter((x) => x.id !== w.id)
        .slice(idx * 2, idx * 2 + 3)
        .map((x) => x.arabic);
      const opts = [w.arabic, ...others].sort((a, b) => a.localeCompare(b));
      return { word: label, answer: w.arabic, opts };
    });
  }, [sessionWords, week.words]);

  const handleReadStory = () => {
    if (!activeSessionInfo) return;
    if (readingStory) {
      ttsSpeaker.stop();
      setReadingStory(false);
      return;
    }
    const text = [
      activeSessionInfo.storyTitle || activeSessionInfo.title,
      activeSessionInfo.storyOpening || '',
      ...(activeSessionInfo.storyParagraphs || []),
    ]
      .filter(Boolean)
      .join('. ');
    if (!text) return;
    setReadingStory(true);
    ttsSpeaker.speak(text, {
      lang: 'en-US',
      onEnd: () => setReadingStory(false),
    });
  };

  const handleExportSessionToQuiz = async () => {
    if (sessionWords.length < 2 || savingQuiz) return;
    setSavingQuiz(true);
    sfx.playClick();
    try {
      const questions = sessionWords.slice(0, 10).map((w, idx) => {
        const term = String(w.word || w.english || '');
        const distractors = week.words
          .filter((other) => other.id !== w.id && other.arabic !== w.arabic)
          .slice(idx, idx + 3)
          .map((other) => other.arabic);
        const options = [w.arabic, ...distractors].slice(0, 4);
        const rotated = options.map((_, i) => options[(i + idx) % options.length]);
        const correctIndex = Math.max(0, rotated.indexOf(w.arabic));
        return {
          type: 'MULTIPLE_CHOICE' as const,
          prompt: `What does "${term}" mean in Arabic?`,
          options: rotated,
          correctIndex,
          timeLimitSec: 20,
          tip: w.storyLine || w.exampleSentence || w.meaning || '',
        };
      });

      const pack: Omit<QuizPack, 'id'> = {
        title: `Week ${week.weekNumber} · S${sessionNum}: ${activeSessionInfo?.title || 'Vocab Check'}`,
        topic: `English Lesson · Week ${week.weekNumber}`,
        description: `Auto-generated teaching quiz from ${sessionWords.length} vocabulary items.`,
        cefrLevel: week.cefrLevel || 'B1',
        language: 'EN',
        questions,
      };
      await saveCustomQuiz(pack);
      try {
        window.sessionStorage?.setItem('lingoclub_open_quiz_studio', 'custom');
      } catch {
        // Ignore sessionStorage error
      }
      toast('Saved lesson quiz! Launch or edit it in Quiz Arena.', 'info');
      navigate('quiz');
    } catch {
      toast('Could not create lesson quiz right now.', 'error');
    } finally {
      setSavingQuiz(false);
    }
  };

  return (
    <div className="stack-lg" data-testid="curriculum-view">
      {/* Header */}
      <div className="row-between row-wrap">
        <div className="stack-xs" style={{ gap: 2 }}>
          <h1 className={`display-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
            {uiStrings.views.curriculumTitle}
          </h1>
          <span className={`small muted ${isArabic ? 'arabic-text' : ''}`}>
            {uiStrings.views.curriculumSubtitle}
          </span>
        </div>
        <div className="row-wrap" style={{ gap: 8 }}>
          <button
            type="button"
            className="btn btn-soft btn-sm"
            onClick={() => navigate('cards')}
          >
            🃏 Flashcards
          </button>
          <button
            type="button"
            className="btn btn-soft btn-sm"
            onClick={() => navigate('dictionary')}
          >
            📖 Dictionary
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

      {/* Teaching Progress Summary Strip */}
      <div className="stat-grid curriculum-stats-strip">
        <div className="stat-box card-soft-primary">
          <span className="xs muted" style={{ fontWeight: 700, textTransform: 'uppercase' }}>
            Week {week.weekNumber} Mastery
          </span>
          <span className="stat-num tabular-nums">{weekPct}%</span>
          <span className="xs muted tabular-nums">
            {weekMasteredCount}/{week.words.length} words mastered
          </span>
        </div>
        <div className="stat-box card-soft-mint">
          <span className="xs muted" style={{ fontWeight: 700, textTransform: 'uppercase' }}>
            Session {sessionNum} Progress
          </span>
          <span className="stat-num tabular-nums">{sessionPct}%</span>
          <span className="xs muted tabular-nums">
            {sessionMasteredCount}/{sessionWords.length} ready
          </span>
        </div>
        <div className="stat-box card-soft-amber">
          <span className="xs muted" style={{ fontWeight: 700, textTransform: 'uppercase' }}>
            Completed Sessions
          </span>
          <span className="stat-num tabular-nums">
            {progress.completedSessions.length}/{week.sessions.length}
          </span>
          <span className="xs muted">
            Level {week.cefrLevel || 'B1'} track
          </span>
        </div>
      </div>

      {/* Week selector + Progress bar */}
      <section className="card stack-sm">
        <div className="row-between row-wrap">
          <div className="row-wrap">
            {WEEKLY_CURRICULUM.map((wk, idx) => (
              <button
                key={wk.weekNumber}
                type="button"
                className={`chip ${idx === weekIdx ? 'selected' : ''}`}
                onClick={() => {
                  sfx.playClick();
                  ttsSpeaker.stop();
                  setReadingStory(false);
                  setWeekIdx(idx);
                  setSessionNum(1);
                  setDomainFilter('ALL');
                  setDrillIdx(0);
                  setDrillRevealed(false);
                  setQuickQuizIdx(null);
                  setQuickSummaryOpen(false);
                }}
              >
                Week {wk.weekNumber}: {wk.title}
              </button>
            ))}
          </div>
          <span className="badge-pill card-soft-mint mono">
            {weekMasteredCount}/{week.words.length} Mastered ({weekPct}%)
          </span>
        </div>
        <div className="progress-track">
          <div className="progress-fill" style={{ width: `${weekPct}%` }} />
        </div>
      </section>

      {/* Session Tabs */}
      <div className="scroll-x" role="tablist" aria-label="Lesson sessions">
        {week.sessions.map((sess) => {
          const done = progress.completedSessions.includes(sess.sessionNumber);
          return (
            <button
              key={sess.sessionNumber}
              type="button"
              role="tab"
              aria-selected={sessionNum === sess.sessionNumber}
              className={`chip ${sessionNum === sess.sessionNumber ? 'selected' : ''}`}
              onClick={() => {
                sfx.playClick();
                ttsSpeaker.stop();
                setReadingStory(false);
                setSessionNum(sess.sessionNumber);
                setDomainFilter('ALL');
                setDrillIdx(0);
                setDrillRevealed(false);
                setQuickQuizIdx(null);
                setQuickSummaryOpen(false);
              }}
            >
              {done ? '✅ ' : ''}Session {sess.sessionNumber}: {sess.title}
            </button>
          );
        })}
      </div>

      {/* Session Story & Teacher Actions Card */}
      {activeSessionInfo ? (
        <section className="card card-soft-primary stack-sm">
          <div className="row-between row-wrap">
            <div>
              <span className="xs muted">{activeSessionInfo.dayLabel || `Session ${sessionNum}`}</span>
              <h2 className="card-title" style={{ margin: 0 }}>
                {activeSessionInfo.storyTitle || activeSessionInfo.title}
              </h2>
            </div>
            <div className="row-wrap" style={{ gap: 8 }}>
              <button
                type="button"
                className={`btn btn-sm ${readingStory ? 'btn-amber' : 'btn-outline'}`}
                data-testid="curriculum-read-story-btn"
                onClick={handleReadStory}
              >
                {readingStory ? '⏹ Stop Audio' : '🔊 Read Story'}
              </button>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                data-testid="curriculum-quick-check-btn"
                onClick={() => {
                  sfx.playClick();
                  setQuickQuizIdx(0);
                  setQuickScore(0);
                  setQuickMissed([]);
                  setQuickSummaryOpen(false);
                }}
              >
                ⚡ Quick 5-Word Check
              </button>
              <button
                type="button"
                className="btn btn-mint btn-sm"
                data-testid="curriculum-export-quiz-btn"
                disabled={savingQuiz || sessionWords.length < 2}
                onClick={() => void handleExportSessionToQuiz()}
              >
                {savingQuiz ? 'Creating…' : '🎯 Turn into Live Quiz'}
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() =>
                  void completeWeeklySession(
                    week.weekNumber,
                    sessionNum,
                    sessionWords.map((w) => w.id)
                  )
                }
              >
                {progress.completedSessions.includes(sessionNum)
                  ? '✅ Session Completed'
                  : 'Complete Session (+80 XP)'}
              </button>
            </div>
          </div>

          {activeSessionInfo.storyOpening ? (
            <TranslatableText text={activeSessionInfo.storyOpening} />
          ) : null}
          {activeSessionInfo.storyParagraphs?.map((para, i) => (
            <TranslatableText key={i} text={para} />
          ))}
          {activeSessionInfo.teachingTip ? (
            <div className="card curriculum-tip-card" style={{ padding: 12 }}>
              <span className="xs muted" style={{ fontWeight: 800 }}>
                💡 TEACHING &amp; USAGE FOCUS ·{' '}
              </span>
              <span className="small">{activeSessionInfo.teachingTip}</span>
            </div>
          ) : null}
        </section>
      ) : null}

      {/* Inline Quick 5-Word Check */}
      {quickQuizIdx !== null && practiceQuestions[quickQuizIdx] ? (
        <section className="card card-soft-amber stack-sm" data-testid="curriculum-quick-check">
          <div className="row-between">
            <span className="badge-pill card-soft-primary">
              Quick Check {quickQuizIdx + 1}/{practiceQuestions.length}
            </span>
            <button type="button" className="chip" onClick={() => setQuickQuizIdx(null)}>
              Close
            </button>
          </div>
          <div className="display-title ltr-text" dir="ltr" style={{ fontSize: '1.35rem' }}>
            What does &ldquo;{practiceQuestions[quickQuizIdx].word}&rdquo; mean in Arabic?
          </div>
          <div className="grid-2" dir="rtl" key={`quick-grid-${quickQuizIdx}`}>
            {practiceQuestions[quickQuizIdx].opts.map((opt, idx) => (
              <button
                key={`quick-${quickQuizIdx}-${idx}`}
                type="button"
                dir="rtl"
                className="btn btn-outline arabic-text"
                onClick={(e) => {
                  e.currentTarget.blur();
                  const curQ = practiceQuestions[quickQuizIdx];
                  const isRight = opt === curQ.answer;
                  const nextScore = quickScore + (isRight ? 25 : 0);
                  const nextMissed = isRight
                    ? quickMissed
                    : [...quickMissed, { word: curQ.word, answer: curQ.answer }];
                  if (isRight) {
                    sfx.playSuccess();
                    setQuickScore(nextScore);
                  } else {
                    sfx.playError();
                    setQuickMissed(nextMissed);
                    toast(`Answer: ${curQ.answer}`, 'error');
                  }
                  if (quickQuizIdx + 1 >= practiceQuestions.length) {
                    setQuickQuizIdx(null);
                    setQuickSummaryOpen(true);
                    void recordWeeklyGamePlayed(week.weekNumber);
                    void awardActivity({
                      activityType: 'WEEKLY_SESSION',
                      title: `Week ${week.weekNumber} Quick Check`,
                      cefrLevel: week.cefrLevel || 'B1',
                      score: nextScore,
                      xpDelta: 35,
                      wordsPracticed: practiceQuestions.length,
                    });
                    sfx.playFanfare();
                  } else {
                    setQuickQuizIdx(quickQuizIdx + 1);
                  }
                }}
              >
                {opt}
              </button>
            ))}
          </div>
        </section>
      ) : null}

      {/* Quick Check Summary Card */}
      {quickSummaryOpen ? (
        <section className="card card-soft-mint stack-sm" data-testid="curriculum-quick-summary">
          <div className="row-between row-wrap">
            <div>
              <h3 className="card-title" style={{ margin: 0 }}>
                🎉 Quick Check Complete — {quickScore} pts!
              </h3>
              <span className="xs muted">
                {practiceQuestions.length - quickMissed.length}/{practiceQuestions.length} correct (+35 XP earned)
              </span>
            </div>
            <div className="row-wrap" style={{ gap: 8 }}>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => {
                  setQuickSummaryOpen(false);
                  setQuickQuizIdx(0);
                  setQuickScore(0);
                  setQuickMissed([]);
                }}
              >
                ↻ Practice Again
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setQuickSummaryOpen(false)}
              >
                Dismiss
              </button>
            </div>
          </div>
          {quickMissed.length > 0 ? (
            <div className="row-wrap" style={{ gap: 8 }}>
              {quickMissed.map((m, i) => (
                <span key={`${m.word}-${i}`} className="badge-pill" style={{ background: 'var(--surface)' }}>
                  <bdi dir="ltr">{m.word}</bdi> → <bdi dir="rtl" className="arabic-text">{m.answer}</bdi>
                </span>
              ))}
            </div>
          ) : null}
        </section>
      ) : null}

      {/* Mode Switcher + Domain Filter & Word Search */}
      <div className="card stack-sm" style={{ padding: 14 }}>
        <div className="row-between row-wrap" style={{ gap: 10 }}>
          <div className="row" style={{ gap: 6 }} role="tablist" aria-label="Teaching display mode">
            <button
              type="button"
              role="tab"
              aria-selected={lessonMode === 'LESSON'}
              data-testid="curriculum-mode-lesson"
              className={`chip ${lessonMode === 'LESSON' ? 'selected' : ''}`}
              onClick={() => setLessonMode('LESSON')}
            >
              📚 Lesson Grid
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={lessonMode === 'DRILL'}
              data-testid="curriculum-mode-drill"
              className={`chip ${lessonMode === 'DRILL' ? 'selected' : ''}`}
              onClick={() => {
                setLessonMode('DRILL');
                setDrillIdx(0);
                setDrillRevealed(false);
              }}
            >
              🎓 Classroom Drill
            </button>
          </div>
          <input
            type="search"
            dir="auto"
            className="field"
            style={{ flex: '1 1 200px', maxWidth: 280 }}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setDrillIdx(0);
              setDrillRevealed(false);
            }}
            placeholder="Filter session words..."
            aria-label="Filter session words"
          />
        </div>
        <div className="scroll-x">
          {domainsInSession.map((dom) => (
            <button
              key={dom}
              type="button"
              className={`chip ${domainFilter === dom ? 'selected' : ''}`}
              onClick={() => {
                setDomainFilter(dom);
                setDrillIdx(0);
                setDrillRevealed(false);
              }}
            >
              {dom === 'ALL' ? `All (${sessionWords.length})` : VOCAB_DOMAIN_LABELS[dom] || dom}
            </button>
          ))}
        </div>
      </div>

      {/* Classroom Drill Spotlight Card OR Lesson Words Grid */}
      {filteredWords.length === 0 ? (
        <div className="card">
          <p className="small muted" style={{ margin: 0 }}>
            No vocabulary words match your current filter. Try clearing the search box.
          </p>
        </div>
      ) : lessonMode === 'DRILL' && activeDrillWord ? (
        <section className="card curriculum-drill-card stack-md" data-testid="curriculum-drill-stage">
          {(() => {
            const term = String(activeDrillWord.word || activeDrillWord.english || '');
            const isMastered = masteredSet.has(activeDrillWord.id);
            return (
              <>
                <div className="row-between row-wrap">
                  <div className="row" style={{ gap: 8 }}>
                    <span className="badge-pill card-soft-primary mono">
                      Word {safeDrillIdx + 1} / {filteredWords.length}
                    </span>
                    <CefrBadge level={activeDrillWord.cefrLevel || 'B1'} />
                  </div>
                  <div className="row" style={{ gap: 8 }}>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => ttsSpeaker.speak(term)}
                    >
                      🔊 Pronounce
                    </button>
                    <button
                      type="button"
                      className={`btn btn-sm ${isMastered ? 'btn-mint' : 'btn-outline'}`}
                      onClick={() => void toggleWeeklyWordMastered(week.weekNumber, activeDrillWord.id)}
                    >
                      {isMastered ? '✓ Mastered' : 'Mark Mastered'}
                    </button>
                  </div>
                </div>

                <div className="curriculum-drill-word-box">
                  <div className="curriculum-drill-word ltr-text" dir="ltr">
                    {term}
                  </div>
                  {activeDrillWord.phonetic ? (
                    <div className="small muted mono">{activeDrillWord.phonetic}</div>
                  ) : null}
                </div>

                {drillRevealed ? (
                  <div className="card card-soft-mint stack-xs" style={{ textAlign: 'center' }}>
                    <div className="display-title arabic-text" dir="rtl" style={{ fontSize: '1.55rem' }}>
                      {activeDrillWord.arabic}
                    </div>
                    {activeDrillWord.storyLine || activeDrillWord.exampleSentence ? (
                      <p className="small muted ltr-text" dir="ltr" style={{ margin: 0 }}>
                        {activeDrillWord.storyLine || activeDrillWord.exampleSentence}
                      </p>
                    ) : null}
                    {activeDrillWord.meaning ? (
                      <p className="xs muted ltr-text" dir="ltr" style={{ margin: 0 }}>
                        {activeDrillWord.meaning}
                      </p>
                    ) : null}
                  </div>
                ) : (
                  <button
                    type="button"
                    className="btn btn-primary btn-full"
                    data-testid="curriculum-drill-reveal-btn"
                    onClick={() => {
                      sfx.playClick();
                      setDrillRevealed(true);
                    }}
                  >
                    👀 Reveal Arabic Meaning &amp; Example
                  </button>
                )}

                <div className="row-between">
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    disabled={safeDrillIdx <= 0}
                    onClick={() => {
                      setDrillIdx((i) => Math.max(0, i - 1));
                      setDrillRevealed(false);
                    }}
                  >
                    ← Previous
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={safeDrillIdx >= filteredWords.length - 1}
                    onClick={() => {
                      setDrillIdx((i) => Math.min(filteredWords.length - 1, i + 1));
                      setDrillRevealed(false);
                    }}
                  >
                    Next Word →
                  </button>
                </div>
              </>
            );
          })()}
        </section>
      ) : (
        <div className="grid-2">
          {filteredWords.map((w: WeeklyWord) => {
            const term = String(w.word || w.english || '');
            const mastered = masteredSet.has(w.id);
            return (
              <div
                key={w.id}
                className={`card bilingual-pair curriculum-word-card ${mastered ? 'card-soft-mint' : ''}`}
              >
                <div className="row-between row-wrap" dir="ltr" style={{ gap: 8 }}>
                  <div className="row ltr-text" style={{ gap: 6, minWidth: 0, flexWrap: 'wrap' }}>
                    <strong className="card-title" style={{ margin: 0 }}>
                      {term}
                    </strong>
                    {w.phonetic ? <span className="xs muted mono">{w.phonetic}</span> : null}
                  </div>
                  <CefrBadge level={w.cefrLevel || 'B1'} />
                </div>
                <div className="small arabic-text" style={{ fontWeight: 700 }} dir="rtl">
                  {w.arabic}
                </div>
                {w.storyLine || w.exampleSentence ? (
                  <div className="xs muted ltr-text" dir="ltr" style={{ flex: 1 }}>
                    {w.storyLine || w.exampleSentence}
                  </div>
                ) : null}
                <div className="row-between row-wrap" style={{ paddingTop: 6, marginTop: 'auto' }}>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    aria-label={`Pronounce ${term}`}
                    onClick={() => ttsSpeaker.speak(term)}
                  >
                    🔊 Listen
                  </button>
                  <button
                    type="button"
                    className={`chip ${mastered ? 'selected' : ''}`}
                    onClick={() => void toggleWeeklyWordMastered(week.weekNumber, w.id)}
                  >
                    {mastered ? '✓ Mastered' : 'Master'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
