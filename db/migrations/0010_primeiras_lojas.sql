-- Etapa 7: primeiras lojas.
-- Pedido de teste (a loja vê o painel funcionando; não gera taxa nem entra nas vendas),
-- loja de demonstração (cardápio de exemplo que não aceita pedido) e pedidos de privacidade (LGPD).

ALTER TABLE orders ADD COLUMN is_test boolean NOT NULL DEFAULT false;
-- Pedido de teste é sempre do painel e nunca tem cliente real.
ALTER TABLE orders ADD CONSTRAINT orders_test_customer CHECK (NOT is_test OR customer_phone = '00000000000');

ALTER TABLE stores ADD COLUMN is_demo boolean NOT NULL DEFAULT false;
CREATE INDEX stores_demo_idx ON stores(is_demo) WHERE is_demo;

-- Pedidos do titular dos dados (cliente da loja): ver ou apagar os próprios dados.
CREATE TABLE privacy_requests (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     uuid NOT NULL,
  store_id      uuid NOT NULL,
  protocol      text NOT NULL UNIQUE CHECK (protocol ~ '^[A-Z0-9]{8}$'),
  kind          text NOT NULL CHECK (kind IN ('acesso', 'exclusao')),
  customer_name text NOT NULL CHECK (length(customer_name) BETWEEN 2 AND 80),
  customer_phone text NOT NULL CHECK (customer_phone ~ '^[0-9]{10,13}$'),
  message       text NOT NULL DEFAULT '' CHECK (length(message) <= 500),
  status        text NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente', 'atendido', 'recusado')),
  resolution    text CHECK (length(resolution) <= 500),
  orders_affected integer,
  resolved_by   uuid REFERENCES users(id),
  resolved_at   timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, tenant_id),
  CHECK ((status = 'pendente') = (resolved_at IS NULL)),
  FOREIGN KEY (store_id, tenant_id) REFERENCES stores(id, tenant_id) ON DELETE CASCADE
);
CREATE INDEX privacy_requests_store_idx ON privacy_requests(tenant_id, store_id, created_at DESC);
CREATE INDEX privacy_requests_pending_idx ON privacy_requests(created_at) WHERE status = 'pendente';

ALTER TABLE privacy_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE privacy_requests FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON privacy_requests
  USING (app_is_platform() OR tenant_id = app_tenant_id())
  WITH CHECK (app_is_platform() OR tenant_id = app_tenant_id());
