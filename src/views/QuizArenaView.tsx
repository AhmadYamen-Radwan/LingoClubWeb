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
import {
  AVATAR_COLOR_HEX,
  DIFFICULTY_CONFIG,
  DIFFICULTY_LEVELS,
  avatarColorForTag,
} from '../utils/constants';
import {
  annotateStandingsMomentum,
  buildRevealLeaderboardStandings,
  buildSoloBlitzStandings,
  computeAdaptiveDifficulty,
  computeAnswerDistribution,
  computeLiveQuestionRemainingSec,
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
  summarizeQuizComposition,
  summarizeTypeAnswerResponses,
} from '../utils/quizLogic';
import { filterActiveCloudRooms, formatRoomErrorMessage } from '../utils/roomAccess';
import { isGenericVisitorName } from '../utils/visitorTracking';
import {
  encodeStickerMessage,
  hasArabicChars,
  parseStickerMessage,
  resolveTextDirection,
} from '../utils/gameLogic';
import {
  shouldCelebrateLiveQuizRound,
  shouldCelebrateSoloQuizAction,
} from '../utils/confetti';
import { downloadQuizCsv, parseKahootCsv } from '../services/csvQuiz';
import { ttsSpeaker } from '../services/speechMedia';
import { CefrBadge, AppHeroBanner } from '../components/CefrBadge';
import { QuizGeneratorCard } from '../components/QuizGeneratorCard';
import { QuizEditorStudio } from '../components/QuizEditorStudio';
import { FormattedText } from '../components/FormattedText';
import {
  buildQuizRecapCsv,
  buildQuizRecapText,
  downloadRecapCsv,
  RecapStandingRow,
  slugifyRecapFilename,
} from '../utils/sessionRecap';
import { stripRichTextFormatting } from '../utils/richText';
import { SyriaLiberationFlag } from '../components/SyriaLiberationFlag';
import { StickerBubble, StickerPickerDrawer } from '../components/Stickers';
import { TrophyCanvas } from '../components/Canvas3D';
import { PostQuestionLeaderboardPanel } from '../components/PostQuestionLeaderboardPanel';

const KAHOOT_SHAPES = ['▲', '◆', '●', '■'];

const TYPE_META: Record<QuizQuestionType, { label: string; icon: string; badgeClass: string }> = {
  SLIDE: { label: 'Teaching Slide', icon: '🖼️', badgeClass: 'quiz-type-badge-slide' },
  MULTIPLE_CHOICE: { label: 'Multiple Choice', icon: '🟦', badgeClass: 'quiz-type-badge-mcq' },
  TRUE_FALSE: { label: 'True / False', icon: '⚖️', badgeClass: 'quiz-type-badge-tf' },
  TYPE_ANSWER: { label: 'Type Answer', icon: '⌨️', badgeClass: 'quiz-type-badge-type' },
  POLL: { label: 'Live Poll', icon: '📊', badgeClass: 'quiz-type-badge-poll' },
};

function slideAccentClass(accent?: QuizQuestion['slideAccent']): string {
  switch (accent) {
    case 'MINT':
      return 'quiz-slide-accent-mint';
    case 'AMBER':
      return 'quiz-slide-accent-amber';
    case 'CORAL':
      return 'quiz-slide-accent-coral';
    default:
      return 'quiz-slide-accent-indigo';
  }
}

