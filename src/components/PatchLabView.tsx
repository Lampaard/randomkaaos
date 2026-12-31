import { useState } from 'react';
import { Trash2, Play, Shuffle, Wind, Save } from 'lucide-react';
import {
  type SavedPatch,
  type SoundProfile,
  type SynthParams,
  KNOB_DEFINITIONS,
  SOUND_PROFILES,
  computeChaosAccentHex,
} from '../audio/soundProfiles';
import {
  type ChakraProfile,
  type SacredProfile,
  CHAKRA_HZ_PROFILES,
  SACRED_COUNTER_PROFILES,
  SACRED_KNOB_LABELS,
  getAnyProfileById,
  isPureHarmonicProfileId,
} from '../audio/chakraBank';
import type { AnySoundProfileId } from '../audio/synthEngine';

interface PatchLabViewProps {
  activeProfile: SoundProfile | ChakraProfile | SacredProfile;
  params: SynthParams;
  savedPatches: SavedPatch[];
  onSelectAndAudition: (id: AnySoundProfileId) => void;
  onParamChange: (key: keyof SynthParams, value: number) => void;
  onRandomizeChaos: () => void;
  onShiftCalm: () => void;
  onSavePatch: (name: string) => void;
  onLoadPatch: (patch: SavedPatch) => void;
  onDeletePatch: (id: string) => void;
}

