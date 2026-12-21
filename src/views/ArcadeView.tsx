import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityType,
  DifficultyLevel,
} from '../types';
import { useApp } from '../context/AppContext';
import { useSound } from '../hooks/useSound';
import { useSoundEffects } from '../hooks/useSoundEffects';
import {
  ARABIC_ARCADE_WORDS,
  ARABIC_CRIME_SCIENCE_HISTORY_ROUNDS,
  ARABIC_VAULT_WORDS,
  CRIME_MYSTERY_CASES,
  CURATED_EVIDENCE_CARDS,
  CURATED_HEIST_CIPHERS,
  CURATED_ODD_CLUE_ROUNDS,
  WHEEL_SLICES,
  WheelSliceItem,
} from '../data/curatedContent';
import { WEEKLY_CURRICULUM } from '../data/weeklyCurriculum';
import {
  avatarColorForTag,
  DIFFICULTY_CONFIG,
} from '../utils/constants';
import {
  hasArabicChars,
  resolveTextDirection,
} from '../utils/gameLogic';
import {
  generateSolvableMazeTraps,
  shuffleAvoidingFirst,
  shuffleWithRng,
} from '../utils/randomization';
import { ttsSpeaker } from '../services/speechMedia';
import { isGenericVisitorName } from '../utils/visitorTracking';
import { SpinWheelCanvas, WordStageCanvas } from '../components/Canvas3D';
import { InGameChatModal } from '../components/InGameChatModal';
import { ArcadeTeamProgress } from '../components/ArcadeTeamProgress';
import { AnimatedArcadeCanvas, type CanvasWave } from '../components/arcade/AnimatedArcadeCanvas';
import { ArcadeCatalogSection } from '../components/arcade/ArcadeCatalogSection';
import { ArcadeHostLobbySection } from '../components/arcade/ArcadeHostLobbySection';
import { RoundRecapCard } from '../components/RoundRecapCard';
import { computeRoundRecapStats } from '../utils/gameRecap';
import { RobloxArcadeStage, RobloxModeId } from '../components/RobloxArcadeStages';
import { ArcadeHostChatCard } from '../components/arcade/ArcadeHostChatCard';
import { ArcadeCrimeStage } from '../components/arcade/ArcadeCrimeStage';
import { ArcadeEvidenceStage } from '../components/arcade/ArcadeEvidenceStage';
import { ArcadeVaultStage } from '../components/arcade/ArcadeVaultStage';
import { ArcadeMemoryStage } from '../components/arcade/ArcadeMemoryStage';
import { ArcadeMazeStage } from '../components/arcade/ArcadeMazeStage';
import { ArcadeGamificationHud } from '../components/arcade/ArcadeGamificationHud';
import { ArcadeActiveHud, type ScorePopEvent } from '../components/arcade/ArcadeActiveHud';
import { formatRoomErrorMessage } from '../utils/roomAccess';
import { computeArcadeMiniGamePoints } from '../utils/activityRewards';
import {
  type ArcadeGamificationState,
  type ArcadePowerUpId,
  buyPowerUp,
  claimArcadeMission,
  consumePowerUp,
  getComboMultiplierInfo,
  getDailyFeaturedModeId,
  loadArcadeGamificationState,
  POWER_UP_CATALOG,
  recordArcadeRunResult,
  type RunRewardSummary,
  saveArcadeGamificationState,
  todayDateKey,
} from '../utils/arcadeGamification';

type ArcadeModeId =
  | 'BALLOON'
  | 'METEOR'
  | 'ROCKET'
  | 'DASH'
  | 'DETECTIVE'
  | 'CRIME'
  | 'EVIDENCE'
  | 'VAULT'
  | 'DUEL'
  | 'MEMORY'
  | 'WHEEL'
  | 'AR_RUNNER'
  | 'AR_METEOR'
  | 'AR_MAZE'
  | 'AR_BLITZ'
  | 'AR_DETECTIVE'
  | 'AR_VAULT'
  | 'AR_DUEL'
  | RobloxModeId;

interface PoolWord {
  english: string;
  arabic: string;
  exampleSentence: string;
  cefrLevel: string;
}

const ARABIC_ALPHABET = [
  'ا', 'أ', 'إ', 'ب', 'ت', 'ة', 'ث', 'ج', 'ح', 'خ',
  'د', 'ذ', 'ر', 'ز', 'س', 'ش', 'ص', 'ض', 'ط', 'ظ',
  'ع', 'غ', 'ف', 'ق', 'ك', 'ل', 'م', 'ن', 'ه', 'و',
  'ي', 'ى', 'ئ', 'ؤ',
];

const EN_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

