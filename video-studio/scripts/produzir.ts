/**
 * Produção completa: roteiro → narração → sincronismo → trilha → render → volume → legendas → capa → conferência.
 * Uso: npm run produzir -- briefings/meu.json [--formatos reels,feed,youtube] [--preparar] [--rascunho] [--quadros 1.5,9 [--sem-voz]]
 */
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { cpus } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { bundle } from '@remotion/bundler';
import { renderMedia, renderStill, selectComposition } from '@remotion/renderer';
import { linhaDoTempo, zBriefing, type Projeto } from '../src/tipos';
import { FORMATOS, type Formato } from '../src/tema';
import { montar, srt } from './audio';
import { NAVEGADOR, PRODUCOES, RAIZ, rodar, texto } from './comum';
import { conferir, folhas, type Conferencia } from './conferir';

const { values: op, positionals } = parseArgs({ allowPositionals: true, options: { formatos: { type: 'string' }, preparar: { type: 'boolean' }, rascunho: { type: 'boolean' }, quadros: { type: 'string' }, 'sem-voz': { type: 'boolean' } } });
if (!positionals[0]) { console.error('Informe o briefing: npm run produzir -- briefings/comercial-30s.json'); process.exit(1); }

const lido = zBriefing.safeParse(JSON.parse(await readFile(resolve(positionals[0]), 'utf8')));
if (!lido.success) { console.error('Briefing com erro:\n' + lido.error.issues.map(i => `- ${i.path.join('.')}: ${i.message}`).join('\n')); process.exit(1); }
const b = lido.data, pasta = join(PRODUCOES, b.id), inicio = Date.now(); await mkdir(pasta, { recursive: true });
let etapa = '', ultimo = 0;
const situacao = async (s: string, progresso?: number, extra = {}) => { if (s !== etapa) { console.log(`[${((Date.now() - inicio) / 1000).toFixed(0)}s] ${s}`); etapa = s; } else if (Date.now() - ultimo < 700) return; ultimo = Date.now(); await writeFile(join(pasta, 'situacao.json'), JSON.stringify({ etapa: s, progresso, em: new Date().toISOString(), ...extra })); };

try {
  // Confere arquivos e regras antes de gastar tempo.
  const faltam = [...JSON.stringify(b.cenas).matchAll(/"(?:src|foto)":"([^"]+)"/g)].map(m => m[1]).filter(s => !existsSync(join(RAIZ, 'public', s)));
  if (faltam.length) throw new Error(`Imagens que não existem em public/: ${[...new Set(faltam)].join(', ')}`);
  if (b.cenas.some(c => c.tipo === 'depoimento' && !c.autorizado)) throw new Error('Depoimento sem autorização. Use só falas reais, com autorização por escrito, e marque "autorizado": true.');
  if (/\[(preencher|trocar)[^\]]*\]/i.test(JSON.stringify(b))) throw new Error('O briefing ainda tem campos [preencher]. Complete com informação real antes de produzir.');

  if (op['sem-voz']) { if (!op.quadros) throw new Error('--sem-voz só serve com --quadros: os tempos são estimados.'); await gravar({ ...b, linha: linhaDoTempo(b) }, []); process.exit(0); }  // olhar o visual antes de narrar
  const { projeto, falas, ajustes, total } = await montar(b, pasta, s => void situacao(s));
  await writeFile(join(pasta, 'projeto.json'), JSON.stringify(projeto, null, 2));
  await writeFile(join(pasta, 'legendas.srt'), srt(projeto));
  await writeFile(join(pasta, 'roteiro.md'), roteiro(projeto));
  if (falas.length) {  // narração inteira, já no tempo do vídeo
    const e = projeto.linha!.filter(l => l.wav), wav = join(pasta, 'narracao.wav');
    await rodar('ffmpeg', ['-v', 'error', '-y', ...e.flatMap(l => ['-i', join(RAIZ, 'public', l.wav!)]), '-filter_complex', e.map((l, i) => `[${i}]adelay=${Math.round((l.inicio + l.atraso) * 1000)}[a${i}]`).join(';') + ';' + e.map((_, i) => `[a${i}]`).join('') + `amix=${e.length}:normalize=0,apad=whole_dur=${total}[o]`, '-map', '[o]', '-ar', '48000', wav]);
  }
  ajustes.forEach(a => console.log('  ajuste:', a));
  if (!op.preparar) await gravar(projeto, ajustes);
  await situacao('Pronto', 1, { fim: true });
} catch (e) { const erro = e instanceof Error ? e.message : String(e); await situacao('Erro', undefined, { erro }); console.error(erro); process.exit(1); }

