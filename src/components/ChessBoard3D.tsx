import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Chess, type Square } from 'chess.js';
import type { ChessColor } from '../shared/types';
import { createChessMaterials, type ChessMaterialBundle } from '../three/chessMaterials';
import {
  createPieceGeometryCache,
  type PieceGeometryCache,
  type PieceTypeKey,
} from '../three/chessPieces3D';
import {
  buildCapturedTrays,
  CAPTURED_PIECE_SCALE,
  computeCapturedLists,
  getCapturedSlotPosition,
} from '../three/capturedTrayLayout';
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
  idlePromptMode?: boolean;
  onIdleBoardClick?: () => void;
  countdownMs?: number;
  countdownLabel?: string;
  promoteLabel?: string;
  cancelLabel?: string;
  onMove: (uci: string) => void;
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'] as const;

function squareToWorld(sq: string): THREE.Vector3 {
  const file = sq.charCodeAt(0) - 97; // a=0 .. h=7
  const rankIdx = 8 - parseInt(sq[1], 10); // 8->0 .. 1->7
  return new THREE.Vector3(file - 3.5, 0, rankIdx - 3.5);
}

function detectSoftwareWebGL(): boolean {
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

const CAMERA_TARGET_Y = 0.14;
// Tight physical bounds: mahogany plinth (±4.55) + North/South outer captured trays (±5.48) + tall pieces (±3.82, y=1.62)
const BOARD_BOUNDS_CORNERS: ReadonlyArray<[number, number, number]> = [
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

/**
 * Computes the locked camera position:
 * - Desktop (>= 1024px & wide canvas): Royal 3D perspective (~52° elevation) showcasing carved crowns & palace moldings.
 * - Mobile / Narrow screens: Steep high-angle 2.5D perspective (~71° elevation) maximizing square tap size & clarity.
 * Analytically solves exact distance so 100% of the board frame and tallest pieces fill the viewport tightly with zero clipping.
 */
function getLockedCameraPosition(
  orientation: ChessColor,
  isMobile25D: boolean,
  fovDeg: number,
  aspect: number
): THREE.Vector3 {
  const dirZ = orientation === 'w' ? 1 : -1;
  // Steep ~71° high-angle 2.5D for effortless mobile tapping vs ~52° Royal 3D on desktop
  const viewDir = isMobile25D
    ? new THREE.Vector3(0, 0.946, dirZ * 0.324).normalize()
    : new THREE.Vector3(0, 0.788, dirZ * 0.616).normalize();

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

interface PieceMoveAnim {
  group: THREE.Group;
  from: THREE.Vector3;
  to: THREE.Vector3;
  arcHeight: number;
  startTime: number;
  durationMs: number;
}

interface PieceCaptureAnim {
  group: THREE.Group;
  startPos: THREE.Vector3;
  endPos: THREE.Vector3;
  arcHeight: number;
  targetScale: number;
  keepOnTray: boolean;
  startTime: number;
  durationMs: number;
}

interface ScenePropsSnapshot {
  fen: string;
  orientation: ChessColor;
  canInteract: boolean;
  playerColor: ChessColor | null;
  lastMove: { from: string; to: string } | null;
  showMoveGuides: boolean;
  threatSquares: string[];
  lessonTargets: string[];
  hintMove: { from: string; to: string } | null;
  idlePromptMode: boolean;
  selectedSquare: string | null;
  legalTargets: Array<{ to: string; isCapture: boolean }>;
  checkedKingSquare: string | null;
  turn: ChessColor;
  countdownActive: boolean;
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
  const countdownNumber = countdownActive ? Math.min(3, Math.max(1, Math.ceil(countdownMs / 1000))) : 0;
  const effectiveCanInteract = canInteract && !countdownActive;

  const chess = useMemo(() => {
    try {
      return new Chess(fen);
    } catch {
      return new Chess();
    }
  }, [fen]);

  // Clear selection whenever position changes or countdown locks board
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

  const legalTargets = useMemo(
    () =>
      legalMovesForSelected.map((m) => ({
        to: m.to,
        isCapture: Boolean(m.captured || m.flags.includes('e')),
      })),
    [legalMovesForSelected]
  );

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

      const matching = legalMovesForSelected.filter((m) => m.to === sq);
      if (matching.length > 0) {
        const isPromo = matching.some((m) => Boolean(m.promotion));
        if (isPromo) {
          setPendingPromotion({
            from: selectedSquare,
            to: sq,
            color: chess.turn() as ChessColor,
          });
        } else {
          onMove(`${selectedSquare}${sq}`);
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
    idlePromptMode,
    selectedSquare,
    legalTargets,
    checkedKingSquare,
    turn: chess.turn() as ChessColor,
    countdownActive,
  };

  const controllerRef = useRef<{
    syncBoardPieces: () => void;
    syncOverlays: () => void;
    syncCameraTarget: () => void;
    clearHover: () => void;
  } | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
        alpha: true,
        premultipliedAlpha: true,
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    const gl = renderer.getContext();
    if (!gl) {
      renderer.dispose();
      setWebglFailed(true);
      return;
    }

    const enableShadows = !isSoftwareGl;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setClearColor(0x000000, 0);
    renderer.shadowMap.enabled = enableShadows;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.touchAction = 'none';
    renderer.domElement.style.background = 'transparent';

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Transparent WebGL backdrop so parent bg-[#E7DFD2] shows through with zero ACESFilmic color shift
    const scene = new THREE.Scene();
    scene.background = null;

    // Studio IBL Environment Map for metallic gold & clearcoat porcelain sheen
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmrem.dispose();

    const computeIsMobile25D = (containerWidth: number): boolean =>
      window.innerWidth < 1024 || containerWidth < 520;

    const initWidth = Math.max(container.clientWidth, 1);
    const initHeight = Math.max(container.clientHeight, 1);
    const initAspect = initWidth / initHeight;
    let isMobile25D = computeIsMobile25D(initWidth);

    const cameraTarget = new THREE.Vector3(0, CAMERA_TARGET_Y, 0);
    const camera = new THREE.PerspectiveCamera(isMobile25D ? 34 : 36, initAspect, 0.1, 80);
    const initialSnap = propsSnapshotRef.current;
    const initialCamPos = getLockedCameraPosition(
      initialSnap.orientation,
      isMobile25D,
      camera.fov,
      initAspect
    );
    camera.position.copy(initialCamPos);
    camera.lookAt(cameraTarget);
    renderer.setSize(initWidth, initHeight, false);

    // Royal 3-Point Sculptural Studio Lighting Rig (raking key + low ambient to sculpt matte ivory)
    const hemiLight = new THREE.HemisphereLight(0xfff9ee, 0x4f2c1f, 0.44);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff0d6, 2.25);
    keyLight.position.set(7.8, 9.8, 4.4);
    if (enableShadows) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 2;
      keyLight.shadow.camera.far = 28;
      const d = 6.4;
      keyLight.shadow.camera.left = -d;
      keyLight.shadow.camera.right = d;
      keyLight.shadow.camera.top = d;
      keyLight.shadow.camera.bottom = -d;
      keyLight.shadow.bias = -0.0004;
      keyLight.shadow.normalBias = 0.024;
      keyLight.shadow.radius = 2.5;
    }
    scene.add(keyLight);

    // Cool silver-blue rim light to carve silhouettes on both Frosted Ivory and Obsidian Ebony pieces
    const rimLight = new THREE.DirectionalLight(0xd9e6ff, 0.92);
    rimLight.position.set(-7.0, 6.4, -5.8);
    scene.add(rimLight);

    // Very restrained front fill so carved flutes and contours stay sharp on frosted ivory
    const fillLight = new THREE.DirectionalLight(0xffe4bc, 0.16);
    fillLight.position.set(-1.5, 4.0, 7.6);
    scene.add(fillLight);

    // Materials & Piece Cache
    const materials: ChessMaterialBundle = createChessMaterials(
      renderer.capabilities.getMaxAnisotropy()
    );
    const pieceCache: PieceGeometryCache = createPieceGeometryCache();

    // Royal Palace Plinth Architecture (Double-Beveled Mahogany + Champagne Gold Moldings + Corner Rosettes)
    const boardGroup = new THREE.Group();
    scene.add(boardGroup);

    const boardGeos: THREE.BufferGeometry[] = [];
    const trackBoardGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      boardGeos.push(g);
      return g;
    };

    // Lower Palace Mahogany Base Plinth (zero outer ground shadow halo so board sits cleanly on #E7DFD2)
    const lowerBaseGeo = trackBoardGeo(new THREE.BoxGeometry(9.06, 0.22, 9.06));
    const lowerBase = new THREE.Mesh(lowerBaseGeo, materials.frameWoodMaterial);
    lowerBase.position.y = -0.27;
    lowerBase.receiveShadow = enableShadows;
    boardGroup.add(lowerBase);

    // Stepped Imperial Gold Waist Trim between lower and upper mahogany plinth
    const waistGoldGeo = trackBoardGeo(new THREE.BoxGeometry(8.84, 0.035, 8.84));
    const waistGold = new THREE.Mesh(waistGoldGeo, materials.frameAccentMaterial);
    waistGold.position.y = -0.155;
    boardGroup.add(waistGold);

    // Upper Palace Mahogany Surround Frame (top at y = -0.008, cleanly below y = 0 playing surface)
    const frameGeo = trackBoardGeo(new THREE.BoxGeometry(8.76, 0.145, 8.76));
    const frameMesh = new THREE.Mesh(frameGeo, materials.frameWoodMaterial);
    frameMesh.position.y = -0.0805;
    frameMesh.receiveShadow = enableShadows;
    boardGroup.add(frameMesh);

    // 4 Perimeter Inlaid Champagne Gold Rails strictly outside the 8x8 playing grid (never overlapping squares)
    const goldRailNSGeo = trackBoardGeo(new THREE.BoxGeometry(8.16, 0.024, 0.08));
    const goldRailEWGeo = trackBoardGeo(new THREE.BoxGeometry(0.08, 0.024, 8.0));
    for (const sz of [-4.04, 4.04]) {
      const rail = new THREE.Mesh(goldRailNSGeo, materials.frameAccentMaterial);
      rail.position.set(0, -0.004, sz);
      boardGroup.add(rail);
    }
    for (const sx of [-4.04, 4.04]) {
      const rail = new THREE.Mesh(goldRailEWGeo, materials.frameAccentMaterial);
      rail.position.set(sx, -0.004, 0);
      boardGroup.add(rail);
    }

    // 4 Corner Royal Gold Medallion Rosettes on outer mahogany corners
    const studGeo = trackBoardGeo(new THREE.CylinderGeometry(0.11, 0.135, 0.032, 16));
    const studOffset = 4.21;
    for (const sx of [-studOffset, studOffset]) {
      for (const sz of [-studOffset, studOffset]) {
        const stud = new THREE.Mesh(studGeo, materials.frameGoldStudMaterial);
        stud.position.set(sx, 0.002, sz);
        boardGroup.add(stud);
      }
    }

    // 8x8 Royal Mahogany & Ivory Inlaid Playing Surface flush at y = 0 (unobstructed top face)
    const playSurfaceGeo = trackBoardGeo(new THREE.BoxGeometry(8.0, 0.04, 8.0));
    const playSurface = new THREE.Mesh(playSurfaceGeo, materials.boardTopMaterial);
    playSurface.position.y = -0.02;
    playSurface.receiveShadow = enableShadows;
    boardGroup.add(playSurface);

    // Outer North (-Z, Black side) & South (+Z, White side) Captured Piece Trays
    const capturedTrays = buildCapturedTrays(materials, enableShadows, trackBoardGeo);
    boardGroup.add(capturedTrays);

    // 64 Invisible Floor Raycast Proxy Squares
    const raycastGroup = new THREE.Group();
    const sqPlaneGeo = trackBoardGeo(new THREE.PlaneGeometry(1, 1));
    sqPlaneGeo.rotateX(-Math.PI / 2);
    const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
    const squareProxies: THREE.Mesh[] = [];

    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        const sqName = `${FILES[f]}${RANKS[r]}`;
        const proxy = new THREE.Mesh(sqPlaneGeo, proxyMat);
        proxy.position.set(f - 3.5, 0.006, r - 3.5);
        proxy.userData.square = sqName;
        raycastGroup.add(proxy);
        squareProxies.push(proxy);
      }
    }
    scene.add(raycastGroup);

    // Hover highlight mesh
    const hoverMesh = new THREE.Mesh(sqPlaneGeo, materials.hoverHighlightMaterial);
    hoverMesh.position.y = 0.016;
    hoverMesh.visible = false;
    scene.add(hoverMesh);

    // Dynamic Overlays Group
    const overlayGroup = new THREE.Group();
    scene.add(overlayGroup);

    const legalDotGeo = trackBoardGeo(new THREE.CylinderGeometry(0.165, 0.175, 0.045, 22));
    const ringGeo = trackBoardGeo(new THREE.TorusGeometry(0.4, 0.048, 10, 30));
    ringGeo.rotateX(Math.PI / 2);
    const checkRingGeo = trackBoardGeo(new THREE.TorusGeometry(0.43, 0.056, 10, 32));
    checkRingGeo.rotateX(Math.PI / 2);

    // Dynamic Pieces Group & Outer Captured Pieces Group
    const piecesGroup = new THREE.Group();
    scene.add(piecesGroup);
    const capturedGroup = new THREE.Group();
    scene.add(capturedGroup);
    const pieceMap = new Map<
      string,
      { group: THREE.Group; hitbox: THREE.Mesh; key: string; type: PieceTypeKey; color: ChessColor }
    >();
    let activeHitboxes: THREE.Mesh[] = [];
    let prevFen = '';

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

    // Active Animations
    const moveAnims: PieceMoveAnim[] = [];
    const captureAnims: PieceCaptureAnim[] = [];
    let cameraLerp: {
      startPos: THREE.Vector3;
      endPos: THREE.Vector3;
      startTime: number;
      durationMs: number;
    } | null = null;
    let lastOrientation = initialSnap.orientation;

    // Render-on-Demand & Software-GL Pacing (coalesced so clicks are never starved)
    let rafId = 0;
    let softTimerId = 0;
    let renderBusy = false;
    let dirty = true;
    let disposed = false;
    let lastOverlayKey = '';
    let lastHintMeshGeos: THREE.BufferGeometry[] = [];

    const requestRender = () => {
      if (disposed) return;
      dirty = true;
      if (!rafId && !renderBusy) {
        rafId = window.requestAnimationFrame(tickFrame);
      }
    };

    const scheduleAfterSoftDraw = (onDone: () => void) => {
      const finishSoft = () => {
        softTimerId = 0;
        if (!disposed) onDone();
      };
      const gl2 = renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl2.fenceSync === 'function') {
        const sync = gl2.fenceSync(gl2.SYNC_GPU_COMMANDS_COMPLETE, 0);
        if (sync) {
          gl2.flush();
          const poll = () => {
            softTimerId = 0;
            if (disposed) {
              gl2.deleteSync(sync);
              return;
            }
            const status = gl2.clientWaitSync(sync, 0, 0);
            if (status === gl2.TIMEOUT_EXPIRED) {
              softTimerId = window.setTimeout(poll, 8);
              return;
            }
            gl2.deleteSync(sync);
            softTimerId = window.setTimeout(finishSoft, 40);
          };
          softTimerId = window.setTimeout(poll, 4);
          return;
        }
      }
      gl2.finish();
      softTimerId = window.setTimeout(finishSoft, 40);
    };

    const buildHintArrow3D = (fromSq: string, toSq: string): THREE.Group => {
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
      lastHintMeshGeos.push(shaftGeo, headGeo);

      const shaft = new THREE.Mesh(shaftGeo, materials.hintArrowMaterial);
      shaft.position.set(0, 0, shaftLen / 2);
      arrowGroup.add(shaft);

      const head = new THREE.Mesh(headGeo, materials.hintArrowMaterial);
      head.position.set(0, 0, shaftLen + 0.16);
      arrowGroup.add(head);

      arrowGroup.position.set(fromPos.x, 0.17, fromPos.z);
      arrowGroup.rotation.y = Math.atan2(dir.x, dir.z);
      return arrowGroup;
    };

    const syncOverlays = (force = false) => {
      const snap = propsSnapshotRef.current;
      const key = [
        snap.lastMove ? `${snap.lastMove.from}-${snap.lastMove.to}` : '',
        snap.selectedSquare ?? '',
        snap.checkedKingSquare ?? '',
        snap.showMoveGuides ? '1' : '0',
        snap.threatSquares.join(','),
        snap.lessonTargets.join(','),
        snap.legalTargets.map((t) => `${t.to}${t.isCapture ? 'x' : ''}`).join(','),
        snap.hintMove ? `${snap.hintMove.from}-${snap.hintMove.to}` : '',
      ].join('|');

      if (!force && key === lastOverlayKey) return;
      lastOverlayKey = key;

      while (overlayGroup.children.length > 0) {
        overlayGroup.remove(overlayGroup.children[0]);
      }
      for (const g of lastHintMeshGeos) g.dispose();
      lastHintMeshGeos = [];

      // Last move warm golden highlights
      if (snap.lastMove) {
        for (const sq of [snap.lastMove.from, snap.lastMove.to]) {
          const m = new THREE.Mesh(sqPlaneGeo, materials.lastMoveHighlightMaterial);
          const p = squareToWorld(sq);
          m.position.set(p.x, 0.015, p.z);
          overlayGroup.add(m);
        }
      }

      // Selected square + glowing Imperial Gold base halo
      if (snap.selectedSquare) {
        const p = squareToWorld(snap.selectedSquare);
        const m = new THREE.Mesh(sqPlaneGeo, materials.selectedHighlightMaterial);
        m.position.set(p.x, 0.018, p.z);
        overlayGroup.add(m);

        const selRing = new THREE.Mesh(ringGeo, materials.selectedRingMaterial);
        selRing.position.set(p.x, 0.042, p.z);
        overlayGroup.add(selRing);
      }

      // Checked King crimson halo
      if (snap.checkedKingSquare) {
        const ring = new THREE.Mesh(checkRingGeo, materials.checkRingMaterial);
        const p = squareToWorld(snap.checkedKingSquare);
        ring.position.set(p.x, 0.048, p.z);
        overlayGroup.add(ring);
      }

      // Threat Alert crimson rings
      for (const sq of snap.threatSquares) {
        if (sq === snap.checkedKingSquare) continue;
        const ring = new THREE.Mesh(ringGeo, materials.threatRingMaterial);
        const p = squareToWorld(sq);
        ring.position.set(p.x, 0.036, p.z);
        overlayGroup.add(ring);
      }

      // Lesson Target emerald rings
      for (const sq of snap.lessonTargets) {
        const ring = new THREE.Mesh(ringGeo, materials.lessonTargetMaterial);
        const p = squareToWorld(sq);
        ring.position.set(p.x, 0.04, p.z);
        overlayGroup.add(ring);
      }

      // Legal Move Guides (high-contrast emerald discs & capture rings)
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
        overlayGroup.add(buildHintArrow3D(snap.hintMove.from, snap.hintMove.to));
      }

      // Gentle regal hover lift on selected piece
      for (const [sq, entry] of pieceMap.entries()) {
        const isAnimating = moveAnims.some((a) => a.group === entry.group);
        if (!isAnimating) {
          entry.group.position.y = sq === snap.selectedSquare ? 0.18 : 0;
        }
      }

      requestRender();
    };

    const syncBoardPieces = () => {
      const snap = propsSnapshotRef.current;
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

      // Finalize any in-flight capture arcs before reconciling the next board state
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
            durationMs: 380,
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
          durationMs: isKnight ? 320 : 250,
        });

        // Animate Castling Rook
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
              durationMs: 270,
            });
          }
        }
      }

      // Reconcile any remaining squares (including en passant captures)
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

      // Populate outer captured piece trays (leaving the flying piece's landing slot open until arrival)
      rebuildCapturedTrayPieces(capturedLists, flyingCapturedSlot);

      rebuildHitboxList();
      prevFen = snap.fen;
      syncOverlays(true);
      requestRender();
    };

    const syncCameraTarget = () => {
      const snap = propsSnapshotRef.current;
      if (snap.orientation !== lastOrientation) {
        lastOrientation = snap.orientation;
        const endPos = getLockedCameraPosition(
          snap.orientation,
          isMobile25D,
          camera.fov,
          camera.aspect
        );
        cameraLerp = {
          startPos: camera.position.clone(),
          endPos,
          startTime: performance.now(),
          durationMs: 360,
        };
        requestRender();
      }
    };

    const clearHover = () => {
      if (hoverMesh.visible) {
        hoverMesh.visible = false;
        renderer.domElement.style.cursor = 'default';
        requestRender();
      }
    };

    controllerRef.current = {
      syncBoardPieces,
      syncOverlays,
      syncCameraTarget,
      clearHover,
    };

    syncBoardPieces();

    // =========================================================================
    // Two-Stage Priority Raycasting (Zero-Miss Piece Hitboxes + Floor Plane)
    // =========================================================================
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    let pointerDownSquare: string | null = null;
    let lastHoverTime = 0;

    const pickSmartSquare = (e: PointerEvent): string | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);

      const snap = propsSnapshotRef.current;
      const pieceHits = raycaster.intersectObjects(activeHitboxes, false);
      const floorHits = raycaster.intersectObjects(squareProxies, false);

      const floorSq =
        floorHits.length > 0 && typeof floorHits[0].object.userData.square === 'string'
          ? (floorHits[0].object.userData.square as string)
          : null;

      // Collect pierced piece squares in closest-first order
      const hitPieces = pieceHits
        .map((h) => ({
          square: h.object.userData.square as string | undefined,
          color: h.object.userData.pieceColor as ChessColor | undefined,
        }))
        .filter((p): p is { square: string; color: ChessColor } => Boolean(p.square && p.color));

      const closestPiece = hitPieces[0] ?? null;

      // Case A: A piece is ALREADY selected — prioritize legal destinations & legal captures!
      if (snap.selectedSquare && snap.legalTargets.length > 0) {
        const legalSet = new Set(snap.legalTargets.map((t) => t.to));
        const captureSet = new Set(
          snap.legalTargets.filter((t) => t.isCapture).map((t) => t.to)
        );

        // 1. Clicking an enemy piece standing on a legal capture square wins immediately
        const legalCapturedPiece = hitPieces.find((p) => captureSet.has(p.square));
        if (legalCapturedPiece) return legalCapturedPiece.square;

        // 2. Clicking an empty/floor square that is a legal destination wins even if a tall piece stands behind it
        if (floorSq && legalSet.has(floorSq)) return floorSq;

        // 3. Clicking another friendly movable piece switches selection cleanly
        const allowedColor = snap.playerColor ?? snap.turn;
        const friendlyPiece = hitPieces.find((p) => p.color === allowedColor);
        if (friendlyPiece) return friendlyPiece.square;

        return floorSq ?? closestPiece?.square ?? null;
      }

      // Case B: No piece selected yet — clicking anywhere on a 3D piece selects THAT piece's square!
      if (closestPiece) {
        const allowedColor = snap.playerColor ?? snap.turn;
        const friendlyPiece = hitPieces.find((p) => p.color === allowedColor);
        if (friendlyPiece) return friendlyPiece.square;
        return closestPiece.square;
      }

      return floorSq;
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      e.preventDefault();
      const sq = pickSmartSquare(e);
      pointerDownSquare = sq;
      if (sq) {
        callbacksRef.current.onSquareSelect(sq, false);
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!pointerDownSquare) return;
      const startSq = pointerDownSquare;
      pointerDownSquare = null;

      // Bonus drag-and-drop support: if player pressed down on their piece and released on a legal target square
      const endSq = pickSmartSquare(e);
      if (endSq && endSq !== startSq) {
        callbacksRef.current.onSquareSelect(endSq, true);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const snap = propsSnapshotRef.current;
      if (!snap.canInteract || snap.countdownActive || snap.idlePromptMode) {
        if (hoverMesh.visible) {
          hoverMesh.visible = false;
          renderer.domElement.style.cursor = snap.idlePromptMode ? 'pointer' : 'default';
          requestRender();
        }
        return;
      }

      const now = performance.now();
      if (now - lastHoverTime < 50) return;
      lastHoverTime = now;

      const sq = pickSmartSquare(e);
      if (sq) {
        const p = squareToWorld(sq);
        if (
          !hoverMesh.visible ||
          Math.abs(hoverMesh.position.x - p.x) > 0.01 ||
          Math.abs(hoverMesh.position.z - p.z) > 0.01
        ) {
          hoverMesh.position.set(p.x, 0.016, p.z);
          hoverMesh.visible = true;
          renderer.domElement.style.cursor = 'pointer';
          requestRender();
        }
      } else if (hoverMesh.visible) {
        hoverMesh.visible = false;
        renderer.domElement.style.cursor = 'default';
        requestRender();
      }
    };

    const onPointerLeave = () => {
      pointerDownSquare = null;
      if (hoverMesh.visible) {
        hoverMesh.visible = false;
        renderer.domElement.style.cursor = 'default';
        requestRender();
      }
    };

    const canvas = renderer.domElement;
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerleave', onPointerLeave);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      renderBusy = false;
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      if (softTimerId) {
        window.clearTimeout(softTimerId);
        softTimerId = 0;
      }
    };
    const onContextRestored = () => {
      requestRender();
    };
    canvas.addEventListener('webglcontextlost', onContextLost);
    canvas.addEventListener('webglcontextrestored', onContextRestored);

    // Responsive ResizeObserver: renders synchronously right after setSize to eliminate blank flash on Play click
    const resizeObserver = new ResizeObserver((entries) => {
      if (disposed) return;
      for (const entry of entries) {
        const w = Math.max(Math.floor(entry.contentRect.width), 1);
        const h = Math.max(Math.floor(entry.contentRect.height), 1);
        isMobile25D = computeIsMobile25D(w);
        camera.fov = isMobile25D ? 34 : 36;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);

        const snap = propsSnapshotRef.current;
        const fittedPos = getLockedCameraPosition(
          snap.orientation,
          isMobile25D,
          camera.fov,
          camera.aspect
        );
        cameraLerp = null;
        camera.position.copy(fittedPos);
        camera.lookAt(cameraTarget);
        renderer.render(scene, camera);
      }
    });
    resizeObserver.observe(container);

    function tickFrame() {
      rafId = 0;
      if (disposed) return;

      const now = performance.now();
      let keepAnimating = false;
      let frameChanged = false;

      // 1. Parabolic 3D Piece Move Arcs
      for (let i = moveAnims.length - 1; i >= 0; i--) {
        const anim = moveAnims[i];
        const rawT = Math.min(1, (now - anim.startTime) / anim.durationMs);
        const eased = 1 - Math.pow(1 - rawT, 3);
        anim.group.position.x = THREE.MathUtils.lerp(anim.from.x, anim.to.x, eased);
        anim.group.position.z = THREE.MathUtils.lerp(anim.from.z, anim.to.z, eased);
        anim.group.position.y = Math.sin(rawT * Math.PI) * anim.arcHeight;
        frameChanged = true;

        if (rawT >= 1) {
          anim.group.position.copy(anim.to);
          anim.group.position.y = 0;
          moveAnims.splice(i, 1);
        } else {
          keepAnimating = true;
        }
      }

      // 2. Captured Piece Parabolic Flight to Outer Capture Tray
      for (let i = captureAnims.length - 1; i >= 0; i--) {
        const cap = captureAnims[i];
        const rawT = Math.min(1, (now - cap.startTime) / cap.durationMs);
        const eased = 1 - Math.pow(1 - rawT, 3);
        const s = THREE.MathUtils.lerp(1, cap.targetScale, eased);
        cap.group.scale.setScalar(s);
        cap.group.position.x = THREE.MathUtils.lerp(cap.startPos.x, cap.endPos.x, eased);
        cap.group.position.z = THREE.MathUtils.lerp(cap.startPos.z, cap.endPos.z, eased);
        const baseY = THREE.MathUtils.lerp(cap.startPos.y, cap.endPos.y, eased);
        cap.group.position.y = baseY + Math.sin(rawT * Math.PI) * cap.arcHeight;
        frameChanged = true;
        if (rawT >= 1) {
          piecesGroup.remove(cap.group);
          if (cap.keepOnTray) {
            cap.group.position.copy(cap.endPos);
            cap.group.scale.setScalar(cap.targetScale);
            capturedGroup.add(cap.group);
          }
          captureAnims.splice(i, 1);
        } else {
          keepAnimating = true;
        }
      }

      // 3. Smooth Orientation Re-seating Transition (when assigned Black vs White in a new match)
      if (cameraLerp) {
        const rawT = Math.min(1, (now - cameraLerp.startTime) / cameraLerp.durationMs);
        const eased = 1 - Math.pow(1 - rawT, 3);
        const sSph = new THREE.Spherical().setFromVector3(cameraLerp.startPos);
        const eSph = new THREE.Spherical().setFromVector3(cameraLerp.endPos);
        let dTheta = eSph.theta - sSph.theta;
        if (dTheta > Math.PI) dTheta -= Math.PI * 2;
        if (dTheta < -Math.PI) dTheta += Math.PI * 2;
        const curSph = new THREE.Spherical(
          THREE.MathUtils.lerp(sSph.radius, eSph.radius, eased),
          THREE.MathUtils.lerp(sSph.phi, eSph.phi, eased),
          sSph.theta + dTheta * eased
        );
        camera.position.setFromSpherical(curSph);
        camera.lookAt(cameraTarget);
        frameChanged = true;

        if (rawT >= 1) {
          camera.position.copy(cameraLerp.endPos);
          camera.lookAt(cameraTarget);
          cameraLerp = null;
        } else {
          keepAnimating = true;
        }
      }

      if (dirty || keepAnimating || frameChanged) {
        dirty = false;
        renderer.render(scene, camera);

        if (isSoftwareGl) {
          renderBusy = true;
          scheduleAfterSoftDraw(() => {
            renderBusy = false;
            if (!disposed && (keepAnimating || dirty)) {
              tickFrame();
            }
          });
        } else if (!disposed && (keepAnimating || dirty) && !rafId) {
          rafId = window.requestAnimationFrame(tickFrame);
        }
      }
    }

    requestRender();

    return () => {
      disposed = true;
      controllerRef.current = null;
      if (rafId) window.cancelAnimationFrame(rafId);
      if (softTimerId) window.clearTimeout(softTimerId);
      resizeObserver.disconnect();

      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);

      for (const g of boardGeos) g.dispose();
      for (const g of lastHintMeshGeos) g.dispose();
      proxyMat.dispose();
      pieceCache.dispose();
      materials.dispose();
      envTarget.dispose();
      renderer.dispose();
    };
  }, []);

  useEffect(() => {
    controllerRef.current?.syncBoardPieces();
  }, [fen, lastMove?.from, lastMove?.to]);

  const threatKey = threatSquares.join(',');
  const lessonKey = lessonTargets.join(',');

  useEffect(() => {
    controllerRef.current?.syncOverlays();
  }, [
    selectedSquare,
    legalTargets,
    showMoveGuides,
    threatKey,
    lessonKey,
    checkedKingSquare,
    hintMove?.from,
    hintMove?.to,
    lastMove?.from,
    lastMove?.to,
  ]);

  useEffect(() => {
    controllerRef.current?.syncCameraTarget();
  }, [orientation]);

  useEffect(() => {
    if (!effectiveCanInteract || idlePromptMode) {
      controllerRef.current?.clearHover();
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
        promoteLabel={promoteLabel}
        cancelLabel={cancelLabel}
        onMove={onMove}
      />
    );
  }

  return (
    <div className="relative w-full h-full select-none overflow-hidden bg-transparent">
      {/* Dedicated Empty Transparent WebGL Mount Container — blends 100% seamlessly into #E7DFD2 */}
      <div ref={mountRef} className="w-full h-full" />

      {/* Crisp Floating Royal 3-2-1 Match Start Countdown Badge (no full-board highlight box!) */}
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

      {/* Floating Pawn Promotion Picker (no board backdrop mask) */}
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
