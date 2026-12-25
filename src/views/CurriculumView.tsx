import React, { useEffect, useMemo, useState } from 'react';
import { QuizPack, WeeklyWord } from '../types';
import { useApp } from '../context/AppContext';
import { WEEKLY_CURRICULUM } from '../data/weeklyCurriculum';
import {
  getLoadedDictionarySync,
  loadFullDictionary,
  lookupGlossaryWord,
} from '../data/dictionary';
import { VOCAB_DOMAIN_LABELS, VOCAB_DOMAIN_LABELS_AR } from '../utils/constants';
import { computeQuickCheckReward } from '../utils/activityRewards';
import { resolveTextDirection } from '../utils/gameLogic';
import { ttsSpeaker } from '../services/speechMedia';
import { CefrBadge } from '../components/CefrBadge';
import { TranslatableText } from '../components/TranslatableText';
import { AmericanPronunciationControls } from '../components/AmericanPronunciationControls';
import { DictionaryPronunciationPractice } from '../components/DictionaryPronunciationPractice';
import { DailySrsSummaryCard } from '../components/DailySrsSummaryCard';
import { CurriculumWordCard } from '../components/curriculum/CurriculumWordCard';
import { isStreakMilestone } from '../utils/coreLearningStats';
import {
  buildDictionaryIpaMap,
  clampFirestoreCefrLevel,
  formatSessionDayLabel,
  formatSessionTabLabel,
  formatWeekTabLabel,
  resolveWeeklyWordIpa,
  stripDuplicateSessionPrefix,
} from '../utils/weeklyIpa';

type LessonViewMode = 'LESSON' | 'DRILL';

