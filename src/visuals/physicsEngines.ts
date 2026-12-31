/**
 * Real-time zero-GC physics & computational geometry simulation kernels for Ferroline,
 * inspired by four classic native C++ engines:
 *
 * 1. GalaxySimulation      — Barnes-Hut Quadtree N-body gravity (Galaxy-Engine)
 * 2. VoronoiSimulation     — Bowyer-Watson Delaunay + dual Voronoi mesh (CGAL)
 * 3. RigidBodySimulation   — Spatial-hash impulse rigid-body solver (JoltPhysics)
 * 4. ChaosSpringSimulation — Verlet elastic lattice & kinetic spheres (chaos-engine)
 *
 * All kernels are pure TypeScript (no DOM dependencies) so they can be unit-tested
 * in Node and driven across Low / Medium / High / Ultra quality budgets.
 */

/* -------------------------------------------------------------------------- */
/* 1. BARNES-HUT QUADTREE N-BODY GALAXY ENGINE                                */
/* -------------------------------------------------------------------------- */

export interface GalaxySimulation {
  capacity: number;
  count: number;
  x: Float32Array;
  y: Float32Array;
  vx: Float32Array;
  vy: Float32Array;
  mass: Float32Array;
  temp: Float32Array; // 0 (cool violet/cyan) .. 1 (white-hot core)
  // Temporary note-triggered gravity wells
  wellX: Float32Array;
  wellY: Float32Array;
  wellMass: Float32Array;
  wellLife: Float32Array;
  wellCursor: number;
  // Flat zero-GC quadtree node buffers
  nodeMax: number;
  nodeCount: number;
  nodeCx: Float32Array;
  nodeCy: Float32Array;
  nodeHalf: Float32Array;
  nodeMass: Float32Array;
  nodeComX: Float32Array;
  nodeComY: Float32Array;
  nodeBody: Int32Array; // -1 = empty, >=0 = leaf body index, -2 = internal
  nodeChild: Int32Array; // 4 ints per node (NW, NE, SW, SE)
}

export function createGalaxySimulation(capacity = 2400): GalaxySimulation {
  const nodeMax = Math.max(256, capacity * 4 + 64);
  const sim: GalaxySimulation = {
    capacity,
    count: 0,
    x: new Float32Array(capacity),
    y: new Float32Array(capacity),
    vx: new Float32Array(capacity),
    vy: new Float32Array(capacity),
    mass: new Float32Array(capacity),
    temp: new Float32Array(capacity),
    wellX: new Float32Array(8),
    wellY: new Float32Array(8),
    wellMass: new Float32Array(8),
    wellLife: new Float32Array(8),
    wellCursor: 0,
    nodeMax,
    nodeCount: 0,
    nodeCx: new Float32Array(nodeMax),
    nodeCy: new Float32Array(nodeMax),
    nodeHalf: new Float32Array(nodeMax),
    nodeMass: new Float32Array(nodeMax),
    nodeComX: new Float32Array(nodeMax),
    nodeComY: new Float32Array(nodeMax),
    nodeBody: new Int32Array(nodeMax),
    nodeChild: new Int32Array(nodeMax * 4),
  };
  seedGalaxy(sim, Math.min(capacity, 1100));
  return sim;
}

export function seedGalaxy(
  sim: GalaxySimulation,
  targetCount: number,
  rng: () => number = Math.random
): void {
  const n = Math.max(16, Math.min(sim.capacity, targetCount));
  sim.count = n;
  // Normalized coordinate space: [-1, 1] x [-1, 1]
  for (let i = 0; i < n; i += 1) {
    if (i === 0) {
      // Central supermassive core
      sim.x[0] = 0;
      sim.y[0] = 0;
      sim.vx[0] = 0;
      sim.vy[0] = 0;
      sim.mass[0] = 28;
      sim.temp[0] = 1;
      continue;
    }
    const arm = i % 3;
    const u = Math.pow(rng(), 0.72);
    const radius = 0.045 + u * 0.76;
    const swirl = arm * ((Math.PI * 2) / 3) + radius * 4.4 + (rng() - 0.5) * (0.42 + radius * 0.35);
    const px = Math.cos(swirl) * radius;
    const py = Math.sin(swirl) * radius * 0.78;
    sim.x[i] = px;
    sim.y[i] = py;
    // Circular orbital velocity around core
    const speed = Math.sqrt(2.1 / (radius + 0.09)) * (0.85 + rng() * 0.28);
    sim.vx[i] = -Math.sin(swirl) * speed;
    sim.vy[i] = Math.cos(swirl) * speed * 0.78;
    sim.mass[i] = 0.2 + rng() * 0.8;
    sim.temp[i] = Math.max(0, Math.min(1, 1 - radius * 1.15 + rng() * 0.18));
  }
}

