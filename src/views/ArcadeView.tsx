import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityType,
  DifficultyLevel,
  StickerItem,
  Team,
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
  DIFFICULTY_LEVELS,
  STUDIO_MEDIA_PRESETS,
} from '../utils/constants';
import { formatRelTimeLocalized, getDifficultyCopy } from '../utils/i18n';
import {
  encodeStickerMessage,
  evaluateVaultGuess,
  hasArabicChars,
  hasLatinChars,
  parseStickerMessage,
  resolveTextDirection,
  VaultCellState,
} from '../utils/gameLogic';
import { normalizeAnswerText, sanitizeMediaUrl } from '../utils/quizLogic';
import {
  generateSolvableMazeTraps,
  shuffleAvoidingFirst,
  shuffleWithRng,
} from '../utils/randomization';
import { ttsSpeaker } from '../services/speechMedia';
import { CefrBadge } from '../components/CefrBadge';
import { SpinWheelCanvas, WordStageCanvas } from '../components/Canvas3D';
import { InGameChatModal } from '../components/InGameChatModal';
import { TranslatableText } from '../components/TranslatableText';
import { ArcadeTeamProgress } from '../components/ArcadeTeamProgress';
import { RobloxArcadeStage, RobloxModeId } from '../components/RobloxArcadeStages';
import { StickerBubble, StickerPickerDrawer } from '../components/Stickers';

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

type ArcadeWaveKind =
  | 'TRANSLATE'
  | 'REVERSE'
  | 'TRUE_FALSE'
  | 'CLOZE'
  | 'TYPE_ANSWER'
  | 'ODD_CLUE'
  | 'IMAGE_CLUE'
  | 'SLIDE_TIP';

const AR_SCENE_LABELS: Record<string, string> = {
  quiz_arena: 'ساحة المسابقات',
  roleplay_stage: 'مسرح الحوار',
  party_cards: 'بطاقات الحفلة',
  hero_studio: 'استوديو اللغة',
  lingo_mascot: 'تميمة النادي',
  club_emblem: 'شعار النادي',
};

interface CanvasWave {
  kind?: ArcadeWaveKind;
  kindBadge?: string;
  targetLabel: string;
  hintLabel?: string;
  imageUrl?: string;
  imageCaption?: string;
  slideTitle?: string;
  slideBody?: string;
  slideBullets?: string[];
  scenarioTitle?: string;
  caseLocation?: string;
  caseTime?: string;
  missionObjective?: string;
  opts: string[];
  answer: string;
  acceptedAnswers?: string[];
  speakText?: string;
}

