import * as THREE from 'three';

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
  hoverHighlightMaterial: THREE.MeshBasicMaterial;
  dispose: () => void;
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];

function hash2d(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

/**
 * High-contrast mid-tone Royal Palette engineered so BOTH Frosted Carved Ivory White pieces
 * AND Carved Satin Obsidian-Ebony Black pieces stand out unmistakably on every square:
 * - Light square: Warm Burnished Maple / Sandstone (#D3BC96)
 * - Dark square:  Deep Royal Walnut-Burgundy (#5E2D26)
 */
function drawRoyalSquare(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  isDark: boolean,
  seed: number
): void {
  const baseHex = isDark ? '#5E2D26' : '#D3BC96';
  const grainDarkHex = isDark ? '#3F1B16' : '#B5986D';
  const grainHighlightHex = isDark ? '#783C33' : '#E2CEA9';

  ctx.fillStyle = baseHex;
  ctx.fillRect(x, y, w, h);

  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();

  const grad = ctx.createLinearGradient(x, y, x + w, y + h);
  if (isDark) {
    grad.addColorStop(0, 'rgba(130, 62, 50, 0.16)');
    grad.addColorStop(0.5, 'rgba(0, 0, 0, 0)');
    grad.addColorStop(1, 'rgba(36, 12, 9, 0.22)');
  } else {
    grad.addColorStop(0, 'rgba(240, 224, 194, 0.22)');
    grad.addColorStop(0.5, 'rgba(0, 0, 0, 0)');
    grad.addColorStop(1, 'rgba(155, 124, 82, 0.20)');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, w, h);

  ctx.strokeStyle = grainDarkHex;
  ctx.lineWidth = isDark ? 1.4 : 1.15;
  const lineCount = isDark ? 24 : 18;
  for (let i = 0; i < lineCount; i++) {
    const gy = y + (i / lineCount) * h + (hash2d(seed, i) - 0.5) * 4;
    ctx.globalAlpha = isDark ? 0.14 + hash2d(i, seed) * 0.12 : 0.1 + hash2d(i, seed) * 0.08;
    ctx.beginPath();
    ctx.moveTo(x, gy);
    const cp1y = gy + (hash2d(seed + 3, i) - 0.5) * 7;
    const cp2y = gy + (hash2d(seed + 7, i) - 0.5) * 7;
    ctx.bezierCurveTo(x + w * 0.33, cp1y, x + w * 0.66, cp2y, x + w, gy);
    ctx.stroke();
  }

  ctx.strokeStyle = grainHighlightHex;
  ctx.lineWidth = 1.1;
  for (let i = 0; i < 7; i++) {
    const gy = y + (i / 7) * h + hash2d(seed + 19, i) * 9;
    ctx.globalAlpha = isDark ? 0.08 : 0.1;
    ctx.beginPath();
    ctx.moveTo(x, gy);
    ctx.bezierCurveTo(x + w * 0.35, gy + 3, x + w * 0.65, gy - 3, x + w, gy);
    ctx.stroke();
  }

  ctx.globalAlpha = isDark ? 0.16 : 0.22;
  ctx.strokeStyle = isDark ? '#C9A44C' : '#9E8055';
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);

  ctx.restore();
}

function createBoardTopTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const sq = size / 8;
  for (let rank = 0; rank < 8; rank++) {
    for (let file = 0; file < 8; file++) {
      const isDark = (rank + file) % 2 === 1;
      drawRoyalSquare(ctx, file * sq, rank * sq, sq, sq, isDark, rank * 17 + file * 13 + 3);
    }
  }

  ctx.font = '700 19px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.textBaseline = 'top';
  for (let rank = 0; rank < 8; rank++) {
    const isDarkLeft = (rank + 0) % 2 === 1;
    ctx.fillStyle = isDarkLeft ? 'rgba(242, 224, 188, 0.88)' : 'rgba(84, 38, 30, 0.84)';
    ctx.textAlign = 'left';
    ctx.fillText(RANKS[rank], 8, rank * sq + 7);

    const isDarkRight = (rank + 7) % 2 === 1;
    ctx.fillStyle = isDarkRight ? 'rgba(242, 224, 188, 0.62)' : 'rgba(84, 38, 30, 0.62)';
    ctx.textAlign = 'right';
    ctx.fillText(RANKS[rank], size - 8, rank * sq + 7);
  }

  ctx.textBaseline = 'bottom';
  for (let file = 0; file < 8; file++) {
    const isDarkBottom = (7 + file) % 2 === 1;
    ctx.fillStyle = isDarkBottom ? 'rgba(242, 224, 188, 0.88)' : 'rgba(84, 38, 30, 0.84)';
    ctx.textAlign = 'right';
    ctx.fillText(FILES[file], (file + 1) * sq - 8, size - 7);

    const isDarkTop = (0 + file) % 2 === 1;
    ctx.fillStyle = isDarkTop ? 'rgba(242, 224, 188, 0.62)' : 'rgba(84, 38, 30, 0.62)';
    ctx.textAlign = 'left';
    ctx.fillText(FILES[file], file * sq + 8, 24);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.min(8, maxAnisotropy);
  texture.needsUpdate = true;
  return texture;
}

function createFrameWoodTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#2B130F';
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = '#160806';
  ctx.lineWidth = 2.2;
  for (let i = 0; i < 48; i++) {
    const y = (i / 48) * size;
    ctx.globalAlpha = 0.25;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(
      size * 0.35,
      y + (hash2d(i, 19) - 0.5) * 14,
      size * 0.7,
      y + (hash2d(i, 41) - 0.5) * 14,
      size,
      y
    );
    ctx.stroke();
  }

  ctx.strokeStyle = '#4A211A';
  ctx.lineWidth = 1.6;
  for (let i = 0; i < 26; i++) {
    const y = (i / 26) * size;
    ctx.globalAlpha = 0.16;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y + (hash2d(i, 99) - 0.5) * 10);
    ctx.stroke();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = Math.min(8, maxAnisotropy);
  texture.needsUpdate = true;
  return texture;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    size * 0.22,
    size / 2,
    size / 2,
    size * 0.5
  );
  grad.addColorStop(0, 'rgba(30, 16, 12, 0.36)');
  grad.addColorStop(0.65, 'rgba(30, 16, 12, 0.16)');
  grad.addColorStop(1, 'rgba(30, 16, 12, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

function createPieceShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    size * 0.15,
    size / 2,
    size / 2,
    size * 0.5
  );
  grad.addColorStop(0, 'rgba(20, 10, 8, 0.54)');
  grad.addColorStop(0.55, 'rgba(20, 10, 8, 0.28)');
  grad.addColorStop(1, 'rgba(20, 10, 8, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

/**
 * Procedural Carved Frosted Antique Ivory Body Texture (sRGB):
 * Combines vertical carved flutes (around U), horizontal lathe-turned patina lines (along V),
 * and frosted antique ivory mottling so BOTH vertical silhouettes AND overhead foreshortened faces
 * read with delicate hand-carved detail rather than a solid mass.
 */
function createIvoryAlbedoTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Vertical sculptural antique-ivory shading (base warmer/darker, crown luminous frosted ivory)
  const bg = ctx.createLinearGradient(0, size, 0, 0);
  bg.addColorStop(0.0, '#D2B890');
  bg.addColorStop(0.22, '#E2CFAF');
  bg.addColorStop(0.58, '#EDE1CB');
  bg.addColorStop(0.86, '#F2E8D5');
  bg.addColorStop(1.0, '#E3D1B2');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  // Subtle vertical carved classical column flutes (16 flutes around circumference -> visible from overhead!)
  const fluteCount = 16;
  const fluteW = size / fluteCount;
  for (let i = 0; i < fluteCount; i++) {
    const fx = i * fluteW;
    const fg = ctx.createLinearGradient(fx, 0, fx + fluteW, 0);
    fg.addColorStop(0.0, 'rgba(110, 79, 48, 0.22)');
    fg.addColorStop(0.22, 'rgba(255, 252, 245, 0.26)');
    fg.addColorStop(0.5, 'rgba(255, 250, 240, 0.05)');
    fg.addColorStop(0.78, 'rgba(128, 94, 58, 0.16)');
    fg.addColorStop(1.0, 'rgba(110, 79, 48, 0.22)');
    ctx.fillStyle = fg;
    ctx.fillRect(fx, 0, fluteW, size);
  }

  // Frosted alabaster-ivory matte mineral dabs
  for (let i = 0; i < 2400; i++) {
    const px = Math.floor(hash2d(i * 1.17, 3.1) * size);
    const py = Math.floor(hash2d(i * 2.31, 7.9) * size);
    const r = 1.5 + hash2d(i, 4.7) * 2.8;
    const bright = hash2d(px, py) > 0.48;
    ctx.fillStyle = bright ? 'rgba(255, 251, 242, 0.30)' : 'rgba(130, 99, 66, 0.20)';
    ctx.fillRect(px, py, r, r);
  }

  // Organic Schreger cross-grain striations
  for (let i = 0; i < 42; i++) {
    const y = (i / 42) * size;
    ctx.lineWidth = i % 3 === 0 ? 1.8 : 1.1;
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(124, 92, 59, 0.24)' : 'rgba(255, 249, 238, 0.26)';
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(
      size * 0.33,
      y + (hash2d(i, 11) - 0.5) * 8,
      size * 0.66,
      y + (hash2d(i, 29) - 0.5) * 8,
      size,
      y
    );
    ctx.stroke();
  }

  // Crisp turned horizontal lathe contour bands with warm patina crevices
  for (let i = 1; i < 12; i++) {
    const y = (i / 12) * size;
    ctx.strokeStyle = 'rgba(90, 62, 37, 0.42)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 252, 244, 0.48)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(0, y + 3);
    ctx.lineTo(size, y + 3);
    ctx.stroke();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.anisotropy = Math.min(8, maxAnisotropy);
  texture.needsUpdate = true;
  return texture;
}

/**
 * Procedural Carved Ivory Bump Map (Linear):
 * Vertical classical flutes + horizontal lathe grooves + frosted stone grain.
 */
function createIvoryBumpTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  // Vertical carved flutes matching albedo
  const fluteCount = 16;
  const fluteW = size / fluteCount;
  for (let i = 0; i < fluteCount; i++) {
    const fx = i * fluteW;
    const fg = ctx.createLinearGradient(fx, 0, fx + fluteW, 0);
    fg.addColorStop(0.0, 'rgba(42, 42, 42, 0.72)');
    fg.addColorStop(0.28, 'rgba(218, 218, 218, 0.65)');
    fg.addColorStop(0.5, 'rgba(165, 165, 165, 0.35)');
    fg.addColorStop(0.76, 'rgba(210, 210, 210, 0.55)');
    fg.addColorStop(1.0, 'rgba(42, 42, 42, 0.72)');
    ctx.fillStyle = fg;
    ctx.fillRect(fx, 0, fluteW, size);
  }

  // Frosted matte micro-grain
  for (let i = 0; i < 4800; i++) {
    const px = Math.floor(hash2d(i * 1.73, 13.7) * size);
    const py = Math.floor(hash2d(i * 3.11, 21.3) * size);
    const sz = i % 4 === 0 ? 3 : 2;
    const shade = 78 + Math.floor(hash2d(px + 5, py + 9) * 100);
    ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
    ctx.fillRect(px, py, sz, sz);
  }

  // Deeply carved horizontal lathe grooves
  for (let i = 1; i < 12; i++) {
    const y = (i / 12) * size;
    ctx.strokeStyle = 'rgba(24, 24, 24, 0.85)';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(235, 235, 235, 0.78)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(0, y + 3.2);
    ctx.lineTo(size, y + 3.2);
    ctx.stroke();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.anisotropy = Math.min(8, maxAnisotropy);
  texture.needsUpdate = true;
  return texture;
}

function createIvoryRoughnessTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = 'rgb(214,214,214)';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 3200; i++) {
    const px = Math.floor(hash2d(i * 2.13, 5.7) * size);
    const py = Math.floor(hash2d(i * 4.07, 17.1) * size);
    const val = 186 + Math.floor(hash2d(px, py) * 56);
    ctx.fillStyle = `rgb(${val},${val},${val})`;
    ctx.fillRect(px, py, 2, 2);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = Math.min(4, maxAnisotropy);
  texture.needsUpdate = true;
  return texture;
}

