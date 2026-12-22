-- A política é definida na criação. Pedidos anteriores mantêm a regra original.
ALTER TABLE orders ADD COLUMN commission_enabled boolean NOT NULL DEFAULT true;
