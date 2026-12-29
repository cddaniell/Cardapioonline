import { CONFIRM_BUTTONS } from '@/lib/whatsapp-order';
import { AppError } from '../errors';
import { BUTTONS, type Reply } from '@/lib/whatsapp-bot';

/**
 * Cliente mínimo da WhatsApp Cloud API (Graph API da Meta). Em testes, WHATSAPP_GRAPH_URL
 * aponta para um servidor falso (tests/support/fake-whatsapp.ts).
 */
const base = () => (process.env.WHATSAPP_GRAPH_URL ?? 'https://graph.facebook.com/v26.0').replace(/\/$/, '');

export class WhatsappSendError extends Error {
  constructor(public outcome: 'retry' | 'failed' | 'unknown') {
    super('A API do WhatsApp não confirmou o envio.');
  }
}

async function call(path: string, token: string, init: { method?: string; body?: unknown } = {}) {
  let res: Response;
  try {
    res = await fetch(`${base()}/${path}`, {
      method: init.method ?? 'GET',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: init.body ? JSON.stringify(init.body) : undefined,
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    if (init.method === 'POST') throw new WhatsappSendError('unknown');
    throw new AppError('recurso_indisponivel', 'Não foi possível falar com o WhatsApp agora. Tente de novo em instantes.');
  }
  const data = await res.json().catch(() => ({})) as { error?: { message?: string; code?: number } } & Record<string, unknown>;
  if (!res.ok) {
    if (init.method === 'POST') {
      if (res.status === 429) throw new WhatsappSendError('retry');
      throw new WhatsappSendError(res.status >= 500 || res.status === 408 ? 'unknown' : 'failed');
    }
    const code = data.error?.code;
    if (res.status === 401 || code === 190) throw new AppError('invalido', 'Token do WhatsApp inválido ou vencido. Gere um token permanente e conecte de novo.');
    if (code === 100) throw new AppError('invalido', 'Identificação do número não encontrada. Confira o "Phone number ID" na Meta.');
    throw new AppError('recurso_indisponivel', `O WhatsApp recusou: ${String(data.error?.message ?? res.status).slice(0, 200)}`);
  }
  return data;
}

/** Confere o número com o token: devolve o telefone e o nome verificado. */
export async function phoneInfo(phoneNumberId: string, token: string) {
  const d = await call(`${phoneNumberId}?fields=display_phone_number,verified_name`, token) as { display_phone_number?: string; verified_name?: string };
  return { displayPhone: String(d.display_phone_number ?? '').slice(0, 40), verifiedName: d.verified_name ? String(d.verified_name).slice(0, 120) : null };
}

/** Envia uma resposta (texto ou texto com os 3 botões do menu). Devolve o id da mensagem. */
export async function sendReply(phoneNumberId: string, token: string, to: string, reply: Reply): Promise<string | null> {
  const body = reply.kind === 'text'
    ? { messaging_product: 'whatsapp', to, type: 'text', text: { body: reply.body.slice(0, 4096), preview_url: true } }
    : { messaging_product: 'whatsapp', to, type: 'interactive', interactive: {
        type: 'button', body: { text: reply.body.slice(0, 1024) },
        action: { buttons: (reply.kind === 'confirm' ? CONFIRM_BUTTONS : BUTTONS).map(b => ({ type: 'reply', reply: { id: b.id, title: b.title } })) },
      } };
  const d = await call(`${phoneNumberId}/messages`, token, { method: 'POST', body }) as { messages?: { id?: string }[] };
  return d.messages?.[0]?.id ? String(d.messages[0].id).slice(0, 200) : null;
}

/** Endereços de onde a Meta entrega arquivos de mídia. O token da loja só vai para eles. */
function trustedMediaUrl(url: string): boolean {
  try {
    const u = new URL(url);
    if (url.startsWith(base() + '/')) return true; // servidor falso dos testes
    return u.protocol === 'https:' && /(^|\.)(fbsbx\.com|facebook\.com|whatsapp\.net)$/.test(u.hostname);
  } catch { return false; }
}

/**
 * Baixa um áudio recebido (API oficial: GET /{media_id} devolve o endereço; o arquivo exige o token).
 * Devolve null se o arquivo for grande demais, não for áudio ou a Meta não responder.
 */
export async function downloadMedia(mediaId: string, token: string, maxBytes: number): Promise<{ data: Buffer; mime: string } | null> {
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(mediaId)) return null;
  try {
    const info = await fetch(`${base()}/${mediaId}`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(8_000) });
    if (!info.ok) return null;
    const meta = await info.json() as { url?: string; mime_type?: string; file_size?: number };
    const mime = String(meta.mime_type ?? '').split(';')[0].trim().toLowerCase();
    if (!meta.url || !trustedMediaUrl(meta.url) || !mime.startsWith('audio/')) return null;
    if (Number(meta.file_size) > maxBytes) return null;
    const file = await fetch(meta.url, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10_000), redirect: 'error' });
    if (!file.ok || Number(file.headers.get('content-length')) > maxBytes) return null;
    const data = Buffer.from(await file.arrayBuffer());
    return data.length && data.length <= maxBytes ? { data, mime } : null;
  } catch { return null; }
}

