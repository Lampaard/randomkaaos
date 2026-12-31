import { useRef, useState } from 'react';
import { clamp01 } from '../audio/soundProfiles';

interface RotaryKnobProps {
  label: string;
  shortLabel: string;
  ccNumber: number;
  value: number; // 0..1
  accentHex: string;
  defaultValue?: number;
  onChange: (value: number) => void;
  onFocusInfo?: (info: string) => void;
}

/**
 * Interactive 360-style rotary encoder modeled after Akai MPK Mini Mk3 knobs.
 * Supports vertical pointer drag, wheel scrolling, arrow keys, and double-click reset.
 */
export function RotaryKnob({
  label,
  shortLabel,
  ccNumber,
  value,
  accentHex,
  defaultValue = 0.5,
  onChange,
  onFocusInfo,
}: RotaryKnobProps) {
  const [dragging, setDragging] = useState(false);
  const startYRef = useRef(0);
  const startValRef = useRef(value);

  const clamped = clamp01(value);
  const angleDeg = -135 + clamped * 270;

  // SVG arc math (270deg sweep from 135deg to 405deg)
  const size = 56;
  const cx = size / 2;
  const cy = size / 2;
  const r = 23;
  const circum = 2 * Math.PI * r;
  const arcLen = circum * 0.75;
  const filledLen = arcLen * clamped;

  const notify = (v: number) => {
    const nv = clamp01(v);
    onChange(nv);
    onFocusInfo?.(`${label} (CC ${ccNumber}) ${Math.round(nv * 100)}%`);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    startYRef.current = e.clientY;
    startValRef.current = clamped;
    onFocusInfo?.(`${label} (CC ${ccNumber}) ${Math.round(clamped * 100)}%`);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    const delta = (startYRef.current - e.clientY) / 140;
    notify(startValRef.current + delta);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    setDragging(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore if already released
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 0.1 : 0.04;
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
      e.preventDefault();
      notify(clamped + step);
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
      e.preventDefault();
      notify(clamped - step);
    } else if (e.key === 'Home') {
      e.preventDefault();
      notify(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      notify(1);
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const step = e.deltaY < 0 ? 0.04 : -0.04;
    notify(clamped + step);
  };

  return (
    <div className="flex flex-col items-center gap-1 select-none">
      <div
        role="slider"
        tabIndex={0}
        aria-label={`${label} knob`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(clamped * 100)}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onDoubleClick={() => notify(defaultValue)}
        onKeyDown={handleKeyDown}
        onWheel={handleWheel}
        title={`${label} (CC ${ccNumber}) — Drag up/down, scroll, or double-click to reset`}
        className={`relative flex h-14 w-14 cursor-ns-resize items-center justify-center rounded-full touch-none transition-transform duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 ${
          dragging ? 'scale-105' : 'hover:scale-[1.03]'
        }`}
      >
        {/* Value ring */}
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="absolute inset-0">
          <circle
            cx={cx}
            cy={cy}
            r={r}
            fill="none"
            stroke="#282F3C"
            strokeWidth="3"
            strokeDasharray={`${arcLen} ${circum}`}
            strokeLinecap="round"
            transform={`rotate(135 ${cx} ${cy})`}
          />
          <circle
            cx={cx}
            cy={cy}
            r={r}
            fill="none"
            stroke={accentHex}
            strokeWidth="3"
            strokeDasharray={`${filledLen} ${circum}`}
            strokeLinecap="round"
            transform={`rotate(135 ${cx} ${cy})`}
          />
        </svg>

        {/* Knurled matte cap */}
        <div
          className="relative flex h-9 w-9 items-center justify-center rounded-full border border-[#323A4A] bg-gradient-to-b from-[#252B36] to-[#111419] shadow-[0_3px_8px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.1)]"
          style={{ transform: `rotate(${angleDeg}deg)` }}
        >
          <span
            className="absolute top-1 h-2.5 w-[2.5px] rounded-full"
            style={{ backgroundColor: accentHex }}
          />
        </div>
      </div>

      <div className="flex flex-col items-center leading-tight">
        <span className="text-[11px] font-medium text-[#E2E8F0] whitespace-nowrap">{label}</span>
        <span className="font-mono text-[10px] tabular-nums text-[#7E8A9E]">
          {shortLabel} {Math.round(clamped * 100)}
        </span>
      </div>
    </div>
  );
}
