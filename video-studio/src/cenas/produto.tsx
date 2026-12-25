import { AbsoluteFill, Img, staticFile } from 'remotion';
import { Celular, Notebook, Painel, medidas } from '../anim/aparelhos';
import { Balao, Etiqueta } from '../anim/elementos';
import { TextoCinetico } from '../anim/texto';
import { COR, EASE, alfa, centro, vai, type Quadro } from '../tema';
import { gatilho, type CenaDe } from '../tipos';
import { useT, type PropsCena } from './problema';

export const Titulo: React.FC<{ texto?: string; q: Quadro; cor: string; inicio?: number; fim?: number }> = ({ texto, q, cor, inicio = 0.1, fim }) =>
  texto ? <div style={{ ...centro(q.titulo), justifyContent: q.deitado ? 'flex-start' : 'center' }}><TextoCinetico texto={texto} tamanho={(q.deitado ? 82 : q.compacto ? 58 : 76) * q.u} inicio={inicio} fim={fim} cor={cor} alinhar={q.deitado ? 'left' : 'center'} /></div> : null;

/** Celular em cena com telas reais; depois os cartões do resultado saltam para a frente dele. */
export const CenaCelular: React.FC<PropsCena<CenaDe<'celular'>>> = ({ c, q, cor, atraso, palavras, dur }) => {
  const t = useT(), { u } = q, v = q.visual, cartoes = c.cartoes ?? [];
  const telas = c.telas.map((s, i) => ({ ...s, em: i === 0 ? 0 : gatilho(s, palavras, atraso, (dur / c.telas.length) * i) }));
  const emC = cartoes.map((k, i) => gatilho(k, palavras, atraso, dur * (0.6 + i * 0.15)) - 0.12);
  const hCel = v.h * 0.99, largura = Math.min(v.w * 0.92, hCel / 2.13), ent = vai(t, 0, 0.95), recua = emC.length ? vai(t, emC[0] - 0.15, 0.75, 0, 1, EASE.suave) : 0;
  const giro = -30 * (1 - ent) + Math.sin(t * 0.7) * 3.5 - 4 + recua * 16;
  // Câmera perto: o celular passa da zona e a câmera acompanha o ponto de cada toque; no fim ela se afasta.
  const alvo = (s: (typeof telas)[number]) => Math.max(0.3, Math.min(0.74, ((s.toque?.[1] ?? 300) + 40) / 844));
  const zoom = 1 + ((q.deitado ? 1.3 : 1.5) - 1) * (1 - recua), foco = telas.reduce((y, s, i) => (i ? y + (alvo(s) - alvo(telas[i - 1])) * vai(t, s.em + (s.toque ? 0.25 : 0), 0.7, 0, 1, EASE.suave) : y), alvo(telas[0]));
  const alturaZoom = largura * 2.13 * zoom, desloca = Math.max(-1.14, Math.min(1, (0.5 - foco) * 4.8)) * Math.max(0, alturaZoom - v.h) / 2;
  const y0 = (v.y / q.h) * 100, y1 = ((v.y + v.h) / q.h) * 100, mascara = zoom > 1.01 ? `linear-gradient(transparent ${y0 - 1.5}%, #000 ${y0 + 2}%, #000 ${y1 - 4}%, transparent ${y1 + 0.5}%)` : undefined;
  return (
    <AbsoluteFill>
      <Titulo texto={c.titulo} q={q} cor={cor} />
      <AbsoluteFill style={{ maskImage: mascara, WebkitMaskImage: mascara }}><div style={{ ...centro(v), perspective: 1900 * u }}>
        <div style={{ transform: `translate3d(${(q.deitado ? 0 : -recua * v.w * 0.13)}px, ${(1 - ent) * v.h * 0.75 + desloca * ent - recua * v.h * 0.015}px, ${-recua * 330 * u}px) rotateY(${giro}deg) rotateX(${(1 - ent) * 26 + 3 - recua * 2}deg) rotateZ(${(1 - ent) * -8}deg) scale(${zoom})`, filter: recua > 0.01 ? `brightness(${1 - recua * 0.38})` : undefined }}>
          <Celular telas={telas} largura={largura} cor={cor} />
        </div>
      </div></AbsoluteFill>
      {cartoes.map((k, i) => {
        const p = vai(t, emC[i], 0.6, 0, 1, EASE.mola), o = vai(t, emC[i], 0.18); if (o <= 0) return null;
        const w = Math.min(v.w, 900 * u, v.h * 1.02) * (cartoes.length === 1 ? 0.92 : 0.84), direita = i % 2 === 0;
        const y = v.y + v.h * (cartoes.length === 1 ? 0.45 : 0.17 + i * 0.44);
        const x = direita ? v.x + v.w - w + (q.deitado ? 0 : 14 * u) : v.x - (q.deitado ? 0 : 14 * u);
        return (
          <div key={i} style={{ position: 'absolute', left: x, top: y, perspective: 1600 * u, zIndex: 5 + i }}>
            <div style={{ transform: `translate3d(${(1 - p) * (direita ? 1 : -1) * 620 * u}px, ${Math.sin(t * 1.3 + i * 2) * 5 * u}px, ${(1 - p) * 300 * u}px) rotateY(${(direita ? -1 : 1) * (9 * (1 - p) * 4 + 6)}deg)`, opacity: o }}>
              <div style={{ marginBottom: 16 * u, display: 'flex', justifyContent: direita ? 'flex-end' : 'flex-start' }}><Etiqueta texto={k.rotulo} u={u} cor={cor} sino={i === 0} tamanho={34} /></div>
              {k.texto ? <Balao texto={k.texto} u={u} lado="dir" largura={w} tamanho={Math.min(36, 45 * w / (900 * u))} /> : <Painel src={k.src} recorte={k.recorte} largura={w} cor={cor} brilho={0.9} />}
            </div>
          </div>
        );
      })}
    </AbsoluteFill>
  );
};

