import * as THREE from 'three';
import type { EndgameBoardOverlay } from '../shared/endgameGeometry';
import type { ChessColor } from '../shared/types';
import type { PieceTypeKey } from './chessPieces3D';

export const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
export const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'] as const;
export const CAMERA_TARGET_Y = 0.14;

export const BOARD_BOUNDS_CORNERS: ReadonlyArray<[number, number, number]> = [
  [-4.55, -0.38, -5.48],
  [4.55, -0.38, -5.48],
  [-4.55, -0.38, 5.48],
  [4.55, -0.38, 5.48],
  [-4.46, 0.52, -5.46],
  [4.46, 0.52, -5.46],
  [-4.46, 0.52, 5.46],
  [4.46, 0.52, 5.46],
  [-4.55, 0.04, -4.55],
  [4.55, 0.04, -4.55],
  [-4.55, 0.04, 4.55],
  [4.55, 0.04, 4.55],
  [-3.82, 1.62, -3.82],
  [3.82, 1.62, -3.82],
  [-3.82, 1.62, 3.82],
  [3.82, 1.62, 3.82],
];

export interface PieceEntry {
  group: THREE.Group;
  hitbox: THREE.Mesh;
  key: string;
  type: PieceTypeKey;
  color: ChessColor;
}

export interface PieceMoveAnim {
  group: THREE.Group;
  from: THREE.Vector3;
  to: THREE.Vector3;
  arcHeight: number;
  startTime: number;
  durationMs: number;
}

export interface PieceCaptureAnim {
  group: THREE.Group;
  startPos: THREE.Vector3;
  endPos: THREE.Vector3;
  arcHeight: number;
  targetScale: number;
  keepOnTray: boolean;
  startTime: number;
  durationMs: number;
}

export interface CameraLerpAnim {
  startPos: THREE.Vector3;
  endPos: THREE.Vector3;
  startTime: number;
  durationMs: number;
}

export interface ScenePropsSnapshot {
  fen: string;
  orientation: ChessColor;
  canInteract: boolean;
  playerColor: ChessColor | null;
  lastMove: { from: string; to: string } | null;
  showMoveGuides: boolean;
  threatSquares: string[];
  lessonTargets: string[];
  hintMove: { from: string; to: string } | null;
  endgameOverlay: EndgameBoardOverlay | null;
  idlePromptMode: boolean;
  selectedSquare: string | null;
  legalTargets: Array<{ to: string; isCapture: boolean }>;
  checkedKingSquare: string | null;
  turn: ChessColor;
  countdownActive: boolean;
}

export function squareToWorld(sq: string): THREE.Vector3 {
  const file = sq.charCodeAt(0) - 97; // a=0 .. h=7
  const rankIdx = 8 - parseInt(sq[1], 10); // 8->0 .. 1->7
  return new THREE.Vector3(file - 3.5, 0, rankIdx - 3.5);
}

export function detectSoftwareWebGL(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
    const isSoft = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererStr);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return isSoft;
  } catch {
    return true;
  }
}

export function computeIsMobile25D(containerWidth: number): boolean {
  return window.innerWidth < 1024 || containerWidth < 520;
}

/**
 * Analytically solves exact locked camera distance so 100% of the board frame
 * and tallest pieces fill the viewport tightly with zero clipping.
 */
export function getLockedCameraPosition(
  orientation: ChessColor,
  isMobile25D: boolean,
  fovDeg: number,
  aspect: number
): THREE.Vector3 {
  const dirZ = orientation === 'w' ? 1 : -1;
  const viewDir = isMobile25D
    ? new THREE.Vector3(0, 0.946, dirZ * 0.324).normalize()
    : new THREE.Vector3(0, 0.852, dirZ * 0.524).normalize();

  const fwd = viewDir.clone().negate();
  const worldUp = new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3().crossVectors(fwd, worldUp).normalize();
  const up = new THREE.Vector3().crossVectors(right, fwd).normalize();

  const tanV = Math.tan(THREE.MathUtils.degToRad(fovDeg) * 0.5);
  const tanH = tanV * Math.max(0.5, aspect);
  const fillRatio = isMobile25D ? 1.015 : 0.975;

  let minDist = 10.2;
  const rel = new THREE.Vector3();
  for (const [cx, cy, cz] of BOARD_BOUNDS_CORNERS) {
    rel.set(cx, cy - CAMERA_TARGET_Y, cz);
    const rx = Math.abs(rel.dot(right));
    const ry = Math.abs(rel.dot(up));
    const rz = rel.dot(fwd);
    const reqX = rx / (tanH * fillRatio) - rz;
    const reqY = ry / (tanV * fillRatio) - rz;
    minDist = Math.max(minDist, reqX, reqY);
  }

  return new THREE.Vector3(0, CAMERA_TARGET_Y, 0).addScaledVector(viewDir, minDist);
}

export function buildHintArrow3D(
  fromSq: string,
  toSq: string,
  hintMaterial: THREE.Material,
  outGeos: THREE.BufferGeometry[],
  arrowY = 0.17
): THREE.Group {
  const fromPos = squareToWorld(fromSq);
  const toPos = squareToWorld(toSq);
  const dir = new THREE.Vector3().subVectors(toPos, fromPos);
  const dist = dir.length();
  const arrowGroup = new THREE.Group();
  if (dist < 0.1) return arrowGroup;

  const shaftLen = Math.max(0.2, dist - 0.42);
  const shaftGeo = new THREE.BoxGeometry(0.14, 0.045, shaftLen);
  const headGeo = new THREE.ConeGeometry(0.21, 0.36, 4);
  headGeo.rotateX(Math.PI / 2);
  headGeo.rotateZ(Math.PI / 4);
  outGeos.push(shaftGeo, headGeo);

  const shaft = new THREE.Mesh(shaftGeo, hintMaterial);
  shaft.position.set(0, 0, shaftLen / 2);
  arrowGroup.add(shaft);

  const head = new THREE.Mesh(headGeo, hintMaterial);
  head.position.set(0, 0, shaftLen + 0.16);
  arrowGroup.add(head);

  arrowGroup.position.set(fromPos.x, arrowY, fromPos.z);
  arrowGroup.rotation.y = Math.atan2(dir.x, dir.z);
  return arrowGroup;
}
