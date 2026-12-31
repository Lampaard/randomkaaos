import { useEffect, useState } from 'react';

interface ScrambleTextProps {
  text: string;
  chaos?: number;
  className?: string;
  triggerKey?: string | number;
}

const GLYPHS_CHAOS = '∆#%@!/\\*?+=01×÷▓▒░';
const GLYPHS_CALM = '·—°~•';

/**
 * ReactBits-inspired kinetic text scramble for patch names and OLED titles.
 * Intensity scales smoothly with emotional chaos; honors prefers-reduced-motion.
 */
export function ScrambleText({ text, chaos = 0.5, className = '', triggerKey }: ScrambleTextProps) {
  const [displayed, setDisplayed] = useState(text);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      setDisplayed(text);
      return;
    }

    const alphabet = chaos > 0.35 ? GLYPHS_CHAOS : GLYPHS_CALM;
    const totalFrames = Math.max(8, Math.round(10 + chaos * 14));
    let frame = 0;

    const timer = window.setInterval(() => {
      frame += 1;
      const progress = frame / totalFrames;
      const next = text
        .split('')
        .map((char, idx) => {
          if (char === ' ') return ' ';
          if (idx / Math.max(1, text.length) < progress) {
            return char;
          }
          return alphabet[Math.floor(Math.random() * alphabet.length)];
        })
        .join('');
      setDisplayed(next);
      if (frame >= totalFrames) {
        window.clearInterval(timer);
        setDisplayed(text);
      }
    }, 28);

    return () => window.clearInterval(timer);
  }, [text, triggerKey, chaos]);

  return <span className={className}>{displayed}</span>;
}
