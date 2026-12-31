import type { SynthParams } from './soundProfiles';

export interface MidiMappingConfig {
  knobCC: Partial<Record<keyof SynthParams, number>>;
  padNotes: Record<number, number>; // MIDI note -> padIndex (0..15)
  modCC: number;
  knobMode: 'absolute' | 'relative';
  padChannel?: number; // Factory Akai MPK Mini Mk3 sends pads on Channel 10
}

export type ParsedMidiMessage =
  | { type: 'noteOn'; channel: number; note: number; velocity: number }
  | { type: 'noteOff'; channel: number; note: number; velocity: number }
  | { type: 'cc'; channel: number; controller: number; value: number }
  | { type: 'pitchBend'; channel: number; value: number } // -1..1
  | { type: 'realtime'; channel: number; status: number }
  | { type: 'other'; channel: number; status: number };

/**
 * Factory default mapping aligned with Akai MPK Mini Mk3:
 * - Knobs K1–K8: CC 70–77 (Bank 1)
 * - Secondary Bank 2 virtual slots: CC 78–85
 * - MPC Pads Bank A: notes 36–43 (C2–G2) on Channel 10
 * - MPC Pads Bank B: notes 44–51 (G#2–D#3) on Channel 10
 * - 25-key mini keyboard: notes 48–72 (C3–C5) on Channel 1
 * - Joystick Y-axis modulation: CC 1
 */
export const DEFAULT_MPK_MAPPING: MidiMappingConfig = {
  knobCC: {
    chaos: 70,
    filth: 71,
    flutter: 72,
    misfire: 73,
    reso: 74,
    clang: 75,
    hum: 76,
    decay: 77,
    driftSpeed: 78,
    tapeTear: 79,
    feedback: 80,
    baudCrush: 81,
    subMass: 82,
    screamQ: 83,
    valveHiss: 84,
    masterVol: 85,
  },
  padNotes: {
    36: 0,
    37: 1,
    38: 2,
    39: 3,
    40: 4,
    41: 5,
    42: 6,
    43: 7,
    44: 8,
    45: 9,
    46: 10,
    47: 11,
    48: 12,
    49: 13,
    50: 14,
    51: 15,
  },
  modCC: 1,
  knobMode: 'absolute',
  padChannel: 10,
};

/**
 * Two-octave mini-keyboard mapping mirroring Akai MPK Mini Mk3 Gen-2 keybed.
 * Lower row plays white keys C..F, upper row black keys.
 */
export const KEYBOARD_NOTE_OFFSETS: Record<string, number> = {
  a: 0,  // C
  w: 1,  // C#
  s: 2,  // D
  e: 3,  // D#
  d: 4,  // E
  f: 5,  // F
  t: 6,  // F#
  g: 7,  // G
  y: 8,  // G#
  h: 9,  // A
  u: 10, // A#
  j: 11, // B
  k: 12, // C+1
  o: 13, // C#+1
  l: 14, // D+1
  p: 15, // D#+1
  ';': 16, // E+1
  "'": 17, // F+1
};

export const PAD_KEYBOARD_SHORTCUTS: Record<string, number> = {
  '1': 0,
  '2': 1,
  '3': 2,
  '4': 3,
  '5': 4,
  '6': 5,
  '7': 6,
  '8': 7,
};

export function parseMidiMessage(data: Uint8Array | number[]): ParsedMidiMessage {
  if (!data || data.length < 1) {
    return { type: 'other', channel: 0, status: 0 };
  }
  const status = data[0];
  // Real-time system messages (MIDI Clock 0xF8, Active Sensing 0xFE, etc.)
  if (status >= 0xf8) {
    return { type: 'realtime', channel: 0, status };
  }
  const command = status & 0xf0;
  const channel = (status & 0x0f) + 1;
  const d1 = data[1] ?? 0;
  const d2 = data[2] ?? 0;

  if (command === 0x90) {
    if (d2 === 0) {
      return { type: 'noteOff', channel, note: d1, velocity: 0 };
    }
    return { type: 'noteOn', channel, note: d1, velocity: d2 };
  }

  if (command === 0x80) {
    return { type: 'noteOff', channel, note: d1, velocity: d2 };
  }

  if (command === 0xb0) {
    return { type: 'cc', channel, controller: d1, value: d2 };
  }

  if (command === 0xe0) {
    const raw = (d2 << 7) | d1; // 0..16383, center 8192
    const normalized = Math.max(-1, Math.min(1, (raw - 8192) / 8192));
    return { type: 'pitchBend', channel, value: normalized };
  }

  return { type: 'other', channel, status };
}

export function ccToNormalized(value: number): number {
  return Math.max(0, Math.min(1, value / 127));
}

/**
 * Decodes two's-complement relative CC messages sent by endless encoders in DAW mode
 * (1..63 = clockwise increment, 65..127 = counter-clockwise decrement).
 */
export function decodeRelativeCCDelta(value: number): number {
  if (value === 0 || value === 64) return 0;
  if (value < 64) return value / 64;
  return (value - 128) / 64;
}

