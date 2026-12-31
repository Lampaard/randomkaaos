import { useRef, useState } from 'react';

interface JoystickControlProps {
  x: number; // -1..1 pitch bend
  y: number; // -1..1 mod / chaos surge
  latched: boolean;
  accentHex: string;
  pitchRangeSemitones?: number;
  onToggleLatch: () => void;
  onChange: (x: number, y: number) => void;
}

/**
 * Spring-return 4-way red thumbstick inspired by the Akai MPK Mini Mk3.
 * Horizontal bends pitch (±2st in Sacred, ±12st in Industrial); vertical drives tone/shimmer or chaos surge.
 */
export function JoystickControl({
  x,
  y,
  latched,
  accentHex,
  pitchRangeSemitones = 12,
  onToggleLatch,
  onChange,
}: JoystickControlProps) {
  const padRef = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState(false);

  const updateFromPointer = (clientX: number, clientY: number) => {
    const el = padRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = rect.width * 0.36;
    const rawX = (clientX - cx) / maxR;
    const rawY = -(clientY - cy) / maxR; // up is positive
    const nx = Math.max(-1, Math.min(1, rawX));
    const ny = Math.max(-1, Math.min(1, rawY));
    onChange(nx, ny);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    updateFromPointer(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    updateFromPointer(e.clientX, e.clientY);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    setDragging(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    if (!latched) {
      onChange(0, 0);
    }
  };

  const stickX = x * 20;
  const stickY = -y * 20;

  return (
    <div className="flex flex-col items-center gap-1.5 select-none">
      <div
        ref={padRef}
        role="application"
        aria-label="Pitch and Chaos Thumbstick"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="relative flex h-20 w-20 cursor-grab items-center justify-center rounded-full border border-[#2C3442] bg-[#0B0E13] shadow-[inset_0_4px_12px_rgba(0,0,0,0.8)] touch-none active:cursor-grabbing"
      >
        {/* Crosshair guides */}
        <div className="pointer-events-none absolute inset-x-2.5 top-1/2 h-px -translate-y-1/2 bg-[#232A36]" />
        <div className="pointer-events-none absolute inset-y-2.5 left-1/2 w-px -translate-x-1/2 bg-[#232A36]" />

        {/* Inner socket */}
        <div className="pointer-events-none h-9 w-9 rounded-full border border-[#1E2430] bg-[#141820]" />

        {/* Akai signature thumbstick (red in Industrial, antique gold in Sacred) */}
        <div
          className="pointer-events-none absolute h-8 w-8 rounded-full border border-white/15 shadow-[0_6px_14px_rgba(0,0,0,0.7)]"
          style={{
            background:
              accentHex.toUpperCase() === '#E6C267'
                ? `radial-gradient(circle at 35% 30%, #fff4c4 0%, ${accentHex} 55%, #7a5c1d 100%)`
                : `radial-gradient(circle at 35% 30%, #ff5c58 0%, ${accentHex} 55%, #7c1412 100%)`,
            transform: `translate(${stickX}px, ${stickY}px)`,
            transition: dragging ? 'none' : 'transform 180ms cubic-bezier(0.16, 1, 0.3, 1)',
          }}
        >
          <div className="absolute inset-1 rounded-full border border-black/25" />
        </div>
      </div>

      <div className="flex items-center gap-2">
        <span className="font-mono text-[10px] tabular-nums text-[#8B97AA]">
          X {x >= 0 ? '+' : ''}
          {pitchRangeSemitones <= 2
            ? (x * pitchRangeSemitones).toFixed(1)
            : (x * pitchRangeSemitones).toFixed(0)}
          st · Y {y >= 0 ? '+' : ''}
          {Math.round(y * 100)}
        </span>
      </div>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={onToggleLatch}
          aria-pressed={latched}
          className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
            latched
              ? 'border-[#E52521] bg-[#E52521]/20 text-[#FF8A88]'
              : 'border-[#282F3C] bg-[#161A22] text-[#94A3B8] hover:text-[#ECEFF4]'
          }`}
        >
          {latched ? 'Hold On' : 'Hold'}
        </button>
        {(x !== 0 || y !== 0) && (
          <button
            type="button"
            onClick={() => onChange(0, 0)}
            className="rounded-md border border-[#282F3C] bg-[#161A22] px-2 py-1 text-[11px] text-[#94A3B8] hover:text-[#ECEFF4] whitespace-nowrap shrink-0"
          >
            Center
          </button>
        )}
      </div>
    </div>
  );
}
