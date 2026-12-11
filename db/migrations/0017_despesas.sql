-- Financeiro: despesas (contas a pagar) da loja. Vendas e taxas já saem dos pedidos.
-- Valor em centavos. Apagar = arquivar (o histórico do caixa não some).
CREATE TABLE expenses (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    uuid NOT NULL,
  store_id     uuid NOT NULL,
  description  text NOT NULL CHECK (length(description) BETWEEN 2 AND 120),
  category     text NOT NULL CHECK (category IN ('insumos', 'embalagens', 'aluguel', 'salarios', 'contas', 'impostos', 'manutencao', 'marketing', 'entregadores', 'outros')),
  amount_cents integer NOT NULL CHECK (amount_cents BETWEEN 1 AND 100000000),
  due_date     date NOT NULL,
  paid_on      date,
  created_by   uuid REFERENCES users(id),
  archived_at  timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, tenant_id),
  FOREIGN KEY (store_id, tenant_id) REFERENCES stores(id, tenant_id) ON DELETE CASCADE
);
CREATE INDEX expenses_store_due_idx ON expenses(tenant_id, store_id, due_date) WHERE archived_at IS NULL;
CREATE INDEX expenses_store_paid_idx ON expenses(tenant_id, store_id, paid_on) WHERE archived_at IS NULL AND paid_on IS NOT NULL;
CREATE TRIGGER expenses_touch BEFORE UPDATE ON expenses FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

ALTER TABLE expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE expenses FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON expenses
  USING (app_is_platform() OR tenant_id = app_tenant_id())
  WITH CHECK (app_is_platform() OR tenant_id = app_tenant_id());
