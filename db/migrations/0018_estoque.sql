-- Estoque simples por produto (opcional). Com controle ligado, cada venda baixa a quantidade
-- e o cancelamento devolve. Chegando a zero o produto fica esgotado (is_available = false)
-- e volta sozinho quando entra estoque (só se foi o estoque que esgotou).
ALTER TABLE products
  ADD COLUMN stock_tracked     boolean NOT NULL DEFAULT false,
  ADD COLUMN stock_qty         integer NOT NULL DEFAULT 0 CHECK (stock_qty BETWEEN 0 AND 1000000),
  ADD COLUMN stock_min         integer NOT NULL DEFAULT 0 CHECK (stock_min BETWEEN 0 AND 1000000),
  ADD COLUMN sold_out_by_stock boolean NOT NULL DEFAULT false;
CREATE INDEX products_stock_idx ON products(tenant_id, store_id) WHERE stock_tracked AND archived_at IS NULL;

-- Opção escolhida que é um produto do cardápio (etapa de combo): referência para baixar o estoque.
-- Sem FK, como cópia: o pedido não depende do produto continuar existindo.
ALTER TABLE order_item_options ADD COLUMN product_id uuid;

CREATE TABLE stock_movements (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     uuid NOT NULL,
  store_id      uuid NOT NULL,
  product_id    uuid NOT NULL,
  order_id      uuid,
  kind          text NOT NULL CHECK (kind IN ('entrada', 'ajuste', 'perda', 'venda', 'estorno')),
  quantity      integer NOT NULL CHECK (quantity <> 0 AND quantity BETWEEN -1000000 AND 1000000),
  balance_after integer NOT NULL CHECK (balance_after >= 0),
  note          text NOT NULL DEFAULT '' CHECK (length(note) <= 140),
  created_by    uuid REFERENCES users(id),
  created_at    timestamptz NOT NULL DEFAULT now(),
  CHECK ((kind IN ('venda', 'estorno')) = (order_id IS NOT NULL)),
  FOREIGN KEY (store_id, tenant_id) REFERENCES stores(id, tenant_id) ON DELETE CASCADE,
  FOREIGN KEY (product_id, tenant_id) REFERENCES products(id, tenant_id) ON DELETE CASCADE,
  FOREIGN KEY (order_id, tenant_id) REFERENCES orders(id, tenant_id) ON DELETE CASCADE
);
CREATE INDEX stock_movements_product_idx ON stock_movements(tenant_id, product_id, created_at DESC);
CREATE INDEX stock_movements_order_idx ON stock_movements(tenant_id, order_id) WHERE order_id IS NOT NULL;
CREATE INDEX stock_movements_store_idx ON stock_movements(tenant_id, store_id, created_at DESC);

ALTER TABLE stock_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_movements FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON stock_movements
  USING (app_is_platform() OR tenant_id = app_tenant_id())
  WITH CHECK (app_is_platform() OR tenant_id = app_tenant_id());
