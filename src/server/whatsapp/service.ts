import 'server-only';
import { createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { withPlatform, withTenant, type Tx } from '../db';
import { AppError } from '../errors';
import { audit } from '../audit';
import { decrypt, encrypt } from '../crypto';
import { recordError } from '../monitoring';
import { appUrl } from '../mailer';
import { alertNewOrder, notifyTenant } from '../push/service';
import { trackingToken } from '../orders/token';
import { loadStorefront } from '../storefront/service';
import { downloadMedia, exchangeSignupCode, markReadTyping, phoneInfo, registerNumber, subscribeWaba } from './graph';
import { AUDIO_MAX_BYTES, transcribe, transcriptionConfigured } from './transcribe';
import { confirmMarketingChoice } from '../marketing/service';
import { processAlertCommand, stopAlerts } from './order-alerts';
import { drainWhatsappStore, enqueueReplies } from './outbox';
import { BUTTONS, HUMAN_MINUTES, decide, phonesFromWaId, type BotOrder, type Reply } from '@/lib/whatsapp-bot';
import { AI_GROUP_WAIT_MS, AI_HISTORY, AI_PER_CONVERSATION_DAILY, VOICE_MARK, audioFallbackText, customerBrief, finalText, isAiTone, storeBrief, toTurns, type AiStore, type AiTone } from '@/lib/whatsapp-ai';
import { aiConfigured, aiEnvCap, askAi, type AiSpend } from './ai';
import { aiPlanDailyLimit } from '../billing/subscription';
import { audioCostMicroUsd } from '@/lib/ai-cost';
import { ORDER_STATUS, isFinal, type OrderStatus } from '@/lib/order-status';
import { stateLabel } from '@/lib/hours';
import { DRAFT_MINUTES, isYes, locationBody, orderCatalog, parseLocationBody, resolveDraft, summaryText, type AiOrderDraft, type CatalogCodes, type OrderStore, type ResolvedDraft } from '@/lib/whatsapp-order';
import { priceCart } from '@/lib/cart';
import { findZone } from '@/lib/zones';
import { placeOrder } from '../orders/checkout';

export interface Who { tenantId: string; userId: string; ip?: string | null }

/** Mensagem do cliente mais velha que isso (ex.: site fora do ar) não recebe resposta. */
const MAX_AGE_MS = 15 * 60_000;
/** Respostas por conversa por minuto (proteção contra laço com outro robô). */
const MAX_REPLIES_PER_MINUTE = 6;
const RETENTION_DAYS = 90;

const last4 = (s: string) => s.replace(/\D/g, '').slice(-4);
/** Começo do dia de hoje no horário de São Paulo (limite diário da IA). */
function startOfDay(now = new Date()): Date {
  const day = now.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  return new Date(`${day}T00:00:00-03:00`);
}

// Painel ------------------------------------------------------------------------------------

export interface WhatsappStatus {
  connected: boolean; hookId: string | null; verifyToken: string | null; displayPhone: string | null; verifiedName: string | null;
  enabled: boolean; greeting: string; webhookVerifiedAt: Date | null; lastMessageAt: Date | null; lastError: string | null;
  /** A loja ligou as respostas com IA. */
  aiEnabled: boolean; aiOrders: boolean; orderAlerts: boolean; orderTemplate: boolean;
  alertEvents: string[]; templateStatus: string | null; templateReason: string | null; templateCheckedAt: Date | null; hasWaba: boolean;
  /** Respostas com IA hoje (fuso de São Paulo). */
  aiToday: number;
  outboxPending: number;
  outboxAttention: number;
  /** Nome do atendente virtual (vazio = sem nome) e jeito de falar da IA. */
  aiPersona: string;
  aiTone: AiTone;
  /** Ligado pelo botão do Facebook ou à mão; coexistência = mesmo número no app do celular. */
  connection: 'manual' | 'facebook';
  coexistence: boolean;
}

export async function accountStatus(tx: Tx, storeId: string): Promise<WhatsappStatus> {
  const [a] = await tx`
    SELECT order_alerts, order_template, alert_events, order_template_status, order_template_reason, order_template_checked_at, waba_id, hook_id, verify_token_enc, display_phone, verified_name, enabled, greeting, webhook_verified_at, last_message_at, last_error, ai_enabled, ai_orders, ai_persona, ai_tone, connection, coexistence,
      (SELECT count(*)::int FROM whatsapp_messages m WHERE m.store_id = whatsapp_accounts.store_id AND m.by_ai AND m.created_at >= ${startOfDay()}) AS ai_today,
      (SELECT count(*)::int FROM whatsapp_outbox o WHERE o.store_id = whatsapp_accounts.store_id
        AND o.phone_number_id = whatsapp_accounts.phone_number_id AND o.state IN ('pending', 'sending')) AS outbox_pending,
      (SELECT count(*)::int FROM whatsapp_outbox o WHERE o.store_id = whatsapp_accounts.store_id
        AND o.phone_number_id = whatsapp_accounts.phone_number_id AND o.state IN ('unknown', 'failed')
        AND o.created_at >= now() - interval '24 hours') AS outbox_attention
    FROM whatsapp_accounts WHERE store_id = ${storeId}`;
  if (!a) return { connected: false, orderAlerts: false, orderTemplate: false, alertEvents: [], templateStatus: null, templateReason: null, templateCheckedAt: null, hasWaba: false, hookId: null, verifyToken: null, displayPhone: null, verifiedName: null, enabled: false, greeting: '', webhookVerifiedAt: null, lastMessageAt: null, lastError: null, aiEnabled: false, aiOrders: true, aiToday: 0, outboxPending: 0, outboxAttention: 0, aiPersona: '', aiTone: 'equilibrado', connection: 'manual', coexistence: false };
  return {
    connected: true, orderAlerts: a.order_alerts, orderTemplate: a.order_template, alertEvents: a.alert_events ?? [],
    templateStatus: a.order_template_status, templateReason: a.order_template_reason, templateCheckedAt: a.order_template_checked_at, hasWaba: !!a.waba_id, hookId: a.hook_id, verifyToken: decrypt(a.verify_token_enc), displayPhone: a.display_phone, verifiedName: a.verified_name,
    enabled: a.enabled, greeting: a.greeting, webhookVerifiedAt: a.webhook_verified_at, lastMessageAt: a.last_message_at, lastError: a.last_error,
    aiEnabled: a.ai_enabled, aiOrders: a.ai_orders !== false, aiToday: a.ai_today, outboxPending: a.outbox_pending, outboxAttention: a.outbox_attention,
    aiPersona: a.ai_persona, aiTone: isAiTone(a.ai_tone) ? a.ai_tone : 'equilibrado',
    connection: a.connection === 'facebook' ? 'facebook' : 'manual', coexistence: !!a.coexistence,
  };
}

/** Liga o número da loja. O token é conferido na Meta antes de salvar. */
type ConnectExtra = { connection: 'manual' | 'facebook'; coexistence: boolean; wabaId: string | null; pin: string | null };
export async function connectAccount(w: Who, storeId: string, d: { phoneNumberId: string; token: string; appSecret: string },
  extra: ConnectExtra = { connection: 'manual', coexistence: false, wabaId: null, pin: null }) {
  const info = await phoneInfo(d.phoneNumberId, d.token);
  return withTenant(w.tenantId, async tx => {
    const [taken] = await withPlatform(p => p`SELECT store_id FROM whatsapp_accounts WHERE phone_number_id = ${d.phoneNumberId}`);
    if (taken && taken.store_id !== storeId) throw new AppError('conflito', 'Este número de WhatsApp já está ligado a outra loja.');
    const verify = randomBytes(18).toString('base64url');
    try {
      await tx`
        INSERT INTO whatsapp_accounts (tenant_id, store_id, phone_number_id, display_phone, verified_name, access_token_enc, app_secret_enc, verify_token_enc, connected_by, ai_enabled,
          connection, coexistence, waba_id, two_step_pin_enc)
        VALUES (${w.tenantId}, ${storeId}, ${d.phoneNumberId}, ${info.displayPhone}, ${info.verifiedName}, ${encrypt(d.token)}, ${encrypt(d.appSecret)}, ${encrypt(verify)}, ${w.userId}, true,
          ${extra.connection}, ${extra.coexistence}, ${extra.wabaId}, ${extra.pin ? encrypt(extra.pin) : null})
        ON CONFLICT (store_id) DO UPDATE SET phone_number_id = EXCLUDED.phone_number_id, display_phone = EXCLUDED.display_phone,
          verified_name = EXCLUDED.verified_name, access_token_enc = EXCLUDED.access_token_enc, app_secret_enc = EXCLUDED.app_secret_enc,
          connected_by = EXCLUDED.connected_by, last_error = NULL, connection = EXCLUDED.connection, coexistence = EXCLUDED.coexistence,
          waba_id = EXCLUDED.waba_id, two_step_pin_enc = coalesce(EXCLUDED.two_step_pin_enc, whatsapp_accounts.two_step_pin_enc),
          order_alerts = whatsapp_accounts.order_alerts AND whatsapp_accounts.phone_number_id = EXCLUDED.phone_number_id,
          order_template = whatsapp_accounts.order_template AND whatsapp_accounts.phone_number_id = EXCLUDED.phone_number_id,
          webhook_verified_at = CASE WHEN whatsapp_accounts.phone_number_id = EXCLUDED.phone_number_id THEN whatsapp_accounts.webhook_verified_at END`;
    } catch (e) {
      if ((e as { code?: string }).code === '23505') throw new AppError('conflito', 'Este número de WhatsApp já está ligado a outra loja.');
      throw e;
    }
    await audit(tx, { tenantId: w.tenantId, actorUserId: w.userId, action: 'whatsapp.conectado', targetType: 'store', targetId: storeId, metadata: { final: last4(info.displayPhone), forma: extra.connection, ...(extra.coexistence ? { coexistencia: true } : {}) }, ip: w.ip });
    return info;
  });
}

/**
 * App da NextMenu na Meta (provedor de tecnologia). Com as três variáveis, o painel mostra o botão
 * "Conectar com o Facebook" (cadastro incorporado), inclusive para usar o mesmo número do app WhatsApp Business.
 */
export function metaApp(env: Record<string, string | undefined> = process.env) {
  const appId = env.META_APP_ID?.trim(), appSecret = env.META_APP_SECRET?.trim(), configId = env.META_ES_CONFIG_ID?.trim();
  return appId && appSecret && configId && /^[0-9]{5,30}$/.test(appId) && /^[0-9]{5,30}$/.test(configId) ? { appId, appSecret, configId } : null;
}

/**
 * Conexão pelo Facebook: troca o código pelo token, liga a conta à loja, aponta os avisos da Meta para o
 * endereço desta loja e, se o número for novo (sem o app no celular), registra na API.
 * Com coexistência o número continua no app do celular: não registra (a Meta recusaria).
 */
export async function connectViaFacebook(w: Who, storeId: string, d: { code: string; wabaId: string; phoneNumberId: string; coexistence: boolean }) {
  const app = metaApp();
  if (!app) throw new AppError('recurso_indisponivel', 'A conexão pelo Facebook ainda não foi liberada na plataforma.');
  const token = await exchangeSignupCode(d.code, app.appId, app.appSecret);
  // Número que já foi registrado por aqui: usa o mesmo PIN (a Meta recusa um PIN diferente).
  const [prev] = await withTenant(w.tenantId, tx => tx`SELECT two_step_pin_enc FROM whatsapp_accounts WHERE store_id = ${storeId} AND phone_number_id = ${d.phoneNumberId}`);
  const pin = d.coexistence ? null
    : prev?.two_step_pin_enc ? decrypt(prev.two_step_pin_enc) : String(randomBytes(4).readUInt32BE() % 1_000_000).padStart(6, '0');
  const info = await connectAccount(w, storeId, { phoneNumberId: d.phoneNumberId, token, appSecret: app.appSecret },
    { connection: 'facebook', coexistence: d.coexistence, wabaId: d.wabaId, pin });
  const acc = await withTenant(w.tenantId, async tx => (await tx`SELECT hook_id, verify_token_enc FROM whatsapp_accounts WHERE store_id = ${storeId}`)[0]);
  try {
    await subscribeWaba(d.wabaId, token, `${appUrl()}/api/whatsapp/${acc.hook_id}`, decrypt(acc.verify_token_enc));
    if (pin) await registerNumber(d.phoneNumberId, token, pin);
  } catch (e) {
    // Fica registrado na tela; o dono pode tocar em "Conectar com o Facebook" de novo em "Trocar número".
    const msg = e instanceof Error ? e.message.slice(0, 300) : 'Falha ao terminar a conexão com a Meta.';
    await withTenant(w.tenantId, tx => tx`UPDATE whatsapp_accounts SET last_error = ${msg} WHERE store_id = ${storeId}`);
    throw e;
  }
  await withTenant(w.tenantId, tx => tx`UPDATE whatsapp_accounts SET last_error = NULL WHERE store_id = ${storeId}`);
  return info;
}

export async function setBotEnabled(tx: Tx, storeId: string, w: Who, enabled: boolean) {
  const r = await tx`UPDATE whatsapp_accounts SET enabled = ${enabled} WHERE store_id = ${storeId} RETURNING id`;
  if (!r.length) throw new AppError('nao_encontrado', 'Conecte o WhatsApp primeiro.');
  await audit(tx, { tenantId: w.tenantId, actorUserId: w.userId, action: enabled ? 'whatsapp.ligado' : 'whatsapp.desligado', targetType: 'store', targetId: storeId, ip: w.ip });
}

/** Liga ou desliga as respostas com IA da loja. */
export async function setAiEnabled(tx: Tx, storeId: string, w: Who, enabled: boolean) {
  if (enabled && !aiConfigured()) throw new AppError('recurso_indisponivel', 'A IA ainda não foi ativada na plataforma. Fale com o suporte.');
  const r = await tx`UPDATE whatsapp_accounts SET ai_enabled = ${enabled} WHERE store_id = ${storeId} RETURNING id`;
  if (!r.length) throw new AppError('nao_encontrado', 'Conecte o WhatsApp primeiro.');
  await audit(tx, { tenantId: w.tenantId, actorUserId: w.userId, action: enabled ? 'whatsapp.ia_ligada' : 'whatsapp.ia_desligada', targetType: 'store', targetId: storeId, ip: w.ip });
}

/** Liga ou desliga a IA anotar pedidos pela conversa (resumo + SIM do cliente). */
export async function setAiOrders(tx: Tx, storeId: string, w: Who, enabled: boolean) {
  const r = await tx`UPDATE whatsapp_accounts SET ai_orders = ${enabled} WHERE store_id = ${storeId} RETURNING id`;
  if (!r.length) throw new AppError('nao_encontrado', 'Conecte o WhatsApp primeiro.');
  if (!enabled) await tx`DELETE FROM whatsapp_order_drafts WHERE store_id = ${storeId}`;
  await audit(tx, { tenantId: w.tenantId, actorUserId: w.userId, action: enabled ? 'whatsapp.ia_pedidos_ligado' : 'whatsapp.ia_pedidos_desligado', targetType: 'store', targetId: storeId, ip: w.ip });
}

/** Nome do atendente virtual e jeito de falar da IA. */
export async function savePersona(tx: Tx, storeId: string, w: Who, persona: string, tone: AiTone) {
  const r = await tx`UPDATE whatsapp_accounts SET ai_persona = ${persona}, ai_tone = ${tone} WHERE store_id = ${storeId} RETURNING id`;
  if (!r.length) throw new AppError('nao_encontrado', 'Conecte o WhatsApp primeiro.');
  await audit(tx, { tenantId: w.tenantId, actorUserId: w.userId, action: 'whatsapp.ia_personalizada', targetType: 'store', targetId: storeId, metadata: { tom: tone, comNome: persona.length > 0 }, ip: w.ip });
}

/**
 * Testa a ligação com a Meta usando o token salvo (sem mostrar o token).
 * Atualiza o número e o nome verificado, limpa a última falha e diz se o aviso (webhook) já foi confirmado.
 */
export async function testConnection(w: Who, storeId: string) {
  const acc = await withTenant(w.tenantId, async tx => (await tx`
    SELECT phone_number_id, access_token_enc, webhook_verified_at FROM whatsapp_accounts WHERE store_id = ${storeId}`)[0]);
  if (!acc) throw new AppError('nao_encontrado', 'Conecte o WhatsApp primeiro.');
  const info = await phoneInfo(acc.phone_number_id, decrypt(acc.access_token_enc));
  await withTenant(w.tenantId, async tx => {
    await tx`UPDATE whatsapp_accounts SET display_phone = ${info.displayPhone}, verified_name = ${info.verifiedName}, last_error = NULL WHERE store_id = ${storeId}`;
    await audit(tx, { tenantId: w.tenantId, actorUserId: w.userId, action: 'whatsapp.conexao_testada', targetType: 'store', targetId: storeId, ip: w.ip });
  });
  return { displayPhone: info.displayPhone, webhookOk: !!acc.webhook_verified_at };
}

export async function saveGreeting(tx: Tx, storeId: string, w: Who, greeting: string) {
  const r = await tx`UPDATE whatsapp_accounts SET greeting = ${greeting} WHERE store_id = ${storeId} RETURNING id`;
  if (!r.length) throw new AppError('nao_encontrado', 'Conecte o WhatsApp primeiro.');
  await audit(tx, { tenantId: w.tenantId, actorUserId: w.userId, action: 'whatsapp.saudacao', targetType: 'store', targetId: storeId, ip: w.ip });
}

export async function disconnectAccount(tx: Tx, storeId: string, w: Who) {
  const r = await tx`DELETE FROM whatsapp_accounts WHERE store_id = ${storeId} RETURNING display_phone`;
  if (!r.length) throw new AppError('nao_encontrado', 'O WhatsApp não está conectado.');
  await audit(tx, { tenantId: w.tenantId, actorUserId: w.userId, action: 'whatsapp.desconectado', targetType: 'store', targetId: storeId, metadata: { final: last4(r[0].display_phone) }, ip: w.ip });
}

export interface ConversationRow {
  id: string; waId: string; name: string | null; lastInAt: Date | null; humanUntil: Date | null; humanRequestedAt: Date | null; lastText: string;
}

export async function listConversations(tx: Tx, storeId: string, limit = 30, filter?: { query: string; waiting: boolean }): Promise<ConversationRow[]> {
  const rows = await tx`
    SELECT c.id, c.wa_id, c.profile_name, c.last_in_at, c.human_until, c.human_requested_at,
      (SELECT m.body FROM whatsapp_messages m WHERE m.conversation_id = c.id AND m.direction = 'recebida' ORDER BY m.created_at DESC LIMIT 1) AS last_text
    FROM whatsapp_conversations c WHERE c.store_id = ${storeId}
      AND (${!filter?.waiting} OR c.human_until > now())
      AND (${!filter?.query} OR strpos(lower(coalesce(c.profile_name, '')), lower(${filter?.query ?? ''})) > 0
        OR (${!!filter?.query.replace(/\D/g, '')} AND strpos(c.wa_id, ${filter?.query.replace(/\D/g, '') ?? ''}) > 0))
    ORDER BY (c.human_until > now()) DESC NULLS LAST, c.last_in_at DESC NULLS LAST LIMIT ${limit}`;
  return rows.map(r => ({ id: r.id, waId: r.wa_id, name: r.profile_name, lastInAt: r.last_in_at, humanUntil: r.human_until, humanRequestedAt: r.human_requested_at, lastText: r.last_text ?? '' }));
}

export async function conversationHistory(tx: Tx, storeId: string, id: string, page: number) {
  const [conversation] = await tx<{ id: string; wa_id: string; profile_name: string | null; human_until: Date | null; last_in_at: Date | null }[]>`
    SELECT id, wa_id, profile_name, human_until, last_in_at FROM whatsapp_conversations
    WHERE id = ${id} AND store_id = ${storeId}`;
  if (!conversation) return null;
  const rows = await tx<{ id: string; direction: 'recebida' | 'enviada'; body: string; by_ai: boolean; by_staff: boolean; created_at: Date }[]>`
    SELECT id, direction, body, by_ai, by_staff, created_at FROM whatsapp_messages
    WHERE conversation_id = ${id} AND store_id = ${storeId}
    ORDER BY created_at DESC, id DESC LIMIT 51 OFFSET ${(page - 1) * 50}`;
  return { conversation, messages: rows.slice(0, 50).reverse(), hasOlder: rows.length > 50 };
}

/** Pessoas esperando atendente agora (aviso no painel). */
export async function waitingHuman(tx: Tx, storeId: string): Promise<number> {
  const [r] = await tx`SELECT count(*)::int AS n FROM whatsapp_conversations WHERE store_id = ${storeId} AND human_until > now()`;
  return r.n;
}

/** Pausa o robô e descarta respostas automáticas ainda na fila. */
export async function takeConversation(tx: Tx, storeId: string, w: Who, conversationId: string) {
  const [conversation] = await tx`SELECT id FROM whatsapp_conversations
    WHERE id = ${conversationId} AND store_id = ${storeId} FOR UPDATE`;
  if (!conversation) throw new AppError('nao_encontrado', 'Conversa não encontrada.');
  const [sending] = await tx`SELECT id FROM whatsapp_outbox WHERE conversation_id = ${conversationId}
    AND store_id = ${storeId} AND state = 'sending' LIMIT 1`;
  if (sending) throw new AppError('conflito', 'Há uma resposta em envio. Aguarde a confirmação antes de assumir.');
  await tx`UPDATE whatsapp_outbox SET state = 'failed', body = ''
    WHERE conversation_id = ${conversationId} AND store_id = ${storeId} AND state = 'pending' AND order_id IS NULL`;
  await tx`UPDATE whatsapp_conversations SET human_until = now() + make_interval(mins => ${HUMAN_MINUTES}),
    human_requested_at = NULL WHERE id = ${conversationId} AND store_id = ${storeId}`;
  await audit(tx, { tenantId: w.tenantId, actorUserId: w.userId, action: 'whatsapp.assumido_pela_equipe',
    targetType: 'whatsapp_conversation', targetId: conversationId, ip: w.ip });
}

/** A Meta só deixa a loja mandar mensagem livre até 24 horas depois da última mensagem do cliente. */
export const REPLY_WINDOW_HOURS = 24;

/**
 * A equipe responde pelo painel. A mensagem sai pelo número do robô (fila de envio, com novas tentativas),
 * e o robô fica quieto com este cliente enquanto a equipe atende.
 */
export async function staffReply(tx: Tx, storeId: string, w: Who, conversationId: string, text: string) {
  const body = text.trim();
  if (!body) throw new AppError('invalido', 'Escreva a mensagem.');
  if (body.length > 1000) throw new AppError('invalido', 'Mensagem muito longa (até 1000 caracteres).');
  const [c] = await tx<{ id: string; last_in_at: Date | null; tenant_id: string; store_id: string; phone_number_id: string; enabled: boolean }[]>`SELECT c.id, c.last_in_at, a.tenant_id, a.store_id, a.phone_number_id, a.enabled
    FROM whatsapp_conversations c JOIN whatsapp_accounts a ON a.store_id = c.store_id
    WHERE c.id = ${conversationId} AND c.store_id = ${storeId} FOR UPDATE OF c`;
  if (!c) throw new AppError('nao_encontrado', 'Conversa não encontrada.');
  if (!c.last_in_at || c.last_in_at.getTime() < Date.now() - REPLY_WINDOW_HOURS * 3_600_000)
    throw new AppError('conflito', 'Já passaram 24 horas desde a última mensagem do cliente. A Meta só libera responder quando ele mandar mensagem de novo.');
  await tx`UPDATE whatsapp_outbox SET state = 'failed', body = ''
    WHERE conversation_id = ${conversationId} AND store_id = ${storeId} AND state = 'pending' AND NOT by_staff`;
  await tx`UPDATE whatsapp_conversations SET human_until = now() + make_interval(mins => ${HUMAN_MINUTES}),
    human_requested_at = NULL WHERE id = ${conversationId} AND store_id = ${storeId}`;
  const ref = `equipe:${randomUUID()}`;
  await enqueueReplies(tx, c, conversationId, ref, [{ kind: 'text', body }], false, true);
  await audit(tx, { tenantId: w.tenantId, actorUserId: w.userId, action: 'whatsapp.respondido_pela_equipe',
    targetType: 'whatsapp_conversation', targetId: conversationId, ip: w.ip });
  return ref;
}

/** Envia agora o que a equipe escreveu e diz se a Meta confirmou. */
export async function sendStaffReplyNow(tenantId: string, storeId: string, ref: string): Promise<'enviada' | 'na_fila' | 'falhou'> {
  await drainWhatsappStore(tenantId, storeId, 5);
  const [o] = await withTenant(tenantId, tx => tx`SELECT state FROM whatsapp_outbox WHERE store_id = ${storeId} AND incoming_wamid = ${ref}`);
  return o?.state === 'sent' ? 'enviada' : o?.state === 'pending' || o?.state === 'sending' ? 'na_fila' : 'falhou';
}

/** A equipe terminou de atender: o robô volta a responder este cliente. */
export async function releaseConversation(tx: Tx, storeId: string, w: Who, conversationId: string) {
  const r = await tx`UPDATE whatsapp_conversations SET human_until = NULL WHERE id = ${conversationId} AND store_id = ${storeId} RETURNING id`;
  if (!r.length) throw new AppError('nao_encontrado', 'Conversa não encontrada.');
  await audit(tx, { tenantId: w.tenantId, actorUserId: w.userId, action: 'whatsapp.devolvido_ao_robo', targetType: 'whatsapp_conversation', targetId: conversationId, ip: w.ip });
}

// Avisos da Meta (webhook) ---------------------------------------------------------------

const validHook = (id: string) => /^[0-9a-f-]{36}$/i.test(id);
const sameText = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };

