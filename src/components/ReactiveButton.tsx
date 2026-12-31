import { useRef, type ButtonHTMLAttributes, type ReactNode } from 'react';

interface SpotlightButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  active?: boolean;
  accentHex?: string;
  children: ReactNode;
}

/**
 * ReactBits-inspired pointer-reactive spotlight button.
 * Tracks cursor position via CSS custom properties directly on the DOM node
 * so hover illumination stays 60fps with zero React re-renders.
 */
export function SpotlightButton({
  active = false,
  accentHex = '#E52521',
  className = '',
  onPointerMove,
  style,
  children,
  ...rest
}: SpotlightButtonProps) {
  const ref = useRef<HTMLButtonElement | null>(null);

  const handleMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const el = ref.current;
    if (el) {
      const rect = el.getBoundingClientRect();
      el.style.setProperty('--mx', `${e.clientX - rect.left}px`);
      el.style.setProperty('--my', `${e.clientY - rect.top}px`);
    }
    onPointerMove?.(e);
  };

  return (
    <button
      ref={ref}
      type={rest.type ?? 'button'}
      onPointerMove={handleMove}
      style={{
        ['--spot-color' as string]: accentHex,
        borderColor: active ? `${accentHex}88` : undefined,
        backgroundColor: active ? `${accentHex}22` : undefined,
        ...style,
      }}
      className={`spotlight-btn relative inline-flex items-center justify-center gap-2 overflow-hidden rounded-lg border border-[#2A3344] bg-[#121620]/90 px-3 py-1.5 text-xs font-medium text-[#E6ECF5] transition-all duration-150 hover:border-[#3F4C66] active:scale-[0.96] disabled:opacity-40 whitespace-nowrap shrink-0 ${className}`}
      {...rest}
    >
      <span className="relative z-10 inline-flex items-center gap-1.5">{children}</span>
    </button>
  );
}

interface CircleActionButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  active?: boolean;
  accentHex?: string;
  size?: 'sm' | 'md' | 'lg';
  label: string;
  children: ReactNode;
}

/**
 * ReactBits-inspired circular magnetic button with a reactive halo ring.
 * Keeps dense live-performance controls crisp, tactile, and accessible.
 */
export function CircleActionButton({
  active = false,
  accentHex = '#E52521',
  size = 'md',
  label,
  className = '',
  style,
  children,
  ...rest
}: CircleActionButtonProps) {
  const dims =
    size === 'sm' ? 'h-8 w-8' : size === 'lg' ? 'h-11 w-11' : 'h-9 w-9';

  return (
    <button
      type={rest.type ?? 'button'}
      aria-label={label}
      title={rest.title ?? label}
      aria-pressed={rest['aria-pressed'] ?? undefined}
      style={{
        ['--ring-color' as string]: accentHex,
        borderColor: active ? accentHex : undefined,
        background: active
          ? `radial-gradient(circle at 35% 30%, ${accentHex}44, ${accentHex}18 70%, #0E121B)`
          : undefined,
        boxShadow: active ? `0 0 18px ${accentHex}44` : undefined,
        ...style,
      }}
      className={`circle-orbit group relative inline-flex ${dims} items-center justify-center rounded-full border border-[#2C3547] bg-[#131823] text-[#DCE4F0] transition-all duration-200 hover:scale-[1.06] hover:border-[#4B5B78] hover:text-white active:scale-[0.94] disabled:opacity-40 shrink-0 ${className}`}
      {...rest}
    >
      <span
        aria-hidden="true"
        className="circle-orbit-ring pointer-events-none absolute -inset-[3px] rounded-full border border-dashed opacity-0 transition-opacity duration-200 group-hover:opacity-70"
        style={{ borderColor: accentHex }}
      />
      <span className="relative z-10 inline-flex items-center justify-center">{children}</span>
    </button>
  );
}
