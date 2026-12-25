/** Cria um briefing novo a partir de uma campanha pronta ou do esqueleto de presets.json. Nunca sobrescreve. */
import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { RAIZ } from './comum';

const { values: o } = parseArgs({ options: { id: { type: 'string' }, base: { type: 'string' }, voz: { type: 'string' }, objetivo: { type: 'string' }, audio: { type: 'string' } } });
const erro = (s: string): never => { console.error(s); process.exit(1); };
if (!o.id || !/^[a-z0-9][a-z0-9-]{1,60}$/.test(o.id)) erro('Uso: npm run novo -- --id estoque-20s [--base c5-conversao] [--voz nextmenu-ela] [--audio curto] [--objetivo "..."]\nO id usa só letras minúsculas, números e hífen.');
const alvo = join(RAIZ, 'briefings', `${o.id}.json`); if (existsSync(alvo)) erro(`Já existe ${alvo}. Escolha outro id.`);
const pre = JSON.parse(await readFile(join(RAIZ, 'presets.json'), 'utf8')), base = o.base && ['briefings', 'modelos'].map(d => join(RAIZ, d, `${o.base}.json`)).find(existsSync);
if (o.base && !base) erro(`Não achei a base "${o.base}" em briefings/ nem em modelos/.`); if (o.audio && !pre.audio[o.audio]) erro(`Áudio desconhecido. Use ${Object.keys(pre.audio).join(', ')}.`);
const b = base ? JSON.parse(await readFile(base, 'utf8')) : { modelo: 'campanha', objetivo: '[preencher]', capa: { titulo: '[preencher]' }, cenas: Object.values(pre.animacao) };
const novo = { ...pre.padrao, ...b, id: o.id, ...(o.voz ? { voz: o.voz } : {}), ...(o.objetivo ? { objetivo: o.objetivo } : {}), ...(o.audio ? { trilha: pre.audio[o.audio] } : {}) };
await writeFile(alvo, JSON.stringify(novo, null, 2) + '\n', { flag: 'wx' }); console.log(`Criado briefings/${o.id}.json. Edite as falas e rode: npm run produzir -- briefings/${o.id}.json --preparar`);
