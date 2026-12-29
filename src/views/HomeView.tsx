import React, { useCallback, useState } from 'react';
import { AppRoute } from '../types';
import { useApp } from '../context/AppContext';
import { DailyGoalRingCanvas, LanguageCubeCanvas } from '../components/Canvas3D';
import { CefrBadge } from '../components/CefrBadge';
import { hasArabicChars, resolveTextDirection } from '../utils/gameLogic';
import { DAILY_XP_TARGET, epochDayNow } from '../utils/constants';
import { DailyQuestsCard } from '../components/DailyQuestsCard';
import { DailySrsSummaryCard } from '../components/DailySrsSummaryCard';
import { HomeMistakesModal } from '../components/home/HomeMistakesModal';
import { HomeRoomBanners } from '../components/home/HomeRoomBanners';
import { useSound } from '../hooks/useSound';
import { SPEAKING_COMPETITION_CHALLENGES } from '../utils/speakingCompetition';
import {
  filterActiveCloudRooms,
  formatRoomErrorMessage,
  isRoomNotFoundLikeError,
} from '../utils/roomAccess';

interface ModeTileConfig {
  route:
    | 'quiz'
    | 'arcade'
    | 'guessing'
    | 'puzzles'
    | 'roleplay'
    | 'speaking'
    | 'curriculum'
    | 'cards'
    | 'audiobooks'
    | 'dictionary'
    | 'chat';
  icon: string;
  accentBg: string;
}

const MODE_TILE_CONFIGS: ModeTileConfig[] = [
  { route: 'quiz', icon: '⚡', accentBg: 'var(--primary-soft)' },
  { route: 'arcade', icon: '🎮', accentBg: 'var(--secondary-soft)' },
  { route: 'guessing', icon: '🎭', accentBg: 'var(--purple-soft)' },
  { route: 'puzzles', icon: '🧩', accentBg: 'var(--sky-soft)' },
  { route: 'roleplay', icon: '🎙️', accentBg: 'var(--blue-soft)' },
  { route: 'speaking', icon: '🗣️', accentBg: 'var(--accent-soft)' },
  { route: 'curriculum', icon: '📅', accentBg: 'var(--tertiary-soft)' },
  { route: 'cards', icon: '🃏', accentBg: 'var(--accent-soft)' },
  { route: 'audiobooks', icon: '🎧', accentBg: 'var(--tertiary-soft)' },
  { route: 'dictionary', icon: '📖', accentBg: 'var(--primary-soft)' },
  { route: 'chat', icon: '💬', accentBg: 'var(--sky-soft)' },
];

const MODE_TILE_GROUPS: Array<{
  id: 'practice' | 'study' | 'live';
  titleEn: string;
  titleAr: string;
  routes: ModeTileConfig['route'][];
}> = [
  {
    id: 'practice',
    titleEn: 'Practice & Speaking',
    titleAr: 'التدريب والمحادثة',
    routes: ['roleplay', 'speaking', 'guessing', 'puzzles'],
  },
  {
    id: 'study',
    titleEn: 'Study & Reference',
    titleAr: 'الدراسة والمرجع',
    routes: ['curriculum', 'cards', 'audiobooks', 'dictionary'],
  },
  {
    id: 'live',
    titleEn: 'Live & Social',
    titleAr: 'المباشر والتفاعل',
    routes: ['quiz', 'arcade', 'chat'],
  },
];

const HOME_SECTIONS_STORAGE_KEY = 'lingoclub_home_sections_v1';

interface HomeSectionsState {
  quests: boolean;
  studios: boolean;
}

const DEFAULT_HOME_SECTIONS: HomeSectionsState = {
  quests: true,
  studios: true,
};

function loadHomeSectionsState(): HomeSectionsState {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return DEFAULT_HOME_SECTIONS;
    const raw = window.localStorage.getItem(HOME_SECTIONS_STORAGE_KEY);
    if (!raw) return DEFAULT_HOME_SECTIONS;
    const parsed = JSON.parse(raw) as Partial<HomeSectionsState>;
    return {
      quests: typeof parsed.quests === 'boolean' ? parsed.quests : DEFAULT_HOME_SECTIONS.quests,
      studios: typeof parsed.studios === 'boolean' ? parsed.studios : DEFAULT_HOME_SECTIONS.studios,
    };
  } catch {
    return DEFAULT_HOME_SECTIONS;
  }
}

