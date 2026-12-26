import { AbsoluteFill, random, useCurrentFrame, useVideoConfig } from 'remotion';
import { Balao, IconeSino, IconeX } from '../anim/elementos';
import { Contador } from '../anim/texto';
import { COR, CORPO, EASE, TITULO, alfa, centro, vai, type Quadro } from '../tema';
import { gatilho, type CenaDe, type Palavra } from '../tipos';

export interface PropsCena<C> { c: C; q: Quadro; cor: string; dur: number; atraso: number; palavras: Palavra[] }
export const useT = () => useCurrentFrame() / useVideoConfig().fps;

/** Gancho: mensagens se acumulam cada vez mais rápido até um pedido se soltar da pilha e cair. */
export const Mensagens: React.FC<PropsCena<CenaDe<'mensagens'>>> = ({ c, q, atraso, palavras, dur }) => {
  const t = useT(), { u } = q, cai = gatilho(c, palavras, atraso, dur * 0.62);
  // Só o que cabe na altura do quadro, para o pedido perdido não sair por cima antes de cair.
  const mensagens = c.mensagens.slice(0, Math.floor((q.legenda.y - q.topo) / (124 * u)) + 1), n = mensagens.length;
  // Intervalos que encurtam: a pilha acelera.
  const quando = (i: number) => (cai - 0.25) * (1 - Math.pow(1 - i / (n + 1), 1.9)) - 0.95;
  const q0 = vai(t, cai, 0.32, 0, 1, EASE.saida), queda = vai(t, cai + 0.3, 0.85, 0, 1, EASE.entrada), linha = 124 * u, larg = q.deitado ? 1100 * u : q.w - 110 * u;
  const chegaram = mensagens.filter((_, i) => t > quando(i)).length, meio = Math.floor(n * 0.42);
  const sobe = mensagens.reduce((s, _, i) => s + vai(t, quando(i), 0.28), 0);
  const base = q.legenda.y - 40 * u, total = 40 - (n - chegaram)  /* termina em 40, como na narração */;
  return (
    <AbsoluteFill style={{ perspective: 1500 * u, perspectiveOrigin: '50% 40%' }}>
      <AbsoluteFill style={{ transform: `rotateX(${10 - vai(t, 0, dur, 0, 5, EASE.suave)}deg) rotateZ(-2.5deg) scale(${1.03 + t * 0.022})`, transformStyle: 'preserve-3d' }}>
        {mensagens.map((m, i) => {
          const p = vai(t, quando(i), 0.28, 0, 1, EASE.mola); if (p <= 0) return null;
          const perdida = i === meio, dir = random(`l${i}`) > 0.62, y = base - (sobe - i) * linha;
          const apaga = perdida ? 1 : 1 - 0.72 * q0;
          const mov = perdida ? `translate3d(${(queda * 60 - (dir ? 1 : -1) * q0 * 80) * u}px, ${queda * 1250 * u - q0 * 14 * u}px, ${q0 * 170 * u + queda * 260 * u}px) rotate(${q0 * -5 + queda * 24}deg)` : `translate3d(0, ${q0 * 10 * u}px, ${-q0 * 90 * u}px)`;
          return (
            <div key={i} style={{ position: 'absolute', left: (q.w - larg) / 2, width: larg, top: y, display: 'flex', justifyContent: dir ? 'flex-end' : 'flex-start', opacity: Math.min(1, p) * apaga, transform: `${mov} scale(${0.7 + 0.3 * p})`, zIndex: perdida ? 50 : i }}>
              <Balao texto={perdida ? c.perdida : m} u={u} destaque={perdida && q0 > 0.02} tamanho={38} />
            </div>
          );
        })}
      </AbsoluteFill>
      <div style={{ position: 'absolute', top: q.topo, left: 0, right: 0, display: 'flex', justifyContent: 'center', opacity: 1 - q0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 18 * u, padding: `${18 * u}px ${34 * u}px`, borderRadius: 99 * u, background: 'rgba(16,16,16,.96)', border: `${2 * u}px solid ${alfa(COR.laranja, 0.8)}`, fontFamily: TITULO, fontWeight: 700, fontSize: 42 * u, color: '#fff', transform: `scale(${1 + 0.05 * Math.max(0, 1 - ((t * 5) % 1) * 3)})`, boxShadow: `0 0 ${70 * u}px ${alfa(COR.laranja, 0.4)}` }}>
          <IconeSino s={46 * u} cor={COR.laranja} /><span style={{ fontVariantNumeric: 'tabular-nums' }}>{total}</span> mensagens
        </div>
      </div>
      <AbsoluteFill style={{ background: `linear-gradient(transparent ${(q.legenda.y / q.h) * 100 - (q.compacto ? 24 : 16)}%, rgba(10,10,10,.96) ${(q.legenda.y / q.h) * 100 - (q.compacto ? 10 : 4)}%)` }} />
    </AbsoluteFill>
  );
};

