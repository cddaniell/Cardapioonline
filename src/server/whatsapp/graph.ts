import { AppError } from '../errors';
import { BUTTONS, type Reply } from '@/lib/whatsapp-bot';

/**
 * Cliente mínimo da WhatsApp Cloud API (Graph API da Meta). Em testes, WHATSAPP_GRAPH_URL
 * aponta para um servidor falso (tests/support/fake-whatsapp.ts).
 */
const base = () => (process.env.WHATSAPP_GRAPH_URL ?? 'https://graph.facebook.com/v21.0').replace(/\/$/, '');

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
        action: { buttons: BUTTONS.map(b => ({ type: 'reply', reply: { id: b.id, title: b.title } })) },
      } };
  const d = await call(`${phoneNumberId}/messages`, token, { method: 'POST', body }) as { messages?: { id?: string }[] };
  return d.messages?.[0]?.id ? String(d.messages[0].id).slice(0, 200) : null;
}
