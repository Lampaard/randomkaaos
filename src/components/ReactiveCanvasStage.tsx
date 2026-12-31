import { useEffect, useRef, useState } from 'react';
import { Maximize2, Minimize2, Eye, EyeOff, Cpu } from 'lucide-react';
import { synthEngine } from '../audio/synthEngine';
import {
  type SoundProfile,
  type SynthParams,
  type VisualMode,
  VISUAL_MODES,
  computeChaosAccentHex,
  getEmotionState,
  midiToNoteName,
} from '../audio/soundProfiles';
import {
  type AnyPureProfile,
  type ChakraProfile,
  type SacredProfile,
  type TuningReference,
  CHAKRA_HZ_PROFILES,
  findNearestChakraByHz,
  isPureHarmonicProfileId,
  midiToFreqWithTuning,
  noteToStageX,
} from '../audio/chakraBank';
import { getSpriteAtlas } from '../visuals/spriteAtlas';
import {
  createStarPool,
  fillPolygonVertices,
  getHarmonicDiamondRadii,
  getHexagramTriangles,
  midiToCircleAngle,
} from '../visuals/sacredGeometry';
import {
  QUALITY_BUDGETS,
  QUALITY_ORDER,
  type QualityTier,
  type RenderQuality,
  createBoltPool,
  createParticlePool,
  detectLowEndHardware,
  fillLightningBolt,
  formatQualityLabel,
  getThermalMix,
  selectAdaptiveBudget,
  spawnParticle,
  stepParticlePool,
} from '../visuals/stageEngine';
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
} from '../visuals/physicsEngines';
import { ThreeStageCanvas } from './ThreeStageCanvas';

export interface VisualPulseEvent {
  id: number;
  strength: number;
  noteRatio: number; // 0.06..0.94 exact stage X mapped from played note
  accentHex: string;
  midiNote?: number;
  freqHz?: number;
}

interface ReactiveCanvasStageProps {
  visualMode: VisualMode;
  realm?: 'industrial' | 'sacred';
  params: SynthParams;
  valence: number;
  activeProfile: SoundProfile | ChakraProfile | SacredProfile;
  activeNotes?: number[];
  lastNote?: number;
  octave?: number;
  tuning?: TuningReference;
  joyX: number;
  joyY: number;
  pulseEvent: VisualPulseEvent | null;
  audioEnabled: boolean;
  compact?: boolean;
  fullscreen?: boolean;
  hudHidden?: boolean;
  quality?: RenderQuality;
  onToggleFullscreen?: () => void;
  onToggleHud?: () => void;
  onCycleQuality?: () => void;
  onSelectQuality?: (q: RenderQuality) => void;
  onSelectVisualMode?: (mode: VisualMode) => void;
  onTriggerChaos?: () => void;
  onShiftCalm?: () => void;
}

interface RingParticle {
  x: number;
  y: number;
  radius: number;
  alpha: number;
  color: string;
  speed: number;
}

/**
 * Helper to parse "#RRGGBB" into RGB tuple without per-frame regex churn.
 */
function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [229, 37, 33];
  const n = parseInt(clean, 16);
  if (!Number.isFinite(n)) return [229, 37, 33];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/**
 * High-impact, ultra-low-CPU audio-reactive stage renderer featuring:
 * - Note-locked lightning bolts that strike exact played keys & bridge chords
 * - Mandala Sacred Geometry (Universe starfield, perfect Diamonds, Hexagrams, 7 Chakra Hz rings)
 * - Pre-baked additive glow sprites, zero-GC Float32Array pools, adaptive throttling
 */
