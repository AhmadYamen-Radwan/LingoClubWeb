import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityType } from '../types';
import { useApp } from '../context/AppContext';
import { CEFR_LEVELS } from '../utils/constants';
import { CefrBadge } from '../components/CefrBadge';
import { TrophyCanvas } from '../components/Canvas3D';
import { SpeakingMilestoneModal } from '../components/SpeakingMilestoneModal';
import {
  LiveSpeechSnapshot,
  SpeechInputController,
  isSpeechRecognitionAvailable,
  ttsSpeaker,
} from '../services/speechMedia';
import { LocalSpeakingRoom, nearbySync } from '../services/nearbySync';
import { RoomClosedError, RoomNotFoundError, firebaseClient } from '../services/firebaseClient';
import {
  assertCloudJoinOnline,
  clearRoomClosed,
  filterActiveCloudRooms,
  formatRoomErrorMessage,
  markRoomClosed,
  shouldAcceptRoomSnapshot,
  shouldRestoreBookmarkedRoom,
} from '../utils/roomAccess';
import { useSoundEffects } from '../hooks/useSoundEffects';
import { shouldCelebrateSpeakingTurn } from '../utils/confetti';
import {
  CATEGORY_LABELS,
  SPEAKING_COMPETITION_CHALLENGES,
  SPEAKING_GOAL_OPTIONS,
  SPEAKING_MILESTONE_TARGET,
  SpeakingChallenge,
  SpeakingChallengeCategory,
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

export const SpeakingView: React.FC = () => {
  const {
    profile,
    user,
    currentUid,
    isOfflineMode,
    awardActivity,
    sfx,
    toast,
    triggerConfetti,
    navigate,
    signInWithGoogle,
    activeRoomBookmark,
    setRoomBookmark,
    cloudSpeakingRooms,
    prepareEnterRoomSession,
    registerActiveSpeakingExit,
    cloudSyncState,
    recheckCloudConnection,
    trackCloudSync,
    reportCloudMetadata,
    isArabic,
    uiStrings,
  } = useApp();
  const browserOnline = cloudSyncState.browserOnline;
  const { playEvent } = useSoundEffects();

  const [arenaMode, setArenaMode] = useState<ArenaMode>('DUEL');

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

  // Live PIN Room state
  const [speakingRoom, setSpeakingRoom] = useState<LocalSpeakingRoom | null>(null);
  const [speakingRoomMode, setSpeakingRoomMode] = useState<'LOCAL' | 'CLOUD'>('LOCAL');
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
  const closedSpeakingCodesRef = useRef<Set<string>>(new Set());
  const speakingRoomRef = useRef<LocalSpeakingRoom | null>(null);
  const speakingRoomModeRef = useRef<'LOCAL' | 'CLOUD'>('LOCAL');
  const currentUidRef = useRef<string>(currentUid);

  useEffect(() => {
    speakingRoomRef.current = speakingRoom;
  }, [speakingRoom]);

  useEffect(() => {
    speakingRoomModeRef.current = speakingRoomMode;
  }, [speakingRoomMode]);

  useEffect(() => {
    currentUidRef.current = currentUid;
  }, [currentUid]);

  useEffect(() => {
    setSelectedTargetWords(currentChallenge.targetWords);
  }, [currentChallenge]);

  useEffect(() => {
    registerActiveSpeakingExit(async (skipRemote = false) => {
      const active = speakingRoomRef.current;
      if (!active) return;
      const mode = speakingRoomModeRef.current;
      const actorUid = currentUidRef.current;
      speechCtrlRef.current?.stop();
      setListening(false);
      markRoomClosed(closedSpeakingCodesRef.current, active.roomCode);
      setSpeakingRoom(null);
      if (skipRemote) return;
      try {
        if (mode === 'CLOUD') {
          if (active.hostUid === actorUid) {
            await firebaseClient.deleteCloudSpeakingRoom(active.roomCode);
          } else {
            await firebaseClient.leaveCloudSpeakingPlayer({
              roomCode: active.roomCode,
              actorUid,
            });
          }
        } else {
          nearbySync.leaveSpeakingRoom({
            roomCode: active.roomCode,
            playerUid: actorUid,
          });
        }
      } catch {
        // Ignore cleanup errors
      }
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

  // Subscribe to cross-tab or Cloud Speaking Room updates
  useEffect(() => {
    if (!speakingRoom?.roomCode) return;
    const code = speakingRoom.roomCode;
    if (speakingRoomMode === 'CLOUD') {
      return firebaseClient.subscribeCloudSpeakingRoom(
        code,
        (room) => {
          if (!room) {
            markRoomClosed(closedSpeakingCodesRef.current, code);
            setSpeakingRoom(null);
            setRoomBookmark(null);
          } else if (
            shouldAcceptRoomSnapshot({
              roomCode: room.roomCode,
              closedCodes: closedSpeakingCodesRef.current,
            })
          ) {
            setSpeakingRoom(room);
          }
        },
        undefined,
        reportCloudMetadata
      );
    }
    return nearbySync.subscribe((evt) => {
      if (evt.type === 'SPEAKING_ROOM_UPDATED' && evt.roomCode === code) {
        const nextLocal = nearbySync.getSpeakingRoom(code);
        if (!nextLocal) {
          markRoomClosed(closedSpeakingCodesRef.current, code);
          setSpeakingRoom(null);
          setRoomBookmark(null);
        } else if (
          shouldAcceptRoomSnapshot({
            roomCode: nextLocal.roomCode,
            closedCodes: closedSpeakingCodesRef.current,
          })
        ) {
          setSpeakingRoom(nextLocal);
        }
      }
    });
  }, [reportCloudMetadata, setRoomBookmark, speakingRoom?.roomCode, speakingRoomMode]);

  // Restore bookmarked Speaking Room on mount if still active
  const attemptedBookmarkRef = useRef<string>('');
  useEffect(() => {
    if (speakingRoom || !activeRoomBookmark || activeRoomBookmark.kind !== 'SPEAKING') return;
    if (
      !shouldRestoreBookmarkedRoom({
        bookmark: activeRoomBookmark,
        isOfflineMode,
        hasAuthUser: Boolean(user),
        browserOnline,
        currentRoomCode: null,
        currentActorUid: currentUid,
        closedCodes: closedSpeakingCodesRef.current,
      })
    ) {
      return;
    }
    const key = `${activeRoomBookmark.mode}:${activeRoomBookmark.roomCode}:${currentUid}:${browserOnline ? 'on' : 'off'}`;
    if (attemptedBookmarkRef.current === key) return;
    attemptedBookmarkRef.current = key;

    const restore = async () => {
      if (activeRoomBookmark.mode === 'LOCAL') {
        const local = nearbySync.getSpeakingRoom(activeRoomBookmark.roomCode);
        if (local) {
          const resolved =
            local.hostUid === currentUid || local.players?.[currentUid]
              ? local
              : nearbySync.joinSpeakingRoom({
                  roomCode: local.roomCode,
                  playerUid: currentUid,
                  nickname: profile.displayName || 'Speaker',
                  avatarColor: 'CORAL',
                });
          setSpeakingRoomMode('LOCAL');
          setSpeakingRoom(resolved);
          setArenaMode('ROOM');
          return;
        }
        markRoomClosed(closedSpeakingCodesRef.current, activeRoomBookmark.roomCode);
        setRoomBookmark(null);
      } else {
        try {
          await assertCloudJoinOnline({
            browserOnline,
            testServerReachable: () => recheckCloudConnection(true),
          });
          const cloud = await firebaseClient.reconnectCloudSpeakingRoom({
            roomCode: activeRoomBookmark.roomCode,
            nickname: profile.displayName || 'Speaker',
            avatarColor: 'CORAL',
            actorUid: currentUid,
          });
          if (
            !shouldAcceptRoomSnapshot({
              roomCode: cloud.roomCode,
              closedCodes: closedSpeakingCodesRef.current,
            })
          ) {
            return;
          }
          setSpeakingRoomMode('CLOUD');
          setSpeakingRoom(cloud);
          setArenaMode('ROOM');
          return;
        } catch (err) {
          if (err instanceof RoomNotFoundError || err instanceof RoomClosedError) {
            markRoomClosed(closedSpeakingCodesRef.current, activeRoomBookmark.roomCode);
            setRoomBookmark(null);
          } else {
            attemptedBookmarkRef.current = '';
          }
        }
      }
    };
    void restore();
  }, [
    activeRoomBookmark,
    browserOnline,
    currentUid,
    isOfflineMode,
    profile.displayName,
    recheckCloudConnection,
    setRoomBookmark,
    speakingRoom,
    user,
  ]);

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
      await awardActivity({
        activityType: ActivityType.SPEAKING,
        title: `Speaking Clash · ${winner?.playerName || 'Winner'} (${totalRounds}R)`,
        cefrLevel: currentChallenge.cefrLevel,
        score: Math.max(60, winner?.totalScore || 80),
        xpDelta: 65,
        accuracyPct: topTurn,
        wordsPracticed: turns.reduce((s, t) => s + t.evaluation.wordCount, 0),
        highCombo: peakMatched,
        roleplayCompleted: true,
        publishLeaderboard: true,
        gameMode: 'SPEAKING_CLASH',
      });
      toast('Speaking Competition saved to Leaderboard! +65 XP', 'info');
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
    ? `ROOM:${speakingRoom.roomCode}:${speakingRoom.roundNumber}:${roomChallenge.id}:${speakingRoom.turns.length}:${milestoneGoal}`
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
      await prepareEnterRoomSession('SPEAKING');
      const created =
        targetMode === 'CLOUD'
          ? await trackCloudSync(() =>
              firebaseClient.createCloudSpeakingRoom({
                hostName: profile.displayName || 'Host',
                avatarColor: 'INDIGO',
                challengeId: firstChallenge.id,
                cefrFilter,
                categoryFilter,
                totalRounds,
                turnDurationSec: turnSec,
              })
            )
          : nearbySync.createSpeakingRoom({
              hostUid: currentUid,
              hostName: profile.displayName || 'Host',
              avatarColor: 'INDIGO',
              challengeId: firstChallenge.id,
              cefrFilter,
              categoryFilter,
              totalRounds,
              turnDurationSec: turnSec,
            });
      clearRoomClosed(closedSpeakingCodesRef.current, created.roomCode);
      celebratedMilestoneKeysRef.current.clear();
      setSpeakingRoomMode(targetMode);
      setSpeakingRoom(created);
      setRoomTranscript('');
      setRoomLastEval(null);
      setRoomSelectedWords(firstChallenge.targetWords);
      setSpeechSnapshot({
        ...EMPTY_SPEECH_SNAPSHOT,
        speechApiSupported: isSpeechRecognitionAvailable(),
      });
      setRoomBookmark({
        kind: 'SPEAKING',
        mode: targetMode,
        roomCode: created.roomCode,
        title: firstChallenge.title,
        isHost: true,
        updatedAtMs: Date.now(),
      });
      setCloudPromptAction(null);
      playEvent('buzzer-press');
      toast(
        `Speaking Room ${created.roomCode} created (${targetMode === 'CLOUD' ? 'Cloud Live' : 'Local Cross-Tab'})!`,
        'info'
      );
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
      await prepareEnterRoomSession('SPEAKING', clean);
      const localCheck = nearbySync.getSpeakingRoom(clean);
      if (preferredMode === 'AUTO' && localCheck && !localCheck.bridgedCloudPin) {
        const joined = nearbySync.joinSpeakingRoom({
          roomCode: clean,
          playerUid: currentUid,
          nickname: profile.displayName || 'Speaker',
          avatarColor: 'CORAL',
        });
        clearRoomClosed(closedSpeakingCodesRef.current, clean);
        celebratedMilestoneKeysRef.current.clear();
        setSpeakingRoomMode('LOCAL');
        setSpeakingRoom(joined);
        setRoomTranscript('');
        setRoomLastEval(null);
        setSpeechSnapshot({
          ...EMPTY_SPEECH_SNAPSHOT,
          speechApiSupported: isSpeechRecognitionAvailable(),
        });
        setRoomBookmark({
          kind: 'SPEAKING',
          mode: 'LOCAL',
          roomCode: clean,
          title:
            SPEAKING_COMPETITION_CHALLENGES.find((c) => c.id === joined.challengeId)?.title ||
            'Speaking Room',
          isHost: joined.hostUid === currentUid,
          updatedAtMs: Date.now(),
        });
        setCloudPromptAction(null);
        playEvent('answer-reveal');
        return;
      }

      const targetCloudPin =
        preferredMode === 'AUTO' && localCheck?.bridgedCloudPin ? localCheck.bridgedCloudPin : clean;

      await assertCloudJoinOnline({
        browserOnline,
        testServerReachable: () => recheckCloudConnection(true),
      });
      clearRoomClosed(closedSpeakingCodesRef.current, targetCloudPin);

      const joined = await trackCloudSync(() =>
        firebaseClient.joinCloudSpeakingRoom({
          roomCode: targetCloudPin,
          nickname: profile.displayName || 'Speaker',
          avatarColor: 'CORAL',
          actorUid: currentUid,
        })
      );
      celebratedMilestoneKeysRef.current.clear();
      setSpeakingRoomMode('CLOUD');
      setSpeakingRoom(joined);
      setRoomTranscript('');
      setRoomLastEval(null);
      setSpeechSnapshot({
        ...EMPTY_SPEECH_SNAPSHOT,
        speechApiSupported: isSpeechRecognitionAvailable(),
      });
      setRoomBookmark({
        kind: 'SPEAKING',
        mode: 'CLOUD',
        roomCode: joined.roomCode,
        title:
          SPEAKING_COMPETITION_CHALLENGES.find((c) => c.id === joined.challengeId)?.title ||
          'Speaking Room',
        isHost: joined.hostUid === currentUid,
        updatedAtMs: Date.now(),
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
      const created = await trackCloudSync(async () => {
        const cloudRoom = await firebaseClient.createCloudSpeakingRoom({
          hostName: speakingRoom.hostName || profile.displayName || 'Host',
          avatarColor: 'INDIGO',
          challengeId: speakingRoom.challengeId,
          cefrFilter: speakingRoom.cefrFilter,
          categoryFilter: speakingRoom.categoryFilter,
          totalRounds: speakingRoom.totalRounds,
          turnDurationSec: speakingRoom.turnDurationSec,
          preferredRoomCode: speakingRoom.roomCode,
        });
        if (speakingRoom.roundNumber > 1 || (speakingRoom.turns || []).length > 0) {
          await firebaseClient.updateCloudSpeakingRoom(cloudRoom.roomCode, {
            roundNumber: speakingRoom.roundNumber,
            turns: speakingRoom.turns || [],
          });
        }
        return cloudRoom;
      });
      nearbySync.markLocalSpeakingBridged(speakingRoom.roomCode, created.roomCode);
      clearRoomClosed(closedSpeakingCodesRef.current, created.roomCode);
      setSpeakingRoomMode('CLOUD');
      setSpeakingRoom({
        ...created,
        roundNumber: speakingRoom.roundNumber,
        turns: speakingRoom.turns || [],
      });
      setRoomBookmark({
        kind: 'SPEAKING',
        mode: 'CLOUD',
        roomCode: created.roomCode,
        title: roomChallenge.title,
        isHost: true,
        updatedAtMs: Date.now(),
      });
      setCloudPromptAction(null);
      sfx.playSuccess();
      toast(`Connected Speaking Room to Cloud! Live PIN: ${created.roomCode}`, 'info');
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

    if (speakingRoomMode === 'CLOUD') {
      const nextTurns = [...(speakingRoom.turns || []), turnPayload].slice(-60);
      const nextPlayers = { ...(speakingRoom.players || {}) };
      const playerTurns = nextTurns.filter((t) => t.playerUid === currentUid);
      nextPlayers[currentUid] = {
        playerUid: currentUid,
        nickname: profile.displayName || 'Speaker',
        avatarColor: nextPlayers[currentUid]?.avatarColor || 'CORAL',
        totalScore: playerTurns.reduce((s, t) => s + Number(t.totalScore || 0), 0),
        turnsPlayed: playerTurns.length,
        bestTurnScore: playerTurns.reduce((mx, t) => Math.max(mx, Number(t.totalScore || 0)), 0),
        bonusWordsMatched: playerTurns.reduce(
          (s, t) => s + (t.matchedTargetWords?.length || 0),
          0
        ),
      };
      try {
        await trackCloudSync(() =>
          firebaseClient.recordCloudSpeakingTurn({
            roomCode: speakingRoom.roomCode,
            turn: turnPayload,
            nickname: profile.displayName || 'Speaker',
            avatarColor: speakingRoom.players[currentUid]?.avatarColor || 'CORAL',
            actorUid: currentUid,
          })
        );
        setSpeakingRoom({ ...speakingRoom, turns: nextTurns, players: nextPlayers, updatedAtMs: Date.now() });
      } catch (err) {
        toast(formatRoomErrorMessage(err, 'Could not submit speaking turn.'), 'error');
        return;
      }
    } else {
      const updated = nearbySync.submitSpeakingRoomTurn({
        roomCode: speakingRoom.roomCode,
        turn: turnPayload,
      });
      if (updated) setSpeakingRoom({ ...updated });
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
    await awardActivity({
      activityType: ActivityType.SPEAKING,
      title: `Live Speaking Room · ${roomChallenge.title}`,
      cefrLevel: roomChallenge.cefrLevel,
      score: evaluation.totalScore,
      xpDelta: 45,
      accuracyPct: evaluation.pronunciationScore,
      wordsPracticed: evaluation.wordCount,
      highCombo: evaluation.matchedTargetWords.length,
      roleplayCompleted: true,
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
        <div className="seg-switch" role="tablist" aria-label="Competition format">
          <button
            type="button"
            role="tab"
            aria-selected={arenaMode === 'DUEL'}
            className={`seg-btn ${arenaMode === 'DUEL' ? 'active' : ''}`}
            onClick={() => {
              stopMicIfActive();
              setArenaMode('DUEL');
            }}
          >
            Pass-and-Play Duel (2–4 Players)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={arenaMode === 'ROOM'}
            className={`seg-btn ${arenaMode === 'ROOM' ? 'active' : ''}`}
            onClick={() => {
              stopMicIfActive();
              setArenaMode('ROOM');
            }}
          >
            Live PIN Speaking Room
          </button>
        </div>

        <div className="row-wrap" style={{ gap: 6 }}>
          {(profile.pronunciationStreak || 0) > 0 ? (
            <span className="badge-pill card-soft-amber mono">
              🔥 {profile.pronunciationStreak} Pron. Streak
            </span>
          ) : null}
          <button
            type="button"
            className={`chip ${showArabicCue ? 'selected' : ''}`}
            onClick={() => setShowArabicCue((v) => !v)}
          >
            {showArabicCue ? 'Arabic Cue On' : 'Arabic Cue Off'}
          </button>
        </div>
      </div>

      {/* ========================= PASS-AND-PLAY DUEL ========================= */}
      {arenaMode === 'DUEL' ? (
        <div className="stack-md">
          {duelPhase === 'SETUP' ? (
            <div className="stack-md">
              {/* Players Roster Setup */}
              <section className="card stack-md">
                <div className="row-between row-wrap">
                  <div className="stack-xs" style={{ gap: 2 }}>
                    <h2 className="card-title" style={{ margin: 0 }}>
                      1. Competing Speakers ({players.length}/4)
                    </h2>
                    <span className="xs muted">
                      Enter 2 to 4 players to battle round by round with fresh scenarios every turn
                    </span>
                  </div>
                  {players.length < 4 ? (
                    <button
                      type="button"
                      className="btn btn-soft btn-sm"
                      onClick={handleAddPlayer}
                      data-testid="add-speaker-btn"
                    >
                      + Add Player
                    </button>
                  ) : null}
                </div>

                <div className="grid-2">
                  {players.map((pl, idx) => (
                    <div key={pl.id} className="row" style={{ gap: 8 }}>
                      <span
                        aria-hidden="true"
                        style={{
                          width: 14,
                          height: 14,
                          borderRadius: '50%',
                          background: pl.accentColor,
                          flexShrink: 0,
                        }}
                      />
                      <input
                        type="text"
                        dir="auto"
                        className="field flex-1"
                        value={pl.name}
                        onChange={(e) =>
                          setPlayers((prev) =>
                            prev.map((item) =>
                              item.id === pl.id ? { ...item, name: e.target.value } : item
                            )
                          )
                        }
                        aria-label={`Speaker ${idx + 1} name`}
                        placeholder={`Speaker ${idx + 1}`}
                        maxLength={28}
                      />
                      {players.length > 2 ? (
                        <button
                          type="button"
                          className="btn-icon"
                          aria-label={`Remove ${pl.name}`}
                          onClick={() => handleRemovePlayer(pl.id)}
                        >
                          ✕
                        </button>
                      ) : null}
                    </div>
                  ))}
                </div>

                {/* Topic Filters & Match Rules */}
                <div className="grid-2">
                  <div className="stack-xs">
                    <span className="field-label">Topic &amp; Scenario Filter</span>
                    <div className="select-row">
                      <select
                        className="field"
                        aria-label="Speaking CEFR filter"
                        value={cefrFilter}
                        onChange={(e) => {
                          const next = e.target.value;
                          setCefrFilter(next);
                          rollChallenge(next, categoryFilter);
                        }}
                      >
                        <option value="ALL">All CEFR Levels</option>
                        {CEFR_LEVELS.map((lvl) => (
                          <option key={lvl} value={lvl}>
                            Level {lvl}
                          </option>
                        ))}
                      </select>
                      <select
                        className="field"
                        aria-label="Speaking scenario category"
                        value={categoryFilter}
                        onChange={(e) => {
                          const next = e.target.value;
                          setCategoryFilter(next);
                          rollChallenge(cefrFilter, next);
                        }}
                      >
                        {(Object.keys(CATEGORY_LABELS) as Array<SpeakingChallengeCategory | 'ALL'>).map(
                          (cat) => (
                            <option key={cat} value={cat}>
                              {CATEGORY_LABELS[cat]}
                            </option>
                          )
                        )}
                      </select>
                    </div>
                  </div>

                  <div className="stack-xs">
                    <span className="field-label">Rounds &amp; Turn Timer</span>
                    <div className="row-wrap">
                      {[1, 2, 3].map((r) => (
                        <button
                          key={r}
                          type="button"
                          className={`chip ${totalRounds === r ? 'selected' : ''}`}
                          onClick={() => setTotalRounds(r)}
                        >
                          {r} {r === 1 ? 'Round' : 'Rounds'}
                        </button>
                      ))}
                      {[30, 45, 60].map((sec) => (
                        <button
                          key={sec}
                          type="button"
                          className={`chip ${turnSec === sec ? 'selected' : ''}`}
                          onClick={() => setTurnSec(sec)}
                        >
                          {sec}s
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="row-between row-wrap">
                  <div className="row-wrap">
                    <button
                      type="button"
                      className={`chip ${freshTopicEachTurn ? 'selected' : ''}`}
                      onClick={() => setFreshTopicEachTurn(true)}
                    >
                      Fresh Topic Each Turn
                    </button>
                    <button
                      type="button"
                      className={`chip ${!freshTopicEachTurn ? 'selected' : ''}`}
                      onClick={() => setFreshTopicEachTurn(false)}
                    >
                      Same Topic Head-to-Head
                    </button>
                  </div>
                </div>
              </section>

              {/* Preview Random Topic & Scenario Card */}
              <section className="card card-soft-primary stack-sm" data-testid="random-topic-card">
                <div className="row-between row-wrap">
                  <div className="stack-xs" style={{ gap: 2 }}>
                    <span className="xs muted" style={{ fontWeight: 800 }}>
                      RANDOM TOPIC &amp; SCENARIO PREVIEW · {CATEGORY_LABELS[currentChallenge.category]}
                    </span>
                    <h3 className="section-title" style={{ margin: 0 }}>
                      {currentChallenge.title}
                    </h3>
                  </div>
                  <div className="row">
                    <CefrBadge level={currentChallenge.cefrLevel} />
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => rollChallenge()}
                      data-testid="roll-random-topic-btn"
                    >
                      🎲 Roll New Topic
                    </button>
                  </div>
                </div>
                <p className="small" style={{ margin: 0, fontWeight: 600 }}>
                  {currentChallenge.topicPrompt}
                </p>
                <div className="card card-soft-amber small" style={{ padding: 12, fontWeight: 700 }}>
                  {currentChallenge.scenarioTwist}
                </div>
                {showArabicCue ? (
                  <p className="small muted arabic-text" dir="rtl" style={{ margin: 0 }}>
                    {currentChallenge.arabicCue}
                  </p>
                ) : null}
                <div className="stack-xs">
                  <span className="xs muted" style={{ fontWeight: 700 }}>
                    Target Pronunciation Words (tap to toggle or listen before starting):
                  </span>
                  <div className="target-word-grid">
                    {currentChallenge.targetWords.map((w) => {
                      const isSelected = selectedTargetWords.includes(w);
                      return (
                        <div
                          key={w}
                          className={`target-word-item ${isSelected ? 'is-selected' : 'is-muted'}`}
                        >
                          <button
                            type="button"
                            className="target-word-toggle"
                            aria-pressed={isSelected}
                            onClick={() => toggleTargetWord(w, setSelectedTargetWords)}
                          >
                            <span>{isSelected ? '✓' : '+'}</span>
                            <span>{w}</span>
                          </button>
                          <button
                            type="button"
                            className="target-word-tts"
                            aria-label={`Hear pronunciation of ${w}`}
                            onClick={() => ttsSpeaker.speak(w, { lang: 'en-US', rate: 0.95 })}
                          >
                            🔊
                          </button>
                          <button
                            type="button"
                            className="target-word-replay-slow"
                            aria-label={`Hear slow pronunciation of ${w}`}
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

              <button
                type="button"
                className="btn btn-primary btn-lg"
                onClick={handleStartDuel}
                data-testid="start-speaking-duel-btn"
              >
                ▶ Start Speaking Competition
              </button>
            </div>
          ) : null}

          {/* ACTIVE TURN STAGE */}
          {duelPhase === 'TURN' ? (
            <div className="stack-md">
              <div className="speaker-turn-banner row-between row-wrap">
                <div className="stack-xs" style={{ gap: 2 }}>
                  <span className="xs" style={{ opacity: 0.86, fontWeight: 800 }}>
                    ROUND {roundNumber} OF {totalRounds} · SPEAKER {playerTurnIdx + 1} OF {players.length}
                  </span>
                  <h2 className="display-title" style={{ color: '#FFFFFF', margin: 0 }}>
                    {activePlayer.name}&apos;s Turn
                  </h2>
                </div>
                <div className="row" style={{ gap: 10 }}>
                  <span
                    className="mono tabular-nums"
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
                    className="btn btn-sm"
                    style={{
                      background: 'rgba(255,255,255,0.22)',
                      color: '#FFFFFF',
                      border: '1px solid rgba(255,255,255,0.4)',
                    }}
                    onClick={() => setTimerRunning((r) => !r)}
                  >
                    {timerRunning ? '⏸ Pause' : '▶ Timer'}
                  </button>
                </div>
              </div>

              {/* Random Topic & Scenario Card */}
              <section className="card stack-sm" data-testid="active-speaking-prompt">
                <div className="row-between row-wrap">
                  <div className="stack-xs" style={{ gap: 2 }}>
                    <span className="xs muted" style={{ fontWeight: 800 }}>
                      {CATEGORY_LABELS[currentChallenge.category]} · {currentChallenge.cefrLevel}
                    </span>
                    <h3 className="section-title" style={{ margin: 0 }}>
                      {currentChallenge.title}
                    </h3>
                  </div>
                  <div className="row-wrap">
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() =>
                        ttsSpeaker.speak(`${currentChallenge.topicPrompt} ${currentChallenge.scenarioTwist}`)
                      }
                    >
                      🔊 Listen
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => {
                        rollChallenge();
                        setTranscript('');
                      }}
                      data-testid="reroll-turn-scenario-btn"
                    >
                      🎲 Re-roll Scenario
                    </button>
                  </div>
                </div>

                <p style={{ margin: 0, fontWeight: 600 }}>{currentChallenge.topicPrompt}</p>
                <div className="card card-soft-amber small" style={{ padding: 12, fontWeight: 700 }}>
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
                    <span className="xs muted" style={{ fontWeight: 700 }}>
                      Target Words to Validate ({duelLiveAnalysis.matchedCount}/{duelLiveAnalysis.selectedWords.length} matched
                      {duelLiveAnalysis.closeCount > 0 ? ` · ${duelLiveAnalysis.closeCount} close` : ''}):
                    </span>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      style={{ minHeight: 30, padding: '2px 8px' }}
                      onClick={() => setSelectedTargetWords(currentChallenge.targetWords)}
                    >
                      Select All
                    </button>
                  </div>
                  <div className="target-word-grid" data-testid="target-words-selector">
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
                            aria-label={`Pronounce ${w}`}
                            onClick={() => ttsSpeaker.speak(w, { lang: 'en-US', rate: 0.95 })}
                          >
                            🔊
                          </button>
                          <button
                            type="button"
                            className="target-word-replay-slow"
                            aria-label={`Pronounce ${w} slowly`}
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
                    <h3 className="card-title" style={{ margin: 0 }}>
                      🎙️ Real-Time Voice-to-Text Pronunciation Lab
                    </h3>
                    <span className="xs muted">
                      {listening
                        ? 'Web Speech API actively capturing & validating pronunciation live'
                        : speechEngineSupported
                        ? 'Web Speech API ready — tap Start Microphone or type to run live validation'
                        : 'Live speech validation ready — type or dictate to score pronunciation in real time'}
                    </span>
                  </div>
                  <div className="row-wrap" style={{ gap: 6 }}>
                    <span className={`badge-pill ${listening ? 'card-soft-secondary' : 'card-soft-primary'} mono`}>
                      {listening ? '● LIVE MIC' : speechEngineSupported ? 'WEB SPEECH API' : 'INSTANT ANALYZER'}
                    </span>
                  </div>
                </div>

                <div className="row-between row-wrap">
                  <span className="xs muted" style={{ fontWeight: 700 }}>
                    Milestone Goal:
                  </span>
                  <div className="row-wrap" style={{ gap: 6 }}>
                    {SPEAKING_GOAL_OPTIONS.map((goalOpt) => (
                      <button
                        key={goalOpt}
                        type="button"
                        className={`chip ${milestoneGoal === goalOpt ? 'selected' : ''}`}
                        onClick={() => {
                          sfx.playClick();
                          setMilestoneGoal(goalOpt);
                        }}
                        data-testid={`speaking-goal-${goalOpt}`}
                      >
                        {GOAL_TIER_LABELS[goalOpt] || `${goalOpt} Words`}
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
                      <span className="xs muted">Pronunciation</span>
                      <strong
                        className="section-title mono tabular-nums"
                        data-testid="live-pronunciation-pct"
                      >
                        {duelLiveAnalysis.pronunciationAccuracyPct}%
                      </strong>
                    </div>
                    <div className="kpi-cell" style={{ background: 'var(--surface)' }}>
                      <span className="xs muted">Words Validated</span>
                      <strong
                        className="section-title mono tabular-nums"
                        data-testid="live-words-validated"
                      >
                        {duelLiveAnalysis.matchedCount}/{duelLiveAnalysis.selectedWords.length}
                      </strong>
                    </div>
                    <div className="kpi-cell" style={{ background: 'var(--surface)' }}>
                      <span className="xs muted">Fluency Pace</span>
                      <strong className="section-title mono tabular-nums">
                        {duelLiveAnalysis.wpm} WPM
                      </strong>
                    </div>
                    <div className="kpi-cell" style={{ background: 'var(--surface)' }}>
                      <span className="xs muted">Projected Score</span>
                      <strong
                        className="section-title mono tabular-nums"
                        data-testid="live-projected-score"
                      >
                        {duelLiveAnalysis.projectedScore}/100
                      </strong>
                    </div>
                  </div>

                  <div className="stack-xs">
                    <div className="row-between">
                      <span className="xs muted" style={{ fontWeight: 700 }}>
                        Pronunciation Match Meter
                      </span>
                      <span className="xs mono tabular-nums muted">
                        {duelLiveAnalysis.speechConfidencePct !== null
                          ? `ASR Confidence ${duelLiveAnalysis.speechConfidencePct}%`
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
                        INTERIM CAPTURE:{' '}
                      </span>
                      <span>{speechSnapshot.interimText}</span>
                    </div>
                  ) : null}

                  <div className="small" style={{ fontWeight: 600 }} data-testid="live-coach-cue">
                    💡 {duelLiveAnalysis.liveCoachCue}
                  </div>

                  {duelLiveAnalysis.matchedCount >= milestoneGoal ? (
                    <div className="lab-milestone-banner" data-testid="duel-lab-milestone-banner">
                      <span className="small" style={{ fontWeight: 800 }}>
                        {duelLiveAnalysis.matchedCount}/{milestoneGoal} Target Words Matched —{' '}
                        {getSpeakingMilestoneTier(milestoneGoal, duelLiveAnalysis.pronunciationAccuracyPct)} Milestone!
                      </span>
                      <button
                        type="button"
                        className="btn btn-mint btn-sm whitespace-nowrap shrink-0"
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
                        View Celebration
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
                  placeholder={`Speak into your microphone or type ${activePlayer.name}'s response...`}
                  aria-label="Speaking competition transcript"
                  data-testid="speaking-transcript-input"
                />
                <div className="row-between row-wrap">
                  <button
                    type="button"
                    className={`btn ${listening ? 'btn-secondary' : 'btn-outline'}`}
                    onClick={() => void toggleMic(setTranscript, transcript)}
                  >
                    {listening ? '⏹ Stop Microphone' : '🎤 Start Microphone'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={handleSubmitTurn}
                    data-testid="submit-speaking-turn-btn"
                  >
                    Submit &amp; Score Turn →
                  </button>
                </div>
              </section>
            </div>
          ) : null}

          {/* TURN REVIEW */}
          {duelPhase === 'REVIEW' && lastTurnEval ? (
            <section className="card stack-md" data-testid="speaking-turn-review">
              <div className="row-between row-wrap">
                <div className="stack-xs" style={{ gap: 2 }}>
                  <span className="xs muted" style={{ fontWeight: 800 }}>
                    ROUND {roundNumber} TURN RESULT
                  </span>
                  <h2 className="display-title" style={{ margin: 0 }}>
                    {activePlayer.name} scored {lastTurnEval.totalScore}/100
                  </h2>
                </div>
                <span className="badge-pill card-soft-mint mono tabular-nums">
                  {lastTurnEval.wordCount} words · {lastTurnEval.wpm} WPM · {lastTurnEval.pronunciationScore}% pron.
                </span>
              </div>

              <div className="kpi-strip">
                <div className="kpi-cell">
                  <span className="xs muted">Pronunciation</span>
                  <strong className="section-title mono tabular-nums">
                    {lastTurnEval.pronunciationScore}%
                  </strong>
                </div>
                <div className="kpi-cell">
                  <span className="xs muted">Clarity &amp; Flow</span>
                  <strong className="section-title mono tabular-nums">
                    {lastTurnEval.clarityScore}/40
                  </strong>
                </div>
                <div className="kpi-cell">
                  <span className="xs muted">Scenario &amp; Twist</span>
                  <strong className="section-title mono tabular-nums">
                    {lastTurnEval.scenarioScore}/35
                  </strong>
                </div>
                <div className="kpi-cell">
                  <span className="xs muted">Bonus Words</span>
                  <strong className="section-title mono tabular-nums">
                    {lastTurnEval.vocabBonusScore}/25
                  </strong>
                </div>
              </div>

              {/* Word-by-word pronunciation breakdown */}
              <div className="stack-xs">
                <span className="xs muted" style={{ fontWeight: 700 }}>
                  Selected Target Word Validation:
                </span>
                <div className="target-word-grid">
                  {lastTurnEval.wordValidations.map((wv) => (
                    <span
                      key={wv.word}
                      className={`target-word-token ${wv.status === 'MATCHED' ? 'hit' : ''}`}
                      style={
                        wv.status === 'CLOSE'
                          ? {
                              background: 'var(--accent-soft)',
                              color: 'var(--on-accent-soft)',
                              borderColor: '#D89E00',
                            }
                          : undefined
                      }
                    >
                      {wv.status === 'MATCHED'
                        ? `✓ ${wv.word} (${wv.similarityPct}%)`
                        : wv.status === 'CLOSE'
                        ? `~ ${wv.word} (heard "${wv.heardAs}")`
                        : `○ ${wv.word}`}
                    </span>
                  ))}
                </div>
              </div>

              <div className="card card-soft-mint stack-xs" style={{ padding: 14 }}>
                <strong className="small">{lastTurnEval.feedbackSummary}</strong>
                <span className="xs muted">{lastTurnEval.coachTip}</span>
              </div>

              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void handleAdvanceTurn()}
                data-testid="next-speaker-btn"
              >
                {playerTurnIdx + 1 < players.length
                  ? `Next Speaker: ${players[playerTurnIdx + 1].name} →`
                  : roundNumber < totalRounds
                  ? `Start Round ${roundNumber + 1} →`
                  : '🏆 Reveal Final Podium'}
              </button>
            </section>
          ) : null}

          {/* FINAL PODIUM */}
          {duelPhase === 'PODIUM' ? (
            <section
              className="card stack-md"
              style={{ alignItems: 'center', textAlign: 'center' }}
              data-testid="speaking-podium"
            >
              <TrophyCanvas size={108} />
              <div className="stack-xs">
                <span className="xs muted" style={{ fontWeight: 800 }}>
                  SPEAKING COMPETITION CHAMPION
                </span>
                <h2 className="display-title" style={{ margin: 0 }}>
                  {standings[0]?.playerName} Wins!
                </h2>
                <span className="small muted">
                  Total {standings[0]?.totalScore} pts · Best turn {standings[0]?.bestTurnScore}/100 · +65 Club XP earned
                </span>
              </div>

              <div className="row-wrap">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    setDuelPhase('SETUP');
                    rollChallenge();
                  }}
                >
                  🔁 New Speaking Competition
                </button>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => navigate('leaderboard')}
                >
                  🏆 View Hall of Fame
                </button>
              </div>
            </section>
          ) : null}

          {/* Live Standings Table (shown once duel starts) */}
          {duelPhase !== 'SETUP' ? (
            <section className="card stack-sm" aria-label="Competition standings">
              <div className="row-between">
                <h3 className="card-title" style={{ margin: 0 }}>
                  Live Competition Standings
                </h3>
                <span className="xs muted tabular-nums">
                  {turns.length} turn(s) scored
                </span>
              </div>
              <div className="stack-xs">
                {standings.map((st) => (
                  <div key={st.playerId} className="reveal-lb-row">
                    <div className="row" style={{ minWidth: 0 }}>
                      <span className="reveal-lb-rank">#{st.rank}</span>
                      <span
                        aria-hidden="true"
                        style={{
                          width: 12,
                          height: 12,
                          borderRadius: '50%',
                          background: st.accentColor,
                          flexShrink: 0,
                        }}
                      />
                      <div className="stack-xs" style={{ gap: 1 }}>
                        <strong className="small">{st.playerName}</strong>
                        <span className="xs muted tabular-nums">
                          {st.turnsPlayed} turn(s) · Best {st.bestTurnScore}/100 · {st.bonusWordsMatched} bonus words
                        </span>
                      </div>
                    </div>
                    <strong className="mono tabular-nums">{st.totalScore} pts</strong>
                  </div>
                ))}
              </div>
            </section>
          ) : null}
        </div>
      ) : null}

      {/* ========================= LIVE PIN SPEAKING ROOM ========================= */}
      {arenaMode === 'ROOM' ? (
        <div className="stack-md">
          {!speakingRoom ? (
            <div className="grid-2">
              <section className="card card-soft-primary stack-sm">
                <h2 className="card-title" style={{ margin: 0 }}>
                  Host a Live Speaking Room
                </h2>
                <p className="small muted" style={{ margin: 0 }}>
                  Generate a 6-character PIN so friends in nearby tabs or across cloud devices can speak on the same rolled scenario and compare live scores.
                </p>
                <div className="row-wrap" style={{ gap: 6 }}>
                  <button
                    type="button"
                    className={`chip ${roomModeChoice === 'LOCAL' ? 'selected' : ''}`}
                    onClick={() => setRoomModeChoice('LOCAL')}
                  >
                    📡 Local Cross-Tab
                  </button>
                  <button
                    type="button"
                    className={`chip ${roomModeChoice === 'CLOUD' ? 'selected' : ''}`}
                    onClick={() => setRoomModeChoice('CLOUD')}
                  >
                    ☁️ Cloud Cross-Device
                  </button>
                </div>
                <div className="select-row">
                  <select
                    className="field"
                    aria-label="Room CEFR filter"
                    value={cefrFilter}
                    onChange={(e) => setCefrFilter(e.target.value)}
                  >
                    <option value="ALL">All CEFR Levels</option>
                    {CEFR_LEVELS.map((lvl) => (
                      <option key={lvl} value={lvl}>
                        Level {lvl}
                      </option>
                    ))}
                  </select>
                  <select
                    className="field"
                    aria-label="Room topic category"
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                  >
                    {(Object.keys(CATEGORY_LABELS) as Array<SpeakingChallengeCategory | 'ALL'>).map(
                      (cat) => (
                        <option key={cat} value={cat}>
                          {CATEGORY_LABELS[cat]}
                        </option>
                      )
                    )}
                  </select>
                </div>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={creatingRoom}
                  onClick={() => void handleCreateSpeakingRoom()}
                  data-testid="create-speaking-room-btn"
                >
                  {creatingRoom
                    ? 'Creating Room...'
                    : roomModeChoice === 'CLOUD'
                    ? '☁️ Create Cloud Room PIN'
                    : '🎙️ Create Local Room PIN'}
                </button>
              </section>

              <form onSubmit={(e) => void handleJoinSpeakingRoom(e)} className="card stack-sm">
                <h2 className="card-title" style={{ margin: 0 }}>
                  Join by Room PIN
                </h2>
                <p className="small muted" style={{ margin: 0 }}>
                  Enter the host&apos;s 6-character PIN to compete from another browser tab or cloud account.
                </p>
                <input
                  type="text"
                  className="field mono"
                  value={pinInput}
                  onChange={(e) =>
                    setPinInput(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))
                  }
                  placeholder="ENTER 6-CHAR PIN"
                  maxLength={6}
                  style={{ letterSpacing: '0.12em', fontWeight: 800 }}
                />
                <button type="submit" className="btn btn-mint" disabled={joiningRoom}>
                  {joiningRoom ? 'Joining...' : 'Join Speaking Room →'}
                </button>

                {(() => {
                  const discoverableSpeaking = filterActiveCloudRooms(cloudSpeakingRooms, ['FINISHED']);
                  if (discoverableSpeaking.length === 0) return null;
                  return (
                    <div className="stack-xs" data-testid="speaking-open-rooms-list" style={{ marginTop: 4 }}>
                      <span className="xs muted" style={{ fontWeight: 700 }}>
                        🟢 Open Cloud Speaking Rooms ({discoverableSpeaking.length}):
                      </span>
                      <div className="row-wrap" style={{ gap: 6 }}>
                        {discoverableSpeaking.slice(0, 6).map((rm) => (
                          <button
                            key={rm.roomCode}
                            type="button"
                            className="chip"
                            disabled={joiningRoom}
                            onClick={() => void joinRoomByCode(rm.roomCode, 'CLOUD')}
                          >
                            🎙️ <span className="mono">{rm.roomCode}</span> · {rm.hostName} ({Object.keys(rm.players || {}).length})
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })()}
              </form>
            </div>
          ) : (
            <div className="stack-md">
              <div className="host-pin-hero">
                <div className="stack-xs" style={{ gap: 2 }}>
                  <span className="xs" style={{ opacity: 0.85, fontWeight: 800 }}>
                    {speakingRoomMode === 'CLOUD' ? '☁️ CLOUD' : '📡 LOCAL'} SPEAKING ROOM · ROUND {speakingRoom.roundNumber} · {Object.keys(speakingRoom.players).length} PLAYER(S)
                  </span>
                  <h2 className="section-title" style={{ margin: 0, color: '#FFFFFF' }}>
                    {roomChallenge.title}
                  </h2>
                </div>
                <div className="row-wrap">
                  <div className="host-pin-code">{speakingRoom.roomCode}</div>
                  {speakingRoomMode === 'LOCAL' && speakingRoom.hostUid === currentUid ? (
                    <button
                      type="button"
                      className="btn btn-mint btn-sm"
                      disabled={bridgingCloud}
                      onClick={() => void handleConnectSpeakingRoomToCloud()}
                      data-testid="speaking-connect-cloud-btn"
                    >
                      {bridgingCloud ? 'Connecting...' : '☁️ Connect to Cloud'}
                    </button>
                  ) : null}
                  {speakingRoom.hostUid === currentUid ? (
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{
                        background: 'rgba(255,255,255,0.22)',
                        color: '#FFFFFF',
                        border: '1px solid rgba(255,255,255,0.38)',
                      }}
                      onClick={async () => {
                        const next = pickRandomSpeakingChallenge({
                          cefrFilter: speakingRoom.cefrFilter,
                          categoryFilter: speakingRoom.categoryFilter,
                          excludeIds: [roomChallenge.id],
                        });
                        const nextRound = speakingRoom.roundNumber + 1;
                        if (speakingRoomMode === 'CLOUD') {
                          try {
                            await firebaseClient.updateCloudSpeakingRoom(speakingRoom.roomCode, {
                              challengeId: next.id,
                              roundNumber: nextRound,
                            });
                            setSpeakingRoom({
                              ...speakingRoom,
                              challengeId: next.id,
                              roundNumber: nextRound,
                              updatedAtMs: Date.now(),
                            });
                          } catch (err) {
                            toast(formatRoomErrorMessage(err, 'Could not advance speaking round.'), 'error');
                            return;
                          }
                        } else {
                          const updated = nearbySync.rollSpeakingRoomChallenge({
                            roomCode: speakingRoom.roomCode,
                            challengeId: next.id,
                            nextRound,
                          });
                          if (updated) setSpeakingRoom({ ...updated });
                        }
                        setRoomBookmark({
                          kind: 'SPEAKING',
                          mode: speakingRoomMode,
                          roomCode: speakingRoom.roomCode,
                          title: next.title,
                          isHost: speakingRoom.hostUid === currentUid,
                          updatedAtMs: Date.now(),
                        });
                        setRoomTranscript('');
                        setRoomLastEval(null);
                        setSpeechSnapshot({
                          ...EMPTY_SPEECH_SNAPSHOT,
                          speechApiSupported: isSpeechRecognitionAvailable(),
                        });
                        sfx.playClick();
                      }}
                    >
                      🎲 Next Round Topic
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="btn btn-danger-soft btn-sm"
                    onClick={async () => {
                      stopMicIfActive();
                      const code = speakingRoom.roomCode;
                      const isHostOfSpeaking = speakingRoom.hostUid === currentUid;
                      markRoomClosed(closedSpeakingCodesRef.current, code);
                      setRoomBookmark(null);
                      setSpeakingRoom(null);
                      try {
                        if (speakingRoomMode === 'CLOUD') {
                          if (isHostOfSpeaking) {
                            await firebaseClient.deleteCloudSpeakingRoom(code);
                          } else {
                            await firebaseClient.leaveCloudSpeakingPlayer({
                              roomCode: code,
                              actorUid: currentUid,
                            });
                          }
                        } else {
                          nearbySync.leaveSpeakingRoom({
                            roomCode: code,
                            playerUid: currentUid,
                          });
                        }
                      } catch {
                        // Room already exited & marked closed locally
                      }
                    }}
                  >
                    Leave Room
                  </button>
                </div>
              </div>

              {speakingRoomMode === 'LOCAL' &&
              speakingRoom.hostUid !== currentUid &&
              speakingRoom.bridgedCloudPin ? (
                <div className="cloud-bridge-banner">
                  <span className="small" style={{ fontWeight: 700 }}>
                    ☁️ Host upgraded this Speaking Room to Cloud (<span className="mono">{speakingRoom.bridgedCloudPin}</span>)!
                  </span>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => void joinRoomByCode(speakingRoom.bridgedCloudPin || speakingRoom.roomCode, 'CLOUD')}
                  >
                    Switch to Cloud Room →
                  </button>
                </div>
              ) : null}

              <div className="host-stage-grid">
                <div className="stack-md">
                  <section className="card stack-sm">
                    <div className="row-between row-wrap">
                      <span className="xs muted" style={{ fontWeight: 800 }}>
                        {CATEGORY_LABELS[roomChallenge.category]} · {roomChallenge.cefrLevel}
                      </span>
                      <CefrBadge level={roomChallenge.cefrLevel} />
                    </div>
                    <p style={{ margin: 0, fontWeight: 600 }}>{roomChallenge.topicPrompt}</p>
                    <div className="card card-soft-amber small" style={{ padding: 12, fontWeight: 700 }}>
                      {roomChallenge.scenarioTwist}
                    </div>
                    {showArabicCue ? (
                      <p className="small muted arabic-text" dir="rtl" style={{ margin: 0 }}>
                        {roomChallenge.arabicCue}
                      </p>
                    ) : null}

                    <div className="target-word-grid">
                      {roomChallenge.targetWords.map((w) => {
                        const isSelected = (roomSelectedWords.length ? roomSelectedWords : roomChallenge.targetWords).includes(w);
                        const validation = roomValidationByWord.get(w);
                        const statusClass =
                          isSelected && validation ? `status-${validation.status}` : '';
                        return (
                          <div
                            key={w}
                            className={`target-word-item ${isSelected ? 'is-selected' : 'is-muted'} ${statusClass}`}
                          >
                            <button
                              type="button"
                              className="target-word-toggle"
                              aria-pressed={isSelected}
                              onClick={() => toggleTargetWord(w, setRoomSelectedWords)}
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
                            </button>
                            <button
                              type="button"
                              className="target-word-tts"
                              aria-label={`Pronounce ${w}`}
                              onClick={() => ttsSpeaker.speak(w, { lang: 'en-US', rate: 0.95 })}
                            >
                              🔊
                            </button>
                            <button
                              type="button"
                              className="target-word-replay-slow"
                              aria-label={`Pronounce ${w} slowly`}
                              onClick={() => ttsSpeaker.speak(w, { lang: 'en-US', rate: 0.72 })}
                            >
                              🐢 0.72x
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </section>

                  <section className="card stack-sm">
                    <div className="row-between row-wrap">
                      <span className="xs muted" style={{ fontWeight: 700 }}>
                        Milestone Goal:
                      </span>
                      <div className="row-wrap" style={{ gap: 6 }}>
                        {SPEAKING_GOAL_OPTIONS.map((goalOpt) => (
                          <button
                            key={goalOpt}
                            type="button"
                            className={`chip ${milestoneGoal === goalOpt ? 'selected' : ''}`}
                            onClick={() => {
                              sfx.playClick();
                              setMilestoneGoal(goalOpt);
                            }}
                          >
                            {GOAL_TIER_LABELS[goalOpt] || `${goalOpt} Words`}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="voice-waveform" aria-hidden="true">
                      {micBands.map((band, idx) => {
                        const effective = listening ? Math.max(0.14, band) : roomTranscript.trim() ? 0.22 + ((idx % 3) * 0.14) : 0.14 + ((idx % 2) * 0.08);
                        return (
                          <div
                            key={idx}
                            className="voice-wave-bar"
                            style={{ height: `${Math.max(4, Math.round(effective * 24))}px` }}
                          />
                        );
                      })}
                    </div>

                    <div className="pronunciation-lab">
                      <div className="kpi-strip">
                        <div className="kpi-cell" style={{ background: 'var(--surface)' }}>
                          <span className="xs muted">Pronunciation</span>
                          <strong className="section-title mono tabular-nums">
                            {roomLiveAnalysis.pronunciationAccuracyPct}%
                          </strong>
                        </div>
                        <div className="kpi-cell" style={{ background: 'var(--surface)' }}>
                          <span className="xs muted">Target Hit</span>
                          <strong className="section-title mono tabular-nums">
                            {roomLiveAnalysis.matchedCount}/{roomLiveAnalysis.selectedWords.length}
                          </strong>
                        </div>
                        <div className="kpi-cell" style={{ background: 'var(--surface)' }}>
                          <span className="xs muted">Pace</span>
                          <strong className="section-title mono tabular-nums">
                            {roomLiveAnalysis.wpm} WPM
                          </strong>
                        </div>
                        <div className="kpi-cell" style={{ background: 'var(--surface)' }}>
                          <span className="xs muted">Projected</span>
                          <strong className="section-title mono tabular-nums">
                            {roomLiveAnalysis.projectedScore}/100
                          </strong>
                        </div>
                      </div>
                      <span className="xs" style={{ fontWeight: 600 }}>
                        💡 {roomLiveAnalysis.liveCoachCue}
                      </span>

                      {roomLiveAnalysis.matchedCount >= milestoneGoal ? (
                        <div className="lab-milestone-banner" data-testid="room-lab-milestone-banner">
                          <span className="small" style={{ fontWeight: 800 }}>
                            {roomLiveAnalysis.matchedCount}/{milestoneGoal} Target Words Matched —{' '}
                            {getSpeakingMilestoneTier(milestoneGoal, roomLiveAnalysis.pronunciationAccuracyPct)} Milestone!
                          </span>
                          <button
                            type="button"
                            className="btn btn-mint btn-sm whitespace-nowrap shrink-0"
                            onClick={() => {
                              triggerConfetti('MILESTONE');
                              setMilestoneModal({
                                mode: 'ROOM',
                                summary: buildSpeakingMilestoneSummary(
                                  roomLiveAnalysis,
                                  profile.displayName || 'Speaker',
                                  milestoneGoal
                                ),
                              });
                            }}
                          >
                            View Celebration
                          </button>
                        </div>
                      ) : null}
                    </div>

                    <textarea
                      dir="auto"
                      className="field"
                      rows={4}
                      value={roomTranscript}
                      onChange={(e) => setRoomTranscript(e.target.value)}
                      placeholder="Speak into your mic or type your competitive response..."
                      aria-label="Live room spoken response"
                    />
                    <div className="row-between row-wrap">
                      <button
                        type="button"
                        className={`btn ${listening ? 'btn-secondary' : 'btn-outline'}`}
                        onClick={() => void toggleMic(setRoomTranscript, roomTranscript)}
                      >
                        {listening ? '⏹ Stop Microphone' : '🎤 Start Microphone'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={() => void handleSubmitRoomTurn()}
                      >
                        Submit Turn (+45 XP)
                      </button>
                    </div>

                    {roomLastEval ? (
                      <div className="card card-soft-mint stack-xs" style={{ padding: 12 }}>
                        <strong>
                          Scored {roomLastEval.totalScore}/100 · {roomLastEval.pronunciationScore}% pronunciation ({roomLastEval.wordCount} words)
                        </strong>
                        <span className="xs muted">{roomLastEval.feedbackSummary}</span>
                        <span className="xs muted">{roomLastEval.coachTip}</span>
                      </div>
                    ) : null}
                  </section>
                </div>

                <aside className="card stack-sm">
                  <h3 className="card-title" style={{ margin: 0 }}>
                    Live Room Leaderboard
                  </h3>
                  {roomPlayersSorted.map((pl, idx) => (
                    <div key={pl.playerUid} className="reveal-lb-row">
                      <div className="row" style={{ minWidth: 0 }}>
                        <span className="reveal-lb-rank">#{idx + 1}</span>
                        <div className="stack-xs" style={{ gap: 1 }}>
                          <strong className="small">{pl.nickname}</strong>
                          <span className="xs muted tabular-nums">
                            {pl.turnsPlayed} turn(s) · Best {pl.bestTurnScore}/100
                          </span>
                        </div>
                      </div>
                      <strong className="mono tabular-nums">{pl.totalScore} pts</strong>
                    </div>
                  ))}
                </aside>
              </div>
            </div>
          )}

          {cloudPromptAction ? (
            <div className="cloud-bridge-banner" data-testid="speaking-cloud-signin-banner">
              <span className="small" style={{ fontWeight: 700 }}>
                ☁️ Sign in with Google to host or connect Speaking Rooms across Cloud devices.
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
                      if (cloudPromptAction === 'HOST') {
                        await createRoomInMode('CLOUD');
                      } else if (cloudPromptAction === 'BRIDGE' && speakingRoom) {
                        await handleConnectSpeakingRoomToCloud(true);
                      } else if (cloudPromptAction === 'JOIN' && pinInput.trim().length === 6) {
                        await joinRoomByCode(pinInput.trim().toUpperCase(), 'CLOUD');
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
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => setCloudPromptAction(null)}
                >
                  Dismiss
                </button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      <SpeakingMilestoneModal
        open={Boolean(milestoneModal)}
        summary={milestoneModal?.summary || null}
        pronunciationStreak={profile.pronunciationStreak || 0}
        submitLabel={
          milestoneModal?.mode === 'ROOM' ? 'Submit Turn (+45 XP)' : 'Submit & Score Turn →'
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
