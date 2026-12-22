CREATE TABLE platform_monthly_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  plan_code text NOT NULL CHECK (plan_code IN ('essencial', 'profissional', 'rede')),
  price_cents integer NOT NULL CHECK (price_cents > 0),
  provider_env text NOT NULL CHECK (provider_env IN ('sandbox', 'producao')),
  provider_customer_id text NOT NULL,
  provider_subscription_id text,
  status text NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente', 'ativa', 'inativa', 'divergente')),
  first_due_date date NOT NULL,
  last_checked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, provider_env),
  UNIQUE (provider_env, provider_subscription_id)
);

CREATE INDEX platform_monthly_subscriptions_tenant_idx ON platform_monthly_subscriptions(tenant_id);

ALTER TABLE platform_monthly_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform_monthly_subscriptions FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON platform_monthly_subscriptions FOR SELECT
  USING (app_is_platform() OR tenant_id = app_tenant_id());
CREATE POLICY platform_monthly_subscriptions_write ON platform_monthly_subscriptions FOR ALL
  USING (app_is_platform()) WITH CHECK (app_is_platform());