export function spawnGalaxyWell(
  sim: GalaxySimulation,
  normX: number,
  normY: number,
  strength = 1.0
): void {
  const idx = sim.wellCursor % sim.wellX.length;
  sim.wellCursor = (sim.wellCursor + 1) % sim.wellX.length;
  sim.wellX[idx] = Math.max(-0.92, Math.min(0.92, normX));
  sim.wellY[idx] = Math.max(-0.82, Math.min(0.82, normY));
  sim.wellMass[idx] = 6 + strength * 14;
  sim.wellLife[idx] = 1.0;
}

function allocNode(sim: GalaxySimulation, cx: number, cy: number, half: number): number {
  if (sim.nodeCount >= sim.nodeMax) return -1;
  const idx = sim.nodeCount++;
  sim.nodeCx[idx] = cx;
  sim.nodeCy[idx] = cy;
  sim.nodeHalf[idx] = half;
  sim.nodeMass[idx] = 0;
  sim.nodeComX[idx] = 0;
  sim.nodeComY[idx] = 0;
  sim.nodeBody[idx] = -1;
  const base = idx * 4;
  sim.nodeChild[base] = -1;
  sim.nodeChild[base + 1] = -1;
  sim.nodeChild[base + 2] = -1;
  sim.nodeChild[base + 3] = -1;
  return idx;
}

function quadIndex(sim: GalaxySimulation, nodeIdx: number, px: number, py: number): number {
  const right = px >= sim.nodeCx[nodeIdx] ? 1 : 0;
  const bottom = py >= sim.nodeCy[nodeIdx] ? 2 : 0;
  return right + bottom;
}

function insertBody(sim: GalaxySimulation, rootIdx: number, bodyIdx: number): void {
  let curr = rootIdx;
  const px = sim.x[bodyIdx];
  const py = sim.y[bodyIdx];
  const bm = sim.mass[bodyIdx];

  for (let depth = 0; depth < 14; depth += 1) {
    const prevMass = sim.nodeMass[curr];
    const nextMass = prevMass + bm;
    sim.nodeComX[curr] = (sim.nodeComX[curr] * prevMass + px * bm) / nextMass;
    sim.nodeComY[curr] = (sim.nodeComY[curr] * prevMass + py * bm) / nextMass;
    sim.nodeMass[curr] = nextMass;

    const existing = sim.nodeBody[curr];
    if (existing === -1) {
      sim.nodeBody[curr] = bodyIdx;
      return;
    }

    if (existing >= 0) {
      // Subdivide leaf
      if (sim.nodeHalf[curr] < 0.008 || sim.nodeCount + 4 >= sim.nodeMax) {
        return; // Coincident bodies merged into center-of-mass
      }
      sim.nodeBody[curr] = -2;
      const oldQ = quadIndex(sim, curr, sim.x[existing], sim.y[existing]);
      const base = curr * 4;
      const childHalf = sim.nodeHalf[curr] * 0.5;
      const ocx = sim.nodeCx[curr] + (oldQ & 1 ? childHalf : -childHalf);
      const ocy = sim.nodeCy[curr] + (oldQ & 2 ? childHalf : -childHalf);
      const oldChild = allocNode(sim, ocx, ocy, childHalf);
      if (oldChild >= 0) {
        sim.nodeChild[base + oldQ] = oldChild;
        sim.nodeBody[oldChild] = existing;
        sim.nodeMass[oldChild] = sim.mass[existing];
        sim.nodeComX[oldChild] = sim.x[existing];
        sim.nodeComY[oldChild] = sim.y[existing];
      }
    }

    const q = quadIndex(sim, curr, px, py);
    const base = curr * 4;
    let nextNode = sim.nodeChild[base + q];
    if (nextNode === -1) {
      const childHalf = sim.nodeHalf[curr] * 0.5;
      const ncx = sim.nodeCx[curr] + (q & 1 ? childHalf : -childHalf);
      const ncy = sim.nodeCy[curr] + (q & 2 ? childHalf : -childHalf);
      nextNode = allocNode(sim, ncx, ncy, childHalf);
      if (nextNode < 0) return;
      sim.nodeChild[base + q] = nextNode;
      sim.nodeBody[nextNode] = bodyIdx;
      sim.nodeMass[nextNode] = bm;
      sim.nodeComX[nextNode] = px;
      sim.nodeComY[nextNode] = py;
      return;
    }
    curr = nextNode;
  }
}

// Shared traversal stack so zero arrays are allocated per step
const _bhStack = new Int32Array(256);

