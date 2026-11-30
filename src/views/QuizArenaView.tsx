import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityType,
  ArcadeTeamMetric,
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
  DEFAULT_BATTLE_TEAMS,
  DIFFICULTY_CONFIG,
  DIFFICULTY_LEVELS,
  avatarColorForTag,
} from '../utils/constants';
import { getDifficultyCopy } from '../utils/i18n';
import {
  buildRevealLeaderboardStandings,
  buildSoloBlitzStandings,
  computeAdaptiveDifficulty,
  computeLiveQuestionRemainingSec,
  computeQuizPointsEarned,
  countGradedQuizQuestions,
  evaluateQuizQuestionAnswer,
  getQuizQuestionTypeMeta,
  isSlideQuizQuestion,
  normalizeQuizQuestion,
  normalizeQuizQuestionType,
  prepareDynamicQuizQuestions,
  resolveQuestionLimitSec,
  sanitizeMediaUrl,
  shuffleArray,
  summarizeQuizTypes,
} from '../utils/quizLogic';
import {
  encodeStickerMessage,
  hasArabicChars,
  parseStickerMessage,
  resolveTextDirection,
} from '../utils/gameLogic';
import { downloadQuizCsv, parseKahootCsv } from '../services/csvQuiz';
import { CefrBadge, AppHeroBanner } from '../components/CefrBadge';
import { QuizGeneratorCard } from '../components/QuizGeneratorCard';
import { QuizBuilderModal } from '../components/QuizBuilderModal';
import { StickerBubble, StickerPickerDrawer } from '../components/Stickers';
import { TrophyCanvas } from '../components/Canvas3D';
import { ArcadeTeamProgress } from '../components/ArcadeTeamProgress';
import { PostQuestionLeaderboardPanel } from '../components/PostQuestionLeaderboardPanel';
import { HostDashboardView } from './HostDashboardView';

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
  lastCorrectDisplay?: string;
  lastSubmittedDisplay?: string;
  timeRemaining: number;
  activeLimitSec: number;
  finished: boolean;
}

function getOrderedTokensForQuestion(q?: QuizQuestion | null): string[] {
  if (!q) return [];
  if (Array.isArray(q.tokens) && q.tokens.length >= 2) return q.tokens;
  return String(q.options?.[Number(q.correctIndex) || 0] || q.prompt || '')
    .split(/\s+/)
    .filter(Boolean);
}

