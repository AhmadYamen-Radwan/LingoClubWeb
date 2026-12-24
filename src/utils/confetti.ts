import { QuizQuestion, RevealStandingEntry, RoomStatus } from '../types';
import { isPollQuestion, isSlideQuestion } from './quizLogic';

export type ConfettiPreset = 'STANDARD' | 'QUIZ_WIN' | 'MILESTONE' | 'STREAK' | 'LEVEL_UP';
export type ConfettiShape = 'rect' | 'ribbon' | 'circle' | 'star' | 'triangle' | 'sparkle';

export interface ConfettiParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  aspect: number;
  color: string;
  rot: number;
  vRot: number;
  flutterPhase: number;
  flutterSpeed: number;
  gravity: number;
  drag: number;
  shape: ConfettiShape;
  alpha: number;
  ageMs: number;
  maxLifeMs: number;
  delayMs?: number;
  isShimmer?: boolean;
}

export interface ConfettiBurstRing {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  lineWidth: number;
  alpha: number;
  ageMs: number;
  maxLifeMs: number;
  delayMs?: number;
}

const STANDARD_COLORS = ['#563AE4', '#FF5A5F', '#0E9F6E', '#F59E0B', '#1368CE', '#EC4899'];
const QUIZ_WIN_COLORS = ['#563AE4', '#0E9F6E', '#F59E0B', '#1368CE', '#FF5A5F', '#8B5CF6'];
const MILESTONE_COLORS = ['#F59E0B', '#FBBF24', '#FDE68A', '#0E9F6E', '#563AE4', '#FF5A5F'];
const STREAK_COLORS = ['#F97316', '#F59E0B', '#FDE047', '#EF4444', '#8B5CF6', '#10B981'];
const LEVEL_UP_COLORS = ['#FDE047', '#F59E0B', '#A855F7', '#563AE4', '#38BDF8', '#34D399'];

const SHAPES: ConfettiShape[] = ['rect', 'ribbon', 'circle', 'star', 'triangle', 'sparkle'];

function pickFrom<T>(arr: readonly T[], rng: () => number): T {
  const idx = Math.min(arr.length - 1, Math.max(0, Math.floor(rng() * arr.length)));
  return arr[idx];
}

function makeParticle(params: {
  x: number;
  y: number;
  vx: number;
  vy: number;
  colors: readonly string[];
  minSize?: number;
  maxSize?: number;
  gravity?: number;
  drag?: number;
  maxLifeMs?: number;
  delayMs?: number;
  shimmerChance?: number;
  preferredShapes?: readonly ConfettiShape[];
  rng: () => number;
}): ConfettiParticle {
  const {
    x,
    y,
    vx,
    vy,
    colors,
    minSize = 6,
    maxSize = 13,
    gravity = 0.24,
    drag = 0.985,
    maxLifeMs = 2600,
    delayMs = 0,
    shimmerChance = 0.28,
    preferredShapes = SHAPES,
    rng,
  } = params;
  const shape = pickFrom(preferredShapes, rng);
  return {
    x,
    y,
    vx,
    vy,
    size: minSize + rng() * (maxSize - minSize),
    aspect: shape === 'ribbon' ? 0.36 : shape === 'triangle' ? 0.88 : 0.65,
    color: pickFrom(colors, rng),
    rot: rng() * Math.PI * 2,
    vRot: (rng() - 0.5) * 0.24,
    flutterPhase: rng() * Math.PI * 2,
    flutterSpeed: 0.1 + rng() * 0.18,
    gravity,
    drag,
    shape,
    alpha: 1,
    ageMs: 0,
    maxLifeMs: maxLifeMs + (rng() - 0.5) * 450,
    delayMs,
    isShimmer: shape === 'sparkle' || rng() < shimmerChance,
  };
}

/**
 * Generates radial shockwave rings that expand briefly behind celebratory bursts.
 */
