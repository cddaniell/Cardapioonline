-- Zonas de entrega desenhadas no mapa (raio a partir da loja ou área desenhada), cada uma com nome,
-- taxa, pedido mínimo e tempo. O cliente marca o endereço no mapa e o servidor descobre a zona.
-- Continuam na tabela delivery_areas (mesmo RLS, mesmas cópias no pedido); "bairro" é a lista de antes.

ALTER TABLE stores ADD COLUMN delivery_mode text NOT NULL DEFAULT 'bairros' CHECK (delivery_mode IN ('bairros', 'mapa'));

ALTER TABLE delivery_areas
  ADD COLUMN zone_kind text NOT NULL DEFAULT 'bairro' CHECK (zone_kind IN ('bairro', 'raio', 'poligono')),
  ADD COLUMN radius_m  integer CHECK (radius_m IS NULL OR radius_m BETWEEN 100 AND 50000),
  -- [[lat, lng], ...] com 3 a 80 pontos; a validação fina (faixas, formato) fica no servidor.
  ADD COLUMN polygon   jsonb CHECK (polygon IS NULL OR (jsonb_typeof(polygon) = 'array' AND jsonb_array_length(polygon) BETWEEN 3 AND 80)),
  -- Cor da zona no mapa (só visual).
  ADD COLUMN color     text CHECK (color IS NULL OR color ~ '^#[0-9a-f]{6}$'),
  ADD CONSTRAINT delivery_areas_raio CHECK ((zone_kind = 'raio') = (radius_m IS NOT NULL)),
  ADD CONSTRAINT delivery_areas_poligono CHECK ((zone_kind = 'poligono') = (polygon IS NOT NULL));
