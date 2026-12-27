// Uso: node render.mjs <pasta com arte.json>. Grava 01.jpg, 02.jpg… na identidade da NextMenu.
import { createRequire } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const pasta = process.argv[2], a = JSON.parse(readFileSync(join(pasta, 'arte.json'), 'utf8'));
const tentar = [() => createRequire(join(a.telas, '../../package.json'))('playwright'), () => createRequire(import.meta.url)('playwright')];
let pw; for (const t of tentar) try { pw = t(); break; } catch { /* tenta o próximo */ }
if (!pw) { console.error('Playwright não encontrado. Rode video-studio/instalar.sh.'); process.exit(1); }
const W = 1080, H = a.formato === 'story' ? 1920 : 1350, n = a.slides.length, src = p => { if (!existsSync(p)) throw new Error('Arquivo ausente: ' + p); return `data:${p.endsWith('.svg') ? 'image/svg+xml' : p.endsWith('.png') ? 'image/png' : p.endsWith('.woff2') ? 'font/woff2' : 'image/jpeg'};base64,` + readFileSync(p).toString('base64'); };
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])), rico = s => esc(s).replace(/\*([^*]+)\*/g, '<em>$1</em>');
const logo = src(join(a.marca, 'nextmenu-logo.svg')), fundo = a.fundo ? src(a.fundo) : null;
const css = `@font-face{font-family:Sora;src:url(${src(join(a.fontes, 'sora-latin-wght-normal.woff2'))});font-weight:100 800}@font-face{font-family:Inter;src:url(${src(join(a.fontes, 'inter-latin-wght-normal.woff2'))});font-weight:100 900}
*{box-sizing:border-box;margin:0}body{width:${W}px;height:${H}px;overflow:hidden;background:#0a0a0a;color:#fff;font:500 40px/1.38 Inter;position:relative}
.luz{position:absolute;inset:0;background:radial-gradient(60% 42% at 78% 20%,#ff641c5c,transparent 70%),radial-gradient(70% 40% at 10% 100%,#ff641c33,transparent 70%)}
.foto{position:absolute;inset:0;background:linear-gradient(#0a0a0a99,#0a0a0a55 45%,#0a0a0af2),url(${fundo ?? ''}) center/cover}
.grade{position:absolute;inset:0;background:linear-gradient(#ffffff0a 1px,transparent 1px),linear-gradient(90deg,#ffffff0a 1px,transparent 1px);background-size:90px 90px;mask:radial-gradient(70% 60% at 50% 45%,#000,transparent)}
main{position:absolute;inset:${H > 1350 ? '250px 76px 360px' : '76px'};display:flex;flex-direction:column}
.topo{display:flex;justify-content:space-between;align-items:center;font:600 30px Inter;color:#a8a29e}.topo img{height:62px}
.meio{flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center;gap:36px}h1{font:800 var(--t)/1.02 Sora;letter-spacing:-.045em;text-wrap:balance}h1 em{font-style:normal;color:#ff641c}
p{color:#e7e5e4;text-wrap:pretty;max-width:900px}.capa{--t:124px}.capa p{font-size:46px}.texto{--t:88px}.texto p{font-size:48px}.lista{--t:80px}.cta{--t:112px;align-items:flex-start}
ul{list-style:none;padding:0;display:grid;gap:20px}li{display:flex;gap:26px;align-items:center;background:#1c1917e6;border:2px solid #ffffff14;border-radius:26px;padding:26px 32px;font-weight:600;font-size:42px;line-height:1.2}li b{flex:none;display:grid;place-items:center;width:58px;height:58px;border-radius:18px;background:#ff641c;color:#101010;font:800 32px Sora}
.tela{--t:72px;justify-content:flex-start;padding-top:40px;gap:22px}.tela p{font-size:38px}.fone{position:relative;flex:1;min-height:0;margin:18px -76px ${H > 1350 ? '-360px' : '-76px'};display:flex;justify-content:center}
.fone div{width:${H > 1350 ? 640 : 610}px;height:1700px;flex:none;border:12px solid #292524;border-bottom:0;border-radius:74px;background:center top/100% auto no-repeat;box-shadow:0 0 0 2px #57534e,0 0 150px #ff641c66}
.botao{background:#ff641c;color:#101010;font:800 46px Sora;padding:34px 52px;border-radius:30px;box-shadow:0 0 90px #ff641c80}.arroba{color:#a8a29e;font-size:40px}.aviso{position:absolute;left:0;right:0;bottom:0;padding:150px 0 26px;background:linear-gradient(transparent,#0a0a0a 72%);text-align:center;font-size:22px;color:#d6d3d1}`;
const corpo = { capa: s => `<h1>${rico(s.titulo)}</h1>${s.texto ? `<p>${rico(s.texto)}</p>` : ''}`, texto: s => `<h1>${rico(s.titulo)}</h1><p>${rico(s.texto)}</p>`, lista: s => `<h1>${rico(s.titulo)}</h1><ul>${s.itens.map((i, k) => `<li><b>${k + 1}</b><span>${rico(i)}</span></li>`).join('')}</ul>`,
  tela: s => `<h1>${rico(s.titulo)}</h1>${s.texto ? `<p>${rico(s.texto)}</p>` : ''}<div class="fone"><div style="background-image:url(${src(join(a.telas, s.tela))})"></div></div>`, cta: s => `<h1>${rico(s.titulo)}</h1><span class="botao">${esc(s.texto)}</span><span class="arroba">@nextmenu_web</span>` };
const nav = await pw.chromium.launch(existsSync('/opt/pw-browsers/chromium') ? {} : process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
try {
  const pg = await nav.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  for (const [i, s] of a.slides.entries()) {
    await pg.setContent(`<!doctype html><meta charset=utf-8><style>${css}</style>${fundo && ['capa', 'cta'].includes(s.tipo) ? '<div class=foto></div>' : ''}<div class=luz></div><div class=grade></div><main><div class=topo><img src="${logo}">${n > 1 ? `<span>${i + 1}/${n}</span>` : ''}</div><div class="meio ${s.tipo}">${corpo[s.tipo](s)}</div></main>${s.tipo === 'tela' ? '<div class=aviso>Tela real do sistema com dados de demonstração</div>' : ''}`);
    // Diminui o título até tudo caber.
    const ok = await pg.evaluate(async () => { await document.fonts.ready; await Promise.all([...document.images].map(i => i.decode())); const m = document.querySelector('.meio'), h = m.querySelector('h1'); let t = parseFloat(getComputedStyle(h).fontSize); const cabe = () => (m.classList.contains('tela') ? m.querySelector('.fone').clientHeight > 620 : m.scrollHeight <= m.clientHeight + 1) && h.scrollWidth <= h.clientWidth + 1 && h.offsetHeight < innerHeight * (m.classList.contains('tela') ? .16 : .5); while (!cabe() && t > 40) m.style.setProperty('--t', (t -= 4) + 'px'); return cabe() || [m.scrollHeight, m.clientHeight, h.scrollWidth, h.clientWidth, h.offsetHeight, t].join(" "); });
    if (ok !== true) throw new Error(`O texto do slide ${i + 1} não cabe. ${ok}`);
    await pg.screenshot({ path: join(pasta, String(i + 1).padStart(2, '0') + '.jpg'), type: 'jpeg', quality: 92 });
  }
} finally { await nav.close(); }