const Cartao: React.FC<{ u: number; w: number; children: React.ReactNode; papel?: boolean }> = ({ u, w, children, papel }) => (
  <div style={{ width: w, padding: 52 * u, borderRadius: (papel ? 10 : 44) * u, background: papel ? '#f3ead9' : 'linear-gradient(160deg,#2a2a2d,#161618)', border: papel ? undefined : `${2 * u}px solid rgba(255,255,255,.12)`, boxShadow: `0 ${50 * u}px ${120 * u}px rgba(0,0,0,.75)`, color: papel ? '#2b2118' : '#fff', fontFamily: CORPO }}>{children}</div>
);

/** Três dores em profundidade: a câmera atravessa um cartão para chegar ao próximo. */
export const Problemas: React.FC<PropsCena<CenaDe<'problemas'>>> = ({ c, q, atraso, palavras, dur }) => {
  const t = useT(), { u } = q, n = c.cartoes.length, Z = 1500 * u;
  const em = c.cartoes.map((k, i) => (i === 0 ? 0 : gatilho(k, palavras, atraso, (dur / n) * i) - 0.3));
  const cam = em.reduce((s, e, i) => (i ? s + vai(t, e, 0.62, 0, 1, EASE.suave) : s), 0) + t * 0.012;
  const w = Math.min(860 * u, q.w - 2 * q.lado), zona = q.deitado ? { x: 0, y: q.topo, w: q.w, h: q.legenda.y - q.topo } : { ...q.visual, y: q.topo, h: q.legenda.y - q.topo };
  return (
    <AbsoluteFill style={{ perspective: 1500 * u }}>
      <AbsoluteFill style={{ transformStyle: 'preserve-3d' }}>
        {c.cartoes.map((k, i) => {
          const d = i - cam, z = -d * Z; if (d < -0.62 || d > 2.2) return null;
          const op = d < -0.12 ? Math.max(0, 1 + (d + 0.12) * 2.6) : d > 0.5 ? Math.max(0, 1 - (d - 0.5) * 1.1) : 1, tt = t - em[i] - 0.25;
          const lado = i % 2 ? 1 : -1;
          return (
            <div key={i} style={{ ...centro(zona), transform: `translate3d(${lado * d * 260 * u}px, ${-Math.max(0, d) * 60 * u}px, ${z}px) rotateY(${lado * (7 - Math.min(1, Math.max(0, tt)) * 3) + d * 10}deg) rotateZ(${lado * -1.2}deg)`, opacity: op, zIndex: 10 - i, filter: d > 0.25 ? `blur(${Math.min(8, d * 7) * u}px)` : undefined }}>
              {k.desenho === 'espera' && <Espera u={u} w={w} tt={tt} texto={k.texto} detalhe={k.detalhe} />}
              {k.desenho === 'comanda' && <Comanda u={u} w={w * 0.86} tt={tt} texto={k.texto} detalhe={k.detalhe} />}
              {k.desenho === 'caixa' && <Caixa u={u} w={w} tt={tt} texto={k.texto} />}
              {k.desenho === 'texto' && <Cartao u={u} w={w}><div style={{ display: 'flex', gap: 28 * u, alignItems: 'center' }}><IconeX s={84 * u} /><div style={{ fontFamily: TITULO, fontWeight: 700, fontSize: 58 * u, lineHeight: 1.15 }}>{k.texto}</div></div>{k.detalhe && <div style={{ marginTop: 22 * u, fontSize: 36 * u, color: COR.cinza }}>{k.detalhe}</div>}</Cartao>}
            </div>
          );
        })}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

const Espera: React.FC<{ u: number; w: number; tt: number; texto: string; detalhe?: string }> = ({ u, w, tt, texto, detalhe }) => {
  const s = 1862 + Math.max(0, tt) * 190, p = Math.min(1, 0.55 + Math.max(0, tt) * 0.22), R = 150;
  return (
    <Cartao u={u} w={w}>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 34 * u }}>
        <div style={{ position: 'relative', width: 400 * u, height: 400 * u }}>
          <svg viewBox="0 0 360 360" width="100%" height="100%"><circle cx="180" cy="180" r={R} fill="none" stroke="#3a3a3d" strokeWidth="20" /><circle cx="180" cy="180" r={R} fill="none" stroke={COR.vermelho} strokeWidth="20" strokeLinecap="round" pathLength={1} strokeDasharray={`${p} 1`} transform="rotate(-90 180 180)" /></svg>
          <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}><div style={{ fontFamily: TITULO, fontWeight: 750, fontSize: 96 * u, fontVariantNumeric: 'tabular-nums', letterSpacing: '-0.04em' }}>{String(Math.floor(s / 60)).padStart(2, '0')}:{String(Math.floor(s % 60)).padStart(2, '0')}</div><div style={{ color: COR.cinza, fontSize: 32 * u }}>{detalhe ?? 'esperando'}</div></div>
        </div>
        <div style={{ transform: `scale(${vai(tt, 0.35, 0.4, 0, 1, EASE.mola)})` }}><Balao texto={texto} u={u} tamanho={46} /></div>
      </div>
    </Cartao>
  );
};

