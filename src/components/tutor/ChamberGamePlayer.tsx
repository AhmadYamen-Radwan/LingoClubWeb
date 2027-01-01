import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Clock,
  Flame,
  Lightbulb,
  RotateCcw,
  Sparkles,
  Trophy,
  Volume2,
} from 'lucide-react';
import type { TutorGamePack } from '../../types/tutor';
import { useApp } from '../../context/AppContext';
import {
  buildBlitzQuestions,
  buildMatchBoard,
  buildMissingWordPrompts,
  computeGameAccuracyPct,
  computeGameRoundPoints,
  computeStreakMultiplier,
  createSeededRng,
  generateScrambleTiles,
  isMultiWordScramble,
  normalizeGameAnswer,
  shuffleItems,
  splitScrambleUnits,
  type ScrambleTile,
} from '../../utils/chamberGames';
import { submitChamberGameScore } from '../../services/tutorChamberService';
import { getTutorCopy } from './tutorCopy';

export interface ChamberGameLiveSyncProps {
  seed: number;
  endsAtMs: number;
  onProgress: (progress: {
    score: number;
    streak: number;
    bestStreak: number;
    correctCount: number;
    attemptCount: number;
    progress: number;
    totalSteps: number;
    finished: boolean;
  }) => void;
  hideExitActions?: boolean;
}

interface GameSummary {
  score: number;
  bestStreak: number;
  accuracyPct: number;
  timeTakenSec: number;
}

