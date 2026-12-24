import { Chess, type Move, type PieceSymbol } from 'chess.js';
import type { ChessColor } from '../types';
import type { BotAlgorithmParams, BotDrawContext, BotDrawDecision } from './botContract';

export const MATE_SCORE = 99_000;

export const PIECE_VALUES: Record<PieceSymbol, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20_000,
};

const PAWN_PST = [
  0, 0, 0, 0, 0, 0, 0, 0,
  55, 55, 55, 60, 60, 55, 55, 55,
  12, 14, 22, 32, 32, 22, 14, 12,
  5, 6, 12, 26, 26, 12, 6, 5,
  0, 0, 4, 22, 22, 4, 0, 0,
  5, -5, -8, 0, 0, -8, -5, 5,
  5, 10, 10, -20, -20, 10, 10, 5,
  0, 0, 0, 0, 0, 0, 0, 0,
];

const KNIGHT_PST = [
  -50, -40, -30, -30, -30, -30, -40, -50,
  -40, -20, 0, 4, 4, 0, -20, -40,
  -30, 4, 12, 18, 18, 12, 4, -30,
  -30, 6, 16, 22, 22, 16, 6, -30,
  -30, 4, 16, 22, 22, 16, 4, -30,
  -30, 6, 12, 16, 16, 12, 6, -30,
  -40, -20, 0, 5, 5, 0, -20, -40,
  -50, -40, -30, -30, -30, -30, -40, -50,
];

const BISHOP_PST = [
  -20, -10, -10, -10, -10, -10, -10, -20,
  -10, 0, 0, 0, 0, 0, 0, -10,
  -10, 0, 6, 12, 12, 6, 0, -10,
  -10, 6, 6, 12, 12, 6, 6, -10,
  -10, 0, 12, 12, 12, 12, 0, -10,
  -10, 10, 10, 10, 10, 10, 10, -10,
  -10, 6, 0, 0, 0, 0, 6, -10,
  -20, -10, -10, -10, -10, -10, -10, -20,
];

const ROOK_PST = [
  0, 0, 2, 4, 4, 2, 0, 0,
  6, 12, 12, 12, 12, 12, 12, 6,
  -4, 0, 0, 0, 0, 0, 0, -4,
  -4, 0, 0, 0, 0, 0, 0, -4,
  -4, 0, 0, 0, 0, 0, 0, -4,
  -4, 0, 0, 0, 0, 0, 0, -4,
  -4, 0, 0, 0, 0, 0, 0, -4,
  0, 0, 2, 6, 6, 2, 0, 0,
];

const QUEEN_PST = [
  -20, -10, -10, -5, -5, -10, -10, -20,
  -10, 0, 0, 0, 0, 0, 0, -10,
  -10, 0, 6, 6, 6, 6, 0, -10,
  -5, 0, 6, 6, 6, 6, 0, -5,
  0, 0, 6, 6, 6, 6, 0, -5,
  -10, 6, 6, 6, 6, 6, 0, -10,
  -10, 0, 6, 0, 0, 0, 0, -10,
  -20, -10, -10, -5, -5, -10, -10, -20,
];

const KING_MIDGAME_PST = [
  -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30,
  -20, -30, -30, -40, -40, -30, -30, -20,
  -10, -20, -20, -20, -20, -20, -20, -10,
  20, 20, 0, 0, 0, 0, 20, 20,
  20, 30, 10, 0, 0, 10, 30, 20,
];

const KING_ENDGAME_PST = [
  -40, -25, -20, -15, -15, -20, -25, -40,
  -25, -10, 0, 4, 4, 0, -10, -25,
  -20, 0, 14, 20, 20, 14, 0, -20,
  -15, 4, 20, 28, 28, 20, 4, -15,
  -15, 4, 20, 28, 28, 20, 4, -15,
  -20, 0, 14, 20, 20, 14, 0, -20,
  -25, -10, 0, 4, 4, 0, -10, -25,
  -40, -25, -20, -15, -15, -20, -25, -40,
];

const PST_MAP: Record<Exclude<PieceSymbol, 'k'>, number[]> = {
  p: PAWN_PST,
  n: KNIGHT_PST,
  b: BISHOP_PST,
  r: ROOK_PST,
  q: QUEEN_PST,
};

function centerManhattanDistance(r: number, c: number): number {
  const dr = Math.max(3 - r, r - 4);
  const dc = Math.max(3 - c, c - 4);
  return dr + dc;
}

/**
 * Tapered midgame/endgame evaluation from White's perspective (centipawns).
 * Includes mate-distance scoring, bishop pair, passed pawns, active endgame King,
 * and winning mop-up King-cornering geometry so Bots convert winning endgames cleanly.
 */