/** A comanda de papel escorrega e some; fica só o lugar vazio. */
const Comanda: React.FC<{ u: number; w: number; tt: number; texto: string; detalhe?: string }> = ({ u, w, tt, texto, detalhe }) => {
  const s = vai(tt, 0.08, 0.55, 0, 1, EASE.entrada), h = 640 * u;
  return (
    <div style={{ position: 'relative', width: w, height: h }}>
      <div style={{ position: 'absolute', inset: 0, border: `${5 * u}px dashed ${alfa(COR.vermelho, 0.25 + s * 0.65)}`, borderRadius: 14 * u, display: 'flex', flexDirection: 'column', gap: 18 * u, alignItems: 'center', justifyContent: 'center', background: 'rgba(12,12,12,.97)' }}>
        <div style={{ opacity: vai(tt, 0.46, 0.2), transform: `scale(${vai(tt, 0.46, 0.35, 0.6, 1, EASE.mola)})`, textAlign: 'center' }}><IconeX s={130 * u} /><div style={{ fontFamily: TITULO, fontWeight: 750, fontSize: 66 * u, color: '#fff' }}>{detalhe ?? 'Cadê a comanda?'}</div></div>
      </div>
      <div style={{ position: 'absolute', inset: 0, transform: `translate(${s * 720 * u}px, ${s * 520 * u}px) rotate(${-2 + s * 34}deg)`, opacity: 1 - vai(tt, 0.48, 0.12) }}>
        <Cartao u={u} w={w} papel><div style={{ height: h - 104 * u, fontFamily: CORPO }}><div style={{ fontWeight: 800, fontSize: 60 * u, borderBottom: `${4 * u}px dashed #2b211866`, paddingBottom: 18 * u, marginBottom: 26 * u }}>{texto}</div>{['2x hambúrguer', '1x batata, sem sal', '1x suco'].map(l => <div key={l} style={{ fontSize: 46 * u, lineHeight: 1.75, fontWeight: 500 }}>{l}</div>)}</div></Cartao>
      </div>
    </div>
  );
};

const real = (n: number) => 'R$ ' + n.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const Caixa: React.FC<{ u: number; w: number; tt: number; texto: string }> = ({ u, w, tt, texto }) => {
  const dif = vai(tt, 0.75, 0.35, 0, 1, EASE.mola), linha = (r: string, v: React.ReactNode) => <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 44 * u, padding: `${24 * u}px 0`, borderBottom: `${2 * u}px solid rgba(255,255,255,.1)` }}><span style={{ color: COR.cinza }}>{r}</span><span style={{ fontWeight: 650 }}>{v}</span></div>;
  return (
    <Cartao u={u} w={w}>
      <div style={{ fontFamily: TITULO, fontWeight: 750, fontSize: 58 * u, marginBottom: 18 * u }}>{texto}</div>
      {linha('Era para ter', real(1284.5))}{linha('Tem na gaveta', <Contador de={1284.5} para={1137} inicio={0} dur={0.01} formatar={() => real(1284.5 - 147.5 * vai(tt, 0, 0.7))} />)}
      <div style={{ marginTop: 34 * u, padding: `${26 * u}px ${32 * u}px`, borderRadius: 24 * u, background: alfa(COR.vermelho, 0.16), border: `${3 * u}px solid ${COR.vermelho}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontFamily: TITULO, fontWeight: 750, fontSize: 54 * u, color: '#ff8a8a', transform: `scale(${0.8 + dif * 0.2})`, opacity: dif }}><span>Faltando</span><span>{real(147.5)}</span></div>
    </Cartao>
  );
};
