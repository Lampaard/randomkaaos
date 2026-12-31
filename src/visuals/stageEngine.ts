/**
 * Zero-GC typed-array simulation core for live stage flames, rising embers,
 * and midpoint-displaced electric lightning arcs.
 *
 * Designed specifically for ultra-low CPU/GPU load during long live
 * presentations: fixed-capacity Float32Array pools, zero per-frame allocations,
 * and adaptive quality throttling.
 */

export type QualityTier = 'low' | 'medium' | 'high' | 'ultra';
export type RenderQuality = 'auto' | QualityTier;

export interface QualityBudget {
  label: string;
  maxParticles: number;
  maxBolts: number;
  boltDepth: number;
  targetFrameMs: number;
  dprCap: number;
  maxWidth: number;
  galaxyCount: number;
  galaxyTheta: number;
  voronoiSites: number;
  rigidBodies: number;
  physicsSubsteps: number;
  verletCols: number;
  verletRows: number;
  threePoints: number;
  threeStarCount: number;
  threeTerrainSegs: number;
  glowEnabled: boolean;
}

export const QUALITY_ORDER: RenderQuality[] = ['auto', 'low', 'medium', 'high', 'ultra'];

export const QUALITY_BUDGETS: Record<QualityTier, QualityBudget> = {
  low: {
    label: 'Low',
    maxParticles: 48,
    maxBolts: 2,
    boltDepth: 3, // 9 vertices per bolt
    targetFrameMs: 40, // steady ~25fps for weak CPUs/GPUs
    dprCap: 1.0,
    maxWidth: 960,
    galaxyCount: 180,
    galaxyTheta: 1.25,
    voronoiSites: 18,
    rigidBodies: 12,
    physicsSubsteps: 1,
    verletCols: 16,
    verletRows: 5,
    threePoints: 1600,
    threeStarCount: 160,
    threeTerrainSegs: 40,
    glowEnabled: false,
  },
  medium: {
    label: 'Medium',
    maxParticles: 110,
    maxBolts: 4,
    boltDepth: 4, // 17 vertices per bolt
    targetFrameMs: 22, // ~45fps balanced
    dprCap: 1.25,
    maxWidth: 1280,
    galaxyCount: 480,
    galaxyTheta: 0.9,
    voronoiSites: 34,
    rigidBodies: 24,
    physicsSubsteps: 2,
    verletCols: 24,
    verletRows: 7,
    threePoints: 3800,
    threeStarCount: 320,
    threeTerrainSegs: 64,
    glowEnabled: true,
  },
  high: {
    label: 'High',
    maxParticles: 170,
    maxBolts: 6,
    boltDepth: 5, // 33 vertices per bolt
    targetFrameMs: 16, // up to 60fps
    dprCap: 1.5,
    maxWidth: 1600,
    galaxyCount: 1100,
    galaxyTheta: 0.68,
    voronoiSites: 56,
    rigidBodies: 40,
    physicsSubsteps: 3,
    verletCols: 34,
    verletRows: 9,
    threePoints: 7200,
    threeStarCount: 520,
    threeTerrainSegs: 96,
    glowEnabled: true,
  },
  ultra: {
    label: 'Ultra',
    maxParticles: 240,
    maxBolts: 8,
    boltDepth: 5, // 33 vertices per bolt
    targetFrameMs: 16, // full 60fps native
    dprCap: 2.0,
    maxWidth: 2560,
    galaxyCount: 2400,
    galaxyTheta: 0.52,
    voronoiSites: 86,
    rigidBodies: 64,
    physicsSubsteps: 4,
    verletCols: 44,
    verletRows: 11,
    threePoints: 12000,
    threeStarCount: 800,
    threeTerrainSegs: 128,
    glowEnabled: true,
  },
};