export function createConfettiRings(
  width: number,
  height: number,
  preset: ConfettiPreset = 'STANDARD'
): ConfettiBurstRing[] {
  const safeW = Math.max(320, width);
  const safeH = Math.max(320, height);
  const baseRadius = Math.min(safeW, safeH) * 0.34;

  if (preset === 'LEVEL_UP') {
    return [
      {
        x: safeW * 0.5,
        y: safeH * 0.36,
        radius: 18,
        maxRadius: baseRadius * 1.45,
        color: '#FDE047',
        lineWidth: 6,
        alpha: 0.72,
        ageMs: 0,
        maxLifeMs: 680,
        delayMs: 0,
      },
      {
        x: safeW * 0.5,
        y: safeH * 0.36,
        radius: 12,
        maxRadius: baseRadius * 1.15,
        color: '#A855F7',
        lineWidth: 4,
        alpha: 0.62,
        ageMs: 0,
        maxLifeMs: 620,
        delayMs: 140,
      },
    ];
  }

  if (preset === 'MILESTONE') {
    return [
      {
        x: safeW * 0.5,
        y: safeH * 0.32,
        radius: 14,
        maxRadius: baseRadius * 1.25,
        color: '#FBBF24',
        lineWidth: 5,
        alpha: 0.64,
        ageMs: 0,
        maxLifeMs: 560,
        delayMs: 0,
      },
    ];
  }

  if (preset === 'STREAK') {
    return [
      {
        x: safeW * 0.5,
        y: safeH * 0.42,
        radius: 14,
        maxRadius: baseRadius * 0.95,
        color: '#F97316',
        lineWidth: 4,
        alpha: 0.55,
        ageMs: 0,
        maxLifeMs: 480,
        delayMs: 0,
      },
    ];
  }

  return [];
}

/**
 * Advances burst shockwave rings and filters expired entries.
 */
export function stepConfettiRings(rings: ConfettiBurstRing[], dtMs: number): ConfettiBurstRing[] {
  const clampedDt = Math.min(48, Math.max(4, dtMs));
  const next: ConfettiBurstRing[] = [];
  for (const r of rings) {
    if (r.delayMs && r.delayMs > 0) {
      next.push({ ...r, delayMs: Math.max(0, r.delayMs - clampedDt) });
      continue;
    }
    const ageMs = r.ageMs + clampedDt;
    if (ageMs >= r.maxLifeMs) continue;
    const progress = ageMs / r.maxLifeMs;
    const eased = 1 - Math.pow(1 - progress, 3);
    next.push({
      ...r,
      ageMs,
      radius: 14 + (r.maxRadius - 14) * eased,
      alpha: Math.max(0, (1 - progress) * 0.7),
      lineWidth: Math.max(1, r.lineWidth * (1 - progress * 0.72)),
    });
  }
  return next;
}

/**
 * Generates an expressive burst of confetti particles tailored to the celebration kind.
 * Uses corner upward cannons, crown bursts, metallic shimmer, and staggered dual-waves.
 */
