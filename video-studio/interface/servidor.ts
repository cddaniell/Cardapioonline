/** Painel local do estúdio: npm run interface → http://localhost:4100. Só atende este computador e não publica nada. */
import { spawn, type ChildProcess } from 'node:child_process';
import { createReadStream, createWriteStream, existsSync } from 'node:fs';
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import { FORMATOS } from '../src/tema';
import { linhaDoTempo, zBriefing, zProjeto } from '../src/tipos';
import { PRODUCOES, RAIZ, rodar } from '../scripts/comum';

const PORTA = Number(process.env.PORTA_ESTUDIO ?? 4100), HOSTS = new Set([`localhost:${PORTA}`, `127.0.0.1:${PORTA}`]);
const ID = /^[a-z0-9][a-z0-9-]{1,60}$/, TIPOS: Record<string, string> = { '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.srt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8', '.json': 'application/json', '.html': 'text/html; charset=utf-8', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };
const ENVIO = new Set(['.png', '.jpg', '.jpeg', '.webp', '.mp4', '.webm', '.mov', '.wav']), LIMITE = 300e6;
let atual: { id: string; proc: ChildProcess } | null = null, studio: ChildProcess | null = null; const fila: { id: string; args: string[] }[] = [];

const json = (r: ServerResponse, c: number, d: unknown) => { r.writeHead(c, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); r.end(JSON.stringify(d)); };
class Aviso extends Error {}
async function corpo(q: IncomingMessage) { let s = ''; for await (const p of q) { s += p; if (s.length > 2e6) throw new Aviso('Pedido grande demais.'); } return JSON.parse(s || '{}') as Record<string, unknown>; }
const lerJson = async (p: string, padrao: unknown) => existsSync(p) ? JSON.parse(await readFile(p, 'utf8').catch(() => 'null')) ?? padrao : padrao;