export interface ParticlePool {
  capacity: number;
  x: Float32Array;
  y: Float32Array;
  vx: Float32Array;
  vy: Float32Array;
  life: Float32Array;
  maxLife: Float32Array;
  size: Float32Array;
  heat: Float32Array; // 0..1 (1 = white-hot core, 0 = fading ash/cool)
  kind: Uint8Array;   // 0 = flame plume, 1 = flying ember spark, 2 = calm wisp
  alive: Uint8Array;
  cursor: number;
}

export function createParticlePool(capacity = 180): ParticlePool {
  return {
    capacity,
    x: new Float32Array(capacity),
    y: new Float32Array(capacity),
    vx: new Float32Array(capacity),
    vy: new Float32Array(capacity),
    life: new Float32Array(capacity),
    maxLife: new Float32Array(capacity),
    size: new Float32Array(capacity),
    heat: new Float32Array(capacity),
    kind: new Uint8Array(capacity),
    alive: new Uint8Array(capacity),
    cursor: 0,
  };
}

export function spawnParticle(
  pool: ParticlePool,
  x: number,
  y: number,
  vx: number,
  vy: number,
  maxLife: number,
  size: number,
  heat: number,
  kind: 0 | 1 | 2
): void {
  const i = pool.cursor;
  pool.cursor = (pool.cursor + 1) % pool.capacity;
  pool.x[i] = x;
  pool.y[i] = y;
  pool.vx[i] = vx;
  pool.vy[i] = vy;
  pool.life[i] = maxLife;
  pool.maxLife[i] = Math.max(0.05, maxLife);
  pool.size[i] = size;
  pool.heat[i] = Math.max(0, Math.min(1, heat));
  pool.kind[i] = kind;
  pool.alive[i] = 1;
}

export function stepParticlePool(
  pool: ParticlePool,
  dt: number,
  width: number,
  chaos: number,
  energy: number,
  phase: number
): number {
  const safeDt = Math.max(0.004, Math.min(0.05, dt));
  let activeCount = 0;

  for (let i = 0; i < pool.capacity; i += 1) {
    if (pool.alive[i] === 0) continue;
    pool.life[i] -= safeDt;
    if (pool.life[i] <= 0) {
      pool.alive[i] = 0;
      continue;
    }

    const kind = pool.kind[i];
    const ratio = pool.life[i] / pool.maxLife[i];

    // Smooth turbulence curl without allocating noise objects
    const sway =
      Math.sin(phase * 2.1 + pool.y[i] * 0.015 + i * 0.37) *
      (16 + chaos * 95 + energy * 45);

    pool.vx[i] += sway * safeDt * (kind === 1 ? 1.8 : 0.7);
    pool.vx[i] *= kind === 1 ? 0.96 : 0.93;

    // Buoyant lift
    const lift = kind === 0 ? -90 - chaos * 130 - energy * 80 : kind === 1 ? -65 - energy * 120 : -28;
    pool.vy[i] += lift * safeDt;
    pool.vy[i] *= 0.97;

    pool.x[i] += pool.vx[i] * safeDt;
    pool.y[i] += pool.vy[i] * safeDt;

    // Wrap horizontally so embers never die abruptly at viewport edge
    if (pool.x[i] < -40) pool.x[i] = width + 40;
    else if (pool.x[i] > width + 40) pool.x[i] = -40;

    pool.heat[i] = Math.max(0, Math.min(1, ratio * (kind === 1 ? 1.25 : 1.0)));
    activeCount += 1;
  }

  return activeCount;
}

export interface BoltBuffer {
  maxPoints: number;
  pointsX: Float32Array;
  pointsY: Float32Array;
  count: number;
  life: number;
  maxLife: number;
  thickness: number;
  isHot: number; // 1 = crimson/white/gold, 0 = electric cyan/cerulean
  colorHex: string;
}

export function createBoltPool(poolSize = 6, maxDepth = 5): BoltBuffer[] {
  const maxPoints = (1 << maxDepth) + 1; // 33 for depth 5
  return Array.from({ length: poolSize }, () => ({
    maxPoints,
    pointsX: new Float32Array(maxPoints),
    pointsY: new Float32Array(maxPoints),
    count: 0,
    life: 0,
    maxLife: 0.25,
    thickness: 2,
    isHot: 1,
    colorHex: '',
  }));
}

