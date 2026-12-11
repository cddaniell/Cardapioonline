-- Pizza com vários sabores: nova regra "fixo" (vale o preço da pizza escolhida primeiro; os outros sabores não mudam o valor).
ALTER TABLE stores DROP CONSTRAINT stores_pizza_price_rule_check;
ALTER TABLE stores ADD CONSTRAINT stores_pizza_price_rule_check CHECK (pizza_price_rule IN ('maior', 'media', 'fixo'));
