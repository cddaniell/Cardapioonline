/**
 * Adaptado de Remocn "light-leak" (MIT, © 2026 Remocn, https://github.com/Remocn/remocn).
 * Mudanças: vira uma camada por cima do corte, nas cores da marca, e usa useVideoConfig.
 */
import { AbsoluteFill, Easing, interpolate, useVideoConfig } from 'remotion';

const CLAROES = [
  { along: 0, across: 0.3, size: 0.85, alpha: 1 }, { along: -0.18, across: 0.78, size: 0.7, alpha: 0.85 },
  { along: 0.12, across: 0.55, size: 0.55, alpha: 0.9 }, { along: -0.32, across: 0.12, size: 0.6, alpha: 0.7 }, { along: 0.05, across: 0.95, size: 0.5, alpha: 0.6 },
];
const calor = (p: number) => (p <= 0.5 ? Easing.in(Easing.quad)(p / 0.5) : 1 - Easing.out(Easing.quad)((p - 0.5) / 0.5));

export const VazamentoDeLuz: React.FC<{ p: number; cor: string; deitado?: boolean; intensidade?: number; inverso?: boolean }> = ({ p, cor, deitado, intensidade = 1, inverso }) => {
  const { width, height } = useVideoConfig();
  if (p <= 0 || p >= 1) return null;
  const k = calor(p) * intensidade, lado = Math.max(width, height), cores = [cor, '#D9480F', '#FFB347'], estouro = '#FFF3E0';
  const anda = interpolate(p, [0, 1], [-0.25, 1.05], { easing: Easing.bezier(0.3, 0.1, 0.5, 0.9) });
  const flash = Math.exp(-(((p - 0.5) / 0.1) ** 2)) * intensidade;
  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      {CLAROES.map((f, i) => {
        let along = anda + f.along; if (inverso) along = 1 - along;
        const x = (deitado ? along : f.across) * width, y = (deitado ? f.across : along) * height, c = cores[i % cores.length];
        return <AbsoluteFill key={i} style={{ mixBlendMode: 'screen', opacity: Math.min(1, Math.sqrt(k) * f.alpha * 1.1), background: `radial-gradient(circle ${lado * f.size}px at ${x}px ${y}px, color-mix(in srgb, ${c} 55%, ${estouro}) 0%, ${c} 22%, color-mix(in srgb, ${c} 55%, transparent) 45%, transparent 72%)` }} />;
      })}
      <AbsoluteFill style={{ backgroundColor: estouro, opacity: Math.min(0.35, flash * 0.6) }} />
    </AbsoluteFill>
  );
};