export function ReactiveCanvasStage({
  visualMode,
  realm = 'industrial',
  params,
  valence,
  activeProfile,
  activeNotes = [],
  lastNote = 48,
  octave = 3,
  tuning = 432,
  joyX,
  joyY,
  pulseEvent,
  audioEnabled,
  compact = false,
  fullscreen = false,
  hudHidden = false,
  quality = 'auto',
  onToggleFullscreen,
  onToggleHud,
  onCycleQuality,
  onSelectQuality,
  onSelectVisualMode,
  onTriggerChaos,
  onShiftCalm,
}: ReactiveCanvasStageProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [controlsIdle, setControlsIdle] = useState(false);
  const idleTimerRef = useRef<number | null>(null);
  const isThreeMode = visualMode.startsWith('three-');

  const stateRef = useRef({
    visualMode,
    realm,
    params,
    valence,
    activeProfile,
    activeNotes,
    lastNote,
    octave,
    tuning,
    joyX,
    joyY,
    audioEnabled,
    quality,
    fullscreen,
  });

  const ringsRef = useRef<RingParticle[]>([]);
  const poolRef = useRef(createParticlePool(260));
  const boltsRef = useRef(createBoltPool(8, 5));
  const starPoolRef = useRef(createStarPool(112, 432));
  const galaxyRef = useRef(createGalaxySimulation(2400));
  const voronoiRef = useRef(createVoronoiSimulation(90));
  const rigidRef = useRef(createRigidBodySimulation(64));
  const chaosSpringRef = useRef(createChaosSpringSimulation(24, 7));
  const polyXRef = useRef(new Float32Array(24));
  const polyYRef = useRef(new Float32Array(24));
  const lastPulseIdRef = useRef(0);
  const smoothChaosRef = useRef(params.chaos);
  const smoothEnergyRef = useRef(0);
  const energyBoostRef = useRef(0);
  const phaseRef = useRef(0);
  const spawnAccumRef = useRef(0);
  const sizeRef = useRef({ width: 960, height: 220 });

  stateRef.current = {
    visualMode,
    realm,
    params,
    valence,
    activeProfile,
    activeNotes,
    lastNote,
    octave,
    tuning,
    joyX,
    joyY,
    audioEnabled,
    quality,
    fullscreen,
  };

  // Auto-fade fullscreen chrome after 3s of mouse inactivity for pure stage projection
  useEffect(() => {
    if (!fullscreen) {
      setControlsIdle(false);
      if (idleTimerRef.current) window.clearTimeout(idleTimerRef.current);
      return;
    }
    const bump = () => {
      setControlsIdle(false);
      if (idleTimerRef.current) window.clearTimeout(idleTimerRef.current);
      idleTimerRef.current = window.setTimeout(() => setControlsIdle(true), 3000);
    };
    bump();
    window.addEventListener('pointermove', bump);
    return () => {
      window.removeEventListener('pointermove', bump);
      if (idleTimerRef.current) window.clearTimeout(idleTimerRef.current);
    };
  }, [fullscreen]);

  // Spawn strictly note-locked lightning bolt + thermal burst on every pad/key/MIDI hit
  useEffect(() => {
    if (isThreeMode) return;
    if (!pulseEvent || pulseEvent.id === lastPulseIdRef.current) return;
    lastPulseIdRef.current = pulseEvent.id;
    const strength = Math.max(0.4, Math.min(1.6, pulseEvent.strength));
    energyBoostRef.current = Math.min(1.6, energyBoostRef.current + 0.65 * strength);

    const { width, height } = sizeRef.current;
    const noteXNorm = Math.max(0.06, Math.min(0.94, pulseEvent.noteRatio));
    const cx = width * noteXNorm;
    const targetHz =
      pulseEvent.freqHz ??
      (pulseEvent.midiNote !== undefined
        ? midiToFreqWithTuning(pulseEvent.midiNote, stateRef.current.tuning)
        : 432);
    const nearestChakra = findNearestChakraByHz(targetHz);
    const strikeColor =
      isPureHarmonicProfileId(stateRef.current.activeProfile.id) ||
      stateRef.current.visualMode === 'mandala' ||
      stateRef.current.realm === 'sacred'
        ? stateRef.current.realm === 'sacred'
          ? '#F3D27A'
          : nearestChakra.accentHex
        : pulseEvent.accentHex;

    ringsRef.current.push({
      x: noteXNorm,
      y: stateRef.current.visualMode === 'mandala' ? 0.5 : 0.52,
      radius: 10,
      alpha: 0.92,
      color: strikeColor,
      speed: 2.6 + stateRef.current.params.chaos * 4.4,
    });
    if (ringsRef.current.length > 14) ringsRef.current.shift();

    // Burst thermal flames & bright embers directly from exact played note X position
    const pool = poolRef.current;
    const count = Math.round(9 * strength);
    for (let i = 0; i < count; i += 1) {
      const isSpark = i % 2 === 0;
      spawnParticle(
        pool,
        cx + (Math.random() - 0.5) * 14,
        height * 0.92,
        (Math.random() - 0.5) * (isSpark ? 180 : 60),
        -(isSpark ? 190 + Math.random() * 210 : 120 + Math.random() * 130) * strength,
        isSpark ? 0.5 + Math.random() * 0.6 : 0.6 + Math.random() * 0.55,
        isSpark ? 11 + Math.random() * 14 : 40 + Math.random() * 50,
        1.0,
        isSpark ? 1 : 0
      );
    }

    // Strike a crisp lightning bolt STRICTLY anchored at the played note X position
    const bolts = boltsRef.current;
    const slot = bolts.find((b) => b.life <= 0) ?? bolts[0];
    const isHot = stateRef.current.params.chaos >= 0.36 ? 1 : 0;
    const modeNow = stateRef.current.visualMode;

    // Trigger note-locked physical impulses inside the active simulation engine
    if (modeNow === 'galaxy-nbody') {
      spawnGalaxyWell(galaxyRef.current, (noteXNorm - 0.5) * 1.65, (Math.random() - 0.5) * 0.45, strength);
    } else if (modeNow === 'rigid-body') {
      applyRigidBlast(rigidRef.current, noteXNorm, 0.84, strength * 1.15);
    } else if (modeNow === 'chaos-spring') {
      pluckChaosSpring(chaosSpringRef.current, noteXNorm, 0.46, strength);
    }

    if (modeNow === 'mandala' && pulseEvent.midiNote !== undefined) {
      // Connect cosmic center directly to the exact pitch-class mandala vertex!
      const angle = midiToCircleAngle(pulseEvent.midiNote);
      const outerR = Math.min(width, height) * 0.41;
      fillLightningBolt(
        slot,
        width * 0.5,
        height * 0.5,
        width * 0.5 + Math.cos(angle) * outerR,
        height * 0.5 + Math.sin(angle) * outerR,
        stateRef.current.quality === 'low' ? 3 : 4,
        12 + stateRef.current.params.chaos * 22,
        0.34 + strength * 0.16,
        1.9 + strength * 0.9,
        isHot,
        Math.random,
        strikeColor
      );
    } else {
      // Vertical discharge locked directly to the played key X coordinate
      const noteHeightFactor = 0.25 + (1 - noteXNorm) * 0.18;
      fillLightningBolt(
        slot,
        cx,
        0,
        cx,
        height * (1 - noteHeightFactor * 0.35),
        stateRef.current.quality === 'low' ? 3 : stateRef.current.quality === 'medium' ? 4 : 5,
        22 + stateRef.current.params.chaos * 44,
        0.28 + strength * 0.16,
        2.3 + strength * 1.1,
        isHot,
        Math.random,
        strikeColor
      );
    }
  }, [pulseEvent, isThreeMode]);

  useEffect(() => {
    if (isThreeMode) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    // Opaque context disables alpha compositing overhead on GPU
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    const atlas = getSpriteAtlas();
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const isLowEnd = detectLowEndHardware();

    let width = 960;
    let height = compact ? 180 : 212;
    let avgFrameMs = isLowEnd ? 32 : 16;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      width = rect.width;
      height = rect.height;
      sizeRef.current = { width, height };

      const tier = selectAdaptiveBudget(stateRef.current.quality, avgFrameMs, isLowEnd);
      const budget = QUALITY_BUDGETS[tier];
      const baseDpr = Math.min(budget.dprCap, window.devicePixelRatio || 1);
      const scaleW = Math.min(1, budget.maxWidth / Math.max(1, width * baseDpr));
      const finalDpr = Math.max(0.75, baseDpr * scaleW);

      canvas.width = Math.round(width * finalDpr);
      canvas.height = Math.round(height * finalDpr);
      ctx.setTransform(finalDpr, 0, 0, finalDpr, 0, 0);
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    let rafId = 0;
    let lastDrawTime = 0;
    let isPaused = document.hidden;

    const drawGrid = (chaos: number) => {
      ctx.strokeStyle =
        chaos > 0.5 ? 'rgba(255, 190, 165, 0.045)' : 'rgba(147, 197, 253, 0.05)';
      ctx.lineWidth = 1;
      const stepX = fullscreen ? 96 : 68;
      const stepY = fullscreen ? 72 : 52;
      ctx.beginPath();
      for (let x = stepX; x < width; x += stepX) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
      }
      for (let y = stepY; y < height; y += stepY) {
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
      }
      ctx.stroke();
    };

    const drawBolts = (dt: number, glowScale: number) => {
      const bolts = boltsRef.current;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < bolts.length; i += 1) {
        const b = bolts[i];
        if (b.life <= 0 || b.count < 2) continue;
        b.life -= dt;
        const alpha = Math.max(0, Math.min(1, b.life / b.maxLife));

        const [cr, cg, cb] = b.colorHex
          ? hexToRgb(b.colorHex)
          : b.isHot
          ? [229, 55, 33]
          : [56, 189, 248];

        ctx.beginPath();
        ctx.moveTo(b.pointsX[0], b.pointsY[0]);
        for (let p = 1; p < b.count; p += 1) {
          ctx.lineTo(b.pointsX[p], b.pointsY[p]);
        }

        // Outer electric corona colored by the exact note/chakra
        ctx.lineWidth = b.thickness * (3.2 * glowScale);
        ctx.strokeStyle = `rgba(${cr}, ${cg}, ${cb}, ${alpha * 0.45})`;
        ctx.stroke();

        // Mid plasma envelope
        ctx.lineWidth = b.thickness * 1.45;
        ctx.strokeStyle = `rgba(${Math.min(255, cr + 75)}, ${Math.min(255, cg + 75)}, ${Math.min(255, cb + 75)}, ${alpha * 0.82})`;
        ctx.stroke();

        // Crisp blinding white core
        ctx.lineWidth = Math.max(1, b.thickness * 0.55);
        ctx.strokeStyle = `rgba(255, 255, 255, ${alpha * 0.96})`;
        ctx.stroke();
      }
      ctx.restore();
    };

    const drawParticles = (
      dt: number,
      chaos: number,
      energy: number,
      phase: number,
      thermalMode: 'calm' | 'amber' | 'inferno'
    ) => {
      const pool = poolRef.current;
      stepParticlePool(pool, dt, width, chaos, energy, phase);

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < pool.capacity; i += 1) {
        if (pool.alive[i] === 0) continue;
        const ratio = Math.max(0, Math.min(1, pool.life[i] / pool.maxLife[i]));
        const kind = pool.kind[i];
        const sz =
          pool.size[i] *
          (kind === 0 ? 0.65 + (1 - ratio) * 0.85 : 0.45 + ratio * 0.75);
        const half = sz * 0.5;

        let sprite = atlas.flameHot;
        if (kind === 1) {
          sprite = thermalMode === 'calm' ? atlas.sparkCyan : atlas.sparkWhite;
        } else if (thermalMode === 'calm' || kind === 2) {
          sprite = atlas.flameCalm;
        } else if (thermalMode === 'amber' || ratio < 0.45) {
          sprite = atlas.flameAmber;
        }

        ctx.globalAlpha = ratio * (kind === 0 ? 0.72 : 0.92);
        ctx.drawImage(sprite, pool.x[i] - half, pool.y[i] - half, sz, sz);
      }
      ctx.restore();
      ctx.globalAlpha = 1;
    };

    /**
     * Renders live note-locked arc anchors along the X axis and bridges
     * held polyphonic chords directly from key-to-key.
     */
    const drawHeldNoteArcs = (
      held: number[],
      baseOct: number,
      tuningRef: TuningReference,
      budgetDepth: number,
      chaos: number,
      energy: number,
      topY: number,
      botY: number
    ) => {
      if (held.length === 0) return;
      const sorted = [...held].sort((a, b) => a - b);

      // Draw exact vertical resonance beam + glowing node at every held key
      for (let i = 0; i < sorted.length; i += 1) {
        const midi = sorted[i];
        const x = width * noteToStageX(midi, baseOct);
        const hz = midiToFreqWithTuning(midi, tuningRef);
        const chakra = findNearestChakraByHz(hz);
        const [r, g, b] = hexToRgb(chakra.accentHex);

        // Subtle laser guide aligned exactly under the note strike
        ctx.fillStyle = `rgba(${r}, ${g}, ${b}, 0.22)`;
        ctx.fillRect(x - 1, topY, 2, botY - topY);

        // Maintain sustained lightning bolt on held keys
        if (!prefersReduced && Math.random() < 0.42 + energy * 0.3) {
          const slot = boltsRef.current.find((bt) => bt.life <= 0);
          if (slot) {
            fillLightningBolt(
              slot,
              x,
              topY,
              x,
              botY,
              Math.min(4, budgetDepth),
              14 + chaos * 30,
              0.14 + Math.random() * 0.08,
              2.0 + energy * 0.8,
              chaos >= 0.36 ? 1 : 0,
              Math.random,
              chakra.accentHex
            );
          }
        }
      }

      // Bridge chords directly between adjacent held note positions!
      if (sorted.length >= 2 && !prefersReduced && Math.random() < 0.55) {
        const idx = Math.floor(Math.random() * (sorted.length - 1));
        const xA = width * noteToStageX(sorted[idx], baseOct);
        const xB = width * noteToStageX(sorted[idx + 1], baseOct);
        const midY = (topY + botY) * 0.5 + (Math.random() - 0.5) * 28;
        const chakra = findNearestChakraByHz(
          midiToFreqWithTuning(sorted[idx], tuningRef)
        );
        const slot = boltsRef.current.find((bt) => bt.life <= 0);
        if (slot) {
          fillLightningBolt(
            slot,
            xA,
            midY,
            xB,
            midY,
            Math.min(4, budgetDepth),
            20 + chaos * 38,
            0.16,
            2.2,
            1,
            Math.random,
            chakra.accentHex
          );
        }
      }
    };

    const renderFrame = (now = 0) => {
      if (isPaused) {
        rafId = 0;
        return;
      }
      const rawDt = lastDrawTime === 0 ? 16 : now - lastDrawTime;
      const tier = selectAdaptiveBudget(stateRef.current.quality, avgFrameMs, isLowEnd);
      const budget = QUALITY_BUDGETS[tier];

      if (lastDrawTime !== 0 && rawDt < budget.targetFrameMs) {
        rafId = window.requestAnimationFrame(renderFrame);
        return;
      }

      const dt = Math.max(0.008, Math.min(0.05, rawDt / 1000));
      avgFrameMs = avgFrameMs * 0.88 + rawDt * 0.12;
      lastDrawTime = now;

      const {
        visualMode: mode,
        realm: activeRealm,
        params: p,
        activeNotes: heldNotes,
        lastNote: currentNote,
        octave: baseOct,
        tuning: tuningRef,
        activeProfile: prof,
        joyX: jx,
        joyY: jy,
      } = stateRef.current;
      const isSacredRealm = activeRealm === 'sacred';

      const metrics = synthEngine.getMetrics();
      energyBoostRef.current *= 0.93;
      const liveEnergy = Math.min(1.6, metrics.rms * 2.1 + energyBoostRef.current);
      smoothEnergyRef.current += (liveEnergy - smoothEnergyRef.current) * 0.24;
      const energy = smoothEnergyRef.current;

      const targetChaos = isSacredRealm
        ? Math.min(0.18, p.chaos * 0.35)
        : Math.max(
            0,
            Math.min(1, p.chaos + Math.max(0, jy) * 0.28 - Math.max(0, -jy) * 0.28)
          );
      smoothChaosRef.current += (targetChaos - smoothChaosRef.current) * 0.08;
      const chaos = smoothChaosRef.current;
      const accent = isSacredRealm ? '#F3D27A' : computeChaosAccentHex(chaos);
      const thermal = getThermalMix(chaos);

      phaseRef.current += prefersReduced ? 0.006 : 0.014 + chaos * 0.044 + energy * 0.036;
      const t = phaseRef.current;

      const activeHz = isPureHarmonicProfileId(prof.id)
        ? (prof as AnyPureProfile).frequencyHz
        : midiToFreqWithTuning(currentNote, tuningRef);
      const activeChakra = findNearestChakraByHz(activeHz);

      // Motion-blur trail clear on opaque surface
      const trailAlpha =
        mode === 'mandala'
          ? 0.22
          : mode === 'inferno' || mode === 'plasma-storm'
          ? 0.28 - chaos * 0.08
          : mode === 'lissajous'
          ? 0.18
          : 0.34 - chaos * 0.12;
      ctx.fillStyle =
        mode === 'mandala'
          ? `rgba(6, 7, 14, ${trailAlpha})`
          : `rgba(7, 9, 13, ${Math.max(0.14, Math.min(0.45, trailAlpha))})`;
      ctx.fillRect(0, 0, width, height);

      if (mode !== 'inferno' && mode !== 'mandala') {
        drawGrid(chaos);
      }

      const samples = metrics.timeData;
      const freq = metrics.freqData;
      const hasLiveAudio = metrics.rms > 0.008;

      const sampleAt = (i: number, total: number) => {
        const u = i / Math.max(1, total - 1);
        const liveIdx = Math.floor(u * (samples.length - 1));
        const audioSample = hasLiveAudio ? (samples[liveIdx] - 128) / 128 : 0;
        const synthWave =
          Math.sin(u * (8 + chaos * 24) + t * (1.8 + chaos * 2.6)) * (0.14 + chaos * 0.24) +
          Math.sin(u * (23 + p.clang * 38) - t * 3.1) * (chaos * 0.15 + energy * 0.22) +
          (Math.random() - 0.5) * (chaos * p.tapeTear * 0.14 * (prefersReduced ? 0.1 : 1));
        const env = Math.sin(u * Math.PI);
        return (audioSample * 1.45 + synthWave * (hasLiveAudio ? 0.45 : 0.85)) * (0.35 + env * 0.65);
      };

      // --- SIMULATION ENGINE 1: GALAXY N-BODY (Barnes-Hut Quadtree Gravity) ---
      if (mode === 'galaxy-nbody') {
        const gSim = galaxyRef.current;
        stepGalaxySimulation(gSim, dt, budget.galaxyCount, budget.galaxyTheta, chaos, energy);
        const cx = width * 0.5 + jx * width * 0.08;
        const cy = height * 0.5 + jy * height * 0.07;
        const scaleX = width * 0.49;
        const scaleY = height * 0.48;

        if (budget.glowEnabled) {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          const coreHalo = thermal.mode === 'calm' ? atlas.coreHaloBlue : atlas.coreHaloRed;
          ctx.globalAlpha = 0.38 + energy * 0.28;
          ctx.drawImage(coreHalo, cx - scaleX * 0.52, cy - scaleY * 0.65, scaleX * 1.04, scaleY * 1.3);
        }

        const starSizeBase = tier === 'ultra' ? 2.4 : tier === 'high' ? 2.2 : 1.9;
        for (let i = 1; i < gSim.count; i += 1) {
          const sx = cx + gSim.x[i] * scaleX;
          const sy = cy + gSim.y[i] * scaleY;
          if (sx < -4 || sx > width + 4 || sy < -4 || sy > height + 4) continue;
          const temp = gSim.temp[i];
          const sz = starSizeBase + temp * 2.1;
          if (temp > 0.72) {
            ctx.fillStyle = `rgba(255, 248, 224, ${0.72 + energy * 0.24})`;
          } else if (temp > 0.44) {
            ctx.fillStyle =
              thermal.mode === 'calm'
                ? `rgba(125, 211, 252, ${0.65 + temp * 0.3})`
                : `rgba(251, 191, 36, ${0.62 + temp * 0.3})`;
          } else {
            ctx.fillStyle =
              chaos > 0.62
                ? `rgba(239, 68, 68, ${0.42 + temp * 0.4})`
                : `rgba(99, 102, 241, ${0.45 + temp * 0.4})`;
          }
          ctx.fillRect(sx - sz * 0.5, sy - sz * 0.5, sz, sz);
        }

        // Draw luminous gravity wells locked to played notes
        for (let w = 0; w < gSim.wellLife.length; w += 1) {
          const wl = gSim.wellLife[w];
          if (wl <= 0.02) continue;
          const wx = cx + gSim.wellX[w] * scaleX;
          const wy = cy + gSim.wellY[w] * scaleY;
          const wr = (18 + energy * 24) * wl;
          if (budget.glowEnabled) {
            ctx.globalAlpha = wl * 0.85;
            ctx.drawImage(atlas.sparkCyan, wx - wr, wy - wr, wr * 2, wr * 2);
            ctx.globalAlpha = 1;
          }
          ctx.beginPath();
          ctx.arc(wx, wy, 5 + (1 - wl) * 28, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(255, 255, 255, ${wl * 0.7})`;
          ctx.lineWidth = 1.4;
          ctx.stroke();
        }

        // Supermassive central accretion core
        const coreR = (fullscreen ? 46 : 30) * (1 + energy * 0.25);
        if (budget.glowEnabled) {
          ctx.globalAlpha = 0.92;
          ctx.drawImage(atlas.sparkWhite, cx - coreR, cy - coreR, coreR * 2, coreR * 2);
          ctx.restore();
          ctx.globalAlpha = 1;
        } else {
          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath();
          ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      // --- SIMULATION ENGINE 2: VORONOI & DELAUNAY CRYSTAL MESH (CGAL-inspired) ---
      else if (mode === 'voronoi-mesh') {
        const vSim = voronoiRef.current;
        const anchorX = noteToStageX(currentNote, baseOct);
        stepVoronoiSimulation(vSim, dt, budget.voronoiSites, chaos, energy, anchorX, t);
        const [ar, ag, ab] = hexToRgb(activeChakra.accentHex);

        // Filled Delaunay facets tinted by centroid distance from note anchor
        for (let i = 0; i < vSim.triangles.length; i += 1) {
          const tri = vSim.triangles[i];
          const ax = vSim.x[tri.a] * width, ay = vSim.y[tri.a] * height;
          const bx = vSim.x[tri.b] * width, by = vSim.y[tri.b] * height;
          const cx = vSim.x[tri.c] * width, cy = vSim.y[tri.c] * height;
          const midX = (ax + bx + cx) / 3;
          const distN = Math.min(1, Math.abs(midX / width - anchorX) * 2.2);
          const lit = (1 - distN) * (0.28 + energy * 0.34);

          ctx.beginPath();
          ctx.moveTo(ax, ay);
          ctx.lineTo(bx, by);
          ctx.lineTo(cx, cy);
          ctx.closePath();
          ctx.fillStyle = `rgba(${ar}, ${ag}, ${ab}, ${0.03 + lit})`;
          ctx.fill();
          ctx.strokeStyle = `rgba(${ar}, ${ag}, ${ab}, ${0.18 + lit * 0.85})`;
          ctx.lineWidth = tier === 'ultra' ? 1.15 : 0.9;
          ctx.stroke();
        }

        // Crisp Voronoi dual skeleton edges (white/gold crystal lattice)
        ctx.beginPath();
        for (let e = 0; e < vSim.dualEdges.length; e += 1) {
          const ed = vSim.dualEdges[e];
          if (ed.ax < -0.2 || ed.ax > 1.2 || ed.bx < -0.2 || ed.bx > 1.2) continue;
          ctx.moveTo(ed.ax * width, ed.ay * height);
          ctx.lineTo(ed.bx * width, ed.by * height);
        }
        ctx.strokeStyle =
          thermal.mode === 'calm'
            ? 'rgba(224, 242, 254, 0.72)'
            : 'rgba(255, 245, 214, 0.68)';
        ctx.lineWidth = tier === 'ultra' ? 1.6 : 1.2;
        ctx.stroke();

        // Site vertex nodes
        for (let i = 0; i < vSim.count; i += 1) {
          const sx = vSim.x[i] * width;
          const sy = vSim.y[i] * height;
          if (budget.glowEnabled && i % 2 === 0) {
            ctx.globalAlpha = 0.5 + energy * 0.3;
            ctx.drawImage(atlas.sparkCyan, sx - 9, sy - 9, 18, 18);
          }
          ctx.globalAlpha = 1;
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(sx - 1.5, sy - 1.5, 3, 3);
        }
      }
      // --- SIMULATION ENGINE 3: IMPULSE RIGID-BODY SOLVER (JoltPhysics-inspired) ---
      else if (mode === 'rigid-body') {
        const rSim = rigidRef.current;
        const aspect = width / Math.max(1, height);
        stepRigidBodySimulation(
          rSim,
          dt,
          budget.rigidBodies,
          budget.physicsSubsteps,
          aspect,
          chaos,
          energy
        );

        // Spawn fiery spark particles at real physical collision points
        for (let k = 0; k < rSim.impacts.length; k += 1) {
          const imp = rSim.impacts[k];
          spawnParticle(
            poolRef.current,
            imp.x * width,
            imp.y * height,
            (Math.random() - 0.5) * 200,
            -80 - imp.speed * 180,
            0.35 + Math.random() * 0.25,
            10 + imp.speed * 12,
            1.0,
            1
          );
        }
        drawParticles(dt, chaos, energy, t, thermal.mode);

        // Render rotating rigid polyhedra & spheres
        for (let i = 0; i < rSim.count; i += 1) {
          const px = rSim.x[i] * width;
          const py = rSim.y[i] * height;
          const pr = rSim.radius[i] * height;
          const sides = rSim.sides[i];
          const chColor = CHAKRA_HZ_PROFILES[rSim.hueSlot[i]].accentHex;
          const [br, bg, bb] = hexToRgb(chaos > 0.65 && i % 2 === 0 ? accent : chColor);

          ctx.save();
          ctx.translate(px, py);
          ctx.rotate(rSim.angle[i]);
          ctx.beginPath();
          if (sides === 0) {
            ctx.arc(0, 0, pr, 0, Math.PI * 2);
          } else {
            for (let v = 0; v < sides; v += 1) {
              const a = (v / sides) * Math.PI * 2;
              const vx = Math.cos(a) * pr;
              const vy = Math.sin(a) * pr;
              if (v === 0) ctx.moveTo(vx, vy);
              else ctx.lineTo(vx, vy);
            }
            ctx.closePath();
          }
          ctx.fillStyle = `rgba(${br}, ${bg}, ${bb}, 0.24)`;
          ctx.fill();
          ctx.strokeStyle = `rgba(${Math.min(255, br + 65)}, ${Math.min(255, bg + 65)}, ${Math.min(255, bb + 65)}, 0.9)`;
          ctx.lineWidth = tier === 'low' ? 1.4 : 2.0;
          ctx.stroke();

          // Internal spin indicator tick
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(pr * 0.72, 0);
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
          ctx.lineWidth = 1.1;
          ctx.stroke();
          ctx.restore();
        }
      }
      // --- SIMULATION ENGINE 4: VERLET SPRING LATTICE (chaos-engine inspired) ---
      else if (mode === 'chaos-spring') {
        let cSim = chaosSpringRef.current;
        if (cSim.cols !== budget.verletCols || cSim.rows !== budget.verletRows) {
          cSim = createChaosSpringSimulation(budget.verletCols, budget.verletRows);
          chaosSpringRef.current = cSim;
        }
        stepChaosSpringSimulation(cSim, dt, Math.max(2, budget.physicsSubsteps + 1), chaos, energy, t);

        // Draw elastic spring links colored by physical stretch tension
        ctx.lineWidth = tier === 'ultra' ? 1.6 : 1.2;
        for (let l = 0; l < cSim.linkCount; l += 1) {
          const a = cSim.linkA[l];
          const b = cSim.linkB[l];
          const stretch = cSim.linkStretch[l];
          ctx.beginPath();
          ctx.moveTo(cSim.x[a] * width, cSim.y[a] * height);
          ctx.lineTo(cSim.x[b] * width, cSim.y[b] * height);
          if (stretch > 0.45) {
            ctx.strokeStyle = `rgba(255, ${Math.round(240 - stretch * 180)}, ${Math.round(180 - stretch * 140)}, ${0.62 + stretch * 0.35})`;
          } else {
            ctx.strokeStyle =
              thermal.mode === 'calm'
                ? `rgba(96, 165, 250, ${0.32 + stretch * 0.5})`
                : `rgba(248, 113, 113, ${0.3 + stretch * 0.55})`;
          }
          ctx.stroke();
        }

        // Draw colliding kinetic spheres carving through the Verlet mesh
        for (let o = 0; o < cSim.orbX.length; o += 1) {
          const ox = cSim.orbX[o] * width;
          const oy = cSim.orbY[o] * height;
          const or = cSim.orbR[o] * Math.min(width, height);
          if (budget.glowEnabled) {
            ctx.save();
            ctx.globalCompositeOperation = 'lighter';
            ctx.globalAlpha = 0.72;
            ctx.drawImage(
              o === 0 ? atlas.sparkCyan : atlas.sparkWhite,
              ox - or * 1.9,
              oy - or * 1.9,
              or * 3.8,
              or * 3.8
            );
            ctx.restore();
            ctx.globalAlpha = 1;
          }
          ctx.beginPath();
          ctx.arc(ox, oy, or * 0.72, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
          ctx.lineWidth = 1.6;
          ctx.stroke();
        }
      }
      // --- FLAGSHIP SACRED MODE: MANDALA (Universe · Diamonds · Hexagrams · Chakra Hz) ---
      else if (mode === 'mandala') {
        const cx = width * 0.5 + jx * width * 0.05;
        const cy = height * 0.5 + jy * height * 0.04;
        const maxR = Math.min(width, height) * (fullscreen ? 0.44 : 0.45);
        const breath = 1 + Math.sin(t * 0.7) * 0.035 + energy * 0.11;
        const [cr, cg, cb] = hexToRgb(activeChakra.accentHex);

        // 1. Deep cosmic starfield (zero-GC Float32Array polar drift)
        const stars = starPoolRef.current;
        const starLimit = tier === 'low' ? 42 : tier === 'medium' ? 76 : stars.count;
        for (let i = 0; i < starLimit; i += 1) {
          stars.angle[i] += stars.speed[i] * dt * (0.4 + energy * 1.2);
          const sr = stars.radius[i] * Math.max(width, height) * 0.56;
          const sx = cx + Math.cos(stars.angle[i]) * sr;
          const sy = cy + Math.sin(stars.angle[i]) * sr;
          const sc = CHAKRA_HZ_PROFILES[stars.hueIndex[i]].accentHex;
          const [srC, sgC, sbC] = hexToRgb(sc);
          const twinkle = 0.25 + 0.45 * Math.abs(Math.sin(t * 1.4 + i));
          ctx.fillStyle = `rgba(${srC}, ${sgC}, ${sbC}, ${twinkle})`;
          ctx.fillRect(sx, sy, stars.size[i], stars.size[i]);
        }

        // 2. Soft cosmic chakra nebula halo behind the geometry
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const halo = activeChakra.chakraIndex >= 4 ? atlas.coreHaloBlue : atlas.coreHaloRed;
        ctx.globalAlpha = 0.34 + energy * 0.3;
        ctx.drawImage(halo, cx - maxR * 1.3, cy - maxR * 1.3, maxR * 2.6, maxR * 2.6);

        // 3. Seven concentric Chakra frequency rings (inner Crown → outer Root)
        for (let i = 0; i < 7; i += 1) {
          const ch = CHAKRA_HZ_PROFILES[6 - i];
          const ringR = maxR * (0.28 + i * 0.115) * breath;
          const isActive = ch.id === activeChakra.id;
          const [rr, rg, rb] = hexToRgb(ch.accentHex);
          ctx.beginPath();
          ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
          ctx.lineWidth = isActive ? 2.6 : 0.9;
          ctx.strokeStyle = isActive
            ? `rgba(${rr}, ${rg}, ${rb}, 0.92)`
            : `rgba(${rr}, ${rg}, ${rb}, 0.24)`;
          ctx.stroke();
        }

        // 4. Lotus Mandala harmonic petals radiating at golden intervals
        const petalCount = isPureHarmonicProfileId(prof.id)
          ? Math.max(8, (prof as AnyPureProfile).symmetry)
          : 12;
        ctx.beginPath();
        const petalR = maxR * 0.88 * breath;
        for (let i = 0; i < petalCount; i += 1) {
          const a = t * 0.14 + (i / petalCount) * Math.PI * 2;
          const halfW = (Math.PI / petalCount) * 0.85;
          const tipX = cx + Math.cos(a) * petalR;
          const tipY = cy + Math.sin(a) * petalR;
          const baseX1 = cx + Math.cos(a - halfW) * maxR * 0.22;
          const baseY1 = cy + Math.sin(a - halfW) * maxR * 0.22;
          const baseX2 = cx + Math.cos(a + halfW) * maxR * 0.22;
          const baseY2 = cy + Math.sin(a + halfW) * maxR * 0.22;
          ctx.moveTo(baseX1, baseY1);
          ctx.quadraticCurveTo(tipX, tipY, baseX2, baseY2);
        }
        ctx.strokeStyle = `rgba(${cr}, ${cg}, ${cb}, 0.36)`;
        ctx.lineWidth = 1.25;
        ctx.stroke();

        // 5. Perfect Hexagrams (counter-rotating interlocking equilateral triangles / Merkaba)
        const hex1 = getHexagramTriangles(cx, cy, maxR * 0.86 * breath, t * 0.18);
        const hex2 = getHexagramTriangles(cx, cy, maxR * 0.62 * breath, -t * 0.24 + Math.PI / 6);

        const strokeTri = (pts: Array<[number, number]>, color: string, lw: number) => {
          ctx.beginPath();
          ctx.moveTo(pts[0][0], pts[0][1]);
          ctx.lineTo(pts[1][0], pts[1][1]);
          ctx.lineTo(pts[2][0], pts[2][1]);
          ctx.closePath();
          ctx.strokeStyle = color;
          ctx.lineWidth = lw;
          ctx.stroke();
        };

        strokeTri(hex1.up, `rgba(${cr}, ${cg}, ${cb}, 0.85)`, 1.9);
        strokeTri(hex1.down, `rgba(255, 255, 255, 0.72)`, 1.6);
        strokeTri(hex2.up, `rgba(250, 204, 21, 0.52)`, 1.2);
        strokeTri(hex2.down, `rgba(56, 189, 248, 0.52)`, 1.2);

        // 6. Nested Perfect Diamonds (golden-ratio 4-fold & 8-fold facets + glowing apexes)
        const diamondRadii = getHarmonicDiamondRadii(maxR * 0.96 * breath);
        const ox = polyXRef.current;
        const oy = polyYRef.current;
        for (let d = 0; d < diamondRadii.length; d += 1) {
          const rot = (d % 2 === 0 ? 1 : -1) * t * (0.2 + d * 0.05) + (d * Math.PI) / 8;
          const n = fillPolygonVertices(ox, oy, cx, cy, diamondRadii[d], 4, rot);
          ctx.beginPath();
          ctx.moveTo(ox[0], oy[0]);
          for (let v = 1; v < n; v += 1) ctx.lineTo(ox[v], oy[v]);
          ctx.closePath();
          ctx.strokeStyle =
            d === 0
              ? 'rgba(255, 255, 255, 0.78)'
              : `rgba(${cr}, ${cg}, ${cb}, ${0.42 + d * 0.14})`;
          ctx.lineWidth = d === 0 ? 1.8 : 1.2;
          ctx.stroke();

          // Stamp crisp diamond-light sprite on outer apexes
          if (d <= 1) {
            const sp = d === 0 ? atlas.sparkWhite : atlas.sparkCyan;
            const sSize = fullscreen ? 24 : 16;
            for (let v = 0; v < n; v += 1) {
              ctx.globalAlpha = 0.85;
              ctx.drawImage(sp, ox[v] - sSize * 0.5, oy[v] - sSize * 0.5, sSize, sSize);
            }
          }
        }

        // 7. Live Pitch-Class Chord Geometry (notes form triangles, diamonds, hexagrams!)
        const notesToPlot = heldNotes.length > 0 ? heldNotes : [currentNote];
        const ringPlotR = maxR * 0.86 * breath;
        if (notesToPlot.length >= 2) {
          ctx.beginPath();
          for (let i = 0; i < notesToPlot.length; i += 1) {
            const a = midiToCircleAngle(notesToPlot[i]);
            const px = cx + Math.cos(a) * ringPlotR;
            const py = cy + Math.sin(a) * ringPlotR;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
          ctx.lineWidth = 2.0;
          ctx.stroke();
        }
        for (let i = 0; i < notesToPlot.length; i += 1) {
          const midi = notesToPlot[i];
          const a = midiToCircleAngle(midi);
          const px = cx + Math.cos(a) * ringPlotR;
          const py = cy + Math.sin(a) * ringPlotR;
          const nChakra = findNearestChakraByHz(midiToFreqWithTuning(midi, tuningRef));
          const [nr, ng, nb] = hexToRgb(nChakra.accentHex);

          // Harmonic radial ray from center directly to exact note angle
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(px, py);
          ctx.strokeStyle = `rgba(${nr}, ${ng}, ${nb}, ${heldNotes.length > 0 ? 0.65 : 0.28})`;
          ctx.lineWidth = heldNotes.length > 0 ? 1.8 : 1.0;
          ctx.stroke();

          ctx.globalAlpha = 1;
          const nodeS = heldNotes.length > 0 ? 30 : 20;
          ctx.drawImage(
            nChakra.chakraIndex >= 4 ? atlas.sparkCyan : atlas.sparkWhite,
            px - nodeS * 0.5,
            py - nodeS * 0.5,
            nodeS,
            nodeS
          );
        }

        // Luminous white bindu diamond core at center
        const coreS = (fullscreen ? 42 : 28) * breath;
        ctx.globalAlpha = 0.92;
        ctx.drawImage(atlas.sparkWhite, cx - coreS * 0.5, cy - coreS * 0.5, coreS, coreS);
        ctx.restore();
        ctx.globalAlpha = 1;

        // Draw any triggered harmonic lightning rays
        drawBolts(dt, 1.0);
      }
      // --- FLAGSHIP MODE 2: INFERNO (Flames + Embers + Note-Locked Arcs) ---
      else if (mode === 'inferno') {
        const halo = thermal.mode === 'calm' ? atlas.coreHaloBlue : atlas.coreHaloRed;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.26 + chaos * 0.25 + energy * 0.28;
        ctx.drawImage(halo, -width * 0.1, height * 0.2, width * 1.2, height * 1.25);
        ctx.restore();
        ctx.globalAlpha = 1;

        const spawnRate = (budget.maxParticles / 1.4) * (0.45 + chaos * 0.85 + energy * 0.7);
        spawnAccumRef.current += spawnRate * dt;
        const toSpawn = Math.min(8, Math.floor(spawnAccumRef.current));
        spawnAccumRef.current -= toSpawn;

        for (let s = 0; s < toSpawn; s += 1) {
          // Bias flames slightly toward active note position when playing!
          const useNoteAnchor = heldNotes.length > 0 && Math.random() < 0.6;
          const u = useNoteAnchor
            ? noteToStageX(
                heldNotes[Math.floor(Math.random() * heldNotes.length)],
                baseOct
              ) +
              (Math.random() - 0.5) * 0.08
            : Math.random();
          const x = Math.max(0, Math.min(width, u * width));
          const bin = Math.floor(Math.max(0, Math.min(1, u)) * (freq.length - 1));
          const fBoost = hasLiveAudio ? freq[bin] / 255 : Math.abs(Math.sin(u * 9 + t)) * 0.35;
          const isEmber = Math.random() > 0.72 - chaos * 0.15;
          const sizeBase = fullscreen ? 135 : 74;
          spawnParticle(
            poolRef.current,
            x,
            height + 16,
            (Math.random() - 0.5) * (isEmber ? 140 : 48) + jx * 90,
            -(75 + fBoost * 160 + thermal.flameHeightFactor * (fullscreen ? 220 : 120) + energy * 95),
            isEmber ? 0.9 + Math.random() * 0.9 : 0.65 + Math.random() * 0.55 * thermal.flameHeightFactor,
            isEmber ? (fullscreen ? 16 : 11) + Math.random() * 14 : sizeBase * (0.6 + Math.random() * 0.85),
            0.8 + fBoost * 0.2,
            isEmber ? 1 : thermal.mode === 'calm' ? 2 : 0
          );
        }

        drawParticles(dt, chaos, energy, t, thermal.mode);

        // Lock sustained lightning strictly to held notes when playing; otherwise subtle note-aware strike
        drawHeldNoteArcs(heldNotes, baseOct, tuningRef, budget.boltDepth, chaos, energy, 0, height * 0.94);

        if (heldNotes.length === 0 && !prefersReduced && Math.random() < thermal.arcChance + energy * 0.15) {
          const slot = boltsRef.current.find((b) => b.life <= 0);
          if (slot) {
            const xAnchor = width * noteToStageX(currentNote, baseOct);
            fillLightningBolt(
              slot,
              xAnchor,
              0,
              xAnchor + (Math.random() - 0.5) * 44,
              height * 0.9,
              budget.boltDepth,
              28 + chaos * 48,
              0.18 + Math.random() * 0.14,
              1.6 + energy * 1.2,
              thermal.mode === 'calm' ? 0 : 1,
              Math.random,
              thermal.mode === 'calm' ? activeChakra.accentHex : ''
            );
          }
        }
        drawBolts(dt, 1.05);

        ctx.beginPath();
        const pts = 96;
        for (let i = 0; i < pts; i += 1) {
          const x = (i / (pts - 1)) * width;
          const y = height * 0.58 + sampleAt(i, pts) * height * (0.26 + energy * 0.22);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle =
          thermal.mode === 'calm'
            ? 'rgba(224, 242, 254, 0.72)'
            : 'rgba(255, 240, 200, 0.62)';
        ctx.lineWidth = 1.8;
        ctx.stroke();
      }
      // --- FLAGSHIP MODE 3: PLASMA STORM (Note-Locked Jacob's Ladder & Chord Bridges) ---
      else if (mode === 'plasma-storm') {
        const barYTop = height * 0.14;
        const barYBot = height * 0.86;
        const railGlow =
          heldNotes.length > 0
            ? `${activeChakra.accentHex}55`
            : thermal.mode === 'calm'
            ? 'rgba(56, 189, 248, 0.35)'
            : 'rgba(255, 168, 76, 0.35)';
        ctx.fillStyle = railGlow;
        ctx.fillRect(0, barYTop - 4, width, 8);
        ctx.fillRect(0, barYBot - 4, width, 8);
        ctx.fillStyle = 'rgba(241, 245, 249, 0.7)';
        ctx.fillRect(0, barYTop - 1, width, 2);
        ctx.fillRect(0, barYBot - 1, width, 2);

        const noteAnchorX = width * noteToStageX(currentNote, baseOct);
        const halo = thermal.mode === 'calm' ? atlas.coreHaloBlue : atlas.coreHaloRed;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.3 + chaos * 0.16 + energy * 0.34;
        ctx.drawImage(halo, noteAnchorX - width * 0.3, -height * 0.08, width * 0.6, height * 1.16);
        ctx.restore();
        ctx.globalAlpha = 1;

        // Every held note spawns a locked vertical arc + chords bridge key-to-key!
        drawHeldNoteArcs(heldNotes, baseOct, tuningRef, budget.boltDepth, chaos, energy, barYTop, barYBot);

        // Keep at least 2 crackling Tesla arcs anchored around last played note when idle
        const minBolts = Math.min(budget.maxBolts, prefersReduced ? 1 : 2);
        const activeCount = boltsRef.current.filter((b) => b.life > 0).length;
        if (
          activeCount < minBolts ||
          (!prefersReduced &&
            activeCount < budget.maxBolts &&
            heldNotes.length === 0 &&
            Math.random() < 0.28 + chaos * 0.38 + energy * 0.3)
        ) {
          const slot = boltsRef.current.find((b) => b.life <= 0);
          if (slot) {
            const xBase = noteAnchorX + (Math.random() - 0.5) * (heldNotes.length > 0 ? 18 : 180);
            const sx = Math.max(12, Math.min(width - 12, xBase));
            const ex = Math.max(12, Math.min(width - 12, sx + (Math.random() - 0.5) * 40));
            fillLightningBolt(
              slot,
              sx,
              barYTop,
              ex,
              barYBot,
              budget.boltDepth,
              32 + chaos * 60 + energy * 24,
              0.2 + Math.random() * 0.2,
              2.2 + energy * 1.6,
              thermal.mode === 'calm' ? 0 : 1,
              Math.random,
              heldNotes.length > 0 ? activeChakra.accentHex : ''
            );
          }
        }

        drawBolts(dt, 1.5);

        if (Math.random() < 0.65 + energy * 0.35) {
          spawnParticle(
            poolRef.current,
            noteAnchorX + (Math.random() - 0.5) * 48,
            Math.random() > 0.5 ? barYTop : barYBot,
            (Math.random() - 0.5) * 200,
            (Math.random() - 0.5) * 160,
            0.48 + Math.random() * 0.45,
            14 + Math.random() * 16,
            1,
            1
          );
        }
        drawParticles(dt, chaos, energy, t, thermal.mode);
      }
      // --- VHS TEAR ---
      else if (mode === 'vhs-tear') {
        const barCount = 56;
        const barW = width / barCount;
        for (let b = 0; b < barCount; b += 1) {
          const fVal = hasLiveAudio
            ? freq[Math.floor((b / barCount) * (freq.length - 1))] / 255
            : Math.abs(Math.sin(t * 1.7 + b * 0.4)) * (0.1 + chaos * 0.25 + energy * 0.4);
          const h = fVal * height * (0.28 + chaos * 0.36);
          ctx.fillStyle =
            chaos > 0.45
              ? `rgba(229, 37, 33, ${0.14 + fVal * 0.24})`
              : `rgba(79, 156, 249, ${0.14 + fVal * 0.24})`;
          ctx.fillRect(b * barW + 2, height - h, Math.max(1, barW - 4), h);
        }

        const layers =
          chaos > 0.28
            ? [
                { color: 'rgba(229, 37, 33, 0.62)', offsetX: -chaos * 7, offsetY: -chaos * 2, lw: 1.6 },
                { color: 'rgba(56, 189, 248, 0.5)', offsetX: chaos * 7, offsetY: chaos * 2, lw: 1.6 },
                { color: '#F8FAFC', offsetX: 0, offsetY: 0, lw: 2.1 },
              ]
            : [
                { color: 'rgba(147, 197, 253, 0.58)', offsetX: 0, offsetY: 3, lw: 1.5 },
                { color: '#E0F2FE', offsetX: 0, offsetY: 0, lw: 2 },
              ];

        for (const layer of layers) {
          ctx.beginPath();
          ctx.strokeStyle = layer.color;
          ctx.lineWidth = layer.lw;
          const pts = 110;
          for (let i = 0; i < pts; i += 1) {
            const x = (i / (pts - 1)) * width + layer.offsetX;
            const y = height / 2 + sampleAt(i, pts) * height * (0.36 + energy * 0.28) + layer.offsetY;
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
        }
      }
      // --- OSCILLOSCOPE ---
      else if (mode === 'oscilloscope') {
        const pts = 148;
        ctx.beginPath();
        ctx.moveTo(0, height / 2);
        for (let i = 0; i < pts; i += 1) {
          const x = (i / (pts - 1)) * width;
          const y = height / 2 + sampleAt(i, pts) * height * (0.38 + energy * 0.28);
          ctx.lineTo(x, y);
        }
        ctx.lineTo(width, height / 2);
        ctx.closePath();
        ctx.fillStyle = chaos > 0.5 ? 'rgba(229, 37, 33, 0.12)' : 'rgba(79, 156, 249, 0.12)';
        ctx.fill();

        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.beginPath();
        ctx.strokeStyle = accent;
        ctx.lineWidth = 4.5;
        ctx.globalAlpha = 0.35;
        for (let i = 0; i < pts; i += 1) {
          const x = (i / (pts - 1)) * width;
          const y = height / 2 + sampleAt(i, pts) * height * (0.38 + energy * 0.28);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();

        ctx.globalAlpha = 1;
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#F8FAFC';
        ctx.stroke();
        ctx.restore();
      }
      // --- FERROFLUID ---
      else if (mode === 'ferrofluid') {
        const cx = width * (0.5 + jx * 0.12);
        const cy = height * (0.5 + jy * 0.08);
        const baseR = Math.min(width, height) * (0.24 + energy * 0.08);
        const spikes = 72;

        for (let shell = 2; shell >= 0; shell -= 1) {
          ctx.beginPath();
          for (let i = 0; i <= spikes; i += 1) {
            const angle = (i / spikes) * Math.PI * 2;
            const bin = Math.floor((i / spikes) * (freq.length - 1));
            const f = hasLiveAudio ? freq[bin] / 255 : 0;
            const harmonic =
              Math.sin(angle * (6 + Math.round(chaos * 12)) + t * (1.5 + shell * 0.7)) *
              (4 + chaos * 26 + energy * 24);
            const spike =
              Math.pow(Math.max(0, Math.sin(angle * (5 + p.clang * 10) - t * 2.1)), 2) *
              (chaos * 32 + p.filth * 18);
            const r = baseR * (1 + shell * 0.28) + harmonic + spike + f * 42;
            const x = cx + Math.cos(angle) * r;
            const y = cy + Math.sin(angle) * r;
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.closePath();
          if (shell === 0) {
            ctx.fillStyle = chaos > 0.5 ? 'rgba(229, 37, 33, 0.24)' : 'rgba(79, 156, 249, 0.24)';
            ctx.fill();
            ctx.strokeStyle = accent;
            ctx.lineWidth = 2.2;
          } else {
            ctx.strokeStyle = shell === 1 ? 'rgba(236, 239, 244, 0.32)' : 'rgba(148, 163, 184, 0.14)';
            ctx.lineWidth = 1;
          }
          ctx.stroke();
        }
        drawParticles(dt, chaos, energy, t, thermal.mode);
      }
      // --- ARC REACTOR ---
      else if (mode === 'arc-reactor') {
        const cx = width / 2;
        const cy = height / 2;
        const outerR = Math.min(width, height) * (0.37 + energy * 0.12);

        [0.4, 0.7, 1.0].forEach((scale, idx) => {
          ctx.beginPath();
          ctx.arc(cx, cy, outerR * scale, 0, Math.PI * 2);
          ctx.strokeStyle = idx === 2 ? activeChakra.accentHex : 'rgba(226, 232, 240, 0.2)';
          ctx.lineWidth = idx === 2 ? 1.8 : 1;
          ctx.stroke();
        });

        // Radial discharge locks cleanly onto the played note angle!
        if (Math.random() < 0.35 + chaos * 0.35 + energy * 0.3) {
          const slot = boltsRef.current.find((b) => b.life <= 0);
          if (slot) {
            const targetMidi =
              heldNotes.length > 0
                ? heldNotes[Math.floor(Math.random() * heldNotes.length)]
                : currentNote;
            const a = midiToCircleAngle(targetMidi);
            fillLightningBolt(
              slot,
              cx,
              cy,
              cx + Math.cos(a) * outerR * (1.05 + energy * 0.35),
              cy + Math.sin(a) * outerR * (1.05 + energy * 0.35),
              budget.boltDepth,
              18 + chaos * 30,
              0.2 + Math.random() * 0.12,
              1.8 + energy * 1.2,
              thermal.mode === 'calm' ? 0 : 1,
              Math.random,
              activeChakra.accentHex
            );
          }
        }
        drawBolts(dt, 1.15);
      }
      // --- LISSAJOUS ---
      else {
        const cx = width / 2;
        const cy = height / 2;
        const rx = width * 0.34;
        const ry = height * 0.37;
        const pts = 200;
        const ratioX = 2 + Math.round(p.clang * 4);
        const ratioY = 3 + Math.round(chaos * 5);

        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.beginPath();
        ctx.strokeStyle = accent;
        ctx.lineWidth = 2.4;
        for (let i = 0; i < pts; i += 1) {
          const u = (i / pts) * Math.PI * 2;
          const audioMod = hasLiveAudio ? (samples[i % samples.length] - 128) / 128 : 0;
          const x =
            cx + Math.sin(u * ratioX + t + jx * 1.4) * rx * (0.68 + audioMod * 0.25 + energy * 0.15);
          const y =
            cy + Math.cos(u * ratioY - t * 0.8 + jy) * ry * (0.68 - audioMod * 0.2 + energy * 0.15);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.stroke();

        ctx.beginPath();
        ctx.strokeStyle = 'rgba(236, 239, 244, 0.3)';
        ctx.lineWidth = 1.1;
        for (let i = 0; i < pts; i += 1) {
          const u = (i / pts) * Math.PI * 2;
          const x = cx + Math.sin(u * (ratioX - 1) - t * 0.7) * rx * 0.42;
          const y = cy + Math.cos(u * ratioY + t * 0.5) * ry * 0.42;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.stroke();
        ctx.restore();
      }

      // Expanding trigger shockwave rings locked to exact note coordinate
      const nextRings: RingParticle[] = [];
      for (const ring of ringsRef.current) {
        ring.radius += ring.speed + energy * 2.2;
        ring.alpha *= 0.92;
        if (ring.alpha > 0.03) {
          ctx.beginPath();
          ctx.arc(ring.x * width, ring.y * height, ring.radius, 0, Math.PI * 2);
          ctx.strokeStyle = ring.color;
          ctx.globalAlpha = ring.alpha;
          ctx.lineWidth = 1.8;
          ctx.stroke();
          ctx.globalAlpha = 1;
          nextRings.push(ring);
        }
      }
      ringsRef.current = nextRings;

      rafId = window.requestAnimationFrame(renderFrame);
    };

    const onVisibilityChange = () => {
      isPaused = document.hidden;
      if (isPaused && rafId !== 0) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      } else if (!isPaused && rafId === 0) {
        lastDrawTime = 0;
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    if (!isPaused) {
      rafId = window.requestAnimationFrame(renderFrame);
    }

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      if (rafId !== 0) window.cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [compact, fullscreen, isThreeMode]);

  const emotion = getEmotionState(params.chaos, valence);
  const showOverlay = !hudHidden && !(fullscreen && controlsIdle);
  const qualityLabel = formatQualityLabel(quality);
  const activeTier: QualityTier = selectAdaptiveBudget(quality, 16, detectLowEndHardware());
  const activeTierBudget = QUALITY_BUDGETS[activeTier];
  const liveHz = isPureHarmonicProfileId(activeProfile.id)
    ? (activeProfile as AnyPureProfile).frequencyHz
    : midiToFreqWithTuning(lastNote, tuning);
  const liveChakra = findNearestChakraByHz(liveHz);
  const isSacred = realm === 'sacred';
  const ratioLabel =
    isPureHarmonicProfileId(activeProfile.id) && 'ratioLabel' in activeProfile
      ? activeProfile.ratioLabel
      : liveChakra.mantra;

  return (
    <div
      className={
        fullscreen
          ? 'fixed inset-0 z-50 h-screen w-screen overflow-hidden bg-[#060714]'
          : `relative w-full overflow-hidden rounded-xl border transition-colors duration-300 ${
              isSacred
                ? 'border-[#E6C267]/50 bg-[#060714] shadow-[0_0_40px_rgba(230,194,103,0.12)]'
                : 'border-[#282F3C] bg-[#06070E]'
            } ${compact ? 'h-[180px]' : 'h-[196px] md:h-[222px]'}`
      }
    >
      {isThreeMode ? (
        <ThreeStageCanvas
          visualMode={visualMode}
          realm={realm}
          params={params}
          activeNotes={activeNotes}
          lastNote={lastNote}
          tuning={tuning}
          joyX={joyX}
          joyY={joyY}
          pulseEvent={pulseEvent}
          quality={quality}
          fullscreen={fullscreen}
        />
      ) : (
        <canvas
          ref={canvasRef}
          data-testid="reactive-canvas"
          aria-label={`Live audio-reactive visual in ${visualMode} mode, ${realm} skin, note ${midiToNoteName(lastNote)} at ${liveHz.toFixed(1)} Hz`}
          className="block h-full w-full"
        />
      )}

      {/* Minimal corner readouts & live controls (auto-fade in fullscreen) */}
      <div
        className={`pointer-events-none absolute inset-x-4 top-3 flex items-start justify-between gap-4 transition-opacity duration-300 ${
          showOverlay ? 'opacity-100' : 'opacity-0'
        }`}
      >
        <div className="flex flex-col gap-0.5">
          <div
            className={`text-[11px] font-medium tracking-wide ${
              isSacred ? 'text-[#FDE68A]/90' : 'text-[#CBD5E1]/90'
            }`}
          >
            {visualMode === 'mandala' || isSacred
              ? `${liveChakra.sanskrit} · ${liveHz.toFixed(1)} Hz · ${ratioLabel}`
              : `${emotion.label} · ${Math.round(params.chaos * 100)}% turbulence`}
          </div>
          <div
            className={`font-display font-semibold leading-tight ${
              isSacred ? 'text-[#FFF7DB]' : 'text-white'
            } ${fullscreen ? 'text-2xl md:text-4xl' : 'text-lg md:text-2xl'}`}
          >
            {activeProfile.name}
          </div>
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5">
          {onCycleQuality && (
            <button
              type="button"
              onClick={onCycleQuality}
              title="Toggle GPU/CPU quality profile (Auto / Low / Medium / High / Ultra)"
              className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-black/55 px-2.5 py-1.5 text-[11px] font-medium text-[#E2E8F0] hover:bg-black/75 whitespace-nowrap"
            >
              <Cpu className="h-3 w-3" aria-hidden="true" />
              {qualityLabel}
            </button>
          )}
          {fullscreen && onToggleHud && (
            <button
              type="button"
              onClick={onToggleHud}
              aria-label={hudHidden ? 'Show overlay text' : 'Hide overlay text'}
              className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-black/55 px-2.5 py-1.5 text-[11px] font-medium text-[#E2E8F0] hover:bg-black/75 whitespace-nowrap"
            >
              {hudHidden ? (
                <Eye className="h-3 w-3" aria-hidden="true" />
              ) : (
                <EyeOff className="h-3 w-3" aria-hidden="true" />
              )}
              {hudHidden ? 'Show UI' : 'Hide UI'}
            </button>
          )}
          {onToggleFullscreen && (
            <button
              type="button"
              onClick={onToggleFullscreen}
              aria-label={fullscreen ? 'Exit full screen stage' : 'Enter full screen stage'}
              className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-black/60 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-black/80 whitespace-nowrap"
            >
              {fullscreen ? (
                <>
                  <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Exit
                </>
              ) : (
                <>
                  <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Full Screen
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Fullscreen bottom presenter strip */}
      {fullscreen ? (
        <div
          className={`absolute inset-x-4 bottom-4 flex flex-wrap items-center justify-between gap-3 transition-opacity duration-300 ${
            showOverlay ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'
          }`}
        >
          <div className="flex flex-wrap items-center gap-1 rounded-lg border border-white/15 bg-black/65 p-1">
            {VISUAL_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onSelectVisualMode?.(m.id)}
                className={`rounded-md px-2 py-1 text-[11px] font-medium whitespace-nowrap ${
                  visualMode === m.id ? 'bg-white/20 text-white' : 'text-[#CBD5E1] hover:text-white'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {onSelectQuality && (
              <div className="flex items-center gap-0.5 rounded-lg border border-white/15 bg-black/65 p-1">
                {QUALITY_ORDER.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => onSelectQuality(q)}
                    className={`rounded px-2 py-1 text-[11px] font-medium whitespace-nowrap ${
                      quality === q ? 'bg-white/25 text-white' : 'text-[#CBD5E1] hover:text-white'
                    }`}
                  >
                    {formatQualityLabel(q)}
                  </button>
                ))}
              </div>
            )}
            {onTriggerChaos && (
              <button
                type="button"
                onClick={onTriggerChaos}
                className="rounded-md border border-[#E52521]/60 bg-[#E52521]/30 px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#E52521]/45 whitespace-nowrap"
              >
                Chaos Strike (Space)
              </button>
            )}
            {onShiftCalm && (
              <button
                type="button"
                onClick={onShiftCalm}
                className="rounded-md border border-[#4F9CF9]/50 bg-[#4F9CF9]/25 px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#4F9CF9]/40 whitespace-nowrap"
              >
                Calm (C)
              </button>
            )}
            <span className="hidden font-mono text-[11px] text-[#CBD5E1]/75 xl:inline">
              Shift+F / Esc Exit · H Hide UI · 1–8 Pads
            </span>
          </div>
        </div>
      ) : (
        <div className="pointer-events-none absolute inset-x-4 bottom-2.5 flex items-center justify-between font-mono text-[11px] tabular-nums text-[#94A3B8]">
          <span>
            {midiToNoteName(lastNote)} · {liveHz.toFixed(1)} Hz · {liveChakra.mantra} ·{' '}
            {isThreeMode
              ? `Three.js · ${activeTierBudget.label} (${activeTierBudget.threePoints}★ GPU)`
              : `${activeTierBudget.label} (${activeTierBudget.galaxyCount}★ / ${activeTierBudget.rigidBodies}b)`}
          </span>
          <span className="hidden sm:inline">
            {isThreeMode
              ? 'Drag to orbit · Dbl-click reset · Shift+F Full Stage'
              : `${audioEnabled ? 'Audio Live' : 'Tap any pad or key'} · Shift+F for Full Stage`}
          </span>
        </div>
      )}
    </div>
  );
}
