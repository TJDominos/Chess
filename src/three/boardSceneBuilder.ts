import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createChessMaterials, type ChessMaterialBundle } from './chessMaterials';
import { createPieceGeometryCache, type PieceGeometryCache } from './chessPieces3D';
import { buildCapturedTrays } from './capturedTrayLayout';
import {
  CAMERA_TARGET_Y,
  computeIsMobile25D,
  detectSoftwareWebGL,
  FILES,
  getLockedCameraPosition,
  RANKS,
  type ScenePropsSnapshot,
} from './boardSceneHelpers';

export interface BoardSceneRig {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  cameraTarget: THREE.Vector3;
  materials: ChessMaterialBundle;
  pieceCache: PieceGeometryCache;
  squareProxies: THREE.Mesh[];
  hoverMesh: THREE.Mesh;
  overlayGroup: THREE.Group;
  piecesGroup: THREE.Group;
  capturedGroup: THREE.Group;
  sqPlaneGeo: THREE.PlaneGeometry;
  legalDotGeo: THREE.CylinderGeometry;
  ringGeo: THREE.TorusGeometry;
  checkRingGeo: THREE.TorusGeometry;
  isSoftwareGl: boolean;
  enableShadows: boolean;
  initialIsMobile25D: boolean;
  dispose: () => void;
}

export function createBoardSceneRig(
  container: HTMLDivElement,
  initialSnap: ScenePropsSnapshot
): BoardSceneRig | null {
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
    return null;
  }

  const gl = renderer.getContext();
  if (!gl) {
    renderer.dispose();
    return null;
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

  const scene = new THREE.Scene();
  scene.background = null;

  const pmrem = new THREE.PMREMGenerator(renderer);
  const roomEnv = new RoomEnvironment();
  const envTarget = pmrem.fromScene(roomEnv, 0.04);
  scene.environment = envTarget.texture;
  roomEnv.dispose();
  pmrem.dispose();

  const initWidth = Math.max(container.clientWidth, 1);
  const initHeight = Math.max(container.clientHeight, 1);
  const initAspect = initWidth / initHeight;
  const initialIsMobile25D = computeIsMobile25D(initWidth);

  const cameraTarget = new THREE.Vector3(0, CAMERA_TARGET_Y, 0);
  const camera = new THREE.PerspectiveCamera(initialIsMobile25D ? 34 : 36, initAspect, 0.1, 80);
  const initialCamPos = getLockedCameraPosition(
    initialSnap.orientation,
    initialIsMobile25D,
    camera.fov,
    initAspect
  );
  camera.position.copy(initialCamPos);
  camera.lookAt(cameraTarget);
  renderer.setSize(initWidth, initHeight, false);

  // Royal 3-Point Sculptural Studio Lighting Rig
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

  const rimLight = new THREE.DirectionalLight(0xd9e6ff, 0.92);
  rimLight.position.set(-7.0, 6.4, -5.8);
  scene.add(rimLight);

  const fillLight = new THREE.DirectionalLight(0xffe4bc, 0.16);
  fillLight.position.set(-1.5, 4.0, 7.6);
  scene.add(fillLight);

  const materials = createChessMaterials(renderer.capabilities.getMaxAnisotropy());
  const pieceCache = createPieceGeometryCache();

  // Royal Palace Plinth Architecture
  const boardGroup = new THREE.Group();
  scene.add(boardGroup);

  const boardGeos: THREE.BufferGeometry[] = [];
  const trackBoardGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    boardGeos.push(g);
    return g;
  };

  const lowerBase = new THREE.Mesh(
    trackBoardGeo(new THREE.BoxGeometry(9.06, 0.22, 9.06)),
    materials.frameWoodMaterial
  );
  lowerBase.position.y = -0.27;
  lowerBase.receiveShadow = enableShadows;
  boardGroup.add(lowerBase);

  const waistGold = new THREE.Mesh(
    trackBoardGeo(new THREE.BoxGeometry(8.84, 0.035, 8.84)),
    materials.frameAccentMaterial
  );
  waistGold.position.y = -0.155;
  boardGroup.add(waistGold);

  const frameMesh = new THREE.Mesh(
    trackBoardGeo(new THREE.BoxGeometry(8.76, 0.145, 8.76)),
    materials.frameWoodMaterial
  );
  frameMesh.position.y = -0.0805;
  frameMesh.receiveShadow = enableShadows;
  boardGroup.add(frameMesh);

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

  const studGeo = trackBoardGeo(new THREE.CylinderGeometry(0.11, 0.135, 0.032, 16));
  for (const sx of [-4.21, 4.21]) {
    for (const sz of [-4.21, 4.21]) {
      const stud = new THREE.Mesh(studGeo, materials.frameGoldStudMaterial);
      stud.position.set(sx, 0.002, sz);
      boardGroup.add(stud);
    }
  }

  const playSurface = new THREE.Mesh(
    trackBoardGeo(new THREE.BoxGeometry(8.0, 0.04, 8.0)),
    materials.boardTopMaterial
  );
  playSurface.position.y = -0.02;
  playSurface.receiveShadow = enableShadows;
  boardGroup.add(playSurface);

  boardGroup.add(buildCapturedTrays(materials, enableShadows, trackBoardGeo));

  // 64 Invisible Floor Raycast Proxy Squares
  const raycastGroup = new THREE.Group();
  const sqPlaneGeo = trackBoardGeo(new THREE.PlaneGeometry(1, 1));
  sqPlaneGeo.rotateX(-Math.PI / 2);
  const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
  const squareProxies: THREE.Mesh[] = [];

  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const proxy = new THREE.Mesh(sqPlaneGeo, proxyMat);
      proxy.position.set(f - 3.5, 0.006, r - 3.5);
      proxy.userData.square = `${FILES[f]}${RANKS[r]}`;
      raycastGroup.add(proxy);
      squareProxies.push(proxy);
    }
  }
  scene.add(raycastGroup);

  const hoverMesh = new THREE.Mesh(sqPlaneGeo, materials.hoverHighlightMaterial);
  hoverMesh.position.y = 0.016;
  hoverMesh.visible = false;
  scene.add(hoverMesh);

  const overlayGroup = new THREE.Group();
  scene.add(overlayGroup);

  const legalDotGeo = trackBoardGeo(new THREE.CylinderGeometry(0.165, 0.175, 0.045, 22));
  const ringGeo = trackBoardGeo(new THREE.TorusGeometry(0.4, 0.048, 10, 30));
  ringGeo.rotateX(Math.PI / 2);
  const checkRingGeo = trackBoardGeo(new THREE.TorusGeometry(0.43, 0.056, 10, 32));
  checkRingGeo.rotateX(Math.PI / 2);

  const piecesGroup = new THREE.Group();
  scene.add(piecesGroup);
  const capturedGroup = new THREE.Group();
  scene.add(capturedGroup);

  return {
    renderer,
    scene,
    camera,
    cameraTarget,
    materials,
    pieceCache,
    squareProxies,
    hoverMesh,
    overlayGroup,
    piecesGroup,
    capturedGroup,
    sqPlaneGeo,
    legalDotGeo,
    ringGeo,
    checkRingGeo,
    isSoftwareGl,
    enableShadows,
    initialIsMobile25D,
    dispose: () => {
      for (const g of boardGeos) g.dispose();
      proxyMat.dispose();
      pieceCache.dispose();
      materials.dispose();
      envTarget.dispose();
      renderer.dispose();
    },
  };
}
