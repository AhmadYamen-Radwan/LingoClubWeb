import React, { useEffect, useRef } from 'react';
import { AppRoute } from '../types';
import { useApp } from '../context/AppContext';
import { CEFR_LEVELS } from '../utils/constants';
import { TeamBuzzerOverlay } from './TeamBuzzerOverlay';
import { ThemeToggle } from './ThemeToggle';
import { SfxToggle } from './SfxToggle';
import { LanguageToggle } from './LanguageToggle';
import { RAIL_LABELS_AR, getRouteTitle } from '../utils/i18n';

interface NavItem {
  id: AppRoute;
  label: string;
  labelAr: string;
  icon: string;
}

const RAIL_ITEMS: NavItem[] = [
  { id: 'home', label: 'Home', labelAr: RAIL_LABELS_AR.home || 'الرئيسية', icon: '🏠' },
  { id: 'quiz', label: 'Quiz', labelAr: RAIL_LABELS_AR.quiz || 'مسابقة', icon: '⚡' },
  { id: 'arcade', label: 'Arcade', labelAr: RAIL_LABELS_AR.arcade || 'أركيد', icon: '🎮' },
  { id: 'curriculum', label: '200 Words', labelAr: RAIL_LABELS_AR.curriculum || '200 كلمة', icon: '📅' },
  { id: 'leaderboard', label: 'Ranks', labelAr: RAIL_LABELS_AR.leaderboard || 'الصدارة', icon: '🏆' },
  { id: 'chat', label: 'Lounge', labelAr: RAIL_LABELS_AR.chat || 'الصالة', icon: '💬' },
  { id: 'profile', label: 'Profile', labelAr: RAIL_LABELS_AR.profile || 'ملفي', icon: '👤' },
];

const MOBILE_TABS: NavItem[] = [
  { id: 'home', label: 'Home', labelAr: 'الرئيسية', icon: '🏠' },
  { id: 'quiz', label: 'Quiz', labelAr: 'مسابقة', icon: '⚡' },
  { id: 'arcade', label: 'Arcade', labelAr: 'أركيد', icon: '🎮' },
  { id: 'chat', label: 'Lounge', labelAr: 'الصالة', icon: '💬' },
  { id: 'profile', label: 'Profile', labelAr: 'ملفي', icon: '👤' },
];

