import { AbsoluteFill, Img, staticFile } from 'remotion';
import { BotaoCTA, Etiqueta, IconeCerto, IconeX, LogoRevelado } from '../anim/elementos';
import { TextoCinetico } from '../anim/texto';
import { COR, CORPO, EASE, TITULO, alfa, centro, vai, type Quadro } from '../tema';
import { gatilho, type CenaDe } from '../tipos';
import { Titulo } from './produto';
import { useT, type PropsCena } from './problema';

const livre = (q: Quadro) => ({ x: q.lado, y: q.topo, w: q.w - 2 * q.lado, h: q.legenda.y - q.topo });
const vidro = (u: number): React.CSSProperties => ({ background: 'linear-gradient(160deg,rgba(42,42,45,.96),rgba(20,20,22,.96))', border: `${2 * u}px solid rgba(255,255,255,.12)`, borderRadius: 34 * u, boxShadow: `0 ${26 * u}px ${70 * u}px rgba(0,0,0,.55)`, color: '#fff', fontFamily: CORPO });

export const CenaTexto: React.FC<PropsCena<CenaDe<'texto'>>> = ({ c, q, cor, dur }) => {
  const t = useT(), n = c.linhas.length, passo = Math.min(0.9, (dur - 0.8) / n);
  return <div style={{ ...centro(livre(q)), flexDirection: 'column', gap: 34 * q.u, transform: `scale(${1 + t * 0.012})` }}>{c.linhas.map((l, i) => <TextoCinetico key={i} texto={l} tamanho={(n > 2 ? 92 : 116) * q.u * (q.compacto ? 0.84 : 1)} inicio={0.05 + i * passo} cor={cor} peso={750} />)}</div>;
};

export const CenaAntesDepois: React.FC<PropsCena<CenaDe<'antesDepois'>>> = ({ c, q, cor, atraso, palavras, dur }) => {
  const t = useT(), { u } = q, z = q.deitado ? q.visual : { ...q.visual }, vira = gatilho(c, palavras, atraso, dur * 0.45), p = vai(t, vira, 0.8, 0, 1, EASE.suave);
  const lado = (itens: string[], bom: boolean, ini: number) => (
    <div style={{ position: 'absolute', inset: 0, ...vidro(u), background: bom ? `linear-gradient(160deg, ${alfa(cor, 0.34)}, transparent 60%), #17120f` : 'linear-gradient(160deg,#2b2b2e,#131314)', padding: `${54 * u}px ${54 * u}px`, display: 'flex', flexDirection: 'column', gap: 34 * u, justifyContent: 'center' }}>
      <div style={{ fontFamily: TITULO, fontWeight: 750, fontSize: 66 * u, color: bom ? cor : COR.cinza }}>{bom ? 'Com NextMenu' : 'Antes'}</div>
      {itens.map((x, i) => { const a = vai(t, ini + i * 0.28, 0.45); return <div key={i} style={{ display: 'flex', gap: 24 * u, alignItems: 'center', fontSize: (q.compacto ? 42 : 50) * u, fontWeight: 550, lineHeight: 1.25, opacity: a, transform: `translateX(${(1 - a) * 50 * u}px)` }}><div style={{ flexShrink: 0 }}>{bom ? <IconeCerto s={58 * u} cor={cor} p={a} /> : <IconeX s={58 * u} />}</div>{x}</div>; })}
    </div>);
  return (<AbsoluteFill><Titulo texto={c.titulo} q={q} cor={cor} />
    <div style={{ position: 'absolute', left: z.x, top: z.y, width: z.w, height: z.h, opacity: vai(t, 0, 0.3) }}>
      {lado(c.antes, false, 0.35)}<div style={{ position: 'absolute', inset: 0, clipPath: `inset(-20% -20% -20% ${(1 - p) * 120 - 20}%)` }}>{lado(c.depois, true, vira + 0.35)}</div>
      {p > 0 && p < 1 && <div style={{ position: 'absolute', top: -20 * u, bottom: -20 * u, left: `${(1 - p) * 100}%`, width: 8 * u, background: '#fff', boxShadow: `0 0 ${60 * u}px ${16 * u}px ${cor}` }} />}
    </div></AbsoluteFill>);
};

