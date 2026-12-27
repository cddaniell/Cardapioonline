import { AbsoluteFill, Img, random, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { COR, alfa } from '../tema';

/** Fundo da marca: preto, luz laranja que se move, piso em perspectiva, brasas subindo e vinheta. */
export const Ambiente: React.FC<{ cor?: string; forca?: number; luz?: [number, number]; piso?: number; brasas?: number }> = ({ cor = COR.laranja, forca = 1, luz = [50, 38], piso = 0.5, brasas = 22 }) => {
  const f = useCurrentFrame(), { width: w, height: h, fps } = useVideoConfig(), t = f / fps, u = Math.min(w, h) / 1080;
  const lx = luz[0] + Math.sin(t * 0.5) * 6, ly = luz[1] + Math.cos(t * 0.37) * 4;
  return (
    <AbsoluteFill style={{ backgroundColor: COR.fundo, overflow: 'hidden' }}>
      <AbsoluteFill style={{ background: `radial-gradient(ellipse ${w * 0.95}px ${h * 0.42}px at ${lx}% ${ly}%, ${alfa(cor, 0.34 * forca)} 0%, ${alfa(cor, 0.1 * forca)} 45%, transparent 75%), radial-gradient(ellipse ${w * 0.8}px ${h * 0.3}px at ${100 - lx}% 104%, ${alfa(cor, 0.2 * forca)}, transparent 70%)` }} />
      {piso > 0 && <AbsoluteFill style={{ perspective: 900 * u, perspectiveOrigin: '50% 30%', opacity: piso }}>
        <div style={{ position: 'absolute', left: -w, right: -w, top: h * 0.66, height: h * 0.9, transform: 'rotateX(74deg)', transformOrigin: '50% 0', backgroundImage: `linear-gradient(${alfa(cor, 0.5)} ${2 * u}px, transparent ${2 * u}px), linear-gradient(90deg, ${alfa(cor, 0.38)} ${2 * u}px, transparent ${2 * u}px)`, backgroundSize: `${120 * u}px ${120 * u}px`, backgroundPosition: `0 ${(t * 46 * u) % (120 * u)}px`, WebkitMaskImage: 'linear-gradient(transparent, #000 25%, transparent 92%)', maskImage: 'linear-gradient(transparent, #000 25%, transparent 92%)' }} />
      </AbsoluteFill>}
      {Array.from({ length: brasas }, (_, i) => {
        const vel = 0.03 + random(`v${i}`) * 0.05, y = 1.08 - ((random(`y${i}`) * 1.2 + t * vel) % 1.2), prof = random(`z${i}`), tam = (2 + prof * 5) * u;
        const x = random(`x${i}`) + Math.sin(t * (0.4 + prof) + i) * 0.018, brilho = 0.25 + 0.45 * Math.abs(Math.sin(t * (1 + prof) + i * 2.1));
        return <div key={i} style={{ position: 'absolute', left: x * w, top: y * h, width: tam, height: tam, borderRadius: '50%', background: i % 4 ? cor : '#FFC79E', opacity: brilho * (0.4 + prof * 0.5), boxShadow: `0 0 ${tam * 2.4}px ${alfa(cor, 0.8)}` }} />;
      })}
    </AbsoluteFill>
  );
};

/** Vinheta e grão por cima de tudo (o grão evita faixas nos degradês depois da compressão). */
export const Acabamento: React.FC = () => {
  const f = useCurrentFrame();
  return (<>
    <AbsoluteFill style={{ background: 'radial-gradient(ellipse 78% 72% at 50% 48%, transparent 55%, rgba(0,0,0,.55) 100%)', pointerEvents: 'none' }} />
    <AbsoluteFill style={{ backgroundImage: `url(${staticFile('marca/grao.png')})`, backgroundPosition: `${(f * 97) % 256}px ${(f * 61) % 256}px`, opacity: 0.045, mixBlendMode: 'overlay', pointerEvents: 'none' }} />
    <Img src={staticFile('marca/grao.png')} style={{ display: 'none' }} />
  </>);
};
