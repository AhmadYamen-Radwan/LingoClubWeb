import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import confetti, { CreateTypes } from 'canvas-confetti';
import {
  RewardAnimationVariant,
  RewardEvent,
  buildRewardEvent,
  computeConfettiBurstFrames,
  resolveRewardBannerCopy,
  shouldSuppressConfettiMotion,
} from '../utils/rewardAnimation';
import { hapticsManager } from '../hooks/useHaptics';

export interface RewardAnimationProps {
  /** Incrementing numeric trigger (plays whenever > 0 changes) */
  trigger?: number;
  /** Optional boolean trigger (plays on transition to true) */
  active?: boolean;
  /** Optional rich reward event object (overrides individual copy props when present) */
  event?: RewardEvent | null;
  variant?: RewardAnimationVariant;
  title?: string;
  arTitle?: string;
  subtitle?: string;
  arSubtitle?: string;
  xp?: number;
  icon?: string;
  durationMs?: number;
  showBanner?: boolean;
  compact?: boolean;
  lang?: 'en' | 'ar';
  disableHaptics?: boolean;
  onDismiss?: () => void;
  onComplete?: () => void;
}

export const RewardAnimation: React.FC<RewardAnimationProps> = ({
  trigger = 0,
  active,
  event = null,
  variant = 'lesson',
  title,
  arTitle,
  subtitle,
  arSubtitle,
  xp,
  icon,
  durationMs,
  showBanner,
  compact = false,
  lang,
  disableHaptics = false,
  onDismiss,
  onComplete,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const confettiInstanceRef = useRef<CreateTypes | null>(null);
  const burstTimersRef = useRef<number[]>([]);
  const bannerTimerRef = useRef<number | null>(null);
  const prevActiveRef = useRef<boolean>(false);
  const lastFiredKeyRef = useRef<string>('');

  const [visibleReward, setVisibleReward] = useState<RewardEvent | null>(null);

  const resolvedLang: 'en' | 'ar' = useMemo(() => {
    if (lang === 'ar' || lang === 'en') return lang;
    if (typeof document !== 'undefined' && document.documentElement.lang === 'ar') {
      return 'ar';
    }
    return 'en';
  }, [lang]);

  const clearBurstTimers = useCallback(() => {
    burstTimersRef.current.forEach((id) => window.clearTimeout(id));
    burstTimersRef.current = [];
  }, []);

  const clearScheduledTimers = useCallback(() => {
    clearBurstTimers();
    if (bannerTimerRef.current !== null) {
      window.clearTimeout(bannerTimerRef.current);
      bannerTimerRef.current = null;
    }
  }, [clearBurstTimers]);

  const dismissBanner = useCallback(() => {
    if (bannerTimerRef.current !== null) {
      window.clearTimeout(bannerTimerRef.current);
      bannerTimerRef.current = null;
    }
    setVisibleReward(null);
    onDismiss?.();
  }, [onDismiss]);

  // Initialize isolated canvas-confetti instance tied to this component's canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      confettiInstanceRef.current = confetti.create(canvas, {
        resize: true,
        useWorker: false,
      });
    } catch {
      confettiInstanceRef.current = null;
    }

    return () => {
      clearScheduledTimers();
      try {
        confettiInstanceRef.current?.reset();
      } catch {
        // Ignore teardown quirks in non-visual environments
      }
      confettiInstanceRef.current = null;
    };
  }, [clearScheduledTimers]);

  // Trigger celebration bursts + optional celebratory banner
  useEffect(() => {
    const risingEdge = Boolean(active) && !prevActiveRef.current;
    prevActiveRef.current = Boolean(active);

    const activeId = event?.id ?? (trigger > 0 ? trigger : risingEdge ? Date.now() : 0);
    if (!activeId) return;

    const fireKey = event ? `evt_${event.id}` : `trig_${trigger}_${risingEdge ? 1 : 0}`;
    if (lastFiredKeyRef.current === fireKey) return;
    lastFiredKeyRef.current = fireKey;

    const resolvedEvent =
      event ||
      buildRewardEvent(
        {
          variant,
          title,
          arTitle,
          subtitle,
          arSubtitle,
          xp,
          icon,
          durationMs,
          showBanner: showBanner ?? Boolean(title || arTitle || xp),
          disableHaptics,
        },
        activeId
      );

    clearBurstTimers();

    if (!resolvedEvent.disableHaptics) {
      hapticsManager.trigger(resolvedEvent.variant === 'badge' ? [16, 26, 28] : 'success');
    }

    if (resolvedEvent.showBanner) {
      if (bannerTimerRef.current !== null) {
        window.clearTimeout(bannerTimerRef.current);
      }
      setVisibleReward(resolvedEvent);
      bannerTimerRef.current = window.setTimeout(() => {
        setVisibleReward(null);
        bannerTimerRef.current = null;
        onComplete?.();
      }, resolvedEvent.durationMs);
    }

    const reduceEffects =
      typeof document !== 'undefined' &&
      document.documentElement.classList.contains('reduce-effects');
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

    if (!shouldSuppressConfettiMotion({ reduceEffects, prefersReducedMotion })) {
      const frames = computeConfettiBurstFrames(resolvedEvent.variant, { compact });
      const instance = confettiInstanceRef.current;

      if (instance) {
        try {
          instance.reset();
        } catch {
          // Ignore reset issues
        }
        frames.forEach((step) => {
          const runBurst = () => {
            try {
              void instance(step.options);
            } catch {
              // Safe guard for environments without 2D canvas animation support
            }
          };
          if (step.delayMs <= 0) {
            runBurst();
          } else {
            const tId = window.setTimeout(runBurst, step.delayMs);
            burstTimersRef.current.push(tId);
          }
        });
      }
    }

    if (!resolvedEvent.showBanner && onComplete) {
      const doneTimer = window.setTimeout(() => {
        onComplete();
      }, 1200);
      burstTimersRef.current.push(doneTimer);
    }
  }, [
    active,
    arSubtitle,
    arTitle,
    clearBurstTimers,
    compact,
    disableHaptics,
    durationMs,
    event,
    icon,
    onComplete,
    showBanner,
    subtitle,
    title,
    trigger,
    variant,
    xp,
  ]);

  const bannerCopy = visibleReward ? resolveRewardBannerCopy(visibleReward, resolvedLang) : null;

  return (
    <>
      <canvas
        ref={canvasRef}
        className="confetti-layer"
        aria-hidden="true"
        data-testid="reward-confetti-canvas"
      />

      {visibleReward && bannerCopy ? (
        <div
          className="reward-banner-wrap"
          role="status"
          aria-live="polite"
          data-testid="reward-animation-banner"
          data-variant={visibleReward.variant}
        >
          <div className={`reward-banner reward-variant-${visibleReward.variant}`}>
            <span className="reward-banner-icon" aria-hidden="true">
              {bannerCopy.icon}
            </span>
            <div className="reward-banner-body">
              <div className="reward-banner-head">
                <strong className="reward-banner-title">{bannerCopy.title}</strong>
                {bannerCopy.xpLabel ? (
                  <span className="reward-banner-xp tabular-nums">{bannerCopy.xpLabel}</span>
                ) : null}
              </div>
              <span className="reward-banner-sub">{bannerCopy.subtitle}</span>
            </div>
            <button
              type="button"
              className="btn-icon reward-banner-close"
              aria-label={resolvedLang === 'ar' ? 'إغلاق إشعار المكافأة' : 'Dismiss reward celebration'}
              onClick={dismissBanner}
              data-testid="reward-banner-dismiss"
            >
              ✕
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
};
