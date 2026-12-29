'use server';
import { audit } from '@/server/audit';
import { ALERT_EVENTS } from '@/lib/order-alert-text';
import { orderTemplateStatus } from '@/server/whatsapp/graph';
import { decrypt } from '@/server/crypto';
import { AppError } from '@/server/errors';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { withTenant } from '@/server/db';
import { runAction, type ActionState } from '@/server/action';
import { requirePermission } from '@/server/authz/access';
import { requireFeature } from '@/server/authz/entitlements';
import { clientIp, requireTenant } from '@/server/auth/next';
import { currentStore } from '@/server/menu/service';
import * as wa from '@/server/whatsapp/service';
import { AI_TONES, type AiTone } from '@/lib/whatsapp-ai';

type Perm = 'integracoes.gerenciar' | 'clientes.visualizar';
async function ctx(permission: Perm) {
  const { user, access } = await requireTenant();
  requirePermission(access, permission);
  requireFeature(access.entitlements, 'whatsapp_api');
  return { tenantId: access.tenantId, userId: user.userId, ip: await clientIp() };
}
const storeOf = (w: wa.Who) => withTenant(w.tenantId, async tx => (await currentStore(tx)).id);
const done = () => revalidatePath('/dashboard', 'layout');

const connectSchema = z.object({
  phoneNumberId: z.string().trim().regex(/^[0-9]{5,30}$/, 'A identificação do número (Phone number ID) tem só números. Copie da Meta.'),
  token: z.string().trim().min(20, 'Cole o token de acesso completo.').max(1000),
  appSecret: z.string().trim().regex(/^[0-9a-f]{32}$/i, 'A chave secreta do app tem 32 letras e números. Copie em Configurações do app → Básico.'),
});

/** Liga o número. Token e chave secreta vão direto para o banco, criptografados; nunca voltam para a tela. */
export async function connectWhatsappAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(form, async () => {
    const w = await ctx('integracoes.gerenciar');
    const d = connectSchema.parse(Object.fromEntries(form));
    const info = await wa.connectAccount(w, await storeOf(w), d);
    done();
    return { ok: true, message: `WhatsApp ${info.displayPhone} conectado. Falta só salvar o endereço de aviso na Meta (passo abaixo).` };
  });
}

export async function toggleBotAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(form, async () => {
    const w = await ctx('integracoes.gerenciar');
    const enabled = z.enum(['0', '1']).parse(form.get('enabled')) === '1';
    await withTenant(w.tenantId, async tx => wa.setBotEnabled(tx, (await currentStore(tx)).id, w, enabled));
    done();
    return { ok: true, message: enabled ? 'Robô ligado: ele responde os clientes sozinho.' : 'Robô desligado: ele não responde mais. As mensagens continuam chegando em Atendimento, e você responde por lá.' };
  });
}

export async function toggleAiAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(form, async () => {
    const w = await ctx('integracoes.gerenciar');
    const enabled = z.enum(['0', '1']).parse(form.get('enabled')) === '1';
    await withTenant(w.tenantId, async tx => wa.setAiEnabled(tx, (await currentStore(tx)).id, w, enabled));
    done();
    return { ok: true, message: enabled ? 'IA ligada: o robô conversa com o cliente e manda o link do cardápio.' : 'IA desligada: o robô volta a responder só com os botões.' };
  });
}

export async function toggleAiOrdersAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(form, async () => {
    const w = await ctx('integracoes.gerenciar');
    const enabled = z.enum(['0', '1']).parse(form.get('enabled')) === '1';
    await withTenant(w.tenantId, async tx => wa.setAiOrders(tx, (await currentStore(tx)).id, w, enabled));
    done();
    return { ok: true, message: enabled ? 'Pronto: a IA anota o pedido na conversa, manda o resumo e só cria o pedido depois do SIM do cliente.' : 'A IA não anota mais pedidos: ela manda o link do cardápio.' };
  });
}

