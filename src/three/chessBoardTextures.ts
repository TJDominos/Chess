import * as THREE from 'three';

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];

export function hash2d(x: number, y: number): number {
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

export function createBoardTopTexture(maxAnisotropy: number): THREE.CanvasTexture {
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

export function createFrameWoodTexture(maxAnisotropy: number): THREE.CanvasTexture {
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

export function createContactShadowTexture(): THREE.CanvasTexture {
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

export function createPieceShadowTexture(): THREE.CanvasTexture {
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