export function stepGalaxySimulation(
  sim: GalaxySimulation,
  dt: number,
  targetCount: number,
  theta: number,
  chaos: number,
  energy: number
): void {
  const safeDt = Math.max(0.002, Math.min(0.025, dt));
  const clampedTarget = Math.max(16, Math.min(sim.capacity, targetCount));
  if (clampedTarget !== sim.count) {
    seedGalaxy(sim, clampedTarget);
  }

  // Decay note wells
  for (let w = 0; w < sim.wellLife.length; w += 1) {
    if (sim.wellLife[w] > 0) {
      sim.wellLife[w] = Math.max(0, sim.wellLife[w] - safeDt * 0.72);
    }
  }

  // Build Barnes-Hut Quadtree
  sim.nodeCount = 0;
  const root = allocNode(sim, 0, 0, 1.35);
  for (let i = 0; i < sim.count; i += 1) {
    if (Math.abs(sim.x[i]) > 1.32 || Math.abs(sim.y[i]) > 1.32) continue;
    insertBody(sim, root, i);
  }

  const G = 0.08 + energy * 0.08;
  const softSq = 0.0065;
  const thetaSq = theta * theta;

  // Keep supermassive core anchored near origin
  sim.x[0] *= 0.9;
  sim.y[0] *= 0.9;
  sim.vx[0] = 0;
  sim.vy[0] = 0;

  for (let i = 1; i < sim.count; i += 1) {
    const px = sim.x[i];
    const py = sim.y[i];
    let ax = -px * 0.45; // Gentle dark-matter halo confinement
    let ay = -py * 0.45;

    let sp = 0;
    _bhStack[sp++] = root;
    while (sp > 0) {
      const node = _bhStack[--sp];
      const nMass = sim.nodeMass[node];
      if (nMass <= 0) continue;
      if (sim.nodeBody[node] === i) continue;

      const dx = sim.nodeComX[node] - px;
      const dy = sim.nodeComY[node] - py;
      const distSq = dx * dx + dy * dy + softSq;
      const width = sim.nodeHalf[node] * 2;

      if (sim.nodeBody[node] >= 0 || width * width < thetaSq * distSq) {
        const invDist = 1 / Math.sqrt(distSq);
        const f = (G * nMass) * invDist * invDist * invDist;
        ax += dx * f;
        ay += dy * f;
      } else {
        const base = node * 4;
        for (let c = 0; c < 4; c += 1) {
          const child = sim.nodeChild[base + c];
          if (child >= 0 && sp < _bhStack.length) {
            _bhStack[sp++] = child;
          }
        }
      }
    }

    // Apply live note gravity wells + subtle orbital swirl
    for (let w = 0; w < sim.wellLife.length; w += 1) {
      if (sim.wellLife[w] <= 0.01) continue;
      const dx = sim.wellX[w] - px;
      const dy = sim.wellY[w] - py;
      const distSq = dx * dx + dy * dy + 0.015;
      const pull = (sim.wellMass[w] * sim.wellLife[w] * 0.06) / distSq;
      ax += dx * pull;
      ay += dy * pull;
      if (chaos > 0.45) {
        // Slingshot curl on high chaos
        ax += -dy * pull * 0.35 * chaos;
        ay += dx * pull * 0.35 * chaos;
      }
    }

    let vx = sim.vx[i] + ax * safeDt;
    let vy = sim.vy[i] + ay * safeDt;
    // Gentle damping keeps spiral galaxy luminous without exploding offscreen
    const damp = 0.9992 - Math.max(0, 0.001 * (1 - energy));
    vx *= damp;
    vy *= damp;
    const speedSq = vx * vx + vy * vy;
    if (speedSq > 26) {
      const s = 5.1 / Math.sqrt(speedSq);
      vx *= s;
      vy *= s;
    }

    let nx = px + vx * safeDt * 0.14;
    let ny = py + vy * safeDt * 0.14;
    if (nx * nx + ny * ny > 1.25) {
      const r = 0.12 + (i % 19) * 0.032;
      const a = i * 2.39996;
      nx = Math.cos(a) * r;
      ny = Math.sin(a) * r * 0.78;
      vx = -Math.sin(a) * 1.4;
      vy = Math.cos(a) * 1.1;
    }

    sim.x[i] = nx;
    sim.y[i] = ny;
    sim.vx[i] = vx;
    sim.vy[i] = vy;
    const speedNorm = Math.min(1, Math.sqrt(speedSq) / 4.2);
    sim.temp[i] = sim.temp[i] * 0.92 + speedNorm * 0.08;
  }
}

/* -------------------------------------------------------------------------- */
/* 2. BOWYER-WATSON DELAUNAY + VORONOI DUAL MESH (CGAL-INSPIRED)              */
/* -------------------------------------------------------------------------- */

export interface VoronoiEdge {
  ax: number;
  ay: number;
  bx: number;
  by: number;
}

export interface VoronoiTriangle {
  a: number;
  b: number;
  c: number;
  cx: number;
  cy: number;
  r2: number;
}

export interface VoronoiSimulation {
  capacity: number;
  count: number;
  x: Float32Array;
  y: Float32Array;
  vx: Float32Array;
  vy: Float32Array;
  phase: Float32Array;
  triangles: VoronoiTriangle[];
  dualEdges: VoronoiEdge[];
}