/** Confirmação do endereço (GET com hub.challenge) quando a loja salva o webhook na Meta. */
export async function verifyWebhook(hookId: string, mode: string | null, token: string | null, challenge: string | null): Promise<string | null> {
  if (!validHook(hookId) || mode !== 'subscribe' || !token || !challenge || challenge.length > 200) return null;
  const acc = await withPlatform(async tx => (await tx`SELECT id, verify_token_enc FROM whatsapp_accounts WHERE hook_id = ${hookId}`)[0]);
  if (!acc || !sameText(decrypt(acc.verify_token_enc), token)) return null;
  await withPlatform(tx => tx`UPDATE whatsapp_accounts SET webhook_verified_at = now() WHERE id = ${acc.id}`);
  return challenge;
}

interface Incoming { wamid: string; from: string; at: Date; text: string; name: string | null; audioId?: string; voice?: boolean }

/** Extrai as mensagens de texto/botão/áudio do aviso. Outros tipos (foto, vídeo) viram texto vazio (o robô mostra o menu). */
export function parseIncoming(body: unknown, phoneNumberId: string): Incoming[] {
  const out: Incoming[] = [];
  const entries = (body as { object?: string; entry?: unknown[] })?.entry;
  if (!Array.isArray(entries)) return out;
  for (const e of entries) {
    for (const ch of (e as { changes?: unknown[] }).changes ?? []) {
      const v = (ch as { field?: string; value?: Record<string, unknown> }).value;
      if (!v || (v.metadata as { phone_number_id?: string })?.phone_number_id !== phoneNumberId) continue;
      const names = new Map(((v.contacts as { wa_id?: string; profile?: { name?: string } }[]) ?? []).map(c => [String(c.wa_id), c.profile?.name ?? null]));
      for (const m of (v.messages as Record<string, unknown>[]) ?? []) {
        const from = String(m.from ?? ''), wamid = String(m.id ?? '');
        if (!/^[0-9]{8,20}$/.test(from) || !wamid || wamid.length > 200) continue;
        const i = m.interactive as { button_reply?: { id?: string }; list_reply?: { id?: string } } | undefined;
        const text = m.type === 'text' ? String((m.text as { body?: string })?.body ?? '')
          : m.type === 'interactive' ? String(i?.button_reply?.id ?? i?.list_reply?.id ?? '')
          : m.type === 'button' ? String((m.button as { text?: string })?.text ?? '') : '';
        const loc = m.type === 'location' ? m.location as { latitude?: number; longitude?: number } | undefined : undefined;
        const located = loc && Number.isFinite(Number(loc.latitude)) && Number.isFinite(Number(loc.longitude)) && Math.abs(Number(loc.latitude)) <= 90 && Math.abs(Number(loc.longitude)) <= 180
          ? locationBody(Number(loc.latitude), Number(loc.longitude)) : '';
        const audioId = m.type === 'audio' ? String((m.audio as { id?: string })?.id ?? '') : '';
        out.push({ wamid, from, at: new Date(Number(m.timestamp ?? 0) * 1000), text: (located || text).slice(0, 1000), name: names.get(from)?.slice(0, 80) ?? null,
          ...(m.type === 'audio' ? { voice: true, ...(/^[A-Za-z0-9_-]{1,100}$/.test(audioId) ? { audioId } : {}) } : {}) });
      }
    }
  }
  return out;
}

