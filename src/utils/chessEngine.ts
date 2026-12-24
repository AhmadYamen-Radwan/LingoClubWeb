export type ChessColor = 'w' | 'b';
export type ChessPieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';

export interface ChessPiece {
  color: ChessColor;
  type: ChessPieceType;
}

export interface ChessSquare {
  row: number; // 0 = rank 8 (top), 7 = rank 1 (bottom)
  col: number; // 0 = file a, 7 = file h
}

export interface ChessMove {
  from: ChessSquare;
  to: ChessSquare;
  piece: ChessPiece;
  captured?: ChessPiece;
  promotion?: ChessPieceType;
  isCastle?: 'K' | 'Q';
  isEnPassant?: boolean;
  notation: string;
}

export interface CastlingRights {
  wK: boolean;
  wQ: boolean;
  bK: boolean;
  bQ: boolean;
}

export type ChessStatus = 'PLAYING' | 'CHECK' | 'CHECKMATE' | 'STALEMATE';

export interface ChessState {
  board: Array<Array<ChessPiece | null>>;
  turn: ChessColor;
  castling: CastlingRights;
  enPassantTarget: ChessSquare | null;
  history: ChessMove[];
  capturedByWhite: ChessPiece[];
  capturedByBlack: ChessPiece[];
  status: ChessStatus;
  winner: ChessColor | null;
  halfMoveClock: number;
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

export const PIECE_VALUE: Record<ChessPieceType, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20000,
};

export const PIECE_UNICODE: Record<ChessColor, Record<ChessPieceType, string>> = {
  w: { k: '♔', q: '♕', r: '♖', b: '♗', n: '♘', p: '♙' },
  b: { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' },
};

export const PIECE_NAME_EN: Record<ChessPieceType, string> = {
  p: 'Pawn',
  n: 'Knight',
  b: 'Bishop',
  r: 'Rook',
  q: 'Queen',
  k: 'King',
};

export const PIECE_NAME_AR: Record<ChessPieceType, string> = {
  p: 'بيدق',
  n: 'حصان',
  b: 'فيل',
  r: 'قلعة',
  q: 'وزير',
  k: 'ملك',
};

export function createInitialChessState(): ChessState {
  const emptyRow = (): Array<ChessPiece | null> => Array(8).fill(null);
  const backRank: ChessPieceType[] = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];
  const board: Array<Array<ChessPiece | null>> = [
    backRank.map((type) => ({ color: 'b', type })),
    Array.from({ length: 8 }, () => ({ color: 'b', type: 'p' })),
    emptyRow(),
    emptyRow(),
    emptyRow(),
    emptyRow(),
    Array.from({ length: 8 }, () => ({ color: 'w', type: 'p' })),
    backRank.map((type) => ({ color: 'w', type })),
  ];
  return {
    board,
    turn: 'w',
    castling: { wK: true, wQ: true, bK: true, bQ: true },
    enPassantTarget: null,
    history: [],
    capturedByWhite: [],
    capturedByBlack: [],
    status: 'PLAYING',
    winner: null,
    halfMoveClock: 0,
  };
}

function inBounds(r: number, c: number): boolean {
  return r >= 0 && r < 8 && c >= 0 && c < 8;
}

export function oppositeColor(color: ChessColor): ChessColor {
  return color === 'w' ? 'b' : 'w';
}

function cloneBoard(board: Array<Array<ChessPiece | null>>): Array<Array<ChessPiece | null>> {
  return board.map((row) => row.map((cell) => (cell ? { ...cell } : null)));
}

export function squareToAlgebraic(sq: ChessSquare): string {
  return `${FILES[sq.col]}${8 - sq.row}`;
}

export function findKingSquare(
  board: Array<Array<ChessPiece | null>>,
  color: ChessColor
): ChessSquare | null {
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (p && p.color === color && p.type === 'k') {
        return { row: r, col: c };
      }
    }
  }
  return null;
}