/**
 * Populates a pre-allocated BoltBuffer using iterative midpoint displacement.
 * Zero heap allocations per strike.
 */
export function fillLightningBolt(
  bolt: BoltBuffer,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  depth: number,
  displacement: number,
  life = 0.22,
  thickness = 2.2,
  isHot = 1,
  rng: () => number = Math.random,
  colorHex = ''
): void {
  const clampedDepth = Math.max(1, Math.min(5, depth));
  const totalPts = Math.min(bolt.maxPoints, (1 << clampedDepth) + 1);
  bolt.pointsX[0] = x0;
  bolt.pointsY[0] = y0;
  bolt.pointsX[totalPts - 1] = x1;
  bolt.pointsY[totalPts - 1] = y1;

  // Normal perpendicular unit vector for displacement direction
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;

  let step = totalPts - 1;
  let disp = displacement;

  while (step > 1) {
    const half = step >> 1;
    for (let i = 0; i < totalPts - 1; i += step) {
      const mx = (bolt.pointsX[i] + bolt.pointsX[i + step]) * 0.5;
      const my = (bolt.pointsY[i] + bolt.pointsY[i + step]) * 0.5;
      const offset = (rng() * 2 - 1) * disp;
      bolt.pointsX[i + half] = mx + nx * offset;
      bolt.pointsY[i + half] = my + ny * offset;
    }
    step = half;
    disp *= 0.54;
  }

  bolt.count = totalPts;
  bolt.life = life;
  bolt.maxLife = Math.max(0.05, life);
  bolt.thickness = thickness;
  bolt.isHot = isHot;
  bolt.colorHex = colorHex;
}

/**
 * Detects lower-end CPUs or memory-constrained devices safely in browser runtimes.
 */
export function detectLowEndHardware(): boolean {
  if (typeof navigator === 'undefined') return false;
  const cores = typeof navigator.hardwareConcurrency === 'number' ? navigator.hardwareConcurrency : 8;
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  const lowMem = typeof mem === 'number' && mem <= 4;
  return cores <= 4 || lowMem;
}

/**
 * Evaluates adaptive quality tier from smoothed frame duration and hardware class
 * so live laptops and lower-end machines stay responsive while desktop rigs can
 * push High or Ultra.
 */
export function selectAdaptiveBudget(
  quality: RenderQuality,
  avgFrameMs: number,
  isLowEnd = false
): QualityTier {
  if (quality !== 'auto') return quality;
  if (isLowEnd) return 'low';
  if (avgFrameMs > 30) return 'low';
  if (avgFrameMs > 20) return 'medium';
  return 'high';
}

export function formatQualityLabel(quality: RenderQuality): string {
  if (quality === 'auto') return 'Auto';
  return QUALITY_BUDGETS[quality].label;
}

/**
 * Maps emotional chaos (0..1) to flame palette selection (0 = calm cerulean, 1 = crimson inferno).
 */
export function getThermalMix(chaos: number): {
  mode: 'calm' | 'amber' | 'inferno';
  flameHeightFactor: number;
  arcChance: number;
} {
  const c = Math.max(0, Math.min(1, chaos));
  if (c < 0.34) {
    return {
      mode: 'calm',
      flameHeightFactor: 0.32 + c * 0.35,
      arcChance: 0.015 + c * 0.04,
    };
  }
  if (c < 0.66) {
    return {
      mode: 'amber',
      flameHeightFactor: 0.5 + (c - 0.34) * 0.7,
      arcChance: 0.05 + (c - 0.34) * 0.16,
    };
  }
  return {
    mode: 'inferno',
    flameHeightFactor: 0.74 + (c - 0.66) * 0.75,
    arcChance: 0.12 + (c - 0.66) * 0.32,
  };
}
