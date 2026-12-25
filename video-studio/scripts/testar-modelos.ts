/** Teste rápido: abre os 15 modelos, renderiza um quadro por cena em meia resolução e acusa erro ou texto cortado. */
import { mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { bundle } from '@remotion/bundler';
import { openBrowser, renderStill, selectComposition } from '@remotion/renderer';
import { MODELOS } from '../src/modelos';
import { linhaDoTempo, zProjeto } from '../src/tipos';
import { NAVEGADOR, RAIZ } from './comum';

const saida = join(RAIZ, 'out/modelos'), problemas: string[] = []; await rm(saida, { recursive: true, force: true }); await mkdir(saida, { recursive: true });
const serveUrl = await bundle({ entryPoint: join(RAIZ, 'src/index.ts'), publicDir: join(RAIZ, 'public') }), puppeteerInstance = await openBrowser('chrome', { browserExecutable: NAVEGADOR, chromiumOptions: { gl: 'swangle' } });
const tarefas = MODELOS.flatMap(m => { const p = zProjeto.parse(m); return linhaDoTempo(p).map((l, i) => ({ p, i, s: l.inicio + l.duracao * 0.72, tipo: p.cenas[i].tipo })); });
await Promise.all(Array.from({ length: 3 }, async () => {
  for (let t; (t = tarefas.shift());) {
    const { p, i, s, tipo } = t, nome = `${p.id.slice(0, 2)}-${i + 1}`, comum = { logLevel: 'error' as const, serveUrl, puppeteerInstance, onBrowserLog: (l: { text: string }) => { if (l.text.startsWith('TEXTO-CORTADO')) problemas.push(`${nome} ${tipo}: ${l.text}`); } };
    const deveFalhar = tipo === 'depoimento';
    try {
      const composition = await selectComposition({ ...comum, id: `Modelo-${p.id}` });
      await renderStill({ ...comum, composition, inputProps: {}, frame: Math.round(s * p.fps / 6) * 6, scale: 0.35, imageFormat: 'jpeg', output: join(saida, `${nome}.jpg`) });
      if (deveFalhar) problemas.push(`${nome}: depoimento sem autorização deveria ser recusado.`);
    } catch (e) { if (!deveFalhar) problemas.push(`${nome} ${tipo}: ${(e as Error).message.slice(0, 200)}`); }
  }
}));
await puppeteerInstance.close({ silent: true });
console.log(problemas.length ? problemas.join('\n') : `${MODELOS.length} modelos ok. Quadros em out/modelos/`); process.exit(problemas.length ? 1 : 0);
