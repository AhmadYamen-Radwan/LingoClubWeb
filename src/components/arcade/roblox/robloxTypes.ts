import React from 'react';
import { DifficultyLevel } from '../../../types';
import { hasArabicChars, hasLatinChars } from '../../../utils/gameLogic';

export type RobloxModeId = 'ROBLOX_OBBY' | 'ROBLOX_MM2' | 'ROBLOX_DOORS';

export interface RobloxSfx {
  playClick: () => void;
  playSuccess: () => void;
  playError: () => void;
  playPop: () => void;
  playReveal: () => void;
}

export interface RobloxStageProps {
  mode: RobloxModeId;
  difficulty: DifficultyLevel;
  playerName: string;
  isArabic?: boolean;
  onTaskRecord: (correct: boolean, pointsDelta: number, streak: number, eventLabel: string) => void;
  onRecordMistake?: (mistake: { english: string; arabic: string; prompt: string; source: string }) => void;
  onFinish: (title: string, finalScore: number, accuracyPct: number, tasksTotal: number, bestStreak: number) => void;
  sfx: RobloxSfx;
  toast: (msg: string, kind?: 'info' | 'badge' | 'error') => void;
}

export interface ObbyChallenge {
  stageNum: number;
  zoneName: string;
  prompt: string;
  englishHint: string;
  options: string[];
  answer: string;
}

export interface Mm2MapCase {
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

export interface DoorsRoomPrompt {
  doorFrom: number;
  doorTo: number;
  flickerAlert: boolean;
  entityName: string;
  clueTitle: string;
  prompt: string;
  options: string[];
  answer: string;
}

export function renderBidiInline(text: string): React.ReactNode {
  const mixed = hasArabicChars(text) && hasLatinChars(text);
  if (!mixed) return text;
  return text
    .split(/([\u0600-\u06FF][\u0600-\u06FF\s/،؟!.]*[\u0600-\u06FF]|[\u0600-\u06FF])/)
    .map((part, idx) => {
      if (!part) return null;
      if (hasArabicChars(part)) {
        return React.createElement(
          'bdi',
          {
            key: idx,
            dir: 'rtl',
            className: 'arabic-text',
            style: { fontSize: 'inherit', lineHeight: 'inherit' },
          },
          part
        );
      }
      return React.createElement(React.Fragment, { key: idx }, part);
    });
}

export function useRobloxCanvasLoop(
  canvasRef: React.RefObject<HTMLCanvasElement | null>,
  boxRef: React.RefObject<HTMLDivElement | null>,
  drawFrame: (ctx: CanvasRenderingContext2D, w: number, h: number, now: number) => void,
  deps: React.DependencyList
): void {
  React.useEffect(() => {
    const canvas = canvasRef.current;
    const box = boxRef.current;
    if (!canvas || !box) return;
    let raf = 0;
    let inView = true;

    const isPaused = () =>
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
      ctx.save();
      ctx.scale(dpr, dpr);
      drawFrame(ctx, w, h, now);
      ctx.restore();
    };

    const loop = (now: number) => {
      draw(now);
      if (!isPaused()) {
        raf = requestAnimationFrame(loop);
      }
    };

    const scheduleNext = () => {
      cancelAnimationFrame(raf);
      if (isPaused()) {
        draw(0);
        return;
      }
      raf = requestAnimationFrame(loop);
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
