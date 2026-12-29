import { useEffect, useMemo, useState } from 'react';
import { ActivityType } from '../types';
import type { LocalSpeakingRoom } from '../services/nearbySync';
import type { LiveSpeechSnapshot } from '../services/speechMedia';
import { isSpeechRecognitionAvailable } from '../services/speechMedia';
import { filterVisibleSpeakingTurns } from '../utils/sessionRecap';
import { computeSpeakingTurnXp } from '../utils/activityRewards';
import { formatRoomErrorMessage } from '../utils/roomAccess';
import { shouldCelebrateSpeakingTurn } from '../utils/confetti';
import type { ConfettiPreset } from '../utils/confetti';
import {
  SPEAKING_COMPETITION_CHALLENGES,
  SpeakingChallenge,
  SpeakingMilestoneSummary,
  SpeakingTurnEvaluation,
  TargetWordValidation,
  analyzeLiveVoicePronunciation,
  buildSpeakingMilestoneSummary,
  evaluateSpeakingTurn,
  pickRandomSpeakingChallenge,
  remixSpeakingChallenge,
  shouldTriggerSpeakingMilestone,
} from '../utils/speakingCompetition';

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

export interface UseSpeakingRoomControllerParams {
  arenaMode: 'DUEL' | 'ROOM';
  isArabic: boolean;
  currentUid: string;
  displayName: string;
  isOfflineMode: boolean;
  speakingRoom: LocalSpeakingRoom | null;
  speakingRoomMode: 'LOCAL' | 'CLOUD';
  currentChallenge: SpeakingChallenge;
  cefrFilter: string;
  categoryFilter: string;
  totalRounds: number;
  turnSec: number;
  usedChallengeIds: string[];
  milestoneGoal: number;
  speechSnapshot: LiveSpeechSnapshot;
  resetSpeechSnapshot: () => void;
  stopMicIfActive: () => void;
  celebratedMilestoneKeysRef: React.MutableRefObject<Set<string>>;
  onOpenMilestoneModal: (summary: SpeakingMilestoneSummary) => void;
  createSpeakingRoom: (args: {
    mode: 'LOCAL' | 'CLOUD';
    challengeId: string;
    challengeTitle: string;
    cefrFilter: string;
    categoryFilter: string;
    totalRounds: number;
    turnDurationSec: number;
  }) => Promise<unknown>;
  connectLocalSpeakingToCloud: (challengeTitle: string) => Promise<unknown>;
  joinSpeakingRoomByPin: (args: {
    roomCode: string;
    nickname: string;
    avatarColor: 'CORAL';
    preferredMode: 'AUTO' | 'CLOUD';
  }) => Promise<unknown>;
  updateSpeakingRoomChallenge: (args: {
    challengeId: string;
    challengeTitle: string;
    nextRound: number;
  }) => Promise<unknown>;
  submitSpeakingRoomTurn: (payload: {
    id: string;
    roundNumber: number;
    playerUid: string;
    playerName: string;
    challengeId: string;
    challengeTitle: string;
    transcript: string;
    totalScore: number;
    clarityScore: number;
    scenarioScore: number;
    vocabBonusScore: number;
    matchedTargetWords: string[];
    createdAtMs: number;
  }) => Promise<unknown>;
  awardActivity: (args: {
    activityType: ActivityType;
    title: string;
    cefrLevel: SpeakingChallenge['cefrLevel'];
    score: number;
    xpDelta: number;
    accuracyPct: number;
    wordsPracticed: number;
    highCombo: number;
    roleplayCompleted: boolean;
    publishLeaderboard: boolean;
    gameMode: string;
  }) => Promise<unknown>;
  toast: (msg: string, kind?: 'info' | 'badge' | 'error') => void;
  triggerConfetti: (preset: ConfettiPreset) => void;
  playEvent: (event: 'answer-reveal' | 'game-win' | 'buzzer-press') => boolean;
  playUnlock: () => void;
  playClick: () => void;
}

