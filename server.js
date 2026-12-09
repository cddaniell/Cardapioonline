import { createServer } from 'node:http';
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

const menu = JSON.parse(readFileSync(new URL('./menu.json', import.meta.url)));
const directory = process.env.DATA_DIR || './data';
mkdirSync(directory, { recursive: true });
const db = new DatabaseSync(directory + '/cardapio.sqlite');
db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS orders (
    number INTEGER PRIMARY KEY, token TEXT UNIQUE NOT NULL,
    request_key TEXT UNIQUE NOT NULL, request_hash TEXT NOT NULL, payload TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS paused (id TEXT PRIMARY KEY);
`);
const steps = ['Recebido', 'Aceito', 'Em preparo', 'Pronto', 'Saiu para entrega', 'Entregue', 'Retirado', 'Recusado'];
const deliveryFee = 690;
const panelPassword = process.env.PANEL_PASSWORD;
const assets = {
  '/app.js': 'text/javascript; charset=utf-8',
  '/style.css': 'text/css; charset=utf-8',
  ...Object.fromEntries(menu.map(item => ['/img/' + item.id + '.jpg', 'image/jpeg']))
};

function respond(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

async function readBody(req) {
  if (!req.headers['content-type']?.startsWith('application/json')) fail(415, 'Envie dados em JSON.');
  let data = '';
  for await (const chunk of req) {
    data += chunk;
    if (data.length > 16000) fail(413, 'Solicitação muito grande.');
  }
  try { return JSON.parse(data); } catch { fail(400, 'Solicitação inválida.'); }
}

function catalog() {
  const paused = new Set(db.prepare('SELECT id FROM paused').all().map(row => row.id));
  return menu.map(item => ({ ...item, available: !paused.has(item.id) }));
}

function authorized(req) {
  if (!panelPassword) return false;
  const secret = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1] || '';
  const hash = value => createHash('sha256').update(value).digest();
  return timingSafeEqual(hash(secret), hash(panelPassword));
}

function fullOrder(row) {
  return { number: row.number, token: row.token, ...JSON.parse(row.payload) };
}

function tracking(order) {
  const { number, token, status, mode, total, history } = order;
  return { number, token, status, mode, total, history };
}

function validateText(value, max) {
  return typeof value === 'string' && value.trim().length > 0 && value.trim().length <= max;
}

function createOrder(data) {
  if (!data || !/^[\w-]{20,80}$/.test(data.key || '') || !Array.isArray(data.items) || data.items.length < 1 || data.items.length > 40) fail(400, 'Revise seu carrinho.');
  const fingerprint = createHash('sha256').update(JSON.stringify(data)).digest('hex');
  const existing = db.prepare('SELECT * FROM orders WHERE request_key = ?').get(data.key);
  if (existing) {
    if (existing.request_hash !== fingerprint) fail(409, 'A tentativa anterior tem dados diferentes.');
    return tracking(fullOrder(existing));
  }
  if (!validateText(data.name, 80) || typeof data.phone !== 'string' || !/^\d{10,11}$/.test(data.phone.replace(/\D/g, ''))) fail(400, 'Informe nome e telefone com DDD.');
  if (!['Entrega', 'Retirada'].includes(data.mode) || !['Pix na entrega ou retirada', 'Cartão na entrega ou retirada', 'Dinheiro'].includes(data.payment)) fail(400, 'Selecione a modalidade e a forma de pagamento.');
  if (data.mode === 'Entrega' && !validateText(data.address, 220)) fail(400, 'Informe o endereço de entrega completo.');
  const current = catalog();
  const items = data.items.map(line => {
    const item = current.find(product => product.id === line?.id && product.available);
    if (!item || !Number.isInteger(line.quantity) || line.quantity < 1 || line.quantity > 20) fail(409, 'Um item do carrinho precisa ser atualizado.');
    if (line.extra && item.category !== 'Burgers') fail(400, 'Adicional indisponível para este item.');
    const extra = line.extra ? 'Cheddar extra' : '';
    return { name: item.name, quantity: line.quantity, extra, price: item.price + (extra ? 400 : 0) };
  });
  const total = items.reduce((sum, item) => sum + item.price * item.quantity, data.mode === 'Entrega' ? deliveryFee : 0);
  if (data.total !== total) fail(409, 'O total mudou. Revise seu carrinho.');
  const token = randomUUID();
  const payload = {
    items, total, status: steps[0], history: [{ status: steps[0], at: new Date().toISOString() }],
    mode: data.mode, payment: data.payment, name: data.name.trim(), phone: data.phone.replace(/\D/g, ''),
    address: data.mode === 'Entrega' ? data.address.trim() : '',
    note: typeof data.note === 'string' ? data.note.trim().slice(0, 280) : ''
  };
  const result = db.prepare('INSERT INTO orders(token, request_key, request_hash, payload) VALUES (?, ?, ?, ?)').run(token, data.key, fingerprint, JSON.stringify(payload));
  return tracking({ number: Number(result.lastInsertRowid), token, ...payload });
}

function updateOrder(number, data) {
  const row = db.prepare('SELECT * FROM orders WHERE number = ?').get(number);
  if (!row) fail(404, 'Pedido não encontrado.');
  const order = JSON.parse(row.payload);
  if (order.status !== data?.from) fail(409, 'O pedido mudou. Atualize a fila.');
  const allowed = {
    Recebido: ['Aceito', 'Recusado'], Aceito: ['Em preparo', 'Recusado'], 'Em preparo': ['Pronto'],
    Pronto: [order.mode === 'Entrega' ? 'Saiu para entrega' : 'Retirado'],
    'Saiu para entrega': ['Entregue']
  };
  if (!allowed[order.status]?.includes(data.to)) fail(400, 'Etapa inválida.');
  if (data.to === 'Recusado' && !validateText(data.reason, 280)) fail(400, 'Informe o motivo da recusa.');
  order.status = data.to;
  order.history.push({ status: data.to, at: new Date().toISOString(), ...(data.to === 'Recusado' ? { reason: data.reason.trim() } : {}) });
  db.prepare('UPDATE orders SET payload = ? WHERE number = ?').run(JSON.stringify(order), number);
  return fullOrder({ ...row, payload: JSON.stringify(order) });
}

createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  const method = req.method;
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self'; img-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'");
  try {
    if (method === 'GET' && path === '/api/menu') return respond(res, 200, catalog());
    if (method === 'POST' && path === '/api/orders') return respond(res, 201, createOrder(await readBody(req)));
    const token = path.match(/^\/api\/tracking\/([\da-f-]{36})$/)?.[1];
    if (method === 'GET' && token) {
      const row = db.prepare('SELECT * FROM orders WHERE token = ?').get(token);
      if (!row) fail(404, 'Pedido não encontrado.');
      return respond(res, 200, tracking(fullOrder(row)));
    }
    if (path.startsWith('/api/panel/')) {
      if (!authorized(req)) fail(panelPassword ? 401 : 503, panelPassword ? 'Senha do painel inválida.' : 'Configure PANEL_PASSWORD para acessar.');
      if (method === 'GET' && path === '/api/panel/orders') return respond(res, 200, db.prepare('SELECT * FROM orders ORDER BY number DESC LIMIT 200').all().map(fullOrder));
      const number = path.match(/^\/api\/panel\/orders\/(\d+)$/)?.[1];
      if (method === 'PATCH' && number) return respond(res, 200, updateOrder(Number(number), await readBody(req)));
      const id = path.match(/^\/api\/panel\/menu\/(\w+)$/)?.[1];
      if (method === 'PATCH' && menu.some(item => item.id === id)) {
        const data = await readBody(req);
        if (typeof data?.available !== 'boolean') fail(400, 'Disponibilidade inválida.');
        if (data.available) db.prepare('DELETE FROM paused WHERE id = ?').run(id);
        else db.prepare('INSERT OR IGNORE INTO paused VALUES (?)').run(id);
        return respond(res, 200, catalog());
      }
    }
    if (method === 'GET' && Object.hasOwn(assets, path)) {
      const content = readFileSync(new URL('./public' + path, import.meta.url));
      res.writeHead(200, { 'Content-Type': assets[path], 'Cache-Control': path.startsWith('/img/') ? 'public, max-age=86400' : 'no-cache' });
      return res.end(content);
    }
    if (method === 'GET' && (/^\/(?:loja\/brasa-burger|painel|cozinha|pedido\/[\da-f-]{36})?$/.test(path))) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'X-Robots-Tag': 'noindex', 'Cache-Control': 'no-store' });
      return res.end(readFileSync(new URL('./public/index.html', import.meta.url)));
    }
    fail(404, 'Página não encontrada.');
  } catch (error) {
    if (!error.status) console.error(error.code || error.name);
    respond(res, error.status || 500, { error: error.status ? error.message : 'Não foi possível concluir a operação.' });
  }
}).listen(Number(process.env.PORT || 3000), '0.0.0.0');
