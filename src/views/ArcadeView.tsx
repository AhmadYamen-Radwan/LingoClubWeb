import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityType,
  DifficultyLevel,
  StickerItem,
  Team,
} from '../types';
import { SyriaLiberationFlag } from '../components/SyriaLiberationFlag';
import { HostRoomControlDrawer } from '../components/HostRoomControlDrawer';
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
  DIFFICULTY_LEVELS,
  formatRelTime,
} from '../utils/constants';
import {
  encodeStickerMessage,
  evaluateVaultGuess,
  hasArabicChars,
  hasLatinChars,
  parseStickerMessage,
  resolveTextDirection,
  VaultCellState,
} from '../utils/gameLogic';
import {
  generateSolvableMazeTraps,
  shuffleAvoidingFirst,
  shuffleWithRng,
} from '../utils/randomization';
import { ttsSpeaker } from '../services/speechMedia';
import { isGenericVisitorName } from '../utils/visitorTracking';
import { CefrBadge } from '../components/CefrBadge';
import { SpinWheelCanvas, WordStageCanvas } from '../components/Canvas3D';
import { InGameChatModal } from '../components/InGameChatModal';
import { TranslatableText } from '../components/TranslatableText';
import { ArcadeTeamProgress } from '../components/ArcadeTeamProgress';
import { RobloxArcadeStage, RobloxModeId } from '../components/RobloxArcadeStages';
import { StickerBubble, StickerPickerDrawer } from '../components/Stickers';
import { filterActiveCloudRooms, formatRoomErrorMessage } from '../utils/roomAccess';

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

interface CanvasWave {
  targetLabel: string;
  hintLabel?: string;
  scenarioTitle?: string;
  caseLocation?: string;
  caseTime?: string;
  missionObjective?: string;
  opts: string[];
  answer: string;
  speakText?: string;
}

// Reusable 60FPS Animated Canvas Stage for Balloon Pop, Meteor Defense (EN/AR), Rocket Race, and Galaxy Runner
const AnimatedArcadeCanvas: React.FC<{
  kind: 'BALLOON' | 'METEOR' | 'ROCKET' | 'AR_RUNNER';
  wave: CanvasWave | null;
  progressNorm: number;
  hearts: number;
  maxHearts: number;
  lanes?: Array<{ id: string; name: string; color: string; dist: number; goal: number }>;
  runnerLane?: number;
  runnerOpts?: string[];
  onCanvasOptionHit?: (opt: string) => void;
  onRunnerLanePick?: (laneIdx: number) => void;
}> = ({
  kind,
  wave,
  progressNorm,
  hearts,
  maxHearts,
  lanes = [],
  runnerLane = 1,
  runnerOpts = [],
  onCanvasOptionHit,
  onRunnerLanePick,
}) => {
  const boxRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hitboxesRef = useRef<Array<{ cx: number; cy: number; rx: number; ry: number; opt: string; laneIdx?: number }>>([]);
  const propsRef = useRef({ kind, wave, progressNorm, hearts, maxHearts, lanes, runnerLane, runnerOpts });
  propsRef.current = { kind, wave, progressNorm, hearts, maxHearts, lanes, runnerLane, runnerOpts };

  useEffect(() => {
    const canvas = canvasRef.current;
    const box = boxRef.current;
    if (!canvas || !box) return;
    let raf = 0;
    let inView = true;

    const isReduced = () =>
      document.documentElement.classList.contains('reduce-effects') ||
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

    const draw = (now: number) => {
      const { kind: k, wave: wv, progressNorm: pn, lanes: ln, runnerLane: rl, runnerOpts: ro } = propsRef.current;
      const rect = box.getBoundingClientRect();
      const w = Math.max(260, Math.round(rect.width || 420));
      const h = 232;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
        canvas.width = w * dpr;
        canvas.height = h * dpr;
        canvas.style.width = `${w}px`;
        canvas.style.height = `${h}px`;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.save();
      ctx.scale(dpr, dpr);

      if (k === 'BALLOON') {
        const sky = ctx.createLinearGradient(0, 0, 0, h);
        sky.addColorStop(0, '#0284C7');
        sky.addColorStop(1, '#BAE6FD');
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, w, h);

        ctx.fillStyle = 'rgba(255,255,255,0.42)';
        for (let i = 0; i < 4; i++) {
          const cx = ((now * 0.018 * (i % 2 === 0 ? 1 : 0.7) + i * 140) % (w + 100)) - 50;
          const cy = 38 + (i % 3) * 48;
          ctx.beginPath();
          ctx.arc(cx, cy, 20, 0, Math.PI * 2);
          ctx.arc(cx + 16, cy - 6, 24, 0, Math.PI * 2);
          ctx.arc(cx + 34, cy + 2, 18, 0, Math.PI * 2);
          ctx.fill();
        }

        const palette = ['#E21B3C', '#1368CE', '#D89E00', '#26890C'];
        const boxes: typeof hitboxesRef.current = [];
        const opts = wv?.opts || [];
        const colW = w / Math.max(1, opts.length);
        opts.forEach((opt, idx) => {
          const bx = colW * idx + colW / 2;
          const bob = Math.sin(now * 0.004 + idx * 1.4) * 7;
          const by = Math.max(46, Math.min(h - 46, pn * h + bob));
          const rx = Math.min(44, colW * 0.42);
          const ry = 35;
          boxes.push({ cx: bx, cy: by, rx, ry, opt });

          ctx.strokeStyle = 'rgba(255,255,255,0.85)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(bx, by + ry);
          ctx.quadraticCurveTo(bx + Math.sin(now * 0.006 + idx) * 6, by + ry + 16, bx, by + ry + 30);
          ctx.stroke();

          ctx.fillStyle = palette[idx % 4];
          ctx.beginPath();
          ctx.ellipse(bx, by, rx, ry, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = 'rgba(255,255,255,0.7)';
          ctx.lineWidth = 2;
          ctx.stroke();

          ctx.fillStyle = '#FFFFFF';
          ctx.font = '800 12px "Noto Sans Arabic", Tahoma, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(opt, bx, by - 4, rx * 1.75);
          ctx.font = '800 10px "JetBrains Mono", monospace';
          ctx.fillText(`[${idx + 1}]`, bx, by + 16);
        });
        hitboxesRef.current = boxes;
      } else if (k === 'METEOR') {
        const space = ctx.createLinearGradient(0, 0, 0, h);
        space.addColorStop(0, '#0F172A');
        space.addColorStop(1, '#1E1B4B');
        ctx.fillStyle = space;
        ctx.fillRect(0, 0, w, h);

        ctx.fillStyle = 'rgba(255,255,255,0.55)';
        for (let i = 0; i < 24; i++) {
          const sx = (i * 73 + now * 0.01) % w;
          const sy = (i * 41) % (h - 32);
          ctx.fillRect(sx, sy, 2, 2);
        }

        ctx.fillStyle = 'rgba(14, 159, 110, 0.35)';
        ctx.fillRect(0, h - 18, w, 18);
        ctx.fillStyle = '#34D399';
        ctx.fillRect(w / 2 - 22, h - 28, 44, 14);

        const my = Math.max(42, Math.min(h - 48, pn * (h - 40)));
        const mx = w / 2 + Math.sin(now * 0.003) * Math.min(54, w * 0.16);
        const glow = ctx.createRadialGradient(mx, my, 8, mx, my, 52);
        glow.addColorStop(0, 'rgba(255, 90, 95, 0.85)');
        glow.addColorStop(1, 'rgba(255, 90, 95, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(mx, my, 52, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#FF5A5F';
        ctx.beginPath();
        ctx.arc(mx, my, 28, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#FCD34D';
        ctx.lineWidth = 3;
        ctx.stroke();

        ctx.fillStyle = '#FFFFFF';
        ctx.font = '800 15px "Outfit", "Noto Sans Arabic", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(wv?.targetLabel || 'METEOR', mx, my, w * 0.72);
        hitboxesRef.current = [];
      } else if (k === 'ROCKET') {
        const bg = ctx.createLinearGradient(0, 0, w, 0);
        bg.addColorStop(0, '#111827');
        bg.addColorStop(1, '#312E81');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        ctx.fillStyle = 'rgba(255,255,255,0.45)';
        for (let i = 0; i < 20; i++) {
          const sx = w - ((now * 0.08 + i * 65) % w);
          const sy = (i * 37) % h;
          ctx.fillRect(sx, sy, 4, 2);
        }

        ctx.strokeStyle = '#FCD34D';
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.moveTo(w - 30, 12);
        ctx.lineTo(w - 30, h - 12);
        ctx.stroke();
        ctx.setLineDash([]);

        const laneH = (h - 24) / Math.max(1, ln.length);
        ln.forEach((lane, idx) => {
          const cy = 12 + idx * laneH + laneH / 2;
          ctx.strokeStyle = 'rgba(255,255,255,0.12)';
          ctx.beginPath();
          ctx.moveTo(20, cy + laneH * 0.42);
          ctx.lineTo(w - 20, cy + laneH * 0.42);
          ctx.stroke();

          const pct = Math.min(1, Math.max(0, lane.dist / Math.max(1, lane.goal)));
          const rx = 34 + pct * (w - 86);
          ctx.fillStyle = lane.color;
          ctx.beginPath();
          ctx.roundRect(rx - 18, cy - 12, 36, 24, 10);
          ctx.fill();
          ctx.font = '16px serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('🚀', rx, cy);

          ctx.fillStyle = '#FFFFFF';
          ctx.font = '700 12px "Plus Jakarta Sans", sans-serif';
          ctx.textAlign = 'left';
          ctx.fillText(`${lane.name} (${lane.dist}m)`, 16, cy - laneH * 0.25);
        });
        hitboxesRef.current = [];
      } else if (k === 'AR_RUNNER') {
        const bg = ctx.createLinearGradient(0, 0, w, h);
        bg.addColorStop(0, '#0F172A');
        bg.addColorStop(1, '#2E1065');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        const laneH = h / 3;
        const boxes: typeof hitboxesRef.current = [];
        for (let i = 0; i < 3; i++) {
          const yTop = i * laneH;
          ctx.fillStyle = rl === i ? 'rgba(86, 58, 228, 0.28)' : 'rgba(255,255,255,0.04)';
          ctx.fillRect(0, yTop + 4, w, laneH - 8);

          const gx = Math.max(96, pn * (w - 90));
          const optText = ro[i] || `مسار ${i + 1}`;
          ctx.fillStyle = rl === i ? '#7C3AED' : '#1E293B';
          ctx.strokeStyle = rl === i ? '#FCD34D' : 'rgba(255,255,255,0.28)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.roundRect(gx - 58, yTop + 14, 116, laneH - 28, 12);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = '#FFFFFF';
          ctx.font = '800 12px "Noto Sans Arabic", Tahoma, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(optText, gx, yTop + laneH / 2, 108);

          boxes.push({ cx: w / 2, cy: yTop + laneH / 2, rx: w / 2, ry: laneH / 2, opt: optText, laneIdx: i });
        }

        const shipY = rl * laneH + laneH / 2;
        ctx.font = '26px serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('🛸', 44, shipY);
        hitboxesRef.current = boxes;
      }

      ctx.restore();
      if (!document.hidden && inView && !isReduced()) {
        raf = requestAnimationFrame(draw);
      }
    };

    const startOrSingleFrame = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(draw);
    };

    const onVisibility = () => {
      if (!document.hidden && inView) {
        startOrSingleFrame();
      } else {
        cancelAnimationFrame(raf);
      }
    };

    let io: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== 'undefined') {
      io = new IntersectionObserver(
        (entries) => {
          inView = Boolean(entries[0]?.isIntersecting ?? true);
          if (inView && !document.hidden) startOrSingleFrame();
          else cancelAnimationFrame(raf);
        },
        { threshold: 0.05 }
      );
      io.observe(box);
    }

    document.addEventListener('visibilitychange', onVisibility);
    startOrSingleFrame();

    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', onVisibility);
      io?.disconnect();
    };
  }, []);

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    if (kind === 'BALLOON' && onCanvasOptionHit) {
      const hit = hitboxesRef.current.find(
        (hb) => Math.abs(x - hb.cx) <= hb.rx + 10 && Math.abs(y - hb.cy) <= hb.ry + 10
      );
      if (hit) onCanvasOptionHit(hit.opt);
    } else if (kind === 'AR_RUNNER' && onRunnerLanePick) {
      const laneIdx = Math.min(2, Math.max(0, Math.floor((y / Math.max(1, rect.height)) * 3)));
      onRunnerLanePick(laneIdx);
    }
  };

  return (
    <div ref={boxRef} className="arcade-canvas-box" style={{ height: 232, cursor: kind === 'BALLOON' || kind === 'AR_RUNNER' ? 'pointer' : 'default' }}>
      <canvas ref={canvasRef} onClick={handleClick} data-testid={`arcade-canvas-${kind.toLowerCase()}`} />
    </div>
  );
};

