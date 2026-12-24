import { Chess, type Move, type PieceSymbol, type Square } from 'chess.js';
import type { ChessColor, GameStatus, RoomTableSnapshot } from './types';

export {
  chooseBotMoveUci,
  chooseBotMoveUciAsync,
  evaluateBotDrawDecision,
} from './chessBotAi';

export const INITIAL_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

const MATERIAL_POINTS: Record<PieceSymbol, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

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