export function createVoronoiSimulation(capacity = 90): VoronoiSimulation {
  const sim: VoronoiSimulation = {
    capacity,
    count: 0,
    x: new Float32Array(capacity + 3),
    y: new Float32Array(capacity + 3),
    vx: new Float32Array(capacity),
    vy: new Float32Array(capacity),
    phase: new Float32Array(capacity),
    triangles: [],
    dualEdges: [],
  };
  seedVoronoi(sim, 34);
  return sim;
}

export function seedVoronoi(
  sim: VoronoiSimulation,
  targetCount: number,
  rng: () => number = Math.random
): void {
  const n = Math.max(8, Math.min(sim.capacity, targetCount));
  sim.count = n;
  for (let i = 0; i < n; i += 1) {
    // Golden-angle Vogel spiral distribution for balanced organic facets
    const t = (i + 0.5) / n;
    const r = 0.08 + Math.sqrt(t) * 0.84;
    const a = i * 2.3999632;
    sim.x[i] = 0.5 + Math.cos(a) * r * 0.48;
    sim.y[i] = 0.5 + Math.sin(a) * r * 0.46;
    sim.vx[i] = (rng() - 0.5) * 0.1;
    sim.vy[i] = (rng() - 0.5) * 0.1;
    sim.phase[i] = rng() * Math.PI * 2;
  }
}

function makeCircumTriangle(
  xs: Float32Array,
  ys: Float32Array,
  a: number,
  b: number,
  c: number
): VoronoiTriangle | null {
  const ax = xs[a], ay = ys[a];
  const bx = xs[b], by = ys[b];
  const cx = xs[c], cy = ys[c];
  const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
  if (Math.abs(d) < 1e-8) return null;
  const a2 = ax * ax + ay * ay;
  const b2 = bx * bx + by * by;
  const c2 = cx * cx + cy * cy;
  const ux = (a2 * (by - cy) + b2 * (cy - ay) + c2 * (ay - by)) / d;
  const uy = (a2 * (cx - bx) + b2 * (ax - cx) + c2 * (bx - ax)) / d;
  const r2 = (ax - ux) * (ax - ux) + (ay - uy) * (ay - uy);
  return { a, b, c, cx: ux, cy: uy, r2 };
}

export function stepVoronoiSimulation(
  sim: VoronoiSimulation,
  dt: number,
  targetCount: number,
  chaos: number,
  energy: number,
  anchorX: number,
  timePhase: number
): void {
  const safeDt = Math.max(0.004, Math.min(0.04, dt));
  const clampedTarget = Math.max(8, Math.min(sim.capacity, targetCount));
  if (clampedTarget !== sim.count) {
    seedVoronoi(sim, clampedTarget);
  }
  const n = sim.count;

  // Move sites in harmonic Lissajous drift + pull gently toward active note anchor
  for (let i = 0; i < n; i += 1) {
    const p = sim.phase[i];
    const ax =
      (anchorX - sim.x[i]) * (0.12 + energy * 0.45) * (i % 3 === 0 ? 1 : 0.22) +
      Math.cos(timePhase * (0.7 + chaos * 1.4) + p) * (0.08 + chaos * 0.34);
    const ay =
      (0.5 - sim.y[i]) * 0.14 +
      Math.sin(timePhase * (0.85 + chaos * 1.6) + p * 1.3) * (0.08 + chaos * 0.32);

    sim.vx[i] = (sim.vx[i] + ax * safeDt) * 0.94;
    sim.vy[i] = (sim.vy[i] + ay * safeDt) * 0.94;
    sim.x[i] += sim.vx[i] * safeDt;
    sim.y[i] += sim.vy[i] * safeDt;

    if (sim.x[i] < 0.03) { sim.x[i] = 0.03; sim.vx[i] = Math.abs(sim.vx[i]); }
    else if (sim.x[i] > 0.97) { sim.x[i] = 0.97; sim.vx[i] = -Math.abs(sim.vx[i]); }
    if (sim.y[i] < 0.04) { sim.y[i] = 0.04; sim.vy[i] = Math.abs(sim.vy[i]); }
    else if (sim.y[i] > 0.96) { sim.y[i] = 0.96; sim.vy[i] = -Math.abs(sim.vy[i]); }
  }

  // Super-triangle vertices stored in the 3 extra slots
  const s0 = n, s1 = n + 1, s2 = n + 2;
  sim.x[s0] = -4; sim.y[s0] = -3;
  sim.x[s1] = 5;  sim.y[s1] = -3;
  sim.x[s2] = 0.5; sim.y[s2] = 6;

  const rootTri = makeCircumTriangle(sim.x, sim.y, s0, s1, s2);
  let tris: VoronoiTriangle[] = rootTri ? [rootTri] : [];

  // Bowyer-Watson incremental insertion
  for (let i = 0; i < n; i += 1) {
    const px = sim.x[i];
    const py = sim.y[i];
    const bad: VoronoiTriangle[] = [];
    const good: VoronoiTriangle[] = [];

    for (let t = 0; t < tris.length; t += 1) {
      const tri = tris[t];
      const dx = px - tri.cx;
      const dy = py - tri.cy;
      if (dx * dx + dy * dy <= tri.r2) bad.push(tri);
      else good.push(tri);
    }

    const edgeCount = new Map<string, [number, number, number]>();
    const addEdge = (u: number, v: number) => {
      const lo = u < v ? u : v;
      const hi = u < v ? v : u;
      const key = `${lo}:${hi}`;
      const existing = edgeCount.get(key);
      if (existing) existing[2] += 1;
      else edgeCount.set(key, [lo, hi, 1]);
    };

    for (let b = 0; b < bad.length; b += 1) {
      const tri = bad[b];
      addEdge(tri.a, tri.b);
      addEdge(tri.b, tri.c);
      addEdge(tri.c, tri.a);
    }

    for (const [u, v, count] of edgeCount.values()) {
      if (count !== 1) continue;
      const nt = makeCircumTriangle(sim.x, sim.y, u, v, i);
      if (nt) good.push(nt);
    }
    tris = good;
  }

  // Filter super-triangle faces
  const finalTris = tris.filter((t) => t.a < n && t.b < n && t.c < n);
  sim.triangles = finalTris;

  // Compute exact Voronoi dual edges joining adjacent triangle circumcenters
  const edgeToTri = new Map<string, number>();
  const dualEdges: VoronoiEdge[] = [];
  for (let idx = 0; idx < finalTris.length; idx += 1) {
    const tri = finalTris[idx];
    const pairs: Array<[number, number]> = [
      [tri.a, tri.b],
      [tri.b, tri.c],
      [tri.c, tri.a],
    ];
    for (const [u, v] of pairs) {
      const key = u < v ? `${u}:${v}` : `${v}:${u}`;
      const prevIdx = edgeToTri.get(key);
      if (prevIdx !== undefined) {
        const other = finalTris[prevIdx];
        dualEdges.push({ ax: tri.cx, ay: tri.cy, bx: other.cx, by: other.cy });
      } else {
        edgeToTri.set(key, idx);
      }
    }
  }
  sim.dualEdges = dualEdges;
}

