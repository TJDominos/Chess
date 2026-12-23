import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Chess } from 'chess.js';
import type { ChessColor } from '../shared/types';
import { resolveSmartSquarePick } from './boardPicking';
import {
  CAMERA_TARGET_Y,
  FILES,
  getLockedCameraPosition,
  RANKS,
  squareToWorld,
} from './boardSceneHelpers';

const HITBOX_SPEC: Record<string, { topR: number; botR: number; h: number }> = {
  p: { topR: 0.24, botR: 0.34, h: 0.74 },
  r: { topR: 0.24, botR: 0.36, h: 0.84 },
  n: { topR: 0.22, botR: 0.36, h: 0.92 },
  b: { topR: 0.2, botR: 0.36, h: 0.96 },
  q: { topR: 0.2, botR: 0.37, h: 1.06 },
  k: { topR: 0.2, botR: 0.38, h: 1.16 },
};

function buildPickTestScene(fen?: string) {
  const chess = new Chess(fen);
  const scene = new THREE.Scene();
  const proxies: THREE.Mesh[] = [];
  const hitboxes: THREE.Mesh[] = [];
  const occupied = new Map<string, ChessColor>();

  const sqGeo = new THREE.PlaneGeometry(1, 1);
  sqGeo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial();

  const board = chess.board();
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const sq = `${FILES[f]}${RANKS[r]}`;
      const pos = squareToWorld(sq);
      const proxy = new THREE.Mesh(sqGeo, mat);
      proxy.position.set(pos.x, 0.005, pos.z);
      proxy.userData.square = sq;
      scene.add(proxy);
      proxies.push(proxy);

      const cell = board[r][f];
      if (cell) {
        occupied.set(sq, cell.color as ChessColor);
        const spec = HITBOX_SPEC[cell.type];
        const hb = new THREE.Mesh(
          new THREE.CylinderGeometry(spec.topR, spec.botR, spec.h, 12),
          mat
        );
        hb.position.set(pos.x, spec.h / 2, pos.z);
        hb.userData.square = sq;
        hb.userData.pieceColor = cell.color;
        scene.add(hb);
        hitboxes.push(hb);
      }
    }
  }
  scene.updateMatrixWorld(true);
  return { proxies, hitboxes, occupied };
}

function raycastPoint(
  worldTarget: THREE.Vector3,
  camera: THREE.PerspectiveCamera,
  proxies: THREE.Mesh[],
  hitboxes: THREE.Mesh[],
  occupied: Map<string, ChessColor>,
  allowedColor: ChessColor,
  selectedSquare: string | null = null,
  legalTargets: Array<{ to: string; isCapture: boolean }> = []
) {
  const ndc = worldTarget.clone().project(camera);
  const raycaster = new THREE.Raycaster();
  raycaster.setFromCamera(new THREE.Vector2(ndc.x, ndc.y), camera);
  const pieceHits = raycaster.intersectObjects(hitboxes, false);
  const floorHits = raycaster.intersectObjects(proxies, false);
  const floorSq = (floorHits[0]?.object.userData.square as string | undefined) ?? null;

  return resolveSmartSquarePick({
    floorSq,
    floorPieceColor: floorSq ? occupied.get(floorSq) ?? null : null,
    hitPieces: pieceHits.map((h) => ({
      square: h.object.userData.square as string,
      color: h.object.userData.pieceColor as ChessColor,
      hitY: h.point.y,
    })),
    selectedSquare,
    legalTargets,
    allowedColor,
  });
}

test('3D picking accurately selects all 16 rank-1 and rank-2 starting pieces on desktop and mobile', () => {
  const { proxies, hitboxes, occupied } = buildPickTestScene();

  const viewports: Array<{ name: string; isMobile25D: boolean; fov: number; aspect: number }> = [
    { name: 'desktop', isMobile25D: false, fov: 36, aspect: 1.12 },
    { name: 'mobile', isMobile25D: true, fov: 34, aspect: 0.86 },
  ];

  for (const vp of viewports) {
    for (const orientation of ['w', 'b'] as const) {
      const camera = new THREE.PerspectiveCamera(vp.fov, vp.aspect, 0.1, 100);
      camera.position.copy(getLockedCameraPosition(orientation, vp.isMobile25D, vp.fov, vp.aspect));
      camera.lookAt(0, CAMERA_TARGET_Y, 0);
      camera.updateMatrixWorld(true);

      const ranksToCheck = orientation === 'w' ? ['1', '2'] : ['8', '7'];
      for (const rank of ranksToCheck) {
        for (const file of FILES) {
          const sq = `${file}${rank}`;
          const center = squareToWorld(sq);

          // Clicking the square center (base) must select this exact piece
          const pickedBase = raycastPoint(
            new THREE.Vector3(center.x, 0.02, center.z),
            camera,
            proxies,
            hitboxes,
            occupied,
            orientation
          );
          assert.equal(pickedBase, sq, `${vp.name} (${orientation}) base click on ${sq}`);

          // Clicking mid-body of the piece (especially pawns in front of King/Knight) must select it
          const midY = rank === '2' || rank === '7' ? 0.36 : 0.42;
          const pickedBody = raycastPoint(
            new THREE.Vector3(center.x, midY, center.z),
            camera,
            proxies,
            hitboxes,
            occupied,
            orientation
          );
          assert.equal(pickedBody, sq, `${vp.name} (${orientation}) body click on ${sq}`);
        }
      }
    }
  }
});

test('3D picking still allows selecting upper King crown when pawn in front has moved', () => {
  // Position after 1. e4 e5 (e2 is empty, King on e1)
  const { proxies, hitboxes, occupied } = buildPickTestScene(
    'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2'
  );
  const camera = new THREE.PerspectiveCamera(36, 1.12, 0.1, 100);
  camera.position.copy(getLockedCameraPosition('w', false, 36, 1.12));
  camera.lookAt(0, CAMERA_TARGET_Y, 0);
  camera.updateMatrixWorld(true);

  const e1 = squareToWorld('e1');
  const pickedCrown = raycastPoint(
    new THREE.Vector3(e1.x, 1.05, e1.z),
    camera,
    proxies,
    hitboxes,
    occupied,
    'w'
  );
  assert.equal(pickedCrown, 'e1');
});