export async function savePersonaAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(form, async () => {
    const w = await ctx('integracoes.gerenciar');
    const d = z.object({
      persona: z.string().trim().max(40, 'Use até 40 letras no nome.').regex(/^[\p{L}\p{N} .'-]*$/u, 'Use só letras, números e espaços no nome.'),
      tone: z.enum(AI_TONES.map(t => t.id) as [AiTone, ...AiTone[]], { message: 'Escolha o jeito de falar.' }),
    }).parse({ persona: form.get('persona') ?? '', tone: form.get('tone') });
    await withTenant(w.tenantId, async tx => wa.savePersona(tx, (await currentStore(tx)).id, w, d.persona, d.tone));
    done();
    return { ok: true, message: d.persona ? `Pronto: a IA vai se apresentar como ${d.persona}.` : 'Jeito de falar salvo.' };
  });
}

/** Confere na Meta se o número e o token ainda funcionam. */
export async function testConnectionAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(form, async () => {
    const w = await ctx('integracoes.gerenciar');
    const r = await wa.testConnection(w, await storeOf(w));
    done();
    return { ok: true, message: r.webhookOk
      ? `Tudo certo: o número ${r.displayPhone} está ligado e a Meta já confirmou o aviso.`
      : `O número ${r.displayPhone} está ligado, mas a Meta ainda não confirmou o aviso. Faça o passo 4 e salve na Meta.` };
  });
}

export async function saveGreetingAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(form, async () => {
    const w = await ctx('integracoes.gerenciar');
    const greeting = z.string().trim().max(500, 'Use até 500 caracteres.').parse(form.get('greeting') ?? '');
    await withTenant(w.tenantId, async tx => wa.saveGreeting(tx, (await currentStore(tx)).id, w, greeting));
    done();
    return { ok: true, message: 'Mensagem de boas-vindas salva.' };
  });
}

export async function disconnectWhatsappAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(form, async () => {
    const w = await ctx('integracoes.gerenciar');
    await withTenant(w.tenantId, async tx => wa.disconnectAccount(tx, (await currentStore(tx)).id, w));
    done();
    return { ok: true, message: 'WhatsApp desconectado. O robô parou de responder.' };
  });
}

export async function releaseConversationAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(form, async () => {
    const w = await ctx('clientes.visualizar');
    const id = z.uuid().parse(form.get('id'));
    await withTenant(w.tenantId, async tx => wa.releaseConversation(tx, (await currentStore(tx)).id, w, id));
    done();
    return { ok: true, message: 'Pronto: o robô volta a responder este cliente.' };
  });
}

export async function takeConversationAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(form, async () => {
    const w = await ctx('clientes.visualizar');
    const id = z.uuid().parse(form.get('id'));
    await withTenant(w.tenantId, async tx => wa.takeConversation(tx, (await currentStore(tx)).id, w, id));
    done();
    return { ok: true, message: 'Atendimento assumido por duas horas. Responda aqui embaixo.' };
  });
}

export async function staffReplyAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(form, async () => {
    const w = await ctx('clientes.visualizar');
    const id = z.uuid().parse(form.get('id'));
    const text = z.string().max(1000, 'Mensagem muito longa (até 1000 caracteres).').parse(form.get('text') ?? '');
    const { storeId, ref } = await withTenant(w.tenantId, async tx => {
      const storeId = (await currentStore(tx)).id;
      return { storeId, ref: await wa.staffReply(tx, storeId, w, id, text) };
    });
    const result = await wa.sendStaffReplyNow(w.tenantId, storeId, ref);
    done();
    if (result === 'falhou') return { ok: false, error: 'O WhatsApp recusou a mensagem. Confira a conexão em Robô do WhatsApp.' };
    return { ok: true, message: result === 'enviada' ? 'Mensagem enviada. O robô fica quieto com este cliente por 2 horas.' : 'Mensagem na fila: sai em instantes.' };
  });
}

const facebookSchema = z.object({
  code: z.string().trim().min(10).max(2000),
  wabaId: z.string().trim().regex(/^[0-9]{5,30}$/),
  phoneNumberId: z.string().trim().regex(/^[0-9]{5,30}$/),
  coexistence: z.enum(['0', '1']).transform(v => v === '1'),
});

/** Botão "Conectar com o Facebook": o código do login vira token no servidor e nunca volta para a tela. */
export async function connectFacebookAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(form, async () => {
    const w = await ctx('integracoes.gerenciar');
    const parsed = facebookSchema.safeParse(Object.fromEntries(form));
    if (!parsed.success) return { ok: false, error: 'A Meta não devolveu os dados do número. Tente conectar de novo.' };
    const info = await wa.connectViaFacebook(w, await storeOf(w), parsed.data);
    done();
    return { ok: true, message: parsed.data.coexistence
      ? `WhatsApp ${info.displayPhone} conectado. Ele continua no app do seu celular e o robô responde junto.`
      : `WhatsApp ${info.displayPhone} conectado. O robô já responde por este número.` };
  });
}

