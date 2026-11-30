import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArcadeTeamMetric,
  DifficultyLevel,
  QuizQuestion,
  RoomStatus,
} from '../types';
import { useApp } from '../context/AppContext';
import { useSound } from '../hooks/useSound';
import { useSoundEffects } from '../hooks/useSoundEffects';
import { DEFAULT_BATTLE_TEAMS, avatarColorForTag } from '../utils/constants';
import {
  buildRevealLeaderboardStandings,
  computeLiveQuestionRemainingSec,
  computeQuizPointsEarned,
  evaluateQuizQuestionAnswer,
  getQuizQuestionTypeMeta,
  normalizeQuizQuestionType,
  resolveQuestionLimitSec,
  sanitizeMediaUrl,
  shuffleArray,
} from '../utils/quizLogic';
import {
  encodeStickerMessage,
  hasArabicChars,
  parseStickerMessage,
  resolveTextDirection,
} from '../utils/gameLogic';
import { ArcadeTeamProgress } from '../components/ArcadeTeamProgress';
import { PostQuestionLeaderboardPanel } from '../components/PostQuestionLeaderboardPanel';
import { StickerBubble, StickerPickerDrawer } from '../components/Stickers';
import { TrophyCanvas } from '../components/Canvas3D';

function getOrderedTokensForQuestion(q?: QuizQuestion | null): string[] {
  if (!q) return [];
  if (Array.isArray(q.tokens) && q.tokens.length >= 2) return q.tokens;
  return String(q.options?.[Number(q.correctIndex) || 0] || q.prompt || '')
    .split(/\s+/)
    .filter(Boolean);
}

/**
 * Dedicated Host Command View (`HostDashboardView`) explicitly separated from player-facing views.
 * Owns all host-only game progression controls (Start Question, Reveal, Next Question, Show Podium,
 * Presenter-Only toggle, Close Room) and visualizes authoritative master game state synced to Firestore.
 */
