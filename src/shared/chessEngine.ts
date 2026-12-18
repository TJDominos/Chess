import { Chess, type Move, type PieceSymbol, type Square } from 'chess.js';
import type { BotLevel, ChessColor, GameStatus, RoomTableSnapshot } from './types';

export const INITIAL_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

const PIECE_VALUES: Record<PieceSymbol, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20000,
};

const MATERIAL_POINTS: Record<PieceSymbol, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

// Piece-square tables (from White's perspective, rank 8 -> rank 1)
const PAWN_PST = [
  0, 0, 0, 0, 0, 0, 0, 0,
  50, 50, 50, 50, 50, 50, 50, 50,
  10, 10, 20, 30, 30, 20, 10, 10,
  5, 5, 10, 25, 25, 10, 5, 5,
  0, 0, 0, 20, 20, 0, 0, 0,
  5, -5, -10, 0, 0, -10, -5, 5,
  5, 10, 10, -20, -20, 10, 10, 5,
  0, 0, 0, 0, 0, 0, 0, 0,
];

const KNIGHT_PST = [
  -50, -40, -30, -30, -30, -30, -40, -50,
  -40, -20, 0, 0, 0, 0, -20, -40,
  -30, 0, 10, 15, 15, 10, 0, -30,
  -30, 5, 15, 20, 20, 15, 5, -30,
  -30, 0, 15, 20, 20, 15, 0, -30,
  -30, 5, 10, 15, 15, 10, 5, -30,
  -40, -20, 0, 5, 5, 0, -20, -40,
  -50, -40, -30, -30, -30, -30, -40, -50,
];

const BISHOP_PST = [
  -20, -10, -10, -10, -10, -10, -10, -20,
  -10, 0, 0, 0, 0, 0, 0, -10,
  -10, 0, 5, 10, 10, 5, 0, -10,
  -10, 5, 5, 10, 10, 5, 5, -10,
  -10, 0, 10, 10, 10, 10, 0, -10,
  -10, 10, 10, 10, 10, 10, 10, -10,
  -10, 5, 0, 0, 0, 0, 5, -10,
  -20, -10, -10, -10, -10, -10, -10, -20,
];

const ROOK_PST = [
  0, 0, 0, 0, 0, 0, 0, 0,
  5, 10, 10, 10, 10, 10, 10, 5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  0, 0, 0, 5, 5, 0, 0, 0,
];

const QUEEN_PST = [
  -20, -10, -10, -5, -5, -10, -10, -20,
  -10, 0, 0, 0, 0, 0, 0, -10,
  -10, 0, 5, 5, 5, 5, 0, -10,
  -5, 0, 5, 5, 5, 5, 0, -5,
  0, 0, 5, 5, 5, 5, 0, -5,
  -10, 5, 5, 5, 5, 5, 0, -10,
  -10, 0, 5, 0, 0, 0, 0, -10,
  -20, -10, -10, -5, -5, -10, -10, -20,
];

const KING_PST = [
  -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30,
  -20, -30, -30, -40, -40, -30, -30, -20,
  -10, -20, -20, -20, -20, -20, -20, -10,
  20, 20, 0, 0, 0, 0, 20, 20,
  20, 30, 10, 0, 0, 10, 30, 20,
];

const PST_MAP: Record<PieceSymbol, number[]> = {
  p: PAWN_PST,
  n: KNIGHT_PST,
  b: BISHOP_PST,
  r: ROOK_PST,
  q: QUEEN_PST,
  k: KING_PST,
};

function evaluateBoard(chess: Chess): number {
  if (chess.isCheckmate()) {
    return chess.turn() === 'w' ? -99999 : 99999;
  }
  if (chess.isDraw()) return 0;

  let score = 0;
  const board = chess.board();
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const cell = board[r][c];
      if (!cell) continue;
      const base = PIECE_VALUES[cell.type];
      const pstIndex = cell.color === 'w' ? r * 8 + c : (7 - r) * 8 + c;
      const positional = PST_MAP[cell.type][pstIndex];
      if (cell.color === 'w') {
        score += base + positional;
      } else {
        score -= base + positional;
      }
    }
  }
  return score;
}