export function createConfettiBurst(
  width: number,
  height: number,
  preset: ConfettiPreset = 'STANDARD',
  rng: () => number = Math.random
): ConfettiParticle[] {
  const safeW = Math.max(320, width);
  const safeH = Math.max(320, height);
  const particles: ConfettiParticle[] = [];

  if (preset === 'LEVEL_UP') {
    const sideCount = 38;
    // Wave 1: dual golden/violet cannons
    for (let i = 0; i < sideCount; i++) {
      const speed = 11 + rng() * 9.5;
      const angle = -Math.PI * (0.25 + rng() * 0.18);
      particles.push(
        makeParticle({
          x: safeW * (0.04 + rng() * 0.08),
          y: safeH * (0.76 + rng() * 0.16),
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          colors: LEVEL_UP_COLORS,
          minSize: 7,
          maxSize: 15,
          gravity: 0.22,
          drag: 0.982,
          maxLifeMs: 3000,
          shimmerChance: 0.5,
          rng,
        })
      );
    }
    for (let i = 0; i < sideCount; i++) {
      const speed = 11 + rng() * 9.5;
      const angle = -Math.PI * (0.57 + rng() * 0.18);
      particles.push(
        makeParticle({
          x: safeW * (0.88 + rng() * 0.08),
          y: safeH * (0.76 + rng() * 0.16),
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          colors: LEVEL_UP_COLORS,
          minSize: 7,
          maxSize: 15,
          gravity: 0.22,
          drag: 0.982,
          maxLifeMs: 3000,
          shimmerChance: 0.5,
          rng,
        })
      );
    }
    // Wave 1: radiant center nova
    for (let i = 0; i < 34; i++) {
      const angle = rng() * Math.PI * 2;
      const speed = 5.5 + rng() * 10;
      particles.push(
        makeParticle({
          x: safeW * 0.5,
          y: safeH * 0.36,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 2.5,
          colors: LEVEL_UP_COLORS,
          minSize: 7,
          maxSize: 14,
          gravity: 0.18,
          drag: 0.98,
          maxLifeMs: 2600,
          shimmerChance: 0.65,
          preferredShapes: ['sparkle', 'star', 'ribbon', 'circle'],
          rng,
        })
      );
    }
    // Wave 2: delayed golden star shower
    for (let i = 0; i < 20; i++) {
      particles.push(
        makeParticle({
          x: safeW * (0.15 + rng() * 0.7),
          y: -18 - rng() * 70,
          vx: (rng() - 0.5) * 4,
          vy: 2.5 + rng() * 4,
          colors: LEVEL_UP_COLORS,
          minSize: 7,
          maxSize: 13,
          gravity: 0.14,
          drag: 0.988,
          maxLifeMs: 2800,
          delayMs: 240 + Math.round(rng() * 180),
          shimmerChance: 0.75,
          preferredShapes: ['sparkle', 'star', 'ribbon'],
          rng,
        })
      );
    }
    return particles;
  }

  if (preset === 'STREAK') {
    // Energetic central flame-gold fountain + side sparkles
    for (let i = 0; i < 56; i++) {
      const angle = -Math.PI * (0.2 + rng() * 0.6);
      const speed = 8.5 + rng() * 9;
      particles.push(
        makeParticle({
          x: safeW * (0.38 + rng() * 0.24),
          y: safeH * (0.58 + rng() * 0.12),
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          colors: STREAK_COLORS,
          minSize: 6,
          maxSize: 14,
          gravity: 0.23,
          drag: 0.983,
          maxLifeMs: 2400,
          shimmerChance: 0.45,
          preferredShapes: ['sparkle', 'star', 'triangle', 'ribbon'],
          rng,
        })
      );
    }
    for (let i = 0; i < 32; i++) {
      const fromLeft = i % 2 === 0;
      const angle = fromLeft ? -Math.PI * (0.24 + rng() * 0.18) : -Math.PI * (0.58 + rng() * 0.18);
      const speed = 8 + rng() * 7;
      particles.push(
        makeParticle({
          x: fromLeft ? safeW * 0.12 : safeW * 0.88,
          y: safeH * 0.72,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          colors: STREAK_COLORS,
          minSize: 6,
          maxSize: 12,
          gravity: 0.22,
          drag: 0.984,
          maxLifeMs: 2350,
          delayMs: 120,
          shimmerChance: 0.5,
          rng,
        })
      );
    }
    return particles;
  }

  if (preset === 'MILESTONE') {
    const sideCount = 34;
    // Left upward cannon
    for (let i = 0; i < sideCount; i++) {
      const speed = 10 + rng() * 9;
      const angle = -Math.PI * (0.28 + rng() * 0.16);
      particles.push(
        makeParticle({
          x: safeW * (0.04 + rng() * 0.08),
          y: safeH * (0.72 + rng() * 0.16),
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          colors: MILESTONE_COLORS,
          minSize: 7,
          maxSize: 14,
          gravity: 0.23,
          drag: 0.982,
          maxLifeMs: 2800,
          delayMs: i >= 22 ? 220 : 0,
          shimmerChance: 0.45,
          rng,
        })
      );
    }
    // Right upward cannon
    for (let i = 0; i < sideCount; i++) {
      const speed = 10 + rng() * 9;
      const angle = -Math.PI * (0.56 + rng() * 0.16);
      particles.push(
        makeParticle({
          x: safeW * (0.88 + rng() * 0.08),
          y: safeH * (0.72 + rng() * 0.16),
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          colors: MILESTONE_COLORS,
          minSize: 7,
          maxSize: 14,
          gravity: 0.23,
          drag: 0.982,
          maxLifeMs: 2800,
          delayMs: i >= 22 ? 220 : 0,
          shimmerChance: 0.45,
          rng,
        })
      );
    }
    // Center crown burst
    for (let i = 0; i < 32; i++) {
      const angle = -Math.PI * (0.15 + rng() * 0.7);
      const speed = 5 + rng() * 9;
      particles.push(
        makeParticle({
          x: safeW * (0.35 + rng() * 0.3),
          y: safeH * (0.22 + rng() * 0.14),
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 1.5,
          colors: MILESTONE_COLORS,
          minSize: 6,
          maxSize: 13,
          gravity: 0.2,
          drag: 0.984,
          maxLifeMs: 2650,
          shimmerChance: 0.6,
          preferredShapes: ['sparkle', 'star', 'ribbon', 'circle', 'triangle'],
          rng,
        })
      );
    }
    return particles;
  }

  if (preset === 'QUIZ_WIN') {
    const cannonCount = 26;
    // Left cannon
    for (let i = 0; i < cannonCount; i++) {
      const speed = 9 + rng() * 8.5;
      const angle = -Math.PI * (0.26 + rng() * 0.18);
      particles.push(
        makeParticle({
          x: safeW * (0.05 + rng() * 0.08),
          y: safeH * (0.76 + rng() * 0.14),
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          colors: QUIZ_WIN_COLORS,
          minSize: 6,
          maxSize: 13,
          gravity: 0.24,
          drag: 0.982,
          maxLifeMs: 2500,
          shimmerChance: 0.35,
          rng,
        })
      );
    }
    // Right cannon
    for (let i = 0; i < cannonCount; i++) {
      const speed = 9 + rng() * 8.5;
      const angle = -Math.PI * (0.56 + rng() * 0.18);
      particles.push(
        makeParticle({
          x: safeW * (0.87 + rng() * 0.08),
          y: safeH * (0.76 + rng() * 0.14),
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          colors: QUIZ_WIN_COLORS,
          minSize: 6,
          maxSize: 13,
          gravity: 0.24,
          drag: 0.982,
          maxLifeMs: 2500,
          shimmerChance: 0.35,
          rng,
        })
      );
    }
    // Top shower accent
    for (let i = 0; i < 24; i++) {
      particles.push(
        makeParticle({
          x: rng() * safeW,
          y: -14 - rng() * 90,
          vx: (rng() - 0.5) * 4.5,
          vy: 2.5 + rng() * 4.5,
          colors: QUIZ_WIN_COLORS,
          minSize: 6,
          maxSize: 12,
          gravity: 0.16,
          drag: 0.988,
          maxLifeMs: 2450,
          shimmerChance: 0.4,
          rng,
        })
      );
    }
    return particles;
  }

  // STANDARD festive burst
  for (let i = 0; i < 64; i++) {
    const isTopShower = i < 40;
    particles.push(
      makeParticle({
        x: isTopShower ? rng() * safeW : safeW * (0.2 + rng() * 0.6),
        y: isTopShower ? -16 - rng() * 110 : safeH * (0.38 + rng() * 0.16),
        vx: (rng() - 0.5) * (isTopShower ? 5 : 10),
        vy: isTopShower ? 2.8 + rng() * 4.8 : -(4 + rng() * 7),
        colors: STANDARD_COLORS,
        gravity: isTopShower ? 0.16 : 0.22,
        drag: 0.986,
        maxLifeMs: 2300,
        shimmerChance: 0.25,
        rng,
      })
    );
  }
  return particles;
}