/**
 * Radial Carved Crown / Top-Cap Rosette Texture (specifically crafted for 52°–71° overhead viewing!):
 * Draws concentric turned rings, 12-petal radial fluted sunburst carving, and engraved medallion grooves
 * so the TOP of every Pawn, Rook, Bishop, Queen, and King looks intricately sculpted from above!
 */
function createCrownRosetteTextures(
  variant: 'ivory' | 'ebony',
  maxAnisotropy: number
): { albedo: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const size = 512;
  const cx = size / 2;
  const cy = size / 2;

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const actx = albedoCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext('2d')!;

  const isIvory = variant === 'ivory';

  // Radial base fill
  const rad = actx.createRadialGradient(cx, cy, size * 0.04, cx, cy, size * 0.5);
  if (isIvory) {
    rad.addColorStop(0.0, '#F5ECDA');
    rad.addColorStop(0.32, '#EADCC3');
    rad.addColorStop(0.68, '#DECAA7');
    rad.addColorStop(1.0, '#C5A87D');
  } else {
    rad.addColorStop(0.0, '#3C322E');
    rad.addColorStop(0.35, '#251E1C');
    rad.addColorStop(0.72, '#1A1514');
    rad.addColorStop(1.0, '#100C0B');
  }
  actx.fillStyle = rad;
  actx.fillRect(0, 0, size, size);

  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);

  // 12-petal radial carved royal rosette rays (clearly readable from 52°–71° camera!)
  const petals = 12;
  for (let i = 0; i < petals; i++) {
    const a0 = (i / petals) * Math.PI * 2;
    const a1 = ((i + 0.5) / petals) * Math.PI * 2;

    // Albedo carved groove + bevel highlight
    actx.strokeStyle = isIvory ? 'rgba(84, 55, 31, 0.55)' : 'rgba(218, 178, 86, 0.42)';
    actx.lineWidth = 4.2;
    actx.beginPath();
    actx.moveTo(cx + Math.cos(a0) * 34, cy + Math.sin(a0) * 34);
    actx.lineTo(cx + Math.cos(a0) * 238, cy + Math.sin(a0) * 238);
    actx.stroke();

    actx.strokeStyle = isIvory ? 'rgba(255, 251, 242, 0.52)' : 'rgba(98, 84, 76, 0.45)';
    actx.lineWidth = 3.0;
    actx.beginPath();
    actx.moveTo(cx + Math.cos(a1) * 44, cy + Math.sin(a1) * 44);
    actx.lineTo(cx + Math.cos(a1) * 232, cy + Math.sin(a1) * 232);
    actx.stroke();

    // Bump carved radial flute
    bctx.strokeStyle = 'rgba(24, 24, 24, 0.9)';
    bctx.lineWidth = 5.0;
    bctx.beginPath();
    bctx.moveTo(cx + Math.cos(a0) * 34, cy + Math.sin(a0) * 34);
    bctx.lineTo(cx + Math.cos(a0) * 240, cy + Math.sin(a0) * 240);
    bctx.stroke();

    bctx.strokeStyle = 'rgba(235, 235, 235, 0.8)';
    bctx.lineWidth = 4.0;
    bctx.beginPath();
    bctx.moveTo(cx + Math.cos(a1) * 44, cy + Math.sin(a1) * 44);
    bctx.lineTo(cx + Math.cos(a1) * 234, cy + Math.sin(a1) * 234);
    bctx.stroke();
  }

  // Concentric lathe-turned crown rings
  for (const r of [48, 108, 168, 220]) {
    actx.strokeStyle = isIvory ? 'rgba(84, 55, 31, 0.62)' : 'rgba(226, 188, 86, 0.55)';
    actx.lineWidth = r === 168 ? 5.5 : 3.5;
    actx.beginPath();
    actx.arc(cx, cy, r, 0, Math.PI * 2);
    actx.stroke();

    actx.strokeStyle = isIvory ? 'rgba(255, 251, 242, 0.55)' : 'rgba(110, 96, 86, 0.35)';
    actx.lineWidth = 2.5;
    actx.beginPath();
    actx.arc(cx, cy, r + 4, 0, Math.PI * 2);
    actx.stroke();

    bctx.strokeStyle = 'rgba(20, 20, 20, 0.9)';
    bctx.lineWidth = 5;
    bctx.beginPath();
    bctx.arc(cx, cy, r, 0, Math.PI * 2);
    bctx.stroke();

    bctx.strokeStyle = 'rgba(232, 232, 232, 0.8)';
    bctx.lineWidth = 3;
    bctx.beginPath();
    bctx.arc(cx, cy, r + 4, 0, Math.PI * 2);
    bctx.stroke();
  }

  // Center jewel/medallion boss
  actx.fillStyle = isIvory ? '#9A6C26' : '#E2BC56';
  actx.beginPath();
  actx.arc(cx, cy, 26, 0, Math.PI * 2);
  actx.fill();

  const albedo = new THREE.CanvasTexture(albedoCanvas);
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.anisotropy = Math.min(8, maxAnisotropy);
  albedo.needsUpdate = true;

  const bump = new THREE.CanvasTexture(bumpCanvas);
  bump.anisotropy = Math.min(8, maxAnisotropy);
  bump.needsUpdate = true;

  return { albedo, bump };
}

