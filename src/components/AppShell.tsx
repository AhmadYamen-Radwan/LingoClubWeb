import React from 'react';
import { AppRoute } from '../types';
import { useApp } from '../context/AppContext';
import { CEFR_LEVELS } from '../utils/constants';
import { shouldShowTutorNav } from '../utils/accountRole';
import { ThemeToggle } from './ThemeToggle';
import { LanguageToggle } from './LanguageToggle';
import { CloudSyncIndicator } from './CloudSyncIndicator';
import { ConfettiOverlay } from './ConfettiOverlay';
import { AccountRolePickerModal } from './AccountRolePickerModal';
import { hasArabicChars, resolveTextDirection } from '../utils/gameLogic';

interface RailItem {
  id: 'home' | 'quiz' | 'arcade' | 'curriculum' | 'tutor' | 'chat' | 'profile';
  icon: string;
}

interface MobileTabItem {
  id: 'home' | 'quiz' | 'arcade' | 'tutor' | 'profile';
  icon: string;
}

const RAIL_ITEMS: RailItem[] = [
  { id: 'home', icon: '🏠' },
  { id: 'quiz', icon: '⚡' },
  { id: 'arcade', icon: '🎮' },
  { id: 'curriculum', icon: '📅' },
  { id: 'tutor', icon: '🎓' },
  { id: 'chat', icon: '💬' },
  { id: 'profile', icon: '👤' },
];

const MOBILE_TABS: MobileTabItem[] = [
  { id: 'home', icon: '🏠' },
  { id: 'quiz', icon: '⚡' },
  { id: 'arcade', icon: '🎮' },
  { id: 'tutor', icon: '🎓' },
  { id: 'profile', icon: '👤' },
];

