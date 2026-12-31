import { useMemo, useRef, useState } from 'react';
import {
  type ArpMode,
  type SoundProfile,
  type SynthParams,
  KNOB_DEFINITIONS,
  SOUND_PROFILES,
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
  SACRED_COUNTER_PROFILES,
  SACRED_KNOB_LABELS,
  isPureHarmonicProfileId,
  midiToFreqWithTuning,
} from '../audio/chakraBank';
import type { AnySoundProfileId } from '../audio/synthEngine';
import { getMidiNoteLayout } from '../audio/midiMapping';
import { JoystickControl } from './JoystickControl';
import { RotaryKnob } from './RotaryKnob';
import { ScrambleText } from './ScrambleText';

interface MpkMiniDeckProps {
  realm?: 'industrial' | 'sacred';
  params: SynthParams;
  valence: number;
  activeProfile: SoundProfile | ChakraProfile | SacredProfile;
  padBank: 'A' | 'B' | 'C' | 'S';
  knobBank: 1 | 2;
  octave: number;
  tuning: TuningReference;
  activeNotes: Set<number>;
  activePadIndex: number | null;
  lastNote: number;
  arpMode: ArpMode;
  bpm: number;
  fullLevel: boolean;
  noteRepeat: boolean;
  sustain: boolean;
  joyX: number;
  joyY: number;
  joyLatched: boolean;
  lastMidiActivity?: string;
  onSelectProfile: (id: AnySoundProfileId) => void;
  onPadTrigger: (padIndex: number, velocity: number) => void;
  onNoteDown: (midi: number, velocity?: number) => void;
  onNoteUp: (midi: number) => void;
  onParamChange: (key: keyof SynthParams, value: number) => void;
  onTogglePadBank: () => void;
  onToggleKnobBank: () => void;
  onOctaveChange: (delta: number) => void;
  onCycleArp: () => void;
  onTapTempo: () => void;
  onToggleFullLevel: () => void;
  onToggleNoteRepeat: () => void;
  onToggleSustain: () => void;
  onJoystickChange: (x: number, y: number) => void;
  onToggleJoyLatch: () => void;
}