/**
 * Procedural Hand-Turned Satin Obsidian-Ebony Texture for Black Pieces:
 * Adds fine vertical charcoal-ebony flutes, warm smoked-walnut wood pores, and turned bands
 * so Black pieces also look carved and refined instead of flat black silhouettes.
 */
function createEbonyTextures(maxAnisotropy: number): {
  albedo: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
} {
  const size = 512;

  const aCanvas = document.createElement('canvas');
  aCanvas.width = size;
  aCanvas.height = size;
  const actx = aCanvas.getContext('2d')!;

  const bCanvas = document.createElement('canvas');
  bCanvas.width = size;
  bCanvas.height = size;
  const bctx = bCanvas.getContext('2d')!;

  const grad = actx.createLinearGradient(0, size, 0, 0);
  grad.addColorStop(0.0, '#14100F');
  grad.addColorStop(0.45, '#241D1B');
  grad.addColorStop(0.85, '#302724');
  grad.addColorStop(1.0, '#211B19');
  actx.fillStyle = grad;
  actx.fillRect(0, 0, size, size);

  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);

  // 16 subtle vertical sculpted flutes
  const fluteCount = 16;
  const fluteW = size / fluteCount;
  for (let i = 0; i < fluteCount; i++) {
    const fx = i * fluteW;
    const ag = actx.createLinearGradient(fx, 0, fx + fluteW, 0);
    ag.addColorStop(0.0, 'rgba(8, 6, 5, 0.55)');
    ag.addColorStop(0.32, 'rgba(82, 68, 60, 0.34)');
    ag.addColorStop(0.68, 'rgba(20, 16, 15, 0.25)');
    ag.addColorStop(1.0, 'rgba(8, 6, 5, 0.55)');
    actx.fillStyle = ag;
    actx.fillRect(fx, 0, fluteW, size);

    const bg = bctx.createLinearGradient(fx, 0, fx + fluteW, 0);
    bg.addColorStop(0.0, 'rgba(40, 40, 40, 0.7)');
    bg.addColorStop(0.35, 'rgba(210, 210, 210, 0.6)');
    bg.addColorStop(1.0, 'rgba(40, 40, 40, 0.7)');
    bctx.fillStyle = bg;
    bctx.fillRect(fx, 0, fluteW, size);
  }

  // Fine ebony wood pores & lathe-turned bands
  for (let i = 1; i < 12; i++) {
    const y = (i / 12) * size;
    actx.strokeStyle = 'rgba(110, 92, 74, 0.28)';
    actx.lineWidth = 2.0;
    actx.beginPath();
    actx.moveTo(0, y);
    actx.lineTo(size, y);
    actx.stroke();

    bctx.strokeStyle = 'rgba(25, 25, 25, 0.8)';
    bctx.lineWidth = 2.6;
    bctx.beginPath();
    bctx.moveTo(0, y);
    bctx.lineTo(size, y);
    bctx.stroke();
  }

  const albedo = new THREE.CanvasTexture(aCanvas);
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.wrapS = THREE.RepeatWrapping;
  albedo.wrapT = THREE.ClampToEdgeWrapping;
  albedo.anisotropy = Math.min(8, maxAnisotropy);
  albedo.needsUpdate = true;

  const bump = new THREE.CanvasTexture(bCanvas);
  bump.wrapS = THREE.RepeatWrapping;
  bump.wrapT = THREE.ClampToEdgeWrapping;
  bump.anisotropy = Math.min(8, maxAnisotropy);
  bump.needsUpdate = true;

  return { albedo, bump };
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
      hoverHighlightMaterial.dispose();
    },
  };
}