/** Carrossel em profundidade: cada tela vem para a frente quando a narração fala dela. */
export const CenaPaineis: React.FC<PropsCena<CenaDe<'paineis'>>> = ({ c, q, cor, atraso, palavras, dur }) => {
  const t = useT(), { u } = q, v = q.visual, n = c.itens.length;
  const em = c.itens.map((k, i) => (i === 0 ? 0 : gatilho(k, palavras, atraso, (dur / n) * i) - 0.32));
  const pos = em.reduce((s, e, i) => (i ? s + vai(t, e, 0.55, 0, 1, EASE.suave) : s), 0), ent = vai(t, 0, 0.8);
  const ativo = Math.max(0, em.findLastIndex(e => t >= e + 0.12));
  return (
    <AbsoluteFill>
      {c.itens.map((k, i) => (i === ativo ? <Titulo key={i} texto={k.titulo} q={q} cor={cor} inicio={i ? em[i] + 0.12 : 0.1} fim={i < n - 1 ? em[i + 1] + 0.12 : undefined} /> : null))}
      <div style={{ ...centro(v), perspective: 1700 * u }}>
        <div style={{ position: 'absolute', inset: 0, transformStyle: 'preserve-3d', transform: `translateY(${(1 - ent) * 240 * u}px) rotateX(${(1 - ent) * 22}deg)` }}>
          {c.itens.map((k, i) => {
            const d = i - pos, ad = Math.abs(d); if (ad > 2.3) return null;
            const m = medidas(k.src), r = k.recorte ?? { x: 0, y: 0, w: m.w, h: m.h }, w = Math.min(v.w * 0.98, v.h * 0.98 * (r.w / r.h)), h = w * r.h / r.w;
            return (
              <div key={i} style={{ position: 'absolute', left: (v.w - w) / 2, top: (v.h - h) / 2, opacity: q.deitado && d < 0 ? Math.max(0, 1 + d * 1.7) : ad > 1.2 ? Math.max(0, 1 - (ad - 1.2) * 1.2) : 1, transform: `translate3d(${d * v.w * 0.74}px, ${Math.sin(t * 0.9 + i) * 6 * u}px, ${-ad * 520 * u + Math.max(0, 1 - ad) * t * 3 * u}px) rotateY(${Math.max(-1, Math.min(1, d)) * -42 + (1 - Math.min(1, ad)) * (4 - (t - em[i]) * 2.2)}deg)`, filter: ad > 0.02 ? `brightness(${1 - Math.min(0.6, ad * 0.55)})` : undefined }}>
                <Painel src={k.src} recorte={k.recorte} largura={w} cor={cor} brilho={Math.max(0.1, 1 - ad)} />
              </div>
            );
          })}
        </div>
      </div>
      {n > 1 && <div style={{ position: 'absolute', left: v.x, width: v.w, top: q.legenda.y - 22 * u, display: 'flex', justifyContent: 'center', gap: 12 * u }}>{c.itens.map((_, i) => { const a = Math.max(0, 1 - Math.abs(i - pos)); return <div key={i} style={{ width: (14 + a * 38) * u, height: 10 * u, borderRadius: 9 * u, background: a > 0.4 ? cor : 'rgba(255,255,255,.28)' }} />; })}</div>}
    </AbsoluteFill>
  );
};