async function gravar(base: Projeto, ajustes: string[]) {
  await situacao('Montando as cenas');
  const serveUrl = await bundle({ entryPoint: join(RAIZ, 'src/index.ts'), publicDir: join(RAIZ, 'public') });
  const formatos = (op.formatos?.split(',') ?? [base.formato]) as Formato[]; let tudoOk = true;
  for (const formato of formatos) {
    if (!FORMATOS[formato]) throw new Error(`Formato desconhecido: ${formato}. Use ${Object.keys(FORMATOS).join(', ')}.`);
    const p: Projeto = { ...base, formato }, dir = formato === base.formato ? pasta : join(pasta, formato), cortes = new Set<string>(); await mkdir(dir, { recursive: true });
    const comum = { logLevel: 'error' as const, serveUrl, inputProps: { ...p, legendas: false }, browserExecutable: NAVEGADOR, chromiumOptions: { gl: 'swangle' as const }, onBrowserLog: (l: { text: string }) => { if (l.text.startsWith('TEXTO-CORTADO')) cortes.add(l.text.slice(14)); } };
    const comp = await selectComposition({ ...comum, id: 'Video' });
    if (op.quadros) { const comum2 = { ...comum, inputProps: p }; for (const s of op.quadros.split(',')) await renderStill({ ...comum2, composition: await selectComposition({ ...comum2, id: 'Video' }), frame: Math.min(comp.durationInFrames - 1, Math.round(Number(s) * comp.fps)), output: join(dir, 'quadros', `${s}.jpg`), imageFormat: 'jpeg', jpegQuality: 88 }); cortes.forEach(c => console.log('  texto cortado:', c)); continue; }
    const comLegenda = p.legendas && p.linha!.some(l => l.palavras.length), limpo = join(dir, `${base.id}-${formato}-sem-legendas.mp4`), camada = join(dir, '.legendas.mov');
    const bruto = join(dir, '.bruto.mp4'), final = join(dir, `${base.id}-${formato}${op.rascunho ? '-rascunho' : ''}.mp4`);
    await renderMedia({ ...comum, composition: comp, codec: 'h264', crf: op.rascunho ? 26 : 17, pixelFormat: 'yuv420p', colorSpace: 'bt709', imageFormat: 'jpeg', jpegQuality: op.rascunho ? 75 : 95, scale: op.rascunho ? 0.5 : 1, audioCodec: 'aac', audioBitrate: '320k', concurrency: cpus().length, outputLocation: bruto, x264Preset: op.rascunho ? 'veryfast' : 'medium', onProgress: ({ progress }) => void situacao(`Renderizando ${FORMATOS[formato].nome}`, progress) });
    await situacao('Ajustando o volume');
    const alvo = 'loudnorm=I=-14:TP=-1.5:LRA=11', m = JSON.parse((await rodar('ffmpeg', ['-hide_banner', '-nostats', '-i', bruto, '-vn', '-af', `${alvo}:print_format=json`, '-f', 'null', '-'])).err.match(/\{[\s\S]*\}/)![0]);
    await rodar('ffmpeg', ['-v', 'error', '-y', '-i', bruto, '-t', String(comp.durationInFrames / comp.fps), '-c:v', 'copy', '-af', `${alvo}:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true`, '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-movflags', '+faststart', `${final}.tmp.mp4`]);
    await rm(bruto, { force: true });
    if (comLegenda) {  // o vídeo limpo é renderizado uma vez; as legendas entram por cima e saem as duas versões
      const cl = { ...comum, inputProps: p };
      await renderMedia({ ...cl, composition: await selectComposition({ ...cl, id: 'Legendas' }), codec: 'prores', proResProfile: '4444', pixelFormat: 'yuva444p10le', imageFormat: 'png', scale: op.rascunho ? 0.5 : 1, muted: true, concurrency: cpus().length, outputLocation: camada, onProgress: ({ progress }) => void situacao('Aplicando as legendas', progress) });
      await rename(`${final}.tmp.mp4`, limpo);
      await rodar('ffmpeg', ['-v', 'error', '-y', '-i', limpo, '-i', camada, '-filter_complex', '[1]scale=in_color_matrix=bt709:out_color_matrix=bt709,format=yuva420p[l];[0][l]overlay=format=yuv420:eof_action=pass,format=yuv420p[v]', '-map', '[v]', '-map', '0:a', '-c:v', 'libx264', '-crf', op.rascunho ? '26' : '18', '-preset', 'fast', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-c:a', 'copy', '-movflags', '+faststart', `${final}.tmp.mp4`]); await rm(camada, { force: true });
      if (op.rascunho) await rm(limpo, { force: true });
    }
    await rename(`${final}.tmp.mp4`, final);
    if (!op.rascunho) await renderStill({ ...comum, composition: await selectComposition({ ...comum, id: 'Capa' }), output: join(dir, 'capa.jpg'), imageFormat: 'jpeg', jpegQuality: 94 });
    await situacao('Conferindo o vídeo'); await folhas(final, p, dir);
    if (op.rascunho) continue;
    const c = await conferir(final, p, [...cortes], dir); tudoOk &&= c.every(x => x.ok);
    await writeFile(join(dir, 'conferencia.md'), relatorio(p, c, ajustes)); c.forEach(x => console.log(`  ${x.ok ? 'ok   ' : 'FALHA'} ${x.item}: ${x.detalhe}`));
    if (formato === base.formato && p.publicacao) await writeFile(join(pasta, 'publicacao.md'), `# Publicação: ${p.id}\n\nSituação: **aguardando aprovação do proprietário**. Nada foi publicado.\n\n- Vídeo: \`${base.id}-${formato}.mp4\`\n- Capa: \`capa.jpg\`\n- Formato: ${FORMATOS[formato].nome}\n\n## Legenda\n\n${p.publicacao.legenda}\n\n${p.publicacao.hashtags.join(' ')}\n`);
  }
  if (!op.quadros && !op.rascunho) await registrar(base, formatos, tudoOk);
}

async function registrar(p: Projeto, formatos: Formato[], ok: boolean) {
  const arq = join(PRODUCOES, 'historico.json'), h = existsSync(arq) ? JSON.parse(await readFile(arq, 'utf8')) as { id: string; [k: string]: unknown }[] : [], velho = h.find(x => x.id === p.id);
  const novo = { publicado: false, aprovacao: 'pendente', resultados: null, ...velho, id: p.id, modelo: p.modelo, objetivo: p.objetivo, formatos: [...new Set([...(velho?.formatos as string[] ?? []), ...formatos])], em: new Date().toISOString(), conferencia: ok ? 'ok' : 'com avisos' };
  await writeFile(arq, JSON.stringify([novo, ...h.filter(x => x.id !== p.id)], null, 2) + '\n');
}
function s1(n: number) { return n.toFixed(1).replace('.', ','); }
function roteiro(p: Projeto) {
  return `# Roteiro: ${p.id}\n\n- Objetivo: ${p.objetivo}\n- Público: ${p.publico ?? 'não informado'}\n- Voz: ${p.voz}, estilo ${p.estilo}\n\n| Tempo | Cena | Narração | Na tela |\n|---|---|---|---|\n${p.cenas.map((c, i) => { const l = p.linha![i], tela = [c.titulo?.replace(/\*/g, ''), 'cta' in c ? c.cta : '', 'linhas' in c ? c.linhas.join(' / ').replace(/\*/g, '') : '', 'itens' in c ? c.itens.map(k => 'titulo' in k ? k.titulo.replace(/\*/g, '') : 'texto' in k ? k.texto : '').filter(Boolean).join(', ') : ''].filter(Boolean).join('; '); return `| ${s1(l.inicio)}–${s1(l.inicio + l.duracao)} s | ${c.tipo} | ${texto(c.fala) || '(só trilha)'} | ${tela || '(imagem)'} |`; }).join('\n')}\n`;
}
function relatorio(p: Projeto, c: Conferencia[], ajustes: string[]) {
  return `# Conferência: ${p.id} (${FORMATOS[p.formato].nome})\n\n${c.every(x => x.ok) ? 'Todas as medições passaram.' : '**Há itens para corrigir.**'} Esta parte é automática. Falta sempre alguém assistir com som e olhar \`folha-de-quadros.jpg\` e \`folha-de-cortes.jpg\`.\n\n| Item | Resultado | Medida |\n|---|---|---|\n${c.map(x => `| ${x.item} | ${x.ok ? 'ok' : 'FALHA'} | ${x.detalhe.replace(/\|/g, '/')} |`).join('\n')}\n\n## Ajustes automáticos\n\n${ajustes.map(a => `- ${a}`).join('\n') || 'Nenhum.'}\n`;
}
