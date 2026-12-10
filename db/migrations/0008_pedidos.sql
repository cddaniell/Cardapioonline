-- Etapa 3: pedidos online (carrinho, checkout sem conta, acompanhamento por link).
-- Cada pedido guarda CÓPIA de nome e preço de tudo que foi vendido: mudar o cardápio depois
-- não altera pedidos antigos. Dinheiro em centavos. Todas as tabelas com RLS forçado.

-- Numeração sequencial por loja (#1, #2, ...). Incrementada com a linha da loja travada.
ALTER TABLE stores ADD COLUMN order_seq integer NOT NULL DEFAULT 0;

CREATE TABLE orders (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id          uuid NOT NULL,
  store_id           uuid NOT NULL,
  number             integer NOT NULL CHECK (number > 0),
  -- Canal: online paga taxa (Etapa 5); balcão (PDV) e mesa não pagam.
  channel            text NOT NULL DEFAULT 'online' CHECK (channel IN ('online', 'balcao', 'mesa')),
  status             text NOT NULL DEFAULT 'novo'
                     CHECK (status IN ('novo', 'confirmado', 'em_preparo', 'pronto', 'saiu_entrega', 'pronto_retirada', 'concluido', 'cancelado')),
  fulfillment        text NOT NULL CHECK (fulfillment IN ('entrega', 'retirada')),
  customer_name      text NOT NULL CHECK (length(customer_name) BETWEEN 2 AND 80),
  customer_phone     text NOT NULL CHECK (customer_phone ~ '^[0-9]{10,13}$'),
  delivery_area_id   uuid,
  area_name          text,                      -- cópia do nome do bairro
  street             text CHECK (length(street) <= 160),
  street_number      text CHECK (length(street_number) <= 20),
  complement         text CHECK (length(complement) <= 80),
  reference          text CHECK (length(reference) <= 120),
  payment_method     text NOT NULL CHECK (payment_method IN ('dinheiro', 'cartao', 'pix')),
  change_for_cents   integer CHECK (change_for_cents IS NULL OR change_for_cents > 0),
  notes              text NOT NULL DEFAULT '' CHECK (length(notes) <= 280),
  subtotal_cents     integer NOT NULL CHECK (subtotal_cents >= 0),
  delivery_fee_cents integer NOT NULL DEFAULT 0 CHECK (delivery_fee_cents >= 0),
  total_cents        integer NOT NULL CHECK (total_cents = subtotal_cents + delivery_fee_cents),
  eta_minutes        integer,
  -- Idempotência: o mesmo envio (mesma chave) devolve o mesmo pedido; outra carga com a mesma chave é recusada.
  idempotency_key    uuid NOT NULL,
  request_hash       text NOT NULL,
  cancel_reason      text,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, tenant_id),
  UNIQUE (store_id, number),
  UNIQUE (store_id, idempotency_key),
  CHECK (fulfillment = 'retirada' OR (delivery_area_id IS NOT NULL AND street IS NOT NULL AND street_number IS NOT NULL)),
  FOREIGN KEY (store_id, tenant_id) REFERENCES stores(id, tenant_id) ON DELETE CASCADE,
  FOREIGN KEY (delivery_area_id, tenant_id) REFERENCES delivery_areas(id, tenant_id)
);
CREATE INDEX orders_store_idx ON orders(tenant_id, store_id, created_at DESC);
CREATE INDEX orders_status_idx ON orders(tenant_id, store_id, status) WHERE status NOT IN ('concluido', 'cancelado');
CREATE TRIGGER orders_touch BEFORE UPDATE ON orders FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

CREATE TABLE order_items (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        uuid NOT NULL,
  store_id         uuid NOT NULL,
  order_id         uuid NOT NULL,
  product_id       uuid,                        -- referência; o que vale é a cópia abaixo
  name             text NOT NULL,               -- cópia (pizza: "Calabresa / Mussarela")
  size_name        text,                        -- cópia
  unit_price_cents integer NOT NULL CHECK (unit_price_cents >= 0),   -- produto + adicionais, por unidade
  quantity         integer NOT NULL CHECK (quantity BETWEEN 1 AND 50),
  line_total_cents integer NOT NULL CHECK (line_total_cents = unit_price_cents * quantity),
  notes            text NOT NULL DEFAULT '' CHECK (length(notes) <= 140),
  position         integer NOT NULL DEFAULT 0,
  UNIQUE (id, tenant_id),
  FOREIGN KEY (store_id, tenant_id) REFERENCES stores(id, tenant_id) ON DELETE CASCADE,
  FOREIGN KEY (order_id, tenant_id) REFERENCES orders(id, tenant_id) ON DELETE CASCADE,
  FOREIGN KEY (product_id, tenant_id) REFERENCES products(id, tenant_id)
);
CREATE INDEX order_items_order_idx ON order_items(tenant_id, order_id);

CREATE TABLE order_item_options (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     uuid NOT NULL,
  store_id      uuid NOT NULL,
  order_item_id uuid NOT NULL,
  group_name    text NOT NULL,                  -- cópia
  option_name   text NOT NULL,                  -- cópia
  price_cents   integer NOT NULL CHECK (price_cents >= 0),
  position      integer NOT NULL DEFAULT 0,
  FOREIGN KEY (store_id, tenant_id) REFERENCES stores(id, tenant_id) ON DELETE CASCADE,
  FOREIGN KEY (order_item_id, tenant_id) REFERENCES order_items(id, tenant_id) ON DELETE CASCADE
);
CREATE INDEX order_item_options_item_idx ON order_item_options(tenant_id, order_item_id);

CREATE TABLE order_status_history (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id     uuid NOT NULL,
  store_id      uuid NOT NULL,
  order_id      uuid NOT NULL,
  from_status   text,
  to_status     text NOT NULL,
  actor_user_id uuid REFERENCES users(id),     -- NULL = cliente
  reason        text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (store_id, tenant_id) REFERENCES stores(id, tenant_id) ON DELETE CASCADE,
  FOREIGN KEY (order_id, tenant_id) REFERENCES orders(id, tenant_id) ON DELETE CASCADE
);
CREATE INDEX order_status_history_order_idx ON order_status_history(tenant_id, order_id, created_at);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['orders','order_items','order_item_options','order_status_history'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format($p$CREATE POLICY tenant_isolation ON %I
      USING (app_is_platform() OR tenant_id = app_tenant_id())
      WITH CHECK (app_is_platform() OR tenant_id = app_tenant_id())$p$, t);
  END LOOP;
END $$;
