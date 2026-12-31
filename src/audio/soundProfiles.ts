export type SoundProfileId =
  | 'death-cry'
  | 'vhs-scratch'
  | 'industrial-phone'
  | 'megawatt-arc'
  | 'v24-tractor'
  | 'mitsubishi-steel'
  | 'air-cooler'
  | 'refrigerator'
  | 'arc-weld'
  | 'dialup-ghost'
  | 'hydraulic-press'
  | 'elevator-cable'
  | 'fax-scream'
  | 'turbine-stall'
  | 'broken-siren'
  | 'random-chaos';

export type VisualMode =
  | 'three-prism'
  | 'three-nebula'
  | 'three-terrain'
  | 'galaxy-nbody'
  | 'voronoi-mesh'
  | 'rigid-body'
  | 'chaos-spring'
  | 'mandala'
  | 'inferno'
  | 'plasma-storm'
  | 'vhs-tear'
  | 'oscilloscope'
  | 'ferrofluid'
  | 'arc-reactor'
  | 'lissajous';

export type ArpMode = 'off' | 'up' | 'down' | 'random' | 'chaos';

export interface SynthParams {
  // Bank 1 (Knobs K1–K8)
  chaos: number;      // 0..1 emotional turbulence & randomization
  filth: number;      // 0..1 wavefolder drive & bitcrush grit
  flutter: number;    // 0..1 tape wow/flutter & pitch sag
  misfire: number;    // 0..1 irregular stutter / diesel chop rate
  reso: number;       // 0..1 filter cutoff / resonant shriek
  clang: number;      // 0..1 FM metallic inharmonic index
  hum: number;        // 0..1 megawatt transformer sub-hum
  decay: number;      // 0..1 envelope tail / industrial space

  // Bank 2 (Knobs K9–K16)
  driftSpeed: number; // 0..1 autonomous emotion drift speed
  tapeTear: number;   // 0..1 VHS noise dropout & visual tear intensity
  feedback: number;   // 0..1 metallic comb/delay feedback
  baudCrush: number;  // 0..1 sample-and-hold stairstep crush
  subMass: number;    // 0..1 sub-octave piston weight
  screamQ: number;    // 0..1 filter resonance Q sharpness
  valveHiss: number;  // 0..1 steam/air-cooler noise floor
  masterVol: number;  // 0..1 master output trim
}

export interface KnobMeta {
  key: keyof SynthParams;
  label: string;
  shortLabel: string;
  bank: 1 | 2;
  cc: number;
  unit: string;
  description: string;
}

export interface SoundProfile {
  id: SoundProfileId;
  name: string;
  shortName: string;
  padIndex: number; // 0..7 Bank A, 8..15 Bank B
  bank: 'A' | 'B';
  category: string;
  description: string;
  accentHex: string;
  defaultParams: Partial<SynthParams>;
}

export interface EmotionState {
  level: number; // 0 (calm) .. 1 (maximum chaos)
  valence: number; // 0 (dread/dark) .. 1 (euphoric/open)
  label: string;
  tier: 'calm' | 'drift' | 'chaos';
  accentHex: string;
  calmHex: string;
  description: string;
}

export interface SavedPatch {
  id: string;
  name: string;
  profileId: SoundProfileId | import('./chakraBank').AnyPureProfileId;
  params: SynthParams;
  visualMode: VisualMode;
  createdAt: string;
}

export interface EmotionPreset {
  id: string;
  name: string;
  chaos: number;
  valence: number;
  visualMode: VisualMode;
  summary: string;
}

export const DEFAULT_PARAMS: SynthParams = {
  chaos: 0.34,
  filth: 0.24,
  flutter: 0.14,
  misfire: 0.08,
  reso: 0.66,
  clang: 0.38,
  hum: 0.14,
  decay: 0.44,
  driftSpeed: 0.28,
  tapeTear: 0.18,
  feedback: 0.04,
  baudCrush: 0.14,
  subMass: 0.42,
  screamQ: 0.2,
  valveHiss: 0.08,
  masterVol: 0.72,
};

