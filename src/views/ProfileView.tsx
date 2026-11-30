import React, { useEffect, useRef, useState } from 'react';
import { useApp } from '../context/AppContext';
import {
  CEFR_LEVELS,
  computePlayerRank,
  LINGO_BADGES,
} from '../utils/constants';
import { CefrBadge } from '../components/CefrBadge';
import { ThemeToggle } from '../components/ThemeToggle';
import { UserProgressCard } from '../components/UserProgressCard';
import { AchievementSystem } from '../components/AchievementSystem';
import { useTheme } from '../hooks/useTheme';
import { hasArabicChars, resolveTextDirection } from '../utils/gameLogic';
import {
  computeAchievementMetrics,
  getRankDisplayTitle,
  resolveAchievementRank,
} from '../utils/achievementSystem';
import {
  formatRelTimeLocalized,
  getActivityLabel,
  getCefrLabel,
  getLocalizedBadges,
  getPlayerRankTitle,
} from '../utils/i18n';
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
    weeklyProgress,
    cardMasteryMap,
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
    uiLanguage,
    isArabic,
    tr,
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
                const msg = err instanceof Error ? err.message : tr('Google Sign-In failed.', 'فشل تسجيل الدخول عبر غوغل.');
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
  }, [googleOAuthClientId, isOfflineMode, toast, tr]);

  const [nameInput, setNameInput] = useState(profile.displayName);
  useEffect(() => {
    setNameInput(profile.displayName);
  }, [profile.displayName]);
  const rank = computePlayerRank(profile.xp);
  const rankTitle = getPlayerRankTitle(rank.level, rank.title, uiLanguage);
  const achievementMetrics = computeAchievementMetrics({
    profile,
    weeklyProgress,
    cardMasteryMap,
    sessions,
  });
  const achievementRank = resolveAchievementRank(achievementMetrics).currentRank;
  const localizedBadges = getLocalizedBadges(uiLanguage);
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
      const msg = err instanceof Error ? err.message : tr('Google Sign-In could not be completed.', 'ما قدرنا نكمّل الدخول بحساب غوغل.');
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
      const msg = err instanceof Error ? err.message : tr('Google Sign-In redirect failed.', 'فشل التحويل لصفحة غوغل.');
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
            {tr('👤 Player Profile', '👤 ملفّي وإنجازاتي')}
          </h1>
          <span className="small muted">
            {isOfflineMode
              ? tr('Offline Explorer Mode (Saved locally in this browser)', 'الوضع المحلي (تقدّمك محفوظ عهاد المتصفّح)')
              : tr(`Cloud Account · ${user?.email || profile.displayName}`, `حساب سحابي · ${user?.email || profile.displayName}`)}
          </span>
        </div>
        <button type="button" className="btn btn-outline btn-sm" onClick={() => navigate('home')}>
          {tr('← Home', '→ الرئيسية')}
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
                {rank.icon} {isArabic ? `مستوى ${rank.level} · ${rankTitle}` : `Lv.${rank.level} · ${rankTitle}`}
              </span>
              <span className="badge-pill card-soft-mint" data-testid="profile-achievement-rank-pill">
                {achievementRank.icon} {getRankDisplayTitle(achievementRank, uiLanguage)}
              </span>
              <CefrBadge level={profile.learningLevel} />
              <span className="badge-pill card-soft-amber">
                {isArabic ? `🔥 سلسلة ${profile.streak} أيام` : `🔥 ${profile.streak} day streak`}
              </span>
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
                    ? isArabic
                      ? `${rank.currentXp.toLocaleString()} / ${rank.nextRankXp.toLocaleString()} XP للرتبة الجاية`
                      : `${rank.currentXp.toLocaleString()} / ${rank.nextRankXp.toLocaleString()} XP to next rank`
                    : isArabic
                    ? `${rank.currentXp.toLocaleString()} XP · وصلت لأعلى رتبة!`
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
              {tr('Display Nickname', 'الاسم الظاهر بالنادي')}
            </label>
            <div className="row">
              <input
                id="profile-name-input"
                type="text"
                dir="auto"
                className="field flex-1"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                placeholder={tr('Your club nickname', 'لقبك بالنادي')}
                maxLength={40}
              />
              <button type="submit" className="btn btn-primary btn-sm">
                {tr('Save', 'حفظ')}
              </button>
            </div>
          </form>

          <div className="stack-xs">
            <span className="field-label">{tr('Appearance, Audio, Motion & Sync', 'الشكل والصوت والحركة والمزامنة')}</span>
            <div className="row-wrap">
              <ThemeToggle variant="pill" testId="profile-theme-toggle" announceChanges={false} />
              <button
                type="button"
                aria-pressed={!hasManualOverride}
                aria-label={
                  hasManualOverride
                    ? tr('Reset theme preference to match your device system setting', 'رجّع المظهر حسب إعدادات جهازك')
                    : tr('Theme is currently following your device system setting automatically', 'المظهر ماشي تلقائياً مع نظام الجهاز')
                }
                className={`chip ${!hasManualOverride ? 'selected' : ''}`}
                data-testid="profile-theme-auto"
                onClick={() => {
                  sfx.playClick();
                  const next = resetToSystem();
                  toast(
                    isArabic
                      ? `المظهر صار يمشي مع الجهاز (${next === 'dark' ? 'الداكن' : 'الفاتح'})`
                      : `Theme set to follow device setting (${next} mode)`,
                    'info'
                  );
                }}
              >
                {hasManualOverride ? tr('🖥️ Use System Theme', '🖥️ حسب الجهاز') : tr('🖥️ System Theme: Auto', '🖥️ مظهر الجهاز: تلقائي')}
              </button>
              <button
                type="button"
                aria-pressed={!sfx.muted}
                aria-label={sfx.muted ? tr('Enable game sound effects', 'شغّل أصوات اللعب') : tr('Mute game sound effects', 'كتم أصوات اللعب')}
                className={`chip ${!sfx.muted ? 'selected' : ''}`}
                data-testid="profile-sfx-toggle"
                onClick={toggleSfxMuted}
              >
                {sfx.muted ? tr('🔇 SFX Muted', '🔇 الصوت مكتوم') : tr('🔊 SFX Active', '🔊 الصوت شغّال')}
              </button>
              <button
                type="button"
                aria-pressed={reduceEffects}
                className={`switch-btn ${reduceEffects ? 'is-on' : ''}`}
                onClick={toggleReduceEffects}
                data-testid="reduce-effects-toggle"
              >
                {reduceEffects ? tr('🐢 Reduced Effects: ON', '🐢 تقليل الحركة: شغّال') : tr('✨ Reduced Effects: OFF', '✨ تقليل الحركة: مطفّى')}
              </button>
              <button
                type="button"
                aria-pressed={hapticsEnabled}
                aria-label={
                  hapticsEnabled
                    ? tr('Touch vibration feedback is enabled for mobile buttons. Click to mute.', 'الاهتزاز شغّال لأزرار الموبايل. اكبس لتوقّفه.')
                    : tr('Touch vibration feedback is off. Click to enable.', 'الاهتزاز مطفّى. اكبس لتشغّله.')
                }
                className={`chip ${hapticsEnabled ? 'selected' : ''}`}
                data-no-haptic="true"
                data-testid="haptics-toggle"
                onClick={() => {
                  sfx.playClick();
                  toggleHaptics();
                }}
              >
                {hapticsEnabled ? tr('📳 Haptics: ON', '📳 الاهتزاز: شغّال') : tr('📴 Haptics: OFF', '📴 الاهتزاز: مطفّى')}
              </button>
              {isOfflineMode ? (
                <button
                  type="button"
                  className="btn btn-soft btn-sm"
                  disabled={googleBusy}
                  onClick={() => void handleConnectGoogle()}
                >
                  {googleBusy ? tr('Opening Google...', 'عم نفتح غوغل...') : tr('☁️ Connect Google Sync', '☁️ اربط بحساب Google')}
                </button>
              ) : (
                <button type="button" className="btn btn-outline btn-sm" onClick={() => void signOut()}>
                  {tr('Sign Out', 'تسجيل خروج')}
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
              {tr(
                'Tip: Press Alt+Shift+T anytime to switch between light and dark mode.',
                'ملاحظة: فيك تكبس Alt+Shift+T بأي وقت لتبدّل بين الفاتح والداكن.'
              )}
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
                        {tr('Open in New Tab to Sign In ↗', 'افتح بصفحة جديدة ↗')}
                      </a>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={googleBusy}
                        onClick={() => void handleConnectGoogleRedirect()}
                      >
                        {tr('Use Full-Page Sign-In (No Popup)', 'تسجيل بصفحة كاملة')}
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      disabled={googleBusy}
                      onClick={() => void handleConnectGoogle()}
                    >
                      {tr('Retry Popup', 'جرّب مرّة تانية')}
                    </button>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>

        <div className="stack-xs">
          <span className="field-label">{tr('Active CEFR Target Level', 'مستوى اللغة المستهدف (CEFR)')}</span>
          <div className="row-wrap">
            {CEFR_LEVELS.map((lvl) => (
              <button
                key={lvl}
                type="button"
                className={`chip ${profile.learningLevel === lvl ? 'selected' : ''}`}
                onClick={() => void setLearningLevel(lvl)}
              >
                {getCefrLabel(lvl, uiLanguage)}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Lifetime Stats Grid */}
      <section className="stat-grid" aria-label={tr('Player lifetime statistics', 'إحصائيات اللاعب')}>
        <div className="stat-box card-soft-primary">
          <span className="xs muted" style={{ fontWeight: 700 }}>{tr('Total XP', 'مجموع XP')}</span>
          <span className="stat-num mono tabular-nums">{profile.xp.toLocaleString()}</span>
        </div>
        <div className="stat-box card-soft-mint">
          <span className="xs muted" style={{ fontWeight: 700 }}>{tr('Weekly Words', 'كلمات الأسبوع')}</span>
          <span className="stat-num mono tabular-nums">{profile.weeklyWordsMastered}</span>
        </div>
        <div className="stat-box card-soft-amber">
          <span className="xs muted" style={{ fontWeight: 700 }}>{tr('Quizzes Played', 'المسابقات')}</span>
          <span className="stat-num mono tabular-nums">{profile.quizzesPlayed}</span>
        </div>
        <div className="stat-box card-soft-secondary">
          <span className="xs muted" style={{ fontWeight: 700 }}>{tr('Best Quiz Score', 'أعلى علامة مسابقة')}</span>
          <span className="stat-num mono tabular-nums">{profile.bestLiveQuizScore.toLocaleString()}</span>
        </div>
        <div className="stat-box card-soft-amber">
          <span className="xs muted" style={{ fontWeight: 700 }}>{tr('Pronunciation Streak', 'سلسلة النطق')}</span>
          <span className="stat-num mono tabular-nums" data-testid="stat-pronunciation-streak">
            {profile.pronunciationStreak || 0}
          </span>
        </div>
      </section>

      {/* Recharts Proficiency & Activity Visualization */}
      <UserProgressCard />

      {/* Achievement & Mastery Rank System */}
      <AchievementSystem />

      {/* Badges Grid */}
      <section className="card stack-sm">
        <div className="row-between row-wrap">
          <h2 className="card-title" style={{ margin: 0 }}>
            {isArabic
              ? `🏅 أوسمة النادي (${profile.earnedBadges.length}/${LINGO_BADGES.length})`
              : `🏅 Club Badges (${profile.earnedBadges.length}/${LINGO_BADGES.length})`}
          </h2>
          <span className="xs muted">
            {tr('Earn XP & complete quests to unlock all 12', 'اجمع نقاط XP وخلّص المهمّات لتفتح الـ 12 وسام')}
          </span>
        </div>
        <div className="grid-3">
          {localizedBadges.map((badge) => {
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
                    {earned ? tr('UNLOCKED', 'مفتوح') : tr('LOCKED', 'مقفول')}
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
            {tr('Recent Activity Log', 'آخر النشاطات')}
          </h2>
          <span className="xs muted">
            {isArabic ? `${sessions.length} جولة مسجّلة` : `${sessions.length} session(s) recorded`}
          </span>
        </div>
        {sessions.length === 0 ? (
          <p className="small muted" style={{ margin: 0 }}>
            {tr(
              'Complete quizzes, weekly quests, or arcade runs to build your timeline.',
              'خلّص مسابقات أو مهمّات أسبوعية أو جولات أركيد ليتعبّى سجلّك هون.'
            )}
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
                    {getActivityLabel(s.activityType, uiLanguage)} · {formatRelTimeLocalized(s.createdAtMs, uiLanguage)}
                  </span>
                </div>
                <div className="row" style={{ flexShrink: 0 }}>
                  <CefrBadge level={s.cefrLevel} />
                  <span className="mono small tabular-nums" style={{ fontWeight: 800 }}>
                    {s.score} {tr('pts', 'نقطة')}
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
