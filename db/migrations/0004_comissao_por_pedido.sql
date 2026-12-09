-- Modelo de cobrança: percentual sobre os pedidos, no lugar de planos de mensalidade.
-- Todos os estabelecimentos têm todos os recursos. O que muda entre eles é o perfil de taxa.

CREATE TABLE commission_profiles (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name              text NOT NULL UNIQUE CHECK (length(name) BETWEEN 2 AND 60),
  description       text NOT NULL DEFAULT '',
  -- fixo: um percentual para todo pedido. faixas: o percentual depende do faturamento do mês (progressivo).
  mode              text NOT NULL CHECK (mode IN ('fixo', 'faixas')),
  -- subtotal: só produtos e adicionais. total: inclui taxa de entrega.
  base              text NOT NULL DEFAULT 'subtotal' CHECK (base IN ('subtotal', 'total')),
  rate_bps          integer CHECK (rate_bps BETWEEN 0 AND 10000),      -- 1 bp = 0,01%
  min_fee_cents     bigint CHECK (min_fee_cents >= 0),                 -- taxa mínima por pedido
  max_fee_cents     bigint CHECK (max_fee_cents >= 0),                 -- taxa máxima por pedido
  monthly_cap_cents bigint CHECK (monthly_cap_cents >= 0),             -- teto de taxas no mês
  is_default        boolean NOT NULL DEFAULT false,
  is_active         boolean NOT NULL DEFAULT true,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  CHECK (mode <> 'fixo' OR rate_bps IS NOT NULL),
  CHECK (min_fee_cents IS NULL OR max_fee_cents IS NULL OR min_fee_cents <= max_fee_cents),
  CHECK (NOT is_default OR is_active)
);
CREATE UNIQUE INDEX commission_profiles_one_default ON commission_profiles(is_default) WHERE is_default;
CREATE TRIGGER commission_profiles_touch BEFORE UPDATE ON commission_profiles FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

-- Faixas progressivas: "a partir de X faturados no mês, a parte excedente paga Y%".
CREATE TABLE commission_tiers (
  profile_id      uuid NOT NULL REFERENCES commission_profiles(id) ON DELETE CASCADE,
  starts_at_cents bigint NOT NULL CHECK (starts_at_cents >= 0),
  rate_bps        integer NOT NULL CHECK (rate_bps BETWEEN 0 AND 10000),
  PRIMARY KEY (profile_id, starts_at_cents)
);

-- Perfil de taxa de cada estabelecimento. NULL = perfil padrão da plataforma.
ALTER TABLE subscriptions ADD COLUMN commission_profile_id uuid REFERENCES commission_profiles(id);

-- Perfil padrão inicial. O percentual é um valor de partida, editável em /admin/comissoes.
INSERT INTO commission_profiles(name, description, mode, base, rate_bps, is_default)
VALUES ('Padrão', 'Percentual fixo sobre os produtos de cada pedido.', 'fixo', 'subtotal', 500, true);

-- Planos de mensalidade retirados: um único pacote interno com todos os recursos, sem limites.
INSERT INTO plans(code, name, description, monthly_price_cents, is_public, sort_order)
VALUES ('completo', 'Completo', 'Todos os recursos. Cobrança por percentual dos pedidos.', 0, false, 0);
INSERT INTO plan_features(plan_id, feature_key, enabled, limit_value)
SELECT p.id, f.feature_key, true, NULL FROM plans p
CROSS JOIN (SELECT DISTINCT feature_key FROM plan_features) f
WHERE p.code = 'completo';

UPDATE subscriptions SET plan_id = (SELECT id FROM plans WHERE code = 'completo');
DELETE FROM plans WHERE code <> 'completo';
