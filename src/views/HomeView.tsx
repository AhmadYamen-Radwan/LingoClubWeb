import React, { useMemo, useState } from 'react';
import { AppRoute } from '../types';
import { useApp } from '../context/AppContext';
import { DailyGoalRingCanvas, LanguageCubeCanvas } from '../components/Canvas3D';
import { GlobalTeamLeaderboard } from '../components/GlobalTeamLeaderboard';
import { CefrBadge } from '../components/CefrBadge';
import { hasArabicChars, resolveTextDirection } from '../utils/gameLogic';
import { DAILY_XP_TARGET, buildDailyQuests, epochDayNow } from '../utils/constants';
import { FLASHCARD_DECKS } from '../data/curatedContent';
import { WEEKLY_CURRICULUM } from '../data/weeklyCurriculum';
import { SMART_DUE_QUEUE_ID, buildUnifiedSrsQueue } from '../utils/srsFlashcards';
import { ttsSpeaker } from '../services/speechMedia';
import { useSound } from '../hooks/useSound';
import { getDailyQuestLocalized, getPhaseLabel } from '../utils/i18n';

interface ModeTile {
  route: AppRoute;
  title: string;
  arTitle: string;
  subtitle: string;
  arSubtitle: string;
  icon: string;
  accentBg: string;
}

const MODE_TILES: ModeTile[] = [
  {
    route: 'quiz',
    title: 'Live Quiz Clash',
    arTitle: 'تحدّي الأسئلة لايف',
    subtitle: 'Host PIN rooms, Solo Blitz & CSV',
    arSubtitle: 'غرف برمز PIN، لعب سريع واستيراد ملفات',
    icon: '⚡',
    accentBg: 'var(--primary-soft)',
  },
  {
    route: 'arcade',
    title: 'Interactive Arcade',
    arTitle: 'الأركيد التفاعلي',
    subtitle: '21 EN, AR & Roblox games + Host Rooms',
    arSubtitle: '21 لعبة روبلوكس وعربي وإنجليزي + غرف مضيف',
    icon: '🎮',
    accentBg: 'var(--secondary-soft)',
  },
  {
    route: 'guessing',
    title: 'Taboo & Charades',
    arTitle: 'تحدّي التمثيل والتلميح',
    subtitle: 'Hilarious party word guessing',
    arSubtitle: 'حزر الكلمة مع رفقاتك بدون ما تقول الممنوع',
    icon: '🎭',
    accentBg: 'var(--purple-soft)',
  },
  {
    route: 'puzzles',
    title: 'Word Forge',
    arTitle: 'ألغاز تركيب الكلمات',
    subtitle: 'Brain-teaser puzzles & matches',
    arSubtitle: 'فكّ الشيفرات ووصل الكلمات بسرعة',
    icon: '🧩',
    accentBg: 'var(--sky-soft)',
  },
  {
    route: 'roleplay',
    title: 'Roleplay Stage',
    arTitle: 'مسرح الحوار والتمثيل',
    subtitle: 'Act out plots & voice coach',
    arSubtitle: 'مثّل مشاهد حقيقية مع تقييم صوتك',
    icon: '🎙️',
    accentBg: 'var(--blue-soft)',
  },
  {
    route: 'speaking',
    title: 'Speaking Clash',
    arTitle: 'ساحة تحدّي الحكي',
    subtitle: 'Player vs. player random topic duels',
    arSubtitle: 'نزالات كلامية عشوائية مع تحليل النطق لايف',
    icon: '🗣️',
    accentBg: 'var(--accent-soft)',
  },
  {
    route: 'voice',
    title: 'Voice Training',
    arTitle: 'تدريب النطق والصوت',
    subtitle: 'Guided phonics, slow audio & mic feedback',
    arSubtitle: 'تدريب نطق موجّه، صوت بطيء وتقييم فوري بالمايك',
    icon: '🎙️',
    accentBg: 'var(--tertiary-soft)',
  },
  {
    route: 'curriculum',
    title: 'Weekly 200 Words',
    arTitle: 'تحدّي الـ 200 كلمة الأسبوعي',
    subtitle: '400 curated words & story quests',
    arSubtitle: '400 كلمة مختارة مع قصص وتمارين يومية',
    icon: '📅',
    accentBg: 'var(--tertiary-soft)',
  },
  {
    route: 'cards',
    title: 'Flashcard Studio',
    arTitle: 'استوديو البطاقات',
    subtitle: '3D flip decks & custom builder',
    arSubtitle: 'بطاقات بتقلب ثلاثية الأبعاد + صمّم مجموعتك',
    icon: '🃏',
    accentBg: 'var(--accent-soft)',
  },
  {
    route: 'audiobooks',
    title: 'Bilingual Stories',
    arTitle: 'قصص ثنائية اللغة',
    subtitle: '8 EN + AR stories · 24 chapters',
    arSubtitle: '8 قصص مسموعة بالعربي والإنجليزي · 24 فصل',
    icon: '🎧',
    accentBg: 'var(--tertiary-soft)',
  },
  {
    route: 'dictionary',
    title: '18.6K Dictionary',
    arTitle: 'قاموس 18.6 ألف كلمة',
    subtitle: 'Instant EN ↔ AR word lookup',
    arSubtitle: 'ترجمة فورية إنجليزي ↔ عربي مع أمثلة ونطق',
    icon: '📖',
    accentBg: 'var(--primary-soft)',
  },
  {
    route: 'chat',
    title: 'Club Lounge',
    arTitle: 'صالة النادي والملصقات',
    subtitle: 'WhatsApp stickers & tap-to-translate',
    arSubtitle: 'دردشة جماعية وملصقات سورية وكبسة ترجمة',
    icon: '💬',
    accentBg: 'var(--sky-soft)',
  },
  {
    route: 'leaderboard',
    title: 'Hall of Fame',
    arTitle: 'لوحة الصدارة العالمية',
    subtitle: 'Top players & host team standings',
    arSubtitle: 'أبطال النادي وترتيب الفرق لايف',
    icon: '🏆',
    accentBg: 'var(--secondary-soft)',
  },
];

