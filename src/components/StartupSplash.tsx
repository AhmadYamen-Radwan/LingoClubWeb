import React, { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';

const SPLASH_SEEN_KEY = 'lingoclub_startup_seen_v2';

function hasSeenSplash(): boolean {
  try {
    return (
      window.localStorage?.getItem(SPLASH_SEEN_KEY) === '1' ||
      window.sessionStorage?.getItem(SPLASH_SEEN_KEY) === '1'
    );
  } catch {
    return false;
  }
}

function markSplashSeen(): void {
  try {
    window.sessionStorage?.setItem(SPLASH_SEEN_KEY, '1');
    window.localStorage?.setItem(SPLASH_SEEN_KEY, '1');
  } catch {
    // Ignore storage errors in private browsing
  }
}

interface StartupSplashProps {
  minDurationMs?: number;
}

export const StartupSplash: React.FC<StartupSplashProps> = ({ minDurationMs = 260 }) => {
  const { authReady, isArabic, reduceEffects } = useApp();
  const [alreadySeen] = useState<boolean>(() => hasSeenSplash());
  const [minElapsed, setMinElapsed] = useState<boolean>(alreadySeen);
  const [exiting, setExiting] = useState<boolean>(false);
  const [mounted, setMounted] = useState<boolean>(() => !alreadySeen);

  useEffect(() => {
    if (alreadySeen) return;
    const waitMs = reduceEffects ? 100 : minDurationMs;
    const t = window.setTimeout(() => setMinElapsed(true), waitMs);
    // Hard safety cap so slow networks never hold the user on startup
    const safety = window.setTimeout(() => setMinElapsed(true), 950);
    return () => {
      window.clearTimeout(t);
      window.clearTimeout(safety);
    };
  }, [alreadySeen, minDurationMs, reduceEffects]);

  useEffect(() => {
    if (!mounted || exiting) return;
    if (authReady && minElapsed) {
      setExiting(true);
      markSplashSeen();
      const exitDelay = reduceEffects ? 60 : 220;
      const done = window.setTimeout(() => setMounted(false), exitDelay);
      return () => window.clearTimeout(done);
    }
  }, [authReady, minElapsed, mounted, exiting, reduceEffects]);

  const handleSkip = () => {
    if (exiting) return;
    setExiting(true);
    markSplashSeen();
    window.setTimeout(() => setMounted(false), reduceEffects ? 40 : 180);
  };

  if (!mounted) return null;

  return (
    <div
      className={`startup-splash ${exiting ? 'is-exiting' : ''} ${reduceEffects ? 'is-reduced' : ''}`}
      data-testid="startup-splash"
      role="status"
      aria-live="polite"
      aria-label={isArabic ? 'جارٍ تشغيل LingoClub' : 'Starting LingoClub'}
      dir={isArabic ? 'rtl' : 'ltr'}
      style={{ pointerEvents: exiting ? 'none' : 'auto' }}
      onClick={handleSkip}
    >
      {/* Ambient Aurora Mesh */}
      <div className="startup-orb startup-orb-1" aria-hidden="true" />
      <div className="startup-orb startup-orb-2" aria-hidden="true" />
      <div className="startup-orb startup-orb-3" aria-hidden="true" />

      {/* Centered Frosted Glass Window */}
      <div className="startup-window">
        <div className="startup-logo-wrap" aria-hidden="true">
          <div className="startup-logo-ring" />
          <img
            src="/assets/app_icon_lingoclub.jpg"
            alt=""
            className="startup-logo-img"
            decoding="async"
          />
        </div>

        <div className="startup-brand-copy">
          <div className="startup-badge">
            <span className="startup-dot" aria-hidden="true" />
            <span className={isArabic ? 'arabic-text' : ''}>
              {isArabic ? 'استوديو اللغة والتحديات' : 'INTERACTIVE LANGUAGE CLUB'}
            </span>
          </div>
          <h1 className="startup-title">LingoClub</h1>
          <p className={`startup-tagline ${isArabic ? 'arabic-text' : ''}`}>
            {isArabic
              ? 'العب · تحدّث · طوّر إنجليزيتك مع الأصدقاء'
              : 'Play · Speak · Level Up Together'}
          </p>
        </div>

        <div className="startup-progress-area">
          <div className="startup-progress-track" aria-hidden="true">
            <div className="startup-progress-bar" />
          </div>
          <span className={`startup-status-text ${isArabic ? 'arabic-text' : ''}`}>
            {authReady
              ? isArabic
                ? 'جاهز للانطلاق ✨'
                : 'Ready to play ✨'
              : isArabic
              ? 'جارٍ تجهيز غرفك وجلساتك…'
              : 'Preparing your studio…'}
          </span>
        </div>

        <span className={`startup-skip-hint ${isArabic ? 'arabic-text' : ''}`}>
          {isArabic ? 'اضغط في أي مكان للدخول فوراً' : 'Tap anywhere to enter'}
        </span>
      </div>
    </div>
  );
};
