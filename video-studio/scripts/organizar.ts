/** Monta video-studio/entrega/ com tudo separado por tipo. Só copia: producoes/ e originais/ ficam intactas. */
import { existsSync } from 'node:fs';
import { cp, mkdir, readdir, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { PRODUCOES, RAIZ, rodar } from './comum';

const E = join(RAIZ, 'entrega'), dir = async (n: string) => { const d = join(E, n); await mkdir(d, { recursive: true }); return d; }, linhas: string[] = [];
const copia = async (de: string, para: string) => { if (existsSync(de)) await cp(de, para); };
for (const d of ['01-originais', '02-refeitos', '03-campanhas', '04-narracoes', '05-trilhas', '06-legendas', '07-modelos', '08-edicao', '09-configuracoes', '10-relatorios', '11-capas-e-textos']) await dir(d);
if (existsSync(join(RAIZ, 'originais'))) await cp(join(RAIZ, 'originais'), join(E, '01-originais'), { recursive: true });
for (const id of (await readdir(PRODUCOES, { withFileTypes: true })).filter(d => d.isDirectory()).map(d => d.name).sort()) {
  const p = join(PRODUCOES, id), arqs = (await readdir(p, { recursive: true })).map(String), original = existsSync(join(RAIZ, 'originais', id)); if (original) continue;
  const destino = await dir(join(/-v\d+$/.test(id) ? '02-refeitos' : '03-campanhas', id));
  for (const a of arqs.filter(a => a.endsWith('.mp4') && !basename(a).startsWith('.') && !a.includes('rascunho'))) { await copia(join(p, a), join(destino, basename(a))); const i = JSON.parse((await rodar('ffprobe', ['-v', 'error', '-show_entries', 'format=duration,size:stream=width,height', '-of', 'json', join(p, a)])).out), v = i.streams.find((s: { width?: number }) => s.width); linhas.push(`| ${id} | ${basename(a)} | ${v.width}×${v.height} | ${Number(i.format.duration).toFixed(1).replace('.', ',')} s | ${(i.format.size / 1e6).toFixed(1).replace('.', ',')} MB |`); }
  await copia(join(p, 'legendas.srt'), join(E, '06-legendas', `${id}.srt`)); await copia(join(p, 'projeto.json'), join(E, '08-edicao', `${id}.json`)); await copia(join(p, 'publicacao.md'), join(E, '11-capas-e-textos', `${id}.md`));
  for (const a of arqs.filter(a => /(^|[/\\])(conferencia\.md|folha-de-(quadros|cortes)\.jpg|capa\.jpg)$/.test(a))) { const f = a.split(/[/\\]/), nome = `${id}${f.length > 1 ? '-' + f[0] : ''}-${f.at(-1)}`; await copia(join(p, a), join(E, a.endsWith('capa.jpg') ? '11-capas-e-textos' : '10-relatorios', nome)); }
  if (existsSync(join(p, 'narracao.wav'))) { await copia(join(p, 'narracao.wav'), join(E, '04-narracoes', `${id}.wav`)); await rodar('ffmpeg', ['-v', 'error', '-y', '-i', join(p, 'narracao.wav'), '-b:a', '192k', join(E, '04-narracoes', `${id}.mp3`)]); }
  await copia(join(RAIZ, 'public/producoes', id, 'trilha.wav'), join(E, '05-trilhas', `${id}.wav`));
}
await cp(join(RAIZ, 'modelos'), join(E, '07-modelos'), { recursive: true }); await cp(join(RAIZ, 'briefings'), join(E, '08-edicao/briefings'), { recursive: true });
for (const a of ['presets.json', 'audio/vozes.json', 'audio/pronuncia-falada.json']) await copia(join(RAIZ, a), join(E, '09-configuracoes', basename(a)));
await copia(join(RAIZ, 'RELATORIO.md'), join(E, '10-relatorios/RELATORIO.md'));
await writeFile(join(E, 'LEIA-ME.md'), `# Entrega\n\nNada foi publicado. Tudo aguarda aprovação.\n\n| Vídeo | Arquivo | Tamanho | Duração | Peso |\n|---|---|---|---|---|\n${linhas.join('\n')}\n`);
console.log(`${linhas.length} vídeos em ${E}`);
