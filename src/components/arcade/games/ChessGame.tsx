import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChessHintResult,
  ChessMove,
  ChessPieceType,
  ChessSquare,
  ChessState,
  PIECE_NAME_AR,
  PIECE_NAME_EN,
  PIECE_UNICODE,
  applyChessMove,
  computeMaterialAdvantage,
  createInitialChessState,
  findKingSquare,
  getLegalMovesFrom,
  pickChessBotMove,
  pickChessHintMove,
} from '../../../utils/chessEngine';
import {
  TabletopGameStats,
  TabletopMatchResult,
  TabletopOutcome,
} from '../../../utils/tabletopGamification';
import {
  TabletopRoomDoc,
  createTabletopRoom,
  deleteTabletopRoom,
  joinTabletopRoom,
  pushTabletopRoomState,
  subscribeTabletopRoom,
} from '../../../services/tabletopSyncService';
import { auth } from '../../../firebase';
import { TabletopRoomBar } from './TabletopRoomBar';
import { TabletopRecapBanner } from './TabletopRecapBanner';

export interface ChessRoomPlayerSeed {
  name: string;
  teamSide?: 'w' | 'b';
}

interface ChessGameProps {
  isArabic: boolean;
  isSignedIn?: boolean;
  defaultPlayerName?: string;
  roomPlayers?: ChessRoomPlayerSeed[];
  stats?: TabletopGameStats;
  onRecordOutcome?: (outcome: TabletopOutcome, difficultyBonus?: number) => TabletopMatchResult;
  onSoundClick: () => void;
  onSoundSuccess: () => void;
  onSoundError: () => void;
  onToast?: (msg: string, kind?: 'info' | 'error') => void;
  onSignIn?: () => void;
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const PROMO_PIECES: ChessPieceType[] = ['q', 'r', 'b', 'n'];

export const ChessGame: React.FC<ChessGameProps> = ({
  isArabic,
  isSignedIn = false,
  defaultPlayerName = '',
  roomPlayers = [],
  stats,
  onRecordOutcome,
  onSoundClick,
  onSoundSuccess,
  onSoundError,
  onToast,
  onSignIn,
}) => {
  const tr = (en: string, ar: string) => (isArabic ? ar : en);

  const [mode, setMode] = useState<'TEAM_2P' | 'BOT_EASY' | 'BOT_MEDIUM' | 'BOT_HARD' | 'LOCAL_2P'>('TEAM_2P');
  const [flipped, setFlipped] = useState(false);
  const [snapshots, setSnapshots] = useState<ChessState[]>([createInitialChessState()]);
  const [selected, setSelected] = useState<ChessSquare | null>(null);
  const [pendingPromo, setPendingPromo] = useState<{ from: ChessSquare; to: ChessSquare } | null>(null);
  const [botThinking, setBotThinking] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [hint, setHint] = useState<ChessHintResult | null>(null);
  const [matchResult, setMatchResult] = useState<TabletopMatchResult | null>(null);
  const [matchOutcome, setMatchOutcome] = useState<TabletopOutcome | null>(null);
  const recordedGameRef = useRef<number>(-1);

  // Live Firestore Multiplayer Room state
  const [activeRoom, setActiveRoom] = useState<TabletopRoomDoc | null>(null);
  const [roomBusy, setRoomBusy] = useState(false);
  const lastRemoteMoveCountRef = useRef<number>(-1);

  // Team match rosters & scoreboard
  const [whiteTeam, setWhiteTeam] = useState<string[]>(() => {
    const seeded = roomPlayers.filter((p) => p.teamSide === 'w').map((p) => p.name);
    if (seeded.length > 0) return seeded;
    return defaultPlayerName ? [defaultPlayerName] : [];
  });
  const [blackTeam, setBlackTeam] = useState<string[]>(() =>
    roomPlayers.filter((p) => p.teamSide === 'b').map((p) => p.name)
  );
  const [joinName, setJoinName] = useState('');
  const [whiteTurnIdx, setWhiteTurnIdx] = useState(0);
  const [blackTurnIdx, setBlackTurnIdx] = useState(0);
  const [teamWins, setTeamWins] = useState<{ w: number; b: number }>({ w: 0, b: 0 });
  const [lastScoredHistoryLen, setLastScoredHistoryLen] = useState(0);

  const state = snapshots[snapshots.length - 1];
  const isVsBot = mode === 'BOT_EASY' || mode === 'BOT_MEDIUM' || mode === 'BOT_HARD';
  const isTeamMode = mode === 'TEAM_2P';
  const isLiveRoom = Boolean(activeRoom);
  const myUid = auth.currentUser?.uid || '';
  const mySide: 'w' | 'b' | null = useMemo(() => {
    if (!activeRoom || !myUid) return null;
    const seat = (activeRoom.seats || []).find((s) => s.uid === myUid);
    return seat?.side || null;
  }, [activeRoom, myUid]);

  // Subscribe to live room updates
  useEffect(() => {
    if (!activeRoom?.roomCode) return;
    const unsub = subscribeTabletopRoom(
      activeRoom.roomCode,
      (doc) => {
        if (!doc) {
          setActiveRoom(null);
          onToast?.(tr('Room was closed by the host.', 'أغلق المضيف الغرفة.'), 'info');
          return;
        }
        setActiveRoom(doc);
        if (doc.moveCount !== lastRemoteMoveCountRef.current) {
          lastRemoteMoveCountRef.current = doc.moveCount;
          try {
            const parsed = JSON.parse(doc.stateJson) as ChessState;
            if (parsed && Array.isArray(parsed.board)) {
              setSnapshots((prev) => {
                const cur = prev[prev.length - 1];
                if (cur.history.length === parsed.history.length && doc.moveCount > 0) return prev;
                return [parsed];
              });
              setSelected(null);
              setHint(null);
            }
          } catch {
            // Ignore malformed state JSON
          }
        }
      },
      () => onToast?.(tr('Sync connection interrupted.', 'انقطع الاتصال بالمزامنة.'), 'error')
    );
    return () => unsub();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeRoom?.roomCode]);

  // Record match outcome & XP cleanly outside state updaters
  useEffect(() => {
    if (state.status !== 'CHECKMATE' && state.status !== 'STALEMATE') return;
    if (recordedGameRef.current === state.history.length) return;
    recordedGameRef.current = state.history.length;

    let outcome: TabletopOutcome = 'DRAW';
    if (state.status === 'CHECKMATE') {
      if (isLiveRoom && mySide) {
        outcome = state.winner === mySide ? 'WIN' : 'LOSS';
      } else if (isVsBot) {
        outcome = state.winner === 'w' ? 'WIN' : 'LOSS';
      } else {
        outcome = 'WIN';
      }
    }
    const bonus = mode === 'BOT_HARD' ? 25 : mode === 'BOT_MEDIUM' ? 12 : 0;
    setMatchOutcome(outcome);
    if (onRecordOutcome) {
      setMatchResult(onRecordOutcome(outcome, bonus));
    }
  }, [isLiveRoom, isVsBot, mode, mySide, onRecordOutcome, state.history.length, state.status, state.winner]);

  const legalMovesFromSelected: ChessMove[] = useMemo(
    () =>
      selected && !botThinking && state.status !== 'CHECKMATE' && state.status !== 'STALEMATE'
        ? getLegalMovesFrom(state, selected)
        : [],
    [botThinking, selected, state]
  );

  const checkKingSq = useMemo(
    () =>
      state.status === 'CHECK' || state.status === 'CHECKMATE'
        ? findKingSquare(state.board, state.turn)
        : null,
    [state.board, state.status, state.turn]
  );

  const lastMove = state.history[state.history.length - 1] || null;
  const material = computeMaterialAdvantage(state);

  const activeWhitePlayer =
    whiteTeam.length > 0
      ? whiteTeam[whiteTurnIdx % whiteTeam.length]
      : tr('White Team', 'الفريق الأبيض');
  const activeBlackPlayer =
    blackTeam.length > 0
      ? blackTeam[blackTurnIdx % blackTeam.length]
      : tr('Black Team', 'الفريق الأسود');

  const commitMove = (from: ChessSquare, to: ChessSquare, promo?: ChessPieceType) => {
    const next = applyChessMove(state, from, to, promo);
    if (!next) {
      onSoundError();
      return;
    }
    if (isTeamMode && !isLiveRoom) {
      if (state.turn === 'w' && whiteTeam.length > 0) {
        setWhiteTurnIdx((i) => (i + 1) % whiteTeam.length);
      } else if (state.turn === 'b' && blackTeam.length > 0) {
        setBlackTurnIdx((i) => (i + 1) % blackTeam.length);
      }
    }
    setSnapshots((prev) => [...prev, next]);
    setSelected(null);
    setPendingPromo(null);
    setHint(null);

    if (next.status === 'CHECKMATE') {
      if (next.winner && next.history.length !== lastScoredHistoryLen) {
        setTeamWins((w) => ({ ...w, [next.winner!]: w[next.winner!] + 1 }));
        setLastScoredHistoryLen(next.history.length);
      }
      onSoundSuccess();
    } else if (next.status === 'CHECK') {
      onSoundError();
    } else {
      onSoundClick();
    }

    if (activeRoom) {
      lastRemoteMoveCountRef.current = next.history.length;
      void pushTabletopRoomState({
        roomCode: activeRoom.roomCode,
        state: next,
        moveCount: next.history.length,
        status: next.status === 'CHECKMATE' || next.status === 'STALEMATE' ? 'FINISHED' : 'ACTIVE',
        winnerName:
          next.status === 'CHECKMATE'
            ? next.winner === 'w'
              ? 'White'
              : 'Black'
            : next.status === 'STALEMATE'
            ? 'Draw'
            : '',
      });
    }
  };

  // Bot plays Black automatically (disabled inside live multiplayer rooms)
  useEffect(() => {
    if (isLiveRoom || !isVsBot || state.turn !== 'b') return;
    if (state.status === 'CHECKMATE' || state.status === 'STALEMATE') return;
    setBotThinking(true);
    const delay = mode === 'BOT_HARD' ? 420 : 340;
    const timer = window.setTimeout(() => {
      const level = mode === 'BOT_EASY' ? 'EASY' : mode === 'BOT_HARD' ? 'HARD' : 'MEDIUM';
      const botMove = pickChessBotMove(state, level);
      if (botMove) {
        const next = applyChessMove(state, botMove.from, botMove.to, botMove.promotion);
        if (next) {
          setSnapshots((prev) => [...prev, next]);
          if (next.status === 'CHECKMATE') onSoundSuccess();
          else onSoundClick();
        }
      }
      setBotThinking(false);
    }, delay);
    return () => {
      window.clearTimeout(timer);
      setBotThinking(false);
    };
  }, [isLiveRoom, isVsBot, mode, onSoundClick, onSoundSuccess, state]);

  const handleHostRoom = async () => {
    setRoomBusy(true);
    try {
      const initial = createInitialChessState();
      const doc = await createTabletopRoom({
        gameKind: 'CHESS',
        hostName: defaultPlayerName || 'Host',
        initialState: initial,
      });
      lastRemoteMoveCountRef.current = 0;
      setSnapshots([initial]);
      setSelected(null);
      setHint(null);
      setMatchResult(null);
      setMatchOutcome(null);
      recordedGameRef.current = -1;
      setMode('LOCAL_2P');
      setFlipped(false);
      setActiveRoom(doc);
      onSoundSuccess();
      onToast?.(tr(`Live Chess room created! PIN: ${doc.roomCode}`, `تم إنشاء غرفة شطرنج مباشرة! الرمز: ${doc.roomCode}`), 'info');
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : tr('Unable to host room.', 'تعذّر إنشاء الغرفة.'), 'error');
    } finally {
      setRoomBusy(false);
    }
  };