const HOME_GROUPED_ROUTES = new Set<AppRoute>([
  'home',
  'guessing',
  'puzzles',
  'roleplay',
  'speaking',
  'curriculum',
  'cards',
  'audiobooks',
  'dictionary',
  'chat',
]);

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    route,
    navigate,
    theme,
    toggleTheme,
    sfx,
    toggleSfxMuted,
    profile,
    accountRole,
    roleReady,
    rolePickerOpen,
    setRolePickerOpen,
    setAccountRole,
    pendingJoinCount,
    user,
    setLearningLevel,
    isOfflineMode,
    currentUid,
    roomSession,
    hostArcadeRoom,
    hostAlerts,
    dismissHostAlert,
    toasts,
    confettiVersion,
    confettiPreset,
    isArabic,
    uiStrings,
  } = useApp();

  const showNav = route !== 'auth';
  const navStrings = uiStrings.nav;
  const visibleRailItems = RAIL_ITEMS.filter(
    (item) => item.id !== 'tutor' || shouldShowTutorNav(accountRole)
  );
  const visibleMobileTabs = MOBILE_TABS.filter(
    (item) => item.id !== 'tutor' || shouldShowTutorNav(accountRole)
  );

  return (
    <div className="app-shell" dir={isArabic ? 'rtl' : 'ltr'}>
      {showNav ? (
        <aside className="nav-rail" aria-label={navStrings.railAria}>
          <button
            type="button"
            className="rail-brand"
            aria-label={navStrings.homeAria}
            onClick={() => navigate('home')}
          >
            LC
          </button>
          {visibleRailItems.map((item) => {
            const isRailActive =
              item.id === 'home'
                ? route === 'home' ||
                  route === 'guessing' ||
                  route === 'puzzles' ||
                  route === 'roleplay' ||
                  route === 'speaking' ||
                  route === 'cards' ||
                  route === 'audiobooks' ||
                  route === 'dictionary'
                : route === item.id;
            const hasLiveBadge =
              (item.id === 'quiz' && Boolean(roomSession?.room)) ||
              (item.id === 'arcade' && Boolean(hostArcadeRoom));
            const tutorBadge = item.id === 'tutor' && pendingJoinCount > 0 ? pendingJoinCount : 0;
            return (
              <button
                key={item.id}
                type="button"
                className={`rail-btn ${isRailActive ? 'active' : ''}`}
                aria-current={route === item.id ? 'page' : undefined}
                onClick={() => navigate(item.id as AppRoute)}
              >
                <span className="nav-ic" aria-hidden="true">
                  {item.icon}
                  {tutorBadge > 0 ? (
                    <span className="nav-count-badge" data-testid="rail-tutor-pending-badge">
                      {tutorBadge > 99 ? '99+' : tutorBadge}
                    </span>
                  ) : hasLiveBadge ? (
                    <span className="nav-live-dot" aria-hidden="true" />
                  ) : null}
                </span>
                <span className={`rail-label ${isArabic ? 'arabic-text' : ''}`}>
                  {navStrings.railLabels[item.id]}
                </span>
              </button>
            );
          })}
        </aside>
      ) : null}

      <div className="main-column">
        {showNav ? (
          <header className="app-topbar">
            <div
              className="row-between app-topbar-inner"
              style={{ maxWidth: 1080, margin: '0 auto', width: '100%' }}
            >
              <div className="row app-topbar-title-group">
                {route !== 'home' ? (
                  <button
                    type="button"
                    className="btn-icon"
                    aria-label={navStrings.backToHomeAria}
                    onClick={() => navigate('home')}
                  >
                    {navStrings.backArrow}
                  </button>
                ) : null}
                <div className="stack-xs" style={{ gap: 1, minWidth: 0 }}>
                  <span
                    className={`card-title ${isArabic ? 'arabic-text' : ''}`}
                    style={{
                      margin: 0,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {navStrings.routeTitles[route]}
                  </span>
                  <span
                    className={`xs muted ${isArabic ? 'arabic-text' : ''}`}
                    style={{
                      fontWeight: 600,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {isOfflineMode ? navStrings.offlineExplorerStatus : navStrings.cloudSyncedStatus}{' '}
                    · <bdi dir="ltr" className="mono tabular-nums">{profile.xp.toLocaleString()}</bdi>{' '}
                    {navStrings.xpSuffix}
                  </span>
                </div>
              </div>

              <div className="app-topbar-controls">
                <CloudSyncIndicator />

                <label htmlFor="header-cefr-select" className="sr-only">
                  {navStrings.cefrSelectAria}
                </label>
                <select
                  id="header-cefr-select"
                  dir="ltr"
                  className="field field-compact"
                  value={profile.learningLevel}
                  onChange={(e) => void setLearningLevel(e.target.value)}
                  aria-label={navStrings.cefrSelectAria}
                  style={{ fontWeight: 800 }}
                >
                  {CEFR_LEVELS.map((lvl) => (
                    <option key={lvl} value={lvl}>
                      {lvl}
                    </option>
                  ))}
                </select>

                <LanguageToggle testId="topbar-language-toggle" />

                <button
                  type="button"
                  className={`sfx-toggle-btn ${sfx.muted ? 'is-muted' : 'is-active'}`}
                  data-testid="sfx-mute-toggle"
                  aria-label={sfx.muted ? navStrings.sfxEnableAria : navStrings.sfxMuteAria}
                  aria-pressed={!sfx.muted}
                  title={sfx.muted ? navStrings.sfxEnableTitle : navStrings.sfxMuteTitle}
                  onClick={toggleSfxMuted}
                >
                  <span aria-hidden="true">{sfx.muted ? '🔇' : '🔊'}</span>
                  <span className={`sfx-toggle-label ${isArabic ? 'arabic-text' : ''}`}>
                    {sfx.muted ? navStrings.sfxMuted : navStrings.sfxOn}
                  </span>
                </button>

                <ThemeToggle theme={theme} onToggle={toggleTheme} />
              </div>
            </div>
          </header>
        ) : null}

        <main key={route} className={`app-root route-stage-enter ${showNav ? '' : 'no-nav'}`}>{children}</main>
      </div>

      {showNav ? (
        <nav className="bottom-nav" aria-label={navStrings.mobileAria} dir={isArabic ? 'rtl' : 'ltr'}>
          {visibleMobileTabs.map((item) => {
            const isActive =
              item.id === 'home' ? HOME_GROUPED_ROUTES.has(route) : route === item.id;
            const hasLiveBadge =
              (item.id === 'quiz' && Boolean(roomSession?.room)) ||
              (item.id === 'arcade' && Boolean(hostArcadeRoom));
            const tutorBadge = item.id === 'tutor' && pendingJoinCount > 0 ? pendingJoinCount : 0;
            return (
              <button
                key={item.id}
                type="button"
                data-testid={`mobile-nav-${item.id}`}
                className={`bnav-btn ${isActive ? 'active' : ''}`}
                aria-current={isActive ? 'page' : undefined}
                onClick={() => navigate(item.id as AppRoute)}
              >
                <span className="nav-pill" aria-hidden="true" style={{ position: 'relative' }}>
                  {item.icon}
                  {tutorBadge > 0 ? (
                    <span className="nav-count-badge" data-testid="mobile-tutor-pending-badge">
                      {tutorBadge > 99 ? '99+' : tutorBadge}
                    </span>
                  ) : hasLiveBadge ? (
                    <span className="nav-live-dot" aria-hidden="true" />
                  ) : null}
                </span>
                <span className={`bnav-label ${isArabic ? 'arabic-text' : ''}`}>
                  {navStrings.mobileLabels[item.id]}
                </span>
              </button>
            );
          })}
        </nav>
      ) : null}

      {/* Host-Only Floating Player Departure Notification Stack */}
      {(roomSession?.isHost || hostArcadeRoom?.hostUid === currentUid) && hostAlerts.length > 0 ? (
        <div
          dir={isArabic ? 'rtl' : 'ltr'}
          className="host-alert-stack"
          role="status"
          aria-live="polite"
          data-testid="host-alert-stack"
        >
          {hostAlerts.map((alert) => (
            <div key={alert.id} className="host-alert-card stage-enter" data-testid="host-alert-card">
              <div className="stack-xs" style={{ gap: 2 }}>
                <span className={`xs ${isArabic ? 'arabic-text' : ''}`} style={{ color: '#FCD34D', fontWeight: 800 }}>
                  {navStrings.hostAlertHeader(alert.roomCode)}
                </span>
                <span
                  dir={resolveTextDirection(alert.message)}
                  className={`small ${hasArabicChars(alert.message) ? 'arabic-text' : ''}`}
                  style={{ fontWeight: 700 }}
                >
                  <bdi dir={resolveTextDirection(alert.message)}>{alert.message}</bdi>
                </span>
              </div>
              <button
                type="button"
                className="btn-icon"
                style={{
                  minWidth: 44,
                  minHeight: 44,
                  color: '#FFFFFF',
                  background: 'rgba(255,255,255,0.14)',
                }}
                aria-label={navStrings.hostAlertDismissAria(alert.message)}
                onClick={() => dismissHostAlert(alert.id)}
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      ) : null}

      {toasts.length > 0 ? (
        <div dir={isArabic ? 'rtl' : 'ltr'} className="toast-root" role="status" aria-live="polite">
          {toasts.map((t) => (
            <div
              key={t.id}
              dir={resolveTextDirection(t.message)}
              className={`toast-item stage-enter ${t.kind} ${hasArabicChars(t.message) ? 'arabic-text' : ''}`}
            >
              <span>{t.message}</span>
            </div>
          ))}
        </div>
      ) : null}

      {rolePickerOpen && !isOfflineMode && Boolean(user) ? (
        <AccountRolePickerModal
          isArabic={isArabic}
          initialRole={accountRole}
          allowClose={roleReady && Boolean(accountRole)}
          onSelect={(role) => setAccountRole(role)}
          onClose={() => setRolePickerOpen(false)}
        />
      ) : null}

      <ConfettiOverlay trigger={confettiVersion} preset={confettiPreset} />
    </div>
  );
};