export const CenaPlanos: React.FC<PropsCena<CenaDe<'planos'>>> = ({ c, q, cor }) => {
  const t = useT(), { u } = q, z = q.visual, h = Math.min((z.h - 90 * u) / c.planos.length - 26 * u, 270 * u);
  return (<AbsoluteFill><Titulo texto={c.titulo} q={q} cor={cor} />
    <div style={{ ...centro(z), flexDirection: 'column', gap: 26 * u }}>
      {c.planos.map((p, i) => { const a = vai(t, 0.35 + i * 0.35, 0.6, 0, 1, EASE.mola); return (
        <div key={i} style={{ ...vidro(u), width: z.w * (p.destaque ? 1 : 0.95), height: h, boxSizing: 'border-box', padding: `0 ${44 * u}px`, display: 'flex', alignItems: 'center', justifyContent: 'space-between', opacity: vai(t, 0.35 + i * 0.35, 0.2), transform: `translateY(${(1 - a) * 120 * u}px)`, ...(p.destaque ? { border: `${4 * u}px solid ${cor}`, boxShadow: `0 0 ${80 * u}px ${alfa(cor, 0.4)}` } : {}) }}>
          <div><div style={{ fontFamily: TITULO, fontWeight: 750, fontSize: 58 * u }}>{p.nome}</div><div style={{ color: '#d6d3d1', fontSize: 34 * u, marginTop: 6 * u, maxWidth: z.w * 0.46 }}>{p.detalhe}</div></div>
          <div style={{ textAlign: 'right', fontFamily: TITULO, fontWeight: 750, fontSize: 64 * u, color: p.destaque ? cor : '#fff', whiteSpace: 'nowrap', letterSpacing: '-0.03em' }}>{p.preco}<div style={{ fontFamily: CORPO, fontSize: 30 * u, fontWeight: 500, color: '#d6d3d1', letterSpacing: 0 }}>por mês</div></div>
        </div>); })}
      {c.rodape && <div style={{ color: '#d6d3d1', fontFamily: CORPO, fontSize: 32 * u, textAlign: 'center', opacity: vai(t, 1.5, 0.5) }}>{c.rodape}</div>}
    </div></AbsoluteFill>);
};

export const CenaLista: React.FC<PropsCena<CenaDe<'lista'>>> = ({ c, q, cor, atraso, palavras, dur }) => {
  const t = useT(), { u } = q, z = q.visual, n = c.itens.length;
  return (<AbsoluteFill><Titulo texto={c.titulo} q={q} cor={cor} />
    <div style={{ ...centro(z), flexDirection: 'column', gap: 30 * u, perspective: 1500 * u }}>
      {c.itens.map((k, i) => { const e = gatilho(k, palavras, atraso, 0.4 + (i * (dur - 1.2)) / n) - 0.1, a = vai(t, e, 0.5, 0, 1, EASE.mola); return (
        <div key={i} style={{ ...vidro(u), width: z.w, boxSizing: 'border-box', padding: `${(q.compacto ? 26 : 40) * u}px ${44 * u}px`, display: 'flex', alignItems: 'center', gap: 34 * u, fontSize: (q.compacto ? 44 : 52) * u, fontWeight: 600, lineHeight: 1.25, opacity: vai(t, e, 0.2), transform: `translateX(${(1 - a) * 160 * u}px) rotateY(${(1 - a) * -24}deg)` }}>
          <div style={{ flexShrink: 0, width: 92 * u, height: 92 * u, borderRadius: 26 * u, background: cor, color: COR.preto, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: TITULO, fontWeight: 800, fontSize: 54 * u }}>{c.numerada ? i + 1 : <IconeCerto s={58 * u} cor={COR.preto} p={vai(t, e + 0.2, 0.4)} />}</div>{k.texto}
        </div>); })}
    </div></AbsoluteFill>);
};

export const CenaOferta: React.FC<PropsCena<CenaDe<'oferta'>>> = ({ c, q, cor }) => {
  const t = useT(), { u } = q, p = vai(t, 0.35, 0.5, 0, 1, EASE.mola), z = livre(q);
  return (<div style={{ ...centro(z), flexDirection: 'column', gap: 26 * u, textAlign: 'center', color: '#fff', fontFamily: TITULO }}>
    {c.selo && <div style={{ opacity: vai(t, 0.05, 0.3) }}><Etiqueta texto={c.selo} u={u} cor={cor} tamanho={38} /></div>}
    {c.antes && <TextoCinetico texto={c.antes} tamanho={74 * u} inicio={0.1} cor={cor} peso={650} />}
    <div style={{ fontWeight: 800, fontSize: Math.min(300 * u, (z.w / Math.max(3, c.valor.length)) * 1.62), lineHeight: 1, letterSpacing: '-0.06em', color: cor, transform: `scale(${1.9 - 0.9 * p})`, opacity: vai(t, 0.35, 0.12), textShadow: `0 0 ${110 * u}px ${alfa(cor, 0.6)}` }}>{c.valor}</div>
    {c.depois && <TextoCinetico texto={c.depois} tamanho={66 * u} inicio={0.85} cor={cor} peso={600} />}
  </div>);
};

