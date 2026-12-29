import 'server-only';
import { withPlatform, withTenant, type Tx } from '../db';
import { decrypt } from '../crypto';
import { prepareAlert } from './order-alerts';
import { sendOrderTemplate, sendReply, WhatsappSendError } from './graph';
import type { OrderStatus } from '@/lib/order-status';
import type { Reply } from '@/lib/whatsapp-bot';

interface Delivery {
  id: string; order_id: string | null; order_status: OrderStatus; phone_number_id: string; conversation_id: string;
  kind: Reply['kind']; body: string; by_ai: boolean; by_staff: boolean; attempts: number;
  account_id: string; access_token_enc: string; wa_id: string;
}

interface Destination {
  tenant_id: string;
  store_id: string;
  phone_number_id: string;
}

export async function enqueueReplies(
  tx: Tx, account: Destination, conversationId: string, incomingId: string, replies: Reply[], byAi = false, byStaff = false,
) {
  for (const [position, reply] of replies.entries()) {
    await tx`
      INSERT INTO whatsapp_outbox (tenant_id, store_id, conversation_id, phone_number_id, incoming_wamid, position, kind, body, by_ai, by_staff)
      VALUES (${account.tenant_id}, ${account.store_id}, ${conversationId}, ${account.phone_number_id},
        ${incomingId}, ${position}, ${reply.kind}, ${reply.body.slice(0, 4096)}, ${byAi}, ${byStaff})
      ON CONFLICT (store_id, incoming_wamid, position) DO NOTHING`;
  }
}

export async function drainWhatsappStore(tenantId: string, storeId: string, limit = 25) {
  await withTenant(tenantId, async tx => {
    await tx`UPDATE whatsapp_outbox SET state = 'unknown', body = ''
      WHERE store_id = ${storeId} AND state = 'sending' AND available_at < now() - interval '2 minutes'`;
    await tx`UPDATE whatsapp_outbox SET state = 'failed', body = ''
      WHERE store_id = ${storeId} AND state = 'pending' AND created_at < now() - interval '15 minutes'`;
  });

  for (let index = 0; index < limit; index++) {
    const job = await withTenant(tenantId, async tx => {
      const [row] = await tx<Delivery[]>`
        SELECT o.id, o.order_id, o.order_status, o.phone_number_id, o.conversation_id, o.kind, o.body, o.by_ai, o.by_staff, o.attempts,
               a.id AS account_id, a.access_token_enc, c.wa_id
        FROM whatsapp_outbox o
        JOIN whatsapp_accounts a ON a.store_id = o.store_id AND a.phone_number_id = o.phone_number_id
        JOIN whatsapp_conversations c ON c.id = o.conversation_id AND c.store_id = o.store_id
        WHERE o.store_id = ${storeId} AND o.state = 'pending' AND o.available_at <= now() AND (a.enabled OR o.by_staff)
        AND NOT EXISTS (
          SELECT 1 FROM whatsapp_outbox earlier
          WHERE earlier.store_id = o.store_id AND earlier.incoming_wamid = o.incoming_wamid
            AND earlier.position < o.position AND earlier.state <> 'sent'
        )
        AND (o.order_id IS NULL OR NOT EXISTS (
          SELECT 1 FROM whatsapp_outbox prior WHERE prior.order_id = o.order_id
          AND prior.state IN ('pending','sending') AND (prior.created_at, prior.id) < (o.created_at, o.id)
        ))
        ORDER BY o.created_at, o.position LIMIT 1 FOR UPDATE OF o, c SKIP LOCKED`;
      const alert = row?.order_id ? await prepareAlert(tx, tenantId, storeId, row.order_id, row.order_status,
        row.conversation_id, row.phone_number_id, row.wa_id) : null;
      if (row?.order_id && !alert) {
        await tx`UPDATE whatsapp_outbox SET state = 'failed', body = '' WHERE id = ${row.id}`;
        return 'skipped' as const;
      }
      if (row) await tx`UPDATE whatsapp_outbox SET state = 'sending', available_at = now(), attempts = attempts + 1 WHERE id = ${row.id}`;
      return row && { ...row, alert };
    });
    if (!job) return;
    if (job === 'skipped') continue;

    let wamid: string | null = null;
    let failure: 'retry' | 'failed' | 'unknown' = 'unknown';
    try {
      wamid = job.alert?.template
        ? await sendOrderTemplate(job.phone_number_id, decrypt(job.access_token_enc), job.wa_id, job.alert.template)
        : await sendReply(job.phone_number_id, decrypt(job.access_token_enc), job.wa_id, { kind: job.kind, body: job.alert?.body ?? job.body });
    } catch (error) {
      if (error instanceof WhatsappSendError) failure = error.outcome;
    }

    await withTenant(tenantId, async tx => {
      if (wamid) {
        await tx`
          INSERT INTO whatsapp_messages (tenant_id, store_id, conversation_id, direction, wamid, body, by_ai, by_staff)
          VALUES (${tenantId}, ${storeId}, ${job.conversation_id}, 'enviada', ${wamid}, ${(job.alert ? job.alert.body.split('\n')[0] : job.body).slice(0, 1000)}, ${job.by_ai}, ${job.by_staff})
          ON CONFLICT (wamid) DO NOTHING`;
        await tx`UPDATE whatsapp_outbox SET state = 'sent', body = '', sent_wamid = ${wamid}, receipt = 'sent', receipt_at = now(), sent_at = now() WHERE id = ${job.id}`;
        await tx`UPDATE whatsapp_accounts SET last_message_at = now(), last_error = NULL WHERE id = ${job.account_id} AND phone_number_id = ${job.phone_number_id}`;
        return;
      }

      const retry = failure === 'retry' && job.attempts < 3;
      const state = retry ? 'pending' : failure === 'unknown' ? 'unknown' : 'failed';
      const delay = 30 * 2 ** job.attempts;
      await tx`UPDATE whatsapp_outbox SET state = ${state}, body = CASE WHEN ${retry} THEN body ELSE '' END,
        available_at = now() + make_interval(secs => ${delay}) WHERE id = ${job.id}`;
      const message = retry ? 'WhatsApp limitou o envio. Nova tentativa agendada.'
        : state === 'unknown' ? 'Envio sem confirmação. Confira a conversa antes de reenviar.'
        : 'WhatsApp recusou o envio. Confira a conexão no painel.';
      await tx`UPDATE whatsapp_accounts SET last_error = ${message} WHERE id = ${job.account_id} AND phone_number_id = ${job.phone_number_id}`;
    });
  }
}

export async function drainWhatsappOutbox() {
  const stores = await withPlatform(tx => tx<{ tenant_id: string; store_id: string }[]>`
    SELECT tenant_id, store_id FROM whatsapp_outbox
    WHERE (state = 'pending' AND available_at <= now())
       OR (state = 'sending' AND available_at < now() - interval '2 minutes')
    GROUP BY tenant_id, store_id ORDER BY min(available_at) LIMIT 25`);
  for (const store of stores) await drainWhatsappStore(store.tenant_id, store.store_id);
}
