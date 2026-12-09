-- Fase 1 — Fundação: identidade, multi-tenancy, RBAC, planos, assinaturas, auditoria.
-- Convenções: UUID como chave, timestamptz em UTC, dinheiro em centavos (bigint),
-- todo registro privado de estabelecimento carrega tenant_id.

CREATE EXTENSION IF NOT EXISTS citext;

-- Identidade (global, sem tenant) ---------------------------------------------------------
CREATE TABLE users (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name        text NOT NULL CHECK (length(full_name) BETWEEN 2 AND 120),
  email            citext NOT NULL UNIQUE CHECK (length(email) <= 254),
  phone            text CHECK (phone ~ '^[0-9]{10,13}$'),
  whatsapp         text CHECK (whatsapp ~ '^[0-9]{10,13}$'),
  password_hash    text NOT NULL,
  email_verified_at timestamptz,
  platform_role    text CHECK (platform_role IN ('superadmin', 'suporte')),
  mfa_secret       text,
  mfa_enabled_at   timestamptz,
  terms_accepted_at timestamptz NOT NULL,
  terms_version    text NOT NULL,
  status           text NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo', 'bloqueado')),
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sessions (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash    bytea NOT NULL UNIQUE,
  mfa_verified  boolean NOT NULL DEFAULT false,
  active_tenant_id uuid,
  user_agent    text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  last_seen_at  timestamptz NOT NULL DEFAULT now(),
  expires_at    timestamptz NOT NULL,
  revoked_at    timestamptz
);
CREATE INDEX sessions_user_idx ON sessions(user_id);

-- Tokens de uso único (verificação de e-mail, redefinição de senha, convite).
CREATE TABLE auth_tokens (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose     text NOT NULL CHECK (purpose IN ('verificar_email', 'redefinir_senha')),
  token_hash  bytea NOT NULL UNIQUE,
  expires_at  timestamptz NOT NULL,
  used_at     timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX auth_tokens_user_idx ON auth_tokens(user_id, purpose);

-- Limite de tentativas sem depender de Redis.
CREATE TABLE rate_limits (
  bucket       text NOT NULL,
  window_start timestamptz NOT NULL,
  hits         integer NOT NULL DEFAULT 0,
  PRIMARY KEY (bucket, window_start)
);

-- Planos e recursos --------------------------------------------------------------------
CREATE TABLE plans (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code          text NOT NULL UNIQUE CHECK (code ~ '^[a-z0-9-]{2,40}$'),
  name          text NOT NULL,
  description   text NOT NULL DEFAULT '',
  monthly_price_cents bigint CHECK (monthly_price_cents >= 0),  -- NULL = sob consulta
  is_public     boolean NOT NULL DEFAULT true,
  is_active     boolean NOT NULL DEFAULT true,
  sort_order    integer NOT NULL DEFAULT 0,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE plan_features (
  plan_id      uuid NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
  feature_key  text NOT NULL,
  enabled      boolean NOT NULL DEFAULT true,
  limit_value  integer CHECK (limit_value >= 0),               -- NULL = ilimitado
  PRIMARY KEY (plan_id, feature_key)
);

-- Tenants (a conta contratante) e lojas -----------------------------------------------
CREATE TABLE tenants (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name         text NOT NULL CHECK (length(name) BETWEEN 2 AND 120),
  legal_name   text,
  document     text CHECK (document ~ '^([0-9]{11}|[0-9]{14})$'),
  status       text NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo', 'suspenso', 'encerrado')),
  suspended_reason text,
  created_by   uuid NOT NULL REFERENCES users(id),
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  deleted_at   timestamptz
);

CREATE TABLE stores (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     uuid NOT NULL REFERENCES tenants(id),
  slug          citext NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9](?:[a-z0-9-]{1,48}[a-z0-9])$'),
  name          text NOT NULL CHECK (length(name) BETWEEN 2 AND 120),
  segment       text NOT NULL,
  description   text NOT NULL DEFAULT '' CHECK (length(description) <= 600),
  phone         text CHECK (phone ~ '^[0-9]{10,13}$'),
  whatsapp      text CHECK (whatsapp ~ '^[0-9]{10,13}$'),
  instagram     text,
  postal_code   text CHECK (postal_code ~ '^[0-9]{8}$'),
  street        text, number text, complement text, district text, city text,
  state         text CHECK (state ~ '^[A-Z]{2}$'),
  latitude      numeric(9, 6), longitude numeric(9, 6),
  primary_color text NOT NULL DEFAULT '#C2410C' CHECK (primary_color ~ '^#[0-9A-Fa-f]{6}$'),
  secondary_color text NOT NULL DEFAULT '#1C1917' CHECK (secondary_color ~ '^#[0-9A-Fa-f]{6}$'),
  is_published  boolean NOT NULL DEFAULT false,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  deleted_at    timestamptz,
  UNIQUE (id, tenant_id)          -- permite FKs compostas que impedem vínculo entre tenants
);
CREATE INDEX stores_tenant_idx ON stores(tenant_id);

-- Horário de funcionamento: exemplo do padrão de FK composta (store_id, tenant_id).
CREATE TABLE business_hours (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  uuid NOT NULL,
  store_id   uuid NOT NULL,
  weekday    smallint NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  opens_at   time NOT NULL,
  closes_at  time NOT NULL,
  FOREIGN KEY (store_id, tenant_id) REFERENCES stores(id, tenant_id) ON DELETE CASCADE
);
CREATE INDEX business_hours_store_idx ON business_hours(tenant_id, store_id);

-- RBAC ------------------------------------------------------------------------------------
CREATE TABLE permissions (
  key          text PRIMARY KEY,
  description  text NOT NULL
);

CREATE TABLE roles (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid REFERENCES tenants(id),      -- NULL = papel padrão do sistema
  key         text NOT NULL,
  name        text NOT NULL,
  is_system   boolean NOT NULL DEFAULT false,
  UNIQUE NULLS NOT DISTINCT (tenant_id, key)
);

CREATE TABLE role_permissions (
  role_id        uuid NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  permission_key text NOT NULL REFERENCES permissions(key),
  PRIMARY KEY (role_id, permission_key)
);

CREATE TABLE tenant_memberships (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid NOT NULL REFERENCES tenants(id),
  user_id     uuid NOT NULL REFERENCES users(id),
  role_id     uuid NOT NULL REFERENCES roles(id),
  status      text NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo', 'convidado', 'desativado')),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, user_id)
);
CREATE INDEX tenant_memberships_user_idx ON tenant_memberships(user_id);

-- Assinatura da plataforma (separada do financeiro dos estabelecimentos) -----------------
CREATE TABLE subscriptions (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id          uuid NOT NULL REFERENCES tenants(id),
  plan_id            uuid NOT NULL REFERENCES plans(id),
  status             text NOT NULL CHECK (status IN ('teste', 'ativa', 'inadimplente', 'cancelada', 'cortesia')),
  billing_interval   text NOT NULL DEFAULT 'mensal' CHECK (billing_interval IN ('mensal', 'trimestral', 'anual')),
  trial_ends_at      timestamptz,
  current_period_end timestamptz,
  canceled_at        timestamptz,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);
-- Uma assinatura vigente por tenant.
CREATE UNIQUE INDEX subscriptions_one_current_idx ON subscriptions(tenant_id) WHERE status <> 'cancelada';

-- Configurações globais da plataforma (chave/valor tipado em JSON).
CREATE TABLE platform_settings (
  key        text PRIMARY KEY,
  value      jsonb NOT NULL,
  updated_by uuid REFERENCES users(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Auditoria (somente inserção) --------------------------------------------------------
CREATE TABLE audit_logs (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id    uuid REFERENCES tenants(id),
  actor_user_id uuid REFERENCES users(id),
  action       text NOT NULL,
  target_type  text,
  target_id    text,
  metadata     jsonb NOT NULL DEFAULT '{}'::jsonb,
  ip           inet,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_logs_tenant_idx ON audit_logs(tenant_id, created_at DESC);

CREATE FUNCTION audit_logs_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs é somente inserção';
END $$;
CREATE TRIGGER audit_logs_no_update BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION audit_logs_immutable();

-- updated_at automático
CREATE FUNCTION touch_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END $$;
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['users','plans','tenants','stores','tenant_memberships','subscriptions'] LOOP
    EXECUTE format('CREATE TRIGGER %I_touch BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION touch_updated_at()', t, t);
  END LOOP;
END $$;