export function PatchLabView({
  activeProfile,
  params,
  savedPatches,
  onSelectAndAudition,
  onParamChange,
  onRandomizeChaos,
  onShiftCalm,
  onSavePatch,
  onLoadPatch,
  onDeletePatch,
}: PatchLabViewProps) {
  const [patchName, setPatchName] = useState('');
  const [saveError, setSaveError] = useState('');
  const accentHex = computeChaosAccentHex(params.chaos);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = patchName.trim();
    if (!trimmed) {
      setSaveError('Enter a name for this patch first.');
      return;
    }
    setSaveError('');
    onSavePatch(trimmed);
    setPatchName('');
  };

  return (
    <div className="space-y-8">
      {/* Sound Engine Matrix */}
      <section aria-label="16 Bizarre Sound Engines">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3 border-b border-[#232A36] pb-3">
          <div>
            <h2 className="text-gradient-title font-display text-2xl font-semibold">
              Sixteen Noise Engines
            </h2>
            <p className="mt-1 text-sm text-[#94A3B8]">
              Click any engine to route it to the 25-key bed and audition it immediately.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onRandomizeChaos}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#30394A] bg-[#161A22] px-3.5 py-2 text-xs font-medium text-[#F1F5F9] hover:bg-[#1E2430] whitespace-nowrap"
            >
              <Shuffle className="h-3.5 w-3.5" aria-hidden="true" />
              Randomize Chaos
            </button>
            <button
              type="button"
              onClick={onShiftCalm}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#30394A] bg-[#161A22] px-3.5 py-2 text-xs font-medium text-[#F1F5F9] hover:bg-[#1E2430] whitespace-nowrap"
            >
              <Wind className="h-3.5 w-3.5" aria-hidden="true" />
              Settle to Calm
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {SOUND_PROFILES.map((profile) => {
            const active = profile.id === activeProfile.id;
            return (
              <button
                key={profile.id}
                type="button"
                onClick={() => onSelectAndAudition(profile.id)}
                className="group flex flex-col items-start gap-2 rounded-xl border p-4 text-left transition-colors duration-150"
                style={{
                  borderColor: active ? accentHex : '#232A36',
                  backgroundColor: active ? '#181C25' : '#11141A',
                }}
              >
                <div className="flex w-full items-center justify-between gap-2 text-[11px] font-mono text-[#7E8A9E]">
                  <span>
                    Bank {profile.bank} · Pad {profile.padIndex + 1}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[#CBD5E1]">
                    <Play className="h-3 w-3" aria-hidden="true" />
                    Play
                  </span>
                </div>
                <div className="font-display text-base font-semibold text-[#F1F5F9]">
                  {profile.name}
                </div>
                <div className="text-xs leading-relaxed text-[#94A3B8]">
                  {profile.description}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Sacred Counter Bank (8 Pure Symmetrical Mirrors) */}
      <section aria-label="Sacred Counter Sound Bank">
        <div className="mb-4 border-b border-[#E6C267]/30 pb-3">
          <h2 className="text-gradient-title font-display text-2xl font-semibold">
            Sacred Counter Bank · Eight Pure Mirrors
          </h2>
          <p className="mt-1 text-sm text-[#94A3B8]">
            One-to-one pure, symmetrical holy-harmony counterparts to the eight impure industrial Bank A engines.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {SACRED_COUNTER_PROFILES.map((sp) => {
            const active = sp.id === activeProfile.id;
            return (
              <button
                key={sp.id}
                type="button"
                onClick={() => onSelectAndAudition(sp.id)}
                className="flex flex-col items-start gap-2 rounded-xl border p-4 text-left transition-colors duration-150"
                style={{
                  borderColor: active ? sp.accentHex : 'rgba(230, 194, 103, 0.25)',
                  backgroundColor: active ? '#171A36' : '#0E1024',
                }}
              >
                <div className="flex w-full items-center justify-between gap-2 text-[11px] font-mono">
                  <span style={{ color: sp.accentHex }}>
                    {sp.frequencyHz} Hz · {sp.ratioLabel}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[#FDE68A]">
                    <Play className="h-3 w-3" aria-hidden="true" />
                    Play
                  </span>
                </div>
                <div className="font-display text-base font-semibold text-[#FFF7DB]">
                  {sp.name}
                </div>
                <div className="text-[11px] font-mono text-[#CBD5E1]/80">
                  Mirror of {sp.counterToName}
                </div>
                <div className="text-xs leading-relaxed text-[#94A3B8]">
                  {sp.description}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Sacred Chakra & Hertz Sound Bank (Bank C) */}
      <section aria-label="Chakra and Sacred Hertz Sound Bank">
        <div className="mb-4 border-b border-[#232A36] pb-3">
          <h2 className="text-gradient-title font-display text-2xl font-semibold">
            Sacred Chakra &amp; Hertz Bank
          </h2>
          <p className="mt-1 text-sm text-[#94A3B8]">
            Pure resonant singing-bowl and crystal harmonics tuned to exact meditation frequencies, bypassing distortion.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {CHAKRA_HZ_PROFILES.map((chakra) => {
            const active = chakra.id === activeProfile.id;
            return (
              <button
                key={chakra.id}
                type="button"
                onClick={() => onSelectAndAudition(chakra.id)}
                className="flex flex-col items-start gap-2 rounded-xl border p-4 text-left transition-colors duration-150"
                style={{
                  borderColor: active ? chakra.accentHex : '#232A36',
                  backgroundColor: active ? '#181C25' : '#11141A',
                }}
              >
                <div className="flex w-full items-center justify-between gap-2 text-[11px] font-mono text-[#7E8A9E]">
                  <span style={{ color: chakra.accentHex }}>
                    {chakra.frequencyHz} Hz · {chakra.mantra}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[#CBD5E1]">
                    <Play className="h-3 w-3" aria-hidden="true" />
                    Play
                  </span>
                </div>
                <div className="font-display text-base font-semibold text-[#F1F5F9]">
                  {chakra.name}
                </div>
                <div className="text-xs leading-relaxed text-[#94A3B8]">
                  {chakra.description}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Parameter Sculpting + Saved Patch Bank */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[1.35fr_0.9fr]">
        {/* All 16 Parameters */}
        <section aria-label="Full Parameter Matrix" className="rounded-xl border border-[#232A36] bg-[#11141A] p-5">
          <h3 className="font-display text-lg font-semibold text-[#F1F5F9]">
            Parameter Sculpting
          </h3>
          <p className="mt-1 text-xs text-[#94A3B8]">
            Fine control over all 16 rotary parameters across both MPK Mini Mk3 banks.
          </p>

          <div className="mt-5 grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2">
            {KNOB_DEFINITIONS.map((knob) => {
              const pct = Math.round(params[knob.key] * 100);
              const sacredMeta = isPureHarmonicProfileId(activeProfile.id)
                ? SACRED_KNOB_LABELS[knob.key]
                : undefined;
              return (
                <div key={knob.key} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <label htmlFor={`slider-${knob.key}`} className="font-medium text-[#E2E8F0]">
                      {sacredMeta?.label ?? knob.label}{' '}
                      <span className="font-mono text-[10px] text-[#64748B]">CC {knob.cc}</span>
                    </label>
                    <span className="font-mono tabular-nums text-[#CBD5E1]">{pct}%</span>
                  </div>
                  <input
                    id={`slider-${knob.key}`}
                    type="range"
                    min={0}
                    max={100}
                    value={pct}
                    onChange={(e) => onParamChange(knob.key, Number(e.target.value) / 100)}
                    className="hardware-slider"
                  />
                  <div className="text-[11px] text-[#7E8A9E]">
                    {sacredMeta?.description ?? knob.description}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Saved Patches Bank */}
        <section aria-label="Saved Patches" className="flex flex-col gap-5 rounded-xl border border-[#232A36] bg-[#11141A] p-5">
          <div>
            <h3 className="font-display text-lg font-semibold text-[#F1F5F9]">Saved Patches</h3>
            <p className="mt-1 text-xs text-[#94A3B8]">
              Stored locally in your browser so your chaos states return after reload.
            </p>
          </div>

          <form onSubmit={handleSave} className="space-y-2">
            <label htmlFor="save-patch-name" className="block text-xs font-medium text-[#CBD5E1]">
              Save current patch as
            </label>
            <div className="flex gap-2">
              <input
                id="save-patch-name"
                type="text"
                value={patchName}
                onChange={(e) => {
                  setPatchName(e.target.value);
                  if (saveError) setSaveError('');
                }}
                placeholder="e.g. Basement Boiler Scream"
                className="min-w-0 flex-1 rounded-lg border border-[#2E3747] bg-[#0B0E13] px-3 py-2 text-sm text-[#F1F5F9] placeholder-[#64748B] focus:border-[#4F9CF9] focus:outline-none"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0"
                style={{ backgroundColor: accentHex }}
              >
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                Save
              </button>
            </div>
            {saveError && <p className="text-xs text-[#FF8A88]">{saveError}</p>}
          </form>

          <div className="divide-y divide-[#202632] border-t border-[#202632]">
            {savedPatches.length === 0 ? (
              <p className="py-6 text-center text-sm text-[#7E8A9E]">
                No saved patches yet. Name your current mix above to keep it.
              </p>
            ) : (
              savedPatches.map((patch) => {
                const profile = getAnyProfileById(patch.profileId, SOUND_PROFILES);
                return (
                  <div key={patch.id} className="flex items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium text-[#F1F5F9]">
                        {patch.name}
                      </div>
                      <div className="mt-0.5 text-[11px] font-mono tabular-nums text-[#7E8A9E]">
                        {profile?.name ?? patch.profileId} · {Math.round(patch.params.chaos * 100)}%
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onLoadPatch(patch)}
                        className="rounded-md border border-[#2C3442] bg-[#161A22] px-3 py-1.5 text-xs font-medium text-[#E2E8F0] hover:bg-[#1E2430] whitespace-nowrap"
                      >
                        Load
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeletePatch(patch.id)}
                        aria-label={`Delete patch ${patch.name}`}
                        className="rounded-md border border-[#2C3442] bg-[#161A22] p-1.5 text-[#94A3B8] hover:border-[#E52521] hover:text-[#FF8A88]"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
