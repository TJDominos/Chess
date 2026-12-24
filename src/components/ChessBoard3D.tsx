import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type Square } from 'chess.js';
import type { ChessColor } from '../shared/types';
import { FILES, RANKS, type ScenePropsSnapshot } from '../three/boardSceneHelpers';
import {
  mountChessBoardRuntime,
  type ChessBoardRuntimeHandle,
} from '../three/boardRuntimeController';
import {
  getCastlingRookShortcuts,
  resolveSelectedMoveTarget,
} from '../shared/chessInteractionHelpers';
import type { EndgameBoardOverlay } from '../shared/endgameGeometry';
import { ChessPieceSvg } from './ChessPieceSvg';
import { ChessBoard } from './ChessBoard';

interface ChessBoard3DProps {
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
  idlePromptMode?: boolean;
  onIdleBoardClick?: () => void;
  countdownMs?: number;
  countdownLabel?: string;
  promoteLabel?: string;
  cancelLabel?: string;
  onMove: (uci: string) => void;
}

const EMPTY_SQUARES: string[] = [];

const ChessBoard3DInner: React.FC<ChessBoard3DProps> = ({
  fen,
  orientation,
  canInteract,
  playerColor,
  lastMove = null,
  showMoveGuides = true,
  threatSquares = EMPTY_SQUARES,
  lessonTargets = EMPTY_SQUARES,
  hintMove = null,
  endgameOverlay = null,
  idlePromptMode = false,
  onIdleBoardClick,
  countdownMs = 0,
  countdownLabel = 'Match Starting',
  promoteLabel = 'Promote Pawn',
  cancelLabel = 'Cancel',
  onMove,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);
  const [selectedSquare, setSelectedSquare] = useState<string | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<{
    from: string;
    to: string;
    color: ChessColor;
  } | null>(null);

  const countdownActive = countdownMs > 0;
  const countdownNumber = countdownActive
    ? Math.min(3, Math.max(1, Math.ceil(countdownMs / 1000)))
    : 0;
  const effectiveCanInteract = canInteract && !countdownActive;

  const chess = useMemo(() => {
    try {
      return new Chess(fen);
    } catch {
      return new Chess();
    }
  }, [fen]);

  useEffect(() => {
    setSelectedSquare(null);
    setPendingPromotion(null);
  }, [fen, countdownActive]);

  const legalMovesForSelected = useMemo(() => {
    if (!selectedSquare || !effectiveCanInteract || idlePromptMode) return [];
    try {
      return chess.moves({ square: selectedSquare as Square, verbose: true });
    } catch {
      return [];
    }
  }, [chess, selectedSquare, effectiveCanInteract, idlePromptMode]);

  const legalTargets = useMemo(() => {
    const targets: Array<{ to: string; isCapture: boolean }> = legalMovesForSelected.map((m) => ({
      to: m.to,
      isCapture: Boolean(m.captured || m.flags.includes('e')),
    }));
    const seen = new Set<string>(targets.map((t) => t.to));
    for (const shortcut of getCastlingRookShortcuts(legalMovesForSelected)) {
      if (!seen.has(shortcut.rookSquare)) {
        targets.push({ to: shortcut.rookSquare, isCapture: true });
        seen.add(shortcut.rookSquare);
      }
    }
    return targets;
  }, [legalMovesForSelected]);

  const checkedKingSquare = useMemo(() => {
    if (!chess.inCheck()) return null;
    const turn = chess.turn();
    const board = chess.board();
    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        const sq = board[r][f];
        if (sq && sq.type === 'k' && sq.color === turn) {
          return `${FILES[f]}${RANKS[r]}`;
        }
      }
    }
    return null;
  }, [chess]);

  const callbacksRef = useRef({
    onSquareSelect: (_sq: string, _isPointerUpDrag?: boolean) => {},
  });

  callbacksRef.current.onSquareSelect = (sq: string, isPointerUpDrag = false) => {
    if (idlePromptMode) {
      if (!isPointerUpDrag) onIdleBoardClick?.();
      return;
    }
    if (!effectiveCanInteract) return;

    const piece = chess.get(sq as Square);

    if (selectedSquare) {
      if (selectedSquare === sq) {
        if (!isPointerUpDrag) setSelectedSquare(null);
        return;
      }

      const resolved = resolveSelectedMoveTarget(selectedSquare, sq, legalMovesForSelected);
      if (resolved) {
        if (resolved.kind === 'promotion') {
          setPendingPromotion({
            from: resolved.from,
            to: resolved.to,
            color: chess.turn() as ChessColor,
          });
        } else {
          onMove(resolved.uci);
          setSelectedSquare(null);
        }
        return;
      }
    }

    if (isPointerUpDrag) return;

    if (piece && piece.color === chess.turn()) {
      if (playerColor && piece.color !== playerColor) return;
      setSelectedSquare(sq);
    } else {
      setSelectedSquare(null);
    }
  };

  const propsSnapshotRef = useRef<ScenePropsSnapshot>({
    fen,
    orientation,
    canInteract: effectiveCanInteract,
    playerColor,
    lastMove,
    showMoveGuides,
    threatSquares,
    lessonTargets,
    hintMove,
    endgameOverlay,
    idlePromptMode,
    selectedSquare,
    legalTargets,
    checkedKingSquare,
    turn: chess.turn() as ChessColor,
    countdownActive,
  });

  propsSnapshotRef.current = {
    fen,
    orientation,
    canInteract: effectiveCanInteract,
    playerColor,
    lastMove,
    showMoveGuides,
    threatSquares,
    lessonTargets,
    hintMove,
    endgameOverlay,
    idlePromptMode,
    selectedSquare,
    legalTargets,
    checkedKingSquare,
    turn: chess.turn() as ChessColor,
    countdownActive,
  };

  const runtimeRef = useRef<ChessBoardRuntimeHandle | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const handle = mountChessBoardRuntime(
      container,
      () => propsSnapshotRef.current,
      (sq, isPointerUpDrag) => callbacksRef.current.onSquareSelect(sq, isPointerUpDrag)
    );
    if (!handle) {
      setWebglFailed(true);
      return;
    }

    runtimeRef.current = handle;
    return () => {
      runtimeRef.current = null;
      handle.dispose();
    };
  }, []);

  useEffect(() => {
    runtimeRef.current?.syncBoardPieces();
  }, [fen, lastMove?.from, lastMove?.to]);

  const threatKey = threatSquares.join(',');
  const lessonKey = lessonTargets.join(',');
  const endgameOverlayKey = endgameOverlay
    ? `${endgameOverlay.kingKind ?? ''}:${endgameOverlay.kingSquare ?? ''}:${endgameOverlay.sealedSquares.join(',')}:${endgameOverlay.arrows.map((a) => `${a.from}-${a.to}-${a.kind}`).join(',')}`
    : '';

  useEffect(() => {
    runtimeRef.current?.syncOverlays();
  }, [
    selectedSquare,
    legalTargets,
    showMoveGuides,
    threatKey,
    lessonKey,
    checkedKingSquare,
    hintMove?.from,
    hintMove?.to,
    endgameOverlayKey,
    lastMove?.from,
    lastMove?.to,
  ]);

  useEffect(() => {
    runtimeRef.current?.syncCameraTarget();
  }, [orientation]);

  useEffect(() => {
    if (!effectiveCanInteract || idlePromptMode) {
      runtimeRef.current?.clearHover();
    }
  }, [effectiveCanInteract, idlePromptMode]);

  if (webglFailed) {
    return (
      <ChessBoard
        fen={fen}
        orientation={orientation}
        canInteract={effectiveCanInteract && !idlePromptMode}
        playerColor={playerColor}
        lastMove={lastMove}
        showMoveGuides={showMoveGuides}
        threatSquares={threatSquares}
        lessonTargets={lessonTargets}
        hintMove={hintMove}
        endgameOverlay={endgameOverlay}
        promoteLabel={promoteLabel}
        cancelLabel={cancelLabel}
        onMove={onMove}
      />
    );
  }

  return (
    <div className="relative w-full h-full select-none overflow-hidden bg-transparent">
      <div ref={mountRef} className="w-full h-full" />

      {countdownActive && (
        <div
          className="absolute inset-0 bg-transparent flex items-center justify-center p-4 z-20 pointer-events-auto"
          role="status"
          aria-live="assertive"
        >
          <div className="bg-[#2D110C] border-2 border-[#D8B048] rounded-2xl shadow-2xl px-8 py-6 flex flex-col items-center gap-2 min-w-[180px]">
            <span className="text-xs font-semibold uppercase tracking-[0.18em] text-[#F2D388]">
              {countdownLabel}
            </span>
            <span
              key={countdownNumber}
              className="text-6xl font-bold text-[#FBF4E4] leading-none tabular-nums"
            >
              {countdownNumber}
            </span>
          </div>
        </div>
      )}

      {pendingPromotion && (
        <div
          onClick={() => setPendingPromotion(null)}
          className="absolute inset-0 bg-transparent flex items-center justify-center p-4 z-30"
          role="dialog"
          aria-modal="true"
          aria-label={promoteLabel}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-xl border border-[#D8B048] shadow-[0_18px_48px_rgba(30,21,19,0.26)] p-4 flex flex-col items-center gap-3"
          >
            <span className="text-sm font-semibold text-[#1F1D1A]">{promoteLabel}</span>
            <div className="flex items-center gap-2">
              {(['q', 'r', 'b', 'n'] as const).map((promo) => (
                <button
                  key={promo}
                  type="button"
                  onClick={() => {
                    onMove(`${pendingPromotion.from}${pendingPromotion.to}${promo}`);
                    setPendingPromotion(null);
                    setSelectedSquare(null);
                  }}
                  className="w-14 h-14 rounded-lg border border-[#E4E0D8] bg-[#F8ECD7] hover:bg-[#EFE2C6] hover:border-[#6D271C] p-1.5 transition-colors"
                >
                  <ChessPieceSvg type={promo} color={pendingPromotion.color} />
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setPendingPromotion(null)}
              className="text-xs font-medium text-[#666057] hover:text-[#1F1D1A]"
            >
              {cancelLabel}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export const ChessBoard3D = React.memo(ChessBoard3DInner);
