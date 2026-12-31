import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyRigidBlast,
  createChaosSpringSimulation,
  createGalaxySimulation,
  createRigidBodySimulation,
  createVoronoiSimulation,
  pluckChaosSpring,
  spawnGalaxyWell,
  stepChaosSpringSimulation,
  stepGalaxySimulation,
  stepRigidBodySimulation,
  stepVoronoiSimulation,
} from './physicsEngines';

test('GalaxySimulation builds Barnes-Hut quadtree and steps bodies smoothly without NaN', () => {
  const sim = createGalaxySimulation(240);
  spawnGalaxyWell(sim, 0.35, -0.1, 1.2);
  stepGalaxySimulation(sim, 0.016, 180, 0.85, 0.6, 0.8);
  assert.equal(sim.count, 180);
  assert.ok(sim.nodeCount > 10, 'Expected subdivided quadtree nodes');
  for (let i = 0; i < sim.count; i += 1) {
    assert.ok(Number.isFinite(sim.x[i]) && Number.isFinite(sim.y[i]), `Non-finite galaxy body ${i}`);
  }
});

test('VoronoiSimulation produces valid Delaunay triangles and dual Voronoi edges', () => {
  const sim = createVoronoiSimulation(40);
  stepVoronoiSimulation(sim, 0.016, 22, 0.4, 0.6, 0.5, 1.2);
  assert.equal(sim.count, 22);
  assert.ok(sim.triangles.length >= 10, 'Expected Delaunay triangulation facets');
  assert.ok(sim.dualEdges.length >= 10, 'Expected Voronoi dual skeleton edges');
});

test('RigidBodySimulation keeps bodies bounded inside arena and reacts to shockwave blasts', () => {
  const sim = createRigidBodySimulation(24);
  const beforeVy = sim.vy[0];
  applyRigidBlast(sim, sim.x[0], sim.y[0] + 0.08, 1.5);
  assert.notEqual(sim.vy[0], beforeVy);
  stepRigidBodySimulation(sim, 0.016, 16, 2, 2.0, 0.5, 0.7);
  for (let i = 0; i < sim.count; i += 1) {
    assert.ok(sim.x[i] >= 0 && sim.x[i] <= 1, `Body ${i} escaped X bounds: ${sim.x[i]}`);
    assert.ok(sim.y[i] >= 0 && sim.y[i] <= 1, `Body ${i} escaped Y bounds: ${sim.y[i]}`);
  }
});

test('ChaosSpringSimulation relaxes Verlet links and stays finite after plucking', () => {
  const sim = createChaosSpringSimulation(16, 5);
  pluckChaosSpring(sim, 0.5, 0.5, 1.3);
  stepChaosSpringSimulation(sim, 0.016, 3, 0.65, 0.8, 0.5);
  assert.ok(sim.linkCount > 100);
  for (let i = 0; i < sim.nodeCount; i += 1) {
    assert.ok(Number.isFinite(sim.x[i]) && Number.isFinite(sim.y[i]), `Non-finite Verlet node ${i}`);
  }
});
