-- Etapa 2: vitrine, horários e entrega.
-- Novas tabelas seguem o padrão: tenant_id + store_id, FK composta (store_id, tenant_id), índice e RLS forçado.

-- Loja -------------------------------------------------------------------------------------
ALTER TABLE stores
  -- Fuso da loja (lista fechada de fusos do Brasil, conferida também na aplicação).
  ADD COLUMN timezone text NOT NULL DEFAULT 'America/Sao_Paulo'
    CHECK (timezone IN ('America/Sao_Paulo','America/Manaus','America/Cuiaba','America/Campo_Grande','America/Porto_Velho',
      'America/Boa_Vista','America/Rio_Branco','America/Noronha','America/Belem','America/Fortaleza','America/Recife',
      'America/Maceio','America/Bahia','America/Araguaina')),
  ADD COLUMN logo_image_id  uuid,
  ADD COLUMN cover_image_id uuid,
  -- Pausa manual de pedidos. paused_until NULL = até a loja reabrir manualmente.
  ADD COLUMN orders_paused  boolean NOT NULL DEFAULT false,
  ADD COLUMN paused_until   timestamptz,
  -- Como o cliente recebe e paga.
  ADD COLUMN accepts_delivery boolean NOT NULL DEFAULT true,
  ADD COLUMN accepts_pickup   boolean NOT NULL DEFAULT true,
  ADD COLUMN pickup_eta_minutes integer NOT NULL DEFAULT 20 CHECK (pickup_eta_minutes BETWEEN 5 AND 240),
  ADD COLUMN pay_cash boolean NOT NULL DEFAULT true,
  ADD COLUMN pay_card boolean NOT NULL DEFAULT true,
  ADD COLUMN pay_pix  boolean NOT NULL DEFAULT true,
  ADD CONSTRAINT stores_some_fulfillment CHECK (accepts_delivery OR accepts_pickup),
  ADD CONSTRAINT stores_some_payment CHECK (pay_cash OR pay_card OR pay_pix),
  -- Logo e capa só podem ser fotos do mesmo tenant.
  ADD CONSTRAINT stores_logo_fk  FOREIGN KEY (logo_image_id, tenant_id)  REFERENCES media_files(id, tenant_id),
  ADD CONSTRAINT stores_cover_fk FOREIGN KEY (cover_image_id, tenant_id) REFERENCES media_files(id, tenant_id);

-- Horários: um turno por linha; vários turnos no mesmo dia; fechar <= abrir significa "fecha no dia seguinte".
ALTER TABLE business_hours ADD COLUMN position smallint NOT NULL DEFAULT 0;

-- Datas especiais: substituem o horário da semana naquele dia (feriado fechado ou horário próprio).
CREATE TABLE special_days (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  uuid NOT NULL,
  store_id   uuid NOT NULL,
  day        date NOT NULL,
  closed     boolean NOT NULL DEFAULT true,
  opens_at   time,
  closes_at  time,
  note       text NOT NULL DEFAULT '' CHECK (length(note) <= 80),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (store_id, day),
  CHECK (closed OR (opens_at IS NOT NULL AND closes_at IS NOT NULL)),
  FOREIGN KEY (store_id, tenant_id) REFERENCES stores(id, tenant_id) ON DELETE CASCADE
);
CREATE INDEX special_days_store_idx ON special_days(tenant_id, store_id, day);

-- Bairros atendidos na entrega, cada um com taxa, pedido mínimo e tempo estimado.
CREATE TABLE delivery_areas (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       uuid NOT NULL,
  store_id        uuid NOT NULL,
  name            text NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  fee_cents       integer NOT NULL CHECK (fee_cents BETWEEN 0 AND 100000),
  min_order_cents integer NOT NULL DEFAULT 0 CHECK (min_order_cents BETWEEN 0 AND 1000000),
  eta_minutes     integer NOT NULL CHECK (eta_minutes BETWEEN 5 AND 240),
  is_active       boolean NOT NULL DEFAULT true,
  position        integer NOT NULL DEFAULT 0,
  archived_at     timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, tenant_id),
  FOREIGN KEY (store_id, tenant_id) REFERENCES stores(id, tenant_id) ON DELETE CASCADE
);
CREATE INDEX delivery_areas_store_idx ON delivery_areas(tenant_id, store_id, position);
-- Nome de bairro não se repete entre os ativos da mesma loja (sem diferenciar maiúsculas).
CREATE UNIQUE INDEX delivery_areas_name_uq ON delivery_areas(store_id, lower(name)) WHERE archived_at IS NULL;
CREATE TRIGGER delivery_areas_touch BEFORE UPDATE ON delivery_areas FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['special_days','delivery_areas'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format($p$CREATE POLICY tenant_isolation ON %I
      USING (app_is_platform() OR tenant_id = app_tenant_id())
      WITH CHECK (app_is_platform() OR tenant_id = app_tenant_id())$p$, t);
  END LOOP;
END $$;