export function isSquareAttacked(
  board: Array<Array<ChessPiece | null>>,
  target: ChessSquare,
  byColor: ChessColor
): boolean {
  const { row: tr, col: tc } = target;

  // Pawn attacks
  const pawnRow = byColor === 'w' ? tr + 1 : tr - 1;
  if (inBounds(pawnRow, tc - 1)) {
    const p = board[pawnRow][tc - 1];
    if (p && p.color === byColor && p.type === 'p') return true;
  }
  if (inBounds(pawnRow, tc + 1)) {
    const p = board[pawnRow][tc + 1];
    if (p && p.color === byColor && p.type === 'p') return true;
  }

  // Knight attacks
  const knightDeltas = [
    [-2, -1], [-2, 1], [-1, -2], [-1, 2],
    [1, -2], [1, 2], [2, -1], [2, 1],
  ];
  for (const [dr, dc] of knightDeltas) {
    const r = tr + dr;
    const c = tc + dc;
    if (inBounds(r, c)) {
      const p = board[r][c];
      if (p && p.color === byColor && p.type === 'n') return true;
    }
  }

  // King attacks
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const r = tr + dr;
      const c = tc + dc;
      if (inBounds(r, c)) {
        const p = board[r][c];
        if (p && p.color === byColor && p.type === 'k') return true;
      }
    }
  }

  // Rook / Queen rays
  const straight = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  for (const [dr, dc] of straight) {
    let r = tr + dr;
    let c = tc + dc;
    while (inBounds(r, c)) {
      const p = board[r][c];
      if (p) {
        if (p.color === byColor && (p.type === 'r' || p.type === 'q')) return true;
        break;
      }
      r += dr;
      c += dc;
    }
  }

  // Bishop / Queen rays
  const diag = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  for (const [dr, dc] of diag) {
    let r = tr + dr;
    let c = tc + dc;
    while (inBounds(r, c)) {
      const p = board[r][c];
      if (p) {
        if (p.color === byColor && (p.type === 'b' || p.type === 'q')) return true;
        break;
      }
      r += dr;
      c += dc;
    }
  }

  return false;
}

export function isKingInCheck(
  board: Array<Array<ChessPiece | null>>,
  color: ChessColor
): boolean {
  const kingSq = findKingSquare(board, color);
  if (!kingSq) return false;
  return isSquareAttacked(board, kingSq, oppositeColor(color));
}

function formatMoveNotation(move: Omit<ChessMove, 'notation'>, checkSuffix: string): string {
  if (move.isCastle === 'K') return `O-O${checkSuffix}`;
  if (move.isCastle === 'Q') return `O-O-O${checkSuffix}`;
  const pieceLetter = move.piece.type === 'p' ? '' : move.piece.type.toUpperCase();
  const capMark = move.captured || move.isEnPassant ? 'x' : '';
  const pawnFile = move.piece.type === 'p' && capMark ? FILES[move.from.col] : '';
  const promo = move.promotion ? `=${move.promotion.toUpperCase()}` : '';
  return `${pieceLetter}${pawnFile}${capMark}${squareToAlgebraic(move.to)}${promo}${checkSuffix}`;
}

