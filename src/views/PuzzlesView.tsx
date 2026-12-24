import React, { useMemo, useState } from 'react';
import { ActivityType } from '../types';
import { useApp } from '../context/AppContext';
import {
  CLOZE_PUZZLES,
  MATCH_PUZZLE_SETS,
  SENTENCE_PUZZLES,
} from '../data/curatedContent';
import { CefrBadge } from '../components/CefrBadge';
import { RoundRecapCard } from '../components/RoundRecapCard';
import { computeRoundRecapStats, RecapReviewItem } from '../utils/gameRecap';
import { computePuzzleReward } from '../utils/activityRewards';
import { shuffleAvoidingFirst, shuffleWithRng } from '../utils/randomization';
import { ttsSpeaker } from '../services/speechMedia';

type PuzzleTab = 'SENTENCE' | 'MATCH' | 'CLOZE';

const SESSION_GOAL = 5;

function shuffleTokens(tokens: string[]): string[] {
  return shuffleWithRng(tokens);
}

export const PuzzlesView: React.FC = () => {
  const {
    awardActivity,
    recordMistake,
    sfx,
    toast,
    triggerConfetti,
    navigate,
    isArabic,
    uiStrings,
  } = useApp();

  const [tab, setTab] = useState<PuzzleTab>('SENTENCE');

  // Session progress & recap state
  const [sessionScore, setSessionScore] = useState(0);
  const [sessionXp, setSessionXp] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [reviewItems, setReviewItems] = useState<RecapReviewItem[]>([]);
  const [showRecap, setShowRecap] = useState(false);

  // Randomized Puzzle Queues
  const [sentenceQueue, setSentenceQueue] = useState(() => shuffleWithRng(SENTENCE_PUZZLES));
  const [matchQueue, setMatchQueue] = useState(() => shuffleWithRng(MATCH_PUZZLE_SETS));
  const [clozeQueue, setClozeQueue] = useState(() => shuffleWithRng(CLOZE_PUZZLES));

  // Sentence Builder state
  const [sentIdx, setSentIdx] = useState(0);
  const curSentence = sentenceQueue[sentIdx % sentenceQueue.length];
  const initialPool = useMemo(() => shuffleTokens(curSentence.tokens), [curSentence]);
  const [pickedIndices, setPickedIndices] = useState<number[]>([]);
  const [sentenceSolved, setSentenceSolved] = useState(false);
  const [showSentenceHint, setShowSentenceHint] = useState(false);
  const [sentenceMistakes, setSentenceMistakes] = useState(0);

  // Pair Match state
  const [matchIdx, setMatchIdx] = useState(0);
  const curMatch = matchQueue[matchIdx % matchQueue.length];
  const shuffledLeft = useMemo(() => shuffleWithRng(curMatch.pairs), [curMatch]);
  const shuffledRight = useMemo(() => shuffleTokens(curMatch.pairs.map((p) => p.right)), [curMatch]);
  const [selLeft, setSelLeft] = useState<string | null>(null);
  const [matchedPairs, setMatchedPairs] = useState<string[]>([]);
  const [wrongRightFlash, setWrongRightFlash] = useState<string | null>(null);
  const [matchMistakes, setMatchMistakes] = useState(0);

  // Cloze Fill state
  const [clozeIdx, setClozeIdx] = useState(0);
  const curCloze = clozeQueue[clozeIdx % clozeQueue.length];
  const shuffledClozeOpts = useMemo(() => shuffleWithRng(curCloze.options), [curCloze]);
  const [clozePick, setClozePick] = useState<string | null>(null);
  const [showClozeHint, setShowClozeHint] = useState(false);

  const builtSentence = pickedIndices.map((i) => initialPool[i]).join(' ');

  const masteredCount = useMemo(
    () => reviewItems.filter((i) => i.status === 'MASTERED').length,
    [reviewItems]
  );

  const recapStats = useMemo(
    () =>
      computeRoundRecapStats({
        score: sessionScore,
        correct: masteredCount,
        total: Math.max(1, reviewItems.length),
        bestStreak,
        xpEarned: sessionXp,
      }),
    [bestStreak, masteredCount, reviewItems.length, sessionScore, sessionXp]
  );

  const recordOutcome = (item: RecapReviewItem, scoreDelta: number, xpDelta: number) => {
    const existed = reviewItems.some((x) => x.id === item.id);
    const nextCount = existed ? reviewItems.length : reviewItems.length + 1;
    setReviewItems((prev) => [...prev.filter((x) => x.id !== item.id), item]);
    if (nextCount >= SESSION_GOAL && nextCount % SESSION_GOAL === 0) {
      triggerConfetti('MILESTONE');
    }
    if (item.status === 'MASTERED') {
      const nextStreak = streak + 1;
      setStreak(nextStreak);
      setBestStreak((b) => Math.max(b, nextStreak));
      setSessionScore((s) => s + scoreDelta);
      setSessionXp((x) => x + xpDelta);
    } else {
      setStreak(0);
      if (scoreDelta > 0) setSessionScore((s) => s + scoreDelta);
      if (xpDelta > 0) setSessionXp((x) => x + xpDelta);
    }
  };

  const resetSessionCounters = () => {
    setSessionScore(0);
    setSessionXp(0);
    setStreak(0);
    setBestStreak(0);
    setReviewItems([]);
    setShowRecap(false);
  };

  const reshuffleAllPuzzles = () => {
    sfx.playClick();
    setSentenceQueue(
      shuffleAvoidingFirst(SENTENCE_PUZZLES, curSentence?.tokens.join(' '), (p) => p.tokens.join(' '))
    );
    setMatchQueue(shuffleAvoidingFirst(MATCH_PUZZLE_SETS, curMatch?.title, (m) => m.title));
    setClozeQueue(
      shuffleAvoidingFirst(
        CLOZE_PUZZLES,
        curCloze?.answer || curCloze?.correctWord,
        (c) => c.answer || c.correctWord || ''
      )
    );
    setSentIdx(0);
    setPickedIndices([]);
    setSentenceSolved(false);
    setShowSentenceHint(false);
    setSentenceMistakes(0);
    setMatchIdx(0);
    setMatchedPairs([]);
    setSelLeft(null);
    setMatchMistakes(0);
    setClozeIdx(0);
    setClozePick(null);
    setShowClozeHint(false);
    resetSessionCounters();
  };

  const handleReplayMissed = () => {
    const missedIds = new Set(
      reviewItems.filter((item) => item.status !== 'MASTERED').map((item) => item.id)
    );
    const missedSent = SENTENCE_PUZZLES.filter((p) => missedIds.has(`sent_${p.tokens.join('_')}`));
    const missedMatch = MATCH_PUZZLE_SETS.filter((m) => missedIds.has(`match_${m.title}`));
    const missedCloze = CLOZE_PUZZLES.filter((c) =>
      missedIds.has(`cloze_${c.answer || c.correctWord}`)
    );

    resetSessionCounters();
    if (missedSent.length > 0) {
      setSentenceQueue(missedSent);
      setSentIdx(0);
      setPickedIndices([]);
      setSentenceSolved(false);
      setSentenceMistakes(0);
      setTab('SENTENCE');
    } else if (missedMatch.length > 0) {
      setMatchQueue(missedMatch);
      setMatchIdx(0);
      setMatchedPairs([]);
      setSelLeft(null);
      setMatchMistakes(0);
      setTab('MATCH');
    } else if (missedCloze.length > 0) {
      setClozeQueue(missedCloze);
      setClozeIdx(0);
      setClozePick(null);
      setTab('CLOZE');
    } else {
      reshuffleAllPuzzles();
    }
    sfx.playClick();
  };

  if (showRecap) {
    return (
      <div className="stack-lg stage-enter" dir={isArabic ? 'rtl' : 'ltr'} data-testid="puzzles-recap">
        <RoundRecapCard
          gameTitle={isArabic ? 'ألغاز الكلمات والجمل' : 'Word Forge Puzzles'}
          stats={recapStats}
          subtitle={
            isArabic
              ? `أنهيت ${reviewItems.length} تحدٍ في هذه الجلسة`
              : `Completed ${reviewItems.length} puzzle challenge(s) this run`
          }
          items={reviewItems}
          isArabic={isArabic}
          onSpeak={(txt) => void ttsSpeaker.speak(txt)}
          onCopySuccess={(msg) => toast(msg, 'info')}
          onReplayMissed={
            reviewItems.some((item) => item.status !== 'MASTERED') ? handleReplayMissed : undefined
          }
          onPlayAgain={reshuffleAllPuzzles}
          playAgainLabel={isArabic ? '🔀 جولة ألغاز جديدة' : '🔀 New Shuffled Run'}
          onBack={() => setShowRecap(false)}
          backLabel={isArabic ? '→ مواصلة اللعب' : '← Keep Solving'}
          testId="puzzles-recap-card"
        />
      </div>
    );
  }

  return (
    <div className="stack-lg" data-testid="puzzles-view" dir={isArabic ? 'rtl' : 'ltr'}>
      <div className="row-between row-wrap">
        <div className="stack-xs" style={{ gap: 2 }}>
          <h1 className={`display-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
            {uiStrings.views.puzzlesTitle}
          </h1>
          <span className={`small muted ${isArabic ? 'arabic-text' : ''}`}>
            {uiStrings.views.puzzlesSubtitle}
          </span>
        </div>
        <div className="row-wrap" style={{ gap: 8 }}>
          {reviewItems.length > 0 ? (
            <button
              type="button"
              className={`btn btn-secondary btn-sm ${isArabic ? 'arabic-text' : ''}`}
              onClick={() => setShowRecap(true)}
              data-testid="puzzles-open-recap-btn"
            >
              {isArabic
                ? `🏁 ملخص الجلسة (${reviewItems.length})`
                : `🏁 Recap (${reviewItems.length})`}
            </button>
          ) : null}
          <button
            type="button"
            className={`btn btn-soft btn-sm ${isArabic ? 'arabic-text' : ''}`}
            onClick={reshuffleAllPuzzles}
            data-testid="shuffle-puzzles-btn"
          >
            {uiStrings.views.shufflePuzzlesBtn}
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

      {/* Live session mini-bar */}
      <div className="card card-soft-primary stack-xs" style={{ padding: '12px 16px' }}>
        <div className="row-between row-wrap">
          <div className="row-wrap" style={{ gap: 8 }}>
            <span className="badge-pill card-soft-mint mono" dir="ltr">
              {sessionScore} pts
            </span>
            <span className="badge-pill card-soft-amber mono" dir="ltr">
              🔥 {streak}x
            </span>
            <span className="xs muted" dir="ltr">
              +{sessionXp} XP
            </span>
          </div>
          <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 700 }}>
            {isArabic
              ? `تقدّم الجولة: ${Math.min(reviewItems.length, SESSION_GOAL)}/${SESSION_GOAL}`
              : `Mini-Run Goal: ${Math.min(reviewItems.length, SESSION_GOAL)}/${SESSION_GOAL}`}
          </span>
        </div>
        <div className="progress-track" aria-hidden="true">
          <div
            className="progress-fill"
            style={{
              width: `${Math.min(100, (reviewItems.length / SESSION_GOAL) * 100)}%`,
            }}
          />
        </div>
      </div>

      <div className="scroll-x" role="tablist" aria-label={isArabic ? 'أنواع الألغاز' : 'Puzzle types'}>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'SENTENCE'}
          className={`chip ${tab === 'SENTENCE' ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
          onClick={() => {
            sfx.playClick();
            setTab('SENTENCE');
          }}
        >
          {isArabic
            ? `🧱 ترتيب الجمل (${SENTENCE_PUZZLES.length})`
            : `🧱 Sentence Builder (${SENTENCE_PUZZLES.length})`}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'MATCH'}
          className={`chip ${tab === 'MATCH' ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
          onClick={() => {
            sfx.playClick();
            setTab('MATCH');
          }}
        >
          {isArabic
            ? `🔗 مطابقة الأزواج (${MATCH_PUZZLE_SETS.length})`
            : `🔗 Pair Match (${MATCH_PUZZLE_SETS.length})`}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'CLOZE'}
          className={`chip ${tab === 'CLOZE' ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
          onClick={() => {
            sfx.playClick();
            setTab('CLOZE');
          }}
        >
          {isArabic
            ? `✏️ ملء الفراغ (${CLOZE_PUZZLES.length})`
            : `✏️ Cloze Fill (${CLOZE_PUZZLES.length})`}
        </button>
      </div>

      {tab === 'SENTENCE' ? (
        <section key="puzzle-tab-sentence" className="card stack-md stage-enter">
          <div className="row-between">
            <span className={`badge-pill card-soft-primary ${isArabic ? 'arabic-text' : ''}`}>
              {isArabic
                ? `لغز ${(sentIdx % sentenceQueue.length) + 1}/${sentenceQueue.length}`
                : `Puzzle ${(sentIdx % sentenceQueue.length) + 1}/${sentenceQueue.length}`}
            </span>
            <div className="row" style={{ gap: 6 }}>
              <button
                type="button"
                aria-pressed={showSentenceHint}
                className={`chip ${showSentenceHint ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
                onClick={() => setShowSentenceHint((v) => !v)}
              >
                {showSentenceHint
                  ? isArabic
                    ? 'إخفاء التلميح'
                    : 'Hide Hint'
                  : isArabic
                  ? '💡 تلميح'
                  : '💡 Hint'}
              </button>
              <CefrBadge level={curSentence.cefrLevel} />
            </div>
          </div>

          <p className={`small muted ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
            {isArabic ? 'المطلوب:' : 'Hint:'}{' '}
            <span dir="auto">
              {curSentence.hint ||
                curSentence.promptHint ||
                (isArabic ? 'رتّب الكلمات لتكوين جملة إنجليزية صحيحة' : 'Arrange the words in natural English order')}
            </span>
          </p>

          {showSentenceHint ? (
            <div className="card card-soft-amber small stage-enter" dir={isArabic ? 'rtl' : 'ltr'}>
              <span className={isArabic ? 'arabic-text' : ''}>
                {isArabic ? 'أول كلمتين: ' : 'Starts with: '}
              </span>
              <bdi dir="ltr" className="ltr-text">
                <strong>{curSentence.tokens.slice(0, 2).join(' ')} …</strong>
              </bdi>
            </div>
          ) : null}

          <div
            className={`card ${sentenceSolved ? 'card-soft-mint' : 'card-soft-primary'}`}
            dir="ltr"
            style={{ minHeight: 72, display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}
          >
            {pickedIndices.length === 0 ? (
              <span className={`small muted ${isArabic ? 'arabic-text' : ''}`} dir={isArabic ? 'rtl' : 'ltr'}>
                {isArabic
                  ? 'اضغط على الكلمات أدناه لبناء الجملة...'
                  : 'Tap word tiles below to assemble the sentence...'}
              </span>
            ) : (
              pickedIndices.map((poolIdx, pos) => (
                <button
                  key={`${poolIdx}_${pos}`}
                  type="button"
                  className="chip selected"
                  onClick={() => {
                    if (sentenceSolved) return;
                    sfx.playClick();
                    setPickedIndices((prev) => prev.filter((_, p) => p !== pos));
                  }}
                >
                  {initialPool[poolIdx]}
                </button>
              ))
            )}
          </div>

          <div className="row-wrap" dir="ltr">
            {initialPool.map((tok, i) => {
              const used = pickedIndices.includes(i);
              return (
                <button
                  key={`${tok}_${i}`}
                  type="button"
                  disabled={used || sentenceSolved}
                  className="btn btn-outline btn-sm"
                  style={{ opacity: used ? 0.35 : 1 }}
                  onClick={() => {
                    sfx.playPop();
                    setPickedIndices((prev) => [...prev, i]);
                  }}
                >
                  {tok}
                </button>
              );
            })}
          </div>

          {sentenceSolved && curSentence.explanation ? (
            <div className="card card-soft-mint row-between row-wrap" style={{ gap: 8 }}>
              <span className="small" dir="auto">
                {curSentence.explanation}
              </span>
              <button
                type="button"
                className={`btn btn-soft btn-sm ${isArabic ? 'arabic-text' : ''}`}
                onClick={() => void ttsSpeaker.speak(curSentence.tokens.join(' '))}
              >
                🔊 {isArabic ? 'استمع' : 'Listen'}
              </button>
            </div>
          ) : null}

          <div className="row-between row-wrap">
            <button
              type="button"
              className={`btn btn-outline ${isArabic ? 'arabic-text' : ''}`}
              onClick={() => {
                setPickedIndices([]);
                setSentenceSolved(false);
              }}
            >
              {isArabic ? 'إعادة ضبط' : 'Reset'}
            </button>
            {!sentenceSolved ? (
              <button
                type="button"
                className={`btn btn-primary ${isArabic ? 'arabic-text' : ''}`}
                onClick={() => {
                  const target = curSentence.tokens.join(' ');
                  const itemId = `sent_${curSentence.tokens.join('_')}`;
                  if (builtSentence.trim() === target.trim()) {
                    const reward = computePuzzleReward('SENTENCE', {
                      mistakes: sentenceMistakes,
                      usedHint: showSentenceHint,
                    });
                    sfx.playSuccess();
                    triggerConfetti();
                    setSentenceSolved(true);
                    recordOutcome(
                      {
                        id: itemId,
                        label: target,
                        status: sentenceMistakes > 0 ? 'MISSED' : 'MASTERED',
                        speakText: target,
                      },
                      reward.score,
                      reward.xpDelta
                    );
                    void awardActivity({
                      activityType: ActivityType.PUZZLE,
                      title: 'Word Forge · Sentence Builder',
                      cefrLevel: curSentence.cefrLevel,
                      score: reward.score,
                      xpDelta: reward.xpDelta,
                      wordsPracticed: curSentence.tokens.length,
                    });
                    toast(
                      isArabic
                        ? `إجابة صحيحة! ${reward.score}/100 · +${reward.xpDelta} XP`
                        : `Spot on! ${reward.score}/100 · +${reward.xpDelta} XP`,
                      'info'
                    );
                  } else {
                    setSentenceMistakes((m) => m + 1);
                    sfx.playError();
                    recordOutcome(
                      {
                        id: itemId,
                        label: target,
                        detail: builtSentence || (isArabic ? 'فارغ' : 'empty'),
                        status: 'MISSED',
                        speakText: target,
                      },
                      0,
                      0
                    );
                    recordMistake({
                      source: 'PUZZLE',
                      prompt: curSentence.hint || curSentence.promptHint || 'Sentence order puzzle',
                      correctAnswer: target,
                      userAnswer: builtSentence || '(empty)',
                      explanation: curSentence.explanation || 'Arrange the tokens in natural English order.',
                      cefrLevel: String(curSentence.cefrLevel),
                    });
                    toast(
                      isArabic
                        ? 'ترتيب الكلمات غير دقيق — اضغط على أي كلمة لإزالتها.'
                        : 'Word order is not quite right yet — tap any placed tile to remove it.',
                      'error'
                    );
                  }
                }}
              >
                {isArabic ? 'تحقق من الترتيب' : 'Check Order'}
              </button>
            ) : (
              <div className="row-wrap" style={{ gap: 8 }}>
                {reviewItems.length >= SESSION_GOAL ? (
                  <button
                    type="button"
                    className={`btn btn-secondary ${isArabic ? 'arabic-text' : ''}`}
                    onClick={() => setShowRecap(true)}
                  >
                    {isArabic ? '🏁 عرض الملخص' : '🏁 View Recap'}
                  </button>
                ) : null}
                <button
                  type="button"
                  className={`btn btn-primary ${isArabic ? 'arabic-text' : ''}`}
                  onClick={() => {
                    setSentIdx((i) => i + 1);
                    setPickedIndices([]);
                    setSentenceSolved(false);
                    setShowSentenceHint(false);
                    setSentenceMistakes(0);
                  }}
                >
                  {isArabic ? 'اللغز التالي ←' : 'Next Puzzle →'}
                </button>
              </div>
            )}
          </div>
        </section>
      ) : null}

      {tab === 'MATCH' ? (
        <section key="puzzle-tab-match" className="card stack-md stage-enter">
          <div className="row-between">
            <h2 className="card-title" dir="auto" style={{ margin: 0 }}>
              {curMatch.title}
            </h2>
            <CefrBadge level={curMatch.cefrLevel} />
          </div>
          {curMatch.teachingTip ? (
            <p className="xs muted" dir="auto" style={{ margin: 0 }}>
              {curMatch.teachingTip}
            </p>
          ) : null}
          <div className="grid-2" dir="ltr">
            <div className="stack-xs">
              {shuffledLeft.map((p) => {
                const done = matchedPairs.includes(p.left);
                return (
                  <button
                    key={p.left}
                    type="button"
                    disabled={done}
                    aria-pressed={selLeft === p.left}
                    className={`btn btn-outline ltr-text ${selLeft === p.left ? 'chip selected' : ''} ${
                      done ? 'card-soft-mint' : ''
                    }`}
                    onClick={() => {
                      sfx.playClick();
                      setSelLeft(p.left);
                    }}
                  >
                    {done ? '✅ ' : ''}
                    {p.left}
                  </button>
                );
              })}
            </div>
            <div className="stack-xs">
              {shuffledRight.map((rightText) => {
                const owning = curMatch.pairs.find((p) => p.right === rightText);
                const done = owning ? matchedPairs.includes(owning.left) : false;
                const isFlashing = wrongRightFlash === rightText;
                return (
                  <button
                    key={rightText}
                    type="button"
                    disabled={done}
                    className={`btn btn-outline ${
                      done ? 'card-soft-mint' : isFlashing ? 'card-soft-secondary' : ''
                    }`}
                    onClick={() => {
                      if (!selLeft) {
                        toast(
                          isArabic
                            ? 'اختر عنصراً من العمود الأول أولاً.'
                            : 'Select a left-column starter first.',
                          'info'
                        );
                        return;
                      }
                      const matchObj = curMatch.pairs.find((p) => p.left === selLeft);
                      if (matchObj && matchObj.right === rightText) {
                        sfx.playSuccess();
                        const next = [...matchedPairs, matchObj.left];
                        setMatchedPairs(next);
                        setSelLeft(null);
                        if (next.length === curMatch.pairs.length) {
                          const reward = computePuzzleReward('MATCH', { mistakes: matchMistakes });
                          triggerConfetti();
                          recordOutcome(
                            {
                              id: `match_${curMatch.title}`,
                              label: curMatch.title,
                              status: matchMistakes > 0 ? 'MISSED' : 'MASTERED',
                            },
                            reward.score,
                            reward.xpDelta
                          );
                          void awardActivity({
                            activityType: ActivityType.PUZZLE,
                            title: `Pair Match · ${curMatch.title}`,
                            cefrLevel: curMatch.cefrLevel,
                            score: reward.score,
                            xpDelta: reward.xpDelta,
                            wordsPracticed: curMatch.pairs.length,
                          });
                          toast(
                            isArabic
                              ? `تمت مطابقة كل الأزواج! ${reward.score}/100 · +${reward.xpDelta} XP`
                              : `All pairs matched! ${reward.score}/100 · +${reward.xpDelta} XP`,
                            'info'
                          );
                        }
                      } else {
                        sfx.playError();
                        setMatchMistakes((m) => m + 1);
                        setWrongRightFlash(rightText);
                        window.setTimeout(() => setWrongRightFlash(null), 500);
                        if (matchObj) {
                          recordMistake({
                            source: 'PUZZLE',
                            prompt: `Pair Match: ${curMatch.title} — ${matchObj.left}`,
                            correctAnswer: matchObj.right,
                            userAnswer: rightText,
                            explanation: curMatch.teachingTip,
                            cefrLevel: String(curMatch.cefrLevel),
                          });
                        }
                        setSelLeft(null);
                        toast(
                          isArabic ? 'ليست مطابقة صحيحة — حاول مجدداً!' : 'Not a pair — try another combo!',
                          'error'
                        );
                      }
                    }}
                  >
                    {rightText}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="row-between row-wrap">
            <span className={`small muted ${isArabic ? 'arabic-text' : ''}`}>
              {isArabic
                ? `تمت المطابقة: ${matchedPairs.length}/${curMatch.pairs.length}`
                : `Matched ${matchedPairs.length}/${curMatch.pairs.length}`}
            </span>
            <button
              type="button"
              className={`btn btn-primary btn-sm ${isArabic ? 'arabic-text' : ''}`}
              onClick={() => {
                setMatchIdx((i) => i + 1);
                setMatchedPairs([]);
                setSelLeft(null);
                setMatchMistakes(0);
              }}
            >
              {isArabic ? 'المجموعة التالية ←' : 'Next Set →'}
            </button>
          </div>
        </section>
      ) : null}

      {tab === 'CLOZE' ? (
        <section key="puzzle-tab-cloze" className="card stack-md stage-enter">
          <div className="row-between">
            <span className={`badge-pill card-soft-primary ${isArabic ? 'arabic-text' : ''}`}>
              {isArabic
                ? `فراغ ${(clozeIdx % clozeQueue.length) + 1}/${clozeQueue.length}`
                : `Cloze ${(clozeIdx % clozeQueue.length) + 1}/${clozeQueue.length}`}
            </span>
            <div className="row" style={{ gap: 6 }}>
              <button
                type="button"
                aria-pressed={showClozeHint}
                className={`chip ${showClozeHint ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
                onClick={() => setShowClozeHint((v) => !v)}
              >
                {showClozeHint
                  ? isArabic
                    ? 'إخفاء التلميح'
                    : 'Hide Hint'
                  : isArabic
                  ? '💡 تلميح'
                  : '💡 Hint'}
              </button>
              <CefrBadge level={curCloze.cefrLevel} />
            </div>
          </div>
          <div className="card card-soft-primary ltr-text" dir="ltr" style={{ fontSize: '1.15rem', lineHeight: 1.65 }}>
            {curCloze.before || curCloze.beforeBlank || ''}{' '}
            <strong style={{ color: 'var(--primary)', textDecoration: 'underline' }}>
              {clozePick || '_____'}
            </strong>{' '}
            {curCloze.after || curCloze.afterBlank || ''}
          </div>
          {showClozeHint ? (
            <div className="card card-soft-amber small stage-enter" dir={isArabic ? 'rtl' : 'ltr'}>
              <span className={isArabic ? 'arabic-text' : ''}>
                {isArabic ? 'أول حرف: ' : 'First letter: '}
              </span>
              <bdi dir="ltr" className="ltr-text">
                <strong>{(curCloze.answer || curCloze.correctWord || '').slice(0, 1).toUpperCase()}…</strong>
              </bdi>
            </div>
          ) : null}
          <div className="grid-2" dir="ltr" key={`cloze-grid-${clozeIdx}`}>
            {shuffledClozeOpts.map((opt, idx) => {
              const target = curCloze.answer || curCloze.correctWord || '';
              const chosen = clozePick === opt;
              return (
                <button
                  key={`cloze-${clozeIdx}-${idx}`}
                  type="button"
                  disabled={Boolean(clozePick)}
                  className={`btn btn-outline ${
                    clozePick ? (opt === target ? 'card-soft-mint' : chosen ? 'card-soft-secondary' : '') : ''
                  }`}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    setClozePick(opt);
                    const fullSentence = `${curCloze.before || curCloze.beforeBlank || ''} ${target} ${curCloze.after || curCloze.afterBlank || ''}`.trim();
                    if (opt === target) {
                      const reward = computePuzzleReward('CLOZE', { usedHint: showClozeHint });
                      sfx.playSuccess();
                      recordOutcome(
                        {
                          id: `cloze_${target}`,
                          label: target,
                          status: 'MASTERED',
                          speakText: fullSentence,
                        },
                        reward.score,
                        reward.xpDelta
                      );
                      void awardActivity({
                        activityType: ActivityType.PUZZLE,
                        title: 'Word Forge · Cloze Fill',
                        cefrLevel: curCloze.cefrLevel,
                        score: reward.score,
                        xpDelta: reward.xpDelta,
                        wordsPracticed: 1,
                      });
                    } else {
                      sfx.playError();
                      recordOutcome(
                        {
                          id: `cloze_${target}`,
                          label: target,
                          detail: opt,
                          status: 'MISSED',
                          speakText: fullSentence,
                        },
                        0,
                        0
                      );
                      recordMistake({
                        source: 'PUZZLE',
                        prompt: `${curCloze.before || curCloze.beforeBlank || ''} _____ ${curCloze.after || curCloze.afterBlank || ''}`,
                        correctAnswer: target,
                        userAnswer: opt,
                        explanation: curCloze.explanation,
                        cefrLevel: String(curCloze.cefrLevel),
                      });
                    }
                  }}
                >
                  {opt}
                </button>
              );
            })}
          </div>
          {clozePick ? (
            <div className="row-between row-wrap" style={{ gap: 8 }}>
              <span className="small muted" dir="auto">
                {curCloze.explanation}
              </span>
              <div className="row-wrap" style={{ gap: 8 }}>
                {reviewItems.length >= SESSION_GOAL ? (
                  <button
                    type="button"
                    className={`btn btn-secondary btn-sm ${isArabic ? 'arabic-text' : ''}`}
                    onClick={() => setShowRecap(true)}
                  >
                    {isArabic ? '🏁 ملخص' : '🏁 Recap'}
                  </button>
                ) : null}
                <button
                  type="button"
                  className={`btn btn-primary btn-sm ${isArabic ? 'arabic-text' : ''}`}
                  onClick={() => {
                    setClozePick(null);
                    setShowClozeHint(false);
                    setClozeIdx((i) => i + 1);
                  }}
                >
                  {isArabic ? 'الفراغ التالي ←' : 'Next Cloze →'}
                </button>
              </div>
            </div>
          ) : null}
        </section>
      ) : null}
    </div>
  );
};
