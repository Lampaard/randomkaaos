import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';

interface DropPanelProps {
  id: string;
  label: string;
  valueLabel: string;
  accentHex: string;
  icon?: ReactNode;
  align?: 'left' | 'right';
  panelWidthClass?: string;
  children: (close: () => void) => ReactNode;
}

/**
 * Accessible reactive dropdown panel for switching Visuals or Sound Banks
 * without changing the overall layout skin.
 */
export function DropPanel({
  id,
  label,
  valueLabel,
  accentHex,
  icon,
  align = 'left',
  panelWidthClass = 'w-[min(92vw,420px)]',
  children,
}: DropPanelProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const handleMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    el.style.setProperty('--mx', `${e.clientX - rect.left}px`);
    el.style.setProperty('--my', `${e.clientY - rect.top}px`);
  };

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        id={id}
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={`${id}-panel`}
        onPointerMove={handleMove}
        onClick={() => setOpen((v) => !v)}
        style={{
          ['--spot-color' as string]: accentHex,
          borderColor: open ? `${accentHex}99` : undefined,
        }}
        className="spotlight-btn relative inline-flex h-9 items-center gap-2 overflow-hidden rounded-lg border border-[#2B3445] bg-[#121621]/95 px-3 text-xs transition-all duration-150 hover:border-[#435069] active:scale-[0.98] whitespace-nowrap shrink-0"
      >
        {icon && (
          <span className="relative z-10 inline-flex shrink-0" style={{ color: accentHex }}>
            {icon}
          </span>
        )}
        <span className="relative z-10 text-[#8D9BB0]">{label}</span>
        <span className="relative z-10 max-w-[140px] truncate font-semibold text-[#F1F5F9]">
          {valueLabel}
        </span>
        <ChevronDown
          aria-hidden="true"
          className={`relative z-10 h-3.5 w-3.5 text-[#8D9BB0] transition-transform duration-200 ${
            open ? 'rotate-180 text-white' : ''
          }`}
        />
      </button>

      {open && (
        <div
          id={`${id}-panel`}
          role="region"
          aria-label={`${label} selector panel`}
          className={`drop-panel-enter absolute top-[calc(100%+8px)] z-50 ${panelWidthClass} ${
            align === 'right' ? 'right-0' : 'left-0'
          } max-h-[72vh] overflow-y-auto rounded-xl border border-[#2E384D] bg-[#0D111A]/98 p-3 shadow-[0_24px_64px_rgba(0,0,0,0.82)]`}
        >
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}