export const ChamberGamePlayer: React.FC<{
  chamberId: string;
  game: TutorGamePack;
  studentUid: string;
  studentName: string;
  isArabic: boolean;
  onExit: () => void;
  onScoreSaved: () => void;
  toast: (msg: string, kind?: 'info' | 'badge' | 'error') => void;
  liveSync?: ChamberGameLiveSyncProps;
}> = ({
  chamberId,
  game,
  studentUid,
  studentName,
  isArabic,
  onExit,
  onScoreSaved,
  toast,
  liveSync,
}) => {
  const copy = getTutorCopy(isArabic);
  const { sfx, triggerConfetti } = useApp();
  const BackIcon = isArabic ? ArrowRight : ArrowLeft;

  const [runSeed, setRunSeed] = useState(0);
  const [timeLeft, setTimeLeft] = useState(() =>
    liveSync?.endsAtMs
      ? Math.max(0, Math.ceil((liveSync.endsAtMs - Date.now()) / 1000))
      : game.timeLimitSec,
  );
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [attemptCount, setAttemptCount] = useState(0);
  const [summary, setSummary] = useState<GameSummary | null>(null);
  const [savingScore, setSavingScore] = useState(false);

  const startedAtRef = useRef<number>(Date.now());
  const finishedRef = useRef(false);
  const lastTickRef = useRef<number>(game.timeLimitSec);
  const pendingTimersRef = useRef<Set<number>>(new Set());

  const clearPendingTimers = useCallback(() => {
    for (const id of pendingTimersRef.current) {
      window.clearTimeout(id);
    }
    pendingTimersRef.current.clear();
  }, []);

  const scheduleTimeout = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      pendingTimersRef.current.delete(id);
      fn();
    }, ms);
    pendingTimersRef.current.add(id);
  }, []);

  useEffect(() => {
    return () => {
      clearPendingTimers();
    };
  }, [clearPendingTimers]);

  const liveSeed = liveSync?.seed;
  const activeRng = useCallback(
    () => (liveSeed ? createSeededRng(liveSeed + runSeed) : Math.random),
    [liveSeed, runSeed],
  );

  // VOCAB_MATCH state
  const matchBoard = useMemo(
    () => (game.gameKind === 'VOCAB_MATCH' ? buildMatchBoard(game.pairs, 8, activeRng()) : []),
    [game, activeRng],
  );
  const [selectedMatchId, setSelectedMatchId] = useState<string | null>(null);
  const [matchedPairs, setMatchedPairs] = useState<number[]>([]);
  const [mismatchIds, setMismatchIds] = useState<string[]>([]);

  // WORD_SCRAMBLE state
  const scrambleQueue = useMemo(
    () => (game.gameKind === 'WORD_SCRAMBLE' ? shuffleItems(game.pairs, activeRng()) : []),
    [game, activeRng],
  );
  const [scrambleIdx, setScrambleIdx] = useState(0);
  const currentScramblePair = scrambleQueue[scrambleIdx] || null;
  const [scramblePool, setScramblePool] = useState<ScrambleTile[]>([]);
  const [pickedTiles, setPickedTiles] = useState<ScrambleTile[]>([]);
  const [usedHint, setUsedHint] = useState(false);
  const [roundFeedback, setRoundFeedback] = useState<'NONE' | 'CORRECT' | 'WRONG'>('NONE');

  // SPEED_BLITZ state
  const blitzQuestions = useMemo(
    () => (game.gameKind === 'SPEED_BLITZ' ? buildBlitzQuestions(game.pairs, activeRng()) : []),
    [game, activeRng],
  );
  const [blitzIdx, setBlitzIdx] = useState(0);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);

  // MISSING_WORD state
  const missingPrompts = useMemo(
    () => (game.gameKind === 'MISSING_WORD' ? buildMissingWordPrompts(game.pairs, activeRng()) : []),
    [game, activeRng],
  );
  const [missingIdx, setMissingIdx] = useState(0);
  const [pickedMissingWord, setPickedMissingWord] = useState<string | null>(null);

  const totalSteps =
    game.gameKind === 'VOCAB_MATCH'
      ? Math.max(1, matchBoard.length / 2)
      : game.gameKind === 'WORD_SCRAMBLE'
      ? Math.max(1, scrambleQueue.length)
      : game.gameKind === 'SPEED_BLITZ'
      ? Math.max(1, blitzQuestions.length)
      : Math.max(1, missingPrompts.length);

  const completedSteps =
    game.gameKind === 'VOCAB_MATCH'
      ? matchedPairs.length
      : game.gameKind === 'WORD_SCRAMBLE'
      ? scrambleIdx
      : game.gameKind === 'SPEED_BLITZ'
      ? blitzIdx
      : missingIdx;

  const liveProgressRef = useRef(liveSync?.onProgress);
  useEffect(() => {
    liveProgressRef.current = liveSync?.onProgress;
  }, [liveSync?.onProgress]);

  const finishGame = useCallback(
    async (finalScore: number, finalBestStreak: number, finalCorrect: number, finalAttempts: number) => {
      if (finishedRef.current) return;
      finishedRef.current = true;
      const elapsedSec = Math.max(1, Math.min(game.timeLimitSec, Math.round((Date.now() - startedAtRef.current) / 1000)));
      const accuracyPct = computeGameAccuracyPct(finalCorrect, finalAttempts);
      setSummary({ score: finalScore, bestStreak: finalBestStreak, accuracyPct, timeTakenSec: elapsedSec });
      sfx.playFanfare();
      if (accuracyPct >= 70) triggerConfetti('MILESTONE');

      if (liveProgressRef.current) {
        liveProgressRef.current({
          score: finalScore,
          streak: 0,
          bestStreak: finalBestStreak,
          correctCount: finalCorrect,
          attemptCount: finalAttempts,
          progress: totalSteps,
          totalSteps,
          finished: true,
        });
      }

      setSavingScore(true);
      try {
        await submitChamberGameScore({
          chamberId,
          gameId: game.id,
          gameTitle: game.title,
          gameKind: game.gameKind,
          studentUid,
          studentName,
          score: finalScore,
          bestStreak: finalBestStreak,
          accuracyPct,
          timeTakenSec: elapsedSec,
        });
        toast(copy.scoreSaved, 'badge');
        onScoreSaved();
      } catch {
        toast(
          isArabic ? 'انتهت اللعبة ولكن تعذّر حفظ النتيجة.' : 'Round finished, but could not save score.',
          'error',
        );
      } finally {
        setSavingScore(false);
      }
    },
    [chamberId, game, studentUid, studentName, sfx, triggerConfetti, toast, copy.scoreSaved, onScoreSaved, isArabic, totalSteps],
  );

  // Report live multiplayer progress whenever score/progress updates
  useEffect(() => {
    if (!liveProgressRef.current || summary || finishedRef.current) return;
    if (attemptCount === 0 && completedSteps === 0 && score === 0) return;
    liveProgressRef.current({
      score,
      streak,
      bestStreak,
      correctCount,
      attemptCount,
      progress: completedSteps,
      totalSteps,
      finished: false,
    });
  }, [score, streak, bestStreak, correctCount, attemptCount, completedSteps, totalSteps, summary]);

  // Initialize scramble tiles whenever question changes
  useEffect(() => {
    if (game.gameKind !== 'WORD_SCRAMBLE' || !currentScramblePair) return;
    const rng = liveSeed ? createSeededRng(liveSeed + scrambleIdx * 97 + runSeed) : Math.random;
    setScramblePool(generateScrambleTiles(currentScramblePair.term, rng));
    setPickedTiles([]);
    setUsedHint(false);
    setRoundFeedback('NONE');
  }, [game.gameKind, currentScramblePair, runSeed, liveSeed, scrambleIdx]);

  // Countdown timer (synced to server endsAtMs in live multiplayer mode)
  const liveEndsAtMs = liveSync?.endsAtMs || 0;
  useEffect(() => {
    if (summary) return;
    const id = window.setInterval(() => {
      if (liveEndsAtMs > 0) {
        const next = Math.max(0, Math.ceil((liveEndsAtMs - Date.now()) / 1000));
        if (next <= 10 && next > 0 && next !== lastTickRef.current) {
          lastTickRef.current = next;
          sfx.playTick(next <= 5);
        }
        setTimeLeft(next);
      } else {
        setTimeLeft((prev) => {
          const next = Math.max(0, prev - 1);
          if (next <= 10 && next > 0 && next !== lastTickRef.current) {
            lastTickRef.current = next;
            sfx.playTick(next <= 5);
          }
          return next;
        });
      }
    }, liveEndsAtMs > 0 ? 500 : 1000);
    return () => window.clearInterval(id);
  }, [summary, sfx, liveEndsAtMs]);

  useEffect(() => {
    if (timeLeft === 0 && !summary && !finishedRef.current) {
      void finishGame(score, bestStreak, correctCount, attemptCount);
    }
  }, [timeLeft, summary, finishGame, score, bestStreak, correctCount, attemptCount]);

  const handleRestart = () => {
    clearPendingTimers();
    finishedRef.current = false;
    startedAtRef.current = Date.now();
    lastTickRef.current = game.timeLimitSec;
    setTimeLeft(game.timeLimitSec);
    setScore(0);
    setStreak(0);
    setBestStreak(0);
    setCorrectCount(0);
    setAttemptCount(0);
    setSummary(null);
    setSelectedMatchId(null);
    setMatchedPairs([]);
    setMismatchIds([]);
    setScrambleIdx(0);
    setBlitzIdx(0);
    setSelectedOption(null);
    setMissingIdx(0);
    setPickedMissingWord(null);
    setRoundFeedback('NONE');
    setRunSeed((n) => n + 1);
  };

  const progressPct = Math.min(100, Math.round((completedSteps / totalSteps) * 100));
  const multiplier = computeStreakMultiplier(streak);
  const isUrgent = timeLeft <= 10 && !summary;

  // --- Mode 1: VOCAB_MATCH ---
  const handleMatchCardClick = (cardId: string) => {
    if (summary || mismatchIds.length > 0) return;
    const card = matchBoard.find((c) => c.id === cardId);
    if (!card || matchedPairs.includes(card.pairIndex)) return;
    if (selectedMatchId === cardId) {
      setSelectedMatchId(null);
      return;
    }
    if (!selectedMatchId) {
      sfx.playClick();
      setSelectedMatchId(cardId);
      return;
    }
    const prev = matchBoard.find((c) => c.id === selectedMatchId);
    if (!prev) {
      setSelectedMatchId(cardId);
      return;
    }
    const nextAttempts = attemptCount + 1;
    setAttemptCount(nextAttempts);

    if (prev.pairIndex === card.pairIndex && prev.side !== card.side) {
      const nextStreak = streak + 1;
      const nextBest = Math.max(bestStreak, nextStreak);
      const pts = computeGameRoundPoints({
        basePoints: 120,
        streak: nextStreak,
        remainingRatio: timeLeft / Math.max(1, game.timeLimitSec),
      });
      const nextScore = score + pts;
      const nextCorrect = correctCount + 1;
      const nextMatched = [...matchedPairs, card.pairIndex];

      setStreak(nextStreak);
      setBestStreak(nextBest);
      setScore(nextScore);
      setCorrectCount(nextCorrect);
      setMatchedPairs(nextMatched);
      setSelectedMatchId(null);
      sfx.playCorrect();

      if (nextMatched.length >= matchBoard.length / 2) {
        scheduleTimeout(() => {
          void finishGame(nextScore, nextBest, nextCorrect, nextAttempts);
        }, 320);
      }
    } else {
      setStreak(0);
      setMismatchIds([prev.id, card.id]);
      sfx.playIncorrect();
      scheduleTimeout(() => {
        setMismatchIds([]);
        setSelectedMatchId(null);
      }, 420);
    }
  };

  // --- Mode 2: WORD_SCRAMBLE ---
  const handlePickScrambleTile = (tile: ScrambleTile) => {
    if (roundFeedback !== 'NONE') return;
    sfx.playClick();
    setScramblePool((prev) => prev.filter((t) => t.id !== tile.id));
    setPickedTiles((prev) => [...prev, tile]);
  };

  const handleUnpickScrambleTile = (tile: ScrambleTile) => {
    if (roundFeedback !== 'NONE') return;
    setPickedTiles((prev) => prev.filter((t) => t.id !== tile.id));
    setScramblePool((prev) => [...prev, tile]);
  };

  const handleScrambleHint = () => {
    if (!currentScramblePair || roundFeedback !== 'NONE') return;
    const units = splitScrambleUnits(currentScramblePair.term);
    const nextExpected = units[pickedTiles.length];
    if (!nextExpected) return;
    const found = scramblePool.find((t) => t.char === nextExpected);
    if (!found) return;
    setUsedHint(true);
    handlePickScrambleTile(found);
  };

  const handleCheckScramble = () => {
    if (!currentScramblePair || roundFeedback !== 'NONE' || pickedTiles.length === 0) return;
    const joiner = isMultiWordScramble(currentScramblePair.term) ? ' ' : '';
    const built = normalizeGameAnswer(pickedTiles.map((t) => t.char).join(joiner));
    const target = normalizeGameAnswer(currentScramblePair.term.replace(/\s+/g, joiner));
    const nextAttempts = attemptCount + 1;
    setAttemptCount(nextAttempts);

    if (built === target) {
      const nextStreak = streak + 1;
      const nextBest = Math.max(bestStreak, nextStreak);
      const pts = computeGameRoundPoints({
        basePoints: 130,
        streak: nextStreak,
        usedHint,
        remainingRatio: timeLeft / Math.max(1, game.timeLimitSec),
      });
      const nextScore = score + pts;
      const nextCorrect = correctCount + 1;
      setStreak(nextStreak);
      setBestStreak(nextBest);
      setScore(nextScore);
      setCorrectCount(nextCorrect);
      setRoundFeedback('CORRECT');
      sfx.playCorrect();
      scheduleTimeout(() => {
        if (scrambleIdx + 1 >= scrambleQueue.length) {
          void finishGame(nextScore, nextBest, nextCorrect, nextAttempts);
        } else {
          setScrambleIdx((i) => i + 1);
        }
      }, 650);
    } else {
      setStreak(0);
      setRoundFeedback('WRONG');
      sfx.playIncorrect();
      scheduleTimeout(() => setRoundFeedback('NONE'), 600);
    }
  };

  const handleSkipScramble = () => {
    setStreak(0);
    setAttemptCount((a) => a + 1);
    if (scrambleIdx + 1 >= scrambleQueue.length) {
      void finishGame(score, bestStreak, correctCount, attemptCount + 1);
    } else {
      setScrambleIdx((i) => i + 1);
    }
  };

  // --- Mode 3: SPEED_BLITZ ---
  const handleBlitzAnswer = (optIndex: number) => {
    const q = blitzQuestions[blitzIdx];
    if (!q || selectedOption !== null) return;
    setSelectedOption(optIndex);
    const nextAttempts = attemptCount + 1;
    setAttemptCount(nextAttempts);

    let nextScore = score;
    let nextCorrect = correctCount;
    let nextStreak = streak;
    let nextBest = bestStreak;

    if (optIndex === q.correctIndex) {
      nextStreak = streak + 1;
      nextBest = Math.max(bestStreak, nextStreak);
      nextCorrect = correctCount + 1;
      nextScore =
        score +
        computeGameRoundPoints({
          basePoints: 100,
          streak: nextStreak,
          remainingRatio: timeLeft / Math.max(1, game.timeLimitSec),
        });
      setStreak(nextStreak);
      setBestStreak(nextBest);
      setCorrectCount(nextCorrect);
      setScore(nextScore);
      sfx.playCorrect();
    } else {
      setStreak(0);
      sfx.playIncorrect();
    }

    scheduleTimeout(() => {
      setSelectedOption(null);
      if (blitzIdx + 1 >= blitzQuestions.length) {
        void finishGame(nextScore, nextBest, nextCorrect, nextAttempts);
      } else {
        setBlitzIdx((i) => i + 1);
      }
    }, 520);
  };

  // --- Mode 4: MISSING_WORD ---
  const handleMissingWordPick = (choice: string) => {
    const p = missingPrompts[missingIdx];
    if (!p || pickedMissingWord !== null) return;
    setPickedMissingWord(choice);
    const nextAttempts = attemptCount + 1;
    setAttemptCount(nextAttempts);

    let nextScore = score;
    let nextCorrect = correctCount;
    let nextStreak = streak;
    let nextBest = bestStreak;

    if (normalizeGameAnswer(choice) === normalizeGameAnswer(p.answer)) {
      nextStreak = streak + 1;
      nextBest = Math.max(bestStreak, nextStreak);
      nextCorrect = correctCount + 1;
      nextScore =
        score +
        computeGameRoundPoints({
          basePoints: 120,
          streak: nextStreak,
          remainingRatio: timeLeft / Math.max(1, game.timeLimitSec),
        });
      setStreak(nextStreak);
      setBestStreak(nextBest);
      setCorrectCount(nextCorrect);
      setScore(nextScore);
      sfx.playCorrect();
    } else {
      setStreak(0);
      sfx.playIncorrect();
    }

    scheduleTimeout(() => {
      setPickedMissingWord(null);
      if (missingIdx + 1 >= missingPrompts.length) {
        void finishGame(nextScore, nextBest, nextCorrect, nextAttempts);
      } else {
        setMissingIdx((i) => i + 1);
      }
    }, 650);
  };

  const speakPrompt = (text: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window) || !text.trim()) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = /[\u0600-\u06FF]/.test(text) ? 'ar-SA' : 'en-US';
      window.speechSynthesis.speak(utter);
    } catch {
      // Ignore unavailable synthesis engine
    }
  };

  // Summary view
  if (summary) {
    return (
      <div className="card tutor-game-summary stack-md" dir={isArabic ? 'rtl' : 'ltr'} data-testid="chamber-game-summary">
        <div className="stack-xs" style={{ textAlign: 'center', alignItems: 'center' }}>
          <div className="tutor-game-trophy">
            <Trophy size={30} />
          </div>
          <h3 className="display-title" style={{ margin: 0, fontSize: '1.45rem' }} dir="auto">
            {game.title}
          </h3>
          <span className="xs muted">{copy.gameKinds[game.gameKind].title}</span>
        </div>

        <div className="tutor-kpi-grid tutor-kpi-grid--4">
          <div className="tutor-kpi-card">
            <span className="xs muted">{copy.scoreLabel}</span>
            <strong className="tutor-kpi-value mono tabular-nums">{summary.score}</strong>
          </div>
          <div className="tutor-kpi-card">
            <span className="xs muted">{copy.accuracyLabel}</span>
            <strong className="tutor-kpi-value mono tabular-nums">{summary.accuracyPct}%</strong>
          </div>
          <div className="tutor-kpi-card">
            <span className="xs muted">{copy.streakLabel}</span>
            <strong className="tutor-kpi-value mono tabular-nums">{summary.bestStreak}</strong>
          </div>
          <div className="tutor-kpi-card">
            <span className="xs muted">{copy.timeTakenLabel}</span>
            <strong className="tutor-kpi-value mono tabular-nums">
              <bdi dir="ltr">{summary.timeTakenSec}s</bdi>
            </strong>
          </div>
        </div>

        {savingScore ? (
          <span className="xs muted" style={{ textAlign: 'center' }}>
            {isArabic ? 'جارٍ حفظ النتيجة...' : 'Saving score...'}
          </span>
        ) : null}

        {!liveSync?.hideExitActions ? (
          <div className="row" style={{ gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-outline" onClick={onExit}>
              <BackIcon size={15} />
              <span>{copy.backToGames}</span>
            </button>
            <button type="button" className="btn btn-primary" data-testid="game-play-again-btn" onClick={handleRestart}>
              <RotateCcw size={15} />
              <span>{copy.playAgain}</span>
            </button>
          </div>
        ) : (
          <span className="xs muted" style={{ textAlign: 'center' }}>
            {isArabic
              ? 'أنهيت جولتك! تابع الترتيب المباشر في الأعلى حتى ينتهي الجميع.'
              : 'Round complete! Watch the live standings above as classmates finish.'}
          </span>
        )}
      </div>
    );
  }

  return (
    <div className="card tutor-game-stage stack-md" dir={isArabic ? 'rtl' : 'ltr'} data-testid="chamber-game-player">
      {/* Top HUD */}
      <div className="row-between" style={{ gap: 8, flexWrap: 'wrap' }}>
        {!liveSync?.hideExitActions ? (
          <button type="button" className="btn btn-outline" style={{ minHeight: 40 }} onClick={onExit}>
            <BackIcon size={15} />
            <span>{copy.backToGames}</span>
          </button>
        ) : (
          <span className="badge-pill" style={{ background: 'var(--accent-soft)', color: 'var(--on-accent-soft)' }}>
            {copy.gameKinds[game.gameKind].title}
          </span>
        )}

        <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <span className="badge-pill" style={{ background: 'var(--primary-soft)', color: 'var(--primary)' }}>
            <Sparkles size={13} />
            <bdi dir="ltr" className="mono tabular-nums">{score}</bdi>
          </span>
          {streak >= 2 ? (
            <span className="badge-pill" style={{ background: 'var(--accent-soft)', color: 'var(--on-accent-soft)' }}>
              <Flame size={13} />
              <bdi dir="ltr" className="mono tabular-nums">{streak} · x{multiplier}</bdi>
            </span>
          ) : null}
          <span className={`tutor-game-timer${isUrgent ? ' is-urgent' : ''}`}>
            <Clock size={14} />
            <bdi dir="ltr" className="mono tabular-nums">{timeLeft}s</bdi>
          </span>
        </div>
      </div>

      {/* Title & progress bar */}
      <div className="stack-xs" style={{ gap: 6 }}>
        <div className="row-between" style={{ gap: 8, alignItems: 'baseline' }}>
          <strong className="small" dir="auto" style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{game.title}</strong>
          <span className="xs muted mono tabular-nums" style={{ flexShrink: 0 }}>
            {completedSteps}/{totalSteps}
          </span>
        </div>
        <div
          className="tutor-game-progress"
          role="progressbar"
          aria-valuenow={progressPct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={copy.roundProgress}
        >
          <div className="tutor-game-progress-fill" style={{ width: `${progressPct}%` }} />
        </div>
      </div>

      {/* Mode 1: VOCAB_MATCH */}
      {game.gameKind === 'VOCAB_MATCH' ? (
        <div className="tutor-match-grid" data-testid="game-match-grid">
          {matchBoard.map((card) => {
            const isMatched = matchedPairs.includes(card.pairIndex);
            const isSelected = selectedMatchId === card.id;
            const isMismatch = mismatchIds.includes(card.id);
            return (
              <button
                key={card.id}
                type="button"
                disabled={isMatched}
                className={`tutor-match-card${card.side === 'TERM' ? ' is-term' : ' is-clue'}${isSelected ? ' is-selected' : ''}${isMatched ? ' is-matched' : ''}${isMismatch ? ' is-wrong' : ''}`}
                onClick={() => handleMatchCardClick(card.id)}
              >
                <span className="tutor-match-label">
                  {card.side === 'TERM'
                    ? isArabic ? 'كلمة' : 'Term'
                    : isArabic ? 'معنى' : 'Clue'}
                </span>
                <span className="small strong" dir="auto">{card.text}</span>
              </button>
            );
          })}
        </div>
      ) : null}

      {/* Mode 2: WORD_SCRAMBLE */}
      {game.gameKind === 'WORD_SCRAMBLE' && currentScramblePair ? (
        <div className="stack-md" data-testid="game-scramble-stage">
          <div className="surface-soft stack-xs" style={{ padding: 16, borderRadius: 16, textAlign: 'center' }}>
            <span className="xs muted">{isArabic ? 'التلميح' : 'Clue'}</span>
            <strong className="card-title" style={{ margin: 0 }} dir="auto">
              {currentScramblePair.clue}
            </strong>
            <button
              type="button"
              className="btn-icon"
              aria-label={isArabic ? 'نطق الكلمة' : 'Pronounce term'}
              style={{ alignSelf: 'center', marginTop: 4 }}
              onClick={() => speakPrompt(currentScramblePair.term)}
            >
              <Volume2 size={18} />
            </button>
          </div>

          <div
            className={`tutor-scramble-slots${roundFeedback === 'CORRECT' ? ' is-correct' : roundFeedback === 'WRONG' ? ' is-wrong' : ''}`}
            dir="auto"
          >
            {pickedTiles.length === 0 ? (
              <span className="xs muted">
                {isArabic ? 'اضغط على الحروف بالترتيب الصحيح' : 'Tap tiles below to build the word'}
              </span>
            ) : (
              pickedTiles.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className="tutor-scramble-tile is-picked"
                  onClick={() => handleUnpickScrambleTile(t)}
                >
                  {t.char}
                </button>
              ))
            )}
          </div>

          <div className="tutor-scramble-pool" dir="auto">
            {scramblePool.map((t) => (
              <button
                key={t.id}
                type="button"
                className="tutor-scramble-tile"
                onClick={() => handlePickScrambleTile(t)}
              >
                {t.char}
              </button>
            ))}
          </div>

          <div className="row" style={{ gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-outline" onClick={handleScrambleHint} disabled={roundFeedback !== 'NONE'}>
              <Lightbulb size={15} />
              <span>{copy.hintLabel}</span>
            </button>
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => {
                setScramblePool((prev) => [...prev, ...pickedTiles]);
                setPickedTiles([]);
              }}
              disabled={pickedTiles.length === 0 || roundFeedback !== 'NONE'}
            >
              {copy.clearLabel}
            </button>
            <button type="button" className="btn btn-outline" onClick={handleSkipScramble} disabled={roundFeedback !== 'NONE'}>
              {copy.skipLabel}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              data-testid="scramble-check-btn"
              onClick={handleCheckScramble}
              disabled={pickedTiles.length === 0 || roundFeedback !== 'NONE'}
            >
              {copy.checkLabel}
            </button>
          </div>
        </div>
      ) : null}

      {/* Mode 3: SPEED_BLITZ */}
      {game.gameKind === 'SPEED_BLITZ' && blitzQuestions[blitzIdx] ? (
        <div className="stack-md" data-testid="game-blitz-stage">
          {(() => {
            const q = blitzQuestions[blitzIdx];
            return (
              <>
                <div className="surface-soft stack-xs" style={{ padding: 20, borderRadius: 16, textAlign: 'center' }}>
                  <span className="xs muted">
                    {q.promptSide === 'TERM'
                      ? isArabic ? 'اختر المعنى الصحيح' : 'Pick the matching clue'
                      : isArabic ? 'اختر الكلمة الصحيحة' : 'Pick the matching word'}
                  </span>
                  <strong className="display-title" style={{ margin: 0, fontSize: '1.35rem' }} dir="auto">
                    {q.prompt}
                  </strong>
                  <button
                    type="button"
                    className="btn-icon"
                    aria-label={isArabic ? 'استمع' : 'Listen'}
                    style={{ alignSelf: 'center' }}
                    onClick={() => speakPrompt(q.prompt)}
                  >
                    <Volume2 size={18} />
                  </button>
                </div>

                <div className="grid-2" style={{ gap: 10 }}>
                  {q.options.map((opt, idx) => {
                    const isPicked = selectedOption === idx;
                    const isCorrect = idx === q.correctIndex;
                    const stateClass =
                      selectedOption === null
                        ? ''
                        : isCorrect
                        ? ' is-correct'
                        : isPicked
                        ? ' is-wrong'
                        : '';
                    return (
                      <button
                        key={`${q.id}_${idx}`}
                        type="button"
                        disabled={selectedOption !== null}
                        className={`tutor-game-choice${stateClass}`}
                        onClick={() => handleBlitzAnswer(idx)}
                      >
                        <span dir="auto">{opt}</span>
                      </button>
                    );
                  })}
                </div>
              </>
            );
          })()}
        </div>
      ) : null}

      {/* Mode 4: MISSING_WORD */}
      {game.gameKind === 'MISSING_WORD' && missingPrompts[missingIdx] ? (
        <div className="stack-md" data-testid="game-missing-word-stage">
          {(() => {
            const p = missingPrompts[missingIdx];
            return (
              <>
                <div className="surface-soft stack-sm" style={{ padding: 20, borderRadius: 16, textAlign: 'center' }}>
                  <span className="xs muted">
                    {p.usedExample
                      ? isArabic ? 'أكمل الجملة بالكلمة الصحيحة' : 'Complete the sentence'
                      : isArabic ? 'اختر الكلمة المطابقة للمعنى' : 'Choose the word matching this clue'}
                  </span>
                  <p className="card-title" style={{ margin: 0, lineHeight: 1.7 }} dir="auto">
                    {p.usedExample ? (
                      <>
                        {p.before}{' '}
                        <span className="tutor-blank-pill">
                          {pickedMissingWord ? pickedMissingWord : '_____'}
                        </span>{' '}
                        {p.after}
                      </>
                    ) : (
                      p.before
                    )}
                  </p>
                  {p.usedExample ? (
                    <span className="xs muted" dir="auto">({p.clue})</span>
                  ) : null}
                </div>

                <div className="grid-2" style={{ gap: 10 }}>
                  {p.options.map((choice) => {
                    const isPicked = pickedMissingWord === choice;
                    const isRight = normalizeGameAnswer(choice) === normalizeGameAnswer(p.answer);
                    const stateClass =
                      pickedMissingWord === null
                        ? ''
                        : isRight
                        ? ' is-correct'
                        : isPicked
                        ? ' is-wrong'
                        : '';
                    return (
                      <button
                        key={`${p.id}_${choice}`}
                        type="button"
                        disabled={pickedMissingWord !== null}
                        className={`tutor-game-choice${stateClass}`}
                        onClick={() => handleMissingWordPick(choice)}
                      >
                        <span dir="auto">{choice}</span>
                      </button>
                    );
                  })}
                </div>
              </>
            );
          })()}
        </div>
      ) : null}
    </div>
  );
};