function generatePseudoMoves(state: ChessState, color: ChessColor): Array<Omit<ChessMove, 'notation'>> {
  const moves: Array<Omit<ChessMove, 'notation'>> = [];
  const { board, castling, enPassantTarget } = state;

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const piece = board[r][c];
      if (!piece || piece.color !== color) continue;
      const from: ChessSquare = { row: r, col: c };

      if (piece.type === 'p') {
        const dir = color === 'w' ? -1 : 1;
        const startRow = color === 'w' ? 6 : 1;
        const promoRow = color === 'w' ? 0 : 7;

        const r1 = r + dir;
        if (inBounds(r1, c) && !board[r1][c]) {
          if (r1 === promoRow) {
            moves.push({ from, to: { row: r1, col: c }, piece, promotion: 'q' });
          } else {
            moves.push({ from, to: { row: r1, col: c }, piece });
            const r2 = r + dir * 2;
            if (r === startRow && inBounds(r2, c) && !board[r2][c]) {
              moves.push({ from, to: { row: r2, col: c }, piece });
            }
          }
        }

        for (const dc of [-1, 1]) {
          const nc = c + dc;
          if (!inBounds(r1, nc)) continue;
          const target = board[r1][nc];
          if (target && target.color !== color) {
            if (r1 === promoRow) {
              moves.push({ from, to: { row: r1, col: nc }, piece, captured: target, promotion: 'q' });
            } else {
              moves.push({ from, to: { row: r1, col: nc }, piece, captured: target });
            }
          } else if (enPassantTarget && enPassantTarget.row === r1 && enPassantTarget.col === nc) {
            const epPawn = board[r][nc];
            if (epPawn && epPawn.color !== color && epPawn.type === 'p') {
              moves.push({
                from,
                to: { row: r1, col: nc },
                piece,
                captured: epPawn,
                isEnPassant: true,
              });
            }
          }
        }
      } else if (piece.type === 'n') {
        const deltas = [
          [-2, -1], [-2, 1], [-1, -2], [-1, 2],
          [1, -2], [1, 2], [2, -1], [2, 1],
        ];
        for (const [dr, dc] of deltas) {
          const nr = r + dr;
          const nc = c + dc;
          if (!inBounds(nr, nc)) continue;
          const target = board[nr][nc];
          if (!target || target.color !== color) {
            moves.push({ from, to: { row: nr, col: nc }, piece, captured: target || undefined });
          }
        }
      } else if (piece.type === 'b' || piece.type === 'r' || piece.type === 'q') {
        const dirs: number[][] = [];
        if (piece.type === 'b' || piece.type === 'q') {
          dirs.push([-1, -1], [-1, 1], [1, -1], [1, 1]);
        }
        if (piece.type === 'r' || piece.type === 'q') {
          dirs.push([-1, 0], [1, 0], [0, -1], [0, 1]);
        }
        for (const [dr, dc] of dirs) {
          let nr = r + dr;
          let nc = c + dc;
          while (inBounds(nr, nc)) {
            const target = board[nr][nc];
            if (!target) {
              moves.push({ from, to: { row: nr, col: nc }, piece });
            } else {
              if (target.color !== color) {
                moves.push({ from, to: { row: nr, col: nc }, piece, captured: target });
              }
              break;
            }
            nr += dr;
            nc += dc;
          }
        }
      } else if (piece.type === 'k') {
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            if (dr === 0 && dc === 0) continue;
            const nr = r + dr;
            const nc = c + dc;
            if (!inBounds(nr, nc)) continue;
            const target = board[nr][nc];
            if (!target || target.color !== color) {
              moves.push({ from, to: { row: nr, col: nc }, piece, captured: target || undefined });
            }
          }
        }

        // Castling
        const homeRow = color === 'w' ? 7 : 0;
        if (r === homeRow && c === 4 && !isSquareAttacked(board, from, oppositeColor(color))) {
          const canK = color === 'w' ? castling.wK : castling.bK;
          const canQ = color === 'w' ? castling.wQ : castling.bQ;
          if (
            canK &&
            !board[homeRow][5] &&
            !board[homeRow][6] &&
            board[homeRow][7]?.type === 'r' &&
            board[homeRow][7]?.color === color &&
            !isSquareAttacked(board, { row: homeRow, col: 5 }, oppositeColor(color)) &&
            !isSquareAttacked(board, { row: homeRow, col: 6 }, oppositeColor(color))
          ) {
            moves.push({ from, to: { row: homeRow, col: 6 }, piece, isCastle: 'K' });
          }
          if (
            canQ &&
            !board[homeRow][3] &&
            !board[homeRow][2] &&
            !board[homeRow][1] &&
            board[homeRow][0]?.type === 'r' &&
            board[homeRow][0]?.color === color &&
            !isSquareAttacked(board, { row: homeRow, col: 3 }, oppositeColor(color)) &&
            !isSquareAttacked(board, { row: homeRow, col: 2 }, oppositeColor(color))
          ) {
            moves.push({ from, to: { row: homeRow, col: 2 }, piece, isCastle: 'Q' });
          }
        }
      }
    }
  }

  return moves;
}

function applyRawMove(
  board: Array<Array<ChessPiece | null>>,
  move: Omit<ChessMove, 'notation'>
): Array<Array<ChessPiece | null>> {
  const next = cloneBoard(board);
  const moving = next[move.from.row][move.from.col];
  next[move.from.row][move.from.col] = null;
  if (move.isEnPassant) {
    next[move.from.row][move.to.col] = null;
  }
  if (move.isCastle === 'K') {
    const row = move.from.row;
    next[row][5] = next[row][7];
    next[row][7] = null;
  } else if (move.isCastle === 'Q') {
    const row = move.from.row;
    next[row][3] = next[row][0];
    next[row][0] = null;
  }
  next[move.to.row][move.to.col] = moving
    ? { color: moving.color, type: move.promotion || moving.type }
    : null;
  return next;
}