/** Mensagem que a loja mandou pelo app WhatsApp Business do celular (coexistência: campo smb_message_echoes). */
export interface Echo { wamid: string; to: string; at: Date; text: string }

export function parseEchoes(body: unknown, phoneNumberId: string): Echo[] {
  const out: Echo[] = [];
  const entries = (body as { entry?: unknown[] })?.entry;
  if (!Array.isArray(entries)) return out;
  for (const e of entries) {
    for (const ch of (e as { changes?: unknown[] }).changes ?? []) {
      const c = ch as { field?: string; value?: Record<string, unknown> };
      if (c.field !== 'smb_message_echoes' || (c.value?.metadata as { phone_number_id?: string })?.phone_number_id !== phoneNumberId) continue;
      for (const m of (c.value?.message_echoes as Record<string, unknown>[]) ?? []) {
        const to = String(m.to ?? ''), wamid = String(m.id ?? '');
        if (!/^[0-9]{8,20}$/.test(to) || !wamid || wamid.length > 200) continue;
        const text = m.type === 'text' ? String((m.text as { body?: string })?.body ?? '') : `[${String(m.type ?? 'mensagem').slice(0, 20)}]`;
        out.push({ wamid, to, at: new Date(Number(m.timestamp ?? 0) * 1000), text: text.slice(0, 1000) });
      }
    }
  }
  return out;
}

