-- Avisos de pedido: etapas escolhidas pela loja, recibo da Meta (enviado, entregue, lido) e
-- situação real do modelo de mensagem consultada na API. Aditiva.
ALTER TABLE whatsapp_accounts
  ADD COLUMN alert_events text[] NOT NULL DEFAULT '{confirmado,em_preparo,pronto,saiu_entrega,pronto_retirada,concluido,cancelado}',
  ADD COLUMN order_template_status text,
  ADD COLUMN order_template_reason text,
  ADD COLUMN order_template_checked_at timestamptz;

ALTER TABLE whatsapp_outbox
  ADD COLUMN sent_wamid text,
  ADD COLUMN receipt text CHECK (receipt IN ('sent', 'delivered', 'read', 'failed')),
  ADD COLUMN receipt_at timestamptz,
  ADD COLUMN sent_at timestamptz;
CREATE INDEX wa_outbox_sent_wamid ON whatsapp_outbox(store_id, sent_wamid) WHERE sent_wamid IS NOT NULL;
CREATE INDEX wa_outbox_order ON whatsapp_outbox(tenant_id, order_id) WHERE order_id IS NOT NULL;