export function getLegalMoves(state: ChessState, color: ChessColor = state.turn): ChessMove[] {
  const pseudo = generatePseudoMoves(state, color);
  const legal: ChessMove[] = [];
  for (const m of pseudo) {
    const nextBoard = applyRawMove(state.board, m);
    if (!isKingInCheck(nextBoard, color)) {
      legal.push({ ...m, notation: formatMoveNotation(m, '') });
    }
  }
  return legal;
}

export function getLegalMovesFrom(state: ChessState, from: ChessSquare): ChessMove[] {
  const piece = state.board[from.row]?.[from.col];
  if (!piece || piece.color !== state.turn) return [];
  return getLegalMoves(state, state.turn).filter(
    (m) => m.from.row === from.row && m.from.col === from.col
  );
}

export function applyChessMove(
  state: ChessState,
  from: ChessSquare,
  to: ChessSquare,
  promotion?: ChessPieceType
): ChessState | null {
  const legal = getLegalMovesFrom(state, from).find(
    (m) => m.to.row === to.row && m.to.col === to.col
  );
  if (!legal) return null;

  const chosenPromo = legal.promotion ? promotion || legal.promotion : undefined;
  const rawMove: Omit<ChessMove, 'notation'> = {
    ...legal,
    promotion: chosenPromo,
  };
  const nextBoard = applyRawMove(state.board, rawMove);

  const nextCastling: CastlingRights = { ...state.castling };
  if (rawMove.piece.type === 'k') {
    if (rawMove.piece.color === 'w') {
      nextCastling.wK = false;
      nextCastling.wQ = false;
    } else {
      nextCastling.bK = false;
      nextCastling.bQ = false;
    }
  }
  if (rawMove.from.row === 7 && rawMove.from.col === 0) nextCastling.wQ = false;
  if (rawMove.from.row === 7 && rawMove.from.col === 7) nextCastling.wK = false;
  if (rawMove.from.row === 0 && rawMove.from.col === 0) nextCastling.bQ = false;
  if (rawMove.from.row === 0 && rawMove.from.col === 7) nextCastling.bK = false;
  if (rawMove.to.row === 7 && rawMove.to.col === 0) nextCastling.wQ = false;
  if (rawMove.to.row === 7 && rawMove.to.col === 7) nextCastling.wK = false;
  if (rawMove.to.row === 0 && rawMove.to.col === 0) nextCastling.bQ = false;
  if (rawMove.to.row === 0 && rawMove.to.col === 7) nextCastling.bK = false;

  const nextEnPassant: ChessSquare | null =
    rawMove.piece.type === 'p' && Math.abs(rawMove.to.row - rawMove.from.row) === 2
      ? { row: (rawMove.from.row + rawMove.to.row) / 2, col: rawMove.from.col }
      : null;

  const nextTurn = oppositeColor(state.turn);
  const capturedByWhite = [...state.capturedByWhite];
  const capturedByBlack = [...state.capturedByBlack];
  if (rawMove.captured) {
    if (state.turn === 'w') capturedByWhite.push(rawMove.captured);
    else capturedByBlack.push(rawMove.captured);
  }

  const nextStateBase: ChessState = {
    board: nextBoard,
    turn: nextTurn,
    castling: nextCastling,
    enPassantTarget: nextEnPassant,
    history: state.history,
    capturedByWhite,
    capturedByBlack,
    status: 'PLAYING',
    winner: null,
    halfMoveClock: rawMove.piece.type === 'p' || rawMove.captured ? 0 : state.halfMoveClock + 1,
  };

  const oppInCheck = isKingInCheck(nextBoard, nextTurn);
  const oppMoves = getLegalMoves(nextStateBase, nextTurn);
  let status: ChessStatus = 'PLAYING';
  let winner: ChessColor | null = null;
  let suffix = '';

  if (oppMoves.length === 0) {
    if (oppInCheck) {
      status = 'CHECKMATE';
      winner = state.turn;
      suffix = '#';
    } else {
      status = 'STALEMATE';
    }
  } else if (oppInCheck) {
    status = 'CHECK';
    suffix = '+';
  }

  const finalMove: ChessMove = {
    ...rawMove,
    notation: formatMoveNotation(rawMove, suffix),
  };

  return {
    ...nextStateBase,
    history: [...state.history, finalMove],
    status,
    winner,
  };
}

