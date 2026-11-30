import React from 'react';
import { AppRoute } from '../types';
import { useApp } from '../context/AppContext';
import { CEFR_LEVELS } from '../utils/constants';
import { TeamBuzzerOverlay } from './TeamBuzzerOverlay';
import { ThemeToggle } from './ThemeToggle';
import { SfxToggle } from './SfxToggle';
import { LanguageToggle } from './LanguageToggle';
import { RewardAnimation } from './RewardAnimation';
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
    rewardEvent,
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
              <div className="row" style={{ minWidth: 0, flex: '1 1 auto' }}>
                {route !== 'home' ? (
                  <button
                    type="button"
                    className="btn-icon"
                    style={{ flexShrink: 0 }}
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

              <div className="row app-topbar-actions" style={{ gap: 6, flexShrink: 0 }}>
                <label htmlFor="header-cefr-select" className="sr-only">
                  {tr('Active CEFR level', 'مستوى CEFR الحالي')}
                </label>
                <select
                  id="header-cefr-select"
                  className="field field-compact"
                  value={profile.learningLevel}
                  onChange={(e) => void setLearningLevel(e.target.value)}
                  aria-label={tr('Active CEFR level', 'مستوى CEFR الحالي')}
                  style={{ fontWeight: 800 }}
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
      <RewardAnimation trigger={confettiVersion} event={rewardEvent} lang={uiLanguage} />
    </div>
  );
};
