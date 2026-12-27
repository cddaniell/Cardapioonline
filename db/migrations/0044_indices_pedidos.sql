-- Índices achados na simulação de noite cheia (15 lojas, 1 pedido por minuto). Só acrescenta índices.
--
-- Os índices antigos por pedido começam pelo tenant_id. O pedido online roda em escopo de plataforma
-- (o cliente não é usuário da loja), sem filtro de tenant, então o banco varria a tabela INTEIRA,
-- de todas as lojas, a cada pedido para baixar o estoque. Ficava mais lento a cada pedido gravado.
CREATE INDEX IF NOT EXISTS order_items_order_id_idx ON order_items (order_id);
CREATE INDEX IF NOT EXISTS order_item_options_item_id_idx ON order_item_options (order_item_id);
CREATE INDEX IF NOT EXISTS order_status_history_order_id_idx ON order_status_history (order_id, created_at);
CREATE INDEX IF NOT EXISTS stock_movements_order_id_idx ON stock_movements (order_id) WHERE order_id IS NOT NULL;

-- O painel de cada loja pergunta a cada poucos segundos "chegou pedido novo?" (pulse). Sem este índice
-- a consulta lia o histórico de status de todas as lojas.
CREATE INDEX IF NOT EXISTS order_status_history_novo_idx
  ON order_status_history (store_id, created_at DESC, id DESC) WHERE to_status = 'novo';
