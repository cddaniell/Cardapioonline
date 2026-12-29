import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

/**
 * Servidor local que imita a rota POST /v1/messages da API da Anthropic (só para testes).
 * Devolve a próxima resposta da fila (JSON no formato da saída estruturada) ou um erro.
 */
export class FakeAnthropic {
  server!: Server;
  url = '';
  requests: { headers: IncomingMessage['headers']; body: { model: string; system: { text: string }[]; messages: { role: string; content: string }[]; fallbacks?: unknown; output_config?: { effort?: string } } }[] = [];
  queue: ({ resposta: string; acao: string; pedido?: unknown } | { status: number } | { refusal: true })[] = [];

  async start(port = 0) {
    this.server = createServer((req, res) => this.handle(req).then(([status, body]) => {
      res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body));
    }));
    await new Promise<void>(r => this.server.listen(port, '127.0.0.1', r));
    this.url = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
    return this;
  }
  stop() { return new Promise<void>(r => this.server.close(() => r())); }

  private async handle(req: IncomingMessage): Promise<[number, unknown]> {
    const url = new URL(req.url!, 'http://x');
    if (req.method !== 'POST' || url.pathname !== '/v1/messages') return [404, { type: 'error', error: { type: 'not_found_error', message: 'not found' } }];
    const body = JSON.parse(await read(req));
    this.requests.push({ headers: req.headers, body });
    const next = this.queue.shift() ?? { resposta: 'Olá!', acao: 'responder' };
    if ('status' in next) return [next.status, { type: 'error', error: { type: 'api_error', message: 'falha de teste' } }];
    const refusal = 'refusal' in next;
    return [200, {
      id: `msg_${this.requests.length}`, type: 'message', role: 'assistant', model: body.model,
      content: refusal ? [] : [{ type: 'text', text: JSON.stringify(next) }],
      stop_reason: refusal ? 'refusal' : 'end_turn', stop_sequence: null,
      usage: { input_tokens: 10, output_tokens: 10 },
    }];
  }
}

const read = (req: IncomingMessage) => new Promise<string>(r => { let s = ''; req.on('data', c => s += c); req.on('end', () => r(s)); });
