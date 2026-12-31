/**
 * Pure, zero-GC sacred geometry math engine for universe starfields,
 * perfect hexagrams (Merkaba / Star of David), nested octahedral diamonds,
 * lotus mandala petals, and chakra alignment rings.
 */

export interface StarPool {
  count: number;
  angle: Float32Array;
  radius: Float32Array; // normalized 0.06..1.15
  speed: Float32Array;
  size: Float32Array;
  hueIndex: Uint8Array; // 0..7 mapped into chakra/white palette
}

export function createStarPool(count = 96, seed = 1337): StarPool {
  let state = seed >>> 0;
  const rand = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0xffffffff;
  };

  const angle = new Float32Array(count);
  const radius = new Float32Array(count);
  const speed = new Float32Array(count);
  const size = new Float32Array(count);
  const hueIndex = new Uint8Array(count);

  for (let i = 0; i < count; i += 1) {
    angle[i] = rand() * Math.PI * 2;
    radius[i] = 0.08 + Math.pow(rand(), 0.72) * 1.08;
    speed[i] = (0.015 + rand() * 0.055) * (rand() > 0.25 ? 1 : -1);
    size[i] = 1.0 + rand() * 2.4;
    hueIndex[i] = Math.floor(rand() * 8);
  }

  return { count, angle, radius, speed, size, hueIndex };
}

/**
 * Generates exact polygon vertex coordinates into pre-allocated Float32Arrays.
 * Used for perfect equilateral triangles, hexagrams (two opposing triangles),
 * octahedral diamonds (4-fold / 8-fold), and harmonic polygons.
 */
export function fillPolygonVertices(
  outX: Float32Array,
  outY: Float32Array,
  cx: number,
  cy: number,
  radius: number,
  sides: number,
  rotationRad: number
): number {
  const n = Math.min(sides, outX.length, outY.length);
  const step = (Math.PI * 2) / n;
  for (let i = 0; i < n; i += 1) {
    const a = rotationRad + i * step;
    outX[i] = cx + Math.cos(a) * radius;
    outY[i] = cy + Math.sin(a) * radius;
  }
  return n;
}

/**
 * Computes exact normalized vertex positions of a perfect hexagram (6 outer tips)
 * formed by two interlocking equilateral triangles (upward & downward).
 */
export function getHexagramTriangles(
  cx: number,
  cy: number,
  radius: number,
  rotationRad: number
): {
  up: Array<[number, number]>;
  down: Array<[number, number]>;
} {
  const makeTri = (offset: number): Array<[number, number]> => [
    [
      cx + Math.cos(rotationRad + offset) * radius,
      cy + Math.sin(rotationRad + offset) * radius,
    ],
    [
      cx + Math.cos(rotationRad + offset + (Math.PI * 2) / 3) * radius,
      cy + Math.sin(rotationRad + offset + (Math.PI * 2) / 3) * radius,
    ],
    [
      cx + Math.cos(rotationRad + offset + (Math.PI * 4) / 3) * radius,
      cy + Math.sin(rotationRad + offset + (Math.PI * 4) / 3) * radius,
    ],
  ];
  return {
    up: makeTri(-Math.PI / 2),
    down: makeTri(Math.PI / 2),
  };
}

/**
 * Computes harmonic diamond facet radius ratios derived from the golden ratio
 * and musical consonance intervals (1, 1/φ, √2/2, 1/2).
 */
export function getHarmonicDiamondRadii(baseRadius: number): number[] {
  const phiInv = 0.61803398875;
  return [
    baseRadius,
    baseRadius * 0.78615, // 1 / √φ
    baseRadius * phiInv,  // 1 / φ
    baseRadius * 0.38196, // 1 / φ²
  ];
}

/**
 * Maps a MIDI pitch class (0..11) to an exact radial angle starting at 12 o'clock (-π/2),
 * so chords form unmistakable geometric shapes (triads = triangles, tritones = diameters,
 * augmented = equilateral, diminished = perfect diamonds!).
 */
export function midiToCircleAngle(midiNote: number): number {
  const pitchClass = ((Math.round(midiNote) % 12) + 12) % 12;
  return -Math.PI / 2 + (pitchClass / 12) * Math.PI * 2;
}