/**
 * Marca a mensagem do cliente como lida e mostra "digitando..." (API oficial da Meta).
 * É só cortesia: qualquer falha é ignorada e a resposta segue normalmente.
 */
export async function markReadTyping(phoneNumberId: string, token: string, wamid: string): Promise<void> {
  try {
    await fetch(`${base()}/${phoneNumberId}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', status: 'read', message_id: wamid, typing_indicator: { type: 'text' } }),
      signal: AbortSignal.timeout(3_000),
    });
  } catch { /* cortesia */ }
}

// Cadastro incorporado da Meta (botão "Conectar com o Facebook") ------------------------------

/** Troca o código do login do Facebook pelo token da empresa (app da NextMenu como provedor de tecnologia). */
export async function exchangeSignupCode(code: string, appId: string, appSecret: string): Promise<string> {
  const q = new URLSearchParams({ client_id: appId, client_secret: appSecret, code });
  let res: Response;
  try {
    res = await fetch(`${base()}/oauth/access_token?${q}`, { signal: AbortSignal.timeout(10_000) });
  } catch {
    throw new AppError('recurso_indisponivel', 'Não foi possível falar com a Meta agora. Tente de novo em instantes.');
  }
  const d = await res.json().catch(() => ({})) as { access_token?: string; error?: { message?: string } };
  if (!res.ok || !d.access_token) throw new AppError('invalido', 'A Meta não confirmou o login. Tente conectar de novo.');
  return d.access_token;
}

/** Assina os avisos da conta do WhatsApp da loja, apontando para o endereço de aviso desta loja. */
export async function subscribeWaba(wabaId: string, token: string, callbackUrl: string, verifyToken: string) {
  const res = await fetch(`${base()}/${wabaId}/subscribed_apps`, {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ override_callback_uri: callbackUrl, verify_token: verifyToken }), signal: AbortSignal.timeout(15_000),
  }).catch(() => null);
  const d = await res?.json().catch(() => ({})) as { success?: boolean; error?: { message?: string } } | undefined;
  if (!res?.ok || !d?.success) throw new AppError('recurso_indisponivel', `A Meta não aceitou o endereço de aviso: ${String(d?.error?.message ?? res?.status ?? 'sem resposta').slice(0, 200)}`);
}

/** Número novo (sem o app no celular): registra na API com um PIN de confirmação em duas etapas. */
export async function registerNumber(phoneNumberId: string, token: string, pin: string) {
  const res = await fetch(`${base()}/${phoneNumberId}/register`, {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', pin }), signal: AbortSignal.timeout(15_000),
  }).catch(() => null);
  const d = await res?.json().catch(() => ({})) as { success?: boolean; error?: { message?: string } } | undefined;
  if (!res?.ok || !d?.success) throw new AppError('recurso_indisponivel', `A Meta não ativou o número: ${String(d?.error?.message ?? res?.status ?? 'sem resposta').slice(0, 200)}`);
}

/** Modelo de utilidade pt_BR, configurado pela loja somente após aprovação na Meta. */
export async function sendOrderTemplate(phoneId: string, token: string, to: string, values: string[]) {
  const response = await call(`${phoneId}/messages`, token, { method: 'POST', body: {
    messaging_product: 'whatsapp', to, type: 'template',
    template: { name: ORDER_TEMPLATE.name, language: { code: ORDER_TEMPLATE.language },
      components: [{ type: 'body', parameters: values.map(text => ({ type: 'text', text })) }] },
  } }) as { messages?: { id?: string }[] };
  return response.messages?.[0]?.id || null;
}

export const ORDER_TEMPLATE = { name: 'nextmenu_pedido_v1', language: 'pt_BR' } as const;

/**
 * Situação REAL do modelo de aviso na conta da Meta (WABA): APPROVED, PENDING, REJECTED, PAUSED...
 * Nunca simula aprovação: sem resposta da Meta, devolve erro.
 */
export async function orderTemplateStatus(wabaId: string, token: string): Promise<{ status: string; reason: string | null }> {
  const d = await call(`${encodeURIComponent(wabaId)}/message_templates?name=${ORDER_TEMPLATE.name}&fields=name,status,language,category,rejected_reason&limit=20`, token) as
    { data?: { name?: string; status?: string; language?: string; rejected_reason?: string }[] };
  const t = (d.data ?? []).find(x => x.name === ORDER_TEMPLATE.name && x.language === ORDER_TEMPLATE.language);
  if (!t) return { status: 'NAO_ENCONTRADO', reason: null };
  return { status: String(t.status ?? 'DESCONHECIDO').toUpperCase().slice(0, 30), reason: t.rejected_reason && t.rejected_reason !== 'NONE' ? String(t.rejected_reason).slice(0, 200) : null };
}
