import * as THREE from 'three';
import { hash2d } from './chessBoardTextures';

export function createIvoryAlbedoTexture(maxAnisotropy: number): THREE.CanvasTexture {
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
export function createIvoryBumpTexture(maxAnisotropy: number): THREE.CanvasTexture {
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

export function createIvoryRoughnessTexture(maxAnisotropy: number): THREE.CanvasTexture {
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
export function createCrownRosetteTextures(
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
export function createEbonyTextures(maxAnisotropy: number): {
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

