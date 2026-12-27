import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { FORMATOS } from '../src/tema';
import type { Projeto } from '../src/tipos';
import { PYTHON, rodar, texto } from './comum';

export interface Conferencia { item: string; ok: boolean; detalhe: string }
/** Mede o MP4 final. Não troca o olho humano: a folha de quadros existe para alguém olhar. */
export async function conferir(mp4: string, p: Projeto, cortes: string[], pasta: string): Promise<Conferencia[]> {
  const r: Conferencia[] = [], add = (item: string, ok: boolean, detalhe: string) => r.push({ item, ok, detalhe }), F = FORMATOS[p.formato], total = p.linha!.at(-1)!.inicio + p.linha!.at(-1)!.duracao;
  const info = JSON.parse((await rodar('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', mp4])).out);
  const v = info.streams.find((s: { codec_type: string }) => s.codec_type === 'video'), a = info.streams.find((s: { codec_type: string }) => s.codec_type === 'audio'), dur = Number(info.format.duration);
  add('Tamanho', v.width === F.w && v.height === F.h, `${v.width}x${v.height}, esperado ${F.w}x${F.h}`);
  add('Compatibilidade', v.codec_name === 'h264' && v.pix_fmt === 'yuv420p' && a?.codec_name === 'aac', `${v.codec_name} ${v.profile} ${v.pix_fmt} + ${a?.codec_name} ${a?.sample_rate} Hz, ${v.color_space ?? 'cor sem marcação'}`);
  add('Quadros por segundo', v.r_frame_rate === `${p.fps}/1`, v.r_frame_rate);
  add('Duração', Math.abs(dur - total) < 0.15, `${dur.toFixed(2)} s, planejado ${total.toFixed(2)} s`);
  const cab = (await readFile(mp4)).subarray(0, 4 * 1024 * 1024); add('Início rápido no celular', cab.indexOf('moov') > 0 && cab.indexOf('moov') < (cab.indexOf('mdat') + 1 || Infinity), 'índice no começo do arquivo');
  add('Peso do arquivo', Number(info.format.size) < 100e6 || p.formato === '4k', `${(Number(info.format.size) / 1e6).toFixed(1)} MB, ${(Number(info.format.bit_rate) / 1e6).toFixed(1)} Mbps`);
  const filtro = (await rodar('ffmpeg', ['-hide_banner', '-nostats', '-i', mp4, '-vf', 'blackdetect=d=0.1:pic_th=0.985:pix_th=0.06,freezedetect=n=0.0002:d=1.2', '-af', 'silencedetect=n=-45dB:d=0.7,ebur128=peak=true', '-f', 'null', '-'])).err;
  const pretos = [...filtro.matchAll(/black_start:([\d.]+) black_end:([\d.]+)/g)].map(m => `${m[1]}–${m[2]} s`); add('Quadros pretos', !pretos.length, pretos.join(', ') || 'nenhum');
  const parado = [...filtro.matchAll(/freeze_start: ([\d.]+)/g)].map(m => `${m[1]} s`); add('Imagem congelada', !parado.length, parado.join(', ') || 'nenhuma');
  const mudo = [...filtro.matchAll(/silence_start: ([-\d.]+)/g)].map(m => Number(m[1])).filter(s => s < total - 1); add('Buracos no som', !mudo.length, mudo.map(s => `${s.toFixed(1)} s`).join(', ') || 'nenhum');
  const lufs = Number(filtro.match(/Integrated loudness:\s+I:\s+([-\d.]+)/)?.[1]), pico = Number(filtro.match(/True peak:\s+Peak:\s+([-\d.]+)/)?.[1]);
  add('Volume', Math.abs(lufs + 14) <= 1 && pico <= -0.9, `${lufs} LUFS (alvo −14), pico ${pico} dBTP (limite −1)`);
  add('Texto dentro do quadro', !cortes.length, cortes.slice(0, 5).join(' | ') || 'nenhum texto marcado saiu do quadro');
  // Escuta o vídeo pronto, com trilha e efeitos, e compara com o roteiro e com o tempo das legendas.
  const falado = p.linha!.flatMap((l, i) => l.palavras.length ? [{ id: `cena-${i + 1}`, ini: l.inicio, dur: l.duracao, texto: texto(p.cenas[i].fala), esperado: l.palavras.map(w => ({ ...w, i: w.i + l.atraso, f: w.f + l.atraso })) }] : []);
  if (falado.length) {
    const tmp = join(pasta, '.escuta'); await rm(tmp, { recursive: true, force: true }); await mkdir(tmp, { recursive: true });
    for (const f of falado) await rodar('ffmpeg', ['-v', 'error', '-y', '-ss', String(f.ini), '-t', String(f.dur), '-i', mp4, '-vn', '-ac', '1', join(tmp, `${f.id}.wav`)]);
    await writeFile(join(tmp, 'narracao.json'), JSON.stringify({ falas: falado.map(f => ({ id: f.id, texto: f.texto, wav: `${f.id}.wav`, duracao: f.dur })) }));
    await rodar(PYTHON, ['audio/legendar.py', tmp]);
    const ouvi = (JSON.parse(await readFile(join(tmp, 'narracao.json'), 'utf8')) as { falas: { id: string; fidelidade: number; ouvido: string; palavras: { p: string; i: number }[] }[] }).falas;
    const pior = ouvi.reduce((m, x) => x.fidelidade < m.fidelidade ? x : m);
    add('Narração entendida com a trilha', pior.fidelidade >= 0.85, `menor nota ${pior.fidelidade} (${pior.id}: "${pior.ouvido}")`);
    const dif = ouvi.flatMap((x, k) => x.palavras.map((w, j) => Math.abs(w.i - falado[k].esperado[j].i))).sort((x, y) => x - y), med = dif[dif.length >> 1], p90 = dif[Math.floor(dif.length * 0.9)];
    add('Legenda no tempo da voz', p90 <= 0.35, `diferença mediana ${med.toFixed(2)} s, 90% das palavras até ${p90.toFixed(2)} s`);
    await rm(tmp, { recursive: true, force: true });
  }
  return r;
}

/** Folha com um quadro a cada meio segundo (ou mais, em vídeo longo) e outra com os quadros em volta dos cortes. */
export async function folhas(mp4: string, p: Projeto, pasta: string) {
  const l = p.linha!, total = l.at(-1)!.inicio + l.at(-1)!.duracao, F = FORMATOS[p.formato], w = F.w > F.h ? 420 : 250, passo = Math.max(0.5, total / 60), col = F.w > F.h ? 5 : 10;
  await rodar('ffmpeg', ['-v', 'error', '-y', '-i', mp4, '-vf', `fps=1/${passo},scale=${w}:-2,tile=${col}x${Math.ceil(total / passo / col)}:padding=6:color=0x444444`, '-frames:v', '1', '-q:v', '3', join(pasta, 'folha-de-quadros.jpg')]);
  if (l.length > 1) {
    const q = l.slice(1).flatMap(x => [-6, -2, 0, 3, 8].map(d => Math.round(x.inicio * p.fps) + d));
    await rodar('ffmpeg', ['-v', 'error', '-y', '-i', mp4, '-vf', `select='${q.map(n => `eq(n\\,${n})`).join('+')}',scale=${w}:-2,tile=${col}x${Math.ceil(q.length / col)}:padding=6:color=0x444444`, '-fps_mode', 'vfr', '-frames:v', '1', '-q:v', '3', join(pasta, 'folha-de-cortes.jpg')]);
  }
}