function scoreMoveOrdering(move: Move): number {
  let score = 0;
  if (move.captured) {
    score += 10 * PIECE_VALUES[move.captured] - PIECE_VALUES[move.piece];
  }
  if (move.promotion) {
    score += PIECE_VALUES[move.promotion];
  }
  if (move.san.includes('+')) {
    score += 60;
  }
  return score;
}

interface SearchBudget {
  deadlineMs: number;
  nodes: number;
  maxNodes: number;
  aborted: boolean;
}

const BOT_SEARCH_LIMITS: Record<BotLevel, { maxDepth: number; maxMs: number; maxNodes: number }> = {
  novice: { maxDepth: 1, maxMs: 12, maxNodes: 300 },
  club: { maxDepth: 2, maxMs: 30, maxNodes: 1100 },
  tactician: { maxDepth: 3, maxMs: 65, maxNodes: 2600 },
};

function alphaBeta(
  chess: Chess,
  depth: number,
  alpha: number,
  beta: number,
  maximizingWhite: boolean,
  budget: SearchBudget
): number {
  budget.nodes += 1;
  if ((budget.nodes & 31) === 0) {
    if (budget.nodes >= budget.maxNodes || performance.now() >= budget.deadlineMs) {
      budget.aborted = true;
      return evaluateBoard(chess);
    }
  }

  if (depth === 0 || chess.isGameOver()) {
    return evaluateBoard(chess);
  }

  const moves = chess.moves({ verbose: true });
  moves.sort((a, b) => scoreMoveOrdering(b) - scoreMoveOrdering(a));

  if (maximizingWhite) {
    let value = -Infinity;
    for (const m of moves) {
      chess.move(m);
      value = Math.max(value, alphaBeta(chess, depth - 1, alpha, beta, false, budget));
      chess.undo();
      if (budget.aborted) break;
      alpha = Math.max(alpha, value);
      if (alpha >= beta) break;
    }
    return value;
  } else {
    let value = Infinity;
    for (const m of moves) {
      chess.move(m);
      value = Math.min(value, alphaBeta(chess, depth - 1, alpha, beta, true, budget));
      chess.undo();
      if (budget.aborted) break;
      beta = Math.min(beta, value);
      if (alpha >= beta) break;
    }
    return value;
  }
}

export function moveToUci(move: { from: string; to: string; promotion?: string }): string {
  return `${move.from}${move.to}${move.promotion ?? ''}`;
}

export function parseUci(uci: string): { from: Square; to: Square; promotion?: PieceSymbol } | null {
  const cleaned = uci.trim().toLowerCase();
  if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(cleaned)) return null;
  return {
    from: cleaned.slice(0, 2) as Square,
    to: cleaned.slice(2, 4) as Square,
    promotion: cleaned.length === 5 ? (cleaned[4] as PieceSymbol) : undefined,
  };
}

/**
 * Deterministic PRNG helper (Mulberry32) for reproducible bot tie-breaking.
 */
