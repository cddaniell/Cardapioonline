-- Etapa 6: Pix online pelo Asaas, com a taxa da plataforma retida por split.
-- A loja conecta a PRÓPRIA conta Asaas (chave guardada criptografada); a cobrança é criada nessa conta
-- e o split manda a taxa para a carteira da plataforma (ASAAS_PLATFORM_WALLET_ID).

-- Pedido com Pix online espera o pagamento antes de chegar ao painel.
ALTER TABLE orders DROP CONSTRAINT orders_status_check;
ALTER TABLE orders ADD CONSTRAINT orders_status_check
  CHECK (status IN ('aguardando_pagamento', 'novo', 'confirmado', 'em_preparo', 'pronto', 'saiu_entrega', 'pronto_retirada', 'concluido', 'cancelado'));

-- Conta de recebimento da loja (uma por loja).
CREATE TABLE store_payment_accounts (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id          uuid NOT NULL,
  store_id           uuid NOT NULL UNIQUE,
  provider           text NOT NULL DEFAULT 'asaas' CHECK (provider IN ('asaas')),
  environment        text NOT NULL CHECK (environment IN ('sandbox', 'producao')),
  api_key_enc        text NOT NULL,                       -- AES-256-GCM (APP_ENCRYPTION_KEY)
  wallet_id          text NOT NULL CHECK (length(wallet_id) BETWEEN 1 AND 100),
  hook_id            uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(), -- parte do endereço do webhook
  webhook_token_hash text NOT NULL CHECK (webhook_token_hash ~ '^[0-9a-f]{64}$'), -- sha256 do token
  enabled            boolean NOT NULL DEFAULT true,
  connected_by       uuid REFERENCES users(id),
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, tenant_id),
  FOREIGN KEY (store_id, tenant_id) REFERENCES stores(id, tenant_id) ON DELETE CASCADE
);
CREATE INDEX store_payment_accounts_tenant_idx ON store_payment_accounts(tenant_id);
CREATE TRIGGER store_payment_accounts_touch BEFORE UPDATE ON store_payment_accounts FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

-- Cobrança Pix de um pedido (uma por pedido).
CREATE TABLE order_payments (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id            uuid NOT NULL,
  store_id             uuid NOT NULL,
  order_id             uuid NOT NULL UNIQUE,
  provider             text NOT NULL DEFAULT 'asaas' CHECK (provider IN ('asaas')),
  external_id          text UNIQUE CHECK (length(external_id) <= 100),
  status               text NOT NULL DEFAULT 'criando'
                       CHECK (status IN ('criando', 'pendente', 'pago', 'expirado', 'cancelado', 'estornado', 'falhou')),
  amount_cents         integer NOT NULL CHECK (amount_cents > 0),
  split_fee_cents      integer NOT NULL DEFAULT 0 CHECK (split_fee_cents >= 0 AND split_fee_cents <= amount_cents),
  pix_payload          text CHECK (length(pix_payload) <= 1000),
  pix_image            text CHECK (length(pix_image) <= 200000),
  expires_at           timestamptz NOT NULL,
  paid_at              timestamptz,
  refunded_at          timestamptz,
  failure              text CHECK (length(failure) <= 300),
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, tenant_id),
  CHECK ((status IN ('pago', 'estornado')) = (paid_at IS NOT NULL)),
  FOREIGN KEY (store_id, tenant_id) REFERENCES stores(id, tenant_id) ON DELETE CASCADE,
  FOREIGN KEY (order_id, tenant_id) REFERENCES orders(id, tenant_id) ON DELETE CASCADE
);
CREATE INDEX order_payments_store_idx ON order_payments(tenant_id, store_id, created_at DESC);
CREATE INDEX order_payments_pending_idx ON order_payments(store_id, expires_at) WHERE status IN ('criando', 'pendente');
CREATE TRIGGER order_payments_touch BEFORE UPDATE ON order_payments FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

-- Avisos recebidos do provedor: o mesmo aviso (id do evento) só é processado uma vez.
CREATE TABLE payment_events (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id   uuid NOT NULL,
  store_id    uuid NOT NULL,
  provider    text NOT NULL CHECK (provider IN ('asaas')),
  event_id    text NOT NULL CHECK (length(event_id) BETWEEN 1 AND 120),
  event_type  text NOT NULL CHECK (length(event_type) <= 60),
  external_id text CHECK (length(external_id) <= 100),
  result      text NOT NULL CHECK (length(result) <= 60),
  received_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, event_id),
  FOREIGN KEY (store_id, tenant_id) REFERENCES stores(id, tenant_id) ON DELETE CASCADE
);
CREATE INDEX payment_events_store_idx ON payment_events(tenant_id, store_id, received_at DESC);

-- Taxa retida no Pix (split): sai da fatura do mês.
ALTER TABLE order_platform_fees ADD COLUMN retained_cents integer NOT NULL DEFAULT 0 CHECK (retained_cents >= 0);

CREATE OR REPLACE FUNCTION order_platform_fees_frozen() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.tenant_id, NEW.store_id, NEW.order_id, NEW.order_number, NEW.month, NEW.order_total_cents, NEW.base_cents, NEW.fee_cents, NEW.profile_snapshot, NEW.exempt_reason, NEW.retained_cents)
     IS DISTINCT FROM
     (OLD.tenant_id, OLD.store_id, OLD.order_id, OLD.order_number, OLD.month, OLD.order_total_cents, OLD.base_cents, OLD.fee_cents, OLD.profile_snapshot, OLD.exempt_reason, OLD.retained_cents) THEN
    RAISE EXCEPTION 'taxa do pedido é congelada';
  END IF;
  IF OLD.invoice_id IS NOT NULL AND NEW.invoice_id IS DISTINCT FROM OLD.invoice_id THEN
    RAISE EXCEPTION 'taxa já faturada';
  END IF;
  RETURN NEW;
END $$;

-- RLS forçado: cada loja só vê as suas linhas.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['store_payment_accounts', 'order_payments', 'payment_events'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format($p$CREATE POLICY tenant_isolation ON %I
      USING (app_is_platform() OR tenant_id = app_tenant_id())
      WITH CHECK (app_is_platform() OR tenant_id = app_tenant_id())$p$, t);
  END LOOP;
END $$;
