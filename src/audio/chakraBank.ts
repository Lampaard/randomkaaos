import type { SoundProfile, SoundProfileId } from './soundProfiles';

export type TuningReference = 432 | 440;

export type ChakraProfileId =
  | 'chakra-root-396'
  | 'chakra-sacral-417'
  | 'chakra-solar-528'
  | 'chakra-heart-639'
  | 'chakra-throat-741'
  | 'chakra-third-eye-852'
  | 'chakra-crown-963'
  | 'chakra-om-432';

export interface ChakraProfile extends Omit<SoundProfile, 'id' | 'bank'> {
  id: ChakraProfileId;
  bank: 'C';
  frequencyHz: number;
  binauralBeatHz: number;
  sanskrit: string;
  chakraIndex: number; // 0 (Root) .. 6 (Crown), 7 (Universal OM)
  symmetry: number;    // sacred mandala fold count (4, 6, 8, 12, etc.)
  mantra: string;
}

export const CHAKRA_HZ_PROFILES: ChakraProfile[] = [
  {
    id: 'chakra-root-396',
    name: '396 Hz Root',
    shortName: '396 ROOT',
    padIndex: 16,
    bank: 'C',
    category: 'Muladhara',
    sanskrit: 'Muladhara',
    chakraIndex: 0,
    symmetry: 4,
    mantra: 'LAM',
    frequencyHz: 396,
    binauralBeatHz: 3.5,
    description: 'Grounding 396 Hz sine bowl with 198 Hz sub-octave and warm fifth overtone (594 Hz).',
    accentHex: '#EF4444',
    defaultParams: { chaos: 0.08, filth: 0.04, flutter: 0.06, misfire: 0, clang: 0.12, hum: 0.34, decay: 0.88, feedback: 0, valveHiss: 0.02, tapeTear: 0, baudCrush: 0 },
  },
  {
    id: 'chakra-sacral-417',
    name: '417 Hz Sacral',
    shortName: '417 SACR',
    padIndex: 17,
    bank: 'C',
    category: 'Svadhisthana',
    sanskrit: 'Svadhisthana',
    chakraIndex: 1,
    symmetry: 6,
    mantra: 'VAM',
    frequencyHz: 417,
    binauralBeatHz: 4.5,
    description: 'Warm bronze bowl centered on 417 Hz with gentle 4.5 Hz theta pulse.',
    accentHex: '#F97316',
    defaultParams: { chaos: 0.09, filth: 0.04, flutter: 0.08, misfire: 0, clang: 0.16, hum: 0.28, decay: 0.86, feedback: 0, valveHiss: 0.02, tapeTear: 0, baudCrush: 0 },
  },
  {
    id: 'chakra-solar-528',
    name: '528 Hz Solar',
    shortName: '528 SOLR',
    padIndex: 18,
    bank: 'C',
    category: 'Manipura',
    sanskrit: 'Manipura',
    chakraIndex: 2,
    symmetry: 10,
    mantra: 'RAM',
    frequencyHz: 528,
    binauralBeatHz: 5.5,
    description: 'Radiant 528 Hz solfeggio crystal bell paired with golden-ratio harmonic shimmer.',
    accentHex: '#FACC15',
    defaultParams: { chaos: 0.06, filth: 0.02, flutter: 0.05, misfire: 0, clang: 0.18, hum: 0.22, decay: 0.88, feedback: 0, valveHiss: 0.02, tapeTear: 0, baudCrush: 0 },
  },
  {
    id: 'chakra-heart-639',
    name: '639 Hz Heart',
    shortName: '639 HART',
    padIndex: 19,
    bank: 'C',
    category: 'Anahata',
    sanskrit: 'Anahata',
    chakraIndex: 3,
    symmetry: 12,
    mantra: 'YAM',
    frequencyHz: 639,
    binauralBeatHz: 6.3,
    description: 'Lush 639 Hz emerald heart pad with pure just-intonation fifth (3:2) halo.',
    accentHex: '#10B981',
    defaultParams: { chaos: 0.05, filth: 0.02, flutter: 0.07, misfire: 0, clang: 0.14, hum: 0.24, decay: 0.88, feedback: 0, valveHiss: 0.03, tapeTear: 0, baudCrush: 0 },
  },
  {
    id: 'chakra-throat-741',
    name: '741 Hz Throat',
    shortName: '741 THRT',
    padIndex: 20,
    bank: 'C',
    category: 'Vishuddha',
    sanskrit: 'Vishuddha',
    chakraIndex: 4,
    symmetry: 16,
    mantra: 'HAM',
    frequencyHz: 741,
    binauralBeatHz: 7.0,
    description: 'Clear 741 Hz glass-harmonica chime with airy upper harmonic resonance.',
    accentHex: '#38BDF8',
    defaultParams: { chaos: 0.05, filth: 0.02, flutter: 0.06, misfire: 0, clang: 0.2, hum: 0.18, decay: 0.86, feedback: 0, valveHiss: 0.03, tapeTear: 0, baudCrush: 0 },
  },
  {
    id: 'chakra-third-eye-852',
    name: '852 Hz Third Eye',
    shortName: '852 AJNA',
    padIndex: 21,
    bank: 'C',
    category: 'Ajna',
    sanskrit: 'Ajna',
    chakraIndex: 5,
    symmetry: 6,
    mantra: 'OM',
    frequencyHz: 852,
    binauralBeatHz: 6.0,
    description: 'Pure 852 Hz indigo crystal resonance with slow 6 Hz theta binaural breathing.',
    accentHex: '#6366F1',
    defaultParams: { chaos: 0.04, filth: 0.01, flutter: 0.04, misfire: 0, clang: 0.16, hum: 0.2, decay: 0.88, feedback: 0, valveHiss: 0.02, tapeTear: 0, baudCrush: 0 },
  },
  {
    id: 'chakra-crown-963',
    name: '963 Hz Crown',
    shortName: '963 CRWN',
    padIndex: 22,
    bank: 'C',
    category: 'Sahasrara',
    sanskrit: 'Sahasrara',
    chakraIndex: 6,
    symmetry: 12,
    mantra: 'AH',
    frequencyHz: 963,
    binauralBeatHz: 7.83,
    description: 'Luminous 963 Hz violet halo paired with Earth Schumann pulse (7.83 Hz).',
    accentHex: '#A855F7',
    defaultParams: { chaos: 0.03, filth: 0.01, flutter: 0.03, misfire: 0, clang: 0.15, hum: 0.16, decay: 0.9, feedback: 0, valveHiss: 0.02, tapeTear: 0, baudCrush: 0 },
  },
  {
    id: 'chakra-om-432',
    name: '432 Hz Cosmic OM',
    shortName: '432 OM',
    padIndex: 23,
    bank: 'C',
    category: 'Universe',
    sanskrit: 'Pranava',
    chakraIndex: 7,
    symmetry: 12,
    mantra: 'AUM',
    frequencyHz: 432,
    binauralBeatHz: 7.83,
    description: 'Deep 108 / 216 / 432 / 864 Hz harmonic choir locked to universal 432 Hz pitch.',
    accentHex: '#E2E8F0',
    defaultParams: { chaos: 0.04, filth: 0.01, flutter: 0.05, misfire: 0, clang: 0.12, hum: 0.36, decay: 0.9, feedback: 0, valveHiss: 0.02, tapeTear: 0, baudCrush: 0 },
  },
];