async function arquivo(q: IncomingMessage, r: ServerResponse, base: string, rel: string, baixar = false) {
  const p = normalize(join(base, rel)); if (!p.startsWith(base + sep) || !existsSync(p)) return json(r, 404, { erro: 'Arquivo não encontrado.' });
  const { size } = await stat(p), m = q.headers.range?.match(/bytes=(\d*)-(\d*)/), i = m ? m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2])) : 0, f = m?.[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  if (i > f) { r.writeHead(416, { 'content-range': `bytes */${size}` }); return r.end(); }
  r.writeHead(m ? 206 : 200, { 'content-type': TIPOS[extname(p).toLowerCase()] ?? 'application/octet-stream', 'content-length': f - i + 1, 'accept-ranges': 'bytes', 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff', ...(m ? { 'content-range': `bytes ${i}-${f}/${size}` } : {}), ...(baixar ? { 'content-disposition': `attachment; filename="${rel.split('/').at(-1)}"` } : {}) });
  createReadStream(p, { start: i, end: f }).on('error', () => r.destroy()).pipe(r);
}
function proximo() {
  if (atual || !fila.length) return; const { id, args } = fila.shift()!;
  const proc = spawn(process.execPath, ['--import', 'tsx', 'scripts/produzir.ts', ...args], { cwd: RAIZ, stdio: 'ignore' }); atual = { id, proc };
  const fim = () => { if (atual?.proc === proc) { atual = null; proximo(); } }; proc.on('close', fim).on('error', fim);
}
async function producoes() {
  const h = await lerJson(join(PRODUCOES, 'historico.json'), []) as { id: string }[], dirs = existsSync(PRODUCOES) ? (await readdir(PRODUCOES, { withFileTypes: true })).filter(d => d.isDirectory()).map(d => d.name) : [];
  const itens = await Promise.all(dirs.map(async id => {
    const p = join(PRODUCOES, id), raiz = await readdir(p, { recursive: true }), sit = await lerJson(join(p, 'situacao.json'), {}) as { etapa?: string; em?: string; fim?: boolean; erro?: string }, rodando = atual?.id === id, espera = fila.some(f => f.id === id);
    if (!rodando && !sit.fim && !sit.erro && sit.etapa && Date.now() - Date.parse(sit.em ?? '') > 120_000) sit.etapa = 'Interrompido';
    return { id, ...h.find(x => x.id === id), situacao: espera ? { etapa: 'Na fila' } : sit, rodando, videos: raiz.filter(a => a.endsWith('.mp4') && !a.split(sep).at(-1)!.startsWith('.')).map(a => a.split(sep).join('/')), arquivos: raiz.filter(a => /^(capa\.jpg|legendas\.srt|narracao\.wav|roteiro\.md|conferencia\.md|publicacao\.md|folha-de-(quadros|cortes)\.jpg)$/.test(a)) };
  }));
  return itens.sort((a, b) => String((b.situacao as { em?: string }).em ?? '').localeCompare(String((a.situacao as { em?: string }).em ?? '')));
}

const rotas: Record<string, (q: IncomingMessage, r: ServerResponse, u: URL) => Promise<unknown>> = {
  'GET /api/inicio': async (_q, r) => {
    const ler = async (d: string) => Promise.all((await readdir(join(RAIZ, d))).filter(f => f.endsWith('.json')).sort().map(async f => JSON.parse(await readFile(join(RAIZ, d, f), 'utf8'))));
    const envios = (await readdir(join(RAIZ, 'public/envios'))).filter(f => ENVIO.has(extname(f).toLowerCase())).map(f => `envios/${f}`), telas = (await readdir(join(RAIZ, 'public/telas'))).filter(f => f.endsWith('.png')).map(f => `telas/${f}`);
    json(r, 200, { modelos: await ler('modelos'), briefings: await ler('briefings'), formatos: Object.entries(FORMATOS).map(([id, f]) => ({ id, nome: f.nome, tam: `${f.w}×${f.h}` })), midias: [...envios, ...telas] });
  },
  'GET /api/producoes': async (_q, r) => json(r, 200, await producoes()),
  'POST /api/briefing': async (q, r) => {
    const d = await corpo(q), alvo = Number(d.duracaoAlvo) || 0, lido = zBriefing.safeParse(d.briefing);
    if (!lido.success) return json(r, 400, { erro: lido.error.issues.slice(0, 4).map(i => `${i.path.join(' › ')}: ${i.message}`).join('; ') });
    const b = lido.data; if (!ID.test(b.id)) throw new Aviso('O nome deve ter só letras minúsculas, números e hífen.');
    if (alvo) { const l = linhaDoTempo(zProjeto.parse(b)), t = l.reduce((s, x) => s + x.duracao, 0); b.cenas.forEach((c, i) => { c.duracao = Math.round(l[i].duracao / t * alvo * 10) / 10; }); }
    await writeFile(join(RAIZ, 'briefings', `${b.id}.json`), JSON.stringify(b, null, 2) + '\n'); json(r, 200, { ok: true, briefing: b });
  },
  'POST /api/enviar': async (q, r, u) => {
    const nome = (u.searchParams.get('nome') ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9.-]+/g, '-').replace(/^[.-]+/, '').slice(-60), ext = extname(nome);
    if (!ENVIO.has(ext) || nome === ext) throw new Aviso('Envie imagem PNG, JPG ou WebP, vídeo MP4, WebM ou MOV, ou narração em WAV.');
    const dir = join(RAIZ, 'public/envios'), fim = join(dir, nome), tmp = join(dir, `.${nome}.parte`); let n = 0;
    if (existsSync(fim)) throw new Aviso('Já existe um arquivo com esse nome. Troque o nome e envie de novo.');
    try {
      await pipeline(q, new Transform({ transform(p, _e, ok) { n += p.length; ok(n > LIMITE ? new Aviso('Arquivo maior que 300 MB.') : null, p); } }), createWriteStream(tmp));
      const s = JSON.parse((await rodar('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', tmp]).catch(() => { throw new Aviso('Não consegui ler esse arquivo.'); })).out).streams?.find((x: { codec_type: string }) => x.codec_type === (ext === '.wav' ? 'audio' : 'video'));
      if (!s) throw new Aviso('Não consegui ler esse arquivo.');
      if (ext !== '.wav') { const arq = join(dir, 'medidas.json'), m = await lerJson(arq, {}) as Record<string, unknown>, giro = Math.abs(Number(s.side_data_list?.find((x: { rotation?: number }) => x.rotation)?.rotation ?? 0)) % 180 === 90, [lw, lh] = giro ? [s.height, s.width] : [s.width, s.height], w = lh > lw ? 390 : 1280; m[`envios/${nome}`] = { w, h: Math.round(w * lh / lw), dpr: 1 }; await writeFile(arq, JSON.stringify(m, null, 1) + '\n'); }
      await rename(tmp, fim);
    } finally { await rm(tmp, { force: true }); }
    json(r, 200, { src: `envios/${nome}` });
  },
  'POST /api/produzir': async (q, r) => {
    const d = await corpo(q), id = String(d.id), fs = (d.formatos as string[] | undefined) ?? []; if (!ID.test(id) || !existsSync(join(RAIZ, 'briefings', `${id}.json`))) throw new Aviso('Salve o roteiro antes de produzir.');
    if (fs.some(f => !(f in FORMATOS))) throw new Aviso('Formato desconhecido.'); if (atual?.id === id || fila.some(f => f.id === id)) throw new Aviso('Esse vídeo já está sendo produzido.');
    await mkdir(join(PRODUCOES, id), { recursive: true }); fila.push({ id, args: [`briefings/${id}.json`, ...(fs.length ? ['--formatos', fs.join(',')] : []), ...(d.rascunho ? ['--rascunho'] : [])] }); proximo(); json(r, 200, { ok: true });
  },
  'POST /api/cancelar': async (q, r) => { const { id } = await corpo(q), i = fila.findIndex(f => f.id === id); if (i >= 0) fila.splice(i, 1); if (atual && atual.id === id) { const { proc, id: qual } = atual; proc.kill(); await writeFile(join(PRODUCOES, qual, 'situacao.json'), JSON.stringify({ etapa: 'Cancelado', erro: 'Cancelado por você.', em: new Date().toISOString() })); } json(r, 200, { ok: true }); },
  // Aprovação é só registro: a publicação continua sendo feita por uma pessoa (ou pelo agente, depois deste ok).
  'POST /api/aprovar': async (q, r) => { const { id, aprovado } = await corpo(q), arq = join(PRODUCOES, 'historico.json'), h = await lerJson(arq, []) as Record<string, unknown>[], x = h.find(y => y.id === id); if (!x) throw new Aviso('Produza a versão final antes de aprovar.'); x.aprovacao = aprovado ? 'aprovado' : 'pendente'; x.aprovadoEm = aprovado ? new Date().toISOString() : null; await writeFile(arq, JSON.stringify(h, null, 2) + '\n'); json(r, 200, { ok: true }); },
  'POST /api/studio': async (_q, r) => { if (!studio || studio.exitCode !== null) studio = spawn(process.execPath, [join(RAIZ, 'node_modules/@remotion/cli/remotion-cli.js'), 'studio', '--port', '4101', '--no-open'], { cwd: RAIZ, stdio: 'ignore' }); json(r, 200, { url: 'http://localhost:4101' }); },
};

