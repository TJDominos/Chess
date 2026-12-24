import * as THREE from 'three';
import { Chess } from 'chess.js';
import type { ChessColor } from '../shared/types';
import type { PieceTypeKey } from './chessPieces3D';
import {
  CAPTURED_PIECE_SCALE,
  computeCapturedLists,
  getCapturedSlotPosition,
} from './capturedTrayLayout';
import type { BoardSceneRig } from './boardSceneBuilder';
import {
  buildHintArrow3D,
  FILES,
  RANKS,
  squareToWorld,
  type PieceCaptureAnim,
  type PieceEntry,
  type PieceMoveAnim,
  type ScenePropsSnapshot,
} from './boardSceneHelpers';

export interface BoardSyncController {
  syncOverlays: (force?: boolean) => void;
  syncBoardPieces: () => void;
  getActiveHitboxes: () => THREE.Mesh[];
  getPieceColorAt: (square: string) => ChessColor | null;
  moveAnims: PieceMoveAnim[];
  captureAnims: PieceCaptureAnim[];
  dispose: () => void;
}

export function createBoardSyncHandlers(
  rig: BoardSceneRig,
  getProps: () => ScenePropsSnapshot,
  requestRender: () => void
): BoardSyncController {
  const {
    materials,
    pieceCache,
    overlayGroup,
    piecesGroup,
    capturedGroup,
    sqPlaneGeo,
    legalDotGeo,
    ringGeo,
    checkRingGeo,
    enableShadows,
  } = rig;

  const pieceMap = new Map<string, PieceEntry>();
  let activeHitboxes: THREE.Mesh[] = [];
  let prevFen = '';
  let lastOverlayKey = '';
  let lastHintMeshGeos: THREE.BufferGeometry[] = [];

  const moveAnims: PieceMoveAnim[] = [];
  const captureAnims: PieceCaptureAnim[] = [];

  const rebuildCapturedTrayPieces = (
    capturedLists: { w: PieceTypeKey[]; b: PieceTypeKey[] },
    skipSlot?: { color: ChessColor; index: number } | null
  ) => {
    while (capturedGroup.children.length > 0) {
      capturedGroup.remove(capturedGroup.children[0]);
    }

    for (const side of ['w', 'b'] as const) {
      const list = capturedLists[side];
      for (let i = 0; i < list.length; i++) {
        if (skipSlot && skipSlot.color === side && skipSlot.index === i) {
          continue;
        }
        const built = pieceCache.buildPiece(list[i], side, materials, enableShadows);
        built.group.remove(built.hitbox);
        built.group.scale.setScalar(CAPTURED_PIECE_SCALE);
        built.group.position.copy(getCapturedSlotPosition(side, i, list.length));
        capturedGroup.add(built.group);
      }
    }
  };

  const rebuildHitboxList = () => {
    const next: THREE.Mesh[] = [];
    for (const [sq, entry] of pieceMap.entries()) {
      entry.hitbox.userData.square = sq;
      entry.hitbox.userData.pieceColor = entry.color;
      next.push(entry.hitbox);
    }
    activeHitboxes = next;
  };

  const syncOverlays = (force = false) => {
    const snap = getProps();
    const endgameKey = snap.endgameOverlay
      ? `${snap.endgameOverlay.kingKind ?? ''}:${snap.endgameOverlay.kingSquare ?? ''}:${snap.endgameOverlay.sealedSquares.join(',')}:${snap.endgameOverlay.arrows.map((a) => `${a.from}-${a.to}-${a.kind}`).join(',')}`
      : '';
    const key = [
      snap.lastMove ? `${snap.lastMove.from}-${snap.lastMove.to}` : '',
      snap.selectedSquare ?? '',
      snap.checkedKingSquare ?? '',
      snap.showMoveGuides ? '1' : '0',
      snap.threatSquares.join(','),
      snap.lessonTargets.join(','),
      snap.legalTargets.map((t) => `${t.to}${t.isCapture ? 'x' : ''}`).join(','),
      snap.hintMove ? `${snap.hintMove.from}-${snap.hintMove.to}` : '',
      endgameKey,
    ].join('|');

    if (!force && key === lastOverlayKey) return;
    lastOverlayKey = key;

    while (overlayGroup.children.length > 0) {
      overlayGroup.remove(overlayGroup.children[0]);
    }
    for (const g of lastHintMeshGeos) g.dispose();
    lastHintMeshGeos = [];

    if (snap.lastMove) {
      for (const sq of [snap.lastMove.from, snap.lastMove.to]) {
        const m = new THREE.Mesh(sqPlaneGeo, materials.lastMoveHighlightMaterial);
        const p = squareToWorld(sq);
        m.position.set(p.x, 0.015, p.z);
        overlayGroup.add(m);
      }
    }

    if (snap.selectedSquare) {
      const p = squareToWorld(snap.selectedSquare);
      const m = new THREE.Mesh(sqPlaneGeo, materials.selectedHighlightMaterial);
      m.position.set(p.x, 0.018, p.z);
      overlayGroup.add(m);

      const selRing = new THREE.Mesh(ringGeo, materials.selectedRingMaterial);
      selRing.position.set(p.x, 0.042, p.z);
      overlayGroup.add(selRing);
    }

    if (snap.checkedKingSquare) {
      const ring = new THREE.Mesh(checkRingGeo, materials.checkRingMaterial);
      const p = squareToWorld(snap.checkedKingSquare);
      ring.position.set(p.x, 0.048, p.z);
      overlayGroup.add(ring);
    }

    for (const sq of snap.threatSquares) {
      if (sq === snap.checkedKingSquare) continue;
      const ring = new THREE.Mesh(ringGeo, materials.threatRingMaterial);
      const p = squareToWorld(sq);
      ring.position.set(p.x, 0.036, p.z);
      overlayGroup.add(ring);
    }

    for (const sq of snap.lessonTargets) {
      const ring = new THREE.Mesh(ringGeo, materials.lessonTargetMaterial);
      const p = squareToWorld(sq);
      ring.position.set(p.x, 0.04, p.z);
      overlayGroup.add(ring);
    }

    if (snap.showMoveGuides) {
      for (const target of snap.legalTargets) {
        const p = squareToWorld(target.to);
        if (target.isCapture) {
          const ring = new THREE.Mesh(ringGeo, materials.legalCaptureRingMaterial);
          ring.position.set(p.x, 0.046, p.z);
          overlayGroup.add(ring);
        } else {
          const dot = new THREE.Mesh(legalDotGeo, materials.legalDotMaterial);
          dot.position.set(p.x, 0.026, p.z);
          overlayGroup.add(dot);
        }
      }
    }

    if (snap.hintMove) {
      overlayGroup.add(
        buildHintArrow3D(
          snap.hintMove.from,
          snap.hintMove.to,
          materials.hintArrowMaterial,
          lastHintMeshGeos
        )
      );
    }

    if (snap.endgameOverlay) {
      const { kingSquare, kingKind, sealedSquares, arrows } = snap.endgameOverlay;
      for (const sq of sealedSquares) {
        const tile = new THREE.Mesh(sqPlaneGeo, materials.sealedSquareMaterial);
        const p = squareToWorld(sq);
        tile.position.set(p.x, 0.021, p.z);
        overlayGroup.add(tile);
      }

      if (kingKind === 'stalemate' && kingSquare) {
        const ring = new THREE.Mesh(checkRingGeo, materials.stalemateRingMaterial);
        const p = squareToWorld(kingSquare);
        ring.position.set(p.x, 0.052, p.z);
        ring.scale.set(1.07, 1.07, 1.07);
        overlayGroup.add(ring);
      }

      for (const arrow of arrows) {
        const isMate = arrow.kind === 'checkmate';
        overlayGroup.add(
          buildHintArrow3D(
            arrow.from,
            arrow.to,
            isMate ? materials.checkmateArrowMaterial : materials.cutoffArrowMaterial,
            lastHintMeshGeos,
            isMate ? 0.23 : 0.17
          )
        );
      }
    }

    for (const [sq, entry] of pieceMap.entries()) {
      const isAnimating = moveAnims.some((a) => a.group === entry.group);
      if (!isAnimating) {
        entry.group.position.y = sq === snap.selectedSquare ? 0.18 : 0;
      }
    }

    requestRender();
  };

  const syncBoardPieces = () => {
    const snap = getProps();
    const nextChess = new Chess();
    try {
      nextChess.load(snap.fen);
    } catch {
      // fallback to initial
    }

    const desired = new Map<string, { type: PieceTypeKey; color: ChessColor; key: string }>();
    const board = nextChess.board();
    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        const cell = board[r][f];
        if (cell) {
          const sq = `${FILES[f]}${RANKS[r]}`;
          desired.set(sq, {
            type: cell.type as PieceTypeKey,
            color: cell.color as ChessColor,
            key: `${cell.color}${cell.type}`,
          });
        }
      }
    }

    const now = performance.now();
    const capturedLists = computeCapturedLists(nextChess);

    for (let i = captureAnims.length - 1; i >= 0; i--) {
      const cap = captureAnims[i];
      piecesGroup.remove(cap.group);
      captureAnims.splice(i, 1);
    }

    const lm = snap.lastMove;
    const canAnimateLastMove =
      prevFen !== '' &&
      prevFen !== snap.fen &&
      lm !== null &&
      pieceMap.has(lm.from) &&
      desired.has(lm.to);

    let flyingCapturedSlot: { color: ChessColor; index: number } | null = null;

    const launchCapturedToTray = (victim: {
      group: THREE.Group;
      hitbox: THREE.Mesh;
      type: PieceTypeKey;
      color: ChessColor;
    }) => {
      victim.group.remove(victim.hitbox);
      const list = capturedLists[victim.color];
      const slotIdx = !flyingCapturedSlot ? list.lastIndexOf(victim.type) : -1;
      if (slotIdx >= 0) {
        flyingCapturedSlot = { color: victim.color, index: slotIdx };
        const endPos = getCapturedSlotPosition(victim.color, slotIdx, list.length);
        captureAnims.push({
          group: victim.group,
          startPos: victim.group.position.clone(),
          endPos,
          arcHeight: 1.35,
          targetScale: CAPTURED_PIECE_SCALE,
          keepOnTray: true,
          startTime: now,
          durationMs: 240,
        });
      } else {
        const fallbackEnd = victim.group.position.clone();
        fallbackEnd.y += 0.45;
        captureAnims.push({
          group: victim.group,
          startPos: victim.group.position.clone(),
          endPos: fallbackEnd,
          arcHeight: 0.25,
          targetScale: 0.01,
          keepOnTray: false,
          startTime: now,
          durationMs: 220,
        });
      }
    };

    if (canAnimateLastMove && lm) {
      const mover = pieceMap.get(lm.from)!;
      const destSpec = desired.get(lm.to)!;

      const victim = pieceMap.get(lm.to);
      if (victim) {
        pieceMap.delete(lm.to);
        launchCapturedToTray(victim);
      }

      pieceMap.delete(lm.from);

      let movingGroup = mover.group;
      let movingHitbox = mover.hitbox;
      if (mover.key !== destSpec.key) {
        piecesGroup.remove(mover.group);
        const built = pieceCache.buildPiece(destSpec.type, destSpec.color, materials, enableShadows);
        movingGroup = built.group;
        movingHitbox = built.hitbox;
        movingGroup.position.copy(squareToWorld(lm.from));
        piecesGroup.add(movingGroup);
      }

      pieceMap.set(lm.to, {
        group: movingGroup,
        hitbox: movingHitbox,
        key: destSpec.key,
        type: destSpec.type,
        color: destSpec.color,
      });

      const fromPos = movingGroup.position.clone();
      const toPos = squareToWorld(lm.to);
      const isKnight = destSpec.type === 'n';
      moveAnims.push({
        group: movingGroup,
        from: fromPos,
        to: toPos,
        arcHeight: isKnight ? 1.25 : 0.44,
        startTime: now,
        durationMs: isKnight ? 195 : 150,
      });

      const castlingRookMoves: Record<string, [string, string]> = {
        e1g1: ['h1', 'f1'],
        e1c1: ['a1', 'd1'],
        e8g8: ['h8', 'f8'],
        e8c8: ['a8', 'd8'],
      };
      const rookPair = castlingRookMoves[`${lm.from}${lm.to}`];
      if (rookPair && destSpec.type === 'k') {
        const [rFrom, rTo] = rookPair;
        const rookEntry = pieceMap.get(rFrom);
        const desiredRook = desired.get(rTo);
        if (rookEntry && desiredRook && rookEntry.key === desiredRook.key) {
          pieceMap.delete(rFrom);
          pieceMap.set(rTo, rookEntry);
          moveAnims.push({
            group: rookEntry.group,
            from: rookEntry.group.position.clone(),
            to: squareToWorld(rTo),
            arcHeight: 0.34,
            startTime: now,
            durationMs: 170,
          });
        }
      }
    }

    for (const [sq, entry] of Array.from(pieceMap.entries())) {
      const want = desired.get(sq);
      if (!want || want.key !== entry.key) {
        if (canAnimateLastMove && !want) {
          pieceMap.delete(sq);
          launchCapturedToTray(entry);
        } else {
          piecesGroup.remove(entry.group);
          pieceMap.delete(sq);
        }
      }
    }

    for (const [sq, want] of desired.entries()) {
      if (!pieceMap.has(sq)) {
        const built = pieceCache.buildPiece(want.type, want.color, materials, enableShadows);
        built.group.position.copy(squareToWorld(sq));
        piecesGroup.add(built.group);
        pieceMap.set(sq, {
          group: built.group,
          hitbox: built.hitbox,
          key: want.key,
          type: want.type,
          color: want.color,
        });
      }
    }

    rebuildCapturedTrayPieces(capturedLists, flyingCapturedSlot);
    rebuildHitboxList();
    prevFen = snap.fen;
    syncOverlays(true);
    requestRender();
  };

  return {
    syncOverlays,
    syncBoardPieces,
    getActiveHitboxes: () => activeHitboxes,
    getPieceColorAt: (square: string) => pieceMap.get(square)?.color ?? null,
    moveAnims,
    captureAnims,
    dispose: () => {
      for (const g of lastHintMeshGeos) g.dispose();
      lastHintMeshGeos = [];
    },
  };
}