export function MpkMiniDeck({
  realm = 'industrial',
  params,
  valence,
  activeProfile,
  padBank,
  knobBank,
  octave,
  tuning,
  activeNotes,
  activePadIndex,
  lastNote,
  arpMode,
  bpm,
  fullLevel,
  noteRepeat,
  sustain,
  joyX,
  joyY,
  joyLatched,
  lastMidiActivity,
  onSelectProfile,
  onPadTrigger,
  onNoteDown,
  onNoteUp,
  onParamChange,
  onTogglePadBank,
  onToggleKnobBank,
  onOctaveChange,
  onCycleArp,
  onTapTempo,
  onToggleFullLevel,
  onToggleNoteRepeat,
  onToggleSustain,
  onJoystickChange,
  onToggleJoyLatch,
}: MpkMiniDeckProps) {
  const [oledInfo, setOledInfo] = useState<string>('');
  const [spotlight, setSpotlight] = useState({ x: 50, y: 20, active: false });
  const deckRef = useRef<HTMLDivElement | null>(null);

  const emotion = getEmotionState(params.chaos, valence);
  const isPureVoice = isPureHarmonicProfileId(activeProfile.id);
  const isSacred = realm === 'sacred';
  const accentHex = isSacred
    ? '#E6C267'
    : isPureVoice
    ? activeProfile.accentHex
    : computeChaosAccentHex(params.chaos);
  const isCalm = isSacred || isPureVoice || emotion.tier === 'calm';

  const visiblePads = useMemo<Array<SoundProfile | ChakraProfile | SacredProfile>>(() => {
    if (padBank === 'S') return SACRED_COUNTER_PROFILES;
    if (padBank === 'C') return CHAKRA_HZ_PROFILES;
    const start = padBank === 'A' ? 0 : 8;
    return SOUND_PROFILES.slice(start, start + 8);
  }, [padBank]);

  const visibleKnobs = useMemo(
    () => KNOB_DEFINITIONS.filter((k) => k.bank === knobBank),
    [knobBank]
  );

  const keyLayout = useMemo(() => getMidiNoteLayout(octave), [octave]);
  const whiteKeys = useMemo(() => keyLayout.filter((k) => !k.isBlack), [keyLayout]);
  const blackKeys = useMemo(() => keyLayout.filter((k) => k.isBlack), [keyLayout]);
  const whiteCount = whiteKeys.length; // 15

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = deckRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    setSpotlight({
      x: ((e.clientX - rect.left) / rect.width) * 100,
      y: ((e.clientY - rect.top) / rect.height) * 100,
      active: true,
    });
  };

  return (
    <section
      ref={deckRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={() => setSpotlight((prev) => ({ ...prev, active: false }))}
      aria-label={isSacred ? 'Sacred Harmonic Controller Deck' : 'Akai MPK Mini Mk3 Controller Deck'}
      className={`relative overflow-hidden rounded-2xl border p-3.5 transition-colors duration-500 ${
        isSacred
          ? 'sacred-chassis border-[#E6C267]/45 shadow-[0_24px_60px_rgba(0,0,0,0.65),0_0_40px_rgba(230,194,103,0.12)]'
          : 'chassis-grain border-[#282F3C] bg-[#11141A] shadow-[0_24px_60px_rgba(0,0,0,0.65)]'
      }`}
    >
      {/* Subtle FancyComponents-style magnetic cursor sheen */}
      <div
        className="pointer-events-none absolute inset-0 transition-opacity duration-300"
        style={{
          opacity: spotlight.active ? 1 : 0,
          background: `radial-gradient(460px circle at ${spotlight.x}% ${spotlight.y}%, ${accentHex}16, transparent 70%)`,
        }}
      />

      {/* Red Akai side cheek trim lines */}
      <div
        className="pointer-events-none absolute inset-y-4 left-0 w-[3px] rounded-r-full transition-colors duration-500"
        style={{ backgroundColor: accentHex }}
      />
      <div
        className="pointer-events-none absolute inset-y-4 right-0 w-[3px] rounded-l-full transition-colors duration-500"
        style={{ backgroundColor: accentHex }}
      />

      {/* Upper Hardware Control Strip */}
      <div className="relative z-10 grid grid-cols-1 gap-4 lg:grid-cols-[192px_1.2fr_1fr] lg:items-stretch">
        {/* Left Column: Thumbstick + Performance Buttons */}
        <div className="flex h-full flex-col items-center justify-between gap-2 rounded-xl border border-[#212733] bg-[#0E1116] p-3">
          <div className="flex w-full items-center justify-between text-[11px] font-medium text-[#8B97AA]">
            <span>Pitch / Mod</span>
            <span className="font-mono tabular-nums text-[#CBD5E1]">Oct {octave}</span>
          </div>

          <JoystickControl
            x={joyX}
            y={joyY}
            latched={joyLatched}
            accentHex={accentHex}
            pitchRangeSemitones={isSacred || isPureHarmonicProfileId(activeProfile.id) ? 2 : 12}
            onToggleLatch={onToggleJoyLatch}
            onChange={onJoystickChange}
          />

          <div className="grid w-full grid-cols-2 gap-1.5 pt-1">
            <button
              type="button"
              onClick={() => onOctaveChange(-1)}
              disabled={octave <= 1}
              className="rounded-md border border-[#282F3C] bg-[#161A22] px-2 py-1.5 text-[11px] font-medium text-[#E2E8F0] hover:bg-[#1E2430] disabled:opacity-40 whitespace-nowrap"
            >
              Oct -
            </button>
            <button
              type="button"
              onClick={() => onOctaveChange(1)}
              disabled={octave >= 5}
              className="rounded-md border border-[#282F3C] bg-[#161A22] px-2 py-1.5 text-[11px] font-medium text-[#E2E8F0] hover:bg-[#1E2430] disabled:opacity-40 whitespace-nowrap"
            >
              Oct +
            </button>
            <button
              type="button"
              onClick={onCycleArp}
              className={`rounded-md border px-2 py-1.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                arpMode !== 'off'
                  ? 'border-transparent text-white'
                  : 'border-[#282F3C] bg-[#161A22] text-[#CBD5E1] hover:bg-[#1E2430]'
              }`}
              style={arpMode !== 'off' ? { backgroundColor: accentHex } : undefined}
            >
              Arp: {arpMode}
            </button>
            <button
              type="button"
              onClick={onTapTempo}
              className="rounded-md border border-[#282F3C] bg-[#161A22] px-2 py-1.5 font-mono text-[11px] tabular-nums text-[#CBD5E1] hover:bg-[#1E2430] whitespace-nowrap"
            >
              {bpm} BPM
            </button>
            <button
              type="button"
              onClick={onToggleFullLevel}
              aria-pressed={fullLevel}
              className={`rounded-md border px-2 py-1.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                fullLevel
                  ? 'border-transparent text-white'
                  : 'border-[#282F3C] bg-[#161A22] text-[#94A3B8] hover:text-[#ECEFF4]'
              }`}
              style={fullLevel ? { backgroundColor: accentHex } : undefined}
            >
              Full Lvl
            </button>
            <button
              type="button"
              onClick={onToggleNoteRepeat}
              aria-pressed={noteRepeat}
              className={`rounded-md border px-2 py-1.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                noteRepeat
                  ? 'border-transparent text-white'
                  : 'border-[#282F3C] bg-[#161A22] text-[#94A3B8] hover:text-[#ECEFF4]'
              }`}
              style={noteRepeat ? { backgroundColor: accentHex } : undefined}
            >
              Repeat
            </button>
          </div>
        </div>

        {/* Center Column: OLED + 8 Backlit MPC Pads */}
        <div className="flex h-full flex-col justify-between gap-3">
          {/* OLED Screen + Bank Switch */}
          <div
            className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 oled-scanlines transition-colors duration-300 ${
              isSacred ? 'border-[#E6C267]/40 bg-[#08091A]' : 'border-[#232A36] bg-[#070A0D]'
            }`}
          >
            <div className="min-w-0 flex-1">
              <div
                className={`flex items-center gap-2 font-mono text-[10px] ${
                  isSacred ? 'text-[#F3D27A]' : 'text-[#7DD3FC]'
                }`}
              >
                <span>{midiToNoteName(lastNote)}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {isPureHarmonicProfileId(activeProfile.id)
                    ? `${(activeProfile as AnyPureProfile).frequencyHz} Hz`
                    : `${midiToFreqWithTuning(lastNote, tuning).toFixed(1)} Hz`}
                </span>
                <span aria-hidden="true">·</span>
                <span className="truncate text-[#94A3B8]">
                  {lastMidiActivity ||
                    oledInfo ||
                    (isSacred && 'ratioLabel' in activeProfile
                      ? activeProfile.ratioLabel
                      : emotion.label)}
                </span>
              </div>
              <div
                className={`mt-0.5 font-mono text-sm font-semibold tracking-tight ${
                  isSacred ? 'text-[#FFF7DB]' : 'text-[#E6F7FF]'
                }`}
              >
                <ScrambleText
                  text={activeProfile.name}
                  chaos={isSacred || isPureHarmonicProfileId(activeProfile.id) ? 0 : params.chaos}
                  triggerKey={activeProfile.id}
                />
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={onTogglePadBank}
                className="spotlight-btn relative overflow-hidden rounded-md border border-[#30394A] bg-[#141922] px-2.5 py-1.5 text-[11px] font-medium text-[#E2E8F0] hover:border-[#4A5975] hover:bg-[#1E2532] whitespace-nowrap"
                style={{ ['--spot-color' as string]: accentHex }}
              >
                <span className="relative z-10">
                  {padBank === 'A'
                    ? 'Pads A (1–8)'
                    : padBank === 'B'
                    ? 'Pads B (9–16)'
                    : padBank === 'S'
                    ? 'Sacred (Pure)'
                    : 'Chakras (Hz)'}
                </span>
              </button>
              <button
                type="button"
                onClick={onToggleSustain}
                aria-pressed={sustain}
                className={`rounded-md border px-2.5 py-1.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                  sustain
                    ? 'border-transparent text-white'
                    : 'border-[#30394A] bg-[#141922] text-[#94A3B8] hover:text-[#ECEFF4]'
                }`}
                style={sustain ? { backgroundColor: accentHex } : undefined}
              >
                Sustain
              </button>
            </div>
          </div>

          {/* 2 x 4 Backlit MPC Performance Pads */}
          <div className="grid grid-cols-4 gap-2.5">
            {visiblePads.map((profile, idx) => {
              const isSelected = activeProfile.id === profile.id;
              const isHit = activePadIndex === profile.padIndex;
              const isPurePad = isPureHarmonicProfileId(profile.id);
              const padColor = isPurePad ? profile.accentHex : isCalm ? '#4F9CF9' : profile.accentHex;
              return (
                <button
                  key={profile.id}
                  type="button"
                  onPointerDown={() => {
                    onSelectProfile(profile.id);
                    onPadTrigger(profile.padIndex, fullLevel ? 127 : 106);
                    setOledInfo(`Pad ${profile.padIndex + 1} · ${profile.category}`);
                  }}
                  onPointerMove={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    e.currentTarget.style.setProperty('--mx', `${e.clientX - rect.left}px`);
                    e.currentTarget.style.setProperty('--my', `${e.clientY - rect.top}px`);
                  }}
                  aria-label={`Pad ${idx + 1}: ${profile.name}`}
                  className={`spotlight-btn group relative flex h-[76px] flex-col justify-between overflow-hidden rounded-lg border p-2 text-left transition-all duration-100 select-none active:scale-[0.96] md:h-[88px] ${
                    isHit ? 'scale-[0.96]' : ''
                  }`}
                  style={{
                    ['--spot-color' as string]: padColor,
                    borderColor: isHit || isSelected ? padColor : isSacred ? 'rgba(230,194,103,0.28)' : '#2C3442',
                    backgroundColor: isHit
                      ? `${padColor}36`
                      : isSelected
                      ? isSacred
                        ? '#1B1F3F'
                        : '#191E28'
                      : isSacred
                      ? '#10132A'
                      : '#14171E',
                    boxShadow: isHit
                      ? `0 0 22px ${padColor}55, inset 0 0 12px ${padColor}40`
                      : isSelected
                      ? `inset 0 0 0 1px ${padColor}55`
                      : 'inset 0 2px 0 rgba(255,255,255,0.03), 0 4px 10px rgba(0,0,0,0.45)',
                  }}
                >
                  <div className="flex w-full items-center justify-between">
                    <span
                      className={`font-mono text-[10px] tabular-nums ${
                        isSacred ? 'text-[#F3D27A]/90' : 'text-[#7E8A9E]'
                      }`}
                    >
                      {isPurePad
                        ? `${(profile as AnyPureProfile).frequencyHz} Hz`
                        : padBank === 'A'
                        ? idx + 1
                        : idx + 9}
                    </span>
                    <span
                      className="h-1.5 w-4 rounded-full transition-opacity"
                      style={{
                        backgroundColor: padColor,
                        opacity: isHit ? 1 : isSelected ? 0.85 : 0.35,
                      }}
                    />
                  </div>
                  <div className="min-w-0">
                    <div
                      className={`truncate text-xs font-semibold ${
                        isSacred ? 'text-[#FFF7DB]' : 'text-[#F1F5F9]'
                      }`}
                    >
                      {profile.name}
                    </div>
                    <div className="truncate text-[10px] text-[#94A3B8]">
                      {'counterToName' in profile
                        ? `↔ ${profile.counterToName}`
                        : profile.category}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Column: 8 Endless Rotary Encoders (Bank 1 / Bank 2) */}
        <div className="flex h-full flex-col justify-between gap-2 rounded-xl border border-[#212733] bg-[#0E1116] p-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-[#CBD5E1]">
              {isPureVoice
                ? knobBank === 1
                  ? 'Sacred Harmonic Knobs'
                  : 'Space & Aura Knobs'
                : knobBank === 1
                ? 'Core Sculpting Knobs'
                : 'Chaos & Factory Knobs'}
            </span>
            <button
              type="button"
              onClick={onToggleKnobBank}
              className="rounded-md border border-[#2C3442] bg-[#161A22] px-2.5 py-1 text-[11px] font-medium text-[#E2E8F0] hover:bg-[#1E2430] whitespace-nowrap"
            >
              Bank {knobBank} / 2
            </button>
          </div>

          <div className="grid grid-cols-4 gap-x-2 gap-y-2.5 my-auto pt-1">
            {visibleKnobs.map((k) => {
              const sacredMeta = isPureVoice ? SACRED_KNOB_LABELS[k.key] : undefined;
              return (
                <RotaryKnob
                  key={k.key}
                  label={sacredMeta?.label ?? k.label}
                  shortLabel={sacredMeta?.shortLabel ?? k.shortLabel}
                  ccNumber={k.cc}
                  value={params[k.key]}
                  accentHex={accentHex}
                  onChange={(val) => onParamChange(k.key, val)}
                  onFocusInfo={setOledInfo}
                />
              );
            })}
          </div>
        </div>
      </div>

      {/* Lower Hardware Deck: Authentic 25-Key Gen-2 Mini Keybed */}
      <div className="relative z-10 mt-3.5 overflow-x-auto rounded-xl border border-[#232A36] bg-[#090B0F] p-2">
        <div className="relative h-[112px] min-w-[540px] select-none md:h-[122px]">
          {/* White keys row */}
          <div className="flex h-full gap-[2px]">
            {whiteKeys.map((key) => {
              const pressed = activeNotes.has(key.midi);
              return (
                <button
                  key={key.midi}
                  type="button"
                  aria-label={`Key ${key.name}`}
                  onPointerDown={(e) => {
                    e.preventDefault();
                    onNoteDown(key.midi, fullLevel ? 127 : 102);
                    setOledInfo(`${key.name} · ${midiToFreqWithTuning(key.midi, tuning).toFixed(1)} Hz`);
                  }}
                  onPointerUp={() => onNoteUp(key.midi)}
                  onPointerLeave={() => {
                    if (pressed) onNoteUp(key.midi);
                  }}
                  onPointerCancel={() => onNoteUp(key.midi)}
                  className={`relative flex flex-1 flex-col items-center justify-end rounded-b-md pb-2 transition-transform duration-75 ${
                    pressed
                      ? isSacred
                        ? 'white-key-active-sacred'
                        : isCalm
                        ? 'white-key-active-calm'
                        : 'white-key-active'
                      : isSacred
                      ? 'white-key-sacred'
                      : 'white-key'
                  }`}
                >
                  {key.keyHint && (
                    <span className="font-mono text-[10px] font-medium text-[#64748B]">
                      {key.keyHint}
                    </span>
                  )}
                  <span className="font-mono text-[9px] text-[#475569]">{key.name}</span>
                </button>
              );
            })}
          </div>

          {/* Black keys overlay positioned precisely centered on white key seams */}
          {blackKeys.map((key) => {
            const pressed = activeNotes.has(key.midi);
            const leftPercent = ((key.whiteIndex + 1) / whiteCount) * 100;
            const widthPercent = (100 / whiteCount) * 0.62;
            return (
              <button
                key={key.midi}
                type="button"
                aria-label={`Key ${key.name}`}
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onNoteDown(key.midi, fullLevel ? 127 : 108);
                  setOledInfo(`${key.name} · ${midiToFreqWithTuning(key.midi, tuning).toFixed(1)} Hz`);
                }}
                onPointerUp={(e) => {
                  e.stopPropagation();
                  onNoteUp(key.midi);
                }}
                onPointerLeave={() => {
                  if (pressed) onNoteUp(key.midi);
                }}
                onPointerCancel={() => onNoteUp(key.midi)}
                style={{
                  left: `${leftPercent}%`,
                  width: `${widthPercent}%`,
                  transform: pressed ? 'translateX(-50%) translateY(2px)' : 'translateX(-50%)',
                }}
                className={`absolute top-0 z-20 flex h-[62%] flex-col items-center justify-end rounded-b-[5px] pb-1.5 transition-transform duration-75 ${
                  pressed
                    ? isSacred
                      ? 'black-key-active-sacred'
                      : isCalm
                      ? 'black-key-active-calm'
                      : 'black-key-active'
                    : isSacred
                    ? 'black-key-sacred'
                    : 'black-key'
                }`}
              >
                {key.keyHint && (
                  <span className="font-mono text-[9px] text-[#94A3B8]">{key.keyHint}</span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Subtle footer helper line inside chassis */}
      <div className="relative z-10 mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#7E8A9E]">
        <span>
          {padBank === 'S'
            ? 'MPK Mini Mk3: Ch 1 keys (C3–C5) · Ch 10 Bank A = Sacred · Bank B = Chakras Hz · 1–8 trigger pads'
            : padBank === 'C'
            ? 'MPK Mini Mk3: Ch 1 keys (C3–C5) · Ch 10 Bank A = Chakras Hz · Bank B = Industrial B · 1–8 trigger pads'
            : "MPK Mini Mk3: Ch 1 keys (C3–C5) · Ch 10 pads A (36–43) / B (44–51) · A–' & 1–8 play"}
        </span>
        <span className="font-mono tabular-nums">
          Octave C{octave}–C{octave + 2}
        </span>
      </div>
    </section>
  );
}
