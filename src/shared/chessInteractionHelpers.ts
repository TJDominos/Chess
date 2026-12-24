import { Chess, type Move } from 'chess.js';
import { moveToUci, parseUci } from './chessEngine';
import type { ChessColor, RoomTableSnapshot } from './types';

export interface CastlingRookShortcut {
  rookSquare: string;
  kingTargetSquare: string;
  uci: string;
}

export type ResolvedMoveTarget =
  | { kind: 'move'; uci: string }
  | { kind: 'promotion'; from: string; to: string }
  | null;

export interface DrawDeclinedNotice {
  id: number;
  tableId: string;
  declinedByName: string;
}

export type DrawModalState =
  | { kind: 'incoming_offer'; opponentName: string }
  | { kind: 'outgoing_pending'; opponentName: string }
  | { kind: 'declined_notice'; opponentName: string; noticeId: number }
  | null;

export interface OptimisticMovePreview {
  tableId: string;
  baseFen: string;
  fen: string;
  lastMove: { from: string; to: string };
}

/**
 * Maps legal castling moves for a selected King to the corresponding friendly Rook square
 * so players can castle either by moving the King 2 squares (e1->g1/c1) OR by clicking/dragging
 * the King onto their own Rook (e1->h1/a1).
 */
export function getCastlingRookShortcuts(
  legalMoves: ReadonlyArray<Pick<Move, 'from' | 'to' | 'flags'>>
): CastlingRookShortcut[] {
  const shortcuts: CastlingRookShortcut[] = [];
  for (const m of legalMoves) {
    if (m.flags.includes('k')) {
      const rank = m.from[1];
      if (rank === '1' || rank === '8') {
        shortcuts.push({
          rookSquare: `h${rank}`,
          kingTargetSquare: m.to,
          uci: `${m.from}${m.to}`,
        });
      }
    } else if (m.flags.includes('q')) {
      const rank = m.from[1];
      if (rank === '1' || rank === '8') {
        shortcuts.push({
          rookSquare: `a${rank}`,
          kingTargetSquare: m.to,
          uci: `${m.from}${m.to}`,
        });
      }
    }
  }
  return shortcuts;
}

/**
 * Resolves a clicked or dropped destination square for a currently selected piece,
 * supporting both standard FIDE destinations and King-onto-Rook castling shortcuts.
 */
export function resolveSelectedMoveTarget(
  selectedSquare: string,
  targetSquare: string,
  legalMoves: ReadonlyArray<Pick<Move, 'from' | 'to' | 'flags' | 'promotion'>>
): ResolvedMoveTarget {
  const directMatches = legalMoves.filter((m) => m.to === targetSquare);
  if (directMatches.length > 0) {
    if (directMatches.some((m) => Boolean(m.promotion))) {
      return { kind: 'promotion', from: selectedSquare, to: targetSquare };
    }
    return { kind: 'move', uci: `${selectedSquare}${targetSquare}` };
  }

  const castlingShortcut = getCastlingRookShortcuts(legalMoves).find(
    (s) => s.rookSquare === targetSquare
  );
  if (castlingShortcut) {
    return { kind: 'move', uci: castlingShortcut.uci };
  }

  return null;
}

/**
 * Resolves whether a centered draw modal must be displayed over the chessboard.
 * Whenever non-null, chess moves on the board are blocked until the draw state is handled.
 */
export function resolveDrawModalState(params: {
  showingActiveTable: boolean;
  activeTable: RoomTableSnapshot | null;
  activeRole: 'player' | 'spectator';
  playerColor: ChessColor | null;
  drawDeclinedNotice: DrawDeclinedNotice | null;
}): DrawModalState {
  const { showingActiveTable, activeTable, activeRole, playerColor, drawDeclinedNotice } = params;
  if (
    !showingActiveTable ||
    !activeTable ||
    activeTable.status !== 'active' ||
    activeRole !== 'player' ||
    playerColor === null
  ) {
    return null;
  }

  const oppColor: ChessColor = playerColor === 'w' ? 'b' : 'w';
  const opponentName = activeTable.seats[oppColor].displayName;

  if (activeTable.drawOfferBy !== null && activeTable.drawOfferBy !== playerColor) {
    return { kind: 'incoming_offer', opponentName };
  }

  if (activeTable.drawOfferBy === playerColor) {
    return { kind: 'outgoing_pending', opponentName };
  }

  if (drawDeclinedNotice && drawDeclinedNotice.tableId === activeTable.tableId) {
    return {
      kind: 'declined_notice',
      opponentName: drawDeclinedNotice.declinedByName || opponentName,
      noticeId: drawDeclinedNotice.id,
    };
  }

  return null;
}

export function doesDrawModalBlockMoves(modalState: DrawModalState): boolean {
  return modalState !== null;
}

/**
 * Detects when a human PvP opponent explicitly declines our pending draw offer
 * (`drawOfferBy` cleared while match stays active with unchanged ply count).
 */
export function detectPvpDrawDeclined(
  prevTable: RoomTableSnapshot | null,
  nextTable: RoomTableSnapshot | null,
  playerColor: ChessColor | null
): string | null {
  if (!prevTable || !nextTable || playerColor === null) return null;
  if (prevTable.tableId !== nextTable.tableId) return null;
  if (prevTable.status !== 'active' || nextTable.status !== 'active') return null;
  if (prevTable.drawOfferBy !== playerColor || nextTable.drawOfferBy !== null) return null;
  if (prevTable.history.length !== nextTable.history.length) return null;
  const oppColor: ChessColor = playerColor === 'w' ? 'b' : 'w';
  return nextTable.seats[oppColor].displayName;
}

/**
 * Computes a purely visual-only local preview for an outbound legal move so the 3D piece
 * slides immediately upon click while the authoritative server receipt is in flight.
 * Never mutates authoritative table state and rolls back cleanly if rejected.
 */
export function computeOptimisticMovePreview(
  tableId: string,
  baseFen: string,
  uci: string
): OptimisticMovePreview | null {
  const parsed = parseUci(uci);
  if (!parsed) return null;
  try {
    const chess = new Chess(baseFen);
    const move = chess.move({
      from: parsed.from,
      to: parsed.to,
      promotion: parsed.promotion ?? 'q',
    });
    if (!move) return null;
    const normalized = moveToUci(move);
    return {
      tableId,
      baseFen,
      fen: chess.fen(),
      lastMove: { from: normalized.slice(0, 2), to: normalized.slice(2, 4) },
    };
  } catch {
    return null;
  }
}