export const KNOB_DEFINITIONS: KnobMeta[] = [
  { key: 'chaos', label: 'Chaos', shortLabel: 'CHS', bank: 1, cc: 70, unit: '%', description: 'Randomizes pitch, grit, and emotional turbulence' },
  { key: 'filth', label: 'Filth', shortLabel: 'FLT', bank: 1, cc: 71, unit: '%', description: 'Wavefolder saturation and harsh harmonic shred' },
  { key: 'flutter', label: 'Flutter', shortLabel: 'FLR', bank: 1, cc: 72, unit: '%', description: 'VHS tape wow, drift, and sagging voltage pitch' },
  { key: 'misfire', label: 'Misfire', shortLabel: 'MSF', bank: 1, cc: 73, unit: '%', description: 'V24 diesel cylinder stutter and relay chop' },
  { key: 'reso', label: 'Filter', shortLabel: 'FRQ', bank: 1, cc: 74, unit: '%', description: 'Bandpass/lowpass resonant cutoff sweep' },
  { key: 'clang', label: 'Clang', shortLabel: 'CLG', bank: 1, cc: 75, unit: '%', description: 'Inharmonic FM ratio for steel mill strikes' },
  { key: 'hum', label: 'Line Hum', shortLabel: 'HUM', bank: 1, cc: 76, unit: '%', description: '50/60Hz megawatt transformer ground buzz' },
  { key: 'decay', label: 'Decay', shortLabel: 'DCY', bank: 1, cc: 77, unit: '%', description: 'Tail length and cavernous factory decay' },

  { key: 'driftSpeed', label: 'Drift', shortLabel: 'DRF', bank: 2, cc: 78, unit: '%', description: 'Speed of ambient chaos-to-calm evolution' },
  { key: 'tapeTear', label: 'VHS Tear', shortLabel: 'VHS', bank: 2, cc: 79, unit: '%', description: 'Tracking-head static spikes and screen glitch' },
  { key: 'feedback', label: 'Feedback', shortLabel: 'FBK', bank: 2, cc: 80, unit: '%', description: 'Industrial delay line regeneration' },
  { key: 'baudCrush', label: 'Crush', shortLabel: 'CRS', bank: 2, cc: 81, unit: '%', description: 'Phone-line bandwidth and sample-rate chop' },
  { key: 'subMass', label: 'Sub Mass', shortLabel: 'SUB', bank: 2, cc: 82, unit: '%', description: 'Heavy diesel/compressor sub-harmonic weight' },
  { key: 'screamQ', label: 'Scream Q', shortLabel: 'SRQ', bank: 2, cc: 83, unit: '%', description: 'Self-oscillating formant ring peak' },
  { key: 'valveHiss', label: 'Steam', shortLabel: 'STM', bank: 2, cc: 84, unit: '%', description: 'Pressurized air cooler and hydraulic hiss' },
  { key: 'masterVol', label: 'Output', shortLabel: 'VOL', bank: 2, cc: 85, unit: '%', description: 'Final studio limiter and output trim' },
];