export const HomeView: React.FC = () => {
  const {
    profile,
    sessions,
    customDecks,
    weeklyProgress,
    cardMasteryMap,
    mistakes,
    resolveMistake,
    clearMistakes,
    activeRoomBookmark,
    setRoomBookmark,
    rejoinBookmarkedRoom,
    navigate,
    joinRoomByPin,
    joinHostArcadeRoom,
    toast,
    roomSession,
    hostArcadeRoom,
    openTeamBuzzer,
    uiLanguage,
    isArabic,
    tr,
  } = useApp();
  const { play: playGameSound } = useSound();
  const [pinInput, setPinInput] = useState('');
  const [joining, setJoining] = useState(false);
  const [mistakesOpen, setMistakesOpen] = useState(false);

  const todayEpoch = epochDayNow();
  const dailyXpToday =
    profile.dailyXpEpochDay === todayEpoch ? Math.max(0, Number(profile.dailyXp || 0)) : 0;
  const dailyPct = Math.min(100, Math.round((dailyXpToday / DAILY_XP_TARGET) * 100));
  const dailyQuests = buildDailyQuests({ profile, sessions, nowEpochDay: todayEpoch });

  const dueSrsCards = useMemo(
    () =>
      buildUnifiedSrsQueue({
        decks: [...customDecks, ...FLASHCARD_DECKS],
        weeklyProgress,
        weekCurriculum: WEEKLY_CURRICULUM,
        masteryMap: cardMasteryMap,
        mistakes,
        scope: SMART_DUE_QUEUE_ID,
        onlyDue: true,
        lang: uiLanguage,
      }),
    [cardMasteryMap, customDecks, mistakes, uiLanguage, weeklyProgress]
  );
  const dueSrsCount = dueSrsCards.length;

  const showBookmarkBanner = Boolean(
    activeRoomBookmark &&
      !(activeRoomBookmark.kind === 'QUIZ' && roomSession?.room && roomSession.roomCode === activeRoomBookmark.roomCode) &&
      !(activeRoomBookmark.kind === 'ARCADE' && hostArcadeRoom && hostArcadeRoom.roomCode === activeRoomBookmark.roomCode)
  );

  const handleQuickJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = pinInput.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (clean.length !== 6) {
      toast(tr('Enter a 6-character Room PIN.', 'حط رمز الغرفة من 6 أحرف وأرقام.'), 'error');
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
      } catch {
        // Fallback: check if PIN belongs to a Host Multiplayer Arcade Room
        await joinHostArcadeRoom({
          roomCode: clean,
          nickname: profile.displayName,
        });
        playGameSound('answer-correct');
        navigate('arcade');
      }
    } catch (err) {
      playGameSound('answer-wrong');
      toast(
        err instanceof Error
          ? err.message
          : tr('Room PIN not found in Quiz or Arcade.', 'ما لقينا غرفة بهالرمز بالمسابقات ولا بالأركيد.'),
        'error'
      );
    } finally {
      setJoining(false);
    }
  };

  return (
    <div className="stack-lg">
      {/* Studio Hero Banner */}
      <section className="hero-banner">
        <div className="hero-banner-media">
          <img src="/assets/img_hero_studio.jpg" alt={tr('LingoClub studio workspace', 'استوديو LingoClub')} />
          <div className="hero-banner-overlay row-between row-wrap">
            <div className="stack-xs" style={{ flex: 1, minWidth: 210 }}>
              <div className="row-wrap">
                <CefrBadge level={profile.learningLevel} />
                <span className="badge-pill" style={{ background: 'rgba(255,255,255,0.2)', color: '#FFFFFF' }}>
                  {isArabic ? `🔥 سلسلة ${profile.streak} أيام` : `🔥 ${profile.streak} day streak`}
                </span>
              </div>
              <h1 className="display-title" style={{ color: '#FFFFFF', margin: 0 }}>
                {isArabic ? 'أهلين ' : 'Hey '}
                <bdi dir={resolveTextDirection(profile.displayName)} className={hasArabicChars(profile.displayName) ? 'arabic-text' : ''}>
                  {profile.displayName}
                </bdi>
                !
              </h1>
              <p className="small" style={{ color: 'rgba(255,255,255,0.92)', margin: 0 }}>
                {tr(
                  'Host multiplayer Quiz & Arcade rooms, explore 21 Roblox, Crime & Arabic games, or boost your English daily.',
                  'استضف غرف مسابقات وأركيد جماعية، استكشف 21 لعبة روبلوكس وتحقيق وشامي، وطوّر إنجليزياتك كل يوم.'
                )}
              </p>
              <div className="row-wrap" style={{ paddingTop: 6 }}>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => navigate('quiz')}
                >
                  {tr('⚡ Start Quiz Clash', '⚡ بلّش تحدّي الأسئلة')}
                </button>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  style={{ background: 'rgba(255,255,255,0.16)', color: '#FFFFFF', borderColor: 'rgba(255,255,255,0.38)' }}
                  onClick={() => navigate('arcade')}
                >
                  {tr('🎮 Open Arcade', '🎮 فوت عالأركيد')}
                </button>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  style={{ background: 'rgba(255,255,255,0.16)', color: '#FFFFFF', borderColor: 'rgba(255,255,255,0.38)' }}
                  onClick={() => navigate('voice')}
                  data-testid="hero-voice-training-btn"
                >
                  {tr('🎙️ Voice Training', '🎙️ تدريب الصوت')}
                </button>
              </div>
            </div>
            <div className="hero-cube-slot">
              <LanguageCubeCanvas size={96} />
            </div>
          </div>
        </div>
      </section>

      {/* Rejoin Bookmarked Room Banner */}
      {showBookmarkBanner && activeRoomBookmark ? (
        <div className="rejoin-banner" data-testid="rejoin-room-banner">
          <div className="stack-xs" style={{ gap: 2 }}>
            <div className="row-wrap" style={{ gap: 6 }}>
              <span className="badge-pill card-soft-primary mono">
                {activeRoomBookmark.kind} · {activeRoomBookmark.roomCode}
              </span>
              <span className="xs muted">
                {activeRoomBookmark.mode === 'CLOUD'
                  ? tr('☁️ Cloud Room', '☁️ غرفة سحابية')
                  : tr('📡 Local Room', '📡 غرفة محلية')}
              </span>
            </div>
            <strong>
              {isArabic ? `ارجع لغرفة ${activeRoomBookmark.title}` : `Rejoin ${activeRoomBookmark.title}`}
            </strong>
          </div>
          <div className="row" style={{ gap: 8 }}>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => void rejoinBookmarkedRoom()}
            >
              {tr('Rejoin Room →', 'ارجع عالغرفة ←')}
            </button>
            <button
              type="button"
              className="btn-icon"
              aria-label={tr('Dismiss room bookmark', 'سكّر تنبيه الغرفة')}
              onClick={() => setRoomBookmark(null)}
            >
              ✕
            </button>
          </div>
        </div>
      ) : null}

      {/* Active Live Room Banners if inside a hosted room */}
      {roomSession?.room ? (
        <div className="card card-soft-primary row-between row-wrap">
          <div>
            <strong>
              {isArabic
                ? `غرفة المسابقة المباشرة ${roomSession.roomCode} · ${roomSession.room.quizTitle}`
                : `Live Quiz Room ${roomSession.roomCode} · ${roomSession.room.quizTitle}`}
            </strong>
            <div className="xs muted">
              {isArabic
                ? `المرحلة: ${getPhaseLabel(roomSession.room.status, 'ar')} · ${roomSession.players.length} متنافس متصل`
                : `Phase: ${roomSession.room.status} · ${roomSession.players.length} player(s) connected`}
            </div>
          </div>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => navigate('quiz')}>
            {tr('Return to Room →', 'ارجع عالغرفة ←')}
          </button>
        </div>
      ) : null}

      {hostArcadeRoom ? (
        <div className="card card-soft-mint row-between row-wrap">
          <div>
            <strong>
              {isArabic
                ? `غرفة الأركيد ${hostArcadeRoom.roomCode} · ${hostArcadeRoom.gameTitle}`
                : `Host Arcade Room ${hostArcadeRoom.roomCode} · ${hostArcadeRoom.gameTitle}`}
            </strong>
            <div className="xs muted">
              {isArabic
                ? `${getPhaseLabel(hostArcadeRoom.status, 'ar')} · ${Object.keys(hostArcadeRoom.players || {}).length} لاعب بالفرق`
                : `${hostArcadeRoom.status} · ${Object.keys(hostArcadeRoom.players || {}).length} player(s) in teams`}
            </div>
          </div>
          <button type="button" className="btn btn-mint btn-sm" onClick={() => navigate('arcade')}>
            {tr('Return to Arcade →', 'ارجع عالأركيد ←')}
          </button>
        </div>
      ) : null}

      {/* Daily Progress Ring & Quick Room PIN Join */}
      <div className="grid-2">
        <div className="card row" style={{ gap: 14 }}>
          <DailyGoalRingCanvas
            progressPct={dailyPct}
            centerLabel={`${dailyXpToday}/${DAILY_XP_TARGET}`}
            size={92}
          />
          <div className="stack-xs flex-1">
            <span className="xs muted" style={{ fontWeight: 700, textTransform: 'uppercase' }}>
              {tr("Today's XP Goal", 'هدف نقاط اليوم XP')}
            </span>
            <div className="row-wrap">
              <strong className="tabular-nums">
                {isArabic ? `${profile.weeklyWordsMastered} كلمة` : `${profile.weeklyWordsMastered} words`}
              </strong>
              <span className="muted">·</span>
              <strong className="tabular-nums">
                {isArabic ? `${profile.earnedBadges.length} وسام` : `${profile.earnedBadges.length} badges`}
              </strong>
            </div>
            <p className="xs muted" style={{ margin: 0 }}>
              {isArabic
                ? `${profile.xp.toLocaleString()} XP إجمالي · ${profile.quizzesPlayed} مسابقة · ${profile.sessionsCompleted} مهمّة`
                : `${profile.xp.toLocaleString()} total XP · ${profile.quizzesPlayed} quizzes · ${profile.sessionsCompleted} quests`}
            </p>
            <div className="row-wrap">
              <button type="button" className="btn btn-soft btn-sm" onClick={() => navigate('profile')}>
                {tr('👤 Profile', '👤 ملفي')}
              </button>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => navigate('leaderboard')}>
                {tr('🏆 Ranks', '🏆 الترتيب')}
              </button>
              <button
                type="button"
                className={`btn btn-sm ${mistakes.length > 0 ? 'btn-secondary' : 'btn-outline'}`}
                onClick={() => setMistakesOpen(true)}
                data-testid="open-mistakes-btn"
              >
                {isArabic ? `📝 الأخطاء (${mistakes.length})` : `📝 Mistakes (${mistakes.length})`}
              </button>
            </div>
          </div>
        </div>

        <form onSubmit={handleQuickJoin} className="card stack-sm">
          <div className="row-between">
            <h2 className="card-title" style={{ margin: 0 }}>
              {tr('Join Live PIN Room', 'انضم لغرفة برمز PIN')}
            </h2>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() =>
                openTeamBuzzer({
                  contextKey: 'home_quick_buzz',
                  title: tr('Instant Room Buzzer', 'جرس الفريق الفوري'),
                  prompt: tr(
                    'Tap a team button first to lock for 5 seconds!',
                    'اكبس زر فريقك أوّل شي لتقفل الجرس 5 ثواني!'
                  ),
                })
              }
            >
              {tr('🚨 Buzzer', '🚨 الجرس')}
            </button>
          </div>
          <div className="row">
            <label htmlFor="home-pin-input" className="sr-only">
              {tr('6-character Room PIN', 'رمز الغرفة من 6 خانات')}
            </label>
            <input
              id="home-pin-input"
              type="text"
              dir="ltr"
              className="field mono flex-1"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))}
              placeholder={tr('ENTER 6-CHAR PIN', 'حط رمز الغرفة (6 خانات)')}
              maxLength={6}
              style={{ textTransform: 'uppercase', letterSpacing: '0.12em', fontWeight: 800 }}
            />
            <button type="submit" className="btn btn-primary btn-sm" disabled={joining}>
              {joining ? '...' : tr('Join', 'دخول')}
            </button>
          </div>
          <span className="xs muted">
            {tr(
              'Works for both Quiz Clash and Host Multiplayer Arcade room PINs.',
              'بيشتغل لرموز غرف المسابقات والأركيد الجماعي مع بعض.'
            )}
          </span>
        </form>
      </div>

      {/* SRS Due-Review Reminder Card */}
      <div
        className={`srs-reminder-banner ${dueSrsCount > 0 ? 'has-due' : ''}`}
        data-testid="home-srs-reminder"
      >
        <div className="row" style={{ gap: 12, flex: 1, minWidth: 220 }}>
          <span style={{ fontSize: '1.6rem' }} aria-hidden="true">
            {dueSrsCount > 0 ? '🧠' : '🎉'}
          </span>
          <div className="stack-xs" style={{ gap: 2 }}>
            <strong className="small">
              {dueSrsCount > 0
                ? isArabic
                  ? `${dueSrsCount} بطاقة مستحقّة للمراجعة الذكية اليوم`
                  : `${dueSrsCount} cards due for SRS review`
                : tr('All SRS flashcards caught up!', 'خلصت كل بطاقات التكرار المتباعد اليوم!')}
            </strong>
            <span className="xs muted">
              {mistakes.length > 0
                ? isArabic
                  ? `متضمّنة ${mistakes.length} خطأ مزامَن من سجل الأخطاء للمراجعة`
                  : `Includes ${mistakes.length} synced item(s) from your Mistake Bank`
                : tr(
                    'Short spaced-repetition sessions lock vocabulary into long-term memory',
                    'جلسات المراجعة القصيرة بتثبّت المفردات بالذاكرة طويلة المدى'
                  )}
            </span>
          </div>
        </div>
        <button
          type="button"
          className={`btn btn-sm ${dueSrsCount > 0 ? 'btn-primary' : 'btn-outline'}`}
          onClick={() => navigate('cards')}
          data-testid="home-srs-review-cta"
        >
          {dueSrsCount > 0 ? tr('Review Now →', 'راجع الآن ←') : tr('Open SRS Studio →', 'افتح البطاقات ←')}
        </button>
      </div>

      {/* Today's Quests */}
      <section className="stack-sm" aria-label={tr("Today's quests", 'مهمّات اليوم')} data-testid="daily-quests-section">
        <div className="row-between">
          <h2 className="section-title" style={{ margin: 0 }}>
            {tr("Today's Quests", 'مهمّات اليوم')}
          </h2>
          <span className="badge-pill card-soft-primary mono">
            {dailyQuests.filter((q) => q.completed).length}/{dailyQuests.length} {tr('done', 'خلصت')}
          </span>
        </div>
        <div className="quest-grid">
          {dailyQuests.map((q) => {
            const pct = Math.min(100, Math.round((q.current / Math.max(1, q.target)) * 100));
            const loc = getDailyQuestLocalized(q.id, q.target, uiLanguage, q.title, q.description);
            return (
              <div
                key={q.id}
                className={`quest-card ${q.completed ? 'is-done' : ''}`}
                data-testid={`quest-card-${q.id}`}
              >
                <div className="row-between">
                  <strong className="small">{loc.title}</strong>
                  <span className="badge-pill card-soft-amber mono">
                    {q.completed ? tr('✓ Done', '✓ تمّت') : `+${q.rewardXp} XP`}
                  </span>
                </div>
                <p className="xs muted" style={{ margin: 0 }}>
                  {loc.description}
                </p>
                <div className="stack-xs" style={{ gap: 4 }}>
                  <div className="progress-track">
                    <div className="progress-fill mint" style={{ width: `${pct}%` }} />
                  </div>
                  <div className="row-between">
                    <span className="xs mono tabular-nums">
                      {q.current}/{q.target}
                    </span>
                    <button
                      type="button"
                      className={`btn btn-sm ${q.completed ? 'btn-outline' : 'btn-primary'}`}
                      onClick={() => navigate(q.route)}
                    >
                      {q.completed ? tr('Play Again', 'العب كمان') : tr('Go →', 'يلّا ←')}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Global Team Standings */}
      <GlobalTeamLeaderboard />

      {/* All 12 Club Studios & Games */}
      <section className="stack-sm" aria-label={tr('Club studios and games', 'استوديوهات وألعاب النادي')}>
        <div className="row-between">
          <h2 className="section-title" style={{ margin: 0 }}>
            {tr('Explore All Studios', 'استكشف كل الاستوديوهات')}
          </h2>
          <span className="xs muted">{tr('13 interactive modes', '13 نمط تفاعلي')}</span>
        </div>

        <div className="grid-modes">
          {MODE_TILES.map((tile) => (
            <button
              key={tile.route}
              type="button"
              className="card tactile-card row"
              style={{ textAlign: 'start', gap: 12, padding: 14, width: '100%' }}
              onClick={() => navigate(tile.route)}
            >
              <div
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
              <div className="stack-xs flex-1" style={{ gap: 2 }}>
                <strong style={{ fontSize: '0.96rem' }}>{isArabic ? tile.arTitle : tile.title}</strong>
                <span className="xs muted">{isArabic ? tile.arSubtitle : tile.subtitle}</span>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Mistakes & Review Queue Modal */}
      {mistakesOpen ? (
        <div
          className="modal-root"
          role="dialog"
          aria-modal="true"
          aria-label={tr('Mistake review queue', 'مراجعة الأخطاء')}
          onClick={() => setMistakesOpen(false)}
          data-testid="mistakes-modal"
        >
          <div className="modal-card stack-md" onClick={(e) => e.stopPropagation()}>
            <div className="row-between row-wrap">
              <h2 className="card-title" style={{ margin: 0 }}>
                {isArabic ? `📝 الأخطاء والمراجعة (${mistakes.length})` : `📝 Mistakes & Review (${mistakes.length})`}
              </h2>
              <div className="row" style={{ gap: 6 }}>
                {mistakes.length > 0 ? (
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => clearMistakes()}
                  >
                    {tr('Clear All', 'امسح الكل')}
                  </button>
                ) : null}
                <button
                  type="button"
                  className="btn-icon"
                  aria-label={tr('Close mistakes modal', 'سكّر نافذة الأخطاء')}
                  onClick={() => setMistakesOpen(false)}
                >
                  ✕
                </button>
              </div>
            </div>

            {mistakes.length === 0 ? (
              <p className="small muted" style={{ margin: 0 }}>
                {tr(
                  'Zero mistakes queued right now — any missed prompt from Quiz Clash, Word Forge, or Arcade lands here for fast review!',
                  'ما في أخطاء هلق — أي سؤال بفوتك بالمسابقة أو الألغاز أو الأركيد بينحفظ هون للمراجعة السريعة!'
                )}
              </p>
            ) : (
              <div className="stack-sm" style={{ maxHeight: '60vh', overflowY: 'auto' }}>
                {mistakes.map((m) => (
                  <div key={m.id} className="mistake-row">
                    <div className="row-between row-wrap">
                      <div className="row" style={{ gap: 6 }}>
                        <span className="badge-pill card-soft-secondary mono">{m.source}</span>
                        <CefrBadge level={m.cefrLevel} />
                      </div>
                      <button
                        type="button"
                        className="btn btn-mint btn-sm"
                        onClick={() => resolveMistake(m.id)}
                      >
                        {tr('✓ Mark Reviewed', '✓ تمّت المراجعة')}
                      </button>
                    </div>
                    <div
                      dir={resolveTextDirection(m.prompt)}
                      className={`small ${hasArabicChars(m.prompt) ? 'arabic-text' : ''}`}
                      style={{ fontWeight: 700 }}
                    >
                      {m.prompt}
                    </div>
                    <div className="row-between row-wrap">
                      <div className="row-wrap" style={{ gap: 8 }}>
                        <span className="small" style={{ color: 'var(--tertiary)', fontWeight: 800 }}>
                          ✓ {m.correctAnswer}
                        </span>
                        {m.userAnswer ? (
                          <span className="xs muted">
                            ({tr('Picked', 'اختيارك')}: {m.userAnswer})
                          </span>
                        ) : null}
                      </div>
                      <button
                        type="button"
                        className="btn-icon"
                        aria-label={tr(`Speak correct answer ${m.correctAnswer}`, `اسمع الجواب الصحيح ${m.correctAnswer}`)}
                        onClick={() => ttsSpeaker.speak(m.correctAnswer)}
                      >
                        🔊
                      </button>
                    </div>
                    {m.explanation ? (
                      <div className="xs muted">{m.explanation}</div>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
};
