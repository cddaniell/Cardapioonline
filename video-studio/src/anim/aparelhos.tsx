import { Img, OffthreadVideo, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import envios from '../../public/envios/medidas.json';
import gravacoes from '../../public/gravacoes/gravacoes.json';
import telas from '../../public/telas/telas.json';
import { COR, EASE, alfa, vai } from '../tema';

export type Medidas = { w: number; h: number; dpr: number };
export const medidas = (src: string): Medidas => (telas as Record<string, Medidas>)[src.replace(/^telas\//, '').replace(/\.png$/, '')] ?? (gravacoes as Record<string, Medidas>)[src.replace(/^gravacoes\//, '').replace(/\.mp4$/, '')] ?? (envios as Record<string, Medidas>)[src] ?? { w: 1280, h: 800, dpr: 2 };
/** Imagem ou vídeo (sem o som original). `de`: segundo inicial; `vel`: velocidade. */
export const Midia: React.FC<{ src: string; style: React.CSSProperties; de?: number; vel?: number }> = ({ src, style, de = 0, vel = 1 }) => /\.(mp4|webm|mov)$/i.test(src) ? <OffthreadVideo muted trimBefore={Math.round(de * useVideoConfig().fps)} playbackRate={vel} src={staticFile(src)} style={style} /> : <Img src={staticFile(src)} style={style} />;

export interface TelaCelular { src: string; em: number; rolar?: [number, number]; toque?: [number, number]; toqueEm?: number; entrada?: 'corte' | 'lado' | 'baixo' }

const Toque: React.FC<{ x: number; y: number; em: number; e: number; cor: string }> = ({ x, y, em, e, cor }) => {
  const t = useCurrentFrame() / useVideoConfig().fps, p = vai(t, em, 0.55), chega = vai(t, em - 0.45, 0.42), some = vai(t, em + 0.3, 0.25);
  if (t < em - 0.45 || some >= 1) return null;
  return (<>
    <div style={{ position: 'absolute', left: x * e - 60 * e * p, top: y * e - 60 * e * p, width: 120 * e * p, height: 120 * e * p, borderRadius: '50%', border: `${3 * e}px solid ${cor}`, opacity: 1 - p }} />
    <div style={{ position: 'absolute', left: (x - 19) * e, top: (y - 19 + (1 - chega) * 70) * e, width: 38 * e, height: 38 * e, borderRadius: '50%', background: 'rgba(16,16,16,.42)', border: `${2.5 * e}px solid #fff`, boxShadow: `0 ${4 * e}px ${14 * e}px rgba(0,0,0,.4)`, opacity: chega * (1 - some), transform: `scale(${t > em && t < em + 0.14 ? 0.8 : 1})` }} />
  </>);
};

/** Celular com telas reais: troca de tela, rolagem e toque. Largura em px do quadro. */
export const Celular: React.FC<{ telas: TelaCelular[]; largura: number; cor?: string; brilho?: number }> = ({ telas: ts, largura, cor = COR.laranja, brilho = 0.5 }) => {
  const t = useCurrentFrame() / useVideoConfig().fps;
  const borda = largura * 0.028, iw = largura - borda * 2, e = iw / 390, ih = 844 * e, raio = largura * 0.135;
  return (
    <div style={{ position: 'relative', width: largura, height: ih + borda * 2, borderRadius: raio, background: 'linear-gradient(135deg,#5a5a5d 0%,#1b1b1d 18%,#0c0c0d 50%,#1b1b1d 82%,#6b6b6e 100%)', boxShadow: `0 ${largura * 0.1}px ${largura * 0.22}px rgba(0,0,0,.7), 0 0 ${largura * 0.35}px ${alfa(cor, 0.34 * brilho)}, inset 0 0 0 ${largura * 0.004}px rgba(255,255,255,.22)` }}>
      <div style={{ position: 'absolute', inset: borda, borderRadius: raio - borda, overflow: 'hidden', background: '#000' }}>
        {ts.map((s, i) => {
          if (t < s.em && i > 0) return null;
          const prox = ts[i + 1]; if (prox && t > prox.em + 0.5) return null;
          const m = medidas(s.src), ent = i === 0 || s.entrada === 'corte' ? 1 : vai(t, s.em, 0.42);
          const [r0, r1] = s.rolar ?? [0, 0], fimRolagem = prox ? prox.em - s.em - 0.5 : 2;
          const y = vai(t, s.em + 0.15, Math.max(0.5, fimRolagem), r0, r1, EASE.suave);
          const tr = s.entrada === 'baixo' ? `translateY(${(1 - ent) * 100}%)` : `translateX(${(1 - ent) * 100}%)`;
          return (
            <div key={i} style={{ position: 'absolute', inset: 0, transform: ent < 1 ? tr : undefined, boxShadow: ent < 1 ? '0 0 60px rgba(0,0,0,.5)' : undefined }}>
              <Img src={staticFile(s.src)} style={{ position: 'absolute', left: 0, top: -y * e, width: iw, height: m.h * e }} />
              {s.toque && <Toque x={s.toque[0]} y={s.toque[1]} em={s.em + (s.toqueEm ?? 0.8)} e={e} cor={cor} />}
            </div>
          );
        })}
        <div style={{ position: 'absolute', inset: 0, background: `linear-gradient(${112 + Math.sin(t * 0.6) * 8}deg, rgba(255,255,255,.10) 0%, transparent 26%)` }} />
      </div>
    </div>
  );
};

/** Pedaço de uma tela real num painel de vidro flutuante. */
export const Painel: React.FC<{ src: string; recorte?: { x: number; y: number; w: number; h: number }; largura: number; cor?: string; brilho?: number; raio?: number }> = ({ src, recorte, largura, cor = COR.laranja, brilho = 0.5, raio }) => {
  const m = medidas(src), c = recorte ?? { x: 0, y: 0, w: m.w, h: m.h }, e = largura / c.w, r = raio ?? largura * 0.04;
  return (
    <div style={{ position: 'relative', width: largura, height: c.h * e, borderRadius: r, overflow: 'hidden', background: '#17181c', boxShadow: `0 ${largura * 0.05}px ${largura * 0.13}px rgba(0,0,0,.65), 0 0 ${largura * 0.16}px ${alfa(cor, 0.3 * brilho)}` }}>
      <Midia src={src} style={{ position: 'absolute', left: -c.x * e, top: -c.y * e, width: m.w * e, height: m.h * e }} />
      <div style={{ position: 'absolute', inset: 0, borderRadius: r, boxShadow: `inset 0 0 0 ${Math.max(1.5, largura * 0.003)}px ${alfa(cor, 0.3 + 0.5 * brilho)}`, background: 'linear-gradient(120deg, rgba(255,255,255,.07), transparent 30%)' }} />
    </div>
  );
};

/** Notebook com uma tela real de 1280x800. `foco` aproxima a câmera de um pedaço da tela. */
export const Notebook: React.FC<{ src: string; largura: number; foco?: { x: number; y: number; w: number; h: number }; focoEm?: number; abre?: number }> = ({ src, largura, foco, focoEm = 1.4, abre = 0 }) => {
  const t = useCurrentFrame() / useVideoConfig().fps, tampa = vai(t, abre, 1.1, -78, -4, EASE.suave), iw = largura * 0.93, ih = iw * 0.625, e = iw / 1280;
  const p = foco ? vai(t, focoEm, 1.1, 0, 1, EASE.suave) : 0, z = foco ? 1 + (Math.min(1280 / foco.w, 800 / foco.h) * 0.9 - 1) * p : 1;
  const fx = foco ? (640 - (foco.x + foco.w / 2)) * p : 0, fy = foco ? (400 - (foco.y + foco.h / 2)) * p : 0;
  const lx = Math.max(-(z - 1) * 640, Math.min((z - 1) * 640, fx * z)), ly = Math.max(-(z - 1) * 400, Math.min((z - 1) * 400, fy * z));
  return (
    <div style={{ width: largura, perspective: largura * 2.2, position: 'relative' }}>
      <div style={{ width: iw + largura * 0.024, margin: '0 auto', padding: largura * 0.012, borderRadius: `${largura * 0.022}px ${largura * 0.022}px 0 0`, background: 'linear-gradient(160deg,#4a4a4d,#141415 30%)', transform: `rotateX(${tampa}deg)`, transformOrigin: '50% 100%', boxShadow: `0 0 ${largura * 0.14}px ${alfa(COR.laranja, 0.25)}` }}>
        <div style={{ width: iw, height: ih, overflow: 'hidden', borderRadius: largura * 0.01, position: 'relative', background: '#101114' }}>
          <Midia src={src} style={{ position: 'absolute', width: iw * z, height: ih * z, left: (iw - iw * z) / 2 + lx * e, top: (ih - ih * z) / 2 + ly * e }} />
        </div>
      </div>
      <div style={{ width: largura, height: largura * 0.022, borderRadius: `0 0 ${largura * 0.03}px ${largura * 0.03}px`, background: 'linear-gradient(#77777a,#232325 40%,#0d0d0e)', boxShadow: `0 ${largura * 0.03}px ${largura * 0.09}px rgba(0,0,0,.8)` }} />
    </div>
  );
};
