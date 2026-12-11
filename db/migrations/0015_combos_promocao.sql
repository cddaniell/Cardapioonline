-- Cardápio completo para lanchonete: combos montados com produtos do cardápio e preço promocional ("de/por").
-- Nenhuma tabela nova: as etapas do combo são grupos de opções do próprio combo, e cada opção aponta para um produto.

ALTER TABLE products
  ADD COLUMN kind text NOT NULL DEFAULT 'produto' CHECK (kind IN ('produto', 'combo')),
  -- Preço "de" (riscado). Só faz sentido maior que o preço atual; a regra fica no servidor.
  ADD COLUMN compare_at_cents integer CHECK (compare_at_cents IS NULL OR compare_at_cents BETWEEN 1 AND 10000000);

-- Etapa de combo ("Escolha o lanche", "Escolha a bebida"): grupo que pertence a um combo e não aparece em Adicionais.
ALTER TABLE option_groups
  ADD COLUMN owner_product_id uuid,
  ADD CONSTRAINT option_groups_owner_fk FOREIGN KEY (owner_product_id, tenant_id) REFERENCES products(id, tenant_id) ON DELETE CASCADE;
CREATE INDEX option_groups_owner_idx ON option_groups(tenant_id, owner_product_id) WHERE owner_product_id IS NOT NULL;

-- Opção que é um produto do cardápio: nome e disponibilidade seguem o produto; o preço da opção é o valor a mais.
ALTER TABLE option_items
  ADD COLUMN product_id uuid,
  ADD CONSTRAINT option_items_product_fk FOREIGN KEY (product_id, tenant_id) REFERENCES products(id, tenant_id) ON DELETE CASCADE;
CREATE INDEX option_items_product_idx ON option_items(tenant_id, product_id) WHERE product_id IS NOT NULL;