export const QuizArenaView: React.FC = () => {
  const {
    profile,
    customQuizzes,
    globalScores,
    saveCustomQuiz,
    updateCustomQuiz,
    deleteCustomQuiz,
    awardActivity,
    recordMistake,
    isOfflineMode,
    currentUid,
    roomSession,
    hostRoom,
    joinRoomByPin,
    setRoomPlayerTeam,
    leaveRoom,
    submitRoomAnswer,
    sendRoomChatMessage,
    deleteRoomChatMessage,
    toast,
    sfx,
    triggerConfetti,
    uiLanguage,
    isArabic,
    tr,
  } = useApp();
  const { play } = useSound();
  const { playEvent: playEffect, muted: sfxMuted } = useSoundEffects();

  const qTypeLabel = (t: QuizQuestionType, short = false): string => {
    if (!isArabic) {
      const m = getQuizQuestionTypeMeta(t);
      return short ? m.short : m.label;
    }
    const map: Record<QuizQuestionType, { label: string; short: string }> = {
      MULTIPLE_CHOICE: { label: 'اختيار من متعدّد', short: '4 خيارات' },
      IMAGE_CHOICE: { label: 'سؤال بالصورة', short: 'صورة' },
      SLIDE: { label: 'شريحة شرح', short: 'شريحة' },
      TRUE_FALSE: { label: 'صح ولا غلط', short: 'صح/غلط' },
      TYPE_ANSWER: { label: 'اكتب الجواب', short: 'كتابة' },
      CLOZE: { label: 'كمّل الفراغ', short: 'فراغ' },
      ORDER_WORDS: { label: 'رتّب الكلمات', short: 'ترتيب' },
    };
    return short ? map[t].short : map[t].label;
  };

  const [tab, setTab] = useState<'EN' | 'AR' | 'CUSTOM'>('EN');
  const [difficulty, setDifficulty] = useState<DifficultyLevel>(DifficultyLevel.MEDIUM);
  const [soloRun, setSoloRun] = useState<SoloRunState | null>(null);
  const [soloTypedAnswer, setSoloTypedAnswer] = useState('');
  const [soloPickedTokenIndices, setSoloPickedTokenIndices] = useState<number[]>([]);
  const [roomTypedAnswer, setRoomTypedAnswer] = useState('');
  const [roomPickedTokenIndices, setRoomPickedTokenIndices] = useState<number[]>([]);

  // Quiz Builder / Editor Modal
  const [builderOpen, setBuilderOpen] = useState(false);
  const [builderInitialQuiz, setBuilderInitialQuiz] = useState<QuizPack | null>(null);
  const [builderIsEditing, setBuilderIsEditing] = useState(false);

  // Join form
  const [joinPin, setJoinPin] = useState('');
  const [joinNick, setJoinNick] = useState(profile.displayName || 'Explorer');
  const [joinColor, setJoinColor] = useState('INDIGO');
  const [joining, setJoining] = useState(false);

  useEffect(() => {
    if (profile.displayName) {
      setJoinNick((prev) =>
        !prev || prev === 'Explorer' || prev === 'Offline Explorer' ? profile.displayName : prev
      );
    }
  }, [profile.displayName]);

  // Room chat, PIN copy & WhatsApp Stickers
  const [roomChatText, setRoomChatText] = useState('');
  const [sendingRoomChat, setSendingRoomChat] = useState(false);
  const [showRoomStickers, setShowRoomStickers] = useState(false);
  const [copiedPin, setCopiedPin] = useState(false);
  const [roomTimeLeft, setRoomTimeLeft] = useState<number>(20);
  const csvInputRef = useRef<HTMLInputElement | null>(null);
  const roomChatFeedRef = useRef<HTMLDivElement | null>(null);
  const roomChatInputRef = useRef<HTMLInputElement | null>(null);

  const soloIndex = soloRun?.index;
  const soloRevealed = soloRun?.revealed;
  const soloFinished = soloRun?.finished;

  // Live solo countdown
  useEffect(() => {
    if (soloIndex === undefined || soloRevealed || soloFinished) return;
    const timer = window.setInterval(() => {
      setSoloRun((prev) => {
        if (!prev || prev.revealed || prev.finished) return prev;
        const activeQ = prev.quiz.questions[prev.index];
        if (isSlideQuizQuestion(activeQ)) {
          if (prev.timeRemaining <= 1) {
            return { ...prev, timeRemaining: 0 };
          }
          return { ...prev, timeRemaining: prev.timeRemaining - 1 };
        }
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
  }, [playEffect, sfx, sfxMuted, soloFinished, soloIndex, soloRevealed]);

  const loggedTimeoutKeyRef = useRef<string>('');
  useEffect(() => {
    if (!soloRun || !soloRun.revealed || soloRun.lastCorrect || soloRun.selectedOption !== null || soloRun.finished) {
      return;
    }
    const q = soloRun.quiz.questions[soloRun.index];
    if (!q || isSlideQuizQuestion(q)) return;
    const key = `${soloRun.quiz.id}_${soloRun.index}`;
    if (loggedTimeoutKeyRef.current === key) return;
    loggedTimeoutKeyRef.current = key;
    const evalTimeout = evaluateQuizQuestionAnswer(q, {});
    recordMistake({
      source: 'QUIZ',
      prompt: q.prompt,
      correctAnswer: evalTimeout.correctAnswerDisplay || q.options[Number(q.correctIndex)] || '',
      userAnswer: 'Time expired',
      explanation: q.tip || `Quiz: ${soloRun.quiz.title}`,
      cefrLevel: String(soloRun.quiz.cefrLevel),
    });
  }, [recordMistake, soloRun]);

  const roomStatus = roomSession?.room?.status;
  const roomQuestionIndex = roomSession?.room?.currentQuestionIndex ?? 0;
  const roomQuestionStartedAtMs = roomSession?.room?.questionStartedAtMs;
  const roomCurrentQuestion = roomSession?.room?.questions[roomQuestionIndex];
  const roomPaused = Boolean(roomSession?.room?.paused);
  const roomPausedAtMs = roomSession?.room?.pausedAtMs ?? 0;
  const roomPausedRemainingSec = roomSession?.room?.pausedRemainingSec;
  const roomMsgCount = roomSession?.roomMessages?.length ?? 0;

  useEffect(() => {
    if (!roomChatFeedRef.current) return;
    roomChatFeedRef.current.scrollTop = roomChatFeedRef.current.scrollHeight;
  }, [roomMsgCount, roomSession?.roomCode]);

  // Live room question countdown clock (consistent limit across host and contenders)
  useEffect(() => {
    if (roomStatus !== RoomStatus.QUESTION) return;
    const limit = resolveQuestionLimitSec(roomCurrentQuestion, DifficultyLevel.MEDIUM);
    const update = () => {
      setRoomTimeLeft(
        computeLiveQuestionRemainingSec({
          questionStartedAtMs: roomQuestionStartedAtMs ?? 0,
          limitSec: limit,
          nowMs: Date.now(),
          paused: roomPaused,
          pausedAtMs: roomPausedAtMs,
          pausedRemainingSec: roomPausedRemainingSec,
        })
      );
    };
    update();
    if (roomPaused) return;
    const id = window.setInterval(update, 400);
    return () => window.clearInterval(id);
  }, [
    roomCurrentQuestion,
    roomPaused,
    roomPausedAtMs,
    roomPausedRemainingSec,
    roomQuestionStartedAtMs,
    roomStatus,
  ]);

  // Reset per-question inputs when live room question advances
  useEffect(() => {
    setRoomTypedAnswer('');
    setRoomPickedTokenIndices([]);
  }, [roomQuestionIndex, roomSession?.roomCode]);

  const roomCurrentTokensPool = useMemo(
    () => shuffleArray(getOrderedTokensForQuestion(roomCurrentQuestion)),
    [roomCurrentQuestion]
  );

  const soloCurrentQuestion = soloRun ? soloRun.quiz.questions[soloRun.index] : null;
  const soloCurrentTokensPool = useMemo(
    () => shuffleArray(getOrderedTokensForQuestion(soloCurrentQuestion)),
    [soloCurrentQuestion]
  );

  const startSoloBlitz = (pack: QuizPack) => {
    const prepared = {
      ...pack,
      questions: prepareDynamicQuizQuestions(pack.questions.map((q) => normalizeQuizQuestion(q))),
    };
    const firstLimit = resolveQuestionLimitSec(prepared.questions[0], difficulty);
    sfx.playClick();
    setSoloTypedAnswer('');
    setSoloPickedTokenIndices([]);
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
      finished: false,
    });
  };

  const handleSoloSubmit = (payload: { selectedIndex?: number; text?: string; orderedTokens?: string[] }) => {
    if (!soloRun || soloRun.revealed || soloRun.finished) return;
    const q = soloRun.quiz.questions[soloRun.index];
    if (isSlideQuizQuestion(q)) {
      sfx.playClick();
      handleSoloNext();
      return;
    }
    const evalRes = evaluateQuizQuestionAnswer(q, payload);
    const limit = soloRun.activeLimitSec;
    const nextStreak = evalRes.isCorrect ? soloRun.streak + 1 : 0;
    const earned = computeQuizPointsEarned(evalRes.isCorrect, soloRun.timeRemaining, limit, nextStreak);
    const diffMult = DIFFICULTY_CONFIG[difficulty].xpMultiplier;
    const finalEarned = Math.round(earned * diffMult);

    if (evalRes.isCorrect) {
      play('answer-correct');
    } else {
      play('answer-wrong');
      recordMistake({
        source: 'QUIZ',
        prompt: q.prompt,
        correctAnswer: evalRes.correctAnswerDisplay,
        userAnswer: evalRes.submittedDisplay,
        explanation: q.tip || `Quiz: ${soloRun.quiz.title}`,
        cefrLevel: String(soloRun.quiz.cefrLevel),
      });
    }

    setSoloRun({
      ...soloRun,
      selectedOption: evalRes.telemetryOptionIndex,
      revealed: true,
      lastCorrect: evalRes.isCorrect,
      lastCorrectDisplay: evalRes.correctAnswerDisplay,
      lastSubmittedDisplay: evalRes.submittedDisplay,
      lastPointsEarned: finalEarned,
      score: soloRun.score + finalEarned,
      streak: nextStreak,
      correctCount: soloRun.correctCount + (evalRes.isCorrect ? 1 : 0),
    });
  };

  const handleSoloNext = () => {
    if (!soloRun) return;
    const nextIdx = soloRun.index + 1;
    const gradedTotal = Math.max(1, countGradedQuizQuestions(soloRun.quiz.questions));
    if (nextIdx >= soloRun.quiz.questions.length) {
      const accuracyPct = Math.min(100, Math.round((soloRun.correctCount / gradedTotal) * 100));
      const earnedXp = Math.max(40, Math.round(soloRun.score / 25));
      playEffect('game-win');
      triggerConfetti({
        variant: 'victory',
        title: accuracyPct >= 80 ? 'Quiz Challenge Won!' : 'Quiz Run Complete!',
        arTitle: accuracyPct >= 80 ? 'فزت بتحدّي الأسئلة!' : 'خلصت جولة الأسئلة!',
        subtitle: `${soloRun.quiz.title} · ${accuracyPct}% accuracy`,
        arSubtitle: `${soloRun.quiz.title} · دقّة ${accuracyPct}%`,
        xp: earnedXp,
      });
      void awardActivity({
        activityType: ActivityType.QUIZ,
        title: soloRun.quiz.title,
        cefrLevel: soloRun.quiz.cefrLevel,
        score: soloRun.score,
        xpDelta: earnedXp,
        accuracyPct,
        wordsPracticed: soloRun.quiz.questions.length,
        quizzesPlayedDelta: 1,
        bestLiveQuizScoreCandidate: soloRun.score,
        publishLeaderboard: true,
        gameMode: 'SOLO_BLITZ',
      });
      setSoloRun({ ...soloRun, finished: true });
      return;
    }

    const gradedSoFar = Math.max(1, countGradedQuizQuestions(soloRun.quiz.questions.slice(0, nextIdx)));
    const accuracyNow = Math.min(100, Math.round((soloRun.correctCount / gradedSoFar) * 100));
    const adapted = computeAdaptiveDifficulty(soloRun.streak, accuracyNow);
    const nextLimit = resolveQuestionLimitSec(soloRun.quiz.questions[nextIdx], adapted);
    playEffect('answer-reveal');
    setSoloTypedAnswer('');
    setSoloPickedTokenIndices([]);
    setSoloRun({
      ...soloRun,
      index: nextIdx,
      selectedOption: null,
      revealed: false,
      lastPointsEarned: 0,
      lastCorrect: false,
      lastCorrectDisplay: undefined,
      lastSubmittedDisplay: undefined,
      timeRemaining: nextLimit,
      activeLimitSec: nextLimit,
    });
  };

  const handleHostQuiz = async (pack: QuizPack, mode: 'LOCAL' | 'CLOUD') => {
    sfx.playClick();
    try {
      const prepared = prepareDynamicQuizQuestions(pack.questions);
      const pin = await hostRoom({
        mode,
        quizTitle: pack.title,
        cefrLevel: pack.cefrLevel,
        questions: prepared,
      });
      toast(
        tr(
          `Room ${pin} open (${mode === 'LOCAL' ? 'Cross-Tab Local' : 'Cloud Live'})!`,
          `الغرفة ${pin} انفتحت (${mode === 'LOCAL' ? 'محلية بين التبويبات' : 'أونلاين مباشر'})!`
        ),
        'info'
      );
    } catch (err) {
      toast(err instanceof Error ? err.message : tr('Could not host room.', 'ما قدرنا نفتح الغرفة.'), 'error');
    }
  };

  const handleJoinForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (joinPin.trim().length !== 6) {
      toast(tr('Enter a 6-character Room PIN.', 'حط رمز غرفة من 6 خانات.'), 'error');
      return;
    }
    setJoining(true);
    try {
      await joinRoomByPin({
        roomCode: joinPin,
        nickname: joinNick,
        avatarColor: joinColor,
      });
      sfx.playSuccess();
    } catch (err) {
      toast(err instanceof Error ? err.message : tr('Could not join room.', 'ما قدرنا نفوت عالغرفة.'), 'error');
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
      toast(
        tr(
          `Imported ${parsed.questions.length} questions from CSV!`,
          `استوردنا ${parsed.questions.length} سؤال من ملف CSV!`
        ),
        'info'
      );
    } catch (err) {
      toast(err instanceof Error ? err.message : tr('Invalid Kahoot CSV.', 'ملف Kahoot CSV مو صالح.'), 'error');
    } finally {
      e.target.value = '';
    }
  };

  const soloRevealStandings = useMemo(() => {
    if (!soloRun) return [];
    return buildSoloBlitzStandings({
      currentUid,
      playerName: profile.displayName,
      avatarColor: 'INDIGO',
      liveScore: soloRun.score,
      lastPointsEarned: soloRun.lastPointsEarned,
      streak: soloRun.streak,
      isCorrect: soloRun.lastCorrect,
      recentRecords: globalScores,
    });
  }, [currentUid, globalScores, profile.displayName, soloRun]);

  // --- LIVE ROOM ACTIVE VIEW: STRICT SEPARATION OF HOST VS PLAYER ---
  if (roomSession?.room) {
    if (roomSession.isHost) {
      return <HostDashboardView />;
    }

    const { room, players, roomMessages, answeredQuestionIndex, selectedOptionIndex } = roomSession;
    const q = room.questions[room.currentQuestionIndex];
    const myPlayer = players.find((p) => (p.playerUid || p.uid) === currentUid);
    const hasAnsweredCurrent =
      answeredQuestionIndex === room.currentQuestionIndex ||
      Number(myPlayer?.lastAnsweredQuestion ?? -1) === room.currentQuestionIndex;
    const answeredCount = players.filter(
      (p) => Number(p.lastAnsweredQuestion ?? -1) === room.currentQuestionIndex
    ).length;

    const revealStandings = buildRevealLeaderboardStandings(
      players,
      room.leaderboard || [],
      room.currentQuestionIndex,
      currentUid
    );

    const optionVotes = [0, 1, 2, 3].map(
      (idx) =>
        players.filter(
          (p) => Number(p.lastAnsweredQuestion ?? -1) === room.currentQuestionIndex && Number(p.lastAnswerIndex) === idx
        ).length
    );
    const totalVotes = Math.max(1, optionVotes.reduce((s, c) => s + c, 0));

    const handlePlayerAnswer = async (payload: {
      selectedIndex?: number;
      text?: string;
      orderedTokens?: string[];
    }) => {
      if (!q || hasAnsweredCurrent || room.status !== RoomStatus.QUESTION || room.paused) return;
      const me = players.find((p) => (p.playerUid || p.uid) === currentUid);
      const curStreak = Number(me?.streak || 0);
      const evalRes = evaluateQuizQuestionAnswer(q, payload);
      const nextStreak = evalRes.isCorrect ? curStreak + 1 : 0;
      const limit = resolveQuestionLimitSec(q, DifficultyLevel.MEDIUM);
      const points = computeQuizPointsEarned(evalRes.isCorrect, roomTimeLeft, limit, nextStreak);
      play(evalRes.isCorrect ? 'answer-correct' : 'answer-wrong');
      if (!evalRes.isCorrect) {
        recordMistake({
          source: 'QUIZ',
          prompt: q.prompt,
          correctAnswer: evalRes.correctAnswerDisplay,
          userAnswer: evalRes.submittedDisplay,
          explanation: q.tip || `Room Quiz: ${room.quizTitle}`,
          cefrLevel: String(room.cefrLevel),
        });
      }
      await submitRoomAnswer(evalRes.telemetryOptionIndex, evalRes.isCorrect, points, nextStreak);
    };

    const handleCopyPin = () => {
      play('button-click');
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText(room.roomCode).catch(() => {});
      }
      setCopiedPin(true);
      toast(tr(`Copied Room PIN ${room.roomCode}`, `نسخنا رمز الغرفة ${room.roomCode}`), 'info');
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
        toast(err instanceof Error ? err.message : tr('Unable to send room message.', 'ما قدرنا نبعت الرسالة بالغرفة.'), 'error');
      } finally {
        setSendingRoomChat(false);
        roomChatInputRef.current?.focus();
      }
    };

    return (
      <div className="stack-lg" data-testid="player-quiz-stage">
        {/* Player-Facing PIN & Live Score Header (zero host-only controls) */}
        <div className="host-pin-hero">
          <div className="stack-xs" style={{ gap: 4, minWidth: 0, flex: 1 }}>
            <div className="row-wrap">
              <span className="badge-pill" style={{ background: 'rgba(255,255,255,0.2)', color: '#FFFFFF' }}>
                {tr('🙋 PLAYER STAGE', '🙋 منصة اللاعب')}
              </span>
              <span className="badge-pill" style={{ background: 'rgba(255,255,255,0.2)', color: '#FFFFFF' }}>
                {room.cefrLevel} · {roomSession.mode === 'LOCAL' ? tr('LOCAL', 'محلي') : tr('CLOUD', 'أونلاين')}
              </span>
              <span className="badge-pill" style={{ background: 'rgba(255,255,255,0.2)', color: '#FFFFFF' }}>
                👥 {players.length} {tr('joined', 'دخلوا')}
              </span>
              {myPlayer ? (
                <span
                  className="badge-pill mono tabular-nums"
                  data-testid="live-room-my-score"
                  style={{ background: 'rgba(16, 185, 129, 0.28)', color: '#FFFFFF', fontWeight: 800 }}
                >
                  🏆 {tr('Your Score:', 'نقاطك:')} {Number(myPlayer.score || 0).toLocaleString()} {tr('pts', 'نقطة')}
                  {Number(myPlayer.streak || 0) >= 2 ? ` · 🔥${myPlayer.streak}` : ''}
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
              className="btn btn-sm"
              style={{ background: 'rgba(255,255,255,0.22)', color: '#FFFFFF', border: '1px solid rgba(255,255,255,0.35)' }}
              onClick={handleCopyPin}
            >
              {copiedPin ? tr('✓ Copied!', '✓ اننسخ!') : tr('📋 Copy PIN', '📋 انسخ الرمز')}
            </button>
            <button
              type="button"
              className="btn btn-danger-soft btn-sm"
              onClick={() => void leaveRoom()}
            >
              {tr('Leave Room', 'اطلع من الغرفة')}
            </button>
          </div>
        </div>

        <div className="host-stage-grid">
          {/* Primary Player Stage Column */}
          <div className="stack-md">
            {/* LOBBY PHASE */}
            {room.status === RoomStatus.LOBBY ? (
              <div className="stack-md">
                <div className="card stack-md">
                  <div className="row-between row-wrap">
                    <div>
                      <h2 className="card-title" style={{ margin: 0 }}>
                        {tr(`Waiting Lobby (${players.length} joined)`, `غرفة الانتظار (${players.length} منضمّين)`)}
                      </h2>
                      <span className="small muted">
                        {tr(
                          `${room.questions.length} questions ready · Share PIN`,
                          `${room.questions.length} سؤال جاهزين · شارك الرمز`
                        )}{' '}
                        <strong className="mono">{room.roomCode}</strong>
                      </span>
                    </div>
                    <span className="badge-pill">
                      {tr(`Waiting for host ${room.hostName} to start...`, `ناطرين المضيف ${room.hostName} يبلّش...`)}
                    </span>
                  </div>

                  {players.length === 0 ? (
                    <div className="card card-soft-primary" style={{ padding: 14 }}>
                      <span className="small muted">
                        {tr(
                          'No contenders in the lobby yet. Invite friends with PIN',
                          'لسّا ما حدا دخل الصالة. اعزم رفقاتك برمز'
                        )}{' '}
                        <strong className="mono">{room.roomCode}</strong>!
                      </span>
                    </div>
                  ) : (
                    <div className="row-wrap">
                      {players.map((p) => {
                        const pUid = p.playerUid || p.uid;
                        return (
                          <div key={pUid} className="badge-pill" style={{ padding: '8px 12px' }}>
                            <span
                              style={{
                                width: 10,
                                height: 10,
                                borderRadius: '50%',
                                background: avatarColorForTag(p.avatarColor),
                                display: 'inline-block',
                              }}
                            />
                            <span dir={resolveTextDirection(p.nickname)} className="bidi-auto">
                              {p.nickname}
                            </span>
                            {pUid === room.hostUid ? <span className="xs">👑</span> : null}
                            {p.teamName ? <span className="xs muted">· {p.teamName}</span> : null}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {(() => {
                  const lobbyTeams = DEFAULT_BATTLE_TEAMS.slice(0, 2);
                  const metrics: Record<string, ArcadeTeamMetric> = {};
                  const qTotal = Math.max(1, room.questions.length);
                  lobbyTeams.forEach((lt, idx) => {
                    const members = players.filter((pl, pIdx) =>
                      pl.teamId ? pl.teamId === lt.id : pIdx % 2 === idx
                    );
                    const pts = members.reduce((s, pl) => s + Number(pl.score || 0), 0);
                    const attempted = members.reduce(
                      (s, pl) => s + Math.max(0, Number(pl.lastAnsweredQuestion ?? -1) + 1),
                      0
                    );
                    const completed = members.filter((pl) => pl.lastAnswerCorrect).length;
                    metrics[lt.id] = {
                      teamId: lt.id,
                      teamName: isArabic ? lt.arName : lt.name,
                      accentColor: lt.accentColor,
                      points: pts,
                      completedTasks: completed,
                      targetTasks: qTotal,
                      attemptedTasks: attempted,
                      correctTasks: completed,
                      accuracyPct: attempted > 0 ? Math.round((completed / attempted) * 100) : 100,
                      streak: members.reduce((mx, pl) => Math.max(mx, pl.streak || 0), 0),
                      memberNames: members.map((m) => m.nickname),
                      lastEvent:
                        members.length > 0
                          ? tr(`${members.length} contender(s) in lobby`, `${members.length} متسابقين بالانتظار`)
                          : tr('Open team slot', 'مكان فاضي بالفريق'),
                    };
                  });
                  const me = players.find((p) => (p.playerUid || p.uid) === currentUid);
                  return (
                    <ArcadeTeamProgress
                      title={tr('Quiz Lobby Team Progress', 'تقدّم الفرق بصالة المسابقة')}
                      roomCode={room.roomCode}
                      hostName={room.hostName}
                      status="LOBBY"
                      teams={lobbyTeams}
                      teamMetrics={metrics}
                      myTeamId={me?.teamId}
                      onSelectTeam={
                        me
                          ? (tid) => {
                              const target = lobbyTeams.find((lt) => lt.id === tid);
                              if (target) setRoomPlayerTeam(currentUid, target.id, isArabic ? target.arName : target.name);
                            }
                          : undefined
                      }
                    />
                  );
                })()}
              </div>
            ) : null}

            {/* QUESTION PHASE */}
            {room.status === RoomStatus.QUESTION && q ? (() => {
              const qType = normalizeQuizQuestionType(q);
              const qMeta = getQuizQuestionTypeMeta(qType);
              const roomImgUrl = sanitizeMediaUrl(q.imageUrl);
              return (
                <div className="card stack-md">
                  <div className="row-between row-wrap">
                    <div className="row-wrap">
                      <span className="mono small" style={{ fontWeight: 800 }}>
                        {qType === 'SLIDE' ? tr('Slide', 'شريحة') : tr('Question', 'سؤال')} {room.currentQuestionIndex + 1} / {room.questions.length}
                      </span>
                      <span className="badge-pill badge-indigo">
                        {qMeta.icon} {qTypeLabel(qType)}
                      </span>
                    </div>
                    <div className="row" style={{ gap: 10 }}>
                      <span className="badge-pill">
                        {answeredCount}/{players.length}{' '}
                        {qType === 'SLIDE' ? tr('ready', 'جاهزين') : tr('answered', 'جاوبوا')}
                      </span>
                      <span
                        className={`mono badge-pill tabular-nums ${room.paused ? 'card-soft-amber' : ''}`}
                        data-testid="player-question-timer"
                        style={{ fontWeight: 800 }}
                      >
                        {room.paused
                          ? `⏸ ${roomTimeLeft}${tr('s Paused', 'ث موقّف')}`
                          : `⏱ ${roomTimeLeft}${tr('s', 'ث')}`}
                      </span>
                    </div>
                  </div>

                  {room.paused ? (
                    <div
                      className="card card-soft-amber small"
                      data-testid="player-room-paused-banner"
                      style={{ padding: 12, fontWeight: 700 }}
                    >
                      {tr(
                        '⏸ Paused by Host — Please wait until your host resumes the quiz.',
                        '⏸ المضيف وقّف المسابقة شوي — استنّى ليرجع يكمّل.'
                      )}
                    </div>
                  ) : null}

                  <div className="progress-track">
                    <div
                      className="progress-fill"
                      style={{
                        width: `${Math.min(100, Math.round((roomTimeLeft / resolveQuestionLimitSec(q, DifficultyLevel.MEDIUM)) * 100))}%`,
                      }}
                    />
                  </div>

                  {qType === 'SLIDE' ? (
                    <div className="quiz-slide-stage" data-testid="room-slide-stage">
                      <span className="badge-pill card-soft-mint" style={{ alignSelf: 'flex-start' }}>
                        {tr('🎞️ Presentation Slide · No Penalty', '🎞️ شريحة شرح · بدون خصم نقاط')}
                      </span>
                      <h2
                        dir={resolveTextDirection(q.slideTitle || q.prompt)}
                        className={`section-title bidi-auto ${hasArabicChars(q.slideTitle || q.prompt) ? 'arabic-text' : ''}`}
                        style={{ margin: 0 }}
                      >
                        {q.slideTitle || q.prompt}
                      </h2>
                      {roomImgUrl ? (
                        <div className="quiz-media-banner">
                          <img src={roomImgUrl} alt={q.imageCaption || q.prompt} className="quiz-media-img" />
                          {q.imageCaption ? (
                            <div dir={resolveTextDirection(q.imageCaption)} className="quiz-media-caption">
                              {q.imageCaption}
                            </div>
                          ) : null}
                        </div>
                      ) : null}
                      {q.slideBody ? (
                        <p
                          dir={resolveTextDirection(q.slideBody)}
                          className={`bidi-auto ${hasArabicChars(q.slideBody) ? 'arabic-text' : ''}`}
                          style={{ margin: 0, fontSize: '1.04rem', lineHeight: 1.55 }}
                        >
                          {q.slideBody}
                        </p>
                      ) : null}
                      {Array.isArray(q.slideBullets) && q.slideBullets.length > 0 ? (
                        <ul className="quiz-slide-bullets">
                          {q.slideBullets.map((b, bi) => (
                            <li key={bi} dir={resolveTextDirection(b)} className={hasArabicChars(b) ? 'arabic-text' : ''}>
                              {b}
                            </li>
                          ))}
                        </ul>
                      ) : null}
                      <button
                        type="button"
                        className="btn btn-mint"
                        disabled={hasAnsweredCurrent || Boolean(room.paused)}
                        onClick={() => {
                          if (room.paused) return;
                          const me = players.find((p) => (p.playerUid || p.uid) === currentUid);
                          sfx.playSuccess();
                          void submitRoomAnswer(0, true, 0, Number(me?.streak || 0));
                        }}
                      >
                        {hasAnsweredCurrent ? tr('✓ Marked Ready', '✓ جاهز') : tr('👍 Got It · Ready', '👍 تمام · جاهز')}
                      </button>
                    </div>
                  ) : (
                    <>
                      <h2
                        dir={resolveTextDirection(q.prompt)}
                        className={`section-title bidi-auto ${hasArabicChars(q.prompt) ? 'arabic-text' : ''}`}
                        style={{ margin: 0 }}
                      >
                        {q.prompt}
                      </h2>

                      {roomImgUrl ? (
                        <div className="quiz-media-banner" data-testid="room-question-image">
                          <img src={roomImgUrl} alt={q.imageCaption || q.prompt} className="quiz-media-img" />
                          {q.imageCaption ? (
                            <div dir={resolveTextDirection(q.imageCaption)} className="quiz-media-caption">
                              {q.imageCaption}
                            </div>
                          ) : null}
                        </div>
                      ) : null}

                      {qType === 'CLOZE' && (q.beforeBlank || q.afterBlank) ? (
                        <div
                          dir={resolveTextDirection(`${q.beforeBlank || ''} ${q.afterBlank || ''}`)}
                          className={`card card-soft-primary ${hasArabicChars(q.beforeBlank) ? 'arabic-text' : ''}`}
                          style={{ padding: 14, fontSize: '1.12rem', lineHeight: 1.6 }}
                        >
                          {q.beforeBlank || ''}{' '}
                          <strong style={{ color: 'var(--primary)', textDecoration: 'underline', padding: '0 6px' }}>
                            ______
                          </strong>{' '}
                          {q.afterBlank || ''}
                        </div>
                      ) : null}

                      {qType === 'TYPE_ANSWER' ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            if (!roomTypedAnswer.trim()) return;
                            void handlePlayerAnswer({ text: roomTypedAnswer });
                          }}
                          className="stack-sm"
                        >
                          <input
                            type="text"
                            dir="auto"
                            className="field"
                            disabled={hasAnsweredCurrent || Boolean(room.paused)}
                            value={roomTypedAnswer}
                            onChange={(e) => setRoomTypedAnswer(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.nativeEvent.isComposing && e.key === 'Enter') e.preventDefault();
                            }}
                            placeholder={tr('Type your answer...', 'اكتب جوابك هون...')}
                            aria-label={tr('Type your answer', 'اكتب جوابك')}
                          />
                          <button
                            type="submit"
                            className="btn btn-primary"
                            disabled={hasAnsweredCurrent || Boolean(room.paused) || !roomTypedAnswer.trim()}
                          >
                            {tr('Submit Answer', 'ابعت الجواب')}
                          </button>
                        </form>
                      ) : qType === 'ORDER_WORDS' ? (
                        <div className="stack-sm">
                          <div
                            className="card card-soft-primary row-wrap"
                            style={{ minHeight: 58, padding: 12, alignItems: 'center' }}
                          >
                            {roomPickedTokenIndices.length === 0 ? (
                              <span className="small muted">
                                {tr('Tap tiles below to arrange in order...', 'اكبس عالكلمات تحت بالترتيب الصح...')}
                              </span>
                            ) : (
                              roomPickedTokenIndices.map((poolIdx, pos) => (
                                <button
                                  key={`${poolIdx}_${pos}`}
                                  type="button"
                                  disabled={hasAnsweredCurrent || Boolean(room.paused)}
                                  className="chip selected"
                                  onClick={() => {
                                    sfx.playClick();
                                    setRoomPickedTokenIndices((prev) => prev.filter((_, p) => p !== pos));
                                  }}
                                >
                                  {roomCurrentTokensPool[poolIdx]}
                                </button>
                              ))
                            )}
                          </div>
                          <div className="row-wrap">
                            {roomCurrentTokensPool.map((tok, ti) => {
                              const used = roomPickedTokenIndices.includes(ti);
                              return (
                                <button
                                  key={`${tok}_${ti}`}
                                  type="button"
                                  disabled={used || hasAnsweredCurrent || Boolean(room.paused)}
                                  className="btn btn-outline btn-sm"
                                  style={{ opacity: used ? 0.35 : 1 }}
                                  onClick={() => {
                                    sfx.playPop();
                                    setRoomPickedTokenIndices((prev) => [...prev, ti]);
                                  }}
                                >
                                  {tok}
                                </button>
                              );
                            })}
                          </div>
                          <div className="row-between">
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              disabled={hasAnsweredCurrent || Boolean(room.paused)}
                              onClick={() => setRoomPickedTokenIndices([])}
                            >
                              {tr('Reset', 'مسح')}
                            </button>
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              disabled={hasAnsweredCurrent || Boolean(room.paused) || roomPickedTokenIndices.length === 0}
                              onClick={() => {
                                const ordered = roomPickedTokenIndices.map((i) => roomCurrentTokensPool[i]);
                                void handlePlayerAnswer({ orderedTokens: ordered });
                              }}
                            >
                              {tr('Submit Word Order', 'تأكيد الترتيب')}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div
                          className="kahoot-grid"
                          style={qType === 'TRUE_FALSE' ? { gridTemplateColumns: '1fr 1fr' } : undefined}
                          key={`room-q-${room.currentQuestionIndex}`}
                        >
                          {q.options.map((opt, idx) => {
                            const optImg = sanitizeMediaUrl(q.optionImages?.[idx]);
                            return (
                              <button
                                key={`room-${room.currentQuestionIndex}-${idx}`}
                                type="button"
                                dir={resolveTextDirection(opt)}
                                disabled={hasAnsweredCurrent || Boolean(room.paused)}
                                onClick={(e) => {
                                  e.currentTarget.blur();
                                  void handlePlayerAnswer({ selectedIndex: idx });
                                }}
                                className={`kahoot-tile c-${idx % 4} ${hasArabicChars(opt) ? 'arabic-text' : 'bidi-auto'} ${
                                  hasAnsweredCurrent && selectedOptionIndex !== idx ? 'dimmed' : ''
                                } ${selectedOptionIndex === idx ? 'selected-ring' : ''}`}
                              >
                                {optImg ? <img src={optImg} alt={opt} className="quiz-option-thumb" /> : null}
                                <span>{opt}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </>
                  )}

                  {hasAnsweredCurrent && qType !== 'SLIDE' ? (
                    <div className="card card-soft-primary" style={{ padding: 12 }}>
                      <span className="small" style={{ fontWeight: 700 }}>
                        {tr(
                          'Answer locked in! Waiting for host to reveal scores & standings...',
                          'تثبّت جوابك! ناطرين المضيف يكشف النتائج والترتيب...'
                        )}
                      </span>
                    </div>
                  ) : null}
                </div>
              );
            })() : null}

            {/* REVEAL PHASE + ANSWER DISTRIBUTION VISUALIZATION + POST-QUESTION LEADERBOARD */}
            {room.status === RoomStatus.REVEAL && q ? (() => {
              const qType = normalizeQuizQuestionType(q);
              const qMeta = getQuizQuestionTypeMeta(qType);
              const correctLabel = evaluateQuizQuestionAnswer(q, {}).correctAnswerDisplay;
              const isFreeformDist = qType === 'TYPE_ANSWER' || qType === 'ORDER_WORDS';
              const distItems = isFreeformDist
                ? [
                    { label: tr('✓ Correct', '✓ صح'), votes: optionVotes[0] || 0, isRight: true, colorIdx: 2 },
                    { label: tr('✕ Missed', '✕ راحت'), votes: optionVotes[1] || 0, isRight: false, colorIdx: 0 },
                  ]
                : q.options.slice(0, qType === 'TRUE_FALSE' ? 2 : 4).map((opt, idx) => ({
                    label: `${['▲', '◆', '●', '■'][idx]} ${opt}`,
                    votes: optionVotes[idx] || 0,
                    isRight: idx === Number(q.correctIndex),
                    colorIdx: idx % 4,
                  }));

              return (
              <div className="stack-md">
                <div className="card stack-md">
                  <div className="row-between row-wrap">
                    <div className="row-wrap">
                      <span className="mono small" style={{ fontWeight: 800 }}>
                        {qType === 'SLIDE'
                          ? tr(`Slide Summary · #${room.currentQuestionIndex + 1}`, `ملخّص الشريحة · #${room.currentQuestionIndex + 1}`)
                          : tr(`Answer Revealed · Q${room.currentQuestionIndex + 1}`, `انكشف الجواب · س${room.currentQuestionIndex + 1}`)}
                      </span>
                      <span className="badge-pill badge-indigo">{qMeta.icon} {qTypeLabel(qType, true)}</span>
                    </div>
                    {qType !== 'SLIDE' ? (
                      <span
                        dir={resolveTextDirection(correctLabel)}
                        className={`badge-pill ${hasArabicChars(correctLabel) ? 'arabic-text' : ''}`}
                        style={{ background: 'var(--tertiary-soft)', color: 'var(--on-tertiary-soft)' }}
                      >
                        ✓ <bdi dir={resolveTextDirection(correctLabel)}>{correctLabel}</bdi>
                      </span>
                    ) : null}
                  </div>

                  <h2
                    dir={resolveTextDirection(q.prompt)}
                    className={`section-title bidi-auto ${hasArabicChars(q.prompt) ? 'arabic-text' : ''}`}
                    style={{ margin: 0 }}
                  >
                    {q.prompt}
                  </h2>

                  {qType !== 'SLIDE' ? (
                  <div className="stack-xs">
                    <span className="xs muted" style={{ fontWeight: 800 }}>
                      {tr('LIVE ANSWER DISTRIBUTION', 'توزيع إجابات اللاعبين')}
                    </span>
                    <div className="dist-chart" data-testid="answer-distribution-chart">
                      {distItems.map((item, idx) => {
                        const pct = Math.round((item.votes / totalVotes) * 100);
                        return (
                          <div key={idx} className="dist-col">
                            <span className="xs mono tabular-nums" style={{ fontWeight: 800 }}>
                              {item.votes} {item.isRight ? '✓' : ''}
                            </span>
                            <div className="dist-bar-wrap">
                              <div
                                className={`dist-bar-fill c-${item.colorIdx} ${item.isRight ? 'is-correct' : ''}`}
                                style={{ height: `${Math.max(8, item.votes > 0 ? pct : 8)}%` }}
                              />
                            </div>
                            <span
                              dir={resolveTextDirection(item.label)}
                              className={`xs ${hasArabicChars(item.label) ? 'arabic-text' : 'bidi-auto'}`}
                              style={{
                                fontWeight: item.isRight ? 800 : 600,
                                textAlign: 'center',
                                maxWidth: '100%',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {item.label}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                  ) : null}

                  {q.tip ? (
                    <div className="card card-soft-mint" style={{ padding: 12 }}>
                      <span
                        dir={resolveTextDirection(q.tip)}
                        className={`small bidi-auto ${hasArabicChars(q.tip) ? 'arabic-text' : ''}`}
                        style={{ display: 'block' }}
                      >
                        💡 <bdi dir={resolveTextDirection(q.tip)}>{q.tip}</bdi>
                      </span>
                    </div>
                  ) : null}

                  <span className="small muted">
                    {tr('Waiting for host to advance to the next question...', 'ناطرين المضيف ينقل عالسؤال الجاي...')}
                  </span>
                </div>

                <PostQuestionLeaderboardPanel
                  title={tr(`Leaderboard After Question ${room.currentQuestionIndex + 1}`, `الترتيب بعد السؤال ${room.currentQuestionIndex + 1}`)}
                  standings={revealStandings}
                  hostUid={room.hostUid}
                />
              </div>
              );
            })() : null}

            {/* PODIUM PHASE */}
            {room.status === RoomStatus.PODIUM ? (
              <div className="card stack-md" style={{ alignItems: 'center', textAlign: 'center' }}>
                <TrophyCanvas size={112} />
                <h2 className="display-title" style={{ margin: 0 }}>
                  {tr('Final Club Podium!', 'منصّة التتويج النهائية!')}
                </h2>
                <div style={{ width: '100%' }}>
                  <PostQuestionLeaderboardPanel
                    title={tr('Final Rankings', 'الترتيب النهائي')}
                    standings={revealStandings}
                    hostUid={room.hostUid}
                  />
                </div>
                <button type="button" className="btn btn-primary" onClick={() => void leaveRoom()}>
                  {tr('Exit Podium', 'اطلع من المنصّة')}
                </button>
              </div>
            ) : null}
          </div>

          {/* Side Column: Live Player Roster Status + Room Chat & WhatsApp Stickers */}
          <aside className="stack-md">
            <section className="card stack-xs" aria-label={tr('Connected players status', 'حالة اللاعبين المتصلين')}>
              <div className="row-between">
                <h3 className="card-title" style={{ margin: 0 }}>
                  {tr(`Contenders (${players.length})`, `المتسابقين (${players.length})`)}
                </h3>
                {room.status === RoomStatus.QUESTION ? (
                  <span className="badge-pill card-soft-mint mono">
                    {answeredCount}/{players.length} {tr('in', 'جاوبوا')}
                  </span>
                ) : null}
              </div>
              {players.length === 0 ? (
                <span className="xs muted">
                  {tr(`Players who join with PIN ${room.roomCode} appear here live.`, `اللاعبين يلي بيفوتوا برمز ${room.roomCode} بيطلعوا هون مباشرة.`)}
                </span>
              ) : (
                <div className="stack-xs">
                  {players.slice(0, 8).map((p) => {
                    const pUid = p.playerUid || p.uid;
                    const answeredNow = Number(p.lastAnsweredQuestion ?? -1) === room.currentQuestionIndex;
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
                            {p.nickname} {pUid === room.hostUid ? '👑' : ''}
                          </span>
                        </div>
                        <div className="row" style={{ gap: 6, flexShrink: 0 }}>
                          {room.status === RoomStatus.QUESTION ? (
                            <span className="xs">{answeredNow ? '✅' : '⏳'}</span>
                          ) : null}
                          <span className="xs mono tabular-nums" style={{ fontWeight: 800 }}>
                            {Number(p.score || 0).toLocaleString()}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="card stack-sm" aria-label={tr('Room chat and stickers', 'دردشة الغرفة والملصقات')}>
              <div className="row-between">
                <h3 className="card-title" style={{ margin: 0 }}>
                  {tr('Player Chat & Stickers', 'دردشة اللاعبين والملصقات')}
                </h3>
                <span className="xs muted">
                  {roomMessages.length} {tr('msg(s)', 'رسالة')}
                </span>
              </div>

              <div
                ref={roomChatFeedRef}
                className="chat-scroll card"
                style={{ padding: 10, minHeight: 180, maxHeight: 260 }}
                data-testid="quiz-room-chat-feed"
              >
                {roomMessages.length === 0 ? (
                  <p className="small muted" style={{ textAlign: 'center', margin: '18px 0' }}>
                    {tr('Chat between players or drop a WhatsApp sticker!', 'دردش مع اللاعبين أو ابعت ستيكر واتساب!')}
                  </p>
                ) : (
                  roomMessages.map((m) => {
                    const mine = m.senderUid === currentUid;
                    const st = parseStickerMessage(m.text);
                    return (
                      <div key={m.id} className={`chat-bubble ${mine ? 'mine' : ''}`}>
                        <div className="row-between" style={{ gap: 8, marginBottom: 4 }}>
                          <span dir={resolveTextDirection(m.senderName)} className="xs muted bidi-auto" style={{ fontWeight: 700 }}>
                            {m.senderName} {m.hostSender ? tr('· Host', '· المضيف') : ''}
                          </span>
                          {mine ? (
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              style={{ minHeight: 24, padding: '0 6px', fontSize: '0.72rem' }}
                              aria-label={tr(`Delete message from ${m.senderName}`, `احذف رسالة ${m.senderName}`)}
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
                  aria-label={tr('Open room stickers', 'افتح ملصقات الغرفة')}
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
                  placeholder={tr('Chat with players...', 'دردش مع اللاعبين...')}
                  aria-label={tr('Room chat message', 'رسالة الغرفة')}
                />
                <button type="submit" className="btn btn-primary btn-sm" disabled={sendingRoomChat || !roomChatText.trim()}>
                  {tr('Send', 'إرسال')}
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
    const limit = soloRun.activeLimitSec;

    if (soloRun.finished) {
      const gradedTotal = Math.max(1, countGradedQuizQuestions(soloRun.quiz.questions));
      const accuracy = Math.min(100, Math.round((soloRun.correctCount / gradedTotal) * 100));
      return (
        <div className="stack-lg">
          <div className="card stack-md" style={{ alignItems: 'center', textAlign: 'center' }}>
            <TrophyCanvas size={110} />
            <h1 className="display-title" style={{ margin: 0 }}>
              {tr('Blitz Complete!', 'خلص التحدّي السريع!')}
            </h1>
            <p className="small muted" style={{ margin: 0 }}>
              {soloRun.quiz.title} · {soloRun.correctCount}/{gradedTotal} {tr('graded correct', 'صح')} ({accuracy}%)
            </p>
            <div className="badge-pill" style={{ fontSize: '1.1rem', padding: '10px 18px' }}>
              {tr('Final Score:', 'النتيجة النهائية:')}{' '}
              <span className="mono tabular-nums">{soloRun.score.toLocaleString()}</span> {tr('pts', 'نقطة')}
            </div>
            <div style={{ width: '100%', textAlign: 'start' }}>
              <PostQuestionLeaderboardPanel
                title={tr('Club Standings Comparison', 'مقارنة مع ترتيب النادي')}
                standings={soloRevealStandings}
              />
            </div>
            <div className="row-wrap">
              <button type="button" className="btn btn-primary" onClick={() => startSoloBlitz(soloRun.quiz)}>
                {tr('Play Again', 'العب مرة تانية')}
              </button>
              <button type="button" className="btn btn-outline" onClick={() => setSoloRun(null)}>
                {tr('Back to Quiz Clash', 'ارجع لتحدّي الأسئلة')}
              </button>
            </div>
          </div>
        </div>
      );
    }

    const qType = normalizeQuizQuestionType(q);
    const qMeta = getQuizQuestionTypeMeta(qType);
    const soloImgUrl = sanitizeMediaUrl(q.imageUrl);
    const soloCorrectText =
      soloRun.lastCorrectDisplay || evaluateQuizQuestionAnswer(q, {}).correctAnswerDisplay;

    return (
      <div className="stack-lg">
        <div className="card row-between row-wrap">
          <div className="row-wrap">
            <span className="mono small" style={{ fontWeight: 800 }}>
              {qType === 'SLIDE' ? tr('Slide ', 'شريحة ') : tr('Q', 'س')}{soloRun.index + 1} / {soloRun.quiz.questions.length}
            </span>
            <span className="badge-pill badge-indigo">
              {qMeta.icon} {qTypeLabel(qType)}
            </span>
            <CefrBadge level={soloRun.quiz.cefrLevel} />
            {soloRun.quiz.isOfflineFallback ? (
              <span className="badge-pill card-soft-amber">{tr('Offline Draft Mode', 'مسوّدة أوفلاين')}</span>
            ) : null}
            <span className="badge-pill tabular-nums">
              {tr('Score:', 'النقاط:')} {soloRun.score.toLocaleString()}
            </span>
            {soloRun.streak >= 2 ? (
              <span className="badge-pill" style={{ background: 'var(--accent-soft)', color: 'var(--on-accent-soft)' }}>
                🔥 {soloRun.streak}x {tr('streak', 'ورا بعض')}
              </span>
            ) : null}
          </div>
          <div className="row">
            <span className="mono badge-pill tabular-nums">
              ⏱ {soloRun.timeRemaining}{tr('s', 'ث')}
            </span>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setSoloRun(null)}>
              {tr('Quit', 'انسحاب')}
            </button>
          </div>
        </div>

        <div className="progress-track">
          <div
            className="progress-fill"
            style={{ width: `${Math.min(100, Math.round((soloRun.timeRemaining / Math.max(1, limit)) * 100))}%` }}
          />
        </div>

        <div className="card stack-md">
          {qType === 'SLIDE' ? (
            <div className="quiz-slide-stage" data-testid="solo-slide-stage">
              <span className="badge-pill card-soft-mint" style={{ alignSelf: 'flex-start' }}>
                {tr('🎞️ Teaching & Briefing Slide · No Penalty', '🎞️ شريحة شرح سريعة · بدون خصم')}
              </span>
              <h2
                dir={resolveTextDirection(q.slideTitle || q.prompt)}
                className={`section-title bidi-auto ${hasArabicChars(q.slideTitle || q.prompt) ? 'arabic-text' : ''}`}
                style={{ margin: 0 }}
              >
                {q.slideTitle || q.prompt}
              </h2>
              {soloImgUrl ? (
                <div className="quiz-media-banner" data-testid="solo-slide-image">
                  <img src={soloImgUrl} alt={q.imageCaption || q.prompt} className="quiz-media-img" />
                  {q.imageCaption ? (
                    <div dir={resolveTextDirection(q.imageCaption)} className="quiz-media-caption">
                      {q.imageCaption}
                    </div>
                  ) : null}
                </div>
              ) : null}
              {q.slideBody ? (
                <p
                  dir={resolveTextDirection(q.slideBody)}
                  className={`bidi-auto ${hasArabicChars(q.slideBody) ? 'arabic-text' : ''}`}
                  style={{ margin: 0, fontSize: '1.05rem', lineHeight: 1.58 }}
                >
                  {q.slideBody}
                </p>
              ) : null}
              {Array.isArray(q.slideBullets) && q.slideBullets.length > 0 ? (
                <ul className="quiz-slide-bullets">
                  {q.slideBullets.map((b, bi) => (
                    <li key={bi} dir={resolveTextDirection(b)} className={hasArabicChars(b) ? 'arabic-text' : ''}>
                      {b}
                    </li>
                  ))}
                </ul>
              ) : null}
              <button
                type="button"
                className="btn btn-primary btn-full"
                data-testid="solo-slide-continue-btn"
                onClick={() => {
                  sfx.playClick();
                  handleSoloNext();
                }}
              >
                {soloRun.index + 1 >= soloRun.quiz.questions.length
                  ? tr('👍 Got It · View Final Podium →', '👍 تمام · شوف منصة التتويج →')
                  : tr('👍 Got It · Continue to Next →', '👍 تمام · عالسؤال اللي بعده →')}
              </button>
            </div>
          ) : (
            <>
              <h2
                dir={resolveTextDirection(q.prompt)}
                className={`section-title bidi-auto ${hasArabicChars(q.prompt) ? 'arabic-text' : ''}`}
                style={{ margin: 0 }}
              >
                {q.prompt}
              </h2>

              {soloImgUrl ? (
                <div className="quiz-media-banner" data-testid="solo-question-image">
                  <img src={soloImgUrl} alt={q.imageCaption || q.prompt} className="quiz-media-img" />
                  {q.imageCaption ? (
                    <div dir={resolveTextDirection(q.imageCaption)} className="quiz-media-caption">
                      {q.imageCaption}
                    </div>
                  ) : null}
                </div>
              ) : null}

              {qType === 'CLOZE' && (q.beforeBlank || q.afterBlank) ? (
                <div
                  dir={resolveTextDirection(`${q.beforeBlank || ''} ${q.afterBlank || ''}`)}
                  className={`card card-soft-primary ${hasArabicChars(q.beforeBlank) ? 'arabic-text' : ''}`}
                  style={{ padding: 14, fontSize: '1.14rem', lineHeight: 1.65 }}
                >
                  {q.beforeBlank || ''}{' '}
                  <strong style={{ color: 'var(--primary)', textDecoration: 'underline', padding: '0 6px' }}>
                    {soloRun.revealed ? soloCorrectText : '______'}
                  </strong>{' '}
                  {q.afterBlank || ''}
                </div>
              ) : null}

              {qType === 'TYPE_ANSWER' ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!soloTypedAnswer.trim()) return;
                    handleSoloSubmit({ text: soloTypedAnswer });
                  }}
                  className="stack-sm"
                >
                  <input
                    type="text"
                    dir="auto"
                    className="field"
                    data-testid="solo-type-answer-input"
                    disabled={soloRun.revealed}
                    value={soloTypedAnswer}
                    onChange={(e) => setSoloTypedAnswer(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.nativeEvent.isComposing && e.key === 'Enter') e.preventDefault();
                    }}
                    placeholder={tr('Type your exact answer...', 'اكتب جوابك بدقّة...')}
                    aria-label={tr('Type your quiz answer', 'اكتب جواب السؤال')}
                  />
                  {!soloRun.revealed ? (
                    <button
                      type="submit"
                      className="btn btn-primary"
                      disabled={!soloTypedAnswer.trim()}
                    >
                      {tr('Check Answer', 'تأكّد من الجواب')}
                    </button>
                  ) : null}
                </form>
              ) : qType === 'ORDER_WORDS' ? (
                <div className="stack-sm">
                  <div
                    className={`card ${soloRun.revealed ? (soloRun.lastCorrect ? 'card-soft-mint' : 'card-soft-secondary') : 'card-soft-primary'} row-wrap`}
                    style={{ minHeight: 60, padding: 12, alignItems: 'center' }}
                  >
                    {soloPickedTokenIndices.length === 0 ? (
                      <span className="small muted">
                        {tr('Tap word tiles below in exact order...', 'اكبس عالكلمات تحت بالترتيب الصح...')}
                      </span>
                    ) : (
                      soloPickedTokenIndices.map((poolIdx, pos) => (
                        <button
                          key={`${poolIdx}_${pos}`}
                          type="button"
                          disabled={soloRun.revealed}
                          className="chip selected"
                          onClick={() => {
                            sfx.playClick();
                            setSoloPickedTokenIndices((prev) => prev.filter((_, p) => p !== pos));
                          }}
                        >
                          {soloCurrentTokensPool[poolIdx]}
                        </button>
                      ))
                    )}
                  </div>

                  <div className="row-wrap">
                    {soloCurrentTokensPool.map((tok, ti) => {
                      const used = soloPickedTokenIndices.includes(ti);
                      return (
                        <button
                          key={`${tok}_${ti}`}
                          type="button"
                          disabled={used || soloRun.revealed}
                          className="btn btn-outline btn-sm"
                          style={{ opacity: used ? 0.35 : 1 }}
                          onClick={() => {
                            sfx.playPop();
                            setSoloPickedTokenIndices((prev) => [...prev, ti]);
                          }}
                        >
                          {tok}
                        </button>
                      );
                    })}
                  </div>

                  {!soloRun.revealed ? (
                    <div className="row-between">
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => setSoloPickedTokenIndices([])}
                      >
                        {tr('Reset Tiles', 'مسح الترتيب')}
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={soloPickedTokenIndices.length === 0}
                        onClick={() => {
                          const ordered = soloPickedTokenIndices.map((i) => soloCurrentTokensPool[i]);
                          handleSoloSubmit({ orderedTokens: ordered });
                        }}
                      >
                        {tr('Check Order', 'تأكّد من الترتيب')}
                      </button>
                    </div>
                  ) : null}
                </div>
              ) : (
                <div
                  className="kahoot-grid"
                  style={qType === 'TRUE_FALSE' ? { gridTemplateColumns: '1fr 1fr' } : undefined}
                  key={`solo-q-${soloRun.index}`}
                >
                  {q.options.map((opt, idx) => {
                    const isCorrectOption = idx === Number(q.correctIndex);
                    const isSelected = idx === soloRun.selectedOption;
                    const optImg = sanitizeMediaUrl(q.optionImages?.[idx]);
                    return (
                      <button
                        key={`solo-${soloRun.index}-${idx}`}
                        type="button"
                        dir={resolveTextDirection(opt)}
                        disabled={soloRun.revealed}
                        onClick={(e) => {
                          e.currentTarget.blur();
                          handleSoloSubmit({ selectedIndex: idx });
                        }}
                        className={`kahoot-tile c-${idx % 4} ${hasArabicChars(opt) ? 'arabic-text' : 'bidi-auto'} ${
                          soloRun.revealed && !isCorrectOption ? 'dimmed' : ''
                        } ${isSelected ? 'selected-ring' : ''}`}
                      >
                        {optImg ? <img src={optImg} alt={opt} className="quiz-option-thumb" /> : null}
                        <span>{opt}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {soloRun.revealed ? (
            <div className="stack-md">
              <div
                className={`card ${soloRun.lastCorrect ? 'card-soft-mint' : 'card-soft-secondary'}`}
                style={{ padding: 14 }}
              >
                <strong dir={isArabic ? 'rtl' : soloRun.lastCorrect ? 'ltr' : resolveTextDirection(soloCorrectText)}>
                  {soloRun.lastCorrect ? (
                    tr(`✓ Spot on! +${soloRun.lastPointsEarned} pts`, `✓ برافو عليك! +${soloRun.lastPointsEarned} نقطة`)
                  ) : (
                    <>
                      <bdi dir={isArabic ? 'rtl' : 'ltr'}>{tr('✕ Correct answer:', '✕ الجواب الصح:')}</bdi>{' '}
                      <bdi dir={resolveTextDirection(soloCorrectText)}>
                        {soloCorrectText}
                      </bdi>
                    </>
                  )}
                </strong>
                {q.tip ? (
                  <p
                    dir={resolveTextDirection(q.tip)}
                    className={`small bidi-auto ${hasArabicChars(q.tip) ? 'arabic-text' : ''}`}
                    style={{ margin: '6px 0 0' }}
                  >
                    💡 <bdi dir={resolveTextDirection(q.tip)}>{q.tip}</bdi>
                  </p>
                ) : null}
              </div>

              <PostQuestionLeaderboardPanel
                title={tr(`Standings After Question ${soloRun.index + 1}`, `الترتيب بعد السؤال ${soloRun.index + 1}`)}
                standings={soloRevealStandings}
              />

              <button type="button" className="btn btn-primary btn-full" onClick={handleSoloNext}>
                {soloRun.index + 1 >= soloRun.quiz.questions.length
                  ? tr('View Final Podium →', 'شوف منصة التتويج →')
                  : tr('Next Question →', 'السؤال اللي بعده →')}
              </button>
            </div>
          ) : null}
        </div>
      </div>
    );
  }

  // --- QUIZ ARENA BROWSE & HOST HUB ---
  const activePacks =
    tab === 'AR' ? ARABIC_QUIZ_PACKS : tab === 'CUSTOM' ? customQuizzes : QUIZ_PACKS;

  return (
    <div className="stack-lg">
      <AppHeroBanner
        imageSrc="/assets/img_quiz_arena.jpg"
        alt={tr('Live Quiz Clash stage', 'ساحة تحدّي الأسئلة المباشر')}
        eyebrow={tr('KAHOOT-STYLE ARENA', 'ساحة منافسات كاهوت')}
        title={tr('Host PIN Rooms or Solo Blitz', 'افتح غرفة برمز PIN أو العب سريع لحالك')}
        subtitle={tr(
          'Real-time post-question standings, CSV import/export, and cross-tab local or Firebase rooms.',
          'ترتيب مباشر بعد كل سؤال، استيراد وتصدير CSV، وغرف محلية أو أونلاين مع رفقاتك.'
        )}
      />

      {/* Join PIN + CSV + Difficulty Bar */}
      <div className="grid-2">
        <form onSubmit={handleJoinForm} className="card stack-sm">
          <h2 className="card-title" style={{ margin: 0 }}>
            {tr('Join by Room PIN', 'فوت برمز الغرفة PIN')}
          </h2>
          <div className="grid-2">
            <div className="stack-xs">
              <label htmlFor="quiz-join-pin" className="field-label">
                {tr('Room PIN', 'رمز الغرفة')}
              </label>
              <input
                id="quiz-join-pin"
                type="text"
                dir="ltr"
                className="field mono"
                value={joinPin}
                onChange={(e) => setJoinPin(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))}
                placeholder="ABC123"
                maxLength={6}
                style={{ textTransform: 'uppercase', letterSpacing: '0.1em', fontWeight: 800 }}
              />
            </div>
            <div className="stack-xs">
              <label htmlFor="quiz-join-nick" className="field-label">
                {tr('Nickname', 'اسمك باللعب')}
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
                  aria-label={tr(`Select ${tag} avatar color`, `اختر لون ${tag}`)}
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
            <button type="submit" className="btn btn-primary btn-sm" disabled={joining}>
              {joining ? tr('Joining...', 'عم يفوت...') : tr('Join Room', 'فوت عالغرفة')}
            </button>
          </div>
        </form>

        <div className="card stack-sm">
          <h2 className="card-title" style={{ margin: 0 }}>
            {tr('Difficulty & Kahoot CSV', 'مستوى الصعوبة وملفات CSV')}
          </h2>
          <div className="row-wrap">
            {DIFFICULTY_LEVELS.map((d) => {
              const dc = getDifficultyCopy(d, uiLanguage);
              return (
                <button
                  key={d}
                  type="button"
                  className={`chip ${difficulty === d ? 'selected' : ''}`}
                  onClick={() => {
                    sfx.playClick();
                    setDifficulty(d);
                  }}
                >
                  {dc.label} ({dc.timeLimitSec}{tr('s', 'ث')})
                </button>
              );
            })}
          </div>
          <div className="row-wrap">
            <input
              ref={csvInputRef}
              type="file"
              accept=".csv,text/csv"
              onChange={handleCsvUpload}
              style={{ display: 'none' }}
            />
            <button
              type="button"
              className="btn btn-primary btn-sm"
              data-testid="create-mixed-quiz-btn"
              onClick={() => {
                sfx.playClick();
                setBuilderInitialQuiz(null);
                setBuilderIsEditing(false);
                setBuilderOpen(true);
              }}
            >
              {tr('➕ Add Custom Quiz', '➕ أنشئ مسابقة جديدة')}
            </button>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => csvInputRef.current?.click()}
            >
              {tr('📥 Import Kahoot CSV', '📥 استيراد Kahoot CSV')}
            </button>
          </div>
        </div>
      </div>

      {/* Category Tabs */}
      <div className="row-wrap" role="tablist" aria-label={tr('Quiz library category', 'تصنيفات المسابقات')}>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'EN'}
          className={`chip ${tab === 'EN' ? 'selected' : ''}`}
          onClick={() => setTab('EN')}
        >
          {tr(`🇬🇧 English Quizzes (${QUIZ_PACKS.length})`, `🇬🇧 مسابقات إنجليزي (${QUIZ_PACKS.length})`)}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'AR'}
          className={`chip ${tab === 'AR' ? 'selected' : ''}`}
          onClick={() => setTab('AR')}
        >
          {tr(`🌙 Arabic Mysteries & Facts (${ARABIC_QUIZ_PACKS.length})`, `🌙 ألغاز وحقائق عربية (${ARABIC_QUIZ_PACKS.length})`)}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'CUSTOM'}
          className={`chip ${tab === 'CUSTOM' ? 'selected' : ''}`}
          onClick={() => setTab('CUSTOM')}
        >
          {tr(`✨ My Custom Quizzes (${customQuizzes.length})`, `✨ مسابقاتي الخاصّة (${customQuizzes.length})`)}
        </button>
      </div>

      {tab === 'CUSTOM' ? (
        <div className="card card-soft-primary row-between row-wrap" style={{ padding: 14 }}>
          <div className="stack-xs" style={{ gap: 2 }}>
            <strong className="small">{tr('✨ Your Custom & Edited Quizzes', '✨ مسابقاتك المعدّلة والمخصّصة')}</strong>
            <span className="xs muted">
              {tr(
                'Build new quizzes from scratch, upload images & info slides, import CSVs, or edit any existing quiz.',
                'صمّم مسابقة من الصفر، ارفع صور وشرائح شرح، استورد CSV، أو عدّل أي مسابقة جاهزة.'
              )}
            </span>
          </div>
          <div className="row-wrap" style={{ gap: 8 }}>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              data-testid="custom-tab-add-quiz-btn"
              onClick={() => {
                sfx.playClick();
                setBuilderInitialQuiz(null);
                setBuilderIsEditing(false);
                setBuilderOpen(true);
              }}
            >
              {tr('➕ Add Custom Quiz', '➕ مسابقة جديدة')}
            </button>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => csvInputRef.current?.click()}
            >
              {tr('📥 Import CSV', '📥 استيراد CSV')}
            </button>
          </div>
        </div>
      ) : null}

      {/* Quiz Pack Grid */}
      {activePacks.length === 0 ? (
        <div className="card stack-sm">
          <p className="small muted" style={{ margin: 0 }}>
            {tr(
              'No custom quizzes saved yet. Click "➕ Add Custom Quiz", edit any built-in quiz, generate one below, or import a Kahoot CSV!',
              'لسّا ما حفظت مسابقات خاصّة. اكبس "➕ مسابقة جديدة"، عدّل أي مسابقة جاهزة، ولّد وحدة تحت، أو استورد ملف CSV!'
            )}
          </p>
        </div>
      ) : (
        <div className="grid-2">
          {activePacks.map((pack) => {
            const typeStats = summarizeQuizTypes(pack.questions);
            return (
            <article key={pack.id} className="card stack-sm">
              <div className="row-between">
                <div className="row-wrap">
                  <CefrBadge level={pack.cefrLevel} />
                  <span className="badge-pill">
                    {pack.questions.length} {tr('Qs', 'سؤال')}
                  </span>
                  {pack.language === 'AR' ? <span className="badge-pill">{tr('AR', 'عربي')}</span> : null}
                  {pack.isOfflineFallback ? (
                    <span className="badge-pill card-soft-amber">{tr('Offline Draft Mode', 'مسوّدة أوفلاين')}</span>
                  ) : null}
                  {typeStats.map((st) => (
                    <span key={st.type} className="badge-pill badge-indigo" title={qTypeLabel(st.type)}>
                      {st.icon} {qTypeLabel(st.type, true)} ×{st.count}
                    </span>
                  ))}
                </div>
                {tab === 'CUSTOM' ? (
                  <div className="row" style={{ gap: 4 }}>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      aria-label={tr(`Edit quiz ${pack.title}`, `تعديل مسابقة ${pack.title}`)}
                      data-testid={`edit-custom-quiz-${pack.id}`}
                      onClick={() => {
                        sfx.playClick();
                        setBuilderInitialQuiz(pack);
                        setBuilderIsEditing(true);
                        setBuilderOpen(true);
                      }}
                    >
                      {tr('✏️ Edit', '✏️ تعديل')}
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      aria-label={tr(`Delete quiz ${pack.title}`, `حذف مسابقة ${pack.title}`)}
                      onClick={() => void deleteCustomQuiz(pack.id)}
                    >
                      🗑️
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    aria-label={tr(`Edit and customize ${pack.title}`, `عدّل وخصّص ${pack.title}`)}
                    title={tr('Edit questions, slides, images & types into your custom library', 'عدّل الأسئلة والشرائح والصور واحفظ نسخة بمكتبتك')}
                    onClick={() => {
                      sfx.playClick();
                      setBuilderInitialQuiz(pack);
                      setBuilderIsEditing(false);
                      setBuilderOpen(true);
                    }}
                  >
                    {tr('✏️ Edit', '✏️ تعديل')}
                  </button>
                )}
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
                  {tr('⚡ Solo Blitz', '⚡ تحدّي سريع لحالك')}
                </button>
                <button
                  type="button"
                  className="btn btn-mint btn-sm"
                  onClick={() => void handleHostQuiz(pack, 'LOCAL')}
                >
                  {tr('📡 Host Local Room', '📡 استضف غرفة محلية')}
                </button>
                {!isOfflineMode ? (
                  <button
                    type="button"
                    className="btn btn-soft btn-sm"
                    onClick={() => void handleHostQuiz(pack, 'CLOUD')}
                  >
                    {tr('☁️ Cloud Room', '☁️ غرفة أونلاين')}
                  </button>
                ) : null}
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  aria-label={tr(`Export ${pack.title} as Kahoot CSV`, `تصدير ${pack.title} كـ Kahoot CSV`)}
                  onClick={() => {
                    downloadQuizCsv(pack);
                    toast(tr('Exported Kahoot CSV!', 'تصدّر ملف Kahoot CSV!'), 'info');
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
          sfx.playClick();
          setBuilderInitialQuiz(draft);
          setBuilderIsEditing(false);
          setBuilderOpen(true);
        }}
      />

      <QuizBuilderModal
        open={builderOpen}
        initialQuiz={builderInitialQuiz}
        isEditingExisting={builderIsEditing}
        onClose={() => setBuilderOpen(false)}
        onSave={async (quizPayload, existingId) => {
          if (existingId) {
            await updateCustomQuiz(existingId, quizPayload);
          } else {
            await saveCustomQuiz(quizPayload);
            setTab('CUSTOM');
          }
        }}
        onPlayNow={(quizPayload) => {
          startSoloBlitz({ ...quizPayload, id: `preview_${Date.now()}` });
        }}
      />
    </div>
  );
};
