'use client';
import { useEffect, useRef } from 'react';
import { formatCents } from '@/lib/money';

/** O valor real é imediato. Só a cópia visual interpola mudanças confirmadas. */
export function Valor({ cents }: { cents: number }) {
  const current = useRef(cents);
  const visual = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = visual.current;
    const from = current.current;
    if (!el || from === cents) return;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    const start = performance.now();
    function tick(now: number) {
      const t = reduced.matches ? 1 : Math.min(1, Math.max(0, now - start) / 360);
      current.current = Math.round(from + (cents - from) * (1 - (1 - t) ** 3));
      el!.dataset.value = formatCents(current.current);
      if (t < 1) frame = requestAnimationFrame(tick);
    }
    tick(start);
    return () => cancelAnimationFrame(frame);
  }, [cents]);
  return <span><span className="sr-only">{formatCents(cents)}</span><span ref={visual} className="valor-turno" aria-hidden data-value={formatCents(cents)} /></span>;
}