export async function orderAlertsAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(form, async () => {
    const w = await ctx('integracoes.gerenciar');
    const enabled = form.get('alerts') === 'on';
    const template = enabled && form.get('template') === 'on';
    await withTenant(w.tenantId, async tx => {
      const { id } = await currentStore(tx);
      const changed = await tx`UPDATE whatsapp_accounts SET order_alerts = ${enabled}, order_template = ${template} AND order_template_status = 'APPROVED'
        WHERE store_id = ${id} AND webhook_verified_at IS NOT NULL RETURNING id`;
      if (!changed.length) throw new AppError('conflito', 'Confirme a conexão com a Meta primeiro.');
      if (!enabled) await tx`UPDATE whatsapp_outbox SET state = 'failed', body = ''
        WHERE store_id = ${id} AND order_id IS NOT NULL AND state = 'pending'`;
      await audit(tx, { tenantId: w.tenantId, actorUserId: w.userId, action: 'whatsapp.avisos_pedido',
        targetType: 'store', targetId: id, metadata: { enabled, template }, ip: w.ip });
    });
    done();
    return { ok: true, message: enabled ? 'Avisos ativados para clientes que autorizarem.' : 'Avisos desligados.' };
  });
}

/** Etapas que geram aviso (cada loja escolhe). */
export async function alertEventsAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(form, async () => {
    const w = await ctx('integracoes.gerenciar');
    const events = ALERT_EVENTS.filter(e => form.get(`ev_${e}`) === 'on');
    await withTenant(w.tenantId, async tx => {
      const { id } = await currentStore(tx);
      const changed = await tx`UPDATE whatsapp_accounts SET alert_events = ${events}::text[] WHERE store_id = ${id} RETURNING id`;
      if (!changed.length) throw new AppError('conflito', 'Conecte o WhatsApp primeiro.');
      await audit(tx, { tenantId: w.tenantId, actorUserId: w.userId, action: 'whatsapp.avisos_etapas', targetType: 'store', targetId: id, metadata: { etapas: events }, ip: w.ip });
    });
    done();
    return { ok: true, message: events.length ? 'Etapas salvas.' : 'Nenhuma etapa marcada: nenhum aviso será enviado.' };
  });
}

/** Consulta na Meta se o modelo de aviso foi aprovado para esta conta. */
export async function syncTemplateAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(form, async () => {
    const w = await ctx('integracoes.gerenciar');
    const r = await withTenant(w.tenantId, async tx => {
      const { id } = await currentStore(tx);
      const [a] = await tx`SELECT waba_id, access_token_enc FROM whatsapp_accounts WHERE store_id = ${id}`;
      if (!a) throw new AppError('conflito', 'Conecte o WhatsApp primeiro.');
      if (!a.waba_id) throw new AppError('invalido', 'Falta o ID da conta do WhatsApp Business (WABA). Reconecte pelo cadastro guiado da Meta para consultar o modelo.');
      const t = await orderTemplateStatus(a.waba_id, decrypt(a.access_token_enc));
      await tx`UPDATE whatsapp_accounts SET order_template_status = ${t.status}, order_template_reason = ${t.reason}, order_template_checked_at = now(),
        order_template = order_template AND ${t.status} = 'APPROVED' WHERE store_id = ${id}`;
      await audit(tx, { tenantId: w.tenantId, actorUserId: w.userId, action: 'whatsapp.modelo_consultado', targetType: 'store', targetId: id, metadata: { situacao: t.status }, ip: w.ip });
      return t;
    });
    done();
    return { ok: r.status === 'APPROVED', message: r.status === 'APPROVED' ? 'A Meta aprovou o modelo. Os avisos fora das 24 horas podem ser ligados.'
      : r.status === 'NAO_ENCONTRADO' ? 'O modelo nextmenu_pedido_v1 (pt_BR) não existe nesta conta. Crie-o no Gerenciador do WhatsApp.'
      : `Situação na Meta: ${r.status}${r.reason ? ` (${r.reason})` : ''}. Os avisos fora das 24 horas ficam desligados.` };
  });
}