export type SacredProfileId =
  | 'sacred-choir-light'
  | 'sacred-crystal-rain'
  | 'sacred-solfeggio-bell'
  | 'sacred-solar-corona'
  | 'sacred-earth-pulse'
  | 'sacred-temple-gong'
  | 'sacred-wind-chime'
  | 'sacred-cosmic-hum';

export interface SacredProfile extends Omit<SoundProfile, 'id' | 'bank'> {
  id: SacredProfileId;
  bank: 'S';
  counterToId: SoundProfileId;
  counterToName: string;
  frequencyHz: number;
  binauralBeatHz: number;
  ratioLabel: string;
  symmetry: number;
  mantra: string;
}

/**
 * Eight pure, symmetrical, holy-harmony mirror engines countering the eight
 * impure industrial Bank A sounds one-to-one.
 */
export const SACRED_COUNTER_PROFILES: SacredProfile[] = [
  {
    id: 'sacred-choir-light',
    name: 'Choir of Light',
    shortName: 'CHOIR',
    padIndex: 24,
    bank: 'S',
    counterToId: 'death-cry',
    counterToName: 'Death Cry',
    category: 'Pure Vocal',
    frequencyHz: 174,
    binauralBeatHz: 3.5,
    ratioLabel: '1 : 5/4 : 3/2 : 2',
    symmetry: 6,
    mantra: 'SO',
    description: 'Mirror of Death Cry: warm 174 Hz just-intonation choir triad shaped cleanly across 25 keys.',
    accentHex: '#F3D27A',
    defaultParams: { chaos: 0.14, filth: 0.18, flutter: 0.14, misfire: 0, clang: 0.34, hum: 0.28, decay: 0.62, feedback: 0, valveHiss: 0.06, tapeTear: 0, baudCrush: 0 },
  },
  {
    id: 'sacred-crystal-rain',
    name: 'Crystal Rain',
    shortName: 'CRYSTL',
    padIndex: 25,
    bank: 'S',
    counterToId: 'vhs-scratch',
    counterToName: 'VHS Scratch',
    category: 'Pure Quartz',
    frequencyHz: 285,
    binauralBeatHz: 4.5,
    ratioLabel: '1 : 2 : 3 : 4',
    symmetry: 8,
    mantra: 'HU',
    description: 'Mirror of VHS Scratch: crisp 285 Hz plucked quartz chime built for velocity pads and arps.',
    accentHex: '#F8E3A3',
    defaultParams: { chaos: 0.2, filth: 0.08, flutter: 0.1, misfire: 0, clang: 0.56, hum: 0.12, decay: 0.44, feedback: 0, valveHiss: 0.04, tapeTear: 0, baudCrush: 0 },
  },
  {
    id: 'sacred-solfeggio-bell',
    name: 'Solfeggio Bell',
    shortName: 'BELL 396',
    padIndex: 26,
    bank: 'S',
    counterToId: 'industrial-phone',
    counterToName: 'Phone Line',
    category: 'Pure Bronze',
    frequencyHz: 396,
    binauralBeatHz: 3.5,
    ratioLabel: '1 : 2 : 3 : 4',
    symmetry: 6,
    mantra: 'LAM',
    description: 'Mirror of Phone Line: articulate 396 Hz sanctuary bell with crisp strike and pure harmonic ring.',
    accentHex: '#E6B655',
    defaultParams: { chaos: 0.12, filth: 0.1, flutter: 0.06, misfire: 0, clang: 0.48, hum: 0.16, decay: 0.54, feedback: 0, valveHiss: 0.02, tapeTear: 0, baudCrush: 0 },
  },
  {
    id: 'sacred-solar-corona',
    name: 'Solar Corona',
    shortName: 'SOLAR 528',
    padIndex: 27,
    bank: 'S',
    counterToId: 'megawatt-arc',
    counterToName: 'Megawatt Arc',
    category: 'Pure Light',
    frequencyHz: 528,
    binauralBeatHz: 7.83,
    ratioLabel: '1 : 5/4 : 3/2 : 2',
    symmetry: 12,
    mantra: 'RAM',
    description: 'Mirror of Megawatt Arc: pure 528 Hz diamond major chord with gentle Schumann breathing pulse.',
    accentHex: '#FACC15',
    defaultParams: { chaos: 0.16, filth: 0.14, flutter: 0.1, misfire: 0.06, clang: 0.42, hum: 0.24, decay: 0.58, feedback: 0, valveHiss: 0.04, tapeTear: 0, baudCrush: 0 },
  },
  {
    id: 'sacred-earth-pulse',
    name: 'Earth Pulse',
    shortName: 'OM 136',
    padIndex: 28,
    bank: 'S',
    counterToId: 'v24-tractor',
    counterToName: 'V24 Tractor',
    category: 'Pure Earth',
    frequencyHz: 136.1,
    binauralBeatHz: 2.5,
    ratioLabel: '1 : 3/2 : 2',
    symmetry: 4,
    mantra: 'OM',
    description: 'Mirror of V24 Tractor: tight, punchy 136.1 Hz Earth-Year sub pulse tuned for finger drumming.',
    accentHex: '#D4A55A',
    defaultParams: { chaos: 0.08, filth: 0.22, flutter: 0.08, misfire: 0, clang: 0.24, hum: 0.48, decay: 0.36, feedback: 0, valveHiss: 0.02, tapeTear: 0, baudCrush: 0 },
  },
  {
    id: 'sacred-temple-gong',
    name: 'Temple Gong',
    shortName: 'GONG 417',
    padIndex: 29,
    bank: 'S',
    counterToId: 'mitsubishi-steel',
    counterToName: 'Steel Mill',
    category: 'Pure Temple',
    frequencyHz: 417,
    binauralBeatHz: 4.5,
    ratioLabel: '1/2 : 1 : 3/2 : 2',
    symmetry: 8,
    mantra: 'VAM',
    description: 'Mirror of Steel Mill: resonant 417 Hz temple gong with soft swell and zero-grit integer bloom.',
    accentHex: '#F59E0B',
    defaultParams: { chaos: 0.14, filth: 0.16, flutter: 0.12, misfire: 0, clang: 0.52, hum: 0.36, decay: 0.72, feedback: 0, valveHiss: 0.04, tapeTear: 0, baudCrush: 0 },
  },
  {
    id: 'sacred-wind-chime',
    name: 'Wind Chime',
    shortName: 'CHIME 639',
    padIndex: 30,
    bank: 'S',
    counterToId: 'air-cooler',
    counterToName: 'Air Cooler',
    category: 'Pure Breath',
    frequencyHz: 639,
    binauralBeatHz: 6.3,
    ratioLabel: '1 : 3/2 : 2 : 5/2',
    symmetry: 12,
    mantra: 'YAM',
    description: 'Mirror of Air Cooler: luminous 639 Hz staggered crystal chimes in open consonant harmony.',
    accentHex: '#6EE7B7',
    defaultParams: { chaos: 0.2, filth: 0.08, flutter: 0.14, misfire: 0, clang: 0.44, hum: 0.14, decay: 0.5, feedback: 0, valveHiss: 0.06, tapeTear: 0, baudCrush: 0 },
  },
  {
    id: 'sacred-cosmic-hum',
    name: 'Cosmic Hum',
    shortName: 'HUM 432',
    padIndex: 31,
    bank: 'S',
    counterToId: 'refrigerator',
    counterToName: 'Refrigerator',
    category: 'Pure Cosmos',
    frequencyHz: 432,
    binauralBeatHz: 7.83,
    ratioLabel: '1/2 : 1 : 3/2 : 2',
    symmetry: 12,
    mantra: 'AUM',
    description: 'Mirror of Refrigerator: key-tracking 432 Hz cathedral drone staying pure across every chord.',
    accentHex: '#E5E7EB',
    defaultParams: { chaos: 0.1, filth: 0.14, flutter: 0.12, misfire: 0, clang: 0.28, hum: 0.42, decay: 0.76, feedback: 0, valveHiss: 0.04, tapeTear: 0, baudCrush: 0 },
  },
];

