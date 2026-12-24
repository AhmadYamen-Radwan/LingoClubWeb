import React, { useEffect, useMemo, useState } from 'react';
import {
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
} from '../../../utils/chessEngine';

interface ChessGameProps {
  isArabic: boolean;
  onSoundClick: () => void;
  onSoundSuccess: () => void;
  onSoundError: () => void;
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const PROMO_PIECES: ChessPieceType[] = ['q', 'r', 'b', 'n'];

export const ChessGame: React.FC<ChessGameProps> = ({
  isArabic,
  onSoundClick,
  onSoundSuccess,
  onSoundError,
}) => {
  const tr = (en: string, ar: string) => (isArabic ? ar : en);

  const [mode, setMode] = useState<'BOT_EASY' | 'BOT_MEDIUM' | 'LOCAL_2P'>('BOT_MEDIUM');
  const [flipped, setFlipped] = useState(false);
  const [snapshots, setSnapshots] = useState<ChessState[]>([createInitialChessState()]);
  const [selected, setSelected] = useState<ChessSquare | null>(null);
  const [pendingPromo, setPendingPromo] = useState<{ from: ChessSquare; to: ChessSquare } | null>(null);
  const [botThinking, setBotThinking] = useState(false);

  const state = snapshots[snapshots.length - 1];
  const isVsBot = mode !== 'LOCAL_2P';
  const legalMovesFromSelected: ChessMove[] = useMemo(
    () => (selected && !botThinking && state.status !== 'CHECKMATE' && state.status !== 'STALEMATE'
      ? getLegalMovesFrom(state, selected)
      : []),
    [botThinking, selected, state]
  );

  const checkKingSq = useMemo(
    () => (state.status === 'CHECK' || state.status === 'CHECKMATE' ? findKingSquare(state.board, state.turn) : null),
    [state.board, state.status, state.turn]
  );

  const lastMove = state.history[state.history.length - 1] || null;
  const material = computeMaterialAdvantage(state);

  const commitMove = (from: ChessSquare, to: ChessSquare, promo?: ChessPieceType) => {
    const next = applyChessMove(state, from, to, promo);
    if (!next) {
      onSoundError();
      return;
    }
    setSnapshots((prev) => [...prev, next]);
    setSelected(null);
    setPendingPromo(null);
    if (next.status === 'CHECKMATE') onSoundSuccess();
    else if (next.status === 'CHECK') onSoundError();
    else onSoundClick();
  };

  // Bot plays Black automatically
  useEffect(() => {
    if (!isVsBot || state.turn !== 'b') return;
    if (state.status === 'CHECKMATE' || state.status === 'STALEMATE') return;
    setBotThinking(true);
    const timer = window.setTimeout(() => {
      const botMove = pickChessBotMove(state, mode === 'BOT_EASY' ? 'EASY' : 'MEDIUM');
      if (botMove) {
        const next = applyChessMove(state, botMove.from, botMove.to, botMove.promotion);
        if (next) {
          setSnapshots((prev) => [...prev, next]);
          if (next.status === 'CHECKMATE') onSoundSuccess();
          else onSoundClick();
        }
      }
      setBotThinking(false);
    }, 360);
    return () => {
      window.clearTimeout(timer);
      setBotThinking(false);
    };
  }, [isVsBot, mode, onSoundClick, onSoundSuccess, state]);

  const handleSquareClick = (row: number, col: number) => {
    if (botThinking || state.status === 'CHECKMATE' || state.status === 'STALEMATE') return;
    if (isVsBot && state.turn !== 'w') return;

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
    if (snapshots.length <= 1 || botThinking) return;
    const popCount = isVsBot && snapshots.length >= 3 && state.turn === 'w' ? 2 : 1;
    setSnapshots((prev) => prev.slice(0, Math.max(1, prev.length - popCount)));
    setSelected(null);
    setPendingPromo(null);
    onSoundClick();
  };

  const handleReset = () => {
    setSnapshots([createInitialChessState()]);
    setSelected(null);
    setPendingPromo(null);
    setBotThinking(false);
    onSoundClick();
  };

  const rows = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
  const cols = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];

  const statusText = (() => {
    if (state.status === 'CHECKMATE') {
      return state.winner === 'w'
        ? tr('Checkmate! White wins 🏆', 'كش ملك! فاز الأبيض 🏆')
        : tr('Checkmate! Black wins 🏆', 'كش ملك! فاز الأسود 🏆');
    }
    if (state.status === 'STALEMATE') return tr('Stalemate — Draw 🤝', 'تعادل (حصار بدون حركات) 🤝');
    if (botThinking) return tr('Bot is thinking...', 'الحاسوب يفكّر...');
    const turnLabel = state.turn === 'w' ? tr('White to move', 'دور الأبيض') : tr('Black to move', 'دور الأسود');
    return state.status === 'CHECK' ? `${turnLabel} · ${tr('CHECK!', 'كش!')}` : turnLabel;
  })();

  return (
    <div dir={isArabic ? 'rtl' : 'ltr'} className={`stack-md stage-enter ${isArabic ? 'arabic-text' : ''}`} data-testid="chess-game">
      {/* Mode & Controls */}
      <div className="card stack-sm" style={{ padding: 12 }}>
        <div className="row-between row-wrap" style={{ gap: 8 }}>
          <div className="row-wrap" style={{ gap: 6 }}>
            {(
              [
                { id: 'BOT_EASY', en: 'Easy Bot', ar: 'حاسوب سهل' },
                { id: 'BOT_MEDIUM', en: 'Medium Bot', ar: 'حاسوب متوسط' },
                { id: 'LOCAL_2P', en: '2 Players', ar: 'لاعبان' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`chip ${mode === opt.id ? 'selected' : ''}`}
                aria-pressed={mode === opt.id}
                onClick={() => {
                  setMode(opt.id);
                  handleReset();
                }}
              >
                {tr(opt.en, opt.ar)}
              </button>
            ))}
          </div>
          <div className="row-wrap" style={{ gap: 6 }}>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setFlipped((f) => !f)}>
              {tr('↕ Flip', '↕ قلب اللوح')}
            </button>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              disabled={snapshots.length <= 1 || botThinking}
              onClick={handleUndo}
            >
              {tr('↩ Undo', '↩ تراجع')}
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={handleReset}>
              {tr('New Game', 'لعبة جديدة')}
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
          </span>
          <span dir="ltr" className="xs mono muted tabular-nums" style={{ fontWeight: 700 }}>
            {tr('Moves', 'نقلات')}: {state.history.length}
            {material !== 0 ? ` · ${material > 0 ? `W+${material}` : `B+${Math.abs(material)}`}` : ''}
          </span>
        </div>
      </div>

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
              const isChecked = checkKingSq?.row === r && checkKingSq?.col === c;

              return (
                <button
                  key={`${r}-${c}`}
                  type="button"
                  role="gridcell"
                  className={`chess-sq ${isDark ? 'is-dark' : 'is-light'} ${isSelected ? 'is-selected' : ''} ${
                    isLast ? 'is-last' : ''
                  } ${isChecked ? 'is-check' : ''}`}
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
