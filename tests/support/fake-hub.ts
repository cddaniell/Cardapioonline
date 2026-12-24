import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

type Next = Record<string, unknown> | { __status: number };
/** Imita as duas APIs usadas pela Central: POST /v1/messages (Anthropic) e POST /openai/responses (OpenAI). */
export class FakeHub {
  server!: Server; url = '';
  requests: { provider: 'anthropic' | 'openai'; auth: string; body: Record<string, any> }[] = [];
  queue: Next[] = [];
  beforeReply: (() => Promise<void>) | null = null;
  async start() {
    this.server = createServer(async (req, res) => {
      const body = JSON.parse(await read(req));
      const openai = req.url === '/openai/responses';
      this.requests.push({ provider: openai ? 'openai' : 'anthropic', auth: String(req.headers.authorization ?? req.headers['x-api-key'] ?? ''), body });
      await this.beforeReply?.();
      const n = this.queue.shift() ?? { __status: 500 };
      const status = typeof n.__status === 'number' ? n.__status : 200;
      const text = JSON.stringify(n);
      const out = status !== 200 ? { error: { type: 'api_error', message: 'falha de teste' } }
        : openai ? { id: 'resp_1', object: 'response', status: 'completed', model: body.model, output: [{ type: 'message', id: 'm', role: 'assistant', status: 'completed', content: [{ type: 'output_text', text, annotations: [] }] }],
            usage: { input_tokens: 1000, input_tokens_details: { cached_tokens: 0 }, output_tokens: 200, output_tokens_details: { reasoning_tokens: 0 }, total_tokens: 1200 } }
        : { id: 'msg_1', type: 'message', role: 'assistant', model: body.model, content: [{ type: 'text', text }], stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 1000, output_tokens: 200 } };
      res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(out));
    });
    await new Promise<void>(r => this.server.listen(0, '127.0.0.1', r));
    this.url = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
    return this;
  }
  stop() { return new Promise<void>(r => this.server.close(() => r())); }
}
const read = (req: IncomingMessage) => new Promise<string>(r => { let s = ''; req.on('data', c => s += c); req.on('end', () => r(s)); });