export const SOUND_PROFILES: SoundProfile[] = [
  {
    id: 'death-cry',
    name: 'Death Cry',
    shortName: 'DTH CRY',
    padIndex: 0,
    bank: 'A',
    category: 'Vocal Anomaly',
    description: 'Detuned formant shriek collapsing through choked throat noise and metallic overdrive.',
    accentHex: '#E52521',
    defaultParams: { filth: 0.42, flutter: 0.34, clang: 0.56, screamQ: 0.42, decay: 0.58, feedback: 0.04 },
  },
  {
    id: 'vhs-scratch',
    name: 'VHS Scratch',
    shortName: 'VHS SCR',
    padIndex: 1,
    bank: 'A',
    category: 'Magnetic Tape',
    description: 'Tracking-head static tears, crinkled Mylar clicks, and warped 59.94Hz flutter.',
    accentHex: '#F97316',
    defaultParams: { flutter: 0.56, tapeTear: 0.54, baudCrush: 0.38, valveHiss: 0.32, feedback: 0.04 },
  },
  {
    id: 'industrial-phone',
    name: 'Phone Line',
    shortName: 'PHN LIN',
    padIndex: 2,
    bank: 'A',
    category: 'Telecom',
    description: 'Band-limited DTMF dissonances, carbon-mic crunch, rotary clicks, and 60Hz line buzz.',
    accentHex: '#EAB308',
    defaultParams: { hum: 0.28, baudCrush: 0.42, reso: 0.58, screamQ: 0.36, feedback: 0.02 },
  },
  {
    id: 'megawatt-arc',
    name: 'Megawatt Arc',
    shortName: 'MW ARC',
    padIndex: 3,
    bank: 'A',
    category: 'High Voltage',
    description: 'Transformer hum violently clipped into sputtering high-voltage corona plasma arcs.',
    accentHex: '#F43F5E',
    defaultParams: { hum: 0.34, filth: 0.52, clang: 0.48, chaos: 0.68, feedback: 0.04 },
  },
  {
    id: 'v24-tractor',
    name: 'V24 Tractor',
    shortName: 'V24 TRC',
    padIndex: 4,
    bank: 'A',
    category: 'Diesel Engine',
    description: 'Twenty-four cylinders misfiring asymmetrically with piston knocks and exhaust bark.',
    accentHex: '#DC2626',
    defaultParams: { misfire: 0.54, subMass: 0.66, filth: 0.44, decay: 0.52, feedback: 0.02 },
  },
  {
    id: 'mitsubishi-steel',
    name: 'Steel Mill',
    shortName: 'STL MIL',
    padIndex: 5,
    bank: 'A',
    category: 'Heavy Factory',
    description: 'Cavernous Mitsubishi rolling-mill clangor, molten steam vents, and iron slab reverb.',
    accentHex: '#FB923C',
    defaultParams: { clang: 0.62, feedback: 0.14, valveHiss: 0.24, decay: 0.64, filth: 0.28 },
  },
  {
    id: 'air-cooler',
    name: 'Air Cooler',
    shortName: 'AIR CLR',
    padIndex: 6,
    bank: 'A',
    category: 'HVAC Turbine',
    description: 'Stuttering industrial fan blades slicing duct whistle and rattling sheet-metal louvers.',
    accentHex: '#38BDF8',
    defaultParams: { valveHiss: 0.38, misfire: 0.24, flutter: 0.28, hum: 0.24, feedback: 0.02 },
  },
  {
    id: 'refrigerator',
    name: 'Refrigerator',
    shortName: 'FRIDGE',
    padIndex: 7,
    bank: 'A',
    category: 'Compressor',
    description: 'Thermal relay snap, 120Hz chassis shudder, and bubbling refrigerant coil resonance.',
    accentHex: '#60A5FA',
    defaultParams: { hum: 0.32, subMass: 0.54, flutter: 0.22, decay: 0.62, feedback: 0.02 },
  },
  {
    id: 'arc-weld',
    name: 'Arc Weld',
    shortName: 'ARC WLD',
    padIndex: 8,
    bank: 'B',
    category: 'High Voltage',
    description: 'Seismic frying crackle spikes modulated by blinding FM glare transients.',
    accentHex: '#F97316',
    defaultParams: { filth: 0.54, tapeTear: 0.48, clang: 0.56, decay: 0.34, feedback: 0.02 },
  },
  {
    id: 'dialup-ghost',
    name: 'Dial-Up Ghost',
    shortName: 'MODEM',
    padIndex: 9,
    bank: 'B',
    category: 'Telecom',
    description: 'Failing handshake frequency leaps tangled in carrier-loss hiss and phase screams.',
    accentHex: '#A78BFA',
    defaultParams: { baudCrush: 0.52, clang: 0.54, misfire: 0.36, screamQ: 0.4, feedback: 0.04 },
  },
  {
    id: 'hydraulic-press',
    name: 'Hydraulic Press',
    shortName: 'HYD PRS',
    padIndex: 10,
    bank: 'B',
    category: 'Heavy Factory',
    description: 'Descending sub-sonic structural groan ending in valve scream and crushed steel pop.',
    accentHex: '#EF4444',
    defaultParams: { subMass: 0.72, filth: 0.46, valveHiss: 0.3, decay: 0.6, feedback: 0.02 },
  },
  {
    id: 'elevator-cable',
    name: 'Elevator Cable',
    shortName: 'ELV CBL',
    padIndex: 11,
    bank: 'B',
    category: 'Metal Tension',
    description: 'Bowed steel wire harmonics bending wildly before sudden tension release.',
    accentHex: '#94A3B8',
    defaultParams: { clang: 0.58, flutter: 0.42, feedback: 0.16, decay: 0.68, filth: 0.24 },
  },
  {
    id: 'fax-scream',
    name: 'Fax Scream',
    shortName: 'FAX SCR',
    padIndex: 12,
    bank: 'B',
    category: 'Telecom',
    description: 'Shrill FSK data chirps colliding with stepper-motor paper feed grind.',
    accentHex: '#FACC15',
    defaultParams: { screamQ: 0.42, misfire: 0.38, baudCrush: 0.46, decay: 0.4, feedback: 0.02 },
  },
  {
    id: 'turbine-stall',
    name: 'Turbine Stall',
    shortName: 'TRB STL',
    padIndex: 13,
    bank: 'B',
    category: 'HVAC Turbine',
    description: 'Jet compressor surge cavitation pops and sagging Doppler whine into stillness.',
    accentHex: '#22D3EE',
    defaultParams: { flutter: 0.46, valveHiss: 0.36, subMass: 0.52, decay: 0.64, feedback: 0.04 },
  },
  {
    id: 'broken-siren',
    name: 'Broken Siren',
    shortName: 'BRK SRN',
    padIndex: 14,
    bank: 'B',
    category: 'Warning Horn',
    description: 'Voltage-starved air-raid horn wobbling through cracked iron speaker cone.',
    accentHex: '#E11D48',
    defaultParams: { flutter: 0.48, filth: 0.42, screamQ: 0.34, decay: 0.6, feedback: 0.06 },
  },
  {
    id: 'random-chaos',
    name: 'Random Chaos',
    shortName: 'RND CHS',
    padIndex: 15,
    bank: 'B',
    category: 'Generative',
    description: 'Mutates engine architecture, harmonic ratios, and stutter timing every single trigger.',
    accentHex: '#E52521',
    defaultParams: { chaos: 0.88, filth: 0.48, flutter: 0.38, misfire: 0.32, clang: 0.58, feedback: 0.06 },
  },
];