export interface SacredKnobMeta {
  label: string;
  shortLabel: string;
  description: string;
}

/**
 * Musical knob labels displayed when Sacred Skin is active so all 16 rotary
 * encoders on the Akai MPK Mini Mk3 map intuitively to pure harmonic sculpting.
 */
export const SACRED_KNOB_LABELS: Partial<Record<keyof import('./soundProfiles').SynthParams, SacredKnobMeta>> = {
  chaos: { label: 'Shimmer', shortLabel: 'SHM', description: 'Gentle chorus spread and luminous harmonic air' },
  filth: { label: 'Warmth', shortLabel: 'WRM', description: 'Smooth even-harmonic saturation body (zero grit)' },
  flutter: { label: 'Breath', shortLabel: 'BRH', description: 'Slow meditative swell and vibrato depth' },
  misfire: { label: 'Pulse', shortLabel: 'PLS', description: 'Soft rhythmic amplitude pulse rate and depth' },
  reso: { label: 'Tone', shortLabel: 'TON', description: 'Warm low-pass filter brightness sweep' },
  clang: { label: 'Harmonic', shortLabel: 'HRM', description: 'Upper pure overtone level (fifth & octave)' },
  hum: { label: 'Sub Drone', shortLabel: 'SUB', description: 'Deep octave-below foundation weight' },
  decay: { label: 'Decay', shortLabel: 'DCY', description: 'Tight MPC pad hit (0%) to cathedral bowl (100%)' },
  driftSpeed: { label: 'Drift', shortLabel: 'DRF', description: 'Ambient evolution speed when Auto-Drift is on' },
  tapeTear: { label: 'Aura', shortLabel: 'AUR', description: 'Soft visual starlight halo intensity' },
  feedback: { label: 'Echo', shortLabel: 'ECH', description: 'Clean harmonic delay echo send and decay' },
  baudCrush: { label: 'Crystal', shortLabel: 'CRY', description: 'Extra sparkling upper bell sheen' },
  subMass: { label: 'Body', shortLabel: 'BDY', description: 'Warm fundamental thickness for mini speakers' },
  screamQ: { label: 'Glow Q', shortLabel: 'GLQ', description: 'Gentle rounded filter resonance bloom' },
  valveHiss: { label: 'Air', shortLabel: 'AIR', description: 'Delicate filtered acoustic breath noise' },
  masterVol: { label: 'Output', shortLabel: 'VOL', description: 'Final soft-limited studio output trim' },
};