export function seededRandom(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let x = Math.imul(t ^ (t >>> 15), 1 | t);
    x ^= x + Math.imul(x ^ (x >>> 7), 61 | x);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

function chooseNoviceMove(chess: Chess, moves: Move[], rng: () => number): string {
  const maximizingWhite = chess.turn() === 'w';
  const scored = moves.map((m) => {
    chess.move(m);
    const val = evaluateBoard(chess);
    chess.undo();
    const oriented = maximizingWhite ? val : -val;
    const noise = (rng() - 0.5) * 320;
    return { m, score: oriented + noise };
  });
  scored.sort((a, b) => b.score - a.score);
  const poolSize = Math.min(scored.length, 4);
  const pick = scored[Math.floor(rng() * poolSize)].m;
  return moveToUci(pick);
}

/**
 * Synchronous, strictly time- and node-budgeted iterative-deepening Alpha-Beta search.
 * Guarantees bounded execution time so neither browser main thread nor server HTTP ticks stall.
 */
export function chooseBotMoveUci(fen: string, level: BotLevel, seed?: number): string | null {
  const chess = new Chess(fen);
  const moves = chess.moves({ verbose: true });
  if (moves.length === 0) return null;
  if (moves.length === 1) return moveToUci(moves[0]);

  const rng = seededRandom(seed ?? (Date.now() & 0xffffffff));
  if (level === 'novice') {
    return chooseNoviceMove(chess, moves, rng);
  }

  const limits = BOT_SEARCH_LIMITS[level];
  const maximizingWhite = chess.turn() === 'w';
  moves.sort((a, b) => scoreMoveOrdering(b) - scoreMoveOrdering(a));

  const jitterScale = level === 'club' ? 24 : 6;
  const moveJitter = new Map<string, number>();
  for (const m of moves) {
    moveJitter.set(moveToUci(m), (rng() - 0.5) * jitterScale);
  }

  const budget: SearchBudget = {
    deadlineMs: performance.now() + limits.maxMs,
    nodes: 0,
    maxNodes: limits.maxNodes,
    aborted: false,
  };

  let bestMove: Move = moves[0];

  // Iterative deepening: depth 1 -> target ply, keeping the best completed iteration
  for (let targetDepth = 1; targetDepth <= limits.maxDepth; targetDepth++) {
    let iterBestMove: Move = bestMove;
    let iterBestScore = maximizingWhite ? -Infinity : Infinity;
    let alpha = -Infinity;
    let beta = Infinity;
    const scoredRoot: Array<{ m: Move; score: number }> = [];

    for (const m of moves) {
      chess.move(m);
      const val =
        targetDepth === 1
          ? evaluateBoard(chess)
          : alphaBeta(chess, targetDepth - 1, alpha, beta, !maximizingWhite, budget);
      chess.undo();

      if (budget.aborted) break;

      const score = val + (moveJitter.get(moveToUci(m)) ?? 0);
      scoredRoot.push({ m, score });

      if (maximizingWhite) {
        if (score > iterBestScore) {
          iterBestScore = score;
          iterBestMove = m;
        }
        alpha = Math.max(alpha, val);
      } else {
        if (score < iterBestScore) {
          iterBestScore = score;
          iterBestMove = m;
        }
        beta = Math.min(beta, val);
      }
    }

    if (!budget.aborted && scoredRoot.length > 0) {
      bestMove = iterBestMove;
      scoredRoot.sort((a, b) => (maximizingWhite ? b.score - a.score : a.score - b.score));
      for (let i = 0; i < scoredRoot.length; i++) {
        moves[i] = scoredRoot[i].m;
      }
    } else {
      break;
    }
  }

  return moveToUci(bestMove);
}

const yieldToEventLoop = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 0);
  });

/**
 * Cooperative non-blocking async bot search for the Node.js WebSocket server.
 * Yields to the event loop every ~8ms so player clicks and WebSocket moves are ALWAYS instant.
 */
export async function chooseBotMoveUciAsync(
  fen: string,
  level: BotLevel,
  seed?: number
): Promise<string | null> {
  const chess = new Chess(fen);
  const moves = chess.moves({ verbose: true });
  if (moves.length === 0) return null;
  if (moves.length === 1) return moveToUci(moves[0]);

  const rng = seededRandom(seed ?? (Date.now() & 0xffffffff));
  if (level === 'novice') {
    return chooseNoviceMove(chess, moves, rng);
  }

  const limits = BOT_SEARCH_LIMITS[level];
  const maximizingWhite = chess.turn() === 'w';
  moves.sort((a, b) => scoreMoveOrdering(b) - scoreMoveOrdering(a));

  const jitterScale = level === 'club' ? 24 : 6;
  const moveJitter = new Map<string, number>();
  for (const m of moves) {
    moveJitter.set(moveToUci(m), (rng() - 0.5) * jitterScale);
  }

  const startMs = performance.now();
  const budget: SearchBudget = {
    deadlineMs: startMs + limits.maxMs + 25,
    nodes: 0,
    maxNodes: limits.maxNodes,
    aborted: false,
  };

  let bestMove: Move = moves[0];
  let sliceStartMs = performance.now();

  for (let targetDepth = 1; targetDepth <= limits.maxDepth; targetDepth++) {
    let iterBestMove: Move = bestMove;
    let iterBestScore = maximizingWhite ? -Infinity : Infinity;
    let alpha = -Infinity;
    let beta = Infinity;
    const scoredRoot: Array<{ m: Move; score: number }> = [];

    for (const m of moves) {
      if (performance.now() - sliceStartMs >= 8) {
        await yieldToEventLoop();
        sliceStartMs = performance.now();
      }

      chess.move(m);
      const val =
        targetDepth === 1
          ? evaluateBoard(chess)
          : alphaBeta(chess, targetDepth - 1, alpha, beta, !maximizingWhite, budget);
      chess.undo();

      if (budget.aborted) break;

      const score = val + (moveJitter.get(moveToUci(m)) ?? 0);
      scoredRoot.push({ m, score });

      if (maximizingWhite) {
        if (score > iterBestScore) {
          iterBestScore = score;
          iterBestMove = m;
        }
        alpha = Math.max(alpha, val);
      } else {
        if (score < iterBestScore) {
          iterBestScore = score;
          iterBestMove = m;
        }
        beta = Math.min(beta, val);
      }
    }

    if (!budget.aborted && scoredRoot.length > 0) {
      bestMove = iterBestMove;
      scoredRoot.sort((a, b) => (maximizingWhite ? b.score - a.score : a.score - b.score));
      for (let i = 0; i < scoredRoot.length; i++) {
        moves[i] = scoredRoot[i].m;
      }
    } else {
      break;
    }
  }

  return moveToUci(bestMove);
}

