import { Usb, RotateCcw } from 'lucide-react';
import {
  type KnobMeta,
  KNOB_DEFINITIONS,
  SOUND_PROFILES,
  computeChaosAccentHex,
} from '../audio/soundProfiles';
import type { MidiMappingConfig } from '../audio/midiMapping';
import type { MidiAccessState, MidiDeviceSummary, MidiLogEntry } from '../hooks/useWebMidi';

interface MidiMapViewProps {
  supported: boolean;
  accessState: MidiAccessState;
  errorDetail: string;
  inIframe: boolean;
  devices: MidiDeviceSummary[];
  mapping: MidiMappingConfig;
  learningParam: string | null;
  learningPad: number | null;
  midiLog: MidiLogEntry[];
  chaos: number;
  audioEnabled: boolean;
  onEnableAudio: () => void;
  onConnectMidi: () => void;
  onSetKnobMode: (mode: 'absolute' | 'relative') => void;
  onStartLearnParam: (param: KnobMeta['key'] | null) => void;
  onStartLearnPad: (padIndex: number | null) => void;
  onResetMapping: () => void;
  onClearLog: () => void;
}

export function MidiMapView({
  supported,
  accessState,
  errorDetail,
  inIframe,
  devices,
  mapping,
  learningParam,
  learningPad,
  midiLog,
  chaos,
  audioEnabled,
  onEnableAudio,
  onConnectMidi,
  onSetKnobMode,
  onStartLearnParam,
  onStartLearnPad,
  onResetMapping,
  onClearLog,
}: MidiMapViewProps) {
  const accentHex = computeChaosAccentHex(chaos);

  const padNoteLookup = new Map<number, number>();
  for (const [noteStr, padIdx] of Object.entries(mapping.padNotes)) {
    padNoteLookup.set(padIdx, Number(noteStr));
  }

  return (
    <div className="space-y-6">
      {/* Connection Header */}
      <section className="space-y-4 rounded-xl border border-[#232A36] bg-[#11141A] p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0 flex-1">
            <h2 className="text-gradient-title font-display text-2xl font-semibold">
              Akai MPK Mini Mk3 &amp; Web MIDI
            </h2>
            <p className="mt-1 text-sm text-[#94A3B8]">
              Use Chrome or Edge over HTTPS with your MPK Mini Mk3 plugged in directly. Pads on Ch 10 (notes 36–51) automatically play your active bank (Sacred/Chakra or Industrial A/B) while Ch 1 keys (C3–C5) stay strictly melodic.
            </p>
            <div className="mt-2 font-mono text-xs text-[#CBD5E1]">
              {accessState === 'unsupported'
                ? 'Web MIDI is not available in this browser. Open this app in Chrome or Edge.'
                : accessState === 'blocked-iframe'
                ? 'Blocked by embedded preview frame permissions policy. Open this app URL in its own browser tab.'
                : accessState === 'denied'
                ? `MIDI access failed: ${errorDetail || 'Permission denied in browser settings.'}`
                : devices.length > 0
                ? `Connected: ${devices.map((d) => `${d.name} (${d.connection})`).join(', ')}`
                : accessState === 'connected'
                ? 'MIDI active — no USB controller detected yet. Replug your MPK Mini Mk3 and press Rescan MIDI.'
                : 'Click Connect MIDI to request browser permission and scan for your Akai MPK Mini Mk3.'}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onConnectMidi}
              disabled={!supported}
              className="inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold text-white disabled:opacity-45 whitespace-nowrap"
              style={{ backgroundColor: accentHex }}
            >
              <Usb className="h-3.5 w-3.5" aria-hidden="true" />
              {accessState === 'connected' ? 'Rescan MIDI' : 'Connect MIDI'}
            </button>
            <button
              type="button"
              onClick={onResetMapping}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#2E3747] bg-[#161A22] px-3.5 py-2 text-xs font-medium text-[#E2E8F0] hover:bg-[#1E2430] whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Factory Defaults
            </button>
          </div>
        </div>

        {/* Actionable hardware checklists when troubleshooting */}
        {(accessState === 'blocked-iframe' || accessState === 'denied' || inIframe || !audioEnabled) && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#202632] pt-3 text-xs text-[#CBD5E1]">
            <div className="space-y-1">
              {accessState === 'blocked-iframe' && (
                <p className="text-[#FCA5A5]">
                  Browser previews inside an iframe block USB MIDI. Open the app&apos;s standalone URL in a separate Chrome or Edge tab.
                </p>
              )}
              {inIframe && accessState !== 'blocked-iframe' && (
                <p className="text-[#FCD34D]">
                  If clicking Connect MIDI fails inside this preview frame, open the standalone app URL in a new Chrome or Edge tab.
                </p>
              )}
              {!audioEnabled && (
                <p className="text-[#93C5FD]">
                  Hardware MIDI notes cannot unlock browser audio by themselves — click Enable Audio once so you hear your keyboard.
                </p>
              )}
            </div>
            {!audioEnabled && (
              <button
                type="button"
                onClick={onEnableAudio}
                className="rounded-lg border border-[#3B82F6]/50 bg-[#3B82F6]/20 px-3 py-1.5 text-xs font-medium text-[#DBEAFE] hover:bg-[#3B82F6]/30 whitespace-nowrap"
              >
                Enable Audio Now
              </button>
            )}
          </div>
        )}

        {/* Knob Encoder Mode Toggle (MPK Mini Mk3 Prog vs DAW Mode) */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#202632] pt-3">
          <div className="text-xs text-[#94A3B8]">
            Encoder mode — switch to <strong className="text-[#E2E8F0]">Relative (DAW)</strong> if your MPK Mini Mk3 knobs jump between 0% and 100%
          </div>
          <div className="flex items-center gap-1 rounded-lg border border-[#282F3C] bg-[#0B0E13] p-0.5">
            <button
              type="button"
              onClick={() => onSetKnobMode('absolute')}
              className={`rounded-md px-3 py-1 text-xs font-medium whitespace-nowrap ${
                mapping.knobMode === 'absolute' ? 'bg-[#1F2633] text-white' : 'text-[#8B97AA] hover:text-[#E2E8F0]'
              }`}
            >
              Absolute (0–127)
            </button>
            <button
              type="button"
              onClick={() => onSetKnobMode('relative')}
              className={`rounded-md px-3 py-1 text-xs font-medium whitespace-nowrap ${
                mapping.knobMode === 'relative' ? 'bg-[#1F2633] text-white' : 'text-[#8B97AA] hover:text-[#E2E8F0]'
              }`}
            >
              Relative (DAW)
            </button>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Rotary CC Mapping Table */}
        <section className="rounded-xl border border-[#232A36] bg-[#11141A] p-5">
          <h3 className="font-display text-lg font-semibold text-[#F1F5F9]">Rotary Knobs (CC)</h3>
          <p className="mt-1 text-xs text-[#94A3B8]">
            Click Learn and twist any hardware encoder on your MPK Mini Mk3.
          </p>

          <div className="mt-4 divide-y divide-[#202632]">
            {KNOB_DEFINITIONS.map((knob) => {
              const cc = mapping.knobCC[knob.key] ?? knob.cc;
              const isLearning = learningParam === knob.key;
              return (
                <div key={knob.key} className="flex items-center justify-between py-2.5 text-sm">
                  <div>
                    <div className="font-medium text-[#E2E8F0]">{knob.label}</div>
                    <div className="font-mono text-[11px] tabular-nums text-[#7E8A9E]">
                      Bank {knob.bank} · CC {cc}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onStartLearnParam(isLearning ? null : knob.key)}
                    className={`rounded-md border px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                      isLearning
                        ? 'border-transparent text-white'
                        : 'border-[#2E3747] bg-[#161A22] text-[#CBD5E1] hover:bg-[#1E2430]'
                    }`}
                    style={isLearning ? { backgroundColor: accentHex } : undefined}
                  >
                    {isLearning ? 'Twist knob…' : 'Learn'}
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        {/* Pad Note Mapping Table */}
        <section className="rounded-xl border border-[#232A36] bg-[#11141A] p-5">
          <h3 className="font-display text-lg font-semibold text-[#F1F5F9]">MPC Pads (Notes)</h3>
          <p className="mt-1 text-xs text-[#94A3B8]">
            Bank A defaults to notes 36–43; Bank B to notes 44–51.
          </p>

          <div className="mt-4 divide-y divide-[#202632]">
            {SOUND_PROFILES.map((profile) => {
              const note = padNoteLookup.get(profile.padIndex);
              const isLearning = learningPad === profile.padIndex;
              return (
                <div key={profile.id} className="flex items-center justify-between py-2.5 text-sm">
                  <div>
                    <div className="font-medium text-[#E2E8F0]">{profile.name}</div>
                    <div className="font-mono text-[11px] tabular-nums text-[#7E8A9E]">
                      Pad {profile.padIndex + 1} · Note {note ?? '—'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onStartLearnPad(isLearning ? null : profile.padIndex)}
                    className={`rounded-md border px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                      isLearning
                        ? 'border-transparent text-white'
                        : 'border-[#2E3747] bg-[#161A22] text-[#CBD5E1] hover:bg-[#1E2430]'
                    }`}
                    style={isLearning ? { backgroundColor: accentHex } : undefined}
                  >
                    {isLearning ? 'Hit pad…' : 'Learn'}
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        {/* Live MIDI Monitor & QWERTY Legend */}
        <div className="flex flex-col gap-6">
          <section className="rounded-xl border border-[#232A36] bg-[#11141A] p-5">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-[#F1F5F9]">Live MIDI Input</h3>
              {midiLog.length > 0 && (
                <button
                  type="button"
                  onClick={onClearLog}
                  className="text-xs text-[#94A3B8] hover:text-white"
                >
                  Clear
                </button>
              )}
            </div>
            <div className="mt-3 max-h-[280px] overflow-y-auto divide-y divide-[#1E2430] font-mono text-[11px]">
              {midiLog.length === 0 ? (
                <p className="py-4 text-xs font-sans text-[#7E8A9E]">
                  No incoming hardware MIDI messages yet.
                </p>
              ) : (
                midiLog.map((entry) => (
                  <div key={entry.id} className="flex items-center justify-between gap-2 py-2">
                    <div className="min-w-0">
                      <div className="truncate text-[#E2E8F0]">{entry.summary}</div>
                      <div className="truncate text-[#64748B]">{entry.device}</div>
                    </div>
                    <span className="text-[#7E8A9E] shrink-0 tabular-nums">{entry.time}</span>
                  </div>
                ))
              )}
            </div>
          </section>

          <section className="rounded-xl border border-[#232A36] bg-[#11141A] p-5">
            <h3 className="font-display text-lg font-semibold text-[#F1F5F9]">Computer Keys</h3>
            <div className="mt-3 space-y-2 text-xs text-[#94A3B8]">
              <div className="flex justify-between gap-2">
                <span>White keys (C–F)</span>
                <span className="font-mono text-[#E2E8F0]">A S D F G H J K L ; &apos;</span>
              </div>
              <div className="flex justify-between gap-2">
                <span>Black keys</span>
                <span className="font-mono text-[#E2E8F0]">W E T Y U O P</span>
              </div>
              <div className="flex justify-between gap-2">
                <span>Bank A pads</span>
                <span className="font-mono text-[#E2E8F0]">1 – 8</span>
              </div>
              <div className="flex justify-between gap-2">
                <span>Octave down / up</span>
                <span className="font-mono text-[#E2E8F0]">Z / X</span>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