export function useSpeakingRoomController(params: UseSpeakingRoomControllerParams) {
  const {
    arenaMode,
    isArabic,
    currentUid,
    displayName,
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
    onOpenMilestoneModal,
    createSpeakingRoom,
    connectLocalSpeakingToCloud,
    joinSpeakingRoomByPin,
    updateSpeakingRoomChallenge,
    submitSpeakingRoomTurn,
    awardActivity,
    toast,
    triggerConfetti,
    playEvent,
    playUnlock,
    playClick,
  } = params;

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

  const roomMilestoneKey = speakingRoom
    ? `ROOM:${speakingRoom.roomCode}:${speakingRoom.roundNumber}:${roomChallenge.id}:${filterVisibleSpeakingTurns(speakingRoom.turns).length}:${milestoneGoal}`
    : '';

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
      onOpenMilestoneModal(
        buildSpeakingMilestoneSummary(
          roomLiveAnalysis,
          displayName || (isArabic ? 'متحدث' : 'Speaker'),
          milestoneGoal
        )
      );
      triggerConfetti('MILESTONE');
      playEvent('game-win');
      playUnlock();
    }
  }, [
    arenaMode,
    celebratedMilestoneKeysRef,
    displayName,
    isArabic,
    milestoneGoal,
    onOpenMilestoneModal,
    playEvent,
    playUnlock,
    roomLiveAnalysis,
    roomMilestoneKey,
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
      resetSpeechSnapshot();
      setCloudPromptAction(null);
    } catch (err) {
      toast(
        formatRoomErrorMessage(
          err,
          isArabic ? 'تعذّر إنشاء غرفة المحادثة.' : 'Unable to create speaking room.'
        ),
        'error'
      );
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
        nickname: displayName || (isArabic ? 'متحدث' : 'Speaker'),
        avatarColor: 'CORAL',
        preferredMode,
      });
      celebratedMilestoneKeysRef.current.clear();
      setRoomTranscript('');
      setRoomLastEval(null);
      resetSpeechSnapshot();
      setCloudPromptAction(null);
      playEvent('answer-reveal');
    } catch (err) {
      toast(
        formatRoomErrorMessage(err, isArabic ? 'لم يتم العثور على الغرفة.' : 'Room not found.'),
        'error'
      );
    } finally {
      setJoiningRoom(false);
    }
  };

  const handleJoinSpeakingRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = pinInput.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (clean.length !== 6) {
      toast(
        isArabic
          ? 'أدخل رمز غرفة محادثة مكوّن من 6 أحرف.'
          : 'Enter a 6-character Speaking Room PIN.',
        'error'
      );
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
      toast(
        formatRoomErrorMessage(
          err,
          isArabic ? 'تعذّر ربط الغرفة بالسحابة.' : 'Could not connect speaking room to Cloud.'
        ),
        'error'
      );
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
      toast(
        isArabic
          ? 'تحدّث أو اكتب إجابتك قبل الإرسال!'
          : 'Speak or type your response before submitting!',
        'error'
      );
      return;
    }
    const turnPayload = {
      id: `rm_spk_${Date.now()}`,
      roundNumber: speakingRoom.roundNumber,
      playerUid: currentUid,
      playerName: displayName || (isArabic ? 'متحدث' : 'Speaker'),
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
      toast(
        formatRoomErrorMessage(
          err,
          isArabic ? 'تعذّر إرسال دور المحادثة.' : 'Could not submit speaking turn.'
        ),
        'error'
      );
      return;
    }

    setRoomLastEval(evaluation);
    setRoomTranscript('');
    resetSpeechSnapshot();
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

  const handleNextRoundTopic = async () => {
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
    resetSpeechSnapshot();
  };

  const toggleRoomTargetWord = (word: string) => {
    setRoomSelectedWords((prev) => {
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
    playClick();
  };

  const roomPlayersSorted = useMemo(() => {
    if (!speakingRoom) return [];
    return Object.values(speakingRoom.players).sort(
      (a, b) => b.totalScore - a.totalScore || b.bestTurnScore - a.bestTurnScore
    );
  }, [speakingRoom]);

  const speechEngineSupported = isSpeechRecognitionAvailable();

  return {
    roomModeChoice,
    setRoomModeChoice,
    creatingRoom,
    joiningRoom,
    pinInput,
    setPinInput,
    roomTranscript,
    setRoomTranscript,
    roomLastEval,
    roomSelectedWords,
    cloudPromptAction,
    setCloudPromptAction,
    signingInCloud,
    setSigningInCloud,
    bridgingCloud,
    roomChallenge,
    roomLiveAnalysis,
    roomValidationByWord,
    roomPlayersSorted,
    speechEngineSupported,
    createRoomInMode,
    handleCreateSpeakingRoom,
    joinRoomByCode,
    handleJoinSpeakingRoom,
    handleConnectSpeakingRoomToCloud,
    handleSubmitRoomTurn,
    handleNextRoundTopic,
    toggleRoomTargetWord,
  };
}
