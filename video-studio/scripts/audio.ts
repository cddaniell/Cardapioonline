import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { blocos } from '../src/anim/legendas';
import type { Briefing, Cena, Palavra, Projeto } from '../src/tipos';
import { PYTHON, RAIZ, rodar } from './comum';

interface Fala { id: string; texto: string; wav: string; duracao: number; palavras: Palavra[]; ouvido: string; fidelidade: number; velocidade?: number }
/** 1 = ritmo natural do estilo. Acima do limite a voz perde a graça: melhor encurtar o texto. */
const ACELERA_MAX = 1.22;
const ENERGIA: Record<Cena['tipo'], number> = { mensagens: 1, problemas: 2, celular: 3, paineis: 4, notebook: 3, reuniao: 5, texto: 1, antesDepois: 3, planos: 3, lista: 3, oferta: 4, depoimento: 5, grafico: 3, gritos: 4, gravacao: 3, marca: 6 };

/** Narra, alinha palavra por palavra e monta a linha do tempo. Se a fala não couber na cena, acelera até o limite e narra de novo. */
export async function montar(b: Briefing, pasta: string, avisar: (s: string) => void) {
  const pub = `producoes/${b.id}`, destino = join(RAIZ, 'public', pub), narr = join(pasta, 'narracao'); const ajustes: string[] = [];
  await mkdir(destino, { recursive: true }); await mkdir(narr, { recursive: true });
  const falas = b.cenas.flatMap((c, i) => c.fala || c.arquivo ? [{ id: `cena-${String(i + 1).padStart(2, '0')}`, texto: c.fala ?? '', voz: c.voz, estilo: c.estilo, velocidade: c.velocidade, intensidade: c.intensidade, arquivo: c.arquivo && join(RAIZ, c.arquivo) }] : []);
  // Cada fala tem uma chave (texto + voz + velocidade + pronúncia). Só o que mudou é narrado de novo.
  const guia = await readFile(join(RAIZ, 'audio/pronuncia.json'), 'utf8') + (await Promise.all(['narrar.py', 'voz.py', 'texto.py', 'pronuncia-falada.json', 'vozes.json', 'legendar.py'].map(a => readFile(join(RAIZ, 'audio', a), 'utf8')))).join('');
  const arqCache = join(narr, 'cache.json'), cache: Record<string, Fala> = existsSync(arqCache) ? JSON.parse(await readFile(arqCache, 'utf8')) : {};
  const chave = async (f: (typeof falas)[number]) => createHash('sha1').update(JSON.stringify({ ...f, id: '', voz: f.voz ?? b.voz, estilo: f.estilo ?? b.estilo }) + guia + (f.arquivo ? (await readFile(f.arquivo)).toString('base64') : '')).digest('hex').slice(0, 12);
  let feitas: Fala[] = [];
  for (let volta = 0; falas.length && volta < 3; volta++) {
    const chaves = await Promise.all(falas.map(chave)), novas = falas.filter((_, i) => !cache[chaves[i]] || !existsSync(join(narr, cache[chaves[i]].wav)));
    if (novas.length) {
      const tmp = join(narr, 'novas'), arq = join(tmp, 'roteiro.json'); await rm(tmp, { recursive: true, force: true }); await mkdir(tmp, { recursive: true });
      await writeFile(arq, JSON.stringify({ voz: b.voz, estilo: b.estilo, falas: novas }));
      avisar(`Gerando a narração (${novas.length} ${novas.length > 1 ? 'falas' : 'fala'})`); await rodar(PYTHON, ['audio/voz.py', arq, tmp]);
      avisar('Sincronizando as palavras'); await rodar(PYTHON, ['audio/legendar.py', tmp]);
      for (const f of (JSON.parse(await readFile(join(tmp, 'narracao.json'), 'utf8')) as { falas: Fala[] }).falas) { const k = chaves[falas.findIndex(x => x.id === f.id)], wav = `${f.id}-${k}.wav`; await rename(join(tmp, f.wav), join(narr, wav)); cache[k] = { ...f, wav }; }
      await rm(tmp, { recursive: true, force: true }); await writeFile(arqCache, JSON.stringify(cache, null, 1));
    }
    feitas = falas.map((f, i) => ({ ...cache[chaves[i]], id: f.id }));
    let mudou = false;
    b.cenas.forEach((c, i) => {
      const f = feitas.find(x => x.id === `cena-${String(i + 1).padStart(2, '0')}`), pedida = falas.find(x => x.id === f?.id); if (!f || !pedida || !c.duracao || pedida.arquivo) return;
      const cabe = c.duracao - (c.atraso ?? 0.15) - 0.12, atual = pedida.velocidade ?? 1;
      if (f.duracao > cabe && atual < ACELERA_MAX) { pedida.velocidade = Math.min(ACELERA_MAX, Math.round(atual * (f.duracao / cabe) * 1.015 * 100) / 100); mudou = true; ajustes.push(`Cena ${i + 1}: fala de ${f.duracao.toFixed(2)} s não cabia em ${cabe.toFixed(2)} s; velocidade ${atual} → ${pedida.velocidade}.`); }
    });
    if (!mudou) break;
  }
  let t = 0;
  const linha = b.cenas.map((c, i) => {
    const f = feitas.find(x => x.id === `cena-${String(i + 1).padStart(2, '0')}`), atraso = c.atraso ?? 0.15, minimo = f ? f.duracao + atraso + 0.1 : 0;
    let duracao = c.duracao ?? Math.max(2, minimo + 0.35);
    if (duracao < minimo) { ajustes.push(`Cena ${i + 1}: aumentada de ${duracao} s para ${minimo.toFixed(2)} s para não cortar a fala.`); duracao = minimo; }
    duracao = Math.round(duracao * b.fps) / b.fps;
    const l = { inicio: t, duracao, atraso, wav: f ? `${pub}/${f.wav}` : undefined, palavras: f?.palavras ?? [] }; t = Math.round((t + duracao) * b.fps) / b.fps; return l;
  });
  for (const f of feitas) await cp(join(narr, f.wav), join(destino, f.wav));
  let musica: string | undefined;
  if (b.trilha.usar) {
    if (b.trilha.arquivo) musica = b.trilha.arquivo;
    else {
      avisar('Compondo a trilha'); const plano = join(pasta, 'trilha.json');
      const secoes = b.cenas.map((c, i) => ({ inicio: linha[i].inicio, energia: c.energia ?? ENERGIA[c.tipo] })).filter((s, i, a) => !i || s.energia !== a[i - 1].energia);
      await writeFile(plano, JSON.stringify({ bpm: b.trilha.bpm, clima: b.trilha.clima, duracao: t, secoes }, null, 2));
      await rodar(PYTHON, ['audio/trilha.py', 'musica', plano, join(destino, 'trilha.wav')]); musica = `${pub}/trilha.wav`;
    }
  }
  return { projeto: { ...b, linha, musica } satisfies Projeto, falas: feitas, ajustes, total: t };
}

const hora = (s: number) => { const ms = Math.max(0, Math.round(s * 1000)), z = (n: number, k = 2) => String(n).padStart(k, '0'); return `${z(Math.floor(ms / 3.6e6))}:${z(Math.floor(ms / 6e4) % 60)}:${z(Math.floor(ms / 1000) % 60)},${z(ms % 1000, 3)}`; };
/** SRT com os mesmos blocos que aparecem na tela. */
export function srt(p: Projeto) {
  const itens = p.linha!.flatMap(l => { const bs = blocos(l.palavras, 34, 7); return bs.map((b, k) => ({ i: l.inicio + l.atraso + b[0].i, f: Math.min(l.inicio + l.duracao, l.inicio + l.atraso + (bs[k + 1]?.[0].i ?? b.at(-1)!.f + 0.4)), t: b.map(w => w.p).join(' ') })); });
  return itens.map((x, n) => `${n + 1}\n${hora(x.i)} --> ${hora(x.f)}\n${x.t}\n`).join('\n');
}
