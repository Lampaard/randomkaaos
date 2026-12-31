/**
 * Pre-baked offscreen radial glow sprite atlas ("stamp" technique).
 * Drawing cached 64x64 canvases with globalCompositeOperation = 'lighter'
 * avoids costly per-particle radial gradients and keeps CPU/GPU cool.
 */

export interface SpriteAtlas {
  flameHot: HTMLCanvasElement;
  flameAmber: HTMLCanvasElement;
  flameCalm: HTMLCanvasElement;
  sparkWhite: HTMLCanvasElement;
  sparkCyan: HTMLCanvasElement;
  coreHaloRed: HTMLCanvasElement;
  coreHaloBlue: HTMLCanvasElement;
}

function makeGlowSprite(
  size: number,
  stops: Array<[number, string]>
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  for (const [offset, color] of stops) {
    grad.addColorStop(offset, color);
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return canvas;
}

let cachedAtlas: SpriteAtlas | null = null;

export function getSpriteAtlas(): SpriteAtlas {
  if (cachedAtlas) return cachedAtlas;

  cachedAtlas = {
    // Blazing white-gold-crimson furnace flame plume
    flameHot: makeGlowSprite(64, [
      [0.0, 'rgba(255, 250, 224, 0.95)'],
      [0.18, 'rgba(255, 198, 76, 0.72)'],
      [0.44, 'rgba(235, 64, 38, 0.42)'],
      [0.75, 'rgba(130, 14, 18, 0.12)'],
      [1.0, 'rgba(0, 0, 0, 0)'],
    ]),
    // Warm amber-copper industrial glow
    flameAmber: makeGlowSprite(64, [
      [0.0, 'rgba(255, 240, 200, 0.9)'],
      [0.24, 'rgba(245, 158, 11, 0.62)'],
      [0.55, 'rgba(180, 72, 24, 0.28)'],
      [1.0, 'rgba(0, 0, 0, 0)'],
    ]),
    // Serene calm cerulean plasma wisp
    flameCalm: makeGlowSprite(64, [
      [0.0, 'rgba(224, 242, 254, 0.88)'],
      [0.25, 'rgba(96, 165, 250, 0.56)'],
      [0.58, 'rgba(37, 99, 235, 0.22)'],
      [1.0, 'rgba(0, 0, 0, 0)'],
    ]),
    // Sharp electric spark ember
    sparkWhite: makeGlowSprite(32, [
      [0.0, 'rgba(255, 255, 255, 1)'],
      [0.28, 'rgba(255, 210, 120, 0.85)'],
      [0.65, 'rgba(229, 37, 33, 0.25)'],
      [1.0, 'rgba(0, 0, 0, 0)'],
    ]),
    // Electric cyan discharge spark
    sparkCyan: makeGlowSprite(32, [
      [0.0, 'rgba(255, 255, 255, 1)'],
      [0.3, 'rgba(125, 211, 252, 0.88)'],
      [0.65, 'rgba(56, 189, 248, 0.28)'],
      [1.0, 'rgba(0, 0, 0, 0)'],
    ]),
    // Large soft background thermal bed
    coreHaloRed: makeGlowSprite(128, [
      [0.0, 'rgba(229, 37, 33, 0.55)'],
      [0.45, 'rgba(190, 48, 22, 0.2)'],
      [1.0, 'rgba(0, 0, 0, 0)'],
    ]),
    coreHaloBlue: makeGlowSprite(128, [
      [0.0, 'rgba(59, 130, 246, 0.5)'],
      [0.45, 'rgba(30, 64, 175, 0.16)'],
      [1.0, 'rgba(0, 0, 0, 0)'],
    ]),
  };

  return cachedAtlas;
}
