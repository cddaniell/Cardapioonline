-- Etapa 5: taxa da plataforma por pedido e fatura mensal. Sem cobrança real (Pix na Etapa 6).
-- A taxa é calculada UMA vez, quando o pedido online é concluído, e fica congelada com uma cópia
-- do perfil de taxa da época. Balcão e mesa não pagam (não geram linha). Cancelado não paga.
-- A loja só LÊ faturas e créditos; quem fecha, marca pago e estorna é a plataforma.

CREATE TABLE platform_invoices (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        uuid NOT NULL REFERENCES tenants(id),
  month            date NOT NULL CHECK (extract(day FROM month) = 1),   -- primeiro dia do mês de referência
  orders_count     integer NOT NULL CHECK (orders_count >= 0),
  base_cents       bigint NOT NULL CHECK (base_cents >= 0),
  fees_cents       bigint NOT NULL CHECK (fees_cents >= 0),
  credits_cents    bigint NOT NULL CHECK (credits_cents >= 0),          -- estornos aplicados + saldo do mês anterior
  total_cents      bigint NOT NULL CHECK (total_cents >= 0),            -- a pagar
  carry_out_cents  bigint NOT NULL DEFAULT 0 CHECK (carry_out_cents >= 0), -- crédito que sobra para a próxima fatura
  status           text NOT NULL CHECK (status IN ('a_pagar', 'paga', 'zerada')),
  due_date         date NOT NULL,
  closed_by        uuid REFERENCES users(id),
  paid_at          timestamptz,
  paid_by          uuid REFERENCES users(id),
  payment_note     text CHECK (length(payment_note) <= 200),
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, month),                                            -- fechar o mês duas vezes não duplica
  UNIQUE (id, tenant_id),
  CHECK (total_cents - carry_out_cents = fees_cents - credits_cents),
  CHECK (total_cents = 0 OR carry_out_cents = 0),
  CHECK ((status = 'zerada') = (total_cents = 0)),
  CHECK ((status = 'paga') = (paid_at IS NOT NULL))
);
CREATE INDEX platform_invoices_status_idx ON platform_invoices(status, due_date);
CREATE TRIGGER platform_invoices_touch BEFORE UPDATE ON platform_invoices FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

CREATE TABLE order_platform_fees (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        uuid NOT NULL,
  store_id         uuid NOT NULL,
  order_id         uuid NOT NULL UNIQUE,                                -- uma taxa por pedido
  order_number     integer NOT NULL,
  month            date NOT NULL CHECK (extract(day FROM month) = 1),   -- mês da conclusão, no fuso da loja
  order_total_cents bigint NOT NULL CHECK (order_total_cents >= 0),
  base_cents       bigint NOT NULL CHECK (base_cents >= 0),
  fee_cents        bigint NOT NULL CHECK (fee_cents >= 0),
  profile_id       uuid REFERENCES commission_profiles(id),
  profile_snapshot jsonb NOT NULL,                                       -- o perfil como estava (mudar a taxa depois não altera)
  exempt_reason    text CHECK (exempt_reason IN ('cortesia', 'teste', 'sem_taxa')),
  invoice_id       uuid,
  created_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, tenant_id),
  CHECK (exempt_reason IS NULL OR fee_cents = 0),
  FOREIGN KEY (store_id, tenant_id) REFERENCES stores(id, tenant_id) ON DELETE CASCADE,
  FOREIGN KEY (order_id, tenant_id) REFERENCES orders(id, tenant_id) ON DELETE CASCADE,
  FOREIGN KEY (invoice_id, tenant_id) REFERENCES platform_invoices(id, tenant_id)
);
CREATE INDEX order_platform_fees_month_idx ON order_platform_fees(tenant_id, month);
CREATE INDEX order_platform_fees_open_idx ON order_platform_fees(month) WHERE invoice_id IS NULL;

-- Valores congelados: depois de gravada, a taxa só pode ganhar a fatura (invoice_id).
CREATE FUNCTION order_platform_fees_frozen() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.tenant_id, NEW.store_id, NEW.order_id, NEW.order_number, NEW.month, NEW.order_total_cents, NEW.base_cents, NEW.fee_cents, NEW.profile_snapshot, NEW.exempt_reason)
     IS DISTINCT FROM
     (OLD.tenant_id, OLD.store_id, OLD.order_id, OLD.order_number, OLD.month, OLD.order_total_cents, OLD.base_cents, OLD.fee_cents, OLD.profile_snapshot, OLD.exempt_reason) THEN
    RAISE EXCEPTION 'taxa do pedido é congelada';
  END IF;
  IF OLD.invoice_id IS NOT NULL AND NEW.invoice_id IS DISTINCT FROM OLD.invoice_id THEN
    RAISE EXCEPTION 'taxa já faturada';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER order_platform_fees_frozen BEFORE UPDATE ON order_platform_fees FOR EACH ROW EXECUTE FUNCTION order_platform_fees_frozen();

-- Estorno de uma taxa (inteira), com motivo. Vira crédito na próxima fatura fechada.
CREATE TABLE platform_fee_credits (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     uuid NOT NULL,
  fee_id        uuid NOT NULL UNIQUE,                                   -- no máximo um estorno por taxa
  amount_cents  bigint NOT NULL CHECK (amount_cents > 0),
  reason        text NOT NULL CHECK (length(reason) BETWEEN 3 AND 300),
  created_by    uuid NOT NULL REFERENCES users(id),
  invoice_id    uuid,                                                   -- fatura em que o crédito foi descontado
  created_at    timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (fee_id, tenant_id) REFERENCES order_platform_fees(id, tenant_id),
  FOREIGN KEY (invoice_id, tenant_id) REFERENCES platform_invoices(id, tenant_id)
);
CREATE INDEX platform_fee_credits_open_idx ON platform_fee_credits(tenant_id) WHERE invoice_id IS NULL;

-- RLS: a loja lê o que é dela. Taxa: a loja grava ao concluir o pedido (e só isso).
-- Fatura e crédito: só a plataforma grava.
ALTER TABLE order_platform_fees ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_platform_fees FORCE ROW LEVEL SECURITY;
CREATE POLICY ler ON order_platform_fees FOR SELECT USING (app_is_platform() OR tenant_id = app_tenant_id());
CREATE POLICY registrar ON order_platform_fees FOR INSERT WITH CHECK (app_is_platform() OR tenant_id = app_tenant_id());
CREATE POLICY plataforma ON order_platform_fees FOR ALL USING (app_is_platform()) WITH CHECK (app_is_platform());

ALTER TABLE platform_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform_invoices FORCE ROW LEVEL SECURITY;
CREATE POLICY ler ON platform_invoices FOR SELECT USING (app_is_platform() OR tenant_id = app_tenant_id());
CREATE POLICY plataforma ON platform_invoices FOR ALL USING (app_is_platform()) WITH CHECK (app_is_platform());

ALTER TABLE platform_fee_credits ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform_fee_credits FORCE ROW LEVEL SECURITY;
CREATE POLICY ler ON platform_fee_credits FOR SELECT USING (app_is_platform() OR tenant_id = app_tenant_id());
CREATE POLICY plataforma ON platform_fee_credits FOR ALL USING (app_is_platform()) WITH CHECK (app_is_platform());
