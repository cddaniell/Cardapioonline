-- PDV (venda no balcão), mesas e comandas.
-- Balcão e mesa não pagam taxa da plataforma (já era a regra: só channel = 'online').

-- No balcão e na mesa o telefone do cliente é opcional; no pedido online continua obrigatório.
ALTER TABLE orders ALTER COLUMN customer_phone DROP NOT NULL;
ALTER TABLE orders ADD CONSTRAINT orders_telefone_online CHECK (channel <> 'online' OR customer_phone IS NOT NULL);

-- Botão de ligar/desligar o módulo de mesas e comandas (começa desligado).
ALTER TABLE stores ADD COLUMN tables_enabled boolean NOT NULL DEFAULT false;

CREATE TABLE store_tables (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid NOT NULL,
  store_id    uuid NOT NULL,
  name        text NOT NULL CHECK (length(name) BETWEEN 1 AND 40),
  position    integer NOT NULL DEFAULT 0,
  archived_at timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, tenant_id),
  FOREIGN KEY (store_id, tenant_id) REFERENCES stores(id, tenant_id) ON DELETE CASCADE
);
CREATE INDEX store_tables_store_idx ON store_tables(tenant_id, store_id, position);
CREATE UNIQUE INDEX store_tables_name_uq ON store_tables(store_id, lower(name)) WHERE archived_at IS NULL;

-- Comanda = pedido do canal 'mesa' ligado a uma mesa. Aberta (tab_open) enquanto recebe itens;
-- ao fechar, recebe a forma de pagamento e vira 'concluido'. Uma comanda aberta por mesa.
ALTER TABLE orders
  ADD COLUMN table_id uuid,
  ADD COLUMN tab_open boolean NOT NULL DEFAULT false,
  ADD COLUMN created_by uuid REFERENCES users(id),
  ADD CONSTRAINT orders_table_fk FOREIGN KEY (table_id, tenant_id) REFERENCES store_tables(id, tenant_id),
  ADD CONSTRAINT orders_mesa_tem_mesa CHECK ((channel = 'mesa') = (table_id IS NOT NULL)),
  ADD CONSTRAINT orders_comanda_aberta CHECK (NOT tab_open OR (channel = 'mesa' AND status = 'confirmado'));
CREATE UNIQUE INDEX orders_uma_comanda_por_mesa ON orders(table_id) WHERE tab_open;
CREATE INDEX orders_comandas_idx ON orders(tenant_id, store_id) WHERE tab_open;

ALTER TABLE store_tables ENABLE ROW LEVEL SECURITY;
ALTER TABLE store_tables FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON store_tables
  USING (app_is_platform() OR tenant_id = app_tenant_id())
  WITH CHECK (app_is_platform() OR tenant_id = app_tenant_id());

-- Entregador passa a ver o módulo Entregas (endereço, mapa) e a marcar a entrega como concluída.
INSERT INTO role_permissions(role_id, permission_key)
SELECT r.id, k FROM roles r, unnest(ARRAY['entregas.gerenciar', 'pedidos.atualizar_status']) AS k
WHERE r.key = 'entregador' AND r.tenant_id IS NULL
ON CONFLICT DO NOTHING;

-- Mesas já configuradas (Mesa 1 a Mesa 10) em todas as lojas; o módulo começa desligado.
INSERT INTO store_tables (tenant_id, store_id, name, position)
SELECT s.tenant_id, s.id, 'Mesa ' || g, g FROM stores s CROSS JOIN generate_series(1, 10) g
WHERE s.deleted_at IS NULL AND NOT EXISTS (SELECT 1 FROM store_tables t WHERE t.store_id = s.id);
