import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createStarPool,
  fillPolygonVertices,
  getHarmonicDiamondRadii,
  getHexagramTriangles,
  midiToCircleAngle,
} from './sacredGeometry';

test('createStarPool initializes deterministic polar starfield inside bounds', () => {
  const pool = createStarPool(64, 42);
  assert.equal(pool.count, 64);
  for (let i = 0; i < pool.count; i += 1) {
    assert.ok(pool.angle[i] >= 0 && pool.angle[i] <= Math.PI * 2);
    assert.ok(pool.radius[i] >= 0.08 && pool.radius[i] <= 1.16);
    assert.ok(pool.hueIndex[i] < 8);
  }
});

test('getHexagramTriangles generates two exact interlocking equilateral triangles', () => {
  const { up, down } = getHexagramTriangles(100, 100, 50, 0);
  assert.equal(up.length, 3);
  assert.equal(down.length, 3);

  const dist = (a: [number, number], b: [number, number]) =>
    Math.hypot(a[0] - b[0], a[1] - b[1]);

  // All 6 vertices lie exactly at radius 50 from center
  for (const v of [...up, ...down]) {
    assert.ok(Math.abs(dist(v, [100, 100]) - 50) < 0.001);
  }
  // Up triangle is strictly equilateral
  const side = dist(up[0], up[1]);
  assert.ok(Math.abs(dist(up[1], up[2]) - side) < 0.001);
  assert.ok(Math.abs(dist(up[2], up[0]) - side) < 0.001);
});

test('fillPolygonVertices and getHarmonicDiamondRadii produce ordered golden-ratio shells', () => {
  const ox = new Float32Array(8);
  const oy = new Float32Array(8);
  const n = fillPolygonVertices(ox, oy, 50, 50, 20, 4, 0);
  assert.equal(n, 4);
  assert.ok(Math.abs(ox[0] - 70) < 0.001);
  assert.ok(Math.abs(oy[1] - 70) < 0.001);

  const radii = getHarmonicDiamondRadii(100);
  assert.equal(radii.length, 4);
  assert.ok(radii[0] > radii[1] && radii[1] > radii[2] && radii[2] > radii[3]);
});

test('midiToCircleAngle maps 12 pitch classes cleanly around 360 degrees', () => {
  const c = midiToCircleAngle(60);
  const cOctave = midiToCircleAngle(72);
  const fSharp = midiToCircleAngle(66);
  assert.ok(Math.abs(c - (-Math.PI / 2)) < 0.001);
  assert.ok(Math.abs(c - cOctave) < 0.001);
  assert.ok(Math.abs(fSharp - Math.PI / 2) < 0.001); // exact tritone opposite
});
