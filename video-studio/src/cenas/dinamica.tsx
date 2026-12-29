import { AbsoluteFill, Freeze, Img, Sequence, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { Etiqueta } from '../anim/elementos';
import { TextoCinetico } from '../anim/texto';
import { Midia, medidas } from '../anim/aparelhos';
import gravacoes from '../../public/gravacoes/gravacoes.json';
import { COR, EASE, TITULO, alfa, vai, type Quadro } from '../tema';
import { gatilho, type CenaDe, type Palavra } from '../tipos';
import { useT, type PropsCena } from './problema';

const GRAV = gravacoes as Record<string, { dur: number; marcas: Record<string, number> }>;
export const dadosGravacao = (src: string) => GRAV[src.replace(/^gravacoes\//, '').replace(/\.mp4$/, '')];
export const temposBatidas = (c: CenaDe<'gritos'>, palavras: Palavra[], atraso: number, dur: number) => c.batidas.map((b, i) => (i ? gatilho(b, palavras, atraso, (dur / c.batidas.length) * i) - 0.05 : 0));
export const temposClipes = (c: CenaDe<'gravacao'>, palavras: Palavra[], atraso: number, dur: number) => c.clipes.map((k, i) => (i ? gatilho(k, palavras, atraso, (dur / c.clipes.length) * i) - 0.12 : 0));

/** Letreiros gigantes, vazados, correndo em sentidos opostos atrás de tudo. Dão profundidade sem competir com o assunto. */
export const Letreiro: React.FC<{ texto: string; q: Quadro; cor: string; opaco?: number; giro?: number; tamanho?: number }> = ({ texto, q, cor, opaco = 0.16, giro = -8, tamanho = 230 }) => {
  const t = useT(), s = tamanho * q.u, linhas = Math.ceil(q.h / (s * 1.02)) + 3, rep = `${texto} `.repeat(Math.ceil((q.w * 2.6) / (s * 0.6 * (texto.length + 1))) + 1);
  return (
    <AbsoluteFill style={{ overflow: 'hidden', opacity: opaco }}><div style={{ position: 'absolute', left: -q.w * 0.6, top: -s * 1.3, transform: `rotate(${giro}deg)`, transformOrigin: '50% 50%' }}>
      {Array.from({ length: linhas }, (_, i) => <div key={i} style={{ fontFamily: TITULO, fontWeight: 800, fontSize: s, lineHeight: 1.02, letterSpacing: '-0.05em', whiteSpace: 'nowrap', color: i % 3 === 1 ? cor : 'transparent', WebkitTextStroke: i % 3 === 1 ? undefined : `${2.5 * q.u}px ${i % 2 ? cor : 'rgba(255,255,255,.75)'}`, transform: `translateX(${(i % 2 ? -1 : 1) * (t * 130 + i * 60) * q.u - (i % 2 ? 0 : q.w * 0.5)}px)` }}>{rep}</div>)}
    </div></AbsoluteFill>
  );
};

/** Tipografia que bate no ritmo da fala: a pergunta chega de longe, a resposta explode em laranja. */
export const CenaGritos: React.FC<PropsCena<CenaDe<'gritos'>>> = ({ c, q, cor, atraso, palavras, dur }) => {
  const t = useT(), em = temposBatidas(c, palavras, atraso, dur), i = Math.max(0, em.findLastIndex(e => t >= e)), b = c.batidas[i], ini = em[i], fim = em[i + 1] ?? dur, resposta = b.modo === 'resposta';
  const p = i === 0 ? vai(t, ini - 0.12, 0.3) : vai(t, ini, 0.26), sai = i < em.length - 1 ? vai(t, fim - 0.09, 0.09, 0, 1, EASE.entrada) : 0, vida = t - ini;
  const treme = resposta && vida > 0.05 && vida < 0.4 ? Math.sin(vida * 95) * (1 - vida / 0.4) * 11 * q.u : 0;
  const letras = b.texto.replace(/\*/g, ''), maior = Math.max(...letras.split(/\s+/).map(w => w.length)), larg = q.w - 2 * q.lado;
  // O texto é o maior possível: cabe na largura pela palavra mais comprida e na altura pelo número de linhas.
  const alt = q.h - q.topo - q.base, tam = 0.92 * Math.min(larg / (maior * 0.68), Math.sqrt((larg * alt * (q.deitado ? 0.42 : 0.6)) / (letras.length * 0.72)), (q.deitado ? 230 : 250) * q.u), giro = resposta ? -4 : (i % 2 ? 2.5 : -2.5);
  return (
    <AbsoluteFill>
      {resposta && <AbsoluteFill style={{ background: `radial-gradient(circle at 50% 46%, color-mix(in srgb, ${cor} 86%, #fff), ${cor} 46%, color-mix(in srgb, ${cor} 78%, #000))`, clipPath: `circle(${vai(t, ini, 0.24, 0, 125, EASE.suave)}% at 50% 48%)` }} />}
      <Letreiro texto={(b.letreiro ?? letras).toUpperCase()} q={q} cor={resposta ? COR.preto : cor} opaco={resposta ? 0.1 : 0.13} giro={i % 2 ? 7 : -8} />
      <AbsoluteFill style={{ perspective: 1200 * q.u }}>
        <div style={{ position: 'absolute', left: q.lado, width: larg, top: q.topo, height: alt, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', transform: `translate(${treme}px, ${-treme * 0.6}px) scale(${(resposta ? 1.9 - 0.9 * p : 0.62 + 0.38 * p) * (1 + Math.min(vida, 1.6) * 0.022) * (1 + sai * 0.25)}) rotate(${giro * (resposta ? 1 : 1 - p * 0.4)}deg) rotateX(${(1 - p) * (resposta ? 0 : 32)}deg)`, opacity: Math.min(1, p * 2.2) * (1 - sai), filter: p < 0.97 ? `blur(${(1 - p) * 14 * q.u}px)` : undefined }}>
          <div data-texto={p > 0.97 && !sai ? '' : undefined} style={{ fontFamily: TITULO, fontWeight: 800, fontSize: tam, lineHeight: 0.98, letterSpacing: '-0.055em', textAlign: 'center', textWrap: 'balance', color: resposta ? COR.preto : COR.branco, textShadow: resposta ? undefined : `0 ${8 * q.u}px ${60 * q.u}px rgba(0,0,0,.8)` }}>
            {b.texto.split(/(\*[^*]+\*)/).map((s, k) => (s.startsWith('*') ? <span key={k} style={{ color: resposta ? '#fff' : cor }}>{s.slice(1, -1)}</span> : s))}
          </div>
          {b.apoio && <div data-texto={p > 0.97 && !sai ? '' : undefined} style={{ marginTop: 34 * q.u, fontFamily: TITULO, fontWeight: 650, fontSize: 52 * q.u, color: resposta ? COR.preto : COR.branco, opacity: vai(t, ini + 0.2, 0.25), textAlign: 'center' }}>{b.apoio}</div>}
        </div>
      </AbsoluteFill>
      {i > 0 && <AbsoluteFill style={{ background: '#fff', opacity: (resposta ? 0.4 : 0.14) * (1 - vai(t, ini, 0.13, 0, 1, x => x)) }} />}
    </AbsoluteFill>
  );
};

type Clipe = CenaDe<'gravacao'>['clipes'][number];
/** Trecho da gravação real, congelando no último quadro se a cena durar mais que ela. */
const Trecho: React.FC<{ src: string; de?: number; vel?: number; em: number; style: React.CSSProperties }> = ({ src, de = 0, vel = 1, em, style }) => {
  const { fps } = useVideoConfig(), ini = Math.max(0, Math.round(em * fps)), g = dadosGravacao(src);
  return <Sequence from={ini} layout="none"><Parado limite={g ? Math.floor(((g.dur - de - 0.1) / vel) * fps) : Infinity}><Midia src={src} de={de} vel={vel} style={style} /></Parado></Sequence>;
};
const Parado: React.FC<{ limite: number; children: React.ReactNode }> = ({ limite, children }) => <Freeze frame={Math.max(0, Math.min(useCurrentFrame(), limite))}>{children}</Freeze>;

const Fone: React.FC<{ k: Clipe; em: number; largura: number; cor: string }> = ({ k, em, largura, cor }) => {
  const borda = largura * 0.026, iw = largura - borda * 2, m = medidas(k.src), raio = largura * 0.135, t = useT();
  return (
    <div style={{ position: 'relative', width: largura, height: (iw * m.h) / m.w + borda * 2, borderRadius: raio, background: 'linear-gradient(135deg,#7a7a7e 0%,#1b1b1d 16%,#0c0c0d 50%,#1b1b1d 84%,#8b8b90 100%)', boxShadow: `0 ${largura * 0.12}px ${largura * 0.25}px rgba(0,0,0,.75), 0 0 ${largura * 0.4}px ${alfa(cor, 0.3)}, inset 0 0 0 ${largura * 0.004}px rgba(255,255,255,.28)` }}>
      <div style={{ position: 'absolute', inset: borda, borderRadius: raio - borda, overflow: 'hidden', background: '#000' }}>
        <Trecho src={k.src} de={k.de} vel={k.vel} em={em} style={{ position: 'absolute', left: 0, top: 0, width: iw, height: (iw * m.h) / m.w }} />
        <div style={{ position: 'absolute', inset: 0, background: `linear-gradient(${112 + Math.sin(t * 0.6) * 10}deg, rgba(255,255,255,.13) 0%, transparent 24%)` }} />
      </div>
    </div>
  );
};
/** Tela do computador numa janela: a câmera sai do todo e chega no pedaço que importa. */
const Janela: React.FC<{ src: string; de?: number; vel?: number; em: number; foco?: Clipe['foco']; focoEm: number; w: number; h: number; cor: string }> = ({ src, de, vel, em, foco, focoEm, w, h, cor }) => {
  const t = useT(), m = medidas(src), p = foco ? vai(t, focoEm, 0.8, 0, 1, EASE.suave) : 0, barra = Math.min(w, h) * 0.055, ah = h - barra;
  const ini = Math.max(w / m.w, ah / m.h), z = foco ? ini + (Math.min(w / foco.w, ah / foco.h) - ini) * p : ini, cx = foco ? m.w / 2 + (foco.x + foco.w / 2 - m.w / 2) * p : m.w / 2, cy = foco ? m.h / 2 + (foco.y + foco.h / 2 - m.h / 2) * p : m.h / 2;
  const x = Math.min(0, Math.max(w - m.w * z, w / 2 - cx * z)), y = Math.min(0, Math.max(ah - m.h * z, ah / 2 - cy * z));
  return (
    <div style={{ width: w, height: h, borderRadius: barra * 0.55, overflow: 'hidden', background: '#17181c', boxShadow: `0 ${h * 0.07}px ${h * 0.16}px rgba(0,0,0,.7), 0 0 ${h * 0.18}px ${alfa(cor, 0.28)}, 0 0 0 ${Math.max(1.5, w * 0.002)}px ${alfa(cor, 0.55)}` }}>
      <div style={{ height: barra, background: '#0d0d0e', display: 'flex', alignItems: 'center', gap: barra * 0.22, paddingLeft: barra * 0.4 }}>{[cor, '#4a4a4d', '#4a4a4d'].map((c, i) => <div key={i} style={{ width: barra * 0.26, height: barra * 0.26, borderRadius: '50%', background: c }} />)}</div>
      <div style={{ position: 'relative', height: ah, overflow: 'hidden' }}><Trecho src={src} de={de} vel={vel} em={em} style={{ position: 'absolute', left: x, top: y, width: m.w * z, height: m.h * z }} /></div>
    </div>
  );
};

/** Gravação REAL do sistema em celular, janela de computador ou os dois juntos. Entre trechos o aparelho gira como numa troca de plano. */
export const CenaGravacao: React.FC<PropsCena<CenaDe<'gravacao'>>> = ({ c, q, cor, atraso, palavras, dur }) => {
  const t = useT(), { u } = q, em = temposClipes(c, palavras, atraso, dur), i = Math.max(0, em.findLastIndex(e => t >= e)), k = c.clipes[i], ini = em[i], ult = i === em.length - 1, tipo = k.aparelho ?? 'celular';
  const vir = i ? vai(t, ini, 0.4) : vai(t, -0.02, 0.6), sai = ult ? 0 : vai(t, em[i + 1] - 0.13, 0.13, 0, 1, EASE.entrada), lado = i % 2 ? -1 : 1, vida = t - ini, v = q.visual, temTitulo = !!(k.titulo ?? c.titulo);
  const topo = temTitulo || q.deitado ? v.y : q.topo, fundo = q.deitado ? q.h - q.base : q.legenda.y + q.legenda.h * 0.4, area = { x: v.x, y: topo, w: v.w, h: fundo - topo };
  const giro = `perspective(${1900 * u}px) translateX(${((1 - vir) * lado - sai * lado * -1) * area.w * 0.35}px) rotateY(${(1 - vir) * 62 * lado - sai * 50 * lado + Math.sin(t * 0.8) * 3 - lado * 4}deg) rotateX(${(1 - vir) * 8 + 2}deg) scale(${(0.86 + 0.14 * vir) * (1 + vida * 0.012)})`, op = Math.min(1, vir * 3) * (1 - sai * 0.7), borrado = Math.max(1 - vir, sai) > 0.06 ? `blur(${Math.max(1 - vir, sai) * 9 * u}px)` : undefined;
  const foneL = Math.min(area.w * 0.9, (q.deitado ? 520 : q.compacto ? 560 : 690) * u), foneH = foneL * 2.11, mira = k.mira ?? 0.3, sobra = Math.max(0, foneH - area.h), mira0 = i ? (c.clipes[i - 1].mira ?? 0.3) : mira;
  const m = mira0 + (mira - mira0) * vai(t, ini, 0.9, 0, 1, EASE.suave), yF = area.y + (sobra ? -Math.min(sobra + Math.max(0, m - 0.8) * 650 * u, Math.max(0, m * foneH - area.h / 2)) : (area.h - foneH) / 2);
  const corte = `linear-gradient(transparent ${((area.y - 14 * u) / q.h) * 100}%, #000 ${((area.y + 26 * u) / q.h) * 100}%, #000 ${((fundo - 120 * u) / q.h) * 100}%, transparent ${(fundo / q.h) * 100}%)`;
  const jw = area.w, larga = (k.foco?.w ?? 0) > 860 ? jw * (k.foco!.h / k.foco!.w + 0.05) : Infinity, jh = Math.min(area.h * 0.94, larga, jw * (q.deitado ? 0.625 : q.compacto ? 0.72 : 0.98)), dW = q.deitado ? area.w * 0.94 : area.w, dH = q.deitado ? dW * 0.6 : Math.min(area.h * 0.5, dW * 0.6), dF = Math.min(dW * 0.44, area.h * 0.36), g = dadosGravacao(k.src), focoEm = ini + (k.focoEm ?? 0.5);
  return (
    <AbsoluteFill>
      {c.letreiro && <Letreiro texto={c.letreiro.toUpperCase()} q={q} cor={cor} opaco={0.11} tamanho={250} />}
      {temTitulo && <div style={{ position: 'absolute', left: q.titulo.x, top: q.titulo.y, width: q.titulo.w, height: q.titulo.h, display: 'flex', alignItems: 'center', justifyContent: q.deitado ? 'flex-start' : 'center' }}><TextoCinetico key={i} texto={(k.titulo ?? c.titulo)!} tamanho={(q.deitado ? 88 : q.compacto ? 66 : 88) * u} inicio={ini + (i ? 0.02 : -0.05)} passo={0.045} cor={cor} alinhar={q.deitado ? 'left' : 'center'} peso={800} /></div>}
      {tipo === 'celular' && <AbsoluteFill style={{ maskImage: sobra ? corte : undefined, WebkitMaskImage: sobra ? corte : undefined }}><div style={{ position: 'absolute', left: area.x + (area.w - foneL) / 2, top: yF, transform: giro, opacity: op, filter: borrado }}><Fone key={i} k={k} em={ini} largura={foneL} cor={cor} /></div></AbsoluteFill>}
      {tipo === 'janela' && <div style={{ position: 'absolute', left: area.x + (area.w - jw) / 2, top: area.y + (area.h - jh) / 2, transform: giro, opacity: op, filter: borrado }}><Janela key={i} src={k.src} de={k.de} vel={k.vel} em={ini} foco={k.foco} focoEm={focoEm} w={jw} h={jh} cor={cor} /></div>}
      {tipo === 'duo' && k.src2 && <div style={{ position: 'absolute', left: area.x, top: area.y, width: area.w, height: area.h, opacity: op, filter: borrado, transform: `scale(${1 + vida * 0.01})` }}>
        <div style={{ position: 'absolute', left: (area.w - dW) / 2, top: q.deitado ? 0 : area.h * 0.02, transform: `perspective(${1900 * u}px) translateX(${(1 - vir) * 500 * u}px) rotateY(${-7 + Math.sin(t * 0.7) * 2}deg)` }}><Janela src={k.src2} de={k.de2} vel={k.vel} em={ini} foco={k.foco} focoEm={focoEm} w={dW} h={dH} cor={cor} /></div>
        <div style={{ position: 'absolute', left: q.deitado ? -dF * 0.35 : area.w * 0.05, top: q.deitado ? area.h - dF * 2.05 : area.h - dF * 2.0, transform: `perspective(${1900 * u}px) translateX(${-(1 - vir) * 500 * u}px) rotateY(${9 + Math.sin(t * 0.7) * 2}deg)` }}><Fone k={k} em={ini} largura={dF} cor={cor} /></div>
        {!q.deitado && k.rotulos && k.rotulos.map((r, j) => <div key={j} style={{ position: 'absolute', right: 20 * u, top: area.h * (0.62 + j * 0.1), opacity: vai(t, ini + 0.35 + j * 0.25, 0.25), transform: `translateX(${(1 - vai(t, ini + 0.35 + j * 0.25, 0.4)) * 80 * u}px)` }}><Etiqueta texto={r} u={u} cor={cor} tamanho={34} /></div>)}
      </div>}
      {k.selo && g && <div style={{ position: 'absolute', left: 0, right: 0, top: q.deitado ? q.topo : fundo - 250 * u, display: 'flex', justifyContent: 'center', transform: `scale(${0.6 + 0.4 * vai(t, ini + (k.seloEm ?? 0.7), 0.35, 0, 1, EASE.mola)})`, opacity: vai(t, ini + (k.seloEm ?? 0.7), 0.12) * (1 - sai) }}><Etiqueta texto={k.selo} u={u} cor={cor} sino tamanho={44} /></div>}
    </AbsoluteFill>
  );
};

/** Comanda REAL do sistema (imagem da tela de impressão) saindo de uma impressora térmica desenhada, sem marca de fabricante. */
export const CenaImpressora: React.FC<PropsCena<CenaDe<'impressora'>>> = ({ c, q, cor, atraso, palavras, dur }) => {
  const t = useT(), { u } = q, v = q.visual, m = medidas(c.src), entra = vai(t, -0.02, 0.5), pw = Math.min(v.w * 0.62, 560 * u), ph = (pw * m.h) / m.w, folga = 26 * u;
  const alto = 170 * u, base = q.legenda.y - 20 * u - alto, tempo = Math.min(2.2, dur * 0.5);
  // O papel sai em trancos, linha a linha, como numa térmica. Se for mais alto que o espaço, o topo some por cima.
  const p = vai(t, 0.35, tempo, 0, 1, x => x), passo = Math.min(1, Math.floor(p * 26) / 26 + Math.min(1, ((p * 26) % 1) * 2.5) / 26), saiu = passo * (ph + folga * 2);
  const treme = p > 0 && p < 1 ? Math.sin(t * 90) * 1.6 * u : 0, x = v.x + (v.w - pw) / 2 - folga, w = pw + folga * 2;
  const corte = `linear-gradient(transparent ${((v.y - 10 * u) / q.h) * 100}%, #000 ${((v.y + 50 * u) / q.h) * 100}%)`;
  return (
    <AbsoluteFill>
      {c.letreiro && <Letreiro texto={c.letreiro.toUpperCase()} q={q} cor={cor} opaco={0.11} tamanho={250} />}
      {c.titulo && <div style={{ position: 'absolute', left: q.titulo.x, top: q.titulo.y, width: q.titulo.w, height: q.titulo.h, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><TextoCinetico texto={c.titulo} tamanho={88 * u} inicio={-0.05} passo={0.045} cor={cor} alinhar="center" /></div>}
      <AbsoluteFill style={{ transform: `translateY(${(1 - entra) * 300 * u}px)`, opacity: Math.min(1, entra * 3) }}>
        <AbsoluteFill style={{ maskImage: corte, WebkitMaskImage: corte }}>
          <div style={{ position: 'absolute', left: x, top: 0, width: w, height: base + 40 * u, overflow: 'hidden' }}>
            <div style={{ position: 'absolute', left: 0, top: base + 40 * u - saiu, width: w, height: ph + folga * 2 + 60 * u, background: 'linear-gradient(90deg,#e9e7e2,#fff 12%,#fff 88%,#e4e2dd)', boxShadow: `0 0 ${50 * u}px rgba(0,0,0,.6)` }}><Img src={staticFile(c.src)} style={{ position: 'absolute', left: folga, top: folga, width: pw, height: ph }} /></div>
          </div>
          {c.marcas?.map((k, i) => { const em = Math.max(gatilho(k, palavras, atraso, tempo * k.y + 0.6), 0.35 + ((k.y * ph + folga + 60 * u) / (ph + folga * 2)) * tempo), a = vai(t, em, 0.35, 0, 1, EASE.mola), y = base + 40 * u - saiu + folga + k.y * ph; return <div key={i} style={{ position: 'absolute', [i % 2 ? 'left' : 'right']: q.lado, top: y, opacity: vai(t, em, 0.12), transform: `translateY(-50%) scale(${0.6 + 0.4 * a})` }}><Etiqueta texto={k.texto} u={u} cor={cor} tamanho={34} /></div>; })}
        </AbsoluteFill>
        <div style={{ position: 'absolute', left: x - 70 * u, top: base + treme, width: w + 140 * u, height: alto, borderRadius: 34 * u, background: 'linear-gradient(180deg,#4a4a4e 0%,#2a2a2d 22%,#17171a 100%)', boxShadow: `0 ${40 * u}px ${90 * u}px rgba(0,0,0,.8), 0 0 ${90 * u}px ${alfa(cor, 0.28)}, inset 0 ${2 * u}px 0 rgba(255,255,255,.25)` }}>
          <div style={{ position: 'absolute', left: 46 * u, right: 46 * u, top: 28 * u, height: 16 * u, borderRadius: 8 * u, background: '#050505' }} />
          <div style={{ position: 'absolute', right: 56 * u, bottom: 42 * u, width: 18 * u, height: 18 * u, borderRadius: '50%', background: p < 1 ? cor : COR.verde, boxShadow: `0 0 ${18 * u}px ${p < 1 ? cor : COR.verde}`, opacity: p < 1 ? 0.5 + 0.5 * Math.abs(Math.sin(t * 14)) : 1 }} />
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
