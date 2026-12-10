-- Etapa 1: cadastro do cardápio.
-- Todas as tabelas têm tenant_id + store_id, FK composta (store_id, tenant_id) e RLS forçado.
-- Vínculos entre tabelas do cardápio também são compostos (id, tenant_id): uma loja nunca
-- consegue apontar para a categoria, o grupo ou a foto de outra.
-- Dinheiro em centavos inteiros. Nada é apagado de verdade: produtos e grupos são arquivados.

-- Regra do meio a meio da pizzaria: cobra o sabor mais caro ou a média dos sabores.
ALTER TABLE stores ADD COLUMN pizza_price_rule text NOT NULL DEFAULT 'maior' CHECK (pizza_price_rule IN ('maior', 'media'));

-- Fotos ---------------------------------------------------------------------------------
-- Cada foto tem duas versões WebP sem metadados: grande (até 1200 px) e pequena (até 400 px).
-- storage = 'db': bytes em media_blobs (padrão enquanto o storage S3/R2 não estiver configurado).
-- storage = 's3': bytes no bucket (Cloudflare R2), em pasta por tenant.
CREATE TABLE media_files (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid NOT NULL,
  store_id    uuid NOT NULL,
  storage     text NOT NULL CHECK (storage IN ('db', 's3')),
  key_large   text NOT NULL UNIQUE,
  key_small   text NOT NULL UNIQUE,
  width       integer NOT NULL CHECK (width > 0),
  height      integer NOT NULL CHECK (height > 0),
  bytes       integer NOT NULL CHECK (bytes > 0),
  created_by  uuid REFERENCES users(id),
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, tenant_id),
  FOREIGN KEY (store_id, tenant_id) REFERENCES stores(id, tenant_id) ON DELETE CASCADE
);
CREATE INDEX media_files_tenant_idx ON media_files(tenant_id, store_id);

CREATE TABLE media_blobs (
  key          text PRIMARY KEY,
  tenant_id    uuid NOT NULL,
  store_id     uuid NOT NULL,
  content_type text NOT NULL CHECK (content_type = 'image/webp'),
  data         bytea NOT NULL,
  FOREIGN KEY (store_id, tenant_id) REFERENCES stores(id, tenant_id) ON DELETE CASCADE
);
CREATE INDEX media_blobs_tenant_idx ON media_blobs(tenant_id, store_id);

-- Categorias ------------------------------------------------------------------------------
CREATE TABLE menu_categories (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         uuid NOT NULL,
  store_id          uuid NOT NULL,
  name              text NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
  description       text NOT NULL DEFAULT '' CHECK (length(description) <= 200),
  kind              text NOT NULL DEFAULT 'normal' CHECK (kind IN ('normal', 'pizza')),
  pizza_max_flavors smallint NOT NULL DEFAULT 2 CHECK (pizza_max_flavors BETWEEN 1 AND 4),
  position          integer NOT NULL DEFAULT 0,
  is_visible        boolean NOT NULL DEFAULT true,
  archived_at       timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, tenant_id),
  FOREIGN KEY (store_id, tenant_id) REFERENCES stores(id, tenant_id) ON DELETE CASCADE
);
CREATE INDEX menu_categories_store_idx ON menu_categories(tenant_id, store_id, position);

-- Produtos --------------------------------------------------------------------------------
-- price_cents vale quando o produto não tem tamanhos. Com tamanhos, vale o preço de cada tamanho.
CREATE TABLE products (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    uuid NOT NULL,
  store_id     uuid NOT NULL,
  category_id  uuid NOT NULL,
  name         text NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  description  text NOT NULL DEFAULT '' CHECK (length(description) <= 500),
  price_cents  integer NOT NULL DEFAULT 0 CHECK (price_cents BETWEEN 0 AND 10000000),
  image_id     uuid,
  position     integer NOT NULL DEFAULT 0,
  is_featured  boolean NOT NULL DEFAULT false,
  is_available boolean NOT NULL DEFAULT true,
  archived_at  timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, tenant_id),
  FOREIGN KEY (store_id, tenant_id) REFERENCES stores(id, tenant_id) ON DELETE CASCADE,
  FOREIGN KEY (category_id, tenant_id) REFERENCES menu_categories(id, tenant_id),
  FOREIGN KEY (image_id, tenant_id) REFERENCES media_files(id, tenant_id)
);
CREATE INDEX products_store_idx ON products(tenant_id, store_id, category_id, position);

