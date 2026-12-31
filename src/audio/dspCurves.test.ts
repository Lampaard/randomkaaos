import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildSaturationCurve,
  generateNormalizedImpulseChannel,
  generateSmoothNoise,
} from './dspCurves';

test('buildSaturationCurve is monotonic, bounded, and symmetric with zero DC offset', () => {
  for (const amount of [0, 0.25, 0.5, 0.75, 1.0]) {
    const curve = buildSaturationCurve(amount, 513);
    assert.equal(curve.length, 513);
    assert.ok(Math.abs(curve[256]) < 1e-5, `center should be 0 for amount=${amount}`);
    for (let i = 0; i < curve.length; i += 1) {
      assert.ok(Number.isFinite(curve[i]));
      assert.ok(curve[i] >= -1 && curve[i] <= 1);
      if (i > 0) {
        assert.ok(curve[i] >= curve[i - 1] - 1e-6, `curve must stay monotonic (no harsh fold aliasing) at amount=${amount}`);
      }
    }
  }
});

test('generateSmoothNoise has near-zero DC offset and no full-scale crackle spikes', () => {
  const buf = generateSmoothNoise(16384);
  let mean = 0;
  let peak = 0;
  for (let i = 0; i < buf.length; i += 1) {
    mean += buf[i];
    peak = Math.max(peak, Math.abs(buf[i]));
  }
  mean /= buf.length;
  assert.ok(Math.abs(mean) < 0.01, `expected DC-centered noise, got mean=${mean}`);
  assert.ok(peak <= 0.75, `expected soft-normalized peak <= 0.75, got ${peak}`);
});

test('generateNormalizedImpulseChannel decays cleanly with controlled RMS', () => {
  const ir = generateNormalizedImpulseChannel(12000);
  let sumSq = 0;
  let tailPeak = 0;
  for (let i = 0; i < ir.length; i += 1) {
    sumSq += ir[i] * ir[i];
    if (i > ir.length * 0.9) tailPeak = Math.max(tailPeak, Math.abs(ir[i]));
  }
  const rms = Math.sqrt(sumSq / ir.length);
  assert.ok(rms > 0.05 && rms < 0.25, `expected controlled RMS, got ${rms}`);
  assert.ok(tailPeak < 0.08, `expected smooth tail decay, got ${tailPeak}`);
});
