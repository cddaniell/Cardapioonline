import { AbsoluteFill, Img, staticFile } from 'remotion';
import { Acabamento, Ambiente } from './anim/ambiente';
import { Celular } from './anim/aparelhos';
import { TITULO, alfa, useQuadro } from './tema';
import type { Projeto } from './tipos';

/** Capa da publicação. O texto fica no miolo 4:5, que é o que aparece na grade do perfil. */
export const Capa: React.FC<Projeto> = p => {
  const q = useQuadro(p.formato), { u, w, h } = q, titulo = p.capa?.titulo ?? p.objetivo, src = p.capa?.src ?? 'telas/cardapio-produtos.png';
  const topo = q.deitado ? 0 : Math.max(q.topo, (h - w * 1.25) / 2), largura = q.deitado ? h * 0.42 : q.compacto ? 430 * u : 620 * u;
  return (
    <AbsoluteFill>
      <Ambiente cor={p.cor} forca={1.3} luz={q.deitado ? [74, 50] : [50, 62]} />
      <div style={{ position: 'absolute', perspective: 1800 * u, ...(q.deitado ? { right: w * 0.12, top: h * 0.06 } : { left: (w - largura) / 2, top: topo + (q.compacto ? 420 : 520) * u }) }}><div style={{ transform: 'rotateY(-14deg) rotateX(6deg) rotateZ(3deg)' }}><Celular telas={[{ src, em: 0 }]} largura={largura} cor={p.cor} brilho={1.2} /></div></div>
      {!q.deitado && <AbsoluteFill style={{ background: `linear-gradient(transparent ${q.compacto ? 58 : 56}%, rgba(10,10,10,.97) ${q.compacto ? 80 : 73}%)` }} />}
      <div style={{ position: 'absolute', left: q.lado, width: q.deitado ? w * 0.48 : w - 2 * q.lado, top: q.deitado ? 0 : topo + 24 * u, height: q.deitado ? h : undefined, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: q.deitado ? 'flex-start' : 'center', gap: 40 * u }}>
        <div style={{ fontFamily: TITULO, fontWeight: 800, fontSize: (q.compacto ? 92 : 122) * u, lineHeight: 1.04, letterSpacing: '-0.045em', color: '#fff', textAlign: q.deitado ? 'left' : 'center', textWrap: 'balance', textShadow: '0 6px 50px rgba(0,0,0,.8)' }}>
          {titulo.split(/(\*[^*]+\*)/).map((s, i) => s.startsWith('*') ? <span key={i} style={{ color: p.cor, textShadow: `0 0 ${70 * u}px ${alfa(p.cor, 0.5)}` }}>{s.replace(/\*/g, '')}</span> : s)}
        </div>
        {q.deitado && <Img src={staticFile('marca/nextmenu-logo.svg')} style={{ width: 520 * u }} />}
      </div>
      {!q.deitado && <Img src={staticFile('marca/nextmenu-logo.svg')} style={{ position: 'absolute', width: 560 * u, left: (w - 560 * u) / 2, bottom: q.compacto ? q.base : (h - w * 1.25) / 2 + 20 * u }} />}
      <Acabamento />
    </AbsoluteFill>
  );
};
