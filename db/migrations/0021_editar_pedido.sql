-- Edição de pedidos pela loja: desconto, acréscimo, versão (para duas pessoas não salvarem por cima
-- uma da outra) e o histórico de cada alteração (quem, quando, o que era e o que ficou).
ALTER TABLE orders
  ADD COLUMN discount_cents  integer NOT NULL DEFAULT 0 CHECK (discount_cents >= 0),
  ADD COLUMN surcharge_cents integer NOT NULL DEFAULT 0 CHECK (surcharge_cents >= 0),
  ADD COLUMN version         integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  ADD COLUMN edited_at       timestamptz;

-- O total passa a considerar desconto e acréscimo e nunca fica negativo.
ALTER TABLE orders DROP CONSTRAINT orders_check;
ALTER TABLE orders ADD CONSTRAINT orders_total_confere
  CHECK (total_cents = subtotal_cents + delivery_fee_cents - discount_cents + surcharge_cents AND total_cents >= 0);

CREATE TABLE order_changes (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id     uuid NOT NULL,
  store_id      uuid NOT NULL,
  order_id      uuid NOT NULL,
  version       integer NOT NULL CHECK (version >= 2),
  actor_user_id uuid REFERENCES users(id),
  kind          text NOT NULL CHECK (kind IN ('itens', 'valores', 'pagamento', 'entrega', 'cliente')),
  summary       text NOT NULL CHECK (length(summary) BETWEEN 1 AND 500),
  reason        text NOT NULL DEFAULT '' CHECK (length(reason) <= 200),
  before_total_cents integer NOT NULL,
  after_total_cents  integer NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (order_id, version),
  FOREIGN KEY (store_id, tenant_id) REFERENCES stores(id, tenant_id) ON DELETE CASCADE,
  FOREIGN KEY (order_id, tenant_id) REFERENCES orders(id, tenant_id) ON DELETE CASCADE
);
CREATE INDEX order_changes_order_idx ON order_changes(tenant_id, order_id, version);

ALTER TABLE order_changes ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_changes FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON order_changes
  USING (app_is_platform() OR tenant_id = app_tenant_id())
  WITH CHECK (app_is_platform() OR tenant_id = app_tenant_id());
