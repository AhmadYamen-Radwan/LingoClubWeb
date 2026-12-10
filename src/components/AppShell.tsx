import React from 'react';
import { AppRoute } from '../types';
import { useApp } from '../context/AppContext';
import { CEFR_LEVELS } from '../utils/constants';
import { TeamBuzzerOverlay } from './TeamBuzzerOverlay';
import { ThemeToggle } from './ThemeToggle';
import { LanguageToggle } from './LanguageToggle';
import { CloudSyncIndicator } from './CloudSyncIndicator';
import { ConfettiOverlay } from './ConfettiOverlay';

interface RailItem {
  id: 'home' | 'quiz' | 'arcade' | 'curriculum' | 'leaderboard' | 'chat' | 'profile';
  icon: string;
}

interface MobileTabItem {
  id: 'home' | 'quiz' | 'arcade' | 'chat' | 'profile';
  icon: string;
}

const RAIL_ITEMS: RailItem[] = [
  { id: 'home', icon: '🏠' },
  { id: 'quiz', icon: '⚡' },
  { id: 'arcade', icon: '🎮' },
  { id: 'curriculum', icon: '📅' },
  { id: 'leaderboard', icon: '🏆' },
  { id: 'chat', icon: '💬' },
  { id: 'profile', icon: '👤' },
];

const MOBILE_TABS: MobileTabItem[] = [
  { id: 'home', icon: '🏠' },
  { id: 'quiz', icon: '⚡' },
  { id: 'arcade', icon: '🎮' },
  { id: 'chat', icon: '💬' },
  { id: 'profile', icon: '👤' },
];

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    route,
    navigate,
    theme,
    toggleTheme,
    sfx,
    toggleSfxMuted,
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
    confettiPreset,
    openTeamBuzzer,
    isArabic,
    uiStrings,
  } = useApp();

  const showNav = route !== 'auth';
  const navStrings = uiStrings.nav;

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
          {RAIL_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`rail-btn ${route === item.id ? 'active' : ''}`}
              aria-current={route === item.id ? 'page' : undefined}
              onClick={() => navigate(item.id as AppRoute)}
            >
              <span className="nav-ic" aria-hidden="true">
                {item.icon}
              </span>
              <span className={`rail-label ${isArabic ? 'arabic-text' : ''}`}>
                {navStrings.railLabels[item.id]}
              </span>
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
                  className="btn-icon topbar-buzzer-btn"
                  aria-label={navStrings.teamBuzzerAria}
                  title={navStrings.teamBuzzerTitle}
                  onClick={() =>
                    openTeamBuzzer({
                      contextKey: 'global_header',
                      title: navStrings.teamBuzzerTitle,
                      prompt: navStrings.teamBuzzerPrompt,
                    })
                  }
                >
                  🚨
                </button>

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

        <main className={`app-root ${showNav ? '' : 'no-nav'}`}>{children}</main>
      </div>

      {showNav ? (
        <nav className="bottom-nav" aria-label={navStrings.mobileAria}>
          {MOBILE_TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`bnav-btn ${route === item.id ? 'active' : ''}`}
              aria-current={route === item.id ? 'page' : undefined}
              onClick={() => navigate(item.id as AppRoute)}
            >
              <span className="nav-pill" aria-hidden="true">
                {item.icon}
              </span>
              <span className={isArabic ? 'arabic-text' : ''}>
                {navStrings.mobileLabels[item.id]}
              </span>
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
                  {navStrings.hostAlertHeader(alert.roomCode)}
                </span>
                <span className="small" style={{ fontWeight: 700 }}>
                  {alert.message}
                </span>
              </div>
              <button
                type="button"
                className="btn-icon"
                style={{ width: 34, height: 34, color: '#FFFFFF', background: 'rgba(255,255,255,0.12)' }}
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
        <div className="toast-root" role="status" aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} className={`toast-item ${t.kind}`}>
              <span>{t.message}</span>
            </div>
          ))}
        </div>
      ) : null}

      <TeamBuzzerOverlay />
      <ConfettiOverlay trigger={confettiVersion} preset={confettiPreset} />
    </div>
  );
};
