import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const PRODUCOES = join(RAIZ, 'producoes');
const shell = '/opt/pw-browsers/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell';
export const NAVEGADOR = process.env.REMOTION_BROWSER ?? (existsSync(shell) ? shell : null);
export const PYTHON = join(RAIZ, 'audio/.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');

/** Roda um programa sem shell (o texto do usuário nunca vira comando) e devolve as saídas. */
export function rodar(cmd: string, args: string[], cwd = RAIZ): Promise<{ out: string; err: string }> {
  return new Promise((ok, erro) => {
    const p = spawn(cmd, args, { cwd }); let out = '', err = '';
    p.stdout.on('data', d => { out += d; }); p.stderr.on('data', d => { err += d; });
    p.on('error', e => erro(new Error(`Não consegui abrir "${cmd}": ${e.message}. Rode instalar.sh.`)));
    p.on('close', c => c === 0 ? ok({ out, err }) : erro(new Error(`${cmd} ${args[0]} falhou (${c}):\n${(err || out).slice(-1500)}`)));
  });
}
export const MARCADOR = /\[pausa [\d.]+\]/g;
export const texto = (fala = '') => fala.replace(MARCADOR, ' ').replace(/\s+/g, ' ').trim();
