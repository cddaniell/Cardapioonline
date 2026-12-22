ALTER TABLE orders ADD COLUMN loyalty_unit_cents integer CHECK (loyalty_unit_cents BETWEEN 100 AND 100000);

CREATE TABLE loyalty_programs (
  tenant_id uuid NOT NULL,
  store_id uuid PRIMARY KEY,
  enabled boolean NOT NULL DEFAULT false,
  unit_cents integer NOT NULL CHECK (unit_cents BETWEEN 100 AND 100000),
  FOREIGN KEY (store_id, tenant_id) REFERENCES stores(id, tenant_id) ON DELETE CASCADE
);
CREATE INDEX loyalty_programs_tenant_idx ON loyalty_programs(tenant_id);

CREATE TABLE loyalty_entries (
  tenant_id uuid NOT NULL,
  store_id uuid NOT NULL,
  order_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('credit', 'reversal')),
  points integer NOT NULL CHECK (points BETWEEN 1 AND 2147483647),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (order_id, kind),
  FOREIGN KEY (store_id, tenant_id) REFERENCES stores(id, tenant_id) ON DELETE CASCADE,
  FOREIGN KEY (order_id, tenant_id) REFERENCES orders(id, tenant_id) ON DELETE CASCADE
);
CREATE INDEX loyalty_entries_tenant_store_idx ON loyalty_entries(tenant_id, store_id);

ALTER TABLE loyalty_programs ENABLE ROW LEVEL SECURITY;
ALTER TABLE loyalty_programs FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON loyalty_programs
  USING (app_is_platform() OR tenant_id = app_tenant_id())
  WITH CHECK (app_is_platform() OR tenant_id = app_tenant_id());

ALTER TABLE loyalty_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE loyalty_entries FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON loyalty_entries FOR SELECT
  USING (app_is_platform() OR tenant_id = app_tenant_id());
CREATE POLICY loyalty_entries_insert ON loyalty_entries FOR INSERT
  WITH CHECK (app_is_platform() OR tenant_id = app_tenant_id());

INSERT INTO plan_features(plan_id, feature_key, enabled)
SELECT id, 'fidelidade', true FROM plans WHERE code = 'completo'
ON CONFLICT DO NOTHING;
