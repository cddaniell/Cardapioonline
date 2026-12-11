-- Robô de WhatsApp (autoatendimento) pela API oficial da Meta (WhatsApp Cloud API).
-- Cada loja usa o próprio número e o próprio app da Meta: endereço de aviso (webhook) por loja
-- (hook_id), assinatura conferida com a chave secreta do app da loja.

CREATE TABLE whatsapp_accounts (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id          uuid NOT NULL,
  store_id           uuid NOT NULL UNIQUE,
  hook_id            uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  phone_number_id    text NOT NULL UNIQUE CHECK (phone_number_id ~ '^[0-9]{5,30}$'),
  display_phone      text NOT NULL CHECK (length(display_phone) <= 40),
  verified_name      text CHECK (length(verified_name) <= 120),
  access_token_enc   text NOT NULL,          -- AES-256-GCM (APP_ENCRYPTION_KEY)
  app_secret_enc     text NOT NULL,          -- idem; confere a assinatura dos avisos
  verify_token_enc   text NOT NULL,          -- idem; a loja cola na Meta para confirmar o endereço
  enabled            boolean NOT NULL DEFAULT true,
  greeting           text NOT NULL DEFAULT '' CHECK (length(greeting) <= 500),
  webhook_verified_at timestamptz,
  last_message_at    timestamptz,
  last_error         text CHECK (length(last_error) <= 300),
  connected_by       uuid REFERENCES users(id),
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, tenant_id),
  FOREIGN KEY (store_id, tenant_id) REFERENCES stores(id, tenant_id) ON DELETE CASCADE
);
CREATE INDEX whatsapp_accounts_tenant_idx ON whatsapp_accounts(tenant_id);
CREATE TRIGGER whatsapp_accounts_touch BEFORE UPDATE ON whatsapp_accounts FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

-- Uma conversa por cliente (número do WhatsApp) e loja.
CREATE TABLE whatsapp_conversations (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        uuid NOT NULL,
  store_id         uuid NOT NULL,
  wa_id            text NOT NULL CHECK (wa_id ~ '^[0-9]{8,20}$'),
  profile_name     text CHECK (length(profile_name) <= 80),
  last_in_at       timestamptz,
  last_menu_at     timestamptz,
  human_until      timestamptz,             -- pediu atendente: o robô fica quieto até aqui
  human_requested_at timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (store_id, wa_id),
  UNIQUE (id, tenant_id),
  FOREIGN KEY (store_id, tenant_id) REFERENCES stores(id, tenant_id) ON DELETE CASCADE
);
CREATE INDEX whatsapp_conversations_recent_idx ON whatsapp_conversations(tenant_id, store_id, last_in_at DESC);

-- Mensagens (recebidas e enviadas). Guardadas por 90 dias. wamid único: aviso repetido é ignorado.
CREATE TABLE whatsapp_messages (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       uuid NOT NULL,
  store_id        uuid NOT NULL,
  conversation_id uuid NOT NULL,
  direction       text NOT NULL CHECK (direction IN ('recebida', 'enviada')),
  wamid           text UNIQUE CHECK (length(wamid) <= 200),
  body            text NOT NULL DEFAULT '' CHECK (length(body) <= 1000),
  created_at      timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (conversation_id, tenant_id) REFERENCES whatsapp_conversations(id, tenant_id) ON DELETE CASCADE,
  FOREIGN KEY (store_id, tenant_id) REFERENCES stores(id, tenant_id) ON DELETE CASCADE
);
CREATE INDEX whatsapp_messages_conv_idx ON whatsapp_messages(tenant_id, conversation_id, created_at);
CREATE INDEX whatsapp_messages_age_idx ON whatsapp_messages(created_at);

ALTER TABLE whatsapp_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE whatsapp_accounts FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON whatsapp_accounts
  USING (app_is_platform() OR tenant_id = app_tenant_id())
  WITH CHECK (app_is_platform() OR tenant_id = app_tenant_id());
ALTER TABLE whatsapp_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE whatsapp_conversations FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON whatsapp_conversations
  USING (app_is_platform() OR tenant_id = app_tenant_id())
  WITH CHECK (app_is_platform() OR tenant_id = app_tenant_id());
ALTER TABLE whatsapp_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE whatsapp_messages FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON whatsapp_messages
  USING (app_is_platform() OR tenant_id = app_tenant_id())
  WITH CHECK (app_is_platform() OR tenant_id = app_tenant_id());
