import * as THREE from 'three';
import {
  createBoardTopTexture,
  createContactShadowTexture,
  createFrameWoodTexture,
  createPieceShadowTexture,
} from './chessBoardTextures';
import {
  createCrownRosetteTextures,
  createEbonyTextures,
  createIvoryAlbedoTexture,
  createIvoryBumpTexture,
  createIvoryRoughnessTexture,
} from './chessPieceTextures';

export interface ChessMaterialBundle {
  boardTopTexture: THREE.CanvasTexture;
  frameWoodTexture: THREE.CanvasTexture;
  contactShadowTexture: THREE.CanvasTexture;
  pieceShadowTexture: THREE.CanvasTexture;
  ivoryAlbedoTexture: THREE.CanvasTexture;
  ivoryBumpTexture: THREE.CanvasTexture;
  ivoryRoughnessTexture: THREE.CanvasTexture;
  ivoryCrownRosetteTexture: THREE.CanvasTexture;
  ivoryCrownRosetteBump: THREE.CanvasTexture;
  ebonyAlbedoTexture: THREE.CanvasTexture;
  ebonyBumpTexture: THREE.CanvasTexture;
  ebonyCrownRosetteTexture: THREE.CanvasTexture;
  boardTopMaterial: THREE.MeshStandardMaterial;
  frameWoodMaterial: THREE.MeshStandardMaterial;
  frameAccentMaterial: THREE.MeshStandardMaterial;
  frameGoldStudMaterial: THREE.MeshStandardMaterial;
  whitePieceMaterial: THREE.MeshPhysicalMaterial;
  whiteTopCapMaterial: THREE.MeshPhysicalMaterial;
  whiteCrownVelvetMaterial: THREE.MeshStandardMaterial;
  trayVelvetMaterial: THREE.MeshStandardMaterial;
  whiteCollarMaterial: THREE.MeshStandardMaterial;
  whiteCreaseMaterial: THREE.MeshStandardMaterial;
  whiteFeltMaterial: THREE.MeshStandardMaterial;
  blackPieceMaterial: THREE.MeshPhysicalMaterial;
  blackTopCapMaterial: THREE.MeshPhysicalMaterial;
  blackCrownVelvetMaterial: THREE.MeshStandardMaterial;
  blackCollarMaterial: THREE.MeshStandardMaterial;
  blackCreaseMaterial: THREE.MeshStandardMaterial;
  blackFeltMaterial: THREE.MeshStandardMaterial;
  pieceShadowMaterial: THREE.MeshBasicMaterial;
  selectedHighlightMaterial: THREE.MeshBasicMaterial;
  selectedRingMaterial: THREE.MeshStandardMaterial;
  lastMoveHighlightMaterial: THREE.MeshBasicMaterial;
  legalDotMaterial: THREE.MeshStandardMaterial;
  legalCaptureRingMaterial: THREE.MeshStandardMaterial;
  threatRingMaterial: THREE.MeshStandardMaterial;
  checkRingMaterial: THREE.MeshStandardMaterial;
  lessonTargetMaterial: THREE.MeshStandardMaterial;
  hintArrowMaterial: THREE.MeshStandardMaterial;
  checkmateArrowMaterial: THREE.MeshStandardMaterial;
  cutoffArrowMaterial: THREE.MeshStandardMaterial;
  stalemateRingMaterial: THREE.MeshStandardMaterial;
  sealedSquareMaterial: THREE.MeshBasicMaterial;
  hoverHighlightMaterial: THREE.MeshBasicMaterial;
  dispose: () => void;
}


