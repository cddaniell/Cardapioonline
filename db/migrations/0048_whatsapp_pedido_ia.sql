-- IA anota o pedido no WhatsApp: resumo com os valores do servidor e pedido só depois do SIM do cliente. Aditiva.

-- A loja pode desligar (padrão: ligado quando a IA do robô está ligada).
ALTER TABLE whatsapp_accounts ADD COLUMN ai_orders boolean NOT NULL DEFAULT true;

-- Pedido feito pela conversa do WhatsApp (continua sendo pedido online para cobrança e relatórios).
ALTER TABLE orders ADD COLUMN via_whatsapp boolean NOT NULL DEFAULT false;

-- Resumo esperando o SIM do cliente: um por conversa, vale 30 minutos.
CREATE TABLE whatsapp_order_drafts (
  conversation_id  uuid PRIMARY KEY REFERENCES whatsapp_conversations(id) ON DELETE CASCADE,
  tenant_id        uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  store_id         uuid NOT NULL,
  payload          jsonb NOT NULL,
  total_cents      integer NOT NULL CHECK (total_cents >= 0),
  idempotency_key  uuid NOT NULL DEFAULT gen_random_uuid(),
  expires_at       timestamptz NOT NULL,
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX whatsapp_order_drafts_store_idx ON whatsapp_order_drafts(store_id);
ALTER TABLE whatsapp_order_drafts ENABLE ROW LEVEL SECURITY;
ALTER TABLE whatsapp_order_drafts FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON whatsapp_order_drafts
  USING (app_is_platform() OR tenant_id = app_tenant_id())
  WITH CHECK (app_is_platform() OR tenant_id = app_tenant_id());

-- Mensagem com os botões "Sim, confirmar" e "Mudar pedido".
ALTER TABLE whatsapp_outbox DROP CONSTRAINT whatsapp_outbox_kind_check;
ALTER TABLE whatsapp_outbox ADD CONSTRAINT whatsapp_outbox_kind_check CHECK (kind IN ('text', 'buttons', 'confirm'));