export function computeMaterialAdvantage(state: ChessState): number {
  let score = 0;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = state.board[r][c];
      if (!p || p.type === 'k') continue;
      score += p.color === 'w' ? PIECE_VALUE[p.type] : -PIECE_VALUE[p.type];
    }
  }
  return Math.round(score / 100);
}

function evaluateBoardForColor(state: ChessState, color: ChessColor): number {
  if (state.status === 'CHECKMATE') {
    return state.winner === color ? 100000 : -100000;
  }
  if (state.status === 'STALEMATE') return 0;

  let total = 0;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = state.board[r][c];
      if (!p) continue;
      const base = PIECE_VALUE[p.type];
      const centerDist = Math.abs(3.5 - r) + Math.abs(3.5 - c);
      let posBonus = 0;
      if (p.type === 'p') {
        const advance = p.color === 'w' ? 6 - r : r - 1;
        posBonus = Math.round((7 - centerDist) * 4 + advance * 8);
      } else if (p.type === 'n' || p.type === 'b') {
        posBonus = Math.round((7 - centerDist) * 6);
      } else if (p.type === 'q') {
        posBonus = Math.round((7 - centerDist) * 2);
      } else if (p.type === 'k') {
        const homeRow = p.color === 'w' ? 7 : 0;
        if (r === homeRow && (c === 6 || c === 2)) posBonus = 32; // encourage castled king safety
      }
      const val = base + posBonus;
      total += p.color === color ? val : -val;
    }
  }
  if (state.status === 'CHECK') {
    total += state.turn === color ? -45 : 45;
  }
  return total;
}

function orderMovesForSearch(moves: ChessMove[]): ChessMove[] {
  return [...moves].sort((a, b) => {
    const scoreA =
      (a.captured ? PIECE_VALUE[a.captured.type] * 10 - PIECE_VALUE[a.piece.type] : 0) +
      (a.promotion ? 9000 : 0) +
      (a.isCastle ? 400 : 0);
    const scoreB =
      (b.captured ? PIECE_VALUE[b.captured.type] * 10 - PIECE_VALUE[b.piece.type] : 0) +
      (b.promotion ? 9000 : 0) +
      (b.isCastle ? 400 : 0);
    return scoreB - scoreA;
  });
}

function minimaxAlphaBeta(
  state: ChessState,
  depth: number,
  alpha: number,
  beta: number,
  maximizingColor: ChessColor
): number {
  if (depth === 0 || state.status === 'CHECKMATE' || state.status === 'STALEMATE') {
    return evaluateBoardForColor(state, maximizingColor);
  }
  const moves = orderMovesForSearch(getLegalMoves(state, state.turn));
  if (moves.length === 0) return evaluateBoardForColor(state, maximizingColor);
  const cappedMoves = depth >= 2 ? moves.slice(0, 18) : moves;

  const isMax = state.turn === maximizingColor;
  if (isMax) {
    let best = -Infinity;
    for (const m of cappedMoves) {
      const next = applyChessMove(state, m.from, m.to, m.promotion);
      if (!next) continue;
      const val = minimaxAlphaBeta(next, depth - 1, alpha, beta, maximizingColor);
      if (val > best) best = val;
      if (val > alpha) alpha = val;
      if (beta <= alpha) break;
    }
    return best;
  }

  let best = Infinity;
  for (const m of cappedMoves) {
    const next = applyChessMove(state, m.from, m.to, m.promotion);
    if (!next) continue;
    const val = minimaxAlphaBeta(next, depth - 1, alpha, beta, maximizingColor);
    if (val < best) best = val;
    if (val < beta) beta = val;
    if (beta <= alpha) break;
  }
  return best;
}

