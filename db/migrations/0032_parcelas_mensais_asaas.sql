ALTER TABLE platform_monthly_subscriptions ADD CONSTRAINT platform_monthly_subscription_tenant_key UNIQUE (id, tenant_id);

CREATE TABLE platform_monthly_payments (
  tenant_id uuid NOT NULL,
  subscription_id uuid NOT NULL,
  provider_payment_id text NOT NULL,
  due_date date NOT NULL,
  amount_cents integer NOT NULL CHECK (amount_cents >= 0),
  status text NOT NULL CHECK (status IN ('pendente', 'confirmada', 'recebida', 'vencida', 'estorno_em_andamento', 'estornada', 'cancelada', 'divergente', 'em_verificacao')),
  checked_at timestamptz NOT NULL,
  PRIMARY KEY (subscription_id, provider_payment_id),
  FOREIGN KEY (subscription_id, tenant_id) REFERENCES platform_monthly_subscriptions(id, tenant_id) ON DELETE CASCADE
);
CREATE INDEX platform_monthly_payments_tenant_idx ON platform_monthly_payments(tenant_id, subscription_id, due_date DESC);

ALTER TABLE platform_monthly_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform_monthly_payments FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON platform_monthly_payments FOR SELECT
  USING (app_is_platform() OR tenant_id = app_tenant_id());
CREATE POLICY platform_monthly_payments_write ON platform_monthly_payments FOR ALL
  USING (app_is_platform()) WITH CHECK (app_is_platform());
