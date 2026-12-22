CREATE TABLE marketing_preferences (
  tenant_id uuid NOT NULL,
  store_id uuid NOT NULL,
  phone text NOT NULL CHECK (phone ~ '^[0-9]{10,13}$'),
  consent boolean NOT NULL DEFAULT false,
  requested_at timestamptz,
  changed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (store_id, phone),
  FOREIGN KEY (store_id, tenant_id) REFERENCES stores(id, tenant_id) ON DELETE CASCADE
);
CREATE INDEX marketing_preferences_tenant_idx ON marketing_preferences(tenant_id);

CREATE TABLE marketing_campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  store_id uuid NOT NULL,
  name text NOT NULL CHECK (length(name) BETWEEN 2 AND 80),
  body text NOT NULL CHECK (length(body) BETWEEN 2 AND 1000),
  segment text NOT NULL CHECK (segment IN ('todos', 'novo', 'frequente', 'sumido', 'ativo')),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (store_id, tenant_id) REFERENCES stores(id, tenant_id) ON DELETE CASCADE
);
CREATE INDEX marketing_campaigns_recent_idx ON marketing_campaigns(tenant_id, store_id, created_at DESC);

ALTER TABLE marketing_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketing_preferences FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON marketing_preferences
  USING (app_is_platform() OR tenant_id = app_tenant_id())
  WITH CHECK (app_is_platform() OR tenant_id = app_tenant_id());

ALTER TABLE marketing_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketing_campaigns FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON marketing_campaigns
  USING (app_is_platform() OR tenant_id = app_tenant_id())
  WITH CHECK (app_is_platform() OR tenant_id = app_tenant_id());

INSERT INTO plan_features(plan_id, feature_key, enabled)
SELECT id, 'campanhas', true FROM plans WHERE code = 'completo'
ON CONFLICT DO NOTHING;
