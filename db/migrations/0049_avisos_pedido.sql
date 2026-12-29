-- Autorização transacional por pedido e conversa. Não concede permissão de marketing.
ALTER TABLE whatsapp_accounts ADD COLUMN order_alerts boolean NOT NULL DEFAULT false,
  ADD COLUMN order_template boolean NOT NULL DEFAULT false;

CREATE TABLE whatsapp_order_alerts (
  order_id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL,
  store_id uuid NOT NULL,
  account_id uuid NOT NULL,
  phone_number_id text NOT NULL,
  conversation_id uuid NOT NULL,
  opted_at timestamptz NOT NULL DEFAULT now(),
  stopped_at timestamptz,
  FOREIGN KEY (store_id, tenant_id) REFERENCES stores(id, tenant_id) ON DELETE CASCADE,
  FOREIGN KEY (account_id, tenant_id) REFERENCES whatsapp_accounts(id, tenant_id) ON DELETE CASCADE,
  FOREIGN KEY (conversation_id, tenant_id) REFERENCES whatsapp_conversations(id, tenant_id) ON DELETE CASCADE,
  FOREIGN KEY (order_id, tenant_id) REFERENCES orders(id, tenant_id) ON DELETE CASCADE
);
CREATE INDEX wa_alerts_conversation ON whatsapp_order_alerts(tenant_id,store_id,conversation_id);
ALTER TABLE whatsapp_order_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE whatsapp_order_alerts FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON whatsapp_order_alerts
  USING (app_is_platform() OR tenant_id = app_tenant_id())
  WITH CHECK (app_is_platform() OR tenant_id = app_tenant_id());

ALTER TABLE whatsapp_outbox ADD COLUMN order_id uuid, ADD COLUMN order_status text,
  ADD FOREIGN KEY (order_id, tenant_id) REFERENCES orders(id, tenant_id) ON DELETE CASCADE;
CREATE UNIQUE INDEX wa_alert_once ON whatsapp_outbox(order_id, order_status) WHERE order_id IS NOT NULL;