interface ArcadeCardDef {
  id: ArcadeModeId;
  lang: 'EN' | 'AR' | 'ROBLOX';
  cat: 'BLITZ' | 'DETECTIVE' | 'MEMORY' | 'ROBLOX';
  icon: string;
  title: string;
  desc: string;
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
    openTeamBuzzer,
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
  const [used5050, setUsed5050] = useState(false);
  const [usedFreeze, setUsedFreeze] = useState(false);
  const [frozenUntilMs, setFrozenUntilMs] = useState(0);
  const [progressNorm, setProgressNorm] = useState(0.15);
  const progressNormRef = useRef(0.15);
  const arcadeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (arcadeTimerRef.current !== null) {
        window.clearTimeout(arcadeTimerRef.current);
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
      { id: 'ROBLOX_OBBY', lang: 'ROBLOX', cat: 'ROBLOX', icon: '🧱', title: 'Roblox Tower Obby', desc: 'Animated neon obby tower — answer clues to leap across 8 blocky stages!', bg: 'var(--primary-soft)', ink: 'var(--on-primary-soft)' },
      { id: 'ROBLOX_MM2', lang: 'ROBLOX', cat: 'ROBLOX', icon: '🗡️', title: 'Roblox Murder Mystery 2', desc: 'Grab gold coins on map scenarios, scan clues & make the Sheriff shot!', bg: 'var(--secondary-soft)', ink: 'var(--on-secondary-soft)' },
      { id: 'ROBLOX_DOORS', lang: 'ROBLOX', cat: 'ROBLOX', icon: '🚪', title: 'Roblox Doors Escape', desc: 'Survive Rush flickers in 3D hallways & unlock Rooms 1 to 100!', bg: 'var(--accent-soft)', ink: 'var(--on-accent-soft)' },
      { id: 'BALLOON', lang: 'EN', cat: 'BLITZ', icon: '🎈', title: 'Balloon Pop Vocab', desc: 'Rising sky balloons — tap right on the canvas to pop!', bg: 'var(--sky-soft)', ink: 'var(--on-sky-soft)' },
      { id: 'METEOR', lang: 'EN', cat: 'BLITZ', icon: '☄️', title: 'Meteor Word Defense', desc: 'Laser turret defense: blast word meteors before impact!', bg: 'var(--secondary-soft)', ink: 'var(--on-secondary-soft)' },
      { id: 'ROCKET', lang: 'EN', cat: 'BLITZ', icon: '🚀', title: 'Rocket Fuel Race', desc: 'Starfield team rocket race to 1,000m on every right answer!', bg: 'var(--sky-soft)', ink: 'var(--on-sky-soft)' },
      { id: 'DASH', lang: 'EN', cat: 'BLITZ', icon: '⚡', title: 'Word Dash Blitz', desc: `${diffCfg.dashDurationSec}s rapid fire with 50/50 & Freeze lifelines`, bg: 'var(--primary-soft)', ink: 'var(--on-primary-soft)' },
      { id: 'DETECTIVE', lang: 'EN', cat: 'DETECTIVE', icon: '🔍', title: 'Word Detective', desc: `Guess hidden words (${diffCfg.detectiveLives} orbs) with decoy tiles`, bg: 'var(--tertiary-soft)', ink: 'var(--on-tertiary-soft)' },
      { id: 'CRIME', lang: 'EN', cat: 'DETECTIVE', icon: '🕵️', title: 'Crime Mystery', desc: '8 structured case scenarios with alibi audits & suspect interrogation', bg: 'var(--secondary-soft)', ink: 'var(--on-secondary-soft)' },
      { id: 'EVIDENCE', lang: 'EN', cat: 'DETECTIVE', icon: '📌', title: 'Evidence Board', desc: 'Inspect crime scene briefings, run forensic scans & pin clues', bg: 'var(--accent-soft)', ink: 'var(--on-accent-soft)' },
      { id: 'VAULT', lang: 'EN', cat: 'MEMORY', icon: '🔐', title: 'Vault Codebreaker', desc: `${diffCfg.vaultRows}-row cipher cracker with color hints`, bg: 'var(--sky-soft)', ink: 'var(--on-sky-soft)' },
      { id: 'DUEL', lang: 'EN', cat: 'BLITZ', icon: '⚔️', title: 'Crime Evidence Duel', desc: `${diffCfg.duelDurationSec}s odd-clue crime scenarios speed duel`, bg: 'var(--purple-soft)', ink: 'var(--on-purple-soft)' },
      { id: 'MEMORY', lang: 'EN', cat: 'MEMORY', icon: '🃏', title: '3D Memory Flip', desc: '3x4 English–Arabic board (keep turn on match!)', bg: 'var(--blue-soft)', ink: 'var(--on-blue-soft)' },
      { id: 'WHEEL', lang: 'EN', cat: 'BLITZ', icon: '🎡', title: 'Daily Spin Wheel', desc: 'Spin the interactive wheel for XP & club challenges', bg: 'var(--accent-soft)', ink: 'var(--on-accent-soft)' },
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

  const isHostOfRoom = Boolean(hostArcadeRoom && hostArcadeRoom.hostUid === currentUid);
  const myRoomTeamId = hostArcadeRoom?.players[currentUid]?.teamId || hostArcadeRoom?.teams[0]?.id;

  const buzzerTeamsFromRoom: Team[] | undefined = useMemo(() => {
    if (!hostArcadeRoom) return undefined;
    return hostArcadeRoom.teams.map((t) => ({
      id: t.id,
      name: t.name,
      cefrLevel: profile.learningLevel,
      motto: t.motto,
      accentColor: t.accentColor,
      leaderUid: hostArcadeRoom.hostUid,
      leaderName: hostArcadeRoom.hostName,
      channelKind: 'TEAM',
      memberCount: hostArcadeRoom.teamMetrics[t.id]?.memberNames.length || 1,
    }));
  }, [hostArcadeRoom, profile.learningLevel]);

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
      setHiddenIndices([]);
      setUsed5050(false);
      setUsedFreeze(false);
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
        const pts = 60 + Math.min(nextCombo, 5) * 20;
        nextScore = score + pts;
        setScore(nextScore);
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
    [activeMode, bestCombo, cards, combo, completeArcadeRun, correctCount, finished, hostArcadeRoom, playGameSound, profile.learningLevel, recordArcadeOutcome, recordMistake, score, toast, totalAnswered, waveIdx, waves]
  );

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
    const messages = hostArcadeRoom.messages || [];
    return (
      <div className="card stack-sm" data-testid="host-arcade-player-chat">
        <div className="row-between row-wrap">
          <strong className="small">💬 Player &amp; Team Chat ({messages.length})</strong>
          <span className="xs muted">Live across players in {hostArcadeRoom.roomCode}</span>
        </div>
        <div ref={hostChatFeedRef} className="chat-feed" style={{ maxHeight: 240, minHeight: 140 }}>
          {messages.length === 0 ? (
            <p className="xs muted" style={{ margin: '12px auto', textAlign: 'center' }}>
              Say hi, coordinate answers, or drop a sticker for your squad!
            </p>
          ) : (
            messages.map((m) => {
              const mine = m.senderUid === currentUid;
              const sticker = parseStickerMessage(m.text);
              const textDir = resolveTextDirection(m.text);
              return (
                <div key={m.id} className={`chat-row ${mine ? 'mine' : ''}`}>
                  <div className="row" style={{ gap: 6, marginBottom: 2 }}>
                    <bdi dir={resolveTextDirection(m.senderName)} className="xs" style={{ fontWeight: 800 }}>
                      {m.senderName}
                    </bdi>
                    <span className="xs muted">{formatRelTime(m.createdAtMs)}</span>
                    {(mine || isHostOfRoom) && !(hostArcadeMode === 'CLOUD' && isOfflineMode) ? (
                      <button
                        type="button"
                        className="btn-ghost"
                        style={{ padding: '0 4px', fontSize: '0.72rem', minHeight: 22 }}
                        aria-label={`Delete message from ${m.senderName}`}
                        onClick={() => deleteHostArcadeChatMessage(m.id)}
                      >
                        ✕
                      </button>
                    ) : null}
                  </div>
                  {sticker ? (
                    <StickerBubble stickerId={sticker.id} label={sticker.label} emoji={sticker.emoji} />
                  ) : (
                    <div className={`chat-bubble ${mine ? 'mine' : 'other'}`}>
                      <span
                        dir={textDir}
                        className={`bidi-auto ${hasArabicChars(m.text) && !hasLatinChars(m.text) ? 'arabic-text' : ''}`}
                        style={{ unicodeBidi: 'plaintext', display: 'block' }}
                      >
                        {m.text}
                      </span>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {hostStickerOpen ? (
          <StickerPickerDrawer
            onSelect={(st: StickerItem) => {
              setHostStickerOpen(false);
              handleSendHostChat(undefined, encodeStickerMessage(st));
            }}
            onClose={() => setHostStickerOpen(false)}
          />
        ) : null}

        <form onSubmit={(e) => handleSendHostChat(e)} className="row">
          <button
            type="button"
            className={`btn-icon ${hostStickerOpen ? 'btn-primary' : ''}`}
            aria-label="Toggle host arcade sticker drawer"
            aria-expanded={hostStickerOpen}
            onClick={() => {
              playGameSound('button-click');
              setHostStickerOpen((v) => !v);
            }}
          >
            🎭
          </button>
          <input
            ref={hostChatInputRef}
            type="text"
            dir="auto"
            className="field flex-1"
            value={hostChatInput}
            onChange={(e) => setHostChatInput(e.target.value)}
            onKeyDown={(e) => {
              if ((e.nativeEvent as KeyboardEvent).isComposing) {
                if (e.key === 'Enter') e.preventDefault();
                return;
              }
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSendHostChat();
              }
            }}
            placeholder="Chat with room players (EN / العربية)..."
            aria-label="Message host arcade players"
            maxLength={320}
            data-testid="host-arcade-chat-input"
          />
          <button type="submit" className="btn btn-primary btn-sm" data-testid="host-arcade-chat-send">
            Send
          </button>
        </form>
      </div>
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
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                playSoundEffect('buzzer-press');
                openTeamBuzzer({
                  contextKey: `arcade_host_${hostArcadeRoom.roomCode}`,
                  title: hostArcadeRoom.gameTitle || 'Host Arcade Buzzer',
                  prompt: waves[waveIdx]?.targetLabel || 'Fastest team to buzz wins +100 pts!',
                  teams: buzzerTeamsFromRoom,
                });
              }}
            >
              🚨 Buzzer (5s)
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
            title={`${hostArcadeRoom.gameTitle} · Live Room Standings`}
            roomCode={hostArcadeRoom.roomCode}
            hostName={hostArcadeRoom.hostName}
            status={hostArcadeRoom.status}
            teams={hostArcadeRoom.teams}
            teamMetrics={hostArcadeRoom.teamMetrics}
            myTeamId={myRoomTeamId}
          />
        ) : null}
      </div>
    );
  };

  // Finish Banner
  const renderFinishScreen = (subtitle: string) => (
    <div className="card card-soft-mint stack-md" style={{ textAlign: 'center', padding: 26 }}>
      <h2 className="display-title">🏆 Round Complete!</h2>
      <div className="display-title mono tabular-nums">{score.toLocaleString()} pts</div>
      <p className="small muted" style={{ margin: 0 }}>
        {subtitle}
      </p>
      {hostArcadeRoom ? (
        <div style={{ textAlign: 'left' }}>
          <ArcadeTeamProgress
            title="Host Multiplayer Final Standings"
            roomCode={hostArcadeRoom.roomCode}
            hostName={hostArcadeRoom.hostName}
            status="FINISHED"
            teams={hostArcadeRoom.teams}
            teamMetrics={hostArcadeRoom.teamMetrics}
            myTeamId={myRoomTeamId}
          />
        </div>
      ) : null}
      <div className="row-between row-wrap">
        <button
          type="button"
          className="btn btn-outline"
          onClick={() => setActiveMode(null)}
        >
          ← Back to Arcade
        </button>
        <button type="button" className="btn btn-primary" onClick={() => activeMode && startMode(activeMode)}>
          Play Again
        </button>
      </div>
    </div>
  );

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
              <span className="mono" style={{ fontWeight: 800 }}>
                Score: {score} · 🔥{combo}x
              </span>
              <div className="row">
                <button
                  type="button"
                  className="chip"
                  disabled={used5050}
                  onClick={() => {
                    if (used5050) return;
                    const wrongIdxs = cur.opts
                      .map((o, i) => (o !== cur.answer ? i : -1))
                      .filter((i) => i >= 0);
                    setHiddenIndices(wrongIdxs.slice(0, 2));
                    setUsed5050(true);
                    sfx.playPop();
                  }}
                >
                  50/50
                </button>
                <button
                  type="button"
                  className="chip"
                  disabled={usedFreeze}
                  onClick={() => {
                    if (usedFreeze) return;
                    setFrozenUntilMs(Date.now() + 5000);
                    setUsedFreeze(true);
                    playSoundEffect('answer-reveal');
                    toast('❄️ Clock frozen for 5s!', 'info');
                  }}
                >
                  ❄️ Freeze
                </button>
              </div>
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
                  className="btn btn-outline"
                  style={{ minHeight: 54, justifyContent: 'space-between', whiteSpace: 'normal' }}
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
                  💡 Hint
                </button>
              </div>
            </div>

            <div className="card card-soft-primary bilingual-pair">
              <span className="xs muted ltr-text">CLUE</span>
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
                        setScore((s) => s + 30);
                        recordArcadeOutcome(true, 30, 1, `Letter match: ${ch}`);
                        if (chars.every((c) => nextGuessed.includes(c))) {
                          const finalS = score + 140;
                          setScore(finalS);
                          setCorrectCount(1);
                          setTotalAnswered(1);
                          recordArcadeOutcome(true, 110, 2, `Decoded ${detectiveTarget}`);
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
                          toast(`Word was: ${detectiveTarget}`, 'error');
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
        const curCase = casesPool[caseIdx % casesPool.length];
        if (!curCase) return null;
        return (
          <div className="stack-md">
            <div className="row-between">
              <span className="badge-pill card-soft-secondary">
                Case {caseIdx + 1}/{casesPool.length} · {curCase.crimeType || 'Investigation'}
              </span>
              <CefrBadge level={curCase.cefrLevel} />
            </div>

            {/* Structured Case Scenario Briefing */}
            <div className="scenario-briefing-card stack-xs" data-testid="crime-scenario-briefing">
              <div className="row-between row-wrap">
                <strong className="small">📁 CASE SCENARIO BRIEFING</strong>
                {curCase.caseTime ? (
                  <span className="badge-pill card-soft-amber">{curCase.caseTime}</span>
                ) : null}
              </div>
              {curCase.caseLocation ? (
                <div className="xs muted">📍 Crime Scene: {curCase.caseLocation}</div>
              ) : null}
              {curCase.incidentBrief ? <div className="small">{curCase.incidentBrief}</div> : null}
              {curCase.missionObjective ? (
                <div className="xs" style={{ fontWeight: 800, color: 'var(--primary)' }}>
                  🎯 Mission Objective: {curCase.missionObjective}
                </div>
              ) : null}
            </div>

            <div className="card stack-xs">
              <div className="row-between">
                <h2 className="card-title" style={{ margin: 0 }}>
                  {curCase.title}
                </h2>
                <button
                  type="button"
                  className="btn-icon"
                  aria-label="Read case summary aloud"
                  onClick={() => ttsSpeaker.speak(`${curCase.title}. ${curCase.crimeSceneSummary || ''}`)}
                >
                  🔊
                </button>
              </div>
              <TranslatableText text={curCase.crimeSceneSummary || curCase.summary || ''} />
              <div className="row row-wrap">
                <button type="button" className="chip" onClick={() => setShowCaseTip((v) => !v)}>
                  {showCaseTip ? 'Hide Clue Tip' : '💡 Detective Tip'}
                </button>
              </div>
              {showCaseTip ? (
                <div className="card card-soft-amber bilingual-pair">
                  <div className="xs ltr-text" dir="ltr">
                    {curCase.detectiveClue}
                  </div>
                  <div
                    dir={resolveTextDirection(curCase.vocabularyTip)}
                    className={`xs muted ${hasArabicChars(curCase.vocabularyTip) ? 'arabic-text' : 'bidi-auto'}`}
                  >
                    {curCase.vocabularyTip}
                  </div>
                </div>
              ) : null}
            </div>

            <div className="stack-sm">
              {curCase.suspects.map((sus) => {
                const interrogated = interrogatedIds.includes(sus.id);
                const chosen = pickedSuspectId === sus.id;
                return (
                  <div
                    key={sus.id}
                    className={`card stack-xs ${
                      pickedSuspectId
                        ? sus.isGuilty
                          ? 'card-soft-mint'
                          : chosen
                          ? 'card-soft-secondary'
                          : ''
                        : ''
                    }`}
                  >
                    <div className="row-between row-wrap">
                      <div>
                        <div className="card-title" style={{ margin: 0 }}>
                          {sus.name}
                        </div>
                        <span className="xs muted">{sus.role}</span>
                      </div>
                      <div className="row">
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          onClick={() => {
                            sfx.playClick();
                            if (!interrogated) setInterrogatedIds((p) => [...p, sus.id]);
                          }}
                        >
                          {interrogated ? 'Questioned' : '🔍 Interrogate'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          disabled={Boolean(pickedSuspectId)}
                          onClick={() => {
                            setPickedSuspectId(sus.id);
                            setTotalAnswered((n) => n + 1);
                            if (sus.isGuilty) {
                              sfx.playSuccess();
                              const nextC = combo + 1;
                              setCombo(nextC);
                              setBestCombo((b) => Math.max(b, nextC));
                              setScore((s) => s + 250);
                              setCorrectCount((c) => c + 1);
                              recordArcadeOutcome(true, 250, nextC, `Solved ${curCase.title}`);
                              toast(`Case solved! ${sus.name} was guilty!`, 'info');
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
                              toast('Wrong suspect! Check the forensic tip.', 'error');
                            }
                          }}
                        >
                          Accuse
                        </button>
                      </div>
                    </div>
                    <div className="small muted">Alibi: {sus.alibi}</div>
                    {interrogated ? (
                      <div className="small" style={{ color: 'var(--secondary)', fontWeight: 700 }}>
                        Detail: {sus.suspiciousDetail}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>

            {pickedSuspectId ? (
              <div className="row-between">
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() =>
                    void completeArcadeRun(
                      'Crime Mystery',
                      score,
                      Math.round((correctCount / Math.max(1, totalAnswered)) * 100),
                      totalAnswered,
                      correctCount
                    )
                  }
                >
                  Finish Investigation
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    if (caseIdx + 1 >= casesPool.length) {
                      void completeArcadeRun(
                        'Crime Mystery',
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
                >
                  Next Case →
                </button>
              </div>
            ) : null}
          </div>
        );
      }

      // 5) Evidence Board (with Structured Forensic Scenario Briefing)
      if (activeMode === 'EVIDENCE') {
        const selected = evidenceOrder.find((c) => c.id === selectedEvidenceId) || evidenceOrder[0];
        const linkedIdx = CURATED_EVIDENCE_CARDS.findIndex((c) => c.id === selected.id);
        const linkedCase = CRIME_MYSTERY_CASES[Math.max(0, linkedIdx) % CRIME_MYSTERY_CASES.length];
        const culprit = linkedCase.suspects.find((s) => s.isGuilty)?.name || linkedCase.suspects[0].name;
        const isPinned = profile.pinnedEvidenceIds.includes(selected.id);
        const isSolved = evidenceSolvedIds.includes(selected.id);

        return (
          <div className="stack-md">
            <div className="scroll-x">
              {evidenceOrder.map((card) => (
                <button
                  key={card.id}
                  type="button"
                  className={`chip ${selected.id === card.id ? 'selected' : ''}`}
                  onClick={() => {
                    setSelectedEvidenceId(card.id);
                    setEvidenceScanned(false);
                    setPickedEvidenceCulprit(null);
                    sfx.playClick();
                  }}
                >
                  {evidenceSolvedIds.includes(card.id) ? '✅ ' : ''}
                  {card.title}
                </button>
              ))}
            </div>

            <div className="scenario-briefing-card stack-xs" data-testid="evidence-scenario-briefing">
              <div className="row-between row-wrap">
                <strong className="small">🔬 EVIDENCE FILE SCENARIO</strong>
                {selected.caseTime ? <span className="badge-pill card-soft-amber">{selected.caseTime}</span> : null}
              </div>
              {selected.caseLocation ? <div className="xs muted">📍 Recovered At: {selected.caseLocation}</div> : null}
              {selected.incidentBrief ? <div className="small">{selected.incidentBrief}</div> : null}
              {selected.missionObjective ? (
                <div className="xs" style={{ fontWeight: 800, color: 'var(--primary)' }}>
                  🎯 Objective: {selected.missionObjective}
                </div>
              ) : null}
            </div>

            <div className="card stack-sm">
              <div className="row-between row-wrap">
                <div>
                  <span className="xs muted">{selected.category}</span>
                  <h2 className="card-title" style={{ margin: 0 }}>
                    {selected.title}
                  </h2>
                </div>
                <div className="row">
                  <CefrBadge level={selected.cefrLevel} />
                  <button
                    type="button"
                    className={`chip ${isPinned ? 'selected' : ''}`}
                    onClick={() => void togglePinEvidence(selected.id)}
                  >
                    {isPinned ? '📌 Pinned' : '📍 Pin Card'}
                  </button>
                </div>
              </div>
              <p className="small">{selected.description}</p>
              <div className="card card-soft-primary bilingual-pair">
                <span className="xs muted ltr-text">FORENSIC ENGLISH CLUE</span>
                <TranslatableText text={selected.englishClue || ''} className="ltr-text" />
                {selected.arabicMeaning ? (
                  <span
                    dir="rtl"
                    className="small arabic-text"
                    style={{
                      fontWeight: 700,
                      paddingTop: 6,
                      borderTop: '1px solid rgba(86, 58, 228, 0.16)',
                    }}
                  >
                    {selected.arabicMeaning}
                  </span>
                ) : null}
              </div>

              {!evidenceScanned ? (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    setEvidenceScanned(true);
                    playSoundEffect('answer-reveal');
                  }}
                >
                  🔬 Run Forensic Lab Scan
                </button>
              ) : (
                <div className="stack-xs">
                  <div className="xs muted" style={{ fontWeight: 800 }}>
                    LINKED CASE: {linkedCase.title} — WHO IS THE CULPRIT?
                  </div>
                  <div className="grid-2">
                    {linkedCase.suspects.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        disabled={Boolean(pickedEvidenceCulprit) || isSolved}
                        className={`btn btn-outline ${
                          pickedEvidenceCulprit === s.name
                            ? s.name === culprit
                              ? 'card-soft-mint'
                              : 'card-soft-secondary'
                            : ''
                        }`}
                        onClick={() => {
                          setPickedEvidenceCulprit(s.name);
                          setTotalAnswered((n) => n + 1);
                          if (s.name === culprit) {
                            sfx.playSuccess();
                            const nextC = combo + 1;
                            setCombo(nextC);
                            setBestCombo((b) => Math.max(b, nextC));
                            setEvidenceSolvedIds((p) => [...new Set([...p, selected.id])]);
                            setCorrectCount((c) => c + 1);
                            setScore((sc) => sc + 160);
                            recordArcadeOutcome(true, 160, nextC, `Matched ${selected.title}`);
                            toast(`Matched evidence to ${culprit}!`, 'info');
                          } else {
                            sfx.playError();
                            setCombo(0);
                            recordArcadeOutcome(false, 0, 0, `Misidentified ${selected.title}`);
                            recordMistake({
                              source: 'ARCADE',
                              prompt: `Evidence Board: ${selected.title}`,
                              correctAnswer: culprit,
                              userAnswer: s.name,
                              explanation: selected.englishClue || selected.arabicMeaning,
                              cefrLevel: String(selected.cefrLevel),
                            });
                            toast(`Check the clue again — culprit was ${culprit}.`, 'error');
                          }
                        }}
                      >
                        {s.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="row-between">
              <span className="small muted">
                Solved {evidenceSolvedIds.length}/{CURATED_EVIDENCE_CARDS.length} evidence items
              </span>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() =>
                  void completeArcadeRun(
                    'Evidence Board',
                    score || evidenceSolvedIds.length * 160,
                    Math.round((correctCount / Math.max(1, totalAnswered)) * 100),
                    Math.max(1, totalAnswered),
                    evidenceSolvedIds.length
                  )
                }
              >
                Save Lab Report
              </button>
            </div>
          </div>
        );
      }

      // 6) Vault Codebreaker (EN & AR)
      if (activeMode === 'VAULT' || activeMode === 'AR_VAULT') {
        const targetChars = Array.from(vaultWord);
        const rowsCount = diffCfg.vaultRows;
        const padLetters = isArabicMode ? ARABIC_ALPHABET : EN_ALPHABET;
        const charStatusMap = new Map<string, VaultCellState>();
        vaultGuesses.forEach((guess) => {
          const states = evaluateVaultGuess(vaultWord, guess, isArabicMode);
          Array.from(guess).forEach((ch, idx) => {
            const st = states[idx];
            const prev = charStatusMap.get(ch);
            if (st === 'exact' || !prev || (st === 'present' && prev === 'absent')) {
              charStatusMap.set(ch, st);
            }
          });
        });

        const submitVault = () => {
          const clean = isArabicMode ? vaultInput.trim() : vaultInput.trim().toUpperCase();
          if (Array.from(clean).length !== targetChars.length) {
            toast(`Enter ${targetChars.length} letters first.`, 'error');
            return;
          }
          const nextGuesses = [...vaultGuesses, clean];
          setVaultGuesses(nextGuesses);
          setVaultInput('');
          setTotalAnswered(nextGuesses.length);
          const won = clean === vaultWord;
          if (won) {
            const finalS = Math.max(120, 420 - (nextGuesses.length - 1) * 60);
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
            toast(`Vault code was: ${vaultWord}`, 'error');
            void completeArcadeRun(
              isArabicMode ? 'خزنة الحروف العربية' : 'Vault Codebreaker',
              60,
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
          <div className="stack-md">
            <div className="row-between">
              <span className="badge-pill card-soft-primary">
                Attempts: {vaultGuesses.length}/{rowsCount}
              </span>
              <button
                type="button"
                className="chip"
                disabled={vaultHintUsed}
                onClick={() => {
                  const idx = Array.from(vaultInput).length;
                  if (idx < targetChars.length) {
                    setVaultInput((v) => v + targetChars[idx]);
                    setVaultHintUsed(true);
                    playSoundEffect('answer-reveal');
                  }
                }}
              >
                💡 Reveal Next Letter
              </button>
            </div>
            <div className="card card-soft-amber bilingual-pair">
              <span className="xs muted ltr-text">CIPHER CLUE</span>
              <div className="bilingual-split">
                <strong
                  dir={resolveTextDirection(vaultClue)}
                  className={hasArabicChars(vaultClue) ? 'arabic-text' : 'ltr-text'}
                >
                  {vaultClue}
                </strong>
                {vaultArabicHint ? (
                  <strong dir="rtl" className="arabic-text">
                    {vaultArabicHint}
                  </strong>
                ) : null}
              </div>
            </div>

            <div className="stack-xs" style={{ alignItems: 'center' }} dir={isArabicMode ? 'rtl' : 'ltr'}>
              {Array.from({ length: rowsCount }, (_, rIdx) => {
                const gStr = vaultGuesses[rIdx];
                const isCurrent = rIdx === vaultGuesses.length;
                const evalStates = gStr ? evaluateVaultGuess(vaultWord, gStr, isArabicMode) : [];
                const displayChars = gStr
                  ? Array.from(gStr)
                  : isCurrent
                  ? Array.from(vaultInput)
                  : [];

                return (
                  <div
                    key={rIdx}
                    className="vault-row"
                    style={{ gridTemplateColumns: `repeat(${targetChars.length}, minmax(0, 1fr))` }}
                  >
                    {targetChars.map((_, cIdx) => {
                      const st = evalStates[cIdx];
                      const cls =
                        st === 'exact'
                          ? 'hit'
                          : st === 'present'
                          ? 'present'
                          : st === 'absent'
                          ? 'miss'
                          : displayChars[cIdx]
                          ? 'filled'
                          : '';
                      return (
                        <div key={cIdx} className={`vault-cell ${cls}`}>
                          {displayChars[cIdx] || ''}
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>

            <div className="alpha-pad" dir={isArabicMode ? 'rtl' : 'ltr'}>
              {padLetters.map((ch) => {
                const st = charStatusMap.get(ch);
                const cls = st === 'exact' ? 'hit' : st === 'present' ? 'present' : st === 'absent' ? 'miss' : '';
                return (
                  <button
                    key={ch}
                    type="button"
                    className={`alpha-key ${cls}`}
                    onClick={() => {
                      if (Array.from(vaultInput).length < targetChars.length) {
                        sfx.playClick();
                        setVaultInput((v) => v + ch);
                      }
                    }}
                  >
                    {ch}
                  </button>
                );
              })}
            </div>

            <div className="row-between">
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => {
                  const arr = Array.from(vaultInput);
                  arr.pop();
                  setVaultInput(arr.join(''));
                }}
              >
                ⌫ Delete
              </button>
              <button type="button" className="btn btn-primary" onClick={submitVault}>
                Unlock Vault →
              </button>
            </div>
          </div>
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
                Score: {score} · 🔥{combo}x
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
                  className={`btn btn-outline ${hasArabicChars(opt) ? 'arabic-text' : 'ltr-text'}`}
                  style={{ minHeight: 58, whiteSpace: 'normal' }}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    setTotalAnswered((n) => n + 1);
                    if (idx === round.oddIndex) {
                      sfx.playSuccess();
                      const nextC = combo + 1;
                      setCombo(nextC);
                      setBestCombo((b) => Math.max(b, nextC));
                      setCorrectCount((c) => c + 1);
                      const pts = 90 + Math.min(nextC, 4) * 20;
                      setScore((s) => s + pts);
                      recordArcadeOutcome(true, pts, nextC, round.scenarioTitle || 'Duel hit');
                    } else {
                      sfx.playError();
                      setCombo(0);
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
          <div className="stack-md">
            <div className="row-between">
              <span className="badge-pill card-soft-primary">
                Pairs: {memMatched.length}/6
              </span>
              <span className="mono small" style={{ fontWeight: 800 }}>
                Moves: {memMoves} · Score: {score}
              </span>
            </div>
            <div className="memory-grid">
              {memTiles.map((tile, idx) => {
                const isMatched = memMatched.includes(tile.pairId);
                const isOpen = isMatched || memFlipped.includes(idx);
                return (
                  <button
                    key={tile.uid}
                    type="button"
                    className="memory-tile-scene"
                    style={{ border: 'none', background: 'transparent', padding: 0, cursor: 'pointer' }}
                    onClick={() => {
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
                            const pts = 110;
                            const nextS = latestRunStatsRef.current.score + pts;
                            setScore((s) => s + pts);
                            setCorrectCount(nextMatched.length);
                            setTotalAnswered(movesSnapshot);
                            recordArcadeOutcome(true, pts, nextMatched.length, `Matched: ${a.text}`);
                            if (nextMatched.length === 6) {
                              void completeArcadeRun('3D Memory Flip', nextS, 100, 6, 6);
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
                  >
                    <div className={`memory-tile ${isOpen ? 'flipped' : ''}`}>
                      <div className="memory-face memory-back">?</div>
                      <div
                        dir={tile.kind === 'ar' ? 'rtl' : 'ltr'}
                        className={`memory-face memory-front ${tile.kind === 'ar' ? 'ar arabic-text' : 'ltr-text'} ${
                          isMatched ? 'matched' : ''
                        }`}
                      >
                        {tile.text}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        );
      }

      // 9) Spin Wheel
      if (activeMode === 'WHEEL') {
        const wheelTwists = [
          'Bonus Twist: Answer using a full English sentence in under 10 seconds!',
          'Bonus Twist: Challenge the teammate sitting next to you to beat your streak!',
          'Bonus Twist: Add one Arabic translation after completing the prompt!',
          'Bonus Twist: Speak with dramatic detective energy for extra club cheers!',
        ];
        return (
          <div className="stack-md" style={{ alignItems: 'center' }}>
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
                  setScore((s) => s + chosen.bonusXp * 5);
                  recordArcadeOutcome(true, chosen.bonusXp * 5, 1, `Wheel: ${chosen.title}`);
                  void awardActivity({
                    activityType: ActivityType.GAME,
                    title: `Spin Wheel · ${chosen.title}`,
                    cefrLevel: profile.learningLevel,
                    score: chosen.bonusXp * 5,
                    xpDelta: chosen.bonusXp,
                    arcadePlayed: true,
                  });
                }, 850);
              }}
            >
              {wheelSpinning ? 'Spinning...' : '🎡 Spin the Wheel!'}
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
            const winScore = score + 300;
            setScore(winScore);
            recordArcadeOutcome(true, 300, bestCombo + 1, 'Captured Maze Treasure 💎');
            void completeArcadeRun('متاهة الكنز والفضاء', winScore, 100, waveIdx + 1, bestCombo);
          } else {
            sfx.playPop();
          }
        };

        return (
          <div className="stack-md">
            <div className="row-between">
              <span className="badge-pill card-soft-secondary">{'❤️'.repeat(Math.max(0, hearts))}</span>
              <span className="mono small" style={{ fontWeight: 800 }}>
                Score: {score} · Goal: 💎(5,5)
              </span>
            </div>
            <div className="maze-grid">
              {Array.from({ length: 25 }, (_, idx) => {
                const r = Math.floor(idx / 5);
                const c = idx % 5;
                const key = `${r},${c}`;
                const isPlayer = mazePos.r === r && mazePos.c === c;
                const isGoal = r === 4 && c === 4;
                const isTrap = traps.has(key) && mazeVisited.includes(key);
                const isVisited = mazeVisited.includes(key);
                return (
                  <div
                    key={key}
                    className={`maze-tile ${isPlayer ? 'player' : isGoal ? 'goal' : isTrap ? 'trap' : isVisited ? 'visited' : ''}`}
                  >
                    {isPlayer ? '🧭' : isGoal ? '💎' : isTrap ? '⚠️' : isVisited ? '✓' : '·'}
                  </div>
                );
              })}
            </div>

            {mazeAwaitingMove ? (
              <div className="card card-soft-mint stack-sm" style={{ alignItems: 'center' }}>
                <span className="small" style={{ fontWeight: 800 }}>
                  ✅ طريق مفتوح! اختر اتجاه التحرك في المتاهة:
                </span>
                <div className="row row-wrap" dir="ltr" style={{ justifyContent: 'center' }}>
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => tryMove(0, -1)}>
                    ⬅️ غرب
                  </button>
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => tryMove(-1, 0)}>
                    ⬆️ شمال
                  </button>
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => tryMove(1, 0)}>
                    ⬇️ جنوب
                  </button>
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => tryMove(0, 1)}>
                    ➡️ شرق
                  </button>
                </div>
              </div>
            ) : curQ ? (
              <div className="stack-sm" dir="rtl">
                {curQ.scenarioTitle ? (
                  <div className="scenario-briefing-card stack-xs">
                    <div className="row-between row-wrap">
                      <strong className="small">{curQ.scenarioTitle}</strong>
                      {curQ.caseLocation ? <span className="xs muted">📍 {curQ.caseLocation}</span> : null}
                    </div>
                  </div>
                ) : null}
                <div className="card card-soft-primary arabic-text">
                  <strong>{curQ.targetLabel}</strong>
                </div>
                <div className="grid-2" key={`maze-grid-${waveIdx}`}>
                  {curQ.opts.map((opt, idx) => (
                    <button
                      key={`maze-${waveIdx}-${idx}`}
                      type="button"
                      className="btn btn-outline arabic-text"
                      onClick={(e) => {
                        e.currentTarget.blur();
                        setTotalAnswered((n) => n + 1);
                        if (opt === curQ.answer) {
                          sfx.playSuccess();
                          const nextC = combo + 1;
                          setCombo(nextC);
                          setBestCombo((b) => Math.max(b, nextC));
                          setScore((s) => s + 95);
                          setCorrectCount((c) => c + 1);
                          recordArcadeOutcome(true, 95, nextC, curQ.scenarioTitle || 'Maze clue unlocked');
                          setMazeAwaitingMove(true);
                        } else {
                          sfx.playError();
                          setCombo(0);
                          recordArcadeOutcome(false, 0, 0, curQ.scenarioTitle || 'Maze clue missed');
                          recordMistake({
                            source: 'ARCADE',
                            prompt: curQ.targetLabel,
                            correctAnswer: curQ.answer,
                            userAnswer: opt,
                            explanation: curQ.hintLabel,
                            cefrLevel: String(profile.learningLevel),
                          });
                          setHearts((h) => Math.max(0, h - 1));
                          setWaveIdx((w) => w + 1);
                        }
                      }}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        );
      }

      return null;
    };

    return (
      <div className="stack-lg" data-testid="arcade-stage">
        <div className="row-between row-wrap">
          <h1
            dir={resolveTextDirection(activeDef?.title)}
            className={`display-title ${hasArabicChars(activeDef?.title) ? 'arabic-text' : 'ltr-text'}`}
            style={{ margin: 0, fontSize: '1.4rem' }}
          >
            {activeDef?.icon} {activeDef?.title}
          </h1>
          <div className="row">
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => startMode(activeMode)}
              data-testid="arcade-reroll-btn"
            >
              🎲 New Round
            </button>
            <button
              type="button"
              className="btn btn-soft btn-sm"
              onClick={() => {
                playSoundEffect('buzzer-press');
                openTeamBuzzer({
                  contextKey: `arcade_${activeMode}`,
                  title: activeDef?.title || 'Arcade Buzzer',
                  prompt: 'Buzz in first to win +100 team points!',
                  teams: buzzerTeamsFromRoom,
                });
              }}
            >
              🚨 Buzzer
            </button>
            <button
              type="button"
              className="btn-icon"
              aria-label="Open Club Lounge"
              onClick={() => setChatOpen(true)}
            >
              💬
            </button>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => setActiveMode(null)}
            >
              ← Arcade
            </button>
          </div>
        </div>

        {renderHostLiveHud()}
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
            className={`btn btn-soft btn-sm ${isArabic ? 'arabic-text' : ''}`}
            onClick={() => {
              playSoundEffect('buzzer-press');
              openTeamBuzzer({
                contextKey: 'arcade_hub',
                title: uiStrings.nav.teamBuzzerTitle,
                prompt: uiStrings.nav.teamBuzzerPrompt,
                teams: buzzerTeamsFromRoom,
              });
            }}
          >
            {uiStrings.views.arcadeTeamBuzzerBtn}
          </button>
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

      {/* Host Multiplayer Lobby (Shown whenever a Host or Joined Player has an active Multiplayer Room) */}
      {hostArcadeRoom ? (
        <section className="card stack-md" style={{ border: '2px solid var(--primary)' }} data-testid="host-arcade-lobby">
          <div className="host-pin-hero">
            <div className="row-between row-wrap">
              <div className="stack-xs" style={{ gap: 4 }}>
                <span className="xs muted" style={{ fontWeight: 800, textTransform: 'uppercase' }}>
                  {isHostOfRoom ? '👑 Host Multiplayer Lobby' : `📡 Joined ${hostArcadeRoom.hostName}'s Lobby`}
                </span>
                <div className="row-wrap" style={{ alignItems: 'center' }}>
                  <span className="host-pin-code mono">{hostArcadeRoom.roomCode}</span>
                  <span className="badge-pill card-soft-primary">
                    {hostArcadeMode === 'CLOUD' ? '☁️ Cloud Cross-Device' : '📡 Local Cross-Tab'}
                  </span>
                  <button
                    type="button"
                    className="btn btn-soft btn-sm"
                    onClick={() => {
                      navigator.clipboard?.writeText(hostArcadeRoom.roomCode).catch(() => undefined);
                      setPinCopied(true);
                      playGameSound('button-click');
                      window.setTimeout(() => setPinCopied(false), 1800);
                    }}
                  >
                    {pinCopied ? '✓ Copied PIN' : '📋 Copy PIN'}
                  </button>
                  <span className="badge-pill card-soft-mint">
                    {isArabic
                      ? `${Object.keys(hostArcadeRoom.players).length} لاعب منضم`
                      : `${Object.keys(hostArcadeRoom.players).length} player(s) joined`}
                  </span>
                  {hostArcadeRoom.locked ? (
                    <span
                      className="badge-pill"
                      data-testid="arcade-room-locked-badge"
                      style={{
                        background: 'rgba(255, 214, 102, 0.94)',
                        color: '#3A2500',
                        fontWeight: 800,
                      }}
                    >
                      {isArabic ? '🔒 مغلقة' : '🔒 Locked'}
                    </span>
                  ) : null}
                </div>
                <span className="xs muted">
                  {isArabic ? 'اللعبة النشطة:' : 'Active Game:'} <strong>{hostArcadeRoom.gameTitle}</strong> ·{' '}
                  {isArabic ? 'الهدف:' : 'Target:'} {hostArcadeRoom.targetTasks} {isArabic ? 'مهمة/فريق' : 'tasks/team'}
                </span>
              </div>

              <div className="row-wrap">
                {isHostOfRoom ? (
                  <>
                    {hostArcadeMode === 'LOCAL' ? (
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
                        data-testid="arcade-connect-cloud-btn"
                      >
                        {bridgingCloud ? 'Connecting...' : '☁️ Connect to Cloud'}
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => {
                        playGameSound('quiz-transition');
                        startHostArcadeRoom({
                          gameMode: hostArcadeRoom.gameMode,
                          gameTitle: hostArcadeRoom.gameTitle,
                        });
                        startMode(hostArcadeRoom.gameMode as ArcadeModeId);
                      }}
                    >
                      ▶ {hostArcadeRoom.status === 'PLAYING' ? 'Re-enter Match' : 'Start Match for Room'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger-soft btn-sm"
                      onClick={() => leaveHostArcadeRoom()}
                    >
                      Close Room
                    </button>
                  </>
                ) : (
                  <>
                    {hostArcadeRoom.status === 'PLAYING' ? (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => startMode(hostArcadeRoom.gameMode as ArcadeModeId)}
                      >
                        ▶ Enter Live Game
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="btn btn-danger-soft btn-sm"
                      onClick={() => leaveHostArcadeRoom()}
                    >
                      Leave Room
                    </button>
                  </>
                )}
              </div>
            </div>
            {isHostOfRoom ? (
              <HostRoomControlDrawer
                locked={Boolean(hostArcadeRoom.locked)}
                isArabic={isArabic}
                players={Object.values(hostArcadeRoom.players || {})
                  .filter((p) => p.playerUid !== hostArcadeRoom.hostUid && p.playerUid !== currentUid)
                  .map((p) => ({
                    uid: p.playerUid,
                    nickname: p.nickname,
                    subtitle: `${p.points} pts`,
                  }))}
                onSyncNow={() => void syncArcadeRoomNow(false)}
                onToggleLock={() => void toggleArcadeRoomLock()}
                onKickPlayer={(uid) => {
                  const target = hostArcadeRoom.players?.[uid];
                  void kickArcadeRoomPlayer(uid, target?.nickname || 'Player');
                }}
                testIdPrefix="arcade-host-banner"
              />
            ) : (
              <div className="host-pin-hero-controls">
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  data-testid="arcade-player-sync-btn"
                  onClick={() => void syncArcadeRoomNow(false)}
                >
                  {isArabic ? '↻ مزامنة' : '↻ Sync'}
                </button>
              </div>
            )}
          </div>

          {hostArcadeMode === 'LOCAL' && !isHostOfRoom && hostArcadeRoom.bridgedCloudPin ? (
            <div className="cloud-bridge-banner">
              <span className="small" style={{ fontWeight: 700 }}>
                ☁️ Host upgraded this lobby to Cloud (<span className="mono">{hostArcadeRoom.bridgedCloudPin}</span>)!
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

          {isHostOfRoom ? (
            <div className="select-row">
              <label className="xs muted" htmlFor="host-lobby-game-select" style={{ fontWeight: 700 }}>
                Switch Lobby Game:
              </label>
              <select
                id="host-lobby-game-select"
                className="field field-compact"
                style={{ minWidth: 210 }}
                value={hostArcadeRoom.gameMode}
                onChange={(e) => {
                  const found = cards.find((c) => c.id === e.target.value);
                  if (found) {
                    sfx.playClick();
                    startHostArcadeRoom({
                      gameMode: found.id,
                      gameTitle: found.title,
                      nextStatus: hostArcadeRoom.status === 'LOBBY' ? 'LOBBY' : 'PLAYING',
                    });
                  }
                }}
              >
                {cards.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.icon} {c.title}
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          <div className="host-stage-grid">
            <ArcadeTeamProgress
              title="Arcade Team Progress (Live Lobby Dash)"
              subtitle={`Share PIN ${hostArcadeRoom.roomCode} across tabs or devices · Pick your team below`}
              roomCode={hostArcadeRoom.roomCode}
              hostName={hostArcadeRoom.hostName}
              status={hostArcadeRoom.status}
              teams={hostArcadeRoom.teams}
              teamMetrics={hostArcadeRoom.teamMetrics}
              myTeamId={myRoomTeamId}
              onSelectTeam={(teamId) => {
                playGameSound('button-click');
                switchHostArcadeTeam(teamId);
              }}
            />
            {renderHostRoomChatCard()}
          </div>
        </section>
      ) : null}

      {/* Solo / Host Multiplayer / Join PIN + Language & Difficulty Controls */}
      <section className="card stack-sm">
        <div className="row-between row-wrap">
          <div className="row-wrap">
            <button
              type="button"
              className={`chip ${multiplayerPanel === 'NONE' && !hostArcadeRoom ? 'selected' : ''}`}
              onClick={() => {
                sfx.playClick();
                setMultiplayerPanel('NONE');
              }}
            >
              🧑 Solo Play
            </button>
            <button
              type="button"
              className={`chip ${multiplayerPanel === 'HOST' ? 'selected' : ''}`}
              onClick={() => {
                sfx.playClick();
                setMultiplayerPanel((p) => (p === 'HOST' ? 'NONE' : 'HOST'));
              }}
            >
              📡 Host Multiplayer
            </button>
            <button
              type="button"
              className={`chip ${multiplayerPanel === 'JOIN' ? 'selected' : ''}`}
              onClick={() => {
                sfx.playClick();
                setMultiplayerPanel((p) => (p === 'JOIN' ? 'NONE' : 'JOIN'));
              }}
            >
              🔑 Join Host PIN
            </button>
          </div>
        </div>

        {multiplayerPanel === 'HOST' ? (
          <div className="card card-soft-primary stack-sm" data-testid="host-arcade-setup">
            <div className="row-between row-wrap">
              <div className="card-title" style={{ margin: 0 }}>
                Host Multiplayer Room Setup
              </div>
              <div className="row-wrap" style={{ gap: 6 }}>
                <button
                  type="button"
                  className={`chip ${hostSetupRoomMode === 'LOCAL' ? 'selected' : ''}`}
                  onClick={() => setHostSetupRoomMode('LOCAL')}
                >
                  📡 Local Cross-Tab
                </button>
                <button
                  type="button"
                  className={`chip ${hostSetupRoomMode === 'CLOUD' ? 'selected' : ''}`}
                  onClick={() => setHostSetupRoomMode('CLOUD')}
                >
                  ☁️ Cloud Cross-Device
                </button>
              </div>
            </div>
            <div className="grid-2">
              <div className="stack-xs">
                <label className="field-label" htmlFor="host-setup-game">
                  Choose Arcade or Roblox Game
                </label>
                <select
                  id="host-setup-game"
                  className="field"
                  value={hostSetupMode}
                  onChange={(e) => setHostSetupMode(e.target.value as ArcadeModeId)}
                >
                  {cards.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.icon} {c.title}
                    </option>
                  ))}
                </select>
              </div>
              <div className="stack-xs">
                <label className="field-label">Teams & Target Tasks</label>
                <div className="row-wrap">
                  {[2, 3, 4].map((cnt) => (
                    <button
                      key={cnt}
                      type="button"
                      className={`chip ${hostSetupTeams === cnt ? 'selected' : ''}`}
                      onClick={() => setHostSetupTeams(cnt)}
                    >
                      {cnt} Teams
                    </button>
                  ))}
                  {[6, 8, 12].map((tasks) => (
                    <button
                      key={tasks}
                      type="button"
                      className={`chip ${hostSetupTasks === tasks ? 'selected' : ''}`}
                      onClick={() => setHostSetupTasks(tasks)}
                    >
                      {tasks} Tasks
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <button
              type="button"
              className="btn btn-primary"
              disabled={hostActionBusy}
              onClick={async () => {
                const chosen = cards.find((c) => c.id === hostSetupMode) || cards[0];
                setHostActionBusy(true);
                try {
                  await createHostArcadeRoom({
                    gameMode: chosen.id,
                    gameTitle: chosen.title,
                    teamCount: hostSetupTeams,
                    targetTasks: hostSetupTasks,
                    mode: hostSetupRoomMode,
                  });
                  setMultiplayerPanel('NONE');
                  setCloudPromptAction(null);
                } catch (err) {
                  if (err instanceof Error && err.message === 'CLOUD_SIGN_IN_REQUIRED') {
                    setCloudPromptAction('HOST');
                  } else {
                    toast(formatRoomErrorMessage(err, 'Could not open host lobby.'), 'error');
                  }
                } finally {
                  setHostActionBusy(false);
                }
              }}
            >
              {hostActionBusy
                ? 'Opening Lobby...'
                : hostSetupRoomMode === 'CLOUD'
                ? '☁️ Open Cloud PIN Lobby'
                : '📡 Open Local PIN Lobby'}
            </button>
          </div>
        ) : null}

        {multiplayerPanel === 'JOIN' ? (
          <form
            className="card card-soft-primary stack-sm"
            onSubmit={async (e) => {
              e.preventDefault();
              setHostActionBusy(true);
              try {
                await joinHostArcadeRoom({
                  roomCode: joinPinInput,
                  nickname: joinNickInput,
                });
                setMultiplayerPanel('NONE');
                setJoinPinInput('');
                setCloudPromptAction(null);
              } catch (err) {
                if (err instanceof Error && err.message === 'CLOUD_SIGN_IN_REQUIRED') {
                  setCloudPromptAction('JOIN');
                } else {
                  toast(formatRoomErrorMessage(err, 'Unable to join room PIN.'), 'error');
                }
              } finally {
                setHostActionBusy(false);
              }
            }}
          >
            <div className="card-title" style={{ margin: 0 }}>
              Join Host Arcade Room
            </div>
            <div className="grid-2">
              <input
                type="text"
                className="field mono"
                value={joinPinInput}
                onChange={(e) => setJoinPinInput(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))}
                placeholder="ENTER 6-CHAR PIN"
                maxLength={6}
                style={{ textTransform: 'uppercase', letterSpacing: '0.12em', fontWeight: 800 }}
                aria-label="Host room PIN"
              />
              <input
                type="text"
                dir="auto"
                className="field"
                value={joinNickInput}
                onChange={(e) => setJoinNickInput(e.target.value)}
                placeholder="Your nickname"
                aria-label="Player nickname"
                maxLength={32}
              />
            </div>
            <button type="submit" className="btn btn-primary" disabled={hostActionBusy}>
              {hostActionBusy ? 'Joining...' : '🔑 Join Multiplayer Lobby'}
            </button>
          </form>
        ) : null}

        {cloudPromptAction ? (
          <div className="cloud-bridge-banner" data-testid="arcade-cloud-signin-banner">
            <span className="small" style={{ fontWeight: 700 }}>
              ☁️ Google Sign-In enables Cloud cross-device hosting and bridging local rooms.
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
                    if (cloudPromptAction === 'BRIDGE' && hostArcadeRoom) {
                      await connectLocalArcadeToCloud();
                    } else if (cloudPromptAction === 'HOST') {
                      const chosen = cards.find((c) => c.id === hostSetupMode) || cards[0];
                      await createHostArcadeRoom({
                        gameMode: chosen.id,
                        gameTitle: chosen.title,
                        teamCount: hostSetupTeams,
                        targetTasks: hostSetupTasks,
                        mode: 'CLOUD',
                      });
                      setMultiplayerPanel('NONE');
                    } else if (cloudPromptAction === 'JOIN' && joinPinInput.trim().length === 6) {
                      await joinHostArcadeRoom({
                        roomCode: joinPinInput,
                        nickname: joinNickInput,
                        preferredMode: 'CLOUD',
                      });
                      setMultiplayerPanel('NONE');
                      setJoinPinInput('');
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

        {!hostArcadeRoom
          ? (() => {
              const discoverableArcadeRooms = filterActiveCloudRooms(activeHostArcadeRooms, ['FINISHED']);
              if (discoverableArcadeRooms.length === 0) return null;
              return (
                <div className="card card-soft-mint stack-xs" data-testid="arcade-open-rooms-list" style={{ padding: 12 }}>
                  <div className="row-between row-wrap">
                    <span className="small" style={{ fontWeight: 800 }}>
                      🟢 Open Live Arcade Rooms ({discoverableArcadeRooms.length})
                    </span>
                    <span className="xs muted">Works for both signed-in accounts &amp; online guests</span>
                  </div>
                  <div className="row-wrap" style={{ gap: 8 }}>
                    {discoverableArcadeRooms.slice(0, 6).map((rm) => (
                      <button
                        key={rm.roomCode}
                        type="button"
                        className="chip"
                        disabled={hostActionBusy}
                        onClick={async () => {
                          setHostActionBusy(true);
                          try {
                            await joinHostArcadeRoom({
                              roomCode: rm.roomCode,
                              nickname: joinNickInput || profile.displayName || 'Challenger',
                            });
                            setMultiplayerPanel('NONE');
                          } catch (err) {
                            toast(formatRoomErrorMessage(err, 'Unable to join live room.'), 'error');
                          } finally {
                            setHostActionBusy(false);
                          }
                        }}
                      >
                        🕹️ <span className="mono">{rm.roomCode}</span> · {rm.gameTitle} ({Object.keys(rm.players || {}).length} online)
                      </button>
                    ))}
                  </div>
                </div>
              );
            })()
          : null}

        <div className="row-between row-wrap">
          <div className="row-wrap">
            <button
              type="button"
              className={`chip ${hubLang === 'ALL' ? 'selected' : ''}`}
              onClick={() => setHubLang('ALL')}
            >
              🌐 All ({cards.length})
            </button>
            <button
              type="button"
              className={`chip ${hubLang === 'ROBLOX' ? 'selected' : ''}`}
              onClick={() => setHubLang('ROBLOX')}
            >
              🧱 Roblox (3)
            </button>
            <button
              type="button"
              className={`chip ${hubLang === 'EN' ? 'selected' : ''}`}
              onClick={() => setHubLang('EN')}
            >
              🇬🇧 English (11)
            </button>
            <button
              type="button"
              className={`chip ${hubLang === 'AR' ? 'selected' : ''}`}
              onClick={() => setHubLang('AR')}
            >
              <SyriaLiberationFlag size="xs" /> ألعاب عربية (7)
            </button>
          </div>

          <div className="row-wrap">
            {DIFFICULTY_LEVELS.map((lvl) => (
              <button
                key={lvl}
                type="button"
                className={`chip ${difficulty === lvl ? 'selected' : ''}`}
                onClick={() => {
                  sfx.playClick();
                  setDifficulty(lvl);
                }}
              >
                {DIFFICULTY_CONFIG[lvl].label}
              </button>
            ))}
          </div>
        </div>

        <div className="scroll-x">
          {(
            [
              { id: 'ALL', label: 'All Types' },
              { id: 'ROBLOX', label: 'Roblox Worlds' },
              { id: 'BLITZ', label: 'Fast Blitz' },
              { id: 'DETECTIVE', label: 'Detective & Crime' },
              { id: 'MEMORY', label: 'Brain & Memory' },
            ] as const
          ).map((c) => (
            <button
              key={c.id}
              type="button"
              className={`chip ${hubCat === c.id ? 'selected' : ''}`}
              onClick={() => setHubCat(c.id)}
            >
              {c.label}
            </button>
          ))}
        </div>

        <span className="xs muted">
          {diffCfg.label} Preset · {diffCfg.dashDurationSec}s Blitz · {diffCfg.detectiveLives} Lives ·{' '}
          {diffCfg.vaultRows} Cipher Rows · {diffCfg.xpMultiplier}x XP
          {teamContributions.length > 0 ? ` · ${teamContributions.length} team match logs recorded` : ''}
        </span>
      </section>

      <div className="grid-modes">
        {visibleCards.map((g) => (
          <button
            key={g.id}
            type="button"
            className={`tactile-card ${g.lang === 'AR' ? 'arabic-text' : ''}`}
            dir={g.lang === 'AR' ? 'rtl' : 'ltr'}
            style={{ background: g.bg, color: g.ink }}
            onClick={() => startMode(g.id)}
            data-testid={`arcade-card-${g.id.toLowerCase()}`}
          >
            <div className="row-between" dir="ltr">
              <span style={{ fontSize: '1.9rem' }}>{g.icon}</span>
              <div className="row" style={{ gap: 4 }}>
                {hostArcadeRoom ? (
                  <span className="badge-pill" style={{ background: '#563AE4', color: '#FFFFFF' }}>
                    📡 HOST ROOM
                  </span>
                ) : null}
                <span className="badge-pill" style={{ background: 'rgba(255,255,255,0.75)', color: '#171625' }}>
                  {g.lang === 'AR' ? (
                    <>
                      <SyriaLiberationFlag size="xs" /> عربي
                    </>
                  ) : g.lang === 'ROBLOX' ? (
                    '🧱 ROBLOX'
                  ) : (
                    '🇬🇧 EN'
                  )}
                </span>
              </div>
            </div>
            <div className="stack-xs">
              <div className="card-title" style={{ margin: 0 }}>
                {g.title}
              </div>
              <div className="xs" style={{ opacity: 0.88 }}>
                {g.desc}
              </div>
            </div>
          </button>
        ))}
      </div>

      <InGameChatModal open={chatOpen} onClose={() => setChatOpen(false)} />
    </div>
  );
};
