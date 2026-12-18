import * as THREE from 'three';
import type { Chess } from 'chess.js';
import type { ChessColor } from '../shared/types';
import type { ChessMaterialBundle } from './chessMaterials';
import type { PieceTypeKey } from './chessPieces3D';

export const CAPTURED_PIECE_SCALE = 0.62;
export const CAPTURED_TRAY_Z = 5.04;
export const CAPTURED_TRAY_SURFACE_Y = -0.23;

const STARTING_COUNTS: Record<Exclude<PieceTypeKey, 'k'>, number> = {
  q: 1,
  r: 2,
  b: 2,
  n: 2,
  p: 8,
};

const DISPLAY_ORDER: ReadonlyArray<Exclude<PieceTypeKey, 'k'>> = ['q', 'r', 'b', 'n', 'p'];

export interface CapturedTrayLists {
  /** White pieces that have been captured (displayed outside White's South edge, +Z). */
  w: PieceTypeKey[];
  /** Black pieces that have been captured (displayed outside Black's North edge, -Z). */
  b: PieceTypeKey[];
}

/**
 * Computes the sorted list of captured White pieces and captured Black pieces from a Chess position.
 */
export function computeCapturedLists(chess: Chess): CapturedTrayLists {
  const counts: Record<ChessColor, Record<PieceTypeKey, number>> = {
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

  const w: PieceTypeKey[] = [];
  const b: PieceTypeKey[] = [];

  for (const piece of DISPLAY_ORDER) {
    const missingWhite = Math.max(0, STARTING_COUNTS[piece] - counts.w[piece]);
    const missingBlack = Math.max(0, STARTING_COUNTS[piece] - counts.b[piece]);
    for (let i = 0; i < missingWhite; i++) w.push(piece);
    for (let i = 0; i < missingBlack; i++) b.push(piece);
  }

  return { w, b };
}

/**
 * Computes the 3D resting position on the player's own outer capture tray.
 * White's captured pieces line up outside White's baseline (+Z);
 * Black's captured pieces line up outside Black's baseline (-Z).
 */
export function getCapturedSlotPosition(
  color: ChessColor,
  index: number,
  totalCount: number
): THREE.Vector3 {
  const step = totalCount > 1 ? Math.min(0.6, 7.6 / (totalCount - 1)) : 0;
  const startX = -((totalCount - 1) * step) / 2;
  const rawX = startX + index * step;
  const x = color === 'w' ? rawX : -rawX;
  const z = color === 'w' ? CAPTURED_TRAY_Z : -CAPTURED_TRAY_Z;
  return new THREE.Vector3(x, CAPTURED_TRAY_SURFACE_Y, z);
}

/**
 * Builds the pair of carved Mahogany & Champagne-Gold outer captured-piece trays
 * tucked outside North (-Z, Black side) and South (+Z, White side) of the main board plinth.
 */
export function buildCapturedTrays(
  materials: ChessMaterialBundle,
  enableShadows: boolean,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T
): THREE.Group {
  const traysGroup = new THREE.Group();

  const trayBaseGeo = trackGeo(new THREE.BoxGeometry(8.86, 0.14, 0.84));
  const velvetBedGeo = trackGeo(new THREE.BoxGeometry(8.48, 0.016, 0.58));
  const rimLongGeo = trackGeo(new THREE.BoxGeometry(8.56, 0.022, 0.045));
  const rimShortGeo = trackGeo(new THREE.BoxGeometry(0.045, 0.022, 0.67));

  for (const sign of [-1, 1] as const) {
    const zCenter = sign * CAPTURED_TRAY_Z;
    const tray = new THREE.Group();
    tray.position.set(0, 0, zCenter);

    const base = new THREE.Mesh(trayBaseGeo, materials.frameWoodMaterial);
    base.position.y = -0.31;
    base.receiveShadow = enableShadows;
    tray.add(base);

    const bed = new THREE.Mesh(velvetBedGeo, materials.blackCrownVelvetMaterial);
    bed.position.y = -0.238;
    bed.receiveShadow = enableShadows;
    tray.add(bed);

    for (const rz of [-0.312, 0.312]) {
      const rail = new THREE.Mesh(rimLongGeo, materials.frameAccentMaterial);
      rail.position.set(0, -0.232, rz);
      tray.add(rail);
    }
    for (const rx of [-4.26, 4.26]) {
      const rail = new THREE.Mesh(rimShortGeo, materials.frameAccentMaterial);
      rail.position.set(rx, -0.232, 0);
      tray.add(rail);
    }

    traysGroup.add(tray);
  }

  return traysGroup;
}