/**
 * Advances confetti particles by elapsed frame time (normalized to 60fps steps)
 * and filters out expired or offscreen particles. Delayed wave particles wait cleanly.
 */
export function stepConfettiParticles(
  particles: ConfettiParticle[],
  width: number,
  height: number,
  dtMs: number
): ConfettiParticle[] {
  const clampedDt = Math.min(48, Math.max(4, dtMs));
  const stepScale = clampedDt / 16.6667;
  const next: ConfettiParticle[] = [];

  for (const p of particles) {
    if (p.delayMs && p.delayMs > 0) {
      next.push({ ...p, delayMs: Math.max(0, p.delayMs - clampedDt) });
      continue;
    }

    const ageMs = p.ageMs + clampedDt;
    if (ageMs >= p.maxLifeMs) continue;

    const dragFactor = Math.pow(p.drag, stepScale);
    const vx = p.vx * dragFactor + Math.sin(p.flutterPhase) * 0.08 * stepScale;
    const vy = p.vy * dragFactor + p.gravity * stepScale;
    const x = p.x + vx * stepScale;
    const y = p.y + vy * stepScale;
    const rot = p.rot + p.vRot * stepScale;
    const flutterPhase = p.flutterPhase + p.flutterSpeed * stepScale;

    if (y > height + 48 || x < -60 || x > width + 60) continue;

    const lifeProgress = ageMs / p.maxLifeMs;
    const alpha = lifeProgress > 0.72 ? Math.max(0, 1 - (lifeProgress - 0.72) / 0.28) : 1;

    next.push({
      ...p,
      x,
      y,
      vx,
      vy,
      rot,
      flutterPhase,
      ageMs,
      alpha,
    });
  }
  return next;
}

