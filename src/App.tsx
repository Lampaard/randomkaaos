import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Volume2, VolumeX, Shuffle, Wind, Square, Usb, Eye, Music2, Sparkles, Check } from 'lucide-react';
import {
  type ArpMode,
  type EmotionPreset,
  type SavedPatch,
  type SynthParams,
  type VisualMode,
  DEFAULT_PARAMS,
  SOUND_PROFILES,
  STARTER_SAVED_PATCHES,
  VISUAL_MODES,
  blendParamsTowardCalm,
  clamp01,
  computeArpOrder,
  computeChaosAccentHex,
  generateRandomChaosParams,
  getEmotionState,
  lerp,
} from './audio/soundProfiles';
import {
  type AnyPureProfile,
  type TuningReference,
  CHAKRA_HZ_PROFILES,
  SACRED_COUNTER_PROFILES,
  findNearestChakraByHz,
  getAnyProfileById,
  isChakraProfileId,
  isPureHarmonicProfileId,
  isSacredProfileId,
  midiToFreqWithTuning,
  noteToStageX,
} from './audio/chakraBank';
import {
  KEYBOARD_NOTE_OFFSETS,
  PAD_KEYBOARD_SHORTCUTS,
  resolvePhysicalPadIndex,
} from './audio/midiMapping';
import { synthEngine, type AnySoundProfileId } from './audio/synthEngine';
import { useWebMidi } from './hooks/useWebMidi';
import { ReactiveCanvasStage, type VisualPulseEvent } from './components/ReactiveCanvasStage';
import {
  QUALITY_BUDGETS,
  QUALITY_ORDER,
  type RenderQuality,
  formatQualityLabel,
} from './visuals/stageEngine';
import { MpkMiniDeck } from './components/MpkMiniDeck';
import { DropPanel } from './components/DropPanel';
import { CircleActionButton, SpotlightButton } from './components/ReactiveButton';
import { PatchLabView } from './components/PatchLabView';
import { EmotionFieldView } from './components/EmotionFieldView';
import { MidiMapView } from './components/MidiMapView';

type AppView = 'instrument' | 'patches' | 'emotion' | 'midi';
type PadBank = 'A' | 'B' | 'C' | 'S';
type AppOutlook = 'basic'; // Seam reserved for future alternative skins/outlooks

const PATCHES_STORAGE_KEY = 'ferroline_saved_patches_v1';
const ARP_CYCLE: ArpMode[] = ['off', 'up', 'down', 'random', 'chaos'];