/* -------------------------------------------------------------------------- */
/* 3. SPATIAL-HASH IMPULSE RIGID-BODY SOLVER (JOLTPHYSICS-INSPIRED)           */
/* -------------------------------------------------------------------------- */

export interface ImpactSpark {
  x: number;
  y: number;
  speed: number;
}

export interface RigidBodySimulation {
  capacity: number;
  count: number;
  x: Float32Array;
  y: Float32Array;
  vx: Float32Array;
  vy: Float32Array;
  angle: Float32Array;
  omega: Float32Array;
  radius: Float32Array;
  mass: Float32Array;
  sides: Uint8Array; // 0 = sphere, 3 = triangle, 4 = diamond/box, 6 = hex
  hueSlot: Uint8Array;
  impacts: ImpactSpark[];
  // Spatial hash buckets
  gridCols: number;
  gridRows: number;
  head: Int32Array;
  next: Int32Array;
}

export function createRigidBodySimulation(capacity = 64): RigidBodySimulation {
  const gridCols = 16;
  const gridRows = 8;
  const sim: RigidBodySimulation = {
    capacity,
    count: 0,
    x: new Float32Array(capacity),
    y: new Float32Array(capacity),
    vx: new Float32Array(capacity),
    vy: new Float32Array(capacity),
    angle: new Float32Array(capacity),
    omega: new Float32Array(capacity),
    radius: new Float32Array(capacity),
    mass: new Float32Array(capacity),
    sides: new Uint8Array(capacity),
    hueSlot: new Uint8Array(capacity),
    impacts: [],
    gridCols,
    gridRows,
    head: new Int32Array(gridCols * gridRows),
    next: new Int32Array(capacity),
  };
  seedRigidBodies(sim, 40);
  return sim;
}

export function seedRigidBodies(
  sim: RigidBodySimulation,
  targetCount: number,
  rng: () => number = Math.random
): void {
  const n = Math.max(4, Math.min(sim.capacity, targetCount));
  sim.count = n;
  const shapes = [0, 3, 4, 6];
  for (let i = 0; i < n; i += 1) {
    const rad = 0.024 + rng() * 0.026;
    sim.radius[i] = rad;
    sim.mass[i] = rad * rad * 1000;
    sim.x[i] = 0.08 + rng() * 0.84;
    sim.y[i] = 0.14 + rng() * 0.68;
    sim.vx[i] = (rng() - 0.5) * 0.48;
    sim.vy[i] = (rng() - 0.5) * 0.35;
    sim.angle[i] = rng() * Math.PI * 2;
    sim.omega[i] = (rng() - 0.5) * 4.0;
    sim.sides[i] = shapes[i % shapes.length];
    sim.hueSlot[i] = i % 7;
  }
}

