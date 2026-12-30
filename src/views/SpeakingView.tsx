import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityType } from '../types';
import { useApp } from '../context/AppContext';
import { SpeakingDuelSetupPanel } from '../components/speaking/SpeakingDuelSetupPanel';
import { SpeakingCoachHud } from '../components/speaking/SpeakingCoachHud';
import { useSpeakingRoomController } from '../hooks/useSpeakingRoomController';
import {
  HOST_EXTEND_TURN_STEP_SEC,
  SpeakingCoachState,
  claimSpeakingMission,
  extendTurnSeconds,
  getDailySpeakingChallenge,
  loadSpeakingCoachState,
  recordSpeakingDuelComplete,
  recordSpeakingTurnComplete,
  saveSpeakingCoachState,
} from '../utils/speakingCoaching';
import { computeSpeakingDuelXp } from '../utils/activityRewards';
import {
  LiveSpeechSnapshot,
  SpeechInputController,
  isSpeechRecognitionAvailable,
  ttsSpeaker,
} from '../services/speechMedia';
import { useSoundEffects } from '../hooks/useSoundEffects';
import { shouldCelebrateSpeakingTurn } from '../utils/confetti';
import {
  SPEAKING_COMPETITION_CHALLENGES,
  SPEAKING_MILESTONE_TARGET,
  SpeakingChallenge,
  SpeakingCompetitor,
  SpeakingMilestoneSummary,
  SpeakingTurnEvaluation,
  SpeakingTurnRecord,
  TargetWordValidation,
  analyzeLiveVoicePronunciation,
  buildSpeakingMilestoneSummary,
  computeSpeakingStandings,
  evaluateSpeakingTurn,
  pickRandomSpeakingChallenge,
  remixSpeakingChallenge,
  shouldTriggerSpeakingMilestone,
} from '../utils/speakingCompetition';

const SpeakingMilestoneModal = lazy(() =>
  import('../components/SpeakingMilestoneModal').then((m) => ({
    default: m.SpeakingMilestoneModal,
  }))
);
const SpeakingPodiumPanel = lazy(() =>
  import('../components/speaking/SpeakingPodiumPanel').then((m) => ({
    default: m.SpeakingPodiumPanel,
  }))
);
const SpeakingRoomSection = lazy(() =>
  import('../components/speaking/SpeakingRoomSection').then((m) => ({
    default: m.SpeakingRoomSection,
  }))
);
const SpeakingActiveTurnStage = lazy(() =>
  import('../components/speaking/SpeakingActiveTurnStage').then((m) => ({
    default: m.SpeakingActiveTurnStage,
  }))
);

const SpeakingPanelFallback: React.FC = () => (
  <div className="card stack-sm" style={{ minHeight: 160, padding: 24 }} role="status" aria-live="polite">
    <span className="small muted">...</span>
  </div>
);

type ArenaMode = 'DUEL' | 'ROOM';
type DuelPhase = 'SETUP' | 'TURN' | 'REVIEW' | 'PODIUM';

const PLAYER_COLORS = ['#563AE4', '#FF5A5F', '#0E9F6E', '#F59E0B'];

const EMPTY_SPEECH_SNAPSHOT: LiveSpeechSnapshot = {
  finalText: '',
  interimText: '',
  combinedText: '',
  lastConfidence: null,
  confidenceSamples: [],
  averageConfidence: null,
  utteranceCount: 0,
  speechApiSupported: isSpeechRecognitionAvailable(),
};

const GOAL_TIER_LABELS: Record<number, string> = {
  3: '3 · Bronze',
  5: '5 · Silver',
  8: '8 · Gold',
};

const GOAL_TIER_LABELS_AR: Record<number, string> = {
  3: '3 · برونزي',
  5: '5 · فضي',
  8: '8 · ذهبي',
};