export const HomeView: React.FC = () => {
  const {
    profile,
    mistakes,
    resolveMistake,
    clearMistakes,
    activeRoomBookmark,
    setRoomBookmark,
    rejoinBookmarkedRoom,
    navigate,
    joinRoomByPin,
    joinHostArcadeRoom,
    joinSpeakingRoomByPin,
    activeHostArcadeRooms,
    cloudQuizRooms,
    cloudSpeakingRooms,
    toast,
    roomSession,
    hostArcadeRoom,
    speakingRoom,
    isArabic,
    uiStrings,
    isSiteOwner,
    dailyDigestPending,
  } = useApp();
  const { play: playGameSound } = useSound();
  const h = uiStrings.home;
  const [pinInput, setPinInput] = useState('');
  const [joining, setJoining] = useState(false);
  const [mistakesOpen, setMistakesOpen] = useState(false);
  const [dailyNoticeDismissed, setDailyNoticeDismissed] = useState(false);
  const [openSections, setOpenSections] = useState<HomeSectionsState>(() => loadHomeSectionsState());

  const toggleSection = useCallback((key: keyof HomeSectionsState) => {
    setOpenSections((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        window.localStorage?.setItem(HOME_SECTIONS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage write failure in private browsing
      }
      return next;
    });
  }, []);

  const focusJoinPinInput = useCallback(() => {
    const el = document.getElementById('home-pin-input') as HTMLInputElement | null;
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      window.setTimeout(() => el.focus(), 160);
    }
  }, []);

  const todayEpoch = epochDayNow();
  const dailyXpToday =
    profile.dailyXpEpochDay === todayEpoch ? Math.max(0, Number(profile.dailyXp || 0)) : 0;
  const dailyPct = Math.min(100, Math.round((dailyXpToday / DAILY_XP_TARGET) * 100));

  const displayPlayerName =
    isArabic && profile.displayName === 'Offline Explorer'
      ? uiStrings.auth.defaultOfflineName
      : profile.displayName;

  const showBookmarkBanner = Boolean(
    activeRoomBookmark &&
      !(activeRoomBookmark.kind === 'QUIZ' && roomSession?.room && roomSession.roomCode === activeRoomBookmark.roomCode) &&
      !(activeRoomBookmark.kind === 'ARCADE' && hostArcadeRoom && hostArcadeRoom.roomCode === activeRoomBookmark.roomCode) &&
      !(activeRoomBookmark.kind === 'SPEAKING' && speakingRoom && speakingRoom.roomCode === activeRoomBookmark.roomCode)
  );

  const discoverableCloudRooms = React.useMemo(() => {
    const quiz = filterActiveCloudRooms(cloudQuizRooms, ['PODIUM', 'FINISHED'])
      .filter((r) => r.roomCode !== roomSession?.roomCode)
      .slice(0, 4)
      .map((r) => ({
        kind: 'QUIZ' as const,
        roomCode: r.roomCode,
        title: r.quizTitle,
        hostName: r.hostName,
        playersCount: 0,
      }));
    const arcade = filterActiveCloudRooms(activeHostArcadeRooms, ['FINISHED'])
      .filter((r) => r.roomCode !== hostArcadeRoom?.roomCode)
      .slice(0, 4)
      .map((r) => ({
        kind: 'ARCADE' as const,
        roomCode: r.roomCode,
        title: r.gameTitle,
        hostName: r.hostName,
        playersCount: Object.keys(r.players || {}).length,
      }));
    const speaking = filterActiveCloudRooms(cloudSpeakingRooms, ['FINISHED'])
      .filter(
        (r) =>
          r.roomCode !== speakingRoom?.roomCode && r.roomCode !== activeRoomBookmark?.roomCode
      )
      .slice(0, 4)
      .map((r) => ({
        kind: 'SPEAKING' as const,
        roomCode: r.roomCode,
        title:
          SPEAKING_COMPETITION_CHALLENGES.find((c) => c.id === r.challengeId)?.title ||
          (isArabic ? 'تحدي التحدث' : 'Speaking Competition'),
        hostName: r.hostName,
        playersCount: Object.keys(r.players || {}).length,
      }));
    return [...quiz, ...arcade, ...speaking].slice(0, 6);
  }, [
    activeHostArcadeRooms,
    activeRoomBookmark?.roomCode,
    cloudQuizRooms,
    cloudSpeakingRooms,
    hostArcadeRoom?.roomCode,
    isArabic,
    roomSession?.roomCode,
    speakingRoom?.roomCode,
  ]);

  const tryJoinSpeakingByPin = async (clean: string) => {
    await joinSpeakingRoomByPin({
      roomCode: clean,
      nickname: profile.displayName || 'Speaker',
      avatarColor: 'CORAL',
      preferredMode: 'AUTO',
    });
    playGameSound('answer-correct');
    navigate('speaking');
  };

  const handleQuickJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = pinInput.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (clean.length !== 6) {
      toast(h.invalidPinToast, 'error');
      return;
    }
    setJoining(true);
    try {
      try {
        await joinRoomByPin({
          roomCode: clean,
          nickname: profile.displayName,
          avatarColor: 'INDIGO',
        });
        playGameSound('answer-correct');
        navigate('quiz');
        return;
      } catch (quizErr) {
        if (!isRoomNotFoundLikeError(quizErr)) {
          throw quizErr;
        }
      }

      try {
        await joinHostArcadeRoom({
          roomCode: clean,
          nickname: profile.displayName,
        });
        playGameSound('answer-correct');
        navigate('arcade');
        return;
      } catch (arcadeErr) {
        if (!isRoomNotFoundLikeError(arcadeErr)) {
          throw arcadeErr;
        }
      }

      await tryJoinSpeakingByPin(clean);
    } catch (err) {
      playGameSound('answer-wrong');
      toast(formatRoomErrorMessage(err, h.pinNotFoundToast), 'error');
    } finally {
      setJoining(false);
    }
  };

  return (
    <div dir={isArabic ? 'rtl' : 'ltr'} className="stack-lg home-page-stack">
      {/* Studio Hero Banner */}
      <section className="hero-banner home-hero-banner">
        <div className="hero-banner-media">
          <img
            src="/assets/img_hero_studio.jpg"
            alt={isArabic ? 'مساحة استوديو LingoClub' : 'LingoClub studio workspace'}
          />
          <div className="hero-banner-overlay row-between row-wrap">
            <div className="stack-xs" style={{ flex: 1, minWidth: 200 }}>
              <div className="row-wrap">
                <CefrBadge level={profile.learningLevel} />
                <span
                  className={`badge-pill ${isArabic ? 'arabic-text' : ''}`}
                  style={{ background: 'rgba(255,255,255,0.2)', color: '#FFFFFF' }}
                >
                  {h.streakBadge(profile.streak)}
                </span>
              </div>
              <h1 className={`display-title ${isArabic ? 'arabic-text' : ''}`} style={{ color: '#FFFFFF', margin: 0 }}>
                {isArabic ? (
                  <>
                    مرحباً{' '}
                    <bdi
                      dir={resolveTextDirection(displayPlayerName)}
                      className={hasArabicChars(displayPlayerName) ? 'arabic-text' : ''}
                    >
                      {displayPlayerName}
                    </bdi>
                    !
                  </>
                ) : (
                  <>
                    Hey{' '}
                    <bdi
                      dir={resolveTextDirection(displayPlayerName)}
                      className={hasArabicChars(displayPlayerName) ? 'arabic-text' : ''}
                    >
                      {displayPlayerName}
                    </bdi>
                    !
                  </>
                )}
              </h1>
              <p className={`small ${isArabic ? 'arabic-text' : ''}`} style={{ color: 'rgba(255,255,255,0.92)', margin: 0 }}>
                {h.heroSubtitle}
              </p>
              <div className="row-wrap home-hero-ctas" style={{ paddingTop: 4 }}>
                <button
                  type="button"
                  className={`btn btn-primary btn-sm ${isArabic ? 'arabic-text' : ''}`}
                  onClick={() => navigate('quiz')}
                >
                  {h.startQuizCta}
                </button>
                <button
                  type="button"
                  className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
                  style={{
                    background: 'rgba(17, 24, 39, 0.62)',
                    color: '#FFFFFF',
                    borderColor: 'rgba(255, 255, 255, 0.55)',
                  }}
                  onClick={() => navigate('arcade')}
                >
                  {h.openArcadeCta}
                </button>
              </div>
            </div>
            <div className="hero-cube-slot">
              <LanguageCubeCanvas size={96} />
            </div>
          </div>
        </div>
      </section>

      {/* Compact Quick-Actions Strip */}
      <nav
        className="home-quick-actions"
        aria-label={isArabic ? 'إجراءات سريعة' : 'Quick actions'}
        data-testid="home-quick-actions"
      >
        <button
          type="button"
          className={`home-quick-action-btn ${isArabic ? 'arabic-text' : ''}`}
          data-testid="quick-action-host-quiz"
          onClick={() => navigate('quiz')}
        >
          <span className="home-quick-action-icon" aria-hidden="true">⚡</span>
          <span>{isArabic ? 'استضافة اختبار' : 'Host Quiz'}</span>
        </button>
        <button
          type="button"
          className={`home-quick-action-btn ${isArabic ? 'arabic-text' : ''}`}
          data-testid="quick-action-join-pin"
          onClick={focusJoinPinInput}
        >
          <span className="home-quick-action-icon" aria-hidden="true">🔑</span>
          <span>{isArabic ? 'دخول بالرمز' : 'Join PIN'}</span>
        </button>
        <button
          type="button"
          className={`home-quick-action-btn ${isArabic ? 'arabic-text' : ''}`}
          data-testid="quick-action-mistakes"
          onClick={() => setMistakesOpen(true)}
        >
          <span className="home-quick-action-icon" aria-hidden="true">📝</span>
          <span>{isArabic ? 'الأخطاء' : 'Mistakes'}</span>
          {mistakes.length > 0 ? (
            <span dir="ltr" className="home-quick-action-badge tabular-nums">{mistakes.length}</span>
          ) : null}
        </button>
        <button
          type="button"
          className={`home-quick-action-btn ${isArabic ? 'arabic-text' : ''}`}
          data-testid="quick-action-create-quiz"
          onClick={() => {
            try {
              window.sessionStorage?.setItem('lingoclub_open_quiz_studio', 'new');
            } catch {
              // Ignore sessionStorage error
            }
            navigate('quiz');
          }}
        >
          <span className="home-quick-action-icon" aria-hidden="true">✨</span>
          <span>{isArabic ? 'إنشاء اختبار' : 'Create Quiz'}</span>
        </button>
        <button
          type="button"
          className={`home-quick-action-btn ${isArabic ? 'arabic-text' : ''}`}
          data-testid="quick-action-tutor-chamber"
          onClick={() => navigate('tutor')}
        >
          <span className="home-quick-action-icon" aria-hidden="true">🎓</span>
          <span>{isArabic ? 'قاعة المعلم' : 'Tutor Chamber'}</span>
        </button>
      </nav>

      {/* Daily Spaced-Repetition Due Card */}
      <DailySrsSummaryCard compact />

      {/* Room & Owner Banners */}
      <HomeRoomBanners
        isArabic={isArabic}
        isSiteOwner={isSiteOwner}
        dailyDigestPending={dailyDigestPending}
        dailyNoticeDismissed={dailyNoticeDismissed}
        showBookmarkBanner={showBookmarkBanner}
        activeRoomBookmark={activeRoomBookmark}
        roomSessionCode={roomSession?.room ? roomSession.roomCode : undefined}
        roomSessionTitle={roomSession?.room?.quizTitle}
        roomSessionStatus={roomSession?.room?.status}
        roomSessionPlayersCount={roomSession?.players.length || 0}
        hostArcadeRoom={hostArcadeRoom}
        speakingRoom={speakingRoom}
        cloudRoomBadge={h.cloudRoomBadge}
        localRoomBadge={h.localRoomBadge}
        rejoinRoomBtn={h.rejoinRoomBtn}
        dismissBookmarkAria={h.dismissBookmarkAria}
        returnToRoomBtn={h.returnToRoomBtn}
        returnToArcadeBtn={h.returnToArcadeBtn}
        liveQuizBannerSub={h.liveQuizBannerSub}
        hostArcadeBannerSub={h.hostArcadeBannerSub}
        onRejoinBookmark={() => void rejoinBookmarkedRoom()}
        onDismissBookmark={() => setRoomBookmark(null)}
        onDismissDailyNotice={() => setDailyNoticeDismissed(true)}
        onNavigate={navigate}
      />

      {/* Daily Progress Ring & Quick Room PIN Join */}
      <div className="grid-2 home-top-grid">
        <div className="card home-progress-card">
          <DailyGoalRingCanvas
            progressPct={dailyPct}
            centerLabel={`${dailyXpToday}/${DAILY_XP_TARGET}`}
            size={92}
          />
          <div className="stack-xs flex-1">
            <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 700, textTransform: 'uppercase' }}>
              {h.todaysXpGoal}
            </span>
            <div className="row-wrap">
              <strong className={`tabular-nums ${isArabic ? 'arabic-text' : ''}`}>
                {h.wordsCount(profile.weeklyWordsMastered)}
              </strong>
              <span className="muted">·</span>
              <strong className={`tabular-nums ${isArabic ? 'arabic-text' : ''}`}>
                {h.badgesCount(profile.earnedBadges.length)}
              </strong>
            </div>
            <p className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
              {h.xpSummaryLine(
                profile.xp.toLocaleString(),
                profile.quizzesPlayed,
                profile.sessionsCompleted
              )}
            </p>
            <div className="row-wrap">
              <button
                type="button"
                className={`btn btn-soft btn-sm ${isArabic ? 'arabic-text' : ''}`}
                onClick={() => navigate('profile')}
              >
                {h.profileBtn}
              </button>
              <button
                type="button"
                className={`btn btn-sm ${mistakes.length > 0 ? 'btn-secondary' : 'btn-outline'} ${isArabic ? 'arabic-text' : ''}`}
                onClick={() => setMistakesOpen(true)}
                data-testid="open-mistakes-btn"
              >
                {h.mistakesBtn(mistakes.length)}
              </button>
            </div>
          </div>
        </div>

        <form onSubmit={handleQuickJoin} className="card stack-sm">
          <div className="row-between">
            <h2 className={`card-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
              {h.joinPinTitle}
            </h2>
          </div>
          <div className="row">
            <label htmlFor="home-pin-input" className="sr-only">
              {h.pinInputLabel}
            </label>
            <input
              id="home-pin-input"
              type="text"
              dir={isArabic && !pinInput ? 'rtl' : 'ltr'}
              className={`field flex-1 ${isArabic && !pinInput ? 'arabic-text' : 'mono'}`}
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))}
              placeholder={h.pinPlaceholder}
              maxLength={6}
              style={{
                textTransform: isArabic && !pinInput ? 'none' : 'uppercase',
                letterSpacing: isArabic && !pinInput ? 0 : '0.12em',
                fontWeight: 800,
              }}
            />
            <button
              type="submit"
              className={`btn btn-primary btn-sm ${isArabic ? 'arabic-text' : ''}`}
              disabled={joining}
            >
              {joining ? '...' : h.joinBtn}
            </button>
          </div>
          <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
            {h.joinPinHint}
          </span>
          {discoverableCloudRooms.length > 0 ? (
            <div className="stack-xs" style={{ paddingTop: 4 }} data-testid="home-open-cloud-rooms">
              <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 700 }}>
                {isArabic ? 'غرف نشطة متاحة للانضمام المباشر:' : 'Live open rooms ready to join:'}
              </span>
              <div className="row-wrap" style={{ gap: 6 }}>
                {discoverableCloudRooms.map((rm) => (
                  <button
                    key={`${rm.kind}_${rm.roomCode}`}
                    type="button"
                    disabled={joining}
                    className="chip"
                    onClick={async () => {
                      setJoining(true);
                      try {
                        if (rm.kind === 'QUIZ') {
                          await joinRoomByPin({
                            roomCode: rm.roomCode,
                            nickname: profile.displayName,
                            avatarColor: 'INDIGO',
                            preferredMode: 'CLOUD',
                          });
                          navigate('quiz');
                        } else if (rm.kind === 'ARCADE') {
                          await joinHostArcadeRoom({
                            roomCode: rm.roomCode,
                            nickname: profile.displayName,
                          });
                          navigate('arcade');
                        } else {
                          await tryJoinSpeakingByPin(rm.roomCode);
                        }
                      } catch (err) {
                        toast(formatRoomErrorMessage(err, h.pinNotFoundToast), 'error');
                      } finally {
                        setJoining(false);
                      }
                    }}
                  >
                    <span>{rm.kind === 'QUIZ' ? '⚡' : rm.kind === 'ARCADE' ? '🎮' : '🗣️'}</span>
                    <strong className="mono" dir="ltr">{rm.roomCode}</strong>
                    <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
                      <bdi dir={resolveTextDirection(rm.title)}>{rm.title}</bdi> ·{' '}
                      <bdi dir={resolveTextDirection(rm.hostName)}>{rm.hostName}</bdi>
                    </span>
                    {rm.playersCount > 0 ? (
                      <span dir="ltr" className="xs mono tabular-nums muted" style={{ fontWeight: 700 }}>
                        👥{rm.playersCount}
                      </span>
                    ) : null}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </form>
      </div>

      {/* Today's Interactive Quests (Collapsible & Cloud Synced) */}
      <DailyQuestsCard open={openSections.quests} onToggle={() => toggleSection('quests')} />

      {/* All 11 Club Studios & Games (Collapsible) */}
      <section className="card home-collapsible-card" aria-label={h.exploreStudiosHeading} data-testid="home-studios-section">
        <button
          type="button"
          className="home-collapsible-trigger"
          aria-expanded={openSections.studios}
          data-testid="toggle-studios-section"
          onClick={() => toggleSection('studios')}
        >
          <span className="row" style={{ gap: 10 }}>
            <span className={`section-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
              {h.exploreStudiosHeading}
            </span>
            <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
              {h.modesCountLabel}
            </span>
          </span>
          <span className={`home-collapsible-chevron ${openSections.studios ? 'is-open' : ''}`} aria-hidden="true">
            ▾
          </span>
        </button>

        {openSections.studios ? (
          <div className="home-collapsible-body stack-md stage-enter">
            {MODE_TILE_GROUPS.map((group) => {
              const groupTiles = group.routes
                .map((r) => MODE_TILE_CONFIGS.find((t) => t.route === r))
                .filter((t): t is ModeTileConfig => Boolean(t));
              return (
                <div key={group.id} className="stack-xs" data-testid={`home-studio-group-${group.id}`}>
                  <h3
                    className={`xs muted strong ${isArabic ? 'arabic-text' : ''}`}
                    style={{
                      margin: '0 2px',
                      textTransform: isArabic ? 'none' : 'uppercase',
                      letterSpacing: isArabic ? 0 : '0.06em',
                    }}
                  >
                    {isArabic ? group.titleAr : group.titleEn}
                  </h3>
                  <div className="grid-modes">
                    {groupTiles.map((tile) => {
                      const tileCopy = h.modeTiles[tile.route];
                      return (
                        <button
                          key={tile.route}
                          type="button"
                          className={`card tactile-card row home-mode-tile ${isArabic ? 'arabic-text' : ''}`}
                          style={{ textAlign: 'start', gap: 12, padding: 14, width: '100%' }}
                          onClick={() => navigate(tile.route as AppRoute)}
                        >
                          <div
                            className="home-mode-tile-icon"
                            style={{
                              width: 46,
                              height: 46,
                              borderRadius: 14,
                              background: tile.accentBg,
                              display: 'grid',
                              placeItems: 'center',
                              fontSize: '1.45rem',
                              flexShrink: 0,
                            }}
                            aria-hidden="true"
                          >
                            {tile.icon}
                          </div>
                          <div className="stack-xs flex-1" style={{ gap: 2, minWidth: 0 }}>
                            <strong className="home-mode-tile-title" style={{ fontSize: '0.96rem' }}>
                              {tileCopy.title}
                            </strong>
                            <span className="xs muted home-mode-tile-sub">{tileCopy.subtitle}</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        ) : null}
      </section>

      {/* Mistakes & Review Queue Modal */}
      {mistakesOpen ? (
        <HomeMistakesModal
          mistakes={mistakes}
          isArabic={isArabic}
          modalTitle={h.mistakesModalTitle(mistakes.length)}
          modalAria={h.mistakesModalAria}
          clearAllLabel={h.clearAllBtn}
          closeAria={h.closeMistakesAria}
          emptyText={h.mistakesEmptyText}
          markReviewedLabel={h.markReviewedBtn}
          speakAnswerAria={h.speakAnswerAria}
          onResolve={resolveMistake}
          onClearAll={clearMistakes}
          onClose={() => setMistakesOpen(false)}
          onNavigate={navigate}
        />
      ) : null}
    </div>
  );
};
