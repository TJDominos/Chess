import { Chess, type PieceSymbol, type Square } from 'chess.js';
import type { ChessColor, GameStatus } from './types';

export interface EndgameOverlayArrow {
  from: string;
  to: string;
  kind: 'checkmate' | 'cutoff';
}

export interface EndgameBoardOverlay {
  kingSquare: string | null;
  kingKind: 'checkmate' | 'stalemate' | null;
  arrows: EndgameOverlayArrow[];
  sealedSquares: string[];
}

export interface PieceSquareInfo {
  square: string;
  type: PieceSymbol;
  color: ChessColor;
}

export interface EndgameGeometrySummary {
  kingSquare: string | null;
  trappedColor: ChessColor | null;
  directCheckers: PieceSquareInfo[];
  cutoffPieces: PieceSquareInfo[];
  sealedSquares: string[];
  friendlyBlockedSquares: string[];
  hasBlockedOtherPieces: boolean;
  materialCode: string;
  overlay: EndgameBoardOverlay;
}

const FILES = 'abcdefgh';

export const EMPTY_ENDGAME_OVERLAY: EndgameBoardOverlay = {
  kingSquare: null,
  kingKind: null,
  arrows: [],
  sealedSquares: [],
};

function findKingSquare(chess: Chess, color: ChessColor): Square | null {
  const board = chess.board();
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const cell = board[r][f];
      if (cell && cell.type === 'k' && cell.color === color) {
        return cell.square;
      }
    }
  }
  return null;
}

function getAdjacentSquares(sq: Square): Square[] {
  const fileIdx = FILES.indexOf(sq[0]);
  const rankNum = Number(sq[1]);
  const result: Square[] = [];
  for (let df = -1; df <= 1; df++) {
    for (let dr = -1; dr <= 1; dr++) {
      if (df === 0 && dr === 0) continue;
      const nf = fileIdx + df;
      const nr = rankNum + dr;
      if (nf >= 0 && nf < 8 && nr >= 1 && nr <= 8) {
        result.push(`${FILES[nf]}${nr}` as Square);
      }
    }
  }
  return result;
}

function squareDistanceSq(a: string, b: string): number {
  const dx = a.charCodeAt(0) - b.charCodeAt(0);
  const dy = Number(a[1]) - Number(b[1]);
  return dx * dx + dy * dy;
}

function summarizeSideMaterial(chess: Chess, color: ChessColor): string {
  const pieces: PieceSymbol[] = [];
  for (const row of chess.board()) {
    for (const cell of row) {
      if (cell && cell.color === color && cell.type !== 'k') {
        pieces.push(cell.type);
      }
    }
  }
  if (pieces.length === 0) return 'K';
  const order: PieceSymbol[] = ['q', 'r', 'b', 'n', 'p'];
  pieces.sort((a, b) => order.indexOf(a) - order.indexOf(b));
  return `K+${pieces.map((p) => p.toUpperCase()).join('+')}`;
}

/**
 * Pure FIDE endgame geometry analyzer.
 * Computes direct checkmating rays, X-ray escape-square cutoffs (by temporarily lifting the
 * mated/trapped King), and sealed escape squares around the King for 3D/2D board overlays.
 */