export const SpeakingView: React.FC = () => {
  const {
    profile,
    currentUid,
    isOfflineMode,
    awardActivity,
    sfx,
    toast,
    triggerConfetti,
    navigate,
    signInWithGoogle,
    activeRoomBookmark,
    cloudSpeakingRooms,
    speakingRoom,
    speakingRoomMode,
    createSpeakingRoom,
    connectLocalSpeakingToCloud,
    joinSpeakingRoomByPin,
    updateSpeakingRoomChallenge,
    submitSpeakingRoomTurn,
    leaveSpeakingRoom,
    toggleSpeakingRoomLock,
    kickSpeakingRoomPlayer,
    syncSpeakingRoomNow,
    registerActiveSpeakingExit,
    isArabic,
    uiStrings,
  } = useApp();
  const { playEvent } = useSoundEffects();

  const [arenaMode, setArenaMode] = useState<ArenaMode>(() =>
    speakingRoom || activeRoomBookmark?.kind === 'SPEAKING' ? 'ROOM' : 'DUEL'
  );

  // Shared random topic/scenario filters
  const [cefrFilter, setCefrFilter] = useState<string>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [showArabicCue, setShowArabicCue] = useState<boolean>(true);
  const [usedChallengeIds, setUsedChallengeIds] = useState<string[]>([]);
  const [currentChallenge, setCurrentChallenge] = useState<SpeakingChallenge>(() =>
    remixSpeakingChallenge(pickRandomSpeakingChallenge({ cefrFilter: 'ALL', categoryFilter: 'ALL' }))
  );

  // Target words selected for live pronunciation validation
  const [selectedTargetWords, setSelectedTargetWords] = useState<string[]>(
    () => currentChallenge.targetWords
  );

  // Pass-and-Play Duel state
  const [duelPhase, setDuelPhase] = useState<DuelPhase>('SETUP');
  const [players, setPlayers] = useState<SpeakingCompetitor[]>(() => [
    { id: 'spk_p1', name: profile.displayName || 'Player 1', accentColor: PLAYER_COLORS[0] },
    { id: 'spk_p2', name: 'Challenger 2', accentColor: PLAYER_COLORS[1] },
  ]);
  const [totalRounds, setTotalRounds] = useState<number>(2);
  const [turnSec, setTurnSec] = useState<number>(45);
  const [freshTopicEachTurn, setFreshTopicEachTurn] = useState<boolean>(true);
  const [roundNumber, setRoundNumber] = useState<number>(1);
  const [playerTurnIdx, setPlayerTurnIdx] = useState<number>(0);
  const [turns, setTurns] = useState<SpeakingTurnRecord[]>([]);
  const [lastTurnEval, setLastTurnEval] = useState<SpeakingTurnEvaluation | null>(null);
  const [lastTurnTranscript, setLastTurnTranscript] = useState<string>('');
  const [awardedDuelXp, setAwardedDuelXp] = useState<boolean>(false);

  // Live Microphone / Voice-to-Text Analysis / Timer state
  const speechCtrlRef = useRef<SpeechInputController | null>(null);
  const [transcript, setTranscript] = useState<string>('');
  const [listening, setListening] = useState<boolean>(false);
  const [micBands, setMicBands] = useState<number[]>(() => new Array(10).fill(0.08));
  const [timeLeftSec, setTimeLeftSec] = useState<number>(45);
  const [extraTurnSec, setExtraTurnSec] = useState<number>(0);
  const [timerRunning, setTimerRunning] = useState<boolean>(false);
  const [roomTimeLeftSec, setRoomTimeLeftSec] = useState<number>(45);
  const [roomTimerRunning, setRoomTimerRunning] = useState<boolean>(false);
  const [speechSnapshot, setSpeechSnapshot] = useState<LiveSpeechSnapshot>(EMPTY_SPEECH_SNAPSHOT);

  // Configurable Pronunciation Lab milestone celebration state
  const [milestoneGoal, setMilestoneGoal] = useState<number>(SPEAKING_MILESTONE_TARGET);
  const [duelTurnNonce, setDuelTurnNonce] = useState<number>(0);
  const [milestoneModal, setMilestoneModal] = useState<{
    mode: ArenaMode;
    summary: SpeakingMilestoneSummary;
  } | null>(null);
  const celebratedMilestoneKeysRef = useRef<Set<string>>(new Set());
  const prevDuelMatchedRef = useRef<number>(0);
  const prevRoomMatchedRef = useRef<number>(0);

  // Persistent Speaking & Roleplay coaching state (localStorage, frontend-only)
  const [coachState, setCoachState] = useState<SpeakingCoachState>(() =>
    loadSpeakingCoachState()
  );
  const coachStateRef = useRef<SpeakingCoachState>(coachState);
  useEffect(() => {
    coachStateRef.current = coachState;
    saveSpeakingCoachState(coachState);
  }, [coachState]);

  const dailyChallenge = useMemo(
    () => getDailySpeakingChallenge(SPEAKING_COMPETITION_CHALLENGES),
    []
  );

  const resetSpeechSnapshot = useCallback(() => {
    setSpeechSnapshot({
      ...EMPTY_SPEECH_SNAPSHOT,
      speechApiSupported: isSpeechRecognitionAvailable(),
    });
  }, []);

  const stopMicIfActive = useCallback(() => {
    if (listening) {
      speechCtrlRef.current?.stop();
      setListening(false);
      setMicBands(new Array(10).fill(0.08));
    }
  }, [listening]);

  const roomCtrl = useSpeakingRoomController({
    arenaMode,
    isArabic,
    currentUid,
    displayName: profile.displayName || 'Speaker',
    isOfflineMode,
    speakingRoom,
    speakingRoomMode,
    currentChallenge,
    cefrFilter,
    categoryFilter,
    totalRounds,
    turnSec,
    usedChallengeIds,
    milestoneGoal,
    speechSnapshot,
    resetSpeechSnapshot,
    stopMicIfActive,
    celebratedMilestoneKeysRef,
    onOpenMilestoneModal: (summary) => setMilestoneModal({ mode: 'ROOM', summary }),
    createSpeakingRoom,
    connectLocalSpeakingToCloud,
    joinSpeakingRoomByPin,
    updateSpeakingRoomChallenge,
    submitSpeakingRoomTurn,
    awardActivity,
    toast,
    triggerConfetti,
    playEvent,
    playUnlock: sfx.playUnlock,
    playClick: sfx.playClick,
  });

  useEffect(() => {
    setSelectedTargetWords(currentChallenge.targetWords);
  }, [currentChallenge]);

  // Switch automatically into Room tab when a Speaking Room becomes active (join / restore / Home quick-join)
  useEffect(() => {
    if (speakingRoom?.roomCode) {
      setArenaMode('ROOM');
    }
  }, [speakingRoom?.roomCode]);

  useEffect(() => {
    registerActiveSpeakingExit(() => {
      speechCtrlRef.current?.stop();
      setListening(false);
      ttsSpeaker.stop();
    });
    return () => {
      registerActiveSpeakingExit(null);
      speechCtrlRef.current?.stop();
      ttsSpeaker.stop();
    };
  }, [registerActiveSpeakingExit]);

  useEffect(() => {
    if (!timerRunning || timeLeftSec <= 0) return;
    const id = window.setInterval(() => {
      setTimeLeftSec((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          playEvent('answer-reveal');
          return 0;
        }
        if (prev <= 6) {
          sfx.playTick(true);
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning, timeLeftSec, playEvent, sfx]);

  // Local host pacing timer for Live PIN Speaking Rooms (no Firestore writes needed)
  useEffect(() => {
    if (!speakingRoom?.roomCode) {
      setRoomTimerRunning(false);
      return;
    }
    setRoomTimeLeftSec(speakingRoom.turnDurationSec || turnSec);
    setRoomTimerRunning(false);
  }, [speakingRoom?.roomCode, speakingRoom?.roundNumber, speakingRoom?.turnDurationSec, turnSec]);

  useEffect(() => {
    if (
      arenaMode !== 'ROOM' ||
      !speakingRoom ||
      speakingRoom.hostUid !== currentUid ||
      !roomTimerRunning ||
      roomTimeLeftSec <= 0
    ) {
      return;
    }
    const id = window.setInterval(() => {
      setRoomTimeLeftSec((prev) => {
        if (prev <= 1) {
          setRoomTimerRunning(false);
          playEvent('answer-reveal');
          return 0;
        }
        if (prev <= 6) {
          sfx.playTick(true);
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [arenaMode, speakingRoom, currentUid, roomTimerRunning, roomTimeLeftSec, playEvent, sfx]);

  const rollChallenge = (customCefr = cefrFilter, customCat = categoryFilter): SpeakingChallenge => {
    const base = pickRandomSpeakingChallenge({
      cefrFilter: customCefr,
      categoryFilter: customCat,
      excludeIds: [...usedChallengeIds, currentChallenge.id],
    });
    const picked = remixSpeakingChallenge(base);
    setCurrentChallenge(picked);
    setSelectedTargetWords(picked.targetWords);
    setUsedChallengeIds((prev) => [...prev.slice(-14), picked.id]);
    resetSpeechSnapshot();
    setExtraTurnSec(0);
    prevDuelMatchedRef.current = 0;
    setDuelTurnNonce((n) => n + 1);
    setMilestoneModal(null);
    sfx.playClick();
    return picked;
  };

  const toggleMic = async (
    targetSetter: React.Dispatch<React.SetStateAction<string>>,
    currentVal: string
  ) => {
    if (!speechCtrlRef.current) {
      speechCtrlRef.current = new SpeechInputController();
    }
    if (listening) {
      speechCtrlRef.current.stop();
      setListening(false);
      setMicBands(new Array(10).fill(0.08));
      return;
    }
    setListening(true);
    if (arenaMode === 'DUEL' && duelPhase === 'TURN' && !timerRunning) {
      setTimerRunning(true);
    }
    await speechCtrlRef.current.start({
      lang: 'en-US',
      existingText: currentVal,
      onTranscript: targetSetter,
      onAnalysis: setSpeechSnapshot,
      onFrequencyBands: setMicBands,
      onError: (msg) => toast(msg, 'error'),
      onEnd: () => {
        setListening(false);
        setMicBands(new Array(10).fill(0.08));
      },
    });
  };

  const toggleTargetWord = (
    word: string,
    setter: React.Dispatch<React.SetStateAction<string[]>>
  ) => {
    setter((prev) => {
      if (prev.includes(word)) {
        if (prev.length <= 1) {
          toast(
            isArabic
              ? 'أبقِ كلمة مستهدفة واحدة على الأقل للتحقق من النطق.'
              : 'Keep at least 1 target word selected for pronunciation validation.',
            'info'
          );
          return prev;
        }
        return prev.filter((w) => w !== word);
      }
      return [...prev, word];
    });
    sfx.playClick();
  };

  const handleAddPlayer = () => {
    if (players.length >= 4) return;
    const idx = players.length;
    setPlayers((prev) => [
      ...prev,
      {
        id: `spk_p${Date.now()}_${idx}`,
        name: isArabic ? `متنافس ${idx + 1}` : `Challenger ${idx + 1}`,
        accentColor: PLAYER_COLORS[idx % PLAYER_COLORS.length],
      },
    ]);
    sfx.playClick();
  };

  const handleRemovePlayer = (id: string) => {
    if (players.length <= 2) return;
    setPlayers((prev) => prev.filter((p) => p.id !== id));
    sfx.playClick();
  };

  const handleStartDuel = () => {
    const sanitized = players.map((p, i) => ({
      ...p,
      name: p.name.trim() || (isArabic ? `لاعب ${i + 1}` : `Player ${i + 1}`),
    }));
    setPlayers(sanitized);
    setTurns([]);
    setRoundNumber(1);
    setPlayerTurnIdx(0);
    setTranscript('');
    setLastTurnEval(null);
    setLastTurnTranscript('');
    setAwardedDuelXp(false);
    setTimeLeftSec(turnSec);
    setExtraTurnSec(0);
    setTimerRunning(false);
    resetSpeechSnapshot();
    prevDuelMatchedRef.current = 0;
    setDuelTurnNonce((n) => n + 1);
    celebratedMilestoneKeysRef.current.clear();
    setMilestoneModal(null);
    rollChallenge();
    setDuelPhase('TURN');
    playEvent('buzzer-press');
  };

  const handleQuickReplay = () => {
    stopMicIfActive();
    setArenaMode('DUEL');
    handleStartDuel();
  };

  const handleStartDailyChallenge = (challenge: SpeakingChallenge) => {
    stopMicIfActive();
    const picked = remixSpeakingChallenge(challenge);
    setArenaMode('DUEL');
    setTurns([]);
    setRoundNumber(1);
    setPlayerTurnIdx(0);
    setTranscript('');
    setLastTurnEval(null);
    setLastTurnTranscript('');
    setAwardedDuelXp(false);
    setTimeLeftSec(turnSec);
    setExtraTurnSec(0);
    setTimerRunning(false);
    resetSpeechSnapshot();
    prevDuelMatchedRef.current = 0;
    setCurrentChallenge(picked);
    setSelectedTargetWords(picked.targetWords);
    setDuelTurnNonce((n) => n + 1);
    celebratedMilestoneKeysRef.current.clear();
    setMilestoneModal(null);
    setDuelPhase('TURN');
    playEvent('buzzer-press');
  };

  const handleClaimSpeakingMission = async (missionId: string) => {
    const result = claimSpeakingMission(coachStateRef.current, missionId);
    if (!result.claimed) return;
    coachStateRef.current = result.nextState;
    setCoachState(result.nextState);
    triggerConfetti('MILESTONE');
    sfx.playUnlock();
    await awardActivity({
      activityType: ActivityType.SPEAKING,
      title: isArabic ? 'مهمة المحادثة اليومية' : 'Daily Speaking Mission',
      cefrLevel: currentChallenge.cefrLevel,
      score: 100,
      xpDelta: result.rewardXp,
      accuracyPct: 100,
      wordsPracticed: 0,
    });
    toast(
      isArabic
        ? `تم استلام مكافأة المهمة! +${result.rewardXp} XP`
        : `Mission reward claimed! +${result.rewardXp} XP`,
      'info'
    );
  };

  const activePlayer = players[playerTurnIdx] || players[0];

  const duelLiveAnalysis = useMemo(() => {
    const elapsed = Math.max(10, turnSec + extraTurnSec - timeLeftSec);
    return analyzeLiveVoicePronunciation({
      challenge: currentChallenge,
      transcript,
      durationSec: elapsed,
      selectedTargetWords,
      confidenceSamples: speechSnapshot.confidenceSamples,
      interimText: speechSnapshot.interimText,
    });
  }, [
    currentChallenge,
    transcript,
    turnSec,
    extraTurnSec,
    timeLeftSec,
    selectedTargetWords,
    speechSnapshot.confidenceSamples,
    speechSnapshot.interimText,
  ]);

  const validationByWord = useMemo(() => {
    const map = new Map<string, TargetWordValidation>();
    duelLiveAnalysis.wordValidations.forEach((v) => map.set(v.word, v));
    return map;
  }, [duelLiveAnalysis.wordValidations]);

  // Rewarding pop sound when a new target word flips to MATCHED live
  useEffect(() => {
    if (arenaMode !== 'DUEL' || duelPhase !== 'TURN') {
      prevDuelMatchedRef.current = duelLiveAnalysis.matchedCount;
      return;
    }
    if (duelLiveAnalysis.matchedCount > prevDuelMatchedRef.current) {
      sfx.playPop();
    }
    prevDuelMatchedRef.current = duelLiveAnalysis.matchedCount;
  }, [arenaMode, duelPhase, duelLiveAnalysis.matchedCount, sfx]);

  useEffect(() => {
    if (arenaMode !== 'ROOM' || !speakingRoom) {
      prevRoomMatchedRef.current = roomCtrl.roomLiveAnalysis.matchedCount;
      return;
    }
    if (roomCtrl.roomLiveAnalysis.matchedCount > prevRoomMatchedRef.current) {
      sfx.playPop();
    }
    prevRoomMatchedRef.current = roomCtrl.roomLiveAnalysis.matchedCount;
  }, [arenaMode, speakingRoom, roomCtrl.roomLiveAnalysis.matchedCount, sfx]);

  const handleSubmitTurn = () => {
    stopMicIfActive();
    setTimerRunning(false);
    const elapsed = Math.max(10, turnSec + extraTurnSec - timeLeftSec);
    const evaluation = evaluateSpeakingTurn({
      challenge: currentChallenge,
      transcript,
      durationSec: elapsed,
      selectedTargetWords,
      confidenceSamples: speechSnapshot.confidenceSamples,
    });
    if (evaluation.wordCount === 0) {
      toast(
        isArabic
          ? 'تحدّث عبر الميكروفون أو اكتب إجابتك أولاً!'
          : 'Speak into the mic or type your spoken response first!',
        'error'
      );
      return;
    }

    const record: SpeakingTurnRecord = {
      id: `spk_turn_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      roundNumber,
      playerId: activePlayer.id,
      playerName: activePlayer.name,
      challengeId: currentChallenge.id,
      challengeTitle: currentChallenge.title,
      transcript: transcript.trim(),
      durationSec: elapsed,
      evaluation,
      createdAtMs: Date.now(),
    };

    setTurns((prev) => [...prev, record]);
    const nextCoach = recordSpeakingTurnComplete(coachStateRef.current, {
      score: evaluation.totalScore,
    });
    coachStateRef.current = nextCoach;
    setCoachState(nextCoach);
    setLastTurnEval(evaluation);
    setLastTurnTranscript(transcript.trim());
    setDuelPhase('REVIEW');
    const celebratePreset = shouldCelebrateSpeakingTurn({
      totalScore: evaluation.totalScore,
      pronunciationScore: evaluation.pronunciationScore,
      matchedCount: evaluation.matchedTargetWords.length,
      milestoneGoal,
    });
    if (celebratePreset) {
      triggerConfetti(celebratePreset);
    }
    playEvent(evaluation.totalScore >= 70 ? 'game-win' : 'answer-reveal');
  };

  const handleExtendTimer = () => {
    const nextSec = extendTurnSeconds(timeLeftSec, HOST_EXTEND_TURN_STEP_SEC);
    const added = Math.max(0, nextSec - timeLeftSec);
    if (added <= 0) {
      toast(
        isArabic ? 'تم الوصول إلى الحد الأقصى للمؤقت.' : 'Maximum turn timer reached.',
        'info'
      );
      return;
    }
    setTimeLeftSec(nextSec);
    setExtraTurnSec((prev) => prev + added);
    if (timeLeftSec === 0) {
      setTimerRunning(true);
    }
    sfx.playClick();
    toast(
      isArabic
        ? `تم تمديد الدور +${added} ثانية`
        : `Extended turn by +${added}s`,
      'info'
    );
  };

  const handleSkipTurn = () => {
    const skippedName = activePlayer.name;
    stopMicIfActive();
    setTimerRunning(false);
    setTranscript('');
    setLastTurnEval(null);
    setLastTurnTranscript('');
    setExtraTurnSec(0);
    resetSpeechSnapshot();
    prevDuelMatchedRef.current = 0;
    sfx.playClick();
    toast(
      isArabic
        ? `تم تخطي دور ${skippedName}`
        : `Skipped ${skippedName}'s turn`,
      'info'
    );
    void handleAdvanceTurn();
  };

  const handleExtendRoomTimer = () => {
    const nextSec = extendTurnSeconds(roomTimeLeftSec, HOST_EXTEND_TURN_STEP_SEC);
    const added = Math.max(0, nextSec - roomTimeLeftSec);
    if (added <= 0) return;
    setRoomTimeLeftSec(nextSec);
    if (roomTimeLeftSec === 0) {
      setRoomTimerRunning(true);
    }
    sfx.playClick();
    toast(
      isArabic ? `تم تمديد مؤقت الغرفة +${added} ثانية` : `Extended room timer by +${added}s`,
      'info'
    );
  };

  const handleAdvanceTurn = async () => {
    const nextPlayerIdx = playerTurnIdx + 1;
    if (nextPlayerIdx < players.length) {
      setPlayerTurnIdx(nextPlayerIdx);
      setTranscript('');
      setLastTurnEval(null);
      setLastTurnTranscript('');
      setTimeLeftSec(turnSec);
      setExtraTurnSec(0);
      setTimerRunning(false);
      resetSpeechSnapshot();
      prevDuelMatchedRef.current = 0;
      if (freshTopicEachTurn) {
        rollChallenge();
      }
      setDuelPhase('TURN');
      return;
    }

    if (roundNumber < totalRounds) {
      setRoundNumber((r) => r + 1);
      setPlayerTurnIdx(0);
      setTranscript('');
      setLastTurnEval(null);
      setLastTurnTranscript('');
      setTimeLeftSec(turnSec);
      setExtraTurnSec(0);
      setTimerRunning(false);
      resetSpeechSnapshot();
      prevDuelMatchedRef.current = 0;
      rollChallenge();
      setDuelPhase('TURN');
      return;
    }

    // Match finished -> Podium
    setDuelPhase('PODIUM');
    playEvent('game-win');
    triggerConfetti('MILESTONE');

    if (!awardedDuelXp) {
      setAwardedDuelXp(true);
      const finalStandings = computeSpeakingStandings(players, turns);
      const winner = finalStandings[0];
      const nextCoach = recordSpeakingDuelComplete(coachStateRef.current, {
        bestScore: winner?.bestTurnScore || 0,
      });
      coachStateRef.current = nextCoach;
      setCoachState(nextCoach);
      const topTurn = Math.max(40, winner?.bestTurnScore || 75);
      const peakMatched = turns.reduce(
        (mx, t) => Math.max(mx, t.evaluation.matchedTargetWords.length),
        0
      );
      const duelXp = computeSpeakingDuelXp(winner?.totalScore || 0, Math.max(1, totalRounds));
      await awardActivity({
        activityType: ActivityType.SPEAKING,
        title: `Speaking Clash · ${winner?.playerName || 'Winner'} (${totalRounds}R)`,
        cefrLevel: currentChallenge.cefrLevel,
        score: winner?.totalScore || 0,
        xpDelta: duelXp,
        accuracyPct: topTurn,
        wordsPracticed: turns.reduce((s, t) => s + t.evaluation.wordCount, 0),
        highCombo: peakMatched,
        roleplayCompleted: true,
        publishLeaderboard: true,
        gameMode: 'SPEAKING_CLASH',
      });
      toast(
        isArabic
          ? `تم حفظ منافسة المحادثة في لوحة الصدارة! +${duelXp} XP`
          : `Speaking Competition saved to Leaderboard! +${duelXp} XP`,
        'info'
      );
    }
  };

  const standings = useMemo(() => computeSpeakingStandings(players, turns), [players, turns]);

  const duelMilestoneKey = `DUEL:${duelTurnNonce}:${roundNumber}:${playerTurnIdx}:${currentChallenge.id}:${milestoneGoal}`;

  useEffect(() => {
    if (arenaMode !== 'DUEL' || duelPhase !== 'TURN') return;
    if (
      shouldTriggerSpeakingMilestone({
        matchedCount: duelLiveAnalysis.matchedCount,
        alreadyCelebrated: celebratedMilestoneKeysRef.current.has(duelMilestoneKey),
        targetThreshold: milestoneGoal,
      })
    ) {
      celebratedMilestoneKeysRef.current.add(duelMilestoneKey);
      setMilestoneModal({
        mode: 'DUEL',
        summary: buildSpeakingMilestoneSummary(duelLiveAnalysis, activePlayer.name, milestoneGoal),
      });
      triggerConfetti('MILESTONE');
      playEvent('game-win');
      sfx.playUnlock();
    }
  }, [
    activePlayer.name,
    arenaMode,
    duelLiveAnalysis,
    duelMilestoneKey,
    duelPhase,
    milestoneGoal,
    playEvent,
    sfx,
    triggerConfetti,
  ]);

  return (
    <div className="stack-lg" dir={isArabic ? 'rtl' : 'ltr'} data-testid="speaking-view">
      {/* Page Header */}
      <div className="row-between row-wrap">
        <div className="stack-xs" style={{ gap: 2 }}>
          <h1 className={`display-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
            {uiStrings.views.speakingTitle}
          </h1>
          <span className={`small muted ${isArabic ? 'arabic-text' : ''}`}>
            {uiStrings.views.speakingSubtitle}
          </span>
        </div>
        <div className="row-wrap">
          <button
            type="button"
            className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
            onClick={() => navigate('roleplay')}
          >
            {uiStrings.views.roleplayTitle}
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

      {/* Arena Mode Switcher */}
      <div className="row-between row-wrap">
        <div className="seg-switch" role="tablist" aria-label={isArabic ? 'نظام المنافسة' : 'Competition format'}>
          <button
            type="button"
            role="tab"
            aria-selected={arenaMode === 'DUEL'}
            className={`seg-btn ${arenaMode === 'DUEL' ? 'active' : ''} ${isArabic ? 'arabic-text' : ''}`}
            onClick={() => {
              stopMicIfActive();
              setArenaMode('DUEL');
            }}
          >
            {isArabic ? 'منافسة (2–4)' : 'Duel (2–4 Players)'}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={arenaMode === 'ROOM'}
            className={`seg-btn ${arenaMode === 'ROOM' ? 'active' : ''} ${isArabic ? 'arabic-text' : ''}`}
            onClick={() => {
              stopMicIfActive();
              setArenaMode('ROOM');
            }}
          >
            {isArabic ? 'غرفة PIN مباشرة' : 'Live PIN Room'}
          </button>
        </div>

        <div className="row-wrap" style={{ gap: 6 }}>
          {(profile.pronunciationStreak || 0) > 0 ? (
            <span className={`badge-pill card-soft-amber ${isArabic ? 'arabic-text' : 'mono'}`}>
              {isArabic ? (
                <>
                  🔥 <bdi dir="ltr" className="mono">{profile.pronunciationStreak}</bdi> نطق متتالي
                </>
              ) : (
                `🔥 ${profile.pronunciationStreak} Streak`
              )}
            </span>
          ) : null}
          <button
            type="button"
            aria-pressed={showArabicCue}
            className={`chip ${showArabicCue ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
            onClick={() => setShowArabicCue((v) => !v)}
          >
            {showArabicCue
              ? isArabic
                ? 'التلميح العربي: مفعّل'
                : 'Arabic Cue: ON'
              : isArabic
              ? 'التلميح العربي: متوقف'
              : 'Arabic Cue: OFF'}
          </button>
        </div>
      </div>

      {/* Shared Speaking & Roleplay Coaching HUD */}
      <SpeakingCoachHud
        state={coachState}
        dailyChallenge={arenaMode === 'DUEL' && duelPhase === 'SETUP' ? dailyChallenge : null}
        isArabic={isArabic}
        onClaimMission={(id) => void handleClaimSpeakingMission(id)}
        onStartDailyChallenge={handleStartDailyChallenge}
      />

      {/* ========================= PASS-AND-PLAY DUEL ========================= */}
      {arenaMode === 'DUEL' ? (
        <div key={`duel-${duelPhase}`} className="stack-md stage-enter">
          {duelPhase === 'SETUP' ? (
            <SpeakingDuelSetupPanel
              isArabic={isArabic}
              players={players}
              cefrFilter={cefrFilter}
              categoryFilter={categoryFilter}
              totalRounds={totalRounds}
              turnSec={turnSec}
              freshTopicEachTurn={freshTopicEachTurn}
              currentChallenge={currentChallenge}
              showArabicCue={showArabicCue}
              selectedTargetWords={selectedTargetWords}
              onAddPlayer={handleAddPlayer}
              onUpdatePlayerName={(id, name) =>
                setPlayers((prev) =>
                  prev.map((item) => (item.id === id ? { ...item, name } : item))
                )
              }
              onRemovePlayer={handleRemovePlayer}
              onSetCefrFilter={setCefrFilter}
              onSetCategoryFilter={setCategoryFilter}
              onSetTotalRounds={setTotalRounds}
              onSetTurnSec={setTurnSec}
              onSetFreshTopicEachTurn={setFreshTopicEachTurn}
              onRollChallenge={rollChallenge}
              onToggleTargetWord={(w) => toggleTargetWord(w, setSelectedTargetWords)}
              onStartDuel={handleStartDuel}
            />
          ) : null}

          {duelPhase === 'TURN' ? (
            <Suspense fallback={<SpeakingPanelFallback />}>
              <SpeakingActiveTurnStage
              isArabic={isArabic}
              roundNumber={roundNumber}
              totalRounds={totalRounds}
              playerTurnIdx={playerTurnIdx}
              playersCount={players.length}
              activePlayer={activePlayer}
              timeLeftSec={timeLeftSec}
              timerRunning={timerRunning}
              currentChallenge={currentChallenge}
              showArabicCue={showArabicCue}
              selectedTargetWords={selectedTargetWords}
              validationByWord={validationByWord}
              duelLiveAnalysis={duelLiveAnalysis}
              speechEngineSupported={roomCtrl.speechEngineSupported}
              speechSnapshot={speechSnapshot}
              listening={listening}
              micBands={micBands}
              milestoneGoal={milestoneGoal}
              transcript={transcript}
              goalTierLabels={GOAL_TIER_LABELS}
              goalTierLabelsAr={GOAL_TIER_LABELS_AR}
              onToggleTimer={() => setTimerRunning((r) => !r)}
              onExtendTimer={handleExtendTimer}
              onSkipTurn={handleSkipTurn}
              pronunciationStreak={profile.pronunciationStreak || 0}
              dailyStreakDays={coachState.streakDays}
              onRerollScenario={() => {
                rollChallenge();
                setTranscript('');
              }}
              onSelectAllWords={() => setSelectedTargetWords(currentChallenge.targetWords)}
              onToggleTargetWord={(w) => toggleTargetWord(w, setSelectedTargetWords)}
              onSetMilestoneGoal={(goalOpt) => {
                sfx.playClick();
                setMilestoneGoal(goalOpt);
              }}
              onOpenCelebration={() => {
                triggerConfetti('MILESTONE');
                setMilestoneModal({
                  mode: 'DUEL',
                  summary: buildSpeakingMilestoneSummary(
                    duelLiveAnalysis,
                    activePlayer.name,
                    milestoneGoal
                  ),
                });
              }}
              onTranscriptChange={setTranscript}
              onToggleMic={() => void toggleMic(setTranscript, transcript)}
              onSubmitTurn={handleSubmitTurn}
            />
            </Suspense>
          ) : null}

          <Suspense fallback={null}>
            <SpeakingPodiumPanel
            duelPhase={duelPhase}
            roundNumber={roundNumber}
            totalRounds={totalRounds}
            playerTurnIdx={playerTurnIdx}
            players={players}
            activePlayer={activePlayer}
            lastTurnEval={lastTurnEval}
            standings={standings}
            turns={turns}
            isArabic={isArabic}
            duelXpEarned={computeSpeakingDuelXp(
              standings[0]?.totalScore || 0,
              Math.max(1, totalRounds)
            )}
            lastTurnTranscript={lastTurnTranscript}
            pronunciationStreak={profile.pronunciationStreak || 0}
            dailyStreakDays={coachState.streakDays}
            onSpeak={(txt) => void ttsSpeaker.speak(txt)}
            onCopySuccess={(msg) => toast(msg, 'info')}
            onAdvanceTurn={() => handleAdvanceTurn()}
            onQuickReplay={handleQuickReplay}
            onNewCompetition={() => {
              setDuelPhase('SETUP');
              rollChallenge();
            }}
            onBackHome={() => navigate('home')}
          />
          </Suspense>
        </div>
      ) : null}

      {/* ========================= LIVE PIN SPEAKING ROOM ========================= */}
      {arenaMode === 'ROOM' ? (
        <div key="speaking-room-mode" className="stage-enter">
          <Suspense fallback={<SpeakingPanelFallback />}>
            <SpeakingRoomSection
            isArabic={isArabic}
            speakingRoom={speakingRoom}
            speakingRoomMode={speakingRoomMode}
            currentUid={currentUid}
            roomModeChoice={roomCtrl.roomModeChoice}
            cefrFilter={cefrFilter}
            categoryFilter={categoryFilter}
            creatingRoom={roomCtrl.creatingRoom}
            joiningRoom={roomCtrl.joiningRoom}
            bridgingCloud={roomCtrl.bridgingCloud}
            signingInCloud={roomCtrl.signingInCloud}
            pinInput={roomCtrl.pinInput}
            cloudSpeakingRooms={cloudSpeakingRooms}
            roomChallenge={roomCtrl.roomChallenge}
            showArabicCue={showArabicCue}
            roomSelectedWords={roomCtrl.roomSelectedWords}
            roomValidationByWord={roomCtrl.roomValidationByWord}
            milestoneGoal={milestoneGoal}
            listening={listening}
            micBands={micBands}
            roomTranscript={roomCtrl.roomTranscript}
            roomLiveAnalysis={roomCtrl.roomLiveAnalysis}
            roomLastEval={roomCtrl.roomLastEval}
            roomPlayersSorted={roomCtrl.roomPlayersSorted}
            cloudPromptAction={roomCtrl.cloudPromptAction}
            roomTimeLeftSec={roomTimeLeftSec}
            roomTimerRunning={roomTimerRunning}
            pronunciationStreak={profile.pronunciationStreak || 0}
            dailyStreakDays={coachState.streakDays}
            onToggleRoomTimer={() => setRoomTimerRunning((r) => !r)}
            onExtendRoomTimer={handleExtendRoomTimer}
            onSetRoomModeChoice={roomCtrl.setRoomModeChoice}
            onSetCefrFilter={setCefrFilter}
            onSetCategoryFilter={setCategoryFilter}
            onSetPinInput={roomCtrl.setPinInput}
            onSetMilestoneGoal={setMilestoneGoal}
            onSetRoomTranscript={roomCtrl.setRoomTranscript}
            onSetSigningInCloud={roomCtrl.setSigningInCloud}
            onSetCloudPromptAction={roomCtrl.setCloudPromptAction}
            onCreateSpeakingRoom={roomCtrl.handleCreateSpeakingRoom}
            onCreateRoomInMode={roomCtrl.createRoomInMode}
            onJoinSpeakingRoom={roomCtrl.handleJoinSpeakingRoom}
            onJoinRoomByCode={roomCtrl.joinRoomByCode}
            onConnectCloud={roomCtrl.handleConnectSpeakingRoomToCloud}
            onNextRoundTopic={roomCtrl.handleNextRoundTopic}
            onLeaveRoom={async () => {
              stopMicIfActive();
              await leaveSpeakingRoom();
            }}
            onSyncNow={() => void syncSpeakingRoomNow(false)}
            onToggleLock={() => void toggleSpeakingRoomLock()}
            onKickPlayer={(uid, nickname) => void kickSpeakingRoomPlayer(uid, nickname)}
            onToggleTargetWord={roomCtrl.toggleRoomTargetWord}
            onToggleMic={() => void toggleMic(roomCtrl.setRoomTranscript, roomCtrl.roomTranscript)}
            onSubmitRoomTurn={roomCtrl.handleSubmitRoomTurn}
            onOpenMilestoneCelebration={() => {
              triggerConfetti('MILESTONE');
              setMilestoneModal({
                mode: 'ROOM',
                summary: buildSpeakingMilestoneSummary(
                  roomCtrl.roomLiveAnalysis,
                  profile.displayName || (isArabic ? 'متحدث' : 'Speaker'),
                  milestoneGoal
                ),
              });
            }}
            onSignInWithGoogle={signInWithGoogle}
            onPlayClick={() => sfx.playClick()}
            onToast={toast}
          />
          </Suspense>
        </div>
      ) : null}

      {milestoneModal ? (
        <Suspense fallback={null}>
          <SpeakingMilestoneModal
        open={Boolean(milestoneModal)}
        summary={milestoneModal?.summary || null}
        pronunciationStreak={profile.pronunciationStreak || 0}
        isArabic={isArabic}
        submitLabel={
          milestoneModal?.mode === 'ROOM'
            ? isArabic
              ? 'إرسال الدور (15–55 XP)'
              : 'Submit Turn (15–55 XP)'
            : isArabic
            ? 'إرسال الدور ←'
            : 'Submit Turn →'
        }
        onClose={() => setMilestoneModal(null)}
        onSubmitTurn={() => {
          const mode = milestoneModal?.mode;
          setMilestoneModal(null);
          if (mode === 'ROOM') {
            void roomCtrl.handleSubmitRoomTurn();
          } else {
            handleSubmitTurn();
          }
        }}
      />
        </Suspense>
      ) : null}
    </div>
  );
};
