/**
 * Pure, unit-testable DSP curve and buffer generators for Ferroline.
 * Engineered to eliminate Nyquist aliasing, DC offset, hard-clipped noise pops,
 * and muddy un-normalized reverb tails on Akai MPK Mini Mk3 performances.
 */

export function clampUnit(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

/**
 * Generates a warm, symmetric, DC-free soft-saturation curve.
 * Unlike extreme multi-cycle sine wavefolding (which causes harsh aliasing
 * on chords), this uses smooth odd-harmonic tanh saturation with a subtle
 * upper-register fold only at maximum drive, keeping chords clear and punchy.
 */
export function buildSaturationCurve(amountRaw: number, samples = 512): Float32Array<ArrayBuffer> {
  const amount = clampUnit(amountRaw);
  const curve = new Float32Array(new ArrayBuffer(samples * 4));
  // Gentle 1.0..4.2x drive keeps dynamics warm and preserves note identity
  const drive = 1.0 + amount * 3.2;
  const norm = Math.tanh(drive);

  for (let i = 0; i < samples; i += 1) {
    const x = (i * 2) / (samples - 1) - 1;
    const base = Math.tanh(x * drive) / norm;
    // Slight warm tube asymmetry only at high filth; never multiplies x past Nyquist
    const edge = amount > 0.72 ? Math.sin(x * Math.PI * 0.5) * 0.08 * (amount - 0.72) : 0;
    const out = Math.max(-1, Math.min(1, base * 0.94 + edge));
    curve[i] = Math.abs(out) < 1e-6 ? 0 : out;
  }
  return curve;
}

/**
 * Generates smooth pink-blended studio noise with zero harsh full-scale pops
 * and zero DC offset. Suitable for continuous breath, tape air, and filters.
 */
export function generateSmoothNoise(
  length: number,
  rng: () => number = Math.random
): Float32Array {
  const data = new Float32Array(length);
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let mean = 0;

  for (let i = 0; i < length; i += 1) {
    const white = rng() * 2 - 1;
    // Paul Kellet lightweight pinking filter
    b0 = 0.997 * b0 + white * 0.029;
    b1 = 0.985 * b1 + white * 0.032;
    b2 = 0.95 * b2 + white * 0.048;
    const pink = (b0 + b1 + b2 + white * 0.18) * 0.65;
    const sample = white * 0.22 + pink * 0.78;
    data[i] = sample;
    mean += sample;
  }

  // Remove DC offset and soft-normalize peak to 0.72 so noise never clips mixers
  mean /= Math.max(1, length);
  let peak = 0.001;
  for (let i = 0; i < length; i += 1) {
    const centered = data[i] - mean;
    data[i] = centered;
    const a = Math.abs(centered);
    if (a > peak) peak = a;
  }
  const scale = 0.72 / peak;
  for (let i = 0; i < length; i += 1) {
    data[i] *= scale;
  }
  return data;
}

/**
 * Generates a warm, low-pass smoothed, RMS-normalized stereo impulse response
 * so hall reverb stays silky and never booms or stacks level across chords.
 */
export function generateNormalizedImpulseChannel(
  length: number,
  rng: () => number = Math.random
): Float32Array {
  const data = new Float32Array(length);
  let lp1 = 0;
  let lp2 = 0;
  let sumSq = 0;

  for (let i = 0; i < length; i += 1) {
    const t = i / Math.max(1, length - 1);
    const attack = Math.min(1, t * 42);
    const decay = Math.pow(1 - t, 3.1);
    const env = attack * decay;
    const raw = (rng() * 2 - 1) * env;
    // Two-pole gentle low-pass damping removes metallic shimmer tail
    lp1 = lp1 * 0.68 + raw * 0.32;
    lp2 = lp2 * 0.74 + lp1 * 0.26;
    data[i] = lp2;
    sumSq += lp2 * lp2;
  }

  const rms = Math.sqrt(sumSq / Math.max(1, length));
  const targetRms = 0.14;
  const gain = rms > 1e-6 ? Math.min(3.0, targetRms / rms) : 1;
  for (let i = 0; i < length; i += 1) {
    data[i] = Math.max(-0.9, Math.min(0.9, data[i] * gain));
  }
  return data;
}