export function shouldCelebrateSoloQuizAction(params: {
  isCorrect: boolean;
  isPoll?: boolean;
  isSlide?: boolean;
  isQuizComplete?: boolean;
}): ConfettiPreset | null {
  if (params.isQuizComplete) return 'MILESTONE';
  if (params.isSlide || params.isPoll) return null;
  return params.isCorrect ? 'QUIZ_WIN' : null;
}

export function shouldCelebrateSpeakingTurn(params: {
  totalScore: number;
  pronunciationScore: number;
  matchedCount: number;
  milestoneGoal: number;
}): ConfettiPreset | null {
  if (
    params.matchedCount >= Math.max(1, params.milestoneGoal) ||
    params.pronunciationScore >= 85 ||
    params.totalScore >= 70
  ) {
    return 'MILESTONE';
  }
  return null;
}

export function shouldCelebrateLiveQuizRound(params: {
  roomCode: string;
  status: RoomStatus | string | undefined;
  questionIndex: number;
  question?: QuizQuestion;
  revealStandings: RevealStandingEntry[];
  isHost: boolean;
  amIJoinedPlayer: boolean;
  currentUid: string;
  celebratedKeys: Set<string>;
}): ConfettiPreset | null {
  const {
    roomCode,
    status,
    questionIndex,
    question,
    revealStandings,
    isHost,
    amIJoinedPlayer,
    currentUid,
    celebratedKeys,
  } = params;

  if (!roomCode) return null;

  if (status === RoomStatus.PODIUM) {
    const key = `PODIUM:${roomCode}`;
    if (celebratedKeys.has(key)) return null;
    celebratedKeys.add(key);
    return 'MILESTONE';
  }

  if (status === RoomStatus.REVEAL) {
    if (question && (isSlideQuestion(question) || isPollQuestion(question))) {
      return null;
    }
    const key = `REVEAL:${roomCode}:${questionIndex}`;
    if (celebratedKeys.has(key)) return null;
    celebratedKeys.add(key);

    if (!isHost || amIJoinedPlayer) {
      const myStanding = revealStandings.find((s) => s.playerUid === currentUid);
      if (
        myStanding &&
        ((myStanding.answeredThisQuestion && myStanding.lastAnswerCorrect) ||
          (myStanding.rank === 1 && myStanding.score > 0))
      ) {
        return 'QUIZ_WIN';
      }
      return null;
    }

    if (revealStandings.some((s) => s.answeredThisQuestion && s.lastAnswerCorrect)) {
      return 'QUIZ_WIN';
    }
  }

  return null;
}