export function applyRigidBlast(
  sim: RigidBodySimulation,
  normX: number,
  normY: number,
  strength = 1.0
): void {
  for (let i = 0; i < sim.count; i += 1) {
    const dx = sim.x[i] - normX;
    const dy = sim.y[i] - normY;
    const distSq = dx * dx + dy * dy + 0.014;
    const invD = 1 / Math.sqrt(distSq);
    const impulse = (0.28 * strength) / Math.max(0.08, distSq * 2.2);
    sim.vx[i] += dx * invD * impulse;
    sim.vy[i] += (dy * invD - 0.35) * impulse;
    sim.omega[i] += (dx > 0 ? 1 : -1) * Math.min(12, impulse * 3.5);
  }
}

export function stepRigidBodySimulation(
  sim: RigidBodySimulation,
  dt: number,
  targetCount: number,
  substeps: number,
  aspect: number,
  chaos: number,
  energy: number
): void {
  const safeDt = Math.max(0.004, Math.min(0.033, dt));
  const clampedTarget = Math.max(4, Math.min(sim.capacity, targetCount));
  if (clampedTarget !== sim.count) {
    seedRigidBodies(sim, clampedTarget);
  }
  const steps = Math.max(1, Math.min(4, substeps));
  const subDt = safeDt / steps;
  const gravity = 0.72 + (1 - chaos) * 0.25 - energy * 0.65;
  const restitution = 0.74 + chaos * 0.18;
  const safeAspect = Math.max(0.8, Math.min(4.5, aspect));

  sim.impacts.length = 0;

  for (let s = 0; s < steps; s += 1) {
    // 1. Integrate linear & angular motion
    for (let i = 0; i < sim.count; i += 1) {
      sim.vy[i] += gravity * subDt;
      sim.vx[i] *= 0.997;
      sim.vy[i] *= 0.997;
      sim.omega[i] *= 0.994;

      sim.x[i] += (sim.vx[i] * subDt) / safeAspect;
      sim.y[i] += sim.vy[i] * subDt;
      sim.angle[i] += sim.omega[i] * subDt;

      const rx = sim.radius[i] / safeAspect;
      const ry = sim.radius[i];
      if (sim.x[i] < rx) {
        sim.x[i] = rx;
        sim.vx[i] = Math.abs(sim.vx[i]) * restitution;
      } else if (sim.x[i] > 1 - rx) {
        sim.x[i] = 1 - rx;
        sim.vx[i] = -Math.abs(sim.vx[i]) * restitution;
      }
      if (sim.y[i] < ry) {
        sim.y[i] = ry;
        sim.vy[i] = Math.abs(sim.vy[i]) * restitution;
      } else if (sim.y[i] > 1 - ry) {
        sim.y[i] = 1 - ry;
        const bounce = Math.abs(sim.vy[i]);
        sim.vy[i] = -bounce * restitution;
        sim.omega[i] += sim.vx[i] * 2.2;
        if (s === 0 && bounce > 0.36 && sim.impacts.length < 18) {
          sim.impacts.push({ x: sim.x[i], y: 1 - ry * 0.4, speed: bounce });
        }
      }
    }

    // 2. Rebuild spatial hash grid
    sim.head.fill(-1);
    for (let i = 0; i < sim.count; i += 1) {
      const cx = Math.max(0, Math.min(sim.gridCols - 1, Math.floor(sim.x[i] * sim.gridCols)));
      const cy = Math.max(0, Math.min(sim.gridRows - 1, Math.floor(sim.y[i] * sim.gridRows)));
      const cell = cy * sim.gridCols + cx;
      sim.next[i] = sim.head[cell];
      sim.head[cell] = i;
    }

    // 3. Broadphase neighbor query & impulse resolution
    for (let i = 0; i < sim.count; i += 1) {
      const cx = Math.max(0, Math.min(sim.gridCols - 1, Math.floor(sim.x[i] * sim.gridCols)));
      const cy = Math.max(0, Math.min(sim.gridRows - 1, Math.floor(sim.y[i] * sim.gridRows)));
      for (let oy = -1; oy <= 1; oy += 1) {
        const ny = cy + oy;
        if (ny < 0 || ny >= sim.gridRows) continue;
        for (let ox = -1; ox <= 1; ox += 1) {
          const nx = cx + ox;
          if (nx < 0 || nx >= sim.gridCols) continue;
          let j = sim.head[ny * sim.gridCols + nx];
          while (j !== -1) {
            if (j > i) {
              const dx = (sim.x[j] - sim.x[i]) * safeAspect;
              const dy = sim.y[j] - sim.y[i];
              const minD = sim.radius[i] + sim.radius[j];
              const distSq = dx * dx + dy * dy;
              if (distSq > 1e-8 && distSq < minD * minD) {
                const dist = Math.sqrt(distSq);
                const nxDir = dx / dist;
                const nyDir = dy / dist;
                const overlap = minD - dist;
                const invA = 1 / sim.mass[i];
                const invB = 1 / sim.mass[j];
                const invSum = invA + invB;

                // Positional separation
                sim.x[i] -= (nxDir * overlap * (invA / invSum)) / safeAspect;
                sim.y[i] -= nyDir * overlap * (invA / invSum);
                sim.x[j] += (nxDir * overlap * (invB / invSum)) / safeAspect;
                sim.y[j] += nyDir * overlap * (invB / invSum);

                // Relative normal velocity impulse
                const rvx = sim.vx[j] - sim.vx[i];
                const rvy = sim.vy[j] - sim.vy[i];
                const velAlongNormal = rvx * nxDir + rvy * nyDir;
                if (velAlongNormal < 0) {
                  const imp = (-(1 + restitution) * velAlongNormal) / invSum;
                  sim.vx[i] -= imp * invA * nxDir;
                  sim.vy[i] -= imp * invA * nyDir;
                  sim.vx[j] += imp * invB * nxDir;
                  sim.vy[j] += imp * invB * nyDir;

                  // Tangential spin coupling
                  const tx = -nyDir;
                  const ty = nxDir;
                  const vt = rvx * tx + rvy * ty;
                  sim.omega[i] += vt * 1.4;
                  sim.omega[j] -= vt * 1.4;

                  if (s === 0 && Math.abs(velAlongNormal) > 0.34 && sim.impacts.length < 22) {
                    sim.impacts.push({
                      x: (sim.x[i] + sim.x[j]) * 0.5,
                      y: (sim.y[i] + sim.y[j]) * 0.5,
                      speed: Math.abs(velAlongNormal),
                    });
                  }
                }
              }
            }
            j = sim.next[j];
          }
        }
      }
    }
  }
}