createServer(async (q, r) => {
  try {
    if (!HOSTS.has(q.headers.host ?? '')) return json(r, 403, { erro: 'Acesso só por localhost.' });
    if (q.method !== 'GET' && !(q.headers.origin && HOSTS.has(new URL(q.headers.origin).host))) return json(r, 403, { erro: 'Origem recusada.' });  // outro site não pode mandar pedidos
    const u = new URL(q.url!, `http://${q.headers.host}`), rota = rotas[`${q.method} ${u.pathname}`], cam = decodeURIComponent(u.pathname);
    if (rota) return await rota(q, r, u);
    if (q.method !== 'GET') return json(r, 404, { erro: 'Não existe.' });
    if (cam === '/') return await arquivo(q, r, join(RAIZ, 'interface'), 'index.html');
    if (cam.startsWith('/vozes/')) return await arquivo(q, r, join(RAIZ, 'interface/vozes'), cam.slice(7));
    if (cam.startsWith('/publico/')) return await arquivo(q, r, join(RAIZ, 'public'), cam.slice(9));
    if (cam.startsWith('/producoes/')) return await arquivo(q, r, PRODUCOES, cam.slice(11), u.searchParams.has('baixar'));
    json(r, 404, { erro: 'Não existe.' });
  } catch (e) { if (!r.headersSent) json(r, e instanceof Aviso || e instanceof SyntaxError ? 400 : 500, { erro: e instanceof Aviso ? e.message : 'Algo deu errado. Veja o terminal.' }); if (!(e instanceof Aviso)) console.error(e); }
}).listen(PORTA, '127.0.0.1', () => console.log(`Estúdio NextMenu: http://localhost:${PORTA}`));
for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => { atual?.proc.kill(); studio?.kill(); process.exit(0); });