export const HostDashboardView: React.FC = () => {
  const {
    currentUid,
    roomSession,
    advanceRoomPhase,
    toggleQuizRoomPause,
    syncMasterLeaderboard,
    lastMasterSyncAtMs,
    toggleHostQuizParticipation,
    setRoomPlayerTeam,
    leaveRoom,
    submitRoomAnswer,
    sendRoomChatMessage,
    deleteRoomChatMessage,
    recordMistake,
    toast,
  } = useApp();

  const { play } = useSound();
  const { playEvent: playEffect } = useSoundEffects();

  const [copiedPin, setCopiedPin] = useState(false);
  const [roomTimeLeft, setRoomTimeLeft] = useState(20);
  const [roomTypedAnswer, setRoomTypedAnswer] = useState('');
  const [roomPickedTokenIndices, setRoomPickedTokenIndices] = useState<number[]>([]);
  const [roomChatText, setRoomChatText] = useState('');
  const [sendingRoomChat, setSendingRoomChat] = useState(false);
  const [showRoomStickers, setShowRoomStickers] = useState(false);
  const [syncingMaster, setSyncingMaster] = useState(false);
  const roomChatFeedRef = useRef<HTMLDivElement | null>(null);
  const roomChatInputRef = useRef<HTMLInputElement | null>(null);

  const roomStatus = roomSession?.room?.status;
  const roomQuestionIndex = roomSession?.room?.currentQuestionIndex ?? 0;
  const roomQuestionStartedAtMs = roomSession?.room?.questionStartedAtMs;
  const roomCurrentQuestion = roomSession?.room?.questions[roomQuestionIndex];
  const roomPaused = Boolean(roomSession?.room?.paused);
  const roomPausedAtMs = roomSession?.room?.pausedAtMs ?? 0;
  const roomPausedRemainingSec = roomSession?.room?.pausedRemainingSec;
  const roomMsgCount = roomSession?.roomMessages?.length ?? 0;

  useEffect(() => {
    if (!roomChatFeedRef.current) return;
    roomChatFeedRef.current.scrollTop = roomChatFeedRef.current.scrollHeight;
  }, [roomMsgCount, roomSession?.roomCode]);

  useEffect(() => {
    if (roomStatus !== RoomStatus.QUESTION) return;
    const limit = resolveQuestionLimitSec(roomCurrentQuestion, DifficultyLevel.MEDIUM);
    const update = () => {
      setRoomTimeLeft(
        computeLiveQuestionRemainingSec({
          questionStartedAtMs: roomQuestionStartedAtMs,
          limitSec: limit,
          nowMs: Date.now(),
          paused: roomPaused,
          pausedAtMs: roomPausedAtMs,
          pausedRemainingSec: roomPausedRemainingSec,
        })
      );
    };
    update();
    if (roomPaused) return;
    const id = window.setInterval(update, 400);
    return () => window.clearInterval(id);
  }, [
    roomCurrentQuestion,
    roomPaused,
    roomPausedAtMs,
    roomPausedRemainingSec,
    roomQuestionStartedAtMs,
    roomStatus,
  ]);

  useEffect(() => {
    setRoomTypedAnswer('');
    setRoomPickedTokenIndices([]);
  }, [roomQuestionIndex, roomSession?.roomCode]);

  const roomCurrentTokensPool = useMemo(
    () => shuffleArray(getOrderedTokensForQuestion(roomCurrentQuestion)),
    [roomCurrentQuestion]
  );

  // Explicit guard: HostDashboardView never renders for non-host participants
  if (!roomSession?.room || !roomSession.isHost) {
    return null;
  }

  const { room, players, roomMessages, answeredQuestionIndex, selectedOptionIndex } = roomSession;
  const q = room.questions[room.currentQuestionIndex];
  const myPlayer = players.find((p) => (p.playerUid || p.uid) === currentUid);
  const hostPlaysAlong = Boolean(myPlayer);
  const hasAnsweredCurrent =
    answeredQuestionIndex === room.currentQuestionIndex ||
    Number(myPlayer?.lastAnsweredQuestion ?? -1) === room.currentQuestionIndex;
  const answeredCount = players.filter(
    (p) => Number(p.lastAnsweredQuestion ?? -1) === room.currentQuestionIndex
  ).length;

  const masterStandings = buildRevealLeaderboardStandings(
    players,
    room.leaderboard || [],
    room.currentQuestionIndex,
    currentUid
  );

  const masterLeaderboardCount = Array.isArray(room.leaderboard) ? room.leaderboard.length : 0;

  const optionVotes = [0, 1, 2, 3].map(
    (idx) =>
      players.filter(
        (p) =>
          Number(p.lastAnsweredQuestion ?? -1) === room.currentQuestionIndex &&
          Number(p.lastAnswerIndex) === idx
      ).length
  );
  const totalVotes = Math.max(1, optionVotes.reduce((s, c) => s + c, 0));

  const handleHostPlayAlongAnswer = async (payload: {
    selectedIndex?: number;
    text?: string;
    orderedTokens?: string[];
  }) => {
    if (!q || !hostPlaysAlong || hasAnsweredCurrent || room.status !== RoomStatus.QUESTION || room.paused) return;
    const curStreak = Number(myPlayer?.streak || 0);
    const evalRes = evaluateQuizQuestionAnswer(q, payload);
    const nextStreak = evalRes.isCorrect ? curStreak + 1 : 0;
    const limit = resolveQuestionLimitSec(q, DifficultyLevel.MEDIUM);
    const points = computeQuizPointsEarned(evalRes.isCorrect, roomTimeLeft, limit, nextStreak);
    play(evalRes.isCorrect ? 'answer-correct' : 'answer-wrong');
    if (!evalRes.isCorrect) {
      recordMistake({
        source: 'QUIZ',
        prompt: q.prompt,
        correctAnswer: evalRes.correctAnswerDisplay,
        userAnswer: evalRes.submittedDisplay,
        explanation: q.tip || `Room Quiz: ${room.quizTitle}`,
        cefrLevel: String(room.cefrLevel),
      });
    }
    await submitRoomAnswer(evalRes.telemetryOptionIndex, evalRes.isCorrect, points, nextStreak);
  };

  const handleManualMasterSync = async () => {
    if (syncingMaster) return;
    setSyncingMaster(true);
    play('button-click');
    try {
      await syncMasterLeaderboard();
      toast('Master room leaderboard synced with Firestore!', 'info');
    } finally {
      setSyncingMaster(false);
    }
  };

  const handleCopyPin = () => {
    play('button-click');
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(room.roomCode).catch(() => {});
    }
    setCopiedPin(true);
    toast(`Copied Room PIN ${room.roomCode}`, 'info');
    window.setTimeout(() => setCopiedPin(false), 1800);
  };

  const handleSendRoomChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sendingRoomChat) return;
    const payload = roomChatText.trim();
    if (!payload) return;
    setRoomChatText('');
    setSendingRoomChat(true);
    play('button-click');
    try {
      await sendRoomChatMessage(payload, 'TEXT');
    } catch (err) {
      setRoomChatText((prev) => prev || payload);
      toast(err instanceof Error ? err.message : 'Unable to send room message.', 'error');
    } finally {
      setSendingRoomChat(false);
      roomChatInputRef.current?.focus();
    }
  };

  return (
    <div className="stack-lg" data-testid="host-dashboard-view">
      {/* Host Header Banner */}
      <div className="host-pin-hero">
        <div className="stack-xs" style={{ gap: 4, minWidth: 0, flex: 1 }}>
          <div className="row-wrap">
            <span className="badge-pill" style={{ background: 'rgba(255,255,255,0.22)', color: '#FFFFFF', fontWeight: 800 }}>
              🎙️ HOST DASHBOARD
            </span>
            <span className="badge-pill" style={{ background: 'rgba(255,255,255,0.2)', color: '#FFFFFF' }}>
              {room.cefrLevel} · {roomSession.mode}
            </span>
            <span className="badge-pill" style={{ background: 'rgba(255,255,255,0.2)', color: '#FFFFFF' }}>
              👥 {players.length} contenders
            </span>
            <span
              className="badge-pill"
              data-testid="host-master-sync-status"
              style={{ background: 'rgba(16, 185, 129, 0.28)', color: '#FFFFFF', fontWeight: 700 }}
            >
              ☁️ Master State Synced ({masterLeaderboardCount || players.length})
              {lastMasterSyncAtMs > 0 ? ' ✓' : ''}
            </span>
            {myPlayer ? (
              <span
                className="badge-pill mono tabular-nums"
                data-testid="live-room-my-score"
                style={{ background: 'rgba(255,255,255,0.22)', color: '#FFFFFF', fontWeight: 800 }}
              >
                🏆 Your Score: {Number(myPlayer.score || 0).toLocaleString()} pts
                {Number(myPlayer.streak || 0) >= 2 ? ` · 🔥${myPlayer.streak}` : ''}
              </span>
            ) : null}
          </div>
          <h1
            dir={resolveTextDirection(room.quizTitle)}
            className={`section-title ${hasArabicChars(room.quizTitle) ? 'arabic-text' : 'bidi-auto'}`}
            style={{ margin: 0, color: '#FFFFFF' }}
          >
            {room.quizTitle}
          </h1>
        </div>

        <div className="row-wrap" style={{ alignItems: 'center' }}>
          <div className="host-pin-code" data-testid="live-room-pin">
            {room.roomCode}
          </div>
          <button
            type="button"
            className="btn btn-sm"
            style={{ background: 'rgba(255,255,255,0.22)', color: '#FFFFFF', border: '1px solid rgba(255,255,255,0.35)' }}
            onClick={handleCopyPin}
          >
            {copiedPin ? '✓ Copied!' : '📋 Copy PIN'}
          </button>
          <button
            type="button"
            className="btn btn-danger-soft btn-sm"
            data-testid="host-close-room-btn"
            onClick={() => void leaveRoom()}
          >
            Close Room
          </button>
        </div>
      </div>

      {/* Dedicated Host-Only Control Deck (strictly isolated from Player views) */}
      <section
        className="card row-between row-wrap"
        aria-label="Host-only game controls"
        data-testid="host-only-controls"
        style={{
          border: '1.5px solid var(--primary)',
          background: 'var(--surface)',
          gap: 12,
        }}
      >
        <div className="stack-xs" style={{ gap: 2 }}>
          <span className="xs muted" style={{ fontWeight: 800 }}>
            HOST MASTER CONTROLS · PHASE: {room.status}
          </span>
          <span className="small" style={{ fontWeight: 700 }}>
            {room.status === RoomStatus.LOBBY
              ? `Lobby open · ${players.length} contender(s) ready · ${room.questions.length} items`
              : room.status === RoomStatus.QUESTION
                ? `Slide/Question ${room.currentQuestionIndex + 1} of ${room.questions.length} · ${answeredCount}/${players.length} submitted`
                : room.status === RoomStatus.REVEAL
                  ? `Reveal #${room.currentQuestionIndex + 1} · Master leaderboard updated`
                  : 'Final Podium · Master scores finalized'}
          </span>
        </div>

        <div className="row-wrap" style={{ gap: 8 }}>
          <button
            type="button"
            className={`chip ${hostPlaysAlong ? 'selected' : ''}`}
            data-testid="host-play-along-toggle"
            onClick={() => void toggleHostQuizParticipation(!hostPlaysAlong)}
          >
            {hostPlaysAlong ? '🎮 Host Plays Along: ON' : '🖥️ Presenter Only'}
          </button>

          {room.status !== RoomStatus.PODIUM ? (
            <button
              type="button"
              className="btn btn-outline btn-sm"
              data-testid="host-sync-master-btn"
              disabled={syncingMaster}
              onClick={() => void handleManualMasterSync()}
            >
              {syncingMaster ? 'Syncing...' : '🔄 Sync Master Scores'}
            </button>
          ) : null}

          {room.status === RoomStatus.LOBBY ? (
            <button
              type="button"
              className="btn btn-mint btn-sm"
              data-testid="host-start-question-btn"
              onClick={() => {
                play('quiz-transition');
                void advanceRoomPhase(RoomStatus.QUESTION, 0);
              }}
            >
              ▶ Start Question 1
            </button>
          ) : null}

          {room.status === RoomStatus.QUESTION ? (
            <>
              <button
                type="button"
                className={`btn btn-sm ${room.paused ? 'btn-mint' : 'btn-outline'}`}
                data-testid="host-pause-resume-btn"
                onClick={() => {
                  play('button-click');
                  void toggleQuizRoomPause();
                }}
              >
                {room.paused ? '▶ Resume Quiz' : '⏸ Pause Quiz'}
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                data-testid="host-reveal-answer-btn"
                onClick={() => {
                  playEffect('answer-reveal');
                  void advanceRoomPhase(RoomStatus.REVEAL, room.currentQuestionIndex);
                }}
              >
                Reveal Answer &amp; Standings →
              </button>
              {room.currentQuestionIndex + 1 < room.questions.length ? (
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  data-testid="host-skip-question-btn"
                  onClick={() => {
                    play('quiz-transition');
                    void advanceRoomPhase(RoomStatus.QUESTION, room.currentQuestionIndex + 1);
                  }}
                >
                  ⏭ Next Question
                </button>
              ) : null}
            </>
          ) : null}

          {room.status === RoomStatus.REVEAL ? (
            room.currentQuestionIndex + 1 < room.questions.length ? (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                data-testid="host-next-question-btn"
                onClick={() => {
                  playEffect('answer-reveal');
                  void advanceRoomPhase(RoomStatus.QUESTION, room.currentQuestionIndex + 1);
                }}
              >
                Next Question ({room.currentQuestionIndex + 2}/{room.questions.length}) →
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-mint btn-sm"
                data-testid="host-show-podium-btn"
                onClick={() => {
                  playEffect('game-win');
                  void advanceRoomPhase(RoomStatus.PODIUM, room.currentQuestionIndex);
                }}
              >
                🏆 Show Final Podium
              </button>
            )
          ) : null}
        </div>
      </section>

      <div className="host-stage-grid">
        {/* Primary Host Visualization Column */}
        <div className="stack-md">
          {/* LOBBY PHASE */}
          {room.status === RoomStatus.LOBBY ? (
            <div className="stack-md">
              <div className="card stack-md">
                <div className="row-between row-wrap">
                  <div>
                    <h2 className="card-title" style={{ margin: 0 }}>
                      Waiting Lobby ({players.length} joined)
                    </h2>
                    <span className="small muted">
                      {room.questions.length} questions ready · Share PIN <strong className="mono">{room.roomCode}</strong>
                    </span>
                  </div>
                </div>

                {players.length === 0 ? (
                  <div className="card card-soft-primary" style={{ padding: 14 }}>
                    <span className="small muted">
                      No contenders in the lobby yet. Invite friends with PIN <strong className="mono">{room.roomCode}</strong>!
                    </span>
                  </div>
                ) : (
                  <div className="row-wrap">
                    {players.map((p) => {
                      const pUid = p.playerUid || p.uid;
                      return (
                        <div key={pUid} className="badge-pill" style={{ padding: '8px 12px' }}>
                          <span
                            style={{
                              width: 10,
                              height: 10,
                              borderRadius: '50%',
                              background: avatarColorForTag(p.avatarColor),
                              display: 'inline-block',
                            }}
                          />
                          <span dir={resolveTextDirection(p.nickname)} className="bidi-auto">
                            {p.nickname}
                          </span>
                          {pUid === room.hostUid ? <span className="xs">👑</span> : null}
                          {p.teamName ? <span className="xs muted">· {p.teamName}</span> : null}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {(() => {
                const lobbyTeams = DEFAULT_BATTLE_TEAMS.slice(0, 2);
                const metrics: Record<string, ArcadeTeamMetric> = {};
                const qTotal = Math.max(1, room.questions.length);
                lobbyTeams.forEach((lt, idx) => {
                  const members = players.filter((pl, pIdx) =>
                    pl.teamId ? pl.teamId === lt.id : pIdx % 2 === idx
                  );
                  const pts = members.reduce((s, pl) => s + Number(pl.score || 0), 0);
                  const attempted = members.reduce(
                    (s, pl) => s + Math.max(0, Number(pl.lastAnsweredQuestion ?? -1) + 1),
                    0
                  );
                  const completed = members.filter((pl) => pl.lastAnswerCorrect).length;
                  metrics[lt.id] = {
                    teamId: lt.id,
                    teamName: lt.name,
                    accentColor: lt.accentColor,
                    points: pts,
                    completedTasks: completed,
                    targetTasks: qTotal,
                    attemptedTasks: attempted,
                    correctTasks: completed,
                    accuracyPct: attempted > 0 ? Math.round((completed / attempted) * 100) : 100,
                    streak: members.reduce((mx, pl) => Math.max(mx, pl.streak || 0), 0),
                    memberNames: members.map((m) => m.nickname),
                    lastEvent: members.length > 0 ? `${members.length} contender(s) in lobby` : 'Open team slot',
                  };
                });
                return (
                  <ArcadeTeamProgress
                    title="Quiz Lobby Team Progress"
                    roomCode={room.roomCode}
                    hostName={room.hostName}
                    status="LOBBY"
                    teams={lobbyTeams}
                    teamMetrics={metrics}
                    myTeamId={myPlayer?.teamId}
                    onSelectTeam={
                      myPlayer
                        ? (tid) => {
                            const target = lobbyTeams.find((lt) => lt.id === tid);
                            if (target) setRoomPlayerTeam(currentUid, target.id, target.name);
                          }
                        : undefined
                    }
                  />
                );
              })()}
            </div>
          ) : null}

          {/* QUESTION PHASE (Host Presenter Stage + Optional Host Play-Along) */}
          {room.status === RoomStatus.QUESTION && q ? (() => {
            const qType = normalizeQuizQuestionType(q);
            const qMeta = getQuizQuestionTypeMeta(qType);
            const roomImgUrl = sanitizeMediaUrl(q.imageUrl);
            return (
              <div className="card stack-md">
                <div className="row-between row-wrap">
                  <div className="row-wrap">
                    <span className="mono small" style={{ fontWeight: 800 }}>
                      {qType === 'SLIDE' ? 'Slide' : 'Question'} {room.currentQuestionIndex + 1} / {room.questions.length}
                    </span>
                    <span className="badge-pill badge-indigo">
                      {qMeta.icon} {qMeta.label}
                    </span>
                  </div>
                  <div className="row" style={{ gap: 10 }}>
                    <span className="badge-pill">
                      {answeredCount}/{players.length} {qType === 'SLIDE' ? 'ready' : 'answered'}
                    </span>
                    <span
                      className={`mono badge-pill tabular-nums ${room.paused ? 'card-soft-amber' : ''}`}
                      data-testid="host-question-timer"
                      style={{ fontWeight: 800 }}
                    >
                      {room.paused ? `⏸ ${roomTimeLeft}s Paused` : `⏱ ${roomTimeLeft}s`}
                    </span>
                  </div>
                </div>

                {room.paused ? (
                  <div
                    className="card card-soft-amber small"
                    data-testid="host-room-paused-banner"
                    style={{ padding: 12, fontWeight: 700 }}
                  >
                    ⏸ Quiz Paused by Host — Question timer is frozen and contender answers are locked until you resume.
                  </div>
                ) : null}

                <div className="progress-track">
                  <div
                    className="progress-fill"
                    style={{
                      width: `${Math.min(100, Math.round((roomTimeLeft / resolveQuestionLimitSec(q, DifficultyLevel.MEDIUM)) * 100))}%`,
                    }}
                  />
                </div>

                {qType === 'SLIDE' ? (
                  <div className="quiz-slide-stage" data-testid="room-slide-stage">
                    <span className="badge-pill card-soft-mint" style={{ alignSelf: 'flex-start' }}>
                      🎞️ Presentation Slide · No Penalty
                    </span>
                    <h2
                      dir={resolveTextDirection(q.slideTitle || q.prompt)}
                      className={`section-title bidi-auto ${hasArabicChars(q.slideTitle || q.prompt) ? 'arabic-text' : ''}`}
                      style={{ margin: 0 }}
                    >
                      {q.slideTitle || q.prompt}
                    </h2>
                    {roomImgUrl ? (
                      <div className="quiz-media-banner">
                        <img src={roomImgUrl} alt={q.imageCaption || q.prompt} className="quiz-media-img" />
                        {q.imageCaption ? (
                          <div dir={resolveTextDirection(q.imageCaption)} className="quiz-media-caption">
                            {q.imageCaption}
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                    {q.slideBody ? (
                      <p
                        dir={resolveTextDirection(q.slideBody)}
                        className={`bidi-auto ${hasArabicChars(q.slideBody) ? 'arabic-text' : ''}`}
                        style={{ margin: 0, fontSize: '1.04rem', lineHeight: 1.55 }}
                      >
                        {q.slideBody}
                      </p>
                    ) : null}
                    {Array.isArray(q.slideBullets) && q.slideBullets.length > 0 ? (
                      <ul className="quiz-slide-bullets">
                        {q.slideBullets.map((b, bi) => (
                          <li key={bi} dir={resolveTextDirection(b)} className={hasArabicChars(b) ? 'arabic-text' : ''}>
                            {b}
                          </li>
                        ))}
                      </ul>
                    ) : null}
                    {hostPlaysAlong ? (
                      <button
                        type="button"
                        className="btn btn-mint"
                        disabled={hasAnsweredCurrent || Boolean(room.paused)}
                        onClick={() => {
                          if (room.paused) return;
                          play('answer-correct');
                          void submitRoomAnswer(0, true, 0, Number(myPlayer?.streak || 0));
                        }}
                      >
                        {hasAnsweredCurrent ? '✓ Marked Ready' : '👍 Got It · Ready'}
                      </button>
                    ) : null}
                  </div>
                ) : !hostPlaysAlong ? (
                  <>
                    <h2
                      dir={resolveTextDirection(q.prompt)}
                      className={`section-title bidi-auto ${hasArabicChars(q.prompt) ? 'arabic-text' : ''}`}
                      style={{ margin: 0 }}
                    >
                      {q.prompt}
                    </h2>
                    {roomImgUrl ? (
                      <div className="quiz-media-banner" data-testid="room-question-image">
                        <img src={roomImgUrl} alt={q.imageCaption || q.prompt} className="quiz-media-img" />
                        {q.imageCaption ? (
                          <div dir={resolveTextDirection(q.imageCaption)} className="quiz-media-caption">
                            {q.imageCaption}
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                    <div className="card card-soft-primary" style={{ padding: 12 }}>
                      <span className="small muted">
                        🖥️ Presenter-Only Mode: contenders are answering live ({answeredCount}/{players.length}). Use Host Master Controls above to reveal when ready!
                      </span>
                    </div>
                  </>
                ) : (
                  <>
                    <h2
                      dir={resolveTextDirection(q.prompt)}
                      className={`section-title bidi-auto ${hasArabicChars(q.prompt) ? 'arabic-text' : ''}`}
                      style={{ margin: 0 }}
                    >
                      {q.prompt}
                    </h2>

                    {roomImgUrl ? (
                      <div className="quiz-media-banner" data-testid="room-question-image">
                        <img src={roomImgUrl} alt={q.imageCaption || q.prompt} className="quiz-media-img" />
                        {q.imageCaption ? (
                          <div dir={resolveTextDirection(q.imageCaption)} className="quiz-media-caption">
                            {q.imageCaption}
                          </div>
                        ) : null}
                      </div>
                    ) : null}

                    {qType === 'CLOZE' && (q.beforeBlank || q.afterBlank) ? (
                      <div
                        dir={resolveTextDirection(`${q.beforeBlank || ''} ${q.afterBlank || ''}`)}
                        className={`card card-soft-primary ${hasArabicChars(q.beforeBlank) ? 'arabic-text' : ''}`}
                        style={{ padding: 14, fontSize: '1.12rem', lineHeight: 1.6 }}
                      >
                        {q.beforeBlank || ''}{' '}
                        <strong style={{ color: 'var(--primary)', textDecoration: 'underline', padding: '0 6px' }}>
                          ______
                        </strong>{' '}
                        {q.afterBlank || ''}
                      </div>
                    ) : null}

                    {qType === 'TYPE_ANSWER' ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (!roomTypedAnswer.trim()) return;
                          void handleHostPlayAlongAnswer({ text: roomTypedAnswer });
                        }}
                        className="stack-sm"
                      >
                        <input
                          type="text"
                          dir="auto"
                          className="field"
                          disabled={hasAnsweredCurrent || Boolean(room.paused)}
                          value={roomTypedAnswer}
                          onChange={(e) => setRoomTypedAnswer(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.nativeEvent.isComposing && e.key === 'Enter') e.preventDefault();
                          }}
                          placeholder="Type your answer..."
                          aria-label="Type your answer"
                        />
                        <button
                          type="submit"
                          className="btn btn-primary"
                          disabled={hasAnsweredCurrent || Boolean(room.paused) || !roomTypedAnswer.trim()}
                        >
                          Submit Answer
                        </button>
                      </form>
                    ) : qType === 'ORDER_WORDS' ? (
                      <div className="stack-sm">
                        <div
                          className="card card-soft-primary row-wrap"
                          style={{ minHeight: 58, padding: 12, alignItems: 'center' }}
                        >
                          {roomPickedTokenIndices.length === 0 ? (
                            <span className="small muted">Tap tiles below to arrange in order...</span>
                          ) : (
                            roomPickedTokenIndices.map((poolIdx, pos) => (
                              <button
                                key={`${poolIdx}_${pos}`}
                                type="button"
                                disabled={hasAnsweredCurrent || Boolean(room.paused)}
                                className="chip selected"
                                onClick={() => {
                                  play('button-click');
                                  setRoomPickedTokenIndices((prev) => prev.filter((_, p) => p !== pos));
                                }}
                              >
                                {roomCurrentTokensPool[poolIdx]}
                              </button>
                            ))
                          )}
                        </div>
                        <div className="row-wrap">
                          {roomCurrentTokensPool.map((tok, ti) => {
                            const used = roomPickedTokenIndices.includes(ti);
                            return (
                              <button
                                key={`${tok}_${ti}`}
                                type="button"
                                disabled={used || hasAnsweredCurrent || Boolean(room.paused)}
                                className="btn btn-outline btn-sm"
                                style={{ opacity: used ? 0.35 : 1 }}
                                onClick={() => {
                                  play('button-click');
                                  setRoomPickedTokenIndices((prev) => [...prev, ti]);
                                }}
                              >
                                {tok}
                              </button>
                            );
                          })}
                        </div>
                        <div className="row-between">
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            disabled={hasAnsweredCurrent || Boolean(room.paused)}
                            onClick={() => setRoomPickedTokenIndices([])}
                          >
                            Reset
                          </button>
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            disabled={hasAnsweredCurrent || Boolean(room.paused) || roomPickedTokenIndices.length === 0}
                            onClick={() => {
                              const ordered = roomPickedTokenIndices.map((i) => roomCurrentTokensPool[i]);
                              void handleHostPlayAlongAnswer({ orderedTokens: ordered });
                            }}
                          >
                            Submit Word Order
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div
                        className="kahoot-grid"
                        style={qType === 'TRUE_FALSE' ? { gridTemplateColumns: '1fr 1fr' } : undefined}
                        key={`host-q-${room.currentQuestionIndex}`}
                      >
                        {q.options.map((opt, idx) => {
                          const optImg = sanitizeMediaUrl(q.optionImages?.[idx]);
                          return (
                            <button
                              key={`host-${room.currentQuestionIndex}-${idx}`}
                              type="button"
                              dir={resolveTextDirection(opt)}
                              disabled={hasAnsweredCurrent || Boolean(room.paused)}
                              onClick={(e) => {
                                e.currentTarget.blur();
                                void handleHostPlayAlongAnswer({ selectedIndex: idx });
                              }}
                              className={`kahoot-tile c-${idx % 4} ${hasArabicChars(opt) ? 'arabic-text' : 'bidi-auto'} ${
                                hasAnsweredCurrent && selectedOptionIndex !== idx ? 'dimmed' : ''
                              } ${selectedOptionIndex === idx ? 'selected-ring' : ''}`}
                            >
                              {optImg ? <img src={optImg} alt={opt} className="quiz-option-thumb" /> : null}
                              <span>{opt}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}

                {hasAnsweredCurrent && qType !== 'SLIDE' ? (
                  <div className="card card-soft-primary" style={{ padding: 12 }}>
                    <span className="small" style={{ fontWeight: 700 }}>
                      Your host answer is locked! Use Reveal Answer &amp; Standings when players finish.
                    </span>
                  </div>
                ) : null}
              </div>
            );
          })() : null}

          {/* REVEAL PHASE */}
          {room.status === RoomStatus.REVEAL && q ? (() => {
            const qType = normalizeQuizQuestionType(q);
            const qMeta = getQuizQuestionTypeMeta(qType);
            const correctLabel = evaluateQuizQuestionAnswer(q, {}).correctAnswerDisplay;
            const isFreeformDist = qType === 'TYPE_ANSWER' || qType === 'ORDER_WORDS';
            const distItems = isFreeformDist
              ? [
                  { label: '✓ Correct', votes: optionVotes[0] || 0, isRight: true, colorIdx: 2 },
                  { label: '✕ Missed', votes: optionVotes[1] || 0, isRight: false, colorIdx: 0 },
                ]
              : q.options.slice(0, qType === 'TRUE_FALSE' ? 2 : 4).map((opt, idx) => ({
                  label: `${['▲', '◆', '●', '■'][idx]} ${opt}`,
                  votes: optionVotes[idx] || 0,
                  isRight: idx === Number(q.correctIndex),
                  colorIdx: idx % 4,
                }));

            return (
              <div className="stack-md">
                <div className="card stack-md">
                  <div className="row-between row-wrap">
                    <div className="row-wrap">
                      <span className="mono small" style={{ fontWeight: 800 }}>
                        {qType === 'SLIDE'
                          ? `Slide Summary · #${room.currentQuestionIndex + 1}`
                          : `Answer Revealed · Q${room.currentQuestionIndex + 1}`}
                      </span>
                      <span className="badge-pill badge-indigo">
                        {qMeta.icon} {qMeta.short}
                      </span>
                    </div>
                    {qType !== 'SLIDE' ? (
                      <span
                        dir={resolveTextDirection(correctLabel)}
                        className={`badge-pill ${hasArabicChars(correctLabel) ? 'arabic-text' : ''}`}
                        style={{ background: 'var(--tertiary-soft)', color: 'var(--on-tertiary-soft)' }}
                      >
                        ✓ <bdi dir={resolveTextDirection(correctLabel)}>{correctLabel}</bdi>
                      </span>
                    ) : null}
                  </div>

                  <h2
                    dir={resolveTextDirection(q.prompt)}
                    className={`section-title bidi-auto ${hasArabicChars(q.prompt) ? 'arabic-text' : ''}`}
                    style={{ margin: 0 }}
                  >
                    {q.prompt}
                  </h2>

                  {qType !== 'SLIDE' ? (
                    <div className="stack-xs">
                      <span className="xs muted" style={{ fontWeight: 800 }}>
                        LIVE ANSWER DISTRIBUTION
                      </span>
                      <div className="dist-chart" data-testid="answer-distribution-chart">
                        {distItems.map((item, idx) => {
                          const pct = Math.round((item.votes / totalVotes) * 100);
                          return (
                            <div key={idx} className="dist-col">
                              <span className="xs mono tabular-nums" style={{ fontWeight: 800 }}>
                                {item.votes} {item.isRight ? '✓' : ''}
                              </span>
                              <div className="dist-bar-wrap">
                                <div
                                  className={`dist-bar-fill c-${item.colorIdx} ${item.isRight ? 'is-correct' : ''}`}
                                  style={{ height: `${Math.max(8, item.votes > 0 ? pct : 8)}%` }}
                                />
                              </div>
                              <span
                                dir={resolveTextDirection(item.label)}
                                className={`xs ${hasArabicChars(item.label) ? 'arabic-text' : 'bidi-auto'}`}
                                style={{
                                  fontWeight: item.isRight ? 800 : 600,
                                  textAlign: 'center',
                                  maxWidth: '100%',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                  whiteSpace: 'nowrap',
                                }}
                              >
                                {item.label}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}

                  {q.tip ? (
                    <div className="card card-soft-mint" style={{ padding: 12 }}>
                      <span
                        dir={resolveTextDirection(q.tip)}
                        className={`small bidi-auto ${hasArabicChars(q.tip) ? 'arabic-text' : ''}`}
                        style={{ display: 'block' }}
                      >
                        💡 <bdi dir={resolveTextDirection(q.tip)}>{q.tip}</bdi>
                      </span>
                    </div>
                  ) : null}
                </div>

                <PostQuestionLeaderboardPanel
                  title={`Master Standings After Question ${room.currentQuestionIndex + 1}`}
                  standings={masterStandings}
                  hostUid={room.hostUid}
                />
              </div>
            );
          })() : null}

          {/* PODIUM PHASE */}
          {room.status === RoomStatus.PODIUM ? (
            <div className="card stack-md" style={{ alignItems: 'center', textAlign: 'center' }}>
              <TrophyCanvas size={112} />
              <h2 className="display-title" style={{ margin: 0 }}>
                Final Club Podium!
              </h2>
              <div style={{ width: '100%', textAlign: 'left' }}>
                <PostQuestionLeaderboardPanel
                  title="Final Master Rankings"
                  standings={masterStandings}
                  hostUid={room.hostUid}
                />
              </div>
              <button
                type="button"
                className="btn btn-primary"
                data-testid="host-close-podium-btn"
                onClick={() => void leaveRoom()}
              >
                Close Room &amp; Return
              </button>
            </div>
          ) : null}
        </div>

        {/* Host Sidebar: Live Contender Telemetry & Moderated Room Chat */}
        <aside className="stack-md">
          <section className="card stack-xs" aria-label="Master leaderboard and contenders status">
            <div className="row-between">
              <h3 className="card-title" style={{ margin: 0 }}>
                Master Roster ({masterStandings.length})
              </h3>
              {room.status === RoomStatus.QUESTION ? (
                <span className="badge-pill card-soft-mint mono">
                  {answeredCount}/{players.length} in
                </span>
              ) : null}
            </div>
            {masterStandings.length === 0 ? (
              <span className="xs muted">
                Players who join with PIN {room.roomCode} appear here and sync to Firestore master state.
              </span>
            ) : (
              <div className="stack-xs">
                {masterStandings.slice(0, 12).map((entry) => {
                  const pUid = entry.playerUid;
                  return (
                    <div key={pUid} className="row-between" style={{ gap: 8 }}>
                      <div className="row" style={{ gap: 8, minWidth: 0 }}>
                        <span
                          style={{
                            width: 10,
                            height: 10,
                            borderRadius: '50%',
                            background: avatarColorForTag(entry.avatarColor),
                            flexShrink: 0,
                          }}
                        />
                        <span
                          dir={resolveTextDirection(entry.nickname)}
                          className={`small bidi-auto ${hasArabicChars(entry.nickname) ? 'arabic-text' : ''}`}
                          style={{
                            fontWeight: 700,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {entry.nickname} {pUid === room.hostUid ? '👑' : ''}
                        </span>
                      </div>
                      <div className="row" style={{ gap: 6, flexShrink: 0 }}>
                        {room.status === RoomStatus.QUESTION ? (
                          <span className="xs">{entry.answeredThisQuestion ? '✅' : '⏳'}</span>
                        ) : null}
                        <span className="xs mono tabular-nums" style={{ fontWeight: 800 }}>
                          {Number(entry.score || 0).toLocaleString()}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="card stack-sm" aria-label="Host moderated room chat and stickers">
            <div className="row-between">
              <h3 className="card-title" style={{ margin: 0 }}>
                Player Chat &amp; Stickers
              </h3>
              <span className="xs muted">{roomMessages.length} msg(s)</span>
            </div>

            <div
              ref={roomChatFeedRef}
              className="chat-scroll card"
              style={{ padding: 10, minHeight: 180, maxHeight: 260 }}
              data-testid="quiz-room-chat-feed"
            >
              {roomMessages.length === 0 ? (
                <p className="small muted" style={{ textAlign: 'center', margin: '18px 0' }}>
                  Chat with contenders or drop a sticker!
                </p>
              ) : (
                roomMessages.map((m) => {
                  const mine = m.senderUid === currentUid;
                  const st = parseStickerMessage(m.text);
                  return (
                    <div key={m.id} className={`chat-bubble ${mine ? 'mine' : ''}`}>
                      <div className="row-between" style={{ gap: 8, marginBottom: 4 }}>
                        <span dir={resolveTextDirection(m.senderName)} className="xs muted bidi-auto" style={{ fontWeight: 700 }}>
                          {m.senderName} {m.hostSender ? '· Host' : ''}
                        </span>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ minHeight: 24, padding: '0 6px', fontSize: '0.72rem' }}
                          aria-label={`Delete message from ${m.senderName}`}
                          onClick={() => void deleteRoomChatMessage(m.id)}
                        >
                          ✕
                        </button>
                      </div>
                      {st ? (
                        <StickerBubble stickerId={st.id} label={st.label} emoji={st.emoji} />
                      ) : (
                        <span
                          dir={resolveTextDirection(m.text)}
                          className={`bidi-auto ${hasArabicChars(m.text) ? 'arabic-text' : ''}`}
                          style={{ display: 'block' }}
                        >
                          {m.text}
                        </span>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {showRoomStickers ? (
              <StickerPickerDrawer
                onClose={() => setShowRoomStickers(false)}
                onSelect={(st) => {
                  play('sticker-pop');
                  void sendRoomChatMessage(encodeStickerMessage(st), 'REACTION');
                  setShowRoomStickers(false);
                }}
              />
            ) : null}

            <form onSubmit={(e) => void handleSendRoomChat(e)} className="row">
              <button
                type="button"
                className="btn-icon"
                aria-label="Open room stickers"
                onClick={() => {
                  play('button-click');
                  setShowRoomStickers((v) => !v);
                }}
              >
                😊
              </button>
              <input
                ref={roomChatInputRef}
                type="text"
                dir="auto"
                className="field flex-1"
                data-testid="quiz-room-chat-input"
                value={roomChatText}
                onChange={(e) => setRoomChatText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing && e.key === 'Enter') {
                    e.preventDefault();
                  }
                }}
                placeholder="Host announcement or chat..."
                aria-label="Room chat message"
              />
              <button type="submit" className="btn btn-primary btn-sm" disabled={sendingRoomChat || !roomChatText.trim()}>
                Send
              </button>
            </form>
          </section>
        </aside>
      </div>
    </div>
  );
};
