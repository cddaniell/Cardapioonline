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
  /** Cadastro incorporado: código de login → token, e o que a plataforma pediu à Meta. */
  signupCodes = new Map<string, { token: string; appId: string; appSecret: string }>();
  subscriptions: { wabaId: string; token: string; callback: string; verifyToken: string }[] = [];
  registered: { phoneId: string; pin: string }[] = [];
  /** Modelos de mensagem por conta (WABA): token exigido e lista que a Meta devolveria. */
  templates = new Map<string, { token: string; data: { name: string; language: string; status: string; rejected_reason?: string }[] }>();
  /** Próxima assinatura da conta falha (Meta fora do ar). */
  failNextSubscribe = false;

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
    if (phoneId === 'oauth' && sub === 'access_token') {
      const c = this.signupCodes.get(url.searchParams.get('code') ?? '');
      if (!c || c.appId !== url.searchParams.get('client_id') || c.appSecret !== url.searchParams.get('client_secret')) return [400, { error: { message: 'Invalid verification code' } }];
      return [200, { access_token: c.token, token_type: 'bearer' }];
    }
    if (sub === 'subscribed_apps' && req.method === 'POST') {
      const b = JSON.parse(await read(req));
      if (this.failNextSubscribe) { this.failNextSubscribe = false; return [500, { error: { message: 'Falha simulada' } }]; }
      this.subscriptions.push({ wabaId: phoneId, token: String(req.headers.authorization).replace('Bearer ', ''), callback: b.override_callback_uri, verifyToken: b.verify_token });
      return [200, { success: true }];
    }
    if (sub === 'register' && req.method === 'POST') {
      const b = JSON.parse(await read(req));
      this.registered.push({ phoneId, pin: b.pin });
      return [200, { success: true }];
    }
    if (sub === 'message_templates' && req.method === 'GET') {
      const t = this.templates.get(phoneId);
      if (!t) return [400, { error: { message: 'Unsupported get request', code: 100 } }];
      if (req.headers.authorization !== `Bearer ${t.token}`) return [401, { error: { message: 'Invalid OAuth access token', code: 190 } }];
      return [200, { data: t.data.filter(x => x.name === url.searchParams.get('name')) }];
    }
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
      const body = b.type === 'template' ? JSON.stringify(b.template) : b.type === 'text' ? b.text.body : b.interactive.body.text;
      const buttons = b.type === 'interactive' ? b.interactive.action.buttons.map((x: { reply: { title: string } }) => x.reply.title) : [];
      this.sent.push({ phoneId, to: b.to, type: b.type, body, buttons });
      return [200, { messaging_product: 'whatsapp', contacts: [{ input: b.to, wa_id: b.to }], messages: [{ id: `wamid.saida.${Date.now()}.${++this.seq}` }] }];
    }
    return [404, { error: { message: 'not found' } }];
  }
}

const read = (req: IncomingMessage) => new Promise<string>(r => { let s = ''; req.on('data', c => s += c); req.on('end', () => r(s)); });

/** Monta o aviso que a Meta envia quando o cliente manda mensagem, já assinado com a chave do app. */
export function incoming(phoneId: string, appSecret: string, from: string, msg: { text?: string; button?: string; audio?: string; location?: { lat: number; lng: number } }, opts: { id?: string; name?: string; at?: Date } = {}) {
  const m: Record<string, unknown> = { from, id: opts.id ?? `wamid.entrada.${Math.random().toString(36).slice(2)}`, timestamp: String(Math.floor((opts.at ?? new Date()).getTime() / 1000)) };
  if (msg.location) Object.assign(m, { type: 'location', location: { latitude: msg.location.lat, longitude: msg.location.lng } });
  else if (msg.audio) Object.assign(m, { type: 'audio', audio: { id: msg.audio, mime_type: 'audio/ogg; codecs=opus', voice: true } });
  else if (msg.button) Object.assign(m, { type: 'interactive', interactive: { type: 'button_reply', button_reply: { id: msg.button, title: msg.button } } });
  else Object.assign(m, { type: 'text', text: { body: msg.text ?? '' } });
  const raw = JSON.stringify({ object: 'whatsapp_business_account', entry: [{ id: 'waba', changes: [{ field: 'messages', value: {
    messaging_product: 'whatsapp', metadata: { display_phone_number: '551140000000', phone_number_id: phoneId },
    contacts: [{ wa_id: from, profile: { name: opts.name ?? 'Ana Cliente' } }], messages: [m] } }] }] });
  return { raw, signature: 'sha256=' + createHmac('sha256', appSecret).update(raw).digest('hex'), id: m.id as string };
}

/** Aviso de mensagem que a loja mandou pelo app WhatsApp Business do celular (coexistência). */
export function echo(phoneId: string, appSecret: string, to: string, text: string, opts: { id?: string; at?: Date } = {}) {
  const m = { from: '551140000000', to, id: opts.id ?? `wamid.eco.${Math.random().toString(36).slice(2)}`, timestamp: String(Math.floor((opts.at ?? new Date()).getTime() / 1000)), type: 'text', text: { body: text } };
  const raw = JSON.stringify({ object: 'whatsapp_business_account', entry: [{ id: 'waba', changes: [{ field: 'smb_message_echoes', value: {
    messaging_product: 'whatsapp', metadata: { display_phone_number: '551140000000', phone_number_id: phoneId }, message_echoes: [m] } }] }] });
  return { raw, signature: 'sha256=' + createHmac('sha256', appSecret).update(raw).digest('hex'), id: m.id };
}

/** Aviso de situação (enviado, entregue, lido, falhou) que a Meta manda para uma mensagem da loja. */
export function receipt(phoneId: string, appSecret: string, wamid: string, status: 'sent' | 'delivered' | 'read' | 'failed', at = new Date()) {
  const raw = JSON.stringify({ object: 'whatsapp_business_account', entry: [{ id: 'waba', changes: [{ field: 'messages', value: {
    messaging_product: 'whatsapp', metadata: { display_phone_number: '551140000000', phone_number_id: phoneId },
    statuses: [{ id: wamid, status, timestamp: String(Math.floor(at.getTime() / 1000)), recipient_id: '5511988887777' }] } }] }] });
  return { raw, signature: 'sha256=' + createHmac('sha256', appSecret).update(raw).digest('hex') };
}
