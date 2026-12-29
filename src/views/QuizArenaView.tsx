import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityType,
  DifficultyLevel,
  QuizPack,
  QuizQuestion,
  QuizQuestionType,
  RoomStatus,
} from '../types';
import { useApp } from '../context/AppContext';
import { useSound } from '../hooks/useSound';
import { useSoundEffects } from '../hooks/useSoundEffects';
import { ARABIC_QUIZ_PACKS, QUIZ_PACKS } from '../data/curatedContent';
import { DIFFICULTY_CONFIG } from '../utils/constants';
import {
  annotateStandingsMomentum,
  buildRevealLeaderboardStandings,
  buildSoloBlitzStandings,
  computeAdaptiveDifficulty,
  computeAnswerDistribution,
  computeLiveQuestionRemainingSec,
  computeLiveQuestionRemainingSecPrecise,
  computeQuizPointsForQuestion,
  computeQuizStreakBonus,
  convertQuizToFlashcardDeck,
  evaluateLiveRoomAutoReveal,
  evaluateStorylineSlideReadiness,
  evaluateTypeAnswer,
  getQuestionType,
  isPollQuestion,
  isSlideQuestion,
  isTypeAnswerQuestion,
  prepareDynamicQuizQuestions,
  resolveQuestionLimitSec,
  sanitizeMediaUrl,
  summarizeTypeAnswerResponses,
} from '../utils/quizLogic';
import { formatRoomErrorMessage } from '../utils/roomAccess';
import { extractRoomCodeFromError, isPermissionDeniedError } from '../utils/studyChallenges';
import { RequestAccessModal } from '../components/RequestAccessModal';
import { QuizHubControls } from '../components/quiz/QuizHubControls';
import { SoloBlitzStage, type SoloBlitzRunState } from '../components/quiz/SoloBlitzStage';
import {
  buildMissedQuestionsQuizPack,
  pickSmartFiftyFiftyIndices,
} from '../utils/quizArenaInsights';
import { isGenericVisitorName } from '../utils/visitorTracking';
import { resolveTextDirection } from '../utils/gameLogic';
import {
  shouldCelebrateLiveQuizRound,
  shouldCelebrateSoloQuizAction,
} from '../utils/confetti';
import { downloadQuizCsv, parseKahootCsv } from '../services/csvQuiz';
import { AppHeroBanner } from '../components/CefrBadge';
import { QuizGeneratorCard } from '../components/QuizGeneratorCard';
const QuizEditorStudio = React.lazy(() =>
  import('../components/QuizEditorStudio').then((m) => ({ default: m.QuizEditorStudio })),
);
import {
  buildQuizRecapCsv,
  buildQuizRecapText,
  downloadRecapCsv,
  RecapStandingRow,
  slugifyRecapFilename,
} from '../utils/sessionRecap';
import { stripRichTextFormatting } from '../utils/richText';
import { QuizPodiumPhase, QuizRevealPhase } from '../components/quiz/QuizRevealAndPodium';
import { QuizRoomBanner } from '../components/quiz/QuizRoomBanner';
import { QuizRoomSidebar } from '../components/quiz/QuizRoomSidebar';
import {
  QuizLobbyPanel,
  QuizQuestionPanel,
} from '../components/quiz/QuizLobbyAndQuestionPanels';

const KAHOOT_SHAPES = ['▲', '◆', '●', '■'];

const TYPE_META: Record<QuizQuestionType, { label: string; icon: string; badgeClass: string }> = {
  SLIDE: { label: 'Teaching Slide', icon: '🖼️', badgeClass: 'quiz-type-badge-slide' },
  MULTIPLE_CHOICE: { label: 'Multiple Choice', icon: '🟦', badgeClass: 'quiz-type-badge-mcq' },
  TRUE_FALSE: { label: 'True / False', icon: '⚖️', badgeClass: 'quiz-type-badge-tf' },
  TYPE_ANSWER: { label: 'Type Answer', icon: '⌨️', badgeClass: 'quiz-type-badge-type' },
  POLL: { label: 'Live Poll', icon: '📊', badgeClass: 'quiz-type-badge-poll' },
};

type SoloRunState = SoloBlitzRunState;



