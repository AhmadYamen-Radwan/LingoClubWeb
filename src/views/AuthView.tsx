import React, { useState } from 'react';
import { CefrLevel } from '../types';
import { useApp } from '../context/AppContext';
import { useSound } from '../hooks/useSound';
import { CEFR_LEVELS } from '../utils/constants';
import { AuthPopupBlockedError, isEmbeddedIframe } from '../services/firebaseClient';
import { LanguageCubeCanvas } from '../components/Canvas3D';
import { ThemeToggle } from '../components/ThemeToggle';
import { LanguageToggle } from '../components/LanguageToggle';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { hasArabicChars, resolveTextDirection } from '../utils/gameLogic';

export const AuthView: React.FC = () => {
  const {
    signInWithGoogle,
    signInWithGoogleRedirect,
    enterOfflineMode,
    profile,
    setLearningLevel,
    authReady,
    user,
    isOfflineMode,
    navigate,
    toggleSfxMuted,
    theme,
    toggleTheme,
    isArabic,
    uiStrings,
  } = useApp();
  const { play, muted } = useSound();
  const a = uiStrings.auth;

  const [nickname, setNickname] = useState(
    profile.displayName &&
      profile.displayName !== 'Offline Explorer' &&
      profile.displayName !== 'متصفّح محلي'
      ? profile.displayName
      : ''
  );
  const [selectedCefr, setSelectedCefr] = useState<string>(profile.learningLevel || CefrLevel.B1);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [popupBlocked, setPopupBlocked] = useState(false);
  const inIframe = isEmbeddedIframe();
  const standaloneHref = typeof window !== 'undefined' ? window.location.href : '#';

  const handleGoogle = async () => {
    setBusy(true);
    setErrorMsg('');
    setPopupBlocked(false);
    play('button-click');
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : a.popupErrorFallback;
      setErrorMsg(msg);
      setPopupBlocked(
        err instanceof AuthPopupBlockedError ||
          /popup|blocked|closed before completing/i.test(msg)
      );
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleRedirect = async () => {
    setBusy(true);
    setErrorMsg('');
    play('button-click');
    try {
      await signInWithGoogleRedirect();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : a.redirectErrorFallback);
      setBusy(false);
    }
  };

  const handleOffline = async (e: React.FormEvent) => {
    e.preventDefault();
    play('answer-correct');
    await setLearningLevel(selectedCefr);
    enterOfflineMode(nickname.trim() || a.defaultOfflineName);
  };

  return (
    <div
      className="auth-entrance-shell stack-lg"
      data-testid="auth-view"
      dir={isArabic ? 'rtl' : 'ltr'}
    >
      {/* Top Studio Header Bar */}
      <header className="auth-top-bar row-between row-wrap">
        <div className="row" style={{ gap: 12, minWidth: 0 }}>
          <div className="auth-brand-mark" aria-hidden="true">
            <img src="/assets/app_icon_lingoclub.jpg" alt="" />
          </div>
          <div className="stack-xs" style={{ gap: 2, minWidth: 0 }}>
            <strong className={`auth-brand-title ${isArabic ? 'arabic-text' : ''}`}>
              {a.studioName}
            </strong>
            <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
              {a.utilitySubtitle}
            </span>
          </div>
        </div>

        <div className="row row-wrap auth-utility-controls" style={{ gap: 8 }}>
          <PWAInstallButton variant="compact" testId="auth-pwa-install-btn" />
          <LanguageToggle testId="auth-language-toggle" />
          <button
            type="button"
            className={`sfx-toggle-btn ${muted ? 'is-muted' : 'is-active'}`}
            data-testid="sfx-mute-toggle"
            aria-label={muted ? a.sfxEnableAria : a.sfxMuteAria}
            aria-pressed={!muted}
            onClick={toggleSfxMuted}
          >
            <span aria-hidden="true">{muted ? '🔇' : '🔊'}</span>
            <span className={`sfx-toggle-label ${isArabic ? 'arabic-text' : ''}`}>
              {muted ? a.sfxMuted : a.sfxOn}
            </span>
          </button>
          <ThemeToggle theme={theme} onToggle={toggleTheme} testId="theme-toggle" />
        </div>
      </header>

      {/* Responsive Split Studio Entrance: Editorial Stage + Entry Deck */}
      <div className="auth-entrance-grid">
        {/* Left Column: Hero Visual Stage & 3-Tile Feature Strip */}
        <div className="auth-showcase-col stack-md">
          <section className="auth-hero-stage" data-testid="auth-login-intro">
            <img
              className="auth-hero-bg"
              src="/assets/img_hero_studio.jpg"
              alt={isArabic ? 'استوديو LingoClub لتعلّم الإنجليزية والعربية معاً' : 'LingoClub social English and Arabic learning studio'}
            />
            <div className="auth-hero-scrim" aria-hidden="true" />
            <div className="auth-hero-content stack-md">
              <div className="row-between row-wrap" style={{ gap: 10 }}>
                <span className={`auth-hero-eyebrow ${isArabic ? 'arabic-text' : ''}`}>{a.heroEyebrow}</span>
                <LanguageToggle variant="intro" testId="auth-intro-language-toggle" />
              </div>

              <div className="auth-hero-focal">
                <div className="stack-sm flex-1" style={{ minWidth: 0 }}>
                  <h1 className={`auth-hero-title ${isArabic ? 'arabic-text' : ''}`}>
                    {a.heroTitle}
                  </h1>
                  <p className={`auth-hero-lead ${isArabic ? 'arabic-text' : ''}`}>
                    {a.heroSubtitle}
                  </p>
                </div>

                <div className="auth-cube-pedestal">
                  <LanguageCubeCanvas size={108} />
                </div>
              </div>

              <div className={`auth-offline-strip ${isArabic ? 'arabic-text' : ''}`}>
                <span className="auth-offline-dot" aria-hidden="true" />
                <span>{a.offlineReadyLine}</span>
              </div>
            </div>
          </section>

          <div className="auth-showcase-grid">
            {a.showcaseCards.map((item) => (
              <article key={item.id} className="auth-showcase-card">
                <div className="auth-showcase-thumb">
                  <img src={item.image} alt={item.title} loading="lazy" decoding="async" />
                  <span className={`auth-showcase-tag ${isArabic ? 'arabic-text' : ''}`}>
                    {item.tag}
                  </span>
                </div>
                <div className="auth-showcase-body stack-xs" style={{ gap: 3 }}>
                  <h2 className={`auth-showcase-title ${isArabic ? 'arabic-text' : ''}`}>
                    {item.title}
                  </h2>
                  <p className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
                    {item.desc}
                  </p>
                </div>
              </article>
            ))}
          </div>
        </div>

        {/* Right Column: Restoring Pill / Signed-in Resume Card + Cloud / Instant Local Entry Deck */}
        <div className="auth-entry-col stack-md">
          {!authReady ? (
            <div
              className="card card-soft-primary row"
              data-testid="auth-restoring-banner"
              style={{ gap: 10, padding: '10px 14px' }}
            >
              <span aria-hidden="true">⏳</span>
              <span className={`small ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 700 }}>
                {a.restoringSession}
              </span>
            </div>
          ) : null}

          {user && !isOfflineMode ? (
            <div className="card card-soft-mint row-between row-wrap">
              <div className="stack-xs" style={{ gap: 2 }}>
                <strong
                  dir={isArabic ? 'rtl' : resolveTextDirection(profile.displayName)}
                  className={isArabic || hasArabicChars(profile.displayName) ? 'arabic-text' : 'bidi-auto'}
                >
                  {a.welcomeBack(profile.displayName)}
                </strong>
                <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
                  {a.signedInViaGoogle(user.email || a.cloudAccountFallback)}
                </span>
              </div>
              <button
                type="button"
                className={`btn btn-mint btn-sm ${isArabic ? 'arabic-text' : ''}`}
                onClick={() => {
                  play('answer-correct');
                  navigate('home');
                }}
              >
                {a.continueToStudio}
              </button>
            </div>
          ) : null}

          <section className="card auth-entry-deck stack-md">
            <div className="stack-xs">
              <span className={`auth-entry-kicker ${isArabic ? 'arabic-text' : ''}`}>
                {a.entryBadgeLine}
              </span>
              <h2 className={`section-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
                {a.cloudTitle}
              </h2>
              <p className={`small muted ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
                {a.cloudDesc}
              </p>
            </div>

            {errorMsg ? (
              <div className="card card-soft-secondary stack-xs" role="alert" style={{ padding: 12 }}>
                <span className={`small ${isArabic ? 'arabic-text' : ''}`}>{errorMsg}</span>
                {popupBlocked ? (
                  <div className="row-wrap" style={{ gap: 8, marginTop: 4 }}>
                    {inIframe ? (
                      <a
                        href={standaloneHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`btn btn-primary btn-sm ${isArabic ? 'arabic-text' : ''}`}
                        data-testid="auth-open-tab-link"
                      >
                        {a.openInNewTab}
                      </a>
                    ) : (
                      <button
                        type="button"
                        className={`btn btn-primary btn-sm ${isArabic ? 'arabic-text' : ''}`}
                        disabled={busy}
                        onClick={handleGoogleRedirect}
                        data-testid="auth-redirect-btn"
                      >
                        {a.fullPageSignIn}
                      </button>
                    )}
                    <button
                      type="button"
                      className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
                      disabled={busy}
                      onClick={handleGoogle}
                    >
                      {a.retryPopup}
                    </button>
                  </div>
                ) : null}
              </div>
            ) : null}

            <button
              type="button"
              className={`btn btn-primary btn-full ${isArabic ? 'arabic-text' : ''}`}
              data-testid="auth-google-btn"
              disabled={busy}
              onClick={handleGoogle}
            >
              {busy ? a.openingGoogle : a.continueWithGoogle}
            </button>

            <div className="row-between row-wrap" style={{ gap: 8 }}>
              <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
                {inIframe ? a.popupBlockedPreview : a.popupBlockedBrowser}
              </span>
              {inIframe ? (
                <a
                  href={standaloneHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`xs ${isArabic ? 'arabic-text' : ''}`}
                  style={{ fontWeight: 700, color: 'var(--primary)' }}
                >
                  {a.openInNewTab}
                </a>
              ) : (
                <button
                  type="button"
                  className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
                  disabled={busy}
                  onClick={handleGoogleRedirect}
                  data-testid="auth-redirect-fallback-btn"
                >
                  {a.signInWithoutPopup}
                </button>
              )}
            </div>

            <div className="auth-divider">
              <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>{a.orDivider}</span>
            </div>

            <form onSubmit={handleOffline} className="stack-sm" data-testid="auth-offline-form">
              <div className="stack-xs">
                <h2 className={`section-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
                  {a.offlineClubTitle}
                </h2>
                <p className={`small muted ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
                  {a.offlineClubDesc}
                </p>
              </div>

              <div className="stack-xs">
                <label htmlFor="auth-nickname" className={`field-label ${isArabic ? 'arabic-text' : ''}`}>
                  {a.displayNameLabel}
                </label>
                <input
                  id="auth-nickname"
                  type="text"
                  dir="auto"
                  className="field"
                  data-testid="auth-nickname-input"
                  value={nickname}
                  onChange={(e) => setNickname(e.target.value)}
                  placeholder={a.displayNamePlaceholder}
                  maxLength={40}
                  aria-describedby="auth-nickname-hint"
                />
                <span id="auth-nickname-hint" className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
                  {nickname.trim()
                    ? isArabic
                      ? `ستدخل باسم «${nickname.trim()}» (يمكنك تغييره لاحقاً من الملف الشخصي).`
                      : `Joining as “${nickname.trim()}” (you can change this anytime in Profile).`
                    : isArabic
                      ? `اترك الحقل فارغاً للدخول باسم «${a.defaultOfflineName}».`
                      : `Leave blank to join as “${a.defaultOfflineName}”.`}
                </span>
              </div>

              <div className="stack-xs">
                <span className={`field-label ${isArabic ? 'arabic-text' : ''}`}>{a.cefrLabel}</span>
                <div className="row-wrap" role="group" aria-label={a.cefrLabel}>
                  {CEFR_LEVELS.map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      aria-pressed={selectedCefr === lvl}
                      data-testid={`auth-cefr-chip-${lvl.toLowerCase()}`}
                      className={`chip ${selectedCefr === lvl ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
                      onClick={() => {
                        play('button-click');
                        setSelectedCefr(lvl);
                      }}
                    >
                      {a.cefrLabels[lvl as 'A1' | 'A2' | 'B1' | 'B2']}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="submit"
                className={`btn btn-mint btn-lg btn-full ${isArabic ? 'arabic-text' : ''}`}
                data-testid="auth-enter-btn"
              >
                {a.enterStudioBtn}
              </button>
            </form>
          </section>
        </div>
      </div>
    </div>
  );
};
