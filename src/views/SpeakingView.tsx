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
import { firebaseClient } from '../services/firebaseClient';
import { applySpeakingTurnScoreUpdate } from '../utils/gameScoreTransactions';
import { useSoundEffects } from '../hooks/useSoundEffects';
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
  getSpeakingCategoryLabel,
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
    activeRoomBookmark,
    setRoomBookmark,
    uiLanguage,
    isArabic,
    tr,
  } = useApp();
  const { playEvent } = useSoundEffects();

  const goalTierLabels: Record<number, string> = {
    3: tr('3 · Bronze', '3 · برونز'),
    5: tr('5 · Silver', '5 · فضّة'),
    8: tr('8 · Gold', '8 · ذهب'),
  };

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
    { id: 'spk_p1', name: profile.displayName || (isArabic ? 'اللاعب 1' : 'Player 1'), accentColor: PLAYER_COLORS[0] },
    { id: 'spk_p2', name: isArabic ? 'المتحدّي 2' : 'Challenger 2', accentColor: PLAYER_COLORS[1] },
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

  useEffect(() => {
    return () => {
      speechCtrlRef.current?.stop();
      ttsSpeaker.stop();
    };
  }, []);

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
      return firebaseClient.subscribeCloudSpeakingRoom(code, (room) => {
        if (!room) {
          setSpeakingRoom(null);
          setRoomBookmark(null);
        } else {
          setSpeakingRoom(room);
        }
      });
    }
    return nearbySync.subscribe((evt) => {
      if (evt.type === 'SPEAKING_ROOM_UPDATED' && evt.roomCode === code) {
        setSpeakingRoom(nearbySync.getSpeakingRoom(code));
      }
    });
  }, [setRoomBookmark, speakingRoom?.roomCode, speakingRoomMode]);

  // Restore bookmarked Speaking Room on mount if still active
  const attemptedBookmarkRef = useRef<string>('');
  useEffect(() => {
    if (speakingRoom || !activeRoomBookmark || activeRoomBookmark.kind !== 'SPEAKING') return;
    const key = `${activeRoomBookmark.mode}:${activeRoomBookmark.roomCode}`;
    if (attemptedBookmarkRef.current === key) return;
    attemptedBookmarkRef.current = key;

    const restore = async () => {
      if (activeRoomBookmark.mode === 'LOCAL') {
        const local = nearbySync.getSpeakingRoom(activeRoomBookmark.roomCode);
        if (local) {
          const joined = nearbySync.joinSpeakingRoom({
            roomCode: local.roomCode,
            playerUid: currentUid,
            nickname: profile.displayName || 'Speaker',
            avatarColor: 'CORAL',
          });
          setSpeakingRoomMode('LOCAL');
          setSpeakingRoom(joined);
          setArenaMode('ROOM');
          return;
        }
      } else if (!isOfflineMode) {
        try {
          const cloud = await firebaseClient.joinCloudSpeakingRoom({
            roomCode: activeRoomBookmark.roomCode,
            nickname: profile.displayName || 'Speaker',
            avatarColor: 'CORAL',
          });
          setSpeakingRoomMode('CLOUD');
          setSpeakingRoom(cloud);
          setArenaMode('ROOM');
          return;
        } catch {
          // Room ended
        }
      }
      setRoomBookmark(null);
    };
    void restore();
  }, [activeRoomBookmark, currentUid, isOfflineMode, profile.displayName, setRoomBookmark, speakingRoom]);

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

  useEffect(() => {
    if (arenaMode === 'ROOM' && speakingRoom?.paused) {
      if (listening) {
        speechCtrlRef.current?.stop();
        setListening(false);
        setMicBands(new Array(10).fill(0.08));
      }
    }
  }, [arenaMode, listening, speakingRoom?.paused]);

  const toggleMic = async (
    targetSetter: React.Dispatch<React.SetStateAction<string>>,
    currentVal: string
  ) => {
    if (arenaMode === 'ROOM' && speakingRoom?.paused) {
      toast(tr('Speaking room is paused by the host.', 'غرفة الحكي موقّفة مؤقتاً من المضيف.'), 'info');
      return;
    }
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
            tr(
              'Keep at least 1 target word selected for pronunciation validation.',
              'خلّي كلمة وحدة عالأقل محدّدة لتقييم النطق.'
            ),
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
        name: isArabic ? `المتحدّي ${idx + 1}` : `Challenger ${idx + 1}`,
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
      name: p.name.trim() || (isArabic ? `اللاعب ${i + 1}` : `Player ${i + 1}`),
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
      lang: uiLanguage,
    });
  }, [
    currentChallenge,
    transcript,
    turnSec,
    timeLeftSec,
    selectedTargetWords,
    speechSnapshot.confidenceSamples,
    speechSnapshot.interimText,
    uiLanguage,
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
      lang: uiLanguage,
    });
    if (evaluation.wordCount === 0) {
      toast(
        tr(
          'Speak into the mic or type your spoken response first!',
          'احكي بالمايك أو اكتب جوابك بالإنگليزي أوّل!'
        ),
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
    setLastTurnEval(evaluation);
    setDuelPhase('REVIEW');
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
    triggerConfetti();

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
      toast(
        tr('Speaking Competition saved to Leaderboard! +65 XP', 'اتسجّل تحدّي الحكي بلوحة الصدارة! +65 XP'),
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
      lang: uiLanguage,
    });
  }, [
    roomChallenge,
    roomTranscript,
    speakingRoom?.turnDurationSec,
    turnSec,
    roomSelectedWords,
    speechSnapshot.confidenceSamples,
    speechSnapshot.interimText,
    uiLanguage,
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
        summary: buildSpeakingMilestoneSummary(duelLiveAnalysis, activePlayer.name, milestoneGoal, uiLanguage),
      });
      triggerConfetti();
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
    uiLanguage,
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
          profile.displayName || tr('Speaker', 'المتحدّث'),
          milestoneGoal,
          uiLanguage
        ),
      });
      triggerConfetti();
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
    tr,
    triggerConfetti,
    uiLanguage,
  ]);

  const handleCreateSpeakingRoom = async () => {
    setCreatingRoom(true);
    const firstChallenge = pickRandomSpeakingChallenge({
      cefrFilter,
      categoryFilter,
      excludeIds: usedChallengeIds,
    });
    const usedMode: 'LOCAL' | 'CLOUD' =
      roomModeChoice === 'CLOUD' && !isOfflineMode ? 'CLOUD' : 'LOCAL';
    try {
      const created =
        usedMode === 'CLOUD'
          ? await firebaseClient.createCloudSpeakingRoom({
              hostName: profile.displayName || 'Host',
              avatarColor: 'INDIGO',
              challengeId: firstChallenge.id,
              cefrFilter,
              categoryFilter,
              totalRounds,
              turnDurationSec: turnSec,
            })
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
      celebratedMilestoneKeysRef.current.clear();
      setSpeakingRoomMode(usedMode);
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
        mode: usedMode,
        roomCode: created.roomCode,
        title: firstChallenge.title,
        updatedAtMs: Date.now(),
      });
      playEvent('buzzer-press');
      toast(
        isArabic
          ? `انفتحت غرفة الحكي ${created.roomCode} (${usedMode === 'CLOUD' ? 'لايف عالسحابة' : 'محلّي بين التبويبات'})!`
          : `Speaking Room ${created.roomCode} created (${usedMode === 'CLOUD' ? 'Cloud Live' : 'Local Cross-Tab'})!`,
        'info'
      );
    } catch (err) {
      toast(err instanceof Error ? err.message : tr('Unable to create speaking room.', 'ما قدرنا نعمل غرفة الحكي.'), 'error');
    } finally {
      setCreatingRoom(false);
    }
  };

  const handleJoinSpeakingRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = pinInput.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (clean.length !== 6) {
      toast(tr('Enter a 6-character Speaking Room PIN.', 'اكتب رمز غرفة الحكي من 6 خانات.'), 'error');
      return;
    }
    setJoiningRoom(true);
    try {
      const hasLocal = Boolean(nearbySync.getSpeakingRoom(clean));
      let joined: LocalSpeakingRoom;
      let joinedMode: 'LOCAL' | 'CLOUD' = 'LOCAL';
      if (hasLocal || isOfflineMode) {
        joined = nearbySync.joinSpeakingRoom({
          roomCode: clean,
          playerUid: currentUid,
          nickname: profile.displayName || 'Speaker',
          avatarColor: 'CORAL',
        });
      } else {
        joined = await firebaseClient.joinCloudSpeakingRoom({
          roomCode: clean,
          nickname: profile.displayName || 'Speaker',
          avatarColor: 'CORAL',
        });
        joinedMode = 'CLOUD';
      }
      celebratedMilestoneKeysRef.current.clear();
      setSpeakingRoomMode(joinedMode);
      setSpeakingRoom(joined);
      setRoomTranscript('');
      setRoomLastEval(null);
      setSpeechSnapshot({
        ...EMPTY_SPEECH_SNAPSHOT,
        speechApiSupported: isSpeechRecognitionAvailable(),
      });
      setRoomBookmark({
        kind: 'SPEAKING',
        mode: joinedMode,
        roomCode: clean,
        title:
          SPEAKING_COMPETITION_CHALLENGES.find((c) => c.id === joined.challengeId)?.title ||
          'Speaking Room',
        updatedAtMs: Date.now(),
      });
      playEvent('answer-reveal');
    } catch (err) {
      toast(err instanceof Error ? err.message : tr('Room not found.', 'الغرفة مو موجودة أو خلصت.'), 'error');
    } finally {
      setJoiningRoom(false);
    }
  };

  const handleSubmitRoomTurn = async () => {
    if (!speakingRoom) return;
    if (speakingRoom.paused) {
      toast(tr('Speaking room is paused by the host.', 'غرفة الحكي موقّفة مؤقتاً من المضيف.'), 'info');
      return;
    }
    stopMicIfActive();
    const evaluation = evaluateSpeakingTurn({
      challenge: roomChallenge,
      transcript: roomTranscript,
      durationSec: speakingRoom.turnDurationSec,
      selectedTargetWords: roomSelectedWords.length ? roomSelectedWords : roomChallenge.targetWords,
      confidenceSamples: speechSnapshot.confidenceSamples,
      lang: uiLanguage,
    });
    if (evaluation.wordCount === 0) {
      toast(tr('Speak or type your response before submitting!', 'احكي أو اكتب جوابك قبل ما تبعت!'), 'error');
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
      const nick = profile.displayName || 'Speaker';
      const avatarColor = speakingRoom.players?.[currentUid]?.avatarColor || 'INDIGO';
      const optimistic = applySpeakingTurnScoreUpdate(speakingRoom, {
        playerUid: currentUid,
        nickname: nick,
        avatarColor,
        turn: turnPayload,
      });
      setSpeakingRoom({
        ...speakingRoom,
        turns: optimistic.turns,
        players: optimistic.players,
        updatedAtMs: Date.now(),
      });
      const committed = await firebaseClient.recordCloudSpeakingTurnTransaction({
        roomCode: speakingRoom.roomCode,
        nickname: nick,
        avatarColor,
        turn: turnPayload,
      });
      if (committed) {
        setSpeakingRoom((prev) =>
          prev && prev.roomCode === speakingRoom.roomCode
            ? {
                ...prev,
                turns: committed.turns,
                players: committed.players,
                updatedAtMs: Date.now(),
              }
            : prev
        );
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
          <h1 className="display-title" style={{ margin: 0 }}>
            🗣️ {tr('Speaking Competitions', 'تحدّيات الحكي والمنافسة')}
          </h1>
          <span className="small muted">
            {tr(
              'Real-time Web Speech pronunciation validation, dynamic twists & head-to-head arena scoring',
              'فحص نطق فوري بالمايك، سيناريوهات متجدّدة بمفاجآت، ونقاط تنافس مباشر'
            )}
          </span>
        </div>
        <div className="row-wrap">
          <button
            type="button"
            className="btn btn-soft btn-sm"
            onClick={() => {
              stopMicIfActive();
              navigate('voice');
            }}
            data-testid="speaking-to-voice-btn"
          >
            🎧 {tr('Voice Training', 'تدريب النطق')}
          </button>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => navigate('roleplay')}
          >
            🎙️ {tr('Roleplay Stage', 'مسرح الحوار')}
          </button>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => navigate('home')}>
            {tr('← Home', '→ الرئيسية')}
          </button>
        </div>
      </div>

      {/* Arena Mode Switcher */}
      <div className="row-between row-wrap">
        <div className="seg-switch" role="tablist" aria-label={tr('Competition format', 'نوع المنافسة')}>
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
            {tr('Pass-and-Play Duel (2–4 Players)', 'دور بدور (2–4 لاعبين)')}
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
            {tr('Live PIN Speaking Room', 'غرفة حكي مباشرة برمز')}
          </button>
        </div>

        <div className="row-wrap" style={{ gap: 6 }}>
          {(profile.pronunciationStreak || 0) > 0 ? (
            <span className="badge-pill card-soft-amber mono">
              🔥 {profile.pronunciationStreak} {tr('Pron. Streak', 'سلسلة نطق')}
            </span>
          ) : null}
          <button
            type="button"
            className={`chip ${showArabicCue ? 'selected' : ''}`}
            onClick={() => setShowArabicCue((v) => !v)}
          >
            {showArabicCue ? tr('Arabic Cue On', 'التلميح العربي شغّال') : tr('Arabic Cue Off', 'التلميح العربي مطفي')}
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
                      {tr(`1. Competing Speakers (${players.length}/4)`, `1. المتحدّين (${players.length}/4)`)}
                    </h2>
                    <span className="xs muted">
                      {tr(
                        'Enter 2 to 4 players to battle round by round with fresh scenarios every turn',
                        'سجّل من 2 لـ 4 لاعبين لتتنافسوا جولة ورا جولة بمواقف متجدّدة بكل دور'
                      )}
                    </span>
                  </div>
                  {players.length < 4 ? (
                    <button
                      type="button"
                      className="btn btn-soft btn-sm"
                      onClick={handleAddPlayer}
                      data-testid="add-speaker-btn"
                    >
                      {tr('+ Add Player', '+ زيد لاعب')}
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
                        aria-label={tr(`Speaker ${idx + 1} name`, `اسم المتحدّث ${idx + 1}`)}
                        placeholder={tr(`Speaker ${idx + 1}`, `المتحدّث ${idx + 1}`)}
                        maxLength={28}
                      />
                      {players.length > 2 ? (
                        <button
                          type="button"
                          className="btn-icon"
                          aria-label={tr(`Remove ${pl.name}`, `حذف ${pl.name}`)}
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
                    <span className="field-label">{tr('Topic & Scenario Filter', 'فلتر المواضيع والسيناريو')}</span>
                    <div className="select-row">
                      <select
                        className="field"
                        aria-label={tr('Speaking CEFR filter', 'فلتر مستوى CEFR')}
                        value={cefrFilter}
                        onChange={(e) => {
                          const next = e.target.value;
                          setCefrFilter(next);
                          rollChallenge(next, categoryFilter);
                        }}
                      >
                        <option value="ALL">{tr('All CEFR Levels', 'كل المستويات')}</option>
                        {CEFR_LEVELS.map((lvl) => (
                          <option key={lvl} value={lvl}>
                            {tr(`Level ${lvl}`, `المستوى ${lvl}`)}
                          </option>
                        ))}
                      </select>
                      <select
                        className="field"
                        aria-label={tr('Speaking scenario category', 'تصنيف سيناريو الحكي')}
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
                              {getSpeakingCategoryLabel(cat, uiLanguage)}
                            </option>
                          )
                        )}
                      </select>
                    </div>
                  </div>

                  <div className="stack-xs">
                    <span className="field-label">{tr('Rounds & Turn Timer', 'الجولات ومؤقّت الدور')}</span>
                    <div className="row-wrap">
                      {[1, 2, 3].map((r) => (
                        <button
                          key={r}
                          type="button"
                          className={`chip ${totalRounds === r ? 'selected' : ''}`}
                          onClick={() => setTotalRounds(r)}
                        >
                          {isArabic ? (r === 1 ? 'جولة وحدة' : `${r} جولات`) : `${r} ${r === 1 ? 'Round' : 'Rounds'}`}
                        </button>
                      ))}
                      {[30, 45, 60].map((sec) => (
                        <button
                          key={sec}
                          type="button"
                          className={`chip ${turnSec === sec ? 'selected' : ''}`}
                          onClick={() => setTurnSec(sec)}
                        >
                          {isArabic ? `${sec}ث` : `${sec}s`}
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
                      {tr('Fresh Topic Each Turn', 'موضوع جديد لكل دور')}
                    </button>
                    <button
                      type="button"
                      className={`chip ${!freshTopicEachTurn ? 'selected' : ''}`}
                      onClick={() => setFreshTopicEachTurn(false)}
                    >
                      {tr('Same Topic Head-to-Head', 'نفس الموضوع وجهاً لوجه')}
                    </button>
                  </div>
                </div>
              </section>

              {/* Preview Random Topic & Scenario Card */}
              <section className="card card-soft-primary stack-sm" data-testid="random-topic-card">
                <div className="row-between row-wrap">
                  <div className="stack-xs" style={{ gap: 2 }}>
                    <span className="xs muted" style={{ fontWeight: 800 }}>
                      {tr('RANDOM TOPIC & SCENARIO PREVIEW', 'معاينة موضوع وسيناريو عشوائي')} · {getSpeakingCategoryLabel(currentChallenge.category, uiLanguage)}
                    </span>
                    <h3 className="section-title ltr-text" dir="ltr" style={{ margin: 0 }}>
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
                      🎲 {tr('Roll New Topic', 'بدّل الموضوع')}
                    </button>
                  </div>
                </div>
                <p className="small ltr-text" dir="ltr" style={{ margin: 0, fontWeight: 600 }}>
                  {currentChallenge.topicPrompt}
                </p>
                <div className="card card-soft-amber small ltr-text" dir="ltr" style={{ padding: 12, fontWeight: 700 }}>
                  {currentChallenge.scenarioTwist}
                </div>
                {showArabicCue ? (
                  <p className="small muted arabic-text" dir="rtl" style={{ margin: 0 }}>
                    {currentChallenge.arabicCue}
                  </p>
                ) : null}
                <div className="stack-xs">
                  <span className="xs muted" style={{ fontWeight: 700 }}>
                    {tr(
                      'Target Pronunciation Words (tap to toggle or listen before starting):',
                      'الكلمات المطلوبة للنطق (اكبس لتحديدها أو سماعها قبل ما تبلّش):'
                    )}
                  </span>
                  <div className="target-word-grid" dir="ltr">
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
                            aria-label={tr(`Hear pronunciation of ${w}`, `اسمع نطق ${w}`)}
                            onClick={() => ttsSpeaker.speak(w, { lang: 'en-US', rate: 0.95 })}
                          >
                            🔊
                          </button>
                          <button
                            type="button"
                            className="target-word-replay-slow"
                            aria-label={tr(`Hear slow pronunciation of ${w}`, `اسمع نطق ${w} عالبطيء`)}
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
                ▶ {tr('Start Speaking Competition', 'بلّش تحدّي الحكي')}
              </button>
            </div>
          ) : null}

          {/* ACTIVE TURN STAGE */}
          {duelPhase === 'TURN' ? (
            <div className="stack-md">
              <div className="speaker-turn-banner row-between row-wrap">
                <div className="stack-xs" style={{ gap: 2 }}>
                  <span className="xs" style={{ opacity: 0.86, fontWeight: 800 }}>
                    {isArabic
                      ? `الجولة ${roundNumber} من ${totalRounds} · المتحدّث ${playerTurnIdx + 1} من ${players.length}`
                      : `ROUND ${roundNumber} OF ${totalRounds} · SPEAKER ${playerTurnIdx + 1} OF ${players.length}`}
                  </span>
                  <h2 className="display-title" style={{ color: '#FFFFFF', margin: 0 }}>
                    {isArabic ? `دور ${activePlayer.name}` : `${activePlayer.name}'s Turn`}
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
                    {isArabic ? `${timeLeftSec}ث` : `${timeLeftSec}s`}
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
                    {timerRunning ? tr('⏸ Pause', '⏸ وقّف') : tr('▶ Timer', '▶ شغّل المؤقّت')}
                  </button>
                </div>
              </div>

              {/* Random Topic & Scenario Card */}
              <section className="card stack-sm" data-testid="active-speaking-prompt">
                <div className="row-between row-wrap">
                  <div className="stack-xs" style={{ gap: 2 }}>
                    <span className="xs muted" style={{ fontWeight: 800 }}>
                      {getSpeakingCategoryLabel(currentChallenge.category, uiLanguage)} · {currentChallenge.cefrLevel}
                    </span>
                    <h3 className="section-title ltr-text" dir="ltr" style={{ margin: 0 }}>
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
                      🔊 {tr('Listen', 'اسمع')}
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
                      🎲 {tr('Re-roll Scenario', 'بدّل السيناريو')}
                    </button>
                  </div>
                </div>

                <p className="ltr-text" dir="ltr" style={{ margin: 0, fontWeight: 600 }}>{currentChallenge.topicPrompt}</p>
                <div className="card card-soft-amber small ltr-text" dir="ltr" style={{ padding: 12, fontWeight: 700 }}>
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
                      {isArabic
                        ? `الكلمات المطلوب تقييمها (${duelLiveAnalysis.matchedCount}/${duelLiveAnalysis.selectedWords.length} مطابقة${
                            duelLiveAnalysis.closeCount > 0 ? ` · ${duelLiveAnalysis.closeCount} قريبة` : ''
                          }):`
                        : `Target Words to Validate (${duelLiveAnalysis.matchedCount}/${duelLiveAnalysis.selectedWords.length} matched${
                            duelLiveAnalysis.closeCount > 0 ? ` · ${duelLiveAnalysis.closeCount} close` : ''
                          }):`}
                    </span>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      style={{ minHeight: 30, padding: '2px 8px' }}
                      onClick={() => setSelectedTargetWords(currentChallenge.targetWords)}
                    >
                      {tr('Select All', 'تحديد الكل')}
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
                            aria-label={tr(`Pronounce ${w}`, `اسمع نطق ${w}`)}
                            onClick={() => ttsSpeaker.speak(w, { lang: 'en-US', rate: 0.95 })}
                          >
                            🔊
                          </button>
                          <button
                            type="button"
                            className="target-word-replay-slow"
                            aria-label={tr(`Pronounce ${w} slowly`, `اسمع نطق ${w} عالبطيء`)}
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
                      🎙️ {tr('Real-Time Voice-to-Text Pronunciation Lab', 'مختبر النطق الفوري بالمايك')}
                    </h3>
                    <span className="xs muted">
                      {listening
                        ? tr(
                            'Web Speech API actively capturing & validating pronunciation live',
                            'المايك عم يلقط صوتك ويقيّم نطقك مباشرةً'
                          )
                        : speechEngineSupported
                        ? tr(
                            'Web Speech API ready — tap Start Microphone or type to run live validation',
                            'محرّك النطق جاهز — اكبس شغّل المايك أو اكتب لتشوف التقييم فوراً'
                          )
                        : tr(
                            'Live speech validation ready — type or dictate to score pronunciation in real time',
                            'التقييم الفوري جاهز — اكتب أو احكي لتاخد نتيجة نطقك لحظة بلحظة'
                          )}
                    </span>
                  </div>
                  <div className="row-wrap" style={{ gap: 6 }}>
                    <span className={`badge-pill ${listening ? 'card-soft-secondary' : 'card-soft-primary'} mono`}>
                      {listening
                        ? tr('● LIVE MIC', '● مايك شغّال')
                        : speechEngineSupported
                        ? tr('WEB SPEECH API', 'صوت ← نص')
                        : tr('INSTANT ANALYZER', 'محلّل فوري')}
                    </span>
                  </div>
                </div>

                <div className="row-between row-wrap">
                  <span className="xs muted" style={{ fontWeight: 700 }}>
                    {tr('Milestone Goal:', 'هدف التحدّي:')}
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
                        {goalTierLabels[goalOpt] || `${goalOpt} ${tr('Words', 'كلمات')}`}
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
                      <span className="xs muted">{tr('Pronunciation', 'النطق')}</span>
                      <strong
                        className="section-title mono tabular-nums"
                        data-testid="live-pronunciation-pct"
                      >
                        {duelLiveAnalysis.pronunciationAccuracyPct}%
                      </strong>
                    </div>
                    <div className="kpi-cell" style={{ background: 'var(--surface)' }}>
                      <span className="xs muted">{tr('Words Validated', 'كلمات مطابقة')}</span>
                      <strong
                        className="section-title mono tabular-nums"
                        data-testid="live-words-validated"
                      >
                        {duelLiveAnalysis.matchedCount}/{duelLiveAnalysis.selectedWords.length}
                      </strong>
                    </div>
                    <div className="kpi-cell" style={{ background: 'var(--surface)' }}>
                      <span className="xs muted">{tr('Fluency Pace', 'سرعة الحكي')}</span>
                      <strong className="section-title mono tabular-nums">
                        {duelLiveAnalysis.wpm} WPM
                      </strong>
                    </div>
                    <div className="kpi-cell" style={{ background: 'var(--surface)' }}>
                      <span className="xs muted">{tr('Projected Score', 'النتيجة المتوقّعة')}</span>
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
                        {tr('Pronunciation Match Meter', 'مؤشّر مطابقة النطق')}
                      </span>
                      <span className="xs mono tabular-nums muted">
                        {duelLiveAnalysis.speechConfidencePct !== null
                          ? tr(
                              `ASR Confidence ${duelLiveAnalysis.speechConfidencePct}%`,
                              `دقّة الالتقاط ${duelLiveAnalysis.speechConfidencePct}%`
                            )
                          : tr(
                              `${duelLiveAnalysis.wordCount} words captured`,
                              `انلقط ${duelLiveAnalysis.wordCount} كلمة`
                            )}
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
                        {tr('INTERIM CAPTURE:', 'التقاط مباشر:')}{' '}
                      </span>
                      <bdi dir="ltr">{speechSnapshot.interimText}</bdi>
                    </div>
                  ) : null}

                  <div className="small" style={{ fontWeight: 600 }} data-testid="live-coach-cue">
                    💡 {duelLiveAnalysis.liveCoachCue}
                  </div>

                  {duelLiveAnalysis.matchedCount >= milestoneGoal ? (
                    <div className="lab-milestone-banner" data-testid="duel-lab-milestone-banner">
                      <span className="small" style={{ fontWeight: 800 }}>
                        {isArabic
                          ? `اتطابقت ${duelLiveAnalysis.matchedCount}/${milestoneGoal} كلمات مطلوبة — إنجاز ${
                              getSpeakingMilestoneTier(milestoneGoal, duelLiveAnalysis.pronunciationAccuracyPct) === 'GOLD'
                                ? 'الذهب'
                                : getSpeakingMilestoneTier(milestoneGoal, duelLiveAnalysis.pronunciationAccuracyPct) === 'SILVER'
                                ? 'الفضّة'
                                : 'البرونز'
                            }!`
                          : `${duelLiveAnalysis.matchedCount}/${milestoneGoal} Target Words Matched — ${getSpeakingMilestoneTier(
                              milestoneGoal,
                              duelLiveAnalysis.pronunciationAccuracyPct
                            )} Milestone!`}
                      </span>
                      <button
                        type="button"
                        className="btn btn-mint btn-sm whitespace-nowrap shrink-0"
                        onClick={() =>
                          setMilestoneModal({
                            mode: 'DUEL',
                            summary: buildSpeakingMilestoneSummary(
                              duelLiveAnalysis,
                              activePlayer.name,
                              milestoneGoal,
                              uiLanguage
                            ),
                          })
                        }
                      >
                        {tr('View Celebration', 'شوف الاحتفال')}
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
                      ? `احكي بالمايك أو اكتب جواب ${activePlayer.name} بالإنگليزي...`
                      : `Speak into your microphone or type ${activePlayer.name}'s response...`
                  }
                  aria-label={tr('Speaking competition transcript', 'نص مشاركة الحكي')}
                  data-testid="speaking-transcript-input"
                />
                <div className="row-between row-wrap">
                  <button
                    type="button"
                    className={`btn ${listening ? 'btn-secondary' : 'btn-outline'}`}
                    onClick={() => void toggleMic(setTranscript, transcript)}
                  >
                    {listening ? tr('⏹ Stop Microphone', '⏹ وقّف المايك') : tr('🎤 Start Microphone', '🎤 شغّل المايك')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={handleSubmitTurn}
                    data-testid="submit-speaking-turn-btn"
                  >
                    {tr('Submit & Score Turn →', 'اعتمد وقيّم الدور ←')}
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
                    {isArabic ? `نتيجة دور الجولة ${roundNumber}` : `ROUND ${roundNumber} TURN RESULT`}
                  </span>
                  <h2 className="display-title" style={{ margin: 0 }}>
                    {isArabic
                      ? `${activePlayer.name} جاب ${lastTurnEval.totalScore}/100`
                      : `${activePlayer.name} scored ${lastTurnEval.totalScore}/100`}
                  </h2>
                </div>
                <span className="badge-pill card-soft-mint mono tabular-nums">
                  {isArabic
                    ? `${lastTurnEval.wordCount} كلمة · ${lastTurnEval.wpm} WPM · ${lastTurnEval.pronunciationScore}% نطق`
                    : `${lastTurnEval.wordCount} words · ${lastTurnEval.wpm} WPM · ${lastTurnEval.pronunciationScore}% pron.`}
                </span>
              </div>

              <div className="kpi-strip">
                <div className="kpi-cell">
                  <span className="xs muted">{tr('Pronunciation', 'النطق')}</span>
                  <strong className="section-title mono tabular-nums">
                    {lastTurnEval.pronunciationScore}%
                  </strong>
                </div>
                <div className="kpi-cell">
                  <span className="xs muted">{tr('Clarity & Flow', 'الوضوح والسلاسة')}</span>
                  <strong className="section-title mono tabular-nums">
                    {lastTurnEval.clarityScore}/40
                  </strong>
                </div>
                <div className="kpi-cell">
                  <span className="xs muted">{tr('Scenario & Twist', 'السيناريو والمفاجأة')}</span>
                  <strong className="section-title mono tabular-nums">
                    {lastTurnEval.scenarioScore}/35
                  </strong>
                </div>
                <div className="kpi-cell">
                  <span className="xs muted">{tr('Bonus Words', 'كلمات البونص')}</span>
                  <strong className="section-title mono tabular-nums">
                    {lastTurnEval.vocabBonusScore}/25
                  </strong>
                </div>
              </div>

              {/* Word-by-word pronunciation breakdown */}
              <div className="stack-xs">
                <span className="xs muted" style={{ fontWeight: 700 }}>
                  {tr('Selected Target Word Validation:', 'تفاصيل تقييم الكلمات المطلوبة:')}
                </span>
                <div className="target-word-grid" dir="ltr">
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
                        ? `~ ${wv.word} (${tr(`heard "${wv.heardAs}"`, `انسمعت "${wv.heardAs}"`)})`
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
                  ? isArabic
                    ? `المتحدّث الجاي: ${players[playerTurnIdx + 1].name} ←`
                    : `Next Speaker: ${players[playerTurnIdx + 1].name} →`
                  : roundNumber < totalRounds
                  ? isArabic
                    ? `بلّش الجولة ${roundNumber + 1} ←`
                    : `Start Round ${roundNumber + 1} →`
                  : tr('🏆 Reveal Final Podium', '🏆 اكشف منصّة التتويج')}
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
                  {tr('SPEAKING COMPETITION CHAMPION', 'بطل تحدّي الحكي')}
                </span>
                <h2 className="display-title" style={{ margin: 0 }}>
                  {isArabic ? `${standings[0]?.playerName} فاز!` : `${standings[0]?.playerName} Wins!`}
                </h2>
                <span className="small muted">
                  {isArabic
                    ? `المجموع ${standings[0]?.totalScore} نقطة · أحسن جولة ${standings[0]?.bestTurnScore}/100 · كسبت +65 XP للنادي`
                    : `Total ${standings[0]?.totalScore} pts · Best turn ${standings[0]?.bestTurnScore}/100 · +65 Club XP earned`}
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
                  🔁 {tr('New Speaking Competition', 'تحدّي حكي جديد')}
                </button>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => navigate('leaderboard')}
                >
                  🏆 {tr('View Hall of Fame', 'شوف لوحة الصدارة')}
                </button>
              </div>
            </section>
          ) : null}

          {/* Live Standings Table (shown once duel starts) */}
          {duelPhase !== 'SETUP' ? (
            <section className="card stack-sm" aria-label={tr('Competition standings', 'ترتيب المنافسة')}>
              <div className="row-between">
                <h3 className="card-title" style={{ margin: 0 }}>
                  {tr('Live Competition Standings', 'الترتيب المباشر للمنافسة')}
                </h3>
                <span className="xs muted tabular-nums">
                  {isArabic ? `اتقيّمت ${turns.length} جولة` : `${turns.length} turn(s) scored`}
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
                          {isArabic
                            ? `${st.turnsPlayed} أدوار · أحسن ${st.bestTurnScore}/100 · ${st.bonusWordsMatched} كلمات بونص`
                            : `${st.turnsPlayed} turn(s) · Best ${st.bestTurnScore}/100 · ${st.bonusWordsMatched} bonus words`}
                        </span>
                      </div>
                    </div>
                    <strong className="mono tabular-nums">
                      {st.totalScore} {tr('pts', 'نقطة')}
                    </strong>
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
                  {tr('Host a Live Speaking Room', 'استضف غرفة حكي مباشرة')}
                </h2>
                <p className="small muted" style={{ margin: 0 }}>
                  {tr(
                    'Generate a 6-character PIN so friends in nearby tabs or across cloud devices can speak on the same rolled scenario and compare live scores.',
                    'طلّع رمز غرفة من 6 خانات ليقدروا رفقاتك بالتبويبات التانية أو الأجهزة البعيدة يحكوا بنفس السيناريو ويقارنوا نتائجهم لايف.'
                  )}
                </p>
                <div className="row-wrap" style={{ gap: 6 }}>
                  <button
                    type="button"
                    className={`chip ${roomModeChoice === 'LOCAL' || isOfflineMode ? 'selected' : ''}`}
                    onClick={() => setRoomModeChoice('LOCAL')}
                  >
                    📡 {tr('Local Cross-Tab', 'محلّي بين التبويبات')}
                  </button>
                  <button
                    type="button"
                    disabled={isOfflineMode}
                    className={`chip ${roomModeChoice === 'CLOUD' && !isOfflineMode ? 'selected' : ''}`}
                    onClick={() => setRoomModeChoice('CLOUD')}
                    title={
                      isOfflineMode
                        ? tr('Sign in with Google on Profile/Auth to host Cloud rooms', 'سجّل دخول بغوغل لتستضيف غرف أونلاين')
                        : undefined
                    }
                  >
                    ☁️ {tr('Cloud Cross-Device', 'سحابي بين الأجهزة')}
                  </button>
                </div>
                <div className="select-row">
                  <select
                    className="field"
                    aria-label={tr('Room CEFR filter', 'فلتر مستوى الغرفة')}
                    value={cefrFilter}
                    onChange={(e) => setCefrFilter(e.target.value)}
                  >
                    <option value="ALL">{tr('All CEFR Levels', 'كل المستويات')}</option>
                    {CEFR_LEVELS.map((lvl) => (
                      <option key={lvl} value={lvl}>
                        {tr(`Level ${lvl}`, `المستوى ${lvl}`)}
                      </option>
                    ))}
                  </select>
                  <select
                    className="field"
                    aria-label={tr('Room topic category', 'تصنيف موضوع الغرفة')}
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                  >
                    {(Object.keys(CATEGORY_LABELS) as Array<SpeakingChallengeCategory | 'ALL'>).map(
                      (cat) => (
                        <option key={cat} value={cat}>
                          {getSpeakingCategoryLabel(cat, uiLanguage)}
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
                    ? tr('Creating Room...', 'عم نفتح الغرفة...')
                    : tr('🎙️ Create Live Room PIN', '🎙️ افتح غرفة برمز مباشر')}
                </button>
              </section>

              <form onSubmit={(e) => void handleJoinSpeakingRoom(e)} className="card stack-sm">
                <h2 className="card-title" style={{ margin: 0 }}>
                  {tr('Join by Room PIN', 'فوت برمز الغرفة')}
                </h2>
                <p className="small muted" style={{ margin: 0 }}>
                  {tr(
                    "Enter the host's 6-character PIN to compete from another browser tab or cloud account.",
                    'اكتب رمز المضيف المؤلّف من 6 خانات لتتحدى من تبويب تاني أو حساب سحابي.'
                  )}
                </p>
                <input
                  type="text"
                  dir="ltr"
                  className="field mono"
                  value={pinInput}
                  onChange={(e) =>
                    setPinInput(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))
                  }
                  placeholder={tr('ENTER 6-CHAR PIN', 'رمز من 6 خانات')}
                  maxLength={6}
                  style={{ letterSpacing: '0.12em', fontWeight: 800 }}
                />
                <button type="submit" className="btn btn-mint" disabled={joiningRoom}>
                  {joiningRoom ? tr('Joining...', 'عم نفوت...') : tr('Join Speaking Room →', 'فوت عغرفة الحكي ←')}
                </button>
              </form>
            </div>
          ) : (
            <div className="stack-md">
              <div className="host-pin-hero">
                <div className="stack-xs host-pin-meta" style={{ gap: 2 }}>
                  <span className="xs" style={{ opacity: 0.85, fontWeight: 800 }}>
                    {speakingRoomMode === 'CLOUD' ? tr('☁️ CLOUD', '☁️ سحابي') : tr('📡 LOCAL', '📡 محلّي')}{' '}
                    {isArabic
                      ? `غرفة حكي · الجولة ${speakingRoom.roundNumber} · ${Object.keys(speakingRoom.players).length} لاعب`
                      : `SPEAKING ROOM · ROUND ${speakingRoom.roundNumber} · ${Object.keys(speakingRoom.players).length} PLAYER(S)`}
                  </span>
                  <h2 className="section-title ltr-text" dir="ltr" style={{ margin: 0, color: '#FFFFFF', overflowWrap: 'anywhere' }}>
                    {roomChallenge.title}
                  </h2>
                </div>
                <div className="host-pin-controls">
                  <div className="host-pin-code" dir="ltr">
                    <span className="host-pin-label">PIN</span>
                    <span>{speakingRoom.roomCode}</span>
                  </div>
                  <div className="host-pin-actions">
                    {speakingRoom.hostUid === currentUid ? (
                      <>
                        {speakingRoom.status !== 'FINISHED' ? (
                          <button
                            type="button"
                            className={`btn btn-sm ${speakingRoom.paused ? 'btn-mint' : ''}`}
                            data-testid="host-speaking-pause-btn"
                            style={
                              speakingRoom.paused
                                ? undefined
                                : {
                                    background: 'rgba(255,255,255,0.22)',
                                    color: '#FFFFFF',
                                    border: '1px solid rgba(255,255,255,0.38)',
                                  }
                            }
                            onClick={async () => {
                              const nextPaused = !speakingRoom.paused;
                              const nextPausedAtMs = nextPaused ? Date.now() : 0;
                              if (speakingRoomMode === 'CLOUD') {
                                setSpeakingRoom({
                                  ...speakingRoom,
                                  paused: nextPaused,
                                  pausedAtMs: nextPausedAtMs,
                                  updatedAtMs: Date.now(),
                                });
                                await firebaseClient.updateCloudSpeakingRoom(speakingRoom.roomCode, {
                                  paused: nextPaused,
                                  pausedAtMs: nextPausedAtMs,
                                });
                              } else {
                                const updated = nearbySync.toggleSpeakingRoomPause({
                                  roomCode: speakingRoom.roomCode,
                                  hostUid: currentUid,
                                  paused: nextPaused,
                                });
                                if (updated) setSpeakingRoom({ ...updated });
                              }
                              sfx.playClick();
                              toast(
                                nextPaused
                                  ? tr('⏸ Speaking room paused', '⏸ توقّفت غرفة الحكي مؤقتاً')
                                  : tr('▶ Speaking room resumed', '▶ رجعت غرفة الحكي شغّالة'),
                                'info'
                              );
                            }}
                          >
                            {speakingRoom.paused
                              ? tr('▶ Resume Room', '▶ كمّل الغرفة')
                              : tr('⏸ Pause Room', '⏸ وقّف الغرفة')}
                          </button>
                        ) : null}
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
                              await firebaseClient.updateCloudSpeakingRoom(speakingRoom.roomCode, {
                                challengeId: next.id,
                                roundNumber: nextRound,
                                paused: false,
                                pausedAtMs: 0,
                              });
                              setSpeakingRoom({
                                ...speakingRoom,
                                challengeId: next.id,
                                roundNumber: nextRound,
                                paused: false,
                                pausedAtMs: 0,
                                updatedAtMs: Date.now(),
                              });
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
                          🎲 {tr('Next Round Topic', 'موضوع جولة جديدة')}
                        </button>
                      </>
                    ) : null}
                    <button
                      type="button"
                      className="btn btn-danger-soft btn-sm"
                      onClick={async () => {
                        stopMicIfActive();
                        if (speakingRoomMode === 'CLOUD') {
                          if (speakingRoom.hostUid === currentUid) {
                            await firebaseClient.deleteCloudSpeakingRoom(speakingRoom.roomCode);
                          } else {
                            await firebaseClient.leaveCloudSpeakingPlayerTransaction(speakingRoom.roomCode);
                          }
                        } else {
                          nearbySync.leaveSpeakingRoom({
                            roomCode: speakingRoom.roomCode,
                            playerUid: currentUid,
                          });
                        }
                        setRoomBookmark(null);
                        setSpeakingRoom(null);
                      }}
                    >
                      {tr('Leave Room', 'اطلع من الغرفة')}
                    </button>
                  </div>
                </div>
              </div>

              {speakingRoom.paused ? (
                <div
                  className="card card-soft-amber small"
                  data-testid="speaking-paused-banner"
                  style={{ padding: 12, fontWeight: 700 }}
                >
                  ⏸{' '}
                  {isArabic
                    ? `غرفة الحكي موقّفة مؤقتاً من المضيف — المايك وتسليم المشاركات واقفين لحتّى يرجع ${speakingRoom.hostName} يشغّلها.`
                    : `Speaking Room Paused by Host — Microphone capture and turn submissions are paused until ${speakingRoom.hostName} resumes.`}
                </div>
              ) : null}

              <div className="host-stage-grid">
                <div className="stack-md">
                  <section className="card stack-sm">
                    <div className="row-between row-wrap">
                      <span className="xs muted" style={{ fontWeight: 800 }}>
                        {getSpeakingCategoryLabel(roomChallenge.category, uiLanguage)} · {roomChallenge.cefrLevel}
                      </span>
                      <CefrBadge level={roomChallenge.cefrLevel} />
                    </div>
                    <p className="ltr-text" dir="ltr" style={{ margin: 0, fontWeight: 600 }}>{roomChallenge.topicPrompt}</p>
                    <div className="card card-soft-amber small ltr-text" dir="ltr" style={{ padding: 12, fontWeight: 700 }}>
                      {roomChallenge.scenarioTwist}
                    </div>
                    {showArabicCue ? (
                      <p className="small muted arabic-text" dir="rtl" style={{ margin: 0 }}>
                        {roomChallenge.arabicCue}
                      </p>
                    ) : null}

                    <div className="target-word-grid" dir="ltr">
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
                              disabled={Boolean(speakingRoom.paused)}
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
                              aria-label={tr(`Pronounce ${w}`, `اسمع نطق ${w}`)}
                              onClick={() => ttsSpeaker.speak(w, { lang: 'en-US', rate: 0.95 })}
                            >
                              🔊
                            </button>
                            <button
                              type="button"
                              className="target-word-replay-slow"
                              aria-label={tr(`Pronounce ${w} slowly`, `اسمع نطق ${w} عالبطيء`)}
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
                        {tr('Milestone Goal:', 'هدف التحدّي:')}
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
                            {goalTierLabels[goalOpt] || `${goalOpt} ${tr('Words', 'كلمات')}`}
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
                          <span className="xs muted">{tr('Pronunciation', 'النطق')}</span>
                          <strong className="section-title mono tabular-nums">
                            {roomLiveAnalysis.pronunciationAccuracyPct}%
                          </strong>
                        </div>
                        <div className="kpi-cell" style={{ background: 'var(--surface)' }}>
                          <span className="xs muted">{tr('Target Hit', 'الكلمات المطابقة')}</span>
                          <strong className="section-title mono tabular-nums">
                            {roomLiveAnalysis.matchedCount}/{roomLiveAnalysis.selectedWords.length}
                          </strong>
                        </div>
                        <div className="kpi-cell" style={{ background: 'var(--surface)' }}>
                          <span className="xs muted">{tr('Pace', 'السرعة')}</span>
                          <strong className="section-title mono tabular-nums">
                            {roomLiveAnalysis.wpm} WPM
                          </strong>
                        </div>
                        <div className="kpi-cell" style={{ background: 'var(--surface)' }}>
                          <span className="xs muted">{tr('Projected', 'المتوقّعة')}</span>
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
                            {isArabic
                              ? `اتطابقت ${roomLiveAnalysis.matchedCount}/${milestoneGoal} كلمات مطلوبة — إنجاز ${
                                  getSpeakingMilestoneTier(milestoneGoal, roomLiveAnalysis.pronunciationAccuracyPct) === 'GOLD'
                                    ? 'الذهب'
                                    : getSpeakingMilestoneTier(milestoneGoal, roomLiveAnalysis.pronunciationAccuracyPct) === 'SILVER'
                                    ? 'الفضّة'
                                    : 'البرونز'
                                }!`
                              : `${roomLiveAnalysis.matchedCount}/${milestoneGoal} Target Words Matched — ${getSpeakingMilestoneTier(
                                  milestoneGoal,
                                  roomLiveAnalysis.pronunciationAccuracyPct
                                )} Milestone!`}
                          </span>
                          <button
                            type="button"
                            className="btn btn-mint btn-sm whitespace-nowrap shrink-0"
                            onClick={() =>
                              setMilestoneModal({
                                mode: 'ROOM',
                                summary: buildSpeakingMilestoneSummary(
                                  roomLiveAnalysis,
                                  profile.displayName || tr('Speaker', 'المتحدّث'),
                                  milestoneGoal,
                                  uiLanguage
                                ),
                              })
                            }
                          >
                            {tr('View Celebration', 'شوف الاحتفال')}
                          </button>
                        </div>
                      ) : null}
                    </div>

                    <textarea
                      dir="auto"
                      className="field"
                      rows={4}
                      disabled={Boolean(speakingRoom.paused)}
                      value={roomTranscript}
                      onChange={(e) => setRoomTranscript(e.target.value)}
                      placeholder={tr(
                        'Speak into your mic or type your competitive response...',
                        'احكي بالمايك أو اكتب جوابك بالإنگليزي...'
                      )}
                      aria-label={tr('Live room spoken response', 'مشاركة الحكي بالغرفة المباشرة')}
                    />
                    <div className="row-between row-wrap">
                      <button
                        type="button"
                        className={`btn ${listening ? 'btn-secondary' : 'btn-outline'}`}
                        disabled={Boolean(speakingRoom.paused)}
                        onClick={() => void toggleMic(setRoomTranscript, roomTranscript)}
                      >
                        {listening ? tr('⏹ Stop Microphone', '⏹ وقّف المايك') : tr('🎤 Start Microphone', '🎤 شغّل المايك')}
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={Boolean(speakingRoom.paused)}
                        onClick={() => void handleSubmitRoomTurn()}
                      >
                        {tr('Submit Turn (+45 XP)', 'ابعت الدور (+45 XP)')}
                      </button>
                    </div>

                    {roomLastEval ? (
                      <div className="card card-soft-mint stack-xs" style={{ padding: 12 }}>
                        <strong>
                          {isArabic
                            ? `جبت ${roomLastEval.totalScore}/100 · ${roomLastEval.pronunciationScore}% نطق (${roomLastEval.wordCount} كلمة)`
                            : `Scored ${roomLastEval.totalScore}/100 · ${roomLastEval.pronunciationScore}% pronunciation (${roomLastEval.wordCount} words)`}
                        </strong>
                        <span className="xs muted">{roomLastEval.feedbackSummary}</span>
                        <span className="xs muted">{roomLastEval.coachTip}</span>
                      </div>
                    ) : null}
                  </section>
                </div>

                <aside className="card stack-sm">
                  <h3 className="card-title" style={{ margin: 0 }}>
                    {tr('Live Room Leaderboard', 'ترتيب الغرفة المباشر')}
                  </h3>
                  {roomPlayersSorted.map((pl, idx) => (
                    <div key={pl.playerUid} className="reveal-lb-row">
                      <div className="row" style={{ minWidth: 0 }}>
                        <span className="reveal-lb-rank">#{idx + 1}</span>
                        <div className="stack-xs" style={{ gap: 1 }}>
                          <strong className="small">{pl.nickname}</strong>
                          <span className="xs muted tabular-nums">
                            {isArabic
                              ? `${pl.turnsPlayed} أدوار · أحسن ${pl.bestTurnScore}/100`
                              : `${pl.turnsPlayed} turn(s) · Best ${pl.bestTurnScore}/100`}
                          </span>
                        </div>
                      </div>
                      <strong className="mono tabular-nums">
                        {pl.totalScore} {tr('pts', 'نقطة')}
                      </strong>
                    </div>
                  ))}
                </aside>
              </div>
            </div>
          )}
        </div>
      ) : null}

      <SpeakingMilestoneModal
        open={Boolean(milestoneModal)}
        summary={milestoneModal?.summary || null}
        pronunciationStreak={profile.pronunciationStreak || 0}
        submitLabel={
          milestoneModal?.mode === 'ROOM'
            ? tr('Submit Turn (+45 XP)', 'ابعت الدور (+45 XP)')
            : tr('Submit & Score Turn →', 'اعتمد وقيّم الدور ←')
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
