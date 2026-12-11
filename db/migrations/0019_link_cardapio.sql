-- Link do cardápio editável: os endereços antigos ficam guardados para redirecionar
-- (cartaz, QR Code e links já divulgados continuam funcionando) e não podem ser usados por outra loja.
CREATE TABLE store_slug_history (
  slug       citext PRIMARY KEY CHECK (slug ~ '^[a-z0-9](?:[a-z0-9-]{1,48}[a-z0-9])$'),
  tenant_id  uuid NOT NULL,
  store_id   uuid NOT NULL,
  changed_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (store_id, tenant_id) REFERENCES stores(id, tenant_id) ON DELETE CASCADE
);
CREATE INDEX store_slug_history_store_idx ON store_slug_history(tenant_id, store_id, created_at);

ALTER TABLE store_slug_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE store_slug_history FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON store_slug_history
  USING (app_is_platform() OR tenant_id = app_tenant_id())
  WITH CHECK (app_is_platform() OR tenant_id = app_tenant_id());
