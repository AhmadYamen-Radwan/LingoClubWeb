import React, { useEffect, useRef, useState } from 'react';
import { useApp } from '../context/AppContext';
import {
  CEFR_LABELS,
  CEFR_LEVELS,
  computePlayerRank,
  formatRelTime,
  LINGO_BADGES,
} from '../utils/constants';
import { CefrBadge } from '../components/CefrBadge';
import { ThemeToggle } from '../components/ThemeToggle';
import { UserProgressCard } from '../components/UserProgressCard';
import { useTheme } from '../hooks/useTheme';
import { hasArabicChars, resolveTextDirection } from '../utils/gameLogic';
import {
  AuthPopupBlockedError,
  isEmbeddedIframe,
  loadGoogleIdentityServices,
} from '../services/firebaseClient';

export const ProfileView: React.FC = () => {
  const {
    profile,
    isOfflineMode,
    user,
    sessions,
    updateDisplayName,
    setLearningLevel,
    googleOAuthClientId,
    signInWithGoogle,
    signInWithGoogleIdToken,
    signInWithGoogleRedirect,
    signOut,
    sfx,
    toggleSfxMuted,
    reduceEffects,
    toggleReduceEffects,
    hapticsEnabled,
    toggleHaptics,
    toast,
    navigate,
  } = useApp();
  const { hasManualOverride, resetToSystem } = useTheme();

  const [googleBusy, setGoogleBusy] = useState(false);
  const [googleError, setGoogleError] = useState('');
  const [popupBlocked, setPopupBlocked] = useState(false);
  const [gisReady, setGisReady] = useState(false);
  const gisBtnRef = useRef<HTMLDivElement | null>(null);
  const signInTokenRef = useRef(signInWithGoogleIdToken);
  signInTokenRef.current = signInWithGoogleIdToken;
  const inIframe = isEmbeddedIframe();
  const standaloneHref = typeof window !== 'undefined' ? window.location.href : '#';

  useEffect(() => {
    if (!isOfflineMode || !googleOAuthClientId) {
      setGisReady(false);
      return;
    }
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
            setGoogleBusy(true);
            setGoogleError('');
            void signInTokenRef
              .current(resp.credential)
              .catch((err) => {
                const msg = err instanceof Error ? err.message : 'Google Sign-In failed.';
                setGoogleError(msg);
                toast(msg, 'error');
              })
              .finally(() => setGoogleBusy(false));
          },
        });
        gisBtnRef.current.innerHTML = '';
        window.google.accounts.id.renderButton(gisBtnRef.current, {
          theme: 'outline',
          size: 'medium',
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
  }, [googleOAuthClientId, isOfflineMode, toast]);

  const [nameInput, setNameInput] = useState(profile.displayName);
  useEffect(() => {
    setNameInput(profile.displayName);
  }, [profile.displayName]);
  const rank = computePlayerRank(profile.xp);
  const initials = (profile.displayName || 'EX').trim().slice(0, 2).toUpperCase();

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
      const msg = err instanceof Error ? err.message : 'Google Sign-In could not be completed.';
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
      const msg = err instanceof Error ? err.message : 'Google Sign-In redirect failed.';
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
          <h1 className="display-title" style={{ margin: 0 }}>
            👤 Player Profile
          </h1>
          <span className="small muted">
            {isOfflineMode
              ? 'Offline Explorer Mode (Saved locally in this browser)'
              : `Cloud Account · ${user?.email || profile.displayName}`}
          </span>
        </div>
        <button type="button" className="btn btn-outline btn-sm" onClick={() => navigate('home')}>
          ← Home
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
              <span className="badge-pill card-soft-primary">
                {rank.icon} Lv.{rank.level} · {rank.title}
              </span>
              <CefrBadge level={profile.learningLevel} />
              <span className="badge-pill card-soft-amber">🔥 {profile.streak} day streak</span>
            </div>
            <h2
              dir={resolveTextDirection(profile.displayName)}
              className={`section-title bidi-auto ${hasArabicChars(profile.displayName) ? 'arabic-text' : ''}`}
              style={{ margin: 0, overflowWrap: 'anywhere' }}
            >
              {profile.displayName}
            </h2>
            <div className="stack-xs" style={{ gap: 4 }}>
              <div className="row-between">
                <span className="xs muted">
                  {rank.nextRankXp
                    ? `${rank.currentXp.toLocaleString()} / ${rank.nextRankXp.toLocaleString()} XP to next rank`
                    : `${rank.currentXp.toLocaleString()} XP · Max Rank Achieved`}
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
            <label htmlFor="profile-name-input" className="field-label">
              Display Nickname
            </label>
            <div className="row">
              <input
                id="profile-name-input"
                type="text"
                dir="auto"
                className="field flex-1"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                placeholder="Your club nickname"
                maxLength={40}
              />
              <button type="submit" className="btn btn-primary btn-sm">
                Save
              </button>
            </div>
          </form>

          <div className="stack-xs">
            <span className="field-label">Appearance, Audio, Motion &amp; Sync</span>
            <div className="row-wrap">
              <ThemeToggle variant="pill" testId="profile-theme-toggle" announceChanges={false} />
              <button
                type="button"
                aria-pressed={!hasManualOverride}
                aria-label={
                  hasManualOverride
                    ? 'Reset theme preference to match your device system setting'
                    : 'Theme is currently following your device system setting automatically'
                }
                className={`chip ${!hasManualOverride ? 'selected' : ''}`}
                data-testid="profile-theme-auto"
                onClick={() => {
                  sfx.playClick();
                  const next = resetToSystem();
                  toast(`Theme set to follow device setting (${next} mode)`, 'info');
                }}
              >
                {hasManualOverride ? '🖥️ Use System Theme' : '🖥️ System Theme: Auto'}
              </button>
              <button
                type="button"
                className={`chip ${!sfx.muted ? 'selected' : ''}`}
                onClick={toggleSfxMuted}
              >
                {sfx.muted ? '🔇 SFX Muted' : '🔊 SFX Active'}
              </button>
              <button
                type="button"
                aria-pressed={reduceEffects}
                className={`switch-btn ${reduceEffects ? 'is-on' : ''}`}
                onClick={toggleReduceEffects}
                data-testid="reduce-effects-toggle"
              >
                {reduceEffects ? '🐢 Reduced Effects: ON' : '✨ Reduced Effects: OFF'}
              </button>
              <button
                type="button"
                aria-pressed={hapticsEnabled}
                aria-label={
                  hapticsEnabled
                    ? 'Touch vibration feedback is enabled for mobile buttons. Click to mute.'
                    : 'Touch vibration feedback is off. Click to enable.'
                }
                className={`chip ${hapticsEnabled ? 'selected' : ''}`}
                data-no-haptic="true"
                data-testid="haptics-toggle"
                onClick={() => {
                  sfx.playClick();
                  toggleHaptics();
                }}
              >
                {hapticsEnabled ? '📳 Haptics: ON' : '📴 Haptics: OFF'}
              </button>
              {isOfflineMode ? (
                <button
                  type="button"
                  className="btn btn-soft btn-sm"
                  disabled={googleBusy}
                  onClick={() => void handleConnectGoogle()}
                >
                  {googleBusy ? 'Opening Google...' : '☁️ Connect Google Sync'}
                </button>
              ) : (
                <button type="button" className="btn btn-outline btn-sm" onClick={() => void signOut()}>
                  Sign Out
                </button>
              )}
            </div>
            {isOfflineMode && googleOAuthClientId ? (
              <div
                ref={gisBtnRef}
                style={{
                  display: gisReady ? 'flex' : 'none',
                  alignItems: 'center',
                  marginTop: 4,
                }}
              />
            ) : null}
            <span className="xs muted">
              Tip: Press Alt+Shift+T anytime to switch between light and dark mode.
            </span>
            {googleError ? (
              <div className="card card-soft-secondary stack-xs" role="alert" style={{ padding: 10 }}>
                <span className="xs">{googleError}</span>
                {popupBlocked ? (
                  <div className="row-wrap" style={{ gap: 8 }}>
                    {inIframe ? (
                      <a
                        href={standaloneHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn btn-primary btn-sm"
                      >
                        Open in New Tab to Sign In ↗
                      </a>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={googleBusy}
                        onClick={() => void handleConnectGoogleRedirect()}
                      >
                        Use Full-Page Sign-In (No Popup)
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      disabled={googleBusy}
                      onClick={() => void handleConnectGoogle()}
                    >
                      Retry Popup
                    </button>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>

        <div className="stack-xs">
          <span className="field-label">Active CEFR Target Level</span>
          <div className="row-wrap">
            {CEFR_LEVELS.map((lvl) => (
              <button
                key={lvl}
                type="button"
                className={`chip ${profile.learningLevel === lvl ? 'selected' : ''}`}
                onClick={() => void setLearningLevel(lvl)}
              >
                {CEFR_LABELS[lvl]}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Lifetime Stats Grid */}
      <section className="stat-grid" aria-label="Player lifetime statistics">
        <div className="stat-box card-soft-primary">
          <span className="xs muted" style={{ fontWeight: 700 }}>Total XP</span>
          <span className="stat-num mono tabular-nums">{profile.xp.toLocaleString()}</span>
        </div>
        <div className="stat-box card-soft-mint">
          <span className="xs muted" style={{ fontWeight: 700 }}>Weekly Words</span>
          <span className="stat-num mono tabular-nums">{profile.weeklyWordsMastered}</span>
        </div>
        <div className="stat-box card-soft-amber">
          <span className="xs muted" style={{ fontWeight: 700 }}>Quizzes Played</span>
          <span className="stat-num mono tabular-nums">{profile.quizzesPlayed}</span>
        </div>
        <div className="stat-box card-soft-secondary">
          <span className="xs muted" style={{ fontWeight: 700 }}>Best Quiz Score</span>
          <span className="stat-num mono tabular-nums">{profile.bestLiveQuizScore.toLocaleString()}</span>
        </div>
        <div className="stat-box card-soft-amber">
          <span className="xs muted" style={{ fontWeight: 700 }}>Pronunciation Streak</span>
          <span className="stat-num mono tabular-nums" data-testid="stat-pronunciation-streak">
            {profile.pronunciationStreak || 0}
          </span>
        </div>
      </section>

      {/* Recharts Proficiency & Activity Visualization */}
      <UserProgressCard />

      {/* Badges Grid */}
      <section className="card stack-sm">
        <div className="row-between row-wrap">
          <h2 className="card-title" style={{ margin: 0 }}>
            🏅 Club Badges ({profile.earnedBadges.length}/{LINGO_BADGES.length})
          </h2>
          <span className="xs muted">Earn XP &amp; complete quests to unlock all 12</span>
        </div>
        <div className="grid-3">
          {LINGO_BADGES.map((badge) => {
            const earned = profile.earnedBadges.includes(badge.id);
            return (
              <div
                key={badge.id}
                className={`card stack-xs ${earned ? 'card-soft-amber' : ''}`}
                style={{ opacity: earned ? 1 : 0.62, padding: 14 }}
              >
                <div className="row-between">
                  <span style={{ fontSize: '1.55rem' }}>{badge.icon}</span>
                  <span className="badge-pill" style={{ background: earned ? 'var(--accent)' : 'var(--surface-variant)', color: earned ? '#171625' : 'var(--muted)' }}>
                    {earned ? 'UNLOCKED' : 'LOCKED'}
                  </span>
                </div>
                <strong className="small">{badge.title}</strong>
                <span className="xs muted">{badge.criteria}</span>
              </div>
            );
          })}
        </div>
      </section>

      {/* Activity Log */}
      <section className="card stack-sm">
        <div className="row-between row-wrap">
          <h2 className="card-title" style={{ margin: 0 }}>
            Recent Activity Log
          </h2>
          <span className="xs muted">{sessions.length} session(s) recorded</span>
        </div>
        {sessions.length === 0 ? (
          <p className="small muted" style={{ margin: 0 }}>
            Complete quizzes, weekly quests, or arcade runs to build your timeline.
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
                  <span className="xs muted">
                    {s.activityType} · {formatRelTime(s.createdAtMs)}
                  </span>
                </div>
                <div className="row" style={{ flexShrink: 0 }}>
                  <CefrBadge level={s.cefrLevel} />
                  <span className="mono small tabular-nums" style={{ fontWeight: 800 }}>
                    {s.score} pts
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