interface SoloRunState {
  quiz: QuizPack;
  index: number;
  score: number;
  streak: number;
  correctCount: number;
  selectedOption: number | null;
  revealed: boolean;
  lastPointsEarned: number;
  lastCorrect: boolean;
  timeRemaining: number;
  activeLimitSec: number;
  paused?: boolean;
  finished: boolean;
}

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
  const [projectorMode, setProjectorMode] = useState(false);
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

  useEffect(() => {
    const onFsChange = () => {
      if (!document.fullscreenElement) {
        setProjectorMode(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setProjectorMode(false);
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const toggleProjectorMode = () => {
    sfx.playClick();
    setProjectorMode((prev) => {
      const next = !prev;
      try {
        if (next && document.documentElement?.requestFullscreen && !document.fullscreenElement) {
          void document.documentElement.requestFullscreen().catch(() => {
            // iPhone Safari fallback relies on .is-projector-mode CSS overlay
          });
        } else if (!next && document.fullscreenElement && document.exitFullscreen) {
          void document.exitFullscreen().catch(() => {});
        }
      } catch {
        // Safe fallback on browsers without Fullscreen API
      }
      return next;
    });
  };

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
    setSoloTypedAnswer('');
    setSoloRun({
      quiz: prepared,
      index: 0,
      score: 0,
      streak: 0,
      correctCount: 0,
      selectedOption: null,
      revealed: false,
      lastPointsEarned: 0,
      lastCorrect: false,
      timeRemaining: firstLimit,
      activeLimitSec: firstLimit,
      paused: false,
      finished: false,
    });
  };

  const handleSoloSelect = (optIdx: number) => {
    if (!soloRun || soloRun.revealed || soloRun.finished || soloRun.paused) return;
    const q = soloRun.quiz.questions[soloRun.index];
    if (isSlideQuestion(q)) return;
    const isPoll = isPollQuestion(q);
    const isCorrect = isPoll ? true : optIdx === Number(q.correctIndex);
    const limit = Math.max(5, soloRun.activeLimitSec);
    const { points: rawEarned, nextStreak } = computeQuizPointsForQuestion(
      q,
      isCorrect,
      soloRun.timeRemaining,
      limit,
      soloRun.streak
    );
    const diffMult = DIFFICULTY_CONFIG[difficulty].xpMultiplier;
    const finalEarned = isPoll ? rawEarned : Math.round(rawEarned * diffMult);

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
      correctCount: soloRun.correctCount + (isCorrect ? 1 : 0),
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
    const { points: rawEarned, nextStreak } = computeQuizPointsForQuestion(
      q,
      isCorrect,
      soloRun.timeRemaining,
      limit,
      soloRun.streak
    );
    const finalEarned = Math.round(rawEarned * DIFFICULTY_CONFIG[difficulty].xpMultiplier);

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
      correctCount: soloRun.correctCount + (isCorrect ? 1 : 0),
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
        xpDelta: Math.max(40, Math.round(soloRun.score / 25) + 10),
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
      toast(`Room ${pin} open (${mode === 'LOCAL' ? 'Cross-Tab Local' : 'Cloud Live'})!`, 'info');
    } catch (err) {
      if (err instanceof Error && err.message === 'CLOUD_SIGN_IN_REQUIRED') {
        setCloudPromptAction({ kind: 'HOST', pack });
      } else {
        toast(formatRoomErrorMessage(err, 'Could not host room.'), 'error');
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
      sfx.playSuccess();
    } catch (err) {
      if (err instanceof Error && err.message === 'CLOUD_SIGN_IN_REQUIRED') {
        setCloudPromptAction({ kind: 'JOIN' });
      } else {
        toast(formatRoomErrorMessage(err, 'Could not join room.'), 'error');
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
      const { points, nextStreak } = computeQuizPointsForQuestion(q, isCorrect, roomTimeLeft, limit, curStreak);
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
      const { points, nextStreak } = computeQuizPointsForQuestion(q, isCorrect, roomTimeLeft, limit, curStreak);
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
        className={`stack-lg ${projectorMode ? 'is-projector-mode' : ''}`}
        data-testid="live-quiz-room"
      >
        {/* Prominent Host/Player PIN Control Header */}
        {(() => {
          const kickablePlayers = players.filter((p) => {
            const pUid = p.playerUid || p.uid;
            return pUid !== room.hostUid && pUid !== currentUid;
          });
          return (
            <div className="host-pin-hero" data-testid="quiz-host-banner">
              <div className="host-pin-hero-top">
                <div className="stack-xs" style={{ gap: 4, minWidth: 0, flex: 1 }}>
                  <div className="row-wrap">
                    <span className="badge-pill" style={{ background: 'rgba(255,255,255,0.2)', color: '#FFFFFF' }}>
                      {isHost ? '🎙️ HOST STAGE' : '🙋 PLAYER STAGE'}
                    </span>
                    <span className="badge-pill" style={{ background: 'rgba(255,255,255,0.2)', color: '#FFFFFF' }}>
                      {room.cefrLevel} · {roomSession.mode}
                    </span>
                    {room.isStoryline ? (
                      <span className="badge-pill" style={{ background: 'rgba(251,191,36,0.28)', color: '#FFFFFF' }}>
                        📖 STORYLINE
                      </span>
                    ) : null}
                    <span className="badge-pill" style={{ background: 'rgba(255,255,255,0.2)', color: '#FFFFFF' }}>
                      👥 {players.length} joined
                    </span>
                    {room.locked ? (
                      <span
                        className="badge-pill"
                        data-testid="room-locked-badge"
                        style={{
                          background: 'rgba(255, 214, 102, 0.94)',
                          color: '#3A2500',
                          fontWeight: 800,
                        }}
                      >
                        🔒 Locked
                      </span>
                    ) : null}
                  </div>
                  <h1
                    dir={resolveTextDirection(room.quizTitle)}
                    className={`section-title ${hasArabicChars(room.quizTitle) ? 'arabic-text' : 'bidi-auto'}`}
                    style={{ margin: 0, color: '#FFFFFF' }}
                  >
                    {room.quizTitle}
                  </h1>
                </div>

                <div className="row-wrap" style={{ alignItems: 'center' }}>
                  <div className="host-pin-code" data-testid="live-room-pin">
                    {room.roomCode}
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm host-banner-ghost-btn"
                    data-testid="host-banner-sync-btn"
                    disabled={syncingRoom}
                    onClick={async () => {
                      setSyncingRoom(true);
                      try {
                        await syncQuizRoomNow(false);
                      } finally {
                        setSyncingRoom(false);
                      }
                    }}
                  >
                    {syncingRoom
                      ? isArabic
                        ? '↻ جارٍ التحديث…'
                        : '↻ Syncing…'
                      : isArabic
                      ? '↻ مزامنة'
                      : '↻ Sync'}
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${projectorMode ? 'btn-amber' : 'host-banner-ghost-btn'}`}
                    data-testid="host-banner-projector-btn"
                    onClick={toggleProjectorMode}
                  >
                    {projectorMode
                      ? isArabic
                        ? '✕ خروج العرض'
                        : '✕ Exit Projector'
                      : isArabic
                      ? '🖥️ وضع العرض'
                      : '🖥️ Projector'}
                  </button>
                  {isHost ? (
                    <>
                      <button
                        type="button"
                        className={`btn btn-sm ${room.locked ? 'btn-amber' : 'host-banner-ghost-btn'}`}
                        data-testid="host-banner-lock-toggle-btn"
                        aria-pressed={Boolean(room.locked)}
                        onClick={() => void toggleRoomLock()}
                      >
                        {room.locked
                          ? isArabic
                            ? '🔒 فتح الغرفة'
                            : '🔒 Unlock Room'
                          : isArabic
                          ? '🔓 قفل الغرفة'
                          : '🔓 Lock Room'}
                      </button>
                      <button
                        type="button"
                        className={`btn btn-sm ${hostManageOpen ? 'btn-amber' : 'host-banner-ghost-btn'}`}
                        data-testid="host-banner-kick-menu-btn"
                        aria-expanded={hostManageOpen}
                        onClick={() => setHostManageOpen((prev) => !prev)}
                      >
                        {isArabic ? `🚫 إزالة (${kickablePlayers.length})` : `🚫 Kick (${kickablePlayers.length})`}
                      </button>
                    </>
                  ) : null}
                  {roomSession.mode === 'LOCAL' && isHost ? (
                    <button
                      type="button"
                      className="btn btn-mint btn-sm"
                      disabled={bridgingCloud}
                      onClick={async () => {
                        if (isOfflineMode) {
                          setCloudPromptAction({ kind: 'BRIDGE' });
                          return;
                        }
                        setBridgingCloud(true);
                        try {
                          await connectLocalQuizRoomToCloud();
                        } catch (err) {
                          if (err instanceof Error && err.message === 'CLOUD_SIGN_IN_REQUIRED') {
                            setCloudPromptAction({ kind: 'BRIDGE' });
                          } else {
                            toast(formatRoomErrorMessage(err, 'Could not connect room to Cloud.'), 'error');
                          }
                        } finally {
                          setBridgingCloud(false);
                        }
                      }}
                      data-testid="quiz-connect-cloud-btn"
                    >
                      {bridgingCloud ? 'Connecting...' : '☁️ Connect to Cloud'}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="btn btn-sm host-banner-ghost-btn"
                    onClick={handleCopyPin}
                  >
                    {copiedPin ? '✓ Copied!' : '📋 Copy PIN'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger-soft btn-sm"
                    onClick={() => void leaveRoom()}
                  >
                    {isHost ? 'Close Room' : 'Leave Room'}
                  </button>
                </div>
              </div>

              {isHost && hostManageOpen ? (
                <div className="host-banner-kick-drawer" data-testid="host-banner-kick-drawer">
                  <div className="row-between row-wrap" style={{ gap: 8 }}>
                    <span className="xs" style={{ fontWeight: 800, color: 'rgba(255,255,255,0.94)' }}>
                      {kickablePlayers.length === 0
                        ? 'No players to remove yet.'
                        : `Manage active players (${kickablePlayers.length}) — tap twice to confirm removal:`}
                    </span>
                    <div className="row" style={{ gap: 6 }}>
                      <button
                        type="button"
                        className={`btn btn-sm ${room.locked ? 'btn-mint' : 'btn-amber'}`}
                        onClick={() => void toggleRoomLock()}
                      >
                        {room.locked ? '🔓 Open Room' : '🔒 Lock Now'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm host-banner-ghost-btn"
                        onClick={() => setHostManageOpen(false)}
                      >
                        Done
                      </button>
                    </div>
                  </div>
                  {kickablePlayers.length > 0 ? (
                    <div className="row-wrap" style={{ gap: 8 }}>
                      {kickablePlayers.map((p) => {
                        const pUid = p.playerUid || p.uid;
                        const isConfirming = confirmKickUid === pUid;
                        return (
                          <div key={pUid} className="host-banner-player-chip">
                            <span
                              style={{
                                width: 9,
                                height: 9,
                                borderRadius: '50%',
                                background: avatarColorForTag(p.avatarColor),
                                display: 'inline-block',
                                flexShrink: 0,
                              }}
                            />
                            <span dir={resolveTextDirection(p.nickname)} className="xs bidi-auto" style={{ fontWeight: 700, color: '#FFFFFF' }}>
                              {p.nickname}
                            </span>
                            <button
                              type="button"
                              className={`btn btn-sm lb-kick-btn ${isConfirming ? 'btn-danger-soft' : 'host-banner-ghost-btn'}`}
                              data-testid={`host-banner-kick-${pUid}`}
                              aria-label={isConfirming ? `Confirm kicking ${p.nickname}` : `Kick ${p.nickname}`}
                              onClick={() => {
                                if (isConfirming) {
                                  setConfirmKickUid(null);
                                  void kickRoomPlayer(pUid, p.nickname);
                                } else {
                                  setConfirmKickUid(pUid);
                                }
                              }}
                            >
                              {isConfirming ? 'Confirm Kick?' : 'Kick'}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          );
        })()}

        {roomSession.mode === 'LOCAL' && !isHost && room.bridgedCloudPin ? (
          <div className="cloud-bridge-banner">
            <span className="small" style={{ fontWeight: 700 }}>
              ☁️ Host connected this room to Cloud (<span className="mono">{room.bridgedCloudPin}</span>)!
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
              Switch to Cloud Room →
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
              <div className="stack-md">
                <div className="card stack-md">
                  <div className="row-between row-wrap">
                    <div>
                      <h2 className="card-title" style={{ margin: 0 }}>
                        Waiting Lobby ({players.length} joined)
                      </h2>
                      <span className="small muted">
                        {room.questions.length} items ready · Share PIN <strong className="mono">{room.roomCode}</strong>
                      </span>
                    </div>
                    {isHost ? (
                      <div className="row-wrap" style={{ gap: 8 }}>
                        <button
                          type="button"
                          className={`btn btn-sm ${room.locked ? 'btn-amber' : 'btn-outline'}`}
                          data-testid="room-lock-toggle-lobby-btn"
                          onClick={() => void toggleRoomLock()}
                        >
                          {room.locked ? '🔒 Unlock Room' : '🔓 Lock Room'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-mint"
                          onClick={() => {
                            play('quiz-transition');
                            void advanceRoomPhase(RoomStatus.QUESTION, 0);
                          }}
                        >
                          ▶ {isSlideQuestion(room.questions[0]) ? 'Start Deck (Slide 1)' : 'Start Question 1'}
                        </button>
                      </div>
                    ) : (
                      <span className="badge-pill">
                        {room.locked ? '🔒 Room locked · ' : ''}Waiting for host {room.hostName} to start...
                      </span>
                    )}
                  </div>

                  {players.length === 0 ? (
                    <div className="card card-soft-primary" style={{ padding: 14 }}>
                      <span className="small muted">
                        No contenders in the lobby yet. Invite friends with PIN <strong className="mono">{room.roomCode}</strong>!
                      </span>
                    </div>
                  ) : (
                    <div className="row-wrap">
                      {players.map((p) => {
                        const pUid = p.playerUid || p.uid;
                        const isRowHost = pUid === room.hostUid;
                        const canKick = isHost && !isRowHost && pUid !== currentUid;
                        const isConfirming = confirmKickUid === pUid;
                        return (
                          <div
                            key={pUid}
                            className="badge-pill lobby-player-pill"
                            style={{ padding: canKick ? '4px 6px 4px 12px' : '8px 12px', gap: 6 }}
                          >
                            <span
                              style={{
                                width: 10,
                                height: 10,
                                borderRadius: '50%',
                                background: avatarColorForTag(p.avatarColor),
                                display: 'inline-block',
                                flexShrink: 0,
                              }}
                            />
                            <span dir={resolveTextDirection(p.nickname)} className="bidi-auto">
                              {p.nickname}
                            </span>
                            {canKick ? (
                              <button
                                type="button"
                                className={`btn btn-sm lb-kick-btn ${isConfirming ? 'btn-danger-soft' : 'btn-ghost'}`}
                                data-testid={`lobby-kick-${pUid}`}
                                aria-label={isConfirming ? `Confirm removing ${p.nickname}` : `Remove ${p.nickname}`}
                                onClick={() => {
                                  if (isConfirming) {
                                    setConfirmKickUid(null);
                                    void kickRoomPlayer(pUid, p.nickname);
                                  } else {
                                    setConfirmKickUid(pUid);
                                  }
                                }}
                              >
                                {isConfirming ? 'Kick?' : '✕'}
                              </button>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            ) : null}

            {/* QUESTION OR SLIDE PHASE */}
            {room.status === RoomStatus.QUESTION && q ? (
              isSlide ? (
                <div className={`quiz-slide-stage ${slideAccentClass(q.slideAccent)}`}>
                  <div className="row-between row-wrap">
                    <span className="quiz-type-badge quiz-type-badge-slide">
                      {q.slideEmoji || '📖'}{' '}
                      {room.isStoryline
                        ? `Story Slide ${room.currentQuestionIndex + 1} / ${room.questions.length}`
                        : `Slide ${room.currentQuestionIndex + 1} / ${room.questions.length}`}
                    </span>
                    <div className="row-wrap">
                      {room.isStoryline ? (
                        <span className="badge-pill card-soft-amber">📖 Storyline Chapter</span>
                      ) : null}
                      <span className="badge-pill">Untimed Story / Briefing Slide</span>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() =>
                          ttsSpeaker.speak(stripRichTextFormatting(q.prompt), {
                            lang: hasArabicChars(q.prompt) ? 'ar-SA' : 'en-US',
                          })
                        }
                      >
                        🔊 Listen
                      </button>
                    </div>
                  </div>
                  <div className="row" style={{ gap: 14, alignItems: 'flex-start' }}>
                    <div className="quiz-slide-emoji" aria-hidden="true">
                      {q.slideEmoji || '📖'}
                    </div>
                    <div className="stack-xs" style={{ flex: 1 }}>
                      <h2
                        dir={resolveTextDirection(q.prompt)}
                        className={`section-title bidi-auto ${hasArabicChars(q.prompt) ? 'arabic-text' : ''}`}
                        style={{ margin: 0 }}
                      >
                        <FormattedText text={q.prompt} />
                      </h2>
                      {q.slideSubtitle ? (
                        <p
                          dir={resolveTextDirection(q.slideSubtitle)}
                          className={`small muted bidi-auto ${hasArabicChars(q.slideSubtitle) ? 'arabic-text' : ''}`}
                          style={{ margin: 0 }}
                        >
                          <FormattedText text={q.slideSubtitle} />
                        </p>
                      ) : null}
                    </div>
                  </div>
                  {renderQuestionMedia(q)}
                  {q.bullets && q.bullets.length > 0 ? (
                    <ul className="quiz-slide-bullets">
                      {q.bullets.map((b, bi) => (
                        <li
                          key={bi}
                          dir={resolveTextDirection(b)}
                          className={hasArabicChars(b) ? 'arabic-text' : 'bidi-auto'}
                        >
                          <FormattedText text={b} />
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {q.slideArabicNote ? (
                    <div className="quiz-slide-arabic-note arabic-text" dir="rtl">
                      <FormattedText text={q.slideArabicNote} />
                    </div>
                  ) : null}
                  {q.tip ? (
                    <span
                      dir={resolveTextDirection(q.tip)}
                      className={`xs muted bidi-auto ${hasArabicChars(q.tip) ? 'arabic-text' : ''}`}
                    >
                      💡 <bdi dir={resolveTextDirection(q.tip)}><FormattedText text={q.tip} /></bdi>
                    </span>
                  ) : null}
                  {/* Player "Finished Reading" confirmation + Host readiness controls */}
                  {(!isHost || amIJoinedPlayer) ? (
                    hasAnsweredCurrent ? (
                      <div
                        className="card card-soft-mint row-between row-wrap"
                        style={{ padding: '12px 16px', gap: 10 }}
                        data-testid="slide-ready-confirmed"
                      >
                        <div className="stack-xs" style={{ gap: 2 }}>
                          <span className="small" style={{ fontWeight: 800 }}>
                            ✓ Finished reading — waiting for host to open the next item
                          </span>
                          <span className="xs arabic-text" dir="rtl" style={{ fontWeight: 700 }}>
                            أنهيت القراءة — بانتظار المضيف لفتح السؤال التالي
                          </span>
                        </div>
                        <span className="badge-pill card-soft-mint">✓ Ready ({slideReadiness.readyCount}/{Math.max(1, slideReadiness.totalPlayers)})</span>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-mint btn-full"
                        data-testid="slide-finished-reading-btn"
                        style={{ minHeight: 50, fontSize: 15, fontWeight: 800 }}
                        onClick={() => {
                          const me = players.find((p) => (p.playerUid || p.uid) === currentUid);
                          play('button-click');
                          void submitRoomAnswer(0, true, 0, Number(me?.streak || 0), 'READY', {
                            preserveStreak: true,
                          });
                        }}
                      >
                        <span>
                          ✓ I Finished Reading — Ready{' '}
                          <bdi className="arabic-text" dir="rtl" style={{ fontWeight: 700 }}>
                            · أنهيت القراءة
                          </bdi>
                        </span>
                      </button>
                    )
                  ) : null}

                  {isHost ? (
                    <div className="stack-sm">
                      <div
                        className={`card stack-xs ${slideReadiness.allReady ? 'card-soft-mint' : 'card-soft'}`}
                        style={{ padding: '12px 14px' }}
                        data-testid="host-slide-readiness-status"
                      >
                        <div className="row-between row-wrap" style={{ gap: 8 }}>
                          <span className="small" style={{ fontWeight: 800 }}>
                            📖 Storyline Reader Progress
                          </span>
                          <span className="badge-pill mono" style={{ fontWeight: 800 }}>
                            {slideReadiness.readyCount} / {slideReadiness.totalPlayers} finished reading
                          </span>
                        </div>
                        {slideReadiness.totalPlayers > 0 ? (
                          <div className="progress-track" aria-hidden="true">
                            <div
                              className="progress-fill"
                              style={{
                                width: `${Math.min(
                                  100,
                                  Math.round((slideReadiness.readyCount / slideReadiness.totalPlayers) * 100)
                                )}%`,
                              }}
                            />
                          </div>
                        ) : null}
                        {slideReadiness.allReady ? (
                          <div
                            className="row-between row-wrap"
                            data-testid="host-all-readers-ready"
                            style={{ gap: 6 }}
                          >
                            <span className="small" style={{ fontWeight: 800 }}>
                              ✓ All players finished reading! Ready for the next item.
                            </span>
                            <span className="xs arabic-text" dir="rtl" style={{ fontWeight: 700 }}>
                              جميع اللاعبين أنهوا القراءة!
                            </span>
                          </div>
                        ) : (
                          <span className="xs muted">
                            {slideReadiness.totalPlayers === 0
                              ? 'Share the room PIN or advance whenever you are ready.'
                              : `${slideReadiness.pendingCount} contender(s) still reading — you can wait for them or proceed anytime.`}
                          </span>
                        )}
                      </div>

                      <div className="row-wrap">
                        {room.currentQuestionIndex + 1 < room.questions.length ? (
                          <button
                            type="button"
                            className={`btn ${slideReadiness.allReady ? 'btn-mint' : 'btn-primary'}`}
                            data-testid="host-slide-next-btn"
                            style={{ minHeight: 48 }}
                            onClick={() => {
                              playEffect('answer-reveal');
                              void advanceRoomPhase(RoomStatus.QUESTION, room.currentQuestionIndex + 1);
                            }}
                          >
                            {room.isStoryline
                              ? `Continue Story (Item ${room.currentQuestionIndex + 2}) →`
                              : `Continue to Item ${room.currentQuestionIndex + 2} →`}
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-mint"
                            data-testid="host-slide-next-btn"
                            style={{ minHeight: 48 }}
                            onClick={() => {
                              playEffect('game-win');
                              void advanceRoomPhase(RoomStatus.PODIUM, room.currentQuestionIndex);
                            }}
                          >
                            🏆 Show Final Podium
                          </button>
                        )}
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : (
                <div className="card stack-md">
                  <div className="row-between row-wrap">
                    <div className="row-wrap">
                      <span className="mono small" style={{ fontWeight: 800 }}>
                        Item {room.currentQuestionIndex + 1} / {room.questions.length}
                      </span>
                      <span className={`quiz-type-badge ${typeMeta.badgeClass}`}>
                        {typeMeta.icon} {typeMeta.label}
                      </span>
                    </div>
                    <div className="row-wrap" style={{ gap: 8 }}>
                      <span className="badge-pill">
                        {answeredCount}/{players.length} answered
                      </span>
                      {room.paused ? (
                        <span className="quiz-pause-pill" data-testid="room-paused-badge">
                          ⏸ PAUSED
                        </span>
                      ) : null}
                      <span className="mono badge-pill tabular-nums" style={{ fontWeight: 800 }}>
                        ⏱ {roomTimeLeft}s
                      </span>
                    </div>
                  </div>

                  {(() => {
                    const limitSec = Math.max(1, resolveQuestionLimitSec(q, DifficultyLevel.MEDIUM));
                    const pct = Math.max(0, Math.min(100, Math.round((roomTimeLeft / limitSec) * 100)));
                    const urgencyClass = roomTimeLeft <= 5 || pct <= 25 ? 'is-urgent' : pct <= 50 ? 'is-warning' : '';
                    return (
                      <div
                        className="quiz-countdown-track"
                        role="progressbar"
                        aria-label="Question countdown timer"
                        aria-valuemin={0}
                        aria-valuemax={limitSec}
                        aria-valuenow={Math.max(0, Math.min(limitSec, roomTimeLeft))}
                        data-testid="room-countdown-progress"
                      >
                        <div
                          className={`quiz-countdown-fill ${urgencyClass} ${room.paused ? 'is-paused' : ''}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    );
                  })()}

                  {isHost ? (
                    <div className="row-wrap" style={{ gap: 8 }} data-testid="room-host-controls">
                      <button
                        type="button"
                        className={`btn btn-sm ${room.paused ? 'btn-mint' : 'btn-outline'}`}
                        data-testid="room-pause-toggle-btn"
                        onClick={() => void toggleRoomPause()}
                      >
                        {room.paused ? '▶ Resume Quiz' : '⏸ Pause Quiz'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        data-testid="room-extend-timer-btn"
                        onClick={() => void extendRoomTimer(10)}
                      >
                        +10s
                      </button>
                      <button
                        type="button"
                        className={`btn btn-sm ${room.locked ? 'btn-amber' : 'btn-outline'}`}
                        data-testid="room-lock-toggle-btn"
                        onClick={() => void toggleRoomLock()}
                      >
                        {room.locked ? '🔒 Unlock' : '🔓 Lock'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        data-testid="room-reveal-now-btn"
                        onClick={() => {
                          autoRevealTriggeredKeyRef.current = `${room.roomCode}:${room.currentQuestionIndex}`;
                          playEffect('answer-reveal');
                          void advanceRoomPhase(RoomStatus.REVEAL, room.currentQuestionIndex);
                        }}
                      >
                        {isPoll ? 'Reveal Poll Results →' : 'Reveal Answer →'}
                      </button>
                    </div>
                  ) : null}

                  {room.paused ? (
                    <div
                      className="card card-soft-amber row-between row-wrap"
                      style={{ padding: 12 }}
                      data-testid="room-paused-banner"
                    >
                      <span className="small" style={{ fontWeight: 700 }}>
                        ⏸ Quiz paused by host — timer and answer submissions are frozen.
                      </span>
                      {isHost ? (
                        <button
                          type="button"
                          className="btn btn-mint btn-sm"
                          onClick={() => void toggleRoomPause()}
                        >
                          ▶ Resume Quiz
                        </button>
                      ) : null}
                    </div>
                  ) : null}

                  <h2
                    dir={resolveTextDirection(q.prompt)}
                    className={`section-title bidi-auto ${hasArabicChars(q.prompt) ? 'arabic-text' : ''}`}
                    style={{ margin: 0 }}
                  >
                    <FormattedText text={q.prompt} />
                  </h2>

                  {renderQuestionMedia(q)}

                  {isTypeQ ? (
                    <form onSubmit={(e) => void handleRoomTypeSubmit(e)} className="type-answer-stage">
                      <label htmlFor="room-type-answer-input" className="field-label" style={{ margin: 0 }}>
                        Type your short exact answer:
                      </label>
                      <div className="row-wrap">
                        <input
                          id="room-type-answer-input"
                          type="text"
                          dir="auto"
                          disabled={!canSubmitRoomAnswer}
                          className="field flex-1"
                          style={{ minWidth: 180 }}
                          value={roomTypedAnswer}
                          onChange={(e) => setRoomTypedAnswer(e.target.value)}
                          placeholder={roomPaused ? 'Quiz paused by host...' : 'Type answer here...'}
                        />
                        <button
                          type="submit"
                          className="btn btn-primary"
                          disabled={!canSubmitRoomAnswer || !roomTypedAnswer.trim()}
                        >
                          Submit Answer →
                        </button>
                      </div>
                    </form>
                  ) : isTfQ ? (
                    <div className="tf-duel-grid" key={`room-tf-${room.currentQuestionIndex}`}>
                      {q.options.slice(0, 2).map((opt, idx) => (
                        <button
                          key={`room-tf-${room.currentQuestionIndex}-${idx}`}
                          type="button"
                          dir={resolveTextDirection(opt)}
                          disabled={!canSubmitRoomAnswer}
                          onClick={(e) => {
                            e.currentTarget.blur();
                            void handlePlayerAnswer(idx);
                          }}
                          className={`tf-tile ${idx === 0 ? 'tf-tile-true' : 'tf-tile-false'} ${
                            hasArabicChars(opt) ? 'arabic-text' : 'bidi-auto'
                          } ${!canSubmitRoomAnswer && selectedOptionIndex !== idx ? 'dimmed' : ''} ${
                            selectedOptionIndex === idx ? 'selected-ring' : ''
                          }`}
                        >
                          <span className="tf-tile-badge" aria-hidden="true">
                            {idx === 0 ? '✓' : '✕'}
                          </span>
                          <span><FormattedText text={opt} /></span>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="kahoot-grid" key={`room-q-${room.currentQuestionIndex}`}>
                      {q.options.map((opt, idx) => (
                        <button
                          key={`room-${room.currentQuestionIndex}-${idx}`}
                          type="button"
                          dir={resolveTextDirection(opt)}
                          disabled={!canSubmitRoomAnswer}
                          onClick={(e) => {
                            e.currentTarget.blur();
                            void handlePlayerAnswer(idx);
                          }}
                          className={`kahoot-tile c-${idx % 4} ${hasArabicChars(opt) ? 'arabic-text' : 'bidi-auto'} ${
                            !canSubmitRoomAnswer && selectedOptionIndex !== idx ? 'dimmed' : ''
                          } ${selectedOptionIndex === idx ? 'selected-ring' : ''}`}
                        >
                          <span className="kahoot-shape-badge" aria-hidden="true">
                            {KAHOOT_SHAPES[idx % 4]}
                          </span>
                          <span><FormattedText text={opt} /></span>
                        </button>
                      ))}
                    </div>
                  )}

                  {hasAnsweredCurrent ? (
                    <div className="card card-soft-primary" style={{ padding: 12 }}>
                      <span className="small" style={{ fontWeight: 700 }}>
                        {isPoll ? 'Vote recorded!' : 'Answer locked in!'} Auto-reveals when everyone answers or time hits 0s.
                      </span>
                    </div>
                  ) : isHost && !amIJoinedPlayer && !roomPaused ? (
                    <div className="card card-soft-primary" style={{ padding: 12 }}>
                      <span className="small" style={{ fontWeight: 700 }}>
                        Waiting for contenders ({answeredCount}/{players.length}) — auto-reveals when everyone answers or timer hits 0s.
                      </span>
                    </div>
                  ) : null}
                </div>
              )
            ) : null}

            {/* REVEAL PHASE + ANSWER DISTRIBUTION VISUALIZATION + POST-QUESTION LEADERBOARD */}
            {room.status === RoomStatus.REVEAL && q ? (
              <div className="stack-md">
                <div className="card stack-md">
                  <div className="row-between row-wrap">
                    <div className="row-wrap">
                      <span className="mono small" style={{ fontWeight: 800 }}>
                        {isPoll ? `Poll Results · #${room.currentQuestionIndex + 1}` : `Answer Revealed · #${room.currentQuestionIndex + 1}`}
                      </span>
                      <span className={`quiz-type-badge ${typeMeta.badgeClass}`}>
                        {typeMeta.icon} {typeMeta.label}
                      </span>
                    </div>
                    {isPoll ? (
                      <span className="badge-pill card-soft-mint">Open Community Vote</span>
                    ) : isTypeQ ? (
                      <span
                        dir={resolveTextDirection(q.acceptedAnswers?.[0] || q.options?.[0])}
                        className={`badge-pill ${hasArabicChars(q.acceptedAnswers?.[0] || q.options?.[0]) ? 'arabic-text' : ''}`}
                        style={{ background: 'var(--tertiary-soft)', color: 'var(--on-tertiary-soft)' }}
                      >
                        ✓ {q.acceptedAnswers?.[0] || q.options?.[0]}
                      </span>
                    ) : (() => {
                      const correctOpt = q.options[Number(q.correctIndex)] ?? q.options[0] ?? '';
                      return (
                        <span
                          dir={resolveTextDirection(correctOpt)}
                          className={`badge-pill ${hasArabicChars(correctOpt) ? 'arabic-text' : ''}`}
                          style={{ background: 'var(--tertiary-soft)', color: 'var(--on-tertiary-soft)' }}
                        >
                          ✓ <bdi dir={resolveTextDirection(correctOpt)}><FormattedText text={correctOpt} /></bdi>
                        </span>
                      );
                    })()}
                  </div>

                  <h2
                    dir={resolveTextDirection(q.prompt)}
                    className={`section-title bidi-auto ${hasArabicChars(q.prompt) ? 'arabic-text' : ''}`}
                    style={{ margin: 0 }}
                  >
                    <FormattedText text={q.prompt} />
                  </h2>

                  {renderQuestionMedia(q)}

                  {isTypeQ ? (
                    <div className="stack-xs">
                      <span className="xs muted" style={{ fontWeight: 800 }}>
                        ACCEPTED ANSWERS &amp; CONTENDER RESPONSES
                      </span>
                      <div className="row-wrap">
                        {(q.acceptedAnswers || q.options || []).map((ans, ai) => (
                          <span
                            key={ai}
                            dir={resolveTextDirection(ans)}
                            className={`type-answer-chip is-hit ${hasArabicChars(ans) ? 'arabic-text' : ''}`}
                          >
                            ✓ <bdi dir={resolveTextDirection(ans)}>{ans}</bdi>
                          </span>
                        ))}
                      </div>
                      {typedResponses.length > 0 ? (
                        <div className="row-wrap">
                          {typedResponses.map((resp, ri) => (
                            <span
                              key={ri}
                              dir={resolveTextDirection(resp.text)}
                              className={`type-answer-chip ${resp.correct ? 'is-hit' : ''} ${hasArabicChars(resp.text) ? 'arabic-text' : ''}`}
                            >
                              {resp.correct ? '✓' : '·'} <bdi dir={resolveTextDirection(resp.text)}>{resp.text}</bdi> ({resp.count})
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="xs muted">No typed responses submitted this round.</span>
                      )}
                    </div>
                  ) : isPoll ? (() => {
                    const pollTotalVotes = optionVotes.reduce((sum, n) => sum + n, 0);
                    return (
                      <div className="stack-xs" data-testid="poll-distribution-bars">
                        <span className="xs muted" style={{ fontWeight: 800 }}>
                          LIVE POLL RESULTS ({pollTotalVotes} {pollTotalVotes === 1 ? 'vote' : 'votes'})
                        </span>
                        {q.options.map((opt, idx) => {
                          const votes = optionVotes[idx] || 0;
                          const pct = pollTotalVotes > 0 ? Math.round((votes / pollTotalVotes) * 100) : 0;
                          const colors = ['#E21B3C', '#1368CE', '#D89E00', '#26890C'];
                          return (
                            <div key={idx} className="poll-bar-row">
                              <div className="row-between">
                                <span dir={resolveTextDirection(opt)} className={`small ${hasArabicChars(opt) ? 'arabic-text' : ''}`} style={{ fontWeight: 700 }}>
                                  {KAHOOT_SHAPES[idx % 4]} <FormattedText text={opt} />
                                </span>
                                <span className="mono xs tabular-nums" style={{ fontWeight: 800 }}>
                                  {votes} ({pct}%)
                                </span>
                              </div>
                              <div className="poll-bar-track">
                                <div className="poll-bar-fill" style={{ width: `${Math.max(4, pct)}%`, background: colors[idx % 4] }} />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })() : (
                    <div className="stack-xs">
                      <span className="xs muted" style={{ fontWeight: 800 }}>
                        LIVE ANSWER DISTRIBUTION
                      </span>
                      <div
                        className="dist-chart"
                        style={isTfQ ? { gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' } : undefined}
                        data-testid="answer-distribution-chart"
                      >
                        {q.options.slice(0, isTfQ ? 2 : 4).map((opt, idx) => {
                          const votes = optionVotes[idx] || 0;
                          const pct = Math.round((votes / totalVotes) * 100);
                          const isRight = idx === Number(q.correctIndex);
                          return (
                            <div key={idx} className="dist-col">
                              <span className="xs mono tabular-nums" style={{ fontWeight: 800 }}>
                                {votes} {isRight ? '✓' : ''}
                              </span>
                              <div className="dist-bar-wrap">
                                <div
                                  className={`dist-bar-fill c-${idx % 4} ${isRight ? 'is-correct' : ''}`}
                                  style={{ height: `${Math.max(8, votes > 0 ? pct : 8)}%` }}
                                />
                              </div>
                              <span
                                dir={resolveTextDirection(opt)}
                                className={`xs ${hasArabicChars(opt) ? 'arabic-text' : 'bidi-auto'}`}
                                style={{
                                  fontWeight: isRight ? 800 : 600,
                                  textAlign: 'center',
                                  maxWidth: '100%',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                  whiteSpace: 'nowrap',
                                }}
                              >
                                {KAHOOT_SHAPES[idx % 4]} <FormattedText text={opt} />
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {q.tip ? (
                    <div className="card card-soft-mint" style={{ padding: 12 }}>
                      <span
                        dir={resolveTextDirection(q.tip)}
                        className={`small bidi-auto ${hasArabicChars(q.tip) ? 'arabic-text' : ''}`}
                        style={{ display: 'block' }}
                      >
                        💡 <bdi dir={resolveTextDirection(q.tip)}><FormattedText text={q.tip} /></bdi>
                      </span>
                    </div>
                  ) : null}

                  {isHost ? (
                    <div className="row-wrap">
                      {room.currentQuestionIndex + 1 < room.questions.length ? (
                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={() => {
                            playEffect('answer-reveal');
                            void advanceRoomPhase(RoomStatus.QUESTION, room.currentQuestionIndex + 1);
                          }}
                        >
                          Next Item ({room.currentQuestionIndex + 2}/{room.questions.length}) →
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-mint"
                          onClick={() => {
                            playEffect('game-win');
                            void advanceRoomPhase(RoomStatus.PODIUM, room.currentQuestionIndex);
                          }}
                        >
                          🏆 Show Final Podium
                        </button>
                      )}
                    </div>
                  ) : (
                    <span className="small muted">Waiting for host to advance to the next item...</span>
                  )}
                </div>

                <PostQuestionLeaderboardPanel
                  title={`Leaderboard After Item ${room.currentQuestionIndex + 1}`}
                  standings={revealStandings}
                  hostUid={room.hostUid}
                  onKickPlayer={isHost ? (uid, nick) => void kickRoomPlayer(uid, nick) : undefined}
                />
              </div>
            ) : null}

            {/* PODIUM PHASE */}
            {room.status === RoomStatus.PODIUM ? (
              <div className="card stack-md" style={{ alignItems: 'center', textAlign: 'center' }}>
                <TrophyCanvas size={112} />
                <h2 className="display-title" style={{ margin: 0 }}>
                  {isArabic ? 'منصة التتويج النهائية!' : 'Final Club Podium!'}
                </h2>
                <div style={{ width: '100%' }}>
                  <PostQuestionLeaderboardPanel
                    title={isArabic ? 'الترتيب النهائي' : 'Final Rankings'}
                    standings={revealStandings}
                    hostUid={room.hostUid}
                  />
                </div>
                <div className="recap-action-bar row-wrap" style={{ justifyContent: 'center', gap: 8 }} data-testid="live-podium-recap-bar">
                  <button
                    type="button"
                    className="btn btn-mint btn-sm"
                    data-testid="live-recap-share-btn"
                    onClick={() =>
                      void handleShareRecap(room.quizTitle, room.roomCode, mapStandingsToRecapRows(revealStandings))
                    }
                  >
                    {isArabic ? '📤 مشاركة النتائج' : '📤 Share Recap'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    data-testid="live-recap-copy-btn"
                    onClick={() =>
                      void handleCopyRecapText(room.quizTitle, room.roomCode, mapStandingsToRecapRows(revealStandings))
                    }
                  >
                    {isArabic ? '📋 نسخ الملخص' : '📋 Copy Summary'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    data-testid="live-recap-csv-btn"
                    onClick={() =>
                      handleExportRecapCsv(room.quizTitle, room.roomCode, mapStandingsToRecapRows(revealStandings))
                    }
                  >
                    {isArabic ? '⬇️ تصدير CSV' : '⬇️ Download CSV'}
                  </button>
                </div>
                <button type="button" className="btn btn-primary" onClick={() => void leaveRoom()}>
                  {isArabic ? 'الخروج من المنصة' : 'Exit Podium'}
                </button>
              </div>
            ) : null}
          </div>

          {/* Side Column: Live Player Roster Status + Room Chat & WhatsApp Stickers */}
          <aside className="stack-md">
            <section className="card stack-xs" aria-label="Connected players status">
              <div className="row-between">
                <h3 className="card-title" style={{ margin: 0 }}>
                  Contenders ({players.length})
                </h3>
                {room.status === RoomStatus.QUESTION ? (
                  <span className="badge-pill card-soft-mint mono">
                    {answeredCount}/{players.length} {isSlide ? 'read' : 'in'}
                  </span>
                ) : null}
              </div>
              {players.length === 0 ? (
                <span className="xs muted">Players who join with PIN {room.roomCode} appear here live.</span>
              ) : (
                <div className="stack-xs chat-feed-scroll" style={{ maxHeight: 240, overflowY: 'auto' }}>
                  {players.map((p) => {
                    const pUid = p.playerUid || p.uid;
                    const answeredNow = Number(p.lastAnsweredQuestion ?? -1) === room.currentQuestionIndex;
                    const canKick = isHost && pUid !== room.hostUid && pUid !== currentUid;
                    const isConfirming = confirmKickUid === pUid;
                    return (
                      <div key={pUid} className="row-between" style={{ gap: 8 }}>
                        <div className="row" style={{ gap: 8, minWidth: 0 }}>
                          <span
                            style={{
                              width: 10,
                              height: 10,
                              borderRadius: '50%',
                              background: avatarColorForTag(p.avatarColor),
                              flexShrink: 0,
                            }}
                          />
                          <span
                            dir={resolveTextDirection(p.nickname)}
                            className="small bidi-auto"
                            style={{ fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                          >
                            {p.nickname}
                          </span>
                        </div>
                        <div className="row" style={{ gap: 6, flexShrink: 0, alignItems: 'center' }}>
                          {room.status === RoomStatus.QUESTION ? (
                            <span className="xs">
                              {isSlide ? (answeredNow ? '✅ Read' : '⏳ Reading') : answeredNow ? '✅' : '⏳'}
                            </span>
                          ) : null}
                          <span className="xs mono tabular-nums" style={{ fontWeight: 800 }}>
                            {p.score}
                          </span>
                          {canKick ? (
                            <button
                              type="button"
                              className={`btn btn-sm lb-kick-btn ${isConfirming ? 'btn-danger-soft' : 'btn-ghost'}`}
                              data-testid={`roster-kick-${pUid}`}
                              aria-label={isConfirming ? `Confirm removing ${p.nickname}` : `Remove ${p.nickname}`}
                              onClick={() => {
                                if (isConfirming) {
                                  setConfirmKickUid(null);
                                  void kickRoomPlayer(pUid, p.nickname);
                                } else {
                                  setConfirmKickUid(pUid);
                                }
                              }}
                            >
                              {isConfirming ? 'Kick?' : '✕'}
                            </button>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="card stack-sm" aria-label="Room chat and stickers">
              <div className="row-between">
                <h3 className="card-title" style={{ margin: 0 }}>
                  Player Chat &amp; Stickers
                </h3>
                <span className="xs muted">{roomMessages.length} msg(s)</span>
              </div>

              <div
                ref={roomChatFeedRef}
                className="chat-scroll card"
                style={{ padding: 10, minHeight: 180, maxHeight: 260 }}
                data-testid="quiz-room-chat-feed"
              >
                {roomMessages.length === 0 ? (
                  <p className="small muted" style={{ textAlign: 'center', margin: '18px 0' }}>
                    Chat between players or drop a WhatsApp sticker!
                  </p>
                ) : (
                  roomMessages.map((m) => {
                    const mine = m.senderUid === currentUid;
                    const st = parseStickerMessage(m.text);
                    return (
                      <div key={m.id} className={`chat-bubble ${mine ? 'mine' : ''}`}>
                        <div className="row-between" style={{ gap: 8, marginBottom: 4 }}>
                          <span dir={resolveTextDirection(m.senderName)} className="xs muted bidi-auto" style={{ fontWeight: 700 }}>
                            {m.senderName} {m.hostSender ? '· Host' : ''}
                          </span>
                          {(mine || isHost) && !(roomSession.mode === 'CLOUD' && isOfflineMode) ? (
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              style={{ minHeight: 24, padding: '0 6px', fontSize: '0.72rem' }}
                              aria-label={`Delete message from ${m.senderName}`}
                              onClick={() => void deleteRoomChatMessage(m.id)}
                            >
                              ✕
                            </button>
                          ) : null}
                        </div>
                        {st ? (
                          <StickerBubble stickerId={st.id} label={st.label} emoji={st.emoji} />
                        ) : (
                          <span
                            dir={resolveTextDirection(m.text)}
                            className={`bidi-auto ${hasArabicChars(m.text) ? 'arabic-text' : ''}`}
                            style={{ display: 'block' }}
                          >
                            {m.text}
                          </span>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              {showRoomStickers ? (
                <StickerPickerDrawer
                  onClose={() => setShowRoomStickers(false)}
                  onSelect={(st) => {
                    play('sticker-pop');
                    void sendRoomChatMessage(encodeStickerMessage(st), 'REACTION');
                    setShowRoomStickers(false);
                  }}
                />
              ) : null}

              <form onSubmit={(e) => void handleSendRoomChat(e)} className="row">
                <button
                  type="button"
                  className="btn-icon"
                  aria-label="Open room stickers"
                  onClick={() => {
                    play('button-click');
                    setShowRoomStickers((v) => !v);
                  }}
                >
                  😊
                </button>
                <input
                  ref={roomChatInputRef}
                  type="text"
                  dir="auto"
                  className="field flex-1"
                  data-testid="quiz-room-chat-input"
                  value={roomChatText}
                  onChange={(e) => setRoomChatText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.nativeEvent.isComposing && e.key === 'Enter') {
                      e.preventDefault();
                    }
                  }}
                  placeholder="Chat with players..."
                  aria-label="Room chat message"
                />
                <button type="submit" className="btn btn-primary btn-sm" disabled={sendingRoomChat || !roomChatText.trim()}>
                  Send
                </button>
              </form>
            </section>
          </aside>
        </div>
      </div>
    );
  }

  // --- SOLO BLITZ ACTIVE VIEW ---
  if (soloRun) {
    const q = soloRun.quiz.questions[soloRun.index];
    const qType = getQuestionType(q);
    const isSlide = qType === 'SLIDE';
    const isPoll = qType === 'POLL';
    const isTypeQ = qType === 'TYPE_ANSWER';
    const isTfQ = qType === 'TRUE_FALSE';
    const typeMeta = TYPE_META[qType];
    const limit = soloRun.activeLimitSec;
    const compSummary = summarizeQuizComposition(soloRun.quiz.questions);
    const nonSlideTotal = Math.max(1, soloRun.quiz.questions.filter((item) => !isSlideQuestion(item)).length);

    if (soloRun.finished) {
      const accuracy =
        compSummary.total === compSummary.slides
          ? 100
          : Math.min(100, Math.round((soloRun.correctCount / nonSlideTotal) * 100));
      return (
        <div className="stack-lg">
          <div className="card stack-md" style={{ alignItems: 'center', textAlign: 'center' }}>
            <TrophyCanvas size={110} />
            <h1 className="display-title" style={{ margin: 0 }}>
              Blitz Complete!
            </h1>
            <p className="small muted" style={{ margin: 0 }}>
              <bdi dir={resolveTextDirection(soloRun.quiz.title)} className={hasArabicChars(soloRun.quiz.title) ? 'arabic-text' : ''}>
                {soloRun.quiz.title}
              </bdi>{' '}
              · {soloRun.correctCount}/{nonSlideTotal} scored ({accuracy}%)
              {compSummary.slides > 0 ? ` · ${compSummary.slides} teaching slide(s) reviewed` : ''}
            </p>
            <div className="badge-pill" style={{ fontSize: '1.1rem', padding: '10px 18px' }}>
              Final Score: <span className="mono tabular-nums">{soloRun.score.toLocaleString()}</span> pts
            </div>
            <div style={{ width: '100%', textAlign: 'left' }}>
              <PostQuestionLeaderboardPanel
                title={isArabic ? 'مقارنة ترتيب النادي' : 'Club Standings Comparison'}
                standings={soloRevealStandings}
              />
            </div>
            <div className="recap-action-bar row-wrap" style={{ justifyContent: 'center', gap: 8 }} data-testid="solo-podium-recap-bar">
              <button
                type="button"
                className="btn btn-mint btn-sm"
                data-testid="solo-recap-share-btn"
                onClick={() =>
                  void handleShareRecap(soloRun.quiz.title, null, mapStandingsToRecapRows(soloRevealStandings))
                }
              >
                {isArabic ? '📤 مشاركة النتائج' : '📤 Share Recap'}
              </button>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                data-testid="solo-recap-copy-btn"
                onClick={() =>
                  void handleCopyRecapText(soloRun.quiz.title, null, mapStandingsToRecapRows(soloRevealStandings))
                }
              >
                {isArabic ? '📋 نسخ الملخص' : '📋 Copy Summary'}
              </button>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                data-testid="solo-recap-csv-btn"
                onClick={() =>
                  handleExportRecapCsv(soloRun.quiz.title, null, mapStandingsToRecapRows(soloRevealStandings))
                }
              >
                {isArabic ? '⬇️ تصدير CSV' : '⬇️ Download CSV'}
              </button>
            </div>
            <div className="row-wrap">
              <button type="button" className="btn btn-primary" onClick={() => startSoloBlitz(soloRun.quiz)}>
                {isArabic ? 'العب مجدداً' : 'Play Again'}
              </button>
              <button type="button" className="btn btn-outline" onClick={() => setSoloRun(null)}>
                {isArabic ? 'العودة لساحة الاختبارات' : 'Back to Quiz Clash'}
              </button>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="stack-lg">
        <div className="card row-between row-wrap">
          <div className="row-wrap">
            <span className="mono small" style={{ fontWeight: 800 }}>
              {isSlide ? 'Slide' : 'Item'} {soloRun.index + 1} / {soloRun.quiz.questions.length}
            </span>
            <span className={`quiz-type-badge ${typeMeta.badgeClass}`}>
              {typeMeta.icon} {typeMeta.label}
            </span>
            <CefrBadge level={soloRun.quiz.cefrLevel} />
            {soloRun.quiz.isOfflineFallback ? (
              <span className="badge-pill card-soft-amber">Offline Draft Mode</span>
            ) : null}
            <span className="badge-pill tabular-nums">Score: {soloRun.score.toLocaleString()}</span>
            {soloRun.streak >= 2 ? (
              <span className="badge-pill" style={{ background: 'var(--accent-soft)', color: 'var(--on-accent-soft)' }}>
                🔥 {soloRun.streak}x streak
              </span>
            ) : null}
          </div>
          <div className="row-wrap" style={{ gap: 8 }}>
            {!isSlide && soloRun.paused ? (
              <span className="quiz-pause-pill" data-testid="solo-paused-badge">
                ⏸ PAUSED
              </span>
            ) : null}
            <span className="mono badge-pill tabular-nums">
              {isSlide ? '📖 Untimed' : `⏱ ${soloRun.timeRemaining}s`}
            </span>
            {!isSlide && !soloRun.revealed && !soloRun.finished ? (
              <button
                type="button"
                className={`btn btn-sm ${soloRun.paused ? 'btn-mint' : 'btn-outline'}`}
                data-testid="solo-pause-toggle-btn"
                onClick={() => {
                  sfx.playClick();
                  setSoloRun((prev) =>
                    prev && !prev.revealed && !prev.finished ? { ...prev, paused: !prev.paused } : prev
                  );
                }}
              >
                {soloRun.paused ? '▶ Resume' : '⏸ Pause'}
              </button>
            ) : null}
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setSoloRun(null)}>
              Quit
            </button>
          </div>
        </div>

        {!isSlide ? (() => {
          const limitSec = Math.max(1, limit);
          const pct = Math.max(0, Math.min(100, Math.round((soloRun.timeRemaining / limitSec) * 100)));
          const urgencyClass = soloRun.timeRemaining <= 5 || pct <= 25 ? 'is-urgent' : pct <= 50 ? 'is-warning' : '';
          return (
            <div
              className="quiz-countdown-track"
              role="progressbar"
              aria-label="Question countdown timer"
              aria-valuemin={0}
              aria-valuemax={limitSec}
              aria-valuenow={Math.max(0, Math.min(limitSec, soloRun.timeRemaining))}
              data-testid="solo-countdown-progress"
            >
              <div
                className={`quiz-countdown-fill ${urgencyClass} ${soloRun.paused || soloRun.revealed ? 'is-paused' : ''}`}
                style={{ width: `${pct}%` }}
              />
            </div>
          );
        })() : null}

        {!isSlide && soloRun.paused ? (
          <div
            className="card card-soft-amber row-between row-wrap"
            style={{ padding: 12 }}
            data-testid="solo-paused-banner"
          >
            <span className="small" style={{ fontWeight: 700 }}>
              ⏸ Quiz paused — tap Resume to continue countdown.
            </span>
            <button
              type="button"
              className="btn btn-mint btn-sm"
              onClick={() => {
                sfx.playClick();
                setSoloRun((prev) => (prev ? { ...prev, paused: false } : prev));
              }}
            >
              ▶ Resume Quiz
            </button>
          </div>
        ) : null}

        {isSlide ? (
          <div className={`quiz-slide-stage ${slideAccentClass(q.slideAccent)}`} data-testid="solo-slide-stage">
            <div className="row-between row-wrap">
              <div className="row-wrap" style={{ gap: 6 }}>
                <span className="quiz-type-badge quiz-type-badge-slide">
                  {q.slideEmoji || '📖'}{' '}
                  {soloRun.quiz.isStoryline ? 'Storyline Slide · No Penalty' : 'Teaching Slide · No Penalty'}
                </span>
                {soloRun.quiz.isStoryline ? (
                  <span className="badge-pill card-soft-amber">📖 Storyline</span>
                ) : null}
              </div>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() =>
                  ttsSpeaker.speak(stripRichTextFormatting(q.prompt), {
                    lang: hasArabicChars(q.prompt) ? 'ar-SA' : 'en-US',
                  })
                }
              >
                🔊 Listen
              </button>
            </div>
            <div className="row" style={{ gap: 14, alignItems: 'flex-start' }}>
              <div className="quiz-slide-emoji" aria-hidden="true">
                {q.slideEmoji || '📖'}
              </div>
              <div className="stack-xs" style={{ flex: 1 }}>
                <h2
                  dir={resolveTextDirection(q.prompt)}
                  className={`section-title bidi-auto ${hasArabicChars(q.prompt) ? 'arabic-text' : ''}`}
                  style={{ margin: 0 }}
                >
                  <FormattedText text={q.prompt} />
                </h2>
                {q.slideSubtitle ? (
                  <p
                    dir={resolveTextDirection(q.slideSubtitle)}
                    className={`small muted bidi-auto ${hasArabicChars(q.slideSubtitle) ? 'arabic-text' : ''}`}
                    style={{ margin: 0 }}
                  >
                    <FormattedText text={q.slideSubtitle} />
                  </p>
                ) : null}
              </div>
            </div>
            {renderQuestionMedia(q)}
            {q.bullets && q.bullets.length > 0 ? (
              <ul className="quiz-slide-bullets">
                {q.bullets.map((b, bi) => (
                  <li key={bi} dir={resolveTextDirection(b)} className={hasArabicChars(b) ? 'arabic-text' : 'bidi-auto'}>
                    <FormattedText text={b} />
                  </li>
                ))}
              </ul>
            ) : null}
            {q.slideArabicNote ? (
              <div className="quiz-slide-arabic-note arabic-text" dir="rtl">
                <FormattedText text={q.slideArabicNote} />
              </div>
            ) : null}
            {q.tip ? (
              <span
                dir={resolveTextDirection(q.tip)}
                className={`xs muted bidi-auto ${hasArabicChars(q.tip) ? 'arabic-text' : ''}`}
              >
                💡 <bdi dir={resolveTextDirection(q.tip)}><FormattedText text={q.tip} /></bdi>
              </span>
            ) : null}
            <button
              type="button"
              className="btn btn-primary btn-full"
              style={{ minHeight: 48 }}
              onClick={handleSoloNext}
            >
              {soloRun.index + 1 >= soloRun.quiz.questions.length
                ? soloRun.quiz.isStoryline
                  ? '✓ Finished Reading — View Podium →'
                  : 'View Final Podium →'
                : soloRun.quiz.isStoryline
                  ? '✓ Finished Reading — Continue Story →'
                  : 'Continue →'}
            </button>
          </div>
        ) : (
          <div className="card stack-md">
            <h2
              dir={resolveTextDirection(q.prompt)}
              className={`section-title bidi-auto ${hasArabicChars(q.prompt) ? 'arabic-text' : ''}`}
              style={{ margin: 0 }}
            >
              <FormattedText text={q.prompt} />
            </h2>

            {renderQuestionMedia(q)}

            {isTypeQ ? (
              <form onSubmit={handleSoloTypeSubmit} className="type-answer-stage" key={`solo-type-${soloRun.index}`}>
                <label htmlFor="solo-type-answer-input" className="field-label" style={{ margin: 0 }}>
                  Type your answer (flexible punctuation &amp; Arabic spelling):
                </label>
                <div className="row-wrap">
                  <input
                    id="solo-type-answer-input"
                    type="text"
                    dir="auto"
                    disabled={soloRun.revealed || soloRun.paused}
                    className="field flex-1"
                    style={{ minWidth: 180 }}
                    value={soloTypedAnswer}
                    onChange={(e) => setSoloTypedAnswer(e.target.value)}
                    placeholder={soloRun.paused ? 'Quiz paused...' : 'Type answer here...'}
                  />
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={soloRun.revealed || soloRun.paused || !soloTypedAnswer.trim()}
                  >
                    Check Answer →
                  </button>
                </div>
                {soloRun.revealed ? (
                  <div className="row-wrap">
                    {(q.acceptedAnswers || q.options || []).map((ans, ai) => (
                      <span
                        key={ai}
                        dir={resolveTextDirection(ans)}
                        className={`type-answer-chip is-hit ${hasArabicChars(ans) ? 'arabic-text' : ''}`}
                      >
                        ✓ Accepted: <bdi dir={resolveTextDirection(ans)}>{ans}</bdi>
                      </span>
                    ))}
                  </div>
                ) : null}
              </form>
            ) : isTfQ ? (
              <div className="tf-duel-grid" key={`solo-tf-${soloRun.index}`}>
                {q.options.slice(0, 2).map((opt, idx) => {
                  const isCorrectOption = idx === Number(q.correctIndex);
                  const isSelected = idx === soloRun.selectedOption;
                  return (
                    <button
                      key={`solo-tf-${soloRun.index}-${idx}`}
                      type="button"
                      dir={resolveTextDirection(opt)}
                      disabled={soloRun.revealed || soloRun.paused}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        handleSoloSelect(idx);
                      }}
                      className={`tf-tile ${idx === 0 ? 'tf-tile-true' : 'tf-tile-false'} ${
                        hasArabicChars(opt) ? 'arabic-text' : 'bidi-auto'
                      } ${(soloRun.revealed && !isCorrectOption) || soloRun.paused ? 'dimmed' : ''} ${
                        isSelected ? 'selected-ring' : ''
                      }`}
                    >
                      <span className="tf-tile-badge" aria-hidden="true">
                        {idx === 0 ? '✓' : '✕'}
                      </span>
                      <span><FormattedText text={opt} /></span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="kahoot-grid" key={`solo-q-${soloRun.index}`}>
                {q.options.map((opt, idx) => {
                  const isCorrectOption = isPoll || idx === Number(q.correctIndex);
                  const isSelected = idx === soloRun.selectedOption;
                  return (
                    <button
                      key={`solo-${soloRun.index}-${idx}`}
                      type="button"
                      dir={resolveTextDirection(opt)}
                      disabled={soloRun.revealed || soloRun.paused}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        handleSoloSelect(idx);
                      }}
                      className={`kahoot-tile c-${idx % 4} ${hasArabicChars(opt) ? 'arabic-text' : 'bidi-auto'} ${
                        (soloRun.revealed && !isCorrectOption) || soloRun.paused ? 'dimmed' : ''
                      } ${isSelected ? 'selected-ring' : ''}`}
                    >
                      <span className="kahoot-shape-badge" aria-hidden="true">
                        {KAHOOT_SHAPES[idx % 4]}
                      </span>
                      <span><FormattedText text={opt} /></span>
                    </button>
                  );
                })}
              </div>
            )}

            {soloRun.revealed ? (
              <div className="stack-md">
                {isPoll ? (
                  <div className="card card-soft-mint stack-xs" style={{ padding: 14 }}>
                    <strong>📊 Vote recorded! +{soloRun.lastPointsEarned} pts participation bonus</strong>
                    {q.tip ? (
                      <p
                        dir={resolveTextDirection(q.tip)}
                        className={`small bidi-auto ${hasArabicChars(q.tip) ? 'arabic-text' : ''}`}
                        style={{ margin: 0 }}
                      >
                        💡 <bdi dir={resolveTextDirection(q.tip)}><FormattedText text={q.tip} /></bdi>
                      </p>
                    ) : null}
                  </div>
                ) : (
                  <div
                    className={`card ${soloRun.lastCorrect ? 'card-soft-mint' : 'card-soft-secondary'}`}
                    style={{ padding: 14 }}
                  >
                    <div className="row-between row-wrap" style={{ gap: 8 }}>
                      <strong dir={soloRun.lastCorrect ? 'ltr' : resolveTextDirection(q.acceptedAnswers?.[0] || q.options[q.correctIndex])}>
                        {soloRun.lastCorrect ? (
                          `✓ Spot on! +${soloRun.lastPointsEarned} pts`
                        ) : (
                          <>
                            <bdi dir="ltr">✕ Correct answer:</bdi>{' '}
                            <bdi dir={resolveTextDirection(q.acceptedAnswers?.[0] || q.options[q.correctIndex])}>
                              <FormattedText text={q.acceptedAnswers?.[0] || q.options[q.correctIndex]} />
                            </bdi>
                          </>
                        )}
                      </strong>
                      {soloRun.lastCorrect && computeQuizStreakBonus(soloRun.streak, true) > 0 ? (
                        <span className="lb-streak-bonus-badge" data-testid="solo-streak-bonus-badge">
                          🔥 +{computeQuizStreakBonus(soloRun.streak, true)} streak bonus!
                        </span>
                      ) : null}
                    </div>
                    {q.tip ? (
                      <p
                        dir={resolveTextDirection(q.tip)}
                        className={`small bidi-auto ${hasArabicChars(q.tip) ? 'arabic-text' : ''}`}
                        style={{ margin: '6px 0 0' }}
                      >
                        💡 <bdi dir={resolveTextDirection(q.tip)}><FormattedText text={q.tip} /></bdi>
                      </p>
                    ) : null}
                  </div>
                )}

                <PostQuestionLeaderboardPanel
                  title={`Standings After Item ${soloRun.index + 1}`}
                  standings={soloRevealStandings}
                />

                <button type="button" className="btn btn-primary btn-full" onClick={handleSoloNext}>
                  {soloRun.index + 1 >= soloRun.quiz.questions.length
                    ? 'View Final Podium →'
                    : 'Next Item →'}
                </button>
              </div>
            ) : null}
          </div>
        )}
      </div>
    );
  }

  // --- FULL-PAGE QUIZ & SLIDE AUTHORING STUDIO ---
  if (builderOpen) {
    return (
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
    );
  }

  // --- QUIZ ARENA BROWSE & HOST HUB ---
  const rawPacks =
    tab === 'AR' ? ARABIC_QUIZ_PACKS : tab === 'CUSTOM' ? customQuizzes : QUIZ_PACKS;
  const activePacks = rawPacks.filter((pack) => {
    const qText = searchQuery.trim().toLowerCase();
    if (qText) {
      const hay = `${pack.title} ${pack.topic} ${pack.description || ''} ${pack.cefrLevel}`.toLowerCase();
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

      {/* Quick Create / Edit / Import Quiz Bar */}
      <div className="quiz-quick-studio-bar card row-between row-wrap" data-testid="quiz-quick-studio-bar">
        <div className="row-wrap" style={{ gap: 8 }}>
          <button
            type="button"
            className={`btn btn-primary btn-sm ${isArabic ? 'arabic-text' : ''}`}
            data-testid="quiz-quick-new-btn"
            onClick={() => {
              sfx.playClick();
              openQuizStudio(null);
            }}
          >
            ✨ {isArabic ? 'إنشاء اختبار جديد' : '+ New Quiz'}
          </button>
          <button
            type="button"
            className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
            data-testid="quiz-quick-custom-tab-btn"
            onClick={() => {
              sfx.playClick();
              setTab('CUSTOM');
              document.getElementById('quiz-library-search')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }}
          >
            📚 {isArabic ? `اختباراتي المحفوظة (${customQuizzes.length})` : `My Quizzes (${customQuizzes.length})`}
          </button>
          {customQuizzes.length > 0 ? (
            <button
              type="button"
              className={`btn btn-soft btn-sm ${isArabic ? 'arabic-text' : ''}`}
              data-testid="quiz-quick-edit-latest-btn"
              onClick={() => {
                sfx.playClick();
                openQuizStudio(customQuizzes[0]);
              }}
            >
              ✏️ {isArabic ? 'تعديل آخر اختبار' : `Edit “${customQuizzes[0].title.slice(0, 22)}${customQuizzes[0].title.length > 22 ? '…' : ''}”`}
            </button>
          ) : null}
        </div>
        <button
          type="button"
          className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
          data-testid="quiz-quick-import-csv-btn"
          onClick={() => csvInputRef.current?.click()}
        >
          {uiStrings.views.quizImportCsvBtn}
        </button>
      </div>

      {cloudPromptAction ? (
        <div className="cloud-bridge-banner" data-testid="quiz-hub-cloud-signin-banner">
          <span className="small" style={{ fontWeight: 700 }}>
            ☁️ Sign in with Google to host or connect Cloud Cross-Device Quiz Rooms.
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
                  if (cloudPromptAction.kind === 'HOST' && cloudPromptAction.pack) {
                    await handleHostQuiz(cloudPromptAction.pack, 'CLOUD');
                  } else if (cloudPromptAction.kind === 'JOIN' && joinPin.trim().length === 6) {
                    await joinRoomByPin({
                      roomCode: joinPin,
                      nickname: joinNick,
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
              {signingInCloud ? 'Signing in...' : 'Sign in with Google & Continue'}
            </button>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setCloudPromptAction(null)}>
              Dismiss
            </button>
          </div>
        </div>
      ) : null}

      {/* Join PIN + CSV + Studio Builder Bar */}
      <div className="grid-2">
        <form onSubmit={handleJoinForm} className="card stack-sm">
          <h2 className={`card-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
            {uiStrings.views.quizJoinByPinTitle}
          </h2>
          <div className="grid-2">
            <div className="stack-xs">
              <label htmlFor="quiz-join-pin" className={`field-label ${isArabic ? 'arabic-text' : ''}`}>
                {uiStrings.views.quizRoomPinLabel}
              </label>
              <input
                id="quiz-join-pin"
                type="text"
                className="field mono"
                value={joinPin}
                onChange={(e) => setJoinPin(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))}
                placeholder="ABC123"
                maxLength={6}
                style={{ textTransform: 'uppercase', letterSpacing: '0.1em', fontWeight: 800 }}
              />
            </div>
            <div className="stack-xs">
              <label htmlFor="quiz-join-nick" className={`field-label ${isArabic ? 'arabic-text' : ''}`}>
                {uiStrings.views.quizNicknameLabel}
              </label>
              <input
                id="quiz-join-nick"
                type="text"
                dir="auto"
                className="field"
                value={joinNick}
                onChange={(e) => setJoinNick(e.target.value)}
                maxLength={24}
              />
            </div>
          </div>

          <div className="row-between row-wrap">
            <div className="row" style={{ gap: 6 }}>
              {Object.keys(AVATAR_COLOR_HEX).map((tag) => (
                <button
                  key={tag}
                  type="button"
                  aria-label={`Select ${tag} avatar color`}
                  onClick={() => setJoinColor(tag)}
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: '50%',
                    border: joinColor === tag ? '3px solid var(--ink)' : '2px solid transparent',
                    background: AVATAR_COLOR_HEX[tag],
                    cursor: 'pointer',
                  }}
                />
              ))}
            </div>
            <button type="submit" className={`btn btn-primary btn-sm ${isArabic ? 'arabic-text' : ''}`} disabled={joining}>
              {joining ? '...' : uiStrings.views.quizJoinRoomBtn}
            </button>
          </div>

          {(() => {
            const discoverableQuiz = filterActiveCloudRooms(cloudQuizRooms, [
              RoomStatus.PODIUM,
              'PODIUM',
              'FINISHED',
            ]);
            if (discoverableQuiz.length === 0) return null;
            return (
              <div className="stack-xs" data-testid="quiz-open-rooms-list" style={{ marginTop: 4 }}>
                <span className="xs muted" style={{ fontWeight: 700 }}>
                  🟢 Open Cloud Quiz Rooms ({discoverableQuiz.length}):
                </span>
                <div className="row-wrap" style={{ gap: 6 }}>
                  {discoverableQuiz.slice(0, 6).map((rm) => (
                    <button
                      key={rm.roomCode}
                      type="button"
                      className="chip"
                      disabled={joining}
                      onClick={async () => {
                        setJoining(true);
                        try {
                          await joinRoomByPin({
                            roomCode: rm.roomCode,
                            nickname: joinNick,
                            avatarColor: joinColor,
                            preferredMode: 'CLOUD',
                          });
                          setCloudPromptAction(null);
                          sfx.playSuccess();
                        } catch (err) {
                          toast(formatRoomErrorMessage(err, 'Could not join room.'), 'error');
                        } finally {
                          setJoining(false);
                        }
                      }}
                    >
                      ⚡ <span className="mono">{rm.roomCode}</span> · {rm.quizTitle} ({rm.hostName})
                    </button>
                  ))}
                </div>
              </div>
            );
          })()}
        </form>

        <div className="card stack-sm">
          <h2 className="card-title" style={{ margin: 0 }}>
            Difficulty, Studio &amp; Kahoot CSV
          </h2>
          <div className="row-wrap">
            {DIFFICULTY_LEVELS.map((d) => (
              <button
                key={d}
                type="button"
                className={`chip ${difficulty === d ? 'selected' : ''}`}
                onClick={() => {
                  sfx.playClick();
                  setDifficulty(d);
                }}
              >
                {DIFFICULTY_CONFIG[d].label} ({DIFFICULTY_CONFIG[d].timeLimitSec}s)
              </button>
            ))}
          </div>
          <div className="row-wrap">
            <button
              type="button"
              className={`btn btn-primary btn-sm ${isArabic ? 'arabic-text' : ''}`}
              data-testid="open-quiz-builder-btn"
              onClick={() => {
                sfx.playClick();
                openQuizStudio(null);
              }}
            >
              {uiStrings.views.quizCreateSlidesBtn}
            </button>
            <input
              ref={csvInputRef}
              type="file"
              accept=".csv,text/csv"
              onChange={handleCsvUpload}
              style={{ display: 'none' }}
            />
            <button
              type="button"
              className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
              onClick={() => csvInputRef.current?.click()}
            >
              {uiStrings.views.quizImportCsvBtn}
            </button>
          </div>
        </div>
      </div>

      {/* Category Tabs */}
      <div className="row-wrap" role="tablist" aria-label="Quiz library category">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'EN'}
          className={`chip ${tab === 'EN' ? 'selected' : ''}`}
          onClick={() => setTab('EN')}
        >
          🇬🇧 English Quizzes ({QUIZ_PACKS.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'AR'}
          className={`chip ${tab === 'AR' ? 'selected' : ''}`}
          onClick={() => setTab('AR')}
        >
          <SyriaLiberationFlag size="xs" /> Arabic Mysteries &amp; Facts ({ARABIC_QUIZ_PACKS.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'CUSTOM'}
          className={`chip ${tab === 'CUSTOM' ? 'selected' : ''}`}
          onClick={() => setTab('CUSTOM')}
        >
          ✨ My Saved &amp; CSV ({customQuizzes.length})
        </button>
      </div>

      {/* Search & Format Filters */}
      <div className="row-between row-wrap" style={{ gap: 10 }}>
        <input
          id="quiz-library-search"
          type="search"
          dir="auto"
          className="field"
          style={{ flex: '1 1 240px', maxWidth: 360 }}
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search quizzes, topics, slides..."
          aria-label="Search quiz library"
        />
        <div className="row-wrap" style={{ gap: 6 }}>
          {([
            { id: 'ALL', label: 'All Decks' },
            { id: 'STORYLINE', label: '📖 Storylines' },
            { id: 'SLIDES', label: '🖼️ Slides' },
            { id: 'TYPE', label: '⌨️ Type-Answer' },
            { id: 'POLL', label: '📊 Polls' },
            { id: 'ILLUSTRATED', label: '📷 Illustrated' },
          ] as const).map((f) => (
            <button
              key={f.id}
              type="button"
              data-testid={`quiz-filter-${f.id.toLowerCase()}`}
              className={`chip ${typeFilter === f.id ? 'chip-active' : ''}`}
              onClick={() => setTypeFilter(f.id)}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Quiz Pack Grid */}
      {rawPacks.length === 0 ? (
        <div className="card">
          <p className="small muted" style={{ margin: 0 }}>
            No custom quizzes saved yet. Click &ldquo;Create Quiz &amp; Slides&rdquo;, generate one below, or import a CSV!
          </p>
        </div>
      ) : activePacks.length === 0 ? (
        <div className="card row-between row-wrap">
          <p className="small muted" style={{ margin: 0 }}>
            No quizzes match your current search or filter.
          </p>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => {
              setSearchQuery('');
              setTypeFilter('ALL');
            }}
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="grid-2">
          {activePacks.map((pack) => {
            const comp = summarizeQuizComposition(pack.questions);
            const hasImages = pack.questions.some((item) => Boolean(sanitizeMediaUrl(item.imageUrl)));
            return (
              <article key={pack.id} className="card stack-sm">
                <div className="row-between">
                  <div className="row-wrap">
                    <CefrBadge level={pack.cefrLevel} />
                    <span className="badge-pill">{comp.total} items</span>
                    {pack.isStoryline ? (
                      <span className="badge-pill card-soft-amber">📖 Storyline</span>
                    ) : null}
                    {comp.slides > 0 ? (
                      <span className="quiz-type-badge quiz-type-badge-slide">🖼️ {comp.slides} Slides</span>
                    ) : null}
                    {comp.trueFalse > 0 ? (
                      <span className="quiz-type-badge quiz-type-badge-tf">⚖️ {comp.trueFalse} T/F</span>
                    ) : null}
                    {comp.typeAnswer > 0 ? (
                      <span className="quiz-type-badge quiz-type-badge-type">⌨️ {comp.typeAnswer} Type</span>
                    ) : null}
                    {comp.poll > 0 ? (
                      <span className="quiz-type-badge quiz-type-badge-poll">📊 {comp.poll} Poll</span>
                    ) : null}
                    {hasImages ? (
                      <span className="badge-pill">📷 Visuals</span>
                    ) : null}
                    {pack.language === 'AR' ? (
                      <span className="badge-pill">
                        <SyriaLiberationFlag size="xs" /> AR
                      </span>
                    ) : null}
                    {pack.isOfflineFallback ? (
                      <span className="badge-pill card-soft-amber">Offline Draft Mode</span>
                    ) : null}
                  </div>
                  {tab === 'CUSTOM' ? (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      aria-label={`Delete quiz ${pack.title}`}
                      onClick={() => void deleteCustomQuiz(pack.id)}
                    >
                      🗑️
                    </button>
                  ) : null}
                </div>

                <div className="stack-xs">
                  <h3
                    dir={resolveTextDirection(pack.title)}
                    className={`card-title bidi-auto ${hasArabicChars(pack.title) ? 'arabic-text' : ''}`}
                    style={{ margin: 0 }}
                  >
                    {pack.title}
                  </h3>
                  <p
                    dir={resolveTextDirection(pack.description || pack.topic)}
                    className={`xs muted bidi-auto ${hasArabicChars(pack.description || pack.topic) ? 'arabic-text' : ''}`}
                    style={{ margin: 0 }}
                  >
                    {pack.description || pack.topic}
                  </p>
                </div>

                <div className="row-wrap" style={{ marginTop: 'auto' }}>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => startSoloBlitz(pack)}
                  >
                    ⚡ Solo Blitz
                  </button>
                  <button
                    type="button"
                    className="btn btn-mint btn-sm"
                    onClick={() => void handleHostQuiz(pack, 'LOCAL')}
                  >
                    📡 Host Local Room
                  </button>
                  <button
                    type="button"
                    className="btn btn-soft btn-sm"
                    onClick={() => void handleHostQuiz(pack, 'CLOUD')}
                  >
                    ☁️ Cloud Room
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => {
                      sfx.playClick();
                      openQuizStudio(pack);
                    }}
                  >
                    {tab === 'CUSTOM' ? '✏️ Edit' : '✏️ Remix'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => void handleConvertToFlashcards(pack)}
                  >
                    🃏 Flashcards
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    aria-label={`Export ${pack.title} as Kahoot CSV`}
                    onClick={() => {
                      downloadQuizCsv(pack);
                      toast('Exported Kahoot CSV!', 'info');
                    }}
                  >
                    CSV ↓
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Prompt Quiz Generator Studio */}
      <QuizGeneratorCard
        onStartNow={(draft) => startSoloBlitz(draft)}
        onEditDraft={(draft) => {
          openQuizStudio(draft);
        }}
        onCreateFlashcards={(draft) => void handleConvertToFlashcards(draft)}
      />
    </div>
  );
};
