import { useRef, useState } from 'react';
import {
  type EmotionPreset,
  type SynthParams,
  type VisualMode,
  EMOTION_PRESETS,
  VISUAL_MODES,
  computeChaosAccentHex,
  getEmotionState,
} from '../audio/soundProfiles';

interface EmotionFieldViewProps {
  params: SynthParams;
  valence: number;
  visualMode: VisualMode;
  autoDrift: boolean;
  ambientDrone: boolean;
  onFieldChange: (chaos: number, valence: number) => void;
  onSelectVisualMode: (mode: VisualMode) => void;
  onApplyPreset: (preset: EmotionPreset) => void;
  onToggleAutoDrift: () => void;
  onToggleAmbientDrone: () => void;
}

export function EmotionFieldView({
  params,
  valence,
  visualMode,
  autoDrift,
  ambientDrone,
  onFieldChange,
  onSelectVisualMode,
  onApplyPreset,
  onToggleAutoDrift,
  onToggleAmbientDrone,
}: EmotionFieldViewProps) {
  const padRef = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState(false);

  const emotion = getEmotionState(params.chaos, valence);
  const accentHex = computeChaosAccentHex(params.chaos);

  const updateFromPointer = (clientX: number, clientY: number) => {
    const el = padRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, 1 - (clientY - rect.top) / rect.height));
    onFieldChange(ny, nx);
  };

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-[1.15fr_1fr]">
      {/* Interactive 2D X/Y Emotional Chaos Field */}
      <section className="rounded-xl border border-[#232A36] bg-[#11141A] p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-gradient-title font-display text-2xl font-semibold">
              Ambient Emotion Field
            </h2>
            <p className="mt-1 text-sm text-[#94A3B8]">
              Drag across the plane to pull the entire instrument between maximum chaos and stillness.
            </p>
          </div>
          <div className="text-right font-mono tabular-nums">
            <div className="text-sm font-semibold text-[#F1F5F9]">{emotion.label}</div>
            <div className="text-xs text-[#94A3B8]">
              Chaos {Math.round(params.chaos * 100)}% · Valence {Math.round(valence * 100)}%
            </div>
          </div>
        </div>

        <div
          ref={padRef}
          role="application"
          aria-label="Emotion Chaos and Valence 2D pad"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            setDragging(true);
            updateFromPointer(e.clientX, e.clientY);
          }}
          onPointerMove={(e) => {
            if (!dragging) return;
            updateFromPointer(e.clientX, e.clientY);
          }}
          onPointerUp={(e) => {
            setDragging(false);
            try {
              e.currentTarget.releasePointerCapture(e.pointerId);
            } catch {
              // ignore
            }
          }}
          className="relative h-[300px] w-full cursor-crosshair overflow-hidden rounded-xl border border-[#2A3240] touch-none select-none md:h-[340px]"
          style={{
            background:
              'radial-gradient(circle at 18% 15%, rgba(229,37,33,0.34), transparent 52%), radial-gradient(circle at 82% 18%, rgba(232,155,60,0.22), transparent 48%), radial-gradient(circle at 75% 88%, rgba(79,156,249,0.32), transparent 54%), #0A0D12',
          }}
        >
          {/* Coordinate hairlines */}
          <div className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-white/10" />
          <div className="pointer-events-none absolute inset-y-0 left-1/2 w-px bg-white/10" />

          {/* Axis labels */}
          <span className="pointer-events-none absolute left-3 top-3 text-xs font-medium text-[#FCA5A5]">
            Volatile Chaos
          </span>
          <span className="pointer-events-none absolute right-3 top-3 text-xs font-medium text-[#FCD34D]">
            Electric Surge
          </span>
          <span className="pointer-events-none absolute bottom-3 left-3 text-xs font-medium text-[#94A3B8]">
            Cold Hum
          </span>
          <span className="pointer-events-none absolute bottom-3 right-3 text-xs font-medium text-[#93C5FD]">
            Still Calm
          </span>

          {/* Active cursor puck */}
          <div
            className="pointer-events-none absolute h-8 w-8 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_24px_rgba(255,255,255,0.45)]"
            style={{
              left: `${valence * 100}%`,
              top: `${(1 - params.chaos) * 100}%`,
              backgroundColor: accentHex,
              transition: dragging ? 'none' : 'left 180ms ease-out, top 180ms ease-out',
            }}
          />
        </div>

        {/* Continuous Evolution Controls */}
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onToggleAutoDrift}
            aria-pressed={autoDrift}
            className={`rounded-lg border px-4 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
              autoDrift
                ? 'border-transparent text-white'
                : 'border-[#2E3747] bg-[#161A22] text-[#E2E8F0] hover:bg-[#1E2430]'
            }`}
            style={autoDrift ? { backgroundColor: accentHex } : undefined}
          >
            {autoDrift ? 'Auto-Drift Active' : 'Enable Auto-Drift'}
          </button>

          <button
            type="button"
            onClick={onToggleAmbientDrone}
            aria-pressed={ambientDrone}
            className={`rounded-lg border px-4 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
              ambientDrone
                ? 'border-transparent text-white'
                : 'border-[#2E3747] bg-[#161A22] text-[#E2E8F0] hover:bg-[#1E2430]'
            }`}
            style={ambientDrone ? { backgroundColor: accentHex } : undefined}
          >
            {ambientDrone ? 'Transformer Bed On' : 'Start Transformer Bed'}
          </button>

          <span className="text-xs text-[#7E8A9E]">
            Drift cycles ambient mood organically between turbulence and calm.
          </span>
        </div>
      </section>

      {/* Right Column: Visual Modes & Emotion Presets */}
      <div className="flex flex-col gap-6">
        <section className="rounded-xl border border-[#232A36] bg-[#11141A] p-5">
          <h3 className="font-display text-lg font-semibold text-[#F1F5F9]">
            Generative Visualizers
          </h3>
          <p className="mt-1 text-xs text-[#94A3B8]">
            Swap the live canvas geometry. All modes respond to real Web Audio FFT energy and chaos.
          </p>

          <div className="mt-4 divide-y divide-[#202632]">
            {VISUAL_MODES.map((mode) => {
              const active = mode.id === visualMode;
              return (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => onSelectVisualMode(mode.id)}
                  className="flex w-full items-center justify-between gap-4 py-3 text-left transition-colors hover:text-white"
                >
                  <div>
                    <div
                      className={`text-sm font-medium ${active ? 'text-white' : 'text-[#CBD5E1]'}`}
                    >
                      {mode.label}
                    </div>
                    <div className="text-xs text-[#7E8A9E]">{mode.description}</div>
                  </div>
                  <span
                    className="rounded-md px-2.5 py-1 text-[11px] font-medium whitespace-nowrap shrink-0"
                    style={
                      active
                        ? { backgroundColor: `${accentHex}28`, color: '#FFFFFF' }
                        : { color: '#7E8A9E' }
                    }
                  >
                    {active ? 'Active' : 'Select'}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        <section className="rounded-xl border border-[#232A36] bg-[#11141A] p-5">
          <h3 className="font-display text-lg font-semibold text-[#F1F5F9]">Emotion States</h3>
          <div className="mt-3 divide-y divide-[#202632]">
            {EMOTION_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => onApplyPreset(preset)}
                className="flex w-full items-start justify-between gap-3 py-3 text-left hover:opacity-90"
              >
                <div>
                  <div className="text-sm font-medium text-[#F1F5F9]">{preset.name}</div>
                  <div className="mt-0.5 text-xs text-[#8B97AA]">{preset.summary}</div>
                </div>
                <span className="font-mono text-[11px] tabular-nums text-[#94A3B8] shrink-0">
                  {Math.round(preset.chaos * 100)}%
                </span>
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
