import 'server-only';
import type { Tx } from '../db';
import { audit } from '../audit';

export async function requestMarketingOptIn(tx: Tx, orderId: string) {
  await tx`INSERT INTO marketing_preferences (tenant_id, store_id, phone, requested_at)
    SELECT tenant_id, store_id, customer_phone, now() FROM orders
    WHERE id = ${orderId} AND channel = 'online' AND NOT is_test AND customer_phone <> '0000000000'
    ON CONFLICT (store_id, phone) DO UPDATE SET requested_at = now() WHERE NOT marketing_preferences.consent`;
}

export async function confirmMarketingChoice(tx: Tx, storeId: string, phones: string[], consent: boolean) {
  if (!phones.length) return 0;
  const rows = await tx`UPDATE marketing_preferences SET consent = ${consent}, requested_at = NULL, changed_at = now()
    WHERE store_id = ${storeId} AND phone = ANY(${phones}::text[])
      AND (${!consent} OR requested_at > now() - interval '24 hours') RETURNING store_id`;
  return rows.length;
}

export async function marketingRequestForOrder(tx: Tx, orderId: string) {
  const [row] = await tx<{ pending: boolean; consent: boolean; destination: string | null }[]>`
    SELECT (m.requested_at IS NOT NULL AND m.requested_at > now() - interval '24 hours') AS pending, m.consent, a.display_phone AS destination
    FROM orders o JOIN marketing_preferences m ON m.store_id = o.store_id AND m.phone = o.customer_phone
    LEFT JOIN whatsapp_accounts a ON a.store_id = o.store_id AND a.enabled AND a.webhook_verified_at IS NOT NULL
    WHERE o.id = ${orderId} AND NOT o.is_test`;
  return row;
}

export async function optOutByOrder(tx: Tx, orderId: string) {
  await tx`UPDATE marketing_preferences m SET consent = false, requested_at = NULL, changed_at = now()
    FROM orders o WHERE o.id = ${orderId} AND NOT o.is_test AND m.store_id = o.store_id AND m.phone = o.customer_phone
      AND (m.consent OR m.requested_at IS NOT NULL)`;
}

export async function listCampaigns(tx: Tx, storeId: string) {
  const drafts = await tx<{ id: string; name: string; body: string; segment: string }[]>`
    SELECT id, name, body, segment FROM marketing_campaigns WHERE store_id = ${storeId} ORDER BY created_at DESC LIMIT 100`;
  const counts = await tx<{ segment: string; size: number }[]>`
    WITH groups AS (
      SELECT CASE WHEN max(o.created_at) < now() - interval '30 days' THEN 'sumido'
        WHEN count(*) >= 3 THEN 'frequente' WHEN count(*) = 1 THEN 'novo' ELSE 'ativo' END AS segment
      FROM marketing_preferences m JOIN orders o ON o.store_id = m.store_id AND o.customer_phone = m.phone
      WHERE m.store_id = ${storeId} AND m.consent AND NOT o.is_test AND NOT o.tab_open
        AND o.status NOT IN ('cancelado', 'aguardando_pagamento')
      GROUP BY m.phone
    )
    SELECT segment, count(*)::int AS size FROM groups GROUP BY segment`;
  return { drafts, counts };
}

export async function writeCampaign(tx: Tx, storeId: string, actor: { tenantId: string; userId: string }, draft: { name: string; body: string; segment: string }) {
  const [row] = await tx`INSERT INTO marketing_campaigns (tenant_id, store_id, name, body, segment)
    VALUES (${actor.tenantId}, ${storeId}, ${draft.name}, ${draft.body}, ${draft.segment}) RETURNING id`;
  await audit(tx, { tenantId: actor.tenantId, actorUserId: actor.userId, action: 'campanha.rascunho_criado',
    targetType: 'marketing_campaign', targetId: row.id, metadata: { segmento: draft.segment } });
}