export function getLegalMovesForSquare(fen: string, square: Square): Move[] {
  try {
    const chess = new Chess(fen);
    return chess.moves({ square, verbose: true });
  } catch {
    return [];
  }
}

export function getAllLegalMovesUci(fen: string): string[] {
  try {
    const chess = new Chess(fen);
    return chess.moves({ verbose: true }).map((m) => moveToUci(m));
  } catch {
    return [];
  }
}

/**
 * Returns squares occupied by friendly pieces that are currently attacked by the opponent.
 * Used by the optional Beginner Assist Threat Highlight toggle.
 */
export function getAttackedFriendlySquares(fen: string, friendlyColor: ChessColor): string[] {
  try {
    const chess = new Chess(fen);
    const enemyColor: ChessColor = friendlyColor === 'w' ? 'b' : 'w';
    const attacked: string[] = [];
    const board = chess.board();
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const cell = board[r][c];
        if (cell && cell.color === friendlyColor && chess.isAttacked(cell.square, enemyColor)) {
          attacked.push(cell.square);
        }
      }
    }
    return attacked;
  } catch {
    return [];
  }
}

export function evaluateGameStatus(chess: Chess): { status: GameStatus; winner: ChessColor | null } {
  if (chess.isCheckmate()) {
    const winner: ChessColor = chess.turn() === 'w' ? 'b' : 'w';
    return { status: 'checkmate', winner };
  }
  if (chess.isStalemate()) {
    return { status: 'stalemate', winner: null };
  }
  if (chess.isThreefoldRepetition()) {
    return { status: 'draw_repetition', winner: null };
  }
  if (chess.isInsufficientMaterial()) {
    return { status: 'draw_insufficient', winner: null };
  }
  if (chess.isDrawByFiftyMoves()) {
    return { status: 'draw_fifty_move', winner: null };
  }
  return { status: 'active', winner: null };
}

export interface MaterialSummary {
  capturedByWhite: PieceSymbol[];
  capturedByBlack: PieceSymbol[];
  whiteAdvantage: number;
  blackAdvantage: number;
}

const STARTING_COUNTS: Record<PieceSymbol, number> = {
  p: 8,
  n: 2,
  b: 2,
  r: 2,
  q: 1,
  k: 1,
};

const CAPTURE_ORDER: PieceSymbol[] = ['q', 'r', 'b', 'n', 'p'];

