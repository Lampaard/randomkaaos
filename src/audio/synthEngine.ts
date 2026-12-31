import {
  type SoundProfileId,
  type SynthParams,
  DEFAULT_PARAMS,
  SOUND_PROFILES,
  applyJoystickMod,
  clamp01,
  mutateParamsForChaos,
  velocityToGain,
} from './soundProfiles';
import {
  type AnyPureProfileId,
  type TuningReference,
  getPureProfileById,
  isPureHarmonicProfileId,
  midiToFreqWithTuning,
} from './chakraBank';
import { detectLowEndHardware } from '../visuals/stageEngine';
import {
  buildSaturationCurve,
  generateNormalizedImpulseChannel,
  generateSmoothNoise,
} from './dspCurves';

export type AnySoundProfileId = SoundProfileId | AnyPureProfileId;

export interface AudioMetrics {
  rms: number;
  peak: number;
  bass: number;
  mid: number;
  high: number;
  activeVoices: number;
  timeData: Uint8Array<ArrayBuffer>;
  freqData: Uint8Array<ArrayBuffer>;
}

interface ActiveVoice {
  stop: (immediate?: boolean) => void;
  midiNote: number;
  profileId: AnySoundProfileId;
  startedAt: number;
}

/**
 * Procedural Web Audio bizarre-noise synthesizer modeled for the Akai MPK Mini Mk3.
 * Generates all 16 industrial, VHS, telecom, diesel, factory, and chaos textures
 * entirely in the browser with no external sample dependencies.
 */
class FerrolineSynthEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private driveShaper: WaveShaperNode | null = null;
  private globalFilter: BiquadFilterNode | null = null;
  private delayNode: DelayNode | null = null;
  private delayFeedback: GainNode | null = null;
  private delayWet: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private analyser: AnalyserNode | null = null;
  private droneGain: GainNode | null = null;
  private droneOsc: OscillatorNode | null = null;
  private droneSub: OscillatorNode | null = null;
  private droneNoiseGain: GainNode | null = null;
  private droneFilter: BiquadFilterNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private impulseBuffer: AudioBuffer | null = null;
  private convolver: ConvolverNode | null = null;
  private reverbWet: GainNode | null = null;
  private pureFilter: BiquadFilterNode | null = null;
  private pureReverbSend: GainNode | null = null;
  private pureDelaySend: GainNode | null = null;
  private dcBlocker: BiquadFilterNode | null = null;
  private droneNoiseSrc: AudioBufferSourceNode | null = null;
  private droneReady = false;
  private wavefoldCache = new Map<number, Float32Array<ArrayBuffer>>();
  private lastFilthBucket = -1;
  private maxVoices = 14;

  private activeVoices = new Map<string, ActiveVoice>();
  private params: SynthParams = { ...DEFAULT_PARAMS };
  private joyX = 0;
  private joyY = 0;
  private tuning: TuningReference = 432;
  private pureMode = false;
  private ambientOn = false;
  private isMuted = false;

  private timeData = new Uint8Array(new ArrayBuffer(256));
  private freqData = new Uint8Array(new ArrayBuffer(128));

  public isReady(): boolean {
    return this.ctx !== null && this.ctx.state === 'running';
  }

  public async resume(): Promise<boolean> {
    if (typeof window === 'undefined') return false;
    if (!this.ctx) {
      this.initGraph();
    }
    if (!this.ctx) return false;
    if (this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume();
      } catch {
        return false;
      }
    }
    this.syncGlobalNodes();
    return this.ctx.state === 'running';
  }

  public setMuted(muted: boolean): void {
    this.isMuted = muted;
    this.syncGlobalNodes();
  }

  public setAmbientDrone(enabled: boolean): void {
    this.ambientOn = enabled;
    if (enabled && this.ctx && !this.droneReady) {
      this.ensureDroneGraph();
    }
    this.syncGlobalNodes();
  }

  public updateParams(next: SynthParams): void {
    this.params = { ...next };
    this.syncGlobalNodes();
  }

  public setJoystick(x: number, y: number): void {
    this.joyX = Math.max(-1, Math.min(1, x));
    this.joyY = Math.max(-1, Math.min(1, y));
    this.syncGlobalNodes();
  }

  public setTuning(tuning: TuningReference): void {
    this.tuning = tuning;
    this.syncGlobalNodes();
  }

  public setPureMode(enabled: boolean): void {
    this.pureMode = enabled;
    this.syncGlobalNodes();
  }

  public panicStopAll(): void {
    for (const voice of this.activeVoices.values()) {
      voice.stop(true);
    }
    this.activeVoices.clear();
  }

  public triggerPad(
    profileId: AnySoundProfileId,
    velocity = 110,
    fullLevel = false,
    baseNote = 48
  ): string {
    const resolvedId: AnySoundProfileId =
      profileId === 'random-chaos'
        ? SOUND_PROFILES[Math.floor(Math.random() * 15)].id
        : profileId;

    const noteOffset = profileId === 'random-chaos' ? Math.floor(Math.random() * 24 - 12) : 0;
    const midi = Math.max(24, Math.min(84, baseNote + noteOffset));

    // Clean MPC-style same-pad re-trigger choke so rapid finger-drumming & Note Repeat stay crisp
    const isPure = isPureHarmonicProfileId(resolvedId);
    const voiceKey = isPure
      ? `pad-${resolvedId}`
      : `pad-${profileId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    if (isPure) {
      const prior = this.activeVoices.get(voiceKey);
      if (prior) {
        prior.stop(true);
        this.activeVoices.delete(voiceKey);
      }
    }
    this.triggerVoice(voiceKey, resolvedId, midi, velocity, fullLevel, true);
    return resolvedId;
  }

  public noteOn(
    midiNote: number,
    profileId: AnySoundProfileId,
    velocity = 100,
    fullLevel = false
  ): void {
    const key = `note-${midiNote}`;
    const existing = this.activeVoices.get(key);
    if (existing) {
      existing.stop(true);
      this.activeVoices.delete(key);
    }

    const resolvedId: AnySoundProfileId =
      profileId === 'random-chaos'
        ? SOUND_PROFILES[Math.floor(Math.random() * 15)].id
        : profileId;

    this.triggerVoice(key, resolvedId, midiNote, velocity, fullLevel, false);
  }

  public noteOff(midiNote: number, sustain = false): void {
    if (sustain) return;
    const key = `note-${midiNote}`;
    const voice = this.activeVoices.get(key);
    if (voice) {
      voice.stop(false);
      this.activeVoices.delete(key);
    }
  }

  public releaseSustained(): void {
    for (const [key, voice] of this.activeVoices.entries()) {
      if (key.startsWith('note-')) {
        voice.stop(false);
        this.activeVoices.delete(key);
      }
    }
  }

  public getMetrics(): AudioMetrics {
    if (!this.analyser || !this.ctx || this.ctx.state !== 'running') {
      return {
        rms: 0,
        peak: 0,
        bass: 0,
        mid: 0,
        high: 0,
        activeVoices: this.activeVoices.size,
        timeData: this.timeData,
        freqData: this.freqData,
      };
    }

    this.analyser.getByteTimeDomainData(this.timeData);
    this.analyser.getByteFrequencyData(this.freqData);

    let sumSq = 0;
    let peak = 0;
    for (let i = 0; i < this.timeData.length; i += 1) {
      const sample = (this.timeData[i] - 128) / 128;
      sumSq += sample * sample;
      const abs = Math.abs(sample);
      if (abs > peak) peak = abs;
    }
    const rms = Math.sqrt(sumSq / this.timeData.length);

    let bassSum = 0;
    let midSum = 0;
    let highSum = 0;
    const n = this.freqData.length;
    for (let i = 0; i < n; i += 1) {
      const v = this.freqData[i] / 255;
      if (i < n * 0.16) bassSum += v;
      else if (i < n * 0.55) midSum += v;
      else highSum += v;
    }

    return {
      rms: clamp01(rms * 2.2),
      peak: clamp01(peak),
      bass: clamp01(bassSum / Math.max(1, n * 0.16)),
      mid: clamp01(midSum / Math.max(1, n * 0.39)),
      high: clamp01(highSum / Math.max(1, n * 0.45)),
      activeVoices: this.activeVoices.size,
      timeData: this.timeData,
      freqData: this.freqData,
    };
  }

  private initGraph(): void {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx({ latencyHint: 'interactive' });
    this.ctx = ctx;

    const isLowEnd = detectLowEndHardware();
    this.maxVoices = isLowEnd ? 10 : 14;

    this.noiseBuffer = this.buildNoiseBuffer(ctx, isLowEnd ? 1.5 : 2.2);
    // Single compact smooth stereo impulse (cuts convolution CPU in half on low-end devices)
    this.impulseBuffer = this.buildUnifiedImpulse(ctx, isLowEnd ? 0.72 : 1.05);

    this.globalFilter = ctx.createBiquadFilter();
    this.globalFilter.type = 'lowpass';
    this.globalFilter.frequency.value = 9500;
    this.globalFilter.Q.value = 1.0;

    // Dedicated warm low-pass filter for Sacred Counter & Chakra voices (zero grit)
    this.pureFilter = ctx.createBiquadFilter();
    this.pureFilter.type = 'lowpass';
    this.pureFilter.frequency.value = 6500;
    this.pureFilter.Q.value = 0.75;

    // Sub-sonic DC blocker keeps laptop/headphone speakers clean and prevents limiter pumping
    this.dcBlocker = ctx.createBiquadFilter();
    this.dcBlocker.type = 'highpass';
    this.dcBlocker.frequency.value = 32;
    this.dcBlocker.Q.value = 0.707;

    this.driveShaper = ctx.createWaveShaper();
    this.driveShaper.curve = this.getCachedWavefoldCurve(this.params.filth);
    this.driveShaper.oversample = isLowEnd ? 'none' : '2x';

    // Parallel delay (strictly silent when Feedback knob <= 8% to avoid unwanted arpeggio echoes)
    this.delayNode = ctx.createDelay(1.0);
    this.delayNode.delayTime.value = 0.22;
    this.delayFeedback = ctx.createGain();
    this.delayFeedback.gain.value = 0;
    this.delayWet = ctx.createGain();
    this.delayWet.gain.value = 0;
    this.pureDelaySend = ctx.createGain();
    this.pureDelaySend.gain.value = 0;

    // Single shared stereo hall convolver serving both industrial & sacred/chakra buses
    this.convolver = ctx.createConvolver();
    this.convolver.buffer = this.impulseBuffer;
    this.reverbWet = ctx.createGain();
    this.reverbWet.gain.value = 0.11;
    this.pureReverbSend = ctx.createGain();
    this.pureReverbSend.gain.value = 0.18;

    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = this.params.masterVol * 0.56;

    // Smooth transparent bus compressor / peak guard for polyphonic MPK Mini Mk3 chords
    this.compressor = ctx.createDynamicsCompressor();
    this.compressor.threshold.value = -14;
    this.compressor.knee.value = 24;
    this.compressor.ratio.value = 4.5;
    this.compressor.attack.value = 0.008;
    this.compressor.release.value = 0.16;

    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 256;
    this.analyser.smoothingTimeConstant = 0.72;
    this.timeData = new Uint8Array(new ArrayBuffer(this.analyser.fftSize));
    this.freqData = new Uint8Array(new ArrayBuffer(this.analyser.frequencyBinCount));

    // Main chain: Voices -> driveShaper -> globalFilter -> masterGain -> dcBlocker -> compressor -> analyser -> out
    this.driveShaper.connect(this.globalFilter);
    this.globalFilter.connect(this.masterGain);

    // Parallel delay
    this.globalFilter.connect(this.delayNode);
    this.delayNode.connect(this.delayFeedback);
    this.delayFeedback.connect(this.delayNode);
    this.delayNode.connect(this.delayWet);
    this.delayWet.connect(this.masterGain);

    // Shared parallel reverb
    this.globalFilter.connect(this.convolver);
    this.convolver.connect(this.reverbWet);
    this.reverbWet.connect(this.masterGain);

    // Pure Sacred / Chakra chain: Voices -> pureFilter -> masterGain + shared smooth hall + gated echo
    this.pureFilter.connect(this.masterGain);
    this.pureFilter.connect(this.pureReverbSend);
    this.pureReverbSend.connect(this.convolver);
    this.pureFilter.connect(this.pureDelaySend);
    this.pureDelaySend.connect(this.delayNode);

    this.masterGain.connect(this.dcBlocker);
    this.dcBlocker.connect(this.compressor);
    this.compressor.connect(this.analyser);
    this.analyser.connect(ctx.destination);

    // Ambient drone oscillators are lazily created only when user enables Ambient Hum
    if (this.ambientOn) {
      this.ensureDroneGraph();
    }
  }

  private ensureDroneGraph(): void {
    if (!this.ctx || !this.globalFilter || !this.noiseBuffer || this.droneReady) return;
    const ctx = this.ctx;
    this.droneReady = true;

    this.droneOsc = ctx.createOscillator();
    this.droneOsc.type = 'sawtooth';
    this.droneOsc.frequency.value = 50;

    this.droneSub = ctx.createOscillator();
    this.droneSub.type = 'sine';
    this.droneSub.frequency.value = 100;

    this.droneFilter = ctx.createBiquadFilter();
    this.droneFilter.type = 'lowpass';
    this.droneFilter.frequency.value = 260;
    this.droneFilter.Q.value = 4;

    this.droneGain = ctx.createGain();
    this.droneGain.gain.value = 0;

    this.droneNoiseSrc = ctx.createBufferSource();
    this.droneNoiseSrc.buffer = this.noiseBuffer;
    this.droneNoiseSrc.loop = true;
    const droneNoiseFilter = ctx.createBiquadFilter();
    droneNoiseFilter.type = 'bandpass';
    droneNoiseFilter.frequency.value = 420;
    droneNoiseFilter.Q.value = 2.5;
    this.droneNoiseGain = ctx.createGain();
    this.droneNoiseGain.gain.value = 0;

    this.droneOsc.connect(this.droneFilter);
    this.droneSub.connect(this.droneFilter);
    this.droneFilter.connect(this.droneGain);
    this.droneGain.connect(this.globalFilter);

    this.droneNoiseSrc.connect(droneNoiseFilter);
    droneNoiseFilter.connect(this.droneNoiseGain);
    this.droneNoiseGain.connect(this.globalFilter);

    this.droneOsc.start();
    this.droneSub.start();
    this.droneNoiseSrc.start();
  }

  private syncGlobalNodes(): void {
    if (!this.ctx || !this.masterGain || !this.globalFilter || !this.driveShaper || !this.delayFeedback || !this.delayWet || !this.delayNode || !this.reverbWet) {
      return;
    }
    const now = this.ctx.currentTime;
    const { params } = applyJoystickMod(this.params, this.joyX, this.joyY, this.pureMode);

    const outGain = this.isMuted ? 0 : params.masterVol * 0.62;
    this.masterGain.gain.setTargetAtTime(outGain, now, 0.025);

    // Industrial filter stays musical (no ear-splitting whistling Q peaks)
    const baseFreq = 320 + Math.pow(params.reso, 1.65) * 9800 + params.chaos * 1600;
    this.globalFilter.frequency.setTargetAtTime(Math.min(12500, Math.max(220, baseFreq)), now, 0.04);
    this.globalFilter.Q.setTargetAtTime(0.7 + params.screamQ * 3.4, now, 0.04);

    // Pure Sacred / Chakra warm low-pass filter controlled smoothly by K5 Tone & Joystick Y
    if (this.pureFilter) {
      const pureCutoff = 480 + Math.pow(params.reso, 1.45) * 8600 + params.chaos * 1100;
      this.pureFilter.frequency.setTargetAtTime(Math.min(11000, Math.max(420, pureCutoff)), now, 0.045);
      this.pureFilter.Q.setTargetAtTime(0.65 + params.screamQ * 1.4, now, 0.045);
    }

    // Only swap saturation curve when quantized filth bucket changes (zero alloc churn on drag)
    const filthBucket = Math.round(clamp01(params.filth) * 20);
    if (filthBucket !== this.lastFilthBucket) {
      this.lastFilthBucket = filthBucket;
      this.driveShaper.curve = this.getCachedWavefoldCurve(filthBucket / 20);
    }

    // Gate delay cleanly to 0 when feedback <= 0.08 so normal playing stays crisp & dry
    const delayAmt = params.feedback <= 0.08 ? 0 : clamp01((params.feedback - 0.08) / 0.92);
    this.delayNode.delayTime.setTargetAtTime(0.14 + params.flutter * 0.22, now, 0.06);
    this.delayFeedback.gain.setTargetAtTime(
      Math.min(this.pureMode ? 0.4 : 0.52, delayAmt * (this.pureMode ? 0.38 : 0.48)),
      now,
      0.05
    );
    this.delayWet.gain.setTargetAtTime(delayAmt * 0.22, now, 0.05);
    if (this.pureDelaySend) {
      this.pureDelaySend.gain.setTargetAtTime(delayAmt * 0.18, now, 0.05);
    }

    this.reverbWet.gain.setTargetAtTime(0.05 + params.decay * 0.18, now, 0.05);
    if (this.pureReverbSend) {
      this.pureReverbSend.gain.setTargetAtTime(0.12 + params.decay * 0.28, now, 0.05);
    }

    if (this.droneGain && this.droneFilter && this.droneOsc && this.droneNoiseGain) {
      const targetDrone = this.ambientOn && !this.isMuted ? 0.04 + params.hum * 0.14 : 0;
      this.droneGain.gain.setTargetAtTime(targetDrone, now, 0.25);
      this.droneNoiseGain.gain.setTargetAtTime(
        this.ambientOn && !this.isMuted ? 0.015 + params.valveHiss * 0.08 : 0,
        now,
        0.25
      );
      this.droneOsc.frequency.setTargetAtTime(48 + params.chaos * 14 + this.joyX * 8, now, 0.12);
      this.droneFilter.frequency.setTargetAtTime(140 + params.chaos * 980, now, 0.18);
    }
  }

  private triggerVoice(
    voiceKey: string,
    profileId: AnySoundProfileId,
    midiNote: number,
    velocity: number,
    fullLevel: boolean,
    oneShot: boolean
  ): void {
    if (!this.ctx || !this.driveShaper || !this.globalFilter || !this.masterGain || !this.noiseBuffer) {
      return;
    }

    // Hardware-aware voice cap keeps audio glitch-free on lower-end CPUs
    if (this.activeVoices.size >= this.maxVoices) {
      const oldestKey = this.activeVoices.keys().next().value;
      if (oldestKey) {
        this.activeVoices.get(oldestKey)?.stop(true);
        this.activeVoices.delete(oldestKey);
      }
    }

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const velGain = velocityToGain(velocity, fullLevel);
    const pure = isPureHarmonicProfileId(profileId) ? getPureProfileById(profileId) : undefined;
    const { params: modParams, pitchSemitones } = applyJoystickMod(
      this.params,
      this.joyX,
      this.joyY,
      Boolean(pure)
    );
    const p = !pure && modParams.chaos > 0.25 ? mutateParamsForChaos(modParams, modParams.chaos * 0.65) : modParams;

    // For Pure Chakra & Sacred one-shot pads, emit exact true Hertz frequency (e.g., 528.0 Hz, 432.0 Hz);
    // for keyboard notes, obey active 432 / 440 Hz tuning reference.
    const baseFreq =
      pure && oneShot
        ? pure.frequencyHz * Math.pow(2, pitchSemitones / 12)
        : midiToFreqWithTuning(midiNote + pitchSemitones, this.tuning);

    // Responsive MPK Mini Mk3 decay range: tight percussive hit (0.34s) to cathedral bowl (4.2s)
    const tailSec = pure
      ? 0.34 + Math.pow(p.decay, 1.2) * 3.85
      : oneShot
      ? 0.28 + p.decay * 1.45
      : 0.4 + p.decay * 1.85;

    // Snappy attack on percussive bells/chimes/earth pulse, gentle bloom on pads/gongs
    const isPercussivePure =
      pure &&
      (pure.id === 'sacred-crystal-rain' ||
        pure.id === 'sacred-solfeggio-bell' ||
        pure.id === 'sacred-earth-pulse' ||
        pure.id === 'sacred-wind-chime');
    const attackSec = pure ? (isPercussivePure ? 0.011 : 0.036) : 0.009;

    const vGain = ctx.createGain();
    vGain.gain.setValueAtTime(0.0001, now);
    vGain.gain.linearRampToValueAtTime(
      (pure ? 0.26 : 0.24) * Math.max(0.15, velGain),
      now + attackSec
    );

    // Separate modulation gain node BEFORE vGain envelope so tremolo/stutter LFOs
    // NEVER inject negative gain flips or buzzing into silent/releasing envelopes!
    const modBus = ctx.createGain();
    modBus.gain.value = 1.0;
    modBus.connect(vGain);

    // Pure Chakra & Sacred voices route through dedicated warm low-pass filter + silky sanctuary reverb
    if (pure && this.pureFilter) {
      vGain.connect(this.pureFilter);
    } else if (pure) {
      vGain.connect(this.masterGain);
    } else {
      vGain.connect(this.driveShaper);
    }

    const nodes: AudioNode[] = [modBus, vGain];
    const stoppable: Array<OscillatorNode | AudioBufferSourceNode> = [];

    const addOsc = (type: OscillatorType, freq: number, gainAmt: number, detune = 0) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(18, Math.min(12000, freq)), now);
      osc.detune.setValueAtTime(detune, now);
      g.gain.setValueAtTime(gainAmt, now);
      osc.connect(g);
      g.connect(modBus);
      osc.start(now);
      stoppable.push(osc);
      nodes.push(osc, g);
      return { osc, g };
    };

    const addNoise = (
      filterType: BiquadFilterType,
      freq: number,
      q: number,
      gainAmt: number,
      rate = 1
    ) => {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;
      src.playbackRate.setValueAtTime(Math.max(0.15, rate), now);

      const filter = ctx.createBiquadFilter();
      filter.type = filterType;
      filter.frequency.setValueAtTime(Math.max(60, Math.min(16000, freq)), now);
      filter.Q.setValueAtTime(Math.max(0.5, q), now);

      const g = ctx.createGain();
      g.gain.setValueAtTime(gainAmt, now);

      src.connect(filter);
      filter.connect(g);
      g.connect(modBus);
      src.start(now, Math.random() * 1.5);
      stoppable.push(src);
      nodes.push(src, filter, g);
      return { src, filter, g };
    };

    const addFM = (
      carrierType: OscillatorType,
      carrierFreq: number,
      modType: OscillatorType,
      modFreq: number,
      modDepth: number,
      gainAmt: number
    ) => {
      const carrier = ctx.createOscillator();
      const mod = ctx.createOscillator();
      const modGain = ctx.createGain();
      const g = ctx.createGain();

      carrier.type = carrierType;
      carrier.frequency.setValueAtTime(Math.max(20, Math.min(10000, carrierFreq)), now);
      mod.type = modType;
      mod.frequency.setValueAtTime(Math.max(0.5, Math.min(7000, modFreq)), now);
      modGain.gain.setValueAtTime(Math.min(modDepth, carrierFreq * 2.5), now);
      g.gain.setValueAtTime(gainAmt, now);

      mod.connect(modGain);
      modGain.connect(carrier.frequency);
      carrier.connect(g);
      g.connect(modBus);

      carrier.start(now);
      mod.start(now);
      stoppable.push(carrier, mod);
      nodes.push(carrier, mod, modGain, g);
      return { carrier, mod, modGain, g };
    };

    if (pure) {
      // Shared musical knob controls mapped from Akai MPK Mini Mk3 K1–K8 & Bank 2
      const harmScale = 0.35 + p.clang * 0.95;        // K6 Harmonic overtone balance
      const subScale = 0.1 + p.hum * 0.85 + p.subMass * 0.35; // K7 Sub Drone / K13 Body
      const shimmerCents = 1.5 + p.chaos * 10.5;      // K1 Shimmer gentle chorus spread
      const warmthGain = p.filth * 0.16;              // K2 Warmth even-harmonic triangle body
      const crystalGain = p.baudCrush * 0.12;         // K12 Crystal upper bell sparkle
      const brightVel = 0.45 + velGain * 0.55;        // Dynamic MPC pad velocity tone scaling

      // Helper for staggered acoustic chime note strikes
      const addDelayedTone = (
        type: OscillatorType,
        freq: number,
        gainAmt: number,
        delaySec: number,
        decayMul = 1,
        detune = 0
      ) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(Math.max(24, Math.min(12000, freq)), now + delaySec);
        osc.detune.setValueAtTime(detune, now + delaySec);
        g.gain.setValueAtTime(0.0001, now);
        g.gain.setValueAtTime(0.0001, now + delaySec);
        g.gain.linearRampToValueAtTime(gainAmt, now + delaySec + 0.012);
        if (oneShot) {
          g.gain.exponentialRampToValueAtTime(0.0001, now + delaySec + Math.max(0.18, tailSec * decayMul));
        }
        osc.connect(g);
        g.connect(modBus);
        osc.start(now + delaySec);
        stoppable.push(osc);
        nodes.push(osc, g);
        return { osc, g };
      };

      // Subtle meditative breath shimmer routed cleanly through modBus (never leaks into release!)
      const attachPurePulse = (_target: AudioParam, depth: number, rateHz: number) => {
        const safeDepth = Math.min(0.16, depth * 1.6);
        if (safeDepth <= 0.01) return;
        const lfo = ctx.createOscillator();
        const lfoG = ctx.createGain();
        lfo.type = 'sine';
        lfo.frequency.value = Math.max(0.25, Math.min(1.8, rateHz * 0.25));
        lfoG.gain.value = safeDepth;
        lfo.connect(lfoG);
        lfoG.connect(modBus.gain);
        lfo.start(now);
        stoppable.push(lfo);
        nodes.push(lfo, lfoG);
      };

      // Optional delicate filtered breath air bed controlled by K15 Air
      if (p.valveHiss > 0.1) {
        addNoise('bandpass', Math.min(5200, baseFreq * 2.5 + 800), 1.6, p.valveHiss * 0.06, 0.55);
      }

      // Distinctive, consonant, beating-free harmonic recipes tailored for MPK Mini Mk3 pads & 25 keys
      switch (pure.id) {
        case 'sacred-choir-light': {
          addOsc('sine', baseFreq, 0.44);
          addOsc('sine', baseFreq * 1.25, 0.22 * harmScale, shimmerCents); // pure just major third (5:4)
          addOsc('sine', baseFreq * 1.5, 0.2 * harmScale, -shimmerCents);  // pure just fifth (3:2)
          addOsc('triangle', baseFreq * 2.0, (0.09 + warmthGain) * brightVel);
          if (p.hum > 0.15) addOsc('sine', baseFreq * 0.5, 0.18 * subScale);
          attachPurePulse(vGain.gain, 0.02 + p.flutter * 0.06, 0.55 + p.misfire * 3.5);
          break;
        }
        case 'sacred-crystal-rain': {
          // Crisp plucked quartz chime with rapid upper partial decay
          addDelayedTone('sine', baseFreq, 0.48, 0, 0.95);
          addDelayedTone('sine', baseFreq * 2.0, 0.24 * harmScale * brightVel, 0, 0.52, shimmerCents * 0.5);
          addDelayedTone('sine', baseFreq * 3.0, (0.12 + crystalGain) * harmScale * brightVel, 0, 0.34);
          addDelayedTone('sine', baseFreq * 4.0, (0.06 + crystalGain * 0.8) * brightVel, 0.015, 0.24);
          break;
        }
        case 'sacred-solfeggio-bell': {
          // Articulate sanctuary bell: fast overtone decay over warm ringing fundamental
          addDelayedTone('sine', baseFreq, 0.5, 0, 1.0);
          addDelayedTone('sine', baseFreq * 2.0, 0.24 * harmScale * brightVel, 0, 0.58);
          addDelayedTone('triangle', baseFreq * 3.0, (0.1 + warmthGain * 0.5) * harmScale * brightVel, 0, 0.36);
          addDelayedTone('sine', baseFreq * 4.0, (0.06 + crystalGain) * brightVel, 0, 0.22);
          if (p.hum > 0.15) addOsc('sine', baseFreq * 0.5, 0.14 * subScale);
          break;
        }
        case 'sacred-solar-corona': {
          // Pure beating-free diamond triad (1 : 5/4 : 3/2 : 2) with Schumann 7.83 Hz amplitude glow
          addOsc('sine', baseFreq, 0.44);
          addOsc('sine', baseFreq * 1.25, 0.2 * harmScale, shimmerCents * 0.6);
          addOsc('sine', baseFreq * 1.5, 0.21 * harmScale, -shimmerCents * 0.6);
          addOsc('triangle', baseFreq * 2.0, (0.09 + warmthGain * 0.6) * brightVel);
          attachPurePulse(vGain.gain, 0.015 + p.misfire * 0.055, pure.binauralBeatHz);
          break;
        }
        case 'sacred-earth-pulse': {
          // Tight, punchy MPK Mini finger-drum pulse with warm pitch drop & audible harmonic body
          const kick = addOsc('sine', baseFreq * 1.75, 0.58);
          kick.osc.frequency.exponentialRampToValueAtTime(Math.max(42, baseFreq), now + 0.11);
          addOsc('triangle', baseFreq * 1.5, 0.16 * harmScale * brightVel);
          addOsc('sine', baseFreq * 2.0, (0.14 + warmthGain) * brightVel);
          addOsc('sine', baseFreq * 0.5, 0.18 * subScale);
          attachPurePulse(kick.g.gain, 0.02 + p.flutter * 0.08, 1.05 + p.misfire * 2.2);
          break;
        }
        case 'sacred-temple-gong': {
          // Warm integer temple gong with zero grit and gentle swell
          const root = addOsc('sine', baseFreq, 0.46);
          root.osc.frequency.setValueAtTime(baseFreq * 1.015, now);
          root.osc.frequency.exponentialRampToValueAtTime(baseFreq, now + 0.35);
          addOsc('sine', baseFreq * 0.5, 0.28 * subScale);
          addOsc('triangle', baseFreq * 1.5, 0.18 * harmScale * brightVel);
          addDelayedTone('sine', baseFreq * 2.0, (0.12 + crystalGain * 0.6) * brightVel, 0.025, 0.72);
          attachPurePulse(vGain.gain, 0.02 + p.flutter * 0.06, 0.8 + p.misfire * 1.8);
          break;
        }
        case 'sacred-wind-chime': {
          // Open consonant bell chord (1 : 3/2 : 2 : 5/2) struck cleanly together
          addDelayedTone('sine', baseFreq, 0.4, 0, 0.95);
          addDelayedTone('sine', baseFreq * 1.5, 0.22 * harmScale * brightVel, 0, 0.78, shimmerCents * 0.5);
          addDelayedTone('sine', baseFreq * 2.0, 0.18 * harmScale * brightVel, 0, 0.64);
          addDelayedTone('sine', baseFreq * 2.5, (0.11 + crystalGain) * brightVel, 0, 0.48, -shimmerCents * 0.5);
          break;
        }
        case 'sacred-cosmic-hum': {
          // Key-tracking octave cathedral drone (1/2 : 1 : 3/2 : 2) — pure on every chord across 25 keys
          addOsc('sine', baseFreq * 0.5, 0.26 * subScale);
          addOsc('sine', baseFreq, 0.46, shimmerCents * 0.4);
          addOsc('triangle', baseFreq * 1.5, (0.14 + warmthGain * 0.6) * harmScale, -shimmerCents * 0.4);
          addOsc('sine', baseFreq * 2.0, 0.1 * harmScale);
          attachPurePulse(vGain.gain, 0.015 + p.flutter * 0.055, 0.45 + p.misfire * 1.8);
          break;
        }
        default: {
          // Pure Chakra Hz singing bowl: beating-free consonant harmonics (1/2 : 1 : 3/2 : 2)
          addOsc('sine', baseFreq, 0.5);
          addOsc('sine', baseFreq * 0.5, 0.22 * subScale);
          addOsc('triangle', baseFreq * 1.5, (0.13 + warmthGain * 0.5) * harmScale * brightVel);
          addOsc('sine', baseFreq * 2.0, (0.09 + crystalGain * 0.7) * harmScale, shimmerCents * 0.5);
          if (pure.id === 'chakra-om-432') {
            addOsc('sine', baseFreq * 0.25, 0.2 * subScale);
          }
          attachPurePulse(vGain.gain, 0.018 + p.flutter * 0.045, pure.binauralBeatHz);
          break;
        }
      }
    } else {
      // Subtle transformer hum only when K7 Hum is raised above 0.22
      if (p.hum > 0.22) {
        addOsc('sine', 50 * (p.chaos > 0.65 ? 1.2 : 1), (p.hum - 0.2) * 0.14);
        addOsc('triangle', 100, (p.hum - 0.2) * 0.05);
      }

      // Warm musical sub-octave weight scaled by Bank 2 subMass
      if (p.subMass > 0.22) {
        addOsc('sine', Math.max(32, baseFreq * 0.5), p.subMass * 0.22);
      }

      // Controlled steam/air bed scaled by valveHiss
      if (p.valveHiss > 0.22) {
        addNoise('bandpass', 1800 + p.reso * 3200, 1.4, (p.valveHiss - 0.18) * 0.09, 0.7 + p.tapeTear * 0.5);
      }

      // Distinctive synthesis recipe per bizarre sound profile
      switch (profileId) {
        case 'death-cry': {
        const shriek = addFM('sawtooth', baseFreq * 2.1, 'square', baseFreq * (1.7 + p.clang * 3.1), 420 + p.filth * 950, 0.55);
        shriek.carrier.frequency.exponentialRampToValueAtTime(Math.max(70, baseFreq * 0.52), now + tailSec * 0.9);
        const formant = addNoise('bandpass', 1100 + p.reso * 1800, 4 + p.screamQ * 10, 0.42 + p.filth * 0.3, 1.15);
        formant.filter.frequency.exponentialRampToValueAtTime(280, now + tailSec * 0.85);
        addOsc('sawtooth', baseFreq * 1.03, 0.28, 34);
        break;
      }
      case 'vhs-scratch': {
        const tear = addNoise('bandpass', 2400 + p.tapeTear * 3600, 2 + p.screamQ * 8, 0.65, 0.45 + p.baudCrush * 2.2);
        const lfo = ctx.createOscillator();
        const lfoG = ctx.createGain();
        lfo.frequency.value = 14 + p.flutter * 46;
        lfoG.gain.value = 1200 + p.tapeTear * 2800;
        lfo.connect(lfoG);
        lfoG.connect(tear.filter.frequency);
        lfo.start(now);
        stoppable.push(lfo);

        const wow = addOsc('triangle', baseFreq * 1.5, 0.3);
        const wowLfo = ctx.createOscillator();
        const wowG = ctx.createGain();
        wowLfo.type = 'sawtooth';
        wowLfo.frequency.value = 5.5 + p.flutter * 19;
        wowG.gain.value = baseFreq * (0.25 + p.flutter * 0.7);
        wowLfo.connect(wowG);
        wowG.connect(wow.osc.frequency);
        wowLfo.start(now);
        stoppable.push(wowLfo);
        break;
      }
      case 'industrial-phone': {
        // Dissonant DTMF + ring harmonics
        addOsc('sine', 697 * (baseFreq / 261.6), 0.34);
        addOsc('sine', 1336 * (baseFreq / 261.6), 0.3);
        const ring = addFM('sine', 440 * (baseFreq / 261.6), 'sine', 20 + p.misfire * 32, 180 + p.clang * 380, 0.38);
        ring.carrier.frequency.setValueAtTime(480 * (baseFreq / 261.6), now + 0.08);
        addNoise('bandpass', 1800, 5.5, 0.25 + p.baudCrush * 0.35, 0.65);
        break;
      }
      case 'megawatt-arc': {
        addFM('square', 60 * (baseFreq / 130.8), 'sawtooth', 120 + p.clang * 420, 680 + p.filth * 1200, 0.52);
        const plasma = addNoise('highpass', 1400, 3.2, 0.58, 0.35 + p.tapeTear * 2.5);
        const arcLfo = ctx.createOscillator();
        const arcG = ctx.createGain();
        arcLfo.type = 'square';
        arcLfo.frequency.value = 28 + p.misfire * 65;
        arcG.gain.value = 0.45;
        arcLfo.connect(arcG);
        arcG.connect(plasma.g.gain);
        arcLfo.start(now);
        stoppable.push(arcLfo);
        break;
      }
      case 'v24-tractor': {
        // Asymmetric diesel piston chug scaled by pitch
        const chugRate = Math.max(4, Math.min(34, (baseFreq / 18) * (0.7 + p.misfire * 0.9)));
        const piston = addOsc('sawtooth', Math.max(36, baseFreq * 0.48), 0.62);
        const knock = addNoise('lowpass', 380 + p.reso * 820, 2.5, 0.72, 0.6);

        const chugLfo = ctx.createOscillator();
        const chugG = ctx.createGain();
        chugLfo.type = 'sawtooth';
        chugLfo.frequency.setValueAtTime(chugRate, now);
        chugG.gain.value = 0.55;
        chugLfo.connect(chugG);
        chugG.connect(piston.g.gain);
        chugG.connect(knock.g.gain);
        chugLfo.start(now);
        stoppable.push(chugLfo);

        // Stuttered combustion misfire jitter
        const misfireCount = Math.floor(3 + p.misfire * 7);
        for (let i = 1; i <= misfireCount; i += 1) {
          const t = now + (i * tailSec) / (misfireCount + 1) * (0.7 + Math.random() * 0.6);
          if (t < now + tailSec) {
            piston.osc.frequency.setValueAtTime(Math.max(32, baseFreq * (0.35 + Math.random() * 0.45)), t);
          }
        }
        break;
      }
      case 'mitsubishi-steel': {
        // Metallic inharmonic bell clangor + hydraulic steam hiss
        const ratios = [1, 1.414, 2.756, 3.89, 5.12];
        ratios.forEach((ratio, idx) => {
          addFM(
            'triangle',
            baseFreq * ratio * (0.95 + p.clang * 0.14),
            'sine',
            baseFreq * ratio * (1.2 + p.clang * 2.1),
            120 + p.clang * 560,
            0.22 / (idx * 0.6 + 1)
          );
        });
        addNoise('bandpass', 950 + p.reso * 2200, 3.5, 0.35 + p.valveHiss * 0.35, 0.85);
        break;
      }
      case 'air-cooler': {
        const fan = addNoise('bandpass', 520 + p.reso * 1100, 2.8 + p.screamQ * 6, 0.58, 0.72);
        const blade = ctx.createOscillator();
        const bladeG = ctx.createGain();
        blade.type = 'triangle';
        blade.frequency.value = 6 + (baseFreq / 140) * 9 + p.misfire * 12;
        bladeG.gain.value = 0.32;
        blade.connect(bladeG);
        bladeG.connect(fan.g.gain);
        blade.start(now);
        stoppable.push(blade);
        addOsc('sine', baseFreq * 2.0, 0.16);
        break;
      }
      case 'refrigerator': {
        // Compressor shudder + refrigerant coil bubble
        addOsc('triangle', Math.max(48, baseFreq * 0.4), 0.42);
        addOsc('sine', 120 * (baseFreq / 261.6), 0.28);
        const bubble = addNoise('bandpass', 640 + p.flutter * 900, 9, 0.36, 0.32);
        const bLfo = ctx.createOscillator();
        const bG = ctx.createGain();
        bLfo.type = 'sine';
        bLfo.frequency.value = 4.2 + p.chaos * 11;
        bG.gain.value = 340 + p.flutter * 560;
        bLfo.connect(bG);
        bG.connect(bubble.filter.frequency);
        bLfo.start(now);
        stoppable.push(bLfo);
        break;
      }
      case 'arc-weld': {
        addFM('sawtooth', baseFreq * 1.3, 'square', 410 + p.clang * 1900, 1400, 0.44);
        addNoise('highpass', 2800, 2.2, 0.72, 2.2);
        break;
      }
      case 'dialup-ghost': {
        const mod = addFM('sine', baseFreq * 3.1, 'square', baseFreq * 0.85, 650, 0.42);
        const hops = 8;
        for (let i = 1; i <= hops; i += 1) {
          const hopFreq = baseFreq * (1.2 + Math.random() * 4.5);
          mod.carrier.frequency.setValueAtTime(hopFreq, now + (i * tailSec) / (hops + 1));
        }
        addNoise('bandpass', 2200, 6, 0.34, 1.4);
        break;
      }
      case 'hydraulic-press': {
        const groan = addOsc('sawtooth', baseFreq * 0.9, 0.52);
        groan.osc.frequency.exponentialRampToValueAtTime(32, now + tailSec * 0.8);
        addFM('square', baseFreq * 0.5, 'sawtooth', 38, 220, 0.34);
        addNoise('bandpass', 720, 1.8, 0.48, 0.55);
        break;
      }
      case 'elevator-cable': {
        const wire = addFM('sawtooth', baseFreq * 1.8, 'sine', baseFreq * 2.41, 480 + p.clang * 620, 0.38);
        wire.carrier.frequency.exponentialRampToValueAtTime(baseFreq * (0.45 + p.flutter * 0.8), now + tailSec * 0.75);
        addOsc('triangle', baseFreq * 3.01, 0.18, -18);
        break;
      }
      case 'fax-scream': {
        const fsk = addOsc('square', baseFreq * 3.2, 0.35);
        const stepLfo = ctx.createOscillator();
        const stepG = ctx.createGain();
        stepLfo.type = 'square';
        stepLfo.frequency.value = 18 + p.misfire * 40;
        stepG.gain.value = baseFreq * 1.9;
        stepLfo.connect(stepG);
        stepG.connect(fsk.osc.frequency);
        stepLfo.start(now);
        stoppable.push(stepLfo);
        addNoise('bandpass', 3100, 5, 0.25, 1.2);
        break;
      }
      case 'turbine-stall': {
        const jet = addOsc('sawtooth', baseFreq * 2.5, 0.34);
        jet.osc.frequency.exponentialRampToValueAtTime(Math.max(60, baseFreq * 0.3), now + tailSec);
        const air = addNoise('bandpass', 1500, 3.2, 0.55, 1.2);
        air.filter.frequency.exponentialRampToValueAtTime(220, now + tailSec);
        break;
      }
      case 'broken-siren':
      default: {
        const horn = addOsc('sawtooth', baseFreq * 1.6, 0.46);
        const wob = ctx.createOscillator();
        const wobG = ctx.createGain();
        wob.frequency.value = 1.8 + p.flutter * 9;
        wobG.gain.value = baseFreq * 0.85;
        wob.connect(wobG);
        wobG.connect(horn.osc.frequency);
        wob.start(now);
        stoppable.push(wob);
        addOsc('square', baseFreq * 0.8, 0.22, 24);
        break;
      }
    }

    }

    // Smooth stutter modulated via modBus so release envelopes stay 100% click-free
    if (!pure && p.misfire > 0.72 && profileId !== 'v24-tractor' && profileId !== 'megawatt-arc') {
      const stutter = ctx.createOscillator();
      const sGain = ctx.createGain();
      stutter.type = 'triangle';
      stutter.frequency.value = 5 + p.misfire * 10;
      sGain.gain.value = 0.22;
      stutter.connect(sGain);
      sGain.connect(modBus.gain);
      stutter.start(now);
      stoppable.push(stutter);
      nodes.push(stutter, sGain);
    }

    let released = false;
    let oneShotTimerId: number | null = null;
    let cleanupTimerId: number | null = null;

    const stop = (immediate = false) => {
      if (released) return;
      released = true;
      if (oneShotTimerId !== null) {
        window.clearTimeout(oneShotTimerId);
        oneShotTimerId = null;
      }
      const t = ctx.currentTime;
      const releaseTime = immediate ? 0.045 : Math.max(0.09, p.decay * 0.55);
      try {
        if (typeof vGain.gain.cancelAndHoldAtTime === 'function') {
          vGain.gain.cancelAndHoldAtTime(t);
        } else {
          vGain.gain.cancelScheduledValues(t);
          vGain.gain.setValueAtTime(Math.max(0.0001, vGain.gain.value), t);
        }
        vGain.gain.setTargetAtTime(0.0001, t, releaseTime / 4.2);
      } catch {
        // safe fallback for closed contexts
      }
      if (cleanupTimerId !== null) {
        window.clearTimeout(cleanupTimerId);
      }
      cleanupTimerId = window.setTimeout(() => {
        cleanupTimerId = null;
        for (const s of stoppable) {
          try {
            s.stop();
          } catch {
            // already stopped
          }
        }
        for (const n of nodes) {
          try {
            n.disconnect();
          } catch {
            // ignore
          }
        }
      }, (releaseTime + 0.05) * 1000);
    };

    this.activeVoices.set(voiceKey, {
      stop,
      midiNote,
      profileId,
      startedAt: Date.now(),
    });

    if (oneShot) {
      vGain.gain.exponentialRampToValueAtTime(0.0001, now + tailSec);
      oneShotTimerId = window.setTimeout(() => {
        oneShotTimerId = null;
        if (this.activeVoices.has(voiceKey)) {
          stop(true);
          this.activeVoices.delete(voiceKey);
        }
      }, (tailSec + 0.08) * 1000);
    }
  }

  private buildNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * durationSec);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    buffer.getChannelData(0).set(generateSmoothNoise(length));
    return buffer;
  }

  /**
   * Compact warm low-pass smoothed, RMS-normalized stereo hall impulse shared
   * across both industrial and pure voices.
   */
  private buildUnifiedImpulse(ctx: AudioContext, durationSec: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * durationSec);
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch += 1) {
      buffer.getChannelData(ch).set(generateNormalizedImpulseChannel(length));
    }
    return buffer;
  }

  private getCachedWavefoldCurve(amountRaw: number): Float32Array<ArrayBuffer> {
    const bucket = Math.round(clamp01(amountRaw) * 20);
    const cached = this.wavefoldCache.get(bucket);
    if (cached) return cached;

    const curve = buildSaturationCurve(bucket / 20, 512);
    this.wavefoldCache.set(bucket, curve);
    return curve;
  }
}

export const synthEngine = new FerrolineSynthEngine();