// Reusable 60FPS Animated Canvas Stage for Balloon Pop, Meteor Defense (EN/AR), Rocket Race, and Galaxy Runner
const AnimatedArcadeCanvas: React.FC<{
  kind: 'BALLOON' | 'METEOR' | 'ROCKET' | 'AR_RUNNER';
  wave: CanvasWave | null;
  progressNorm: number;
  hearts: number;
  maxHearts: number;
  paused?: boolean;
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
  paused = false,
  lanes = [],
  runnerLane = 1,
  runnerOpts = [],
  onCanvasOptionHit,
  onRunnerLanePick,
}) => {
  const boxRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hitboxesRef = useRef<Array<{ cx: number; cy: number; rx: number; ry: number; opt: string; laneIdx?: number }>>([]);
  const propsRef = useRef({ kind, wave, progressNorm, hearts, maxHearts, paused, lanes, runnerLane, runnerOpts });
  propsRef.current = { kind, wave, progressNorm, hearts, maxHearts, paused, lanes, runnerLane, runnerOpts };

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
      if (!propsRef.current.paused && !document.hidden && inView && !isReduced()) {
        raf = requestAnimationFrame(draw);
      }
    };

    const startOrSingleFrame = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(draw);
    };

    const onVisibility = () => {
      if (!document.hidden && inView && !propsRef.current.paused) {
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
          if (inView && !document.hidden && !propsRef.current.paused) startOrSingleFrame();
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
  }, [paused]);

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (paused) return;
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
    hostArcadeRoom,
    hostArcadeMode,
    createHostArcadeRoom,
    joinHostArcadeRoom,
    switchHostArcadeTeam,
    startHostArcadeRoom,
    toggleHostArcadePause,
    recordHostArcadeTask,
    sendHostArcadeChatMessage,
    deleteHostArcadeChatMessage,
    leaveHostArcadeRoom,
    teamContributions,
    uiLanguage,
    isArabic,
    tr,
  } = useApp();
  const { play: playGameSound } = useSound();
  const { playEvent: playSoundEffect, muted: sfxMuted } = useSoundEffects();

  const [activeMode, setActiveMode] = useState<ArcadeModeId | null>(null);
  const [hubLang, setHubLang] = useState<'ALL' | 'EN' | 'ROBLOX' | 'AR'>('ALL');
  const [hubCat, setHubCat] = useState<'ALL' | 'BLITZ' | 'DETECTIVE' | 'MEMORY' | 'ROBLOX'>('ALL');
  const [difficulty, setDifficulty] = useState<DifficultyLevel>(DifficultyLevel.MEDIUM);
  const [arcadeMixTypes, setArcadeMixTypes] = useState(true);
  const [multiplayerPanel, setMultiplayerPanel] = useState<'NONE' | 'HOST' | 'JOIN'>('NONE');
  const [hostSetupMode, setHostSetupMode] = useState<ArcadeModeId>('ROBLOX_OBBY');
  const [hostSetupRoomMode, setHostSetupRoomMode] = useState<'LOCAL' | 'CLOUD'>('LOCAL');
  const [hostSetupTeams, setHostSetupTeams] = useState<number>(2);
  const [hostSetupTasks, setHostSetupTasks] = useState<number>(8);
  const [hostActionBusy, setHostActionBusy] = useState<boolean>(false);
  const [joinPinInput, setJoinPinInput] = useState('');
  const [joinNickInput, setJoinNickInput] = useState(profile.displayName || tr('Explorer', 'مستكشف'));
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
    if (profile.displayName) {
      setJoinNickInput((prev) =>
        !prev || prev === 'Explorer' || prev === 'Offline Explorer' ? profile.displayName : prev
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

  // Shared mixed-type input & detective/crime/evidence bonus states
  const [waveTypeInput, setWaveTypeInput] = useState('');
  const [crimeBonusAnswered, setCrimeBonusAnswered] = useState(false);
  const [crimeBonusChoice, setCrimeBonusChoice] = useState('');
  const [evidenceTypeInput, setEvidenceTypeInput] = useState('');
  const [detectiveClueMode, setDetectiveClueMode] = useState<'MEANING' | 'BLANK' | 'SYNONYM'>('MEANING');
  const [vaultClueMode, setVaultClueMode] = useState<'MEANING' | 'PATTERN' | 'BILINGUAL'>('MEANING');

  // Duel EN & AR state
  const [duelRounds, setDuelRounds] = useState<
    Array<{
      kind?: 'ODD_CLUE' | 'TRUE_FALSE' | 'CLOZE' | 'TYPE_ANSWER' | 'IMAGE_CLUE';
      kindBadge?: string;
      scenarioTitle?: string;
      caseLocation?: string;
      caseTime?: string;
      missionObjective?: string;
      imageUrl?: string;
      imageCaption?: string;
      prompt: string;
      opts: string[];
      oddIndex: number;
      answerText?: string;
      explanation: string;
    }>
  >([]);
  const [duelIdx, setDuelIdx] = useState(0);
  const [duelTypeInput, setDuelTypeInput] = useState('');

  // Memory Flip state
  const [memTiles, setMemTiles] = useState<Array<{ uid: string; pairId: number; text: string; kind: 'en' | 'ar'; tag?: string }>>([]);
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

  const diffCfg = getDifficultyCopy(difficulty, uiLanguage);
  const wordsPool = useMemo(() => buildWordsPool(), []);

  const cards = useMemo<ArcadeCardDef[]>(
    () => [
      {
        id: 'ROBLOX_OBBY',
        lang: 'ROBLOX',
        cat: 'ROBLOX',
        icon: '🧱',
        title: isArabic ? 'برج روبلوكس أوبي' : 'Roblox Tower Obby',
        desc: isArabic
          ? 'برج أوبي متحرك بأضواء نيون — حل التلميحات ونطّ عبر 8 مراحل مكعّبات!'
          : 'Animated neon obby tower — answer clues to leap across 8 blocky stages!',
        bg: 'var(--primary-soft)',
        ink: 'var(--on-primary-soft)',
      },
      {
        id: 'ROBLOX_MM2',
        lang: 'ROBLOX',
        cat: 'ROBLOX',
        icon: '🗡️',
        title: isArabic ? 'روبلوكس غموض الجريمة 2' : 'Roblox Murder Mystery 2',
        desc: isArabic
          ? 'اجمع العملات الذهبية بالخريطة، افحص الأدلة، وصوّب ضربة الشريف!'
          : 'Grab gold coins on map scenarios, scan clues & make the Sheriff shot!',
        bg: 'var(--secondary-soft)',
        ink: 'var(--on-secondary-soft)',
      },
      {
        id: 'ROBLOX_DOORS',
        lang: 'ROBLOX',
        cat: 'ROBLOX',
        icon: '🚪',
        title: isArabic ? 'روبلوكس هروب الأبواب' : 'Roblox Doors Escape',
        desc: isArabic
          ? 'تخبّى من ومضات Rush بالممرات ثلاثية الأبعاد وافتح الغرف من 1 لـ 100!'
          : 'Survive Rush flickers in 3D hallways & unlock Rooms 1 to 100!',
        bg: 'var(--accent-soft)',
        ink: 'var(--on-accent-soft)',
      },
      {
        id: 'BALLOON',
        lang: 'EN',
        cat: 'BLITZ',
        icon: '🎈',
        title: isArabic ? 'تفجير بالونات المفردات' : 'Balloon Pop Vocab',
        desc: isArabic
          ? 'بالونات عم تطلع بالسما — اكبس دغري عالشاشة لتفجّر الجواب الصح!'
          : 'Rising sky balloons — tap right on the canvas to pop!',
        bg: 'var(--sky-soft)',
        ink: 'var(--on-sky-soft)',
      },
      {
        id: 'METEOR',
        lang: 'EN',
        cat: 'BLITZ',
        icon: '☄️',
        title: isArabic ? 'دفاع نيازك الكلمات' : 'Meteor Word Defense',
        desc: isArabic
          ? 'برج ليزر للدفاع: دمّر نيازك الكلمات قبل ما تصدم الأرض!'
          : 'Laser turret defense: blast word meteors before impact!',
        bg: 'var(--secondary-soft)',
        ink: 'var(--on-secondary-soft)',
      },
      {
        id: 'ROCKET',
        lang: 'EN',
        cat: 'BLITZ',
        icon: '🚀',
        title: isArabic ? 'سباق وقود الصواريخ' : 'Rocket Fuel Race',
        desc: isArabic
          ? 'سباق صواريخ بالفضاء لـ 1,000 متر مع كل جواب إنجليزي صح!'
          : 'Starfield team rocket race to 1,000m on every right answer!',
        bg: 'var(--sky-soft)',
        ink: 'var(--on-sky-soft)',
      },
      {
        id: 'DASH',
        lang: 'EN',
        cat: 'BLITZ',
        icon: '⚡',
        title: isArabic ? 'سباق الكلمات السريع' : 'Word Dash Blitz',
        desc: isArabic
          ? `جولة نارية بـ ${diffCfg.dashDurationSec} ثانية مع مساعدة 50/50 وتجميد الوقت`
          : `${diffCfg.dashDurationSec}s rapid fire with 50/50 & Freeze lifelines`,
        bg: 'var(--primary-soft)',
        ink: 'var(--on-primary-soft)',
      },
      {
        id: 'DETECTIVE',
        lang: 'EN',
        cat: 'DETECTIVE',
        icon: '🔍',
        title: isArabic ? 'محقق الكلمات الإنجليزية' : 'Word Detective',
        desc: isArabic
          ? `خمّن الكلمة المخفية (${diffCfg.detectiveLives} محاولات) بين أحرف مموّهة`
          : `Guess hidden words (${diffCfg.detectiveLives} orbs) with decoy tiles`,
        bg: 'var(--tertiary-soft)',
        ink: 'var(--on-tertiary-soft)',
      },
      {
        id: 'CRIME',
        lang: 'EN',
        cat: 'DETECTIVE',
        icon: '🕵️',
        title: isArabic ? 'ألغاز الجرائم والتحقيق' : 'Crime Mystery',
        desc: isArabic
          ? '8 قضايا تحقيق منظّمة مع فحص الحجج واستجواب المشتبهين'
          : '8 structured case scenarios with alibi audits & suspect interrogation',
        bg: 'var(--secondary-soft)',
        ink: 'var(--on-secondary-soft)',
      },
      {
        id: 'EVIDENCE',
        lang: 'EN',
        cat: 'DETECTIVE',
        icon: '📌',
        title: isArabic ? 'لوحة الأدلة الجنائية' : 'Evidence Board',
        desc: isArabic
          ? 'افحص تقارير مسرح الجريمة، اعمل مسح مخبري وثبّت الأدلة'
          : 'Inspect crime scene briefings, run forensic scans & pin clues',
        bg: 'var(--accent-soft)',
        ink: 'var(--on-accent-soft)',
      },
      {
        id: 'VAULT',
        lang: 'EN',
        cat: 'MEMORY',
        icon: '🔐',
        title: isArabic ? 'فكّ شيفرة الخزنة' : 'Vault Codebreaker',
        desc: isArabic
          ? `فكّ شيفرة من ${diffCfg.vaultRows} صفوف مع تلميحات الألوان`
          : `${diffCfg.vaultRows}-row cipher cracker with color hints`,
        bg: 'var(--sky-soft)',
        ink: 'var(--on-sky-soft)',
      },
      {
        id: 'DUEL',
        lang: 'EN',
        cat: 'BLITZ',
        icon: '⚔️',
        title: isArabic ? 'مبارزة أدلة الجريمة' : 'Crime Evidence Duel',
        desc: isArabic
          ? `مبارزة سرعة بـ ${diffCfg.duelDurationSec} ثانية لاكتشاف الدليل الشاذ`
          : `${diffCfg.duelDurationSec}s odd-clue crime scenarios speed duel`,
        bg: 'var(--purple-soft)',
        ink: 'var(--on-purple-soft)',
      },
      {
        id: 'MEMORY',
        lang: 'EN',
        cat: 'MEMORY',
        icon: '🃏',
        title: isArabic ? 'تحدّي الذاكرة ثلاثي الأبعاد' : '3D Memory Flip',
        desc: isArabic
          ? 'لوحة 3×4 إنجليزي–عربي (كمّل دورك عند كل مطابقة!)'
          : '3x4 English–Arabic board (keep turn on match!)',
        bg: 'var(--blue-soft)',
        ink: 'var(--on-blue-soft)',
      },
      {
        id: 'WHEEL',
        lang: 'EN',
        cat: 'BLITZ',
        icon: '🎡',
        title: isArabic ? 'عجلة الحظ اليومية' : 'Daily Spin Wheel',
        desc: isArabic
          ? 'لفّ العجلة التفاعلية لتربح نقاط XP وتحدّيات النادي'
          : 'Spin the interactive wheel for XP & club challenges',
        bg: 'var(--accent-soft)',
        ink: 'var(--on-accent-soft)',
      },
      { id: 'AR_RUNNER', lang: 'AR', cat: 'BLITZ', icon: '🛸', title: 'مطاردة المجرة السريعة', desc: 'وجّه مركبة الفضاء عبر 3 مسارات لاختراق البوابات الصحيحة', bg: 'var(--purple-soft)', ink: 'var(--on-purple-soft)' },
      { id: 'AR_METEOR', lang: 'AR', cat: 'BLITZ', icon: '☄️', title: 'دفاع النيازك الفضائي', desc: 'ليزر فضائي لتدمير نيازك المرادفات والأضداد العربية', bg: 'var(--secondary-soft)', ink: 'var(--on-secondary-soft)' },
      { id: 'AR_MAZE', lang: 'AR', cat: 'DETECTIVE', icon: '🧭', title: 'متاهة الكنز والفضاء', desc: 'حل ملفات الجرائم والعلوم لتتجنب الفخاخ وتصل للكنز 💎', bg: 'var(--accent-soft)', ink: 'var(--on-accent-soft)' },
      { id: 'AR_BLITZ', lang: 'AR', cat: 'BLITZ', icon: '⚡', title: 'سباق المعاني السريع', desc: `${diffCfg.dashDurationSec}ث للمرادفات والأضداد العربية بالكامل`, bg: 'var(--tertiary-soft)', ink: 'var(--on-tertiary-soft)' },
      { id: 'AR_DETECTIVE', lang: 'AR', cat: 'DETECTIVE', icon: '🔍', title: 'كاشف الكلمة العربية', desc: `خمّن الكلمة العربية (${diffCfg.detectiveLives} محاولات) بلوحة حروف`, bg: 'var(--primary-soft)', ink: 'var(--on-primary-soft)' },
      { id: 'AR_VAULT', lang: 'AR', cat: 'MEMORY', icon: '🔐', title: 'خزنة الحروف العربية', desc: `تحدي تخمين الكلمة العربية (${diffCfg.vaultRows} صفوف)`, bg: 'var(--sky-soft)', ink: 'var(--on-sky-soft)' },
      { id: 'AR_DUEL', lang: 'AR', cat: 'BLITZ', icon: '⚔️', title: 'تحدي الجرائم والحقائق', desc: `${diffCfg.duelDurationSec}ث في سيناريوهات الجرائم والعلوم والتاريخ`, bg: 'var(--purple-soft)', ink: 'var(--on-purple-soft)' },
    ],
    [diffCfg, isArabic]
  );

  const visibleCards = useMemo(
    () =>
      cards.filter(
        (c) => (hubLang === 'ALL' || c.lang === hubLang) && (hubCat === 'ALL' || c.cat === hubCat)
      ),
    [cards, hubCat, hubLang]
  );

  const isHostOfRoom = Boolean(hostArcadeRoom && hostArcadeRoom.hostUid === currentUid);
  const isRoomPaused = Boolean(hostArcadeRoom?.paused);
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
      triggerConfetti();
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
    (modeId: ArcadeModeId, mixOverride?: boolean) => {
      if (arcadeTimerRef.current !== null) {
        window.clearTimeout(arcadeTimerRef.current);
        arcadeTimerRef.current = null;
      }
      const useMix = mixOverride !== undefined ? mixOverride : arcadeMixTypes;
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
      setWaveTypeInput('');
      setDuelTypeInput('');
      setCrimeBonusAnswered(false);
      setCrimeBonusChoice('');
      setEvidenceTypeInput('');
      playGameSound('button-click');

      const enPool = shuffleAvoidingFirst(wordsPool, lastOpenerRef.current[modeId], (w) => w.english);
      const arPool = shuffleAvoidingFirst(ARABIC_ARCADE_WORDS, lastOpenerRef.current[modeId], (w) => w.word);

      if (modeId === 'DASH' || modeId === 'BALLOON' || modeId === 'METEOR' || modeId === 'ROCKET') {
        if (enPool[0]) lastOpenerRef.current[modeId] = enPool[0].english;
        const count = modeId === 'DASH' ? 30 : modeId === 'ROCKET' ? 24 : 10;
        const allowTyped = modeId === 'DASH' || modeId === 'ROCKET';
        const enKinds: ArcadeWaveKind[] = allowTyped
          ? ['TRANSLATE', 'IMAGE_CLUE', 'CLOZE', 'SLIDE_TIP', 'TRUE_FALSE', 'REVERSE', 'TYPE_ANSWER']
          : ['TRANSLATE', 'IMAGE_CLUE', 'CLOZE', 'SLIDE_TIP', 'TRUE_FALSE', 'REVERSE'];

        const built: CanvasWave[] = Array.from({ length: count }, (_, idx) => {
          const target = enPool[idx % enPool.length];
          const distractors = shuffle(enPool.filter((w) => w.english !== target.english)).slice(0, 3);
          const kind: ArcadeWaveKind = useMix ? enKinds[idx % enKinds.length] : 'TRANSLATE';

          if (kind === 'IMAGE_CLUE') {
            const media = STUDIO_MEDIA_PRESETS[idx % STUDIO_MEDIA_PRESETS.length];
            const wrongLabels = shuffle(
              STUDIO_MEDIA_PRESETS.filter((m) => m.id !== media.id).map((m) => m.label)
            ).slice(0, 3);
            return {
              kind: 'IMAGE_CLUE',
              kindBadge: '🖼️ Visual Scene',
              targetLabel: 'Which studio scene is shown?',
              hintLabel: media.sceneHint,
              imageUrl: media.url,
              imageCaption: media.sceneHint,
              opts: shuffle([media.label, ...wrongLabels]),
              answer: media.label,
            };
          }
          if (kind === 'SLIDE_TIP') {
            return {
              kind: 'SLIDE_TIP',
              kindBadge: '🎞️ Study Slide',
              targetLabel: `${target.english} — ${target.arabic}`,
              hintLabel: target.exampleSentence,
              imageUrl: STUDIO_MEDIA_PRESETS[idx % STUDIO_MEDIA_PRESETS.length].url,
              imageCaption: STUDIO_MEDIA_PRESETS[idx % STUDIO_MEDIA_PRESETS.length].label,
              slideTitle: `Quick Spotlight: "${target.english}" (${target.cefrLevel})`,
              slideBody: target.exampleSentence,
              slideBullets: [
                `Meaning: ${target.arabic}`,
                `Starts with "${target.english[0].toUpperCase()}" (${target.english.length} letters)`,
              ],
              opts: [],
              answer: target.english,
            };
          }
          if (kind === 'REVERSE') {
            return {
              kind: 'REVERSE',
              kindBadge: '🔁 AR → EN',
              targetLabel: target.arabic,
              hintLabel: 'Pick the matching English word',
              opts: shuffle([target.english, ...distractors.map((d) => d.english)]),
              answer: target.english,
            };
          }
          if (kind === 'CLOZE') {
            const masked = target.exampleSentence.replace(new RegExp(`\\b${target.english}\\b`, 'ig'), '_____');
            const promptText = masked.includes('_____') ? masked : `Cloze: "${target.arabic}" -> _____`;
            return {
              kind: 'CLOZE',
              kindBadge: '✏️ Fill Blank',
              targetLabel: promptText,
              hintLabel: `Meaning: ${target.arabic}`,
              opts: shuffle([target.english, ...distractors.map((d) => d.english)]),
              answer: target.english,
            };
          }
          if (kind === 'TRUE_FALSE') {
            const isTrue = idx % 2 === 0;
            const fake = distractors[0]?.arabic || target.arabic;
            const shownArabic = isTrue ? target.arabic : fake;
            return {
              kind: 'TRUE_FALSE',
              kindBadge: '✓✕ True / False',
              targetLabel: `"${target.english}" = "${shownArabic}"`,
              hintLabel: 'Is this translation accurate?',
              opts: ['True', 'False'],
              answer: isTrue ? 'True' : 'False',
              speakText: target.english,
            };
          }
          if (kind === 'TYPE_ANSWER') {
            return {
              kind: 'TYPE_ANSWER',
              kindBadge: '⌨️ Type Word',
              targetLabel: `${target.arabic} (${target.english[0].toUpperCase()}... · ${target.english.length} letters)`,
              hintLabel: target.exampleSentence.replace(new RegExp(`\\b${target.english}\\b`, 'ig'), '_____'),
              opts: [target.english],
              answer: target.english,
              acceptedAnswers: [target.english],
            };
          }
          return {
            kind: 'TRANSLATE',
            kindBadge: '🇬🇧 EN → AR',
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
        const arKinds: ArcadeWaveKind[] =
          modeId === 'AR_BLITZ'
            ? ['TRANSLATE', 'IMAGE_CLUE', 'REVERSE', 'SLIDE_TIP', 'TRUE_FALSE', 'TYPE_ANSWER']
            : ['TRANSLATE', 'IMAGE_CLUE', 'REVERSE', 'SLIDE_TIP', 'TRUE_FALSE'];

        const built: CanvasWave[] = Array.from({ length: count }, (_, idx) => {
          const target = arPool[idx % arPool.length];
          const kind: ArcadeWaveKind = useMix ? arKinds[idx % arKinds.length] : 'TRANSLATE';
          const askAntonym = idx % 2 === 1;
          const answer = askAntonym ? target.antonym : target.synonym;
          const distractors = shuffle(
            arPool
              .filter((w) => w.word !== target.word)
              .map((w) => (askAntonym ? w.antonym : w.synonym))
              .filter((v) => v && v !== answer)
          ).slice(0, 3);

          if (kind === 'IMAGE_CLUE') {
            const media = STUDIO_MEDIA_PRESETS[idx % STUDIO_MEDIA_PRESETS.length];
            const arLabel = AR_SCENE_LABELS[media.id] || media.label;
            const wrongArLabels = shuffle(
              STUDIO_MEDIA_PRESETS.filter((m) => m.id !== media.id).map((m) => AR_SCENE_LABELS[m.id] || m.label)
            ).slice(0, 3);
            return {
              kind: 'IMAGE_CLUE',
              kindBadge: '🖼️ مشهد بصري',
              targetLabel: 'أي مشهد يظهر في الصورة؟',
              hintLabel: media.arHint,
              imageUrl: media.url,
              imageCaption: media.arHint,
              opts: shuffle([arLabel, ...wrongArLabels]),
              answer: arLabel,
            };
          }
          if (kind === 'SLIDE_TIP') {
            return {
              kind: 'SLIDE_TIP',
              kindBadge: '🎞️ شريحة إثرائية',
              targetLabel: target.word,
              hintLabel: target.clue,
              imageUrl: STUDIO_MEDIA_PRESETS[idx % STUDIO_MEDIA_PRESETS.length].url,
              imageCaption: AR_SCENE_LABELS[STUDIO_MEDIA_PRESETS[idx % STUDIO_MEDIA_PRESETS.length].id],
              slideTitle: `بطاقة معرفة سريعة: «${target.word}»`,
              slideBody: target.clue,
              slideBullets: [
                `المرادف: ${target.synonym}`,
                `الضد: ${target.antonym}`,
              ],
              opts: [],
              answer: target.word,
            };
          }
          if (kind === 'REVERSE') {
            const wordDistractors = shuffle(arPool.filter((w) => w.word !== target.word).map((w) => w.word)).slice(0, 3);
            return {
              kind: 'REVERSE',
              kindBadge: '✏️ وصف → كلمة',
              targetLabel: target.clue,
              hintLabel: `مرادفها: ${target.synonym}`,
              opts: shuffle([target.word, ...wordDistractors]),
              answer: target.word,
            };
          }
          if (kind === 'TRUE_FALSE') {
            const isTrue = idx % 2 === 0;
            const fake = distractors[0] || target.antonym;
            const shown = isTrue ? target.synonym : fake;
            return {
              kind: 'TRUE_FALSE',
              kindBadge: '✓✕ صح أم خطأ',
              targetLabel: `مرادف «${target.word}» هو «${shown}»`,
              hintLabel: target.clue,
              opts: ['صح', 'خطأ'],
              answer: isTrue ? 'صح' : 'خطأ',
            };
          }
          if (kind === 'TYPE_ANSWER') {
            return {
              kind: 'TYPE_ANSWER',
              kindBadge: '⌨️ اكتب الكلمة',
              targetLabel: `${target.clue} (مرادفها: ${target.synonym})`,
              hintLabel: `تبدأ بحرف «${Array.from(target.word)[0] || ''}» · ${Array.from(target.word).length} حروف`,
              opts: [target.word],
              answer: target.word,
              acceptedAnswers: [target.word],
            };
          }
          return {
            kind: 'TRANSLATE',
            kindBadge: askAntonym ? '⚡ ضد الكلمة' : '🔄 مرادف الكلمة',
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
        const built: CanvasWave[] = shuffledRounds.slice(0, 8).map((r, idx) => {
          if (useMix && idx % 4 === 1) {
            const media = STUDIO_MEDIA_PRESETS[idx % STUDIO_MEDIA_PRESETS.length];
            const arLabel = AR_SCENE_LABELS[media.id] || media.label;
            const wrongLabels = shuffle(
              STUDIO_MEDIA_PRESETS.filter((m) => m.id !== media.id).map((m) => AR_SCENE_LABELS[m.id] || m.label)
            ).slice(0, 2);
            return {
              kind: 'IMAGE_CLUE',
              kindBadge: '🖼️ بوابة الصورة',
              targetLabel: `اختر المسار المطابق للمشهد: ${media.arHint}`,
              hintLabel: media.sceneHint,
              imageUrl: media.url,
              imageCaption: media.label,
              opts: shuffle([arLabel, ...wrongLabels]),
              answer: arLabel,
            };
          }
          if (useMix && idx % 4 === 2) {
            const target = arPool[idx % arPool.length];
            const wrong = shuffle(arPool.filter((w) => w.word !== target.word).map((w) => w.synonym)).slice(0, 2);
            return {
              kind: 'TRANSLATE',
              kindBadge: '🔄 بوابة المرادف',
              targetLabel: `اختر مرادف كلمة «${target.word}»`,
              hintLabel: target.clue,
              opts: shuffle([target.synonym, ...wrong]),
              answer: target.synonym,
            };
          }
          if (useMix && idx % 4 === 3) {
            const target = arPool[idx % arPool.length];
            const wrong = shuffle(arPool.filter((w) => w.word !== target.word).map((w) => w.word)).slice(0, 2);
            return {
              kind: 'CLOZE',
              kindBadge: '✏️ بوابة المعنى',
              targetLabel: target.clue,
              hintLabel: `ضدها: ${target.antonym}`,
              opts: shuffle([target.word, ...wrong]),
              answer: target.word,
            };
          }
          const answer = r.options[Number(r.oddIndex || 0)];
          const wrong = shuffle(r.options.filter((_, oIdx) => oIdx !== Number(r.oddIndex || 0))).slice(0, 2);
          return {
            kind: 'ODD_CLUE',
            kindBadge: '🔍 بوابة التحقيق',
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
        const built: CanvasWave[] = shuffledRounds.map((r, idx) => {
          if (useMix && idx % 5 === 1) {
            const media = STUDIO_MEDIA_PRESETS[idx % STUDIO_MEDIA_PRESETS.length];
            const arLabel = AR_SCENE_LABELS[media.id] || media.label;
            const wrongLabels = shuffle(
              STUDIO_MEDIA_PRESETS.filter((m) => m.id !== media.id).map((m) => AR_SCENE_LABELS[m.id] || m.label)
            ).slice(0, 3);
            return {
              kind: 'IMAGE_CLUE',
              kindBadge: '🖼️ دليل مصوّر',
              scenarioTitle: 'طابق الصورة لفتح بوابة المتاهة',
              targetLabel: media.arHint,
              hintLabel: media.sceneHint,
              imageUrl: media.url,
              imageCaption: media.label,
              opts: shuffle([arLabel, ...wrongLabels]),
              answer: arLabel,
            };
          }
          if (useMix && idx % 5 === 2) {
            const target = arPool[idx % arPool.length];
            const isTrue = idx % 2 === 1;
            const fake = arPool[(idx + 1) % arPool.length]?.synonym || target.antonym;
            return {
              kind: 'TRUE_FALSE',
              kindBadge: '✓✕ صح أم خطأ',
              scenarioTitle: 'تحقق سريع قبل عبور الممر',
              targetLabel: `العبارة: «${target.word}» تعني «${isTrue ? target.synonym : fake}»`,
              hintLabel: target.clue,
              opts: ['صح', 'خطأ'],
              answer: isTrue ? 'صح' : 'خطأ',
            };
          }
          if (useMix && idx % 5 === 3) {
            const target = arPool[idx % arPool.length];
            const distractors = shuffle(arPool.filter((w) => w.word !== target.word).map((w) => w.antonym)).slice(0, 3);
            return {
              kind: 'TRANSLATE',
              kindBadge: '⚡ لغز الأضداد',
              scenarioTitle: 'مفتاح البوابة اللغوية',
              targetLabel: `اختر ضد كلمة «${target.word}»`,
              hintLabel: target.clue,
              opts: shuffle([target.antonym, ...distractors]),
              answer: target.antonym,
            };
          }
          if (useMix && idx % 5 === 4) {
            const target = arPool[idx % arPool.length];
            return {
              kind: 'TYPE_ANSWER',
              kindBadge: '⌨️ اكتب الكلمة المفتاحية',
              scenarioTitle: 'شفرة الخزنة السرية',
              targetLabel: `${target.clue} (تبدأ بحرف «${Array.from(target.word)[0] || ''}»)` ,
              hintLabel: `مرادفها: ${target.synonym}`,
              opts: [target.word],
              answer: target.word,
              acceptedAnswers: [target.word],
            };
          }
          return {
            kind: 'ODD_CLUE',
            kindBadge: '🔍 ملف التحقيق',
            scenarioTitle: r.scenarioTitle,
            caseLocation: r.caseLocation,
            caseTime: r.caseTime,
            missionObjective: r.missionObjective,
            targetLabel: r.scenarioPrompt,
            hintLabel: r.explanation,
            opts: shuffle(r.options),
            answer: r.options[Number(r.oddIndex || 0)],
          };
        });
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
        const modeRoll: 'MEANING' | 'BLANK' | 'SYNONYM' = !useMix
          ? 'MEANING'
          : (['MEANING', 'BLANK', 'SYNONYM'] as const)[Math.floor(Math.random() * 3)];
        setDetectiveClueMode(modeRoll);
        setDetectiveTarget(upper);
        const scrambled = shuffle(upper.split('')).join(' · ');
        setDetectiveMeaning(
          modeRoll === 'SYNONYM'
            ? `Anagram Clue: ${scrambled} (${picked.arabic})`
            : modeRoll === 'BLANK'
            ? `Fill Sentence (${picked.cefrLevel})`
            : picked.arabic
        );
        setDetectiveClue(picked.exampleSentence.replace(new RegExp(picked.english, 'ig'), '_____'));
        setDetectivePool(buildLetterPool(upper, EN_ALPHABET, 6));
        setDetectiveGuessed([]);
        setDetectiveWrong(0);
        setDetectiveHintUsed(false);
      } else if (modeId === 'AR_DETECTIVE') {
        const picked = arPool[0];
        if (picked) lastOpenerRef.current.AR_DETECTIVE = picked.word;
        const modeRoll: 'MEANING' | 'BLANK' | 'SYNONYM' = !useMix
          ? 'MEANING'
          : (['MEANING', 'SYNONYM'] as const)[Math.floor(Math.random() * 2)];
        setDetectiveClueMode(modeRoll);
        setDetectiveTarget(picked.word.trim());
        setDetectiveMeaning(modeRoll === 'SYNONYM' ? `ضدها: ${picked.antonym}` : `مرادفها: ${picked.synonym}`);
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
        const vMode: 'MEANING' | 'PATTERN' | 'BILINGUAL' = !useMix
          ? 'MEANING'
          : (['MEANING', 'PATTERN', 'BILINGUAL'] as const)[Math.floor(Math.random() * 3)];
        setVaultClueMode(vMode);
        setVaultWord(c.word.toUpperCase());
        setVaultClue(
          vMode === 'PATTERN'
            ? `Pattern: ${c.word
                .toUpperCase()
                .split('')
                .map((ch) => ('AEIOU'.includes(ch) ? ch : '_'))
                .join(' ')} · ${c.clue}`
            : c.clue
        );
        setVaultArabicHint(vMode === 'BILINGUAL' ? `${c.arabic} (Starts with ${c.word[0].toUpperCase()})` : c.arabic);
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
        const vMode: 'MEANING' | 'PATTERN' | 'BILINGUAL' = !useMix
          ? 'MEANING'
          : (['MEANING', 'PATTERN'] as const)[Math.floor(Math.random() * 2)];
        setVaultClueMode(vMode);
        setVaultWord(c.word.trim());
        const firstCh = Array.from(c.word.trim())[0] || '';
        setVaultClue(vMode === 'PATTERN' ? `${c.arabicClue} (تبدأ بحرف «${firstCh}»)` : c.arabicClue);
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
        const builtDuel = shuffledRounds.map((r, idx) => {
          if (useMix && modeId === 'DUEL' && idx % 5 === 1) {
            const media = STUDIO_MEDIA_PRESETS[idx % STUDIO_MEDIA_PRESETS.length];
            const wrongLabels = shuffle(
              STUDIO_MEDIA_PRESETS.filter((m) => m.id !== media.id).map((m) => m.label)
            ).slice(0, 3);
            const opts = shuffle([media.label, ...wrongLabels]);
            return {
              kind: 'IMAGE_CLUE' as const,
              kindBadge: '🖼️ Visual Forensic Match',
              scenarioTitle: 'Visual Studio Exhibit',
              imageUrl: media.url,
              imageCaption: media.arHint,
              prompt: `Which scene matches this clue: ${media.sceneHint}?`,
              opts,
              oddIndex: Math.max(0, opts.indexOf(media.label)),
              explanation: `Exhibit shown: ${media.label}`,
            };
          }
          if (useMix && modeId === 'DUEL' && idx % 5 === 2) {
            const w = enPool[idx % enPool.length];
            const distractors = shuffle(enPool.filter((x) => x.english !== w.english)).slice(0, 3);
            const masked = w.exampleSentence.replace(new RegExp(`\\b${w.english}\\b`, 'ig'), '_____');
            const opts = shuffle([w.english, ...distractors.map((d) => d.english)]);
            return {
              kind: 'CLOZE' as const,
              kindBadge: '✏️ Context Blank',
              scenarioTitle: 'Forensic Sentence Gap',
              prompt: masked.includes('_____') ? masked : `Complete the phrase for "${w.arabic}": _____`,
              opts,
              oddIndex: Math.max(0, opts.indexOf(w.english)),
              explanation: `${w.english} = ${w.arabic}`,
            };
          }
          if (useMix && modeId === 'DUEL' && idx % 5 === 3) {
            const w = enPool[idx % enPool.length];
            const isTrue = idx % 2 === 0;
            const fake = enPool[(idx + 1) % enPool.length]?.arabic || w.arabic;
            return {
              kind: 'TRUE_FALSE' as const,
              kindBadge: '✓✕ Fact Check',
              scenarioTitle: 'Alibi Statement Check',
              prompt: `True or False: "${w.english}" means "${isTrue ? w.arabic : fake}".`,
              opts: ['True', 'False'],
              oddIndex: isTrue ? 0 : 1,
              explanation: `${w.english} means "${w.arabic}".`,
            };
          }
          if (useMix && modeId === 'DUEL' && idx % 5 === 4) {
            const w = enPool[idx % enPool.length];
            return {
              kind: 'TYPE_ANSWER' as const,
              kindBadge: '⌨️ Rapid Recall',
              scenarioTitle: 'Radio Code Input',
              prompt: `Type the English word for "${w.arabic}" (${w.english[0].toUpperCase()}... · ${w.english.length} letters):`,
              opts: [w.english],
              oddIndex: 0,
              answerText: w.english,
              explanation: `${w.english} = ${w.arabic}`,
            };
          }
          if (useMix && modeId === 'AR_DUEL' && idx % 4 === 1) {
            const media = STUDIO_MEDIA_PRESETS[idx % STUDIO_MEDIA_PRESETS.length];
            const arLabel = AR_SCENE_LABELS[media.id] || media.label;
            const wrongLabels = shuffle(
              STUDIO_MEDIA_PRESETS.filter((m) => m.id !== media.id).map((m) => AR_SCENE_LABELS[m.id] || m.label)
            ).slice(0, 3);
            const opts = shuffle([arLabel, ...wrongLabels]);
            return {
              kind: 'IMAGE_CLUE' as const,
              kindBadge: '🖼️ دليل مصور',
              scenarioTitle: 'مطابقة المشهد البصري',
              imageUrl: media.url,
              imageCaption: media.label,
              prompt: media.arHint,
              opts,
              oddIndex: Math.max(0, opts.indexOf(arLabel)),
              explanation: `${arLabel} — ${media.label}`,
            };
          }
          if (useMix && modeId === 'AR_DUEL' && idx % 4 === 2) {
            const w = arPool[idx % arPool.length];
            const isTrue = idx % 2 === 1;
            const fake = arPool[(idx + 1) % arPool.length]?.synonym || w.antonym;
            return {
              kind: 'TRUE_FALSE' as const,
              kindBadge: '✓✕ صح أم خطأ',
              scenarioTitle: 'تحقق لغوي سريع',
              prompt: `هل مرادف كلمة «${w.word}» هو «${isTrue ? w.synonym : fake}»؟`,
              opts: ['صح', 'خطأ'],
              oddIndex: isTrue ? 0 : 1,
              explanation: `${w.word}: مرادفها «${w.synonym}» وضدها «${w.antonym}».`,
            };
          }
          if (useMix && modeId === 'AR_DUEL' && idx % 4 === 3) {
            const w = arPool[idx % arPool.length];
            return {
              kind: 'TYPE_ANSWER' as const,
              kindBadge: '⌨️ استدعاء سريع',
              scenarioTitle: 'اكتب الكلمة المطابقة',
              prompt: `${w.clue} (تبدأ بحرف «${Array.from(w.word)[0] || ''}»)` ,
              opts: [w.word],
              oddIndex: 0,
              answerText: w.word,
              explanation: `الإجابة: ${w.word} (${w.synonym})`,
            };
          }
          const indexed = shuffleWithRng(r.options.map((opt, idx2) => ({ opt, idx: idx2 })));
          return {
            kind: 'ODD_CLUE' as const,
            kindBadge: modeId === 'AR_DUEL' ? '🔍 الشذوذ الدليلي' : '🔍 Spot Odd Clue',
            scenarioTitle: r.scenarioTitle,
            caseLocation: r.caseLocation,
            caseTime: r.caseTime,
            missionObjective: r.missionObjective,
            prompt: r.scenarioPrompt,
            opts: indexed.map((entry) => entry.opt),
            oddIndex: Math.max(0, indexed.findIndex((entry) => entry.idx === Number(r.oddIndex))),
            explanation: r.explanation,
          };
        });
        setDuelRounds(builtDuel);
        setDuelIdx(0);
        setTimeLeft(diffCfg.duelDurationSec);
      } else if (modeId === 'MEMORY') {
        if (enPool[0]) lastOpenerRef.current.MEMORY = enPool[0].english;
        const picked = enPool.slice(0, 6);
        const tiles = shuffle(
          picked.flatMap((w, i) => {
            if (useMix && (i === 3 || i === 4)) {
              const masked = w.exampleSentence.replace(new RegExp(`\\b${w.english}\\b`, 'ig'), '_____');
              const promptTxt =
                masked.includes('_____') && masked.length <= 54
                  ? masked
                  : `Fill: "${w.arabic}" (${w.english[0].toUpperCase()}__)`;
              return [
                { uid: `en_${i}`, pairId: i, text: w.english, kind: 'en' as const, tag: '🔤 Word' },
                { uid: `ar_${i}`, pairId: i, text: promptTxt, kind: 'en' as const, tag: '✏️ Cloze' },
              ];
            }
            if (useMix && i === 5) {
              return [
                { uid: `en_${i}`, pairId: i, text: w.english, kind: 'en' as const, tag: '🔤 Word' },
                {
                  uid: `ar_${i}`,
                  pairId: i,
                  text: `${w.arabic} · ${w.english[0].toUpperCase()} (${w.english.length})`,
                  kind: 'ar' as const,
                  tag: '🧩 Hint',
                },
              ];
            }
            return [
              { uid: `en_${i}`, pairId: i, text: w.english, kind: 'en' as const, tag: useMix ? '🇬🇧 EN' : undefined },
              { uid: `ar_${i}`, pairId: i, text: w.arabic, kind: 'ar' as const, tag: useMix ? '🇸🇦 AR' : undefined },
            ];
          })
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
    [arcadeMixTypes, diffCfg.dashDurationSec, diffCfg.duelDurationSec, difficulty, hostArcadeRoom, playGameSound, profile.displayName, wordsPool]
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
    const synced = hostArcadeRoom.teams.map((t) => ({
      id: t.id,
      name: t.name,
      color: avatarColorForTag(t.accentColor),
      dist: Math.min(1000, hostArcadeRoom.teamMetrics[t.id]?.points || 0),
      goal: 1000,
    }));
    setRocketLanes(synced);
    if (!finished && !rocketWinner) {
      const winner = synced.find((l) => l.dist >= l.goal);
      if (winner) {
        setRocketWinner(winner.name);
        const stats = latestRunStatsRef.current;
        const practiced = Math.max(1, stats.totalAnswered || 1);
        const acc = Math.round((stats.correctCount / practiced) * 100);
        void completeArcadeRun('Rocket Fuel Race', stats.score, acc, practiced, stats.bestCombo);
      }
    }
  }, [activeMode, completeArcadeRun, finished, hostArcadeRoom, rocketWinner]);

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
    if (!activeMode || finished || isRoomPaused) return;
    if (activeMode !== 'DASH' && activeMode !== 'AR_BLITZ' && activeMode !== 'DUEL' && activeMode !== 'AR_DUEL') {
      return;
    }
    const id = window.setInterval(() => {
      if (isRoomPaused || Date.now() < frozenUntilMs) return;
      setTimeLeft((prev) => {
        if (prev <= 1) return 0;
        if (prev <= 5) sfx.playTick();
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [activeMode, finished, frozenUntilMs, isRoomPaused, sfx]);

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

  // Keep motion tick paused while viewing SLIDE_TIP cards so players never drop a heart reading a study slide
  const curWaveKindRef = useRef<ArcadeWaveKind | undefined>(undefined);
  curWaveKindRef.current = waves[waveIdx]?.kind;

  // Motion tick for BALLOON / METEOR / AR_METEOR / AR_RUNNER
  useEffect(() => {
    if (!activeMode || finished || isRoomPaused) return;
    if (activeMode !== 'BALLOON' && activeMode !== 'METEOR' && activeMode !== 'AR_METEOR' && activeMode !== 'AR_RUNNER') {
      return;
    }
    const stepMs = 80;
    const speedPerStep = difficulty === DifficultyLevel.HARD ? 0.011 : difficulty === DifficultyLevel.EASY ? 0.0055 : 0.008;
    const resetVal = activeMode === 'BALLOON' ? 0.78 : activeMode === 'AR_RUNNER' ? 0.88 : 0.12;
    const id = window.setInterval(() => {
      if (isRoomPaused || Date.now() < frozenUntilMs || curWaveKindRef.current === 'SLIDE_TIP') return;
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
  }, [activeMode, difficulty, finished, frozenUntilMs, isRoomPaused, recordArcadeOutcome, sfx]);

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
      if (finished || isRoomPaused || !waves[waveIdx]) return;
      const cur = waves[waveIdx];
      const accepted =
        cur.kind === 'TYPE_ANSWER'
          ? (cur.acceptedAnswers && cur.acceptedAnswers.length > 0 ? cur.acceptedAnswers : [cur.answer])
          : [cur.answer];
      const isRight =
        cur.kind === 'TYPE_ANSWER'
          ? Boolean(normalizeAnswerText(opt)) &&
            accepted.some((a) => normalizeAnswerText(a) === normalizeAnswerText(opt))
          : opt === cur.answer;
      setTotalAnswered((n) => n + 1);
      setHiddenIndices([]);
      setWaveTypeInput('');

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
        toast(tr(`Correct answer: ${cur.answer}`, `الجواب الصح: ${cur.answer}`), 'error');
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
    [activeMode, bestCombo, cards, combo, completeArcadeRun, correctCount, finished, hostArcadeRoom, isRoomPaused, playGameSound, profile.learningLevel, recordArcadeOutcome, recordMistake, score, toast, totalAnswered, tr, waveIdx, waves]
  );

  const handleSlideAdvance = useCallback(() => {
    if (finished || isRoomPaused || !waves[waveIdx]) return;
    playSoundEffect('answer-reveal');
    setHiddenIndices([]);
    setWaveTypeInput('');
    const nextScore = score + 45;
    setScore(nextScore);
    recordArcadeOutcome(true, 45, combo, `Studied slide: ${waves[waveIdx].slideTitle || waves[waveIdx].targetLabel}`);
    if (activeMode === 'ROCKET' && !hostArcadeRoom) {
      setRocketLanes((prev) =>
        prev.map((ln, idx) => (idx === 0 ? { ...ln, dist: Math.min(ln.goal, ln.dist + 90) } : ln))
      );
    }
    const nextWave = waveIdx + 1;
    const resetNorm = activeMode === 'BALLOON' ? 0.78 : activeMode === 'AR_RUNNER' ? 0.88 : 0.12;
    progressNormRef.current = resetNorm;
    setProgressNorm(resetNorm);
    if (activeMode !== 'DASH' && activeMode !== 'AR_BLITZ' && nextWave >= waves.length) {
      const title = cards.find((c) => c.id === activeMode)?.title || activeMode || 'Arcade';
      const acc = totalAnswered > 0 ? Math.round((correctCount / totalAnswered) * 100) : 100;
      void completeArcadeRun(title, nextScore, acc, Math.max(1, totalAnswered), bestCombo);
    } else {
      setWaveIdx(nextWave % waves.length);
    }
  }, [activeMode, bestCombo, cards, combo, completeArcadeRun, correctCount, finished, hostArcadeRoom, isRoomPaused, playSoundEffect, recordArcadeOutcome, score, totalAnswered, waveIdx, waves]);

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
          <strong className="small">
            {tr(`💬 Player & Team Chat (${messages.length})`, `💬 شات اللاعبين والفرق (${messages.length})`)}
          </strong>
          <span className="xs muted">
            {tr(`Live across players in ${hostArcadeRoom.roomCode}`, `مباشر بين اللاعبين بالغرفة ${hostArcadeRoom.roomCode}`)}
          </span>
        </div>
        <div ref={hostChatFeedRef} className="chat-feed" style={{ maxHeight: 240, minHeight: 140 }}>
          {messages.length === 0 ? (
            <p className="xs muted" style={{ margin: '12px auto', textAlign: 'center' }}>
              {tr(
                'Say hi, coordinate answers, or drop a sticker for your squad!',
                'سلّم على رفقاتك، نسّقوا الإجابات، أو ابعت ستيكر لفريقك!'
              )}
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
                    <span className="xs muted">{formatRelTimeLocalized(m.createdAtMs, uiLanguage)}</span>
                    {(mine || isHostOfRoom) ? (
                      <button
                        type="button"
                        className="btn-ghost"
                        style={{ padding: '0 4px', fontSize: '0.72rem', minHeight: 22 }}
                        aria-label={tr(`Delete message from ${m.senderName}`, `احذف رسالة ${m.senderName}`)}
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
            aria-label={tr('Toggle host arcade sticker drawer', 'فتح قائمة الستيكرات')}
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
            placeholder={tr('Chat with room players (EN / العربية)...', 'دردش مع لاعبين الغرفة (عربي / EN)...')}
            aria-label={tr('Message host arcade players', 'ابعت رسالة للاعبين الغرفة')}
            maxLength={320}
            data-testid="host-arcade-chat-input"
          />
          <button type="submit" className="btn btn-primary btn-sm" data-testid="host-arcade-chat-send">
            {tr('Send', 'إرسال')}
          </button>
        </form>
      </div>
    );
  };

  // Live Host Multiplayer HUD bar + expandable ArcadeTeamProgress & Player Chat inside active games
  const renderHostLiveHud = () => {
    if (!hostArcadeRoom) return null;
    const myRoomPlayer = hostArcadeRoom.players?.[currentUid];
    const myTeam = hostArcadeRoom.teams.find((t) => t.id === myRoomTeamId);
    const myTeamMetric = myTeam ? hostArcadeRoom.teamMetrics[myTeam.id] : undefined;
    const totalPts = hostArcadeRoom.teams.reduce((sum, t) => sum + (hostArcadeRoom.teamMetrics[t.id]?.points || 0), 0);

    return (
      <div className="team-hud stack-sm" data-testid="host-arcade-live-hud">
        <div className="row-between row-wrap">
          <div className="row-wrap">
            <span className="badge-pill mono" style={{ background: 'var(--primary)', color: '#FFFFFF' }}>
              PIN: {hostArcadeRoom.roomCode}
            </span>
            <span className="small" style={{ fontWeight: 800 }}>
              {isHostOfRoom
                ? `${tr('👑 Host', '👑 المضيف')} · ${myTeam?.name || tr('Team', 'الفريق')}`
                : `${tr('Player', 'لاعب')} · ${myTeam?.name || tr('Team', 'الفريق')}`}
            </span>
            <span
              className="badge-pill card-soft-mint mono tabular-nums"
              data-testid="host-arcade-my-score"
              style={{ fontWeight: 800 }}
            >
              🏆 {tr('Team', 'الفريق')}: {(myTeamMetric?.points || 0).toLocaleString()} {tr('pts', 'نقطة')}
              {myRoomPlayer ? ` · ${tr('You', 'إنت')}: ${(myRoomPlayer.points || 0).toLocaleString()} ${tr('pts', 'نقطة')}` : ''}
            </span>
            <span className="xs muted">
              {Object.keys(hostArcadeRoom.players).length} {tr('online', 'متصلين')}
            </span>
            {hostArcadeRoom.paused ? (
              <span className="badge-pill card-soft-amber mono" style={{ fontWeight: 800 }}>
                {tr('⏸ PAUSED', '⏸ موقوف')}
              </span>
            ) : null}
          </div>
          <div className="row-wrap">
            {isHostOfRoom && hostArcadeRoom.status !== 'FINISHED' ? (
              <button
                type="button"
                className={`btn btn-sm ${hostArcadeRoom.paused ? 'btn-mint' : 'btn-outline'}`}
                data-testid="host-arcade-pause-btn"
                onClick={() => {
                  playGameSound('button-click');
                  void toggleHostArcadePause();
                }}
              >
                {hostArcadeRoom.paused ? tr('▶ Resume Match', '▶ كمّل اللعب') : tr('⏸ Pause Match', '⏸ وقّف مؤقتاً')}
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
              {showRoomChatInGame
                ? tr('Hide Chat', 'إخفاء الشات')
                : `${tr('💬 Player Chat', '💬 شات اللاعبين')} (${hostArcadeRoom.messages?.length || 0})`}
            </button>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => {
                setShowLiveDashInGame((v) => !v);
                setShowRoomChatInGame(false);
              }}
            >
              {showLiveDashInGame ? tr('Hide Team Dash', 'إخفاء لوحة الفرق') : tr('📊 Live Team Dash', '📊 لوحة الفرق')}
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={Boolean(hostArcadeRoom.paused)}
              onClick={() => {
                if (hostArcadeRoom.paused) return;
                playSoundEffect('buzzer-press');
                openTeamBuzzer({
                  contextKey: `arcade_host_${hostArcadeRoom.roomCode}`,
                  title: hostArcadeRoom.gameTitle || tr('Host Arcade Buzzer', 'زرّ الأركيد المباشر'),
                  prompt:
                    waves[waveIdx]?.targetLabel ||
                    tr('Fastest team to buzz wins +100 pts!', 'أسرع فريق بيكبس الزرّ بيربح +100 نقطة!'),
                  teams: buzzerTeamsFromRoom,
                });
              }}
            >
              {tr('🚨 Buzzer (5s)', '🚨 زرّ السرعة (5ث)')}
            </button>
          </div>
        </div>

        {hostArcadeRoom.paused ? (
          <div
            className="card card-soft-amber small"
            data-testid="arcade-paused-banner"
            style={{ padding: 10, fontWeight: 700 }}
          >
            {tr(
              `⏸ Match Paused by Host — Wave timers, animations, and scoring are paused until ${hostArcadeRoom.hostName} resumes.`,
              `⏸ المضيف وقّف الجولة مؤقتاً — المؤقتات والحركة والنقاط متوقفة لحتى ${hostArcadeRoom.hostName} يرجع يكملها.`
            )}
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
                  title={`${t.name}: ${pts} ${tr('pts', 'نقطة')}`}
                />
              );
            })}
          </div>
        ) : null}

        {showRoomChatInGame ? renderHostRoomChatCard() : null}

        {showLiveDashInGame ? (
          <ArcadeTeamProgress
            title={`${hostArcadeRoom.gameTitle} · ${tr('Live Room Standings', 'ترتيب الغرفة المباشر')}`}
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
      <h2 className="display-title">{tr('🏆 Round Complete!', '🏆 خلصت الجولة!')}</h2>
      <div className="display-title mono tabular-nums">
        {score.toLocaleString()} {tr('pts', 'نقطة')}
      </div>
      <p className="small muted" style={{ margin: 0 }}>
        {subtitle}
      </p>
      {hostArcadeRoom ? (
        <div style={{ textAlign: 'start' }}>
          <ArcadeTeamProgress
            title={tr('Host Multiplayer Final Standings', 'النتائج النهائية للغرفة المباشرة')}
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
          {tr('← Back to Arcade', 'رجوع للأركيد ←')}
        </button>
        <button type="button" className="btn btn-primary" onClick={() => activeMode && startMode(activeMode)}>
          {tr('Play Again', 'العب مرة تانية')}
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
            ? tr(`Winner: ${rocketWinner}! Best Streak: ${bestCombo}x`, `الرابح: ${rocketWinner}! أحلى سلسلة: ${bestCombo}x`)
            : tr(
                `${correctCount}/${Math.max(1, totalAnswered)} hits · Best Streak: ${bestCombo}x`,
                `${correctCount}/${Math.max(1, totalAnswered)} صح · أحلى سلسلة: ${bestCombo}x`
              )
        );
      }

      // 0) Roblox Animated Mini-Games (ROBLOX_OBBY, ROBLOX_MM2, ROBLOX_DOORS)
      if (activeMode === 'ROBLOX_OBBY' || activeMode === 'ROBLOX_MM2' || activeMode === 'ROBLOX_DOORS') {
        return (
          <RobloxArcadeStage
            mode={activeMode}
            difficulty={difficulty}
            playerName={profile.displayName || 'Player'}
            paused={isRoomPaused}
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
              <span className="badge-pill card-soft-secondary mono">⏱ {timeLeft}{tr('s', 'ث')}</span>
              <span className="mono" style={{ fontWeight: 800 }}>
                {tr('Score', 'النقاط')}: {score} · 🔥{combo}x
              </span>
              <div className="row">
                <button
                  type="button"
                  className="chip"
                  disabled={isRoomPaused || used5050 || cur.opts.length <= 2 || cur.kind === 'TYPE_ANSWER'}
                  onClick={() => {
                    if (isRoomPaused || used5050 || cur.opts.length <= 2 || cur.kind === 'TYPE_ANSWER') return;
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
                  disabled={isRoomPaused || usedFreeze}
                  onClick={() => {
                    if (isRoomPaused || usedFreeze) return;
                    setFrozenUntilMs(Date.now() + 5000);
                    setUsedFreeze(true);
                    playSoundEffect('answer-reveal');
                    toast(tr('❄️ Clock frozen for 5s!', '❄️ اتجمّد الوقت 5 ثواني!'), 'info');
                  }}
                >
                  {tr('❄️ Freeze', '❄️ تجميد')}
                </button>
              </div>
            </div>
            {cur.kind === 'SLIDE_TIP' ? (
              <div className="quiz-slide-stage" dir={isArabicMode || isArabic ? 'rtl' : 'ltr'} data-testid="arcade-blitz-slide">
                <div className="row-between row-wrap">
                  <span className="badge-pill badge-indigo">{cur.kindBadge || tr('🎞️ Study Slide', '🎞️ بطاقة دراسة')}</span>
                  <span className="badge-pill card-soft-mint">
                    {isArabicMode || isArabic ? 'بدون خصم · +45 نقطة' : 'Zero Penalty · +45 pts'}
                  </span>
                </div>
                {cur.imageUrl ? (
                  <div className="arcade-media-banner">
                    <img
                      src={sanitizeMediaUrl(cur.imageUrl)}
                      alt={cur.imageCaption || cur.slideTitle || 'Study slide'}
                      className="arcade-media-thumb"
                    />
                    <div className="stack-xs" style={{ gap: 2 }}>
                      <strong className="small">{cur.slideTitle || cur.targetLabel}</strong>
                      {cur.slideBody ? <span className="xs muted">{cur.slideBody}</span> : null}
                    </div>
                  </div>
                ) : (
                  <h2 className="card-title" style={{ margin: 0 }}>
                    {cur.slideTitle || cur.targetLabel}
                  </h2>
                )}
                {cur.slideBullets && cur.slideBullets.length > 0 ? (
                  <ul className="quiz-slide-bullets">
                    {cur.slideBullets.map((b, bi) => (
                      <li key={bi}>{b}</li>
                    ))}
                  </ul>
                ) : null}
                <div className="row-between row-wrap">
                  <span className="xs muted">
                    {isArabicMode ? 'تعلّم سريع بدون خسارة نقاط أو سلسلة' : 'Quick study break — streak stays intact!'}
                  </span>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={isRoomPaused}
                    onClick={handleSlideAdvance}
                    data-testid="arcade-slide-continue-btn"
                  >
                    {isArabicMode ? '👍 فهمت · التالي (+45) ←' : '👍 Got It · Continue (+45) →'}
                  </button>
                </div>
              </div>
            ) : (
              <>
                {cur.imageUrl ? (
                  <div className="arcade-media-banner" data-testid="arcade-blitz-image">
                    <img
                      src={sanitizeMediaUrl(cur.imageUrl)}
                      alt={cur.imageCaption || cur.targetLabel}
                      className="arcade-media-thumb"
                    />
                    <div className="stack-xs" style={{ gap: 2 }}>
                      <strong className="small">{cur.kindBadge || '🖼️ Visual Scene'}</strong>
                      {cur.imageCaption ? (
                        <span
                          dir={resolveTextDirection(cur.imageCaption)}
                          className={`xs muted ${hasArabicChars(cur.imageCaption) ? 'arabic-text' : 'ltr-text'}`}
                        >
                          {cur.imageCaption}
                        </span>
                      ) : null}
                    </div>
                  </div>
                ) : null}
                <WordStageCanvas
                  title={cur.targetLabel}
                  subtitle={cur.hintLabel || 'Select the exact matching translation!'}
                  badgeText={cur.kindBadge || (isArabicMode ? 'عربي' : 'BLITZ')}
                />
                {cur.kind === 'TYPE_ANSWER' ? (
                  <form
                    className="row"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (isRoomPaused || !waveTypeInput.trim()) return;
                      handleWaveOption(waveTypeInput);
                    }}
                  >
                    <input
                      type="text"
                      dir="auto"
                      className="field flex-1"
                      disabled={isRoomPaused}
                      value={waveTypeInput}
                      onChange={(e) => setWaveTypeInput(e.target.value)}
                      onKeyDown={(e) => {
                        if ((e.nativeEvent as KeyboardEvent).isComposing && e.key === 'Enter') {
                          e.preventDefault();
                        }
                      }}
                      placeholder={isArabicMode || isArabic ? 'اكتب الكلمة هون...' : 'Type your answer...'}
                      aria-label={tr('Type blitz answer', 'اكتب جواب السرعة')}
                      data-testid="arcade-blitz-type-input"
                    />
                    <button type="submit" className="btn btn-primary" disabled={isRoomPaused || !waveTypeInput.trim()}>
                      {tr('⚡ Check', '⚡ فحص')}
                    </button>
                  </form>
                ) : (
                  <div className="grid-2" dir="ltr" key={`blitz-grid-${waveIdx}`}>
                    {cur.opts.map((opt, idx) => (
                      <button
                        key={`blitz-${waveIdx}-${idx}`}
                        type="button"
                        dir="ltr"
                        disabled={isRoomPaused || hiddenIndices.includes(idx)}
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
                )}
              </>
            )}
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
                <span className="badge-pill card-soft-primary">{tr('🚀 First to 1,000m', '🚀 أول واصل لـ 1,000م')}</span>
              )}
              <span className="badge-pill card-soft-primary mono">
                {tr('Wave', 'موجة')} {waveIdx + 1}/{waves.length}
              </span>
              <span className="mono" style={{ fontWeight: 800 }}>
                {score} {tr('pts', 'نقطة')} · 🔥{combo}x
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

            {cur.kind === 'SLIDE_TIP' ? (
              <div className="quiz-slide-stage" dir={isArabicMode || isArabic ? 'rtl' : 'ltr'} data-testid="arcade-canvas-slide">
                <div className="row-between row-wrap">
                  <span className="badge-pill badge-indigo">{cur.kindBadge || tr('🎞️ Study Slide', '🎞️ بطاقة دراسة')}</span>
                  <span className="badge-pill card-soft-mint">
                    {isArabicMode || isArabic ? 'وقفة آمنة · +45 نقطة' : 'Safe Checkpoint · +45 pts'}
                  </span>
                </div>
                {cur.imageUrl ? (
                  <div className="arcade-media-banner">
                    <img
                      src={sanitizeMediaUrl(cur.imageUrl)}
                      alt={cur.imageCaption || cur.slideTitle || 'Slide visual'}
                      className="arcade-media-thumb"
                    />
                    <div className="stack-xs" style={{ gap: 2 }}>
                      <strong className="small">{cur.slideTitle || cur.targetLabel}</strong>
                      {cur.slideBody ? <span className="xs muted">{cur.slideBody}</span> : null}
                    </div>
                  </div>
                ) : (
                  <h2 className="card-title" style={{ margin: 0 }}>
                    {cur.slideTitle || cur.targetLabel}
                  </h2>
                )}
                {cur.slideBullets && cur.slideBullets.length > 0 ? (
                  <ul className="quiz-slide-bullets">
                    {cur.slideBullets.map((b, bi) => (
                      <li key={bi}>{b}</li>
                    ))}
                  </ul>
                ) : null}
                <div className="row-between row-wrap">
                  <span className="xs muted">
                    {isArabicMode ? 'المؤقت متوقف أثناء القراءة' : 'Wave timer paused while reading this card.'}
                  </span>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={isRoomPaused}
                    onClick={handleSlideAdvance}
                    data-testid="arcade-canvas-slide-btn"
                  >
                    {isArabicMode ? '👍 متابعة الموجة (+45) ←' : '👍 Got It · Next Wave (+45) →'}
                  </button>
                </div>
              </div>
            ) : (
              <>
                {cur.imageUrl ? (
                  <div className="arcade-media-banner" data-testid="arcade-wave-image">
                    <img
                      src={sanitizeMediaUrl(cur.imageUrl)}
                      alt={cur.imageCaption || cur.targetLabel}
                      className="arcade-media-thumb"
                    />
                    <div className="stack-xs" style={{ gap: 2 }}>
                      <strong className="small">{cur.kindBadge || '🖼️ Visual Scene'}</strong>
                      {cur.imageCaption ? (
                        <span
                          dir={resolveTextDirection(cur.imageCaption)}
                          className={`xs muted ${hasArabicChars(cur.imageCaption) ? 'arabic-text' : 'ltr-text'}`}
                        >
                          {cur.imageCaption}
                        </span>
                      ) : null}
                    </div>
                  </div>
                ) : null}

                <div className="card card-soft-primary row-between">
                  <div className="stack-xs" style={{ gap: 4, flex: 1 }}>
                    <div className="row-wrap" style={{ gap: 6, alignItems: 'center' }}>
                      {cur.kindBadge ? (
                        <span className="badge-pill card-soft-amber" style={{ fontSize: '0.72rem' }}>
                          {cur.kindBadge}
                        </span>
                      ) : null}
                      <span className="xs muted">
                        {activeMode === 'BALLOON'
                          ? tr('Tap the matching balloon on the canvas or below:', 'اكبس عالبالون المطابق بالشاشة أو تحت:')
                          : activeMode === 'AR_RUNNER'
                          ? tr('Tap the matching space lane on the canvas or buttons below:', 'اكبس عالمسار الصح بالشاشة أو بالأزرار تحت:')
                          : cur.kind === 'TYPE_ANSWER'
                          ? tr('Type the matching word to boost your rocket:', 'اكتب الكلمة الصح لتدفش الصاروخ:')
                          : tr('Choose the right target to fire!', 'اختار الهدف الصح واضرب!')}
                      </span>
                    </div>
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
                  paused={isRoomPaused}
                  lanes={rocketLanes}
                  runnerLane={runnerLane}
                  runnerOpts={cur.opts}
                  onCanvasOptionHit={handleWaveOption}
                  onRunnerLanePick={(laneIdx) => {
                    if (isRoomPaused) return;
                    setRunnerLane(laneIdx);
                    const opt = cur.opts[laneIdx];
                    if (opt) handleWaveOption(opt);
                  }}
                />

                {cur.kind === 'TYPE_ANSWER' ? (
                  <form
                    className="row"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (isRoomPaused || !waveTypeInput.trim()) return;
                      handleWaveOption(waveTypeInput);
                    }}
                  >
                    <input
                      type="text"
                      dir="auto"
                      className="field flex-1"
                      disabled={isRoomPaused}
                      value={waveTypeInput}
                      onChange={(e) => setWaveTypeInput(e.target.value)}
                      onKeyDown={(e) => {
                        if ((e.nativeEvent as KeyboardEvent).isComposing && e.key === 'Enter') {
                          e.preventDefault();
                        }
                      }}
                      placeholder={isArabicMode || isArabic ? 'اكتب الكلمة...' : 'Type word to launch rocket...'}
                      aria-label={tr('Type rocket answer', 'اكتب جواب الصاروخ')}
                    />
                    <button type="submit" className="btn btn-primary" disabled={isRoomPaused || !waveTypeInput.trim()}>
                      {tr('🚀 Boost', '🚀 انطلق')}
                    </button>
                  </form>
                ) : (
                  <div className="grid-2" dir="ltr" key={`wave-grid-${waveIdx}`}>
                    {cur.opts.map((opt, idx) => (
                      <button
                        key={`wave-${waveIdx}-${idx}`}
                        type="button"
                        dir="ltr"
                        disabled={isRoomPaused}
                        className="btn btn-outline"
                        style={{ minHeight: 54, justifyContent: 'space-between', whiteSpace: 'normal' }}
                        onClick={(e) => {
                          e.currentTarget.blur();
                          if (isRoomPaused) return;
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
                )}
              </>
            )}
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
                {tr('Lives', 'المحاولات')}: {Math.max(0, diffCfg.detectiveLives - detectiveWrong)}/{diffCfg.detectiveLives}
              </span>
              <div className="row">
                {!isArabicMode ? (
                  <button
                    type="button"
                    className="btn-icon"
                    aria-label={tr('Hear target word', 'اسمع الكلمة المطلوبة')}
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
                  {tr('💡 Hint', '💡 تلميح')}
                </button>
              </div>
            </div>

            <div className="card card-soft-primary bilingual-pair">
              <div className="row-between">
                <span className="xs muted">{tr('CLUE', 'التلميح')}</span>
                <span className="badge-pill card-soft-amber" style={{ fontSize: '0.68rem' }}>
                  {detectiveClueMode === 'SYNONYM'
                    ? tr('🧩 Mixed Clue', '🧩 تلميح مدمج')
                    : detectiveClueMode === 'BLANK'
                    ? tr('✏️ Context Blank', '✏️ فراغ بالسياق')
                    : tr('🔤 Meaning', '🔤 المعنى')}
                </span>
              </div>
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
                    disabled={isRoomPaused || picked || allFound || lost}
                    className={`alpha-key ${hit ? 'hit' : miss ? 'miss' : ''}`}
                    onClick={() => {
                      if (isRoomPaused) return;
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
                          toast(tr(`Word was: ${detectiveTarget}`, `الكلمة كانت: ${detectiveTarget}`), 'error');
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
                {tr('Case', 'القضية')} {caseIdx + 1}/{casesPool.length} · {curCase.crimeType || tr('Investigation', 'تحقيق')}
              </span>
              <CefrBadge level={curCase.cefrLevel} />
            </div>

            {/* Structured Case Scenario Briefing */}
            <div className="scenario-briefing-card stack-xs" data-testid="crime-scenario-briefing">
              <div className="row-between row-wrap">
                <strong className="small">{tr('📁 CASE SCENARIO BRIEFING', '📁 ملف سيناريو القضية')}</strong>
                {curCase.caseTime ? (
                  <span className="badge-pill card-soft-amber" dir="ltr">{curCase.caseTime}</span>
                ) : null}
              </div>
              {curCase.caseLocation ? (
                <div className="xs muted">
                  📍 {tr('Crime Scene:', 'مسرح الحادثة:')} <bdi dir="ltr">{curCase.caseLocation}</bdi>
                </div>
              ) : null}
              {curCase.incidentBrief ? (
                <div className="small" dir="ltr" style={{ textAlign: 'start' }}>
                  {curCase.incidentBrief}
                </div>
              ) : null}
              {curCase.missionObjective ? (
                <div className="xs" style={{ fontWeight: 800, color: 'var(--primary)' }}>
                  🎯 {tr('Mission Objective:', 'الهدف المطلوب:')} <bdi dir="ltr">{curCase.missionObjective}</bdi>
                </div>
              ) : null}
              {arcadeMixTypes ? (() => {
                const crimePhoto = STUDIO_MEDIA_PRESETS[caseIdx % STUDIO_MEDIA_PRESETS.length];
                return (
                  <div className="arcade-media-banner" style={{ marginTop: 6 }}>
                    <img src={sanitizeMediaUrl(crimePhoto.url)} alt={crimePhoto.label} className="arcade-media-thumb" />
                    <div className="stack-xs" style={{ gap: 2 }}>
                      <strong className="xs">
                        {tr('🖼️ Visual Exhibit:', '🖼️ دليل بصري:')} <bdi dir="ltr">{crimePhoto.label}</bdi>
                      </strong>
                      <span className="xs muted" dir={isArabic ? 'rtl' : 'ltr'}>
                        {isArabic ? crimePhoto.arHint : crimePhoto.sceneHint}
                      </span>
                    </div>
                  </div>
                );
              })() : null}
            </div>

            <div className="card stack-xs">
              <div className="row-between">
                <h2 className="card-title" dir="ltr" style={{ margin: 0 }}>
                  {curCase.title}
                </h2>
                <button
                  type="button"
                  className="btn-icon"
                  aria-label={tr('Read case summary aloud', 'اقرأ ملخص القضية بصوت')}
                  onClick={() => ttsSpeaker.speak(`${curCase.title}. ${curCase.crimeSceneSummary || ''}`)}
                >
                  🔊
                </button>
              </div>
              <TranslatableText text={curCase.crimeSceneSummary || curCase.summary || ''} />
              <div className="row row-wrap">
                <button type="button" className="chip" onClick={() => setShowCaseTip((v) => !v)}>
                  {showCaseTip ? tr('Hide Clue Tip', 'إخفاء التلميح') : tr('💡 Detective Tip', '💡 تلميح المحقق')}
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
                          {interrogated ? tr('Questioned', 'تم الاستجواب') : tr('🔍 Interrogate', '🔍 استجوب')}
                        </button>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          disabled={isRoomPaused || Boolean(pickedSuspectId)}
                          onClick={() => {
                            if (isRoomPaused) return;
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
                              toast(
                                tr(`Case solved! ${sus.name} was guilty!`, `انحلّت القضية! ${sus.name} طلع المذنب!`),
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
                              toast(tr('Wrong suspect! Check the forensic tip.', 'مشتبه غلط! راجع تلميح التحقيق.'), 'error');
                            }
                          }}
                        >
                          {tr('Accuse', 'اتّهام')}
                        </button>
                      </div>
                    </div>
                    <div className="small muted">
                      {tr('Alibi:', 'الحجة:')} <bdi dir="ltr">{sus.alibi}</bdi>
                    </div>
                    {interrogated ? (
                      <div className="small" style={{ color: 'var(--secondary)', fontWeight: 700 }}>
                        {tr('Detail:', 'تفصيل مهم:')} <bdi dir="ltr">{sus.suspiciousDetail}</bdi>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>

            {arcadeMixTypes ? (
              <div className="card card-soft-amber stack-xs">
                <div className="row-between row-wrap">
                  <strong className="xs" style={{ textTransform: 'uppercase' }}>
                    {caseIdx % 2 === 0
                      ? tr('✓✕ Mixed Forensic Alibi Check (+80 Bonus)', '✓✕ فحص الحجة الإضافي (+80 بونص)')
                      : tr('⌨️ Mixed Forensic Keyword (+80 Bonus)', '⌨️ كلمة السر الجنائية (+80 بونص)')}
                  </strong>
                  <span className="badge-pill card-soft-primary">{tr('Bonus Round', 'جولة بونص')}</span>
                </div>
                {caseIdx % 2 === 0 ? (() => {
                  const isTrueClaim = caseIdx % 4 === 0;
                  const altLocation = casesPool[(caseIdx + 1) % casesPool.length]?.caseLocation || 'Cairo Terminal 3';
                  const claimedLocation = isTrueClaim ? curCase.caseLocation || 'the crime scene' : altLocation;
                  const expectedChoice = isTrueClaim ? 'True' : 'False';
                  return (
                    <>
                      <div className="small">
                        {tr('True or False: This incident took place at', 'صح أو غلط: الحادثة صارت بمكان')}{' '}
                        <strong dir="ltr">{claimedLocation}</strong>.
                      </div>
                      <div className="row">
                        {['True', 'False'].map((choice) => (
                          <button
                            key={choice}
                            type="button"
                            disabled={crimeBonusAnswered}
                            className={`btn btn-sm ${
                              crimeBonusChoice === choice
                                ? choice === expectedChoice
                                  ? 'btn-primary'
                                  : 'btn-danger-soft'
                                : 'btn-outline'
                            }`}
                            onClick={() => {
                              setCrimeBonusChoice(choice);
                              setCrimeBonusAnswered(true);
                              if (choice === expectedChoice) {
                                sfx.playSuccess();
                                setScore((s) => s + 80);
                                recordArcadeOutcome(true, 80, combo + 1, 'Alibi verification bonus');
                                toast(tr('Alibi check verified! +80 pts', 'فحص الحجة صح! +80 نقطة'), 'info');
                              } else {
                                sfx.playError();
                                toast(tr('Check the Case Scenario Briefing header!', 'شيك على بطاقة سيناريو القضية فوق!'), 'error');
                              }
                            }}
                          >
                            {choice === 'True' ? tr('True', 'صح') : tr('False', 'غلط')}
                          </button>
                        ))}
                      </div>
                    </>
                  );
                })() : (
                  <form
                    className="row"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (crimeBonusAnswered || !crimeBonusChoice.trim()) return;
                      const guiltySus = curCase.suspects.find((s) => s.isGuilty);
                      const firstName = (guiltySus?.name || '').split(' ')[0] || '';
                      const isOk =
                        normalizeAnswerText(crimeBonusChoice) === normalizeAnswerText(guiltySus?.name) ||
                        (firstName && normalizeAnswerText(crimeBonusChoice) === normalizeAnswerText(firstName));
                      setCrimeBonusAnswered(true);
                      if (isOk) {
                        sfx.playSuccess();
                        setScore((s) => s + 80);
                        recordArcadeOutcome(true, 80, combo + 1, 'Forensic name match bonus');
                        toast(tr('Forensic name matched! +80 pts', 'تطابقت الهوية! +80 نقطة'), 'info');
                      } else {
                        sfx.playError();
                        toast(tr(`Suspect hint: ${firstName}`, `تلميح الاسم: ${firstName}`), 'info');
                      }
                    }}
                  >
                    <input
                      type="text"
                      dir="auto"
                      className="field flex-1"
                      disabled={crimeBonusAnswered}
                      value={crimeBonusChoice}
                      onChange={(e) => setCrimeBonusChoice(e.target.value)}
                      placeholder={tr("Type the guilty suspect's first name once spotted...", 'اكتب الاسم الأوّل للمذنب بس تكشفه...')}
                      aria-label={tr('Crime bonus suspect name', 'اسم المشتبه الإضافي')}
                    />
                    <button type="submit" className="btn btn-primary btn-sm" disabled={crimeBonusAnswered || !crimeBonusChoice.trim()}>
                      {tr('Verify +80', 'تحقّق +80')}
                    </button>
                  </form>
                )}
              </div>
            ) : null}

            {pickedSuspectId ? (
              <div className="row-between">
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() =>
                    void completeArcadeRun(
                      tr('Crime Mystery', 'ألغاز الجرائم'),
                      score,
                      Math.round((correctCount / Math.max(1, totalAnswered)) * 100),
                      totalAnswered,
                      correctCount
                    )
                  }
                >
                  {tr('Finish Investigation', 'إنهاء التحقيق')}
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    if (caseIdx + 1 >= casesPool.length) {
                      void completeArcadeRun(
                        tr('Crime Mystery', 'ألغاز الجرائم'),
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
                      setCrimeBonusAnswered(false);
                      setCrimeBonusChoice('');
                    }
                  }}
                >
                  {tr('Next Case →', 'القضية التالية ←')}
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
                <strong className="small">{tr('🔬 EVIDENCE FILE SCENARIO', '🔬 ملف سيناريو الدليل')}</strong>
                {selected.caseTime ? (
                  <span className="badge-pill card-soft-amber" dir="ltr">{selected.caseTime}</span>
                ) : null}
              </div>
              {selected.caseLocation ? (
                <div className="xs muted">
                  📍 {tr('Recovered At:', 'مكان العثور:')} <bdi dir="ltr">{selected.caseLocation}</bdi>
                </div>
              ) : null}
              {selected.incidentBrief ? (
                <div className="small" dir="ltr" style={{ textAlign: 'start' }}>
                  {selected.incidentBrief}
                </div>
              ) : null}
              {selected.missionObjective ? (
                <div className="xs" style={{ fontWeight: 800, color: 'var(--primary)' }}>
                  🎯 {tr('Objective:', 'المطلوب:')} <bdi dir="ltr">{selected.missionObjective}</bdi>
                </div>
              ) : null}
              {arcadeMixTypes ? (() => {
                const evPhoto = STUDIO_MEDIA_PRESETS[Math.max(0, linkedIdx) % STUDIO_MEDIA_PRESETS.length];
                return (
                  <div className="arcade-media-banner" style={{ marginTop: 6 }}>
                    <img src={sanitizeMediaUrl(evPhoto.url)} alt={evPhoto.label} className="arcade-media-thumb" />
                    <div className="stack-xs" style={{ gap: 2 }}>
                      <strong className="xs">
                        {tr('🖼️ Evidence Photo:', '🖼️ صورة الدليل:')} <bdi dir="ltr">{evPhoto.label}</bdi>
                      </strong>
                      <span className="xs muted" dir={isArabic ? 'rtl' : 'ltr'}>
                        {isArabic ? evPhoto.arHint : evPhoto.sceneHint}
                      </span>
                    </div>
                  </div>
                );
              })() : null}
            </div>

            <div className="card stack-sm">
              <div className="row-between row-wrap">
                <div>
                  <span className="xs muted" dir="ltr">{selected.category}</span>
                  <h2 className="card-title" dir="ltr" style={{ margin: 0 }}>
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
                    {isPinned ? tr('📌 Pinned', '📌 مثبّت') : tr('📍 Pin Card', '📍 ثبّت البطاقة')}
                  </button>
                </div>
              </div>
              <p className="small" dir="ltr" style={{ textAlign: 'start' }}>{selected.description}</p>
              <div className="card card-soft-primary bilingual-pair">
                <span className="xs muted">{tr('FORENSIC ENGLISH CLUE', 'الدليل الجنائي بالإنجليزي')}</span>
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
                    setEvidenceTypeInput('');
                    playSoundEffect('answer-reveal');
                  }}
                >
                  {tr('🔬 Run Forensic Lab Scan', '🔬 اعمل مسح للمختبر الجنائي')}
                </button>
              ) : arcadeMixTypes && linkedIdx % 3 === 1 ? (() => {
                const isTrueClaim = linkedIdx % 2 === 0;
                const innocentName = linkedCase.suspects.find((s) => !s.isGuilty)?.name || culprit;
                const claimedSuspect = isTrueClaim ? culprit : innocentName;
                const expectedChoice = isTrueClaim ? 'True' : 'False';
                return (
                  <div className="stack-xs">
                    <div className="xs muted" style={{ fontWeight: 800 }}>
                      {tr('✓✕ FORENSIC VERIFICATION — LINKED CASE:', '✓✕ التحقّق المخبري — القضية المرتبطة:')}{' '}
                      <bdi dir="ltr">{linkedCase.title}</bdi>
                    </div>
                    <div className="small">
                      {tr('True or False: Forensic analysis links', 'صح أو غلط: التحليل المخبري بيربط')}{' '}
                      <strong dir="ltr">{selected.title}</strong> {tr('to', 'بـ')}{' '}
                      <strong dir="ltr">{claimedSuspect}</strong>.
                    </div>
                    <div className="row">
                      {['True', 'False'].map((choice) => (
                        <button
                          key={choice}
                          type="button"
                          disabled={Boolean(pickedEvidenceCulprit) || isSolved}
                          className={`btn btn-outline ${
                            pickedEvidenceCulprit === choice
                              ? choice === expectedChoice
                                ? 'card-soft-mint'
                                : 'card-soft-secondary'
                              : ''
                          }`}
                          onClick={() => {
                            setPickedEvidenceCulprit(choice);
                            setTotalAnswered((n) => n + 1);
                            if (choice === expectedChoice) {
                              sfx.playSuccess();
                              const nextC = combo + 1;
                              setCombo(nextC);
                              setBestCombo((b) => Math.max(b, nextC));
                              setEvidenceSolvedIds((p) => [...new Set([...p, selected.id])]);
                              setCorrectCount((c) => c + 1);
                              setScore((sc) => sc + 160);
                              recordArcadeOutcome(true, 160, nextC, `Verified ${selected.title}`);
                              toast(tr(`Forensic match verified (${culprit})!`, `تطابق الدليل صح (${culprit})!`), 'info');
                            } else {
                              sfx.playError();
                              setCombo(0);
                              recordArcadeOutcome(false, 0, 0, `Misverified ${selected.title}`);
                              toast(tr(`Clue actually confirms ${culprit}!`, `الدليل فعلياً بيأكد تورّط ${culprit}!`), 'error');
                            }
                          }}
                        >
                          {choice === 'True' ? tr('True', 'صح') : tr('False', 'غلط')}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })() : arcadeMixTypes && linkedIdx % 3 === 2 ? (
                <form
                  className="stack-xs"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!evidenceTypeInput.trim() || pickedEvidenceCulprit || isSolved) return;
                    const firstName = culprit.split(' ')[0] || culprit;
                    const ok =
                      normalizeAnswerText(evidenceTypeInput) === normalizeAnswerText(culprit) ||
                      normalizeAnswerText(evidenceTypeInput) === normalizeAnswerText(firstName);
                    setPickedEvidenceCulprit(evidenceTypeInput);
                    setTotalAnswered((n) => n + 1);
                    if (ok) {
                      sfx.playSuccess();
                      const nextC = combo + 1;
                      setCombo(nextC);
                      setBestCombo((b) => Math.max(b, nextC));
                      setEvidenceSolvedIds((p) => [...new Set([...p, selected.id])]);
                      setCorrectCount((c) => c + 1);
                      setScore((sc) => sc + 180);
                      recordArcadeOutcome(true, 180, nextC, `Typed culprit for ${selected.title}`);
                      toast(tr(`Matched evidence to ${culprit}! +180 pts`, `طابقت الدليل مع ${culprit}! +180 نقطة`), 'info');
                    } else {
                      sfx.playError();
                      setCombo(0);
                      recordArcadeOutcome(false, 0, 0, `Misidentified ${selected.title}`);
                      toast(tr(`Culprit was ${culprit}.`, `الجاني كان ${culprit}.`), 'error');
                    }
                  }}
                >
                  <div className="xs muted" style={{ fontWeight: 800 }}>
                    {tr('⌨️ TYPE CULPRIT NAME', '⌨️ اكتب اسم الجاني')} (<bdi dir="ltr">{linkedCase.suspects.map((s) => s.name.split(' ')[0]).join(' / ')}</bdi>)
                  </div>
                  <div className="row">
                    <input
                      type="text"
                      dir="auto"
                      className="field flex-1"
                      disabled={Boolean(pickedEvidenceCulprit) || isSolved}
                      value={evidenceTypeInput}
                      onChange={(e) => setEvidenceTypeInput(e.target.value)}
                      placeholder={tr("Type culprit's first or full name...", 'اكتب الاسم الأوّل أو الكامل للجاني...')}
                      aria-label={tr('Type culprit name', 'اكتب اسم الجاني')}
                    />
                    <button type="submit" className="btn btn-primary btn-sm" disabled={Boolean(pickedEvidenceCulprit) || isSolved || !evidenceTypeInput.trim()}>
                      {tr('Submit', 'تأكيد')}
                    </button>
                  </div>
                </form>
              ) : (
                <div className="stack-xs">
                  <div className="xs muted" style={{ fontWeight: 800 }}>
                    {tr('LINKED CASE:', 'القضية المرتبطة:')} <bdi dir="ltr">{linkedCase.title}</bdi> —{' '}
                    {tr('WHO IS THE CULPRIT?', 'مين الجاني؟')}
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
                            toast(tr(`Matched evidence to ${culprit}!`, `طابقت الدليل مع ${culprit}!`), 'info');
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
                            toast(tr(`Check the clue again — culprit was ${culprit}.`, `راجع الدليل — الجاني كان ${culprit}.`), 'error');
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
                {tr(
                  `Solved ${evidenceSolvedIds.length}/${CURATED_EVIDENCE_CARDS.length} evidence items`,
                  `انحلّ ${evidenceSolvedIds.length}/${CURATED_EVIDENCE_CARDS.length} من الأدلة`
                )}
              </span>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() =>
                  void completeArcadeRun(
                    tr('Evidence Board', 'لوحة الأدلة الجنائية'),
                    score || evidenceSolvedIds.length * 160,
                    Math.round((correctCount / Math.max(1, totalAnswered)) * 100),
                    Math.max(1, totalAnswered),
                    evidenceSolvedIds.length
                  )
                }
              >
                {tr('Save Lab Report', 'احفظ تقرير المختبر')}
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
            toast(
              tr(`Enter ${targetChars.length} letters first.`, `اكتب ${targetChars.length} أحرف بالأوّل.`),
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
            const finalS = Math.max(120, 420 - (nextGuesses.length - 1) * 60);
            setScore(finalS);
            setCorrectCount(1);
            recordArcadeOutcome(true, finalS, 1, `Cracked Vault: ${vaultWord}`);
            void completeArcadeRun(
              isArabicMode ? 'خزنة الحروف العربية' : tr('Vault Codebreaker', 'فكّ شيفرة الخزنة'),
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
            toast(tr(`Vault code was: ${vaultWord}`, `رمز الخزنة كان: ${vaultWord}`), 'error');
            void completeArcadeRun(
              isArabicMode ? 'خزنة الحروف العربية' : tr('Vault Codebreaker', 'فكّ شيفرة الخزنة'),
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
                {tr('Attempts', 'المحاولات')}: {vaultGuesses.length}/{rowsCount}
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
                {tr('💡 Reveal Next Letter', '💡 اكشف الحرف الجاي')}
              </button>
            </div>
            <div className="card card-soft-amber bilingual-pair">
              <div className="row-between">
                <span className="xs muted">{tr('CIPHER CLUE', 'تلميح الشيفرة')}</span>
                <span className="badge-pill card-soft-primary" style={{ fontSize: '0.68rem' }}>
                  {vaultClueMode === 'PATTERN'
                    ? tr('🧩 Pattern Clue', '🧩 نمط الكلمة')
                    : vaultClueMode === 'BILINGUAL'
                    ? tr('🌐 Bilingual Hint', '🌐 تلميح مزدوج')
                    : tr('🔤 Meaning', '🔤 المعنى')}
                </span>
              </div>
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
                    disabled={isRoomPaused}
                    className={`alpha-key ${cls}`}
                    onClick={() => {
                      if (isRoomPaused) return;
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
                disabled={isRoomPaused}
                onClick={() => {
                  const arr = Array.from(vaultInput);
                  arr.pop();
                  setVaultInput(arr.join(''));
                }}
              >
                {tr('⌫ Delete', '⌫ مسح')}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={isRoomPaused}
                onClick={() => {
                  if (!isRoomPaused) submitVault();
                }}
              >
                {tr('Unlock Vault →', 'افتح الخزنة ←')}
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
              <span className="badge-pill card-soft-secondary mono">⏱ {timeLeft}{tr('s', 'ث')}</span>
              <span className="mono" style={{ fontWeight: 800 }}>
                {tr('Score', 'النقاط')}: {score} · 🔥{combo}x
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

            {round.imageUrl ? (
              <div className="arcade-media-banner" dir={isArabicMode ? 'rtl' : 'ltr'} data-testid="duel-image-banner">
                <img
                  src={sanitizeMediaUrl(round.imageUrl)}
                  alt={round.imageCaption || round.scenarioTitle || 'Duel clue'}
                  className="arcade-media-thumb"
                />
                <div className="stack-xs" style={{ gap: 2 }}>
                  <strong className="small">{round.kindBadge || '🖼️ Visual Exhibit'}</strong>
                  {round.imageCaption ? (
                    <span
                      dir={resolveTextDirection(round.imageCaption)}
                      className={`xs muted ${hasArabicChars(round.imageCaption) ? 'arabic-text' : 'ltr-text'}`}
                    >
                      {round.imageCaption}
                    </span>
                  ) : null}
                </div>
              </div>
            ) : null}

            <div className="card card-soft-primary stack-xs" dir={isArabicMode ? 'rtl' : 'ltr'}>
              <span className="xs muted">
                {round.kindBadge || (isArabicMode ? 'اختر الإجابة الدقيقة' : tr('SPOT THE ODD CLUE', 'اكتشف الدليل الشاذ'))}
              </span>
              <h2
                dir={resolveTextDirection(round.prompt)}
                className={`card-title ${hasArabicChars(round.prompt) ? 'arabic-text' : 'ltr-text'}`}
                style={{ margin: 0 }}
              >
                {round.prompt}
              </h2>
            </div>
            {round.kind === 'TYPE_ANSWER' ? (
              <form
                className="row"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (isRoomPaused || !duelTypeInput.trim()) return;
                  setTotalAnswered((n) => n + 1);
                  const expected = round.answerText || round.opts[0] || '';
                  const isOk =
                    Boolean(normalizeAnswerText(duelTypeInput)) &&
                    normalizeAnswerText(duelTypeInput) === normalizeAnswerText(expected);
                  if (isOk) {
                    sfx.playSuccess();
                    const nextC = combo + 1;
                    setCombo(nextC);
                    setBestCombo((b) => Math.max(b, nextC));
                    setCorrectCount((c) => c + 1);
                    const pts = 110 + Math.min(nextC, 4) * 20;
                    setScore((s) => s + pts);
                    recordArcadeOutcome(true, pts, nextC, round.scenarioTitle || 'Duel typed hit');
                  } else {
                    sfx.playError();
                    setCombo(0);
                    recordArcadeOutcome(false, 0, 0, round.scenarioTitle || 'Duel miss');
                    recordMistake({
                      source: 'ARCADE',
                      prompt: round.prompt,
                      correctAnswer: expected,
                      userAnswer: duelTypeInput,
                      explanation: round.explanation,
                      cefrLevel: String(profile.learningLevel),
                    });
                    toast(round.explanation, 'error');
                  }
                  setDuelTypeInput('');
                  setDuelIdx((i) => i + 1);
                }}
              >
                <input
                  type="text"
                  dir="auto"
                  className="field flex-1"
                  disabled={isRoomPaused}
                  value={duelTypeInput}
                  onChange={(e) => setDuelTypeInput(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.nativeEvent as KeyboardEvent).isComposing && e.key === 'Enter') {
                      e.preventDefault();
                    }
                  }}
                  placeholder={isArabicMode || isArabic ? 'اكتب الجواب...' : 'Type your answer...'}
                  aria-label={tr('Type duel answer', 'اكتب جواب المبارزة')}
                />
                <button type="submit" className="btn btn-primary" disabled={isRoomPaused || !duelTypeInput.trim()}>
                  {tr('⚔️ Strike', '⚔️ ضربة')}
                </button>
              </form>
            ) : (
              <div className="grid-2" dir={isArabicMode ? 'rtl' : 'ltr'} key={`duel-grid-${duelIdx}`}>
                {round.opts.map((opt, idx) => (
                  <button
                    key={`duel-${duelIdx}-${idx}`}
                    type="button"
                    disabled={isRoomPaused}
                    dir={resolveTextDirection(opt)}
                    className={`btn btn-outline ${hasArabicChars(opt) ? 'arabic-text' : 'ltr-text'}`}
                    style={{ minHeight: 58, whiteSpace: 'normal' }}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      if (isRoomPaused) return;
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
            )}
          </div>
        );
      }

      // 8) 3D Memory Flip
      if (activeMode === 'MEMORY') {
        return (
          <div className="stack-md">
            <div className="row-between">
              <span className="badge-pill card-soft-primary">
                {tr('Pairs', 'الأزواج')}: {memMatched.length}/6
              </span>
              <span className="mono small" style={{ fontWeight: 800 }}>
                {tr('Moves', 'الحركات')}: {memMoves} · {tr('Score', 'النقاط')}: {score}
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
                    disabled={isRoomPaused}
                    className="memory-tile-scene"
                    style={{ border: 'none', background: 'transparent', padding: 0, cursor: 'pointer' }}
                    onClick={() => {
                      if (isRoomPaused || memLocked || isOpen || memFlipped.includes(idx)) return;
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
                              void completeArcadeRun(tr('3D Memory Flip', 'تحدّي الذاكرة ثلاثي الأبعاد'), nextS, 100, 6, 6);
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
                        style={{ flexDirection: 'column', gap: 4, padding: 6 }}
                      >
                        {tile.tag ? (
                          <span className="xs muted" style={{ fontSize: '0.66rem', fontWeight: 700 }}>
                            {tile.tag}
                          </span>
                        ) : null}
                        <span style={{ fontSize: tile.text.length > 26 ? '0.78rem' : undefined }}>{tile.text}</span>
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
        const wheelTwists = isArabic
          ? [
              'تحدّي إضافي: جاوب بجملة إنجليزية كاملة بأقل من 10 ثواني!',
              'تحدّي إضافي: تحدّى رفيقك اللي جنبك يكسر سلسلتك!',
              'تحدّي إضافي: ضيف ترجمة عربية بعد ما تخلّص التحدي!',
              'تحدّي إضافي: احكي بصوت درامي متل المحقّقين لتاخد تشجيع النادي!',
            ]
          : [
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
              disabled={isRoomPaused || wheelSpinning}
              onClick={() => {
                if (isRoomPaused) return;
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
                    title: `${tr('Spin Wheel', 'عجلة الحظ')} · ${chosen.title}`,
                    cefrLevel: profile.learningLevel,
                    score: chosen.bonusXp * 5,
                    xpDelta: chosen.bonusXp,
                    arcadePlayed: true,
                  });
                }, 850);
              }}
            >
              {wheelSpinning ? tr('Spinning...', 'عم تلفّ...') : tr('🎡 Spin the Wheel!', '🎡 لفّ العجلة!')}
            </button>
            {wheelSlice ? (
              <div className="card card-soft-mint stack-xs" style={{ width: '100%' }}>
                <div className="row-between">
                  <strong className="card-title" dir="ltr">{wheelSlice.title}</strong>
                  <span className="badge-pill card-soft-amber">+{wheelSlice.bonusXp} XP</span>
                </div>
                <p className="small" dir="ltr" style={{ margin: 0, textAlign: 'start' }}>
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
                {tr('Score', 'النقاط')}: {score} · {tr('Goal', 'الهدف')}: 💎(5,5)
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
                <div className="row row-wrap" style={{ justifyContent: 'center' }}>
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => tryMove(-1, 0)}>
                    ⬆️ شمال
                  </button>
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => tryMove(1, 0)}>
                    ⬇️ جنوب
                  </button>
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => tryMove(0, 1)}>
                    ➡️ يمين
                  </button>
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => tryMove(0, -1)}>
                    ⬅️ يسار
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
                {curQ.imageUrl ? (
                  <div className="arcade-media-banner" data-testid="maze-image-banner">
                    <img
                      src={sanitizeMediaUrl(curQ.imageUrl)}
                      alt={curQ.imageCaption || curQ.targetLabel}
                      className="arcade-media-thumb"
                    />
                    <div className="stack-xs" style={{ gap: 2 }}>
                      <strong className="small">{curQ.kindBadge || '🖼️ دليل بصري'}</strong>
                      {curQ.imageCaption ? <span className="xs muted">{curQ.imageCaption}</span> : null}
                    </div>
                  </div>
                ) : null}
                <div className="card card-soft-primary stack-xs arabic-text">
                  {curQ.kindBadge ? (
                    <span className="badge-pill card-soft-amber" style={{ alignSelf: 'flex-start', fontSize: '0.72rem' }}>
                      {curQ.kindBadge}
                    </span>
                  ) : null}
                  <strong>{curQ.targetLabel}</strong>
                </div>
                {curQ.kind === 'TYPE_ANSWER' ? (
                  <form
                    className="row"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (isRoomPaused || !waveTypeInput.trim()) return;
                      setTotalAnswered((n) => n + 1);
                      const isOk =
                        Boolean(normalizeAnswerText(waveTypeInput)) &&
                        normalizeAnswerText(waveTypeInput) === normalizeAnswerText(curQ.answer);
                      if (isOk) {
                        sfx.playSuccess();
                        const nextC = combo + 1;
                        setCombo(nextC);
                        setBestCombo((b) => Math.max(b, nextC));
                        setScore((s) => s + 115);
                        setCorrectCount((c) => c + 1);
                        recordArcadeOutcome(true, 115, nextC, curQ.scenarioTitle || 'Maze cipher unlocked');
                        setMazeAwaitingMove(true);
                      } else {
                        sfx.playError();
                        setCombo(0);
                        recordArcadeOutcome(false, 0, 0, curQ.scenarioTitle || 'Maze cipher missed');
                        toast(`الإجابة الصحيحة: ${curQ.answer}`, 'error');
                        setHearts((h) => Math.max(0, h - 1));
                        setWaveIdx((w) => w + 1);
                      }
                      setWaveTypeInput('');
                    }}
                  >
                    <input
                      type="text"
                      dir="rtl"
                      className="field flex-1 arabic-text"
                      disabled={isRoomPaused}
                      value={waveTypeInput}
                      onChange={(e) => setWaveTypeInput(e.target.value)}
                      onKeyDown={(e) => {
                        if ((e.nativeEvent as KeyboardEvent).isComposing && e.key === 'Enter') {
                          e.preventDefault();
                        }
                      }}
                      placeholder="اكتب الكلمة هنا..."
                      aria-label="Type maze Arabic answer"
                    />
                    <button type="submit" className="btn btn-primary" disabled={isRoomPaused || !waveTypeInput.trim()}>
                      فتح البوابة ←
                    </button>
                  </form>
                ) : (
                  <div className="grid-2" key={`maze-grid-${waveIdx}`}>
                    {curQ.opts.map((opt, idx) => (
                      <button
                        key={`maze-${waveIdx}-${idx}`}
                        type="button"
                        disabled={isRoomPaused}
                        className="btn btn-outline arabic-text"
                        onClick={(e) => {
                          e.currentTarget.blur();
                          if (isRoomPaused) return;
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
                )}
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
          <div className="row row-wrap">
            {activeMode !== 'ROBLOX_OBBY' && activeMode !== 'ROBLOX_MM2' && activeMode !== 'ROBLOX_DOORS' && activeMode !== 'WHEEL' ? (
              <button
                type="button"
                className={`chip ${arcadeMixTypes ? 'selected' : ''}`}
                onClick={() => {
                  const nextMix = !arcadeMixTypes;
                  setArcadeMixTypes(nextMix);
                  startMode(activeMode, nextMix);
                }}
                data-testid="arcade-stage-mix-toggle"
              >
                {arcadeMixTypes ? tr('🎭 Mixed Types ON', '🎭 أنماط متنوعة') : tr('🎯 Classic Mode', '🎯 الوضع الكلاسيكي')}
              </button>
            ) : null}
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => startMode(activeMode)}
              data-testid="arcade-reroll-btn"
            >
              {tr('🎲 New Round', '🎲 جولة جديدة')}
            </button>
            <button
              type="button"
              className="btn btn-soft btn-sm"
              onClick={() => {
                playSoundEffect('buzzer-press');
                openTeamBuzzer({
                  contextKey: `arcade_${activeMode}`,
                  title: activeDef?.title || tr('Arcade Buzzer', 'زرّ الأركيد'),
                  prompt: tr('Buzz in first to win +100 team points!', 'اكبس أول واحد لتربح +100 نقطة لفريقك!'),
                  teams: buzzerTeamsFromRoom,
                });
              }}
            >
              {tr('🚨 Buzzer', '🚨 زرّ السرعة')}
            </button>
            <button
              type="button"
              className="btn-icon"
              aria-label={tr('Open Club Lounge', 'افتح صالة النادي')}
              onClick={() => setChatOpen(true)}
            >
              💬
            </button>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => setActiveMode(null)}
            >
              {tr('← Arcade', 'الأركيد ←')}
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
          <h1 className="display-title" style={{ margin: 0 }}>
            {tr('🎮 Interactive Arcade', '🎮 الأركيد التفاعلي')}
          </h1>
          <span className="small muted">
            {tr(
              `${cards.length} games (English, Roblox Worlds & Arabic) · Solo or Host Multiplayer PIN Rooms`,
              `${cards.length} لعبة (إنجليزي، عوالم روبلوكس وعربي) · لحالك أو بغرف PIN جماعية`
            )}
          </span>
        </div>
        <div className="row">
          <button
            type="button"
            className="btn btn-soft btn-sm"
            onClick={() => {
              playSoundEffect('buzzer-press');
              openTeamBuzzer({
                contextKey: 'arcade_hub',
                title: tr('Arcade Team Buzzer', 'زرّ فرق الأركيد'),
                prompt: tr('Fastest team to buzz wins the turn!', 'أسرع فريق بيكبس بياخد الدور!'),
                teams: buzzerTeamsFromRoom,
              });
            }}
          >
            {tr('🚨 Team Buzzer', '🚨 زرّ الفرق')}
          </button>
          <button
            type="button"
            className="btn-icon"
            aria-label={tr('Open Club Lounge', 'افتح صالة النادي')}
            onClick={() => setChatOpen(true)}
          >
            💬
          </button>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => navigate('home')}>
            {tr('← Home', 'الرئيسية ←')}
          </button>
        </div>
      </div>

      {/* Host Multiplayer Lobby (Shown whenever a Host or Joined Player has an active Multiplayer Room) */}
      {hostArcadeRoom ? (
        <section className="card stack-md" style={{ border: '2px solid var(--primary)' }} data-testid="host-arcade-lobby">
          <div className="host-pin-hero">
            <div className="stack-xs host-pin-meta" style={{ gap: 4 }}>
              <div className="row-wrap">
                <span className="badge-pill" style={{ background: 'rgba(255,255,255,0.22)', color: '#FFFFFF', fontWeight: 800 }}>
                  {isHostOfRoom
                    ? tr('👑 Host Multiplayer Lobby', '👑 صالة استضافة اللعب الجماعي')
                    : tr(`📡 Joined ${hostArcadeRoom.hostName}'s Lobby`, `📡 منضمّ لصالة ${hostArcadeRoom.hostName}`)}
                </span>
                <span className="badge-pill" style={{ background: 'rgba(255,255,255,0.2)', color: '#FFFFFF' }}>
                  {hostArcadeMode === 'CLOUD'
                    ? tr('☁️ Cloud Cross-Device', '☁️ سحابي بين الأجهزة')
                    : tr('📡 Local Cross-Tab', '📡 محلي بين التبويبات')}
                </span>
                <span className="badge-pill" style={{ background: 'rgba(16, 185, 129, 0.28)', color: '#FFFFFF', fontWeight: 700 }}>
                  {Object.keys(hostArcadeRoom.players).length} {tr('player(s) joined', 'لاعبين منضمّين')}
                </span>
              </div>
              <span className="small" style={{ color: 'rgba(255,255,255,0.92)' }}>
                {tr('Active Game:', 'اللعبة الحالية:')} <strong>{hostArcadeRoom.gameTitle}</strong> ·{' '}
                {tr('Target:', 'الهدف:')} {hostArcadeRoom.targetTasks} {tr('tasks/team', 'مهمّة/فريق')}
              </span>
            </div>

            <div className="host-pin-controls">
              <div className="host-pin-code" dir="ltr">
                <span className="host-pin-label">PIN</span>
                <span>{hostArcadeRoom.roomCode}</span>
              </div>
              <div className="host-pin-actions">
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ background: 'rgba(255,255,255,0.22)', color: '#FFFFFF', border: '1px solid rgba(255,255,255,0.35)' }}
                  onClick={() => {
                    navigator.clipboard?.writeText(hostArcadeRoom.roomCode).catch(() => undefined);
                    setPinCopied(true);
                    playGameSound('button-click');
                    window.setTimeout(() => setPinCopied(false), 1800);
                  }}
                >
                  {pinCopied ? tr('✓ Copied PIN', '✓ اننسخ الكود') : tr('📋 Copy PIN', '📋 انسخ الـ PIN')}
                </button>
                {isHostOfRoom ? (
                  <>
                    {hostArcadeRoom.status === 'PLAYING' ? (
                      <button
                        type="button"
                        className={`btn btn-sm ${hostArcadeRoom.paused ? 'btn-mint' : ''}`}
                        data-testid="host-lobby-pause-btn"
                        style={
                          hostArcadeRoom.paused
                            ? undefined
                            : {
                                background: 'rgba(255,255,255,0.22)',
                                color: '#FFFFFF',
                                border: '1px solid rgba(255,255,255,0.35)',
                              }
                        }
                        onClick={() => {
                          playGameSound('button-click');
                          void toggleHostArcadePause();
                        }}
                      >
                        {hostArcadeRoom.paused ? tr('▶ Resume Match', '▶ كمّل اللعب') : tr('⏸ Pause Match', '⏸ وقّف مؤقتاً')}
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="btn btn-mint btn-sm"
                      onClick={() => {
                        playGameSound('quiz-transition');
                        startHostArcadeRoom({
                          gameMode: hostArcadeRoom.gameMode,
                          gameTitle: hostArcadeRoom.gameTitle,
                        });
                        startMode(hostArcadeRoom.gameMode as ArcadeModeId);
                      }}
                    >
                      ▶{' '}
                      {hostArcadeRoom.status === 'PLAYING'
                        ? tr('Re-enter Match', 'فوت عالمباراة')
                        : tr('Start Match for Room', 'بلّش المباراة للغرفة')}
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger-soft btn-sm"
                      onClick={() => leaveHostArcadeRoom()}
                    >
                      {tr('Close Room', 'سكّر الغرفة')}
                    </button>
                  </>
                ) : (
                  <>
                    {hostArcadeRoom.status === 'PLAYING' ? (
                      <button
                        type="button"
                        className="btn btn-mint btn-sm"
                        onClick={() => startMode(hostArcadeRoom.gameMode as ArcadeModeId)}
                      >
                        {tr('▶ Enter Live Game', '▶ فوت عاللعبة المباشرة')}
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="btn btn-danger-soft btn-sm"
                      onClick={() => leaveHostArcadeRoom()}
                    >
                      {tr('Leave Room', 'اطلع من الغرفة')}
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>

          {isHostOfRoom ? (
            <div className="select-row">
              <label className="xs muted" htmlFor="host-lobby-game-select" style={{ fontWeight: 700 }}>
                {tr('Switch Lobby Game:', 'غيّر لعبة الصالة:')}
              </label>
              <select
                id="host-lobby-game-select"
                className="field field-compact"
                style={{ minWidth: 210 }}
                value={hostArcadeRoom.gameMode}
                onChange={(e) => {
                  const found = cards.find((c) => c.id === e.target.value);
                  if (found) {
                    startHostArcadeRoom({
                      gameMode: found.id,
                      gameTitle: found.title,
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
              title={tr('Arcade Team Progress (Live Lobby Dash)', 'تقدّم فرق الأركيد (مباشر)')}
              subtitle={tr(
                `Share PIN ${hostArcadeRoom.roomCode} across tabs or devices · Pick your team below`,
                `شارك رمز ${hostArcadeRoom.roomCode} مع رفقاتك · اختار فريقك تحت`
              )}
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
              {tr('🧑 Solo Play', '🧑 لعب فردي')}
            </button>
            <button
              type="button"
              className={`chip ${multiplayerPanel === 'HOST' ? 'selected' : ''}`}
              onClick={() => {
                sfx.playClick();
                setMultiplayerPanel((p) => (p === 'HOST' ? 'NONE' : 'HOST'));
              }}
            >
              {tr('📡 Host Multiplayer', '📡 استضف غرفة جماعية')}
            </button>
            <button
              type="button"
              className={`chip ${multiplayerPanel === 'JOIN' ? 'selected' : ''}`}
              onClick={() => {
                sfx.playClick();
                setMultiplayerPanel((p) => (p === 'JOIN' ? 'NONE' : 'JOIN'));
              }}
            >
              {tr('🔑 Join Host PIN', '🔑 انضمّ برمز PIN')}
            </button>
          </div>
        </div>

        {multiplayerPanel === 'HOST' ? (
          <div className="card card-soft-primary stack-sm" data-testid="host-arcade-setup">
            <div className="row-between row-wrap">
              <div className="card-title" style={{ margin: 0 }}>
                {tr('Host Multiplayer Room Setup', 'تجهيز غرفة اللعب الجماعي')}
              </div>
              <div className="row-wrap" style={{ gap: 6 }}>
                <button
                  type="button"
                  className={`chip ${hostSetupRoomMode === 'LOCAL' || isOfflineMode ? 'selected' : ''}`}
                  onClick={() => setHostSetupRoomMode('LOCAL')}
                >
                  {tr('📡 Local Cross-Tab', '📡 محلي بين التبويبات')}
                </button>
                <button
                  type="button"
                  disabled={isOfflineMode}
                  className={`chip ${hostSetupRoomMode === 'CLOUD' && !isOfflineMode ? 'selected' : ''}`}
                  onClick={() => setHostSetupRoomMode('CLOUD')}
                  title={isOfflineMode ? tr('Sign in with Google to host Cloud Cross-Device rooms', 'سجّل دخول بغوغل لتستضيف غرف سحابية') : undefined}
                >
                  {tr('☁️ Cloud Cross-Device', '☁️ سحابي بين الأجهزة')}
                </button>
              </div>
            </div>
            <div className="grid-2">
              <div className="stack-xs">
                <label className="field-label" htmlFor="host-setup-game">
                  {tr('Choose Arcade or Roblox Game', 'اختار لعبة أركيد أو روبلوكس')}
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
                <label className="field-label">{tr('Teams & Target Tasks', 'الفرق وعدد المهام')}</label>
                <div className="row-wrap">
                  {[2, 3, 4].map((cnt) => (
                    <button
                      key={cnt}
                      type="button"
                      className={`chip ${hostSetupTeams === cnt ? 'selected' : ''}`}
                      onClick={() => setHostSetupTeams(cnt)}
                    >
                      {cnt} {tr('Teams', 'فرق')}
                    </button>
                  ))}
                  {[6, 8, 12].map((tasks) => (
                    <button
                      key={tasks}
                      type="button"
                      className={`chip ${hostSetupTasks === tasks ? 'selected' : ''}`}
                      onClick={() => setHostSetupTasks(tasks)}
                    >
                      {tasks} {tr('Tasks', 'مهمّة')}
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
                const mode = hostSetupRoomMode === 'CLOUD' && !isOfflineMode ? 'CLOUD' : 'LOCAL';
                setHostActionBusy(true);
                try {
                  await createHostArcadeRoom({
                    gameMode: chosen.id,
                    gameTitle: chosen.title,
                    teamCount: hostSetupTeams,
                    targetTasks: hostSetupTasks,
                    mode,
                  });
                  setMultiplayerPanel('NONE');
                } catch (err) {
                  toast(err instanceof Error ? err.message : tr('Could not open host lobby.', 'ما قدرنا نفتح صالة الاستضافة.'), 'error');
                } finally {
                  setHostActionBusy(false);
                }
              }}
            >
              {hostActionBusy ? tr('Opening Lobby...', 'عم نفتح الصالة...') : tr('📡 Open Host PIN Lobby', '📡 افتح صالة برمز PIN')}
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
              } catch (err) {
                toast(err instanceof Error ? err.message : tr('Unable to join room PIN.', 'ما قدرنا نفوت عالغرفة بهالرمز.'), 'error');
              } finally {
                setHostActionBusy(false);
              }
            }}
          >
            <div className="card-title" style={{ margin: 0 }}>
              {tr('Join Host Arcade Room', 'انضمّ لغرفة الأركيد المباشرة')}
            </div>
            <div className="grid-2">
              <input
                type="text"
                dir="ltr"
                className="field mono"
                value={joinPinInput}
                onChange={(e) => setJoinPinInput(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))}
                placeholder={tr('ENTER 6-CHAR PIN', 'اكتب رمز PIN من 6 خانات')}
                maxLength={6}
                style={{ textTransform: 'uppercase', letterSpacing: '0.12em', fontWeight: 800 }}
                aria-label={tr('Host room PIN', 'رمز غرفة الاستضافة')}
              />
              <input
                type="text"
                dir="auto"
                className="field"
                value={joinNickInput}
                onChange={(e) => setJoinNickInput(e.target.value)}
                placeholder={tr('Your nickname', 'اسمك باللعب')}
                aria-label={tr('Player nickname', 'اسم اللاعب')}
                maxLength={32}
              />
            </div>
            <button type="submit" className="btn btn-primary" disabled={hostActionBusy}>
              {hostActionBusy ? tr('Joining...', 'عم نفوت...') : tr('🔑 Join Multiplayer Lobby', '🔑 فوت عالصالة الجماعية')}
            </button>
          </form>
        ) : null}

        <div className="row-between row-wrap">
          <div className="row-wrap">
            <button
              type="button"
              className={`chip ${hubLang === 'ALL' ? 'selected' : ''}`}
              onClick={() => setHubLang('ALL')}
            >
              🌐 {tr(`All (${cards.length})`, `الكل (${cards.length})`)}
            </button>
            <button
              type="button"
              className={`chip ${hubLang === 'ROBLOX' ? 'selected' : ''}`}
              onClick={() => setHubLang('ROBLOX')}
            >
              {tr('🧱 Roblox (3)', '🧱 روبلوكس (3)')}
            </button>
            <button
              type="button"
              className={`chip ${hubLang === 'EN' ? 'selected' : ''}`}
              onClick={() => setHubLang('EN')}
            >
              {tr('🇬🇧 English (11)', '🇬🇧 إنجليزي (11)')}
            </button>
            <button
              type="button"
              className={`chip ${hubLang === 'AR' ? 'selected' : ''}`}
              onClick={() => setHubLang('AR')}
            >
              🇸🇦 ألعاب عربية (7)
            </button>
          </div>

          <div className="row-wrap">
            <button
              type="button"
              className={`chip ${arcadeMixTypes ? 'selected' : ''}`}
              onClick={() => {
                sfx.playClick();
                setArcadeMixTypes((v) => !v);
              }}
              data-testid="arcade-hub-mix-toggle"
            >
              {arcadeMixTypes ? tr('🎭 Mixed Types ON', '🎭 أنماط متنوعة') : tr('🎯 Classic Mode', '🎯 الوضع الكلاسيكي')}
            </button>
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
                {getDifficultyCopy(lvl, uiLanguage).label}
              </button>
            ))}
          </div>
        </div>

        <div className="scroll-x">
          {(
            [
              { id: 'ALL', label: tr('All Types', 'كل الأنواع') },
              { id: 'ROBLOX', label: tr('Roblox Worlds', 'عوالم روبلوكس') },
              { id: 'BLITZ', label: tr('Fast Blitz', 'ألعاب السرعة') },
              { id: 'DETECTIVE', label: tr('Detective & Crime', 'تحقيق وجرائم') },
              { id: 'MEMORY', label: tr('Brain & Memory', 'ذكاء وذاكرة') },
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
          {isArabic
            ? `مستوى ${diffCfg.label} · ${diffCfg.dashDurationSec}ث للسرعة · ${diffCfg.detectiveLives} محاولات · ${diffCfg.vaultRows} صفوف للخزنة · ${diffCfg.xpMultiplier}x XP${
                teamContributions.length > 0 ? ` · تسجّل ${teamContributions.length} جولة للفريق` : ''
              }`
            : `${diffCfg.label} Preset · ${diffCfg.dashDurationSec}s Blitz · ${diffCfg.detectiveLives} Lives · ${diffCfg.vaultRows} Cipher Rows · ${diffCfg.xpMultiplier}x XP${
                teamContributions.length > 0 ? ` · ${teamContributions.length} team match logs recorded` : ''
              }`}
        </span>
      </section>

      <div className="grid-modes">
        {visibleCards.map((g) => (
          <button
            key={g.id}
            type="button"
            className={`tactile-card ${g.lang === 'AR' || isArabic ? 'arabic-text' : ''}`}
            dir={g.lang === 'AR' || isArabic ? 'rtl' : 'ltr'}
            style={{ background: g.bg, color: g.ink }}
            onClick={() => startMode(g.id)}
            data-testid={`arcade-card-${g.id.toLowerCase()}`}
          >
            <div className="row-between" dir="ltr">
              <span style={{ fontSize: '1.9rem' }}>{g.icon}</span>
              <div className="row" style={{ gap: 4 }}>
                {hostArcadeRoom ? (
                  <span className="badge-pill" style={{ background: '#563AE4', color: '#FFFFFF' }}>
                    {tr('📡 HOST ROOM', '📡 غرفة مباشر')}
                  </span>
                ) : null}
                <span className="badge-pill" style={{ background: 'rgba(255,255,255,0.75)', color: '#171625' }}>
                  {g.lang === 'AR' ? '🇸🇦 عربي' : g.lang === 'ROBLOX' ? tr('🧱 ROBLOX', '🧱 روبلوكس') : '🇬🇧 EN'}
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