export function analyzeEndgameGeometry(
  fen: string,
  status: GameStatus
): EndgameGeometrySummary {
  const empty: EndgameGeometrySummary = {
    kingSquare: null,
    trappedColor: null,
    directCheckers: [],
    cutoffPieces: [],
    sealedSquares: [],
    friendlyBlockedSquares: [],
    hasBlockedOtherPieces: false,
    materialCode: '',
    overlay: EMPTY_ENDGAME_OVERLAY,
  };

  let chess: Chess;
  try {
    chess = new Chess(fen);
  } catch {
    return empty;
  }

  const materialCode = `${summarizeSideMaterial(chess, 'w')} vs ${summarizeSideMaterial(chess, 'b')}`;
  if (status !== 'checkmate' && status !== 'stalemate') {
    return { ...empty, materialCode };
  }

  const trappedColor = chess.turn() as ChessColor;
  const attackerColor: ChessColor = trappedColor === 'w' ? 'b' : 'w';
  const kingSquare = findKingSquare(chess, trappedColor);
  if (!kingSquare) {
    return { ...empty, trappedColor, materialCode };
  }

  const directCheckerSquares =
    status === 'checkmate' ? chess.attackers(kingSquare, attackerColor) : [];
  const directCheckers: PieceSquareInfo[] = [];
  for (const sq of directCheckerSquares) {
    const piece = chess.get(sq);
    if (piece) {
      directCheckers.push({ square: sq, type: piece.type, color: piece.color as ChessColor });
    }
  }

  // Lift the trapped King on a cloned board so sliding pieces (Rook/Bishop/Queen)
  // attacking THROUGH the King still register on escape squares behind it.
  const withoutKing = new Chess(fen);
  withoutKing.remove(kingSquare);

  const adjacent = getAdjacentSquares(kingSquare);
  const sealedSquares: string[] = [];
  const friendlyBlockedSquares: string[] = [];
  const cutoffCandidates = new Map<string, { piece: PieceSquareInfo; targets: string[] }>();

  for (const adjSq of adjacent) {
    const occupant = chess.get(adjSq);
    if (occupant && occupant.color === trappedColor) {
      friendlyBlockedSquares.push(adjSq);
      continue;
    }

    const attackersOnAdj = withoutKing.attackers(adjSq, attackerColor);
    if (attackersOnAdj.length > 0) {
      sealedSquares.push(adjSq);
      for (const attSq of attackersOnAdj) {
        const piece = chess.get(attSq);
        if (!piece) continue;
        const entry = cutoffCandidates.get(attSq) ?? {
          piece: { square: attSq, type: piece.type, color: piece.color as ChessColor },
          targets: [],
        };
        entry.targets.push(adjSq);
        cutoffCandidates.set(attSq, entry);
      }
    }
  }

  const directSet = new Set(directCheckers.map((c) => c.square));
  const arrows: EndgameOverlayArrow[] = directCheckers.map((checker) => ({
    from: checker.square,
    to: kingSquare,
    kind: 'checkmate',
  }));

  // Pick the most impactful distinct sealing pieces (excluding direct checkers already drawn)
  const rankedCutoffs = Array.from(cutoffCandidates.values())
    .filter((c) => !directSet.has(c.piece.square))
    .sort((a, b) => b.targets.length - a.targets.length || a.piece.square.localeCompare(b.piece.square));

  const maxCutoffArrows = status === 'stalemate' ? 3 : 2;
  const cutoffPieces: PieceSquareInfo[] = [];
  const coveredTargets = new Set<string>();

  for (const candidate of rankedCutoffs) {
    if (cutoffPieces.length >= maxCutoffArrows) break;
    const newlyCovered = candidate.targets.filter((sq) => !coveredTargets.has(sq));
    if (newlyCovered.length === 0) continue;

    // Aim arrow at the sealed square closest to the sealing piece for crisp visual clarity
    const bestTarget = [...newlyCovered].sort(
      (a, b) => squareDistanceSq(candidate.piece.square, a) - squareDistanceSq(candidate.piece.square, b)
    )[0];

    cutoffPieces.push(candidate.piece);
    for (const sq of newlyCovered) coveredTargets.add(sq);
    arrows.push({
      from: candidate.piece.square,
      to: bestTarget,
      kind: 'cutoff',
    });
  }

  let hasBlockedOtherPieces = false;
  for (const row of chess.board()) {
    for (const cell of row) {
      if (cell && cell.color === trappedColor && cell.type !== 'k') {
        hasBlockedOtherPieces = true;
        break;
      }
    }
    if (hasBlockedOtherPieces) break;
  }

  return {
    kingSquare,
    trappedColor,
    directCheckers,
    cutoffPieces,
    sealedSquares,
    friendlyBlockedSquares,
    hasBlockedOtherPieces,
    materialCode,
    overlay: {
      kingSquare,
      kingKind: status,
      arrows,
      sealedSquares,
    },
  };
}