  const handleJoinRoom = async (roomCode: string) => {
    setRoomBusy(true);
    try {
      const doc = await joinTabletopRoom({
        roomCode,
        nickname: defaultPlayerName || 'Player',
        expectedGameKind: 'CHESS',
      });
      lastRemoteMoveCountRef.current = doc.moveCount;
      setActiveRoom(doc);
      setMode('LOCAL_2P');
      const seat = doc.seats.find((s) => s.uid === auth.currentUser?.uid);
      if (seat?.side === 'b') setFlipped(true);
      try {
        const parsed = JSON.parse(doc.stateJson) as ChessState;
        if (parsed && Array.isArray(parsed.board)) setSnapshots([parsed]);
      } catch {
        // Keep current board if parse fails
      }
      setMatchResult(null);
      setMatchOutcome(null);
      recordedGameRef.current = -1;
      onSoundSuccess();
      onToast?.(tr(`Joined Chess room ${doc.roomCode}!`, `تم الانضمام لغرفة الشطرنج ${doc.roomCode}!`), 'info');
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : tr('Unable to join room.', 'تعذّر الانضمام للغرفة.'), 'error');
    } finally {
      setRoomBusy(false);
    }
  };

  const handleLeaveRoom = async () => {
    if (!activeRoom) return;
    setRoomBusy(true);
    try {
      if (activeRoom.hostUid === myUid) {
        await deleteTabletopRoom(activeRoom.roomCode);
      }
      setActiveRoom(null);
      onSoundClick();
    } finally {
      setRoomBusy(false);
    }
  };

  const handleRequestHint = () => {
    if (botThinking || state.status === 'CHECKMATE' || state.status === 'STALEMATE') return;
    const h = pickChessHintMove(state);
    if (!h) return;
    setHint(h);
    setSelected(h.move.from);
    onSoundClick();
  };

  const handleJoinTeam = (side: 'w' | 'b') => {
    const clean = joinName.trim();
    if (!clean) return;
    setWhiteTeam((prev) => prev.filter((n) => n.toLowerCase() !== clean.toLowerCase()));
    setBlackTeam((prev) => prev.filter((n) => n.toLowerCase() !== clean.toLowerCase()));
    if (side === 'w') setWhiteTeam((prev) => [...prev, clean]);
    else setBlackTeam((prev) => [...prev, clean]);
    setJoinName('');
    onSoundSuccess();
  };

  const handleImportRoom = () => {
    if (roomPlayers.length === 0) return;
    const w: string[] = [];
    const b: string[] = [];
    roomPlayers.forEach((p, idx) => {
      const side = p.teamSide || (idx % 2 === 0 ? 'w' : 'b');
      if (side === 'w') w.push(p.name);
      else b.push(p.name);
    });
    setWhiteTeam(w);
    setBlackTeam(b);
    setWhiteTurnIdx(0);
    setBlackTurnIdx(0);
    onSoundSuccess();
  };

  const handleShuffleTeams = () => {
    const all = [...whiteTeam, ...blackTeam];
    if (all.length < 2) return;
    for (let i = all.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [all[i], all[j]] = [all[j], all[i]];
    }
    const mid = Math.ceil(all.length / 2);
    setWhiteTeam(all.slice(0, mid));
    setBlackTeam(all.slice(mid));
    setWhiteTurnIdx(0);
    setBlackTurnIdx(0);
    onSoundClick();
  };

  const handleSquareClick = (row: number, col: number) => {
    if (botThinking || state.status === 'CHECKMATE' || state.status === 'STALEMATE') return;
    if (!isLiveRoom && isVsBot && state.turn !== 'w') return;
    if (isLiveRoom && mySide && state.turn !== mySide) {
      onToast?.(tr('Wait for your opponent’s move.', 'انتظر نقلة الخصم.'), 'info');
      return;
    }

    const clickedPiece = state.board[row][col];
    if (selected) {
      const match = legalMovesFromSelected.find((m) => m.to.row === row && m.to.col === col);
      if (match) {
        if (match.promotion) {
          setPendingPromo({ from: selected, to: { row, col } });
          onSoundClick();
        } else {
          commitMove(selected, { row, col });
        }
        return;
      }
    }

    if (clickedPiece && clickedPiece.color === state.turn) {
      setSelected({ row, col });
      onSoundClick();
    } else {
      setSelected(null);
    }
  };

  const handleUndo = () => {
    if (snapshots.length <= 1 || botThinking || isLiveRoom) return;
    const popCount = isVsBot && snapshots.length >= 3 && state.turn === 'w' ? 2 : 1;
    setSnapshots((prev) => prev.slice(0, Math.max(1, prev.length - popCount)));
    setSelected(null);
    setPendingPromo(null);
    setHint(null);
    setMatchResult(null);
    setMatchOutcome(null);
    onSoundClick();
  };

  const handleResetBoard = () => {
    const fresh = createInitialChessState();
    setSnapshots([fresh]);
    setSelected(null);
    setPendingPromo(null);
    setBotThinking(false);
    setHint(null);
    setMatchResult(null);
    setMatchOutcome(null);
    recordedGameRef.current = -1;
    setLastScoredHistoryLen(0);
    if (activeRoom) {
      lastRemoteMoveCountRef.current = 0;
      void pushTabletopRoomState({
        roomCode: activeRoom.roomCode,
        state: fresh,
        moveCount: 0,
        status: 'ACTIVE',
        winnerName: '',
      });
    }
    onSoundClick();
  };

  const rows = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
  const cols = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];

  const statusText = (() => {
    if (state.status === 'CHECKMATE') {
      return state.winner === 'w'
        ? tr(
            `Checkmate! ${isTeamMode ? 'White Falcons' : 'White'} win 🏆`,
            `كش ملك! فاز ${isTeamMode ? 'فريق الصقور (الأبيض)' : 'الأبيض'} 🏆`
          )
        : tr(
            `Checkmate! ${isTeamMode ? 'Black Comets' : 'Black'} win 🏆`,
            `كش ملك! فاز ${isTeamMode ? 'فريق النيازك (الأسود)' : 'الأسود'} 🏆`
          );
    }
    if (state.status === 'STALEMATE') return tr('Stalemate — Draw 🤝', 'تعادل (حصار بدون حركات) 🤝');
    if (botThinking) return tr('Bot is thinking...', 'الحاسوب يفكّر...');
    const turnLabel =
      state.turn === 'w'
        ? isTeamMode && !isLiveRoom
          ? tr(`White turn: ${activeWhitePlayer}`, `دور الأبيض: ${activeWhitePlayer}`)
          : tr('White to move', 'دور الأبيض')
        : isTeamMode && !isLiveRoom
        ? tr(`Black turn: ${activeBlackPlayer}`, `دور الأسود: ${activeBlackPlayer}`)
        : tr('Black to move', 'دور الأسود');
    return state.status === 'CHECK' ? `${turnLabel} · ${tr('CHECK!', 'كش!')}` : turnLabel;
  })();

  return (
    <div dir={isArabic ? 'rtl' : 'ltr'} className={`stack-md stage-enter ${isArabic ? 'arabic-text' : ''}`} data-testid="chess-game">
      {/* Live Multiplayer Room Bar */}
      <TabletopRoomBar
        gameKind="CHESS"
        isArabic={isArabic}
        isSignedIn={isSignedIn}
        playerName={defaultPlayerName || 'Player'}
        activeRoom={activeRoom}
        busy={roomBusy}
        onHostRoom={handleHostRoom}
        onJoinRoom={handleJoinRoom}
        onLeaveRoom={handleLeaveRoom}
        onToast={onToast}
        onSignIn={onSignIn}
      />

      {/* Mode & Controls */}
      <div className="card stack-sm" style={{ padding: 12 }}>
        <div className="row-between row-wrap" style={{ gap: 8 }}>
          <div className="row-wrap" style={{ gap: 6 }}>
            {(
              [
                { id: 'TEAM_2P', en: '👥 Teams Match', ar: '👥 مباراة فرق' },
                { id: 'LOCAL_2P', en: '2 Players', ar: 'لاعبان' },
                { id: 'BOT_EASY', en: 'Easy Bot', ar: 'سهل' },
                { id: 'BOT_MEDIUM', en: 'Medium Bot', ar: 'متوسط' },
                { id: 'BOT_HARD', en: '🧠 Hard Bot', ar: '🧠 صعب' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`chip ${mode === opt.id ? 'selected' : ''}`}
                aria-pressed={mode === opt.id}
                disabled={isLiveRoom && opt.id !== 'LOCAL_2P'}
                onClick={() => {
                  setMode(opt.id);
                  handleResetBoard();
                }}
              >
                {tr(opt.en, opt.ar)}
              </button>
            ))}
          </div>
          <div className="row-wrap" style={{ gap: 6 }}>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              data-testid="chess-hint-btn"
              disabled={botThinking || state.status === 'CHECKMATE' || state.status === 'STALEMATE'}
              onClick={handleRequestHint}
            >
              {tr('💡 Hint', '💡 تلميح')}
            </button>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              aria-expanded={showGuide}
              onClick={() => setShowGuide((g) => !g)}
            >
              {tr('📖 Guide', '📖 دليل')}
            </button>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setFlipped((f) => !f)}>
              {tr('↕ Flip', '↕ قلب')}
            </button>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              disabled={snapshots.length <= 1 || botThinking || isLiveRoom}
              onClick={handleUndo}
            >
              {tr('↩ Undo', '↩ تراجع')}
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={handleResetBoard}>
              {tr('New Game', 'جديد')}
            </button>
          </div>
        </div>

        <div className="row-between row-wrap" style={{ gap: 8 }}>
          <span
            className={`badge-pill ${
              state.status === 'CHECKMATE'
                ? 'card-soft-mint'
                : state.status === 'CHECK'
                ? 'card-soft-secondary'
                : 'card-soft-primary'
            }`}
            style={{ fontWeight: 800 }}
          >
            {statusText}
            {isLiveRoom && mySide ? (
              <>
                {' · '}
                {mySide === 'w' ? tr('You: White', 'أنت: الأبيض') : tr('You: Black', 'أنت: الأسود')}
              </>
            ) : null}
          </span>
          <span className="xs mono muted tabular-nums" style={{ fontWeight: 700 }}>
            {tr('Moves', 'نقلات')}: <bdi dir="ltr">{state.history.length}</bdi>
            {material !== 0 ? (
              <>
                {' · '}
                <bdi dir="ltr">{material > 0 ? `W+${material}` : `B+${Math.abs(material)}`}</bdi>
              </>
            ) : null}
          </span>
        </div>

        {hint ? (
          <div className="card card-soft-amber row-between row-wrap stage-enter" style={{ padding: '8px 12px', gap: 8 }} data-testid="chess-hint-banner">
            <span className="xs" style={{ fontWeight: 700 }}>
              💡 {isArabic ? hint.reasonAr : hint.reasonEn}
            </span>
            <button type="button" className="btn-ghost xs" onClick={() => setHint(null)}>
              ✕
            </button>
          </div>
        ) : null}
      </div>

      {/* End-of-Match Recap Banner */}
      {(state.status === 'CHECKMATE' || state.status === 'STALEMATE') && matchOutcome ? (
        <TabletopRecapBanner
          outcome={matchOutcome}
          titleEn={
            state.status === 'STALEMATE'
              ? 'Draw by Stalemate!'
              : state.winner === 'w'
              ? 'Checkmate — White Wins!'
              : 'Checkmate — Black Wins!'
          }
          titleAr={
            state.status === 'STALEMATE'
              ? 'تعادل بحصار الملك!'
              : state.winner === 'w'
              ? 'كش ملك — فاز الأبيض!'
              : 'كش ملك — فاز الأسود!'
          }
          xpEarned={matchResult?.xpEarned ?? 25}
          stats={matchResult?.stats ?? stats ?? { gameId: 'CHESS', gamesPlayed: 1, wins: 0, losses: 0, draws: 0, currentStreak: 0, bestStreak: 0, totalXp: 0 }}
          isNewBestStreak={matchResult?.isNewBestStreak}
          isArabic={isArabic}
          onRematch={handleResetBoard}
        />
      ) : null}

      {/* Collapsible Chess Rules Guide */}
      {showGuide ? (
        <div className="card card-soft-primary stack-xs stage-enter" style={{ padding: 12 }}>
          <strong className="small">{tr('📖 Quick Chess & Team Guide', '📖 دليل الشطرنج والفرق السريع')}</strong>
          <ul className="game-guide-list small">
            <li>
              {tr(
                'Teams Match: Players join White (Falcons) or Black (Comets). After each move, the turn passes to the next teammate.',
                'مباراة الفرق: ينضم اللاعبون إلى الفريق الأبيض (الصقور) أو الأسود (النيازك)، وينتقل الدور تلقائياً للاعب التالي في الفريق.'
              )}
            </li>
            <li>
              {tr(
                'Use 💡 Hint for a tactical suggestion powered by the 2-ply Hard engine, or Host a Live Room PIN to play across devices.',
                'استخدم زر 💡 تلميح لاقتراح نقلة ذكية، أو أنشئ غرفة مباشرة برمز للعب عبر الأجهزة.'
              )}
            </li>
            <li>
              {tr(
                'Special moves supported: Castling, En Passant, and Pawn Promotion on the last rank.',
                'الحركات الخاصة المدعومة: التبييت، الأخذ بالتجاوز، وترقية البيدق عند وصوله للصف الأخير.'
              )}
            </li>
          </ul>
        </div>
      ) : null}

      {/* Team Join Panel */}
      {isTeamMode && !isLiveRoom ? (
        <div className="card stack-sm" style={{ padding: 12 }} data-testid="chess-teams-panel">
          <div className="row-between row-wrap" style={{ gap: 8 }}>
            <strong className="small">{tr('🤝 Join Chess Teams', '🤝 الانضمام إلى فرق الشطرنج')}</strong>
            <div className="row-wrap" style={{ gap: 6 }}>
              {roomPlayers.length > 0 ? (
                <button type="button" className="btn btn-mint btn-sm" onClick={handleImportRoom}>
                  {tr(`Import Room (${roomPlayers.length})`, `استيراد الغرفة (${roomPlayers.length})`)}
                </button>
              ) : null}
              {whiteTeam.length + blackTeam.length >= 2 ? (
                <button type="button" className="btn btn-outline btn-sm" onClick={handleShuffleTeams}>
                  {tr('🔀 Shuffle Teams', '🔀 خلط الفرق')}
                </button>
              ) : null}
            </div>
          </div>

          <div className="row-wrap" style={{ gap: 8 }}>
            <input
              type="text"
              dir="auto"
              className="field flex-1"
              style={{ minWidth: 160 }}
              value={joinName}
              onChange={(e) => setJoinName(e.target.value)}
              placeholder={tr('Enter player name to join...', 'أدخل اسم اللاعب للانضمام...')}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && joinName.trim()) {
                  e.preventDefault();
                  handleJoinTeam(whiteTeam.length <= blackTeam.length ? 'w' : 'b');
                }
              }}
            />
            <button
              type="button"
              className="btn btn-outline btn-sm"
              disabled={!joinName.trim()}
              onClick={() => handleJoinTeam('w')}
            >
              {tr('♔ Join White', '♔ انضمام للأبيض')}
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={!joinName.trim()}
              onClick={() => handleJoinTeam('b')}
            >
              {tr('♚ Join Black', '♚ انضمام للأسود')}
            </button>
          </div>

          <div className="grid-2" style={{ gap: 10 }}>
            <div className={`card stack-xs ${state.turn === 'w' ? 'card-soft-primary' : ''}`} style={{ padding: 10 }}>
              <div className="row-between">
                <strong className="small">🦅 {tr('White Falcons', 'الصقور (أبيض)')}</strong>
                <span dir="ltr" className="badge-pill mono tabular-nums">{teamWins.w}</span>
              </div>
              <div className="row-wrap" style={{ gap: 4 }}>
                {whiteTeam.length === 0 ? (
                  <span className="xs muted">{tr('Open seat — join above', 'مقعد متاح — انضم أعلاه')}</span>
                ) : (
                  whiteTeam.map((name, i) => {
                    const isActive = state.turn === 'w' && i === whiteTurnIdx % whiteTeam.length;
                    return (
                      <span key={`${name}-${i}`} className={`badge-pill xs ${isActive ? 'card-soft-mint' : ''}`} style={{ gap: 4 }}>
                        {isActive ? '▶ ' : ''}
                        <bdi>{name}</bdi>
                        <button
                          type="button"
                          className="btn-ghost xs"
                          style={{ padding: 0, minHeight: 18, minWidth: 16 }}
                          aria-label={tr(`Remove ${name}`, `حذف ${name}`)}
                          onClick={() => setWhiteTeam((prev) => prev.filter((_, idx) => idx !== i))}
                        >
                          ✕
                        </button>
                      </span>
                    );
                  })
                )}
              </div>
            </div>

            <div className={`card stack-xs ${state.turn === 'b' ? 'card-soft-primary' : ''}`} style={{ padding: 10 }}>
              <div className="row-between">
                <strong className="small">☄️ {tr('Black Comets', 'النيازك (أسود)')}</strong>
                <span dir="ltr" className="badge-pill mono tabular-nums">{teamWins.b}</span>
              </div>
              <div className="row-wrap" style={{ gap: 4 }}>
                {blackTeam.length === 0 ? (
                  <span className="xs muted">{tr('Open seat — join above', 'مقعد متاح — انضم أعلاه')}</span>
                ) : (
                  blackTeam.map((name, i) => {
                    const isActive = state.turn === 'b' && i === blackTurnIdx % blackTeam.length;
                    return (
                      <span key={`${name}-${i}`} className={`badge-pill xs ${isActive ? 'card-soft-mint' : ''}`} style={{ gap: 4 }}>
                        {isActive ? '▶ ' : ''}
                        <bdi>{name}</bdi>
                        <button
                          type="button"
                          className="btn-ghost xs"
                          style={{ padding: 0, minHeight: 18, minWidth: 16 }}
                          aria-label={tr(`Remove ${name}`, `حذف ${name}`)}
                          onClick={() => setBlackTeam((prev) => prev.filter((_, idx) => idx !== i))}
                        >
                          ✕
                        </button>
                      </span>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* Captured by Black */}
      <div className="chess-capture-strip" dir="ltr">
        <span className="xs muted">{tr('Black captured:', 'أسر الأسود:')}</span>
        <span className="chess-captured-pieces">
          {state.capturedByBlack.map((p, i) => (
            <span key={i}>{PIECE_UNICODE[p.color][p.type]}</span>
          ))}
        </span>
      </div>

      {/* 8x8 Board (always LTR grid) */}
      <div className="chess-board-wrap" dir="ltr">
        <div className="chess-board" role="grid" aria-label={tr('Chess board', 'رقعة الشطرنج')}>
          {rows.map((r) =>
            cols.map((c) => {
              const piece = state.board[r][c];
              const isDark = (r + c) % 2 === 1;
              const isSelected = selected?.row === r && selected?.col === c;
              const targetMove = legalMovesFromSelected.find((m) => m.to.row === r && m.to.col === c);
              const isLast =
                (lastMove?.from.row === r && lastMove?.from.col === c) ||
                (lastMove?.to.row === r && lastMove?.to.col === c);
              const isHintSq =
                (hint?.move.from.row === r && hint?.move.from.col === c) ||
                (hint?.move.to.row === r && hint?.move.to.col === c);
              const isChecked = checkKingSq?.row === r && checkKingSq?.col === c;

              return (
                <button
                  key={`${r}-${c}`}
                  type="button"
                  role="gridcell"
                  className={`chess-sq ${isDark ? 'is-dark' : 'is-light'} ${isSelected ? 'is-selected' : ''} ${
                    isLast ? 'is-last' : ''
                  } ${isHintSq ? 'is-hint' : ''} ${isChecked ? 'is-check' : ''}`}
                  aria-label={`${FILES[c]}${8 - r}${piece ? ` ${piece.color === 'w' ? 'White' : 'Black'} ${PIECE_NAME_EN[piece.type]}` : ''}`}
                  onClick={() => handleSquareClick(r, c)}
                >
                  {piece ? (
                    <span className={`chess-piece ${piece.color === 'w' ? 'is-white' : 'is-black'}`}>
                      {PIECE_UNICODE[piece.color][piece.type]}
                    </span>
                  ) : null}
                  {targetMove ? (
                    <span className={targetMove.captured || targetMove.isEnPassant ? 'chess-capture-ring' : 'chess-move-dot'} />
                  ) : null}
                  {c === cols[0] ? <span className="chess-coord-rank">{8 - r}</span> : null}
                  {r === rows[7] ? <span className="chess-coord-file">{FILES[c]}</span> : null}
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Captured by White */}
      <div className="chess-capture-strip" dir="ltr">
        <span className="xs muted">{tr('White captured:', 'أسر الأبيض:')}</span>
        <span className="chess-captured-pieces">
          {state.capturedByWhite.map((p, i) => (
            <span key={i}>{PIECE_UNICODE[p.color][p.type]}</span>
          ))}
        </span>
      </div>

      {/* Promotion Modal */}
      {pendingPromo ? (
        <div className="modal-root" role="dialog" aria-modal="true" aria-label={tr('Promote pawn', 'ترقية البيدق')}>
          <div className="modal-card stack-sm stage-enter" style={{ maxWidth: 340, textAlign: 'center' }}>
            <h3 className="card-title" style={{ margin: 0 }}>
              {tr('Choose promotion piece', 'اختر قطعة الترقية')}
            </h3>
            <div className="row" style={{ justifyContent: 'center', gap: 10 }}>
              {PROMO_PIECES.map((pt) => (
                <button
                  key={pt}
                  type="button"
                  className="btn btn-outline"
                  style={{ minWidth: 64, minHeight: 64, flexDirection: 'column', gap: 2 }}
                  onClick={() => commitMove(pendingPromo.from, pendingPromo.to, pt)}
                >
                  <span style={{ fontSize: '1.8rem' }}>{PIECE_UNICODE[state.turn][pt]}</span>
                  <span className="xs">{isArabic ? PIECE_NAME_AR[pt] : PIECE_NAME_EN[pt]}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : null}

      {/* Move History */}
      {state.history.length > 0 ? (
        <div className="card stack-xs" style={{ padding: 12 }}>
          <span className="xs muted" style={{ fontWeight: 800 }}>
            {tr('Move History', 'سجل النقلات')}
          </span>
          <div className="row-wrap" dir="ltr" style={{ gap: 6, maxHeight: 96, overflowY: 'auto' }}>
            {state.history.map((m, i) => (
              <span key={i} className="badge-pill mono xs">
                {i % 2 === 0 ? `${Math.floor(i / 2) + 1}. ` : ''}
                {m.notation}
              </span>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
};