/** O dono respondeu pelo celular: guarda no histórico e o robô fica quieto com esse cliente. */
async function recordEcho(acc: Account, m: Echo) {
  await withTenant(acc.tenant_id, async tx => {
    const [conv] = await tx`INSERT INTO whatsapp_conversations (tenant_id, store_id, wa_id) VALUES (${acc.tenant_id}, ${acc.store_id}, ${m.to})
      ON CONFLICT (store_id, wa_id) DO UPDATE SET wa_id = EXCLUDED.wa_id RETURNING id`;
    const r = await tx`INSERT INTO whatsapp_messages (tenant_id, store_id, conversation_id, direction, wamid, body, by_staff, created_at)
      VALUES (${acc.tenant_id}, ${acc.store_id}, ${conv.id}, 'enviada', ${m.wamid}, ${m.text}, true, ${m.at})
      ON CONFLICT (wamid) DO NOTHING RETURNING id`;
    if (!r.length) return;
    await tx`UPDATE whatsapp_outbox SET state = 'failed', body = ''
      WHERE conversation_id = ${conv.id} AND store_id = ${acc.store_id} AND state = 'pending' AND NOT by_staff`;
    await tx`UPDATE whatsapp_conversations SET human_until = greatest(coalesce(human_until, now()), now() + make_interval(mins => ${HUMAN_MINUTES})),
      human_requested_at = NULL WHERE id = ${conv.id}`;
  });
}

interface Account { id: string; tenant_id: string; store_id: string; phone_number_id: string; access_token_enc: string; app_secret_enc: string; enabled: boolean; greeting: string; ai_enabled: boolean; ai_persona: string; ai_tone: string; ai_orders: boolean }

/**
 * Aviso de mensagem nova. Confere a assinatura (X-Hub-Signature-256 com a chave secreta do app
 * da loja), ignora repetidos (wamid) e responde pelo número da loja.
 */
export async function handleWebhook(
  hookId: string, signature: string | null, raw: string, now = new Date(),
  deferDelivery?: (deliver: () => Promise<void>) => void,
): Promise<{ status: number; result: string }> {
  if (!validHook(hookId)) return { status: 404, result: 'desconhecido' };
  const acc = await withPlatform(async tx => (await tx<Account[]>`
    SELECT id, tenant_id, store_id, phone_number_id, access_token_enc, app_secret_enc, enabled, greeting, ai_enabled, ai_persona, ai_tone, ai_orders FROM whatsapp_accounts WHERE hook_id = ${hookId}`)[0]);
  if (!acc) return { status: 404, result: 'desconhecido' };
  const expected = 'sha256=' + createHmac('sha256', decrypt(acc.app_secret_enc)).update(raw).digest('hex');
  if (!signature || !sameText(expected, signature)) return { status: 401, result: 'assinatura_invalida' };
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return { status: 400, result: 'invalido' }; }

  await withPlatform(tx => tx`UPDATE whatsapp_accounts SET webhook_verified_at = coalesce(webhook_verified_at, now()) WHERE id = ${acc.id}`);
  // Coexistência: o que o dono mandou pelo app do celular entra no histórico antes das mensagens novas.
  const echoes = parseEchoes(body, acc.phone_number_id);
  for (const e of echoes) await recordEcho(acc, e);
  await applyReceipts(acc, parseReceipts(body, acc.phone_number_id));
  const msgs = parseIncoming(body, acc.phone_number_id);
  let answered = 0;
  const touched = new Map<string, string>();
  for (const [i, m] of msgs.entries()) {
    if (now.getTime() - m.at.getTime() > MAX_AGE_MS) continue;
    touched.set(m.from, m.voice ? '🎤 Áudio' : m.text);
    // Robô desligado: não responde, mas a mensagem entra em Atendimento para a equipe responder.
    if (!acc.enabled) { await recordIncoming(acc, m, now); continue; }
    // Mais mensagens do mesmo cliente neste aviso: a IA responde só a última, lendo todas.
    const moreFromSameClient = msgs.slice(i + 1).some(x => x.from === m.from);
    const aiOn = acc.ai_enabled && aiConfigured();
    if (aiOn && (m.voice || m.text.trim())) await markReadTyping(acc.phone_number_id, decrypt(acc.access_token_enc), m.wamid);
    const ready = m.voice ? await listen(acc, m, now, aiOn) : m;
    if (await answer(acc, ready, now, moreFromSameClient)) answered++;
  }
  // Aviso no celular da equipe: cliente pediu atendente ou escreveu com o robô pausado ou desligado.
  if (touched.size) {
    const alert = () => alertStaff(acc, touched);
    if (deferDelivery) deferDelivery(alert);
    else await alert();
  }
  if (answered) {
    const deliver = () => drainWhatsappStore(acc.tenant_id, acc.store_id);
    if (deferDelivery) deferDelivery(deliver);
    else await deliver();
  }
  if (Math.random() < 0.02) await purgeOld().catch(() => {});
  // Aproveita o aviso para retomar clientes que pararam no meio (a tarefa agendada também faz isso).
  const chase = () => chaseCustomers(now).catch(err => recordError(err, { source: 'tarefa', route: '/whatsapp/retomada' }).then(() => 0));
  if (deferDelivery) deferDelivery(async () => { await chase(); });
  else await chase();
  return { status: 200, result: msgs.length ? `respondidas:${answered}` : echoes.length ? `ecos:${echoes.length}` : 'sem_mensagem' };
}