export const CenaNotebook: React.FC<PropsCena<CenaDe<'notebook'>>> = ({ c, q, cor, atraso, palavras, dur }) => {
  const t = useT(), v = q.visual;
  return (<AbsoluteFill><Titulo texto={c.titulo} q={q} cor={cor} /><div style={{ ...centro(v) }}><div style={{ transform: `translateY(${vai(t, 0, 0.9, v.h * 0.3, 0)}px) scale(${1 + t * 0.008})`, opacity: vai(t, 0, 0.3) }}><Notebook src={c.src} largura={Math.min(v.w * (q.deitado ? 1 : 1.04), v.h * 1.5)} foco={c.foco} focoEm={gatilho(c, palavras, atraso, dur * 0.42)} /></div></div></AbsoluteFill>);
};

/** Todas as telas voam para perto do símbolo (vídeo-shotcraft "outro-group-photo-launch", nas cores da marca). */
export const CenaReuniao: React.FC<PropsCena<CenaDe<'reuniao'>>> = ({ c, q, cor, atraso, palavras, dur }) => {
  const t = useT(), { u } = q, z = q.deitado && c.titulo ? q.visual : { x: 0, y: q.topo + (c.titulo && !q.deitado ? q.titulo.h * 0.85 : 0), w: q.w, h: q.legenda.y - q.topo - (c.titulo && !q.deitado ? q.titulo.h * 0.85 : 0) }, n = c.itens.length;
  const crane = vai(t, 0, 1.3), foca = c.palavra || c.em !== undefined ? vai(t, gatilho(c, palavras, atraso, dur * 0.55), 0.6, 0, 1, EASE.suave) : 0, S = Math.min(300 * u, z.h * 0.3), rx = Math.min(z.w * 0.325, 620 * u), ry = z.h * 0.35;
  return (
    <AbsoluteFill>
      <div style={{ ...centro(z), perspective: 1400 * u }}>
        <div style={{ position: 'absolute', inset: 0, transform: `rotateX(${(1 - crane) * 5}deg) scale(${1.07 - crane * 0.07 + t * 0.008})` }}>
          <div style={{ position: 'absolute', left: z.w / 2 - S * 2, top: z.h / 2 - S * 2, width: S * 4, height: S * 4, background: `radial-gradient(circle, ${alfa(cor, 0.3 + 0.25 * foca)}, transparent 62%)` }} />
          {c.itens.map((k, i) => {
            const a = (i / n) * Math.PI * 2 - Math.PI / 2 + (n % 2 ? 0 : Math.PI / n), p = vai(t, i * 0.06 - 0.12, 0.55, 0, 1, EASE.mola), m = medidas(k.src), r = k.recorte ?? { x: 0, y: 0, w: m.w, h: m.h };
            const escala = Math.min((330 * u) / r.w, (z.h * 0.31) / r.h), w = r.w * escala, h = r.h * escala, fora = 1 + (1 - p) * 2.1, x = z.w / 2 + Math.cos(a) * rx * fora - w / 2, y = z.h / 2 + Math.sin(a) * ry * fora - h / 2;
            return <div key={i} style={{ position: 'absolute', left: x, top: y + Math.sin(t * 1.1 + i * 1.7) * 6 * u, opacity: vai(t, i * 0.06 - 0.12, 0.15) * (1 - foca * 0.45), transform: `rotate(${((i % 2 ? 1 : -1) * (3 + (1 - p) * 16))}deg)` }}><Painel src={k.src} recorte={k.recorte} largura={w} cor={cor} brilho={0.7} /></div>;
          })}
          <div style={{ position: 'absolute', left: (z.w - S) / 2, top: (z.h - S) / 2, width: S, height: S, borderRadius: S * 0.24, background: COR.preto, border: `${3 * u}px solid ${alfa(cor, 0.8)}`, display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: `0 0 ${(90 + foca * 90) * u}px ${alfa(cor, 0.6)}, 0 ${30 * u}px ${80 * u}px rgba(0,0,0,.8)`, transform: `scale(${vai(t, 0, 0.5, 0.4, 1, EASE.mola) * (1 + foca * 0.12)})`, opacity: vai(t, -0.05, 0.15) }}>
            <Img src={staticFile('marca/nextmenu-symbol.svg')} style={{ width: S * 0.6, height: S * 0.6 }} />
          </div>
        </div>
      </div>
      {c.titulo && <Titulo texto={c.titulo} q={q} cor={cor} />}
    </AbsoluteFill>
  );
};
