import * as THREE from 'three';
import type { LiveryStyle } from '../types/game';

export function createAsphaltTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#252930';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle aggregate grain
  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 30 + Math.floor(Math.random() * 24);
    ctx.fillStyle = `rgb(${v}, ${v + 2}, ${v + 5})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Rubbered racing groove
  const groove = ctx.createLinearGradient(0, 0, 512, 0);
  groove.addColorStop(0, 'rgba(15, 17, 20, 0)');
  groove.addColorStop(0.28, 'rgba(12, 14, 18, 0.22)');
  groove.addColorStop(0.5, 'rgba(12, 14, 18, 0.3)');
  groove.addColorStop(0.72, 'rgba(12, 14, 18, 0.22)');
  groove.addColorStop(1, 'rgba(15, 17, 20, 0)');
  ctx.fillStyle = groove;
  ctx.fillRect(0, 0, 512, 512);

  // White edge track boundary lines
  ctx.fillStyle = 'rgba(235, 240, 248, 0.85)';
  ctx.fillRect(18, 0, 8, 512);
  ctx.fillRect(486, 0, 8, 512);

  // Subtle center dashed guide
  ctx.fillStyle = 'rgba(235, 240, 248, 0.22)';
  for (let y = 0; y < 512; y += 64) {
    ctx.fillRect(253, y + 8, 6, 30);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = maxAnisotropy;
  return texture;
}

export function createStraightAsphaltTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Charcoal asphalt base
  ctx.fillStyle = '#2b2e35';
  ctx.fillRect(0, 0, 512, 512);

  // Diagonal ribbed asphalt weave matching reference track
  ctx.strokeStyle = 'rgba(18, 20, 26, 0.42)';
  ctx.lineWidth = 10;
  for (let offset = -512; offset < 1024; offset += 24) {
    ctx.beginPath();
    ctx.moveTo(offset, 0);
    ctx.lineTo(offset + 512, 512);
    ctx.stroke();
  }

  // Fine asphalt speckle
  for (let i = 0; i < 4000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 34 + Math.floor(Math.random() * 18);
    ctx.fillStyle = `rgb(${v}, ${v + 2}, ${v + 6})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Crisp white dashed centerline
  ctx.fillStyle = '#f8fafc';
  for (let y = 12; y < 512; y += 64) {
    ctx.fillRect(247, y, 18, 34);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = maxAnisotropy;
  return texture;
}

export function createHighwayAsphaltTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#242830';
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 6000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 28 + Math.floor(Math.random() * 20);
    ctx.fillStyle = `rgb(${v}, ${v + 2}, ${v + 5})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Subtle tire wear tracks across 4 highway lanes
  const laneCenters = [84, 198, 314, 428];
  for (const cx of laneCenters) {
    const g = ctx.createLinearGradient(cx - 44, 0, cx + 44, 0);
    g.addColorStop(0, 'rgba(10, 12, 16, 0)');
    g.addColorStop(0.5, 'rgba(10, 12, 16, 0.24)');
    g.addColorStop(1, 'rgba(10, 12, 16, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(cx - 44, 0, 88, 512);
  }

  // Outer solid white shoulder lines
  ctx.fillStyle = 'rgba(248, 250, 252, 0.92)';
  ctx.fillRect(14, 0, 10, 512);
  ctx.fillRect(488, 0, 10, 512);

  // Center double amber/yellow highway divider
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(247, 0, 6, 512);
  ctx.fillRect(259, 0, 6, 512);

  // White dashed lane dividers separating the 4 lanes
  ctx.fillStyle = 'rgba(248, 250, 252, 0.82)';
  for (let y = 14; y < 512; y += 64) {
    ctx.fillRect(136, y, 7, 34);
    ctx.fillRect(369, y, 7, 34);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = maxAnisotropy;
  return texture;
}

export function createCityBoulevardAsphaltTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#2b3038';
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 4800; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 34 + Math.floor(Math.random() * 18);
    ctx.fillStyle = `rgb(${v}, ${v + 2}, ${v + 6})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Subtle multi-lane tire polish
  const laneCenters = [78, 194, 318, 434];
  for (const cx of laneCenters) {
    const g = ctx.createLinearGradient(cx - 42, 0, cx + 42, 0);
    g.addColorStop(0, 'rgba(12, 14, 18, 0)');
    g.addColorStop(0.5, 'rgba(12, 14, 18, 0.2)');
    g.addColorStop(1, 'rgba(12, 14, 18, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(cx - 42, 0, 84, 512);
  }

  // Crisp curb-edge white lines
  ctx.fillStyle = 'rgba(248, 250, 252, 0.9)';
  ctx.fillRect(14, 0, 10, 512);
  ctx.fillRect(488, 0, 10, 512);

  // Double amber center median line
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(247, 0, 6, 512);
  ctx.fillRect(259, 0, 6, 512);

  // White dashed lane dividers
  ctx.fillStyle = 'rgba(248, 250, 252, 0.85)';
  for (let y = 12; y < 512; y += 64) {
    ctx.fillRect(134, y, 7, 36);
    ctx.fillRect(371, y, 7, 36);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = maxAnisotropy;
  return texture;
}

export function createSkyscraperWindowTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#1b2432';
  ctx.fillRect(0, 0, 256, 512);

  const cols = 8;
  const rows = 20;
  const cellW = 256 / cols;
  const cellH = 512 / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const litRoll = Math.random();
      if (litRoll > 0.68) {
        ctx.fillStyle = litRoll > 0.86 ? '#bae6fd' : '#fde68a';
      } else if (litRoll > 0.35) {
        ctx.fillStyle = '#334863';
      } else {
        ctx.fillStyle = '#223146';
      }
      ctx.fillRect(c * cellW + 3, r * cellH + 4, cellW - 6, cellH - 8);
    }
  }

  // Horizontal floor bands
  ctx.fillStyle = '#111824';
  for (let r = 0; r < rows; r++) {
    ctx.fillRect(0, r * cellH, 256, 3);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = maxAnisotropy;
  return texture;
}

