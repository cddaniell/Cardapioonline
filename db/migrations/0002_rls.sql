-- Row Level Security: segunda barreira de isolamento entre tenants.
-- A aplicação abre cada transação com um escopo explícito:
--   app.scope = 'tenant'   + app.tenant_id = <uuid>  → só enxerga linhas do tenant
--   app.scope = 'platform'                            → operações de plataforma (auth, superadmin, cardápio público)
-- Sem escopo definido, nenhuma linha é visível (negação por padrão).
-- FORCE faz a regra valer também para o dono das tabelas.

CREATE FUNCTION app_tenant_id() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('app.tenant_id', true), '')::uuid
$$;
CREATE FUNCTION app_is_platform() RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT coalesce(current_setting('app.scope', true), '') = 'platform'
$$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['stores','business_hours','tenant_memberships','subscriptions'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format($p$CREATE POLICY tenant_isolation ON %I
      USING (app_is_platform() OR tenant_id = app_tenant_id())
      WITH CHECK (app_is_platform() OR tenant_id = app_tenant_id())$p$, t);
  END LOOP;
END $$;

ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenants FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON tenants
  USING (app_is_platform() OR id = app_tenant_id())
  WITH CHECK (app_is_platform() OR id = app_tenant_id());

-- Papéis do sistema (tenant_id NULL) são legíveis por todos; papéis próprios só pelo tenant.
ALTER TABLE roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE roles FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON roles
  USING (app_is_platform() OR tenant_id IS NULL OR tenant_id = app_tenant_id())
  WITH CHECK (app_is_platform() OR tenant_id = app_tenant_id());

ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON audit_logs
  USING (app_is_platform() OR tenant_id = app_tenant_id())
  WITH CHECK (app_is_platform() OR tenant_id = app_tenant_id());
