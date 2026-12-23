import type { ChessColor } from '../shared/types';

export interface PieceHitCandidate {
  square: string;
  color: ChessColor;
  hitY: number;
}

export interface SmartSquarePickInput {
  floorSq: string | null;
  floorPieceColor: ChessColor | null;
  hitPieces: ReadonlyArray<PieceHitCandidate>;
  selectedSquare: string | null;
  legalTargets: ReadonlyArray<{ to: string; isCapture: boolean }>;
  allowedColor: ChessColor;
}

/**
 * Resolves the intended chess square from a 3D perspective raycast without tall front pieces
 * (King, Queen, Bishop, Knight on rank 1/8) occluding the pawns immediately behind them (rank 2/7).
 *
 * Priority:
 * 1. Active move destination: legal square on the board floor or legal capture hitbox.
 * 2. Floor square occupied by a friendly piece: clicking anywhere inside a friendly piece's
 *    own square always selects that piece rather than an overhanging crown from the rank in front.
 * 3. Closest friendly piece hitbox (supports clicking upper silhouettes when the square behind is empty).
 * 4. Board floor square fallback, then closest non-friendly piece hitbox.
 */
export function resolveSmartSquarePick(input: SmartSquarePickInput): string | null {
  const {
    floorSq,
    floorPieceColor,
    hitPieces,
    selectedSquare,
    legalTargets,
    allowedColor,
  } = input;

  if (selectedSquare && legalTargets.length > 0) {
    const legalSet = new Set(legalTargets.map((t) => t.to));
    const captureSet = new Set(legalTargets.filter((t) => t.isCapture).map((t) => t.to));

    if (floorSq && legalSet.has(floorSq)) {
      const directCaptureOnFloor = hitPieces.find(
        (p) => captureSet.has(p.square) && (p.square === floorSq || p.hitY <= 0.45)
      );
      if (directCaptureOnFloor) return directCaptureOnFloor.square;
      return floorSq;
    }

    const legalCapturedPiece = hitPieces.find((p) => captureSet.has(p.square));
    if (legalCapturedPiece) return legalCapturedPiece.square;
  }

  if (floorSq && floorPieceColor === allowedColor) {
    return floorSq;
  }

  const friendlyHit = hitPieces.find((p) => p.color === allowedColor);
  if (friendlyHit) {
    return friendlyHit.square;
  }

  if (floorSq) {
    return floorSq;
  }

  return hitPieces[0]?.square ?? null;
}
