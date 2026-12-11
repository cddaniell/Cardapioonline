-- Caixa da loja: abertura com fundo de troco, sangrias e suprimentos, fechamento com contagem.
-- O valor esperado em dinheiro é calculado no servidor (fundo + suprimentos − sangrias + vendas em dinheiro
-- concluídas no período). Só um caixa aberto por loja.
CREATE TABLE cash_sessions (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        uuid NOT NULL,
  store_id         uuid NOT NULL,
  opened_by        uuid REFERENCES users(id),
  opened_at        timestamptz NOT NULL DEFAULT now(),
  opening_cents    integer NOT NULL CHECK (opening_cents BETWEEN 0 AND 10000000),
  closed_by        uuid REFERENCES users(id),
  closed_at        timestamptz,
  expected_cents   integer,
  counted_cents    integer CHECK (counted_cents IS NULL OR counted_cents BETWEEN 0 AND 100000000),
  difference_cents integer,
  close_note       text NOT NULL DEFAULT '' CHECK (length(close_note) <= 300),
  UNIQUE (id, tenant_id),
  CHECK ((closed_at IS NULL) = (counted_cents IS NULL) AND (closed_at IS NULL) = (expected_cents IS NULL)),
  CHECK (closed_at IS NULL OR difference_cents = counted_cents - expected_cents),
  FOREIGN KEY (store_id, tenant_id) REFERENCES stores(id, tenant_id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX cash_sessions_um_aberto ON cash_sessions(store_id) WHERE closed_at IS NULL;
CREATE INDEX cash_sessions_store_idx ON cash_sessions(tenant_id, store_id, opened_at DESC);

CREATE TABLE cash_movements (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id    uuid NOT NULL,
  store_id     uuid NOT NULL,
  session_id   uuid NOT NULL,
  kind         text NOT NULL CHECK (kind IN ('sangria', 'suprimento')),
  amount_cents integer NOT NULL CHECK (amount_cents BETWEEN 1 AND 10000000),
  reason       text NOT NULL CHECK (length(reason) BETWEEN 3 AND 200),
  created_by   uuid REFERENCES users(id),
  created_at   timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (store_id, tenant_id) REFERENCES stores(id, tenant_id) ON DELETE CASCADE,
  FOREIGN KEY (session_id, tenant_id) REFERENCES cash_sessions(id, tenant_id) ON DELETE CASCADE
);
CREATE INDEX cash_movements_session_idx ON cash_movements(tenant_id, session_id, created_at);

ALTER TABLE cash_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE cash_sessions FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON cash_sessions
  USING (app_is_platform() OR tenant_id = app_tenant_id())
  WITH CHECK (app_is_platform() OR tenant_id = app_tenant_id());
ALTER TABLE cash_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE cash_movements FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON cash_movements
  USING (app_is_platform() OR tenant_id = app_tenant_id())
  WITH CHECK (app_is_platform() OR tenant_id = app_tenant_id());