export const EMOTION_PRESETS: EmotionPreset[] = [
  {
    id: 'max-chaos',
    name: 'Maximum Chaos',
    chaos: 0.94,
    valence: 0.22,
    visualMode: 'inferno',
    summary: 'Roaring furnace flames, high-voltage arc strikes, and maximum misfire randomness.',
  },
  {
    id: 'iron-dread',
    name: 'Iron Dread',
    chaos: 0.72,
    valence: 0.14,
    visualMode: 'plasma-storm',
    summary: 'Branching Tesla coil discharges over heavy rolling-mill clangor.',
  },
  {
    id: 'line-static',
    name: 'Line Static',
    chaos: 0.56,
    valence: 0.48,
    visualMode: 'oscilloscope',
    summary: 'Suspended telephone noise drifting across sharp harmonic ridges.',
  },
  {
    id: 'magnetic-drift',
    name: 'Magnetic Drift',
    chaos: 0.34,
    valence: 0.62,
    visualMode: 'ferrofluid',
    summary: 'Softening magnetic tension breathing between turbulence and calm.',
  },
  {
    id: 'still-horizon',
    name: 'Still Horizon',
    chaos: 0.08,
    valence: 0.88,
    visualMode: 'lissajous',
    summary: 'Serene low-pass harmonics, slow phase curves, and quiet cooling hum.',
  },
  {
    id: 'sacred-harmony',
    name: 'Sacred Harmony',
    chaos: 0.03,
    valence: 0.96,
    visualMode: 'mandala',
    summary: 'Perfect diamonds, hexagrams, universe starfield, and pure 432/528 Hz chakra resonance.',
  },
];