/**
 * Áudio do cliente: com a IA ligada e a transcrição configurada, vira texto e segue como mensagem escrita.
 * Repetidos, loja no limite do dia ou falha: segue sem texto e o robô pede para escrever.
 */
async function listen(acc: Account, m: Incoming, now: Date, aiOn: boolean): Promise<Incoming> {
  if (!aiOn || !m.audioId || !transcriptionConfigured()) return m;
  const allowed = await withTenant(acc.tenant_id, async tx => {
    const [seen] = await tx`SELECT 1 FROM whatsapp_messages WHERE wamid = ${m.wamid}`;
    if (seen) return false;
    const [{ n }] = await tx`SELECT count(*)::int AS n FROM whatsapp_messages WHERE store_id = ${acc.store_id} AND by_ai AND created_at >= ${startOfDay(now)}`;
    return n < await aiPlanDailyLimit(tx, acc.tenant_id, aiEnvCap(), now);
  });
  if (!allowed) return m;
  try {
    const file = await downloadMedia(m.audioId, decrypt(acc.access_token_enc), AUDIO_MAX_BYTES);
    let seconds = 0;
    const text = file ? await transcribe(file.data, process.env, s => { seconds = s; }) : null;
    if (seconds) await recordAiUsage(acc, 'audio', seconds, audioCostMicroUsd(seconds)).catch(() => {});
    return text ? { ...m, text } : m;
  } catch (err) {
    await recordError(err, { source: 'tarefa', route: '/whatsapp/audio' });
    return m;
  }
}

function aiGroupWait(env: Record<string, string | undefined> = process.env): number {
  const n = Number(env.WHATSAPP_AI_GROUP_MS);
  return Number.isInteger(n) && n >= 0 && n <= 10_000 ? n : AI_GROUP_WAIT_MS;
}

/** Chegou outra mensagem do cliente depois desta? Então quem responde é a mais nova (com a conversa toda). */
async function newerFromClient(tenantId: string, conversationId: string, messageId: string) {
  return withTenant(tenantId, async tx => (await tx`
    SELECT 1 FROM whatsapp_messages n, whatsapp_messages m
    WHERE m.id = ${messageId} AND n.conversation_id = ${conversationId} AND n.direction = 'recebida' AND n.id <> m.id AND n.created_at >= m.created_at
    LIMIT 1`).length > 0);
}

/** Um aviso por conversa a cada 90 segundos, só quando a equipe precisa responder. */
async function alertStaff(acc: Account, touched: Map<string, string>) {
  for (const [waId, text] of touched) {
    const [c] = await withTenant(acc.tenant_id, tx => tx`
      UPDATE whatsapp_conversations SET last_push_at = now()
      WHERE store_id = ${acc.store_id} AND wa_id = ${waId}
        AND (${!acc.enabled} OR human_until > now())
        AND (last_push_at IS NULL OR last_push_at < now() - interval '90 seconds')
      RETURNING id, profile_name, human_requested_at > now() - interval '2 minutes' AS asked`);
    if (!c) continue;
    const who = (c.profile_name as string | null)?.trim() || phoneLabelOf(waId);
    await notifyTenant(acc.tenant_id, {
      title: c.asked ? `${who} pediu atendente` : `${who} mandou mensagem`,
      body: text.trim().slice(0, 140) || 'Abra a conversa para ver.',
      url: `/dashboard/atendimento?conversa=${c.id}`,
      tag: `conversa-${c.id}`,
    });
  }
}
const phoneLabelOf = (waId: string) => waId.startsWith('55') && waId.length >= 12 ? `(${waId.slice(2, 4)}) ${waId.slice(4, -4)}-${waId.slice(-4)}` : `+${waId}`;