/* -------------------------------------------------------------------------- */
/* 4. VERLET SPRING LATTICE + COLLIDERS (CHAOS-ENGINE INSPIRED)               */
/* -------------------------------------------------------------------------- */

export interface ChaosSpringSimulation {
  cols: number;
  rows: number;
  nodeCount: number;
  x: Float32Array;
  y: Float32Array;
  px: Float32Array;
  py: Float32Array;
  pinned: Uint8Array;
  restX: number;
  restY: number;
  linkA: Int32Array;
  linkB: Int32Array;
  linkRest: Float32Array;
  linkStretch: Float32Array;
  linkCount: number;
  // Kinetic colliding spheres slicing across the spring field
  orbX: Float32Array;
  orbY: Float32Array;
  orbVx: Float32Array;
  orbVy: Float32Array;
  orbR: Float32Array;
}

export function createChaosSpringSimulation(cols = 24, rows = 7): ChaosSpringSimulation {
  const safeCols = Math.max(8, cols);
  const safeRows = Math.max(3, rows);
  const nodeCount = safeCols * safeRows;
  const maxLinks = safeCols * (safeRows - 1) + (safeCols - 1) * safeRows;
  const sim: ChaosSpringSimulation = {
    cols: safeCols,
    rows: safeRows,
    nodeCount,
    x: new Float32Array(nodeCount),
    y: new Float32Array(nodeCount),
    px: new Float32Array(nodeCount),
    py: new Float32Array(nodeCount),
    pinned: new Uint8Array(nodeCount),
    restX: 0.9 / (safeCols - 1),
    restY: 0.68 / (safeRows - 1),
    linkA: new Int32Array(maxLinks),
    linkB: new Int32Array(maxLinks),
    linkRest: new Float32Array(maxLinks),
    linkStretch: new Float32Array(maxLinks),
    linkCount: 0,
    orbX: new Float32Array([0.28, 0.72, 0.5]),
    orbY: new Float32Array([0.45, 0.55, 0.35]),
    orbVx: new Float32Array([0.36, -0.32, 0.24]),
    orbVy: new Float32Array([0.22, -0.26, 0.31]),
    orbR: new Float32Array([0.07, 0.06, 0.055]),
  };

  for (let r = 0; r < safeRows; r += 1) {
    for (let c = 0; c < safeCols; c += 1) {
      const idx = r * safeCols + c;
      const sx = 0.05 + c * sim.restX;
      const sy = 0.16 + r * sim.restY;
      sim.x[idx] = sx;
      sim.y[idx] = sy;
      sim.px[idx] = sx;
      sim.py[idx] = sy;
      sim.pinned[idx] = r === 0 || (r === safeRows - 1 && (c === 0 || c === safeCols - 1)) ? 1 : 0;
    }
  }

  let l = 0;
  for (let r = 0; r < safeRows; r += 1) {
    for (let c = 0; c < safeCols; c += 1) {
      const idx = r * safeCols + c;
      if (c + 1 < safeCols) {
        sim.linkA[l] = idx;
        sim.linkB[l] = idx + 1;
        sim.linkRest[l] = sim.restX;
        l += 1;
      }
      if (r + 1 < safeRows) {
        sim.linkA[l] = idx;
        sim.linkB[l] = idx + safeCols;
        sim.linkRest[l] = sim.restY;
        l += 1;
      }
    }
  }
  sim.linkCount = l;
  return sim;
}