export function findParamForCC(
  mapping: MidiMappingConfig,
  controller: number
): keyof SynthParams | null {
  for (const [key, cc] of Object.entries(mapping.knobCC)) {
    if (cc === controller) {
      return key as keyof SynthParams;
    }
  }
  return null;
}

export function isAkaiMpkDevice(name: string | null | undefined): boolean {
  if (!name) return false;
  return /mpk\s*mini|akai/i.test(name);
}

/**
 * Resolves whether an incoming MIDI note should fire an MPC pad rather than a keyboard note.
 * On the factory Akai MPK Mini Mk3, pads transmit on Channel 10 (notes 36–51) while the
 * 25-key bed transmits on Channel 1 (notes 48–72 = C3–C5). Without channel awareness,
 * pressing C3–D#3 (48–51) on the keyboard accidentally fires Bank B pads 13–16.
 */
export function resolvePadNoteMatch(
  mapping: MidiMappingConfig,
  note: number,
  channel: number
): number | null {
  const mappedPad = mapping.padNotes[note];
  if (typeof mappedPad !== 'number') return null;

  const targetPadChannel = mapping.padChannel ?? 10;
  if (channel === targetPadChannel) return mappedPad;

  // Protect the factory 25-key C3–C5 range (48–72) on non-pad channels so bottom keys always play notes.
  if (note >= 48 && note <= 72) return null;

  return mappedPad;
}

/**
 * Remaps physical Akai MPK Mini Mk3 Bank A (0..7) and Bank B (8..15) pad hits to the
 * active visible sound bank on screen so users never need Bank C/S hardware buttons:
 * - Bank S (Sacred Counter) or Sacred outlook: A -> Sacred (24..31), B -> Chakras Hz (16..23)
 * - Bank C (Chakras Hz): A -> Chakras Hz (16..23), B -> Industrial B (8..15)
 * - Bank A / B (Industrial): pass-through (0..15)
 */
export function resolvePhysicalPadIndex(
  rawPadIndex: number,
  realm: 'industrial' | 'sacred',
  padBank: 'A' | 'B' | 'C' | 'S'
): number {
  const idx = Math.max(0, Math.min(15, Math.floor(rawPadIndex)));
  if (realm === 'sacred' || padBank === 'S') {
    return idx < 8 ? 24 + idx : 16 + (idx - 8);
  }
  if (padBank === 'C' && idx < 8) {
    return 16 + idx;
  }
  return idx;
}

export function getMidiNoteLayout(baseOctave: number): Array<{
  midi: number;
  name: string;
  isBlack: boolean;
  whiteIndex: number;
  keyHint?: string;
}> {
  const startMidi = (baseOctave + 1) * 12; // e.g., baseOctave 3 => MIDI 48 (C3)
  const count = 25; // Authentic Akai MPK Mini Mk3 25-key layout (C to C two octaves up)
  const blackSemitones = new Set([1, 3, 6, 8, 10]);
  const noteLabels = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const offsetToKey = new Map<number, string>();
  for (const [k, offset] of Object.entries(KEYBOARD_NOTE_OFFSETS)) {
    offsetToKey.set(offset, k.toUpperCase());
  }

  const keys: Array<{ midi: number; name: string; isBlack: boolean; whiteIndex: number; keyHint?: string }> = [];
  let whiteIndex = 0;
  for (let i = 0; i < count; i += 1) {
    const midi = startMidi + i;
    const semi = midi % 12;
    const octave = Math.floor(midi / 12) - 1;
    const isBlack = blackSemitones.has(semi);
    keys.push({
      midi,
      name: `${noteLabels[semi]}${octave}`,
      isBlack,
      whiteIndex: isBlack ? whiteIndex - 1 : whiteIndex,
      keyHint: offsetToKey.get(i),
    });
    if (!isBlack) {
      whiteIndex += 1;
    }
  }
  return keys;
}

export function serializeMidiMapping(mapping: MidiMappingConfig): string {
  return JSON.stringify(mapping);
}

export function deserializeMidiMapping(raw: string | null): MidiMappingConfig {
  if (!raw) return structuredClone(DEFAULT_MPK_MAPPING);
  try {
    const parsed = JSON.parse(raw) as Partial<MidiMappingConfig>;
    return {
      knobCC: { ...DEFAULT_MPK_MAPPING.knobCC, ...(parsed.knobCC ?? {}) },
      padNotes: { ...DEFAULT_MPK_MAPPING.padNotes, ...(parsed.padNotes ?? {}) },
      modCC: typeof parsed.modCC === 'number' ? parsed.modCC : DEFAULT_MPK_MAPPING.modCC,
      knobMode: parsed.knobMode === 'relative' ? 'relative' : 'absolute',
      padChannel:
        typeof parsed.padChannel === 'number'
          ? parsed.padChannel
          : DEFAULT_MPK_MAPPING.padChannel,
    };
  } catch {
    return structuredClone(DEFAULT_MPK_MAPPING);
  }
}
