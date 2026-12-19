import React, { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import { CEFR_LEVELS, computePlayerRank, LINGO_BADGES } from '../utils/constants';
import { CefrBadge } from '../components/CefrBadge';
import { ThemeToggle } from '../components/ThemeToggle';
import { LanguageToggle } from '../components/LanguageToggle';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { UserProgressCard } from '../components/UserProgressCard';
import { AchievementSystem } from '../components/AchievementSystem';
import { useTheme } from '../hooks/useTheme';
import { hasArabicChars, resolveTextDirection } from '../utils/gameLogic';
import { formatRelTimeLocalized } from '../utils/i18n';
import { AuthPopupBlockedError, isEmbeddedIframe } from '../services/firebaseClient';

export const ProfileView: React.FC = () => {
  const {
    profile,
    isOfflineMode,
    user,
    sessions,
    updateDisplayName,
    setLearningLevel,
    signInWithGoogle,
    signInWithGoogleRedirect,
    signOut,
    sfx,
    toggleSfxMuted,
    reduceEffects,
    toggleReduceEffects,
    hapticsEnabled,
    toggleHaptics,
    theme,
    toggleTheme,
    toast,
    navigate,
    language,
    isArabic,
    uiStrings,
    hasManualLanguageOverride,
    resetLanguageToSystem,
  } = useApp();
  const { hasManualOverride, resetToSystem } = useTheme();
  const p = uiStrings.profile;
  const a = uiStrings.auth;

  const [googleBusy, setGoogleBusy] = useState(false);
  const [googleError, setGoogleError] = useState('');
  const [popupBlocked, setPopupBlocked] = useState(false);
  const inIframe = isEmbeddedIframe();
  const standaloneHref = typeof window !== 'undefined' ? window.location.href : '#';

  const displayNameForUI =
    isArabic && profile.displayName === 'Offline Explorer'
      ? uiStrings.auth.defaultOfflineName
      : profile.displayName;

  const [nameInput, setNameInput] = useState(profile.displayName);
  useEffect(() => {
    setNameInput(profile.displayName);
  }, [profile.displayName]);

  const rank = computePlayerRank(profile.xp);
  const localizedRankTitle = p.rankTitles[rank.level] || rank.title;
  const initials = (displayNameForUI || 'EX').trim().slice(0, 2).toUpperCase();

  const handleSaveName = (e: React.FormEvent) => {
    e.preventDefault();
    sfx.playSuccess();
    updateDisplayName(nameInput);
  };

  const handleConnectGoogle = async () => {
    setGoogleBusy(true);
    setGoogleError('');
    setPopupBlocked(false);
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : p.googleErrorFallback;
      setGoogleError(msg);
      setPopupBlocked(
        err instanceof AuthPopupBlockedError ||
          /popup|blocked|closed before completing/i.test(msg)
      );
      toast(msg, 'error');
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleConnectGoogleRedirect = async () => {
    setGoogleBusy(true);
    setGoogleError('');
    try {
      await signInWithGoogleRedirect();
    } catch (err) {
      const msg = err instanceof Error ? err.message : p.googleRedirectFallback;
      setGoogleError(msg);
      toast(msg, 'error');
      setGoogleBusy(false);
    }
  };

  return (
    <div className="stack-lg" data-testid="profile-view">
      {/* Page Header */}
      <div className="row-between row-wrap">
        <div className="stack-xs" style={{ gap: 2 }}>
          <h1 className={`display-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
            {p.pageTitle}
          </h1>
          <span className={`small muted ${isArabic ? 'arabic-text' : ''}`}>
            {isOfflineMode
              ? p.offlineModeSubtitle
              : p.cloudAccountSubtitle(user?.email || displayNameForUI)}
          </span>
        </div>
        <button
          type="button"
          className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
          onClick={() => navigate('home')}
        >
          {p.backHomeBtn}
        </button>
      </div>

      {/* Player Identity Hero + Rank Progress */}
      <section className="card profile-hero-card stack-md">
        <div className="profile-hero-top">
          <div className="profile-avatar-lg" aria-hidden="true">
            {initials}
          </div>
          <div className="stack-xs flex-1" style={{ minWidth: 0 }}>
            <div className="row-wrap">
              <span className={`badge-pill card-soft-primary ${isArabic ? 'arabic-text' : ''}`}>
                {rank.icon} {p.rankLabel(rank.level, localizedRankTitle)}
              </span>
              <CefrBadge level={profile.learningLevel} />
              <span className={`badge-pill card-soft-amber ${isArabic ? 'arabic-text' : ''}`}>
                {p.streakBadge(profile.streak)}
              </span>
            </div>
            <h2
              dir={resolveTextDirection(displayNameForUI)}
              className={`section-title bidi-auto ${isArabic || hasArabicChars(displayNameForUI) ? 'arabic-text' : ''}`}
              style={{ margin: 0, overflowWrap: 'anywhere' }}
            >
              {displayNameForUI}
            </h2>
            <div className="stack-xs" style={{ gap: 4 }}>
              <div className="row-between">
                <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
                  {rank.nextRankXp
                    ? p.xpToNextRank(
                        rank.currentXp.toLocaleString(),
                        rank.nextRankXp.toLocaleString()
                      )
                    : p.maxRankAchieved(rank.currentXp.toLocaleString())}
                </span>
                <span className="xs mono tabular-nums" style={{ fontWeight: 800 }}>
                  {rank.progressPct}%
                </span>
              </div>
              <div className="progress-track">
                <div className="progress-fill mint" style={{ width: `${rank.progressPct}%` }} />
              </div>
            </div>
          </div>
        </div>

        {/* Settings & Account Controls */}
        <div className="profile-settings-grid">
          <form onSubmit={handleSaveName} className="stack-xs">
            <label
              htmlFor="profile-name-input"
              className={`field-label ${isArabic ? 'arabic-text' : ''}`}
            >
              {p.displayNameLabel}
            </label>
            <div className="row">
              <input
                id="profile-name-input"
                type="text"
                dir="auto"
                className="field flex-1"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                placeholder={p.displayNamePlaceholder}
                maxLength={40}
              />
              <button
                type="submit"
                className={`btn btn-primary btn-sm ${isArabic ? 'arabic-text' : ''}`}
              >
                {p.saveBtn}
              </button>
            </div>
          </form>

          <div className="stack-xs">
            <span className={`field-label ${isArabic ? 'arabic-text' : ''}`}>
              {p.settingsLabel}
            </span>
            <div className="row-wrap">
              <ThemeToggle
                variant="pill"
                theme={theme}
                onToggle={toggleTheme}
                testId="profile-theme-toggle"
                announceChanges={false}
              />
              <button
                type="button"
                aria-pressed={!hasManualOverride}
                aria-label={hasManualOverride ? p.themeAutoAriaManual : p.themeAutoAriaActive}
                className={`chip ${!hasManualOverride ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
                data-testid="profile-theme-auto"
                onClick={() => {
                  sfx.playClick();
                  const next = resetToSystem();
                  toast(p.themeAutoToast(next), 'info');
                }}
              >
                {hasManualOverride ? p.themeResetManual : p.themeResetAuto}
              </button>
              <LanguageToggle variant="pill" testId="profile-lang-toggle" />
              <button
                type="button"
                aria-pressed={!hasManualLanguageOverride}
                className={`chip ${!hasManualLanguageOverride ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
                data-testid="profile-lang-auto"
                onClick={() => {
                  sfx.playClick();
                  const nextLang = resetLanguageToSystem();
                  toast(uiStrings.language.systemToast(nextLang), 'info');
                }}
              >
                {hasManualLanguageOverride
                  ? uiStrings.language.manualResetLabel
                  : uiStrings.language.autoSystemLabel}
              </button>
              <button
                type="button"
                className={`chip ${!sfx.muted ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
                onClick={toggleSfxMuted}
              >
                {sfx.muted ? p.sfxMutedChip : p.sfxActiveChip}
              </button>
              <button
                type="button"
                aria-pressed={reduceEffects}
                className={`switch-btn ${reduceEffects ? 'is-on' : ''} ${isArabic ? 'arabic-text' : ''}`}
                onClick={toggleReduceEffects}
                data-testid="reduce-effects-toggle"
              >
                {reduceEffects ? p.reduceEffectsOn : p.reduceEffectsOff}
              </button>
              <button
                type="button"
                aria-pressed={hapticsEnabled}
                aria-label={hapticsEnabled ? p.hapticsOnAria : p.hapticsOffAria}
                className={`chip ${hapticsEnabled ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
                data-no-haptic="true"
                data-testid="haptics-toggle"
                onClick={() => {
                  sfx.playClick();
                  toggleHaptics();
                }}
              >
                {hapticsEnabled ? p.hapticsOn : p.hapticsOff}
              </button>
              <PWAInstallButton variant="chip" testId="profile-pwa-install-btn" />
              {isOfflineMode ? (
                <button
                  type="button"
                  className={`btn btn-soft btn-sm ${isArabic ? 'arabic-text' : ''}`}
                  disabled={googleBusy}
                  onClick={() => void handleConnectGoogle()}
                >
                  {googleBusy ? p.openingGoogle : p.connectGoogleSync}
                </button>
              ) : (
                <button
                  type="button"
                  className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
                  onClick={() => void signOut()}
                >
                  {p.signOutBtn}
                </button>
              )}
            </div>
            <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
              {p.shortcutTip} · {p.langTip}
            </span>
            {googleError ? (
              <div className="card card-soft-secondary stack-xs" role="alert" style={{ padding: 10 }}>
                <span className={`xs ${isArabic ? 'arabic-text' : ''}`}>{googleError}</span>
                {popupBlocked ? (
                  <div className="row-wrap" style={{ gap: 8 }}>
                    {inIframe ? (
                      <a
                        href={standaloneHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`btn btn-primary btn-sm ${isArabic ? 'arabic-text' : ''}`}
                      >
                        {a.openInNewTab}
                      </a>
                    ) : (
                      <button
                        type="button"
                        className={`btn btn-primary btn-sm ${isArabic ? 'arabic-text' : ''}`}
                        disabled={googleBusy}
                        onClick={() => void handleConnectGoogleRedirect()}
                      >
                        {a.fullPageSignIn}
                      </button>
                    )}
                    <button
                      type="button"
                      className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
                      disabled={googleBusy}
                      onClick={() => void handleConnectGoogle()}
                    >
                      {a.retryPopup}
                    </button>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>

        <div className="stack-xs">
          <span className={`field-label ${isArabic ? 'arabic-text' : ''}`}>{p.activeCefrLabel}</span>
          <div className="row-wrap">
            {CEFR_LEVELS.map((lvl) => (
              <button
                key={lvl}
                type="button"
                className={`chip ${profile.learningLevel === lvl ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
                onClick={() => void setLearningLevel(lvl)}
              >
                {a.cefrLabels[lvl as 'A1' | 'A2' | 'B1' | 'B2']}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Lifetime Stats Grid (6 balanced tiles) */}
      <section className="stat-grid" aria-label={p.statsAria}>
        <div className="stat-box card-soft-primary">
          <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 700 }}>
            {p.statTotalXp}
          </span>
          <span className="stat-num mono tabular-nums">{profile.xp.toLocaleString()}</span>
        </div>
        <div className="stat-box card-soft-mint">
          <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 700 }}>
            {p.statWeeklyWords}
          </span>
          <span className="stat-num mono tabular-nums">{profile.weeklyWordsMastered}</span>
        </div>
        <div className="stat-box card-soft-amber">
          <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 700 }}>
            {p.statQuizzesPlayed}
          </span>
          <span className="stat-num mono tabular-nums">{profile.quizzesPlayed}</span>
        </div>
        <div className="stat-box card-soft-secondary">
          <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 700 }}>
            {p.statBestQuizScore}
          </span>
          <span className="stat-num mono tabular-nums">{profile.bestLiveQuizScore.toLocaleString()}</span>
        </div>
        <div className="stat-box card-soft-amber">
          <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 700 }}>
            {p.statPronunciationStreak}
          </span>
          <span className="stat-num mono tabular-nums" data-testid="stat-pronunciation-streak">
            {profile.pronunciationStreak || 0}
          </span>
        </div>
        <div className="stat-box card-soft-primary">
          <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 700 }}>
            {p.statSessionsCompleted}
          </span>
          <span className="stat-num mono tabular-nums">{sessions.length}</span>
        </div>
      </section>

      {/* Recharts Proficiency & Activity Visualization */}
      <UserProgressCard />

      {/* Mastery Rank & Achievement System */}
      <AchievementSystem />

      {/* Badges Grid */}
      <section className="card stack-sm">
        <div className="row-between row-wrap">
          <h2 className={`card-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
            {p.badgesHeading(profile.earnedBadges.length, LINGO_BADGES.length)}
          </h2>
          <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>{p.badgesSubtitle}</span>
        </div>
        <div className="grid-3">
          {LINGO_BADGES.map((badge) => {
            const earned = profile.earnedBadges.includes(badge.id);
            const copy = p.badgeCopy[badge.id];
            return (
              <div
                key={badge.id}
                className={`card stack-xs ${earned ? 'card-soft-amber' : ''}`}
                style={{ opacity: earned ? 1 : 0.62, padding: 14 }}
              >
                <div className="row-between">
                  <span style={{ fontSize: '1.55rem' }}>{badge.icon}</span>
                  <span
                    className={`badge-pill ${isArabic ? 'arabic-text' : ''}`}
                    style={{
                      background: earned ? 'var(--accent)' : 'var(--surface-variant)',
                      color: earned ? '#171625' : 'var(--muted)',
                    }}
                  >
                    {earned ? p.badgeUnlocked : p.badgeLocked}
                  </span>
                </div>
                <strong className={`small ${isArabic ? 'arabic-text' : ''}`}>
                  {copy?.title || badge.title}
                </strong>
                <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
                  {copy?.criteria || badge.criteria}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      {/* Activity Log */}
      <section className="card stack-sm">
        <div className="row-between row-wrap">
          <h2 className={`card-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
            {p.activityHeading}
          </h2>
          <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
            {p.activityCount(sessions.length)}
          </span>
        </div>
        {sessions.length === 0 ? (
          <p className={`small muted ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
            {p.activityEmpty}
          </p>
        ) : (
          <div className="stack-xs">
            {sessions.slice(0, 12).map((s, idx) => (
              <div key={s.id || idx} className="row-between row-wrap card" style={{ padding: 12 }}>
                <div className="stack-xs" style={{ gap: 2, minWidth: 0, flex: 1 }}>
                  <strong
                    dir={resolveTextDirection(s.title)}
                    className={`small bidi-auto ${hasArabicChars(s.title) ? 'arabic-text' : ''}`}
                    style={{ overflowWrap: 'anywhere' }}
                  >
                    {s.title}
                  </strong>
                  <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
                    {p.activityLabels[String(s.activityType || '').toUpperCase()] || s.activityType} ·{' '}
                    {formatRelTimeLocalized(s.createdAtMs, language)}
                  </span>
                </div>
                <div className="row" style={{ flexShrink: 0 }}>
                  <CefrBadge level={s.cefrLevel} />
                  <span className={`mono small tabular-nums ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 800 }}>
                    {s.score} {p.ptsUnit}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