export const QuizArenaView: React.FC = () => {
  const {
    profile,
    customQuizzes,
    globalScores,
    saveCustomQuiz,
    saveCustomDeck,
    deleteCustomQuiz,
    navigate,
    awardActivity,
    recordMistake,
    isOfflineMode,
    currentUid,
    signInWithGoogle,
    roomSession,
    cloudQuizRooms,
    hostRoom,
    connectLocalQuizRoomToCloud,
    joinRoomByPin,
    leaveRoom,
    advanceRoomPhase,
    toggleRoomPause,
    toggleRoomLock,
    kickRoomPlayer,
    syncQuizRoomNow,
    extendRoomTimer,
    submitRoomAnswer,
    sendRoomChatMessage,
    deleteRoomChatMessage,
    toast,
    sfx,
    triggerConfetti,
    isArabic,
    uiStrings,
  } = useApp();
  const { play } = useSound();
  const { playEvent: playEffect, muted: sfxMuted } = useSoundEffects();

  const [tab, setTab] = useState<'EN' | 'AR' | 'CUSTOM'>('EN');
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'STORYLINE' | 'SLIDES' | 'TYPE' | 'POLL' | 'ILLUSTRATED'>('ALL');
  const [difficulty, setDifficulty] = useState<DifficultyLevel>(DifficultyLevel.MEDIUM);
  const [soloRun, setSoloRun] = useState<SoloRunState | null>(null);
  const soloQuestionStartedAtRef = useRef<number>(0);
  const soloPausedAtRef = useRef<number>(0);
  const soloPausedAccumulatedMsRef = useRef<number>(0);
  const [soloTypedAnswer, setSoloTypedAnswer] = useState('');
  const [roomTypedAnswer, setRoomTypedAnswer] = useState('');

  // Full-page Quiz Studio & Cloud Sign-In Prompt state
  const [builderOpen, setBuilderOpen] = useState(false);
  const [builderPack, setBuilderPack] = useState<QuizPack | null>(null);
  const openQuizStudio = (pack: QuizPack | null) => {
    setBuilderPack(pack);
    setBuilderOpen(true);
    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };
  const [cloudPromptAction, setCloudPromptAction] = useState<{
    kind: 'HOST' | 'JOIN' | 'BRIDGE';
    pack?: QuizPack;
  } | null>(null);
  const [signingInCloud, setSigningInCloud] = useState(false);
  const [bridgingCloud, setBridgingCloud] = useState(false);

  // Join form
  const [joinPin, setJoinPin] = useState('');
  const [joinNick, setJoinNick] = useState(
    !isGenericVisitorName(profile.displayName) ? profile.displayName : ''
  );
  const [joinColor, setJoinColor] = useState('INDIGO');
  const [joining, setJoining] = useState(false);
  const [permissionError, setPermissionError] = useState<{ roomCode: string; message: string } | null>(null);
  const [requestAccessOpen, setRequestAccessOpen] = useState(false);

  useEffect(() => {
    if (profile.displayName && !isGenericVisitorName(profile.displayName)) {
      setJoinNick((prev) =>
        !prev || isGenericVisitorName(prev) ? profile.displayName : prev
      );
    }
  }, [profile.displayName]);

  // Room chat, PIN copy & WhatsApp Stickers
  const [roomChatText, setRoomChatText] = useState('');
  const [sendingRoomChat, setSendingRoomChat] = useState(false);
  const [showRoomStickers, setShowRoomStickers] = useState(false);
  const [copiedPin, setCopiedPin] = useState(false);
  const [confirmKickUid, setConfirmKickUid] = useState<string | null>(null);
  const [hostManageOpen, setHostManageOpen] = useState(false);
  const [syncingRoom, setSyncingRoom] = useState(false);
  const [roomTimeLeft, setRoomTimeLeft] = useState<number>(20);
  const csvInputRef = useRef<HTMLInputElement | null>(null);
  const roomChatFeedRef = useRef<HTMLDivElement | null>(null);
  const roomChatInputRef = useRef<HTMLInputElement | null>(null);
  const rankHistoryRef = useRef<{
    roomCode: string;
    ranksByQuestion: Record<number, Record<string, number>>;
  }>({ roomCode: '', ranksByQuestion: {} });

  useEffect(() => {
    if (!confirmKickUid) return;
    const timer = window.setTimeout(() => setConfirmKickUid(null), 3500);
    return () => window.clearTimeout(timer);
  }, [confirmKickUid]);

  const mapStandingsToRecapRows = (
    list: Array<{
      rank: number;
      nickname: string;
      score: number;
      accuracyPct?: number;
      streak?: number;
      bestStreak?: number;
      correctCount?: number;
    }>
  ): RecapStandingRow[] =>
    list.map((s) => ({
      rank: s.rank,
      name: s.nickname,
      score: s.score,
      accuracyPct: s.accuracyPct,
      streak: s.streak,
      bestStreak: s.bestStreak,
      correctCount: s.correctCount,
    }));

  const handleCopyRecapText = async (title: string, roomCode: string | null, rows: RecapStandingRow[]) => {
    const text = buildQuizRecapText({ title, roomCode, standings: rows, isArabic });
    try {
      await navigator.clipboard.writeText(text);
      toast(isArabic ? 'تم نسخ ملخص النتائج!' : 'Session recap copied!', 'info');
    } catch {
      toast(isArabic ? 'تعذّر النسخ التلقائي.' : 'Could not copy recap automatically.', 'error');
    }
  };

  const handleShareRecap = async (title: string, roomCode: string | null, rows: RecapStandingRow[]) => {
    const text = buildQuizRecapText({ title, roomCode, standings: rows, isArabic });
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: isArabic ? `نتائج ${title}` : `${title} Recap`,
          text,
        });
        return;
      } catch {
        // User cancelled or share failed; fall through to clipboard
      }
    }
    await handleCopyRecapText(title, roomCode, rows);
  };

  const handleExportRecapCsv = (title: string, roomCode: string | null, rows: RecapStandingRow[]) => {
    const csv = buildQuizRecapCsv(rows);
    const filename = slugifyRecapFilename(title, roomCode);
    const ok = downloadRecapCsv(filename, csv);
    if (ok) {
      toast(isArabic ? 'تم تنزيل ملف CSV للنتائج!' : 'Downloaded session recap CSV!', 'info');
    } else {
      toast(isArabic ? 'تعذّر تنزيل الملف.' : 'Could not download CSV recap.', 'error');
    }
  };

  useEffect(() => {
    try {
      const intent = window.sessionStorage?.getItem('lingoclub_open_quiz_studio');
      if (!intent) return;
      window.sessionStorage.removeItem('lingoclub_open_quiz_studio');
      if (intent === 'new') {
        setBuilderPack(null);
        setBuilderOpen(true);
      } else if (intent === 'custom') {
        setTab('CUSTOM');
      }
    } catch {
      // Ignore sessionStorage errors
    }
  }, []);

  const soloIndex = soloRun?.index;
  const soloRevealed = soloRun?.revealed;
  const soloFinished = soloRun?.finished;
  const soloPaused = Boolean(soloRun?.paused);
  const soloCurrentQ = soloRun ? soloRun.quiz.questions[soloRun.index] : undefined;
  const soloIsSlide = isSlideQuestion(soloCurrentQ);

  // Live solo countdown (skipped cleanly on untimed Teaching Slides or when paused)
  useEffect(() => {
    if (soloIndex === undefined || soloRevealed || soloFinished || soloIsSlide || soloPaused) return;
    const timer = window.setInterval(() => {
      setSoloRun((prev) => {
        if (!prev || prev.revealed || prev.finished || prev.paused) return prev;
        if (isSlideQuestion(prev.quiz.questions[prev.index])) return prev;
        if (prev.timeRemaining <= 1) {
          if (!sfxMuted) playEffect('answer-reveal');
          return {
            ...prev,
            timeRemaining: 0,
            revealed: true,
            lastPointsEarned: 0,
            lastCorrect: false,
            streak: 0,
            missedIndices: Array.from(new Set([...(prev.missedIndices || []), prev.index])),
          };
        }
        if (prev.timeRemaining <= 5) {
          sfx.playTick();
        }
        return { ...prev, timeRemaining: prev.timeRemaining - 1 };
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [playEffect, sfx, sfxMuted, soloFinished, soloIndex, soloIsSlide, soloPaused, soloRevealed]);

  const loggedTimeoutKeyRef = useRef<string>('');
  useEffect(() => {
    if (!soloRun || !soloRun.revealed || soloRun.lastCorrect || soloRun.selectedOption !== null || soloRun.finished) {
      return;
    }
    const q = soloRun.quiz.questions[soloRun.index];
    if (!q || isSlideQuestion(q) || isPollQuestion(q)) return;
    const key = `${soloRun.quiz.id}_${soloRun.index}`;
    if (loggedTimeoutKeyRef.current === key) return;
    loggedTimeoutKeyRef.current = key;
    recordMistake({
      source: 'QUIZ',
      prompt: stripRichTextFormatting(q.prompt),
      correctAnswer: stripRichTextFormatting(q.acceptedAnswers?.[0] || q.options[Number(q.correctIndex)] || ''),
      userAnswer: 'Time expired',
      explanation: stripRichTextFormatting(q.tip || `Quiz: ${soloRun.quiz.title}`),
      cefrLevel: String(soloRun.quiz.cefrLevel),
    });
  }, [recordMistake, soloRun]);

  const roomStatus = roomSession?.room?.status;
  const roomQuestionIndex = roomSession?.room?.currentQuestionIndex ?? 0;
  const roomQuestionStartedAtMs = roomSession?.room?.questionStartedAtMs;
  const roomPaused = Boolean(roomSession?.room?.paused);
  const roomPausedRemainingSec = roomSession?.room?.pausedRemainingSec;
  const roomCurrentQuestion = roomSession?.room?.questions[roomQuestionIndex];
  const roomMsgCount = roomSession?.roomMessages?.length ?? 0;

  useEffect(() => {
    setRoomTypedAnswer('');
  }, [roomQuestionIndex, roomSession?.roomCode]);

  useEffect(() => {
    if (!roomChatFeedRef.current) return;
    roomChatFeedRef.current.scrollTop = roomChatFeedRef.current.scrollHeight;
  }, [roomMsgCount, roomSession?.roomCode]);

  // Live room question countdown clock (supports Pause / Resume / +10s sync)
  useEffect(() => {
    if (roomStatus !== RoomStatus.QUESTION) return;
    if (isSlideQuestion(roomCurrentQuestion)) {
      setRoomTimeLeft((prev) => (prev === 0 ? prev : 0));
      return;
    }
    const limit = Math.max(5, resolveQuestionLimitSec(roomCurrentQuestion, DifficultyLevel.MEDIUM));
    const update = () => {
      const next = computeLiveQuestionRemainingSec({
        limitSec: limit,
        questionStartedAtMs: roomQuestionStartedAtMs,
        paused: roomPaused,
        pausedRemainingSec: roomPausedRemainingSec,
      });
      setRoomTimeLeft((prev) => (prev === next ? prev : next));
    };
    update();
    if (roomPaused) return;
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') update();
    };
    window.addEventListener('focus', update);
    window.addEventListener('pageshow', update);
    document.addEventListener('visibilitychange', handleVisibility);
    const id = window.setInterval(update, 400);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('focus', update);
      window.removeEventListener('pageshow', update);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [roomCurrentQuestion, roomPaused, roomPausedRemainingSec, roomQuestionStartedAtMs, roomStatus]);

  // Host auto-reveal: triggers automatically on question timeout OR as soon as every contender answers
  const autoRevealTriggeredKeyRef = useRef<string>('');
  const celebratedRoomRoundsRef = useRef<Set<string>>(new Set());
  const allAnsweredTimeoutRef = useRef<number | undefined>(undefined);
  const evaluateAutoRevealRef = useRef<() => void>(() => {});
  const roomPlayersList = useMemo(() => roomSession?.players || [], [roomSession?.players]);
  const roomLeaderboardList = useMemo(
    () => roomSession?.room?.leaderboard || [],
    [roomSession?.room?.leaderboard]
  );
  const roomCodeForEffect = roomSession?.roomCode || '';
  const isHostForEffect = Boolean(roomSession?.isHost);
  const amIJoinedPlayerForEffect = useMemo(
    () => roomPlayersList.some((p) => (p.playerUid || p.uid) === currentUid),
    [currentUid, roomPlayersList]
  );
  const revealStandingsForEffect = useMemo(() => {
    if (roomStatus !== RoomStatus.REVEAL && roomStatus !== RoomStatus.PODIUM) return [];
    const base = buildRevealLeaderboardStandings(
      roomPlayersList,
      roomLeaderboardList,
      roomQuestionIndex,
      currentUid
    );
    const history =
      rankHistoryRef.current.roomCode === roomCodeForEffect
        ? rankHistoryRef.current.ranksByQuestion
        : {};
    let priorRanks: Record<string, number> = {};
    let bestPriorIdx = -1;
    for (const key of Object.keys(history)) {
      const idx = Number(key);
      if (Number.isFinite(idx) && idx < roomQuestionIndex && idx > bestPriorIdx) {
        bestPriorIdx = idx;
        priorRanks = history[idx] || {};
      }
    }
    return annotateStandingsMomentum(base, priorRanks, roomQuestionIndex);
  }, [currentUid, roomCodeForEffect, roomLeaderboardList, roomPlayersList, roomQuestionIndex, roomStatus]);

  useEffect(() => {
    if (!roomCodeForEffect || roomStatus === RoomStatus.LOBBY) {
      rankHistoryRef.current = { roomCode: roomCodeForEffect, ranksByQuestion: {} };
      return;
    }
    if (
      (roomStatus === RoomStatus.REVEAL || roomStatus === RoomStatus.PODIUM) &&
      revealStandingsForEffect.length > 0
    ) {
      if (rankHistoryRef.current.roomCode !== roomCodeForEffect) {
        rankHistoryRef.current = { roomCode: roomCodeForEffect, ranksByQuestion: {} };
      }
      const nextMap: Record<string, number> = {};
      for (const entry of revealStandingsForEffect) {
        nextMap[entry.playerUid] = entry.rank;
      }
      rankHistoryRef.current.ranksByQuestion[roomQuestionIndex] = nextMap;
    }
  }, [revealStandingsForEffect, roomCodeForEffect, roomQuestionIndex, roomStatus]);

  const slideReadinessMemo = useMemo(
    () =>
      evaluateStorylineSlideReadiness({
        status: roomStatus,
        question: roomCurrentQuestion,
        players: roomPlayersList,
        questionIndex: roomQuestionIndex,
        isStoryline: roomSession?.room?.isStoryline,
      }),
    [roomCurrentQuestion, roomPlayersList, roomQuestionIndex, roomSession?.room?.isStoryline, roomStatus]
  );

  const optionVotesMemo = useMemo(
    () => computeAnswerDistribution(roomPlayersList, roomQuestionIndex, roomCurrentQuestion?.options?.length || 4),
    [roomCurrentQuestion?.options?.length, roomPlayersList, roomQuestionIndex]
  );

  const typedResponsesMemo = useMemo(
    () =>
      isTypeAnswerQuestion(roomCurrentQuestion)
        ? summarizeTypeAnswerResponses(roomPlayersList, roomQuestionIndex)
        : [],
    [roomCurrentQuestion, roomPlayersList, roomQuestionIndex]
  );

  useEffect(() => {
    if (!roomCodeForEffect || roomStatus === RoomStatus.LOBBY) {
      autoRevealTriggeredKeyRef.current = '';
      celebratedRoomRoundsRef.current.clear();
    }
  }, [roomCodeForEffect, roomStatus]);

  useEffect(() => {
    const preset = shouldCelebrateLiveQuizRound({
      roomCode: roomCodeForEffect,
      status: roomStatus,
      questionIndex: roomQuestionIndex,
      question: roomCurrentQuestion,
      revealStandings: revealStandingsForEffect,
      isHost: isHostForEffect,
      amIJoinedPlayer: amIJoinedPlayerForEffect,
      currentUid,
      celebratedKeys: celebratedRoomRoundsRef.current,
    });
    if (preset) {
      triggerConfetti(preset);
    }
  }, [
    amIJoinedPlayerForEffect,
    currentUid,
    isHostForEffect,
    revealStandingsForEffect,
    roomCodeForEffect,
    roomCurrentQuestion,
    roomQuestionIndex,
    roomStatus,
    triggerConfetti,
  ]);

  const autoRevealInputsRef = useRef({
    roomStatus,
    roomCurrentQuestion,
    roomQuestionStartedAtMs,
    roomPaused,
    roomPausedRemainingSec,
    roomPlayersList,
    roomQuestionIndex,
    roomCodeForEffect,
    isHostForEffect,
    advanceRoomPhase,
    playEffect,
    toast,
  });
  autoRevealInputsRef.current = {
    roomStatus,
    roomCurrentQuestion,
    roomQuestionStartedAtMs,
    roomPaused,
    roomPausedRemainingSec,
    roomPlayersList,
    roomQuestionIndex,
    roomCodeForEffect,
    isHostForEffect,
    advanceRoomPhase,
    playEffect,
    toast,
  };

  const hasTimedQuestionForEffect = Boolean(roomCurrentQuestion && !isSlideQuestion(roomCurrentQuestion));

  useEffect(() => {
    const clearPendingRevealTimer = () => {
      if (allAnsweredTimeoutRef.current !== undefined) {
        window.clearTimeout(allAnsweredTimeoutRef.current);
        allAnsweredTimeoutRef.current = undefined;
      }
    };

    if (
      !isHostForEffect ||
      !roomCodeForEffect ||
      roomStatus !== RoomStatus.QUESTION ||
      roomPaused ||
      !hasTimedQuestionForEffect
    ) {
      clearPendingRevealTimer();
      evaluateAutoRevealRef.current = () => {};
      return;
    }

    const roundKey = `${roomCodeForEffect}:${roomQuestionIndex}`;
    if (autoRevealTriggeredKeyRef.current === roundKey) {
      clearPendingRevealTimer();
      evaluateAutoRevealRef.current = () => {};
      return;
    }

    const triggerReveal = (reason: 'ALL_ANSWERED' | 'TIMEOUT') => {
      const snap = autoRevealInputsRef.current;
      if (
        !snap.isHostForEffect ||
        snap.roomCodeForEffect !== roomCodeForEffect ||
        snap.roomStatus !== RoomStatus.QUESTION ||
        snap.roomPaused ||
        snap.roomQuestionIndex !== roomQuestionIndex
      ) {
        return;
      }
      if (autoRevealTriggeredKeyRef.current === roundKey) return;
      clearPendingRevealTimer();
      autoRevealTriggeredKeyRef.current = roundKey;
      snap.playEffect('answer-reveal');
      snap.toast(
        reason === 'ALL_ANSWERED'
          ? 'Everyone answered — answer revealed!'
          : "Time's up — answer revealed!",
        'info'
      );
      void snap.advanceRoomPhase(RoomStatus.REVEAL, roomQuestionIndex).catch((err) => {
        autoRevealTriggeredKeyRef.current = '';
        snap.toast(formatRoomErrorMessage(err, 'Could not auto-reveal answer.'), 'error');
      });
    };

    const evaluateNow = () => {
      const snap = autoRevealInputsRef.current;
      if (
        !snap.isHostForEffect ||
        snap.roomCodeForEffect !== roomCodeForEffect ||
        snap.roomStatus !== RoomStatus.QUESTION ||
        snap.roomPaused ||
        snap.roomQuestionIndex !== roomQuestionIndex ||
        !snap.roomCurrentQuestion ||
        isSlideQuestion(snap.roomCurrentQuestion)
      ) {
        return;
      }
      if (autoRevealTriggeredKeyRef.current === roundKey) return;
      const evalResult = evaluateLiveRoomAutoReveal({
        status: snap.roomStatus,
        question: snap.roomCurrentQuestion,
        questionStartedAtMs: snap.roomQuestionStartedAtMs,
        paused: snap.roomPaused,
        pausedRemainingSec: snap.roomPausedRemainingSec,
        players: snap.roomPlayersList,
        questionIndex: snap.roomQuestionIndex,
        difficulty: DifficultyLevel.MEDIUM,
        nowMs: Date.now(),
      });
      if (!evalResult.shouldReveal || !evalResult.reason) return;
      if (evalResult.reason === 'ALL_ANSWERED') {
        if (allAnsweredTimeoutRef.current === undefined) {
          allAnsweredTimeoutRef.current = window.setTimeout(() => {
            allAnsweredTimeoutRef.current = undefined;
            triggerReveal('ALL_ANSWERED');
          }, 150);
        }
      } else {
        triggerReveal('TIMEOUT');
      }
    };

    evaluateAutoRevealRef.current = evaluateNow;
    evaluateNow();

    const handleFocus = () => evaluateNow();
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') evaluateNow();
    };
    window.addEventListener('focus', handleFocus);
    window.addEventListener('pageshow', handleFocus);
    document.addEventListener('visibilitychange', handleVisibility);
    const intervalId = window.setInterval(evaluateNow, 250);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('pageshow', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibility);
      clearPendingRevealTimer();
      evaluateAutoRevealRef.current = () => {};
    };
  }, [hasTimedQuestionForEffect, isHostForEffect, roomCodeForEffect, roomPaused, roomQuestionIndex, roomStatus]);

  // Immediately re-evaluate host auto-reveal whenever player answers or server focus recovery updates room state
  useEffect(() => {
    evaluateAutoRevealRef.current();
  }, [roomPlayersList, roomQuestionStartedAtMs, roomPausedRemainingSec]);

  const startSoloBlitz = (pack: QuizPack) => {
    const prepared = {
      ...pack,
      questions: prepareDynamicQuizQuestions(pack.questions, { isStoryline: pack.isStoryline }),
    };
    const firstLimit = resolveQuestionLimitSec(prepared.questions[0], difficulty);
    sfx.playClick();
    soloQuestionStartedAtRef.current = Date.now();
    soloPausedAtRef.current = 0;
    soloPausedAccumulatedMsRef.current = 0;
    setSoloTypedAnswer('');
    setSoloRun({
      quiz: prepared,
      index: 0,
      score: 0,
      streak: 0,
      bestStreak: 0,
      correctCount: 0,
      selectedOption: null,
      revealed: false,
      lastPointsEarned: 0,
      lastCorrect: false,
      timeRemaining: firstLimit,
      activeLimitSec: firstLimit,
      paused: false,
      finished: false,
      missedIndices: [],
      eliminatedOptions: [],
      fiftyFiftyLeft: 2,
      hintsLeft: 2,
      hintVisible: false,
    });
  };

  const handleSoloSelect = (optIdx: number) => {
    if (!soloRun || soloRun.revealed || soloRun.finished || soloRun.paused) return;
    const q = soloRun.quiz.questions[soloRun.index];
    if (isSlideQuestion(q)) return;
    const isPoll = isPollQuestion(q);
    const isCorrect = isPoll ? true : optIdx === Number(q.correctIndex);
    const limit = Math.max(5, soloRun.activeLimitSec);
    const elapsedMs =
      soloQuestionStartedAtRef.current > 0
        ? Math.max(0, Date.now() - soloQuestionStartedAtRef.current - soloPausedAccumulatedMsRef.current)
        : Math.max(0, (limit - soloRun.timeRemaining) * 1000);
    const preciseRemainingSec = Math.max(0, Math.min(limit, limit - elapsedMs / 1000));
    const { points: finalEarned, nextStreak } = computeQuizPointsForQuestion(
      q,
      isCorrect,
      preciseRemainingSec,
      limit,
      soloRun.streak
    );

    if (isCorrect) {
      play(isPoll ? 'button-click' : 'answer-correct');
      const roundPreset = shouldCelebrateSoloQuizAction({ isCorrect, isPoll });
      if (roundPreset) {
        triggerConfetti(roundPreset);
      }
    } else {
      play('answer-wrong');
      recordMistake({
        source: 'QUIZ',
        prompt: stripRichTextFormatting(q.prompt),
        correctAnswer: stripRichTextFormatting(q.options[Number(q.correctIndex)] || ''),
        userAnswer: stripRichTextFormatting(q.options[optIdx] || ''),
        explanation: stripRichTextFormatting(q.tip || `Quiz: ${soloRun.quiz.title}`),
        cefrLevel: String(soloRun.quiz.cefrLevel),
      });
    }

    setSoloRun({
      ...soloRun,
      selectedOption: optIdx,
      revealed: true,
      lastCorrect: isCorrect,
      lastPointsEarned: finalEarned,
      score: soloRun.score + finalEarned,
      streak: nextStreak,
      bestStreak: Math.max(soloRun.bestStreak || 0, nextStreak),
      correctCount: soloRun.correctCount + (isCorrect ? 1 : 0),
      missedIndices: isCorrect
        ? soloRun.missedIndices || []
        : Array.from(new Set([...(soloRun.missedIndices || []), soloRun.index])),
    });
  };

  const handleSoloTypeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!soloRun || soloRun.revealed || soloRun.finished || soloRun.paused) return;
    const q = soloRun.quiz.questions[soloRun.index];
    if (!isTypeAnswerQuestion(q)) return;
    const typed = soloTypedAnswer.trim();
    if (!typed) {
      toast('Type your answer before submitting!', 'error');
      return;
    }
    const isCorrect = evaluateTypeAnswer(q, typed);
    const limit = Math.max(5, soloRun.activeLimitSec);
    const elapsedMs =
      soloQuestionStartedAtRef.current > 0
        ? Math.max(0, Date.now() - soloQuestionStartedAtRef.current - soloPausedAccumulatedMsRef.current)
        : Math.max(0, (limit - soloRun.timeRemaining) * 1000);
    const preciseRemainingSec = Math.max(0, Math.min(limit, limit - elapsedMs / 1000));
    const { points: finalEarned, nextStreak } = computeQuizPointsForQuestion(
      q,
      isCorrect,
      preciseRemainingSec,
      limit,
      soloRun.streak
    );

    if (isCorrect) {
      play('answer-correct');
      const roundPreset = shouldCelebrateSoloQuizAction({ isCorrect });
      if (roundPreset) {
        triggerConfetti(roundPreset);
      }
    } else {
      play('answer-wrong');
      recordMistake({
        source: 'QUIZ',
        prompt: stripRichTextFormatting(q.prompt),
        correctAnswer: stripRichTextFormatting(q.acceptedAnswers?.[0] || q.options?.[0] || ''),
        userAnswer: typed,
        explanation: stripRichTextFormatting(q.tip || `Quiz: ${soloRun.quiz.title}`),
        cefrLevel: String(soloRun.quiz.cefrLevel),
      });
    }

    setSoloRun({
      ...soloRun,
      selectedOption: isCorrect ? 0 : -1,
      revealed: true,
      lastCorrect: isCorrect,
      lastPointsEarned: finalEarned,
      score: soloRun.score + finalEarned,
      streak: nextStreak,
      bestStreak: Math.max(soloRun.bestStreak || 0, nextStreak),
      correctCount: soloRun.correctCount + (isCorrect ? 1 : 0),
      missedIndices: isCorrect
        ? soloRun.missedIndices || []
        : Array.from(new Set([...(soloRun.missedIndices || []), soloRun.index])),
    });
  };

  const handleSoloNext = () => {
    if (!soloRun) return;
    const nextIdx = soloRun.index + 1;
    setSoloTypedAnswer('');
    if (nextIdx >= soloRun.quiz.questions.length) {
      const nonSlideTotal = soloRun.quiz.questions.filter((item) => !isSlideQuestion(item)).length;
      const accuracyPct =
        nonSlideTotal > 0 ? Math.min(100, Math.round((soloRun.correctCount / nonSlideTotal) * 100)) : 100;
      playEffect('game-win');
      triggerConfetti(shouldCelebrateSoloQuizAction({ isCorrect: true, isQuizComplete: true }) || 'MILESTONE');
      void awardActivity({
        activityType: ActivityType.QUIZ,
        title: soloRun.quiz.title,
        cefrLevel: soloRun.quiz.cefrLevel,
        score: soloRun.score,
        xpDelta: Math.max(
          40,
          Math.round((soloRun.score / 25) * DIFFICULTY_CONFIG[difficulty].xpMultiplier) + 10
        ),
        accuracyPct,
        wordsPracticed: Math.max(1, soloRun.quiz.questions.length),
        quizzesPlayedDelta: 1,
        bestLiveQuizScoreCandidate: soloRun.score,
        publishLeaderboard: true,
        gameMode: 'SOLO_BLITZ',
      });
      setSoloRun({ ...soloRun, finished: true });
      return;
    }

    const answeredPlayableSoFar = Math.max(
      1,
      soloRun.quiz.questions.slice(0, nextIdx).filter((item) => !isSlideQuestion(item)).length
    );
    const accuracyNow = Math.round((soloRun.correctCount / answeredPlayableSoFar) * 100);
    const adapted = computeAdaptiveDifficulty(soloRun.streak, accuracyNow);
    const nextLimit = resolveQuestionLimitSec(soloRun.quiz.questions[nextIdx], adapted);
    playEffect('answer-reveal');
    soloQuestionStartedAtRef.current = Date.now();
    soloPausedAtRef.current = 0;
    soloPausedAccumulatedMsRef.current = 0;
    setSoloRun({
      ...soloRun,
      index: nextIdx,
      selectedOption: null,
      revealed: false,
      lastPointsEarned: 0,
      lastCorrect: false,
      timeRemaining: nextLimit,
      activeLimitSec: nextLimit,
      paused: false,
      eliminatedOptions: [],
      hintVisible: false,
    });
  };

  const handleHostQuiz = async (pack: QuizPack, mode: 'LOCAL' | 'CLOUD') => {
    sfx.playClick();
    try {
      const prepared = prepareDynamicQuizQuestions(pack.questions, { isStoryline: pack.isStoryline });
      const pin = await hostRoom({
        mode,
        quizTitle: pack.title,
        cefrLevel: pack.cefrLevel,
        questions: prepared,
        isStoryline: pack.isStoryline,
      });
      setCloudPromptAction(null);
      setPermissionError(null);
      toast(`Room ${pin} open (${mode === 'LOCAL' ? 'Cross-Tab Local' : 'Cloud Live'})!`, 'info');
    } catch (err) {
      if (err instanceof Error && err.message === 'CLOUD_SIGN_IN_REQUIRED') {
        setCloudPromptAction({ kind: 'HOST', pack });
      } else {
        const msg = formatRoomErrorMessage(err, 'Could not host room.');
        if (isPermissionDeniedError(err)) {
          setPermissionError({
            roomCode: extractRoomCodeFromError(err) || joinPin,
            message: msg,
          });
        }
        toast(msg, 'error');
      }
    }
  };

  const handleJoinForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (joinPin.trim().length !== 6) {
      toast('Enter a 6-character Room PIN.', 'error');
      return;
    }
    setJoining(true);
    try {
      await joinRoomByPin({
        roomCode: joinPin,
        nickname: joinNick,
        avatarColor: joinColor,
      });
      setCloudPromptAction(null);
      setPermissionError(null);
      sfx.playSuccess();
    } catch (err) {
      if (err instanceof Error && err.message === 'CLOUD_SIGN_IN_REQUIRED') {
        setCloudPromptAction({ kind: 'JOIN' });
      } else {
        const msg = formatRoomErrorMessage(err, 'Could not join room.');
        if (isPermissionDeniedError(err)) {
          setPermissionError({
            roomCode: extractRoomCodeFromError(err) || joinPin,
            message: msg,
          });
        }
        toast(msg, 'error');
      }
    } finally {
      setJoining(false);
    }
  };

  const handleCsvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseKahootCsv(text, {
        title: file.name.replace(/\.csv$/i, ''),
        cefrLevel: profile.learningLevel,
      });
      await saveCustomQuiz(parsed);
      setTab('CUSTOM');
      sfx.playSuccess();
      toast(`Imported ${parsed.questions.length} items from CSV!`, 'info');
    } catch (err) {
      toast(formatRoomErrorMessage(err, 'Invalid Kahoot CSV.'), 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handleConvertToFlashcards = async (pack: QuizPack) => {
    sfx.playSuccess();
    const deck = convertQuizToFlashcardDeck(pack);
    await saveCustomDeck(deck);
    navigate('cards');
  };

  const renderQuestionMedia = (question?: QuizQuestion) => {
    const mediaUrl = sanitizeMediaUrl(question?.imageUrl);
    if (!mediaUrl) return null;
    return (
      <div className="quiz-media-frame" data-testid="quiz-media-frame">
        <img src={mediaUrl} alt={question?.imageCaption || question?.prompt || 'Quiz visual'} />
        {question?.imageCaption ? (
          <div className="quiz-media-caption" dir={resolveTextDirection(question.imageCaption)}>
            {question.imageCaption}
          </div>
        ) : null}
      </div>
    );
  };

  const soloRevealStandings = useMemo(() => {
    if (!soloRun) return [];
    const base = buildSoloBlitzStandings({
      currentUid,
      playerName: profile.displayName,
      avatarColor: 'INDIGO',
      liveScore: soloRun.score,
      lastPointsEarned: soloRun.lastPointsEarned,
      streak: soloRun.streak,
      isCorrect: soloRun.lastCorrect,
      recentRecords: globalScores,
    });
    if (!soloRun.revealed) return base;
    const bonus = computeQuizStreakBonus(soloRun.streak, soloRun.lastCorrect);
    const onFire = soloRun.lastCorrect && soloRun.streak >= 3;
    return base.map((entry) =>
      entry.isCurrentUser
        ? {
            ...entry,
            streakBonus: bonus,
            isOnFire: onFire,
          }
        : entry
    );
  }, [currentUid, globalScores, profile.displayName, soloRun]);

  // --- LIVE ROOM ACTIVE VIEW ---
  if (roomSession?.room) {
    const { room, players, roomMessages, isHost, answeredQuestionIndex, selectedOptionIndex } = roomSession;
    const q = room.questions[room.currentQuestionIndex];
    const qType = getQuestionType(q);
    const isSlide = qType === 'SLIDE';
    const isPoll = qType === 'POLL';
    const isTypeQ = qType === 'TYPE_ANSWER';
    const isTfQ = qType === 'TRUE_FALSE';
    const typeMeta = TYPE_META[qType];
    const hasAnsweredCurrent = answeredQuestionIndex === room.currentQuestionIndex;
    const amIJoinedPlayer = players.some((p) => (p.playerUid || p.uid) === currentUid);
    const canSubmitRoomAnswer = !hasAnsweredCurrent && !roomPaused && (!isHost || amIJoinedPlayer);
    const answeredCount = players.filter(
      (p) => Number(p.lastAnsweredQuestion ?? -1) === room.currentQuestionIndex
    ).length;
    const slideReadiness = slideReadinessMemo;
    const revealStandings = revealStandingsForEffect;
    const optionVotes = optionVotesMemo;
    const totalVotes = Math.max(1, optionVotes.reduce((sum, n) => sum + n, 0));
    const typedResponses = typedResponsesMemo;

    const handlePlayerAnswer = async (optIdx: number) => {
      if (!q || !canSubmitRoomAnswer || room.status !== RoomStatus.QUESTION || isSlide) return;
      const me = players.find((p) => (p.playerUid || p.uid) === currentUid);
      const curStreak = Number(me?.streak || 0);
      const isCorrect = isPoll ? true : optIdx === Number(q.correctIndex);
      const limit = Math.max(5, resolveQuestionLimitSec(q, DifficultyLevel.MEDIUM));
      const preciseRemainingSec = computeLiveQuestionRemainingSecPrecise({
        limitSec: limit,
        questionStartedAtMs: room.questionStartedAtMs,
        paused: Boolean(room.paused),
        pausedRemainingSec: room.pausedRemainingSec,
        nowMs: Date.now(),
      });
      const { points, nextStreak } = computeQuizPointsForQuestion(q, isCorrect, preciseRemainingSec, limit, curStreak);
      play(isPoll ? 'button-click' : isCorrect ? 'answer-correct' : 'answer-wrong');
      if (!isCorrect && !isPoll) {
        recordMistake({
          source: 'QUIZ',
          prompt: stripRichTextFormatting(q.prompt),
          correctAnswer: stripRichTextFormatting(q.options[Number(q.correctIndex)] || ''),
          userAnswer: stripRichTextFormatting(q.options[optIdx] || ''),
          explanation: stripRichTextFormatting(q.tip || `Room Quiz: ${room.quizTitle}`),
          cefrLevel: String(room.cefrLevel),
        });
      }
      try {
        await submitRoomAnswer(optIdx, isCorrect, points, nextStreak);
      } catch (err) {
        toast(formatRoomErrorMessage(err, 'Could not submit answer.'), 'error');
      }
    };

    const handleRoomTypeSubmit = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!q || !canSubmitRoomAnswer || room.status !== RoomStatus.QUESTION || !isTypeQ) return;
      const typed = roomTypedAnswer.trim();
      if (!typed) {
        toast('Type your answer before submitting!', 'error');
        return;
      }
      const me = players.find((p) => (p.playerUid || p.uid) === currentUid);
      const curStreak = Number(me?.streak || 0);
      const isCorrect = evaluateTypeAnswer(q, typed);
      const limit = Math.max(5, resolveQuestionLimitSec(q, DifficultyLevel.MEDIUM));
      const preciseRemainingSec = computeLiveQuestionRemainingSecPrecise({
        limitSec: limit,
        questionStartedAtMs: room.questionStartedAtMs,
        paused: Boolean(room.paused),
        pausedRemainingSec: room.pausedRemainingSec,
        nowMs: Date.now(),
      });
      const { points, nextStreak } = computeQuizPointsForQuestion(q, isCorrect, preciseRemainingSec, limit, curStreak);
      play(isCorrect ? 'answer-correct' : 'answer-wrong');
      if (!isCorrect) {
        recordMistake({
          source: 'QUIZ',
          prompt: stripRichTextFormatting(q.prompt),
          correctAnswer: stripRichTextFormatting(q.acceptedAnswers?.[0] || q.options?.[0] || ''),
          userAnswer: typed,
          explanation: stripRichTextFormatting(q.tip || `Room Quiz: ${room.quizTitle}`),
          cefrLevel: String(room.cefrLevel),
        });
      }
      try {
        await submitRoomAnswer(isCorrect ? 0 : -1, isCorrect, points, nextStreak, typed);
      } catch (err) {
        toast(formatRoomErrorMessage(err, 'Could not submit typed answer.'), 'error');
      }
    };

    const handleCopyPin = () => {
      play('button-click');
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText(room.roomCode).catch(() => {});
      }
      setCopiedPin(true);
      toast(`Copied Room PIN ${room.roomCode}`, 'info');
      window.setTimeout(() => setCopiedPin(false), 1800);
    };

    const handleSendRoomChat = async (e: React.FormEvent) => {
      e.preventDefault();
      if (sendingRoomChat) return;
      const payload = roomChatText.trim();
      if (!payload) return;
      setRoomChatText('');
      setSendingRoomChat(true);
      play('button-click');
      try {
        await sendRoomChatMessage(payload, 'TEXT');
      } catch (err) {
        setRoomChatText((prev) => prev || payload);
        toast(formatRoomErrorMessage(err, 'Unable to send room message.'), 'error');
      } finally {
        setSendingRoomChat(false);
        roomChatInputRef.current?.focus();
      }
    };

    return (
      <div
        dir={isArabic ? 'rtl' : 'ltr'}
        className="stack-lg"
        data-testid="live-quiz-room"
      >
        {/* Prominent Host/Player PIN Control Header */}
        <QuizRoomBanner
          room={room}
          players={players}
          mode={roomSession.mode}
          isHost={isHost}
          isArabic={isArabic}
          currentUid={currentUid}
          syncingRoom={syncingRoom}
          bridgingCloud={bridgingCloud}
          copiedPin={copiedPin}
          hostManageOpen={hostManageOpen}
          confirmKickUid={confirmKickUid}
          onSyncNow={() => {
            setSyncingRoom(true);
            void syncQuizRoomNow(false).finally(() => setSyncingRoom(false));
          }}
          onToggleRoomLock={() => void toggleRoomLock()}
          onToggleManageOpen={() => setHostManageOpen((prev) => !prev)}
          onCloseManage={() => setHostManageOpen(false)}
          onConnectToCloud={() => {
            if (isOfflineMode) {
              setCloudPromptAction({ kind: 'BRIDGE' });
              return;
            }
            setBridgingCloud(true);
            void connectLocalQuizRoomToCloud()
              .catch((err) => {
                if (err instanceof Error && err.message === 'CLOUD_SIGN_IN_REQUIRED') {
                  setCloudPromptAction({ kind: 'BRIDGE' });
                } else {
                  toast(formatRoomErrorMessage(err, 'Could not connect room to Cloud.'), 'error');
                }
              })
              .finally(() => setBridgingCloud(false));
          }}
          onCopyPin={handleCopyPin}
          onLeaveRoom={() => void leaveRoom()}
          onSetConfirmKickUid={setConfirmKickUid}
          onKickPlayer={(uid, nick) => void kickRoomPlayer(uid, nick)}
        />

        {roomSession.mode === 'LOCAL' && !isHost && room.bridgedCloudPin ? (
          <div className={`cloud-bridge-banner stage-enter ${isArabic ? 'arabic-text' : ''}`}>
            <span className="small" style={{ fontWeight: 700 }}>
              {isArabic ? (
                <>
                  ☁️ قام المضيف بربط هذه الغرفة بالسحابة (<bdi dir="ltr" className="mono">{room.bridgedCloudPin}</bdi>)!
                </>
              ) : (
                <>
                  ☁️ Host connected this room to Cloud (<span className="mono" dir="ltr">{room.bridgedCloudPin}</span>)!
                </>
              )}
            </span>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={async () => {
                try {
                  await joinRoomByPin({
                    roomCode: room.bridgedCloudPin || room.roomCode,
                    nickname: joinNick || profile.displayName,
                    avatarColor: joinColor,
                    preferredMode: 'CLOUD',
                  });
                } catch (err) {
                  toast(formatRoomErrorMessage(err, 'Could not switch to Cloud room.'), 'error');
                }
              }}
            >
              {isArabic ? '← الانتقال إلى الغرفة السحابية' : 'Switch to Cloud Room →'}
            </button>
          </div>
        ) : null}

        {cloudPromptAction ? (
          <div className="cloud-bridge-banner" data-testid="quiz-room-cloud-signin-banner">
            <span className="small" style={{ fontWeight: 700 }}>
              ☁️ Sign in with Google to host or connect this Quiz Room to Cloud sync.
            </span>
            <div className="row-wrap">
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={signingInCloud}
                onClick={async () => {
                  setSigningInCloud(true);
                  try {
                    await signInWithGoogle(true);
                    if (cloudPromptAction.kind === 'BRIDGE') {
                      await connectLocalQuizRoomToCloud();
                    } else if (cloudPromptAction.kind === 'JOIN' && (room.bridgedCloudPin || joinPin)) {
                      await joinRoomByPin({
                        roomCode: room.bridgedCloudPin || joinPin,
                        nickname: joinNick || profile.displayName,
                        avatarColor: joinColor,
                        preferredMode: 'CLOUD',
                      });
                    }
                    setCloudPromptAction(null);
                  } catch (err) {
                    toast(formatRoomErrorMessage(err, 'Google Sign-In did not complete.'), 'error');
                  } finally {
                    setSigningInCloud(false);
                  }
                }}
              >
                {signingInCloud ? 'Signing in...' : 'Sign in with Google & Connect'}
              </button>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setCloudPromptAction(null)}>
                Dismiss
              </button>
            </div>
          </div>
        ) : null}

        <div className="host-stage-grid">
          {/* Primary Game / Hosting Visualization Column */}
          <div className="stack-md">
            {/* LOBBY PHASE */}
            {room.status === RoomStatus.LOBBY ? (
              <QuizLobbyPanel
                room={room}
                players={players}
                isHost={isHost}
                isArabic={isArabic}
                currentUid={currentUid}
                confirmKickUid={confirmKickUid}
                onToggleRoomLock={() => void toggleRoomLock()}
                onStartQuiz={() => {
                  play('quiz-transition');
                  void advanceRoomPhase(RoomStatus.QUESTION, 0);
                }}
                onSetConfirmKickUid={setConfirmKickUid}
                onKickPlayer={(uid, nick) => void kickRoomPlayer(uid, nick)}
              />
            ) : null}

            {/* QUESTION OR SLIDE PHASE */}
            {room.status === RoomStatus.QUESTION && q ? (
              <QuizQuestionPanel
                room={room}
                question={q}
                players={players}
                isHost={isHost}
                isArabic={isArabic}
                isSlide={isSlide}
                isPoll={isPoll}
                isTypeQ={isTypeQ}
                isTfQ={isTfQ}
                typeMeta={typeMeta}
                kahootShapes={KAHOOT_SHAPES}
                amIJoinedPlayer={amIJoinedPlayer}
                hasAnsweredCurrent={hasAnsweredCurrent}
                canSubmitRoomAnswer={canSubmitRoomAnswer}
                roomPaused={roomPaused}
                selectedOptionIndex={selectedOptionIndex}
                answeredCount={answeredCount}
                roomTimeLeft={roomTimeLeft}
                roomTypedAnswer={roomTypedAnswer}
                slideReadiness={slideReadiness}
                renderQuestionMedia={renderQuestionMedia}
                onMarkSlideReady={() => {
                  const me = players.find((p) => (p.playerUid || p.uid) === currentUid);
                  play('button-click');
                  void submitRoomAnswer(0, true, 0, Number(me?.streak || 0), 'READY', {
                    preserveStreak: true,
                  });
                }}
                onSlideNext={() => {
                  playEffect('answer-reveal');
                  void advanceRoomPhase(RoomStatus.QUESTION, room.currentQuestionIndex + 1);
                }}
                onSlidePodium={() => {
                  playEffect('game-win');
                  void advanceRoomPhase(RoomStatus.PODIUM, room.currentQuestionIndex);
                }}
                onTogglePause={() => void toggleRoomPause()}
                onExtendTimer={() => void extendRoomTimer(10)}
                onToggleLock={() => void toggleRoomLock()}
                onRevealNow={() => {
                  autoRevealTriggeredKeyRef.current = `${room.roomCode}:${room.currentQuestionIndex}`;
                  playEffect('answer-reveal');
                  void advanceRoomPhase(RoomStatus.REVEAL, room.currentQuestionIndex);
                }}
                onChangeTypedAnswer={setRoomTypedAnswer}
                onSubmitTypeAnswer={(e) => void handleRoomTypeSubmit(e)}
                onSelectOption={(idx) => void handlePlayerAnswer(idx)}
              />
            ) : null}

            {/* REVEAL PHASE + ANSWER DISTRIBUTION VISUALIZATION + POST-QUESTION LEADERBOARD */}
            {room.status === RoomStatus.REVEAL && q ? (
              <QuizRevealPhase
                room={room}
                question={q}
                isHost={isHost}
                isArabic={isArabic}
                isPoll={isPoll}
                isTypeQ={isTypeQ}
                isTfQ={isTfQ}
                typeMeta={typeMeta}
                kahootShapes={KAHOOT_SHAPES}
                optionVotes={optionVotes}
                totalVotes={totalVotes}
                typedResponses={typedResponses}
                revealStandings={revealStandings}
                renderQuestionMedia={renderQuestionMedia}
                onNextQuestion={() => {
                  playEffect('answer-reveal');
                  void advanceRoomPhase(RoomStatus.QUESTION, room.currentQuestionIndex + 1);
                }}
                onShowPodium={() => {
                  playEffect('game-win');
                  void advanceRoomPhase(RoomStatus.PODIUM, room.currentQuestionIndex);
                }}
                onKickPlayer={isHost ? (uid, nick) => void kickRoomPlayer(uid, nick) : undefined}
              />
            ) : null}

            {/* PODIUM PHASE */}
            <QuizPodiumPhase
              room={room}
              isArabic={isArabic}
              revealStandings={revealStandings}
              onShareRecap={() =>
                void handleShareRecap(room.quizTitle, room.roomCode, mapStandingsToRecapRows(revealStandings))
              }
              onCopyRecap={() =>
                void handleCopyRecapText(room.quizTitle, room.roomCode, mapStandingsToRecapRows(revealStandings))
              }
              onExportCsv={() =>
                handleExportRecapCsv(room.quizTitle, room.roomCode, mapStandingsToRecapRows(revealStandings))
              }
              onExitPodium={() => void leaveRoom()}
            />
          </div>

          {/* Side Column: Live Player Roster Status + Room Chat & WhatsApp Stickers */}
          <QuizRoomSidebar
            room={room}
            players={players}
            roomMessages={roomMessages}
            mode={roomSession.mode}
            isHost={isHost}
            isArabic={isArabic}
            isOfflineMode={isOfflineMode}
            isSlide={isSlide}
            currentUid={currentUid}
            answeredCount={answeredCount}
            confirmKickUid={confirmKickUid}
            showRoomStickers={showRoomStickers}
            roomChatText={roomChatText}
            sendingRoomChat={sendingRoomChat}
            roomChatFeedRef={roomChatFeedRef}
            roomChatInputRef={roomChatInputRef}
            onSetConfirmKickUid={setConfirmKickUid}
            onKickPlayer={(uid, nick) => void kickRoomPlayer(uid, nick)}
            onDeleteMessage={(id) => void deleteRoomChatMessage(id)}
            onToggleStickers={() => {
              play('button-click');
              setShowRoomStickers((v) => !v);
            }}
            onCloseStickers={() => setShowRoomStickers(false)}
            onSendSticker={(encoded) => {
              play('sticker-pop');
              void sendRoomChatMessage(encoded, 'REACTION');
              setShowRoomStickers(false);
            }}
            onChangeChatText={setRoomChatText}
            onSubmitChat={(e) => void handleSendRoomChat(e)}
          />
        </div>
      </div>
    );
  }

  // --- SOLO BLITZ ACTIVE VIEW ---
  if (soloRun) {
    return (
      <SoloBlitzStage
        soloRun={soloRun}
        soloTypedAnswer={soloTypedAnswer}
        soloRevealStandings={soloRevealStandings}
        isArabic={isArabic}
        typeMeta={TYPE_META}
        renderQuestionMedia={renderQuestionMedia}
        onSetSoloTypedAnswer={setSoloTypedAnswer}
        onTogglePause={() => {
          setSoloRun((prev) => {
            if (!prev || prev.revealed || prev.finished) return prev;
            const nextPaused = !prev.paused;
            if (nextPaused) {
              if (soloPausedAtRef.current === 0) {
                soloPausedAtRef.current = Date.now();
              }
            } else if (soloPausedAtRef.current > 0) {
              soloPausedAccumulatedMsRef.current += Math.max(0, Date.now() - soloPausedAtRef.current);
              soloPausedAtRef.current = 0;
            }
            return { ...prev, paused: nextPaused };
          });
        }}
        onResume={() => {
          setSoloRun((prev) => {
            if (!prev) return prev;
            if (soloPausedAtRef.current > 0) {
              soloPausedAccumulatedMsRef.current += Math.max(0, Date.now() - soloPausedAtRef.current);
              soloPausedAtRef.current = 0;
            }
            return { ...prev, paused: false };
          });
        }}
        onQuit={() => setSoloRun(null)}
        onPlayAgain={startSoloBlitz}
        onRetryMissed={() => {
          const retryPack = buildMissedQuestionsQuizPack(
            soloRun.quiz,
            soloRun.missedIndices || [],
            isArabic
          );
          if (retryPack) startSoloBlitz(retryPack);
        }}
        onUseFiftyFifty={() => {
          setSoloRun((prev) => {
            if (!prev || prev.revealed || prev.paused || (prev.fiftyFiftyLeft ?? 0) <= 0) return prev;
            if ((prev.eliminatedOptions?.length || 0) > 0) return prev;
            const curQ = prev.quiz.questions[prev.index];
            const picks = pickSmartFiftyFiftyIndices(curQ.options.length, Number(curQ.correctIndex));
            if (picks.length === 0) return prev;
            return {
              ...prev,
              eliminatedOptions: picks,
              fiftyFiftyLeft: Math.max(0, (prev.fiftyFiftyLeft ?? 0) - 1),
            };
          });
        }}
        onUseHint={() => {
          setSoloRun((prev) => {
            if (!prev || prev.revealed || prev.paused || prev.hintVisible || (prev.hintsLeft ?? 0) <= 0) return prev;
            return {
              ...prev,
              hintVisible: true,
              hintsLeft: Math.max(0, (prev.hintsLeft ?? 0) - 1),
            };
          });
        }}
        onSelectOption={handleSoloSelect}
        onTypeSubmit={handleSoloTypeSubmit}
        onNext={handleSoloNext}
        onShareRecap={() =>
          void handleShareRecap(soloRun.quiz.title, null, mapStandingsToRecapRows(soloRevealStandings))
        }
        onCopyRecap={() =>
          void handleCopyRecapText(soloRun.quiz.title, null, mapStandingsToRecapRows(soloRevealStandings))
        }
        onExportCsv={() =>
          handleExportRecapCsv(soloRun.quiz.title, null, mapStandingsToRecapRows(soloRevealStandings))
        }
        onClickSound={() => sfx.playClick()}
      />
    );
  }

  // --- FULL-PAGE QUIZ & SLIDE AUTHORING STUDIO ---
  if (builderOpen) {
    return (
      <React.Suspense
        fallback={
          <div className="card" style={{ padding: 28, textAlign: 'center' }} role="status" aria-live="polite">
            <span className="small muted">...</span>
          </div>
        }
      >
        <QuizEditorStudio
          key={builderPack?.id || 'new'}
          initialPack={builderPack}
          onClose={() => setBuilderOpen(false)}
          onPlaySolo={(pack) => {
            setBuilderOpen(false);
            setTab('CUSTOM');
            startSoloBlitz(pack);
          }}
          onHostLive={(pack) => {
            setBuilderOpen(false);
            setTab('CUSTOM');
            void handleHostQuiz(pack, isOfflineMode ? 'LOCAL' : 'CLOUD');
          }}
        />
      </React.Suspense>
    );
  }

  // --- QUIZ ARENA BROWSE & HOST HUB ---
  const rawPacks =
    tab === 'AR' ? ARABIC_QUIZ_PACKS : tab === 'CUSTOM' ? customQuizzes : QUIZ_PACKS;
  const activePacks = rawPacks.filter((pack) => {
    const qText = searchQuery.trim().toLowerCase();
    if (qText) {
      const hay = `${pack.title} ${pack.topic} ${pack.description || ''}${pack.language !== 'AR' ? ` ${pack.cefrLevel}` : ''}`.toLowerCase();
      if (!hay.includes(qText)) return false;
    }
    if (typeFilter === 'STORYLINE') {
      return Boolean(pack.isStoryline) ||
        (pack.questions.some((item) => isSlideQuestion(item)) &&
          pack.questions.some((item) => !isSlideQuestion(item)));
    }
    if (typeFilter === 'SLIDES') return pack.questions.some((item) => isSlideQuestion(item));
    if (typeFilter === 'TYPE') return pack.questions.some((item) => isTypeAnswerQuestion(item));
    if (typeFilter === 'POLL') return pack.questions.some((item) => isPollQuestion(item));
    if (typeFilter === 'ILLUSTRATED') return pack.questions.some((item) => Boolean(sanitizeMediaUrl(item.imageUrl)));
    return true;
  });

  return (
    <div className="stack-lg">
      <AppHeroBanner
        imageSrc="/assets/img_quiz_arena.jpg"
        alt="Live Quiz Clash stage"
        eyebrow={uiStrings.views.quizEyebrow}
        title={uiStrings.views.quizHeroTitle}
        subtitle={uiStrings.views.quizHeroSubtitle}
      />

      <QuizHubControls
        isArabic={isArabic}
        uiStrings={uiStrings}
        tab={tab}
        searchQuery={searchQuery}
        typeFilter={typeFilter}
        difficulty={difficulty}
        englishCount={QUIZ_PACKS.length}
        arabicCount={ARABIC_QUIZ_PACKS.length}
        customQuizzes={customQuizzes}
        rawPacks={rawPacks}
        activePacks={activePacks}
        joinPin={joinPin}
        joinNick={joinNick}
        joinColor={joinColor}
        joining={joining}
        cloudQuizRooms={cloudQuizRooms}
        permissionError={permissionError}
        cloudPromptAction={cloudPromptAction}
        signingInCloud={signingInCloud}
        csvInputRef={csvInputRef}
        onOpenStudio={openQuizStudio}
        onSetTab={setTab}
        onSetSearchQuery={setSearchQuery}
        onSetTypeFilter={setTypeFilter}
        onSetDifficulty={setDifficulty}
        onSetJoinPin={setJoinPin}
        onSetJoinNick={setJoinNick}
        onSetJoinColor={setJoinColor}
        onSetJoining={setJoining}
        onSetPermissionError={setPermissionError}
        onSetCloudPromptAction={setCloudPromptAction}
        onSetSigningInCloud={setSigningInCloud}
        onHandleJoinForm={handleJoinForm}
        onOpenRequestAccess={() => setRequestAccessOpen(true)}
        onJoinOpenRoom={joinRoomByPin}
        onSignInWithGoogle={signInWithGoogle}
        onHostQuiz={handleHostQuiz}
        onHandleCsvUpload={handleCsvUpload}
        onStartSolo={startSoloBlitz}
        onConvertToFlashcards={(p) => void handleConvertToFlashcards(p)}
        onExportCsv={(p) => {
          downloadQuizCsv(p);
          toast(isArabic ? 'تم تصدير ملف Kahoot CSV!' : 'Exported Kahoot CSV!', 'info');
        }}
        onDeleteCustomQuiz={(id) => void deleteCustomQuiz(id)}
        onPlayClick={() => sfx.playClick()}
        onPlaySuccess={() => sfx.playSuccess()}
        onToast={toast}
      />

      {/* Prompt Quiz Generator Studio */}
      <QuizGeneratorCard
        onStartNow={(draft) => startSoloBlitz(draft)}
        onEditDraft={(draft) => {
          openQuizStudio(draft);
        }}
        onCreateFlashcards={(draft) => void handleConvertToFlashcards(draft)}
      />

      <RequestAccessModal
        open={requestAccessOpen}
        initialRoomCode={permissionError?.roomCode || joinPin}
        errorDetail={permissionError?.message || ''}
        onClose={() => setRequestAccessOpen(false)}
      />
    </div>
  );
};
