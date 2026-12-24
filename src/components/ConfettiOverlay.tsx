import React, { useEffect, useRef } from 'react';
import {
  ConfettiBurstRing,
  ConfettiParticle,
  ConfettiPreset,
  createConfettiBurst,
  createConfettiRings,
  stepConfettiParticles,
  stepConfettiRings,
} from '../utils/confetti';

const MAX_ACTIVE_PARTICLES = 340;
const MAX_ACTIVE_RINGS = 6;

function isReducedEffectsEnabled(): boolean {
  if (typeof document !== 'undefined' && document.documentElement.classList.contains('reduce-effects')) {
    return true;
  }
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    return true;
  }
  return false;
}

function drawFourPointStar(ctx: CanvasRenderingContext2D, radius: number, innerRatio = 0.42) {
  const inner = radius * innerRatio;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4;
    const r = i % 2 === 0 ? radius : inner;
    const px = Math.cos(angle) * r;
    const py = Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
}

function drawTriangle(ctx: CanvasRenderingContext2D, size: number) {
  const h = size * 0.86;
  ctx.beginPath();
  ctx.moveTo(0, -h * 0.58);
  ctx.lineTo(size * 0.56, h * 0.42);
  ctx.lineTo(-size * 0.56, h * 0.42);
  ctx.closePath();
  ctx.fill();
}

export const ConfettiOverlay: React.FC<{
  trigger: number;
  preset?: ConfettiPreset;
}> = ({ trigger, preset = 'STANDARD' }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const particlesRef = useRef<ConfettiParticle[]>([]);
  const ringsRef = useRef<ConfettiBurstRing[]>([]);
  const rafRef = useRef<number | null>(null);
  const lastTsRef = useRef<number>(0);

  useEffect(() => {
    const syncCanvasSize = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = window.innerWidth;
      const h = window.innerHeight;
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
    };

    syncCanvasSize();
    window.addEventListener('resize', syncCanvasSize);
    return () => {
      window.removeEventListener('resize', syncCanvasSize);
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      particlesRef.current = [];
      ringsRef.current = [];
    };
  }, []);

  useEffect(() => {
    if (!trigger) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (isReducedEffectsEnabled()) {
      particlesRef.current = [];
      ringsRef.current = [];
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = window.innerWidth;
    const height = window.innerHeight;
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
    }

    const burst = createConfettiBurst(width, height, preset);
    const combined = [...particlesRef.current, ...burst];
    particlesRef.current =
      combined.length > MAX_ACTIVE_PARTICLES
        ? combined.slice(combined.length - MAX_ACTIVE_PARTICLES)
        : combined;

    const newRings = createConfettiRings(width, height, preset);
    if (newRings.length > 0) {
      const combinedRings = [...ringsRef.current, ...newRings];
      ringsRef.current =
        combinedRings.length > MAX_ACTIVE_RINGS
          ? combinedRings.slice(combinedRings.length - MAX_ACTIVE_RINGS)
          : combinedRings;
    }

    if (rafRef.current !== null) return;

    lastTsRef.current = performance.now();
    const tick = (now: number) => {
      const c = canvasRef.current;
      const context = c?.getContext('2d');
      if (!c || !context || isReducedEffectsEnabled()) {
        particlesRef.current = [];
        ringsRef.current = [];
        if (c && context) context.clearRect(0, 0, c.width, c.height);
        rafRef.current = null;
        return;
      }

      const dtMs = now - lastTsRef.current;
      lastTsRef.current = now;

      const curDpr = Math.min(window.devicePixelRatio || 1, 2);
      const viewW = window.innerWidth;
      const viewH = window.innerHeight;

      particlesRef.current = stepConfettiParticles(particlesRef.current, viewW, viewH, dtMs);
      ringsRef.current = stepConfettiRings(ringsRef.current, dtMs);

      context.setTransform(1, 0, 0, 1, 0, 0);
      context.clearRect(0, 0, c.width, c.height);
      context.setTransform(curDpr, 0, 0, curDpr, 0, 0);

      // Draw expanding celebratory shockwave rings behind particles
      for (const r of ringsRef.current) {
        if (r.delayMs && r.delayMs > 0) continue;
        context.save();
        context.globalAlpha = r.alpha;
        context.strokeStyle = r.color;
        context.lineWidth = r.lineWidth;
        context.beginPath();
        context.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
        context.stroke();
        context.restore();
      }

      for (const p of particlesRef.current) {
        if (p.delayMs && p.delayMs > 0) continue;
        context.save();
        context.globalAlpha = p.alpha;
        context.translate(p.x, p.y);
        context.rotate(p.rot);
        const tilt = Math.cos(p.flutterPhase);
        const tiltScale = p.shape === 'circle' ? 1 : Math.max(0.22, Math.abs(tilt));
        context.scale(1, tiltScale);

        // Metallic foil glint when shimmering piece faces light
        const isGlinting = p.isShimmer && Math.abs(tilt) > 0.88;
        context.fillStyle = isGlinting ? '#FFFFFF' : p.color;

        if (p.shape === 'circle') {
          context.beginPath();
          context.arc(0, 0, p.size * 0.36, 0, Math.PI * 2);
          context.fill();
        } else if (p.shape === 'sparkle') {
          const pulse = 0.88 + Math.abs(Math.sin(p.flutterPhase * 1.4)) * 0.32;
          context.fillStyle = p.color;
          drawFourPointStar(context, p.size * 0.72 * pulse, 0.24);
          context.fillStyle = '#FFFFFF';
          drawFourPointStar(context, p.size * 0.36 * pulse, 0.28);
        } else if (p.shape === 'star') {
          drawFourPointStar(context, p.size * 0.56);
        } else if (p.shape === 'triangle') {
          drawTriangle(context, p.size * 0.92);
        } else if (p.shape === 'ribbon') {
          context.fillRect(-p.size * 0.76, -p.size * 0.16, p.size * 1.52, p.size * 0.32);
        } else {
          context.fillRect(-p.size * 0.5, (-p.size * p.aspect) / 2, p.size, p.size * p.aspect);
        }
        context.restore();
      }

      if (particlesRef.current.length > 0 || ringsRef.current.length > 0) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        context.setTransform(1, 0, 0, 1, 0, 0);
        context.clearRect(0, 0, c.width, c.height);
        rafRef.current = null;
      }
    };

    rafRef.current = requestAnimationFrame(tick);
  }, [preset, trigger]);

  return (
    <canvas
      ref={canvasRef}
      className="confetti-layer"
      aria-hidden="true"
      data-testid="confetti-canvas"
    />
  );
};