export function createPolicePlateTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#090d14';
  ctx.fillRect(0, 0, 256, 96);

  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, 248, 88);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 44px "Chakra Petch", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('POLICE', 128, 50);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  return texture;
}

export function createRoadEndDecalTexture(
  label: 'START' | 'FINISH',
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#282b32';
  ctx.fillRect(0, 0, 512, 256);

  ctx.strokeStyle = 'rgba(18, 20, 26, 0.35)';
  ctx.lineWidth = 8;
  for (let offset = -256; offset < 768; offset += 22) {
    ctx.beginPath();
    ctx.moveTo(offset, 0);
    ctx.lineTo(offset + 256, 256);
    ctx.stroke();
  }

  ctx.fillStyle = '#f8fafc';
  ctx.font = '800 108px "Chakra Petch", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 256, 132);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  return texture;
}

export function createCurbTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const stripeCount = 4;
  const stripeH = 256 / stripeCount;
  for (let i = 0; i < stripeCount; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#e11d1d' : '#f8fafc';
    ctx.fillRect(0, i * stripeH, 256, stripeH);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = maxAnisotropy;
  return texture;
}

export function createCheckeredTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  const cols = 22;
  const rows = 4;
  const cw = 512 / cols;
  const ch = 128 / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#f8fafc' : '#111827';
      ctx.fillRect(c * cw, r * ch, Math.ceil(cw), Math.ceil(ch));
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  return texture;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(128, 128, 18, 128, 128, 124);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.35)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function createPumpSignTexture(
  bayNumber: number,
  shortLabel: string,
  accentHex: string,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0f141c';
  ctx.fillRect(0, 0, 512, 256);

  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, 496, 240);

  ctx.fillStyle = accentHex;
  ctx.fillRect(8, 8, 496, 56);

  ctx.fillStyle = '#090b0f';
  ctx.font = 'bold 34px "Chakra Petch", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`BAY 0${bayNumber} · FUEL PUMP`, 256, 36);

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 74px "Chakra Petch", sans-serif';
  ctx.fillText(shortLabel, 256, 152);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('DRIVE IN TO SWAP FUEL', 256, 214);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  return texture;
}

export function createCarLiveryTexture(
  baseHex: string,
  livery: LiveryStyle,
  carNumber: string,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 512, 512);

  const isLight = baseHex.toLowerCase() === '#e8ecf2';
  const stripeColor = isLight ? '#111827' : '#f8fafc';
  const accentColor = '#f59e0b';

  if (livery === 'twin_stripe') {
    ctx.fillStyle = stripeColor;
    ctx.fillRect(206, 0, 38, 512);
    ctx.fillRect(268, 0, 38, 512);
    ctx.fillStyle = accentColor;
    ctx.fillRect(196, 0, 6, 512);
    ctx.fillRect(310, 0, 6, 512);
  } else if (livery === 'side_number') {
    ctx.fillStyle = accentColor;
    ctx.fillRect(0, 224, 512, 64);
    ctx.fillStyle = '#0b0d10';
    ctx.fillRect(186, 186, 140, 140);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 78px "Chakra Petch", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(carNumber || '07', 256, 258);
  } else if (livery === 'carbon_hood') {
    ctx.fillStyle = '#181c24';
    ctx.fillRect(72, 0, 368, 250);
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 2;
    for (let y = 0; y < 250; y += 10) {
      ctx.beginPath();
      ctx.moveTo(72, y);
      ctx.lineTo(440, y);
      ctx.stroke();
    }
    ctx.fillStyle = accentColor;
    ctx.fillRect(72, 244, 368, 8);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  return texture;
}
