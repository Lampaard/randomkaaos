import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_PARAMS,
  SOUND_PROFILES,
  applyJoystickMod,
  blendParamsTowardCalm,
  computeArpOrder,
  computeChaosAccentHex,
  generateRandomChaosParams,
  getEmotionState,
  midiToFreq,
  midiToNoteName,
  mutateParamsForChaos,
  velocityToGain,
} from './soundProfiles';

test('contains 16 distinct bizarre sound profiles across Bank A and Bank B', () => {
  assert.equal(SOUND_PROFILES.length, 16);
  const ids = new Set(SOUND_PROFILES.map((p) => p.id));
  assert.equal(ids.size, 16);
  assert.equal(SOUND_PROFILES.filter((p) => p.bank === 'A').length, 8);
  assert.equal(SOUND_PROFILES.filter((p) => p.bank === 'B').length, 8);
});

test('midiToFreq and midiToNoteName compute standard pitch values', () => {
  assert.ok(Math.abs(midiToFreq(69) - 440) < 0.001);
  assert.ok(Math.abs(midiToFreq(60) - 261.6255) < 0.01);
  assert.equal(midiToNoteName(60), 'C4');
  assert.equal(midiToNoteName(48), 'C3');
  assert.equal(midiToNoteName(72), 'C5');
});

test('velocityToGain handles full level and dynamic curve', () => {
  assert.equal(velocityToGain(12, true), 1);
  assert.equal(velocityToGain(0, false), 0);
  assert.ok(velocityToGain(64, false) < 0.5);
  assert.ok(velocityToGain(127, false) === 1);
});

test('getEmotionState transitions cleanly between calm, drift, and chaos', () => {
  assert.equal(getEmotionState(0.08).tier, 'calm');
  assert.equal(getEmotionState(0.5).tier, 'drift');
  assert.equal(getEmotionState(0.92).tier, 'chaos');
  assert.match(computeChaosAccentHex(0), /^#[0-9a-f]{6}$/i);
  assert.match(computeChaosAccentHex(1), /^#[0-9a-f]{6}$/i);
});

test('computeArpOrder orders notes deterministically for up/down and respects off', () => {
  assert.equal(computeArpOrder([60, 64, 67], 'off', 0), null);
  assert.equal(computeArpOrder([], 'up', 0), null);
  assert.equal(computeArpOrder([67, 60, 64], 'up', 0), 60);
  assert.equal(computeArpOrder([67, 60, 64], 'up', 1), 64);
  assert.equal(computeArpOrder([67, 60, 64], 'up', 3), 60);
  assert.equal(computeArpOrder([67, 60, 64], 'down', 0), 67);
  assert.equal(computeArpOrder([67, 60, 64], 'down', 2), 60);
  const chaosNote = computeArpOrder([60, 67], 'chaos', 0, () => 0.85);
  assert.ok(chaosNote !== null && chaosNote >= 24 && chaosNote <= 96);
});

test('blendParamsTowardCalm reduces chaos/filth/misfire while raising decay and keeping echo dry', () => {
  const calm = blendParamsTowardCalm(DEFAULT_PARAMS, 0.9);
  assert.ok(DEFAULT_PARAMS.feedback <= 0.08);
  assert.ok(calm.feedback <= 0.08);
  assert.ok(calm.chaos < DEFAULT_PARAMS.chaos);
  assert.ok(calm.filth < DEFAULT_PARAMS.filth);
  assert.ok(calm.misfire < DEFAULT_PARAMS.misfire);
  assert.ok(calm.decay > DEFAULT_PARAMS.decay);
});

test('mutateParamsForChaos and generateRandomChaosParams stay bounded in [0, 1]', () => {
  const mutated = mutateParamsForChaos(DEFAULT_PARAMS, 1, () => 0.99);
  for (const val of Object.values(mutated)) {
    assert.ok(val >= 0 && val <= 1, `Expected bounded param, got ${val}`);
  }
  const randomChaos = generateRandomChaosParams(0.65, () => 0.5);
  assert.ok(randomChaos.chaos >= 0.76);
  assert.equal(randomChaos.masterVol, 0.65);
});

test('applyJoystickMod scales pitch bend and surges chaos on upward push', () => {
  const up = applyJoystickMod(DEFAULT_PARAMS, 1, 1);
  assert.equal(up.pitchSemitones, 12);
  assert.ok(up.params.chaos >= DEFAULT_PARAMS.chaos);

  const down = applyJoystickMod(DEFAULT_PARAMS, -0.5, -1);
  assert.equal(down.pitchSemitones, -6);
  assert.ok(down.params.chaos < DEFAULT_PARAMS.chaos);

  const pureUp = applyJoystickMod(DEFAULT_PARAMS, 1, 1, true);
  assert.equal(pureUp.pitchSemitones, 2);
  assert.ok(pureUp.params.reso >= DEFAULT_PARAMS.reso);
});
