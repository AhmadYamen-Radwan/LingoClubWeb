import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityType } from '../types';
import { useApp } from '../context/AppContext';
import { SpeakingMilestoneModal } from '../components/SpeakingMilestoneModal';
import { SpeakingPodiumPanel } from '../components/speaking/SpeakingPodiumPanel';
import { SpeakingDuelSetupPanel } from '../components/speaking/SpeakingDuelSetupPanel';
import { SpeakingRoomSection } from '../components/speaking/SpeakingRoomSection';
import { SpeakingCoachHud } from '../components/speaking/SpeakingCoachHud';
import { SpeakingActiveTurnStage } from '../components/speaking/SpeakingActiveTurnStage';
import {
  SpeakingCoachState,
  claimSpeakingMission,
  getDailySpeakingChallenge,
  loadSpeakingCoachState,
  recordSpeakingDuelComplete,
  recordSpeakingTurnComplete,
  saveSpeakingCoachState,
} from '../utils/speakingCoaching';
import { filterVisibleSpeakingTurns } from '../utils/sessionRecap';
import { computeSpeakingDuelXp, computeSpeakingTurnXp } from '../utils/activityRewards';
import {
  LiveSpeechSnapshot,
  SpeechInputController,
  isSpeechRecognitionAvailable,
  ttsSpeaker,
} from '../services/speechMedia';
import { formatRoomErrorMessage } from '../utils/roomAccess';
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