function loadSavedPatches(): SavedPatch[] {
  try {
    const raw = localStorage.getItem(PATCHES_STORAGE_KEY);
    if (!raw) return STARTER_SAVED_PATCHES;
    const parsed = JSON.parse(raw) as SavedPatch[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : STARTER_SAVED_PATCHES;
  } catch {
    return STARTER_SAVED_PATCHES;
  }
}

export default function App() {
  const [view, setView] = useState<AppView>('instrument');
  // Boot with clean, studio-balanced Akai MPK Mini Mk3 defaults (hit Chaos Strike anytime for wild textures)
  const [params, setParams] = useState<SynthParams>(() => ({ ...DEFAULT_PARAMS }));
  const [valence, setValence] = useState<number>(0.58);
  const [activeProfileId, setActiveProfileId] = useState<AnySoundProfileId>('mitsubishi-steel');
  const [visualMode, setVisualMode] = useState<VisualMode>('three-prism');
  const outlook: AppOutlook = 'basic';
  const [stageFullscreen, setStageFullscreen] = useState(false);
  const [hudHidden, setHudHidden] = useState(false);
  const [renderQuality, setRenderQuality] = useState<RenderQuality>('auto');
  const [padBank, setPadBank] = useState<PadBank>('A');
  const [soundPanelBank, setSoundPanelBank] = useState<PadBank>('A');
  const [knobBank, setKnobBank] = useState<1 | 2>(1);
  const [octave, setOctave] = useState(3);
  const [tuning, setTuning] = useState<TuningReference>(432);
  const [audioEnabled, setAudioEnabled] = useState(false);
  const [muted, setMuted] = useState(false);
  const [ambientDrone, setAmbientDrone] = useState(false);
  const [autoDrift, setAutoDrift] = useState(false);

  const [fullLevel, setFullLevel] = useState(false);
  const [noteRepeat, setNoteRepeat] = useState(false);
  const [sustain, setSustain] = useState(false);
  const [arpMode, setArpMode] = useState<ArpMode>('off');
  const [bpm, setBpm] = useState(118);

  const [joyX, setJoyX] = useState(0);
  const [joyY, setJoyY] = useState(0);
  const [joyLatched, setJoyLatched] = useState(false);

  const [activeNotes, setActiveNotes] = useState<Set<number>>(() => new Set());
  const [activePadIndex, setActivePadIndex] = useState<number | null>(null);
  const [lastNote, setLastNote] = useState(48);
  const [pulseEvent, setPulseEvent] = useState<VisualPulseEvent | null>(null);
  const [savedPatches, setSavedPatches] = useState<SavedPatch[]>(loadSavedPatches);

  const pulseIdRef = useRef(1);
  const padTimeoutRef = useRef<number | null>(null);
  const heldArpNotesRef = useRef<number[]>([]);
  const arpStepRef = useRef(0);
  const tapTimesRef = useRef<number[]>([]);
  const paramsRef = useRef(params);
  paramsRef.current = params;
  const activeProfileIdRef = useRef(activeProfileId);
  activeProfileIdRef.current = activeProfileId;
  const fullLevelRef = useRef(fullLevel);
  fullLevelRef.current = fullLevel;
  const sustainRef = useRef(sustain);
  sustainRef.current = sustain;
  const octaveRef = useRef(octave);
  octaveRef.current = octave;
  const padBankRef = useRef(padBank);
  padBankRef.current = padBank;
  const arpModeRef = useRef(arpMode);
  arpModeRef.current = arpMode;
  const noteRepeatRef = useRef(noteRepeat);
  noteRepeatRef.current = noteRepeat;
  const tuningRef = useRef(tuning);
  tuningRef.current = tuning;
  const activePadIndexRef = useRef<number | null>(null);
  activePadIndexRef.current = activePadIndex;
  const lastPadIndexRef = useRef<number>(0);

  const activeProfile = useMemo(
    () => getAnyProfileById(activeProfileId, SOUND_PROFILES),
    [activeProfileId]
  );
  const activeNotesArray = useMemo(() => Array.from(activeNotes), [activeNotes]);
  const emotion = useMemo(() => getEmotionState(params.chaos, valence), [params.chaos, valence]);
  const isPureVoiceActive = isPureHarmonicProfileId(activeProfileId);
  const accentHex = useMemo(
    () => (isPureVoiceActive ? activeProfile.accentHex : computeChaosAccentHex(params.chaos)),
    [isPureVoiceActive, activeProfile.accentHex, params.chaos]
  );
  const activeVisualMeta = useMemo(
    () => VISUAL_MODES.find((m) => m.id === visualMode) ?? VISUAL_MODES[0],
    [visualMode]
  );

  // Sync dynamic CSS accent token for focus rings, sliders, and subtle accents
  useEffect(() => {
    document.documentElement.style.setProperty('--accent', accentHex);
  }, [accentHex]);

  // Push parameter changes into Web Audio graph
  useEffect(() => {
    synthEngine.updateParams(params);
  }, [params]);

  useEffect(() => {
    synthEngine.setJoystick(joyX, joyY);
  }, [joyX, joyY]);

  useEffect(() => {
    synthEngine.setMuted(muted);
  }, [muted]);

  useEffect(() => {
    synthEngine.setAmbientDrone(ambientDrone);
  }, [ambientDrone]);

  useEffect(() => {
    synthEngine.setTuning(tuning);
  }, [tuning]);

  useEffect(() => {
    synthEngine.setPureMode(isPureHarmonicProfileId(activeProfileId));
  }, [activeProfileId]);

  // Save custom patches to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(PATCHES_STORAGE_KEY, JSON.stringify(savedPatches));
    } catch {
      // ignore storage errors
    }
  }, [savedPatches]);

  const emitPulse = useCallback(
    (
      noteRatio: number,
      strength = 1,
      customHex?: string,
      midiNote?: number,
      freqHz?: number
    ) => {
      setPulseEvent({
        id: pulseIdRef.current++,
        strength,
        noteRatio: clamp01(noteRatio),
        accentHex: customHex ?? computeChaosAccentHex(paramsRef.current.chaos),
        midiNote,
        freqHz,
      });
    },
    []
  );

  const ensureAudio = useCallback(async () => {
    const ok = await synthEngine.resume();
    if (ok) {
      setAudioEnabled(true);
    }
    return ok;
  }, []);

  const handleParamChange = useCallback((key: keyof SynthParams, value: number) => {
    setParams((prev) => ({ ...prev, [key]: clamp01(value) }));
  }, []);

  const resolvePadByIndex = useCallback((padIndex: number) => {
    if (padIndex >= 24) return SACRED_COUNTER_PROFILES[padIndex - 24];
    if (padIndex >= 16) return CHAKRA_HZ_PROFILES[padIndex - 16];
    return SOUND_PROFILES[padIndex];
  }, []);

  const triggerPad = useCallback(
    (padIndex: number, velocity = 110) => {
      const profile = resolvePadByIndex(padIndex);
      if (!profile) return;
      lastPadIndexRef.current = padIndex;
      setActiveProfileId(profile.id);
      setActivePadIndex(padIndex);
      if (padTimeoutRef.current) window.clearTimeout(padTimeoutRef.current);
      padTimeoutRef.current = window.setTimeout(() => setActivePadIndex(null), 190);

      void ensureAudio().then(() => {
        synthEngine.triggerPad(
          profile.id,
          velocity,
          fullLevelRef.current,
          (octaveRef.current + 1) * 12
        );
      });

      const localIdx = padIndex % 8;
      const ratio = 0.06 + (localIdx / 7) * 0.88;
      const pureHz = isPureHarmonicProfileId(profile.id)
        ? (profile as AnyPureProfile).frequencyHz
        : undefined;
      emitPulse(ratio, velocity / 110, profile.accentHex, undefined, pureHz);
    },
    [emitPulse, ensureAudio, resolvePadByIndex]
  );

  const handleNoteDown = useCallback(
    (midi: number, velocity = 104) => {
      setLastNote(midi);
      setActiveNotes((prev) => {
        const next = new Set(prev);
        next.add(midi);
        return next;
      });
      if (!heldArpNotesRef.current.includes(midi)) {
        heldArpNotesRef.current.push(midi);
      }
      const ratio = noteToStageX(midi, octaveRef.current);
      const hz = midiToFreqWithTuning(midi, tuningRef.current);
      const noteColor = isPureHarmonicProfileId(activeProfileIdRef.current)
        ? findNearestChakraByHz(hz).accentHex
        : undefined;
      emitPulse(ratio, velocity / 110, noteColor, midi, hz);

      void ensureAudio().then(() => {
        if (arpModeRef.current === 'off') {
          synthEngine.noteOn(midi, activeProfileIdRef.current, velocity, fullLevelRef.current);
        }
      });
    },
    [emitPulse, ensureAudio]
  );

  const handleNoteUp = useCallback((midi: number) => {
    setActiveNotes((prev) => {
      const next = new Set(prev);
      next.delete(midi);
      return next;
    });
    heldArpNotesRef.current = heldArpNotesRef.current.filter((n) => n !== midi);
    if (arpModeRef.current === 'off') {
      synthEngine.noteOff(midi, sustainRef.current);
    }
  }, []);

  const handleToggleSustain = useCallback(() => {
    setSustain((prev) => {
      const next = !prev;
      if (!next) {
        synthEngine.releaseSustained();
      }
      return next;
    });
  }, []);

  const handleSelectProfile = useCallback(
    (id: AnySoundProfileId, audition = false) => {
      const profile = getAnyProfileById(id, SOUND_PROFILES);
      setActiveProfileId(id);
      if (isPureHarmonicProfileId(id)) {
        setAutoDrift(false);
        setValence(0.95);
        setParams((prev) => ({
          ...blendParamsTowardCalm(prev, 0.92),
          ...(profile.defaultParams as Partial<SynthParams>),
        }));
      } else {
        // Blend decisively toward chosen industrial profile and reset feedback so old echo doesn't linger
        setParams((prev) => {
          const targetFeedback = (profile.defaultParams.feedback ?? 0.06) as number;
          return {
            ...prev,
            feedback: lerp(prev.feedback, targetFeedback, 0.75),
            misfire: lerp(prev.misfire, (profile.defaultParams.misfire ?? 0.25) as number, 0.68),
            ...Object.fromEntries(
              Object.entries(profile.defaultParams).map(([k, v]) => [
                k,
                lerp(prev[k as keyof SynthParams], v as number, 0.68),
              ])
            ),
          };
        });
      }
      if (audition) {
        void ensureAudio().then(() => {
          synthEngine.triggerPad(id, 112, fullLevelRef.current, (octaveRef.current + 1) * 12);
        });
        const ratio = 0.06 + ((profile.padIndex % 8) / 7) * 0.88;
        const hz = isPureHarmonicProfileId(id) ? (profile as AnyPureProfile).frequencyHz : undefined;
        emitPulse(ratio, 1, profile.accentHex, undefined, hz);
      }
    },
    [emitPulse, ensureAudio]
  );

  const handleSelectSoundFromPanel = useCallback(
    (bank: PadBank, id: AnySoundProfileId) => {
      setPadBank(bank);
      setSoundPanelBank(bank);
      handleSelectProfile(id, true);
    },
    [handleSelectProfile]
  );

  const handleRandomizeChaos = useCallback(() => {
    const next = generateRandomChaosParams(paramsRef.current.masterVol);
    setParams(next);
    setValence(0.08 + Math.random() * 0.32);
    const randomProfile = SOUND_PROFILES[Math.floor(Math.random() * SOUND_PROFILES.length)];
    setActiveProfileId(randomProfile.id);
    emitPulse(Math.random(), 1.35, '#E52521');
    if (audioEnabled && !muted) {
      synthEngine.triggerPad(randomProfile.id, 118, true, (octaveRef.current + 1) * 12);
    }
  }, [audioEnabled, muted, emitPulse]);

  const handleShiftCalm = useCallback(() => {
    setParams((prev) => blendParamsTowardCalm(prev, 0.9));
    setValence(0.92);
    setJoyX(0);
    setJoyY(0);
    setVisualMode('mandala');
    setAutoDrift(false);
    emitPulse(0.5, 0.7, '#4F9CF9', 60, tuningRef.current === 432 ? 256.87 : 261.63);
  }, [emitPulse]);

  const handleApplyEmotionPreset = useCallback(
    (preset: EmotionPreset) => {
      setVisualMode(preset.visualMode);
      setValence(preset.valence);
      if (preset.chaos < 0.25) {
        setParams((prev) => blendParamsTowardCalm({ ...prev, chaos: preset.chaos }, 0.88));
      } else {
        setParams((prev) => ({
          ...prev,
          chaos: preset.chaos,
          filth: clamp01(0.2 + preset.chaos * 0.72),
          tapeTear: clamp01(0.1 + preset.chaos * 0.82),
          misfire: clamp01(0.08 + preset.chaos * 0.76),
          flutter: clamp01(0.15 + preset.chaos * 0.68),
        }));
      }
      emitPulse(preset.valence, 0.9, computeChaosAccentHex(preset.chaos));
    },
    [emitPulse]
  );

  const handleToggleAudioButton = useCallback(async () => {
    if (!audioEnabled) {
      const ok = await ensureAudio();
      if (ok) {
        setMuted(false);
        // Gentle preview ping so user immediately feels the active instrument
        synthEngine.triggerPad(activeProfileIdRef.current, 92, false, (octaveRef.current + 1) * 12);
        emitPulse(0.5, 0.9);
      }
      return;
    }
    setMuted((prev) => !prev);
  }, [audioEnabled, ensureAudio, emitPulse]);

  const handlePanicStop = useCallback(() => {
    synthEngine.panicStopAll();
    setAmbientDrone(false);
    setActiveNotes(new Set());
    heldArpNotesRef.current = [];
  }, []);

  const handleTapTempo = useCallback(() => {
    const now = performance.now();
    const taps = tapTimesRef.current.filter((t) => now - t < 2400);
    taps.push(now);
    tapTimesRef.current = taps;
    if (taps.length >= 2) {
      const avg = (taps[taps.length - 1] - taps[0]) / (taps.length - 1);
      const nextBpm = Math.round(Math.max(48, Math.min(220, 60000 / avg)));
      setBpm(nextBpm);
    }
  }, []);

  // Autonomous ambient emotion drift (gently breathes chaos & valence without jarring jumps)
  useEffect(() => {
    if (!autoDrift) return;
    let phase = Math.random() * Math.PI * 2;
    const interval = window.setInterval(() => {
      const speed = 0.03 + paramsRef.current.driftSpeed * 0.09;
      phase += speed;
      const wave = (Math.sin(phase) + Math.sin(phase * 0.37 + 1.4)) * 0.25 + 0.5; // 0..1
      const targetChaos = clamp01(wave * 0.85 + 0.08);
      setParams((prev) => ({
        ...prev,
        chaos: lerp(prev.chaos, targetChaos, 0.09),
        tapeTear: lerp(prev.tapeTear, targetChaos * 0.92, 0.06),
        flutter: lerp(prev.flutter, 0.14 + targetChaos * 0.72, 0.06),
      }));
      setValence((v) => lerp(v, 1 - targetChaos * 0.82, 0.06));
    }, 2400);
    return () => window.clearInterval(interval);
  }, [autoDrift]);

  // Clear stuck notes / arp buffer when window loses focus or tab is hidden
  useEffect(() => {
    const clearHeld = () => {
      heldArpNotesRef.current = [];
      arpStepRef.current = 0;
      activePadIndexRef.current = null;
      setActivePadIndex(null);
      setActiveNotes(new Set());
      synthEngine.releaseSustained();
    };
    const onVisibility = () => {
      if (document.hidden) clearHeld();
    };
    window.addEventListener('blur', clearHeld);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('blur', clearHeld);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  // Clock-driven Arpeggiator & Pad Note Repeat (decoupled from pad state so interval stays steady)
  useEffect(() => {
    if (arpMode === 'off') {
      arpStepRef.current = 0;
      synthEngine.releaseSustained();
    }
    if (arpMode === 'off' && !noteRepeat) return;
    const stepMs = Math.max(95, Math.round(60000 / bpm / 2));
    const pendingOffTimers = new Set<number>();

    const timer = window.setInterval(() => {
      if (arpMode !== 'off' && heldArpNotesRef.current.length > 0) {
        const nextNote = computeArpOrder(heldArpNotesRef.current, arpMode, arpStepRef.current++);
        if (nextNote !== null) {
          synthEngine.noteOn(nextNote, activeProfileIdRef.current, 100, fullLevelRef.current);
          const offId = window.setTimeout(() => {
            pendingOffTimers.delete(offId);
            synthEngine.noteOff(nextNote, false);
          }, stepMs * 0.78);
          pendingOffTimers.add(offId);
          setLastNote(nextNote);
          emitPulse(
            noteToStageX(nextNote, octaveRef.current),
            0.7,
            undefined,
            nextNote,
            midiToFreqWithTuning(nextNote, tuningRef.current)
          );
        }
      } else if (noteRepeat && activePadIndexRef.current !== null && audioEnabled && !muted) {
        const repeatProfile = resolvePadByIndex(lastPadIndexRef.current);
        if (repeatProfile) {
          synthEngine.triggerPad(
            repeatProfile.id,
            98,
            fullLevelRef.current,
            (octaveRef.current + 1) * 12
          );
          emitPulse(
            0.06 + ((lastPadIndexRef.current % 8) / 7) * 0.88,
            0.65,
            repeatProfile.accentHex
          );
        }
      }
    }, stepMs);

    return () => {
      window.clearInterval(timer);
      for (const id of pendingOffTimers) window.clearTimeout(id);
      pendingOffTimers.clear();
    };
  }, [arpMode, noteRepeat, bpm, audioEnabled, muted, emitPulse, resolvePadByIndex]);

  // Real Web MIDI hookup (Akai MPK Mini Mk3 compatible out of the box)
  const midi = useWebMidi({
    onNoteOn: (note, velocity) => handleNoteDown(note, velocity),
    onNoteOff: (note) => handleNoteUp(note),
    onPadTrigger: (rawPadIndex, velocity) => {
      const resolved = resolvePhysicalPadIndex(rawPadIndex, 'industrial', padBankRef.current);
      // Mirror hardware Bank A/B switch smoothly when browsing Sacred Counter bank
      if (padBankRef.current === 'S' && rawPadIndex >= 8) {
        setPadBank('C');
      } else if (padBankRef.current === 'C' && rawPadIndex < 8) {
        setPadBank('C');
      }
      triggerPad(resolved, velocity);
    },
    onParamCC: (param, val) => handleParamChange(param, val),
    onParamDelta: (param, delta) => {
      setParams((prev) => ({ ...prev, [param]: clamp01(prev[param] + delta) }));
    },
    onModCC: (val) => setJoyY(val * 2 - 1),
    onPitchBend: (val) => setJoyX(val),
  });

  const toggleFullscreen = useCallback(() => {
    setStageFullscreen((prev) => {
      const next = !prev;
      if (next) {
        setHudHidden(false);
        try {
          if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
            void document.documentElement.requestFullscreen().catch(() => {
              // iframe may block native Fullscreen API; CSS fixed inset-0 fallback still fills viewport
            });
          }
        } catch {
          // safe fallback
        }
      } else {
        setHudHidden(false);
        try {
          if (document.fullscreenElement && document.exitFullscreen) {
            void document.exitFullscreen().catch(() => {});
          }
        } catch {
          // safe fallback
        }
      }
      return next;
    });
  }, []);

  const cycleQuality = useCallback(() => {
    setRenderQuality((q) => QUALITY_ORDER[(QUALITY_ORDER.indexOf(q) + 1) % QUALITY_ORDER.length]);
  }, []);

  // Keep React fullscreen state synced if user exits via browser Escape
  useEffect(() => {
    const onFsChange = () => {
      if (!document.fullscreenElement) {
        setStageFullscreen(false);
        setHudHidden(false);
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const stageFullscreenRef = useRef(stageFullscreen);
  stageFullscreenRef.current = stageFullscreen;

  // Computer keyboard bindings (ignoring inputs/textareas)
  useEffect(() => {
    const downKeys = new Set<string>();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      const key = e.key.toLowerCase();

      // Presentation shortcuts
      if (e.key === 'Escape' && stageFullscreenRef.current) {
        e.preventDefault();
        setStageFullscreen(false);
        setHudHidden(false);
        try {
          if (document.fullscreenElement && document.exitFullscreen) {
            void document.exitFullscreen().catch(() => {});
          }
        } catch {
          // safe fallback
        }
        return;
      }
      if (key === 'f' && (e.shiftKey || stageFullscreenRef.current)) {
        e.preventDefault();
        toggleFullscreen();
        return;
      }
      if (key === 'h' && stageFullscreenRef.current) {
        e.preventDefault();
        setHudHidden((v) => !v);
        return;
      }
      if (e.code === 'Space') {
        if (
          target &&
          (target.tagName === 'BUTTON' ||
            target.tagName === 'A' ||
            target.getAttribute('role') === 'button')
        ) {
          return;
        }
        e.preventDefault();
        handleRandomizeChaos();
        return;
      }
      if (key === 'c') {
        handleShiftCalm();
        return;
      }
      if (key === 'm') {
        setMuted((v) => !v);
        return;
      }

      if (key === 'z') {
        setOctave((o) => Math.max(1, o - 1));
        return;
      }
      if (key === 'x') {
        setOctave((o) => Math.min(5, o + 1));
        return;
      }

      if (key in PAD_KEYBOARD_SHORTCUTS) {
        const offset =
          padBankRef.current === 'A'
            ? 0
            : padBankRef.current === 'B'
            ? 8
            : padBankRef.current === 'C'
            ? 16
            : 24;
        triggerPad(offset + PAD_KEYBOARD_SHORTCUTS[key], 112);
        return;
      }

      if (key in KEYBOARD_NOTE_OFFSETS) {
        e.preventDefault();
        downKeys.add(key);
        const midiNote = (octaveRef.current + 1) * 12 + KEYBOARD_NOTE_OFFSETS[key];
        handleNoteDown(midiNote, 106);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if (downKeys.has(key) && key in KEYBOARD_NOTE_OFFSETS) {
        downKeys.delete(key);
        const midiNote = (octaveRef.current + 1) * 12 + KEYBOARD_NOTE_OFFSETS[key];
        handleNoteUp(midiNote);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [handleNoteDown, handleNoteUp, triggerPad, toggleFullscreen, handleRandomizeChaos, handleShiftCalm]);

  const handleSavePatch = (name: string) => {
    const newPatch: SavedPatch = {
      id: `patch-${Date.now()}`,
      name,
      profileId: activeProfileId,
      params: { ...params },
      visualMode,
      createdAt: new Date().toISOString(),
    };
    setSavedPatches((prev) => [newPatch, ...prev]);
  };

  const handleLoadPatch = (patch: SavedPatch) => {
    const isSacred = isSacredProfileId(patch.profileId);
    const isChakra = isChakraProfileId(patch.profileId);
    const isPure = isSacred || isChakra;
    const matched = getAnyProfileById(patch.profileId, SOUND_PROFILES);
    const nextBank: PadBank = isSacred ? 'S' : isChakra ? 'C' : matched.padIndex >= 8 ? 'B' : 'A';
    setPadBank(nextBank);
    setSoundPanelBank(nextBank);
    setActiveProfileId(patch.profileId);
    setParams({ ...patch.params });
    setVisualMode(patch.visualMode);
    setView('instrument');
    emitPulse(0.5, 1.1, isPure ? matched.accentHex : computeChaosAccentHex(patch.params.chaos));
  };

  const handleDeletePatch = (id: string) => {
    setSavedPatches((prev) => prev.filter((p) => p.id !== id));
  };

  const navItems: Array<{ id: AppView; label: string }> = [
    { id: 'instrument', label: 'Instrument' },
    { id: 'patches', label: 'Patch Lab' },
    { id: 'emotion', label: 'Emotion Field' },
    { id: 'midi', label: 'MIDI Map' },
  ];

  return (
    <div
      data-outlook={outlook}
      className="app-atmosphere min-h-screen text-[#ECEFF4] transition-colors duration-500"
    >
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 border-b border-[#1E2534]/90 bg-[#080A0F]/95">
        <div className="mx-auto flex max-w-[1340px] items-center justify-between gap-4 px-4 py-2.5 md:gap-8 md:px-6">
          {/* Zone 1: Single-line gradient display wordmark */}
          <button
            type="button"
            onClick={() => setView('instrument')}
            className="text-gradient-brand font-display text-xl font-bold tracking-tight whitespace-nowrap shrink-0"
          >
            Ferroline
          </button>

          {/* Zone 2: 4 concise single-line nav links */}
          <nav aria-label="Primary navigation" className="hidden items-center gap-6 md:flex">
            {navItems.map((item) => {
              const active = view === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setView(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`relative py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active ? 'text-[#F8FAFC]' : 'text-[#8B97AA] hover:text-[#E2E8F0]'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span
                      className="absolute inset-x-0 -bottom-[11px] h-[2px] rounded-full transition-colors duration-300"
                      style={{ backgroundColor: accentHex }}
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary reactive action button */}
          <SpotlightButton
            onClick={() => void handleToggleAudioButton()}
            active={audioEnabled && !muted}
            accentHex={accentHex}
            className="px-4 py-2 font-semibold text-white"
            style={{
              backgroundColor: audioEnabled && !muted ? accentHex : '#181E2B',
              borderColor: audioEnabled && !muted ? accentHex : '#2D374C',
            }}
          >
            {audioEnabled && !muted ? (
              <>
                <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                Audio Live
              </>
            ) : (
              <>
                <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
                {audioEnabled ? 'Unmute Audio' : 'Enable Audio'}
              </>
            )}
          </SpotlightButton>
        </div>

        {/* Mobile navigation row */}
        <nav
          aria-label="Mobile navigation"
          className="flex items-center gap-4 overflow-x-auto border-t border-[#1A202B] px-4 py-2 md:hidden"
        >
          {navItems.map((item) => {
            const active = view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setView(item.id)}
                className={`text-xs font-medium whitespace-nowrap shrink-0 ${
                  active ? 'text-white underline underline-offset-4' : 'text-[#8B97AA]'
                }`}
                style={active ? { textDecorationColor: accentHex } : undefined}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      </header>

      <main className="mx-auto max-w-[1340px] space-y-3 px-4 py-3 md:px-6 md:py-3.5">
        {view === 'instrument' && (
          <>
            {/* Workspace Control Strip: Visuals & Sounds Drop Panels + Circular Reactive Actions */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                {/* Visuals Drop Panel */}
                <DropPanel
                  id="visuals-drop"
                  label="Visuals"
                  valueLabel={activeVisualMeta.id === 'oscilloscope' ? 'Scope' : activeVisualMeta.label}
                  accentHex={accentHex}
                  icon={<Eye className="h-3.5 w-3.5" aria-hidden="true" />}
                  panelWidthClass="w-[min(92vw,470px)]"
                >
                  {(close) => {
                    const threeModes = VISUAL_MODES.filter((m) => m.group === 'three');
                    const engineModes = VISUAL_MODES.filter((m) => m.group === 'engine');
                    const stageModes = VISUAL_MODES.filter((m) => m.group === 'stage' || !m.group);
                    const budgetInfo =
                      renderQuality === 'auto' ? null : QUALITY_BUDGETS[renderQuality];
                    return (
                      <div className="space-y-3">
                        {/* Quality Tier Selector */}
                        <div className="rounded-lg border border-[#222A39] bg-[#0A0E16] p-2">
                          <div className="mb-1.5 flex items-center justify-between px-0.5">
                            <span className="text-[11px] font-semibold text-[#E2E8F0]">Engine Quality</span>
                            <span className="font-mono text-[10px] tabular-nums text-[#7E8A9E]">
                              {budgetInfo
                                ? `${(budgetInfo.threePoints / 1000).toFixed(1)}k★ 3D · ${budgetInfo.galaxyCount}★ · ${budgetInfo.rigidBodies}b`
                                : 'Adapts to hardware'}
                            </span>
                          </div>
                          <div className="grid grid-cols-5 gap-1">
                            {QUALITY_ORDER.map((q) => {
                              const selected = renderQuality === q;
                              return (
                                <button
                                  key={q}
                                  type="button"
                                  onClick={() => setRenderQuality(q)}
                                  style={selected ? { borderColor: accentHex, backgroundColor: `${accentHex}24` } : undefined}
                                  className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                                    selected
                                      ? 'text-white'
                                      : 'border-[#232B3A] bg-[#121722] text-[#8B97AA] hover:text-white'
                                  }`}
                                >
                                  {formatQualityLabel(q)}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* 3D WebGL Scenes (Three.js) */}
                        <div>
                          <div className="mb-1.5 flex items-center justify-between px-1">
                            <span className="text-xs font-semibold text-[#F1F5F9]">3D WebGL Stage</span>
                            <span className="text-[11px] text-[#7E8A9E]">Three.js + GLSL shaders</span>
                          </div>
                          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
                            {threeModes.map((mode) => {
                              const active = visualMode === mode.id;
                              return (
                                <button
                                  key={mode.id}
                                  type="button"
                                  onClick={() => {
                                    setVisualMode(mode.id);
                                    close();
                                  }}
                                  style={{
                                    borderColor: active ? `${accentHex}99` : undefined,
                                    backgroundColor: active ? `${accentHex}1A` : undefined,
                                  }}
                                  className="flex flex-col items-start gap-0.5 rounded-lg border border-[#232B3A] bg-[#121722] px-2.5 py-2 text-left transition-colors hover:border-[#3D4A63] hover:bg-[#171E2C]"
                                >
                                  <div className="flex w-full items-center justify-between gap-1">
                                    <span className="text-xs font-semibold text-[#F1F5F9] whitespace-nowrap">{mode.label}</span>
                                    {active && (
                                      <Check className="h-3.5 w-3.5 shrink-0" style={{ color: accentHex }} aria-hidden="true" />
                                    )}
                                  </div>
                                  <span className="line-clamp-2 text-[10px] leading-tight text-[#8B97AA]">
                                    {mode.description}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* Physics & Geometry Simulation Engines */}
                        <div>
                          <div className="mb-1.5 flex items-center justify-between px-1">
                            <span className="text-xs font-semibold text-[#F1F5F9]">Physics &amp; Geometry Engines</span>
                            <span className="text-[11px] text-[#7E8A9E]">4 real-time solvers</span>
                          </div>
                          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                            {engineModes.map((mode) => {
                              const active = visualMode === mode.id;
                              return (
                                <button
                                  key={mode.id}
                                  type="button"
                                  onClick={() => {
                                    setVisualMode(mode.id);
                                    close();
                                  }}
                                  style={{
                                    borderColor: active ? `${accentHex}99` : undefined,
                                    backgroundColor: active ? `${accentHex}1A` : undefined,
                                  }}
                                  className="flex flex-col items-start gap-0.5 rounded-lg border border-[#232B3A] bg-[#121722] px-3 py-2 text-left transition-colors hover:border-[#3D4A63] hover:bg-[#171E2C]"
                                >
                                  <div className="flex w-full items-center justify-between gap-2">
                                    <span className="text-xs font-semibold text-[#F1F5F9]">{mode.label}</span>
                                    {active ? (
                                      <Check className="h-3.5 w-3.5 shrink-0" style={{ color: accentHex }} aria-hidden="true" />
                                    ) : (
                                      mode.inspiredBy && (
                                        <span className="font-mono text-[10px] text-[#64748B] shrink-0">{mode.inspiredBy}</span>
                                      )
                                    )}
                                  </div>
                                  <span className="line-clamp-1 text-[11px] text-[#8B97AA]">
                                    {mode.description}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* Classic Stage Renderers */}
                        <div>
                          <div className="mb-1.5 flex items-center justify-between px-1">
                            <span className="text-xs font-semibold text-[#F1F5F9]">Stage Visual Modes</span>
                            <span className="text-[11px] text-[#7E8A9E]">8 reactive layers</span>
                          </div>
                          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                            {stageModes.map((mode) => {
                              const active = visualMode === mode.id;
                              return (
                                <button
                                  key={mode.id}
                                  type="button"
                                  onClick={() => {
                                    setVisualMode(mode.id);
                                    close();
                                  }}
                                  style={{
                                    borderColor: active ? `${accentHex}99` : undefined,
                                    backgroundColor: active ? `${accentHex}1A` : undefined,
                                  }}
                                  className="flex flex-col items-start gap-0.5 rounded-lg border border-[#232B3A] bg-[#121722] px-3 py-2 text-left transition-colors hover:border-[#3D4A63] hover:bg-[#171E2C]"
                                >
                                  <div className="flex w-full items-center justify-between gap-2">
                                    <span className="text-xs font-semibold text-[#F1F5F9]">
                                      {mode.id === 'oscilloscope' ? 'Scope' : mode.label}
                                    </span>
                                    {active && (
                                      <Check className="h-3.5 w-3.5 shrink-0" style={{ color: accentHex }} aria-hidden="true" />
                                    )}
                                  </div>
                                  <span className="line-clamp-1 text-[11px] text-[#8B97AA]">
                                    {mode.description}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    );
                  }}
                </DropPanel>

                {/* Sounds Drop Panel (all 4 banks in one unified skin) */}
                <DropPanel
                  id="sounds-drop"
                  label="Sounds"
                  valueLabel={activeProfile.name}
                  accentHex={isPureVoiceActive ? activeProfile.accentHex : accentHex}
                  icon={<Music2 className="h-3.5 w-3.5" aria-hidden="true" />}
                  panelWidthClass="w-[min(92vw,470px)]"
                >
                  {(close) => {
                    const bankTabs: Array<{ id: PadBank; label: string }> = [
                      { id: 'A', label: 'Industrial A' },
                      { id: 'B', label: 'Industrial B' },
                      { id: 'S', label: 'Sacred Pure' },
                      { id: 'C', label: 'Chakras Hz' },
                    ];
                    const items =
                      soundPanelBank === 'S'
                        ? SACRED_COUNTER_PROFILES
                        : soundPanelBank === 'C'
                        ? CHAKRA_HZ_PROFILES
                        : SOUND_PROFILES.slice(soundPanelBank === 'A' ? 0 : 8, soundPanelBank === 'A' ? 8 : 16);

                    return (
                      <div>
                        <div className="mb-2.5 flex items-center gap-1 rounded-lg border border-[#222A39] bg-[#0A0E16] p-1 overflow-x-auto">
                          {bankTabs.map((tab) => {
                            const selectedTab = soundPanelBank === tab.id;
                            return (
                              <button
                                key={tab.id}
                                type="button"
                                onClick={() => setSoundPanelBank(tab.id)}
                                className={`flex-1 rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                                  selectedTab
                                    ? 'bg-[#1F2737] text-white'
                                    : 'text-[#8B97AA] hover:text-[#E2E8F0]'
                                }`}
                              >
                                {tab.label}
                              </button>
                            );
                          })}
                        </div>
                        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                          {items.map((item) => {
                            const active = activeProfileId === item.id;
                            const isPureItem = isPureHarmonicProfileId(item.id);
                            return (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => {
                                  handleSelectSoundFromPanel(soundPanelBank, item.id);
                                  close();
                                }}
                                style={{
                                  borderColor: active ? item.accentHex : undefined,
                                  backgroundColor: active ? `${item.accentHex}1C` : undefined,
                                }}
                                className="flex flex-col items-start gap-0.5 rounded-lg border border-[#232B3A] bg-[#121722] px-3 py-2 text-left transition-colors hover:border-[#3D4A63] hover:bg-[#171E2C]"
                              >
                                <div className="flex w-full items-center justify-between gap-2">
                                  <span className="truncate text-xs font-semibold text-[#F1F5F9]">
                                    {item.name}
                                  </span>
                                  <span
                                    className="font-mono text-[10px] tabular-nums shrink-0"
                                    style={{ color: item.accentHex }}
                                  >
                                    {isPureItem
                                      ? `${(item as AnyPureProfile).frequencyHz} Hz`
                                      : `Pad ${item.padIndex + 1}`}
                                  </span>
                                </div>
                                <span className="truncate text-[11px] text-[#8B97AA]">
                                  {'counterToName' in item
                                    ? `Counter to ${item.counterToName}`
                                    : item.category}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  }}
                </DropPanel>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <SpotlightButton
                  onClick={() => setTuning((t) => (t === 432 ? 440 : 432))}
                  title="Toggle harmonic tuning reference (432 Hz universal vs 440 Hz standard)"
                  accentHex={accentHex}
                  className="h-9 font-mono tabular-nums"
                >
                  {tuning} Hz
                </SpotlightButton>

                {/* ReactBits-inspired circular performance buttons */}
                <div className="flex items-center gap-1.5">
                  <CircleActionButton
                    label="Randomize maximum chaos"
                    title="Max Chaos (Space)"
                    accentHex="#E52521"
                    onClick={handleRandomizeChaos}
                  >
                    <Shuffle className="h-3.5 w-3.5" aria-hidden="true" />
                  </CircleActionButton>
                  <CircleActionButton
                    label="Shift to calm state"
                    title="Calm State (C)"
                    accentHex="#4F9CF9"
                    onClick={handleShiftCalm}
                  >
                    <Wind className="h-3.5 w-3.5" aria-hidden="true" />
                  </CircleActionButton>
                  <CircleActionButton
                    label={autoDrift ? 'Disable auto-drift' : 'Enable auto-drift'}
                    title={autoDrift ? 'Auto-Drift On' : 'Auto-Drift Off'}
                    aria-pressed={autoDrift}
                    active={autoDrift}
                    accentHex={accentHex}
                    onClick={() => setAutoDrift((d) => !d)}
                  >
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  </CircleActionButton>
                  <CircleActionButton
                    label="Stop all playing sounds"
                    title="Panic Stop"
                    accentHex="#E52521"
                    onClick={handlePanicStop}
                  >
                    <Square className="h-3.5 w-3.5" aria-hidden="true" />
                  </CircleActionButton>
                </div>

                <SpotlightButton
                  onClick={() => {
                    if (midi.devices.length > 0) {
                      setView('midi');
                    } else {
                      void midi.connectMidi();
                    }
                  }}
                  active={midi.devices.length > 0}
                  accentHex={
                    midi.devices.length > 0
                      ? '#22C55E'
                      : midi.accessState === 'blocked-iframe' || midi.accessState === 'denied'
                      ? '#E52521'
                      : accentHex
                  }
                  className="h-9"
                >
                  <Usb className="h-3.5 w-3.5" aria-hidden="true" />
                  {midi.devices.length > 0
                    ? `MIDI: ${midi.devices[0].name}`
                    : midi.accessState === 'connected'
                    ? 'MIDI Ready (0)'
                    : 'Connect MIDI'}
                </SpotlightButton>
              </div>
            </div>

            {/* Inline actionable alert only when MIDI is blocked or receives input while audio is locked */}
            {(midi.accessState === 'blocked-iframe' ||
              midi.accessState === 'denied' ||
              (midi.lastActivity && !audioEnabled)) && (
              <div
                role="status"
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#30394A] bg-[#131720] px-3.5 py-2 text-xs text-[#E2E8F0]"
              >
                <span>
                  {midi.accessState === 'blocked-iframe'
                    ? 'USB MIDI is blocked inside this preview iframe. Open the app URL directly in a new Chrome or Edge tab to connect your Akai MPK Mini Mk3.'
                    : midi.accessState === 'denied'
                    ? `MIDI access error: ${midi.errorDetail || 'Permission denied in browser settings.'}`
                    : `MIDI signal detected (${midi.lastActivity}) — click Enable Audio to unlock sound.`}
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  {midi.lastActivity && !audioEnabled && (
                    <button
                      type="button"
                      onClick={() => void handleToggleAudioButton()}
                      className="rounded-md px-2.5 py-1 text-xs font-semibold text-white whitespace-nowrap"
                      style={{ backgroundColor: accentHex }}
                    >
                      Enable Audio
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setView('midi')}
                    className="rounded-md border border-[#30394A] px-2.5 py-1 text-xs font-medium text-[#CBD5E1] hover:text-white whitespace-nowrap"
                  >
                    MIDI Settings
                  </button>
                </div>
              </div>
            )}

            {/* Audio-Reactive Visual Stage */}
            <ReactiveCanvasStage
              visualMode={visualMode}
              realm="industrial"
              params={params}
              valence={valence}
              activeProfile={activeProfile}
              activeNotes={activeNotesArray}
              lastNote={lastNote}
              octave={octave}
              tuning={tuning}
              joyX={joyX}
              joyY={joyY}
              pulseEvent={pulseEvent}
              audioEnabled={audioEnabled && !muted}
              fullscreen={stageFullscreen}
              hudHidden={hudHidden}
              quality={renderQuality}
              onToggleFullscreen={toggleFullscreen}
              onToggleHud={() => setHudHidden((v) => !v)}
              onCycleQuality={cycleQuality}
              onSelectQuality={setRenderQuality}
              onSelectVisualMode={setVisualMode}
              onTriggerChaos={handleRandomizeChaos}
              onShiftCalm={handleShiftCalm}
            />

            {/* Authentic Interactive Akai MPK Mini Mk3 Hardware Deck (Basic Skin) */}
            <MpkMiniDeck
              realm="industrial"
              params={params}
              valence={valence}
              activeProfile={activeProfile}
              padBank={padBank}
              knobBank={knobBank}
              octave={octave}
              tuning={tuning}
              activeNotes={activeNotes}
              activePadIndex={activePadIndex}
              lastNote={lastNote}
              arpMode={arpMode}
              bpm={bpm}
              fullLevel={fullLevel}
              noteRepeat={noteRepeat}
              sustain={sustain}
              joyX={joyX}
              joyY={joyY}
              joyLatched={joyLatched}
              lastMidiActivity={midi.lastActivity}
              onSelectProfile={(id) => handleSelectProfile(id, false)}
              onPadTrigger={triggerPad}
              onNoteDown={handleNoteDown}
              onNoteUp={handleNoteUp}
              onParamChange={handleParamChange}
              onTogglePadBank={() =>
                setPadBank((b) =>
                  b === 'A' ? 'B' : b === 'B' ? 'S' : b === 'S' ? 'C' : 'A'
                )
              }
              onToggleKnobBank={() => setKnobBank((b) => (b === 1 ? 2 : 1))}
              onOctaveChange={(delta) => setOctave((o) => Math.max(1, Math.min(5, o + delta)))}
              onCycleArp={() =>
                setArpMode((cur) => ARP_CYCLE[(ARP_CYCLE.indexOf(cur) + 1) % ARP_CYCLE.length])
              }
              onTapTempo={handleTapTempo}
              onToggleFullLevel={() => setFullLevel((v) => !v)}
              onToggleNoteRepeat={() => setNoteRepeat((v) => !v)}
              onToggleSustain={handleToggleSustain}
              onJoystickChange={(x, y) => {
                setJoyX(x);
                setJoyY(y);
              }}
              onToggleJoyLatch={() => setJoyLatched((v) => !v)}
            />
          </>
        )}

        {view === 'patches' && (
          <PatchLabView
            activeProfile={activeProfile}
            params={params}
            savedPatches={savedPatches}
            onSelectAndAudition={(id) => handleSelectProfile(id, true)}
            onParamChange={handleParamChange}
            onRandomizeChaos={handleRandomizeChaos}
            onShiftCalm={handleShiftCalm}
            onSavePatch={handleSavePatch}
            onLoadPatch={handleLoadPatch}
            onDeletePatch={handleDeletePatch}
          />
        )}

        {view === 'emotion' && (
          <div className="space-y-5">
            <ReactiveCanvasStage
              visualMode={visualMode}
              realm="industrial"
              params={params}
              valence={valence}
              activeProfile={activeProfile}
              activeNotes={activeNotesArray}
              lastNote={lastNote}
              octave={octave}
              tuning={tuning}
              joyX={joyX}
              joyY={joyY}
              pulseEvent={pulseEvent}
              audioEnabled={audioEnabled && !muted}
              compact
            />
            <EmotionFieldView
              params={params}
              valence={valence}
              visualMode={visualMode}
              autoDrift={autoDrift}
              ambientDrone={ambientDrone}
              onFieldChange={(nextChaos, nextValence) => {
                setAutoDrift(false);
                setValence(nextValence);
                setParams((prev) => ({
                  ...prev,
                  chaos: nextChaos,
                  tapeTear: lerp(prev.tapeTear, nextChaos * 0.92, 0.45),
                  filth: lerp(prev.filth, 0.1 + nextChaos * 0.85, 0.4),
                  misfire: lerp(prev.misfire, nextChaos * 0.9, 0.4),
                  flutter: lerp(prev.flutter, 0.12 + nextChaos * 0.78, 0.4),
                }));
              }}
              onSelectVisualMode={setVisualMode}
              onApplyPreset={(preset) => {
                setAutoDrift(false);
                handleApplyEmotionPreset(preset);
              }}
              onToggleAutoDrift={() => setAutoDrift((v) => !v)}
              onToggleAmbientDrone={() => {
                void ensureAudio().then(() => {
                  setMuted(false);
                  setAmbientDrone((v) => !v);
                });
              }}
            />
          </div>
        )}

        {view === 'midi' && (
          <MidiMapView
            supported={midi.supported}
            accessState={midi.accessState}
            errorDetail={midi.errorDetail}
            inIframe={midi.inIframe}
            devices={midi.devices}
            mapping={midi.mapping}
            learningParam={midi.learningParam}
            learningPad={midi.learningPad}
            midiLog={midi.midiLog}
            chaos={params.chaos}
            audioEnabled={audioEnabled && !muted}
            onEnableAudio={() => void handleToggleAudioButton()}
            onConnectMidi={() => void midi.connectMidi()}
            onSetKnobMode={midi.setKnobMode}
            onStartLearnParam={midi.setLearningParam}
            onStartLearnPad={midi.setLearningPad}
            onResetMapping={midi.resetMapping}
            onClearLog={midi.clearLog}
          />
        )}
      </main>

      <footer className="mx-auto flex max-w-[1340px] flex-wrap items-center justify-between gap-2 border-t border-[#1A202B] px-4 py-2.5 text-xs text-[#64748B] md:px-6">
        <span>Ferroline · Procedural Web Audio &amp; Web MIDI instrument for Akai MPK Mini Mk3</span>
        <span>
          {emotion.label} · {midi.devices.length > 0 ? midi.devices[0].name : 'Keyboard / Touch ready'}
        </span>
      </footer>
    </div>
  );
}