export const CenaDepoimento: React.FC<PropsCena<CenaDe<'depoimento'>>> = ({ c, q, cor }) => {
  if (!c.autorizado) throw new Error('Depoimento sem autorização: só use falas reais e autorizadas por escrito (campo "autorizado").');
  const t = useT(), { u } = q;
  return (<div style={centro(livre(q))}><div style={{ ...vidro(u), padding: 70 * u, maxWidth: 1100 * u, display: 'flex', flexDirection: 'column', gap: 40 * u, transform: `translateY(${vai(t, 0, 0.7, 120, 0) * u}px)`, opacity: vai(t, 0, 0.3) }}>
    <div style={{ fontFamily: TITULO, fontWeight: 800, fontSize: 190 * u, lineHeight: 0.6, height: 90 * u, color: cor }}>“</div>
    <TextoCinetico texto={c.citacao} tamanho={64 * u} inicio={0.3} cor={cor} alinhar="left" peso={600} />
    <div style={{ display: 'flex', gap: 28 * u, alignItems: 'center', opacity: vai(t, 0.9, 0.5) }}>{c.foto && <Img src={staticFile(c.foto)} style={{ width: 120 * u, height: 120 * u, borderRadius: '50%', objectFit: 'cover' }} />}<div><div style={{ fontWeight: 700, fontSize: 44 * u }}>{c.autor}</div><div style={{ color: '#d6d3d1', fontSize: 36 * u }}>{c.loja}</div></div></div>
  </div></div>);
};

export const CenaGrafico: React.FC<PropsCena<CenaDe<'grafico'>>> = ({ c, q, cor }) => {
  const t = useT(), { u } = q, z = q.visual, max = Math.max(...c.barras.map(b => b.valor));
  return (<AbsoluteFill><Titulo texto={c.titulo} q={q} cor={cor} />
    <div style={{ position: 'absolute', left: z.x, top: z.y, width: z.w, height: z.h, ...vidro(u), boxSizing: 'border-box', padding: 50 * u, display: 'flex', flexDirection: 'column' }}>
      <div style={{ flex: 1, display: 'flex', alignItems: 'flex-end', gap: 18 * u }}>{c.barras.map((b, i) => { const a = vai(t, 0.3 + i * 0.07, 0.7); return <div key={i} style={{ flex: 1, height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', gap: 14 * u, textAlign: 'center', fontSize: 30 * u, color: '#d6d3d1' }}><div style={{ height: `${(b.valor / max) * 86 * a}%`, borderRadius: `${12 * u}px ${12 * u}px 0 0`, background: `linear-gradient(${cor}, color-mix(in srgb, ${cor} 60%, #000))`, boxShadow: b.valor === max ? `0 0 ${50 * u}px ${alfa(cor, 0.6)}` : undefined }} />{b.rotulo}</div>; })}</div>
      <div style={{ marginTop: 26 * u, fontSize: 28 * u, color: COR.cinza, textAlign: 'center' }}>{c.observacao}</div>
    </div></AbsoluteFill>);
};

/** Assinatura: logotipo oficial, chamada para ação e contato. Segura no quadro pelo menos 1 segundo. */
export const CenaMarca: React.FC<PropsCena<CenaDe<'marca'>>> = ({ c, q, cor, atraso, palavras }) => {
  const t = useT(), { u } = q, z = livre(q), cta = gatilho(c, palavras, atraso, 0.95);
  return (
    <div style={{ ...centro(z), flexDirection: 'column', gap: (q.compacto ? 64 : 96) * u, transform: `scale(${1 + t * 0.006})` }}>
      <LogoRevelado largura={Math.min(z.w * 0.94, 940 * u)} inicio={-0.12} cor={cor} />
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 40 * u }}>
        <BotaoCTA texto={c.cta} u={u} inicio={cta} cor={cor} tamanho={54} />
        {c.contato && <div style={{ fontFamily: TITULO, fontWeight: 600, fontSize: 46 * u, color: '#fff', opacity: vai(t, cta + 0.35, 0.4), letterSpacing: '-0.02em' }}>{c.contato}</div>}
      </div>
    </div>
  );
};