export function pluckChaosSpring(
  sim: ChaosSpringSimulation,
  normX: number,
  normY: number,
  strength = 1.0
): void {
  const radSq = 0.045;
  for (let i = 0; i < sim.nodeCount; i += 1) {
    if (sim.pinned[i]) continue;
    const dx = sim.x[i] - normX;
    const dy = sim.y[i] - normY;
    const d2 = dx * dx + dy * dy;
    if (d2 < radSq) {
      const falloff = 1 - d2 / radSq;
      sim.py[i] -= (0.042 + strength * 0.05) * falloff;
      sim.px[i] -= dx * 0.16 * falloff;
    }
  }
  // Kick nearest kinetic sphere
  const oi = Math.floor(normX * sim.orbX.length) % sim.orbX.length;
  sim.orbVx[oi] += (normX - sim.orbX[oi]) * 1.4;
  sim.orbVy[oi] -= 0.45 * strength;
}

export function stepChaosSpringSimulation(
  sim: ChaosSpringSimulation,
  dt: number,
  iterations: number,
  chaos: number,
  energy: number,
  phase: number
): void {
  const safeDt = Math.max(0.004, Math.min(0.028, dt));
  const damping = 0.985 - chaos * 0.004;
  const gravity = 0.00018 + (1 - chaos) * 0.00022;

  // Move kinetic colliding spheres
  for (let o = 0; o < sim.orbX.length; o += 1) {
    sim.orbX[o] += sim.orbVx[o] * safeDt * (0.65 + energy * 0.9);
    sim.orbY[o] += sim.orbVy[o] * safeDt * (0.65 + energy * 0.9);
    if (sim.orbX[o] < 0.09 || sim.orbX[o] > 0.91) {
      sim.orbVx[o] *= -1;
      sim.orbX[o] = Math.max(0.09, Math.min(0.91, sim.orbX[o]));
    }
    if (sim.orbY[o] < 0.22 || sim.orbY[o] > 0.86) {
      sim.orbVy[o] *= -1;
      sim.orbY[o] = Math.max(0.22, Math.min(0.86, sim.orbY[o]));
    }
  }

  // Verlet node integration + harmonic wave excitation
  for (let i = 0; i < sim.nodeCount; i += 1) {
    if (sim.pinned[i]) continue;
    const vx = (sim.x[i] - sim.px[i]) * damping;
    const vy = (sim.y[i] - sim.py[i]) * damping;
    sim.px[i] = sim.x[i];
    sim.py[i] = sim.y[i];

    const wind = Math.sin(phase * 1.8 + sim.y[i] * 7.5 + i * 0.14) * (0.00012 + chaos * 0.00055);
    sim.x[i] += vx + wind;
    sim.y[i] += vy + gravity;

    // Collide against kinetic spheres
    for (let o = 0; o < sim.orbX.length; o += 1) {
      const dx = sim.x[i] - sim.orbX[o];
      const dy = sim.y[i] - sim.orbY[o];
      const r = sim.orbR[o];
      const d2 = dx * dx + dy * dy;
      if (d2 > 1e-8 && d2 < r * r) {
        const d = Math.sqrt(d2);
        sim.x[i] = sim.orbX[o] + (dx / d) * r;
        sim.y[i] = sim.orbY[o] + (dy / d) * r;
      }
    }

    if (sim.y[i] > 0.94) sim.y[i] = 0.94;
    if (sim.y[i] < 0.08) sim.y[i] = 0.08;
    if (sim.x[i] < 0.02) sim.x[i] = 0.02;
    if (sim.x[i] > 0.98) sim.x[i] = 0.98;
  }

  // Distance constraint relaxation
  const iters = Math.max(1, Math.min(5, iterations));
  for (let it = 0; it < iters; it += 1) {
    for (let l = 0; l < sim.linkCount; l += 1) {
      const a = sim.linkA[l];
      const b = sim.linkB[l];
      const dx = sim.x[b] - sim.x[a];
      const dy = sim.y[b] - sim.y[a];
      const dist = Math.hypot(dx, dy) || 0.0001;
      const rest = sim.linkRest[l];
      const diff = (dist - rest) / dist;
      const pinA = sim.pinned[a];
      const pinB = sim.pinned[b];
      if (pinA && pinB) continue;
      if (pinA) {
        sim.x[b] -= dx * diff;
        sim.y[b] -= dy * diff;
      } else if (pinB) {
        sim.x[a] += dx * diff;
        sim.y[a] += dy * diff;
      } else {
        const corr = diff * 0.5;
        sim.x[a] += dx * corr;
        sim.y[a] += dy * corr;
        sim.x[b] -= dx * corr;
        sim.y[b] -= dy * corr;
      }
      if (it === iters - 1) {
        sim.linkStretch[l] = Math.min(1, Math.abs(dist - rest) / Math.max(0.01, rest * 0.9));
      }
    }
  }
}
