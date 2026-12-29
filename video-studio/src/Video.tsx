import { AbsoluteFill, Audio, Sequence, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { Acabamento, Ambiente } from './anim/ambiente';
import { Legendas } from './anim/legendas';
import { CenaGravacao, CenaGritos, CenaImpressora, dadosGravacao, temposBatidas, temposClipes } from './cenas/dinamica';
import { CenaAntesDepois, CenaDepoimento, CenaGrafico, CenaLista, CenaMarca, CenaOferta, CenaPlanos, CenaTexto } from './cenas/mensagem';
import { Mensagens, Problemas } from './cenas/problema';
import { CenaCelular, CenaNotebook, CenaPaineis, CenaReuniao } from './cenas/produto';
import { Fiscal } from './Fiscal';
import { VazamentoDeLuz } from './remocn/light-leak';
import { COR, CORPO, EASE, useQuadro, vai } from './tema';
import { gatilho, linhaDoTempo, type Cena, type Projeto } from './tipos';

const CENAS = { mensagens: Mensagens, problemas: Problemas, celular: CenaCelular, paineis: CenaPaineis, notebook: CenaNotebook, reuniao: CenaReuniao, texto: CenaTexto, antesDepois: CenaAntesDepois, planos: CenaPlanos, lista: CenaLista, oferta: CenaOferta, depoimento: CenaDepoimento, grafico: CenaGrafico, gritos: CenaGritos, gravacao: CenaGravacao, impressora: CenaImpressora, marca: CenaMarca } as const;
const COM_TELAS = new Set(['celular', 'paineis', 'notebook', 'reuniao', 'gravacao', 'impressora']);
export type Linha = ReturnType<typeof linhaDoTempo>[number];

/** Efeitos sonoros de cada cena, presos aos mesmos gatilhos da animação. */
export function efeitos(c: Cena, l: Linha): { som: string; em: number; vol: number }[] {
  const g = (x: { palavra?: string; em?: number }, padrao: number) => gatilho(x, l.palavras, l.atraso, padrao);
  switch (c.tipo) {
    case 'mensagens': { const q = g(c, l.duracao * 0.62); return [...[0.02, 0.32, 0.58, 0.8, 0.98].map(k => ({ som: 'estalo', em: k * (q - 0.3), vol: 0.3 })), { som: 'erro', em: q, vol: 0.5 }]; }
    case 'problemas': return c.cartoes.flatMap((k, i) => i ? [{ som: 'vento', em: g(k, (l.duracao / c.cartoes.length) * i) - 0.35, vol: 0.4 }] : []);
    case 'celular': return [{ som: 'vento', em: 0, vol: 0.35 }, ...c.telas.flatMap((s, i) => s.toque ? [{ som: 'toque', em: (i ? g(s, (l.duracao / c.telas.length) * i) : 0) + (s.toqueEm ?? 0.8), vol: 0.55 }] : []), ...(c.cartoes ?? []).map((k, i) => ({ som: i ? 'estalo' : 'aviso', em: g(k, l.duracao * (0.6 + i * 0.15)) - 0.1, vol: 0.55 }))];
    case 'paineis': return c.itens.map((k, i) => ({ som: 'vento', em: i ? g(k, (l.duracao / c.itens.length) * i) - 0.38 : 0, vol: 0.32 }));
    case 'reuniao': return [{ som: 'vento', em: 0.05, vol: 0.4 }, { som: 'estalo', em: 0.5, vol: 0.4 }];
    case 'lista': return c.itens.map((k, i) => ({ som: 'estalo', em: g(k, 0.4 + (i * (l.duracao - 1.2)) / c.itens.length), vol: 0.4 }));
    case 'antesDepois': return [{ som: 'vento', em: g(c, l.duracao * 0.45), vol: 0.5 }];
    case 'oferta': return [{ som: 'impacto', em: 0.4, vol: 0.5 }];
    case 'gritos': return temposBatidas(c, l.palavras, l.atraso, l.duracao).map((em, i) => ({ som: c.batidas[i].modo === 'resposta' ? 'batida' : 'vento', em: Math.max(0, em - (c.batidas[i].modo === 'resposta' ? 0 : 0.2)), vol: c.batidas[i].modo === 'resposta' ? 0.36 : i ? 0.3 : 0.14 }));  // baixos o bastante para não cobrir a fala que começa junto
    // Os toques e avisos soam no instante em que aconteceram na gravação.
    case 'gravacao': { const em = temposClipes(c, l.palavras, l.atraso, l.duracao); return c.clipes.flatMap((k, i) => { const fim = em[i + 1] ?? l.duracao, vel = k.vel ?? 1, m = (src: string | undefined, de = 0) => Object.entries(src ? dadosGravacao(src)?.marcas ?? {} : {}).map(([n, s]) => ({ som: n === 'novo' ? 'aviso' : n === 'recebido' ? 'confirma' : 'toque', em: em[i] + (s - de) / vel + (n === 'novo' || n === 'recebido' ? 0 : 0.17), vol: n === 'novo' ? 0.7 : 0.45 })).filter(x => x.em >= em[i] && x.em < fim - 0.1); return [{ som: 'vento', em: Math.max(0, em[i] - 0.12), vol: 0.32 }, ...m(k.src, k.de), ...m(k.src2, k.de2), ...(k.selo ? [{ som: 'estalo', em: em[i] + (k.seloEm ?? 0.7), vol: 0.4 }] : [])]; }); }
    case 'impressora': return [{ som: 'vento', em: 0, vol: 0.35 }, ...Array.from({ length: 10 }, (_, i) => ({ som: 'estalo', em: 0.35 + (i * Math.min(2.2, l.duracao * 0.5)) / 10, vol: 0.16 })), { som: 'confirma', em: 0.4 + Math.min(2.2, l.duracao * 0.5), vol: 0.3 }];
    case 'marca': return [{ som: 'brilho', em: 0.35, vol: 0.45 }, { som: 'estalo', em: g(c, 0.95), vol: 0.45 }];
    default: return [];
  }
}

const UmaCena: React.FC<{ p: Projeto; c: Cena; l: Linha; primeira: boolean; ultima: boolean; soLegenda?: boolean }> = ({ p, c, l, primeira, ultima, soLegenda }) => {
  const q = useQuadro(p.formato), C = CENAS[c.tipo] as unknown as React.FC<Record<string, unknown>>, modo = c.legenda ?? 'normal';
  const t = useCurrentFrame() / useVideoConfig().fps;
  // Corte com empurrão de câmera: a cena que sai acelera para a frente e a próxima chega assentando.
  const sai = ultima ? 0 : vai(t, l.duracao - 0.2, 0.2, 0, 1, EASE.entrada), chega = primeira ? 1 : vai(t, -0.04, 0.4);
  return (<>
    {soLegenda || <AbsoluteFill data-saindo={sai > 0.02 ? '' : undefined} style={{ transform: `scale(${(1 + sai * 0.16) * (0.9 + chega * 0.1)})`, filter: sai > 0.02 ? `blur(${sai * 7 * q.u}px)` : undefined, opacity: 1 - sai * 0.35 }}><C c={c} q={q} cor={p.cor} dur={l.duracao} atraso={l.atraso} palavras={l.palavras} /></AbsoluteFill>}
    {p.legendas && modo !== 'nao' && l.palavras.length > 0 && <Legendas palavras={l.palavras} atraso={l.atraso} q={q} cor={p.cor} grande={modo === 'grande'} fimCena={l.duracao} />}
    {p.aviso && !soLegenda && COM_TELAS.has(c.tipo) && <div style={{ position: 'absolute', left: 0, right: 0, top: q.legenda.y + q.legenda.h + 14 * q.u, textAlign: 'center', fontFamily: CORPO, fontSize: 23 * q.u, color: 'rgba(255,255,255,.62)', opacity: vai(t, 0.3, 0.4) }}>{p.aviso}</div>}
  </>);
};

export const Video: React.FC<Projeto> = p => {
  const { fps, width, height} = useVideoConfig(), f = useCurrentFrame(), t = f / fps, linha = linhaDoTempo(p), F = (s: number) => Math.round(s * fps);
  const atual = Math.max(0, linha.findLastIndex(l => t >= l.inicio)), tipo = p.cenas[atual].tipo;
  const forca = { mensagens: 0.55, problemas: 0.4, marca: 1.25, oferta: 1.25, reuniao: 1.1 }[tipo as string] ?? 0.95;
  // A trilha abaixa enquanto há voz e volta nas pausas.
  const volMusica = (fr: number) => {
    const s = fr / fps, l = linha.find(x => s >= x.inicio && s < x.inicio + x.duracao);
    if (!l?.palavras.length) return p.trilha.volume;
    const a = l.inicio + l.atraso, b = a + l.palavras.at(-1)!.f, voz = vai(s, a - 0.18, 0.18) * (1 - vai(s, b, 0.35));
    return p.trilha.volume * (1 - 0.56 * voz);
  };
  return (
    <AbsoluteFill style={{ backgroundColor: COR.fundo }}><Fiscal>
      <Ambiente cor={p.cor} forca={forca} luz={tipo === 'marca' ? [50, 44] : [50 + (atual % 2 ? 14 : -14), 38]} piso={tipo === 'mensagens' ? 0.25 : 0.5} />
      {p.cenas.map((c, i) => {
        const l = linha[i], ini = F(l.inicio), fim = F(l.inicio + l.duracao);
        return (
          <Sequence key={i} name={`${i + 1}. ${c.tipo}`} from={ini} durationInFrames={Math.max(1, fim - ini)}>
            <UmaCena p={p} c={c} l={l} primeira={i === 0} ultima={i === p.cenas.length - 1} />
            {l.wav && <Sequence from={F(l.atraso)} name="narração"><Audio src={staticFile(l.wav)} /></Sequence>}
            {efeitos(c, l).filter(e => e.em < l.duracao).map((e, k) => <Sequence key={k} from={Math.max(0, F(e.em))} name={`som: ${e.som}`}><Audio src={staticFile(`efeitos/${e.som}.wav`)} volume={e.vol} /></Sequence>)}
          </Sequence>
        );
      })}
      {/* Cortes: vazamento de luz antes das viradas de energia; nos demais, a câmera empurra (ver UmaCena). */}
      {linha.slice(1).map((l, i) => { const forte = ['celular', 'marca'].includes(p.cenas[i + 1].tipo), d = 0.72; if (!forte) return null; return <VazamentoDeLuz key={i} p={vai(t, l.inicio - d / 2, d, 0, 1, x => x)} cor={p.cor} deitado={width > height} intensidade={0.5} inverso={i % 2 === 1} />; })}
      <Acabamento />
      {p.musica && <Audio src={staticFile(p.musica)} volume={volMusica} />}
    </Fiscal></AbsoluteFill>
  );
};

/** Só as legendas, sobre fundo transparente: a produção aplica por cima do vídeo limpo e entrega as duas versões. */
export const CamadaLegendas: React.FC<Projeto> = p => {
  const { fps } = useVideoConfig(), linha = linhaDoTempo(p), F = (s: number) => Math.round(s * fps);
  return <Fiscal>{p.cenas.map((c, i) => <Sequence key={i} from={F(linha[i].inicio)} durationInFrames={Math.max(1, F(linha[i].inicio + linha[i].duracao) - F(linha[i].inicio))}><UmaCena p={{ ...p, legendas: true }} c={c} l={linha[i]} primeira={i === 0} ultima={i === p.cenas.length - 1} soLegenda /></Sequence>)}</Fiscal>;
};