function shuffle<T>(arr: readonly T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function buildLetterPool(target: string, alphabet: string[], decoyCount = 6): string[] {
  const needed = [...new Set(Array.from(target.trim()).filter((c) => /\S/.test(c)))];
  const neededSet = new Set(needed);
  const decoys = shuffle(alphabet.filter((c) => !neededSet.has(c))).slice(0, decoyCount);
  return shuffle([...needed, ...decoys]);
}

function buildWordsPool(): PoolWord[] {
  return WEEKLY_CURRICULUM.flatMap((wk) =>
    wk.words.map((w) => ({
      english: String(w.word || w.english || '').trim(),
      arabic: String(w.arabic || '').trim(),
      exampleSentence: String(w.storyLine || w.exampleSentence || w.meaning || '').trim(),
      cefrLevel: String(w.cefrLevel || 'B1'),
    }))
  ).filter((w) => w.english && w.arabic);
}

interface ArcadeCardDef {
  id: ArcadeModeId;
  lang: 'EN' | 'AR' | 'ROBLOX';
  cat: 'BLITZ' | 'DETECTIVE' | 'MEMORY' | 'ROBLOX';
  icon: string;
  title: string;
  titleAr?: string;
  desc: string;
  descAr?: string;
  bg: string;
  ink: string;
}

export const ArcadeView: React.FC = () => {
  const {
    profile,
    currentUid,
    isOfflineMode,
    navigate,
    sfx,
    toast,
    triggerConfetti,
    awardActivity,
    recordMistake,
    togglePinEvidence,
    signInWithGoogle,
    hostArcadeRoom,
    hostArcadeMode,
    activeHostArcadeRooms,
    createHostArcadeRoom,
    connectLocalArcadeToCloud,
    joinHostArcadeRoom,
    switchHostArcadeTeam,
    startHostArcadeRoom,
    recordHostArcadeTask,
    sendHostArcadeChatMessage,
    deleteHostArcadeChatMessage,
    leaveHostArcadeRoom,
    toggleArcadeRoomLock,
    kickArcadeRoomPlayer,
    syncArcadeRoomNow,
    teamContributions,
    isArabic,
    uiStrings,
  } = useApp();
  const { play: playGameSound } = useSound();
  const { playEvent: playSoundEffect, muted: sfxMuted } = useSoundEffects();

  const [activeMode, setActiveMode] = useState<ArcadeModeId | null>(null);
  const [hubLang, setHubLang] = useState<'ALL' | 'EN' | 'ROBLOX' | 'AR'>('ALL');
  const [hubCat, setHubCat] = useState<'ALL' | 'BLITZ' | 'DETECTIVE' | 'MEMORY' | 'ROBLOX'>('ALL');
  const [difficulty, setDifficulty] = useState<DifficultyLevel>(DifficultyLevel.MEDIUM);
  const [multiplayerPanel, setMultiplayerPanel] = useState<'NONE' | 'HOST' | 'JOIN'>('NONE');
  const [hostSetupMode, setHostSetupMode] = useState<ArcadeModeId>('ROBLOX_OBBY');
  const [hostSetupRoomMode, setHostSetupRoomMode] = useState<'LOCAL' | 'CLOUD'>('LOCAL');
  const [hostSetupTeams, setHostSetupTeams] = useState<number>(2);
  const [hostSetupTasks, setHostSetupTasks] = useState<number>(8);
  const [hostActionBusy, setHostActionBusy] = useState<boolean>(false);
  const [cloudPromptAction, setCloudPromptAction] = useState<'HOST' | 'JOIN' | 'BRIDGE' | null>(null);
  const [signingInCloud, setSigningInCloud] = useState<boolean>(false);
  const [bridgingCloud, setBridgingCloud] = useState<boolean>(false);
  const [joinPinInput, setJoinPinInput] = useState('');
  const [joinNickInput, setJoinNickInput] = useState(
    !isGenericVisitorName(profile.displayName) ? profile.displayName : ''
  );
  const [showLiveDashInGame, setShowLiveDashInGame] = useState(false);
  const [showRoomChatInGame, setShowRoomChatInGame] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [pinCopied, setPinCopied] = useState(false);
  const [hostChatInput, setHostChatInput] = useState('');
  const [hostStickerOpen, setHostStickerOpen] = useState(false);
  const hostChatFeedRef = useRef<HTMLDivElement | null>(null);
  const hostChatInputRef = useRef<HTMLInputElement | null>(null);
  const hostChatSendingRef = useRef(false);

  useEffect(() => {
    const el = hostChatFeedRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [hostArcadeRoom?.messages?.length, showRoomChatInGame]);

  useEffect(() => {
    if (profile.displayName && !isGenericVisitorName(profile.displayName)) {
      setJoinNickInput((prev) =>
        !prev || isGenericVisitorName(prev) ? profile.displayName : prev
      );
    }
  }, [profile.displayName]);

  // Shared run state for active mini-games
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [bestCombo, setBestCombo] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [totalAnswered, setTotalAnswered] = useState(0);
  const [hearts, setHearts] = useState(3);
  const [timeLeft, setTimeLeft] = useState(30);
  const [finished, setFinished] = useState(false);

  // Blitz / Wave games state (DASH, AR_BLITZ, BALLOON, METEOR, AR_METEOR)
  const [waves, setWaves] = useState<CanvasWave[]>([]);
  const [waveIdx, setWaveIdx] = useState(0);
  const [hiddenIndices, setHiddenIndices] = useState<number[]>([]);
  const [frozenUntilMs, setFrozenUntilMs] = useState(0);
  const [progressNorm, setProgressNorm] = useState(0.15);
  const progressNormRef = useRef(0.15);
  const arcadeTimerRef = useRef<number | null>(null);
  const scorePopSeqRef = useRef(0);
  const scorePopTimerRef = useRef<number | null>(null);

  // Gamification & interactive juice state (localStorage persisted)
  const [gamification, setGamification] = useState<ArcadeGamificationState>(() =>
    loadArcadeGamificationState()
  );
  const gamificationRef = useRef<ArcadeGamificationState>(gamification);
  gamificationRef.current = gamification;
  const [lastRewardSummary, setLastRewardSummary] = useState<RunRewardSummary | null>(null);
  const [scorePop, setScorePop] = useState<ScorePopEvent | null>(null);
  const [freezeClockTick, setFreezeClockTick] = useState(0);

  useEffect(() => {
    saveArcadeGamificationState(gamification);
  }, [gamification]);

  useEffect(() => {
    if (frozenUntilMs <= Date.now()) return;
    const remaining = Math.max(50, frozenUntilMs - Date.now() + 30);
    const tid = window.setTimeout(() => setFreezeClockTick((n) => n + 1), remaining);
    return () => window.clearTimeout(tid);
  }, [frozenUntilMs]);

  const isFrozen = frozenUntilMs > Date.now() && freezeClockTick >= 0;

  const flashScorePop = useCallback((text: string, kind: ScorePopEvent['kind']) => {
    scorePopSeqRef.current += 1;
    setScorePop({ id: scorePopSeqRef.current, text, kind });
    if (scorePopTimerRef.current !== null) {
      window.clearTimeout(scorePopTimerRef.current);
    }
    scorePopTimerRef.current = window.setTimeout(() => {
      setScorePop(null);
      scorePopTimerRef.current = null;
    }, 950);
  }, []);

  useEffect(() => {
    return () => {
      if (arcadeTimerRef.current !== null) {
        window.clearTimeout(arcadeTimerRef.current);
      }
      if (scorePopTimerRef.current !== null) {
        window.clearTimeout(scorePopTimerRef.current);
      }
    };
  }, []);

  // Rocket Race state
  const [rocketLanes, setRocketLanes] = useState<Array<{ id: string; name: string; color: string; dist: number; goal: number }>>([]);
  const [rocketWinner, setRocketWinner] = useState('');

  // Detective EN & AR state
  const [detectiveTarget, setDetectiveTarget] = useState('');
  const [detectiveClue, setDetectiveClue] = useState('');
  const [detectiveMeaning, setDetectiveMeaning] = useState('');
  const [detectivePool, setDetectivePool] = useState<string[]>([]);
  const [detectiveGuessed, setDetectiveGuessed] = useState<string[]>([]);
  const [detectiveWrong, setDetectiveWrong] = useState(0);
  const [detectiveHintUsed, setDetectiveHintUsed] = useState(false);

  // Crime Mystery state
  const [casesPool, setCasesPool] = useState(CRIME_MYSTERY_CASES);
  const [caseIdx, setCaseIdx] = useState(0);
  const [interrogatedIds, setInterrogatedIds] = useState<string[]>([]);
  const [pickedSuspectId, setPickedSuspectId] = useState<string | null>(null);
  const [showCaseTip, setShowCaseTip] = useState(false);

  // Evidence Board state
  const [evidenceOrder, setEvidenceOrder] = useState(CURATED_EVIDENCE_CARDS);
  const [selectedEvidenceId, setSelectedEvidenceId] = useState(CURATED_EVIDENCE_CARDS[0].id);
  const [evidenceScanned, setEvidenceScanned] = useState(false);
  const [evidenceSolvedIds, setEvidenceSolvedIds] = useState<string[]>([]);
  const [pickedEvidenceCulprit, setPickedEvidenceCulprit] = useState<string | null>(null);

  // Vault EN & AR state
  const [vaultWord, setVaultWord] = useState('');
  const [vaultClue, setVaultClue] = useState('');
  const [vaultArabicHint, setVaultArabicHint] = useState('');
  const [vaultGuesses, setVaultGuesses] = useState<string[]>([]);
  const [vaultInput, setVaultInput] = useState('');
  const [vaultHintUsed, setVaultHintUsed] = useState(false);

  // Duel EN & AR state
  const [duelRounds, setDuelRounds] = useState<
    Array<{
      scenarioTitle?: string;
      caseLocation?: string;
      caseTime?: string;
      missionObjective?: string;
      prompt: string;
      opts: string[];
      oddIndex: number;
      explanation: string;
    }>
  >([]);
  const [duelIdx, setDuelIdx] = useState(0);

  // Memory Flip state
  const [memTiles, setMemTiles] = useState<Array<{ uid: string; pairId: number; text: string; kind: 'en' | 'ar' }>>([]);
  const [memFlipped, setMemFlipped] = useState<number[]>([]);
  const [memMatched, setMemMatched] = useState<number[]>([]);
  const [memMoves, setMemMoves] = useState(0);
  const [memLocked, setMemLocked] = useState(false);

  // Spin Wheel state
  const [wheelSlices, setWheelSlices] = useState<WheelSliceItem[]>(() => shuffleWithRng(WHEEL_SLICES));
  const [wheelRot, setWheelRot] = useState(0);
  const [wheelSpinning, setWheelSpinning] = useState(false);
  const [wheelSlice, setWheelSlice] = useState<WheelSliceItem | null>(null);
  const [wheelTwistNote, setWheelTwistNote] = useState<string>('');

  // Arabic Space Runner + Treasure Maze state
  const [runnerLane, setRunnerLane] = useState(1);
  const [mazePos, setMazePos] = useState({ r: 0, c: 0 });
  const [mazeVisited, setMazeVisited] = useState<string[]>(['0,0']);
  const [mazeAwaitingMove, setMazeAwaitingMove] = useState(false);
  const [mazeTraps, setMazeTraps] = useState<string[]>(() => generateSolvableMazeTraps(5, 4));
  const lastOpenerRef = useRef<Record<string, string>>({});

  const diffCfg = DIFFICULTY_CONFIG[difficulty];
  const wordsPool = useMemo(() => buildWordsPool(), []);

  const cards = useMemo<ArcadeCardDef[]>(
    () => [
      { id: 'ROBLOX_OBBY', lang: 'ROBLOX', cat: 'ROBLOX', icon: '🧱', title: 'Roblox Tower Obby', titleAr: 'برج روبلوكس التفاعلي', desc: 'Animated neon obby tower — answer clues to leap across 8 blocky stages!', descAr: 'أجب على الأسئلة لتقفز عبر 8 مراحل في برج النيون!', bg: 'var(--primary-soft)', ink: 'var(--on-primary-soft)' },
      { id: 'ROBLOX_MM2', lang: 'ROBLOX', cat: 'ROBLOX', icon: '🗡️', title: 'Roblox Murder Mystery 2', titleAr: 'غموض روبلوكس MM2', desc: 'Grab gold coins on map scenarios, scan clues & make the Sheriff shot!', descAr: 'اجمع العملات وافحص الأدلة لكشف المشتبه به!', bg: 'var(--secondary-soft)', ink: 'var(--on-secondary-soft)' },
      { id: 'ROBLOX_DOORS', lang: 'ROBLOX', cat: 'ROBLOX', icon: '🚪', title: 'Roblox Doors Escape', titleAr: 'هروب أبواب روبلوكس', desc: 'Survive Rush flickers in 3D hallways & unlock Rooms 1 to 100!', descAr: 'انجُ من الممرات ثلاثية الأبعاد وافتح الأبواب من 1 إلى 100!', bg: 'var(--accent-soft)', ink: 'var(--on-accent-soft)' },
      { id: 'BALLOON', lang: 'EN', cat: 'BLITZ', icon: '🎈', title: 'Balloon Pop Vocab', titleAr: 'فرقعة البالونات', desc: 'Rising sky balloons — tap right on the canvas to pop!', descAr: 'بالونات صاعدة — اضغط بسرعة على الترجمة الصحيحة!', bg: 'var(--sky-soft)', ink: 'var(--on-sky-soft)' },
      { id: 'METEOR', lang: 'EN', cat: 'BLITZ', icon: '☄️', title: 'Meteor Word Defense', titleAr: 'دفاع النيازك', desc: 'Laser turret defense: blast word meteors before impact!', descAr: 'دمّر نيازك الكلمات بالليزر قبل وصولها!', bg: 'var(--secondary-soft)', ink: 'var(--on-secondary-soft)' },
      { id: 'ROCKET', lang: 'EN', cat: 'BLITZ', icon: '🚀', title: 'Rocket Fuel Race', titleAr: 'سباق الصواريخ', desc: 'Starfield team rocket race to 1,000m on every right answer!', descAr: 'سباق صواريخ للفرق إلى مسافة 1000 متر!', bg: 'var(--sky-soft)', ink: 'var(--on-sky-soft)' },
      { id: 'DASH', lang: 'EN', cat: 'BLITZ', icon: '⚡', title: 'Word Dash Blitz', titleAr: 'سباق الكلمات السريع', desc: `${diffCfg.dashDurationSec}s rapid fire with 50/50 & Freeze lifelines`, descAr: `${diffCfg.dashDurationSec}ث تحدٍ سريع مع وسائل مساعدة`, bg: 'var(--primary-soft)', ink: 'var(--on-primary-soft)' },
      { id: 'DETECTIVE', lang: 'EN', cat: 'DETECTIVE', icon: '🔍', title: 'Word Detective', titleAr: 'محقق الكلمات', desc: `Guess hidden words (${diffCfg.detectiveLives} orbs) with decoy tiles`, descAr: `خمّن الكلمة المخفية (${diffCfg.detectiveLives} محاولات)`, bg: 'var(--tertiary-soft)', ink: 'var(--on-tertiary-soft)' },
      { id: 'CRIME', lang: 'EN', cat: 'DETECTIVE', icon: '🕵️', title: 'Crime Mystery', titleAr: 'لغز الجريمة', desc: '8 structured case scenarios with alibi audits & suspect interrogation', descAr: '8 قضايا مشوّقة مع استجواب المشتبه بهم', bg: 'var(--secondary-soft)', ink: 'var(--on-secondary-soft)' },
      { id: 'EVIDENCE', lang: 'EN', cat: 'DETECTIVE', icon: '📌', title: 'Evidence Board', titleAr: 'لوحة الأدلة', desc: 'Inspect crime scene briefings, run forensic scans & pin clues', descAr: 'افحص تقارير مسرح الجريمة وثبّت الأدلة', bg: 'var(--accent-soft)', ink: 'var(--on-accent-soft)' },
      { id: 'VAULT', lang: 'EN', cat: 'MEMORY', icon: '🔐', title: 'Vault Codebreaker', titleAr: 'كاسر شيفرة الخزنة', desc: `${diffCfg.vaultRows}-row cipher cracker with color hints`, descAr: `فك شيفرة الكلمة خلال ${diffCfg.vaultRows} صفوف`, bg: 'var(--sky-soft)', ink: 'var(--on-sky-soft)' },
      { id: 'DUEL', lang: 'EN', cat: 'BLITZ', icon: '⚔️', title: 'Crime Evidence Duel', titleAr: 'مبارزة الأدلة السريعة', desc: `${diffCfg.duelDurationSec}s odd-clue crime scenarios speed duel`, descAr: `مبارزة ${diffCfg.duelDurationSec}ث لكشف الدليل المختلف`, bg: 'var(--purple-soft)', ink: 'var(--on-purple-soft)' },
      { id: 'MEMORY', lang: 'EN', cat: 'MEMORY', icon: '🃏', title: '3D Memory Flip', titleAr: 'ذاكرة البطاقات 3D', desc: '3x4 English–Arabic board (keep turn on match!)', descAr: 'لوحة 3×4 إنجليزي–عربي لمطابقة الأزواج', bg: 'var(--blue-soft)', ink: 'var(--on-blue-soft)' },
      { id: 'WHEEL', lang: 'EN', cat: 'BLITZ', icon: '🎡', title: 'Daily Spin Wheel', titleAr: 'عجلة الحظ اليومية', desc: 'Spin the interactive wheel for XP & club challenges', descAr: 'أدر العجلة التفاعلية لربح نقاط XP وتحديات', bg: 'var(--accent-soft)', ink: 'var(--on-accent-soft)' },
      { id: 'AR_RUNNER', lang: 'AR', cat: 'BLITZ', icon: '🛸', title: 'مطاردة المجرة السريعة', desc: 'وجّه مركبة الفضاء عبر 3 مسارات لاختراق البوابات الصحيحة', bg: 'var(--purple-soft)', ink: 'var(--on-purple-soft)' },
      { id: 'AR_METEOR', lang: 'AR', cat: 'BLITZ', icon: '☄️', title: 'دفاع النيازك الفضائي', desc: 'ليزر فضائي لتدمير نيازك المرادفات والأضداد العربية', bg: 'var(--secondary-soft)', ink: 'var(--on-secondary-soft)' },
      { id: 'AR_MAZE', lang: 'AR', cat: 'DETECTIVE', icon: '🧭', title: 'متاهة الكنز والفضاء', desc: 'حل ملفات الجرائم والعلوم لتتجنب الفخاخ وتصل للكنز 💎', bg: 'var(--accent-soft)', ink: 'var(--on-accent-soft)' },
      { id: 'AR_BLITZ', lang: 'AR', cat: 'BLITZ', icon: '⚡', title: 'سباق المعاني السريع', desc: `${diffCfg.dashDurationSec}ث للمرادفات والأضداد العربية بالكامل`, bg: 'var(--tertiary-soft)', ink: 'var(--on-tertiary-soft)' },
      { id: 'AR_DETECTIVE', lang: 'AR', cat: 'DETECTIVE', icon: '🔍', title: 'كاشف الكلمة العربية', desc: `خمّن الكلمة العربية (${diffCfg.detectiveLives} محاولات) بلوحة حروف`, bg: 'var(--primary-soft)', ink: 'var(--on-primary-soft)' },
      { id: 'AR_VAULT', lang: 'AR', cat: 'MEMORY', icon: '🔐', title: 'خزنة الحروف العربية', desc: `تحدي تخمين الكلمة العربية (${diffCfg.vaultRows} صفوف)`, bg: 'var(--sky-soft)', ink: 'var(--on-sky-soft)' },
      { id: 'AR_DUEL', lang: 'AR', cat: 'BLITZ', icon: '⚔️', title: 'تحدي الجرائم والحقائق', desc: `${diffCfg.duelDurationSec}ث في سيناريوهات الجرائم والعلوم والتاريخ`, bg: 'var(--purple-soft)', ink: 'var(--on-purple-soft)' },
    ],
    [diffCfg]
  );

  const visibleCards = useMemo(
    () =>
      cards.filter(
        (c) => (hubLang === 'ALL' || c.lang === hubLang) && (hubCat === 'ALL' || c.cat === hubCat)
      ),
    [cards, hubCat, hubLang]
  );

  const featuredModeId = useMemo(
    () => getDailyFeaturedModeId(cards.map((c) => c.id), todayDateKey()),
    [cards]
  );
  const featuredCard = useMemo(
    () => cards.find((c) => c.id === featuredModeId) || null,
    [cards, featuredModeId]
  );
  const activeModeRef = useRef<ArcadeModeId | null>(activeMode);
  activeModeRef.current = activeMode;
  const featuredModeIdRef = useRef(featuredModeId);
  featuredModeIdRef.current = featuredModeId;

  const isHostOfRoom = Boolean(hostArcadeRoom && hostArcadeRoom.hostUid === currentUid);
  const myRoomTeamId = hostArcadeRoom?.players[currentUid]?.teamId || hostArcadeRoom?.teams[0]?.id;

  const recordArcadeOutcome = useCallback(
    (correct: boolean, pointsDelta: number, streakVal: number, eventLabel: string) => {
      if (!hostArcadeRoom) return;
      recordHostArcadeTask({
        correct,
        pointsDelta,
        streak: streakVal,
        eventLabel,
        teamIdFallback: myRoomTeamId,
      });
    },
    [hostArcadeRoom, myRoomTeamId, recordHostArcadeTask]
  );

  const completeArcadeRun = useCallback(
    async (modeTitle: string, finalScore: number, accuracyPct: number, practiced: number, bestStreak: number) => {
      setFinished(true);
      if (!sfxMuted) playSoundEffect('game-win');
      triggerConfetti('QUIZ_WIN');

      const curModeId = activeModeRef.current || 'DASH';
      const { nextState, rewardSummary } = recordArcadeRunResult(gamificationRef.current, {
        modeId: curModeId,
        score: finalScore,
        accuracyPct,
        correctCount: Math.max(0, Math.round((accuracyPct / 100) * Math.max(1, practiced))),
        bestCombo: bestStreak,
        featuredModeId: featuredModeIdRef.current,
      });
      gamificationRef.current = nextState;
      setGamification(nextState);
      setLastRewardSummary(rewardSummary);

      const xp = Math.round(Math.max(18, Math.round(finalScore / 14)) * diffCfg.xpMultiplier);
      const roomTeam = hostArcadeRoom?.teams.find((t) => t.id === myRoomTeamId);
      await awardActivity({
        activityType: ActivityType.GAME,
        title: modeTitle,
        cefrLevel: profile.learningLevel,
        score: finalScore,
        xpDelta: xp,
        accuracyPct,
        wordsPracticed: Math.max(1, practiced),
        durationMinutes: 2,
        arcadePlayed: true,
        highCombo: bestStreak,
        publishLeaderboard: true,
        gameMode: hostArcadeRoom ? 'ARCADE_HOST' : 'ARCADE',
        teamId: roomTeam?.id || profile.teamId,
        teamName: roomTeam?.name || profile.teamName,
      });
    },
    [awardActivity, diffCfg.xpMultiplier, hostArcadeRoom, myRoomTeamId, playSoundEffect, profile.learningLevel, profile.teamId, profile.teamName, sfxMuted, triggerConfetti]
  );

  const handleClaimMission = useCallback(
    (missionId: string) => {
      const res = claimArcadeMission(gamificationRef.current, missionId);
      if (!res.claimed) return;
      gamificationRef.current = res.nextState;
      setGamification(res.nextState);
      sfx.playSuccess();
      triggerConfetti();
      toast(
        isArabic
          ? `🎉 حصلت على +${res.rewardCoins} عملة و +${res.rewardXp} XP!`
          : `🎉 Claimed +${res.rewardCoins} coins & +${res.rewardXp} XP!`,
        'info'
      );
      void awardActivity({
        activityType: ActivityType.GAME,
        title: isArabic ? 'مهمة أركيد يومية' : 'Daily Arcade Mission',
        cefrLevel: profile.learningLevel,
        score: res.rewardCoins,
        xpDelta: res.rewardXp,
        arcadePlayed: true,
      });
    },
    [awardActivity, isArabic, profile.learningLevel, sfx, toast, triggerConfetti]
  );

  const handleBuyPowerUp = useCallback(
    (powerUpId: ArcadePowerUpId) => {
      const def = POWER_UP_CATALOG.find((p) => p.id === powerUpId);
      const res = buyPowerUp(gamificationRef.current, powerUpId);
      if (!res.purchased) {
        toast(
          isArabic ? 'العملات غير كافية!' : 'Not enough coins yet — play a round to earn more!',
          'error'
        );
        return;
      }
      gamificationRef.current = res.nextState;
      setGamification(res.nextState);
      sfx.playSuccess();
      if (def) {
        toast(
          isArabic
            ? `${def.icon} تمت إضافة ${def.nameAr} إلى مخزونك!`
            : `${def.icon} Added ${def.nameEn} to your inventory!`,
          'info'
        );
      }
    },
    [isArabic, sfx, toast]
  );

  const startMode = useCallback(
    (modeId: ArcadeModeId) => {
      if (arcadeTimerRef.current !== null) {
        window.clearTimeout(arcadeTimerRef.current);
        arcadeTimerRef.current = null;
      }
      setActiveMode(modeId);
      setScore(0);
      setCombo(0);
      setBestCombo(0);
      setCorrectCount(0);
      setTotalAnswered(0);
      setHearts(3);
      setFinished(false);
      setLastRewardSummary(null);
      setScorePop(null);
      setHiddenIndices([]);
      setFrozenUntilMs(0);
      playGameSound('button-click');

      const enPool = shuffleAvoidingFirst(wordsPool, lastOpenerRef.current[modeId], (w) => w.english);
      const arPool = shuffleAvoidingFirst(ARABIC_ARCADE_WORDS, lastOpenerRef.current[modeId], (w) => w.word);

      if (modeId === 'DASH' || modeId === 'BALLOON' || modeId === 'METEOR' || modeId === 'ROCKET') {
        if (enPool[0]) lastOpenerRef.current[modeId] = enPool[0].english;
        const count = modeId === 'DASH' ? 30 : modeId === 'ROCKET' ? 24 : 10;
        const built: CanvasWave[] = Array.from({ length: count }, (_, idx) => {
          const target = enPool[idx % enPool.length];
          const distractors = shuffle(enPool.filter((w) => w.english !== target.english)).slice(0, 3);
          return {
            targetLabel: target.english,
            hintLabel: target.exampleSentence,
            opts: shuffle([target.arabic, ...distractors.map((d) => d.arabic)]),
            answer: target.arabic,
            speakText: target.english,
          };
        });
        const initNorm = modeId === 'BALLOON' ? 0.78 : 0.12;
        setWaves(built);
        setWaveIdx(0);
        setTimeLeft(diffCfg.dashDurationSec);
        progressNormRef.current = initNorm;
        setProgressNorm(initNorm);
        if (modeId === 'ROCKET') {
          const lanesInit = hostArcadeRoom
            ? hostArcadeRoom.teams.map((t) => ({
                id: t.id,
                name: t.name,
                color: avatarColorForTag(t.accentColor),
                dist: 0,
                goal: 1000,
              }))
            : [
                { id: 'you', name: profile.displayName || 'You', color: '#563AE4', dist: 0, goal: 1000 },
                { id: 'bot', name: 'Turbo Bot', color: '#FF5A5F', dist: 0, goal: 1000 },
              ];
          setRocketLanes(lanesInit);
          setRocketWinner('');
        }
      } else if (modeId === 'AR_BLITZ' || modeId === 'AR_METEOR') {
        if (arPool[0]) lastOpenerRef.current[modeId] = arPool[0].word;
        const count = modeId === 'AR_BLITZ' ? 24 : 10;
        const built: CanvasWave[] = Array.from({ length: count }, (_, idx) => {
          const target = arPool[idx % arPool.length];
          const askAntonym = Math.random() > 0.5;
          const answer = askAntonym ? target.antonym : target.synonym;
          const distractors = shuffle(
            arPool
              .filter((w) => w.word !== target.word)
              .map((w) => (askAntonym ? w.antonym : w.synonym))
              .filter((v) => v && v !== answer)
          ).slice(0, 3);
          return {
            targetLabel: `${askAntonym ? 'ضد' : 'مرادف'}: ${target.word}`,
            hintLabel: target.clue,
            opts: shuffle([answer, ...distractors]),
            answer,
          };
        });
        setWaves(built);
        setWaveIdx(0);
        setTimeLeft(diffCfg.dashDurationSec);
        progressNormRef.current = 0.12;
        setProgressNorm(0.12);
      } else if (modeId === 'AR_RUNNER') {
        const shuffledRounds = shuffleAvoidingFirst(
          ARABIC_CRIME_SCIENCE_HISTORY_ROUNDS,
          lastOpenerRef.current.AR_RUNNER,
          (r) => r.scenarioTitle || r.scenarioPrompt
        );
        if (shuffledRounds[0]) {
          lastOpenerRef.current.AR_RUNNER = shuffledRounds[0].scenarioTitle || shuffledRounds[0].scenarioPrompt;
        }
        const built: CanvasWave[] = shuffledRounds
          .slice(0, 8)
          .map((r) => {
            const answer = r.options[Number(r.oddIndex || 0)];
            const wrong = shuffle(r.options.filter((_, idx) => idx !== Number(r.oddIndex || 0))).slice(0, 2);
            return {
              scenarioTitle: r.scenarioTitle,
              caseLocation: r.caseLocation,
              caseTime: r.caseTime,
              missionObjective: r.missionObjective,
              targetLabel: r.scenarioPrompt,
              hintLabel: r.explanation,
              opts: shuffle([answer, ...wrong]),
              answer,
            };
          });
        setWaves(built);
        setWaveIdx(0);
        setRunnerLane(1);
        progressNormRef.current = 0.88;
        setProgressNorm(0.88);
      } else if (modeId === 'AR_MAZE') {
        const shuffledRounds = shuffleAvoidingFirst(
          ARABIC_CRIME_SCIENCE_HISTORY_ROUNDS,
          lastOpenerRef.current.AR_MAZE,
          (r) => r.scenarioTitle || r.scenarioPrompt
        );
        if (shuffledRounds[0]) {
          lastOpenerRef.current.AR_MAZE = shuffledRounds[0].scenarioTitle || shuffledRounds[0].scenarioPrompt;
        }
        const built: CanvasWave[] = shuffledRounds.map((r) => ({
          scenarioTitle: r.scenarioTitle,
          caseLocation: r.caseLocation,
          caseTime: r.caseTime,
          missionObjective: r.missionObjective,
          targetLabel: r.scenarioPrompt,
          hintLabel: r.explanation,
          opts: shuffle(r.options),
          answer: r.options[Number(r.oddIndex || 0)],
        }));
        setWaves(built);
        setWaveIdx(0);
        setMazePos({ r: 0, c: 0 });
        setMazeVisited(['0,0']);
        setMazeAwaitingMove(false);
        setMazeTraps(generateSolvableMazeTraps(5, difficulty === DifficultyLevel.HARD ? 5 : 4));
        setHearts(difficulty === DifficultyLevel.HARD ? 2 : 3);
      } else if (modeId === 'DETECTIVE') {
        const detectiveCandidates = shuffleAvoidingFirst(
          enPool.filter((w) => /^[a-zA-Z]{4,9}$/.test(w.english)),
          lastOpenerRef.current.DETECTIVE,
          (w) => w.english
        );
        const picked = detectiveCandidates[0] || {
          english: 'EVIDENCE',
          arabic: 'دليل',
          exampleSentence: 'The detective found a key piece of evidence.',
          cefrLevel: 'B1',
        };
        lastOpenerRef.current.DETECTIVE = picked.english;
        const upper = picked.english.toUpperCase();
        setDetectiveTarget(upper);
        setDetectiveMeaning(picked.arabic);
        setDetectiveClue(picked.exampleSentence.replace(new RegExp(picked.english, 'ig'), '_____'));
        setDetectivePool(buildLetterPool(upper, EN_ALPHABET, 6));
        setDetectiveGuessed([]);
        setDetectiveWrong(0);
        setDetectiveHintUsed(false);
      } else if (modeId === 'AR_DETECTIVE') {
        const picked = arPool[0];
        if (picked) lastOpenerRef.current.AR_DETECTIVE = picked.word;
        setDetectiveTarget(picked.word.trim());
        setDetectiveMeaning(picked.synonym);
        setDetectiveClue(picked.clue);
        setDetectivePool(buildLetterPool(picked.word.trim(), ARABIC_ALPHABET, 6));
        setDetectiveGuessed([]);
        setDetectiveWrong(0);
        setDetectiveHintUsed(false);
      } else if (modeId === 'CRIME') {
        const shuffledCases = shuffleAvoidingFirst(
          CRIME_MYSTERY_CASES,
          lastOpenerRef.current.CRIME,
          (c) => c.id
        ).map((c) => ({
          ...c,
          suspects: shuffleWithRng(c.suspects),
        }));
        if (shuffledCases[0]) lastOpenerRef.current.CRIME = shuffledCases[0].id;
        setCasesPool(shuffledCases);
        setCaseIdx(0);
        setInterrogatedIds([]);
        setPickedSuspectId(null);
        setShowCaseTip(false);
      } else if (modeId === 'EVIDENCE') {
        const shuffledEvidence = shuffleAvoidingFirst(
          CURATED_EVIDENCE_CARDS,
          lastOpenerRef.current.EVIDENCE,
          (c) => c.id
        );
        if (shuffledEvidence[0]) lastOpenerRef.current.EVIDENCE = shuffledEvidence[0].id;
        setEvidenceOrder(shuffledEvidence);
        setSelectedEvidenceId(shuffledEvidence[0].id);
        setEvidenceScanned(false);
        setEvidenceSolvedIds([]);
        setPickedEvidenceCulprit(null);
      } else if (modeId === 'VAULT') {
        const c = shuffleAvoidingFirst(
          CURATED_HEIST_CIPHERS,
          lastOpenerRef.current.VAULT,
          (item) => item.word
        )[0];
        if (c) lastOpenerRef.current.VAULT = c.word;
        setVaultWord(c.word.toUpperCase());
        setVaultClue(c.clue);
        setVaultArabicHint(c.arabic);
        setVaultGuesses([]);
        setVaultInput('');
        setVaultHintUsed(false);
      } else if (modeId === 'AR_VAULT') {
        const c = shuffleAvoidingFirst(
          ARABIC_VAULT_WORDS,
          lastOpenerRef.current.AR_VAULT,
          (item) => item.word
        )[0];
        if (c) lastOpenerRef.current.AR_VAULT = c.word;
        setVaultWord(c.word.trim());
        setVaultClue(c.arabicClue);
        setVaultArabicHint('');
        setVaultGuesses([]);
        setVaultInput('');
        setVaultHintUsed(false);
      } else if (modeId === 'DUEL' || modeId === 'AR_DUEL') {
        const raw = modeId === 'DUEL' ? CURATED_ODD_CLUE_ROUNDS : ARABIC_CRIME_SCIENCE_HISTORY_ROUNDS;
        const shuffledRounds = shuffleAvoidingFirst(
          raw,
          lastOpenerRef.current[modeId],
          (r) => r.scenarioTitle || r.scenarioPrompt
        );
        if (shuffledRounds[0]) {
          lastOpenerRef.current[modeId] = shuffledRounds[0].scenarioTitle || shuffledRounds[0].scenarioPrompt;
        }
        setDuelRounds(
          shuffledRounds.map((r) => {
            const indexed = shuffleWithRng(r.options.map((opt, idx) => ({ opt, idx })));
            return {
              scenarioTitle: r.scenarioTitle,
              caseLocation: r.caseLocation,
              caseTime: r.caseTime,
              missionObjective: r.missionObjective,
              prompt: r.scenarioPrompt,
              opts: indexed.map((entry) => entry.opt),
              oddIndex: Math.max(0, indexed.findIndex((entry) => entry.idx === Number(r.oddIndex))),
              explanation: r.explanation,
            };
          })
        );
        setDuelIdx(0);
        setTimeLeft(diffCfg.duelDurationSec);
      } else if (modeId === 'MEMORY') {
        if (enPool[0]) lastOpenerRef.current.MEMORY = enPool[0].english;
        const picked = enPool.slice(0, 6);
        const tiles = shuffle(
          picked.flatMap((w, i) => [
            { uid: `en_${i}`, pairId: i, text: w.english, kind: 'en' as const },
            { uid: `ar_${i}`, pairId: i, text: w.arabic, kind: 'ar' as const },
          ])
        );
        setMemTiles(tiles);
        setMemFlipped([]);
        setMemMatched([]);
        setMemMoves(0);
        setMemLocked(false);
      } else if (modeId === 'WHEEL') {
        setWheelSlices(shuffleWithRng(WHEEL_SLICES));
        setWheelSlice(null);
        setWheelTwistNote('');
        setWheelSpinning(false);
      }
    },
    [diffCfg.dashDurationSec, diffCfg.duelDurationSec, difficulty, hostArcadeRoom, playGameSound, profile.displayName, wordsPool]
  );

  // Auto-launch host room's selected game when host transitions room from LOBBY -> PLAYING
  useEffect(() => {
    if (hostArcadeRoom?.status === 'PLAYING' && hostArcadeRoom.gameMode && !activeMode) {
      startMode(hostArcadeRoom.gameMode as ArcadeModeId);
    }
  }, [activeMode, hostArcadeRoom?.gameMode, hostArcadeRoom?.status, startMode]);

  // Keep Rocket Race canvas lanes synchronized with live Host Room team scores!
  useEffect(() => {
    if (activeMode !== 'ROCKET' || !hostArcadeRoom) return;
    setRocketLanes(
      hostArcadeRoom.teams.map((t) => ({
        id: t.id,
        name: t.name,
        color: avatarColorForTag(t.accentColor),
        dist: Math.min(1000, hostArcadeRoom.teamMetrics[t.id]?.points || 0),
        goal: 1000,
      }))
    );
  }, [activeMode, hostArcadeRoom]);

  const latestRunStatsRef = useRef({
    score,
    correctCount,
    totalAnswered,
    bestCombo,
    cards,
  });
  latestRunStatsRef.current = { score, correctCount, totalAnswered, bestCombo, cards };

  // Countdown timers for DASH / AR_BLITZ / DUEL / AR_DUEL (stable interval, never resets on answer clicks)
  useEffect(() => {
    if (!activeMode || finished) return;
    if (activeMode !== 'DASH' && activeMode !== 'AR_BLITZ' && activeMode !== 'DUEL' && activeMode !== 'AR_DUEL') {
      return;
    }
    const id = window.setInterval(() => {
      if (Date.now() < frozenUntilMs) return;
      setTimeLeft((prev) => {
        if (prev <= 1) return 0;
        if (prev <= 5) sfx.playTick();
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [activeMode, finished, frozenUntilMs, sfx]);

  // Complete timed blitz/duel when timeLeft hits 0
  useEffect(() => {
    if (!activeMode || finished || timeLeft > 0) return;
    if (activeMode !== 'DASH' && activeMode !== 'AR_BLITZ' && activeMode !== 'DUEL' && activeMode !== 'AR_DUEL') {
      return;
    }
    const stats = latestRunStatsRef.current;
    const title = stats.cards.find((c) => c.id === activeMode)?.title || activeMode;
    const acc = stats.totalAnswered > 0 ? Math.round((stats.correctCount / stats.totalAnswered) * 100) : 100;
    void completeArcadeRun(title, stats.score, acc, stats.totalAnswered, stats.bestCombo);
  }, [activeMode, completeArcadeRun, finished, timeLeft]);

  // Motion tick for BALLOON / METEOR / AR_METEOR / AR_RUNNER
  useEffect(() => {
    if (!activeMode || finished) return;
    if (activeMode !== 'BALLOON' && activeMode !== 'METEOR' && activeMode !== 'AR_METEOR' && activeMode !== 'AR_RUNNER') {
      return;
    }
    const stepMs = 80;
    const speedPerStep = difficulty === DifficultyLevel.HARD ? 0.011 : difficulty === DifficultyLevel.EASY ? 0.0055 : 0.008;
    const resetVal = activeMode === 'BALLOON' ? 0.78 : activeMode === 'AR_RUNNER' ? 0.88 : 0.12;
    const id = window.setInterval(() => {
      if (Date.now() < frozenUntilMs) return;
      const next =
        activeMode === 'BALLOON' || activeMode === 'AR_RUNNER'
          ? progressNormRef.current - speedPerStep
          : progressNormRef.current + speedPerStep;
      const missed = activeMode === 'BALLOON' || activeMode === 'AR_RUNNER' ? next <= 0.14 : next >= 0.88;
      if (missed) {
        progressNormRef.current = resetVal;
        setProgressNorm(resetVal);
        sfx.playError();
        setCombo(0);
        recordArcadeOutcome(false, 0, 0, 'Wave missed');
        setHearts((h) => Math.max(0, h - 1));
        setWaveIdx((w) => w + 1);
      } else {
        progressNormRef.current = next;
        setProgressNorm(next);
      }
    }, stepMs);
    return () => window.clearInterval(id);
  }, [activeMode, difficulty, finished, frozenUntilMs, recordArcadeOutcome, sfx]);

  // Complete heart/wave arcade games safely outside state updaters
  useEffect(() => {
    if (!activeMode || finished) return;
    const isHeartsMode =
      activeMode === 'BALLOON' ||
      activeMode === 'METEOR' ||
      activeMode === 'AR_METEOR' ||
      activeMode === 'AR_RUNNER' ||
      activeMode === 'AR_MAZE';
    if (!isHeartsMode) return;
    if (hearts <= 0 || (activeMode !== 'AR_MAZE' && waves.length > 0 && waveIdx >= waves.length)) {
      const stats = latestRunStatsRef.current;
      const title = stats.cards.find((c) => c.id === activeMode)?.title || activeMode;
      const practiced = Math.max(1, stats.totalAnswered || waveIdx);
      const acc = Math.round((stats.correctCount / practiced) * 100);
      void completeArcadeRun(title, stats.score, acc, practiced, stats.bestCombo);
    }
  }, [activeMode, completeArcadeRun, finished, hearts, waveIdx, waves.length]);

  const handleWaveOption = useCallback(
    (opt: string) => {
      if (finished || !waves[waveIdx]) return;
      const cur = waves[waveIdx];
      const isRight = opt === cur.answer;
      setTotalAnswered((n) => n + 1);
      setHiddenIndices([]);

      let nextScore = score;
      let nextBest = bestCombo;

      if (isRight) {
        playGameSound('answer-correct');
        const nextCombo = combo + 1;
        nextBest = Math.max(bestCombo, nextCombo);
        setCombo(nextCombo);
        setBestCombo(nextBest);
        setCorrectCount((c) => c + 1);
        const pts = computeArcadeMiniGamePoints('STANDARD', diffCfg.xpMultiplier, { streak: nextCombo });
        nextScore = score + pts;
        setScore(nextScore);
        const tier = getComboMultiplierInfo(nextCombo);
        flashScorePop(
          tier.isFever ? `🔥 +${pts} FEVER 3×!` : tier.multiplier > 1 ? `⚡ +${pts} (${tier.multiplier}×)` : `+${pts}`,
          tier.isFever ? 'fever' : 'hit'
        );
        recordArcadeOutcome(true, pts, nextCombo, `Hit: ${cur.targetLabel}`);

        if (activeMode === 'ROCKET' && !hostArcadeRoom) {
          setRocketLanes((prev) => {
            const updated = prev.map((ln, idx) =>
              idx === 0
                ? { ...ln, dist: Math.min(ln.goal, ln.dist + 165) }
                : { ...ln, dist: Math.min(ln.goal, ln.dist + 75) }
            );
            const winner = updated.find((l) => l.dist >= l.goal);
            if (winner) {
              setRocketWinner(winner.name);
              void completeArcadeRun('Rocket Fuel Race', nextScore, 95, waveIdx + 1, nextBest);
            }
            return updated;
          });
        }
      } else {
        playGameSound('answer-wrong');
        setCombo(0);
        flashScorePop(isArabic ? 'خطأ!' : 'MISS', 'miss');
        recordArcadeOutcome(false, 0, 0, `Missed: ${cur.targetLabel}`);
        recordMistake({
          source: 'ARCADE',
          prompt: cur.targetLabel,
          correctAnswer: cur.answer,
          userAnswer: opt,
          explanation: cur.hintLabel,
          cefrLevel: String(profile.learningLevel),
        });
        if (activeMode === 'BALLOON' || activeMode === 'METEOR' || activeMode === 'AR_METEOR') {
          setHearts((h) => Math.max(0, h - 1));
        } else if (activeMode === 'ROCKET' && !hostArcadeRoom) {
          setRocketLanes((prev) =>
            prev.map((ln, idx) => (idx === 1 ? { ...ln, dist: Math.min(ln.goal, ln.dist + 130) } : ln))
          );
        }
        toast(`Correct answer: ${cur.answer}`, 'error');
      }

      const nextWave = waveIdx + 1;
      const resetNorm = activeMode === 'BALLOON' ? 0.78 : activeMode === 'AR_RUNNER' ? 0.88 : 0.12;
      progressNormRef.current = resetNorm;
      setProgressNorm(resetNorm);
      if (activeMode !== 'DASH' && activeMode !== 'AR_BLITZ' && nextWave >= waves.length) {
        const title = cards.find((c) => c.id === activeMode)?.title || activeMode || 'Arcade';
        const acc = Math.round(((correctCount + (isRight ? 1 : 0)) / Math.max(1, totalAnswered + 1)) * 100);
        void completeArcadeRun(title, nextScore, acc, waves.length, nextBest);
      } else {
        setWaveIdx(nextWave % waves.length);
      }
    },
    [activeMode, bestCombo, cards, combo, completeArcadeRun, correctCount, diffCfg.xpMultiplier, finished, flashScorePop, hostArcadeRoom, isArabic, playGameSound, profile.learningLevel, recordArcadeOutcome, recordMistake, score, toast, totalAnswered, waveIdx, waves]
  );

  const handleSurpriseMe = useCallback(() => {
    const pool = visibleCards.length > 0 ? visibleCards : cards;
    if (pool.length === 0) return;
    const picked = pool[Math.floor(Math.random() * pool.length)];
    sfx.playClick();
    startMode(picked.id);
  }, [cards, sfx, startMode, visibleCards]);

  const handleUsePowerUp = useCallback(
    (powerUpId: ArcadePowerUpId) => {
      if (!activeMode || finished) return;
      const owned = gamification.inventory[powerUpId] || 0;
      if (owned <= 0) return;

      if (powerUpId === 'freeze') {
        if (frozenUntilMs > Date.now()) return;
        setGamification((prev) => consumePowerUp(prev, 'freeze').nextState);
        setFrozenUntilMs(Date.now() + 5000);
        playSoundEffect('answer-reveal');
        flashScorePop('❄️ +5s', 'power');
        toast(isArabic ? '❄️ تم تجميد الوقت لمدة 5 ثوانٍ!' : '❄️ Time frozen for 5 seconds!', 'info');
        return;
      }

      if (powerUpId === 'fiftyFifty') {
        const curWave = waves[waveIdx];
        const curDuel = duelRounds[duelIdx % Math.max(1, duelRounds.length)];
        if (activeMode === 'DUEL' || activeMode === 'AR_DUEL') {
          if (!curDuel) return;
          const wrongIdxs = curDuel.opts
            .map((_, i) => (i !== curDuel.oddIndex ? i : -1))
            .filter((i) => i >= 0 && !hiddenIndices.includes(i));
          if (wrongIdxs.length === 0) return;
          setGamification((prev) => consumePowerUp(prev, 'fiftyFifty').nextState);
          setHiddenIndices((prev) => [...new Set([...prev, ...wrongIdxs.slice(0, 2)])]);
        } else if (curWave) {
          const wrongIdxs = curWave.opts
            .map((o, i) => (o !== curWave.answer ? i : -1))
            .filter((i) => i >= 0 && !hiddenIndices.includes(i));
          if (wrongIdxs.length === 0) return;
          setGamification((prev) => consumePowerUp(prev, 'fiftyFifty').nextState);
          setHiddenIndices((prev) => [...new Set([...prev, ...wrongIdxs.slice(0, 2)])]);
        } else {
          return;
        }
        sfx.playPop();
        flashScorePop('✂️ 50/50', 'power');
        return;
      }

      if (powerUpId === 'extraHeart') {
        if (hearts >= 3) return;
        setGamification((prev) => consumePowerUp(prev, 'extraHeart').nextState);
        setHearts((h) => Math.min(3, h + 1));
        sfx.playSuccess();
        flashScorePop('❤️ +1', 'power');
        return;
      }

      if (powerUpId === 'hint') {
        if (activeMode === 'DETECTIVE' || activeMode === 'AR_DETECTIVE') {
          const unguessed = Array.from(detectiveTarget).find((c) => !detectiveGuessed.includes(c));
          if (!unguessed) return;
          setGamification((prev) => consumePowerUp(prev, 'hint').nextState);
          setDetectiveGuessed((prev) => [...prev, unguessed]);
          playSoundEffect('answer-reveal');
          flashScorePop(`💡 ${unguessed}`, 'power');
          return;
        }
        if (activeMode === 'VAULT' || activeMode === 'AR_VAULT') {
          const targetChars = Array.from(vaultWord);
          const idx = Array.from(vaultInput).length;
          if (idx >= targetChars.length) return;
          setGamification((prev) => consumePowerUp(prev, 'hint').nextState);
          setVaultInput((v) => v + targetChars[idx]);
          playSoundEffect('answer-reveal');
          flashScorePop(`💡 ${targetChars[idx]}`, 'power');
        }
      }
    },
    [activeMode, detectiveGuessed, detectiveTarget, duelIdx, duelRounds, finished, flashScorePop, frozenUntilMs, gamification.inventory, hearts, hiddenIndices, isArabic, playSoundEffect, sfx, toast, vaultInput, vaultWord, waveIdx, waves]
  );

  // Global 1-4 keyboard shortcut listener for Blitz / Wave / Duel games
  useEffect(() => {
    if (!activeMode || finished) return;
    const isWaveHotkeyMode =
      activeMode === 'DASH' ||
      activeMode === 'AR_BLITZ' ||
      activeMode === 'BALLOON' ||
      activeMode === 'METEOR' ||
      activeMode === 'AR_METEOR' ||
      activeMode === 'ROCKET' ||
      activeMode === 'AR_RUNNER';
    const isDuelHotkeyMode = activeMode === 'DUEL' || activeMode === 'AR_DUEL';
    if (!isWaveHotkeyMode && !isDuelHotkeyMode) return;

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const num = Number(e.key);
      if (num < 1 || num > 4 || Number.isNaN(num)) return;
      const idx = num - 1;
      if (hiddenIndices.includes(idx)) return;

      if (isWaveHotkeyMode) {
        const cur = waves[waveIdx];
        if (!cur || !cur.opts[idx]) return;
        e.preventDefault();
        if (activeMode === 'AR_RUNNER') setRunnerLane(idx);
        handleWaveOption(cur.opts[idx]);
      } else if (isDuelHotkeyMode) {
        const round = duelRounds[duelIdx % Math.max(1, duelRounds.length)];
        if (!round || !round.opts[idx]) return;
        e.preventDefault();
        setHiddenIndices([]);
        setTotalAnswered((n) => n + 1);
        if (idx === round.oddIndex) {
          sfx.playSuccess();
          const nextC = combo + 1;
          setCombo(nextC);
          setBestCombo((b) => Math.max(b, nextC));
          setCorrectCount((c) => c + 1);
          const pts = computeArcadeMiniGamePoints('STANDARD', diffCfg.xpMultiplier, { streak: nextC });
          setScore((s) => s + pts);
          const tier = getComboMultiplierInfo(nextC);
          flashScorePop(
            tier.isFever ? `🔥 +${pts} FEVER 3×!` : `+${pts}`,
            tier.isFever ? 'fever' : 'hit'
          );
          recordArcadeOutcome(true, pts, nextC, round.scenarioTitle || 'Duel hit');
        } else {
          sfx.playError();
          setCombo(0);
          flashScorePop(isArabic ? 'خطأ!' : 'MISS', 'miss');
          recordArcadeOutcome(false, 0, 0, round.scenarioTitle || 'Duel miss');
          toast(round.explanation, 'error');
        }
        setDuelIdx((i) => i + 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeMode, combo, diffCfg.xpMultiplier, duelIdx, duelRounds, finished, flashScorePop, handleWaveOption, hiddenIndices, isArabic, recordArcadeOutcome, sfx, toast, waveIdx, waves]);

  const handleSendHostChat = (e?: React.FormEvent, customText?: string) => {
    if (e) e.preventDefault();
    if (hostChatSendingRef.current) return;
    const text = (customText ?? hostChatInput).trim();
    if (!text) return;
    hostChatSendingRef.current = true;
    if (!customText) setHostChatInput('');
    playGameSound(customText ? 'sticker-pop' : 'button-click');
    sendHostArcadeChatMessage(text);
    window.setTimeout(() => {
      hostChatSendingRef.current = false;
      if (!customText) hostChatInputRef.current?.focus();
    }, 0);
  };

  const renderHostRoomChatCard = () => {
    if (!hostArcadeRoom) return null;
    return (
      <ArcadeHostChatCard
        room={hostArcadeRoom}
        currentUid={currentUid}
        isHostOfRoom={isHostOfRoom}
        isOfflineCloud={hostArcadeMode === 'CLOUD' && isOfflineMode}
        isArabic={isArabic}
        chatInput={hostChatInput}
        stickerOpen={hostStickerOpen}
        feedRef={hostChatFeedRef}
        inputRef={hostChatInputRef}
        onChatInputChange={setHostChatInput}
        onToggleSticker={() => setHostStickerOpen((v) => !v)}
        onCloseSticker={() => setHostStickerOpen(false)}
        onSendChat={handleSendHostChat}
        onDeleteMessage={deleteHostArcadeChatMessage}
        onPlayClick={() => playGameSound('button-click')}
      />
    );
  };

  // Live Host Multiplayer HUD bar + expandable ArcadeTeamProgress & Player Chat inside active games
  const renderHostLiveHud = () => {
    if (!hostArcadeRoom) return null;
    const myTeam = hostArcadeRoom.teams.find((t) => t.id === myRoomTeamId);
    const totalPts = hostArcadeRoom.teams.reduce((sum, t) => sum + (hostArcadeRoom.teamMetrics[t.id]?.points || 0), 0);

    return (
      <div className="team-hud stack-sm">
        <div className="row-between row-wrap">
          <div className="row-wrap">
            <span className="badge-pill mono" style={{ background: 'var(--primary)', color: '#FFFFFF' }}>
              PIN: {hostArcadeRoom.roomCode}
            </span>
            <span className="small" style={{ fontWeight: 800 }}>
              {isHostOfRoom ? '👑 Host Match' : `Player · ${myTeam?.name || 'Team'}`}
            </span>
            <span className="xs muted">{Object.keys(hostArcadeRoom.players).length} online</span>
          </div>
          <div className="row-wrap">
            {hostArcadeMode === 'LOCAL' && isHostOfRoom ? (
              <button
                type="button"
                className="btn btn-mint btn-sm"
                disabled={bridgingCloud}
                onClick={async () => {
                  if (isOfflineMode) {
                    setCloudPromptAction('BRIDGE');
                    return;
                  }
                  setBridgingCloud(true);
                  try {
                    await connectLocalArcadeToCloud();
                  } catch (err) {
                    if (err instanceof Error && err.message === 'CLOUD_SIGN_IN_REQUIRED') {
                      setCloudPromptAction('BRIDGE');
                    } else {
                      toast(formatRoomErrorMessage(err, 'Unable to connect to Cloud.'), 'error');
                    }
                  } finally {
                    setBridgingCloud(false);
                  }
                }}
              >
                {bridgingCloud ? 'Connecting...' : '☁️ Connect to Cloud'}
              </button>
            ) : null}
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => {
                setShowRoomChatInGame((v) => !v);
                setShowLiveDashInGame(false);
              }}
            >
              {showRoomChatInGame ? 'Hide Chat' : `💬 Player Chat (${hostArcadeRoom.messages?.length || 0})`}
            </button>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => {
                setShowLiveDashInGame((v) => !v);
                setShowRoomChatInGame(false);
              }}
            >
              {showLiveDashInGame ? 'Hide Team Dash' : '📊 Live Team Dash'}
            </button>
          </div>
        </div>

        {hostArcadeMode === 'LOCAL' && !isHostOfRoom && hostArcadeRoom.bridgedCloudPin ? (
          <div className="cloud-bridge-banner">
            <span className="small" style={{ fontWeight: 700 }}>
              ☁️ Host connected this room to Cloud (<span className="mono">{hostArcadeRoom.bridgedCloudPin}</span>).
            </span>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={async () => {
                try {
                  await joinHostArcadeRoom({
                    roomCode: hostArcadeRoom.bridgedCloudPin || hostArcadeRoom.roomCode,
                    nickname: joinNickInput || profile.displayName,
                    preferredMode: 'CLOUD',
                  });
                } catch (err) {
                  toast(formatRoomErrorMessage(err, 'Unable to switch to Cloud room.'), 'error');
                }
              }}
            >
              Switch to Cloud Room →
            </button>
          </div>
        ) : null}

        {totalPts > 0 ? (
          <div className="tug-bar-track">
            {hostArcadeRoom.teams.map((t) => {
              const pts = hostArcadeRoom.teamMetrics[t.id]?.points || 0;
              const pct = Math.max(8, Math.round((pts / totalPts) * 100));
              return (
                <div
                  key={t.id}
                  style={{ width: `${pct}%`, background: avatarColorForTag(t.accentColor) }}
                  title={`${t.name}: ${pts} pts`}
                />
              );
            })}
          </div>
        ) : null}

        {showRoomChatInGame ? renderHostRoomChatCard() : null}

        {showLiveDashInGame ? (
          <ArcadeTeamProgress
            title={
              isArabic
                ? `${hostArcadeRoom.gameTitle} · ترتيب الغرفة المباشر`
                : `${hostArcadeRoom.gameTitle} · Live Room Standings`
            }
            roomCode={hostArcadeRoom.roomCode}
            hostName={hostArcadeRoom.hostName}
            status={hostArcadeRoom.status}
            teams={hostArcadeRoom.teams}
            teamMetrics={hostArcadeRoom.teamMetrics}
            myTeamId={myRoomTeamId}
            isArabic={isArabic}
          />
        ) : null}
      </div>
    );
  };

  // Finish Banner using shared bilingual RoundRecapCard
  const renderFinishScreen = (subtitle: string) => {
    const activeDef = cards.find((c) => c.id === activeMode);
    const displayGameTitle = activeDef
      ? activeDef.lang === 'AR'
        ? activeDef.title
        : isArabic && activeDef.titleAr
        ? activeDef.titleAr
        : activeDef.title
      : isArabic
      ? 'جولة الأركيد'
      : 'Arcade Round';
    const estimatedXp = Math.max(20, Math.round((correctCount * 14 + bestCombo * 5) * diffCfg.xpMultiplier));
    const stats = computeRoundRecapStats({
      score,
      correct: correctCount,
      total: Math.max(1, totalAnswered),
      bestStreak: bestCombo,
      xpEarned: estimatedXp,
    });
    return (
      <RoundRecapCard
        gameTitle={displayGameTitle}
        stats={stats}
        subtitle={subtitle}
        isArabic={isArabic}
        onCopySuccess={(msg) => toast(msg, 'info')}
        onPlayAgain={() => activeMode && startMode(activeMode)}
        playAgainLabel={isArabic ? '▶ العب مجدداً' : '▶ Play Again'}
        onBack={() => setActiveMode(null)}
        backLabel={isArabic ? '← العودة للأركيد' : '← Back to Arcade'}
        testId="arcade-round-recap"
      >
        {lastRewardSummary ? (
          <div
            className="arcade-recap-rewards stack-xs"
            dir={isArabic ? 'rtl' : 'ltr'}
            data-testid="arcade-recap-rewards"
          >
            <div className="arcade-recap-reward-row">
              <span className="arcade-reward-chip is-coins">
                🪙 <bdi dir="ltr">+{lastRewardSummary.coinsEarned}</bdi>{' '}
                {isArabic ? 'عملة' : 'Coins'}
              </span>
              <span className="arcade-reward-chip is-stars" aria-label={`${lastRewardSummary.starsEarned} stars`}>
                {[0, 1, 2].map((i) => (
                  <span key={i} className={i < lastRewardSummary.starsEarned ? 'is-lit' : 'is-dim'}>
                    ★
                  </span>
                ))}
              </span>
              {lastRewardSummary.isNewBest ? (
                <span className="arcade-reward-chip is-best">
                  🏅 {isArabic ? 'رقم قياسي جديد!' : 'NEW BEST!'}
                </span>
              ) : null}
              {lastRewardSummary.featuredBonusCoins > 0 ? (
                <span className="arcade-reward-chip is-featured">
                  ✨ {isArabic ? 'مضاعفة اليوم 2×' : '2× Daily Bonus'}
                </span>
              ) : null}
              {lastRewardSummary.rankedUp ? (
                <span className="arcade-reward-chip is-rankup">
                  {lastRewardSummary.newRank.icon}{' '}
                  {isArabic
                    ? `ترقية إلى ${lastRewardSummary.newRank.nameAr}!`
                    : `Rank Up: ${lastRewardSummary.newRank.nameEn}!`}
                </span>
              ) : null}
            </div>
            {lastRewardSummary.newlyUnlockedAchievements.length > 0 ? (
              <div className={`xs ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 700, color: 'var(--primary)' }}>
                🏆{' '}
                {isArabic ? 'كؤوس جديدة: ' : 'Trophies Unlocked: '}
                {lastRewardSummary.newlyUnlockedAchievements
                  .map((a) => `${a.icon} ${isArabic ? a.titleAr : a.titleEn}`)
                  .join(' · ')}
              </div>
            ) : null}
            {lastRewardSummary.claimableMissionsCount > 0 ? (
              <div className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 700 }}>
                🎯{' '}
                {isArabic
                  ? `لديك ${lastRewardSummary.claimableMissionsCount} مهمة جاهزة للاستلام في الأركيد!`
                  : `${lastRewardSummary.claimableMissionsCount} daily mission(s) ready to claim in the Arcade Hub!`}
              </div>
            ) : null}
          </div>
        ) : null}
        {hostArcadeRoom ? (
          <div style={{ textAlign: isArabic ? 'right' : 'left' }}>
            <ArcadeTeamProgress
              title={
                isArabic
                  ? 'الترتيب النهائي لغرفة اللاعبين'
                  : 'Host Multiplayer Final Standings'
              }
              roomCode={hostArcadeRoom.roomCode}
              hostName={hostArcadeRoom.hostName}
              status="FINISHED"
              teams={hostArcadeRoom.teams}
              teamMetrics={hostArcadeRoom.teamMetrics}
              myTeamId={myRoomTeamId}
              isArabic={isArabic}
            />
          </div>
        ) : null}
      </RoundRecapCard>
    );
  };

  // ---------------- RENDER ACTIVE MINI-GAME ----------------
  if (activeMode) {
    const activeDef = cards.find((c) => c.id === activeMode);
    const isArabicMode = activeDef?.lang === 'AR';

    const renderBody = () => {
      if (finished) {
        return renderFinishScreen(
          rocketWinner
            ? `Winner: ${rocketWinner}! Best Streak: ${bestCombo}x`
            : `${correctCount}/${Math.max(1, totalAnswered)} hits · Best Streak: ${bestCombo}x`
        );
      }

      // 0) Roblox Animated Mini-Games (ROBLOX_OBBY, ROBLOX_MM2, ROBLOX_DOORS)
      if (activeMode === 'ROBLOX_OBBY' || activeMode === 'ROBLOX_MM2' || activeMode === 'ROBLOX_DOORS') {
        return (
          <RobloxArcadeStage
            mode={activeMode}
            difficulty={difficulty}
            playerName={profile.displayName || 'Player'}
            isArabic={isArabic}
            onTaskRecord={(correct, pts, st, label) => recordArcadeOutcome(correct, pts, st, label)}
            onRecordMistake={(m) =>
              recordMistake({
                source: 'ARCADE',
                prompt: m.prompt,
                correctAnswer: m.english,
                explanation: m.arabic ? `${m.source}: ${m.arabic}` : m.source,
                cefrLevel: String(profile.learningLevel),
              })
            }
            onFinish={(title, finalScore, accuracyPct, tasksTotal, bestS) => {
              setScore(finalScore);
              setCorrectCount(Math.round((accuracyPct / 100) * Math.max(1, tasksTotal)));
              setTotalAnswered(Math.max(1, tasksTotal));
              setBestCombo(bestS);
              void completeArcadeRun(title, finalScore, accuracyPct, tasksTotal, bestS);
            }}
            sfx={sfx}
            toast={toast}
          />
        );
      }

      // 1) Timed Blitz (DASH & AR_BLITZ)
      if (activeMode === 'DASH' || activeMode === 'AR_BLITZ') {
        const cur = waves[waveIdx];
        if (!cur) return null;
        return (
          <div className="stack-md">
            <div className="row-between row-wrap">
              <span className="badge-pill card-soft-secondary mono">⏱ {timeLeft}s</span>
              <span className={`mono ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 800 }}>
                {isArabic ? (
                  <>النقاط: <bdi dir="ltr">{score}</bdi> · 🔥<bdi dir="ltr">{combo}x</bdi></>
                ) : (
                  <>Score: {score} · 🔥{combo}x</>
                )}
              </span>
            </div>
            <WordStageCanvas
              title={cur.targetLabel}
              subtitle={cur.hintLabel || 'Select the exact matching translation!'}
              badgeText={isArabicMode ? 'عربي' : 'BLITZ'}
            />
            <div className="grid-2" dir="ltr" key={`blitz-grid-${waveIdx}`}>
              {cur.opts.map((opt, idx) => (
                <button
                  key={`blitz-${waveIdx}-${idx}`}
                  type="button"
                  dir="ltr"
                  disabled={hiddenIndices.includes(idx)}
                  className="btn btn-outline"
                  style={{
                    minHeight: 56,
                    opacity: hiddenIndices.includes(idx) ? 0.25 : 1,
                    justifyContent: 'space-between',
                    whiteSpace: 'normal',
                  }}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    handleWaveOption(opt);
                  }}
                >
                  <span className="badge-pill card-soft-primary mono">{idx + 1}</span>
                  <span
                    dir={resolveTextDirection(opt)}
                    className={`flex-1 ${hasArabicChars(opt) ? 'arabic-text' : 'ltr-text'}`}
                    style={{ textAlign: 'center' }}
                  >
                    {opt}
                  </span>
                </button>
              ))}
            </div>
          </div>
        );
      }

      // 2) Canvas Animated Games: BALLOON / METEOR / AR_METEOR / ROCKET / AR_RUNNER
      if (
        activeMode === 'BALLOON' ||
        activeMode === 'METEOR' ||
        activeMode === 'AR_METEOR' ||
        activeMode === 'ROCKET' ||
        activeMode === 'AR_RUNNER'
      ) {
        const cur = waves[waveIdx];
        if (!cur) return null;
        const canvasKind =
          activeMode === 'BALLOON'
            ? 'BALLOON'
            : activeMode === 'ROCKET'
            ? 'ROCKET'
            : activeMode === 'AR_RUNNER'
            ? 'AR_RUNNER'
            : 'METEOR';

        return (
          <div className="stack-md">
            <div className="row-between row-wrap">
              {activeMode !== 'ROCKET' ? (
                <span className="badge-pill card-soft-secondary mono">
                  {'❤️'.repeat(Math.max(0, hearts))}
                </span>
              ) : (
                <span className="badge-pill card-soft-primary">🚀 First to 1,000m</span>
              )}
              <span className="badge-pill card-soft-primary mono">
                Wave {waveIdx + 1}/{waves.length}
              </span>
              <span className="mono" style={{ fontWeight: 800 }}>
                {score} pts · 🔥{combo}x
              </span>
            </div>

            {cur.scenarioTitle ? (
              <div className="scenario-briefing-card stack-xs" dir={isArabicMode ? 'rtl' : 'ltr'}>
                <div className="row-between row-wrap">
                  <strong className="small">{cur.scenarioTitle}</strong>
                  {cur.caseLocation ? <span className="xs muted">📍 {cur.caseLocation}</span> : null}
                </div>
                {cur.missionObjective ? <div className="xs muted">🎯 {cur.missionObjective}</div> : null}
              </div>
            ) : null}

            <div className="card card-soft-primary row-between">
              <div className="stack-xs" style={{ gap: 2, flex: 1 }}>
                <span className="xs muted ltr-text">
                  {activeMode === 'BALLOON'
                    ? 'Tap the matching balloon on the canvas or below:'
                    : activeMode === 'AR_RUNNER'
                    ? 'Tap the matching space lane on the canvas or buttons below:'
                    : 'Choose the right target to fire!'}
                </span>
                <div
                  dir={resolveTextDirection(cur.targetLabel)}
                  className={`display-title ${hasArabicChars(cur.targetLabel) ? 'arabic-text' : 'ltr-text'}`}
                  style={{ fontSize: '1.35rem' }}
                >
                  {cur.targetLabel}
                </div>
              </div>
              {cur.speakText ? (
                <button
                  type="button"
                  className="btn-icon"
                  aria-label="Speak prompt"
                  onClick={() => ttsSpeaker.speak(cur.speakText || '')}
                >
                  🔊
                </button>
              ) : null}
            </div>

            <AnimatedArcadeCanvas
              kind={canvasKind}
              wave={cur}
              progressNorm={progressNorm}
              hearts={hearts}
              maxHearts={3}
              lanes={rocketLanes}
              runnerLane={runnerLane}
              runnerOpts={cur.opts}
              onCanvasOptionHit={handleWaveOption}
              onRunnerLanePick={(laneIdx) => {
                setRunnerLane(laneIdx);
                const opt = cur.opts[laneIdx];
                if (opt) handleWaveOption(opt);
              }}
            />

            <div className="grid-2" dir="ltr" key={`wave-grid-${waveIdx}`}>
              {cur.opts.map((opt, idx) => (
                <button
                  key={`wave-${waveIdx}-${idx}`}
                  type="button"
                  dir="ltr"
                  disabled={hiddenIndices.includes(idx)}
                  className="btn btn-outline"
                  style={{
                    minHeight: 54,
                    opacity: hiddenIndices.includes(idx) ? 0.25 : 1,
                    justifyContent: 'space-between',
                    whiteSpace: 'normal',
                  }}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    if (activeMode === 'AR_RUNNER') setRunnerLane(idx);
                    handleWaveOption(opt);
                  }}
                >
                  <span className="badge-pill card-soft-primary mono">{idx + 1}</span>
                  <span
                    dir={resolveTextDirection(opt)}
                    className={`flex-1 ${hasArabicChars(opt) ? 'arabic-text' : 'ltr-text'}`}
                    style={{ textAlign: 'center' }}
                  >
                    {opt}
                  </span>
                </button>
              ))}
            </div>
          </div>
        );
      }

      // 3) Detective (EN & AR)
      if (activeMode === 'DETECTIVE' || activeMode === 'AR_DETECTIVE') {
        const chars = Array.from(detectiveTarget);
        const allFound = chars.length > 0 && chars.every((c) => detectiveGuessed.includes(c));
        const lost = detectiveWrong >= diffCfg.detectiveLives;
        return (
          <div className="stack-md">
            <div className="row-between">
              <span className="badge-pill card-soft-secondary mono">
                Lives: {Math.max(0, diffCfg.detectiveLives - detectiveWrong)}/{diffCfg.detectiveLives}
              </span>
              <div className="row">
                {!isArabicMode ? (
                  <button
                    type="button"
                    className="btn-icon"
                    aria-label="Hear target word"
                    onClick={() => ttsSpeaker.speak(detectiveTarget)}
                  >
                    🔊
                  </button>
                ) : null}
                <button
                  type="button"
                  className="chip"
                  disabled={detectiveHintUsed || allFound || lost}
                  onClick={() => {
                    const unguessed = chars.find((c) => !detectiveGuessed.includes(c));
                    if (unguessed) {
                      setDetectiveGuessed((prev) => [...prev, unguessed]);
                      setDetectiveHintUsed(true);
                      playSoundEffect('answer-reveal');
                    }
                  }}
                >
                  {isArabic ? '💡 تلميح' : '💡 Hint'}
                </button>
              </div>
            </div>

            <div className="card card-soft-primary bilingual-pair">
              <span className="xs muted">{isArabic ? 'التلميح' : 'CLUE'}</span>
              <div className="bilingual-split">
                <span
                  dir={resolveTextDirection(detectiveMeaning)}
                  className={`card-title ${hasArabicChars(detectiveMeaning) ? 'arabic-text' : 'ltr-text'}`}
                  style={{ margin: 0 }}
                >
                  {detectiveMeaning}
                </span>
                {detectiveClue ? (
                  <span
                    dir={resolveTextDirection(detectiveClue)}
                    className={`small muted ${hasArabicChars(detectiveClue) ? 'arabic-text' : 'ltr-text'}`}
                  >
                    {detectiveClue}
                  </span>
                ) : null}
              </div>
            </div>

            <div className="row row-wrap" style={{ justifyContent: 'center', gap: 8 }} dir={isArabicMode ? 'rtl' : 'ltr'}>
              {chars.map((ch, idx) => {
                const shown = detectiveGuessed.includes(ch) || lost;
                return (
                  <div
                    key={idx}
                    className={`vault-cell ${shown ? (allFound ? 'hit' : 'filled') : ''}`}
                    style={{ width: 42, height: 48 }}
                  >
                    {shown ? ch : ''}
                  </div>
                );
              })}
            </div>

            <div className="alpha-pad" dir={isArabicMode ? 'rtl' : 'ltr'}>
              {detectivePool.map((ch) => {
                const picked = detectiveGuessed.includes(ch);
                const hit = picked && detectiveTarget.includes(ch);
                const miss = picked && !detectiveTarget.includes(ch);
                return (
                  <button
                    key={ch}
                    type="button"
                    disabled={picked || allFound || lost}
                    className={`alpha-key ${hit ? 'hit' : miss ? 'miss' : ''}`}
                    onClick={() => {
                      const nextGuessed = [...detectiveGuessed, ch];
                      setDetectiveGuessed(nextGuessed);
                      if (detectiveTarget.includes(ch)) {
                        sfx.playSuccess();
                        const letterPts = computeArcadeMiniGamePoints('BONUS', diffCfg.xpMultiplier);
                        setScore((s) => s + letterPts);
                        recordArcadeOutcome(true, letterPts, 1, `Letter match: ${ch}`);
                        if (chars.every((c) => nextGuessed.includes(c))) {
                          const decodePts = computeArcadeMiniGamePoints('CHALLENGE', diffCfg.xpMultiplier);
                          const finalS = score + letterPts + decodePts;
                          setScore(finalS);
                          setCorrectCount(1);
                          setTotalAnswered(1);
                          recordArcadeOutcome(true, decodePts, 2, `Decoded ${detectiveTarget}`);
                          void completeArcadeRun(
                            isArabicMode ? 'كاشف الكلمة العربية' : 'Word Detective',
                            finalS,
                            Math.round(((diffCfg.detectiveLives - detectiveWrong) / diffCfg.detectiveLives) * 100),
                            1,
                            1
                          );
                        }
                      } else {
                        sfx.playError();
                        const nextWrong = detectiveWrong + 1;
                        setDetectiveWrong(nextWrong);
                        recordArcadeOutcome(false, 0, 0, `Wrong letter: ${ch}`);
                        if (nextWrong >= diffCfg.detectiveLives) {
                          recordMistake({
                            source: 'ARCADE',
                            prompt: detectiveClue || detectiveMeaning,
                            correctAnswer: detectiveTarget,
                            userAnswer: nextGuessed.join(''),
                            explanation: detectiveMeaning,
                            cefrLevel: String(profile.learningLevel),
                          });
                          toast(
                            isArabic ? `الكلمة كانت: ${detectiveTarget}` : `Word was: ${detectiveTarget}`,
                            'error'
                          );
                          void completeArcadeRun(
                            isArabicMode ? 'كاشف الكلمة العربية' : 'Word Detective',
                            score,
                            40,
                            1,
                            0
                          );
                        }
                      }
                    }}
                  >
                    {ch}
                  </button>
                );
              })}
            </div>
          </div>
        );
      }

      // 4) Crime Mystery (with Structured Case Scenario Briefing)
      if (activeMode === 'CRIME') {
        return (
          <ArcadeCrimeStage
            casesPool={casesPool}
            caseIdx={caseIdx}
            isArabic={isArabic}
            showCaseTip={showCaseTip}
            interrogatedIds={interrogatedIds}
            pickedSuspectId={pickedSuspectId}
            onToggleTip={() => setShowCaseTip((v) => !v)}
            onInterrogate={(suspectId) => {
              sfx.playClick();
              if (!interrogatedIds.includes(suspectId)) {
                setInterrogatedIds((p) => [...p, suspectId]);
              }
            }}
            onAccuse={(curCase, suspectId) => {
              const sus = curCase.suspects.find((s) => s.id === suspectId);
              if (!sus) return;
              setPickedSuspectId(sus.id);
              setTotalAnswered((n) => n + 1);
              if (sus.isGuilty) {
                sfx.playSuccess();
                const nextC = combo + 1;
                setCombo(nextC);
                setBestCombo((b) => Math.max(b, nextC));
                const solvePts = computeArcadeMiniGamePoints('CASE_SOLVE', diffCfg.xpMultiplier, { streak: nextC });
                setScore((s) => s + solvePts);
                setCorrectCount((c) => c + 1);
                flashScorePop(`+${solvePts}`, nextC >= 3 ? 'fever' : 'hit');
                recordArcadeOutcome(true, solvePts, nextC, `Solved ${curCase.title}`);
                toast(
                  isArabic
                    ? `تم حل القضية! ${sus.name} هو المذنب!`
                    : `Case solved! ${sus.name} was guilty!`,
                  'info'
                );
              } else {
                sfx.playError();
                setCombo(0);
                recordArcadeOutcome(false, 0, 0, `Wrong suspect on ${curCase.title}`);
                const guiltySuspect = curCase.suspects.find((s) => s.isGuilty);
                recordMistake({
                  source: 'ARCADE',
                  prompt: `Crime Mystery: ${curCase.title}`,
                  correctAnswer: guiltySuspect?.name || 'Guilty Suspect',
                  userAnswer: sus.name,
                  explanation: curCase.detectiveClue,
                  cefrLevel: String(curCase.cefrLevel),
                });
                toast(
                  isArabic
                    ? 'مشتبه به خاطئ! تحقق من تلميح المحقق.'
                    : 'Wrong suspect! Check the forensic tip.',
                  'error'
                );
              }
            }}
            onFinishInvestigation={() =>
              void completeArcadeRun(
                isArabic ? 'لغز الجريمة' : 'Crime Mystery',
                score,
                Math.round((correctCount / Math.max(1, totalAnswered)) * 100),
                totalAnswered,
                correctCount
              )
            }
            onNextCase={() => {
              if (caseIdx + 1 >= casesPool.length) {
                void completeArcadeRun(
                  isArabic ? 'لغز الجريمة' : 'Crime Mystery',
                  score,
                  Math.round((correctCount / Math.max(1, totalAnswered)) * 100),
                  casesPool.length,
                  correctCount
                );
              } else {
                setCaseIdx((i) => i + 1);
                setInterrogatedIds([]);
                setPickedSuspectId(null);
                setShowCaseTip(false);
              }
            }}
          />
        );
      }

      // 5) Evidence Board (with Structured Forensic Scenario Briefing)
      if (activeMode === 'EVIDENCE') {
        return (
          <ArcadeEvidenceStage
            evidenceOrder={evidenceOrder}
            selectedEvidenceId={selectedEvidenceId}
            evidenceSolvedIds={evidenceSolvedIds}
            pinnedEvidenceIds={profile.pinnedEvidenceIds}
            evidenceScanned={evidenceScanned}
            pickedEvidenceCulprit={pickedEvidenceCulprit}
            isArabic={isArabic}
            onSelectCard={(cardId) => {
              setSelectedEvidenceId(cardId);
              setEvidenceScanned(false);
              setPickedEvidenceCulprit(null);
              sfx.playClick();
            }}
            onTogglePin={(cardId) => void togglePinEvidence(cardId)}
            onRunScan={() => {
              setEvidenceScanned(true);
              playSoundEffect('answer-reveal');
            }}
            onPickCulprit={(suspectName, culprit, selected) => {
              setPickedEvidenceCulprit(suspectName);
              setTotalAnswered((n) => n + 1);
              if (suspectName === culprit) {
                sfx.playSuccess();
                const nextC = combo + 1;
                setCombo(nextC);
                setBestCombo((b) => Math.max(b, nextC));
                setEvidenceSolvedIds((p) => [...new Set([...p, selected.id])]);
                setCorrectCount((c) => c + 1);
                const matchPts = computeArcadeMiniGamePoints('CHALLENGE', diffCfg.xpMultiplier, { streak: nextC });
                setScore((sc) => sc + matchPts);
                flashScorePop(`+${matchPts}`, nextC >= 3 ? 'fever' : 'hit');
                recordArcadeOutcome(true, matchPts, nextC, `Matched ${selected.title}`);
                toast(
                  isArabic
                    ? `تمت مطابقة الدليل مع ${culprit}!`
                    : `Matched evidence to ${culprit}!`,
                  'info'
                );
              } else {
                sfx.playError();
                setCombo(0);
                recordArcadeOutcome(false, 0, 0, `Misidentified ${selected.title}`);
                recordMistake({
                  source: 'ARCADE',
                  prompt: `Evidence Board: ${selected.title}`,
                  correctAnswer: culprit,
                  userAnswer: suspectName,
                  explanation: selected.englishClue || selected.arabicMeaning,
                  cefrLevel: String(selected.cefrLevel),
                });
                toast(
                  isArabic
                    ? `تحقق من الدليل مجددًا — الجاني هو ${culprit}.`
                    : `Check the clue again — culprit was ${culprit}.`,
                  'error'
                );
              }
            }}
            onSaveReport={() =>
              void completeArcadeRun(
                isArabic ? 'لوحة الأدلة' : 'Evidence Board',
                score ||
                  evidenceSolvedIds.length *
                    computeArcadeMiniGamePoints('CHALLENGE', diffCfg.xpMultiplier),
                Math.round((correctCount / Math.max(1, totalAnswered)) * 100),
                Math.max(1, totalAnswered),
                evidenceSolvedIds.length
              )
            }
          />
        );
      }

      // 6) Vault Codebreaker (EN & AR)
      if (activeMode === 'VAULT' || activeMode === 'AR_VAULT') {
        const targetChars = Array.from(vaultWord);
        const rowsCount = diffCfg.vaultRows;
        const padLetters = isArabicMode ? ARABIC_ALPHABET : EN_ALPHABET;

        const submitVault = () => {
          const clean = isArabicMode ? vaultInput.trim() : vaultInput.trim().toUpperCase();
          if (Array.from(clean).length !== targetChars.length) {
            toast(
              isArabic
                ? `أدخل ${targetChars.length} أحرف أولًا.`
                : `Enter ${targetChars.length} letters first.`,
              'error'
            );
            return;
          }
          const nextGuesses = [...vaultGuesses, clean];
          setVaultGuesses(nextGuesses);
          setVaultInput('');
          setTotalAnswered(nextGuesses.length);
          const won = clean === vaultWord;
          if (won) {
            const finalS = computeArcadeMiniGamePoints('CHALLENGE', diffCfg.xpMultiplier, {
              bonusFlat: Math.max(0, (rowsCount - nextGuesses.length) * 20),
            });
            setScore(finalS);
            setCorrectCount(1);
            recordArcadeOutcome(true, finalS, 1, `Cracked Vault: ${vaultWord}`);
            void completeArcadeRun(
              isArabicMode ? 'خزنة الحروف العربية' : 'Vault Codebreaker',
              finalS,
              100,
              nextGuesses.length,
              1
            );
          } else if (nextGuesses.length >= rowsCount) {
            sfx.playError();
            recordArcadeOutcome(false, 0, 0, 'Vault locked out');
            recordMistake({
              source: 'ARCADE',
              prompt: vaultClue || 'Vault Codebreaker',
              correctAnswer: vaultWord,
              userAnswer: clean,
              explanation: vaultArabicHint || undefined,
              cefrLevel: String(profile.learningLevel),
            });
            toast(
              isArabic ? `رمز الخزنة كان: ${vaultWord}` : `Vault code was: ${vaultWord}`,
              'error'
            );
            void completeArcadeRun(
              isArabicMode ? 'خزنة الحروف العربية' : 'Vault Codebreaker',
              computeArcadeMiniGamePoints('BONUS', diffCfg.xpMultiplier),
              30,
              nextGuesses.length,
              0
            );
          } else {
            sfx.playFlip();
            recordArcadeOutcome(false, 0, 0, `Vault attempt #${nextGuesses.length}`);
          }
        };

        return (
          <ArcadeVaultStage
            vaultWord={vaultWord}
            vaultClue={vaultClue}
            vaultArabicHint={vaultArabicHint}
            vaultGuesses={vaultGuesses}
            vaultInput={vaultInput}
            vaultHintUsed={vaultHintUsed}
            rowsCount={rowsCount}
            padLetters={padLetters}
            isArabicMode={isArabicMode}
            isArabic={isArabic}
            onRevealNextLetter={() => {
              const idx = Array.from(vaultInput).length;
              if (idx < targetChars.length) {
                setVaultInput((v) => v + targetChars[idx]);
                setVaultHintUsed(true);
                playSoundEffect('answer-reveal');
              }
            }}
            onAppendLetter={(ch, maxLen) => {
              if (Array.from(vaultInput).length < maxLen) {
                sfx.playClick();
                setVaultInput((v) => v + ch);
              }
            }}
            onDeleteLetter={() => {
              const arr = Array.from(vaultInput);
              arr.pop();
              setVaultInput(arr.join(''));
            }}
            onSubmit={submitVault}
          />
        );
      }

      // 7) Speed Duel (EN & AR — with Specific Case Scenario Briefing)
      if (activeMode === 'DUEL' || activeMode === 'AR_DUEL') {
        const round = duelRounds[duelIdx % Math.max(1, duelRounds.length)];
        if (!round) return null;
        return (
          <div className="stack-md">
            <div className="row-between">
              <span className="badge-pill card-soft-secondary mono">⏱ {timeLeft}s</span>
              <span className="mono" style={{ fontWeight: 800 }}>
                {isArabic ? `النقاط: ${score} · 🔥${combo}x` : `Score: ${score} · 🔥${combo}x`}
              </span>
            </div>

            {round.scenarioTitle ? (
              <div className="scenario-briefing-card stack-xs" dir={isArabicMode ? 'rtl' : 'ltr'}>
                <div className="row-between row-wrap">
                  <strong className="small">{round.scenarioTitle}</strong>
                  {round.caseTime ? <span className="badge-pill card-soft-amber">{round.caseTime}</span> : null}
                </div>
                {round.caseLocation ? <div className="xs muted">📍 {round.caseLocation}</div> : null}
                {round.missionObjective ? (
                  <div className="xs" style={{ fontWeight: 800, color: 'var(--primary)' }}>
                    🎯 {round.missionObjective}
                  </div>
                ) : null}
              </div>
            ) : null}

            <div className="card card-soft-primary stack-xs" dir={isArabicMode ? 'rtl' : 'ltr'}>
              <span className="xs muted">{isArabicMode ? 'اختر الإجابة الدقيقة' : 'SPOT THE ODD CLUE'}</span>
              <h2
                dir={resolveTextDirection(round.prompt)}
                className={`card-title ${hasArabicChars(round.prompt) ? 'arabic-text' : 'ltr-text'}`}
                style={{ margin: 0 }}
              >
                {round.prompt}
              </h2>
            </div>
            <div className="grid-2" dir={isArabicMode ? 'rtl' : 'ltr'} key={`duel-grid-${duelIdx}`}>
              {round.opts.map((opt, idx) => (
                <button
                  key={`duel-${duelIdx}-${idx}`}
                  type="button"
                  dir={resolveTextDirection(opt)}
                  disabled={hiddenIndices.includes(idx)}
                  className={`btn btn-outline ${hasArabicChars(opt) ? 'arabic-text' : 'ltr-text'}`}
                  style={{
                    minHeight: 58,
                    opacity: hiddenIndices.includes(idx) ? 0.25 : 1,
                    whiteSpace: 'normal',
                  }}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    setHiddenIndices([]);
                    setTotalAnswered((n) => n + 1);
                    if (idx === round.oddIndex) {
                      sfx.playSuccess();
                      const nextC = combo + 1;
                      setCombo(nextC);
                      setBestCombo((b) => Math.max(b, nextC));
                      setCorrectCount((c) => c + 1);
                      const pts = computeArcadeMiniGamePoints('STANDARD', diffCfg.xpMultiplier, { streak: nextC });
                      setScore((s) => s + pts);
                      const tier = getComboMultiplierInfo(nextC);
                      flashScorePop(
                        tier.isFever ? `🔥 +${pts} FEVER 3×!` : `+${pts}`,
                        tier.isFever ? 'fever' : 'hit'
                      );
                      recordArcadeOutcome(true, pts, nextC, round.scenarioTitle || 'Duel hit');
                    } else {
                      sfx.playError();
                      setCombo(0);
                      flashScorePop(isArabic ? 'خطأ!' : 'MISS', 'miss');
                      recordArcadeOutcome(false, 0, 0, round.scenarioTitle || 'Duel miss');
                      recordMistake({
                        source: 'ARCADE',
                        prompt: round.prompt,
                        correctAnswer: round.opts[round.oddIndex] || '',
                        userAnswer: opt,
                        explanation: round.explanation,
                        cefrLevel: String(profile.learningLevel),
                      });
                      toast(round.explanation, 'error');
                    }
                    setDuelIdx((i) => i + 1);
                  }}
                >
                  <span className="badge-pill card-soft-primary mono" style={{ marginInlineEnd: 6 }}>{idx + 1}</span>
                  {opt}
                </button>
              ))}
            </div>
          </div>
        );
      }

      // 8) 3D Memory Flip
      if (activeMode === 'MEMORY') {
        return (
          <ArcadeMemoryStage
            memTiles={memTiles}
            memMatched={memMatched}
            memFlipped={memFlipped}
            memMoves={memMoves}
            score={score}
            isArabic={isArabic}
            onTileClick={(idx) => {
              const tile = memTiles[idx];
              if (!tile) return;
              const isOpen = memMatched.includes(tile.pairId) || memFlipped.includes(idx);
              if (memLocked || isOpen || memFlipped.includes(idx)) return;
              sfx.playFlip();
              const nextFlipped = [...memFlipped, idx];
              setMemFlipped(nextFlipped);
              if (nextFlipped.length === 2) {
                setMemMoves((m) => m + 1);
                setMemLocked(true);
                const [aIdx, bIdx] = nextFlipped;
                const a = memTiles[aIdx];
                const b = memTiles[bIdx];
                if (a && b && a.pairId === b.pairId) {
                  const nextMatched = [...memMatched, a.pairId];
                  const movesSnapshot = memMoves + 1;
                  arcadeTimerRef.current = window.setTimeout(() => {
                    sfx.playSuccess();
                    setMemMatched(nextMatched);
                    setMemFlipped([]);
                    setMemLocked(false);
                    const pts = computeArcadeMiniGamePoints('MICRO', diffCfg.xpMultiplier, {
                      streak: nextMatched.length,
                    });
                    const nextS = latestRunStatsRef.current.score + pts;
                    setScore((s) => s + pts);
                    setCorrectCount(nextMatched.length);
                    setTotalAnswered(movesSnapshot);
                    flashScorePop(`+${pts}`, nextMatched.length >= 4 ? 'fever' : 'hit');
                    recordArcadeOutcome(true, pts, nextMatched.length, `Matched: ${a.text}`);
                    if (nextMatched.length === 6) {
                      void completeArcadeRun(
                        isArabic ? 'تحدي الذاكرة ثلاثي الأبعاد' : '3D Memory Flip',
                        nextS,
                        100,
                        6,
                        6
                      );
                    }
                  }, 420);
                } else {
                  arcadeTimerRef.current = window.setTimeout(() => {
                    sfx.playError();
                    setMemFlipped([]);
                    setMemLocked(false);
                    recordArcadeOutcome(false, 0, 0, 'Memory mismatch');
                  }, 720);
                }
              }
            }}
          />
        );
      }

      // 9) Spin Wheel
      if (activeMode === 'WHEEL') {
        const wheelTwists = isArabic
          ? [
              'تحدٍ إضافي: أجب بجملة إنجليزية كاملة في أقل من 10 ثوانٍ!',
              'تحدٍ إضافي: تحدَّ زميلك بجانبك لكسر سلسلتك!',
              'تحدٍ إضافي: أضف ترجمة عربية واحدة بعد إنهاء التحدي!',
              'تحدٍ إضافي: تحدّث بحماس المحققين لنيل تصفيق النادي!',
            ]
          : [
              'Bonus Twist: Answer using a full English sentence in under 10 seconds!',
              'Bonus Twist: Challenge the teammate sitting next to you to beat your streak!',
              'Bonus Twist: Add one Arabic translation after completing the prompt!',
              'Bonus Twist: Speak with dramatic detective energy for extra club cheers!',
            ];
        return (
          <div className="stack-md" style={{ alignItems: 'center' }} dir={isArabic ? 'rtl' : 'ltr'}>
            <SpinWheelCanvas slices={wheelSlices} rotationDeg={wheelRot} size={280} />
            <button
              type="button"
              className="btn btn-primary btn-lg"
              disabled={wheelSpinning}
              onClick={() => {
                setWheelSpinning(true);
                sfx.playClick();
                let pickedIdx = Math.floor(Math.random() * wheelSlices.length);
                if (wheelSlices.length > 1 && wheelSlice && wheelSlices[pickedIdx]?.title === wheelSlice.title) {
                  pickedIdx = (pickedIdx + 1) % wheelSlices.length;
                }
                const sliceDeg = 360 / wheelSlices.length;
                const extra = 720 + (360 - pickedIdx * sliceDeg - sliceDeg / 2);
                const targetRot = wheelRot + extra;
                setWheelRot(targetRot);
                arcadeTimerRef.current = window.setTimeout(() => {
                  setWheelSpinning(false);
                  const chosen = wheelSlices[pickedIdx];
                  setWheelSlice(chosen);
                  setWheelTwistNote(wheelTwists[Math.floor(Math.random() * wheelTwists.length)]);
                  playSoundEffect('game-win');
                  triggerConfetti();
                  const wheelPts = computeArcadeMiniGamePoints('BONUS', diffCfg.xpMultiplier, {
                    bonusFlat: chosen.bonusXp * 4,
                  });
                  setScore((s) => s + wheelPts);
                  setGamification((prev) =>
                    recordArcadeRunResult(prev, {
                      modeId: 'WHEEL',
                      score: wheelPts,
                      accuracyPct: 100,
                      correctCount: 1,
                      bestCombo: 1,
                      featuredModeId: featuredModeIdRef.current,
                    }).nextState
                  );
                  recordArcadeOutcome(true, wheelPts, 1, `Wheel: ${chosen.title}`);
                  void awardActivity({
                    activityType: ActivityType.GAME,
                    title: isArabic ? `عجلة الحظ · ${chosen.title}` : `Spin Wheel · ${chosen.title}`,
                    cefrLevel: profile.learningLevel,
                    score: wheelPts,
                    xpDelta: chosen.bonusXp,
                    arcadePlayed: true,
                  });
                }, 850);
              }}
            >
              {wheelSpinning
                ? isArabic ? 'جاري التدوير...' : 'Spinning...'
                : isArabic ? '🎡 أدر العجلة!' : '🎡 Spin the Wheel!'}
            </button>
            {wheelSlice ? (
              <div className="card card-soft-mint stack-xs" style={{ width: '100%' }}>
                <div className="row-between">
                  <strong className="card-title">{wheelSlice.title}</strong>
                  <span className="badge-pill card-soft-amber">+{wheelSlice.bonusXp} XP</span>
                </div>
                <p className="small" style={{ margin: 0 }}>
                  {wheelSlice.challengePrompt}
                </p>
                {wheelTwistNote ? (
                  <span className="xs muted" style={{ fontWeight: 700 }}>
                    🎲 {wheelTwistNote}
                  </span>
                ) : null}
              </div>
            ) : null}
          </div>
        );
      }

      // 10) Arabic Treasure Maze (5x5 grid with Dynamic Solvable Traps & Scenario Briefing)
      if (activeMode === 'AR_MAZE') {
        const curQ = waves[waveIdx % Math.max(1, waves.length)];
        const traps = new Set(mazeTraps);
        const tryMove = (dr: number, dc: number) => {
          if (!mazeAwaitingMove) return;
          const nr = mazePos.r + dr;
          const nc = mazePos.c + dc;
          if (nr < 0 || nr > 4 || nc < 0 || nc > 4) return;
          const key = `${nr},${nc}`;
          setMazePos({ r: nr, c: nc });
          setMazeVisited((prev) => [...new Set([...prev, key])]);
          setMazeAwaitingMove(false);
          setWaveIdx((w) => w + 1);
          if (traps.has(key)) {
            sfx.playError();
            recordArcadeOutcome(false, 0, 0, 'Stepped into maze trap');
            setHearts((h) => Math.max(0, h - 1));
            toast('⚠️ فخ فضائي! خسرت قلباً!', 'error');
          } else if (nr === 4 && nc === 4) {
            const winBonus = computeArcadeMiniGamePoints('CASE_SOLVE', diffCfg.xpMultiplier, {
              streak: bestCombo + 1,
            });
            const winScore = score + winBonus;
            setScore(winScore);
            recordArcadeOutcome(true, winBonus, bestCombo + 1, 'Captured Maze Treasure 💎');
            void completeArcadeRun('متاهة الكنز والفضاء', winScore, 100, waveIdx + 1, bestCombo);
          } else {
            sfx.playPop();
          }
        };

        return (
          <ArcadeMazeStage
            hearts={hearts}
            score={score}
            mazePos={mazePos}
            mazeTraps={mazeTraps}
            mazeVisited={mazeVisited}
            mazeAwaitingMove={mazeAwaitingMove}
            curQ={curQ}
            waveIdx={waveIdx}
            isArabic={isArabic}
            onMove={tryMove}
            onAnswer={(opt, q) => {
              setTotalAnswered((n) => n + 1);
              if (opt === q.answer) {
                sfx.playSuccess();
                const nextC = combo + 1;
                setCombo(nextC);
                setBestCombo((b) => Math.max(b, nextC));
                const cluePts = computeArcadeMiniGamePoints('STANDARD', diffCfg.xpMultiplier, {
                  streak: nextC,
                });
                setScore((s) => s + cluePts);
                setCorrectCount((c) => c + 1);
                flashScorePop(`+${cluePts}`, nextC >= 5 ? 'fever' : 'hit');
                recordArcadeOutcome(true, cluePts, nextC, q.scenarioTitle || 'Maze clue unlocked');
                setMazeAwaitingMove(true);
              } else {
                sfx.playError();
                setCombo(0);
                recordArcadeOutcome(false, 0, 0, q.scenarioTitle || 'Maze clue missed');
                recordMistake({
                  source: 'ARCADE',
                  prompt: q.targetLabel,
                  correctAnswer: q.answer,
                  userAnswer: opt,
                  explanation: q.hintLabel,
                  cefrLevel: String(profile.learningLevel),
                });
                setHearts((h) => Math.max(0, h - 1));
                setWaveIdx((w) => w + 1);
              }
            }}
          />
        );
      }

      return null;
    };

    return (
      <div className="stack-lg" data-testid="arcade-stage">
        <div className="row-between row-wrap">
          <h1
            dir={resolveTextDirection(
              activeDef?.lang === 'AR'
                ? activeDef.title
                : isArabic && activeDef?.titleAr
                ? activeDef.titleAr
                : activeDef?.title
            )}
            className={`display-title ${
              activeDef?.lang === 'AR' || isArabic ? 'arabic-text' : 'ltr-text'
            }`}
            style={{ margin: 0, fontSize: '1.4rem' }}
          >
            {activeDef?.icon}{' '}
            {activeDef?.lang === 'AR'
              ? activeDef.title
              : isArabic && activeDef?.titleAr
              ? activeDef.titleAr
              : activeDef?.title}
          </h1>
          <div className="row-wrap" style={{ gap: 6 }}>
            <button
              type="button"
              className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
              onClick={() => startMode(activeMode)}
              data-testid="arcade-reroll-btn"
            >
              {isArabic ? '🎲 جولة جديدة' : '🎲 New Round'}
            </button>
            <button
              type="button"
              className="btn-icon"
              aria-label={isArabic ? 'فتح المحادثة' : 'Open Club Lounge'}
              onClick={() => setChatOpen(true)}
            >
              💬
            </button>
            <button
              type="button"
              className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
              onClick={() => setActiveMode(null)}
            >
              {isArabic ? '← الأركيد' : '← Arcade'}
            </button>
          </div>
        </div>

        {renderHostLiveHud()}
        {!finished && activeMode !== 'WHEEL' ? (
          <ArcadeActiveHud
            modeId={activeMode}
            combo={combo}
            inventory={gamification.inventory}
            hearts={hearts}
            isFrozen={isFrozen}
            isArabic={isArabic}
            scorePop={scorePop}
            onUsePowerUp={handleUsePowerUp}
          />
        ) : null}
        {renderBody()}
        <InGameChatModal open={chatOpen} onClose={() => setChatOpen(false)} />
      </div>
    );
  }

  // ---------------- ARCADE HUB DIRECTORY ----------------
  return (
    <div className="stack-lg" data-testid="arcade-hub">
      <div className="row-between row-wrap">
        <div className="stack-xs" style={{ gap: 2 }}>
          <h1 className={`display-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
            {uiStrings.views.arcadeTitle}
          </h1>
          <span className={`small muted ${isArabic ? 'arabic-text' : ''}`}>
            {uiStrings.views.arcadeSubtitle(cards.length)}
          </span>
        </div>
        <div className="row">
          <button
            type="button"
            className="btn-icon"
            aria-label={uiStrings.nav.railLabels.chat}
            onClick={() => setChatOpen(true)}
          >
            💬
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

      <ArcadeGamificationHud
        state={gamification}
        featuredCard={featuredCard}
        totalMaxStars={cards.length * 3}
        isArabic={isArabic}
        onLaunchFeatured={(modeId) => startMode(modeId as ArcadeModeId)}
        onSurpriseMe={handleSurpriseMe}
        onClaimMission={handleClaimMission}
        onBuyPowerUp={handleBuyPowerUp}
      />

      {/* Host Multiplayer Lobby + Solo/Host/Join Controls (extracted module) */}
      <ArcadeHostLobbySection
        hostArcadeRoom={hostArcadeRoom}
        hostArcadeMode={hostArcadeMode}
        isHostOfRoom={isHostOfRoom}
        currentUid={currentUid}
        isOfflineMode={isOfflineMode}
        isArabic={isArabic}
        pinCopied={pinCopied}
        bridgingCloud={bridgingCloud}
        signingInCloud={signingInCloud}
        hostActionBusy={hostActionBusy}
        multiplayerPanel={multiplayerPanel}
        hostSetupRoomMode={hostSetupRoomMode}
        hostSetupMode={hostSetupMode}
        hostSetupTeams={hostSetupTeams}
        hostSetupTasks={hostSetupTasks}
        joinPinInput={joinPinInput}
        joinNickInput={joinNickInput}
        defaultDisplayName={profile.displayName || 'Challenger'}
        cloudPromptAction={cloudPromptAction}
        myRoomTeamId={myRoomTeamId || ''}
        cards={cards}
        renderHostRoomChatCard={renderHostRoomChatCard}
        onSetPinCopied={setPinCopied}
        onSetBridgingCloud={setBridgingCloud}
        onSetSigningInCloud={setSigningInCloud}
        onSetHostActionBusy={setHostActionBusy}
        onSetMultiplayerPanel={setMultiplayerPanel}
        onSetHostSetupRoomMode={setHostSetupRoomMode}
        onSetHostSetupMode={(mode) => setHostSetupMode(mode as ArcadeModeId)}
        onSetHostSetupTeams={setHostSetupTeams}
        onSetHostSetupTasks={setHostSetupTasks}
        onSetJoinPinInput={setJoinPinInput}
        onSetJoinNickInput={setJoinNickInput}
        onSetCloudPromptAction={setCloudPromptAction}
        onPlayClick={() => sfx.playClick()}
        onPlayTransition={() => playGameSound('quiz-transition')}
        onToastError={(msg) => toast(msg, 'error')}
        onConnectLocalToCloud={connectLocalArcadeToCloud}
        onStartHostArcadeRoom={startHostArcadeRoom}
        onCreateHostArcadeRoom={createHostArcadeRoom}
        onJoinHostArcadeRoom={joinHostArcadeRoom}
        onLeaveHostArcadeRoom={leaveHostArcadeRoom}
        onStartMode={(id) => startMode(id as ArcadeModeId)}
        onSwitchTeam={switchHostArcadeTeam}
        onSyncNow={() => syncArcadeRoomNow(false)}
        onToggleLock={toggleArcadeRoomLock}
        onKickPlayer={kickArcadeRoomPlayer}
        onSignInWithGoogle={signInWithGoogle}
      />

      <section className="card stack-sm">

        <ArcadeCatalogSection
          cards={cards}
          visibleCards={visibleCards}
          activeHostArcadeRooms={activeHostArcadeRooms}
          hostArcadeRoom={hostArcadeRoom}
          hostActionBusy={hostActionBusy}
          hubLang={hubLang}
          hubCat={hubCat}
          difficulty={difficulty}
          teamContributionsCount={teamContributions.length}
          isArabic={isArabic}
          defaultNickname={joinNickInput || profile.displayName || 'Challenger'}
          modeStats={gamification.modeStats}
          featuredModeId={featuredModeId}
          onSetHubLang={setHubLang}
          onSetHubCat={setHubCat}
          onSetDifficulty={(lvl) => {
            sfx.playClick();
            setDifficulty(lvl);
          }}
          onStartMode={(id) => startMode(id as ArcadeModeId)}
          onJoinOpenRoom={async (roomCode, nickname) => {
            setHostActionBusy(true);
            try {
              await joinHostArcadeRoom({ roomCode, nickname });
            } finally {
              setHostActionBusy(false);
            }
          }}
          onAfterJoinOpenRoom={() => setMultiplayerPanel('NONE')}
          onToastError={(msg) => toast(msg, 'error')}
        />
      </section>

      <InGameChatModal open={chatOpen} onClose={() => setChatOpen(false)} />
    </div>
  );
};
