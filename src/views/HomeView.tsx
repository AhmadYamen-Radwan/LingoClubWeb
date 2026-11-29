import React, { useState } from 'react';
import { AppRoute } from '../types';
import { useApp } from '../context/AppContext';
import { DailyGoalRingCanvas, LanguageCubeCanvas } from '../components/Canvas3D';
import { GlobalTeamLeaderboard } from '../components/GlobalTeamLeaderboard';
import { CefrBadge } from '../components/CefrBadge';
import { hasArabicChars, resolveTextDirection } from '../utils/gameLogic';
import { DAILY_XP_TARGET, buildDailyQuests, epochDayNow } from '../utils/constants';
import { ttsSpeaker } from '../services/speechMedia';
import { useSound } from '../hooks/useSound';

interface ModeTile {
  route: AppRoute;
  title: string;
  subtitle: string;
  icon: string;
  accentBg: string;
}

const MODE_TILES: ModeTile[] = [
  { route: 'quiz', title: 'Live Quiz Clash', subtitle: 'Host PIN rooms, Solo Blitz & CSV', icon: '⚡', accentBg: 'var(--primary-soft)' },
  { route: 'arcade', title: 'Interactive Arcade', subtitle: '21 EN, AR & Roblox games + Host Rooms', icon: '🎮', accentBg: 'var(--secondary-soft)' },
  { route: 'guessing', title: 'Taboo & Charades', subtitle: 'Hilarious party word guessing', icon: '🎭', accentBg: 'var(--purple-soft)' },
  { route: 'puzzles', title: 'Word Forge', subtitle: 'Brain-teaser puzzles & matches', icon: '🧩', accentBg: 'var(--sky-soft)' },
  { route: 'roleplay', title: 'Roleplay Stage', subtitle: 'Act out plots & voice coach', icon: '🎙️', accentBg: 'var(--blue-soft)' },
  { route: 'speaking', title: 'Speaking Clash', subtitle: 'Player vs. player random topic duels', icon: '🗣️', accentBg: 'var(--accent-soft)' },
  { route: 'curriculum', title: 'Weekly 200 Words', subtitle: '400 curated words & story quests', icon: '📅', accentBg: 'var(--tertiary-soft)' },
  { route: 'cards', title: 'Flashcard Studio', subtitle: '3D flip decks & custom builder', icon: '🃏', accentBg: 'var(--accent-soft)' },
  { route: 'audiobooks', title: 'Bilingual Stories', subtitle: '8 EN + AR stories · 24 chapters', icon: '🎧', accentBg: 'var(--tertiary-soft)' },
  { route: 'dictionary', title: '18.6K Dictionary', subtitle: 'Instant EN ↔ AR word lookup', icon: '📖', accentBg: 'var(--primary-soft)' },
  { route: 'chat', title: 'Club Lounge', subtitle: 'WhatsApp stickers & tap-to-translate', icon: '💬', accentBg: 'var(--sky-soft)' },
  { route: 'leaderboard', title: 'Hall of Fame', subtitle: 'Top players & host team standings', icon: '🏆', accentBg: 'var(--secondary-soft)' },
];

