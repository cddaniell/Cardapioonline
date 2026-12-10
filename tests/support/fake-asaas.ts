import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import QRCode from 'qrcode';

/**
 * Servidor local que imita as rotas da API v3 do Asaas usadas pelo sistema (só para testes).
 * Cada chave de API é uma conta separada, com a própria carteira.
 */
export interface FakePayment { id: string; status: string; value: number; externalReference: string | null; billingType: string; customer: string; split?: { walletId: string; fixedValue: number }[]; deleted?: boolean }

export class FakeAsaas {
  server!: Server;
  url = '';
  accounts = new Map<string, { walletId: string }>();
  payments = new Map<string, FakePayment & { key: string }>();
  customers: { key: string; name: string; cpfCnpj: string }[] = [];
  webhooks: { key: string; url: string; authToken: string; email: string }[] = [];
  calls: string[] = [];
  /** Força erro em uma rota (ex.: 'POST /payments' → 400). */
  failures = new Map<string, number>();
  private seq = 0;
  /** IDs únicos entre execuções, como no Asaas de verdade. */
  private prefix = Math.random().toString(36).slice(2, 8);

  addAccount(key: string) { const walletId = `wal_${key.slice(-6)}_${++this.seq}`; this.accounts.set(key, { walletId }); return walletId; }

  /** `port` fixa a porta (o E2E sobe o servidor do sistema apontando para ela); 0 = qualquer porta livre. */
  async start(port = 0) {
    this.server = createServer((req, res) => this.handle(req).then(([status, body]) => {
      res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body));
    }));
    await new Promise<void>(r => this.server.listen(port, '127.0.0.1', r));
    this.url = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}/v3`;
    return this;
  }
  stop() { return new Promise<void>(r => this.server.close(() => r())); }

  /** Simula o cliente pagando o Pix no banco. */
  pay(id: string) { const p = this.payments.get(id)!; p.status = 'RECEIVED'; return p; }

  private async handle(req: IncomingMessage): Promise<[number, unknown]> {
    const key = String(req.headers['access_token'] ?? '');
    const url = new URL(req.url!, 'http://x');
    const path = url.pathname.replace(/^\/v3/, '');
    const route = `${req.method} ${path.replace(/pay_[\w]+/, ':id')}`;
    this.calls.push(route);
    if (!this.accounts.has(key)) return [401, { errors: [{ description: 'chave inválida' }] }];
    const fail = this.failures.get(route);
    if (fail) return [fail, { errors: [{ description: 'erro simulado' }] }];
    const body = req.method === 'POST' ? JSON.parse((await read(req)) || '{}') : null;

    if (route === 'GET /wallets') return [200, { data: [{ id: this.accounts.get(key)!.walletId }] }];
    if (route === 'POST /webhooks') { this.webhooks.push({ key, ...body }); return [200, { id: `wh_${++this.seq}` }]; }
    if (route === 'POST /customers') {
      if (!body.cpfCnpj) return [400, { errors: [{ description: 'CPF obrigatório' }] }];
      this.customers.push({ key, name: body.name, cpfCnpj: body.cpfCnpj }); return [200, { id: `cus_${++this.seq}` }];
    }
    if (route === 'POST /payments') {
      const p = { id: `pay_${this.prefix}${++this.seq}`, status: 'PENDING', value: body.value, externalReference: body.externalReference, billingType: body.billingType, customer: body.customer, split: body.split, key };
      this.payments.set(p.id, p); return [200, p];
    }
    if (route === 'GET /payments') {
      const ref = url.searchParams.get('externalReference');
      return [200, { data: [...this.payments.values()].filter(p => p.key === key && p.externalReference === ref && !p.deleted) }];
    }
    const id = path.split('/')[2];
    const p = this.payments.get(id);
    if (!p || p.key !== key) return [404, { errors: [{ description: 'não encontrada' }] }];
    if (route === 'GET /payments/:id') return [200, p];
    if (route === 'GET /payments/:id/pixQrCode') {
      const payload = `00020126580014br.gov.bcb.pix-teste-${p.id}`;
      const encodedImage = (await QRCode.toDataURL(payload, { margin: 1, width: 240 })).replace(/^data:image\/png;base64,/, '');
      return [200, { encodedImage, payload, expirationDate: '2099-01-01 23:59:59' }];
    }
    if (route === 'DELETE /payments/:id') { p.deleted = true; p.status = 'DELETED'; return [200, { deleted: true, id }]; }
    if (route === 'POST /payments/:id/refund') {
      if (p.status !== 'RECEIVED' && p.status !== 'CONFIRMED') return [400, { errors: [{ description: 'cobrança não paga' }] }];
      p.status = 'REFUNDED'; return [200, p];
    }
    return [404, { errors: [{ description: `rota ${route}` }] }];
  }
}

const read = (req: IncomingMessage) => new Promise<string>(r => { let d = ''; req.on('data', c => (d += c)); req.on('end', () => r(d)); });
