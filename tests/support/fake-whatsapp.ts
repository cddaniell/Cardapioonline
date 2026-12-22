import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createHmac } from 'node:crypto';

/**
 * Servidor local que imita as rotas da WhatsApp Cloud API usadas pelo sistema (só para testes):
 * GET /{phone_number_id} (conferir número) e POST /{phone_number_id}/messages (enviar).
 */
export class FakeWhatsapp {
  server!: Server;
  url = '';
  numbers = new Map<string, { token: string; display: string; name: string }>();
  sent: { phoneId: string; to: string; type: string; body: string; buttons: string[] }[] = [];
  /** Avisos de "lida + digitando" recebidos. */
  reads: { phoneId: string; wamid: string; typing: boolean }[] = [];
  /** Áudios disponíveis para baixar: id da mídia → token exigido e conteúdo. */
  media = new Map<string, { token: string; mime: string; data: Buffer }>();
  addAudio(mediaId: string, token: string, data: Buffer, mime = 'audio/ogg; codecs=opus') { this.media.set(mediaId, { token, mime, data }); }
  private seq = 0;
  nextSendStatus = 0;

  addNumber(phoneId: string, token: string, display = '+55 11 4000-0000', name = 'Loja Teste') { this.numbers.set(phoneId, { token, display, name }); }

  async start(port = 0) {
    this.server = createServer((req, res) => {
      const file = /^\/arquivo\/([^/?]+)/.exec(req.url ?? '');
      if (file) {
        const m = this.media.get(file[1]);
        if (!m || req.headers.authorization !== `Bearer ${m.token}`) { res.writeHead(401); res.end(); return; }
        res.writeHead(200, { 'Content-Type': m.mime, 'Content-Length': String(m.data.length) }); res.end(m.data); return;
      }
      this.handle(req).then(([status, body]) => {
        res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body));
      });
    });
    await new Promise<void>(r => this.server.listen(port, '127.0.0.1', r));
    this.url = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
    return this;
  }
  stop() { return new Promise<void>(r => this.server.close(() => r())); }

  private async handle(req: IncomingMessage): Promise<[number, unknown]> {
    const url = new URL(req.url!, 'http://x');
    const [phoneId, sub] = url.pathname.replace(/^\//, '').split('/');
    const media = this.media.get(phoneId);
    if (media && req.method === 'GET' && !sub) {
      if (req.headers.authorization !== `Bearer ${media.token}`) return [401, { error: { message: 'Invalid OAuth access token', code: 190 } }];
      return [200, { messaging_product: 'whatsapp', url: `${this.url}/arquivo/${phoneId}`, mime_type: media.mime, file_size: media.data.length, id: phoneId }];
    }
    const n = this.numbers.get(phoneId);
    if (!n) return [400, { error: { message: 'Unsupported get request', code: 100 } }];
    if (req.headers.authorization !== `Bearer ${n.token}`) return [401, { error: { message: 'Invalid OAuth access token', code: 190 } }];
    if (req.method === 'GET' && !sub) return [200, { display_phone_number: n.display, verified_name: n.name, id: phoneId }];
    if (req.method === 'POST' && sub === 'messages') {
      const b = JSON.parse(await read(req));
      if (b.status === 'read') {
        this.reads.push({ phoneId, wamid: b.message_id, typing: b.typing_indicator?.type === 'text' });
        return [200, { success: true }];
      }
      if (this.nextSendStatus) {
        const status = this.nextSendStatus;
        this.nextSendStatus = 0;
        return [status, { error: { message: 'Falha simulada' } }];
      }
      const body = b.type === 'text' ? b.text.body : b.interactive.body.text;
      const buttons = b.type === 'interactive' ? b.interactive.action.buttons.map((x: { reply: { title: string } }) => x.reply.title) : [];
      this.sent.push({ phoneId, to: b.to, type: b.type, body, buttons });
      return [200, { messaging_product: 'whatsapp', contacts: [{ input: b.to, wa_id: b.to }], messages: [{ id: `wamid.saida.${Date.now()}.${++this.seq}` }] }];
    }
    return [404, { error: { message: 'not found' } }];
  }
}

const read = (req: IncomingMessage) => new Promise<string>(r => { let s = ''; req.on('data', c => s += c); req.on('end', () => r(s)); });

/** Monta o aviso que a Meta envia quando o cliente manda mensagem, já assinado com a chave do app. */
export function incoming(phoneId: string, appSecret: string, from: string, msg: { text?: string; button?: string; audio?: string }, opts: { id?: string; name?: string; at?: Date } = {}) {
  const m: Record<string, unknown> = { from, id: opts.id ?? `wamid.entrada.${Math.random().toString(36).slice(2)}`, timestamp: String(Math.floor((opts.at ?? new Date()).getTime() / 1000)) };
  if (msg.audio) Object.assign(m, { type: 'audio', audio: { id: msg.audio, mime_type: 'audio/ogg; codecs=opus', voice: true } });
  else if (msg.button) Object.assign(m, { type: 'interactive', interactive: { type: 'button_reply', button_reply: { id: msg.button, title: msg.button } } });
  else Object.assign(m, { type: 'text', text: { body: msg.text ?? '' } });
  const raw = JSON.stringify({ object: 'whatsapp_business_account', entry: [{ id: 'waba', changes: [{ field: 'messages', value: {
    messaging_product: 'whatsapp', metadata: { display_phone_number: '551140000000', phone_number_id: phoneId },
    contacts: [{ wa_id: from, profile: { name: opts.name ?? 'Ana Cliente' } }], messages: [m] } }] }] });
  return { raw, signature: 'sha256=' + createHmac('sha256', appSecret).update(raw).digest('hex'), id: m.id as string };
}
