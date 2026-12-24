import React, { useEffect, useMemo, useState } from 'react';
import { Chess, type PieceSymbol, type Square } from 'chess.js';
import type { ChessColor } from '../shared/types';
import { getLegalMovesForSquare } from '../shared/chessEngine';
import {
  getCastlingRookShortcuts,
  resolveSelectedMoveTarget,
} from '../shared/chessInteractionHelpers';
import type { EndgameBoardOverlay } from '../shared/endgameGeometry';
import { ChessPieceSvg } from './ChessPieceSvg';

interface ChessBoardProps {
  fen: string;
  orientation: ChessColor;
  canInteract: boolean;
  playerColor: ChessColor | null;
  lastMove?: { from: string; to: string } | null;
  showMoveGuides?: boolean;
  threatSquares?: string[];
  lessonTargets?: string[];
  hintMove?: { from: string; to: string } | null;
  endgameOverlay?: EndgameBoardOverlay | null;
  promoteLabel?: string;
  cancelLabel?: string;
  onMove: (uci: string) => void;
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'] as const;
const PROMO_PIECES: PieceSymbol[] = ['q', 'r', 'b', 'n'];

function squareToBoardCoords(sq: string, orientation: ChessColor): { x: number; y: number } | null {
  if (sq.length < 2) return null;
  const fileIdx = FILES.indexOf(sq[0] as (typeof FILES)[number]);
  const rankIdx = RANKS.indexOf(sq[1] as (typeof RANKS)[number]);
  if (fileIdx === -1 || rankIdx === -1) return null;
  const visualCol = orientation === 'w' ? fileIdx : 7 - fileIdx;
  const visualRow = orientation === 'w' ? rankIdx : 7 - rankIdx;
  return {
    x: visualCol * 100 + 50,
    y: visualRow * 100 + 50,
  };
}

export const ChessBoard: React.FC<ChessBoardProps> = ({
  fen,
  orientation,
  canInteract,
  playerColor,
  lastMove,
  showMoveGuides = true,
  threatSquares = [],
  lessonTargets = [],
  hintMove = null,
  endgameOverlay = null,
  promoteLabel = 'Promote Pawn',
  cancelLabel = 'Cancel',
  onMove,
}) => {
  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<{
    from: Square;
    to: Square;
    color: ChessColor;
  } | null>(null);

  // Clear selection whenever FEN changes
  useEffect(() => {
    setSelectedSquare(null);
    setPendingPromotion(null);
  }, [fen]);

  const parsed = useMemo(() => {
    const chess = new Chess(fen);
    const board = chess.board();
    const turn = chess.turn() as ChessColor;
    const inCheck = chess.inCheck();
    let checkKingSquare: Square | null = null;
    if (inCheck) {
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const cell = board[r][c];
          if (cell && cell.type === 'k' && cell.color === turn) {
            checkKingSquare = cell.square;
          }
        }
      }
    }
    return { board, turn, checkKingSquare };
  }, [fen]);

  const legalMovesFromSelected = useMemo(() => {
    if (!selectedSquare || !canInteract) return [];
    return getLegalMovesForSquare(fen, selectedSquare);
  }, [fen, selectedSquare, canInteract]);

  const targetSquaresMap = useMemo(() => {
    const map = new Map<string, { isCapture: boolean; isPromotion: boolean }>();
    for (const m of legalMovesFromSelected) {
      map.set(m.to, {
        isCapture: Boolean(m.captured),
        isPromotion: Boolean(m.promotion),
      });
    }
    for (const shortcut of getCastlingRookShortcuts(legalMovesFromSelected)) {
      if (!map.has(shortcut.rookSquare)) {
        map.set(shortcut.rookSquare, { isCapture: true, isPromotion: false });
      }
    }
    return map;
  }, [legalMovesFromSelected]);

  const threatSet = useMemo(() => new Set(threatSquares), [threatSquares]);
  const lessonTargetSet = useMemo(() => new Set(lessonTargets), [lessonTargets]);
  const sealedSquareSet = useMemo(
    () => new Set(endgameOverlay?.sealedSquares ?? []),
    [endgameOverlay]
  );

  const hintArrow = useMemo(() => {
    if (!hintMove) return null;
    const start = squareToBoardCoords(hintMove.from, orientation);
    const end = squareToBoardCoords(hintMove.to, orientation);
    if (!start || !end) return null;
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const len = Math.hypot(dx, dy);
    if (len < 1) return null;
    const shorten = 22;
    return {
      x1: start.x,
      y1: start.y,
      x2: end.x - (dx / len) * shorten,
      y2: end.y - (dy / len) * shorten,
    };
  }, [hintMove, orientation]);

  const endgameArrows = useMemo(() => {
    if (!endgameOverlay || endgameOverlay.arrows.length === 0) return [];
    return endgameOverlay.arrows
      .map((arrow) => {
        const start = squareToBoardCoords(arrow.from, orientation);
        const end = squareToBoardCoords(arrow.to, orientation);
        if (!start || !end) return null;
        const dx = end.x - start.x;
        const dy = end.y - start.y;
        const len = Math.hypot(dx, dy);
        if (len < 1) return null;
        const shorten = 24;
        return {
          key: `${arrow.from}-${arrow.to}-${arrow.kind}`,
          kind: arrow.kind,
          x1: start.x,
          y1: start.y,
          x2: end.x - (dx / len) * shorten,
          y2: end.y - (dy / len) * shorten,
        };
      })
      .filter((a): a is NonNullable<typeof a> => a !== null);
  }, [endgameOverlay, orientation]);

  const rows = orientation === 'w' ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0];
  const cols = orientation === 'w' ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0];

  const handleSquareClick = (sq: Square) => {
    if (!canInteract) return;

    if (selectedSquare) {
      const resolved = resolveSelectedMoveTarget(selectedSquare, sq, legalMovesFromSelected);
      if (resolved) {
        if (resolved.kind === 'promotion') {
          setPendingPromotion({
            from: resolved.from as Square,
            to: resolved.to as Square,
            color: parsed.turn,
          });
        } else {
          onMove(resolved.uci);
          setSelectedSquare(null);
        }
        return;
      }
    }

    const r = 8 - Number(sq[1]);
    const c = FILES.indexOf(sq[0] as (typeof FILES)[number]);
    const piece = parsed.board[r]?.[c];
    if (
      piece &&
      piece.color === parsed.turn &&
      (playerColor === null || piece.color === playerColor)
    ) {
      setSelectedSquare((prev) => (prev === sq ? null : sq));
    } else {
      setSelectedSquare(null);
    }
  };

  const handleDrop = (e: React.DragEvent, targetSq: Square) => {
    e.preventDefault();
    if (!canInteract) return;
    const fromSq = e.dataTransfer.getData('text/plain') as Square;
    if (!fromSq || fromSq === targetSq) return;

    const moves = getLegalMovesForSquare(fen, fromSq);
    const resolved = resolveSelectedMoveTarget(fromSq, targetSq, moves);
    if (!resolved) {
      setSelectedSquare(null);
      return;
    }
    if (resolved.kind === 'promotion') {
      setPendingPromotion({
        from: resolved.from as Square,
        to: resolved.to as Square,
        color: parsed.turn,
      });
    } else {
      onMove(resolved.uci);
      setSelectedSquare(null);
    }
  };

  const choosePromotion = (piece: PieceSymbol) => {
    if (!pendingPromotion) return;
    onMove(`${pendingPromotion.from}${pendingPromotion.to}${piece}`);
    setPendingPromotion(null);
    setSelectedSquare(null);
  };

  return (
    <div className="relative aspect-square w-full h-full select-none rounded-lg overflow-hidden border-2 border-[#D6C2A3] bg-[#B58863]">
      <div className="grid grid-cols-8 grid-rows-8 w-full h-full">
        {rows.map((r, visualRow) =>
          cols.map((c, visualCol) => {
            const sq = `${FILES[c]}${RANKS[r]}` as Square;
            const isLight = (r + c) % 2 === 0;
            const cell = parsed.board[r][c];
            const isSelected = selectedSquare === sq;
            const isLast = lastMove?.from === sq || lastMove?.to === sq;
            const targetInfo = targetSquaresMap.get(sq);
            const isCheckedKing = parsed.checkKingSquare === sq;
            const isStalemateKing =
              endgameOverlay?.kingKind === 'stalemate' && endgameOverlay.kingSquare === sq;
            const isSealedEscape = sealedSquareSet.has(sq);
            const isThreatened = threatSet.has(sq);
            const isLessonTarget = lessonTargetSet.has(sq);

            // Lichess warm maple & walnut classic wood palette
            let bgColor = isLight ? '#F0D9B5' : '#B58863';
            if (isSelected) {
              bgColor = isLight ? '#DCE27C' : '#B2BA4E';
            } else if (isLast) {
              bgColor = isLight ? '#E8E38B' : '#C8BD53';
            }

            const coordColor = isLight ? '#9E7452' : '#F0D9B5';
            const canDrag =
              canInteract &&
              Boolean(cell) &&
              cell!.color === parsed.turn &&
              (playerColor === null || cell!.color === playerColor);

            return (
              <button
                key={sq}
                type="button"
                onClick={() => handleSquareClick(sq)}
                onDragOver={(e) => {
                  if (canInteract) e.preventDefault();
                }}
                onDrop={(e) => handleDrop(e, sq)}
                style={{ backgroundColor: bgColor }}
                aria-label={`Square ${sq}${cell ? ` ${cell.color === 'w' ? 'White' : 'Black'} ${cell.type}` : ''}`}
                className="relative w-full h-full flex items-center justify-center p-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#3B7A57]"
              >
                {/* Check king radial halo */}
                {isCheckedKing && (
                  <span
                    className="pointer-events-none absolute inset-0"
                    style={{
                      background:
                        'radial-gradient(circle, rgba(194,59,51,0.88) 0%, rgba(194,59,51,0.48) 52%, rgba(194,59,51,0) 78%)',
                    }}
                  />
                )}

                {/* Stalemate king amber halo */}
                {isStalemateKing && !isCheckedKing && (
                  <span
                    className="pointer-events-none absolute inset-0"
                    style={{
                      background:
                        'radial-gradient(circle, rgba(245,158,11,0.82) 0%, rgba(217,119,6,0.42) 55%, rgba(217,119,6,0) 80%)',
                    }}
                  />
                )}

                {/* Sealed escape square overlay */}
                {isSealedEscape && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-[#E11D48]/24 border border-[#E11D48]/50"
                  />
                )}

                {/* Beginner Assist: Attacked Friendly Piece Corner Ring */}
                {isThreatened && !isCheckedKing && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-[3px] rounded-md border-2 border-[#C23B33]/80"
                  />
                )}

                {/* Interactive Rules Target Highlight */}
                {isLessonTarget && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-[6%] rounded-full border-[3px] border-[#3B7A57] bg-[#3B7A57]/12 z-10"
                  />
                )}

                {/* Rank coordinate on left column */}
                {visualCol === 0 && (
                  <span
                    style={{ color: coordColor }}
                    className="pointer-events-none absolute top-[2px] left-[3px] text-[10px] sm:text-[11px] font-semibold leading-none tabular-nums"
                  >
                    {RANKS[r]}
                  </span>
                )}

                {/* File coordinate on bottom row */}
                {visualRow === 7 && (
                  <span
                    style={{ color: coordColor }}
                    className="pointer-events-none absolute bottom-[2px] right-[3px] text-[10px] sm:text-[11px] font-semibold leading-none"
                  >
                    {FILES[c]}
                  </span>
                )}

                {/* Chess piece */}
                {cell && (
                  <div
                    draggable={canDrag}
                    onDragStart={(e) => {
                      if (!canDrag) {
                        e.preventDefault();
                        return;
                      }
                      e.dataTransfer.setData('text/plain', sq);
                      setSelectedSquare(sq);
                    }}
                    className={`relative z-20 w-[86%] h-[86%] drop-shadow-[0_1px_1.5px_rgba(31,29,26,0.28)] transition-transform duration-150 ${
                      canDrag ? 'cursor-grab active:cursor-grabbing hover:scale-[1.04]' : 'cursor-default'
                    }`}
                  >
                    <ChessPieceSvg type={cell.type} color={cell.color} />
                  </div>
                )}

                {/* Legal target indicator (toggleable via Move Guides) */}
                {showMoveGuides && targetInfo && !targetInfo.isCapture && (
                  <span className="pointer-events-none absolute z-30 w-[26%] h-[26%] rounded-full bg-[#1F1D1A]/24" />
                )}
                {showMoveGuides && targetInfo && targetInfo.isCapture && (
                  <span className="pointer-events-none absolute z-30 inset-[6%] rounded-full border-[4px] border-[#1F1D1A]/24" />
                )}
              </button>
            );
          })
        )}
      </div>

      {/* Endgame Killing & Escape-Cutoff Arrows */}
      {endgameArrows.length > 0 && (
        <svg
          viewBox="0 0 800 800"
          className="pointer-events-none absolute inset-0 w-full h-full z-30"
          aria-hidden="true"
        >
          <defs>
            <marker
              id="chess-pro-mate-arrow"
              markerWidth="4.2"
              markerHeight="4.2"
              refX="2.4"
              refY="2.1"
              orient="auto"
            >
              <polygon points="0 0, 4.2 2.1, 0 4.2" fill="#E11D48" fillOpacity="0.92" />
            </marker>
            <marker
              id="chess-pro-cutoff-arrow"
              markerWidth="4.2"
              markerHeight="4.2"
              refX="2.4"
              refY="2.1"
              orient="auto"
            >
              <polygon points="0 0, 4.2 2.1, 0 4.2" fill="#D97706" fillOpacity="0.88" />
            </marker>
          </defs>
          {endgameArrows.map((arrow) => (
            <line
              key={arrow.key}
              x1={arrow.x1}
              y1={arrow.y1}
              x2={arrow.x2}
              y2={arrow.y2}
              stroke={arrow.kind === 'checkmate' ? '#E11D48' : '#D97706'}
              strokeOpacity={arrow.kind === 'checkmate' ? '0.9' : '0.82'}
              strokeWidth={arrow.kind === 'checkmate' ? '18' : '14'}
              strokeLinecap="round"
              markerEnd={
                arrow.kind === 'checkmate'
                  ? 'url(#chess-pro-mate-arrow)'
                  : 'url(#chess-pro-cutoff-arrow)'
              }
            />
          ))}
        </svg>
      )}

      {/* Coach / Lesson Hint Arrow Overlay */}
      {hintArrow && (
        <svg
          viewBox="0 0 800 800"
          className="pointer-events-none absolute inset-0 w-full h-full z-30"
          aria-hidden="true"
        >
          <defs>
            <marker
              id="chess-pro-hint-arrow"
              markerWidth="4.2"
              markerHeight="4.2"
              refX="2.4"
              refY="2.1"
              orient="auto"
            >
              <polygon points="0 0, 4.2 2.1, 0 4.2" fill="#3B7A57" fillOpacity="0.88" />
            </marker>
          </defs>
          <line
            x1={hintArrow.x1}
            y1={hintArrow.y1}
            x2={hintArrow.x2}
            y2={hintArrow.y2}
            stroke="#3B7A57"
            strokeOpacity="0.85"
            strokeWidth="18"
            strokeLinecap="round"
            markerEnd="url(#chess-pro-hint-arrow)"
          />
        </svg>
      )}

      {/* Inline Pawn Promotion Picker (no board backdrop mask) */}
      {pendingPromotion && (
        <div
          onClick={() => setPendingPromotion(null)}
          className="absolute inset-0 z-40 bg-transparent flex items-center justify-center p-4"
          role="dialog"
          aria-label={promoteLabel}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-xl border border-[#D8CEBD] shadow-[0_18px_48px_rgba(30,21,19,0.26)] p-4 flex flex-col gap-3"
          >
            <div className="text-sm font-semibold text-[#1F1D1A] text-center">{promoteLabel}</div>
            <div className="flex items-center gap-2">
              {PROMO_PIECES.map((piece) => (
                <button
                  key={piece}
                  type="button"
                  onClick={() => choosePromotion(piece)}
                  className="w-14 h-14 rounded-lg bg-[#F4F2EE] hover:bg-[#F0D9B5] border border-[#E4E0D8] p-1.5 transition-colors flex items-center justify-center"
                >
                  <ChessPieceSvg type={piece} color={pendingPromotion.color} />
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setPendingPromotion(null)}
              className="text-xs font-medium text-[#666057] hover:text-[#1F1D1A] py-1"
            >
              {cancelLabel}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
