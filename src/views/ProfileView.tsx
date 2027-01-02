import React, { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import { CEFR_LEVELS, LINGO_BADGES, computePlayerRank } from '../utils/constants';
import { CefrBadge } from '../components/CefrBadge';
import { ThemeToggle } from '../components/ThemeToggle';
import { LanguageToggle } from '../components/LanguageToggle';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { UserProgressCard } from '../components/UserProgressCard';
import { AchievementSystem } from '../components/AchievementSystem';
import { ProfilePersonalBestsCard } from '../components/profile/ProfilePersonalBestsCard';
import { ProfileBadgesSection } from '../components/profile/ProfileBadgesSection';
import { ProfileActivitySection } from '../components/profile/ProfileActivitySection';
import { useTheme } from '../hooks/useTheme';
import { hasArabicChars, resolveTextDirection } from '../utils/gameLogic';
import { getAccountRoleCopy } from '../utils/accountRole';
import { AuthPopupBlockedError, isEmbeddedIframe } from '../services/firebaseClient';

export const ProfileView: React.FC = () => {
  const {
    profile,
    accountRole,
    setRolePickerOpen,
    isOfflineMode,
    user,
    sessions,
    mistakes,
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
  const canSaveName = nameInput.trim().length > 0 && nameInput.trim() !== profile.displayName.trim();

  const handleSaveName = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSaveName) return;
    sfx.playSuccess();
    updateDisplayName(nameInput.trim());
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
    <div className="stack-lg" data-testid="profile-view" dir={isArabic ? 'rtl' : 'ltr'}>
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
              {accountRole ? (
                <span className={`badge-pill ${isArabic ? 'arabic-text' : ''}`} data-testid="profile-role-badge">
                  {getAccountRoleCopy(accountRole, isArabic).icon}{' '}
                  {getAccountRoleCopy(accountRole, isArabic).title}
                </span>
              ) : null}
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
                disabled={!canSaveName}
                data-testid="profile-save-name-btn"
                className={`btn btn-primary btn-sm ${isArabic ? 'arabic-text' : ''}`}
              >
                {p.saveBtn}
              </button>
            </div>
          </form>

          <div className="stack-sm">
            <span className={`field-label ${isArabic ? 'arabic-text' : ''}`}>
              {p.settingsLabel}
            </span>

            <div className="profile-settings-group">
              <span className={`xs muted profile-group-label ${isArabic ? 'arabic-text' : ''}`}>
                {isArabic ? 'المظهر واللغة' : 'Appearance & Language'}
              </span>
              <div className="row-wrap" style={{ gap: 8 }}>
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
              </div>
            </div>

            <div className="profile-settings-group">
              <span className={`xs muted profile-group-label ${isArabic ? 'arabic-text' : ''}`}>
                {isArabic ? 'الصوت والحركة' : 'Sound & Motion'}
              </span>
              <div className="row-wrap" style={{ gap: 8 }}>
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
              </div>
            </div>

            <div className="profile-settings-group">
              <span className={`xs muted profile-group-label ${isArabic ? 'arabic-text' : ''}`}>
                {isArabic ? 'الحساب والتطبيق' : 'Account & App'}
              </span>
              <div className="row-wrap" style={{ gap: 8 }}>
                <PWAInstallButton variant="chip" testId="profile-pwa-install-btn" />
                {!isOfflineMode && user ? (
                  <button
                    type="button"
                    className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
                    data-testid="profile-change-role-btn"
                    onClick={() => setRolePickerOpen(true)}
                  >
                    {isArabic ? 'تغيير نوع الحساب' : 'Change Role'}
                  </button>
                ) : null}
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
          <div className="row-wrap" role="group" aria-label={p.activeCefrLabel}>
            {CEFR_LEVELS.map((lvl) => (
              <button
                key={lvl}
                type="button"
                aria-pressed={profile.learningLevel === lvl}
                data-testid={`profile-cefr-chip-${lvl.toLowerCase()}`}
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
          <span className="stat-num tabular-nums"><bdi dir="ltr" className="mono">{profile.xp.toLocaleString()}</bdi></span>
        </div>
        <div className="stat-box card-soft-mint">
          <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 700 }}>
            {p.statWeeklyWords}
          </span>
          <span className="stat-num tabular-nums"><bdi dir="ltr" className="mono">{profile.weeklyWordsMastered}</bdi></span>
        </div>
        <div className="stat-box card-soft-amber">
          <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 700 }}>
            {p.statQuizzesPlayed}
          </span>
          <span className="stat-num tabular-nums"><bdi dir="ltr" className="mono">{profile.quizzesPlayed}</bdi></span>
        </div>
        <div className="stat-box card-soft-secondary">
          <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 700 }}>
            {p.statBestQuizScore}
          </span>
          <span className="stat-num tabular-nums"><bdi dir="ltr" className="mono">{profile.bestLiveQuizScore.toLocaleString()}</bdi></span>
        </div>
        <div className="stat-box card-soft-amber">
          <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 700 }}>
            {p.statPronunciationStreak}
          </span>
          <span className="stat-num tabular-nums" data-testid="stat-pronunciation-streak">
            <bdi dir="ltr" className="mono">{profile.pronunciationStreak || 0}</bdi>
          </span>
        </div>
        <div className="stat-box card-soft-primary">
          <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 700 }}>
            {p.statSessionsCompleted}
          </span>
          <span className="stat-num tabular-nums"><bdi dir="ltr" className="mono">{sessions.length}</bdi></span>
        </div>
      </section>

      {/* Personal Bests & Study Recap */}
      <ProfilePersonalBestsCard
        mistakesCount={mistakes.length}
        isArabic={isArabic}
        onNavigate={navigate}
      />

      {/* Recharts Proficiency & Activity Visualization */}
      <UserProgressCard />

      {/* Mastery Rank & Achievement System */}
      <AchievementSystem />

      {/* Badges Grid */}
      <ProfileBadgesSection
        earnedBadges={profile.earnedBadges}
        isArabic={isArabic}
        heading={p.badgesHeading(profile.earnedBadges.length, LINGO_BADGES.length)}
        subtitle={p.badgesSubtitle}
        badgeUnlockedLabel={p.badgeUnlocked}
        badgeLockedLabel={p.badgeLocked}
        badgeCopy={p.badgeCopy}
        onNavigate={navigate}
        onPlayClick={() => sfx.playClick()}
      />

      {/* Activity Log */}
      <ProfileActivitySection
        sessions={sessions}
        language={language}
        isArabic={isArabic}
        heading={p.activityHeading}
        countLabel={p.activityCount}
        emptyText={p.activityEmpty}
        ptsUnit={p.ptsUnit}
        activityLabels={p.activityLabels}
        onNavigate={navigate}
        onPlayClick={() => sfx.playClick()}
      />
    </div>
  );
};
