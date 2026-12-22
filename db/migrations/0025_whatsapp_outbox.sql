CREATE TABLE whatsapp_outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  store_id uuid NOT NULL,
  conversation_id uuid NOT NULL,
  phone_number_id text NOT NULL,
  incoming_wamid text NOT NULL,
  position integer NOT NULL,
  kind text NOT NULL CHECK (kind IN ('text', 'buttons')),
  body text NOT NULL CHECK (length(body) <= 4096),
  by_ai boolean NOT NULL DEFAULT false,
  state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'sending', 'sent', 'failed', 'unknown')),
  attempts integer NOT NULL DEFAULT 0,
  available_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (store_id, incoming_wamid, position),
  FOREIGN KEY (store_id, tenant_id) REFERENCES stores(id, tenant_id) ON DELETE CASCADE,
  FOREIGN KEY (conversation_id, tenant_id) REFERENCES whatsapp_conversations(id, tenant_id) ON DELETE CASCADE
);

CREATE INDEX whatsapp_outbox_tenant_store_idx ON whatsapp_outbox(tenant_id, store_id);
CREATE INDEX whatsapp_outbox_pending_idx ON whatsapp_outbox(available_at) WHERE state IN ('pending', 'sending');

ALTER TABLE whatsapp_outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE whatsapp_outbox FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON whatsapp_outbox
  USING (app_is_platform() OR tenant_id = app_tenant_id())
  WITH CHECK (app_is_platform() OR tenant_id = app_tenant_id());
