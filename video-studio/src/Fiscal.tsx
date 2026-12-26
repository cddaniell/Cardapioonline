import { useLayoutEffect, useRef } from 'react';
import { continueRender, delayRender, useCurrentFrame, useVideoConfig } from 'remotion';

/** Durante a renderização, confere se algum texto marcado saiu do quadro e avisa a produção (scripts/produzir.ts). */
export const Fiscal: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const ref = useRef<HTMLDivElement>(null), f = useCurrentFrame(), { width, height, fps } = useVideoConfig();
  useLayoutEffect(() => {
    if (f % 6) return;
    const espera = delayRender('Conferindo textos'), rf = requestAnimationFrame(() => {  // depois do desenho, com as medidas finais
    const area = ref.current!.getBoundingClientRect(), k = area.width / width || 1;
    for (const el of ref.current!.querySelectorAll<HTMLElement>('[data-texto]')) {
      if (el.closest('[data-saindo]')) continue;  // na transição de saída a cena cresce e some de propósito
      const r = el.getBoundingClientRect(); if (!r.width) continue;
      const m = 20, x0 = (r.left - area.left) / k, x1 = (r.right - area.left) / k, y0 = (r.top - area.top) / k, y1 = (r.bottom - area.top) / k;
      if (x0 < m || x1 > width - m || y0 < m || y1 > height - m) console.log(`TEXTO-CORTADO ${(f / fps).toFixed(2)}s [${Math.round(x0)},${Math.round(y0)},${Math.round(x1)},${Math.round(y1)}] ${el.innerText.slice(0, 60).replace(/\s+/g, ' ')}`);
    }
    continueRender(espera); });
    return () => { cancelAnimationFrame(rf); continueRender(espera); };
  });
  return <div ref={ref} style={{ position: 'absolute', inset: 0 }}>{children}</div>;
};
