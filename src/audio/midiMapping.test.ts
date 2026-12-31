import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_MPK_MAPPING,
  ccToNormalized,
  decodeRelativeCCDelta,
  deserializeMidiMapping,
  findParamForCC,
  getMidiNoteLayout,
  isAkaiMpkDevice,
  parseMidiMessage,
  resolvePadNoteMatch,
  resolvePhysicalPadIndex,
  serializeMidiMapping,
} from './midiMapping';

test('parseMidiMessage decodes noteOn, velocity-zero noteOff, CC, pitchBend, and realtime clock', () => {
  const noteOn = parseMidiMessage(new Uint8Array([0x90, 60, 100]));
  assert.deepEqual(noteOn, { type: 'noteOn', channel: 1, note: 60, velocity: 100 });

  const zeroVel = parseMidiMessage(new Uint8Array([0x92, 60, 0]));
  assert.deepEqual(zeroVel, { type: 'noteOff', channel: 3, note: 60, velocity: 0 });

  const cc = parseMidiMessage(new Uint8Array([0xb0, 70, 127]));
  assert.deepEqual(cc, { type: 'cc', channel: 1, controller: 70, value: 127 });

  const clock = parseMidiMessage(new Uint8Array([0xf8]));
  assert.equal(clock.type, 'realtime');

  const bendCenter = parseMidiMessage(new Uint8Array([0xe0, 0x00, 0x40]));
  assert.equal(bendCenter.type, 'pitchBend');
  if (bendCenter.type === 'pitchBend') {
    assert.equal(bendCenter.value, 0);
  }

  const bendMax = parseMidiMessage(new Uint8Array([0xe0, 0x7f, 0x7f]));
  assert.equal(bendMax.type, 'pitchBend');
  if (bendMax.type === 'pitchBend') {
    assert.ok(bendMax.value > 0.99);
  }
});

test('decodeRelativeCCDelta handles two-complement MPK encoder ticks', () => {
  assert.equal(decodeRelativeCCDelta(0), 0);
  assert.equal(decodeRelativeCCDelta(64), 0);
  assert.ok(decodeRelativeCCDelta(1) > 0);
  assert.ok(decodeRelativeCCDelta(127) < 0);
});

test('ccToNormalized and findParamForCC map MPK Mini Mk3 factory CCs', () => {
  assert.equal(ccToNormalized(0), 0);
  assert.equal(ccToNormalized(127), 1);
  assert.equal(findParamForCC(DEFAULT_MPK_MAPPING, 70), 'chaos');
  assert.equal(findParamForCC(DEFAULT_MPK_MAPPING, 74), 'reso');
  assert.equal(findParamForCC(DEFAULT_MPK_MAPPING, 120), null);
});

test('isAkaiMpkDevice detects Akai MPK hardware names', () => {
  assert.equal(isAkaiMpkDevice('MPK mini 3'), true);
  assert.equal(isAkaiMpkDevice('AKAI MPKmini2'), true);
  assert.equal(isAkaiMpkDevice('Arturia KeyStep'), false);
});

test('getMidiNoteLayout returns authentic 25 keys starting at C of baseOctave', () => {
  const layout = getMidiNoteLayout(3);
  assert.equal(layout.length, 25);
  assert.equal(layout[0].name, 'C3');
  assert.equal(layout[0].midi, 48);
  assert.equal(layout[24].name, 'C5');
  assert.equal(layout[24].isBlack, false);
  assert.equal(layout.filter((k) => !k.isBlack).length, 15);
  assert.equal(layout.filter((k) => k.isBlack).length, 10);
});

test('serialize and deserialize preserve custom CC remaps and knobMode safely', () => {
  const custom = structuredClone(DEFAULT_MPK_MAPPING);
  custom.knobCC.chaos = 21;
  custom.modCC = 7;
  custom.knobMode = 'relative';
  const restored = deserializeMidiMapping(serializeMidiMapping(custom));
  assert.equal(restored.knobCC.chaos, 21);
  assert.equal(restored.modCC, 7);
  assert.equal(restored.knobMode, 'relative');
  assert.equal(deserializeMidiMapping('{invalid json').modCC, DEFAULT_MPK_MAPPING.modCC);
});

test('resolvePadNoteMatch separates Akai MPK Mini Mk3 Ch 10 pads from Ch 1 C3–C5 keys', () => {
  // Factory Ch 10 Bank A & B notes trigger pads
  assert.equal(resolvePadNoteMatch(DEFAULT_MPK_MAPPING, 36, 10), 0);
  assert.equal(resolvePadNoteMatch(DEFAULT_MPK_MAPPING, 43, 10), 7);
  assert.equal(resolvePadNoteMatch(DEFAULT_MPK_MAPPING, 48, 10), 12);
  assert.equal(resolvePadNoteMatch(DEFAULT_MPK_MAPPING, 51, 10), 15);

  // Ch 1 keys C3–D#3 (MIDI 48–51) must play keyboard notes, NOT Bank B pads
  assert.equal(resolvePadNoteMatch(DEFAULT_MPK_MAPPING, 48, 1), null);
  assert.equal(resolvePadNoteMatch(DEFAULT_MPK_MAPPING, 49, 1), null);
  assert.equal(resolvePadNoteMatch(DEFAULT_MPK_MAPPING, 50, 1), null);
  assert.equal(resolvePadNoteMatch(DEFAULT_MPK_MAPPING, 51, 1), null);

  // Notes below the default C3 keybed (36–47) still map to pads even on Ch 1
  assert.equal(resolvePadNoteMatch(DEFAULT_MPK_MAPPING, 36, 1), 0);
});

test('resolvePhysicalPadIndex remaps physical Bank A/B hits to active Sacred/Chakra banks', () => {
  assert.equal(resolvePhysicalPadIndex(0, 'sacred', 'A'), 24); // Sacred Choir of Light
  assert.equal(resolvePhysicalPadIndex(3, 'sacred', 'A'), 27); // Sacred Solar Corona 528 Hz
  assert.equal(resolvePhysicalPadIndex(8, 'sacred', 'B'), 16); // Chakra Root 396 Hz
  assert.equal(resolvePhysicalPadIndex(15, 'sacred', 'B'), 23); // Chakra Cosmic OM 432 Hz

  assert.equal(resolvePhysicalPadIndex(0, 'industrial', 'C'), 16); // Chakra Bank C
  assert.equal(resolvePhysicalPadIndex(0, 'industrial', 'S'), 24); // Sacred Counter Bank S (no skin change)
  assert.equal(resolvePhysicalPadIndex(3, 'industrial', 'S'), 27); // Sacred Solar Corona 528 Hz
  assert.equal(resolvePhysicalPadIndex(8, 'industrial', 'S'), 16); // Chakra Root 396 Hz via Bank B
  assert.equal(resolvePhysicalPadIndex(0, 'industrial', 'A'), 0);  // Industrial Death Cry
  assert.equal(resolvePhysicalPadIndex(8, 'industrial', 'B'), 8);  // Industrial Arc Weld
});
