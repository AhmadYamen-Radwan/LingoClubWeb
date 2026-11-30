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
  buildRoomContendersForPhase,
  computeDisplayScoreForPhase,
  computeLiveQuestionRemainingSec,
  computeQuizPointsEarned,
  computeRevealRoundSummary,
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
import { getPhaseLabel } from '../utils/i18n';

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
    uiLanguage,
    isArabic,
    tr,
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
          questionStartedAtMs: roomQuestionStartedAtMs ?? 0,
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
  const phaseRoster = buildRoomContendersForPhase(
    players,
    room.status,
    room.currentQuestionIndex
  );
  const myDisplayScore = myPlayer
    ? computeDisplayScoreForPhase(myPlayer, room.status, room.currentQuestionIndex)
    : 0;
  const masterDisplayByUid = new Map(
    phaseRoster.map((item) => [String(item.player.playerUid || item.player.uid || ''), item])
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
      toast(tr('Master room leaderboard synced with Firestore!', 'تمّت مزامنة لوحة المتصدّرين!'), 'info');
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
    toast(tr(`Copied Room PIN ${room.roomCode}`, `نسخنا رمز الغرفة ${room.roomCode}`), 'info');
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
      toast(err instanceof Error ? err.message : tr('Unable to send room message.', 'ما قدرنا نبعت الرسالة.'), 'error');
    } finally {
      setSendingRoomChat(false);
      roomChatInputRef.current?.focus();
    }
  };

  return (
    <div className="stack-lg" data-testid="host-dashboard-view">
      {/* Host Header Banner */}
      <div className="host-pin-hero">
        <div className="stack-xs host-pin-meta" style={{ gap: 4 }}>
          <div className="row-wrap">
            <span className="badge-pill" style={{ background: 'rgba(255,255,255,0.22)', color: '#FFFFFF', fontWeight: 800 }}>
              {tr('🎙️ HOST DASHBOARD', '🎙️ لوحة المضيف')}
            </span>
            <span className="badge-pill" style={{ background: 'rgba(255,255,255,0.2)', color: '#FFFFFF' }}>
              {room.cefrLevel} · {roomSession.mode === 'CLOUD' ? tr('CLOUD', 'سحابي') : tr('LOCAL', 'محلي')}
            </span>
            <span className="badge-pill" style={{ background: 'rgba(255,255,255,0.2)', color: '#FFFFFF' }}>
              👥 {players.length} {tr('contenders', 'متنافس')}
            </span>
            <span
              className="badge-pill"
              data-testid="host-master-sync-status"
              style={{ background: 'rgba(16, 185, 129, 0.28)', color: '#FFFFFF', fontWeight: 700 }}
            >
              {tr(`☁️ Master State Synced (${masterLeaderboardCount || players.length})`, `☁️ الحالة متزامنة (${masterLeaderboardCount || players.length})`)}
              {lastMasterSyncAtMs > 0 ? ' ✓' : ''}
            </span>
            {myPlayer ? (
              <span
                className="badge-pill mono tabular-nums"
                data-testid="live-room-my-score"
                style={{ background: 'rgba(255,255,255,0.22)', color: '#FFFFFF', fontWeight: 800 }}
              >
                {tr('🏆 Your Score:', '🏆 علامتك:')} {myDisplayScore.toLocaleString()} {tr('pts', 'نقطة')}
                {Number(myPlayer.streak || 0) >= 2 && room.status !== RoomStatus.QUESTION
                  ? ` · 🔥${myPlayer.streak}`
                  : ''}
              </span>
            ) : null}
          </div>
          <h1
            dir={resolveTextDirection(room.quizTitle)}
            className={`section-title ${hasArabicChars(room.quizTitle) ? 'arabic-text' : 'bidi-auto'}`}
            style={{ margin: 0, color: '#FFFFFF', overflowWrap: 'anywhere' }}
          >
            {room.quizTitle}
          </h1>
        </div>

        <div className="host-pin-controls">
          <div className="host-pin-code" dir="ltr" data-testid="live-room-pin">
            <span className="host-pin-label">PIN</span>
            <span>{room.roomCode}</span>
          </div>
          <div className="host-pin-actions">
            <button
              type="button"
              className="btn btn-sm"
              style={{ background: 'rgba(255,255,255,0.22)', color: '#FFFFFF', border: '1px solid rgba(255,255,255,0.35)' }}
              onClick={handleCopyPin}
            >
              {copiedPin ? tr('✓ Copied!', '✓ اننسخ!') : tr('📋 Copy PIN', '📋 انسخ الرمز')}
            </button>
            <button
              type="button"
              className="btn btn-danger-soft btn-sm"
              data-testid="host-close-room-btn"
              onClick={() => void leaveRoom()}
            >
              {tr('Close Room', 'سكّر الغرفة')}
            </button>
          </div>
        </div>
      </div>

      {/* Dedicated Host-Only Control Deck (strictly isolated from Player views) */}
      <section
        className="card row-between row-wrap"
        aria-label={tr('Host-only game controls', 'تحكّم المضيف فقط')}
        data-testid="host-only-controls"
        style={{
          border: '1.5px solid var(--primary)',
          background: 'var(--surface)',
          gap: 12,
        }}
      >
        <div className="stack-xs" style={{ gap: 2 }}>
          <span className="xs muted" style={{ fontWeight: 800 }}>
            {tr('HOST MASTER CONTROLS · PHASE:', 'تحكّم المضيف · المرحلة:')} {getPhaseLabel(room.status, uiLanguage)}
          </span>
          <span className="small" style={{ fontWeight: 700 }}>
            {room.status === RoomStatus.LOBBY
              ? isArabic
                ? `الغرفة مفتوحة · ${players.length} متنافس جاهز · ${room.questions.length} سؤال`
                : `Lobby open · ${players.length} contender(s) ready · ${room.questions.length} items`
              : room.status === RoomStatus.QUESTION
                ? isArabic
                  ? `شريحة/سؤال ${room.currentQuestionIndex + 1} من ${room.questions.length} · ${answeredCount}/${players.length} جاوبوا`
                  : `Slide/Question ${room.currentQuestionIndex + 1} of ${room.questions.length} · ${answeredCount}/${players.length} submitted`
                : room.status === RoomStatus.REVEAL
                  ? isArabic
                    ? `كشف الجواب #${room.currentQuestionIndex + 1} · الترتيب تحدّث`
                    : `Reveal #${room.currentQuestionIndex + 1} · Master leaderboard updated`
                  : tr('Final Podium · Master scores finalized', 'المنصّة النهائية · تثبّتت النتائج')}
          </span>
        </div>

        <div className="host-master-actions">
          <button
            type="button"
            className={`chip ${hostPlaysAlong ? 'selected' : ''}`}
            data-testid="host-play-along-toggle"
            onClick={() => void toggleHostQuizParticipation(!hostPlaysAlong)}
          >
            {hostPlaysAlong ? tr('🎮 Host Plays Along: ON', '🎮 المضيف بيلعب: شغّال') : tr('🖥️ Presenter Only', '🖥️ عرض بس')}
          </button>

          {room.status !== RoomStatus.PODIUM ? (
            <button
              type="button"
              className="btn btn-outline btn-sm"
              data-testid="host-sync-master-btn"
              disabled={syncingMaster}
              onClick={() => void handleManualMasterSync()}
            >
              {syncingMaster ? tr('Syncing...', 'عم نزامن...') : tr('🔄 Sync Master Scores', '🔄 زامن النتائج')}
            </button>
          ) : null}

          {room.status === RoomStatus.LOBBY ? (
            <button
              type="button"
              className="btn btn-mint btn-sm host-mobile-cta"
              data-testid="host-start-question-btn"
              onClick={() => {
                play('quiz-transition');
                void advanceRoomPhase(RoomStatus.QUESTION, 0);
              }}
            >
              {tr('▶ Start Question 1', '▶ بلّش السؤال 1')}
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
                {room.paused ? tr('▶ Resume Quiz', '▶ كمّل المسابقة') : tr('⏸ Pause Quiz', '⏸ وقّف مؤقت')}
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm host-mobile-cta"
                data-testid="host-reveal-answer-btn"
                onClick={() => {
                  playEffect('answer-reveal');
                  void advanceRoomPhase(RoomStatus.REVEAL, room.currentQuestionIndex);
                }}
              >
                {tr('Reveal Answer & Standings →', 'اكشف الجواب والترتيب ←')}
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
                  {tr('⏭ Next Question', '⏭ السؤال الجاي')}
                </button>
              ) : null}
            </>
          ) : null}

          {room.status === RoomStatus.REVEAL ? (
            room.currentQuestionIndex + 1 < room.questions.length ? (
              <button
                type="button"
                className="btn btn-primary btn-sm host-mobile-cta"
                data-testid="host-next-question-btn"
                onClick={() => {
                  playEffect('answer-reveal');
                  void advanceRoomPhase(RoomStatus.QUESTION, room.currentQuestionIndex + 1);
                }}
              >
                {isArabic
                  ? `السؤال الجاي (${room.currentQuestionIndex + 2}/${room.questions.length}) ←`
                  : `Next Question (${room.currentQuestionIndex + 2}/${room.questions.length}) →`}
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-mint btn-sm host-mobile-cta"
                data-testid="host-show-podium-btn"
                onClick={() => {
                  playEffect('game-win');
                  void advanceRoomPhase(RoomStatus.PODIUM, room.currentQuestionIndex);
                }}
              >
                {tr('🏆 Show Final Podium', '🏆 اعرض منصّة التتويج')}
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
                      {isArabic ? `غرفة الانتظار (${players.length} داخلين)` : `Waiting Lobby (${players.length} joined)`}
                    </h2>
                    <span className="small muted">
                      {isArabic
                        ? `${room.questions.length} سؤال جاهز · شارك الرمز `
                        : `${room.questions.length} questions ready · Share PIN `}
                      <strong className="mono">{room.roomCode}</strong>
                    </span>
                  </div>
                </div>

                {players.length === 0 ? (
                  <div className="card card-soft-primary" style={{ padding: 14 }}>
                    <span className="small muted">
                      {isArabic
                        ? 'لسّا ما حدا فات عالغرفة. اعزم رفقاتك برمز '
                        : 'No contenders in the lobby yet. Invite friends with PIN '}
                      <strong className="mono">{room.roomCode}</strong>!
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
                    lastEvent: members.length > 0
                      ? isArabic
                        ? `${members.length} متنافس بالغرفة`
                        : `${members.length} contender(s) in lobby`
                      : tr('Open team slot', 'مكان فاضي بالفريق'),
                  };
                });
                return (
                  <ArcadeTeamProgress
                    title={tr('Quiz Lobby Team Progress', 'تقدّم فرق المسابقة')}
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
                      {qType === 'SLIDE' ? tr('Slide', 'شريحة') : tr('Question', 'سؤال')} {room.currentQuestionIndex + 1} / {room.questions.length}
                    </span>
                    <span className="badge-pill badge-indigo">
                      {qMeta.icon} {qMeta.label}
                    </span>
                  </div>
                  <div className="row" style={{ gap: 10 }}>
                    <span className="badge-pill">
                      {answeredCount}/{players.length} {qType === 'SLIDE' ? tr('ready', 'جاهز') : tr('answered', 'جاوبوا')}
                    </span>
                    <span
                      className={`mono badge-pill tabular-nums ${room.paused ? 'card-soft-amber' : ''}`}
                      data-testid="host-question-timer"
                      style={{ fontWeight: 800 }}
                    >
                      {room.paused ? `⏸ ${roomTimeLeft}s ${tr('Paused', 'متوقّف')}` : `⏱ ${roomTimeLeft}s`}
                    </span>
                  </div>
                </div>

                {room.paused ? (
                  <div
                    className="card card-soft-amber small"
                    data-testid="host-room-paused-banner"
                    style={{ padding: 12, fontWeight: 700 }}
                  >
                    {tr(
                      '⏸ Quiz Paused by Host — Question timer is frozen and contender answers are locked until you resume.',
                      '⏸ المسابقة موقّفة مؤقّتاً من المضيف — العدّاد مجمّد والإجابات مقفولة لحدّ ما تكمّل اللعب.'
                    )}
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
                      {tr('🎞️ Presentation Slide · No Penalty', '🎞️ شريحة عرض · بدون خصم')}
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
                        {hasAnsweredCurrent ? tr('✓ Marked Ready', '✓ جاهز') : tr('👍 Got It · Ready', '👍 تمام · جاهز')}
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
                        {isArabic
                          ? `🖥️ وضع العرض بس: المتنافسين عم يجاوبوا لايف (${answeredCount}/${players.length}). استخدم تحكّم المضيف فوق لتكشف الجواب وقت تصير جاهز!`
                          : `🖥️ Presenter-Only Mode: contenders are answering live (${answeredCount}/${players.length}). Use Host Master Controls above to reveal when ready!`}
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
                          placeholder={tr('Type your answer...', 'اكتب جوابك هون...')}
                          aria-label={tr('Type your answer', 'اكتب جوابك')}
                        />
                        <button
                          type="submit"
                          className="btn btn-primary"
                          disabled={hasAnsweredCurrent || Boolean(room.paused) || !roomTypedAnswer.trim()}
                        >
                          {tr('Submit Answer', 'بعت الجواب')}
                        </button>
                      </form>
                    ) : qType === 'ORDER_WORDS' ? (
                      <div className="stack-sm">
                        <div
                          className="card card-soft-primary row-wrap"
                          style={{ minHeight: 58, padding: 12, alignItems: 'center' }}
                        >
                          {roomPickedTokenIndices.length === 0 ? (
                            <span className="small muted">{tr('Tap tiles below to arrange in order...', 'اكبس الكلمات تحت بالترتيب...')}</span>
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
                            {tr('Reset', 'إعادة')}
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
                            {tr('Submit Word Order', 'تأكيد الترتيب')}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div
                        className="kahoot-grid"
                        style={qType === 'TRUE_FALSE' ? { gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' } : undefined}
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
                      {tr(
                        'Your host answer is locked! Your round score updates after Reveal Answer & Standings.',
                        'تثبّت جوابك! علامة هالجولة بتتحدّث بعد ما تكشف الجواب والترتيب.'
                      )}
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
                  { label: tr('✓ Correct', '✓ صح'), votes: optionVotes[0] || 0, isRight: true, colorIdx: 2 },
                  { label: tr('✕ Missed', '✕ غلط'), votes: optionVotes[1] || 0, isRight: false, colorIdx: 0 },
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
                          ? isArabic
                            ? `ملخّص الشريحة · #${room.currentQuestionIndex + 1}`
                            : `Slide Summary · #${room.currentQuestionIndex + 1}`
                          : isArabic
                          ? `انكشف الجواب · س${room.currentQuestionIndex + 1}`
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

                  {(() => {
                    const myStanding = masterStandings.find((s) => s.isCurrentUser) || null;
                    const roundSummary = computeRevealRoundSummary(masterStandings);
                    if (myStanding) {
                      return (
                        <div
                          className={`card ${
                            qType === 'SLIDE'
                              ? 'card-soft-primary'
                              : myStanding.lastAnswerCorrect
                              ? 'card-soft-mint'
                              : 'card-soft-secondary'
                          } row-between row-wrap`}
                          style={{ padding: 12 }}
                          data-testid="reveal-score-banner"
                        >
                          <div className="stack-xs" style={{ gap: 2 }}>
                            <strong className="small">
                              {qType === 'SLIDE'
                                ? tr('🎞️ Slide reviewed', '🎞️ تم عرض الشريحة')
                                : myStanding.answeredThisQuestion
                                ? myStanding.lastAnswerCorrect
                                  ? tr(
                                      `✓ Correct! +${myStanding.lastPointsEarned.toLocaleString()} pts`,
                                      `✓ صح! +${myStanding.lastPointsEarned.toLocaleString()} نقطة`
                                    )
                                  : tr('✕ Incorrect · +0 pts', '✕ غلط · +0 نقطة')
                                : tr('⏱ No answer submitted · +0 pts', '⏱ ما تبعت جواب · +0 نقطة')}
                            </strong>
                            <span className="xs muted">
                              {isArabic
                                ? `المركز #${myStanding.rank} من ${masterStandings.length}`
                                : `Rank #${myStanding.rank} of ${masterStandings.length}`}
                              {myStanding.streak >= 2 ? ` · 🔥 ${myStanding.streak}x` : ''}
                            </span>
                          </div>
                          <span
                            className="badge-pill mono tabular-nums"
                            style={{ fontSize: '0.92rem', padding: '6px 12px', background: 'var(--surface)', color: 'var(--ink)' }}
                          >
                            {tr('Score:', 'العلامة:')} {myStanding.score.toLocaleString()} {tr('pts', 'نقطة')}
                          </span>
                        </div>
                      );
                    }
                    return (
                      <div
                        className="card card-soft-primary row-between row-wrap"
                        style={{ padding: 12 }}
                        data-testid="reveal-score-banner"
                      >
                        <div className="stack-xs" style={{ gap: 2 }}>
                          <strong className="small">
                            {qType === 'SLIDE'
                              ? isArabic
                                ? `خلصت الشريحة · ${players.length} متنافس`
                                : `Slide complete · ${players.length} contender(s) in room`
                              : isArabic
                              ? `تحدّثت علامات الجولة · ${roundSummary.correctCount}/${Math.max(players.length, roundSummary.answeredCount)} صح`
                              : `Round Scores Updated · ${roundSummary.correctCount}/${Math.max(players.length, roundSummary.answeredCount)} correct`}
                          </strong>
                          <span className="xs muted">
                            {roundSummary.leader
                              ? isArabic
                                ? `المتصدّر: ${roundSummary.leader.nickname} (${roundSummary.leader.score.toLocaleString()} نقطة)`
                                : `Leader: ${roundSummary.leader.nickname} (${roundSummary.leader.score.toLocaleString()} pts)`
                              : tr('Waiting for contenders to score', 'بانتظار تسجيل نقاط المتنافسين')}
                          </span>
                        </div>
                        <span className="badge-pill mono tabular-nums">
                          {isArabic ? `س${room.currentQuestionIndex + 1} محسوب` : `Q${room.currentQuestionIndex + 1} Scored`}
                        </span>
                      </div>
                    );
                  })()}

                  {qType !== 'SLIDE' ? (
                    <div className="stack-xs">
                      <span className="xs muted" style={{ fontWeight: 800 }}>
                        {tr('LIVE ANSWER DISTRIBUTION', 'توزيع إجابات اللاعبين')}
                      </span>
                      <div
                        className={`dist-chart ${distItems.length <= 2 ? 'dist-chart-2' : ''}`}
                        data-testid="answer-distribution-chart"
                      >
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
                                className={`xs dist-label ${hasArabicChars(item.label) ? 'arabic-text' : 'bidi-auto'}`}
                                style={{
                                  fontWeight: item.isRight ? 800 : 600,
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
                  title={isArabic ? `الترتيب بعد السؤال ${room.currentQuestionIndex + 1}` : `Master Standings After Question ${room.currentQuestionIndex + 1}`}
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
                {tr('Final Club Podium!', 'منصّة التتويج النهائية!')}
              </h2>
              <div style={{ width: '100%', textAlign: 'start' }}>
                <PostQuestionLeaderboardPanel
                  title={tr('Final Master Rankings', 'الترتيب النهائي')}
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
                {tr('Close Room & Return', 'سكّر الغرفة وارجع')}
              </button>
            </div>
          ) : null}
        </div>

        {/* Host Sidebar: Live Contender Telemetry & Moderated Room Chat */}
        <aside className="stack-md">
          <section className="card stack-xs" aria-label={tr('Master leaderboard and contenders status', 'قائمة المتنافسين والترتيب')}>
            <div className="row-between">
              <h3 className="card-title" style={{ margin: 0 }}>
                {isArabic ? `قائمة اللاعبين (${masterStandings.length})` : `Master Roster (${masterStandings.length})`}
              </h3>
              {room.status === RoomStatus.QUESTION ? (
                <span className="badge-pill card-soft-mint mono">
                  {answeredCount}/{players.length} {tr('in', 'جاوب')}
                </span>
              ) : null}
            </div>
            {masterStandings.length === 0 ? (
              <span className="xs muted">
                {isArabic
                  ? `اللاعبين يلي بيدخلوا بالرمز ${room.roomCode} بيطلعوا هون مباشرة.`
                  : `Players who join with PIN ${room.roomCode} appear here and sync to Firestore master state.`}
              </span>
            ) : (
              <div className="stack-xs">
                {masterStandings.slice(0, 12).map((entry) => {
                  const pUid = entry.playerUid;
                  const liveMeta = masterDisplayByUid.get(pUid);
                  const shownScore =
                    room.status === RoomStatus.QUESTION
                      ? liveMeta
                        ? liveMeta.displayScore
                        : Math.max(0, Number(entry.score || 0) - (entry.answeredThisQuestion ? Number(entry.lastPointsEarned || 0) : 0))
                      : Number(entry.score || 0);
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
                          {shownScore.toLocaleString()}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="card stack-sm" aria-label={tr('Host moderated room chat and stickers', 'دردشة الغرفة والملصقات')}>
            <div className="row-between">
              <h3 className="card-title" style={{ margin: 0 }}>
                {tr('Player Chat & Stickers', 'دردشة الغرفة والملصقات')}
              </h3>
              <span className="xs muted">
                {isArabic ? `${roomMessages.length} رسالة` : `${roomMessages.length} msg(s)`}
              </span>
            </div>

            <div
              ref={roomChatFeedRef}
              className="chat-scroll card"
              style={{ padding: 10, minHeight: 180, maxHeight: 260 }}
              data-testid="quiz-room-chat-feed"
            >
              {roomMessages.length === 0 ? (
                <p className="small muted" style={{ textAlign: 'center', margin: '18px 0' }}>
                  {tr('Chat with contenders or drop a sticker!', 'احكي مع اللاعبين أو ابعت ملصق!')}
                </p>
              ) : (
                roomMessages.map((m) => {
                  const mine = m.senderUid === currentUid;
                  const st = parseStickerMessage(m.text);
                  return (
                    <div key={m.id} className={`chat-bubble ${mine ? 'mine' : ''}`}>
                      <div className="row-between" style={{ gap: 8, marginBottom: 4 }}>
                        <span dir={resolveTextDirection(m.senderName)} className="xs muted bidi-auto" style={{ fontWeight: 700 }}>
                          {m.senderName} {m.hostSender ? tr('· Host', '· مضيف') : ''}
                        </span>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ minHeight: 24, padding: '0 6px', fontSize: '0.72rem' }}
                          aria-label={tr(`Delete message from ${m.senderName}`, `امسح رسالة ${m.senderName}`)}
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
                aria-label={tr('Open room stickers', 'افتح ملصقات الغرفة')}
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
                placeholder={tr('Host announcement or chat...', 'رسالة من المضيف أو دردشة...')}
                aria-label={tr('Room chat message', 'رسالة دردشة الغرفة')}
              />
              <button type="submit" className="btn btn-primary btn-sm" disabled={sendingRoomChat || !roomChatText.trim()}>
                {tr('Send', 'إرسال')}
              </button>
            </form>
          </section>
        </aside>
      </div>
    </div>
  );
};
