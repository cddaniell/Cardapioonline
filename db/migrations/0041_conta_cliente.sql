-- Conta do cliente final. Para pedir pelo cardápio online é preciso ter conta e aceitar os termos do
-- cliente e a política de privacidade. Uma conta vale para todas as lojas da plataforma.
-- Separada de `users` (donos e funcionários): conta de cliente nunca recebe acesso a painel.
CREATE TABLE IF NOT EXISTS customer_accounts (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name              text NOT NULL CHECK (length(name) BETWEEN 2 AND 80),
  email             citext NOT NULL UNIQUE CHECK (length(email) <= 254),
  phone             text CHECK (phone IS NULL OR phone ~ '^[0-9]{10,13}$'),
  password_hash     text,
  status            text NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo', 'bloqueado')),
  blocked_reason    text CHECK (blocked_reason IS NULL OR length(blocked_reason) <= 300),
  terms_version     text,
  terms_accepted_at timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now(),
  last_login_at     timestamptz,
  deleted_at        timestamptz
);

CREATE TABLE IF NOT EXISTS customer_sessions (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id  uuid NOT NULL REFERENCES customer_accounts(id) ON DELETE CASCADE,
  token_hash  bytea NOT NULL UNIQUE,
  user_agent  text CHECK (user_agent IS NULL OR length(user_agent) <= 300),
  created_at  timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  expires_at  timestamptz NOT NULL,
  revoked_at  timestamptz
);
CREATE INDEX IF NOT EXISTS customer_sessions_account_idx ON customer_sessions (account_id) WHERE revoked_at IS NULL;

-- Link de uso único para criar senha nova (só o hash fica guardado).
CREATE TABLE IF NOT EXISTS customer_tokens (
  id          bigserial PRIMARY KEY,
  account_id  uuid NOT NULL REFERENCES customer_accounts(id) ON DELETE CASCADE,
  purpose     text NOT NULL CHECK (purpose IN ('redefinir_senha')),
  token_hash  bytea NOT NULL UNIQUE,
  expires_at  timestamptz NOT NULL,
  used_at     timestamptz
);

-- Prova do aceite dos termos do cliente: só se acrescenta (nenhuma regra deixa alterar ou apagar).
CREATE TABLE IF NOT EXISTS customer_term_acceptances (
  id          bigserial PRIMARY KEY,
  account_id  uuid NOT NULL REFERENCES customer_accounts(id),
  version     text NOT NULL CHECK (length(version) BETWEEN 1 AND 40),
  context     text NOT NULL CHECK (context IN ('cadastro', 'novo_aceite')),
  accepted_at timestamptz NOT NULL DEFAULT now(),
  ip          inet,
  user_agent  text CHECK (user_agent IS NULL OR length(user_agent) <= 300)
);
CREATE INDEX IF NOT EXISTS customer_term_acceptances_idx ON customer_term_acceptances (account_id, accepted_at DESC);

-- Só a plataforma (servidor) lê e grava contas, sessões, links e aceites. A loja vê do cliente apenas
-- o que está no pedido (nome, telefone, endereço).
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['customer_accounts', 'customer_sessions', 'customer_tokens'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS platform_only ON %I', t);
    EXECUTE format('CREATE POLICY platform_only ON %I USING (app_is_platform()) WITH CHECK (app_is_platform())', t);
  END LOOP;
END $$;
ALTER TABLE customer_term_acceptances ENABLE ROW LEVEL SECURITY;
ALTER TABLE customer_term_acceptances FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS customer_term_acceptances_read ON customer_term_acceptances;
CREATE POLICY customer_term_acceptances_read ON customer_term_acceptances FOR SELECT USING (app_is_platform());
DROP POLICY IF EXISTS customer_term_acceptances_insert ON customer_term_acceptances;
CREATE POLICY customer_term_acceptances_insert ON customer_term_acceptances FOR INSERT WITH CHECK (app_is_platform());

-- Pedido online feito com conta. Pedidos antigos e de balcão/mesa ficam sem conta.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS customer_account_id uuid REFERENCES customer_accounts(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS orders_customer_account_idx ON orders (customer_account_id, created_at DESC) WHERE customer_account_id IS NOT NULL;

-- A loja pode bloquear uma conta de cliente que fez trote, calote ou golpe: ela não pede mais nesta loja.
CREATE TABLE IF NOT EXISTS store_customer_blocks (
  tenant_id   uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  store_id    uuid NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  account_id  uuid NOT NULL REFERENCES customer_accounts(id) ON DELETE CASCADE,
  reason      text NOT NULL CHECK (length(reason) BETWEEN 3 AND 300),
  created_by  uuid REFERENCES users(id),
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (store_id, account_id)
);
ALTER TABLE store_customer_blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE store_customer_blocks FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON store_customer_blocks;
CREATE POLICY tenant_isolation ON store_customer_blocks
  USING (app_is_platform() OR tenant_id = app_tenant_id())
  WITH CHECK (app_is_platform() OR tenant_id = app_tenant_id());