/** Guarda a mensagem do cliente sem responder (robô desligado). Abre a janela de 24 horas para a equipe. */
async function recordIncoming(acc: Account, m: Incoming, now: Date) {
  await withTenant(acc.tenant_id, async tx => {
    const [conv] = await tx`
      INSERT INTO whatsapp_conversations (tenant_id, store_id, wa_id, profile_name, last_in_at)
      VALUES (${acc.tenant_id}, ${acc.store_id}, ${m.from}, ${m.name}, ${now})
      ON CONFLICT (store_id, wa_id) DO UPDATE SET last_in_at = EXCLUDED.last_in_at, profile_name = coalesce(EXCLUDED.profile_name, whatsapp_conversations.profile_name)
      RETURNING id`;
    const saved = await tx`
      INSERT INTO whatsapp_messages (tenant_id, store_id, conversation_id, direction, wamid, body)
      VALUES (${acc.tenant_id}, ${acc.store_id}, ${conv.id}, 'recebida', ${m.wamid}, ${m.voice ? `${VOICE_MARK} ${m.text.trim() || '(áudio)'}` : m.text}) ON CONFLICT (wamid) DO NOTHING RETURNING id`;
    const stop = /^PARAR AVISOS(?: #([0-9]{1,10}))?$/i.exec(m.text.trim());
    if (saved.length && stop && !m.voice) await stopAlerts(tx, acc.store_id, conv.id, stop[1]);
  });
}

async function answer(acc: Account, m: Incoming, now: Date, moreComing = false): Promise<boolean> {
  const plan = await withTenant(acc.tenant_id, async tx => {
    const [conv] = await tx`
      INSERT INTO whatsapp_conversations (tenant_id, store_id, wa_id, profile_name, last_in_at)
      VALUES (${acc.tenant_id}, ${acc.store_id}, ${m.from}, ${m.name}, ${now})
      ON CONFLICT (store_id, wa_id) DO UPDATE SET last_in_at = EXCLUDED.last_in_at, profile_name = coalesce(EXCLUDED.profile_name, whatsapp_conversations.profile_name)
      RETURNING id, human_until, last_menu_at`;
    const ins = await tx`
      INSERT INTO whatsapp_messages (tenant_id, store_id, conversation_id, direction, wamid, body)
      VALUES (${acc.tenant_id}, ${acc.store_id}, ${conv.id}, 'recebida', ${m.wamid}, ${m.voice ? `${VOICE_MARK} ${m.text.trim() || '(áudio)'}` : m.text}) ON CONFLICT (wamid) DO NOTHING RETURNING id`;
    if (!ins.length) return null; // aviso repetido
    const [{ n }] = await tx`SELECT count(*)::int AS n FROM whatsapp_messages WHERE conversation_id = ${conv.id} AND direction = 'enviada' AND created_at > ${new Date(now.getTime() - 60_000)}`;
    const alertReply = !m.voice && (n < MAX_REPLIES_PER_MINUTE || /^PARAR AVISOS/i.test(m.text.trim()))
      ? await processAlertCommand(tx, acc.store_id, acc.phone_number_id, conv.id, m.from, m.text) : null;
    if (n >= MAX_REPLIES_PER_MINUTE) return null;
    if (alertReply) {
      await enqueueReplies(tx, acc, conv.id, m.wamid, [{ kind: 'text', body: alertReply }]);
      return { convId: conv.id as string, fallback: { intent: 'menu', replies: [], showedMenu: false } as ReturnType<typeof decide>, ai: null };
    }

    const [s] = await tx`SELECT slug FROM stores WHERE id = ${acc.store_id}`;
    const store = await withPlatform(p => loadStorefront(p, s.slug, null, now));
    if (!store || store.demo) return null; // loja não publicada: o robô fica quieto
    const origin = (process.env.APP_URL ?? process.env.RENDER_EXTERNAL_URL ?? 'http://localhost:3000').replace(/\/$/, '');
    const status = store.status ? { kind: store.status.state, ...stateLabel(store.status, now, store.timezone) } : null;
    const phones = phonesFromWaId(m.from);
    if (m.voice && !m.text.trim()) {
      // Áudio que não deu para ouvir: pede para escrever, com os botões. Com atendente, a equipe vê no histórico.
      if (conv.human_until && conv.human_until > now) return null;
      const fallback: ReturnType<typeof decide> = { intent: 'menu', replies: [{ kind: 'buttons', body: audioFallbackText(acc.ai_enabled && aiConfigured() && transcriptionConfigured()) }], showedMenu: true };
      await applyDecision(tx, conv.id, fallback, now);
      await enqueueReplies(tx, acc, conv.id, m.wamid, fallback.replies);
      return { convId: conv.id as string, fallback, ai: null };
    }
    const command = m.text.trim().toLocaleUpperCase('pt-BR');
    if (command === 'ACEITO OFERTAS' || command === 'PARAR OFERTAS') {
      const accept = command === 'ACEITO OFERTAS';
      const affected = await confirmMarketingChoice(tx, acc.store_id, phones, accept);
      const reply: Reply = { kind: 'text', body: accept
        ? (affected ? 'Sua autorização para receber ofertas desta loja foi confirmada.' : 'Faça uma nova solicitação de ofertas na finalização do pedido.')
        : 'Você pediu para deixar de receber ofertas desta loja.' };
      const inHuman = !!conv.human_until && conv.human_until > now;
      if (inHuman) return null;
      const fallback: ReturnType<typeof decide> = { intent: 'menu', replies: [reply], showedMenu: false };
      await enqueueReplies(tx, acc, conv.id, m.wamid, fallback.replies);
      return { convId: conv.id as string, fallback, ai: null };
    }
    // Resumo esperando o SIM: só um SIM claro (ou o botão) cria o pedido. "Mudar pedido" volta para a conversa.
    const inHumanNow = !!conv.human_until && conv.human_until > now;
    if (!inHumanNow && acc.ai_orders && (isYes(m.text) || m.text.trim() === 'pedido_mudar')) {
      const [draft] = await tx`SELECT payload, total_cents, idempotency_key FROM whatsapp_order_drafts WHERE conversation_id = ${conv.id} AND expires_at > ${now}`;
      if (draft && m.text.trim() === 'pedido_mudar') {
        await enqueueReplies(tx, acc, conv.id, m.wamid, [{ kind: 'text', body: 'Claro! Me diga o que você quer mudar no pedido 🙂' }]);
        return { convId: conv.id as string, fallback: { intent: 'menu', replies: [], showedMenu: false } as ReturnType<typeof decide>, ai: null };
      }
      if (draft) return { convId: conv.id as string, fallback: { intent: 'menu', replies: [], showedMenu: false } as ReturnType<typeof decide>, ai: null,
        confirm: { slug: store.slug, draft: draft.payload as DraftPayload, totalCents: draft.total_cents as number, key: draft.idempotency_key as string, phone: phones[0] ?? m.from.slice(-13), origin } };
      if (m.text.trim() === 'pedido_sim') {
        await enqueueReplies(tx, acc, conv.id, m.wamid, [{ kind: 'text', body: 'Esse resumo já expirou ⏳. Me diga de novo o que você quer pedir que eu monto outro resumo.' }]);
        return { convId: conv.id as string, fallback: { intent: 'menu', replies: [], showedMenu: false } as ReturnType<typeof decide>, ai: null };
      }
    }
    const [o] = phones.length ? await tx`
      SELECT id, number, status FROM orders WHERE store_id = ${acc.store_id} AND customer_phone = ANY(${phones}::text[])
        AND NOT is_test AND NOT tab_open ORDER BY created_at DESC LIMIT 1` : [];
    const lastOrder: BotOrder | null = o ? { number: o.number, statusLabel: ORDER_STATUS[o.status as OrderStatus] ?? o.status, trackUrl: `${origin}/pedido/${trackingToken(o.id)}`, final: isFinal(o.status as OrderStatus) } : null;

    const d = decide(m.text, { humanUntil: conv.human_until, lastMenuAt: conv.last_menu_at },
      { name: store.name, greeting: acc.greeting, menuUrl: `${origin}/loja/${store.slug}`, status, weekly: store.weekly, address: store.address }, lastOrder, now);
    const menuUrl = `${origin}/loja/${store.slug}`;
    const inHuman = !!conv.human_until && conv.human_until > now;
    const typed = !(BUTTONS as readonly { id: string }[]).some(b => b.id === m.text.trim());
    // A IA responde o que o cliente digitou. Botões, "menu" e pedido de atendente seguem as regras fixas.
    if (acc.ai_enabled && aiConfigured() && typed && !inHuman && d.intent !== 'voltar' && d.intent !== 'atendente') {
      const since = startOfDay(now);
      const [{ store_n, conv_n }] = await tx`
        SELECT count(*)::int AS store_n, count(*) FILTER (WHERE conversation_id = ${conv.id})::int AS conv_n
        FROM whatsapp_messages WHERE store_id = ${acc.store_id} AND by_ai AND created_at >= ${since}`;
      if (store_n < await aiPlanDailyLimit(tx, acc.tenant_id, aiEnvCap(), now) && conv_n < AI_PER_CONVERSATION_DAILY) {
        const rows = (await tx<{ direction: 'recebida' | 'enviada'; body: string }[]>`
          SELECT direction, body FROM whatsapp_messages WHERE conversation_id = ${conv.id} ORDER BY created_at DESC, id DESC LIMIT ${AI_HISTORY}`).reverse();
        const aiStore: AiStore = {
          name: store.name, greeting: acc.greeting, menuUrl, status, weekly: store.weekly, address: store.address,
          description: store.description, delivery: store.delivery, pickup: store.pickup, pickupEta: store.pickupEta, payments: store.payments,
          deliveryMode: store.deliveryMode, areas: store.areas,
          categories: store.categories.map(c => ({ name: c.name, products: c.products })),
          persona: { name: acc.ai_persona, tone: isAiTone(acc.ai_tone) ? acc.ai_tone : 'equilibrado' },
        };
        const canOrder = acc.ai_orders && (!store.status || store.status.state === 'aberta') && (store.delivery || store.pickup);
        const order = canOrder ? { ...orderCatalog(store), store, profileName: (await tx`SELECT profile_name FROM whatsapp_conversations WHERE id = ${conv.id}`)[0]?.profile_name as string | null } : null;
        return { convId: conv.id as string, messageId: ins[0].id as string, fallback: d, ai: { brief: storeBrief(aiStore), customer: customerBrief(lastOrder), turns: toTurns(rows), menuUrl, trackUrl: lastOrder?.trackUrl ?? null, order } };
      }
    }
    await applyDecision(tx, conv.id, d, now);
    await enqueueReplies(tx, acc, conv.id, m.wamid, d.replies);
    return d.replies.length ? { convId: conv.id as string, fallback: d, ai: null } : null;
  });
  if (!plan) return false;
  if ('confirm' in plan && plan.confirm) return confirmDraft(acc, plan.convId, m.wamid, plan.confirm, now);
  if (plan.ai && 'messageId' in plan) {
    // Junta mensagens seguidas: espera um pouco e, se o cliente mandou outra, a resposta sai na mais nova.
    if (moreComing) return false;
    const wait = aiGroupWait();
    if (wait) await new Promise(r => setTimeout(r, wait));
    if (await newerFromClient(acc.tenant_id, plan.convId, plan.messageId)) return false;
  }
  if (plan.ai) {
    let spend: AiSpend | null = null;
    const got = await askAi(plan.ai.brief, plan.ai.customer, plan.ai.turns, s => { spend = s; }, plan.ai.order?.text ?? null).catch(async err => { await recordError(err, { source: 'tarefa', route: '/whatsapp/ia' }); return null; });
    const spent = spend as AiSpend | null;
    if (spent) await recordAiUsage(acc, 'resposta', spent.tokens, spent.costMicroUsd).catch(() => {});
    if (got && got.acao === 'pedido' && got.pedido && plan.ai.order) {
      const order = plan.ai.order;
      const replies = await draftReplies(acc, plan.convId, got.pedido, order.codes, order.store, order.profileName, now);
      return withTenant(acc.tenant_id, async tx => {
        if (!(await canFinishAi(tx, plan.convId))) return false;
        if (replies.draft) {
          await tx`INSERT INTO whatsapp_order_drafts (conversation_id, tenant_id, store_id, payload, total_cents, expires_at)
            VALUES (${plan.convId}, ${acc.tenant_id}, ${acc.store_id}, ${tx.json(replies.draft as never)}, ${replies.totalCents ?? 0}, ${new Date(now.getTime() + DRAFT_MINUTES * 60_000)})
            ON CONFLICT (conversation_id) DO UPDATE SET payload = EXCLUDED.payload, total_cents = EXCLUDED.total_cents,
              expires_at = EXCLUDED.expires_at, idempotency_key = gen_random_uuid(), created_at = now()`;
        }
        await tx`UPDATE whatsapp_conversations SET last_menu_at = ${now} WHERE id = ${plan.convId}`;
        await enqueueReplies(tx, acc, plan.convId, m.wamid, replies.replies, true);
        return true;
      });
    }
    if (got) {
      const body = finalText(got, plan.ai.menuUrl, plan.ai.trackUrl);
      const human = got.acao === 'atendente';
      const reply: Reply = !human && body.length <= 1024 ? { kind: 'buttons', body } : { kind: 'text', body };
      return withTenant(acc.tenant_id, async tx => {
        if (!(await canFinishAi(tx, plan.convId))) return false;
        if (human) {
          await tx`UPDATE whatsapp_conversations SET human_until = ${new Date(now.getTime() + HUMAN_MINUTES * 60_000)}, human_requested_at = ${now} WHERE id = ${plan.convId}`;
        } else if (got.acao === 'cardapio') {
          await tx`UPDATE whatsapp_conversations SET last_menu_at = ${now}, last_link_at = ${now} WHERE id = ${plan.convId}`;
        } else {
          await tx`UPDATE whatsapp_conversations SET last_menu_at = ${now} WHERE id = ${plan.convId}`;
        }
        await enqueueReplies(tx, acc, plan.convId, m.wamid, [reply], true);
        return true;
      });
    }
    return withTenant(acc.tenant_id, async tx => {
      if (!(await canFinishAi(tx, plan.convId))) return false;
      await applyDecision(tx, plan.convId, plan.fallback, now);
      await enqueueReplies(tx, acc, plan.convId, m.wamid, plan.fallback.replies);
      return plan.fallback.replies.length > 0;
    });
  }
  return true;
}

// Recibos da Meta (enviado, entregue, lido, falhou) -----------------------------------------

type Receipt = { wamid: string; status: 'sent' | 'delivered' | 'read' | 'failed'; at: Date };
const RECEIPT_RANK: Record<Receipt['status'], number> = { sent: 1, delivered: 2, read: 3, failed: 0 };

/** Lê os avisos de situação das mensagens que a loja enviou (só do número desta conta). */
export function parseReceipts(body: unknown, phoneNumberId: string): Receipt[] {
  const out: Receipt[] = [];
  const entries = (body as { entry?: unknown[] })?.entry;
  if (!Array.isArray(entries)) return out;
  for (const e of entries) for (const c of ((e as { changes?: unknown[] })?.changes ?? [])) {
    const v = (c as { value?: { metadata?: { phone_number_id?: string }; statuses?: unknown[] } })?.value;
    if (!v || v.metadata?.phone_number_id !== phoneNumberId || !Array.isArray(v.statuses)) continue;
    for (const s of v.statuses.slice(0, 100)) {
      const r = s as { id?: unknown; status?: unknown; timestamp?: unknown };
      if (typeof r.id !== 'string' || r.id.length > 200 || !['sent', 'delivered', 'read', 'failed'].includes(String(r.status))) continue;
      const t = Number(r.timestamp);
      out.push({ wamid: r.id, status: r.status as Receipt['status'], at: Number.isFinite(t) && t > 0 ? new Date(t * 1000) : new Date() });
    }
  }
  return out;
}

/**
 * Atualiza o recibo do aviso. Nunca volta atrás: "lido" não vira "entregue" por um aviso atrasado,
 * e "falhou" não apaga uma entrega já confirmada. Repetido não muda nada.
 */
async function applyReceipts(acc: Account, receipts: Receipt[]) {
  if (!receipts.length) return;
  await withTenant(acc.tenant_id, async tx => {
    for (const r of receipts) {
      const allowed = Object.entries(RECEIPT_RANK).filter(([, rank]) => r.status === 'failed' ? rank <= 1 : rank < RECEIPT_RANK[r.status]).map(([k]) => k);
      await tx`UPDATE whatsapp_outbox SET receipt = ${r.status}, receipt_at = ${r.at}
        WHERE store_id = ${acc.store_id} AND sent_wamid = ${r.wamid} AND (receipt IS NULL OR receipt = ANY(${allowed}::text[]))`;
    }
  });
}

// Retomada: não deixar o cliente ir embora -------------------------------------------------

/** Resumo sem SIM há 10 minutos: lembra uma vez. */
export const FOLLOW_UP_DRAFT_MIN = 10;
/** Recebeu o link e sumiu por 15 minutos sem pedir: oferece anotar pela conversa, uma vez. */
export const FOLLOW_UP_LINK_MIN = 15;

/**
 * Corre atrás do cliente que parou no meio, sem encher: no máximo uma mensagem por resumo e uma por link
 * (e uma por conversa a cada 20 horas), só dentro da janela de 24 horas da Meta, com o robô e a IA ligados,
 * a loja aberta e sem atendente na conversa. Devolve quantas mensagens entraram na fila.
 */
export async function chaseCustomers(now = new Date()): Promise<number> {
  const drafts = await withPlatform(tx => tx<{ conversation_id: string; tenant_id: string; store_id: string; profile_name: string | null; payload: { name?: string } }[]>`
    SELECT d.conversation_id, d.tenant_id, d.store_id, c.profile_name, d.payload FROM whatsapp_order_drafts d
    JOIN whatsapp_conversations c ON c.id = d.conversation_id
    JOIN whatsapp_accounts a ON a.store_id = d.store_id AND a.enabled AND a.ai_enabled AND a.ai_orders
    WHERE d.followed_up_at IS NULL AND d.expires_at > ${now} AND d.created_at < ${new Date(now.getTime() - FOLLOW_UP_DRAFT_MIN * 60_000)}
      AND (c.human_until IS NULL OR c.human_until <= ${now}) AND c.last_in_at > ${new Date(now.getTime() - 23 * 3_600_000)}
      AND c.last_in_at <= d.created_at
    LIMIT 50`);
  const links = await withPlatform(tx => tx<{ id: string; tenant_id: string; store_id: string; wa_id: string; profile_name: string | null; slug: string }[]>`
    SELECT c.id, c.tenant_id, c.store_id, c.wa_id, c.profile_name, s.slug FROM whatsapp_conversations c
    JOIN whatsapp_accounts a ON a.store_id = c.store_id AND a.enabled AND a.ai_enabled AND a.ai_orders
    JOIN stores s ON s.id = c.store_id
    WHERE c.last_link_at < ${new Date(now.getTime() - FOLLOW_UP_LINK_MIN * 60_000)} AND c.last_link_at > ${new Date(now.getTime() - 3 * 3_600_000)}
      AND c.last_in_at <= c.last_link_at
      AND (c.nudged_at IS NULL OR (c.nudged_at < c.last_link_at AND c.nudged_at < ${new Date(now.getTime() - 20 * 3_600_000)}))
      AND (c.human_until IS NULL OR c.human_until <= ${now})
      AND NOT EXISTS (SELECT 1 FROM whatsapp_order_drafts d WHERE d.conversation_id = c.id)
    LIMIT 50`);
  if (!drafts.length && !links.length) return 0;
  let queued = 0;
  const touched = new Set<string>();
  const first = (n: string | null | undefined) => (n ?? '').trim().split(/\s+/)[0]?.slice(0, 30) ?? '';
  for (const d of drafts) {
    const name = first(d.payload?.name || d.profile_name);
    const ok = await withTenant(d.tenant_id, async tx => {
      const acc = (await tx`SELECT tenant_id, store_id, phone_number_id FROM whatsapp_accounts WHERE store_id = ${d.store_id}`)[0] as { tenant_id: string; store_id: string; phone_number_id: string } | undefined;
      const r = await tx`UPDATE whatsapp_order_drafts SET followed_up_at = ${now}, expires_at = greatest(expires_at, ${new Date(now.getTime() + 20 * 60_000)})
        WHERE conversation_id = ${d.conversation_id} AND followed_up_at IS NULL RETURNING conversation_id`;
      if (!acc || !r.length) return false;
      await enqueueReplies(tx, acc, d.conversation_id, `retomada:resumo:${d.conversation_id}:${now.getTime()}`, [{ kind: 'confirm',
        body: `Oi${name ? `, ${name}` : ''}! 😊 Seu pedido ainda está aqui, esperando só a sua confirmação.\nResponda *SIM* para enviar para a loja, ou me diga se quer mudar alguma coisa.` }]);
      return true;
    });
    if (ok) { queued++; touched.add(`${d.tenant_id}:${d.store_id}`); }
  }
  for (const c of links) {
    const store = await withPlatform(p => loadStorefront(p, c.slug, null, now));
    if (!store || store.demo || (store.status && store.status.state !== 'aberta')) continue;
    const phones = phonesFromWaId(c.wa_id);
    const name = first(c.profile_name);
    const ok = await withTenant(c.tenant_id, async tx => {
      if (phones.length && (await tx`SELECT 1 FROM orders o JOIN whatsapp_conversations w ON w.id = ${c.id}
        WHERE o.store_id = ${c.store_id} AND o.customer_phone = ANY(${phones}::text[]) AND o.created_at >= w.last_link_at LIMIT 1`).length) {
        await tx`UPDATE whatsapp_conversations SET nudged_at = ${now} WHERE id = ${c.id}`; // já pediu pelo link: nada a fazer
        return false;
      }
      const acc = (await tx`SELECT tenant_id, store_id, phone_number_id FROM whatsapp_accounts WHERE store_id = ${c.store_id}`)[0] as { tenant_id: string; store_id: string; phone_number_id: string } | undefined;
      const r = await tx`UPDATE whatsapp_conversations SET nudged_at = ${now} WHERE id = ${c.id} AND (nudged_at IS NULL OR nudged_at < last_link_at) RETURNING id`;
      if (!acc || !r.length) return false;
      await enqueueReplies(tx, acc, c.id, `retomada:link:${c.id}:${now.getTime()}`, [{ kind: 'text',
        body: `Oi${name ? `, ${name}` : ''}! Conseguiu ver o cardápio? 😊\nSe tiver qualquer dificuldade com o link ou para criar a conta, é só me dizer o que você quer que eu anoto o seu pedido aqui mesmo pela conversa.` }]);
      return true;
    });
    if (ok) { queued++; touched.add(`${c.tenant_id}:${c.store_id}`); }
  }
  for (const k of touched) { const [t, s] = k.split(':'); await drainWhatsappStore(t, s); }
  return queued;
}

// Pedido anotado pela IA ------------------------------------------------------------------

/** O que fica guardado esperando o SIM (sem ids do navegador: tudo saiu do cardápio do banco). */
type DraftPayload = ResolvedDraft & { location: { lat: number; lng: number } | null };

/** Localização que o cliente mandou pelo WhatsApp nas últimas 3 horas. */
async function lastLocation(tenantId: string, convId: string, now: Date) {
  const rows = await withTenant(tenantId, tx => tx<{ body: string }[]>`
    SELECT body FROM whatsapp_messages WHERE conversation_id = ${convId} AND direction = 'recebida' AND body LIKE '📍 %'
      AND created_at > ${new Date(now.getTime() - 3 * 3_600_000)} ORDER BY created_at DESC LIMIT 1`);
  return rows[0] ? parseLocationBody(rows[0].body) : null;
}

/**
 * Confere o pedido que a IA entendeu com o cardápio do banco e monta o resumo (valores do servidor).
 * Faltou algo ou não bate com o cardápio: pergunta ao cliente, sem resumo.
 */
async function draftReplies(acc: Account, convId: string, d: AiOrderDraft, codes: CatalogCodes,
  store: OrderStore & Awaited<ReturnType<typeof loadStorefront>> & object, profileName: string | null, now: Date,
): Promise<{ replies: Reply[]; draft?: DraftPayload; totalCents?: number }> {
  const ask = (body: string) => ({ replies: [{ kind: 'text', body } as Reply] });
  const r = resolveDraft(d, codes, store, profileName);
  if (!r.ok) return ask(r.error);
  const v = r.value;
  let location: { lat: number; lng: number } | null = null;
  let areaId = v.areaId;
  if (v.fulfillment === 'entrega' && (store.requireLocation || store.deliveryMode === 'mapa')) {
    location = await lastLocation(acc.tenant_id, convId, now);
    if (!location) return ask('Para a entrega, mande a sua *localização* aqui pelo WhatsApp: toque no clipe 📎 (ou no +), depois em *Localização* e em *Enviar localização atual*. 📍');
    if (store.deliveryMode === 'mapa') {
      const zone = findZone(store.areas, location, store.location);
      if (!zone) return ask('Essa localização fica fora da área de entrega da loja 😕. Pode ser retirada no local?');
      areaId = zone.id;
    }
  }
  const priced = priceCart(store, v.items, v.fulfillment, areaId);
  if (!priced.ok) return ask(priced.error);
  if (v.payment === 'dinheiro' && v.changeFor !== null && v.changeFor < priced.value.totalCents) return ask('O troco precisa ser para um valor maior que o total. Troco para quanto?');
  const resolved = { ...v, areaId };
  const eta = v.fulfillment === 'entrega' ? priced.value.area?.etaMinutes ?? null : store.pickupEta;
  const text = summaryText(priced.value, resolved, eta);
  // Botões do WhatsApp aceitam até 1024 letras: resumo grande vai em texto e a pergunta com os botões logo depois.
  const replies: Reply[] = text.length <= 1024 ? [{ kind: 'confirm', body: text }]
    : [{ kind: 'text', body: text }, { kind: 'confirm', body: 'Este é o pedido que você deseja fazer? Responda *SIM* para confirmar.' }];
  return { replies, draft: { ...resolved, location }, totalCents: priced.value.totalCents };
}

/** Cliente respondeu SIM: grava o pedido como um pedido online normal (a loja aceita no painel, com o aviso de som). */
async function confirmDraft(acc: Account, convId: string, wamid: string,
  c: { slug: string; draft: DraftPayload; totalCents: number; key: string; phone: string; origin: string }, now: Date): Promise<boolean> {
  const d = c.draft;
  let reply: Reply;
  let drop = true;
  try {
    const res = await withPlatform(async tx => {
      const r = await placeOrder(tx, c.slug, {
        idempotencyKey: c.key, expectedTotalCents: c.totalCents, items: d.items.map(i => ({ ...i, notes: i.notes ?? '' })), name: d.name, phone: c.phone,
        fulfillment: d.fulfillment, areaId: d.areaId, street: d.street, streetNumber: d.streetNumber, complement: d.complement, reference: d.reference,
        location: d.location, payment: d.payment, changeFor: d.changeFor, notes: '', pixOnline: false, cpf: '',
      }, { ip: null, now });
      await tx`UPDATE orders SET via_whatsapp = true WHERE id = ${r.orderId}`;
      // Pedido feito nesta conversa (número já confirmado pelo próprio WhatsApp): avisos do pedido aqui mesmo,
      // se a loja usa avisos. O cliente para quando quiser com PARAR AVISOS.
      const alerts = await tx`INSERT INTO whatsapp_order_alerts (tenant_id, store_id, order_id, account_id, phone_number_id, conversation_id)
        SELECT ${acc.tenant_id}, ${acc.store_id}, ${r.orderId}, a.id, a.phone_number_id, ${convId}
        FROM whatsapp_accounts a WHERE a.id = ${acc.id} AND a.order_alerts AND a.enabled AND a.webhook_verified_at IS NOT NULL
        ON CONFLICT (order_id) DO NOTHING RETURNING order_id`;
      return { ...r, alerts: alerts.length > 0 };
    });
    if (res.created) await alertNewOrder(acc.tenant_id, { number: res.number, totalCents: res.totalCents, viaWhatsapp: true });
    reply = { kind: 'text', body: [
      `✅ *Pedido nº ${res.number} enviado para a loja!*`,
      'Agora é só aguardar a loja confirmar. 😊',
      `Acompanhe aqui: ${c.origin}/pedido/${res.token}`,
      ...(res.alerts ? ['', `Vou te avisar aqui a cada etapa. Para parar, envie PARAR AVISOS #${res.number}.`] : []),
    ].join('\n') };
  } catch (err) {
    if (!(err instanceof AppError)) { await recordError(err, { source: 'tarefa', route: '/whatsapp/pedido' }); drop = false; }
    const changed = err instanceof AppError && err.code === 'conflito';
    reply = { kind: 'text', body: err instanceof AppError
      ? (changed ? `Não consegui fechar o pedido: ${err.message.replace('Confira o carrinho antes de enviar.', '')} Me diga de novo o que você quer que eu monto um resumo atualizado.`.replace(/\s+/g, ' ') : `Não consegui fechar o pedido: ${err.message}`)
      : 'Tive um problema para enviar o pedido agora 😕. Responda *SIM* de novo em instantes ou peça para falar com um atendente.' };
  }
  return withTenant(acc.tenant_id, async tx => {
    if (drop) await tx`DELETE FROM whatsapp_order_drafts WHERE conversation_id = ${convId}`;
    await enqueueReplies(tx, acc, convId, wamid, [reply]);
    return true;
  });
}

async function applyDecision(tx: Tx, convId: string, d: ReturnType<typeof decide>, now: Date) {
  if (d.humanUntil !== undefined) {
    await tx`UPDATE whatsapp_conversations SET human_until = ${d.humanUntil}, human_requested_at = ${d.humanUntil ? now : null} WHERE id = ${convId}`;
  }
  if (d.showedMenu) await tx`UPDATE whatsapp_conversations SET last_menu_at = ${now} WHERE id = ${convId}`;
}

/** Custo real de cada resposta da IA e de cada áudio (só números), para o painel do administrador. */
async function recordAiUsage(acc: Account, kind: 'resposta' | 'audio', units: number, costMicroUsd: number) {
  await withTenant(acc.tenant_id, tx => tx`
    INSERT INTO ai_usage (tenant_id, store_id, kind, units, cost_micro_usd)
    VALUES (${acc.tenant_id}, ${acc.store_id}, ${kind}, ${units}, ${costMicroUsd})`);
}

async function canFinishAi(tx: Tx, conversationId: string) {
  const [conversation] = await tx`SELECT human_until IS NULL OR human_until <= now() AS available
    FROM whatsapp_conversations WHERE id = ${conversationId} FOR UPDATE`;
  return conversation?.available === true;
}

/** Mensagens e conversas paradas há mais de 90 dias são apagadas (dados pessoais só pelo tempo necessário). */
export async function purgeOld() {
  await withPlatform(async tx => {
    await tx`DELETE FROM whatsapp_outbox WHERE created_at < now() - make_interval(days => ${RETENTION_DAYS})`;
    await tx`DELETE FROM whatsapp_messages WHERE created_at < now() - make_interval(days => ${RETENTION_DAYS})`;
    await tx`DELETE FROM whatsapp_conversations WHERE coalesce(last_in_at, created_at) < now() - make_interval(days => ${RETENTION_DAYS})`;
    // Custo da IA: só números, guardado por 13 meses para comparar com o mesmo mês do ano anterior.
    await tx`DELETE FROM ai_usage WHERE created_at < now() - interval '400 days'`;
  });
}

/** Pedido de exclusão (LGPD): apaga as conversas do WhatsApp deste telefone na loja. */
export async function forgetPhone(tx: Tx, storeId: string, phone: string) {
  const local = phone.replace(/\D/g, '');
  const ids = [`55${local}`];
  if (local.length === 11 && local[2] === '9') ids.push(`55${local.slice(0, 2)}${local.slice(3)}`);
  const r = await tx`DELETE FROM whatsapp_conversations WHERE store_id = ${storeId} AND wa_id = ANY(${ids}::text[]) RETURNING id`;
  return r.length;
}
