CREATE TABLE marketing_coupons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  store_id uuid NOT NULL,
  code text NOT NULL CHECK (code ~ '^[A-Z0-9_-]{3,24}$'),
  discount_cents integer NOT NULL CHECK (discount_cents > 0),
  min_subtotal_cents integer NOT NULL CHECK (min_subtotal_cents > 0),
  max_uses integer NOT NULL CHECK (max_uses BETWEEN 1 AND 100000),
  expires_at timestamptz,
  enabled boolean NOT NULL DEFAULT true,
  UNIQUE (store_id, code),
  UNIQUE (id, tenant_id),
  FOREIGN KEY (store_id, tenant_id) REFERENCES stores(id, tenant_id) ON DELETE CASCADE
);

CREATE TABLE coupon_orders (
  tenant_id uuid NOT NULL,
  store_id uuid NOT NULL,
  coupon_id uuid NOT NULL,
  order_id uuid PRIMARY KEY,
  discount_cents integer NOT NULL CHECK (discount_cents > 0),
  FOREIGN KEY (store_id, tenant_id) REFERENCES stores(id, tenant_id) ON DELETE CASCADE,
  FOREIGN KEY (order_id, tenant_id) REFERENCES orders(id, tenant_id) ON DELETE CASCADE,
  FOREIGN KEY (coupon_id, tenant_id) REFERENCES marketing_coupons(id, tenant_id)
);
CREATE INDEX marketing_coupons_tenant_idx ON marketing_coupons(tenant_id, store_id);
CREATE INDEX coupon_orders_tenant_idx ON coupon_orders(tenant_id, coupon_id);

ALTER TABLE marketing_coupons ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketing_coupons FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON marketing_coupons
  USING (app_is_platform() OR tenant_id = app_tenant_id())
  WITH CHECK (app_is_platform() OR tenant_id = app_tenant_id());

ALTER TABLE coupon_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE coupon_orders FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON coupon_orders FOR SELECT
  USING (app_is_platform() OR tenant_id = app_tenant_id());
CREATE POLICY coupon_orders_insert ON coupon_orders FOR INSERT
  WITH CHECK (app_is_platform() OR tenant_id = app_tenant_id());
