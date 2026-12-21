import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityType } from '../types';
import { useApp } from '../context/AppContext';
import { SpeakingMilestoneModal } from '../components/SpeakingMilestoneModal';
import { SpeakingPodiumPanel } from '../components/speaking/SpeakingPodiumPanel';
import { SpeakingDuelSetupPanel } from '../components/speaking/SpeakingDuelSetupPanel';
import { SpeakingRoomSection } from '../components/speaking/SpeakingRoomSection';
import { filterVisibleSpeakingTurns } from '../utils/sessionRecap';
import { computeSpeakingDuelXp, computeSpeakingTurnXp } from '../utils/activityRewards';
import { resolveTextDirection } from '../utils/gameLogic';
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
  CATEGORY_LABELS,
  CATEGORY_LABELS_AR,
  SPEAKING_COMPETITION_CHALLENGES,
  SPEAKING_GOAL_OPTIONS,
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
  getSpeakingMilestoneTier,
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
    <div className="stack-lg" data-testid="speaking-view">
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
            {isArabic ? 'منافسة ثنائية / جماعية (2–4)' : 'Pass-and-Play Duel (2–4 Players)'}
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
            {isArabic ? 'غرفة محادثة مباشرة (PIN)' : 'Live PIN Speaking Room'}
          </button>
        </div>

        <div className="row-wrap" style={{ gap: 6 }}>
          {(profile.pronunciationStreak || 0) > 0 ? (
            <span className="badge-pill card-soft-amber mono" dir="ltr">
              🔥 {profile.pronunciationStreak} {isArabic ? 'نطق متتالي' : 'Pron. Streak'}
            </span>
          ) : null}
          <button
            type="button"
            className={`chip ${showArabicCue ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
            onClick={() => setShowArabicCue((v) => !v)}
          >
            {showArabicCue
              ? isArabic
                ? 'التلميح العربي مفعّل'
                : 'Arabic Cue On'
              : isArabic
              ? 'التلميح العربي متوقف'
              : 'Arabic Cue Off'}
          </button>
        </div>
      </div>

      {/* ========================= PASS-AND-PLAY DUEL ========================= */}
      {arenaMode === 'DUEL' ? (
        <div className="stack-md">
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
            <div className="stack-md" dir={isArabic ? 'rtl' : 'ltr'}>
              <div className="speaker-turn-banner row-between row-wrap">
                <div className="stack-xs" style={{ gap: 2 }}>
                  <span className="xs" style={{ opacity: 0.86, fontWeight: 800 }}>
                    {isArabic
                      ? `الجولة ${roundNumber} من ${totalRounds} · المتحدث ${playerTurnIdx + 1} من ${players.length}`
                      : `ROUND ${roundNumber} OF ${totalRounds} · SPEAKER ${playerTurnIdx + 1} OF ${players.length}`}
                  </span>
                  <h2 className="display-title" style={{ color: '#FFFFFF', margin: 0 }}>
                    {isArabic ? (
                      <>
                        دور <bdi dir={resolveTextDirection(activePlayer.name)}>{activePlayer.name}</bdi>
                      </>
                    ) : (
                      `${activePlayer.name}'s Turn`
                    )}
                  </h2>
                </div>
                <div className="row" style={{ gap: 10 }}>
                  <span
                    className="mono tabular-nums"
                    dir="ltr"
                    style={{
                      fontSize: '1.5rem',
                      fontWeight: 900,
                      padding: '6px 14px',
                      borderRadius: 12,
                      background: 'rgba(255,255,255,0.18)',
                    }}
                  >
                    {timeLeftSec}s
                  </span>
                  <button
                    type="button"
                    className={`btn btn-sm ${isArabic ? 'arabic-text' : ''}`}
                    style={{
                      background: 'rgba(255,255,255,0.22)',
                      color: '#FFFFFF',
                      border: '1px solid rgba(255,255,255,0.4)',
                    }}
                    onClick={() => setTimerRunning((r) => !r)}
                  >
                    {timerRunning
                      ? isArabic
                        ? '⏸ إيقاف مؤقت'
                        : '⏸ Pause'
                      : isArabic
                      ? '▶ تشغيل المؤقت'
                      : '▶ Timer'}
                  </button>
                </div>
              </div>

              {/* Random Topic & Scenario Card */}
              <section className="card stack-sm" data-testid="active-speaking-prompt">
                <div className="row-between row-wrap">
                  <div className="stack-xs" style={{ gap: 2 }}>
                    <span className="xs muted" style={{ fontWeight: 800 }}>
                      {isArabic
                        ? CATEGORY_LABELS_AR[currentChallenge.category] || CATEGORY_LABELS[currentChallenge.category]
                        : CATEGORY_LABELS[currentChallenge.category]}{' '}
                      · {currentChallenge.cefrLevel}
                    </span>
                    <h3 className="section-title" style={{ margin: 0 }} dir={resolveTextDirection(currentChallenge.title)}>
                      {currentChallenge.title}
                    </h3>
                  </div>
                  <div className="row-wrap">
                    <button
                      type="button"
                      className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
                      onClick={() =>
                        ttsSpeaker.speak(`${currentChallenge.topicPrompt} ${currentChallenge.scenarioTwist}`)
                      }
                    >
                      {isArabic ? '🔊 استماع' : '🔊 Listen'}
                    </button>
                    <button
                      type="button"
                      className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
                      onClick={() => {
                        rollChallenge();
                        setTranscript('');
                      }}
                      data-testid="reroll-turn-scenario-btn"
                    >
                      {isArabic ? '🎲 سيناريو جديد' : '🎲 Re-roll Scenario'}
                    </button>
                  </div>
                </div>

                <p dir="ltr" style={{ margin: 0, fontWeight: 600 }}>{currentChallenge.topicPrompt}</p>
                <div className="card card-soft-amber small" dir="ltr" style={{ padding: 12, fontWeight: 700 }}>
                  {currentChallenge.scenarioTwist}
                </div>
                {showArabicCue ? (
                  <p className="small muted arabic-text" dir="rtl" style={{ margin: 0 }}>
                    {currentChallenge.arabicCue}
                  </p>
                ) : null}

                {/* Selectable Target Words + Real-Time Phonetic Validation */}
                <div className="stack-xs">
                  <div className="row-between row-wrap">
                    <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 700 }}>
                      {isArabic
                        ? `كلمات النطق المستهدفة (${duelLiveAnalysis.matchedCount}/${duelLiveAnalysis.selectedWords.length} مطابقة${duelLiveAnalysis.closeCount > 0 ? ` · ${duelLiveAnalysis.closeCount} قريبة` : ''}):`
                        : `Target Words to Validate (${duelLiveAnalysis.matchedCount}/${duelLiveAnalysis.selectedWords.length} matched${duelLiveAnalysis.closeCount > 0 ? ` · ${duelLiveAnalysis.closeCount} close` : ''}):`}
                    </span>
                    <button
                      type="button"
                      className={`btn btn-ghost btn-sm ${isArabic ? 'arabic-text' : ''}`}
                      style={{ minHeight: 30, padding: '2px 8px' }}
                      onClick={() => setSelectedTargetWords(currentChallenge.targetWords)}
                    >
                      {isArabic ? 'تحديد الكل' : 'Select All'}
                    </button>
                  </div>
                  <div className="target-word-grid" dir="ltr" data-testid="target-words-selector">
                    {currentChallenge.targetWords.map((w) => {
                      const isSelected = selectedTargetWords.includes(w);
                      const validation = validationByWord.get(w);
                      const statusClass =
                        isSelected && validation
                          ? `status-${validation.status}`
                          : '';
                      return (
                        <div
                          key={w}
                          className={`target-word-item ${isSelected ? 'is-selected' : 'is-muted'} ${statusClass}`}
                          data-testid={`target-word-${w}`}
                        >
                          <button
                            type="button"
                            className="target-word-toggle"
                            aria-pressed={isSelected}
                            onClick={() => toggleTargetWord(w, setSelectedTargetWords)}
                          >
                            <span>
                              {!isSelected
                                ? '+'
                                : validation?.status === 'MATCHED'
                                ? '✓'
                                : validation?.status === 'CLOSE'
                                ? '~'
                                : '○'}
                            </span>
                            <span>{w}</span>
                            {isSelected && validation?.status === 'MATCHED' ? (
                              <span className="xs mono tabular-nums">
                                {validation.similarityPct}%
                              </span>
                            ) : isSelected && validation?.status === 'CLOSE' && validation.heardAs ? (
                              <span className="xs muted">
                                ({validation.heardAs})
                              </span>
                            ) : null}
                          </button>
                          <button
                            type="button"
                            className="target-word-tts"
                            aria-label={isArabic ? `نطق ${w}` : `Pronounce ${w}`}
                            onClick={() => ttsSpeaker.speak(w, { lang: 'en-US', rate: 0.95 })}
                          >
                            🔊
                          </button>
                          <button
                            type="button"
                            className="target-word-replay-slow"
                            aria-label={isArabic ? `نطق ${w} ببطء` : `Pronounce ${w} slowly`}
                            onClick={() => ttsSpeaker.speak(w, { lang: 'en-US', rate: 0.72 })}
                          >
                            🐢 0.72x
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </section>

              {/* Real-Time Voice-to-Text Pronunciation Analysis Layer */}
              <section className="card stack-sm" data-testid="voice-analysis-panel">
                <div className="row-between row-wrap">
                  <div className="stack-xs" style={{ gap: 2 }}>
                    <h3 className={`card-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
                      {isArabic ? '🎙️ مختبر تحليل النطق المباشر' : '🎙️ Real-Time Voice-to-Text Pronunciation Lab'}
                    </h3>
                    <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
                      {listening
                        ? isArabic
                          ? 'الميكروفون يلتقط صوتك ويحلّل النطق مباشرةً الآن'
                          : 'Web Speech API actively capturing & validating pronunciation live'
                        : speechEngineSupported
                        ? isArabic
                          ? 'التعرّف الصوتي جاهز — اضغط تشغيل الميكروفون أو اكتب للتحقق المباشر'
                          : 'Web Speech API ready — tap Start Microphone or type to run live validation'
                        : isArabic
                        ? 'محلّل النطق جاهز — اكتب أو أملِ إجابتك للتقييم الفوري'
                        : 'Live speech validation ready — type or dictate to score pronunciation in real time'}
                    </span>
                  </div>
                  <div className="row-wrap" style={{ gap: 6 }}>
                    <span className={`badge-pill ${listening ? 'card-soft-secondary' : 'card-soft-primary'} mono`}>
                      {listening
                        ? isArabic
                          ? '● بث مباشر'
                          : '● LIVE MIC'
                        : speechEngineSupported
                        ? 'WEB SPEECH API'
                        : isArabic
                        ? 'محلّل فوري'
                        : 'INSTANT ANALYZER'}
                    </span>
                  </div>
                </div>

                <div className="row-between row-wrap">
                  <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 700 }}>
                    {isArabic ? 'هدف الإنجاز:' : 'Milestone Goal:'}
                  </span>
                  <div className="row-wrap" style={{ gap: 6 }}>
                    {SPEAKING_GOAL_OPTIONS.map((goalOpt) => (
                      <button
                        key={goalOpt}
                        type="button"
                        className={`chip ${milestoneGoal === goalOpt ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
                        onClick={() => {
                          sfx.playClick();
                          setMilestoneGoal(goalOpt);
                        }}
                        data-testid={`speaking-goal-${goalOpt}`}
                      >
                        {isArabic
                          ? GOAL_TIER_LABELS_AR[goalOpt] || `${goalOpt} كلمات`
                          : GOAL_TIER_LABELS[goalOpt] || `${goalOpt} Words`}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="voice-waveform" aria-hidden="true" data-testid="voice-waveform">
                  {micBands.map((band, idx) => {
                    const effective = listening ? Math.max(0.14, band) : transcript.trim() ? 0.22 + ((idx % 3) * 0.14) : 0.14 + ((idx % 2) * 0.08);
                    return (
                      <div
                        key={idx}
                        className="voice-wave-bar"
                        style={{ height: `${Math.max(4, Math.round(effective * 24))}px` }}
                      />
                    );
                  })}
                </div>

                {/* Live KPI Strip */}
                <div className="pronunciation-lab">
                  <div className="kpi-strip">
                    <div className="kpi-cell" style={{ background: 'var(--surface)' }}>
                      <span className="xs muted">{isArabic ? 'النطق' : 'Pronunciation'}</span>
                      <strong
                        className="section-title mono tabular-nums"
                        data-testid="live-pronunciation-pct"
                      >
                        {duelLiveAnalysis.pronunciationAccuracyPct}%
                      </strong>
                    </div>
                    <div className="kpi-cell" style={{ background: 'var(--surface)' }}>
                      <span className="xs muted">{isArabic ? 'كلمات مطابقة' : 'Words Validated'}</span>
                      <strong
                        className="section-title mono tabular-nums"
                        data-testid="live-words-validated"
                      >
                        {duelLiveAnalysis.matchedCount}/{duelLiveAnalysis.selectedWords.length}
                      </strong>
                    </div>
                    <div className="kpi-cell" style={{ background: 'var(--surface)' }}>
                      <span className="xs muted">{isArabic ? 'سرعة الطلاقة' : 'Fluency Pace'}</span>
                      <strong className="section-title mono tabular-nums" dir="ltr">
                        {duelLiveAnalysis.wpm} WPM
                      </strong>
                    </div>
                    <div className="kpi-cell" style={{ background: 'var(--surface)' }}>
                      <span className="xs muted">{isArabic ? 'النتيجة المتوقعة' : 'Projected Score'}</span>
                      <strong
                        className="section-title mono tabular-nums"
                        dir="ltr"
                        data-testid="live-projected-score"
                      >
                        {duelLiveAnalysis.projectedScore}/100
                      </strong>
                    </div>
                  </div>

                  <div className="stack-xs">
                    <div className="row-between">
                      <span className="xs muted" style={{ fontWeight: 700 }}>
                        {isArabic ? 'مقياس دقة النطق' : 'Pronunciation Match Meter'}
                      </span>
                      <span className="xs mono tabular-nums muted">
                        {duelLiveAnalysis.speechConfidencePct !== null
                          ? isArabic
                            ? `ثقة التعرّف ${duelLiveAnalysis.speechConfidencePct}%`
                            : `ASR Confidence ${duelLiveAnalysis.speechConfidencePct}%`
                          : isArabic
                          ? `${duelLiveAnalysis.wordCount} كلمة ملتقطة`
                          : `${duelLiveAnalysis.wordCount} words captured`}
                      </span>
                    </div>
                    <div className="progress-track">
                      <div
                        className="progress-fill mint"
                        style={{ width: `${duelLiveAnalysis.pronunciationAccuracyPct}%` }}
                      />
                    </div>
                  </div>

                  {speechSnapshot.interimText ? (
                    <div className="live-interim-box">
                      <span className="xs muted" style={{ fontWeight: 800 }}>
                        {isArabic ? 'التقاط مؤقت: ' : 'INTERIM CAPTURE: '}
                      </span>
                      <span dir="auto">{speechSnapshot.interimText}</span>
                    </div>
                  ) : null}

                  <div className="small" dir={resolveTextDirection(duelLiveAnalysis.liveCoachCue)} style={{ fontWeight: 600 }} data-testid="live-coach-cue">
                    💡 {duelLiveAnalysis.liveCoachCue}
                  </div>

                  {duelLiveAnalysis.matchedCount >= milestoneGoal ? (
                    <div className="lab-milestone-banner" data-testid="duel-lab-milestone-banner">
                      <span className="small" style={{ fontWeight: 800 }}>
                        {isArabic
                          ? `${duelLiveAnalysis.matchedCount}/${milestoneGoal} كلمات مطابقة — إنجاز ${getSpeakingMilestoneTier(milestoneGoal, duelLiveAnalysis.pronunciationAccuracyPct)}!`
                          : `${duelLiveAnalysis.matchedCount}/${milestoneGoal} Target Words Matched — ${getSpeakingMilestoneTier(milestoneGoal, duelLiveAnalysis.pronunciationAccuracyPct)} Milestone!`}
                      </span>
                      <button
                        type="button"
                        className={`btn btn-mint btn-sm whitespace-nowrap shrink-0 ${isArabic ? 'arabic-text' : ''}`}
                        onClick={() => {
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
                      >
                        {isArabic ? 'عرض الاحتفال' : 'View Celebration'}
                      </button>
                    </div>
                  ) : null}
                </div>

                <textarea
                  dir="auto"
                  className="field"
                  rows={4}
                  value={transcript}
                  onChange={(e) => setTranscript(e.target.value)}
                  placeholder={
                    isArabic
                      ? `تحدّث عبر الميكروفون أو اكتب إجابة ${activePlayer.name}...`
                      : `Speak into your microphone or type ${activePlayer.name}'s response...`
                  }
                  aria-label={isArabic ? 'نص منافسة المحادثة' : 'Speaking competition transcript'}
                  data-testid="speaking-transcript-input"
                />
                <div className="row-between row-wrap">
                  <button
                    type="button"
                    className={`btn ${listening ? 'btn-secondary' : 'btn-outline'} ${isArabic ? 'arabic-text' : ''}`}
                    onClick={() => void toggleMic(setTranscript, transcript)}
                  >
                    {listening
                      ? isArabic
                        ? '⏹ إيقاف الميكروفون'
                        : '⏹ Stop Microphone'
                      : isArabic
                      ? '🎤 تشغيل الميكروفون'
                      : '🎤 Start Microphone'}
                  </button>
                  <button
                    type="button"
                    className={`btn btn-primary ${isArabic ? 'arabic-text' : ''}`}
                    onClick={handleSubmitTurn}
                    data-testid="submit-speaking-turn-btn"
                  >
                    {isArabic ? 'إرسال وتقييم الدور ←' : 'Submit & Score Turn →'}
                  </button>
                </div>
              </section>
            </div>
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
            onSpeak={(txt) => void ttsSpeaker.speak(txt)}
            onCopySuccess={(msg) => toast(msg, 'info')}
            onAdvanceTurn={() => handleAdvanceTurn()}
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
            ? 'إرسال وتقييم الدور ←'
            : 'Submit & Score Turn →'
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
