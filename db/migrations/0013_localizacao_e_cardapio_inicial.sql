-- Localização no mapa: da loja (configurada no painel) e do cliente (marcada no checkout, opcional).
-- Coordenadas em graus decimais (6 casas ≈ 10 cm). As duas juntas ou nenhuma.
-- stores.latitude/longitude já existiam (0001) sem uso; agora ganham as regras.
ALTER TABLE stores
  ADD CONSTRAINT stores_latitude_valida  CHECK (latitude BETWEEN -90 AND 90),
  ADD CONSTRAINT stores_longitude_valida CHECK (longitude BETWEEN -180 AND 180),
  ADD CONSTRAINT stores_localizacao_completa CHECK ((latitude IS NULL) = (longitude IS NULL));

ALTER TABLE orders
  ADD COLUMN customer_lat numeric(9,6) CHECK (customer_lat BETWEEN -90 AND 90),
  ADD COLUMN customer_lng numeric(9,6) CHECK (customer_lng BETWEEN -180 AND 180),
  ADD CONSTRAINT orders_localizacao_completa CHECK ((customer_lat IS NULL) = (customer_lng IS NULL)),
  ADD CONSTRAINT orders_localizacao_so_entrega CHECK (customer_lat IS NULL OR fulfillment = 'entrega');
