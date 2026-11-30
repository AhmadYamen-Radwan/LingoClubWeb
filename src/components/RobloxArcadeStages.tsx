import React, { useEffect, useMemo, useRef, useState } from 'react';
import { DifficultyLevel } from '../types';
import { DIFFICULTY_CONFIG, STUDIO_MEDIA_PRESETS } from '../utils/constants';
import { hasArabicChars, hasLatinChars, resolveTextDirection } from '../utils/gameLogic';
import { normalizeAnswerText, sanitizeMediaUrl, shuffleArray } from '../utils/quizLogic';
import { shuffleWithRng } from '../utils/randomization';
import { useSound } from '../hooks/useSound';

function renderBidiInline(text: string): React.ReactNode {
  const mixed = hasArabicChars(text) && hasLatinChars(text);
  if (!mixed) return text;
  // Isolate Arabic runs inside English sentences (or vice versa) so quotes & punctuation never flip
  return text.split(/([\u0600-\u06FF][\u0600-\u06FF\s/،؟!.]*[\u0600-\u06FF]|[\u0600-\u06FF])/).map((part, idx) => {
    if (!part) return null;
    if (hasArabicChars(part)) {
      return (
        <bdi key={idx} dir="rtl" className="arabic-text" style={{ fontSize: 'inherit', lineHeight: 'inherit' }}>
          {part}
        </bdi>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export type RobloxModeId = 'ROBLOX_OBBY' | 'ROBLOX_MM2' | 'ROBLOX_DOORS';

interface ObbyChallenge {
  stageNum: number;
  zoneName: string;
  prompt: string;
  englishHint: string;
  options: string[];
  answer: string;
  orderTokens?: string[];
}

const OBBY_POOL: ObbyChallenge[] = [
  { stageNum: 1, zoneName: 'Spawn Lobby · Neon Pad', prompt: 'Pick the synonym of "BRAVE" to jump onto the neon truss!', englishHint: 'شجاع / جريء', options: ['Courageous', 'Sleepy', 'Fragile', 'Silent'], answer: 'Courageous', orderTokens: ['Stay', 'courageous', 'on', 'the', 'tower'] },
  { stageNum: 2, zoneName: 'Laser Grid Alley', prompt: 'Choose the correct past tense of "RUN" before the laser sweeps!', englishHint: 'جرى / ركض', options: ['Ran', 'Runned', 'Running', 'Runs'], answer: 'Ran', orderTokens: ['She', 'ran', 'past', 'the', 'laser'] },
  { stageNum: 3, zoneName: 'Spinning Kill-Brick Bridge', prompt: 'Which word means "مخطوطة نادرة" in English?', englishHint: 'Museum clue', options: ['Manuscript', 'Sidewalk', 'Calendar', 'Receipt'], answer: 'Manuscript', orderTokens: ['Read', 'the', 'ancient', 'manuscript', 'carefully'] },
  { stageNum: 4, zoneName: 'Wall-Hop Neon Shaft', prompt: 'Complete: "Jump ___ the glowing checkpoint pad!"', englishHint: 'Preposition boost', options: ['onto', 'between', 'underneath', 'beside'], answer: 'onto', orderTokens: ['Jump', 'onto', 'the', 'glowing', 'pad'] },
  { stageNum: 5, zoneName: 'Conveyor Turbo Belt', prompt: 'Spot the antonym of "ANCIENT" to reverse the belt speed!', englishHint: 'عكس قديم جداً', options: ['Modern', 'Historic', 'Dusty', 'Antique'], answer: 'Modern', orderTokens: ['Build', 'a', 'modern', 'neon', 'bridge'] },
  { stageNum: 6, zoneName: 'Disappearing Stud Tiles', prompt: 'What does "INVESTIGATE" mean in Arabic?', englishHint: 'Action verb', options: ['يحقق / يتحرى', 'يهرب بعيداً', 'ينام مبكراً', 'يتجاهل الدليل'], answer: 'يحقق / يتحرى', orderTokens: ['Detectives', 'investigate', 'every', 'hidden', 'clue'] },
  { stageNum: 7, zoneName: 'Sky Glass Bridge', prompt: 'Pick the word meaning "صامت / هادئ تماماً":', englishHint: 'Stealth clue', options: ['Silent', 'Crowded', 'Noisy', 'Visible'], answer: 'Silent', orderTokens: ['Keep', 'steps', 'silent', 'on', 'glass'] },
  { stageNum: 8, zoneName: 'Crown Spire Summit', prompt: 'Final Leap! Choose the meaning of "VICTORY":', englishHint: 'Summit flag', options: ['النصر / الفوز', 'الهزيمة', 'الانسحاب', 'الانتظار'], answer: 'النصر / الفوز', orderTokens: ['Claim', 'your', 'victory', 'at', 'summit'] },
  { stageNum: 9, zoneName: 'Plasma Trampoline Deck', prompt: 'Choose the synonym of "SWIFT" to clear the double bounce!', englishHint: 'سريع وخفيف', options: ['Rapid', 'Heavy', 'Clumsy', 'Delayed'], answer: 'Rapid', orderTokens: ['Make', 'a', 'rapid', 'double', 'bounce'] },
  { stageNum: 10, zoneName: 'Floating Prism Steps', prompt: 'What is the opposite of "GENEROUS"?', englishHint: 'عكس كريم', options: ['Selfish', 'Helpful', 'Cheerful', 'Polite'], answer: 'Selfish', orderTokens: ['Never', 'be', 'selfish', 'in', 'teamplay'] },
  { stageNum: 11, zoneName: 'Zero-G Checkpoints', prompt: 'Pick the English word for "دليل قاطع":', englishHint: 'Case proof', options: ['Evidence', 'Mistake', 'Rumor', 'Guess'], answer: 'Evidence', orderTokens: ['Collect', 'solid', 'evidence', 'every', 'round'] },
  { stageNum: 12, zoneName: 'Neon Rail Grind', prompt: 'Complete: "Stay calm ___ pressure to clear the final beam!"', englishHint: 'Idiom phrase', options: ['under', 'behind', 'inside', 'across'], answer: 'under', orderTokens: ['Stay', 'calm', 'under', 'heavy', 'pressure'] },
];

interface Mm2MapCase {
  id: string;
  mapName: string;
  caseLocation: string;
  caseTime: string;
  incidentBrief: string;
  missionObjective: string;
  suspects: Array<{
    id: string;
    codename: string;
    avatarColor: string;
    roleHint: string;
    alibi: string;
    clueFound: string;
    isMurderer: boolean;
  }>;
}

const MM2_CASES: Mm2MapCase[] = [
  {
    id: 'mm2_milbase',
    mapName: 'MilBase Vault Sector',
    caseLocation: 'Military Base · Underground Bunker B',
    caseTime: 'Round Timer · 02:15 Remaining',
    incidentBrief: 'The Sheriff badge dropped near the laser hangar while gold coins scattered across the catwalk.',
    missionObjective: 'Grab floating coins, inspect all 3 blocky suspects, and eliminate the hidden Murderer.',
    suspects: [
      { id: 'r1', codename: 'BloxRunner_99', avatarColor: '#3B82F6', roleHint: 'Innocent · Coin Hunter', alibi: 'Was collecting coins by the helicopter helipad.', clueFound: 'Inventory holds only coins and a Flashlight.', isMurderer: false },
      { id: 'r2', codename: 'CrimsonNoob_X', avatarColor: '#EF4444', roleHint: 'Suspicious · Vent Crawler', alibi: 'Claims they were AFK near Spawn Stairs.', clueFound: 'Fresh scratches on metal vent grille & hidden Prism Knife!', isMurderer: true },
      { id: 'r3', codename: 'CobaltGuard', avatarColor: '#10B981', roleHint: 'Witness · Bunker Lookout', alibi: 'Was watching the upper security monitor.', clueFound: 'Spotted a red cape ducking into Air Vent #2.', isMurderer: false },
    ],
  },
  {
    id: 'mm2_mansion',
    mapName: 'Mansion2 Grand Hall',
    caseLocation: 'Haunted Mansion · Second-Floor Library',
    caseTime: 'Round Timer · 01:45 Remaining',
    incidentBrief: 'Chandelier flickered above the fireplace; one player switched avatars inside the secret bookshelf passage.',
    missionObjective: 'Uncover who holds the disguised Chroma blade before the round clock runs out.',
    suspects: [
      { id: 'm1', codename: 'PixelChef_AR', avatarColor: '#F59E0B', roleHint: 'Innocent · Kitchen Zone', alibi: 'Was jumping on dining tables with 2 witnesses.', clueFound: 'Zero eliminations logged near Library.', isMurderer: false },
      { id: 'm2', codename: 'ShadowBacon', avatarColor: '#8B5CF6', roleHint: 'Suspicious · Secret Passage', alibi: 'Swears they never entered the Library balcony.', clueFound: 'Left muddy stud footprints behind the rotating bookcase!', isMurderer: true },
      { id: 'm3', codename: 'EmeraldHero', avatarColor: '#14B8A6', roleHint: 'Deputy · Hallway Scout', alibi: 'Was picking up dropped Gun Token in the foyer.', clueFound: 'Gun barrel is clean and unused.', isMurderer: false },
    ],
  },
  {
    id: 'mm2_biolab',
    mapName: 'BioLab Containment',
    caseLocation: 'BioLab Reactor · Acid Vats Deck',
    caseTime: 'Round Timer · 01:30 Remaining',
    incidentBrief: 'Containment siren tripped; someone sliced the main power conduit behind Reactor Core 3.',
    missionObjective: 'Verify suspect logs on the lab floor and pinpoint the Saboteur Murderer.',
    suspects: [
      { id: 'b1', codename: 'NeonKnight7', avatarColor: '#6366F1', roleHint: 'Saboteur Suspect', alibi: 'Claims they stayed inside Observation Glass.', clueFound: 'Security cam caught NeonKnight7 holding a Darkbringer blade by Core 3!', isMurderer: true },
      { id: 'b2', codename: 'SkyBuilder', avatarColor: '#0EA5E9', roleHint: 'Innocent · Hazmat Room', alibi: 'Was collecting coins near the locker stairs.', clueFound: 'Locker door jammed from the outside — trapped innocent.', isMurderer: false },
      { id: 'b3', codename: 'DesertFox_K', avatarColor: '#22C55E', roleHint: 'Witness · Elevator Pad', alibi: 'Waited at the top lift with 4 coins.', clueFound: 'No weapons detected on avatar scan.', isMurderer: false },
    ],
  },
  {
    id: 'mm2_bank2',
    mapName: 'Bank2 Lobby & Vault',
    caseLocation: 'Metro Bank2 · Teller Mezzanine',
    caseTime: 'Round Timer · 02:00 Remaining',
    incidentBrief: 'Vault alarm rang while three blocky players dashed across the marble lobby.',
    missionObjective: 'Trace the keycard override clue and fire the Sheriff shot at the real culprit.',
    suspects: [
      { id: 'k1', codename: 'MintySkater', avatarColor: '#06B6D4', roleHint: 'Innocent · Street Side', alibi: 'Was dancing on the sidewalk boombox.', clueFound: 'Always visible through glass entrance windows.', isMurderer: false },
      { id: 'k2', codename: 'GoldDigger_Z', avatarColor: '#EAB308', roleHint: 'Innocent · Upper Balcony', alibi: 'Grabbed vault coins after the door opened.', clueFound: 'Empty weapon slot confirmed.', isMurderer: false },
      { id: 'k3', codename: 'PhantomStud', avatarColor: '#EC4899', roleHint: 'Suspicious · Back Vault', alibi: 'Claimed the vault door opened itself.', clueFound: 'Held a silenced Corrupt Knife inside the dark safe corner!', isMurderer: true },
    ],
  },
];

interface DoorsRoomPrompt {
  doorFrom: number;
  doorTo: number;
  flickerAlert: boolean;
  entityName: string;
  clueTitle: string;
  prompt: string;
  options: string[];
  answer: string;
  orderTokens?: string[];
}

const DOORS_ROOMS: DoorsRoomPrompt[] = [
  { doorFrom: 1, doorTo: 12, flickerAlert: false, entityName: 'Hotel Lobby Desk', clueTitle: 'Reception Key Cipher', prompt: 'Pick the English word for "مفتاح الغرفة" to unlock Door 12:', options: ['Room Key', 'Locked Window', 'Elevator Bell', 'Broken Lamp'], answer: 'Room Key', orderTokens: ['Find', 'the', 'brass', 'room', 'key'] },
  { doorFrom: 12, doorTo: 24, flickerAlert: true, entityName: '⚡ RUSH FLICKER!', clueTitle: 'Closet Escape Check', prompt: 'Lights flickered! Hide in the Wardrobe OR pick what "WARDROBE / CLOSET" means:', options: ['خزانة الملابس للاختباء', 'نافذة الممر السريع', 'سجادة الاستقبال', 'مصباح السقف'], answer: 'خزانة الملابس للاختباء', orderTokens: ['Hide', 'inside', 'the', 'wooden', 'wardrobe'] },
  { doorFrom: 24, doorTo: 38, flickerAlert: false, entityName: 'Dupe Twin-Door Trick', clueTitle: 'Number Logic Check', prompt: 'You exited Door 24. Which numbered door comes NEXT after +14?', options: ['Door 38', 'Door 29', 'Door 42', 'Door 34'], answer: 'Door 38', orderTokens: ['Open', 'the', 'numbered', 'door', 'thirty-eight'] },
  { doorFrom: 38, doorTo: 50, flickerAlert: true, entityName: '👁️ EYES IN THE HALL!', clueTitle: 'Dark Hallway Warning', prompt: 'Do NOT stare! Choose the opposite of "BLIND / DARKNESS":', options: ['Illumination', 'Shadow', 'Silence', 'Fog'], answer: 'Illumination', orderTokens: ['Follow', 'bright', 'illumination', 'ahead'] },
  { doorFrom: 50, doorTo: 65, flickerAlert: false, entityName: 'The Library Padlock', clueTitle: 'Figure Codebook', prompt: 'Solve the library book code: Which word means "لغز / شيفرة سرية"?', options: ['Cipher', 'Blanket', 'Luggage', 'Corridor'], answer: 'Cipher', orderTokens: ['Solve', 'the', 'library', 'padlock', 'cipher'] },
  { doorFrom: 65, doorTo: 78, flickerAlert: true, entityName: '⚡ AMBUSH WARNING!', clueTitle: 'Speed Survival Reflex', prompt: 'Choose the exact Arabic meaning of "EVADE / DODGE":', options: ['يتفادى / يراوغ', 'ينتظر في الوسط', 'يفتح الإنذار', 'يتوقف فوراً'], answer: 'يتفادى / يراوغ', orderTokens: ['Evade', 'the', 'ambush', 'in', 'time'] },
  { doorFrom: 78, doorTo: 90, flickerAlert: false, entityName: 'Greenhouse Mist', clueTitle: 'Listening Clue', prompt: 'Listen closely for snare traps! Pick the synonym of "CAUTIOUS":', options: ['Careful', 'Reckless', 'Noisy', 'Careless'], answer: 'Careful', orderTokens: ['Always', 'stay', 'careful', 'in', 'mist'] },
  { doorFrom: 90, doorTo: 100, flickerAlert: true, entityName: '⚡ DOOR 100 BREAKER!', clueTitle: 'Electrical Escape Elevator', prompt: 'Power the Breaker Box! Pick the meaning of "ESCAPE / BREAKOUT":', options: ['الهروب / النجاة', 'الانغلاق التام', 'البداية من الصفر', 'التجمد مكانه'], answer: 'الهروب / النجاة', orderTokens: ['Reach', 'the', 'elevator', 'and', 'escape'] },
];

interface RobloxStageProps {
  mode: RobloxModeId;
  difficulty: DifficultyLevel;
  playerName: string;
  paused?: boolean;
  onTaskRecord: (correct: boolean, pointsDelta: number, streak: number, eventLabel: string) => void;
  onRecordMistake?: (mistake: { english: string; arabic: string; prompt: string; source: string }) => void;
  onFinish: (title: string, finalScore: number, accuracyPct: number, tasksTotal: number, bestStreak: number) => void;
  sfx: {
    playClick: () => void;
    playSuccess: () => void;
    playError: () => void;
    playPop: () => void;
    playReveal: () => void;
  };
  toast: (msg: string, kind?: 'info' | 'badge' | 'error') => void;
}

export const RobloxArcadeStage: React.FC<RobloxStageProps> = ({
  mode,
  difficulty,
  playerName,
  paused = false,
  onTaskRecord,
  onRecordMistake,
  onFinish,
  sfx,
  toast,
}) => {
  const { play: playGameSound } = useSound();
  const diffCfg = DIFFICULTY_CONFIG[difficulty];
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [attempts, setAttempts] = useState(0);

  // Randomized stage decks per session
  const [obbyDeck] = useState<ObbyChallenge[]>(() =>
    shuffleWithRng(OBBY_POOL)
      .slice(0, 8)
      .map((item, idx) => ({
        ...item,
        stageNum: idx + 1,
        options: shuffleWithRng(item.options),
      }))
  );
  const [mm2Deck] = useState<Mm2MapCase[]>(() =>
    shuffleWithRng(MM2_CASES).map((c) => ({
      ...c,
      suspects: shuffleWithRng(c.suspects),
    }))
  );
  const [doorsDeck] = useState<DoorsRoomPrompt[]>(() => {
    const doorRanges = [
      [1, 12],
      [12, 24],
      [24, 38],
      [38, 50],
      [50, 65],
      [65, 78],
      [78, 90],
      [90, 100],
    ];
    return shuffleWithRng(DOORS_ROOMS).map((room, idx) => ({
      ...room,
      doorFrom: doorRanges[idx]?.[0] ?? room.doorFrom,
      doorTo: doorRanges[idx]?.[1] ?? room.doorTo,
      options: shuffleWithRng(room.options),
    }));
  });

  const [mixedTypes, setMixedTypes] = useState<boolean>(true);
  const [stageTypedInput, setStageTypedInput] = useState<string>('');
  const [stagePickedTokens, setStagePickedTokens] = useState<number[]>([]);

  // Obby state
  const [obbyIdx, setObbyIdx] = useState(0);
  const [obbyHearts, setObbyHearts] = useState(difficulty === DifficultyLevel.HARD ? 2 : 3);
  const [jumpBoostUntil, setJumpBoostUntil] = useState(0);

  // MM2 state
  const [mm2CaseIdx, setMm2CaseIdx] = useState(0);
  const [mm2Coins, setMm2Coins] = useState(0);
  const [mm2ScannedIds, setMm2ScannedIds] = useState<string[]>([]);
  const [mm2AccusedId, setMm2AccusedId] = useState<string | null>(null);
  const [mm2AlibiSolvedCase, setMm2AlibiSolvedCase] = useState<number>(-1);

  // Doors state
  const [doorIdx, setDoorIdx] = useState(0);
  const [doorHearts, setDoorHearts] = useState(3);
  const [closetSafe, setClosetSafe] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const boxRef = useRef<HTMLDivElement | null>(null);
  const stateRef = useRef({
    mode,
    paused,
    obbyIdx,
    jumpBoostUntil,
    mm2CaseIdx,
    mm2Coins,
    mm2AccusedId,
    doorIdx,
    closetSafe,
    mm2Deck,
    doorsDeck,
  });
  stateRef.current = {
    mode,
    paused,
    obbyIdx,
    jumpBoostUntil,
    mm2CaseIdx,
    mm2Coins,
    mm2AccusedId,
    doorIdx,
    closetSafe,
    mm2Deck,
    doorsDeck,
  };

  const curObby = obbyDeck[obbyIdx % obbyDeck.length];
  const curMm2 = mm2Deck[mm2CaseIdx % mm2Deck.length];
  const curDoor = doorsDeck[doorIdx % doorsDeck.length];

  type StageChallengeMode = 'CHOICE' | 'IMAGE_CLUE' | 'TRUE_FALSE' | 'TYPE' | 'ORDER' | 'SLIDE_BRIEF';
  const resolveStageMode = (index: number, answer: string, tokens?: string[]): StageChallengeMode => {
    if (!mixedTypes) return 'CHOICE';
    const slot = index % 6;
    if (slot === 1) return 'IMAGE_CLUE';
    if (slot === 2) return 'TRUE_FALSE';
    if (slot === 3) return 'SLIDE_BRIEF';
    if (slot === 4 && !hasArabicChars(answer) && !answer.includes('/') && answer.length <= 16) return 'TYPE';
    if (slot === 5 && Array.isArray(tokens) && tokens.length >= 3) return 'ORDER';
    return 'CHOICE';
  };

  const obbyStageMode = resolveStageMode(obbyIdx, curObby.answer, curObby.orderTokens);
  const doorStageMode = resolveStageMode(doorIdx, curDoor.answer, curDoor.orderTokens);

  const obbyOrderPool = useMemo(
    () => shuffleArray(curObby.orderTokens || []),
    [curObby]
  );
  const doorOrderPool = useMemo(
    () => shuffleArray(curDoor.orderTokens || []),
    [curDoor]
  );

  useEffect(() => {
    setStageTypedInput('');
    setStagePickedTokens([]);
  }, [obbyIdx, doorIdx, mm2CaseIdx, mixedTypes, mode]);

  const coinPositions = useMemo(() => {
    const hash = (slot: number) => {
      const seed = (mm2CaseIdx + 1) * 97 + slot * 31;
      return ((Math.sin(seed) * 10000) % 1 + 1) % 1;
    };
    return [
      { id: 'c1', nx: 0.18 + hash(1) * 0.12, ny: 0.25 + hash(2) * 0.15 },
      { id: 'c2', nx: 0.44 + hash(3) * 0.14, ny: 0.22 + hash(4) * 0.16 },
      { id: 'c3', nx: 0.72 + hash(5) * 0.14, ny: 0.34 + hash(6) * 0.16 },
      { id: 'c4', nx: 0.28 + hash(7) * 0.16, ny: 0.62 + hash(8) * 0.18 },
      { id: 'c5', nx: 0.62 + hash(9) * 0.18, ny: 0.62 + hash(10) * 0.18 },
    ];
  }, [mm2CaseIdx]);
  const [grabbedCoinIds, setGrabbedCoinIds] = useState<string[]>([]);
  const grabbedCoinsRef = useRef<string[]>([]);
  grabbedCoinsRef.current = grabbedCoinIds;

  // 60FPS Roblox Canvas Renderer (pauses cleanly when hidden, off-screen, or reduced-effects)
  useEffect(() => {
    const canvas = canvasRef.current;
    const box = boxRef.current;
    if (!canvas || !box) return;
    let raf = 0;
    let inView = true;

    const isPaused = () =>
      stateRef.current.paused ||
      document.hidden ||
      !inView ||
      document.documentElement.classList.contains('reduce-effects') ||
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

    const draw = (now: number) => {
      const rect = box.getBoundingClientRect();
      const w = Math.max(260, Math.round(rect.width || 440));
      const h = 236;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
        canvas.width = w * dpr;
        canvas.height = h * dpr;
        canvas.style.width = `${w}px`;
        canvas.style.height = `${h}px`;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const s = stateRef.current;
      ctx.save();
      ctx.scale(dpr, dpr);

      if (s.mode === 'ROBLOX_OBBY') {
        // Neon Sky & Stud Backdrop
        const bg = ctx.createLinearGradient(0, 0, 0, h);
        bg.addColorStop(0, '#0F172A');
        bg.addColorStop(0.55, '#1E1B4B');
        bg.addColorStop(1, '#312E81');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        // Stud grid
        ctx.fillStyle = 'rgba(255,255,255,0.06)';
        for (let gx = 16; gx < w; gx += 28) {
          for (let gy = 16; gy < h; gy += 28) {
            ctx.beginPath();
            ctx.arc(gx, gy, 3, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        // Lava kill-brick wave at bottom
        const lavaPulse = Math.sin(now * 0.005) * 3;
        ctx.fillStyle = '#EF4444';
        ctx.fillRect(0, h - 18 + lavaPulse, w, 24);
        ctx.fillStyle = '#FCD34D';
        ctx.fillRect(0, h - 18 + lavaPulse, w, 3);

        // Draw 8 Obby Neon Stage Platforms horizontally climbing upward
        const count = 8;
        const stepX = (w - 64) / (count - 1);
        for (let i = 0; i < count; i++) {
          const px = 32 + i * stepX;
          const py = h - 42 - i * 21;
          const passed = i <= s.obbyIdx;
          ctx.fillStyle = i === count - 1 ? '#F59E0B' : passed ? '#10B981' : '#475569';
          ctx.beginPath();
          ctx.roundRect(px - 20, py, 40, 11, 4);
          ctx.fill();
          ctx.strokeStyle = 'rgba(255,255,255,0.45)';
          ctx.lineWidth = 1.5;
          ctx.stroke();

          ctx.fillStyle = '#FFFFFF';
          ctx.font = '800 9px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.fillText(i === count - 1 ? '👑' : `${i + 1}`, px, py + 8.5);
        }

        // Moving Laser Beam Sweep
        const laserX = ((now * 0.09) % (w - 40)) + 20;
        ctx.fillStyle = 'rgba(244, 63, 94, 0.72)';
        ctx.fillRect(laserX, 20, 4, h - 40);

        // Blocky Roblox R6 Avatar on current platform
        const curIdx = Math.min(count - 1, s.obbyIdx);
        const ax = 32 + curIdx * stepX;
        const jumpArc = now < s.jumpBoostUntil ? Math.sin(((s.jumpBoostUntil - now) / 550) * Math.PI) * 26 : Math.abs(Math.sin(now * 0.004)) * 3;
        const ay = h - 42 - curIdx * 21 - jumpArc;

        // Legs
        ctx.fillStyle = '#1D4ED8';
        ctx.fillRect(ax - 7, ay - 11, 6, 11);
        ctx.fillRect(ax + 1, ay - 11, 6, 11);
        // Torso
        ctx.fillStyle = '#563AE4';
        ctx.fillRect(ax - 8, ay - 24, 16, 13);
        // Yellow Head
        ctx.fillStyle = '#FACC15';
        ctx.beginPath();
        ctx.roundRect(ax - 6, ay - 35, 12, 11, 3);
        ctx.fill();
      } else if (s.mode === 'ROBLOX_MM2') {
        // Top-Down MM2 Arena Floor
        ctx.fillStyle = '#18181B';
        ctx.fillRect(0, 0, w, h);

        // Tile grid
        ctx.strokeStyle = 'rgba(255,255,255,0.06)';
        ctx.lineWidth = 1;
        for (let x = 0; x < w; x += 32) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, h);
          ctx.stroke();
        }
        for (let y = 0; y < h; y += 32) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(w, y);
          ctx.stroke();
        }

        // Arena Map Zone Banner
        ctx.fillStyle = 'rgba(255,255,255,0.08)';
        ctx.beginPath();
        ctx.roundRect(14, 14, w - 28, h - 28, 14);
        ctx.fill();

        // Draw gold collectible coins
        coinPositions.forEach((cp, idx) => {
          if (grabbedCoinsRef.current.includes(cp.id)) return;
          const cx = cp.nx * w;
          const cy = cp.ny * h + Math.sin(now * 0.005 + idx) * 4;
          ctx.fillStyle = '#FBBF24';
          ctx.beginPath();
          ctx.arc(cx, cy, 11, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#FEF3C7';
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.fillStyle = '#78350F';
          ctx.font = '900 10px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('$', cx, cy + 0.5);
        });

        // Draw 3 wandering blocky suspect avatars from shuffled round deck
        const activeCase = s.mm2Deck[s.mm2CaseIdx % s.mm2Deck.length] || MM2_CASES[0];
        activeCase.suspects.forEach((sus, idx) => {
          const sx = w * (0.24 + idx * 0.26) + Math.sin(now * 0.0018 + idx * 2.1) * 18;
          const sy = h * 0.52 + Math.cos(now * 0.0022 + idx * 1.7) * 16;
          ctx.fillStyle = sus.avatarColor;
          ctx.beginPath();
          ctx.roundRect(sx - 12, sy - 10, 24, 24, 5);
          ctx.fill();
          ctx.fillStyle = '#FDE047';
          ctx.beginPath();
          ctx.roundRect(sx - 7, sy - 22, 14, 12, 3);
          ctx.fill();
          ctx.fillStyle = '#FFFFFF';
          ctx.font = '700 10px "Plus Jakarta Sans", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(sus.codename, sx, sy + 26);
        });
      } else if (s.mode === 'ROBLOX_DOORS') {
        const activeDoor = s.doorsDeck[s.doorIdx % s.doorsDeck.length] || DOORS_ROOMS[0];
        const flicker = activeDoor.flickerAlert && !s.closetSafe && Math.sin(now * 0.025) > 0.25;

        // 3D Perspective Hotel Corridor
        ctx.fillStyle = flicker ? '#09090B' : '#1E1B2E';
        ctx.fillRect(0, 0, w, h);

        // Perspective lines
        ctx.strokeStyle = flicker ? 'rgba(239,68,68,0.45)' : 'rgba(245, 158, 11, 0.28)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(w * 0.28, h * 0.24);
        ctx.moveTo(w, 0);
        ctx.lineTo(w * 0.72, h * 0.24);
        ctx.moveTo(0, h);
        ctx.lineTo(w * 0.28, h * 0.78);
        ctx.moveTo(w, h);
        ctx.lineTo(w * 0.72, h * 0.78);
        ctx.stroke();

        // Red carpet runner
        ctx.fillStyle = flicker ? '#450A0A' : '#7F1D1D';
        ctx.beginPath();
        ctx.moveTo(w * 0.2, h);
        ctx.lineTo(w * 0.8, h);
        ctx.lineTo(w * 0.6, h * 0.76);
        ctx.lineTo(w * 0.4, h * 0.76);
        ctx.closePath();
        ctx.fill();

        // Giant Wooden Numbered Door at far end
        const dx = w * 0.38;
        const dy = h * 0.22;
        const dw = w * 0.24;
        const dh = h * 0.54;
        ctx.fillStyle = '#5C3A21';
        ctx.beginPath();
        ctx.roundRect(dx, dy, dw, dh, 6);
        ctx.fill();
        ctx.strokeStyle = '#F59E0B';
        ctx.lineWidth = 2.5;
        ctx.stroke();

        // Brass Door Plate
        ctx.fillStyle = '#FBBF24';
        ctx.beginPath();
        ctx.roundRect(w / 2 - 28, dy + 16, 56, 22, 4);
        ctx.fill();
        ctx.fillStyle = '#1F2937';
        ctx.font = '900 12px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`00${activeDoor.doorTo}`.slice(-3), w / 2, dy + 27);

        // Chandelier glow
        if (!flicker) {
          const glow = ctx.createRadialGradient(w / 2, 24, 4, w / 2, 24, 72);
          glow.addColorStop(0, 'rgba(253, 224, 71, 0.55)');
          glow.addColorStop(1, 'rgba(253, 224, 71, 0)');
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(w / 2, 24, 72, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = '#EF4444';
          ctx.font = '900 13px "Outfit", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('⚠️ LIGHTS FLICKERING! HIDE OR ANSWER FAST!', w / 2, 24);
        }
      }

      ctx.restore();
    };

    const scheduleNext = () => {
      cancelAnimationFrame(raf);
      if (isPaused()) {
        draw(0);
        return;
      }
      raf = requestAnimationFrame(loop);
    };

    const loop = (now: number) => {
      draw(now);
      if (!isPaused()) {
        raf = requestAnimationFrame(loop);
      }
    };

    const onVis = () => scheduleNext();
    document.addEventListener('visibilitychange', onVis);
    const mo = new MutationObserver(() => scheduleNext());
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    const io =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver((entries) => {
            inView = entries[0]?.isIntersecting ?? true;
            scheduleNext();
          })
        : null;
    io?.observe(box);

    scheduleNext();
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', onVis);
      mo.disconnect();
      io?.disconnect();
    };
  }, [coinPositions, paused]);

  const handleCanvasTap = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (paused || mode !== 'ROBLOX_MM2' || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / Math.max(1, rect.width);
    const ny = (e.clientY - rect.top) / Math.max(1, rect.height);
    const hit = coinPositions.find(
      (cp) => !grabbedCoinIds.includes(cp.id) && Math.hypot(nx - cp.nx, ny - cp.ny) < 0.09
    );
    if (hit) {
      sfx.playPop();
      setGrabbedCoinIds((prev) => [...prev, hit.id]);
      setMm2Coins((c) => c + 1);
      setScore((s) => s + 25);
      onTaskRecord(true, 25, streak, `Grabbed MM2 Coin (+25 pts)`);
    }
  };

  // ---------------- 1) ROBLOX TOWER OBBY ----------------
  if (mode === 'ROBLOX_OBBY') {
    const submitObbyResult = (isCorrect: boolean, submittedLabel: string, expectedLabel: string) => {
      if (paused) return;
      const nextAttempts = attempts + 1;
      setAttempts(nextAttempts);
      if (isCorrect) {
        playGameSound('answer-correct');
        const nextStreak = streak + 1;
        const nextBest = Math.max(bestStreak, nextStreak);
        const pts = Math.round((85 + Math.min(nextStreak, 5) * 15) * diffCfg.xpMultiplier);
        const nextScore = score + pts;
        const nextCorrect = correctCount + 1;
        setStreak(nextStreak);
        setBestStreak(nextBest);
        setCorrectCount(nextCorrect);
        setScore(nextScore);
        setJumpBoostUntil(Date.now() + 550);
        onTaskRecord(true, pts, nextStreak, `Obby Stage ${curObby.stageNum} Cleared!`);

        if (obbyIdx + 1 >= obbyDeck.length) {
          onFinish('Roblox Tower Obby', nextScore, Math.round((nextCorrect / nextAttempts) * 100), obbyDeck.length, nextBest);
        } else {
          setObbyIdx((i) => i + 1);
        }
      } else {
        playGameSound('answer-wrong');
        setStreak(0);
        onTaskRecord(false, 0, 0, `Fell onto kill-brick on Stage ${curObby.stageNum}`);
        onRecordMistake?.({
          english: expectedLabel,
          arabic: curObby.englishHint,
          prompt: curObby.prompt,
          source: `Roblox Obby (${submittedLabel})`,
        });
        toast(`Watch out! Expected: ${expectedLabel}`, 'error');
        const rem = obbyHearts - 1;
        setObbyHearts(rem);
        if (rem <= 0) {
          onFinish('Roblox Tower Obby', score, Math.round((correctCount / nextAttempts) * 100), nextAttempts, bestStreak);
        }
      }
    };

    const tfIsTrue = obbyIdx % 2 === 1;
    const tfDistractor = curObby.options.find((o) => o !== curObby.answer) || curObby.options[0];
    const tfShownWord = tfIsTrue ? curObby.answer : tfDistractor;
    const obbyScene = STUDIO_MEDIA_PRESETS[obbyIdx % STUDIO_MEDIA_PRESETS.length];
    const obbyModeBadge =
      obbyStageMode === 'IMAGE_CLUE'
        ? '🖼️ Visual Scene Pad'
        : obbyStageMode === 'SLIDE_BRIEF'
        ? '🎞️ Checkpoint Slide'
        : obbyStageMode === 'TRUE_FALSE'
        ? '✓✕ True/False Gate'
        : obbyStageMode === 'TYPE'
        ? '⌨️ Type Pad'
        : obbyStageMode === 'ORDER'
        ? '🧱 Word Order'
        : '🔘 4-Pad Jump';

    const acknowledgeObbySlide = () => {
      if (paused) return;
      playGameSound('answer-correct');
      const nextScore = score + 35;
      setScore(nextScore);
      setJumpBoostUntil(Date.now() + 550);
      onTaskRecord(true, 35, streak, `Reviewed Obby Stage ${curObby.stageNum} Slide`);
      if (obbyIdx + 1 >= obbyDeck.length) {
        onFinish('Roblox Tower Obby', nextScore, Math.round((correctCount / Math.max(1, attempts)) * 100), obbyDeck.length, bestStreak);
      } else {
        setObbyIdx((i) => i + 1);
      }
    };

    return (
      <div className="stack-md" data-testid="roblox-obby-stage">
        <div className="row-between row-wrap">
          <div className="row-wrap">
            <span className="badge-pill card-soft-secondary mono">
              {'❤️'.repeat(Math.max(0, obbyHearts))} · Stage {curObby.stageNum}/8
            </span>
            <span className="badge-pill badge-indigo">{obbyModeBadge}</span>
            <button
              type="button"
              className={`chip ${mixedTypes ? 'selected' : ''}`}
              onClick={() => {
                sfx.playClick();
                setMixedTypes((v) => !v);
              }}
            >
              {mixedTypes ? '🎭 Mixed On' : '🎯 Classic'}
            </button>
          </div>
          <span className="badge-pill card-soft-primary">🧱 {curObby.zoneName}</span>
          <span className="mono small" style={{ fontWeight: 800 }}>
            {score} pts · 🔥{streak}x
          </span>
        </div>

        <div ref={boxRef} className="arcade-canvas-box" style={{ height: 236 }}>
          <canvas ref={canvasRef} />
        </div>

        {obbyStageMode === 'IMAGE_CLUE' ? (
          <div className="arcade-media-banner" data-testid="roblox-obby-image-banner">
            <img src={sanitizeMediaUrl(obbyScene.url)} alt={obbyScene.label} className="arcade-media-thumb" />
            <div className="stack-xs" style={{ gap: 2 }}>
              <strong className="small">🖼️ Visual Briefing: {obbyScene.label}</strong>
              <span className="xs muted">{obbyScene.sceneHint}</span>
            </div>
          </div>
        ) : null}

        {obbyStageMode === 'SLIDE_BRIEF' ? (
          <div className="quiz-slide-stage" data-testid="roblox-obby-slide">
            <div className="row-between row-wrap">
              <span className="badge-pill badge-indigo">🎞️ Checkpoint Briefing Slide</span>
              <span className="badge-pill card-soft-mint">Safe Zone · +35 pts</span>
            </div>
            <h2 className="card-title" style={{ margin: 0 }}>
              {curObby.zoneName} — Power-Up Hint
            </h2>
            <ul className="quiz-slide-bullets">
              <li>
                <strong>Key Target:</strong> {curObby.answer}
              </li>
              <li>
                <strong>Bilingual Clue:</strong> {curObby.englishHint}
              </li>
              <li>
                <strong>Bridge Order:</strong> {(curObby.orderTokens || [curObby.answer]).join(' ')}
              </li>
            </ul>
            <div className="row-between row-wrap">
              <span className="xs muted">Review this safe checkpoint before the next jump.</span>
              <button type="button" className="btn btn-primary" disabled={paused} onClick={acknowledgeObbySlide}>
                👍 Got It · Advance (+35 pts) →
              </button>
            </div>
          </div>
        ) : (
          <div className="card card-soft-primary stack-xs">
            <div className="row-between row-wrap">
              <span className="xs muted ltr-text">CHECKPOINT CLUE · {playerName.toUpperCase()}</span>
              <span
                dir={resolveTextDirection(curObby.englishHint)}
                className={`badge-pill card-soft-amber ${hasArabicChars(curObby.englishHint) ? 'arabic-text' : 'ltr-text'}`}
              >
                {curObby.englishHint}
              </span>
            </div>
            <h2
              dir={resolveTextDirection(curObby.prompt)}
              className={`card-title bidi-auto ${hasArabicChars(curObby.prompt) && !hasLatinChars(curObby.prompt) ? 'arabic-text' : ''}`}
              style={{ margin: 0 }}
            >
              {obbyStageMode === 'TRUE_FALSE'
                ? `True or False: "${tfShownWord}" matches clue "${curObby.englishHint}"`
                : obbyStageMode === 'TYPE'
                ? `${curObby.prompt} (Type it: starts with "${curObby.answer[0]}", ${curObby.answer.length} chars)`
                : obbyStageMode === 'ORDER'
                ? 'Tap the word tiles in natural English order to cross the neon bridge!'
                : renderBidiInline(curObby.prompt)}
            </h2>
          </div>
        )}

        {obbyStageMode === 'SLIDE_BRIEF' ? null : obbyStageMode === 'TRUE_FALSE' ? (
          <div className="grid-2" dir="ltr" key={`obby-tf-${obbyIdx}`}>
            {[
              { label: '✓ True', val: true },
              { label: '✕ False', val: false },
            ].map((choice) => (
              <button
                key={choice.label}
                type="button"
                disabled={paused}
                className="btn btn-outline"
                style={{ minHeight: 56, fontWeight: 800 }}
                onClick={() =>
                  submitObbyResult(
                    choice.val === tfIsTrue,
                    choice.label,
                    tfIsTrue ? 'True' : 'False'
                  )
                }
              >
                {choice.label}
              </button>
            ))}
          </div>
        ) : obbyStageMode === 'TYPE' ? (
          <form
            className="row"
            onSubmit={(e) => {
              e.preventDefault();
              if (paused || !stageTypedInput.trim()) return;
              const ok = normalizeAnswerText(stageTypedInput) === normalizeAnswerText(curObby.answer);
              submitObbyResult(ok, stageTypedInput, curObby.answer);
            }}
          >
            <input
              type="text"
              dir="auto"
              className="field flex-1"
              disabled={paused}
              value={stageTypedInput}
              onChange={(e) => setStageTypedInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing && e.key === 'Enter') e.preventDefault();
              }}
              placeholder={`Type ${curObby.answer.length}-letter word...`}
              aria-label="Type checkpoint answer"
            />
            <button type="submit" className="btn btn-primary" disabled={paused || !stageTypedInput.trim()}>
              Leap! →
            </button>
          </form>
        ) : obbyStageMode === 'ORDER' ? (
          <div className="stack-sm">
            <div className="card card-soft-mint row-wrap" style={{ minHeight: 52, padding: 10 }}>
              {stagePickedTokens.length === 0 ? (
                <span className="xs muted">Tap word pads in order...</span>
              ) : (
                stagePickedTokens.map((pi, pos) => (
                  <button
                    key={`${pi}_${pos}`}
                    type="button"
                    disabled={paused}
                    className="chip selected"
                    onClick={() => setStagePickedTokens((prev) => prev.filter((_, p) => p !== pos))}
                  >
                    {obbyOrderPool[pi]}
                  </button>
                ))
              )}
            </div>
            <div className="row-wrap">
              {obbyOrderPool.map((tok, ti) => {
                const used = stagePickedTokens.includes(ti);
                return (
                  <button
                    key={`${tok}_${ti}`}
                    type="button"
                    disabled={paused || used}
                    className="btn btn-outline btn-sm"
                    style={{ opacity: used ? 0.35 : 1 }}
                    onClick={() => {
                      sfx.playPop();
                      setStagePickedTokens((prev) => [...prev, ti]);
                    }}
                  >
                    {tok}
                  </button>
                );
              })}
            </div>
            <div className="row-between">
              <button type="button" className="btn btn-outline btn-sm" disabled={paused} onClick={() => setStagePickedTokens([])}>
                Reset
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={paused || stagePickedTokens.length === 0}
                onClick={() => {
                  const built = stagePickedTokens.map((i) => obbyOrderPool[i]).join(' ');
                  const expected = (curObby.orderTokens || []).join(' ');
                  submitObbyResult(
                    normalizeAnswerText(built) === normalizeAnswerText(expected),
                    built,
                    expected
                  );
                }}
              >
                Cross Bridge →
              </button>
            </div>
          </div>
        ) : (
          <div className="grid-2" dir="ltr" key={`obby-grid-${obbyIdx}`}>
            {curObby.options.map((opt, idx) => {
              const optIsAr = hasArabicChars(opt);
              return (
                <button
                  key={`obby-${obbyIdx}-${idx}`}
                  type="button"
                  dir="ltr"
                  disabled={paused}
                  className="btn btn-outline"
                  style={{ minHeight: 54, justifyContent: 'space-between', whiteSpace: 'normal' }}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    submitObbyResult(opt === curObby.answer, opt, curObby.answer);
                  }}
                >
                  <span className="badge-pill card-soft-primary mono">{idx + 1}</span>
                  <span
                    dir={resolveTextDirection(opt)}
                    className={`flex-1 ${optIsAr ? 'arabic-text' : 'ltr-text'}`}
                    style={{ textAlign: 'center' }}
                  >
                    {opt}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // ---------------- 2) ROBLOX MURDER MYSTERY 2 ----------------
  if (mode === 'ROBLOX_MM2') {
    const culprit = curMm2.suspects.find((s) => s.isMurderer) || curMm2.suspects[0];
    const mm2BonusIsType = mm2CaseIdx % 2 === 1;
    return (
      <div className="stack-md" data-testid="roblox-mm2-stage">
        <div className="row-between row-wrap">
          <div className="row-wrap">
            <span className="badge-pill card-soft-secondary">
              Round {mm2CaseIdx + 1}/{mm2Deck.length} · 🗺️ {curMm2.mapName}
            </span>
            <button
              type="button"
              className={`chip ${mixedTypes ? 'selected' : ''}`}
              onClick={() => {
                sfx.playClick();
                setMixedTypes((v) => !v);
              }}
            >
              {mixedTypes ? '🎭 Mixed Forensic On' : '🎯 Classic'}
            </button>
          </div>
          <span className="badge-pill card-soft-amber mono">🪙 Coins: {mm2Coins}</span>
          <span className="mono small" style={{ fontWeight: 800 }}>
            {score} pts
          </span>
        </div>

        {/* Specific Crime Map Scenario Briefing */}
        <div className="scenario-briefing-card stack-xs">
          <div className="row-between row-wrap">
            <strong className="small">🗺️ {curMm2.mapName} — Case Scenario Briefing</strong>
            <span className="badge-pill card-soft-primary">{curMm2.caseTime}</span>
          </div>
          <div className="xs muted">📍 Location: {curMm2.caseLocation}</div>
          <div className="small">{curMm2.incidentBrief}</div>
          <div className="xs" style={{ fontWeight: 800, color: 'var(--primary)' }}>
            🎯 Objective: {curMm2.missionObjective}
          </div>
        </div>

        {mixedTypes && mm2AlibiSolvedCase !== mm2CaseIdx && culprit ? (
          <div className="card card-soft-amber stack-xs">
            <div className="row-between row-wrap">
              <span className="badge-pill badge-indigo">
                {mm2BonusIsType ? '⌨️ Forensic Sector Decode (+60 pts)' : '✓✕ Alibi Cross-Check (+60 pts)'}
              </span>
            </div>
            {mm2BonusIsType ? (
              <form
                className="row"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (paused) return;
                  const targetWord = curMm2.mapName.split(' ')[0];
                  if (normalizeAnswerText(stageTypedInput) === normalizeAnswerText(targetWord)) {
                    sfx.playSuccess();
                    setMm2AlibiSolvedCase(mm2CaseIdx);
                    setScore((s) => s + 60);
                    onTaskRecord(true, 60, streak, `Decoded MM2 map cipher (${targetWord})`);
                    toast('+60 Forensic Bonus!', 'info');
                  } else {
                    sfx.playError();
                    toast(`Hint: first word of the map is "${targetWord}"`, 'error');
                  }
                }}
              >
                <input
                  type="text"
                  className="field flex-1"
                  disabled={paused}
                  value={stageTypedInput}
                  onChange={(e) => setStageTypedInput(e.target.value)}
                  placeholder={`Type first word of map (${curMm2.mapName.split(' ')[0][0]}...)`}
                />
                <button type="submit" className="btn btn-primary btn-sm" disabled={paused}>Verify</button>
              </form>
            ) : (
              <div className="stack-xs">
                <span className="small">
                  True or False: &ldquo;{culprit.codename}&rdquo; claims to be Innocent because their clue is clean.
                </span>
                <div className="row">
                  <button
                    type="button"
                    disabled={paused}
                    className="btn btn-outline btn-sm"
                    onClick={() => {
                      if (paused) return;
                      sfx.playError();
                      toast('Scan the clues — there is a hidden weapon!', 'error');
                    }}
                  >
                    ✓ True (Innocent)
                  </button>
                  <button
                    type="button"
                    disabled={paused}
                    className="btn btn-primary btn-sm"
                    onClick={() => {
                      if (paused) return;
                      sfx.playSuccess();
                      setMm2AlibiSolvedCase(mm2CaseIdx);
                      setScore((s) => s + 60);
                      onTaskRecord(true, 60, streak, 'Spotted false MM2 alibi!');
                      toast('Sharp eye! +60 Forensic Bonus!', 'info');
                    }}
                  >
                    ✕ False (Suspicious!)
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : null}

        <div className="stack-xs">
          <span className="xs muted">Tap floating gold $ coins on the map for +25 bonus pts, then scan suspects below!</span>
          <div ref={boxRef} className="arcade-canvas-box" style={{ height: 236, cursor: 'pointer' }}>
            <canvas ref={canvasRef} onClick={handleCanvasTap} />
          </div>
        </div>

        <div className="stack-sm">
          {curMm2.suspects.map((sus) => {
            const scanned = mm2ScannedIds.includes(sus.id);
            const chosen = mm2AccusedId === sus.id;
            return (
              <div
                key={sus.id}
                className={`card stack-xs ${
                  mm2AccusedId
                    ? sus.isMurderer
                      ? 'card-soft-mint'
                      : chosen
                      ? 'card-soft-secondary'
                      : ''
                    : ''
                }`}
              >
                <div className="row-between row-wrap">
                  <div className="row" style={{ gap: 10 }}>
                    <div
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: 6,
                        background: sus.avatarColor,
                        border: '2px solid rgba(255,255,255,0.5)',
                      }}
                    />
                    <div>
                      <strong className="small">{sus.codename}</strong>
                      <div className="xs muted">{sus.roleHint}</div>
                    </div>
                  </div>
                  <div className="row">
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      disabled={paused}
                      onClick={() => {
                        if (paused) return;
                        sfx.playClick();
                        if (!scanned) setMm2ScannedIds((p) => [...p, sus.id]);
                      }}
                    >
                      {scanned ? 'Scanned' : '🔍 Scan Clues'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={paused || Boolean(mm2AccusedId)}
                      onClick={() => {
                        if (paused) return;
                        setMm2AccusedId(sus.id);
                        const nextAttempts = attempts + 1;
                        setAttempts(nextAttempts);
                        if (sus.isMurderer) {
                          playGameSound('answer-correct');
                          const nextStreak = streak + 1;
                          const nextBest = Math.max(bestStreak, nextStreak);
                          const pts = 220;
                          setStreak(nextStreak);
                          setBestStreak(nextBest);
                          setCorrectCount((c) => c + 1);
                          setScore((sc) => sc + pts);
                          onTaskRecord(true, pts, nextStreak, `Sheriff caught ${sus.codename}!`);
                          toast(`Sheriff Victory! ${sus.codename} was the Murderer!`, 'info');
                        } else {
                          playGameSound('answer-wrong');
                          setStreak(0);
                          onTaskRecord(false, 0, 0, `Missed Sheriff shot on ${curMm2.mapName}`);
                          toast(`Oops! ${sus.codename} was Innocent!`, 'error');
                        }
                      }}
                    >
                      🔫 Sheriff Shoot
                    </button>
                  </div>
                </div>
                <div className="xs muted">Alibi: {sus.alibi}</div>
                {scanned ? (
                  <div className="xs" style={{ fontWeight: 800, color: 'var(--secondary)' }}>
                    Lab Clue: {sus.clueFound}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>

        {mm2AccusedId ? (
          <div className="row-between">
            <button
              type="button"
              className="btn btn-outline"
              onClick={() =>
                onFinish('Roblox Murder Mystery 2', score, Math.round((correctCount / Math.max(1, attempts)) * 100), attempts, bestStreak)
              }
            >
              Finish Match
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                if (mm2CaseIdx + 1 >= mm2Deck.length) {
                  onFinish('Roblox Murder Mystery 2', score, Math.round((correctCount / Math.max(1, attempts)) * 100), mm2Deck.length, bestStreak);
                } else {
                  setMm2CaseIdx((i) => i + 1);
                  setMm2ScannedIds([]);
                  setMm2AccusedId(null);
                  setGrabbedCoinIds([]);
                }
              }}
            >
              Next MM2 Map →
            </button>
          </div>
        ) : null}
      </div>
    );
  }

  // ---------------- 3) ROBLOX DOORS ESCAPE ----------------
  const submitDoorResult = (isCorrect: boolean, submittedLabel: string, expectedLabel: string) => {
    if (paused) return;
    const nextAttempts = attempts + 1;
    setAttempts(nextAttempts);
    if (isCorrect) {
      playGameSound('answer-correct');
      const nextStreak = streak + 1;
      const nextBest = Math.max(bestStreak, nextStreak);
      const pts = 110 + (closetSafe ? 25 : 0);
      const nextScore = score + pts;
      const nextCorrect = correctCount + 1;
      setStreak(nextStreak);
      setBestStreak(nextBest);
      setCorrectCount(nextCorrect);
      setScore(nextScore);
      setClosetSafe(false);
      onTaskRecord(true, pts, nextStreak, `Unlocked Door ${curDoor.doorTo}`);

      if (doorIdx + 1 >= doorsDeck.length) {
        onFinish('Roblox Doors Escape', nextScore, Math.round((nextCorrect / nextAttempts) * 100), doorsDeck.length, nextBest);
      } else {
        setDoorIdx((i) => i + 1);
      }
    } else {
      playGameSound('answer-wrong');
      setStreak(0);
      setClosetSafe(false);
      onTaskRecord(false, 0, 0, `Entity ambush at Door ${curDoor.doorTo}`);
      onRecordMistake?.({
        english: expectedLabel,
        arabic: curDoor.clueTitle,
        prompt: curDoor.prompt,
        source: `Roblox Doors (${submittedLabel})`,
      });
      toast(`Wrong door! Expected: ${expectedLabel}`, 'error');
      const rem = doorHearts - 1;
      setDoorHearts(rem);
      if (rem <= 0) {
        onFinish('Roblox Doors Escape', score, Math.round((correctCount / nextAttempts) * 100), nextAttempts, bestStreak);
      }
    }
  };

  const doorTfIsTrue = doorIdx % 2 === 1;
  const doorDistractor = curDoor.options.find((o) => o !== curDoor.answer) || curDoor.options[0];
  const doorTfShown = doorTfIsTrue ? curDoor.answer : doorDistractor;
  const doorScene = STUDIO_MEDIA_PRESETS[(doorIdx + 2) % STUDIO_MEDIA_PRESETS.length];
  const doorModeBadge =
    doorStageMode === 'IMAGE_CLUE'
      ? '🖼️ Visual Hallway'
      : doorStageMode === 'SLIDE_BRIEF'
      ? '🎞️ Entity Guide Slide'
      : doorStageMode === 'TRUE_FALSE'
      ? '✓✕ Twin-Door T/F'
      : doorStageMode === 'TYPE'
      ? '⌨️ Padlock Code'
      : doorStageMode === 'ORDER'
      ? '🧱 Escape Order'
      : '🚪 4-Door Lock';

  const acknowledgeDoorSlide = () => {
    if (paused) return;
    playGameSound('answer-correct');
    const nextScore = score + 35;
    setScore(nextScore);
    setClosetSafe(false);
    onTaskRecord(true, 35, streak, `Reviewed Survival Slide for Door ${curDoor.doorTo}`);
    if (doorIdx + 1 >= doorsDeck.length) {
      onFinish('Roblox Doors Escape', nextScore, Math.round((correctCount / Math.max(1, attempts)) * 100), doorsDeck.length, bestStreak);
    } else {
      setDoorIdx((i) => i + 1);
    }
  };

  return (
    <div className="stack-md" data-testid="roblox-doors-stage">
      <div className="row-between row-wrap">
        <div className="row-wrap">
          <span className="badge-pill card-soft-secondary mono">
            {'❤️'.repeat(Math.max(0, doorHearts))} · Door {curDoor.doorFrom} → {curDoor.doorTo}
          </span>
          <span className="badge-pill badge-indigo">{doorModeBadge}</span>
          <button
            type="button"
            className={`chip ${mixedTypes ? 'selected' : ''}`}
            onClick={() => {
              sfx.playClick();
              setMixedTypes((v) => !v);
            }}
          >
            {mixedTypes ? '🎭 Mixed On' : '🎯 Classic'}
          </button>
        </div>
        <span className="badge-pill card-soft-amber">{curDoor.entityName}</span>
        <span className="mono small" style={{ fontWeight: 800 }}>
          {score} pts · 🔥{streak}x
        </span>
      </div>

      <div ref={boxRef} className="arcade-canvas-box" style={{ height: 236 }}>
        <canvas ref={canvasRef} />
      </div>

      {curDoor.flickerAlert && !closetSafe && doorStageMode !== 'SLIDE_BRIEF' ? (
        <div className="card card-soft-secondary row-between row-wrap">
          <div className="stack-xs" style={{ gap: 2 }}>
            <strong className="small">⚡ Lights Flickering — Entity Approaching!</strong>
            <span className="xs">Hop in the Wardrobe for +30 shield bonus before unlocking the door!</span>
          </div>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={paused}
            onClick={() => {
              if (paused) return;
              sfx.playReveal();
              setClosetSafe(true);
              setScore((s) => s + 30);
              onTaskRecord(true, 30, streak, `Dodged entity in Wardrobe (Door ${curDoor.doorFrom})`);
              toast('🛡️ Hidden safely inside Wardrobe! +30 pts', 'info');
            }}
          >
            🚪 Hide in Wardrobe
          </button>
        </div>
      ) : null}

      {doorStageMode === 'IMAGE_CLUE' ? (
        <div className="arcade-media-banner" data-testid="roblox-doors-image-banner">
          <img src={sanitizeMediaUrl(doorScene.url)} alt={doorScene.label} className="arcade-media-thumb" />
          <div className="stack-xs" style={{ gap: 2 }}>
            <strong className="small">🖼️ Corridor Visual: {doorScene.label}</strong>
            <span className="xs muted">{doorScene.sceneHint}</span>
          </div>
        </div>
      ) : null}

      {doorStageMode === 'SLIDE_BRIEF' ? (
        <div className="quiz-slide-stage" data-testid="roblox-doors-slide">
          <div className="row-between row-wrap">
            <span className="badge-pill badge-indigo">🎞️ Hotel Entity Guide Slide</span>
            <span className="badge-pill card-soft-mint">Safe Room · +35 pts</span>
          </div>
          <h2 className="card-title" style={{ margin: 0 }}>
            {curDoor.entityName} — {curDoor.clueTitle}
          </h2>
          <ul className="quiz-slide-bullets">
            <li>
              <strong>Key Survival Term:</strong> {curDoor.answer}
            </li>
            <li>
              <strong>Corridor Note:</strong> Watch for flickering lights before advancing past Door {curDoor.doorTo}.
            </li>
            <li>
              <strong>Escape Phrase:</strong> {(curDoor.orderTokens || [curDoor.answer]).join(' ')}
            </li>
          </ul>
          <div className="row-between row-wrap">
            <span className="xs muted">Study this hotel survival tip before opening the next door.</span>
            <button type="button" className="btn btn-primary" disabled={paused} onClick={acknowledgeDoorSlide}>
              👍 Got It · Next Door (+35 pts) →
            </button>
          </div>
        </div>
      ) : (
        <div className="card card-soft-primary stack-xs">
          <span className="xs muted ltr-text">{curDoor.clueTitle.toUpperCase()}</span>
          <h2
            dir={resolveTextDirection(curDoor.prompt)}
            className={`card-title bidi-auto ${hasArabicChars(curDoor.prompt) && !hasLatinChars(curDoor.prompt) ? 'arabic-text' : ''}`}
            style={{ margin: 0 }}
          >
            {doorStageMode === 'TRUE_FALSE'
              ? `Dupe Twin-Door Check: Is "${doorTfShown}" the right unlock answer for "${curDoor.clueTitle}"?`
              : doorStageMode === 'TYPE'
              ? `${curDoor.prompt} (Type code: starts with "${curDoor.answer[0]}")`
              : doorStageMode === 'ORDER'
              ? 'Tap the words in right escape sequence to unlock the next door!'
              : renderBidiInline(curDoor.prompt)}
          </h2>
        </div>
      )}

      {doorStageMode === 'SLIDE_BRIEF' ? null : doorStageMode === 'TRUE_FALSE' ? (
        <div className="grid-2" dir="ltr" key={`door-tf-${doorIdx}`}>
          {[
            { label: '✓ True Door', val: true },
            { label: '✕ Dupe / False', val: false },
          ].map((choice) => (
            <button
              key={choice.label}
              type="button"
              disabled={paused}
              className="btn btn-outline"
              style={{ minHeight: 56, fontWeight: 800 }}
              onClick={() =>
                submitDoorResult(
                  choice.val === doorTfIsTrue,
                  choice.label,
                  doorTfIsTrue ? 'True Door' : 'Dupe / False'
                )
              }
            >
              {choice.label}
            </button>
          ))}
        </div>
      ) : doorStageMode === 'TYPE' ? (
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault();
            if (paused || !stageTypedInput.trim()) return;
            const ok = normalizeAnswerText(stageTypedInput) === normalizeAnswerText(curDoor.answer);
            submitDoorResult(ok, stageTypedInput, curDoor.answer);
          }}
        >
          <input
            type="text"
            dir="auto"
            className="field flex-1"
            disabled={paused}
            value={stageTypedInput}
            onChange={(e) => setStageTypedInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing && e.key === 'Enter') e.preventDefault();
            }}
            placeholder={`Type keypad unlock (${curDoor.answer.length} chars)...`}
            aria-label="Type door padlock code"
          />
          <button type="submit" className="btn btn-primary" disabled={paused || !stageTypedInput.trim()}>
            Unlock →
          </button>
        </form>
      ) : doorStageMode === 'ORDER' ? (
        <div className="stack-sm">
          <div className="card card-soft-mint row-wrap" style={{ minHeight: 52, padding: 10 }}>
            {stagePickedTokens.length === 0 ? (
              <span className="xs muted">Tap key words in order...</span>
            ) : (
              stagePickedTokens.map((pi, pos) => (
                <button
                  key={`${pi}_${pos}`}
                  type="button"
                  disabled={paused}
                  className="chip selected"
                  onClick={() => setStagePickedTokens((prev) => prev.filter((_, p) => p !== pos))}
                >
                  {doorOrderPool[pi]}
                </button>
              ))
            )}
          </div>
          <div className="row-wrap">
            {doorOrderPool.map((tok, ti) => {
              const used = stagePickedTokens.includes(ti);
              return (
                <button
                  key={`${tok}_${ti}`}
                  type="button"
                  disabled={paused || used}
                  className="btn btn-outline btn-sm"
                  style={{ opacity: used ? 0.35 : 1 }}
                  onClick={() => {
                    sfx.playPop();
                    setStagePickedTokens((prev) => [...prev, ti]);
                  }}
                >
                  {tok}
                </button>
              );
            })}
          </div>
          <div className="row-between">
            <button type="button" className="btn btn-outline btn-sm" disabled={paused} onClick={() => setStagePickedTokens([])}>
              Reset
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={paused || stagePickedTokens.length === 0}
              onClick={() => {
                const built = stagePickedTokens.map((i) => doorOrderPool[i]).join(' ');
                const expected = (curDoor.orderTokens || []).join(' ');
                submitDoorResult(
                  normalizeAnswerText(built) === normalizeAnswerText(expected),
                  built,
                  expected
                );
              }}
            >
              Open Door →
            </button>
          </div>
        </div>
      ) : (
        <div className="grid-2" dir="ltr" key={`door-grid-${doorIdx}`}>
          {curDoor.options.map((opt, idx) => {
            const optIsAr = hasArabicChars(opt);
            return (
              <button
                key={`door-${doorIdx}-${idx}`}
                type="button"
                dir="ltr"
                disabled={paused}
                className="btn btn-outline"
                style={{ minHeight: 54, justifyContent: 'space-between', whiteSpace: 'normal' }}
                onClick={(e) => {
                  e.currentTarget.blur();
                  submitDoorResult(opt === curDoor.answer, opt, curDoor.answer);
                }}
              >
                <span className="badge-pill card-soft-primary mono">{idx + 1}</span>
                <span
                  dir={resolveTextDirection(opt)}
                  className={`flex-1 ${optIsAr ? 'arabic-text' : 'ltr-text'}`}
                  style={{ textAlign: 'center' }}
                >
                  {opt}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
