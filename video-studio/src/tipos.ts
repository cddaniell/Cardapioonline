import { z } from 'zod';
import { zColor } from '@remotion/zod-types';

/** Recorte de uma tela capturada, em pixels de CSS da captura (ver public/telas/telas.json). */
export const zRecorte = z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number() });
const zImagem = z.object({ src: z.string().describe('Arquivo dentro de public/'), recorte: zRecorte.optional() });
/** `palavra`: a animação acontece quando a narração chega nessa palavra. `em`: segundos (vale se não houver palavra). */
const zGatilho = { palavra: z.string().optional(), em: z.number().optional() };

const base = {
  duracao: z.number().optional().describe('Segundos. Vazio = duração da fala + respiro'),
  fala: z.string().optional().describe('Texto narrado. Aceita [pausa 0.3]'),
  atraso: z.number().optional().describe('Segundos até a fala começar'),
  velocidade: z.number().optional(), estilo: z.string().optional(), intensidade: z.number().optional(),
  arquivo: z.string().optional().describe('WAV gravado por uma pessoa, no lugar da voz sintética'),
  titulo: z.string().optional().describe('*palavra* fica em laranja'),
  legenda: z.enum(['normal', 'grande', 'nao']).optional(),
  energia: z.number().optional().describe('Trilha: 1 pulso, 2 tensão, 3 batida, 4 pico, 5 respiro, 6 final'),
};
const zTela = z.object({ src: z.string(), ...zGatilho, rolar: z.tuple([z.number(), z.number()]).optional(), toque: z.tuple([z.number(), z.number()]).optional(), toqueEm: z.number().optional(), entrada: z.enum(['corte', 'lado', 'baixo']).optional() });

export const zCena = z.discriminatedUnion('tipo', [
  z.object({ tipo: z.literal('mensagens'), ...base, mensagens: z.array(z.string()), perdida: z.string(), ...zGatilho }),
  z.object({ tipo: z.literal('problemas'), ...base, cartoes: z.array(z.object({ desenho: z.enum(['espera', 'comanda', 'caixa', 'texto']), texto: z.string(), detalhe: z.string().optional(), ...zGatilho })) }),
  z.object({ tipo: z.literal('celular'), ...base, telas: z.array(zTela), cartoes: z.array(zImagem.extend({ rotulo: z.string(), texto: z.string().optional(), ...zGatilho })).optional() }),
  z.object({ tipo: z.literal('paineis'), ...base, itens: z.array(zImagem.extend({ titulo: z.string(), ...zGatilho })) }),
  z.object({ tipo: z.literal('notebook'), ...base, src: z.string(), foco: zRecorte.optional(), ...zGatilho }),
  z.object({ tipo: z.literal('reuniao'), ...base, itens: z.array(zImagem), frase: z.string().optional(), ...zGatilho }),
  z.object({ tipo: z.literal('texto'), ...base, linhas: z.array(z.string()) }),
  z.object({ tipo: z.literal('antesDepois'), ...base, antes: z.array(z.string()), depois: z.array(z.string()), ...zGatilho }),
  z.object({ tipo: z.literal('planos'), ...base, planos: z.array(z.object({ nome: z.string(), preco: z.string(), detalhe: z.string(), destaque: z.boolean().optional() })), rodape: z.string().optional() }),
  z.object({ tipo: z.literal('lista'), ...base, itens: z.array(z.object({ texto: z.string(), ...zGatilho })), numerada: z.boolean().optional() }),
  z.object({ tipo: z.literal('oferta'), ...base, antes: z.string().optional(), valor: z.string(), depois: z.string().optional(), selo: z.string().optional() }),
  z.object({ tipo: z.literal('depoimento'), ...base, citacao: z.string(), autor: z.string(), loja: z.string(), foto: z.string().optional(), autorizado: z.boolean().describe('Só marque com autorização por escrito do cliente') }),
  z.object({ tipo: z.literal('grafico'), ...base, barras: z.array(z.object({ rotulo: z.string(), valor: z.number() })), observacao: z.string() }),
  z.object({ tipo: z.literal('gritos'), ...base, batidas: z.array(z.object({ texto: z.string().describe('*palavra* muda de cor'), modo: z.enum(['pergunta', 'resposta']).default('pergunta'), apoio: z.string().optional(), letreiro: z.string().optional(), ...zGatilho })) }),
  z.object({ tipo: z.literal('gravacao'), ...base, letreiro: z.string().optional(), clipes: z.array(z.object({
    src: z.string().describe('Gravação real em public/gravacoes/'), de: z.number().optional().describe('Segundo inicial'), vel: z.number().optional(), aparelho: z.enum(['celular', 'janela', 'duo']).optional(),
    titulo: z.string().optional(), mira: z.number().optional().describe('Celular: altura da tela que a câmera acompanha, de 0 a 1'), foco: zRecorte.optional().describe('Janela: pedaço para aproximar'), focoEm: z.number().optional(),
    src2: z.string().optional().describe('Duo: gravação do computador'), de2: z.number().optional(), rotulos: z.array(z.string()).optional(), selo: z.string().optional(), seloEm: z.number().optional(), ...zGatilho })) }),
  z.object({ tipo: z.literal('impressora'), ...base, src: z.string().describe('Imagem da comanda real, em public/telas/'), titulo: z.string().optional(), letreiro: z.string().optional(), marcas: z.array(z.object({ texto: z.string(), y: z.number().describe('Altura na comanda, de 0 a 1'), ...zGatilho })).optional() }),
  z.object({ tipo: z.literal('marca'), ...base, cta: z.string(), contato: z.string().optional(), ...zGatilho }),
]);
export type Cena = z.infer<typeof zCena>;
export type CenaDe<T extends Cena['tipo']> = Extract<Cena, { tipo: T }>;

