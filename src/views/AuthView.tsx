import React, { useState } from 'react';
import { CefrLevel } from '../types';
import { useApp } from '../context/AppContext';
import { useSound } from '../hooks/useSound';
import { CEFR_LEVELS } from '../utils/constants';
import { AuthPopupBlockedError, isEmbeddedIframe } from '../services/firebaseClient';
import { LanguageCubeCanvas } from '../components/Canvas3D';
import { ThemeToggle } from '../components/ThemeToggle';
import { LanguageToggle } from '../components/LanguageToggle';
import { hasArabicChars, resolveTextDirection } from '../utils/gameLogic';

export const AuthView: React.FC = () => {
  const {
    signInWithGoogle,
    signInWithGoogleRedirect,
    enterOfflineMode,
    profile,
    setLearningLevel,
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
      className="stack-lg"
      style={{ maxWidth: 700, margin: '16px auto' }}
      data-testid="auth-view"
      dir={isArabic ? 'rtl' : 'ltr'}
    >
      {/* Compact Login Utility Strip */}
      <div className="row-between row-wrap">
        <div className="row" style={{ gap: 10 }}>
          <div className="rail-brand" style={{ width: 38, height: 38, borderRadius: 12, fontSize: '0.92rem' }}>
            LC
          </div>
          <div className="stack-xs" style={{ gap: 1 }}>
            <strong className={`small ${isArabic ? 'arabic-text' : ''}`}>{a.studioName}</strong>
            <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>{a.utilitySubtitle}</span>
          </div>
        </div>
        <div className="row row-wrap auth-utility-controls" style={{ gap: 8 }}>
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
      </div>

      {/* Login Intro Hero Banner with Embedded Bilingual Language Switcher */}
      <section className="hero-banner" data-testid="auth-login-intro">
        <div className="hero-banner-media">
          <img src="/assets/img_hero_studio.jpg" alt="LingoClub social English and Arabic learning studio" />
          <div className="hero-banner-overlay row-between row-wrap">
            <div className="stack-xs" style={{ flex: 1, minWidth: 210 }}>
              <div className="row-between row-wrap" style={{ gap: 8 }}>
                <span className="xs" style={{ fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase' }}>
                  {a.heroEyebrow}
                </span>
                <LanguageToggle variant="intro" testId="auth-intro-language-toggle" />
              </div>
              <h1 className={`display-title ${isArabic ? 'arabic-text' : ''}`} style={{ color: '#FFFFFF', margin: 0 }}>
                {a.heroTitle}
              </h1>
              <p className={`small ${isArabic ? 'arabic-text' : ''}`} style={{ color: 'rgba(255,255,255,0.92)', margin: 0 }}>
                {a.heroSubtitle}
              </p>
            </div>
            <LanguageCubeCanvas size={98} />
          </div>
        </div>
      </section>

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

      <div className="card stack-md">
        <div className="stack-xs">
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

        <hr style={{ border: 0, borderTop: '1px solid var(--outline-soft)', margin: '4px 0' }} />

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
            />
          </div>

          <div className="stack-xs">
            <span className={`field-label ${isArabic ? 'arabic-text' : ''}`}>{a.cefrLabel}</span>
            <div className="row-wrap">
              {CEFR_LEVELS.map((lvl) => (
                <button
                  key={lvl}
                  type="button"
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
            className={`btn btn-mint btn-full ${isArabic ? 'arabic-text' : ''}`}
            data-testid="auth-enter-btn"
          >
            {a.enterStudioBtn}
          </button>
        </form>
      </div>
    </div>
  );
};