CREATE TABLE product_sizes (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid NOT NULL,
  store_id    uuid NOT NULL,
  product_id  uuid NOT NULL,
  name        text NOT NULL CHECK (length(name) BETWEEN 1 AND 40),
  price_cents integer NOT NULL CHECK (price_cents BETWEEN 0 AND 10000000),
  position    integer NOT NULL DEFAULT 0,
  UNIQUE (id, tenant_id),
  UNIQUE (product_id, name),
  FOREIGN KEY (store_id, tenant_id) REFERENCES stores(id, tenant_id) ON DELETE CASCADE,
  FOREIGN KEY (product_id, tenant_id) REFERENCES products(id, tenant_id) ON DELETE CASCADE
);
CREATE INDEX product_sizes_product_idx ON product_sizes(tenant_id, product_id, position);

-- Adicionais (grupos reutilizáveis) ---------------------------------------------------------
-- Ex.: "Escolha o ponto" (mín. 1, máx. 1) e "Extras" (mín. 0, máx. 5).
CREATE TABLE option_groups (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid NOT NULL,
  store_id    uuid NOT NULL,
  name        text NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
  min_choices smallint NOT NULL DEFAULT 0 CHECK (min_choices BETWEEN 0 AND 20),
  max_choices smallint NOT NULL DEFAULT 1 CHECK (max_choices BETWEEN 1 AND 20),
  archived_at timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CHECK (min_choices <= max_choices),
  UNIQUE (id, tenant_id),
  FOREIGN KEY (store_id, tenant_id) REFERENCES stores(id, tenant_id) ON DELETE CASCADE
);
CREATE INDEX option_groups_store_idx ON option_groups(tenant_id, store_id);

CREATE TABLE option_items (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    uuid NOT NULL,
  store_id     uuid NOT NULL,
  group_id     uuid NOT NULL,
  name         text NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
  price_cents  integer NOT NULL DEFAULT 0 CHECK (price_cents BETWEEN 0 AND 1000000),
  position     integer NOT NULL DEFAULT 0,
  is_available boolean NOT NULL DEFAULT true,
  archived_at  timestamptz,
  UNIQUE (id, tenant_id),
  FOREIGN KEY (store_id, tenant_id) REFERENCES stores(id, tenant_id) ON DELETE CASCADE,
  FOREIGN KEY (group_id, tenant_id) REFERENCES option_groups(id, tenant_id) ON DELETE CASCADE
);
CREATE INDEX option_items_group_idx ON option_items(tenant_id, group_id, position);

CREATE TABLE product_option_groups (
  tenant_id  uuid NOT NULL,
  store_id   uuid NOT NULL,
  product_id uuid NOT NULL,
  group_id   uuid NOT NULL,
  position   integer NOT NULL DEFAULT 0,
  PRIMARY KEY (product_id, group_id),
  FOREIGN KEY (store_id, tenant_id) REFERENCES stores(id, tenant_id) ON DELETE CASCADE,
  FOREIGN KEY (product_id, tenant_id) REFERENCES products(id, tenant_id) ON DELETE CASCADE,
  FOREIGN KEY (group_id, tenant_id) REFERENCES option_groups(id, tenant_id) ON DELETE CASCADE
);
CREATE INDEX product_option_groups_tenant_idx ON product_option_groups(tenant_id, group_id);

-- updated_at automático
CREATE TRIGGER menu_categories_touch BEFORE UPDATE ON menu_categories FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE TRIGGER products_touch BEFORE UPDATE ON products FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE TRIGGER option_groups_touch BEFORE UPDATE ON option_groups FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

-- Isolamento por tenant -----------------------------------------------------------------------
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['media_files','media_blobs','menu_categories','products','product_sizes','option_groups','option_items','product_option_groups'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format($p$CREATE POLICY tenant_isolation ON %I
      USING (app_is_platform() OR tenant_id = app_tenant_id())
      WITH CHECK (app_is_platform() OR tenant_id = app_tenant_id())$p$, t);
  END LOOP;
END $$;