export function computeMaterialSummary(fen: string): MaterialSummary {
  const chess = new Chess(fen);
  const counts: Record<ChessColor, Record<PieceSymbol, number>> = {
    w: { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 },
    b: { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 },
  };

  for (const row of chess.board()) {
    for (const cell of row) {
      if (cell) {
        counts[cell.color][cell.type] += 1;
      }
    }
  }

  const capturedByWhite: PieceSymbol[] = [];
  const capturedByBlack: PieceSymbol[] = [];
  let whiteMat = 0;
  let blackMat = 0;

  for (const piece of CAPTURE_ORDER) {
    whiteMat += counts.w[piece] * MATERIAL_POINTS[piece];
    blackMat += counts.b[piece] * MATERIAL_POINTS[piece];

    const missingBlack = Math.max(0, STARTING_COUNTS[piece] - counts.b[piece]);
    const missingWhite = Math.max(0, STARTING_COUNTS[piece] - counts.w[piece]);

    for (let i = 0; i < missingBlack; i++) capturedByWhite.push(piece);
    for (let i = 0; i < missingWhite; i++) capturedByBlack.push(piece);
  }

  return {
    capturedByWhite,
    capturedByBlack,
    whiteAdvantage: Math.max(0, whiteMat - blackMat),
    blackAdvantage: Math.max(0, blackMat - whiteMat),
  };
}

export function buildPgn(table: RoomTableSnapshot): string {
  const resultTag =
    table.status === 'active'
      ? '*'
      : table.winner === 'w'
        ? '1-0'
        : table.winner === 'b'
          ? '0-1'
          : '1/2-1/2';

  const date = new Date(table.createdAt);
  const dateStr = `${date.getUTCFullYear()}.${String(date.getUTCMonth() + 1).padStart(2, '0')}.${String(date.getUTCDate()).padStart(2, '0')}`;

  const headers = [
    `[Event "Chess Pro World League"]`,
    `[Site "Randseed Room ${table.roomDoId}"]`,
    `[Date "${dateStr}"]`,
    `[White "${table.seats.w.displayName}"]`,
    `[Black "${table.seats.b.displayName}"]`,
    `[WhiteElo "${table.seats.w.elo}"]`,
    `[BlackElo "${table.seats.b.elo}"]`,
    `[TimeControl "${table.timeControl.id}"]`,
    `[Result "${resultTag}"]`,
  ];

  const moveTokens: string[] = [];
  for (let i = 0; i < table.history.length; i += 2) {
    const moveNumber = Math.floor(i / 2) + 1;
    const whiteMove = table.history[i];
    const blackMove = table.history[i + 1];
    if (blackMove) {
      moveTokens.push(`${moveNumber}. ${whiteMove.san} ${blackMove.san}`);
    } else if (whiteMove) {
      moveTokens.push(`${moveNumber}. ${whiteMove.san}`);
    }
  }

  return `${headers.join('\n')}\n\n${moveTokens.join(' ')} ${resultTag}`.trim();
}

export function buildPgnFromHistory(record: {
  roomDoId: string;
  status: GameStatus;
  winner: ChessColor | null;
  playedAt: number;
  white: { displayName: string; elo: number };
  black: { displayName: string; elo: number };
  timeControlId: string;
  moves: Array<{ san: string }>;
}): string {
  const resultTag =
    record.status === 'active'
      ? '*'
      : record.winner === 'w'
        ? '1-0'
        : record.winner === 'b'
          ? '0-1'
          : '1/2-1/2';

  const date = new Date(record.playedAt);
  const dateStr = `${date.getUTCFullYear()}.${String(date.getUTCMonth() + 1).padStart(2, '0')}.${String(date.getUTCDate()).padStart(2, '0')}`;

  const headers = [
    `[Event "Chess Pro World League"]`,
    `[Site "Randseed Room ${record.roomDoId}"]`,
    `[Date "${dateStr}"]`,
    `[White "${record.white.displayName}"]`,
    `[Black "${record.black.displayName}"]`,
    `[WhiteElo "${record.white.elo}"]`,
    `[BlackElo "${record.black.elo}"]`,
    `[TimeControl "${record.timeControlId}"]`,
    `[Result "${resultTag}"]`,
  ];

  const moveTokens: string[] = [];
  for (let i = 0; i < record.moves.length; i += 2) {
    const moveNumber = Math.floor(i / 2) + 1;
    const whiteMove = record.moves[i];
    const blackMove = record.moves[i + 1];
    if (blackMove) {
      moveTokens.push(`${moveNumber}. ${whiteMove.san} ${blackMove.san}`);
    } else if (whiteMove) {
      moveTokens.push(`${moveNumber}. ${whiteMove.san}`);
    }
  }

  return `${headers.join('\n')}\n\n${moveTokens.join(' ')} ${resultTag}`.trim();
}