export const VISUAL_MODES: Array<{
  id: VisualMode;
  label: string;
  description: string;
  group?: 'three' | 'engine' | 'stage';
  inspiredBy?: string;
}> = [
  { id: 'three-prism', label: '3D Prism', description: 'Faceted merkaba core, gimbal rings & note-locked crystals', group: 'three', inspiredBy: 'Three.js' },
  { id: 'three-nebula', label: '3D Nebula', description: 'GPU spiral galaxy vortex with thousands of glowing stars', group: 'three', inspiredBy: 'WebGL GLSL' },
  { id: 'three-terrain', label: '3D Wave', description: 'Audio-reactive harmonic landscape & orbiting reactor sun', group: 'three', inspiredBy: 'WebGL Shader' },
  { id: 'galaxy-nbody', label: 'Galaxy N-Body', description: 'Barnes-Hut quadtree gravity & note-locked black holes', group: 'engine', inspiredBy: 'Galaxy-Engine' },
  { id: 'voronoi-mesh', label: 'Voronoi Mesh', description: 'Delaunay triangulation & dual crystal Voronoi cells', group: 'engine', inspiredBy: 'CGAL' },
  { id: 'rigid-body', label: 'Rigid Body', description: 'Spatial-hash impulse solver, polyhedra & impact sparks', group: 'engine', inspiredBy: 'JoltPhysics' },
  { id: 'chaos-spring', label: 'Chaos Spring', description: 'Verlet elastic lattice, colliding spheres & tension arcs', group: 'engine', inspiredBy: 'chaos-engine' },
  { id: 'mandala', label: 'Mandala', description: 'Universe diamonds, hexagrams & chakra Hz sacred geometry', group: 'stage' },
  { id: 'inferno', label: 'Inferno', description: 'Zero-GC roaring flames, rising embers & note-locked arcs', group: 'stage' },
  { id: 'plasma-storm', label: 'Plasma', description: 'High-voltage forked lightning arcs locked to played notes', group: 'stage' },
  { id: 'vhs-tear', label: 'VHS Tear', description: 'Tracking-head scanline jitter & phosphor noise bursts', group: 'stage' },
  { id: 'oscilloscope', label: 'Oscilloscope', description: 'High-contrast raw waveform & FFT spectrum ridges', group: 'stage' },
  { id: 'ferrofluid', label: 'Ferrofluid', description: 'Magnetic liquid spikes reacting to bass & chaos', group: 'stage' },
  { id: 'arc-reactor', label: 'Arc Field', description: 'Radial high-voltage discharge filaments & rings', group: 'stage' },
  { id: 'lissajous', label: 'Lissajous', description: 'Phase-space X/Y harmonic orbits for calm & drift', group: 'stage' },
];

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;

export function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * clamp01(t);
}

export function midiToFreq(midiNote: number): number {
  return 440 * Math.pow(2, (midiNote - 69) / 12);
}

export function midiToNoteName(midiNote: number): string {
  const clamped = Math.max(0, Math.min(127, Math.round(midiNote)));
  const octave = Math.floor(clamped / 12) - 1;
  return `${NOTE_NAMES[clamped % 12]}${octave}`;
}

export function velocityToGain(velocity: number, fullLevel: boolean): number {
  if (fullLevel) return 1;
  const normalized = Math.max(0, Math.min(127, velocity)) / 127;
  return Math.pow(normalized, 1.35);
}

export function getProfileById(id: SoundProfileId): SoundProfile {
  return SOUND_PROFILES.find((p) => p.id === id) ?? SOUND_PROFILES[0];
}

export function getEmotionState(levelRaw: number, valenceRaw = 0.35): EmotionState {
  const level = clamp01(levelRaw);
  const valence = clamp01(valenceRaw);

  if (level < 0.32) {
    return {
      level,
      valence,
      tier: 'calm',
      label: level < 0.14 ? 'Still Horizon' : 'Cool Equilibrium',
      accentHex: '#4F9CF9',
      calmHex: '#93C5FD',
      description: 'Low turbulence, filtered harmonics, and slow breathing curves.',
    };
  }
  if (level < 0.66) {
    return {
      level,
      valence,
      tier: 'drift',
      label: valence < 0.45 ? 'Iron Drift' : 'Restless Drift',
      accentHex: '#E89B3C',
      calmHex: '#FCD34D',
      description: 'Transitional state weaving industrial resonance with ambient sway.',
    };
  }
  return {
    level,
    valence,
    tier: 'chaos',
    label: level > 0.85 ? 'Maximum Chaos' : 'Volatile Surge',
    accentHex: '#E52521',
    calmHex: '#FB7185',
    description: 'Unpredictable misfires, tracking tears, and raw arc saturation.',
  };
}