export function pickChessBotMove(
  state: ChessState,
  level: 'EASY' | 'MEDIUM' | 'HARD' = 'MEDIUM'
): ChessMove | null {
  const moves = getLegalMoves(state, state.turn);
  if (moves.length === 0) return null;
  if (level === 'EASY') {
    const captures = moves.filter((m) => m.captured);
    if (captures.length > 0 && Math.random() < 0.65) {
      return captures[Math.floor(Math.random() * captures.length)];
    }
    return moves[Math.floor(Math.random() * moves.length)];
  }

  const aiColor = state.turn;
  const searchDepth = level === 'HARD' ? 1 : 0; // plus root ply = 2-ply (HARD) or 1-ply (MEDIUM)
  let bestScore = -Infinity;
  let bestMoves: ChessMove[] = [];
  const ordered = orderMovesForSearch(moves);

  for (const m of ordered) {
    const afterAi = applyChessMove(state, m.from, m.to, m.promotion);
    if (!afterAi) continue;
    let score: number;
    if (afterAi.status === 'CHECKMATE') {
      score = 100000;
    } else if (afterAi.status === 'STALEMATE') {
      score = 0;
    } else if (level === 'HARD') {
      score = minimaxAlphaBeta(afterAi, searchDepth, -Infinity, Infinity, aiColor);
    } else {
      // MEDIUM: 1-ply worst opponent reply check
      const oppMoves = orderMovesForSearch(getLegalMoves(afterAi, afterAi.turn));
      let worstReply = Infinity;
      for (const reply of oppMoves.slice(0, 22)) {
        const afterReply = applyChessMove(afterAi, reply.from, reply.to, reply.promotion);
        if (!afterReply) continue;
        const replyScore = evaluateBoardForColor(afterReply, aiColor);
        if (replyScore < worstReply) worstReply = replyScore;
      }
      score = worstReply < Infinity ? worstReply : evaluateBoardForColor(afterAi, aiColor);
    }

    if (score > bestScore + 1) {
      bestScore = score;
      bestMoves = [m];
    } else if (Math.abs(score - bestScore) <= 1) {
      bestMoves.push(m);
    }
  }

  return bestMoves[Math.floor(Math.random() * bestMoves.length)] || moves[0];
}

export interface ChessHintResult {
  move: ChessMove;
  reasonEn: string;
  reasonAr: string;
}

export function pickChessHintMove(state: ChessState): ChessHintResult | null {
  if (state.status === 'CHECKMATE' || state.status === 'STALEMATE') return null;
  const move = pickChessBotMove(state, 'HARD');
  if (!move) return null;
  const after = applyChessMove(state, move.from, move.to, move.promotion);
  const fromAlg = squareToAlgebraic(move.from);
  const toAlg = squareToAlgebraic(move.to);
  const pieceEn = PIECE_NAME_EN[move.piece.type];
  const pieceAr = PIECE_NAME_AR[move.piece.type];

  if (after?.status === 'CHECKMATE') {
    return {
      move,
      reasonEn: `Checkmate move! Move ${pieceEn} ${fromAlg} → ${toAlg}.`,
      reasonAr: `نقلة كش ملك! حرّك ${pieceAr} من ${fromAlg} إلى ${toAlg}.`,
    };
  }
  if (after?.status === 'CHECK') {
    return {
      move,
      reasonEn: `Gives check! ${pieceEn} ${fromAlg} → ${toAlg}.`,
      reasonAr: `تكشف كش ملك! ${pieceAr} من ${fromAlg} إلى ${toAlg}.`,
    };
  }
  if (move.isCastle) {
    return {
      move,
      reasonEn: 'Castle to protect your king and activate the rook.',
      reasonAr: 'قم بالتبييت لحماية الملك وتفعيل القلعة.',
    };
  }
  if (move.captured) {
    return {
      move,
      reasonEn: `Capture ${PIECE_NAME_EN[move.captured.type]} with ${pieceEn} (${fromAlg} → ${toAlg}).`,
      reasonAr: `اقبض على ${PIECE_NAME_AR[move.captured.type]} بـ ${pieceAr} (${fromAlg} ← ${toAlg}).`,
    };
  }
  if (move.promotion) {
    return {
      move,
      reasonEn: `Promote your pawn to Queen at ${toAlg}!`,
      reasonAr: `رقّي بيدقك إلى وزير عند ${toAlg}!`,
    };
  }
  return {
    move,
    reasonEn: `Strongest position: ${pieceEn} ${fromAlg} → ${toAlg}.`,
    reasonAr: `أفضل تمركز: ${pieceAr} من ${fromAlg} إلى ${toAlg}.`,
  };
}
