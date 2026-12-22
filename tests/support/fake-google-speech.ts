import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

/**
 * Servidor local que imita o servidor de metadados do Google (token e projeto)
 * e o reconhecimento de fala do Speech-to-Text v2 (só para testes).
 * O áudio de teste é o próprio texto em bytes: a "transcrição" devolve esse texto.
 */
export class FakeGoogleSpeech {
  server!: Server;
  host = '';
  url = '';
  requests: { path: string; auth: string | undefined; body: { config: { languageCodes: string[]; model: string }; content: string } }[] = [];
  nextStatus = 0;

  async start() {
    this.server = createServer((req, res) => this.handle(req).then(([status, body]) => {
      res.writeHead(status, { 'Content-Type': typeof body === 'string' ? 'text/plain' : 'application/json' });
      res.end(typeof body === 'string' ? body : JSON.stringify(body));
    }));
    await new Promise<void>(r => this.server.listen(0, '127.0.0.1', r));
    this.host = `127.0.0.1:${(this.server.address() as AddressInfo).port}`;
    this.url = `http://${this.host}`;
    return this;
  }
  stop() { return new Promise<void>(r => this.server.close(() => r())); }

  private async handle(req: IncomingMessage): Promise<[number, unknown]> {
    const path = new URL(req.url!, 'http://x').pathname;
    if (path.startsWith('/computeMetadata/')) {
      if (req.headers['metadata-flavor'] !== 'Google') return [403, 'faltou o cabeçalho'];
      if (path.endsWith('/service-accounts/default/token')) return [200, { access_token: 'token-google-teste', expires_in: 3600, token_type: 'Bearer' }];
      if (path.endsWith('/project/project-id')) return [200, 'projeto-teste'];
      return [404, 'nao encontrado'];
    }
    if (req.method === 'POST' && path.endsWith('/recognizers/_:recognize')) {
      const body = JSON.parse(await read(req));
      this.requests.push({ path, auth: req.headers.authorization, body });
      if (req.headers.authorization !== 'Bearer token-google-teste') return [401, { error: { message: 'sem acesso' } }];
      if (this.nextStatus) { const s = this.nextStatus; this.nextStatus = 0; return [s, { error: { message: 'falha simulada' } }]; }
      const text = Buffer.from(body.content, 'base64').toString('utf8');
      return [200, { results: text ? [{ alternatives: [{ transcript: text, confidence: 0.9 }] }] : [] }];
    }
    return [404, { error: { message: 'not found' } }];
  }
}

const read = (req: IncomingMessage) => new Promise<string>(r => { let s = ''; req.on('data', c => s += c); req.on('end', () => r(s)); });
