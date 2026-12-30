import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Flag,
  Gamepad2,
  Medal,
  Play,
  RotateCcw,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import type { ClassroomGameState, TutorGamePack } from '../../types/tutor';
import { computeGameAccuracyPct, computeLiveGameStandings } from '../../utils/chamberGames';
import { getTutorCopy } from './tutorCopy';

const ChamberGamePlayer = lazy(() =>
  import('./ChamberGamePlayer').then((m) => ({ default: m.ChamberGamePlayer })),
);

export const LiveGamePanel: React.FC<{
  chamberId: string;
  state: ClassroomGameState;
  currentUid: string;
  displayName: string;
  isManager: boolean;
  isArabic: boolean;
  sendWs: (payload: Record<string, unknown>) => void;
  toast: (msg: string, kind?: 'info' | 'badge' | 'error') => void;
}> = ({ chamberId, state, currentUid, displayName, isManager, isArabic, sendWs, toast }) => {
  const copy = getTutorCopy(isArabic);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const isArContent = state.language === 'AR' || isArabic;

  const standings = useMemo(() => computeLiveGameStandings(state), [state]);
  const myPlayer = state.players[currentUid] || null;
  const amJoined = Boolean(myPlayer);

  useEffect(() => {
    if (state.status !== 'ACTIVE' || !state.endsAtMs) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [state.status, state.endsAtMs]);

  const timeLeftSec =
    state.status === 'ACTIVE' && state.endsAtMs > 0
      ? Math.max(0, Math.ceil((state.endsAtMs - nowMs) / 1000))
      : state.timeLimitSec;
  const isUrgent = state.status === 'ACTIVE' && timeLeftSec <= 10;

  const pack: TutorGamePack = useMemo(
    () => ({
      id: state.gameId,
      chamberId,
      authorUid: state.hostUid,
      title: state.title,
      gameKind: state.gameKind,
      language: state.language,
      linkedLessonId: '',
      pairs: state.pairs,
      timeLimitSec: state.timeLimitSec,
      status: 'PUBLISHED',
    }),
    [chamberId, state.gameId, state.hostUid, state.title, state.gameKind, state.language, state.pairs, state.timeLimitSec],
  );

  const handleReplay = () => {
    sendWs({
      type: 'game:start',
      gameId: state.gameId,
      title: state.title,
      gameKind: state.gameKind,
      language: state.language,
      pairs: state.pairs,
      timeLimitSec: state.timeLimitSec,
      startNow: false,
    });
  };

  return (
    <section
      className="card stack-sm rp-stage-panel tutor-live-panel tutor-live-panel--primary"
      dir={isArContent ? 'rtl' : 'ltr'}
      data-testid="live-game-panel"
    >
      {/* Header */}
      <div className="tutor-live-panel-head">
        <div className="tutor-live-panel-identity">
          <span className={`tutor-game-badge-icon is-${state.gameKind.toLowerCase()}`}>
            <Gamepad2 size={16} />
          </span>
          <div className="stack-xs" style={{ gap: 1, minWidth: 0 }}>
            <strong className="small" dir="auto">
              {state.title}
            </strong>
            <span className="xs muted">
              {copy.liveGame} · {copy.gameKinds[state.gameKind].title} ·{' '}
              <bdi dir="ltr" className="mono tabular-nums">
                {state.pairs.length}
              </bdi>{' '}
              {isArabic ? 'مفردات' : 'pairs'}
            </span>
          </div>
        </div>

        <div className="tutor-live-panel-actions">
          {state.status === 'ACTIVE' ? (
            <span className={`tutor-game-timer${isUrgent ? ' is-urgent' : ''}`}>
              <Clock size={14} />
              <bdi dir="ltr" className="mono tabular-nums">
                {timeLeftSec}s
              </bdi>
            </span>
          ) : null}

          {state.status === 'LOBBY' && isManager ? (
            <button
              type="button"
              className="btn btn-primary"
              data-testid="live-game-begin-btn"
              onClick={() => sendWs({ type: 'game:begin' })}
            >
              <Play size={15} />
              <span>{copy.startGameNow}</span>
            </button>
          ) : null}

          {state.status === 'ACTIVE' && isManager ? (
            <button
              type="button"
              className="btn btn-outline"
              data-testid="live-game-end-btn"
              onClick={() => sendWs({ type: 'game:end' })}
            >
              <Flag size={14} />
              <span>{copy.endLiveGame}</span>
            </button>
          ) : null}

          {state.status === 'ENDED' && isManager ? (
            <button type="button" className="btn btn-primary" onClick={handleReplay}>
              <RotateCcw size={14} />
              <span>{copy.playAgain}</span>
            </button>
          ) : null}

          {isManager ? (
            <button
              type="button"
              className="btn-icon"
              aria-label={copy.closeLiveGame}
              title={copy.closeLiveGame}
              onClick={() => sendWs({ type: 'game:clear' })}
            >
              <X size={16} />
            </button>
          ) : null}
        </div>
      </div>

      {/* LOBBY */}
      {state.status === 'LOBBY' ? (
        <div className="surface-soft stack-sm" style={{ padding: '14px 16px', borderRadius: 14, border: '1px solid var(--outline-soft)' }}>
          <div className="row-between" style={{ gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            <div className="stack-xs" style={{ gap: 2 }}>
              <strong className="small">{copy.playersInLobby(standings.length)}</strong>
              <span className="xs muted">{copy.liveRaceSubtitle}</span>
            </div>
            {!amJoined ? (
              <button
                type="button"
                className="btn btn-primary"
                data-testid="live-game-join-btn"
                onClick={() => sendWs({ type: 'game:join' })}
              >
                <Users size={15} />
                <span>{copy.joinGameLobby}</span>
              </button>
            ) : (
              <span className="badge-pill" style={{ background: 'var(--primary-soft)', color: 'var(--primary)' }}>
                <CheckCircle2 size={13} />
                <span>{copy.joinedGameLobby}</span>
              </span>
            )}
          </div>

          <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
            {standings.map((p) => (
              <span
                key={p.uid}
                className="badge-pill"
                style={{
                  background: p.uid === currentUid ? 'var(--primary-soft)' : 'var(--surface)',
                  color: p.uid === currentUid ? 'var(--primary)' : 'var(--text)',
                  border: '1px solid var(--outline)',
                }}
              >
                <span dir="auto">
                  {p.displayName}
                  {p.uid === currentUid ? ` (${copy.youLabel})` : ''}
                </span>
              </span>
            ))}
            {standings.length === 0 ? (
              <span className="xs muted">{copy.waitingForHostGame}</span>
            ) : null}
          </div>

          {!isManager ? (
            <span className="xs muted">{copy.waitingForHostGame}</span>
          ) : null}
        </div>
      ) : null}

      {/* LIVE STANDINGS STRIP (ACTIVE & ENDED) */}
      {(state.status === 'ACTIVE' || state.status === 'ENDED') && standings.length > 0 ? (
        <div className="stack-xs" data-testid="live-game-standings">
          <div className="row-between" style={{ gap: 8, alignItems: 'center' }}>
            <div className="row" style={{ gap: 6, alignItems: 'center' }}>
              <Trophy size={15} style={{ color: 'var(--accent)' }} />
              <strong className="xs">{copy.liveStandings}</strong>
            </div>
            <span className="xs muted mono tabular-nums">
              {standings.filter((p) => p.finished).length}/{standings.length} {copy.finishedLabel}
            </span>
          </div>

          <div className="tutor-live-race-list">
            {standings.slice(0, 12).map((p, idx) => {
              const pct = Math.min(100, Math.round((p.progress / Math.max(1, p.totalSteps)) * 100));
              const isMe = p.uid === currentUid;
              const rankClass = idx === 0 ? ' is-gold' : idx === 1 ? ' is-silver' : idx === 2 ? ' is-bronze' : '';
              const acc = computeGameAccuracyPct(p.correctCount, p.attemptCount);
              return (
                <div key={p.uid} className={`tutor-leader-row${isMe ? ' is-me' : ''}`}>
                  <div className="stack-xs" style={{ gap: 4, minWidth: 0, flex: 1 }}>
                    <div className="row" style={{ gap: 8, alignItems: 'center', minWidth: 0, flexWrap: 'wrap' }}>
                      <span className={`tutor-rank-pill${rankClass}`}>
                        {idx < 3 ? <Medal size={12} /> : null}
                        <bdi dir="ltr" className="mono tabular-nums">#{idx + 1}</bdi>
                      </span>
                      <strong className="xs" dir="auto" style={{ overflowWrap: 'anywhere', minWidth: 0 }}>
                        {p.displayName}
                        {isMe ? ` (${copy.youLabel})` : ''}
                      </strong>
                      {p.finished ? (
                        <span className="badge-pill" style={{ background: 'var(--primary-soft)', color: 'var(--primary)', fontSize: '0.68rem' }}>
                          {copy.finishedLabel}
                        </span>
                      ) : null}
                      {p.streak >= 2 && !p.finished ? (
                        <span className="xs mono tabular-nums">🔥 <bdi dir="ltr">{p.streak}</bdi></span>
                      ) : null}
                      {state.status === 'ENDED' ? (
                        <span className="xs muted mono tabular-nums">
                          <bdi dir="ltr">{acc}%</bdi>
                        </span>
                      ) : null}
                    </div>
                    <div
                      className="tutor-game-progress"
                      style={{ height: 6 }}
                      role="progressbar"
                      aria-valuenow={pct}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label={p.displayName}
                    >
                      <div className="tutor-game-progress-fill" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                  <strong className="mono tabular-nums" style={{ color: 'var(--primary)', fontSize: '0.96rem', flexShrink: 0 }}>
                    <bdi dir="ltr">{p.score}</bdi>
                  </strong>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* ACTIVE GAME PLAYER */}
      {state.status === 'ACTIVE' ? (
        amJoined ? (
          <Suspense
            fallback={
              <div className="card tutor-chunk-skeleton" style={{ minHeight: 160, padding: 20 }} role="status">
                <span className="small muted">...</span>
              </div>
            }
          >
            <ChamberGamePlayer
              chamberId={chamberId}
              game={pack}
              studentUid={currentUid}
              studentName={displayName}
              isArabic={isArabic}
              onExit={() => {}}
              onScoreSaved={() => {}}
              toast={toast}
              liveSync={{
                seed: state.seed,
                endsAtMs: state.endsAtMs,
                hideExitActions: true,
                onProgress: (payload) => sendWs({ type: 'game:progress', ...payload }),
              }}
            />
          </Suspense>
        ) : (
          <div className="surface-soft row-between" style={{ padding: 14, borderRadius: 12, gap: 10, flexWrap: 'wrap' }}>
            <span className="small">{copy.liveRaceSubtitle}</span>
            <button
              type="button"
              className="btn btn-primary"
              data-testid="live-game-join-late-btn"
              onClick={() => sendWs({ type: 'game:join' })}
            >
              <Play size={15} />
              <span>{copy.joinGameLobby}</span>
            </button>
          </div>
        )
      ) : null}
    </section>
  );
};