export type AnyPureProfile = ChakraProfile | SacredProfile;
export type AnyPureProfileId = ChakraProfileId | SacredProfileId;

export function isChakraProfileId(id: string): id is ChakraProfileId {
  return id.startsWith('chakra-');
}

export function isSacredProfileId(id: string): id is SacredProfileId {
  return id.startsWith('sacred-');
}

export function isPureHarmonicProfileId(id: string): id is AnyPureProfileId {
  return isChakraProfileId(id) || isSacredProfileId(id);
}

export function getChakraProfileById(id: string): ChakraProfile | undefined {
  return CHAKRA_HZ_PROFILES.find((p) => p.id === id);
}

export function getSacredProfileById(id: string): SacredProfile | undefined {
  return SACRED_COUNTER_PROFILES.find((p) => p.id === id);
}

export function getPureProfileById(id: string): AnyPureProfile | undefined {
  return getChakraProfileById(id) ?? getSacredProfileById(id);
}

/**
 * Exact MIDI-to-Hertz conversion supporting both standard A4 = 440 Hz
 * and universal harmonic A4 = 432 Hz tuning.
 */
export function midiToFreqWithTuning(
  midiNote: number,
  tuning: TuningReference = 432
): number {
  return tuning * Math.pow(2, (midiNote - 69) / 12);
}

