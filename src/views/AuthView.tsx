import React, { useEffect, useRef, useState } from 'react';
import { CefrLevel } from '../types';
import { useApp } from '../context/AppContext';
import { useSound } from '../hooks/useSound';
import { CEFR_LEVELS, CEFR_LABELS } from '../utils/constants';
import {
  AuthPopupBlockedError,
  isEmbeddedIframe,
  loadGoogleIdentityServices,
} from '../services/firebaseClient';
import { LanguageCubeCanvas } from '../components/Canvas3D';
import { ThemeToggle } from '../components/ThemeToggle';
import { hasArabicChars, resolveTextDirection } from '../utils/gameLogic';

export const AuthView: React.FC = () => {
  const {
    googleOAuthClientId,
    signInWithGoogle,
    signInWithGoogleIdToken,
    signInWithGoogleRedirect,
    enterOfflineMode,
    profile,
    setLearningLevel,
    user,
    isOfflineMode,
    navigate,
    toggleSfxMuted,
  } = useApp();
  const { play, muted } = useSound();

  const [nickname, setNickname] = useState(
    profile.displayName && profile.displayName !== 'Offline Explorer' ? profile.displayName : ''
  );
  const [selectedCefr, setSelectedCefr] = useState<string>(profile.learningLevel || CefrLevel.B1);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [popupBlocked, setPopupBlocked] = useState(false);
  const [gisReady, setGisReady] = useState(false);
  const gisBtnRef = useRef<HTMLDivElement | null>(null);
  const signInTokenRef = useRef(signInWithGoogleIdToken);
  signInTokenRef.current = signInWithGoogleIdToken;
  const inIframe = isEmbeddedIframe();
  const standaloneHref = typeof window !== 'undefined' ? window.location.href : '#';

  useEffect(() => {
    if (!googleOAuthClientId) return;
    let active = true;
    void loadGoogleIdentityServices().then((loaded) => {
      if (!active || !loaded || !window.google?.accounts?.id || !gisBtnRef.current) return;
      try {
        window.google.accounts.id.initialize({
          client_id: googleOAuthClientId,
          auto_select: false,
          cancel_on_tap_outside: true,
          itp_support: true,
          callback: (resp) => {
            if (!resp?.credential) return;
            setBusy(true);
            setErrorMsg('');
            void signInTokenRef
              .current(resp.credential)
              .catch((err) => {
                setErrorMsg(
                  err instanceof Error
                    ? err.message
                    : 'Google credential sign-in could not be completed.'
                );
              })
              .finally(() => setBusy(false));
          },
        });
        gisBtnRef.current.innerHTML = '';
        window.google.accounts.id.renderButton(gisBtnRef.current, {
          theme: 'outline',
          size: 'large',
          text: 'continue_with',
          shape: 'pill',
        });
        setGisReady(true);
      } catch {
        setGisReady(false);
      }
    });
    return () => {
      active = false;
    };
  }, [googleOAuthClientId]);

  const handleGoogle = async () => {
    setBusy(true);
    setErrorMsg('');
    setPopupBlocked(false);
    play('button-click');
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Google sign-in popup was cancelled or unavailable. You can use Instant Offline Club below.';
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
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Could not start full-page Google Sign-In. You can use Instant Offline Club below.'
      );
      setBusy(false);
    }
  };

  const handleOffline = async (e: React.FormEvent) => {
    e.preventDefault();
    play('answer-correct');
    await setLearningLevel(selectedCefr);
    enterOfflineMode(nickname.trim() || 'Explorer');
  };

  return (
    <div className="stack-lg" style={{ maxWidth: 700, margin: '16px auto' }} data-testid="auth-view">
      {/* Compact Login Utility Strip */}
      <div className="row-between row-wrap">
        <div className="row" style={{ gap: 10 }}>
          <div className="rail-brand" style={{ width: 38, height: 38, borderRadius: 12, fontSize: '0.92rem' }}>
            LC
          </div>
          <div className="stack-xs" style={{ gap: 1 }}>
            <strong className="small">LingoClub Studio</strong>
            <span className="xs muted">Bilingual English &amp; Arabic Party Learning</span>
          </div>
        </div>
        <div className="row" style={{ gap: 8 }}>
          <button
            type="button"
            className={`sfx-toggle-btn ${muted ? 'is-muted' : 'is-active'}`}
            data-testid="sfx-mute-toggle"
            aria-label={muted ? 'Enable game sound effects' : 'Mute game sound effects'}
            aria-pressed={!muted}
            onClick={toggleSfxMuted}
          >
            <span aria-hidden="true">{muted ? '🔇' : '🔊'}</span>
            <span className="sfx-toggle-label">{muted ? 'Muted' : 'SFX On'}</span>
          </button>
          <ThemeToggle />
        </div>
      </div>

      <section className="hero-banner">
        <div className="hero-banner-media">
          <img src="/assets/img_hero_studio.jpg" alt="LingoClub social English and Arabic learning studio" />
          <div className="hero-banner-overlay row-between row-wrap">
            <div className="stack-xs" style={{ flex: 1, minWidth: 210 }}>
              <span className="xs" style={{ fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase' }}>
                LINGOCLUB STUDIO
              </span>
              <h1 className="display-title" style={{ color: '#FFFFFF', margin: 0 }}>
                Play, Party &amp; Level Up Your English
              </h1>
              <p className="small" style={{ color: 'rgba(255,255,255,0.92)', margin: 0 }}>
                Live trivia rooms, detective mysteries, Roblox &amp; Arabic arcade games, bilingual stories, and Club Lounge stickers.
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
              dir={resolveTextDirection(profile.displayName)}
              className={hasArabicChars(profile.displayName) ? 'arabic-text' : 'bidi-auto'}
            >
              Welcome back, {profile.displayName}!
            </strong>
            <span className="xs muted">Signed in via Google ({user.email || 'Cloud Account'})</span>
          </div>
          <button
            type="button"
            className="btn btn-mint btn-sm"
            onClick={() => {
              play('answer-correct');
              navigate('home');
            }}
          >
            Continue to Studio →
          </button>
        </div>
      ) : null}

      <div className="card stack-md">
        <div className="stack-xs">
          <h2 className="section-title" style={{ margin: 0 }}>
            Cloud Account (Firebase Sync)
          </h2>
          <p className="small muted" style={{ margin: 0 }}>
            Save your XP, badges, 200-word quest progress, and live multiplayer rooms across devices.
          </p>
        </div>

        {errorMsg ? (
          <div className="card card-soft-secondary stack-xs" role="alert" style={{ padding: 12 }}>
            <span className="small">{errorMsg}</span>
            {popupBlocked ? (
              <div className="row-wrap" style={{ gap: 8, marginTop: 4 }}>
                {inIframe ? (
                  <a
                    href={standaloneHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-primary btn-sm"
                    data-testid="auth-open-tab-link"
                  >
                    Open in New Tab to Sign In ↗
                  </a>
                ) : (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={busy}
                    onClick={handleGoogleRedirect}
                    data-testid="auth-redirect-btn"
                  >
                    Use Full-Page Sign-In (No Popup)
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  disabled={busy}
                  onClick={handleGoogle}
                >
                  Retry Popup
                </button>
              </div>
            ) : null}
          </div>
        ) : null}

        <button
          type="button"
          className="btn btn-primary btn-full"
          data-testid="auth-google-btn"
          disabled={busy}
          onClick={handleGoogle}
        >
          {busy ? 'Opening Google Sign-In...' : 'Continue with Google'}
        </button>

        {googleOAuthClientId ? (
          <div
            ref={gisBtnRef}
            data-testid="auth-gis-button"
            style={{
              display: gisReady ? 'flex' : 'none',
              justifyContent: 'center',
              minHeight: gisReady ? 42 : 0,
            }}
          />
        ) : null}

        <div className="row-between row-wrap" style={{ gap: 8 }}>
          <span className="xs muted">
            {inIframe ? 'Popup blocked in preview?' : 'Browser blocking popups?'}
          </span>
          {inIframe ? (
            <a
              href={standaloneHref}
              target="_blank"
              rel="noopener noreferrer"
              className="xs"
              style={{ fontWeight: 700, color: 'var(--primary)' }}
            >
              Open in New Tab to Sign In ↗
            </a>
          ) : (
            <button
              type="button"
              className="btn btn-outline btn-sm"
              disabled={busy}
              onClick={handleGoogleRedirect}
              data-testid="auth-redirect-fallback-btn"
            >
              Sign in without popup →
            </button>
          )}
        </div>

        <hr style={{ border: 0, borderTop: '1px solid var(--outline-soft)', margin: '4px 0' }} />

        <form onSubmit={handleOffline} className="stack-sm" data-testid="auth-offline-form">
          <div className="stack-xs">
            <h2 className="section-title" style={{ margin: 0 }}>
              Instant Offline &amp; Cross-Tab Club
            </h2>
            <p className="small muted" style={{ margin: 0 }}>
              Play solo or host cross-tab local PIN quiz rooms, arcade teams &amp; buzzers without an account.
            </p>
          </div>

          <div className="stack-xs">
            <label htmlFor="auth-nickname" className="field-label">
              Your Display Name
            </label>
            <input
              id="auth-nickname"
              type="text"
              dir="auto"
              className="field"
              data-testid="auth-nickname-input"
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              placeholder="e.g., Maya, Omar, ليلى..."
              maxLength={40}
            />
          </div>

          <div className="stack-xs">
            <span className="field-label">Pick Your Starting CEFR Level</span>
            <div className="row-wrap">
              {CEFR_LEVELS.map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  className={`chip ${selectedCefr === lvl ? 'selected' : ''}`}
                  onClick={() => {
                    play('button-click');
                    setSelectedCefr(lvl);
                  }}
                >
                  {CEFR_LABELS[lvl]}
                </button>
              ))}
            </div>
          </div>

          <button type="submit" className="btn btn-mint btn-full" data-testid="auth-enter-btn">
            Enter Studio Now →
          </button>
        </form>
      </div>
    </div>
  );
};