export const HomeView: React.FC = () => {
  const {
    profile,
    sessions,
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

  const showBookmarkBanner = Boolean(
    activeRoomBookmark &&
      !(activeRoomBookmark.kind === 'QUIZ' && roomSession?.room && roomSession.roomCode === activeRoomBookmark.roomCode) &&
      !(activeRoomBookmark.kind === 'ARCADE' && hostArcadeRoom && hostArcadeRoom.roomCode === activeRoomBookmark.roomCode)
  );

  const handleQuickJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = pinInput.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (clean.length !== 6) {
      toast('Enter a 6-character Room PIN.', 'error');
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
      toast(err instanceof Error ? err.message : 'Room PIN not found in Quiz or Arcade.', 'error');
    } finally {
      setJoining(false);
    }
  };

  return (
    <div className="stack-lg">
      {/* Studio Hero Banner */}
      <section className="hero-banner">
        <div className="hero-banner-media">
          <img src="/assets/img_hero_studio.jpg" alt="LingoClub studio workspace" />
          <div className="hero-banner-overlay row-between row-wrap">
            <div className="stack-xs" style={{ flex: 1, minWidth: 210 }}>
              <div className="row-wrap">
                <CefrBadge level={profile.learningLevel} />
                <span className="badge-pill" style={{ background: 'rgba(255,255,255,0.2)', color: '#FFFFFF' }}>
                  🔥 {profile.streak} day streak
                </span>
              </div>
              <h1 className="display-title" style={{ color: '#FFFFFF', margin: 0 }}>
                Hey <bdi dir={resolveTextDirection(profile.displayName)} className={hasArabicChars(profile.displayName) ? 'arabic-text' : ''}>{profile.displayName}</bdi>!
              </h1>
              <p className="small" style={{ color: 'rgba(255,255,255,0.92)', margin: 0 }}>
                Host multiplayer Quiz &amp; Arcade rooms, explore 21 Roblox, Crime &amp; Arabic games, or boost your English daily.
              </p>
              <div className="row-wrap" style={{ paddingTop: 6 }}>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => navigate('quiz')}
                >
                  ⚡ Start Quiz Clash
                </button>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  style={{ background: 'rgba(255,255,255,0.16)', color: '#FFFFFF', borderColor: 'rgba(255,255,255,0.38)' }}
                  onClick={() => navigate('arcade')}
                >
                  🎮 Open Arcade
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
                {activeRoomBookmark.mode === 'CLOUD' ? '☁️ Cloud Room' : '📡 Local Room'}
              </span>
            </div>
            <strong>Rejoin {activeRoomBookmark.title}</strong>
          </div>
          <div className="row" style={{ gap: 8 }}>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => void rejoinBookmarkedRoom()}
            >
              Rejoin Room →
            </button>
            <button
              type="button"
              className="btn-icon"
              aria-label="Dismiss room bookmark"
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
              Live Quiz Room {roomSession.roomCode} · {roomSession.room.quizTitle}
            </strong>
            <div className="xs muted">
              Phase: {roomSession.room.status} · {roomSession.players.length} player(s) connected
            </div>
          </div>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => navigate('quiz')}>
            Return to Room →
          </button>
        </div>
      ) : null}

      {hostArcadeRoom ? (
        <div className="card card-soft-mint row-between row-wrap">
          <div>
            <strong>
              Host Arcade Room {hostArcadeRoom.roomCode} · {hostArcadeRoom.gameTitle}
            </strong>
            <div className="xs muted">
              {hostArcadeRoom.status} · {Object.keys(hostArcadeRoom.players || {}).length} player(s) in teams
            </div>
          </div>
          <button type="button" className="btn btn-mint btn-sm" onClick={() => navigate('arcade')}>
            Return to Arcade →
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
              Today&apos;s XP Goal
            </span>
            <div className="row-wrap">
              <strong className="tabular-nums">{profile.weeklyWordsMastered} words</strong>
              <span className="muted">·</span>
              <strong className="tabular-nums">{profile.earnedBadges.length} badges</strong>
            </div>
            <p className="xs muted" style={{ margin: 0 }}>
              {profile.xp.toLocaleString()} total XP · {profile.quizzesPlayed} quizzes · {profile.sessionsCompleted} quests
            </p>
            <div className="row-wrap">
              <button type="button" className="btn btn-soft btn-sm" onClick={() => navigate('profile')}>
                👤 Profile
              </button>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => navigate('leaderboard')}>
                🏆 Ranks
              </button>
              <button
                type="button"
                className={`btn btn-sm ${mistakes.length > 0 ? 'btn-secondary' : 'btn-outline'}`}
                onClick={() => setMistakesOpen(true)}
                data-testid="open-mistakes-btn"
              >
                📝 Mistakes ({mistakes.length})
              </button>
            </div>
          </div>
        </div>

        <form onSubmit={handleQuickJoin} className="card stack-sm">
          <div className="row-between">
            <h2 className="card-title" style={{ margin: 0 }}>
              Join Live PIN Room
            </h2>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() =>
                openTeamBuzzer({
                  contextKey: 'home_quick_buzz',
                  title: 'Instant Room Buzzer',
                  prompt: 'Tap a team button first to lock for 5 seconds!',
                })
              }
            >
              🚨 Buzzer
            </button>
          </div>
          <div className="row">
            <label htmlFor="home-pin-input" className="sr-only">
              6-character Room PIN
            </label>
            <input
              id="home-pin-input"
              type="text"
              className="field mono flex-1"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))}
              placeholder="ENTER 6-CHAR PIN"
              maxLength={6}
              style={{ textTransform: 'uppercase', letterSpacing: '0.12em', fontWeight: 800 }}
            />
            <button type="submit" className="btn btn-primary btn-sm" disabled={joining}>
              {joining ? '...' : 'Join'}
            </button>
          </div>
          <span className="xs muted">
            Works for both Quiz Clash and Host Multiplayer Arcade room PINs.
          </span>
        </form>
      </div>

      {/* Today's Quests */}
      <section className="stack-sm" aria-label="Today's quests" data-testid="daily-quests-section">
        <div className="row-between">
          <h2 className="section-title" style={{ margin: 0 }}>
            Today&apos;s Quests
          </h2>
          <span className="badge-pill card-soft-primary mono">
            {dailyQuests.filter((q) => q.completed).length}/{dailyQuests.length} done
          </span>
        </div>
        <div className="quest-grid">
          {dailyQuests.map((q) => {
            const pct = Math.min(100, Math.round((q.current / Math.max(1, q.target)) * 100));
            return (
              <div
                key={q.id}
                className={`quest-card ${q.completed ? 'is-done' : ''}`}
                data-testid={`quest-card-${q.id}`}
              >
                <div className="row-between">
                  <strong className="small">{q.title}</strong>
                  <span className="badge-pill card-soft-amber mono">
                    {q.completed ? '✓ Done' : `+${q.rewardXp} XP`}
                  </span>
                </div>
                <p className="xs muted" style={{ margin: 0 }}>
                  {q.description}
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
                      {q.completed ? 'Play Again' : 'Go →'}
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
      <section className="stack-sm" aria-label="Club studios and games">
        <div className="row-between">
          <h2 className="section-title" style={{ margin: 0 }}>
            Explore All Studios
          </h2>
          <span className="xs muted">12 interactive modes</span>
        </div>

        <div className="grid-modes">
          {MODE_TILES.map((tile) => (
            <button
              key={tile.route}
              type="button"
              className="card tactile-card row"
              style={{ textAlign: 'left', gap: 12, padding: 14, width: '100%' }}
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
                <strong style={{ fontSize: '0.96rem' }}>{tile.title}</strong>
                <span className="xs muted">{tile.subtitle}</span>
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
          aria-label="Mistake review queue"
          onClick={() => setMistakesOpen(false)}
          data-testid="mistakes-modal"
        >
          <div className="modal-card stack-md" onClick={(e) => e.stopPropagation()}>
            <div className="row-between row-wrap">
              <h2 className="card-title" style={{ margin: 0 }}>
                📝 Mistakes &amp; Review ({mistakes.length})
              </h2>
              <div className="row" style={{ gap: 6 }}>
                {mistakes.length > 0 ? (
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => clearMistakes()}
                  >
                    Clear All
                  </button>
                ) : null}
                <button
                  type="button"
                  className="btn-icon"
                  aria-label="Close mistakes modal"
                  onClick={() => setMistakesOpen(false)}
                >
                  ✕
                </button>
              </div>
            </div>

            {mistakes.length === 0 ? (
              <p className="small muted" style={{ margin: 0 }}>
                Zero mistakes queued right now — any missed prompt from Quiz Clash, Word Forge, or Arcade lands here for fast review!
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
                        ✓ Mark Reviewed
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
                          <span className="xs muted">(Picked: {m.userAnswer})</span>
                        ) : null}
                      </div>
                      <button
                        type="button"
                        className="btn-icon"
                        aria-label={`Speak correct answer ${m.correctAnswer}`}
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