/**
 * Maps any played MIDI note onto a normalized horizontal stage position [0.06, 0.94]
 * anchored to the visible 25-key window [baseMidi, baseMidi + 24], wrapping gracefully
 * across octaves when hardware controllers trigger notes outside the window.
 */
export function noteToStageX(midiNote: number, baseOctave: number): number {
  const baseMidi = (baseOctave + 1) * 12; // e.g. octave 3 => C3 (48)
  const rel = midiNote - baseMidi;
  let ratio: number;
  if (rel >= 0 && rel <= 24) {
    ratio = rel / 24;
  } else {
    // Keep out-of-window notes musically ordered across the stage instead of clamping to edge
    const wrapped = ((rel % 24) + 24) % 24;
    ratio = wrapped / 24;
  }
  return 0.06 + ratio * 0.88;
}

/**
 * Finds the closest sacred chakra resonance to any frequency (Hz) so visuals
 * illuminate the harmonically aligned chakra ring automatically.
 */
export function findNearestChakraByHz(freqHz: number): ChakraProfile {
  const safeHz = Math.max(20, freqHz);
  let best = CHAKRA_HZ_PROFILES[7]; // default 432 Hz
  let bestDist = Infinity;

  for (const chakra of CHAKRA_HZ_PROFILES) {
    // Octave-invariant log distance so bass C3 / high C6 align with matching harmonic center
    const ratio = safeHz / chakra.frequencyHz;
    const octaves = Math.log2(ratio);
    const wrapped = octaves - Math.round(octaves);
    const dist = Math.abs(wrapped);
    if (dist < bestDist) {
      bestDist = dist;
      best = chakra;
    }
  }
  return best;
}

export function getAnyProfileById(
  id: SoundProfileId | ChakraProfileId | SacredProfileId,
  fallbackProfiles: SoundProfile[]
): SoundProfile | ChakraProfile | SacredProfile {
  const pure = getPureProfileById(id);
  if (pure) return pure;
  return fallbackProfiles.find((p) => p.id === id) ?? fallbackProfiles[0];
}

export function isAnyProfileChakra(id: SoundProfileId | ChakraProfileId | SacredProfileId): boolean {
  return isPureHarmonicProfileId(id);
}