function createSeededRng(seedStr: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return () => {
    h += 0x6d2b79f5;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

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
  const [awardedDuelXp, setAwardedDuelXp] = useState<boolean>(false);

  // Live Microphone / Voice-to-Text Analysis / Timer state
  const speechCtrlRef = useRef<SpeechInputController | null>(null);
  const [transcript, setTranscript] = useState<string>('');
  const [listening, setListening] = useState<boolean>(false);
  const [micBands, setMicBands] = useState<number[]>(() => new Array(10).fill(0.08));
  const [timeLeftSec, setTimeLeftSec] = useState<number>(45);
  const [timerRunning, setTimerRunning] = useState<boolean>(false);
  const [speechSnapshot, setSpeechSnapshot] = useState<LiveSpeechSnapshot>(EMPTY_SPEECH_SNAPSHOT);

  // Live PIN Room UI state (room data itself is managed centrally in AppContext)
  const [roomModeChoice, setRoomModeChoice] = useState<'LOCAL' | 'CLOUD'>('LOCAL');
  const [creatingRoom, setCreatingRoom] = useState<boolean>(false);
  const [joiningRoom, setJoiningRoom] = useState<boolean>(false);
  const [pinInput, setPinInput] = useState<string>('');
  const [roomTranscript, setRoomTranscript] = useState<string>('');
  const [roomLastEval, setRoomLastEval] = useState<SpeakingTurnEvaluation | null>(null);
  const [roomSelectedWords, setRoomSelectedWords] = useState<string[]>([]);
  const [cloudPromptAction, setCloudPromptAction] = useState<'HOST' | 'JOIN' | 'BRIDGE' | null>(null);
  const [signingInCloud, setSigningInCloud] = useState<boolean>(false);
  const [bridgingCloud, setBridgingCloud] = useState<boolean>(false);

  // Configurable Pronunciation Lab milestone celebration state
  const [milestoneGoal, setMilestoneGoal] = useState<number>(SPEAKING_MILESTONE_TARGET);
  const [duelTurnNonce, setDuelTurnNonce] = useState<number>(0);
  const [milestoneModal, setMilestoneModal] = useState<{
    mode: ArenaMode;
    summary: SpeakingMilestoneSummary;
  } | null>(null);
  const celebratedMilestoneKeysRef = useRef<Set<string>>(new Set());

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
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning, timeLeftSec, playEvent]);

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
    setSpeechSnapshot({
      ...EMPTY_SPEECH_SNAPSHOT,
      speechApiSupported: isSpeechRecognitionAvailable(),
    });
    setDuelTurnNonce((n) => n + 1);
    setMilestoneModal(null);
    sfx.playClick();
    return picked;
  };

  const stopMicIfActive = () => {
    if (listening) {
      speechCtrlRef.current?.stop();
      setListening(false);
      setMicBands(new Array(10).fill(0.08));
    }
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
          toast('Keep at least 1 target word selected for pronunciation validation.', 'info');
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
        name: `Challenger ${idx + 1}`,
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
      name: p.name.trim() || `Player ${i + 1}`,
    }));
    setPlayers(sanitized);
    setTurns([]);
    setRoundNumber(1);
    setPlayerTurnIdx(0);
    setTranscript('');
    setLastTurnEval(null);
    setAwardedDuelXp(false);
    setTimeLeftSec(turnSec);
    setTimerRunning(false);
    setSpeechSnapshot({
      ...EMPTY_SPEECH_SNAPSHOT,
      speechApiSupported: isSpeechRecognitionAvailable(),
    });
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
    setAwardedDuelXp(false);
    setTimeLeftSec(turnSec);
    setTimerRunning(false);
    setSpeechSnapshot({
      ...EMPTY_SPEECH_SNAPSHOT,
      speechApiSupported: isSpeechRecognitionAvailable(),
    });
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
    const elapsed = Math.max(10, turnSec - timeLeftSec);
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

  const handleSubmitTurn = () => {
    stopMicIfActive();
    setTimerRunning(false);
    const elapsed = Math.max(10, turnSec - timeLeftSec);
    const evaluation = evaluateSpeakingTurn({
      challenge: currentChallenge,
      transcript,
      durationSec: elapsed,
      selectedTargetWords,
      confidenceSamples: speechSnapshot.confidenceSamples,
    });
    if (evaluation.wordCount === 0) {
      toast('Speak into the mic or type your spoken response first!', 'error');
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

  const handleAdvanceTurn = async () => {
    const nextPlayerIdx = playerTurnIdx + 1;
    if (nextPlayerIdx < players.length) {
      setPlayerTurnIdx(nextPlayerIdx);
      setTranscript('');
      setLastTurnEval(null);
      setTimeLeftSec(turnSec);
      setTimerRunning(false);
      setSpeechSnapshot({
        ...EMPTY_SPEECH_SNAPSHOT,
        speechApiSupported: isSpeechRecognitionAvailable(),
      });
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
      setTimeLeftSec(turnSec);
      setTimerRunning(false);
      setSpeechSnapshot({
        ...EMPTY_SPEECH_SNAPSHOT,
        speechApiSupported: isSpeechRecognitionAvailable(),
      });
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

  // Live PIN Room helpers
  const roomChallenge = useMemo(() => {
    if (!speakingRoom) return currentChallenge;
    const base =
      SPEAKING_COMPETITION_CHALLENGES.find((c) => c.id === speakingRoom.challengeId) ||
      currentChallenge;
    return remixSpeakingChallenge(
      base,
      createSeededRng(`${speakingRoom.roomCode}:${speakingRoom.roundNumber}:${base.id}`)
    );
  }, [speakingRoom, currentChallenge]);

  useEffect(() => {
    setRoomSelectedWords(roomChallenge.targetWords);
  }, [roomChallenge.id, roomChallenge.targetWords]);

  const roomLiveAnalysis = useMemo(() => {
    return analyzeLiveVoicePronunciation({
      challenge: roomChallenge,
      transcript: roomTranscript,
      durationSec: speakingRoom?.turnDurationSec || turnSec,
      selectedTargetWords: roomSelectedWords.length ? roomSelectedWords : roomChallenge.targetWords,
      confidenceSamples: speechSnapshot.confidenceSamples,
      interimText: speechSnapshot.interimText,
    });
  }, [
    roomChallenge,
    roomTranscript,
    speakingRoom?.turnDurationSec,
    turnSec,
    roomSelectedWords,
    speechSnapshot.confidenceSamples,
    speechSnapshot.interimText,
  ]);

  const roomValidationByWord = useMemo(() => {
    const map = new Map<string, TargetWordValidation>();
    roomLiveAnalysis.wordValidations.forEach((v) => map.set(v.word, v));
    return map;
  }, [roomLiveAnalysis.wordValidations]);

  const duelMilestoneKey = `DUEL:${duelTurnNonce}:${roundNumber}:${playerTurnIdx}:${currentChallenge.id}:${milestoneGoal}`;
  const roomMilestoneKey = speakingRoom
    ? `ROOM:${speakingRoom.roomCode}:${speakingRoom.roundNumber}:${roomChallenge.id}:${filterVisibleSpeakingTurns(speakingRoom.turns).length}:${milestoneGoal}`
    : '';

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

  useEffect(() => {
    if (arenaMode !== 'ROOM' || !speakingRoom || !roomMilestoneKey) return;
    if (
      shouldTriggerSpeakingMilestone({
        matchedCount: roomLiveAnalysis.matchedCount,
        alreadyCelebrated: celebratedMilestoneKeysRef.current.has(roomMilestoneKey),
        targetThreshold: milestoneGoal,
      })
    ) {
      celebratedMilestoneKeysRef.current.add(roomMilestoneKey);
      setMilestoneModal({
        mode: 'ROOM',
        summary: buildSpeakingMilestoneSummary(
          roomLiveAnalysis,
          profile.displayName || 'Speaker',
          milestoneGoal
        ),
      });
      triggerConfetti('MILESTONE');
      playEvent('game-win');
      sfx.playUnlock();
    }
  }, [
    arenaMode,
    milestoneGoal,
    playEvent,
    profile.displayName,
    roomLiveAnalysis,
    roomMilestoneKey,
    sfx,
    speakingRoom,
    triggerConfetti,
  ]);

  const createRoomInMode = async (targetMode: 'LOCAL' | 'CLOUD') => {
    setCreatingRoom(true);
    const firstChallenge = pickRandomSpeakingChallenge({
      cefrFilter,
      categoryFilter,
      excludeIds: usedChallengeIds,
    });
    try {
      await createSpeakingRoom({
        mode: targetMode,
        challengeId: firstChallenge.id,
        challengeTitle: firstChallenge.title,
        cefrFilter,
        categoryFilter,
        totalRounds,
        turnDurationSec: turnSec,
      });
      celebratedMilestoneKeysRef.current.clear();
      setRoomTranscript('');
      setRoomLastEval(null);
      setRoomSelectedWords(firstChallenge.targetWords);
      setSpeechSnapshot({
        ...EMPTY_SPEECH_SNAPSHOT,
        speechApiSupported: isSpeechRecognitionAvailable(),
      });
      setCloudPromptAction(null);
    } catch (err) {
      toast(formatRoomErrorMessage(err, 'Unable to create speaking room.'), 'error');
    } finally {
      setCreatingRoom(false);
    }
  };

  const handleCreateSpeakingRoom = async () => {
    if (roomModeChoice === 'CLOUD' && isOfflineMode) {
      setCloudPromptAction('HOST');
      return;
    }
    await createRoomInMode(roomModeChoice);
  };

  const joinRoomByCode = async (clean: string, preferredMode: 'AUTO' | 'CLOUD' = 'AUTO') => {
    setJoiningRoom(true);
    try {
      await joinSpeakingRoomByPin({
        roomCode: clean,
        nickname: profile.displayName || 'Speaker',
        avatarColor: 'CORAL',
        preferredMode,
      });
      celebratedMilestoneKeysRef.current.clear();
      setRoomTranscript('');
      setRoomLastEval(null);
      setSpeechSnapshot({
        ...EMPTY_SPEECH_SNAPSHOT,
        speechApiSupported: isSpeechRecognitionAvailable(),
      });
      setCloudPromptAction(null);
      playEvent('answer-reveal');
    } catch (err) {
      toast(formatRoomErrorMessage(err, 'Room not found.'), 'error');
    } finally {
      setJoiningRoom(false);
    }
  };

  const handleJoinSpeakingRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = pinInput.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (clean.length !== 6) {
      toast('Enter a 6-character Speaking Room PIN.', 'error');
      return;
    }
    await joinRoomByCode(clean, 'AUTO');
  };

  const handleConnectSpeakingRoomToCloud = async (bypassOfflinePrompt = false) => {
    if (!speakingRoom || speakingRoomMode !== 'LOCAL') return;
    if (!bypassOfflinePrompt && isOfflineMode) {
      setCloudPromptAction('BRIDGE');
      return;
    }
    setBridgingCloud(true);
    try {
      await connectLocalSpeakingToCloud(roomChallenge.title);
      setCloudPromptAction(null);
    } catch (err) {
      toast(formatRoomErrorMessage(err, 'Could not connect speaking room to Cloud.'), 'error');
    } finally {
      setBridgingCloud(false);
    }
  };

  const handleSubmitRoomTurn = async () => {
    if (!speakingRoom) return;
    stopMicIfActive();
    const evaluation = evaluateSpeakingTurn({
      challenge: roomChallenge,
      transcript: roomTranscript,
      durationSec: speakingRoom.turnDurationSec,
      selectedTargetWords: roomSelectedWords.length ? roomSelectedWords : roomChallenge.targetWords,
      confidenceSamples: speechSnapshot.confidenceSamples,
    });
    if (evaluation.wordCount === 0) {
      toast('Speak or type your response before submitting!', 'error');
      return;
    }
    const turnPayload = {
      id: `rm_spk_${Date.now()}`,
      roundNumber: speakingRoom.roundNumber,
      playerUid: currentUid,
      playerName: profile.displayName || 'Speaker',
      challengeId: roomChallenge.id,
      challengeTitle: roomChallenge.title,
      transcript: roomTranscript.trim(),
      totalScore: evaluation.totalScore,
      clarityScore: evaluation.clarityScore,
      scenarioScore: evaluation.scenarioScore,
      vocabBonusScore: evaluation.vocabBonusScore,
      matchedTargetWords: evaluation.matchedTargetWords,
      createdAtMs: Date.now(),
    };

    try {
      await submitSpeakingRoomTurn(turnPayload);
    } catch (err) {
      toast(formatRoomErrorMessage(err, 'Could not submit speaking turn.'), 'error');
      return;
    }

    setRoomLastEval(evaluation);
    setRoomTranscript('');
    setSpeechSnapshot({
      ...EMPTY_SPEECH_SNAPSHOT,
      speechApiSupported: isSpeechRecognitionAvailable(),
    });
    playEvent('game-win');
    const roomCelebratePreset = shouldCelebrateSpeakingTurn({
      totalScore: evaluation.totalScore,
      pronunciationScore: evaluation.pronunciationScore,
      matchedCount: evaluation.matchedTargetWords.length,
      milestoneGoal,
    });
    if (roomCelebratePreset) {
      triggerConfetti(roomCelebratePreset);
    }
    const turnXp = computeSpeakingTurnXp(evaluation.totalScore);
    await awardActivity({
      activityType: ActivityType.SPEAKING,
      title: `Live Speaking Room · ${roomChallenge.title}`,
      cefrLevel: roomChallenge.cefrLevel,
      score: evaluation.totalScore,
      xpDelta: turnXp,
      accuracyPct: evaluation.pronunciationScore,
      wordsPracticed: evaluation.wordCount,
      highCombo: evaluation.matchedTargetWords.length,
      roleplayCompleted: evaluation.totalScore >= 50,
      publishLeaderboard: true,
      gameMode: 'SPEAKING_CLASH',
    });
  };

  const roomPlayersSorted = useMemo(() => {
    if (!speakingRoom) return [];
    return Object.values(speakingRoom.players).sort(
      (a, b) => b.totalScore - a.totalScore || b.bestTurnScore - a.bestTurnScore
    );
  }, [speakingRoom]);

  const speechEngineSupported = isSpeechRecognitionAvailable();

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

          {/* ACTIVE TURN STAGE */}
          {duelPhase === 'TURN' ? (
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
              speechEngineSupported={speechEngineSupported}
              speechSnapshot={speechSnapshot}
              listening={listening}
              micBands={micBands}
              milestoneGoal={milestoneGoal}
              transcript={transcript}
              goalTierLabels={GOAL_TIER_LABELS}
              goalTierLabelsAr={GOAL_TIER_LABELS_AR}
              onToggleTimer={() => setTimerRunning((r) => !r)}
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
          ) : null}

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
        </div>
      ) : null}

      {/* ========================= LIVE PIN SPEAKING ROOM ========================= */}
      {arenaMode === 'ROOM' ? (
        <div key="speaking-room-mode" className="stage-enter">
        <SpeakingRoomSection
          isArabic={isArabic}
          speakingRoom={speakingRoom}
          speakingRoomMode={speakingRoomMode}
          currentUid={currentUid}
          roomModeChoice={roomModeChoice}
          cefrFilter={cefrFilter}
          categoryFilter={categoryFilter}
          creatingRoom={creatingRoom}
          joiningRoom={joiningRoom}
          bridgingCloud={bridgingCloud}
          signingInCloud={signingInCloud}
          pinInput={pinInput}
          cloudSpeakingRooms={cloudSpeakingRooms}
          roomChallenge={roomChallenge}
          showArabicCue={showArabicCue}
          roomSelectedWords={roomSelectedWords}
          roomValidationByWord={roomValidationByWord}
          milestoneGoal={milestoneGoal}
          listening={listening}
          micBands={micBands}
          roomTranscript={roomTranscript}
          roomLiveAnalysis={roomLiveAnalysis}
          roomLastEval={roomLastEval}
          roomPlayersSorted={roomPlayersSorted}
          cloudPromptAction={cloudPromptAction}
          onSetRoomModeChoice={setRoomModeChoice}
          onSetCefrFilter={setCefrFilter}
          onSetCategoryFilter={setCategoryFilter}
          onSetPinInput={setPinInput}
          onSetMilestoneGoal={setMilestoneGoal}
          onSetRoomTranscript={setRoomTranscript}
          onSetSigningInCloud={setSigningInCloud}
          onSetCloudPromptAction={setCloudPromptAction}
          onCreateSpeakingRoom={handleCreateSpeakingRoom}
          onCreateRoomInMode={createRoomInMode}
          onJoinSpeakingRoom={handleJoinSpeakingRoom}
          onJoinRoomByCode={joinRoomByCode}
          onConnectCloud={handleConnectSpeakingRoomToCloud}
          onNextRoundTopic={async () => {
            if (!speakingRoom) return;
            const next = pickRandomSpeakingChallenge({
              cefrFilter: speakingRoom.cefrFilter,
              categoryFilter: speakingRoom.categoryFilter,
              excludeIds: [roomChallenge.id],
            });
            const nextRound = speakingRoom.roundNumber + 1;
            try {
              await updateSpeakingRoomChallenge({
                challengeId: next.id,
                challengeTitle: next.title,
                nextRound,
              });
            } catch (err) {
              toast(
                formatRoomErrorMessage(
                  err,
                  isArabic ? 'تعذّر بدء الجولة التالية.' : 'Could not advance speaking round.'
                ),
                'error'
              );
              return;
            }
            setRoomTranscript('');
            setRoomLastEval(null);
            setSpeechSnapshot({
              ...EMPTY_SPEECH_SNAPSHOT,
              speechApiSupported: isSpeechRecognitionAvailable(),
            });
          }}
          onLeaveRoom={async () => {
            stopMicIfActive();
            await leaveSpeakingRoom();
          }}
          onSyncNow={() => void syncSpeakingRoomNow(false)}
          onToggleLock={() => void toggleSpeakingRoomLock()}
          onKickPlayer={(uid, nickname) => void kickSpeakingRoomPlayer(uid, nickname)}
          onToggleTargetWord={(w) => toggleTargetWord(w, setRoomSelectedWords)}
          onToggleMic={() => void toggleMic(setRoomTranscript, roomTranscript)}
          onSubmitRoomTurn={handleSubmitRoomTurn}
          onOpenMilestoneCelebration={() => {
            triggerConfetti('MILESTONE');
            setMilestoneModal({
              mode: 'ROOM',
              summary: buildSpeakingMilestoneSummary(
                roomLiveAnalysis,
                profile.displayName || (isArabic ? 'متحدث' : 'Speaker'),
                milestoneGoal
              ),
            });
          }}
          onSignInWithGoogle={signInWithGoogle}
          onPlayClick={() => sfx.playClick()}
          onToast={toast}
        />
        </div>
      ) : null}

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
            void handleSubmitRoomTurn();
          } else {
            handleSubmitTurn();
          }
        }}
      />
    </div>
  );
};