/**
 * Interpolates accent hue cleanly from cool cerulean (213deg) at calm
 * through amber (34deg) to Akai crimson (2deg) at max chaos.
 */
export function computeChaosAccentHex(chaosRaw: number): string {
  const t = clamp01(chaosRaw);
  const calm = [79, 156, 249];   // #4F9CF9
  const mid = [232, 155, 60];    // #E89B3C
  const hot = [229, 37, 33];     // #E52521

  let r: number;
  let g: number;
  let b: number;
  if (t < 0.5) {
    const k = t * 2;
    r = Math.round(lerp(calm[0], mid[0], k));
    g = Math.round(lerp(calm[1], mid[1], k));
    b = Math.round(lerp(calm[2], mid[2], k));
  } else {
    const k = (t - 0.5) * 2;
    r = Math.round(lerp(mid[0], hot[0], k));
    g = Math.round(lerp(mid[1], hot[1], k));
    b = Math.round(lerp(mid[2], hot[2], k));
  }
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

export function computeArpOrder(notes: number[], mode: ArpMode, stepIndex: number, rng: () => number = Math.random): number | null {
  if (notes.length === 0 || mode === 'off') return null;
  const sorted = [...new Set(notes)].sort((a, b) => a - b);
  if (sorted.length === 1) return sorted[0];

  switch (mode) {
    case 'up':
      return sorted[Math.abs(stepIndex) % sorted.length];
    case 'down':
      return sorted[sorted.length - 1 - (Math.abs(stepIndex) % sorted.length)];
    case 'random':
      return sorted[Math.floor(rng() * sorted.length) % sorted.length];
    case 'chaos': {
      const base = sorted[Math.floor(rng() * sorted.length) % sorted.length];
      const octaveShift = rng() > 0.7 ? 12 : rng() < 0.2 ? -12 : 0;
      return Math.max(24, Math.min(96, base + octaveShift));
    }
    default:
      return sorted[0];
  }
}

export function mutateParamsForChaos(
  base: SynthParams,
  chaosAmount: number,
  rng: () => number = Math.random
): SynthParams {
  const spread = clamp01(chaosAmount) * 0.45;
  const jitter = (v: number, scale = 1) => clamp01(v + (rng() * 2 - 1) * spread * scale);
  return {
    ...base,
    filth: jitter(base.filth, 1),
    flutter: jitter(base.flutter, 1),
    misfire: jitter(base.misfire, 1.1),
    reso: jitter(base.reso, 1.2),
    clang: jitter(base.clang, 1.2),
    hum: jitter(base.hum, 0.8),
    tapeTear: jitter(base.tapeTear, 1.1),
    baudCrush: jitter(base.baudCrush, 1),
    screamQ: jitter(base.screamQ, 0.9),
    valveHiss: jitter(base.valveHiss, 0.9),
  };
}

export function generateRandomChaosParams(
  currentMasterVol = 0.72,
  rng: () => number = Math.random
): SynthParams {
  const r = (min: number, max: number) => min + rng() * (max - min);
  return {
    chaos: r(0.76, 0.94),
    filth: r(0.28, 0.56),
    flutter: r(0.14, 0.44),
    misfire: r(0.06, 0.36),
    reso: r(0.45, 0.82),
    clang: r(0.28, 0.68),
    hum: r(0.08, 0.28),
    decay: r(0.28, 0.62),
    driftSpeed: r(0.22, 0.58),
    tapeTear: r(0.22, 0.58),
    feedback: r(0.0, 0.16),
    baudCrush: r(0.14, 0.48),
    subMass: r(0.28, 0.62),
    screamQ: r(0.16, 0.44),
    valveHiss: r(0.04, 0.24),
    masterVol: clamp01(currentMasterVol),
  };
}

export function blendParamsTowardCalm(base: SynthParams, calmStrength = 0.82): SynthParams {
  const k = clamp01(calmStrength);
  return {
    chaos: lerp(base.chaos, 0.08, k),
    filth: lerp(base.filth, 0.12, k),
    flutter: lerp(base.flutter, 0.12, k),
    misfire: lerp(base.misfire, 0.0, k),
    reso: lerp(base.reso, 0.34, k),
    clang: lerp(base.clang, 0.22, k),
    hum: lerp(base.hum, 0.16, k),
    decay: lerp(base.decay, 0.78, k),
    driftSpeed: lerp(base.driftSpeed, 0.14, k),
    tapeTear: lerp(base.tapeTear, 0.04, k),
    feedback: lerp(base.feedback, 0.04, k),
    baudCrush: lerp(base.baudCrush, 0.04, k),
    subMass: lerp(base.subMass, 0.42, k),
    screamQ: lerp(base.screamQ, 0.22, k),
    valveHiss: lerp(base.valveHiss, 0.1, k),
    masterVol: base.masterVol,
  };
}

export function applyJoystickMod(
  base: SynthParams,
  joyX: number, // -1..1 (pitch bend / rpm surge)
  joyY: number, // -1..1 (up = chaos/shimmer surge, down = filter choke)
  pureMode = false
): { params: SynthParams; pitchSemitones: number } {
  const x = Math.max(-1, Math.min(1, joyX));
  const y = Math.max(-1, Math.min(1, joyY));
  const up = Math.max(0, y);
  const down = Math.max(0, -y);

  if (pureMode) {
    // Expressive Akai MPK Mini Mk3 ±2 semitone bend + silky tone/shimmer swell
    return {
      pitchSemitones: x * 2,
      params: {
        ...base,
        chaos: clamp01(base.chaos + up * 0.45),
        clang: clamp01(base.clang + up * 0.35 - down * 0.25),
        reso: clamp01(base.reso + up * 0.38 - down * 0.45),
        flutter: clamp01(base.flutter + Math.abs(x) * 0.16 + up * 0.15),
        feedback: clamp01(base.feedback + up * 0.25),
      },
    };
  }

  return {
    pitchSemitones: x * 12,
    params: {
      ...base,
      chaos: clamp01(base.chaos + up * 0.35 - down * 0.35),
      tapeTear: clamp01(base.tapeTear + up * 0.45 - down * 0.3),
      filth: clamp01(base.filth + up * 0.3 - down * 0.25),
      flutter: clamp01(base.flutter + Math.abs(x) * 0.25 + up * 0.2),
      reso: clamp01(base.reso + up * 0.25 - down * 0.4),
    },
  };
}

export const STARTER_SAVED_PATCHES: SavedPatch[] = [
  {
    id: 'starter-factory-melt',
    name: 'Mitsubishi Night Shift',
    profileId: 'mitsubishi-steel',
    visualMode: 'arc-reactor',
    createdAt: '2026-12-01T10:00:00.000Z',
    params: {
      ...DEFAULT_PARAMS,
      chaos: 0.84,
      clang: 0.95,
      valveHiss: 0.82,
      feedback: 0.78,
      decay: 0.88,
      subMass: 0.86,
    },
  },
  {
    id: 'starter-diesel-ghost',
    name: 'Frozen V24 Cold Start',
    profileId: 'v24-tractor',
    visualMode: 'vhs-tear',
    createdAt: '2026-12-05T14:30:00.000Z',
    params: {
      ...DEFAULT_PARAMS,
      chaos: 0.91,
      misfire: 0.96,
      subMass: 0.94,
      flutter: 0.72,
      filth: 0.84,
      tapeTear: 0.86,
    },
  },
  {
    id: 'starter-calm-fridge',
    name: '3AM Refrigerator Hum',
    profileId: 'refrigerator',
    visualMode: 'lissajous',
    createdAt: '2026-12-10T03:15:00.000Z',
    params: blendParamsTowardCalm({ ...DEFAULT_PARAMS, hum: 0.62, decay: 0.92 }, 0.78),
  },
];
