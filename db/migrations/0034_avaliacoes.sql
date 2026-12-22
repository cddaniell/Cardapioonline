-- Avaliação do cliente depois do pedido concluído: uma por pedido, nota de 1 a 5 e
-- comentário opcional. O comentário só aparece no painel da loja (não é público);
-- o cardápio mostra apenas a média e a quantidade.
CREATE TABLE order_reviews (
  order_id   uuid PRIMARY KEY,
  tenant_id  uuid NOT NULL,
  store_id   uuid NOT NULL,
  rating     smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment    text NOT NULL DEFAULT '' CHECK (char_length(comment) <= 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (store_id, tenant_id) REFERENCES stores(id, tenant_id) ON DELETE CASCADE,
  FOREIGN KEY (order_id, tenant_id) REFERENCES orders(id, tenant_id) ON DELETE CASCADE
);
CREATE INDEX order_reviews_store_idx ON order_reviews(store_id, created_at DESC);
CREATE INDEX order_reviews_tenant_idx ON order_reviews(tenant_id);

ALTER TABLE order_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_reviews FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON order_reviews FOR SELECT
  USING (app_is_platform() OR tenant_id = app_tenant_id());
CREATE POLICY order_reviews_insert ON order_reviews FOR INSERT
  WITH CHECK (app_is_platform() OR tenant_id = app_tenant_id());
-- Só para a LGPD: apagar o comentário quando o titular pede exclusão dos dados.
CREATE POLICY order_reviews_update ON order_reviews FOR UPDATE
  USING (app_is_platform() OR tenant_id = app_tenant_id())
  WITH CHECK (app_is_platform() OR tenant_id = app_tenant_id());