export const zPalavra = z.object({ p: z.string(), i: z.number(), f: z.number() });
export type Palavra = z.infer<typeof zPalavra>;

export const zBriefing = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/), modelo: z.string(), objetivo: z.string(), publico: z.string().optional(),
  formato: z.enum(['reels', 'stories', 'tiktok', 'shorts', 'feed', 'quadrado', 'youtube', '4k']),
  fps: z.union([z.literal(30), z.literal(60)]).default(30),
  voz: z.enum(['nextmenu']).default('nextmenu'), estilo: z.enum(['comercial', 'publicitario', 'institucional', 'natural']).default('comercial'),
  cor: zColor().default('#FF641C'), legendas: z.boolean().default(true),
  aviso: z.string().default('Telas reais do sistema com dados de demonstração'),
  trilha: z.object({ usar: z.boolean().default(true), clima: z.enum(['tensao', 'animado']).default('tensao'), bpm: z.number().default(120), volume: z.number().default(0.5), arquivo: z.string().optional() }).default({ usar: true, clima: 'tensao', bpm: 120, volume: 0.5 }),
  capa: z.object({ titulo: z.string(), src: z.string().optional() }).optional(),
  publicacao: z.object({ legenda: z.string(), hashtags: z.array(z.string()) }).optional(),
  cenas: z.array(zCena).min(1),
});
export type Briefing = z.infer<typeof zBriefing>;

/** Dados calculados pela produção (scripts/produzir.ts): tempos, áudio e palavras. */
export const zProjeto = zBriefing.extend({
  linha: z.array(z.object({ inicio: z.number(), duracao: z.number(), atraso: z.number(), wav: z.string().optional(), palavras: z.array(zPalavra) })).optional(),
  musica: z.string().optional(),
});
export type Projeto = z.infer<typeof zProjeto>;

/** Sem produção ainda (Studio ou modelo novo): estima os tempos pelo tamanho do texto. */
export function linhaDoTempo(p: Projeto) {
  if (p.linha?.length === p.cenas.length) return p.linha;
  let t = 0;
  return p.cenas.map(c => {
    const texto = (c.fala ?? '').replace(/\[pausa [\d.]+\]/g, ' ').trim().split(/\s+/).filter(Boolean), atraso = c.atraso ?? 0.15;
    const falado = texto.length * 0.36, duracao = c.duracao ?? Math.max(2.5, falado + atraso + 0.5), passo = Math.min(0.36, (duracao - atraso) / Math.max(1, texto.length));
    const l = { inicio: t, duracao, atraso, wav: undefined, palavras: texto.map((w, i) => ({ p: w, i: i * passo, f: (i + 1) * passo })) };
    t += duracao; return l;
  });
}
const limpa = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
/** Segundo (dentro da cena) em que a narração diz a palavra; senão `em`; senão o padrão. */
export function gatilho(g: { palavra?: string; em?: number }, palavras: Palavra[], atraso: number, padrao: number) {
  if (g.palavra) { const alvo = limpa(g.palavra), w = palavras.find(x => limpa(x.p) === alvo); if (w) return Math.max(0, w.i + atraso); }
  return g.em ?? padrao;
}
