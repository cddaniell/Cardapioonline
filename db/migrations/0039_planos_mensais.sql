-- Planos mensais (Essencial, Pro, Premium) no lugar da taxa por pedido.
-- A assinatura passa a guardar o plano, quando a loja assinou (o teste grátis de 14 dias começa aí)
-- e os dados para a cobrança. As faturas passam a ser da mensalidade do plano.
-- Nada é apagado: as tabelas da taxa antiga ficam como histórico (vazias em produção).

ALTER TABLE subscriptions
  ADD COLUMN plan_code text CHECK (plan_code IN ('essencial', 'profissional', 'rede')),
  ADD COLUMN subscribed_at timestamptz,
  ADD COLUMN billing_name text CHECK (char_length(billing_name) BETWEEN 2 AND 120),
  ADD COLUMN billing_document text CHECK (billing_document ~ '^([0-9]{11}|[0-9]{14})$');

ALTER TABLE platform_invoices
  ADD COLUMN plan_code text CHECK (plan_code IN ('essencial', 'profissional', 'rede')),
  ADD COLUMN billable_days smallint CHECK (billable_days BETWEEN 0 AND 31),
  ADD COLUMN days_in_month smallint CHECK (days_in_month BETWEEN 28 AND 31);

-- Contagem de pedidos online concluídos por loja no mês (limite do plano).
CREATE INDEX IF NOT EXISTS orders_tenant_online_created_idx ON orders(tenant_id, created_at) WHERE channel = 'online' AND NOT is_test;

-- Sem taxa por pedido: pedidos novos (de qualquer canal) já nascem sem comissão.
ALTER TABLE orders ALTER COLUMN commission_enabled SET DEFAULT false;

-- Teste grátis uma vez por CPF/CNPJ: busca rápida do documento entre as assinaturas confirmadas.
CREATE INDEX IF NOT EXISTS subscriptions_billing_document_idx ON subscriptions (billing_document) WHERE subscribed_at IS NOT NULL;
