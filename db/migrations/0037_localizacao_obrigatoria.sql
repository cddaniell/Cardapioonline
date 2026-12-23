-- A loja pode exigir que o cliente marque a localização no mapa nos pedidos de entrega
-- (ajuda o entregador). No modo "zona no mapa" ela já é obrigatória; aqui vale também para bairros.
ALTER TABLE stores ADD COLUMN require_location boolean NOT NULL DEFAULT false;