export function createChessMaterials(maxAnisotropy: number): ChessMaterialBundle {
  const boardTopTexture = createBoardTopTexture(maxAnisotropy);
  const frameWoodTexture = createFrameWoodTexture(maxAnisotropy);
  const contactShadowTexture = createContactShadowTexture();
  const pieceShadowTexture = createPieceShadowTexture();
  const ivoryAlbedoTexture = createIvoryAlbedoTexture(maxAnisotropy);
  const ivoryBumpTexture = createIvoryBumpTexture(maxAnisotropy);
  const ivoryRoughnessTexture = createIvoryRoughnessTexture(maxAnisotropy);
  const ivoryRosette = createCrownRosetteTextures('ivory', maxAnisotropy);
  const ebonyRosette = createCrownRosetteTextures('ebony', maxAnisotropy);
  const ebonyTex = createEbonyTextures(maxAnisotropy);

  const boardTopMaterial = new THREE.MeshStandardMaterial({
    map: boardTopTexture,
    roughness: 0.56,
    metalness: 0.02,
  });

  const frameWoodMaterial = new THREE.MeshStandardMaterial({
    map: frameWoodTexture,
    roughness: 0.4,
    metalness: 0.05,
  });

  const frameAccentMaterial = new THREE.MeshStandardMaterial({
    color: 0xd8b24c,
    roughness: 0.26,
    metalness: 0.86,
  });

  const frameGoldStudMaterial = new THREE.MeshStandardMaterial({
    color: 0xe6c667,
    roughness: 0.22,
    metalness: 0.9,
  });

  // Matte Frosted Carved Antique Ivory White Pieces (body)
  const whitePieceMaterial = new THREE.MeshPhysicalMaterial({
    color: 0xf4ead6,
    map: ivoryAlbedoTexture,
    bumpMap: ivoryBumpTexture,
    bumpScale: 0.055,
    roughness: 0.94,
    roughnessMap: ivoryRoughnessTexture,
    metalness: 0.0,
    clearcoat: 0.0,
    sheen: 0.2,
    sheenRoughness: 0.88,
    sheenColor: new THREE.Color(0xf7ebd4),
    envMapIntensity: 0.26,
  });

  // Dedicated Overhead-Readable Radial Carved Ivory Crown Cap Material
  const whiteTopCapMaterial = new THREE.MeshPhysicalMaterial({
    color: 0xf6ede0,
    map: ivoryRosette.albedo,
    bumpMap: ivoryRosette.bump,
    bumpScale: 0.06,
    roughness: 0.82,
    metalness: 0.02,
    clearcoat: 0.0,
    envMapIntensity: 0.3,
  });

  // Deep Royal Crimson-Velvet Recessed Crown Cushion (contrasts sharply inside White Queen/King crowns!)
  const whiteCrownVelvetMaterial = new THREE.MeshStandardMaterial({
    color: 0x8a1d17,
    roughness: 0.86,
    metalness: 0.0,
  });

  const whiteCollarMaterial = new THREE.MeshStandardMaterial({
    color: 0xc28d2c,
    roughness: 0.28,
    metalness: 0.8,
    envMapIntensity: 0.92,
  });

  const whiteCreaseMaterial = new THREE.MeshStandardMaterial({
    color: 0x321c0e,
    roughness: 0.74,
    metalness: 0.08,
    envMapIntensity: 0.2,
  });

  const whiteFeltMaterial = new THREE.MeshStandardMaterial({
    color: 0x3b1812,
    roughness: 0.72,
    metalness: 0.06,
  });

  // Carved Satin Obsidian-Ebony Black Pieces (textured wood/stone flutes + soft satin sheen)
  const blackPieceMaterial = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: ebonyTex.albedo,
    bumpMap: ebonyTex.bump,
    bumpScale: 0.045,
    roughness: 0.4,
    metalness: 0.08,
    clearcoat: 0.34,
    clearcoatRoughness: 0.26,
    envMapIntensity: 0.7,
  });

  // Overhead-Readable Carved Ebony & Gold Rosette Top Cap Material
  const blackTopCapMaterial = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: ebonyRosette.albedo,
    bumpMap: ebonyRosette.bump,
    bumpScale: 0.055,
    roughness: 0.42,
    metalness: 0.14,
    clearcoat: 0.24,
    envMapIntensity: 0.7,
  });

  // Rich Crimson Velvet Crown Cushion inside Black Queen/King crowns for crisp top-down separation
  const blackCrownVelvetMaterial = new THREE.MeshStandardMaterial({
    color: 0x7d1b16,
    roughness: 0.85,
    metalness: 0.0,
  });

  // Deep Wine-Mahogany Velvet Lining dedicated to outer captured-piece trays
  const trayVelvetMaterial = new THREE.MeshStandardMaterial({
    color: 0x4f1713,
    roughness: 0.9,
    metalness: 0.0,
  });

  const blackCollarMaterial = new THREE.MeshStandardMaterial({
    color: 0xf0cf6d,
    roughness: 0.2,
    metalness: 0.9,
    envMapIntensity: 1.0,
  });

  const blackCreaseMaterial = new THREE.MeshStandardMaterial({
    color: 0xd6ae4a,
    roughness: 0.3,
    metalness: 0.8,
  });

  const blackFeltMaterial = new THREE.MeshStandardMaterial({
    color: 0x120d0c,
    roughness: 0.8,
    metalness: 0.0,
  });

  const pieceShadowMaterial = new THREE.MeshBasicMaterial({
    map: pieceShadowTexture,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const selectedHighlightMaterial = new THREE.MeshBasicMaterial({
    color: 0xd8b048,
    transparent: true,
    opacity: 0.44,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  const selectedRingMaterial = new THREE.MeshStandardMaterial({
    color: 0xf2cf68,
    emissive: 0xb68922,
    emissiveIntensity: 0.58,
    roughness: 0.25,
    metalness: 0.65,
  });

  const lastMoveHighlightMaterial = new THREE.MeshBasicMaterial({
    color: 0xe6b94c,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const hoverHighlightMaterial = new THREE.MeshBasicMaterial({
    color: 0xfff8e6,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  const legalDotMaterial = new THREE.MeshStandardMaterial({
    color: 0x2f8f5b,
    emissive: 0x1b663e,
    emissiveIntensity: 0.5,
    roughness: 0.28,
    metalness: 0.15,
    transparent: true,
    opacity: 0.92,
  });

  const legalCaptureRingMaterial = new THREE.MeshStandardMaterial({
    color: 0x2f8f5b,
    emissive: 0x1b663e,
    emissiveIntensity: 0.58,
    roughness: 0.25,
    metalness: 0.2,
    transparent: true,
    opacity: 0.95,
  });

  const threatRingMaterial = new THREE.MeshStandardMaterial({
    color: 0xe03c31,
    emissive: 0xa31919,
    emissiveIntensity: 0.62,
    roughness: 0.3,
    metalness: 0.12,
    transparent: true,
    opacity: 0.92,
  });

  const checkRingMaterial = new THREE.MeshStandardMaterial({
    color: 0xf43f5e,
    emissive: 0xbe123c,
    emissiveIntensity: 0.85,
    roughness: 0.22,
    metalness: 0.15,
    transparent: true,
    opacity: 0.96,
  });

  const lessonTargetMaterial = new THREE.MeshStandardMaterial({
    color: 0x2f8f5b,
    emissive: 0x1f6b43,
    emissiveIntensity: 0.58,
    roughness: 0.28,
    metalness: 0.15,
    transparent: true,
    opacity: 0.94,
  });

  const hintArrowMaterial = new THREE.MeshStandardMaterial({
    color: 0xd8b048,
    emissive: 0x997319,
    emissiveIntensity: 0.5,
    roughness: 0.24,
    metalness: 0.55,
    transparent: true,
    opacity: 0.94,
  });

  const checkmateArrowMaterial = new THREE.MeshStandardMaterial({
    color: 0xc81e1e,
    emissive: 0x7f1d1d,
    emissiveIntensity: 0.42,
    roughness: 0.24,
    metalness: 0.14,
    transparent: true,
    opacity: 0.96,
  });

  const cutoffArrowMaterial = new THREE.MeshStandardMaterial({
    color: 0xea8a1e,
    emissive: 0x9a4d09,
    emissiveIntensity: 0.62,
    roughness: 0.24,
    metalness: 0.28,
    transparent: true,
    opacity: 0.9,
  });

  const stalemateRingMaterial = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xb45309,
    emissiveIntensity: 0.75,
    roughness: 0.24,
    metalness: 0.2,
    transparent: true,
    opacity: 0.95,
  });

  const sealedSquareMaterial = new THREE.MeshBasicMaterial({
    color: 0xe11d48,
    transparent: true,
    opacity: 0.26,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  return {
    boardTopTexture,
    frameWoodTexture,
    contactShadowTexture,
    pieceShadowTexture,
    ivoryAlbedoTexture,
    ivoryBumpTexture,
    ivoryRoughnessTexture,
    ivoryCrownRosetteTexture: ivoryRosette.albedo,
    ivoryCrownRosetteBump: ivoryRosette.bump,
    ebonyAlbedoTexture: ebonyTex.albedo,
    ebonyBumpTexture: ebonyTex.bump,
    ebonyCrownRosetteTexture: ebonyRosette.albedo,
    boardTopMaterial,
    frameWoodMaterial,
    frameAccentMaterial,
    frameGoldStudMaterial,
    whitePieceMaterial,
    whiteTopCapMaterial,
    whiteCrownVelvetMaterial,
    trayVelvetMaterial,
    whiteCollarMaterial,
    whiteCreaseMaterial,
    whiteFeltMaterial,
    blackPieceMaterial,
    blackTopCapMaterial,
    blackCrownVelvetMaterial,
    blackCollarMaterial,
    blackCreaseMaterial,
    blackFeltMaterial,
    pieceShadowMaterial,
    selectedHighlightMaterial,
    selectedRingMaterial,
    lastMoveHighlightMaterial,
    legalDotMaterial,
    legalCaptureRingMaterial,
    threatRingMaterial,
    checkRingMaterial,
    lessonTargetMaterial,
    hintArrowMaterial,
    checkmateArrowMaterial,
    cutoffArrowMaterial,
    stalemateRingMaterial,
    sealedSquareMaterial,
    hoverHighlightMaterial,
    dispose: () => {
      boardTopTexture.dispose();
      frameWoodTexture.dispose();
      contactShadowTexture.dispose();
      pieceShadowTexture.dispose();
      ivoryAlbedoTexture.dispose();
      ivoryBumpTexture.dispose();
      ivoryRoughnessTexture.dispose();
      ivoryRosette.albedo.dispose();
      ivoryRosette.bump.dispose();
      ebonyRosette.albedo.dispose();
      ebonyRosette.bump.dispose();
      ebonyTex.albedo.dispose();
      ebonyTex.bump.dispose();
      boardTopMaterial.dispose();
      frameWoodMaterial.dispose();
      frameAccentMaterial.dispose();
      frameGoldStudMaterial.dispose();
      whitePieceMaterial.dispose();
      whiteTopCapMaterial.dispose();
      whiteCrownVelvetMaterial.dispose();
      trayVelvetMaterial.dispose();
      whiteCollarMaterial.dispose();
      whiteCreaseMaterial.dispose();
      whiteFeltMaterial.dispose();
      blackPieceMaterial.dispose();
      blackTopCapMaterial.dispose();
      blackCrownVelvetMaterial.dispose();
      blackCollarMaterial.dispose();
      blackCreaseMaterial.dispose();
      blackFeltMaterial.dispose();
      pieceShadowMaterial.dispose();
      selectedHighlightMaterial.dispose();
      selectedRingMaterial.dispose();
      lastMoveHighlightMaterial.dispose();
      legalDotMaterial.dispose();
      legalCaptureRingMaterial.dispose();
      threatRingMaterial.dispose();
      checkRingMaterial.dispose();
      lessonTargetMaterial.dispose();
      hintArrowMaterial.dispose();
      checkmateArrowMaterial.dispose();
      cutoffArrowMaterial.dispose();
      stalemateRingMaterial.dispose();
      sealedSquareMaterial.dispose();
      hoverHighlightMaterial.dispose();
    },
  };
}