const ConfettiOverlay: React.FC<{ trigger: number }> = ({ trigger }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!trigger) return;
    if (
      document.documentElement.classList.contains('reduce-effects') ||
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    const colors = ['#563AE4', '#FF5A5F', '#0E9F6E', '#F59E0B', '#1368CE'];
    const particles = Array.from({ length: 48 }, () => ({
      x: Math.random() * canvas.width,
      y: -20 - Math.random() * 120,
      vx: (Math.random() - 0.5) * 6,
      vy: 3 + Math.random() * 5,
      size: 6 + Math.random() * 6,
      color: colors[Math.floor(Math.random() * colors.length)],
      rot: Math.random() * Math.PI * 2,
    }));

    let raf = 0;
    let frames = 0;
    const tick = () => {
      frames += 1;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      particles.forEach((p) => {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.12;
        p.rot += 0.1;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.6);
        ctx.restore();
      });
      if (frames < 110) {
        raf = requestAnimationFrame(tick);
      } else {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [trigger]);

  return <canvas ref={canvasRef} className="confetti-layer" aria-hidden="true" />;
};

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    route,
    navigate,
    profile,
    setLearningLevel,
    isOfflineMode,
    currentUid,
    roomSession,
    hostArcadeRoom,
    hostAlerts,
    dismissHostAlert,
    toasts,
    confettiVersion,
    openTeamBuzzer,
    uiLanguage,
    isArabic,
    tr,
  } = useApp();

  const showNav = route !== 'auth';

  return (
    <div className="app-shell">
      {showNav ? (
        <aside className="nav-rail" aria-label={tr('Primary navigation rail', 'شريط التنقل الرئيسي')}>
          <button
            type="button"
            className="rail-brand"
            aria-label={tr('LingoClub Home', 'الرئيسية LingoClub')}
            onClick={() => navigate('home')}
          >
            LC
          </button>
          {RAIL_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`rail-btn ${route === item.id ? 'active' : ''}`}
              aria-current={route === item.id ? 'page' : undefined}
              onClick={() => navigate(item.id)}
            >
              <span className="nav-ic" aria-hidden="true">
                {item.icon}
              </span>
              <span>{isArabic ? item.labelAr : item.label}</span>
            </button>
          ))}
        </aside>
      ) : null}

      <div className="main-column">
        {showNav ? (
          <header className="app-topbar">
            <div
              className="row-between app-topbar-inner"
              style={{ maxWidth: 1080, margin: '0 auto', width: '100%' }}
            >
              <div className="row" style={{ minWidth: 0 }}>
                {route !== 'home' ? (
                  <button
                    type="button"
                    className="btn-icon"
                    aria-label={tr('Back to Home', 'رجوع عالرئيسية')}
                    onClick={() => navigate('home')}
                  >
                    {isArabic ? '→' : '←'}
                  </button>
                ) : null}
                <div className="stack-xs" style={{ gap: 1, minWidth: 0 }}>
                  <span
                    className="card-title"
                    style={{
                      margin: 0,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {getRouteTitle(route, uiLanguage)}
                  </span>
                  <span
                    className="xs muted"
                    style={{
                      fontWeight: 600,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {isOfflineMode
                      ? tr('Offline Explorer', 'وضع بدون نت')
                      : tr('Cloud Synced', 'متزامن عالسحابة')}{' '}
                    · <bdi dir="ltr">{profile.xp.toLocaleString()} XP</bdi>
                  </span>
                </div>
              </div>

              <div className="row" style={{ gap: 6, flexShrink: 0 }}>
                <label htmlFor="header-cefr-select" className="sr-only">
                  {tr('Active CEFR level', 'مستوى CEFR الحالي')}
                </label>
                <select
                  id="header-cefr-select"
                  className="field field-compact"
                  value={profile.learningLevel}
                  onChange={(e) => void setLearningLevel(e.target.value)}
                  aria-label={tr('Active CEFR level', 'مستوى CEFR الحالي')}
                  style={{ minWidth: 74, fontWeight: 800 }}
                >
                  {CEFR_LEVELS.map((lvl) => (
                    <option key={lvl} value={lvl}>
                      {lvl}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  className="btn-icon"
                  aria-label={tr('Open Team Fast-Buzz Arena', 'افتح ساحة الجرس الجماعي')}
                  title={tr('Team Buzzer', 'جرس الفرق')}
                  onClick={() =>
                    openTeamBuzzer({
                      contextKey: 'global_header',
                      title: tr('Club Team Buzzer', 'جرس تحدّي الفرق'),
                      prompt: tr('Buzz in first to claim the floor!', 'اكبس الجرس أوّل واحد لتحجز الدور!'),
                    })
                  }
                >
                  🚨
                </button>

                <LanguageToggle />

                <SfxToggle />

                <ThemeToggle />
              </div>
            </div>
          </header>
        ) : null}

        <main className={`app-root ${showNav ? '' : 'no-nav'}`}>{children}</main>
      </div>

      {showNav ? (
        <nav className="bottom-nav" aria-label={tr('Mobile navigation', 'قائمة الموبايل')}>
          {MOBILE_TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`bnav-btn ${route === item.id ? 'active' : ''}`}
              aria-current={route === item.id ? 'page' : undefined}
              onClick={() => navigate(item.id)}
            >
              <span className="nav-pill" aria-hidden="true">
                {item.icon}
              </span>
              <span>{isArabic ? item.labelAr : item.label}</span>
            </button>
          ))}
        </nav>
      ) : null}

      {/* Host-Only Floating Player Departure Notification Stack */}
      {(roomSession?.isHost || hostArcadeRoom?.hostUid === currentUid) && hostAlerts.length > 0 ? (
        <div
          className="host-alert-stack"
          role="status"
          aria-live="polite"
          data-testid="host-alert-stack"
        >
          {hostAlerts.map((alert) => (
            <div key={alert.id} className="host-alert-card" data-testid="host-alert-card">
              <div className="stack-xs" style={{ gap: 2 }}>
                <span className="xs" style={{ color: '#FCD34D', fontWeight: 800 }}>
                  {tr(`HOST ALERT · ROOM ${alert.roomCode}`, `تنبيه المضيف · الغرفة ${alert.roomCode}`)}
                </span>
                <span className="small" style={{ fontWeight: 700 }}>
                  {isArabic ? `${alert.nickname} طلع من الغرفة ${alert.roomCode}` : alert.message}
                </span>
              </div>
              <button
                type="button"
                className="btn-icon"
                style={{ width: 34, height: 34, color: '#FFFFFF', background: 'rgba(255,255,255,0.12)' }}
                aria-label={tr(`Dismiss notification: ${alert.message}`, `إغلاق التنبيه: ${alert.nickname}`)}
                onClick={() => dismissHostAlert(alert.id)}
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      ) : null}

      {toasts.length > 0 ? (
        <div className="toast-root" role="status" aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} className={`toast-item ${t.kind}`}>
              <span>{t.message}</span>
            </div>
          ))}
        </div>
      ) : null}

      <TeamBuzzerOverlay />
      <ConfettiOverlay trigger={confettiVersion} />
    </div>
  );
};
