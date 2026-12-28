-- Avisos no celular (Web Push) para a equipe da loja: cliente pediu atendente ou escreveu com o robô
-- pausado. Uma linha por aparelho inscrito. Endpoint e chaves são do navegador do aparelho (não são segredos
-- da loja, mas são pessoais): só a própria loja vê. Aditiva.
CREATE TABLE push_subscriptions (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint    text NOT NULL UNIQUE CHECK (length(endpoint) BETWEEN 10 AND 1000),
  p256dh      text NOT NULL CHECK (length(p256dh) BETWEEN 20 AND 200),
  auth        text NOT NULL CHECK (length(auth) BETWEEN 8 AND 100),
  user_agent  text CHECK (length(user_agent) <= 300),
  created_at  timestamptz NOT NULL DEFAULT now(),
  last_ok_at  timestamptz
);
CREATE INDEX push_subscriptions_tenant_idx ON push_subscriptions(tenant_id);
CREATE INDEX push_subscriptions_user_idx ON push_subscriptions(user_id);

ALTER TABLE push_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE push_subscriptions FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON push_subscriptions
  USING (app_is_platform() OR tenant_id = app_tenant_id())
  WITH CHECK (app_is_platform() OR tenant_id = app_tenant_id());

-- Um aviso por conversa a cada 90 segundos, para não encher o celular quando o cliente manda várias mensagens.
ALTER TABLE whatsapp_conversations ADD COLUMN last_push_at timestamptz;
