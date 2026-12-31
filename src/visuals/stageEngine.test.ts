import test from 'node:test';
import assert from 'node:assert/strict';
import {
  QUALITY_BUDGETS,
  createBoltPool,
  createParticlePool,
  fillLightningBolt,
  formatQualityLabel,
  getThermalMix,
  selectAdaptiveBudget,
  spawnParticle,
  stepParticlePool,
} from './stageEngine';

test('particle pool reuses fixed slots without unbounded growth', () => {
  const pool = createParticlePool(8);
  for (let i = 0; i < 20; i += 1) {
    spawnParticle(pool, 100, 200, 0, -50, 1.0, 24, 1.0, 0);
  }
  assert.equal(pool.capacity, 8);
  assert.equal(pool.cursor, 20 % 8);
  const alive = stepParticlePool(pool, 0.016, 1280, 0.8, 0.5, 0.4);
  assert.equal(alive, 8);
  assert.ok(pool.y[0] < 200);
});

test('particles expire cleanly once life reaches zero', () => {
  const pool = createParticlePool(4);
  spawnParticle(pool, 50, 100, 0, -10, 0.03, 12, 0.8, 1);
  const alive = stepParticlePool(pool, 0.05, 800, 0.5, 0.2, 0);
  assert.equal(alive, 0);
  assert.equal(pool.alive[0], 0);
});

test('fillLightningBolt generates exact midpoint-displaced vertices anchored at endpoints', () => {
  const [bolt] = createBoltPool(1, 5);
  fillLightningBolt(bolt, 10, 20, 410, 220, 4, 30, 0.25, 2, 1, () => 0.75);
  assert.equal(bolt.count, 17);
  assert.equal(bolt.pointsX[0], 10);
  assert.equal(bolt.pointsY[0], 20);
  assert.equal(bolt.pointsX[bolt.count - 1], 410);
  assert.equal(bolt.pointsY[bolt.count - 1], 220);
  const midX = bolt.pointsX[8];
  const midY = bolt.pointsY[8];
  assert.ok(Math.hypot(midX - 210, midY - 120) > 0.1);
});

test('QUALITY_BUDGETS scale monotonically across low, medium, high, and ultra tiers', () => {
  assert.ok(QUALITY_BUDGETS.low.galaxyCount < QUALITY_BUDGETS.medium.galaxyCount);
  assert.ok(QUALITY_BUDGETS.medium.galaxyCount < QUALITY_BUDGETS.high.galaxyCount);
  assert.ok(QUALITY_BUDGETS.high.galaxyCount < QUALITY_BUDGETS.ultra.galaxyCount);
  assert.ok(QUALITY_BUDGETS.low.voronoiSites < QUALITY_BUDGETS.ultra.voronoiSites);
  assert.ok(QUALITY_BUDGETS.low.rigidBodies < QUALITY_BUDGETS.ultra.rigidBodies);
  assert.equal(formatQualityLabel('auto'), 'Auto');
  assert.equal(formatQualityLabel('ultra'), 'Ultra');
});

test('selectAdaptiveBudget selects low/medium/high/ultra tiers properly', () => {
  assert.equal(selectAdaptiveBudget('low', 10), 'low');
  assert.equal(selectAdaptiveBudget('medium', 40), 'medium');
  assert.equal(selectAdaptiveBudget('high', 40), 'high');
  assert.equal(selectAdaptiveBudget('ultra', 40), 'ultra');
  assert.equal(selectAdaptiveBudget('auto', 16), 'high');
  assert.equal(selectAdaptiveBudget('auto', 24), 'medium');
  assert.equal(selectAdaptiveBudget('auto', 35), 'low');
  assert.equal(selectAdaptiveBudget('auto', 12, true), 'low');
});

test('getThermalMix scales flame height and lightning rate between calm and inferno', () => {
  const calm = getThermalMix(0.1);
  const amber = getThermalMix(0.5);
  const inferno = getThermalMix(0.95);
  assert.equal(calm.mode, 'calm');
  assert.equal(amber.mode, 'amber');
  assert.equal(inferno.mode, 'inferno');
  assert.ok(inferno.flameHeightFactor > amber.flameHeightFactor);
  assert.ok(amber.flameHeightFactor > calm.flameHeightFactor);
  assert.ok(inferno.arcChance > calm.arcChance);
});
