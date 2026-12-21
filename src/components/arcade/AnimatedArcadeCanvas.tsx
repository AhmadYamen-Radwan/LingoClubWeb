import React, { useEffect, useRef } from 'react';

export interface CanvasWave {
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

export interface AnimatedArcadeCanvasProps {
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
}

// Reusable 60FPS Animated Canvas Stage for Balloon Pop, Meteor Defense (EN/AR), Rocket Race, and Galaxy Runner
export const AnimatedArcadeCanvas: React.FC<AnimatedArcadeCanvasProps> = ({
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
    <div
      ref={boxRef}
      className="arcade-canvas-box"
      style={{ height: 232, cursor: kind === 'BALLOON' || kind === 'AR_RUNNER' ? 'pointer' : 'default' }}
    >
      <canvas ref={canvasRef} onClick={handleClick} data-testid={`arcade-canvas-${kind.toLowerCase()}`} />
    </div>
  );
};