export function evaluatePositionCp(
  chess: Chess,
  params: BotAlgorithmParams,
  plyFromRoot = 0
): number {
  if (chess.isCheckmate()) {
    const mateVal = MATE_SCORE - plyFromRoot * 10;
    return chess.turn() === 'w' ? -mateVal : mateVal;
  }
  if (chess.isDraw() || chess.isStalemate()) {
    return 0;
  }

  const board = chess.board();
  let whiteMaterial = 0;
  let blackMaterial = 0;
  let whiteBishops = 0;
  let blackBishops = 0;
  let whiteKing: { r: number; c: number } | null = null;
  let blackKing: { r: number; c: number } | null = null;
  const whitePawnFiles = new Array<number>(8).fill(0);
  const blackPawnFiles = new Array<number>(8).fill(0);

  let nonPawnPhase = 0;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const cell = board[r][c];
      if (!cell) continue;
      if (cell.type === 'k') {
        if (cell.color === 'w') whiteKing = { r, c };
        else blackKing = { r, c };
        continue;
      }
      const val = PIECE_VALUES[cell.type];
      if (cell.color === 'w') {
        whiteMaterial += val;
        if (cell.type === 'b') whiteBishops += 1;
        if (cell.type === 'p') whitePawnFiles[c] += 1;
      } else {
        blackMaterial += val;
        if (cell.type === 'b') blackBishops += 1;
        if (cell.type === 'p') blackPawnFiles[c] += 1;
      }
      if (cell.type === 'q') nonPawnPhase += 4;
      else if (cell.type === 'r') nonPawnPhase += 2;
      else if (cell.type === 'b' || cell.type === 'n') nonPawnPhase += 1;
    }
  }

  // endgameBlend: 0 in opening/midgame -> 1 in pure endgame
  const endgameBlend = 1 - Math.min(24, nonPawnPhase) / 24;
  let positional = 0;

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const cell = board[r][c];
      if (!cell) continue;
      const pstIdx = cell.color === 'w' ? r * 8 + c : (7 - r) * 8 + c;
      let bonus = 0;
      if (cell.type === 'k') {
        const mg = KING_MIDGAME_PST[pstIdx];
        const eg = KING_ENDGAME_PST[pstIdx];
        bonus = mg * (1 - endgameBlend) + eg * endgameBlend;
      } else {
        bonus = PST_MAP[cell.type][pstIdx];
        // Passed pawn bonus scales strongly in endgame
        if (cell.type === 'p') {
          const enemyFiles = cell.color === 'w' ? blackPawnFiles : whitePawnFiles;
          const blockedByEnemyPawn =
            enemyFiles[c] > 0 ||
            (c > 0 && enemyFiles[c - 1] > 0) ||
            (c < 7 && enemyFiles[c + 1] > 0);
          if (!blockedByEnemyPawn) {
            const rankProgress = cell.color === 'w' ? 6 - r : r - 1;
            bonus += Math.max(0, rankProgress) * (10 + 18 * endgameBlend) * params.endgameWeight;
          }
        }
      }
      positional += cell.color === 'w' ? bonus : -bonus;
    }
  }

  // Bishop pair bonus
  if (whiteBishops >= 2) positional += 32 * params.positionalWeight;
  if (blackBishops >= 2) positional -= 32 * params.positionalWeight;

  // Check pressure bonus for aggressive bots
  if (chess.inCheck() && params.aggression > 0) {
    positional += (chess.turn() === 'w' ? -18 : 18) * params.aggression;
  }

  let score = whiteMaterial - blackMaterial + positional * params.positionalWeight;

  // Mop-up endgame guidance: drive enemy King to corner & close King distance when winning
  if (endgameBlend >= 0.45 && whiteKing && blackKing && params.endgameWeight > 0) {
    const matDiff = whiteMaterial - blackMaterial;
    const kingDist = Math.abs(whiteKing.r - blackKing.r) + Math.abs(whiteKing.c - blackKing.c);
    if (matDiff >= 250) {
      const enemyEdge = centerManhattanDistance(blackKing.r, blackKing.c);
      score += (enemyEdge * 22 + (14 - kingDist) * 10) * endgameBlend * params.endgameWeight;
    } else if (matDiff <= -250) {
      const enemyEdge = centerManhattanDistance(whiteKing.r, whiteKing.c);
      score -= (enemyEdge * 22 + (14 - kingDist) * 10) * endgameBlend * params.endgameWeight;
    }
  }

  return Math.round(score);
}

export function scoreMoveOrdering(
  move: Move,
  aggression: number,
  killerUciA?: string,
  killerUciB?: string
): number {
  let score = 0;
  if (move.captured) {
    score += 10 * PIECE_VALUES[move.captured] - PIECE_VALUES[move.piece] + 2000;
  }
  if (move.promotion) {
    score += PIECE_VALUES[move.promotion] + 1500;
  }
  if (move.san.includes('#')) {
    score += 50_000;
  } else if (move.san.includes('+')) {
    score += Math.round(90 * Math.max(0.5, aggression));
  }
  const uci = `${move.from}${move.to}${move.promotion ?? ''}`;
  if (killerUciA && uci === killerUciA) score += 900;
  else if (killerUciB && uci === killerUciB) score += 700;
  return score;
}

/**
 * Position-aware draw decision for Bots:
 * - Declines when Bot is clearly ahead (never throws away a winning position)
 * - Accepts when Bot is clearly losing after opening phase
 * - Accepts late-game dead-equal positions
 */
export function evaluateStandardBotDrawOffer(ctx: BotDrawContext): BotDrawDecision {
  const chess = new Chess(ctx.fen);
  const whiteScore = evaluatePositionCp(chess, ctx.params, 0);
  const botScoreCp = ctx.botColor === 'w' ? whiteScore : -whiteScore;

  if (botScoreCp > ctx.params.drawDeclineAboveCp) {
    return { accept: false, scoreCp: botScoreCp, reason: 'winning' };
  }
  if (ctx.plyCount >= 16 && botScoreCp <= ctx.params.drawAcceptBelowCp) {
    return { accept: true, scoreCp: botScoreCp, reason: 'losing' };
  }
  if (ctx.plyCount >= 40 && botScoreCp <= 35) {
    return { accept: true, scoreCp: botScoreCp, reason: 'equal_late' };
  }
  return { accept: false, scoreCp: botScoreCp, reason: 'early_game' };
}