export const CurriculumView: React.FC = () => {
  const {
    weeklyProgress,
    toggleWeeklyWordMastered,
    completeWeeklySession,
    recordWeeklyGamePlayed,
    saveCustomQuiz,
    awardActivity,
    triggerConfetti,
    sfx,
    toast,
    navigate,
    isArabic,
    uiStrings,
  } = useApp();

  const tr = (en: string, ar: string) => (isArabic ? ar : en);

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
  const [quickStreak, setQuickStreak] = useState(0);
  const [quickBestStreak, setQuickBestStreak] = useState(0);
  const [quickXpEarned, setQuickXpEarned] = useState(0);
  const [quickMissed, setQuickMissed] = useState<Array<{ word: string; answer: string }>>([]);
  const [quickRetryList, setQuickRetryList] = useState<Array<{ word: string; answer: string; opts: string[] }> | null>(null);
  const [quickSummaryOpen, setQuickSummaryOpen] = useState(false);
  const [savingQuiz, setSavingQuiz] = useState(false);
  const [practicingWordId, setPracticingWordId] = useState<string | null>(null);
  const [dictVersion, setDictVersion] = useState(0);

  useEffect(() => {
    let active = true;
    void loadFullDictionary().then(() => {
      if (active) setDictVersion((v) => v + 1);
    });
    return () => {
      active = false;
    };
  }, []);

  const dictIpaMap = useMemo(() => {
    void dictVersion;
    return buildDictionaryIpaMap(getLoadedDictionarySync());
  }, [dictVersion]);

  const getWordIpa = (w: WeeklyWord): string => {
    const term = String(w.word || w.english || '');
    return resolveWeeklyWordIpa(term, w.phonetic, dictIpaMap, lookupGlossaryWord);
  };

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
  const sessionAlreadyCompleted = progress.completedSessions.includes(sessionNum);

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

  const activeQuickQuestions = quickRetryList ?? practiceQuestions;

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

      const cleanSessionTitle = stripDuplicateSessionPrefix(activeSessionInfo?.title || 'Vocab Check');
      const pack: Omit<QuizPack, 'id'> = {
        title: `Week ${week.weekNumber} · S${sessionNum}: ${cleanSessionTitle}`,
        topic: `English Lesson · Week ${week.weekNumber}`,
        description: `Auto-generated teaching quiz from ${sessionWords.length} vocabulary items.`,
        cefrLevel: clampFirestoreCefrLevel(week.cefrLevel || 'B1'),
        language: 'EN',
        questions,
      };
      await saveCustomQuiz(pack);
      try {
        window.sessionStorage?.setItem('lingoclub_open_quiz_studio', 'custom');
      } catch {
        // Ignore sessionStorage error
      }
      toast(
        tr(
          'Saved lesson quiz! Launch or edit it in Quiz Arena.',
          'تم حفظ اختبار الدرس! شغّله أو عدّله في ساحة الاختبارات.'
        ),
        'info'
      );
      navigate('quiz');
    } catch {
      toast(
        tr('Could not create lesson quiz right now.', 'تعذّر إنشاء اختبار الدرس حالياً.'),
        'error'
      );
    } finally {
      setSavingQuiz(false);
    }
  };

  const domainLabel = (dom: string) =>
    isArabic ? VOCAB_DOMAIN_LABELS_AR[dom] || VOCAB_DOMAIN_LABELS[dom] || dom : VOCAB_DOMAIN_LABELS[dom] || dom;

  return (
    <div
      className={`stack-lg ${isArabic ? 'arabic-text' : ''}`}
      dir={isArabic ? 'rtl' : 'ltr'}
      data-testid="curriculum-view"
    >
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
            className={`btn btn-soft btn-sm ${isArabic ? 'arabic-text' : ''}`}
            onClick={() => navigate('cards')}
          >
            {tr('🃏 Cards', '🃏 البطاقات')}
          </button>
          <button
            type="button"
            className={`btn btn-soft btn-sm ${isArabic ? 'arabic-text' : ''}`}
            onClick={() => navigate('dictionary')}
          >
            {tr('📖 Dictionary', '📖 القاموس')}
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
          <span className="xs muted" style={{ fontWeight: 700 }}>
            {tr(`Week ${week.weekNumber} Mastery`, `إتقان الأسبوع ${week.weekNumber}`)}
          </span>
          <span className="stat-num tabular-nums"><bdi dir="ltr">{weekPct}%</bdi></span>
          <span className="xs muted tabular-nums">
            <bdi dir="ltr">{weekMasteredCount}/{week.words.length}</bdi>{' '}
            {tr('words mastered', 'كلمة متقَنة')}
          </span>
        </div>
        <div className="stat-box card-soft-mint">
          <span className="xs muted" style={{ fontWeight: 700 }}>
            {tr(`Session ${sessionNum} Progress`, `تقدّم الجلسة ${sessionNum}`)}
          </span>
          <span className="stat-num tabular-nums"><bdi dir="ltr">{sessionPct}%</bdi></span>
          <span className="xs muted tabular-nums">
            <bdi dir="ltr">{sessionMasteredCount}/{sessionWords.length}</bdi>{' '}
            {tr('ready', 'جاهزة')}
          </span>
        </div>
        <div className="stat-box card-soft-amber">
          <span className="xs muted" style={{ fontWeight: 700 }}>
            {tr('Completed Sessions', 'الجلسات المكتملة')}
          </span>
          <span className="stat-num tabular-nums">
            <bdi dir="ltr">{progress.completedSessions.length}/{week.sessions.length}</bdi>
          </span>
          <span className="xs muted">
            {tr(`Level ${week.cefrLevel || 'B1'} track`, 'مسار مستوى ')}{isArabic ? <bdi dir="ltr">{week.cefrLevel || 'B1'}</bdi> : null}
          </span>
        </div>
      </div>

      {/* Daily Spaced-Repetition Summary */}
      <DailySrsSummaryCard />

      {/* Week selector + Progress bar */}
      <section className="card stack-sm">
        <div className="row-between row-wrap">
          <div className="row-wrap">
            {WEEKLY_CURRICULUM.map((wk, idx) => (
              <button
                key={wk.weekNumber}
                type="button"
                aria-pressed={idx === weekIdx}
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
                  setPracticingWordId(null);
                }}
              >
                {formatWeekTabLabel(wk.weekNumber, wk.title, isArabic)}
              </button>
            ))}
          </div>
          <span className="badge-pill card-soft-mint mono tabular-nums">
            <bdi dir="ltr">{weekMasteredCount}/{week.words.length}</bdi>{' '}
            {tr('Mastered', 'متقَنة')}{' '}
            (<bdi dir="ltr">{weekPct}%</bdi>)
          </span>
        </div>
        <div className="progress-track">
          <div className="progress-fill" style={{ width: `${weekPct}%` }} />
        </div>
      </section>

      {/* Session Tabs */}
      <div className="row-wrap" style={{ gap: 8 }} role="tablist" aria-label={tr('Lesson sessions', 'جلسات الدرس')}>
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
                setPracticingWordId(null);
              }}
            >
              {done ? '✅ ' : ''}
              {formatSessionTabLabel(week.weekNumber, sess.sessionNumber, sess.title, isArabic)}
            </button>
          );
        })}
      </div>

      {/* Session Story & Teacher Actions Card */}
      {activeSessionInfo ? (
        <section key={`sess-${week.weekNumber}-${sessionNum}`} className="card card-soft-primary stack-sm stage-enter">
          <div className="row-between row-wrap">
            <div>
              <span className="xs muted">
                {formatSessionDayLabel(activeSessionInfo.dayLabel, sessionNum, isArabic)}
              </span>
              <h2 className="card-title" style={{ margin: 0 }} dir={resolveTextDirection(activeSessionInfo.storyTitle || activeSessionInfo.title)}>
                {activeSessionInfo.storyTitle || activeSessionInfo.title}
              </h2>
            </div>
            <div className="row-wrap" style={{ gap: 8 }}>
              <button
                type="button"
                className={`btn btn-sm ${readingStory ? 'btn-amber' : 'btn-outline'} ${isArabic ? 'arabic-text' : ''}`}
                data-testid="curriculum-read-story-btn"
                onClick={handleReadStory}
              >
                {readingStory
                  ? tr('⏹ Stop Audio', '⏹ إيقاف الصوت')
                  : tr('🔊 Read Story', '🔊 قراءة القصة')}
              </button>
              <button
                type="button"
                className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
                data-testid="curriculum-quick-check-btn"
                onClick={() => {
                  sfx.playClick();
                  setQuickRetryList(null);
                  setQuickQuizIdx(0);
                  setQuickScore(0);
                  setQuickStreak(0);
                  setQuickBestStreak(0);
                  setQuickXpEarned(0);
                  setQuickMissed([]);
                  setQuickSummaryOpen(false);
                }}
              >
                {tr('⚡ Quick Check (5)', '⚡ اختبار سريع (5)')}
              </button>
              <button
                type="button"
                className={`btn btn-mint btn-sm ${isArabic ? 'arabic-text' : ''}`}
                data-testid="curriculum-export-quiz-btn"
                disabled={savingQuiz || sessionWords.length < 2}
                onClick={() => void handleExportSessionToQuiz()}
              >
                {savingQuiz
                  ? tr('Creating…', 'جارٍ الإنشاء…')
                  : tr('🎯 Live Quiz', '🎯 اختبار مباشر')}
              </button>
              <button
                type="button"
                className={`btn ${sessionAlreadyCompleted ? 'btn-soft' : 'btn-primary'} btn-sm ${isArabic ? 'arabic-text' : ''}`}
                onClick={() =>
                  void completeWeeklySession(
                    week.weekNumber,
                    sessionNum,
                    sessionWords.map((w) => w.id)
                  )
                }
              >
                {sessionAlreadyCompleted
                  ? tr('✅ Completed (Review +15 XP)', '✅ مكتملة (مراجعة +15 XP)')
                  : tr('Complete Session (+80 XP)', 'إتمام الجلسة (+80 XP)')}
              </button>
            </div>
          </div>

          {activeSessionInfo.storyOpening ? (
            <div dir="ltr" className="ltr-text">
              <TranslatableText text={activeSessionInfo.storyOpening} />
            </div>
          ) : null}
          {activeSessionInfo.storyParagraphs?.map((para, i) => (
            <div key={i} dir="ltr" className="ltr-text">
              <TranslatableText text={para} />
            </div>
          ))}
          {activeSessionInfo.teachingTip ? (
            <div className="card curriculum-tip-card" style={{ padding: 12 }}>
              <span className="xs muted" style={{ fontWeight: 800 }}>
                {tr('💡 TIP · ', '💡 ملاحظة · ')}
              </span>
              <span className="small" dir={resolveTextDirection(activeSessionInfo.teachingTip)}>
                {activeSessionInfo.teachingTip}
              </span>
            </div>
          ) : null}
        </section>
      ) : null}

      {/* Inline Quick 5-Word Check */}
      {quickQuizIdx !== null && activeQuickQuestions[quickQuizIdx] ? (
        <section className="card card-soft-amber stack-sm stage-enter" data-testid="curriculum-quick-check">
          <div className="row-between row-wrap" style={{ gap: 8 }}>
            <div className="row-wrap" style={{ gap: 6, alignItems: 'center' }}>
              <span className="badge-pill card-soft-primary tabular-nums">
                {tr('Quick Check ', 'اختبار سريع ')}
                <bdi dir="ltr">{quickQuizIdx + 1}/{activeQuickQuestions.length}</bdi>
              </span>
              {quickRetryList ? (
                <span className="badge-pill card-soft-coral xs">
                  {tr('Missed Review', 'مراجعة الأخطاء')}
                </span>
              ) : null}
              {quickStreak >= 2 ? (
                <span className="badge-pill card-soft-mint xs" data-testid="curriculum-quick-streak">
                  🔥 {tr(`${quickStreak} streak`, `سلسلة ${quickStreak}`)}
                </span>
              ) : null}
            </div>
            <button
              type="button"
              className={`chip ${isArabic ? 'arabic-text' : ''}`}
              onClick={() => {
                setQuickQuizIdx(null);
                setQuickRetryList(null);
              }}
            >
              {tr('Close', 'إغلاق')}
            </button>
          </div>
          <div className="progress-track" aria-hidden="true" style={{ height: 6 }}>
            <div
              className="progress-fill"
              style={{ width: `${Math.round((quickQuizIdx / Math.max(1, activeQuickQuestions.length)) * 100)}%` }}
            />
          </div>
          <div className="display-title" style={{ fontSize: '1.35rem' }}>
            {isArabic ? (
              <>
                ما معنى كلمة <bdi dir="ltr" className="ltr-text">&ldquo;{activeQuickQuestions[quickQuizIdx].word}&rdquo;</bdi> بالعربية؟
              </>
            ) : (
              <span dir="ltr" className="ltr-text">
                What does &ldquo;{activeQuickQuestions[quickQuizIdx].word}&rdquo; mean in Arabic?
              </span>
            )}
          </div>
          <div className="grid-2" dir="rtl" key={`quick-grid-${quickQuizIdx}`}>
            {activeQuickQuestions[quickQuizIdx].opts.map((opt, idx) => (
              <button
                key={`quick-${quickQuizIdx}-${idx}`}
                type="button"
                dir="rtl"
                className="btn btn-outline arabic-text"
                onClick={(e) => {
                  e.currentTarget.blur();
                  const curQ = activeQuickQuestions[quickQuizIdx];
                  const isRight = opt === curQ.answer;
                  const nextCorrect =
                    quickQuizIdx - quickMissed.length + (isRight ? 1 : 0);
                  const nextStreak = isRight ? quickStreak + 1 : 0;
                  const nextBest = Math.max(quickBestStreak, nextStreak);
                  setQuickStreak(nextStreak);
                  setQuickBestStreak(nextBest);
                  const nextMissed = isRight
                    ? quickMissed
                    : [...quickMissed, { word: curQ.word, answer: curQ.answer }];
                  if (isRight) {
                    if (isStreakMilestone(nextStreak) && quickQuizIdx + 1 < activeQuickQuestions.length) {
                      triggerConfetti('STREAK');
                    } else {
                      sfx.playSuccess();
                    }
                    setQuickScore(Math.round((nextCorrect / Math.max(1, activeQuickQuestions.length)) * 100));
                  } else {
                    sfx.playError();
                    setQuickMissed(nextMissed);
                    toast(tr(`Answer: ${curQ.answer}`, `الإجابة الصحيحة: ${curQ.answer}`), 'error');
                  }
                  if (quickQuizIdx + 1 >= activeQuickQuestions.length) {
                    const reward = computeQuickCheckReward(nextCorrect, activeQuickQuestions.length);
                    setQuickScore(reward.score);
                    setQuickXpEarned(reward.xpDelta);
                    setQuickQuizIdx(null);
                    setQuickSummaryOpen(true);
                    if (reward.score >= 80) {
                      triggerConfetti(reward.score === 100 ? 'MILESTONE' : 'QUIZ_WIN');
                    } else {
                      sfx.playFanfare();
                    }
                    void recordWeeklyGamePlayed(week.weekNumber);
                    void awardActivity({
                      activityType: 'WEEKLY_SESSION',
                      title: `Week ${week.weekNumber} Quick Check`,
                      cefrLevel: clampFirestoreCefrLevel(week.cefrLevel || 'B1'),
                      score: reward.score,
                      xpDelta: reward.xpDelta,
                      accuracyPct: reward.accuracyPct,
                      wordsPracticed: activeQuickQuestions.length,
                    });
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
        <section className="card card-soft-mint stack-sm stage-enter" data-testid="curriculum-quick-summary">
          <div className="row-between row-wrap" style={{ gap: 10 }}>
            <div className="stack-xs" style={{ gap: 4 }}>
              <h3 className="card-title" style={{ margin: 0 }}>
                {tr(
                  `🎉 Quick Check Complete — ${quickScore}/100 pts!`,
                  `🎉 اكتمل الاختبار السريع — ${quickScore}/100 نقطة!`
                )}
              </h3>
              <div className="row-wrap" style={{ gap: 6, alignItems: 'center' }}>
                <span className="xs muted tabular-nums">
                  <bdi dir="ltr">{activeQuickQuestions.length - quickMissed.length}/{activeQuickQuestions.length}</bdi>{' '}
                  {tr(`correct (+${quickXpEarned} XP earned)`, `إجابات صحيحة (+${quickXpEarned} XP)`)}
                </span>
                {quickBestStreak >= 2 ? (
                  <span className="badge-pill card-soft-amber xs">
                    🔥 {tr(`Best streak: ${quickBestStreak}`, `أفضل سلسلة: ${quickBestStreak}`)}
                  </span>
                ) : null}
              </div>
            </div>
            <div className="row-wrap" style={{ gap: 8 }}>
              {quickMissed.length > 0 ? (
                <button
                  type="button"
                  data-testid="curriculum-quick-retry-missed-btn"
                  className={`btn btn-secondary btn-sm ${isArabic ? 'arabic-text' : ''}`}
                  onClick={() => {
                    const missedWords = new Set(quickMissed.map((m) => m.word));
                    const subset = practiceQuestions.filter((q) => missedWords.has(q.word));
                    if (subset.length === 0) return;
                    sfx.playClick();
                    setQuickRetryList(subset);
                    setQuickSummaryOpen(false);
                    setQuickQuizIdx(0);
                    setQuickScore(0);
                    setQuickStreak(0);
                    setQuickBestStreak(0);
                    setQuickXpEarned(0);
                    setQuickMissed([]);
                  }}
                >
                  {tr(`↻ Practice Missed (${quickMissed.length})`, `↻ راجع الكلمات الفائتة (${quickMissed.length})`)}
                </button>
              ) : null}
              <button
                type="button"
                className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
                onClick={() => {
                  setQuickRetryList(null);
                  setQuickSummaryOpen(false);
                  setQuickQuizIdx(0);
                  setQuickScore(0);
                  setQuickStreak(0);
                  setQuickBestStreak(0);
                  setQuickXpEarned(0);
                  setQuickMissed([]);
                }}
              >
                {tr('↻ Practice Again', '↻ إعادة التمرين')}
              </button>
              <button
                type="button"
                className={`btn btn-ghost btn-sm ${isArabic ? 'arabic-text' : ''}`}
                onClick={() => {
                  setQuickSummaryOpen(false);
                  setQuickRetryList(null);
                }}
              >
                {tr('Dismiss', 'إغلاق')}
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
          <div className="row" style={{ gap: 6 }} role="tablist" aria-label={tr('Teaching display mode', 'طريقة عرض الدرس')}>
            <button
              type="button"
              role="tab"
              aria-selected={lessonMode === 'LESSON'}
              data-testid="curriculum-mode-lesson"
              className={`chip ${lessonMode === 'LESSON' ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
              onClick={() => setLessonMode('LESSON')}
            >
              {tr('📚 Lesson Grid', '📚 شبكة المفردات')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={lessonMode === 'DRILL'}
              data-testid="curriculum-mode-drill"
              className={`chip ${lessonMode === 'DRILL' ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
              onClick={() => {
                setLessonMode('DRILL');
                setDrillIdx(0);
                setDrillRevealed(false);
              }}
            >
              {tr('🎓 Classroom Drill', '🎓 تمرين البطاقات')}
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
            placeholder={tr('Filter session words...', 'ابحث ضمن كلمات الجلسة...')}
            aria-label={tr('Filter session words', 'تصفية كلمات الجلسة')}
          />
        </div>
        <div className="scroll-x">
          {domainsInSession.map((dom) => (
            <button
              key={dom}
              type="button"
              aria-pressed={domainFilter === dom}
              className={`chip ${domainFilter === dom ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
              onClick={() => {
                setDomainFilter(dom);
                setDrillIdx(0);
                setDrillRevealed(false);
              }}
            >
              {dom === 'ALL'
                ? tr(`All (${sessionWords.length})`, `الكل (${sessionWords.length})`)
                : domainLabel(dom)}
            </button>
          ))}
        </div>
      </div>

      {/* Classroom Drill Spotlight Card OR Lesson Words Grid */}
      {filteredWords.length === 0 ? (
        <div className="card stack-sm stage-enter" style={{ textAlign: 'center', alignItems: 'center', padding: '28px 18px' }}>
          <span aria-hidden="true" style={{ fontSize: '1.8rem' }}>🔍</span>
          <strong className={`small ${isArabic ? 'arabic-text' : ''}`}>
            {tr('No matching words.', 'لا توجد كلمات مطابقة.')}
          </strong>
          <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
            {tr('Try another term or clear active filters.', 'جرّب كلمة أخرى أو أعد ضبط الفلاتر.')}
          </span>
          {(search || domainFilter !== 'ALL') ? (
            <button
              type="button"
              data-testid="curriculum-reset-filters-btn"
              className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
              onClick={() => {
                sfx.playClick();
                setSearch('');
                setDomainFilter('ALL');
                setDrillIdx(0);
                setDrillRevealed(false);
              }}
            >
              {tr('Reset Filters', 'إعادة ضبط الفلاتر')}
            </button>
          ) : null}
        </div>
      ) : lessonMode === 'DRILL' && activeDrillWord ? (
        <section key="curriculum-drill-mode" className="card curriculum-drill-card stack-md stage-enter" data-testid="curriculum-drill-stage">
          {(() => {
            const term = String(activeDrillWord.word || activeDrillWord.english || '');
            const isMastered = masteredSet.has(activeDrillWord.id);
            const drillIpa = getWordIpa(activeDrillWord);
            const isPracticing = practicingWordId === activeDrillWord.id;
            return (
              <>
                <div className="row-between row-wrap">
                  <div className="row" style={{ gap: 8 }}>
                    <span className="badge-pill card-soft-primary mono tabular-nums">
                      {tr(
                        `Word ${safeDrillIdx + 1} / ${filteredWords.length}`,
                        `كلمة ${safeDrillIdx + 1} / ${filteredWords.length}`
                      )}
                    </span>
                    <CefrBadge level={activeDrillWord.cefrLevel || 'B1'} />
                  </div>
                  <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                    <AmericanPronunciationControls
                      text={term}
                      showIpa={false}
                      isArabic={isArabic}
                    />
                    <button
                      type="button"
                      data-testid="curriculum-drill-practice-btn"
                      className={`btn btn-sm ${isPracticing ? 'btn-primary' : 'btn-outline'} ${isArabic ? 'arabic-text' : ''}`}
                      onClick={() => {
                        sfx.playClick();
                        setPracticingWordId((cur) => (cur === activeDrillWord.id ? null : activeDrillWord.id));
                      }}
                    >
                      {isPracticing
                        ? tr('✕ Close Mic', '✕ إغلاق التدريب')
                        : tr('🎤 Practice', '🎤 تدرّب')}
                    </button>
                    <button
                      type="button"
                      className={`btn btn-sm ${isMastered ? 'btn-mint' : 'btn-outline'} ${isArabic ? 'arabic-text' : ''}`}
                      onClick={() => void toggleWeeklyWordMastered(week.weekNumber, activeDrillWord.id)}
                    >
                      {isMastered
                        ? tr('✓ Mastered', '✓ متقَنة')
                        : tr('Master', 'إتقان')}
                    </button>
                  </div>
                </div>

                <div className="curriculum-drill-word-box">
                  <div className="curriculum-drill-word ltr-text" dir="ltr">
                    {term}
                  </div>
                  {drillIpa ? (
                    <div
                      className="small muted mono ltr-text"
                      dir="ltr"
                      data-testid="curriculum-drill-ipa"
                      style={{ marginTop: 4 }}
                    >
                      US {drillIpa}
                    </div>
                  ) : null}
                </div>

                {isPracticing ? (
                  <DictionaryPronunciationPractice
                    word={term}
                    isArabic={isArabic}
                    onClose={() => setPracticingWordId(null)}
                  />
                ) : null}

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
                    className={`btn btn-primary btn-full ${isArabic ? 'arabic-text' : ''}`}
                    data-testid="curriculum-drill-reveal-btn"
                    onClick={() => {
                      sfx.playClick();
                      setDrillRevealed(true);
                    }}
                  >
                    {tr('👀 Reveal Meaning', '👀 إظهار المعنى')}
                  </button>
                )}

                <div className="row-between">
                  <button
                    type="button"
                    className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
                    disabled={safeDrillIdx <= 0}
                    onClick={() => {
                      setDrillIdx((i) => Math.max(0, i - 1));
                      setDrillRevealed(false);
                      setPracticingWordId(null);
                    }}
                  >
                    {tr('← Previous', '→ السابقة')}
                  </button>
                  <button
                    type="button"
                    className={`btn btn-primary btn-sm ${isArabic ? 'arabic-text' : ''}`}
                    disabled={safeDrillIdx >= filteredWords.length - 1}
                    onClick={() => {
                      setDrillIdx((i) => Math.min(filteredWords.length - 1, i + 1));
                      setDrillRevealed(false);
                      setPracticingWordId(null);
                    }}
                  >
                    {tr('Next Word →', 'الكلمة التالية ←')}
                  </button>
                </div>
              </>
            );
          })()}
        </section>
      ) : (
        <div key="curriculum-lesson-grid" className="grid-2 stage-enter">
          {filteredWords.map((w: WeeklyWord) => (
            <CurriculumWordCard
              key={w.id}
              word={w}
              wordIpa={getWordIpa(w)}
              mastered={masteredSet.has(w.id)}
              isPracticing={practicingWordId === w.id}
              isArabic={isArabic}
              onToggleMastered={() => void toggleWeeklyWordMastered(week.weekNumber, w.id)}
              onTogglePractice={() => {
                sfx.playClick();
                setPracticingWordId((cur) => (cur === w.id ? null : w.id));
              }}
              onClosePractice={() => setPracticingWordId(null)}
            />
          ))}
        </div>
      )}
    </div>
  );
};
