import test from 'node:test';
import assert from 'node:assert/strict';
import { SOUND_PROFILES } from './soundProfiles';
import {
  CHAKRA_HZ_PROFILES,
  SACRED_COUNTER_PROFILES,
  findNearestChakraByHz,
  isChakraProfileId,
  isSacredProfileId,
  midiToFreqWithTuning,
  noteToStageX,
} from './chakraBank';

test('CHAKRA_HZ_PROFILES contains 8 exact solfeggio and universal Hz profiles in Bank C', () => {
  assert.equal(CHAKRA_HZ_PROFILES.length, 8);
  const hz = CHAKRA_HZ_PROFILES.map((p) => p.frequencyHz);
  assert.deepEqual(hz, [396, 417, 528, 639, 741, 852, 963, 432]);
  for (const p of CHAKRA_HZ_PROFILES) {
    assert.equal(p.bank, 'C');
    assert.ok(isChakraProfileId(p.id));
  }
});

test('SACRED_COUNTER_PROFILES mirrors all 8 impure Bank A industrial sounds one-to-one', () => {
  assert.equal(SACRED_COUNTER_PROFILES.length, 8);
  const bankAIds = SOUND_PROFILES.filter((p) => p.bank === 'A').map((p) => p.id);
  const mirrorTargets = SACRED_COUNTER_PROFILES.map((s) => s.counterToId);
  assert.deepEqual(mirrorTargets, bankAIds);
  for (const s of SACRED_COUNTER_PROFILES) {
    assert.equal(s.bank, 'S');
    assert.ok(isSacredProfileId(s.id));
    assert.ok(s.frequencyHz > 100 && s.frequencyHz < 1000);
  }
});

test('midiToFreqWithTuning accurately computes both 440 Hz and 432 Hz pitch references', () => {
  assert.ok(Math.abs(midiToFreqWithTuning(69, 440) - 440) < 0.001);
  assert.ok(Math.abs(midiToFreqWithTuning(69, 432) - 432) < 0.001);
  assert.ok(Math.abs(midiToFreqWithTuning(57, 432) - 216) < 0.001);
});

test('noteToStageX maps notes strictly left-to-right across the stage and wraps gracefully', () => {
  const xLow = noteToStageX(48, 3);  // C3
  const xMid = noteToStageX(60, 3);  // C4
  const xHigh = noteToStageX(72, 3); // C5
  assert.ok(Math.abs(xLow - 0.06) < 0.001);
  assert.ok(Math.abs(xMid - 0.5) < 0.001);
  assert.ok(Math.abs(xHigh - 0.94) < 0.001);
  assert.ok(xLow < xMid && xMid < xHigh);

  // Notes outside the window stay inside [0.06, 0.94]
  const xWrap = noteToStageX(84, 3);
  assert.ok(xWrap >= 0.06 && xWrap <= 0.94);
});

test('findNearestChakraByHz matches exact frequencies and harmonic octaves', () => {
  assert.equal(findNearestChakraByHz(528).frequencyHz, 528);
  assert.equal(findNearestChakraByHz(264).frequencyHz, 528); // exact octave below 528 Hz
  assert.equal(findNearestChakraByHz(432).frequencyHz, 432);
  assert.equal(findNearestChakraByHz(963).frequencyHz, 963);
  assert.equal(findNearestChakraByHz(396).frequencyHz, 396);
});
