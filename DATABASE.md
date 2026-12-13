# Banco de dados

PostgreSQL 16+. Migrations em `db/migrations`, aplicadas em ordem por `npm run db:migrate` (cada arquivo em uma transação, com trava para evitar execução simultânea). Nunca editar uma migration já aplicada: crie outra.

## Convenções

- Chaves `uuid` (`gen_random_uuid()`); `audit_logs` usa `bigint` sequencial.
- Datas `timestamptz` (gravadas em UTC; exibidas em `America/Sao_Paulo`).
- Dinheiro em **centavos** (`bigint`). Nunca `float`.
- `created_at`/`updated_at` em todas as tabelas mutáveis (trigger `touch_updated_at`).
- Soft delete (`deleted_at`) em tenants e lojas.
- Toda tabela privada tem `tenant_id` com RLS forçado. FK composta `(store_id, tenant_id)` para tabelas ligadas a loja.
- Pedidos (fase 2) guardam **cópia** de nome, preço e complementos no momento da compra.
- Operações com efeito financeiro ou de estoque usam chave de idempotência e transação.

## Implementado (fase 1)

```mermaid
erDiagram
  users ||--o{ sessions : possui
  users ||--o{ auth_tokens : recebe
  users ||--o{ tenant_memberships : participa
  tenants ||--o{ tenant_memberships : tem
  roles ||--o{ tenant_memberships : define
  roles ||--o{ role_permissions : concede
  permissions ||--o{ role_permissions : ""
  tenants ||--o{ stores : possui
  stores ||--o{ business_hours : funciona
  tenants ||--o{ subscriptions : assina
  plans ||--o{ subscriptions : ""
  plans ||--o{ plan_features : libera
  tenants ||--o{ audit_logs : registra
  users ||--o{ audit_logs : executa

  users { uuid id PK; citext email UK; text password_hash; text platform_role; text mfa_secret "cifrado"; timestamptz email_verified_at }
  sessions { uuid id PK; bytea token_hash UK; bool mfa_verified; uuid active_tenant_id; timestamptz expires_at }
  tenants { uuid id PK; text name; text status; text document }
  stores { uuid id PK; uuid tenant_id FK; citext slug UK; bool is_published; text whatsapp }
  business_hours { uuid id PK; uuid tenant_id; uuid store_id "FK composta" }
  tenant_memberships { uuid id PK; uuid tenant_id FK; uuid user_id FK; uuid role_id FK; text status }
  roles { uuid id PK; uuid tenant_id "NULL = sistema"; text key }
  plans { uuid id PK; text code UK; bigint monthly_price_cents }
  plan_features { uuid plan_id PK; text feature_key PK; bool enabled; int limit_value }
  subscriptions { uuid id PK; uuid tenant_id FK; uuid plan_id FK; text status; timestamptz current_period_end }
  audit_logs { bigint id PK; uuid tenant_id; uuid actor_user_id; text action; jsonb metadata }
```

Também: `rate_limits`, `platform_settings`, `schema_migrations`.

### Cobrança por percentual (migration 0004)

```mermaid
erDiagram
  commission_profiles ||--o{ commission_tiers : "faixas"
  commission_profiles ||--o{ subscriptions : "NULL = padrão"
  commission_profiles { uuid id PK; text name UK; text mode "fixo | faixas"; text base "subtotal | total"; int rate_bps; bigint min_fee_cents; bigint max_fee_cents; bigint monthly_cap_cents; bool is_default "único" }
  commission_tiers { uuid profile_id PK; bigint starts_at_cents PK; int rate_bps }
```

Percentuais em **basis points** (1 bp = 0,01%; 5% = 500). `plans` ficou só com o pacote interno `completo` (todos os recursos); os planos de mensalidade foram removidos. `subscriptions` passou a ser o registro de cobrança do estabelecimento (status e perfil de taxa).

### Monitoramento de erros (migration 0005)

`app_errors`: um registro por tipo de erro (`fingerprint` único = origem + rota + tipo + mensagem limpa), com `occurrences`, `first_seen`, `last_seen` e `resolved_at`. Sem `tenant_id`: é dado da plataforma, com RLS `platform_only` (o escopo de tenant não lê nem grava). Mensagens e rotas são limpas antes de gravar (`src/server/monitoring.ts`).

### Cardápio (migration 0006)

```mermaid
erDiagram
  stores ||--o{ menu_categories : ""
  menu_categories ||--o{ products : ""
  products ||--o{ product_sizes : "tamanhos"
  products ||--o{ product_option_groups : ""
  option_groups ||--o{ product_option_groups : "reutilizável"
  option_groups ||--o{ option_items : "opções"
  media_files ||--o{ products : "foto"
  media_files ||--|{ media_blobs : "bytes (driver db)"
```

- Todas com `tenant_id`, `store_id`, FK composta `(store_id, tenant_id)`, índice e RLS `ENABLE` + `FORCE`. Vínculos internos também compostos (`(category_id, tenant_id)`, `(group_id, tenant_id)`, `(image_id, tenant_id)`): uma loja não aponta para dados de outra.
- `menu_categories.kind` = `normal` | `pizza` (+ `pizza_max_flavors`); `stores.pizza_price_rule` = `maior` | `media`.
- `products.price_cents` vale quando não há `product_sizes`.
- `archived_at` em categorias, produtos, grupos e opções: nada é apagado.
- `media_files.storage` = `db` (bytes em `media_blobs`) ou `s3` (R2). Chaves internas `t/<tenant_id>/<uuid>-g.webp` (banco) ou `m/<uuid>-g.webp` (R2); endereço público `/midia/<uuid>-g.webp`, sem o tenant.

### Vitrine, horários e entrega (migration 0007)

- `stores`: `timezone` (14 fusos do Brasil), `logo_image_id` e `cover_image_id` (FK composta para `media_files`), `orders_paused` + `paused_until`, `accepts_delivery`, `accepts_pickup` (pelo menos um), `pickup_eta_minutes`, `pay_cash`, `pay_card`, `pay_pix` (pelo menos um).
- `business_hours`: um turno por linha (+ `position`). `closes_at <= opens_at` = fecha no dia seguinte; `00:00`–`00:00` = 24 horas.
- `special_days` (`day` único por loja): `closed` ou `opens_at`/`closes_at`; substitui o horário da semana naquele dia.
- `delivery_areas`: bairro, `fee_cents`, `min_order_cents`, `eta_minutes`, `is_active`, `archived_at` (bairro removido é arquivado); nome único entre os ativos da loja.
- As duas tabelas novas têm `tenant_id`, `store_id`, FK composta, índice e RLS `ENABLE` + `FORCE`.

### Pedidos (migration 0008)

```mermaid
erDiagram
  stores ||--o{ orders : "número sequencial (order_seq)"
  orders ||--o{ order_items : "cópia de nome e preço"
  order_items ||--o{ order_item_options : "cópia"
  orders ||--o{ order_status_history : ""
  delivery_areas ||--o{ orders : "bairro (cópia do nome)"
```

- `orders`: `number` único por loja; `channel` (`online` | `balcao` | `mesa`); `status`; `fulfillment` (`entrega` | `retirada`); dados do cliente e endereço; `payment_method` e `change_for_cents`; `subtotal_cents + delivery_fee_cents = total_cents` (CHECK); `idempotency_key` única por loja + `request_hash`.
- `order_items.line_total_cents = unit_price_cents * quantity` (CHECK); `unit_price_cents` já inclui os adicionais.
- Todas com `tenant_id`, `store_id`, FK composta, índice e RLS `ENABLE` + `FORCE`.
- Etapa 4 (sem migration nova): o painel muda `status` com a linha travada (`FOR UPDATE`) e conferência da situação vista; cada mudança grava `order_status_history` (com `actor_user_id` e `reason` no cancelamento) e `audit_logs` (`pedido.status_alterado`, `pedido.cancelado`, sem texto livre). `orders_status_idx` (parcial, pedidos abertos) atende a lista e o aviso.

### Taxas e faturas (migration 0009)

```mermaid
erDiagram
  orders ||--o| order_platform_fees : "uma taxa por pedido (na conclusão)"
  platform_invoices ||--o{ order_platform_fees : "fatura do mês"
  order_platform_fees ||--o| platform_fee_credits : "estorno"
  platform_invoices ||--o{ platform_fee_credits : "crédito descontado"
  tenants ||--o{ platform_invoices : "uma por mês"
```

- `order_platform_fees`: `order_id` único; `month` (1º dia, fuso da loja); `base_cents`, `fee_cents`, `profile_snapshot` (cópia do perfil), `exempt_reason` (`cortesia` | `teste` | `sem_taxa`, com taxa zero). Trigger `order_platform_fees_frozen`: só `invoice_id` pode mudar, e uma vez só.
- `platform_invoices`: única por (`tenant_id`, `month`); `total_cents − carry_out_cents = fees_cents − credits_cents` (CHECK); `status` `a_pagar` | `paga` | `zerada` coerente com valor e `paid_at` (CHECK).
- `platform_fee_credits`: no máximo um por taxa; `invoice_id` preenchido quando o crédito é descontado.
- RLS forçado nas três: a loja **lê** as suas; a loja só **insere** taxa (ao concluir o pedido); faturas e créditos só a plataforma grava.
- Trava: `pg_advisory_xact_lock(hashtext('taxa:' || tenant_id))` no cálculo da taxa e no fechamento.

### Primeiras lojas (migration 0010)

- `orders.is_test`: pedido de teste criado pelo painel. CHECK `orders_test_customer`: com `is_test`, o telefone é sempre `00000000000`. Não gera taxa (`changeStatus` não chama `freezeOrderFee`) e fica fora do resumo do dia, dos mais vendidos, dos alertas de taxa e do funil.
- `stores.is_demo` (índice parcial): loja de demonstração, ligada pelo superadmin. Mostra o cardápio, recusa pedidos (`placeOrder`), não é indexada e fica fora do funil. Não cria dados: usa a loja que já existe.
- `privacy_requests`: pedido do titular (`acesso` | `exclusao`) com `protocol` único (8 caracteres), nome, telefone, mensagem, `status` (`pendente` | `atendido` | `recusado`, coerente com `resolved_at` por CHECK), `orders_affected`, `resolved_by`. `tenant_id` + FK composta para `stores`, índices por loja e pendentes, RLS forçado (`tenant_isolation`).
- Exclusão = anonimização: nos pedidos daquele telefone, nome vira `Cliente removido`, telefone `0000000000`, rua `removido`/número `-` (entrega), complemento, referência e observações (do pedido e dos itens) apagados. Valores, itens e taxa ficam. A própria solicitação também perde nome, telefone e mensagem.

### Pix online (migration 0011)

- `orders.status` aceita `aguardando_pagamento`: pedido com Pix online ainda não pago. Fica fora da lista "em andamento", do aviso de pedido novo, das vendas e do funil até o pagamento; aí vai para `novo` (com histórico "Pix confirmado").
- `store_payment_accounts`: uma conta Asaas por loja (`store_id` único). `api_key_enc` (chave criptografada com `APP_ENCRYPTION_KEY`), `wallet_id`, `environment` (`sandbox` | `producao`), `hook_id` (uuid único, vai na URL do aviso) e `webhook_token_hash` (só o SHA-256 do token), `enabled`, `connected_by`. `tenant_id` + FK composta, RLS forçado.
- `order_payments`: uma cobrança por pedido (`order_id` e `external_id` únicos). `status` `criando` | `pendente` | `pago` | `expirado` | `cancelado` | `estornado` | `falhou` (CHECK: `pago`/`estornado` exigem `paid_at`), `amount_cents`, `split_fee_cents` (taxa prevista enviada no split), `pix_payload` (copia e cola), `pix_image` (QR em base64), `expires_at` (30 min), `paid_at`, `refunded_at`, `failure`. O CPF de quem paga **não** é gravado: vai só para o Asaas. Índice das pendentes por vencimento; RLS forçado.
- `payment_events`: cada aviso recebido, com `UNIQUE (provider, event_id)` — o mesmo aviso nunca é processado duas vezes. Guarda tipo, cobrança e resultado (`aplicado`, `sem_mudanca`, `ignorado`, `cobranca_desconhecida`). RLS forçado.
- `order_platform_fees.retained_cents`: taxa já recebida pela plataforma no split do Pix. Entra no congelamento (trigger recriado) e vira crédito no fechamento da fatura (`invoiceTotals` em `src/lib/billing.ts`).

### Painel do administrador (migration 0012)

- `sessions.support_tenant_id`, `support_until`, `support_reason`: modo suporte (superadmin com MFA age como proprietário de um estabelecimento até `support_until`, 60 min). CHECK `sessions_support_consistente`. Entrada e saída ficam em `audit_logs` (`suporte.entrou_no_painel` / `suporte.saiu_do_painel`), com o próprio admin como autor.

### Localização e cardápio inicial (migration 0013)

- `stores.latitude`/`longitude` (já existiam desde a 0001, sem uso) ganham CHECK de faixa e `stores_localizacao_completa` (as duas ou nenhuma). Aparecem na vitrine como "Como chegar" e centralizam o mapa do cliente.
- `orders.customer_lat`/`customer_lng`: ponto marcado pelo cliente no checkout (opcional). CHECK de faixa, `orders_localizacao_completa` e `orders_localizacao_so_entrega` (retirada não guarda ponto).
- Cardápio inicial (`seedStarterMenu` em `src/server/tenants/service.ts`): toda loja criada pelo cadastro ganha Lanches (X-Burguer, R$ 25,00), Bebidas (Refrigerante lata 350 ml, R$ 6,00) e o setor de entrega Centro (R$ 5,00, 40 min). Linhas comuns, editáveis e apagáveis.

### PDV, mesas e funcionários (migration 0014)

- `orders.customer_phone` passa a aceitar nulo; CHECK `orders_telefone_online` exige telefone no canal online.
- `stores.tables_enabled` (padrão desligado): botão de ligar e desligar mesas e comandas.
- `store_tables` (`tenant_id`, `store_id`, `name`, `position`, `archived_at`): mesas da loja, com RLS (ENABLE + FORCE), FK composta com o tenant e nome único entre as ativas. Lojas existentes e novas ganham Mesa 1 a Mesa 10.
- `orders.table_id`, `tab_open`, `created_by`: comanda é um pedido do canal `mesa` com `tab_open = true` (status `confirmado`). CHECKs `orders_mesa_tem_mesa` e `orders_comanda_aberta`; índice único `orders_uma_comanda_por_mesa` garante uma comanda aberta por mesa.
- Papel entregador ganha `entregas.gerenciar` e `pedidos.atualizar_status`.

### Combos e promoção (migration 0015)

- `products.kind` (`produto` ou `combo`) e `products.compare_at_cents` (preço "de", riscado; maior que o preço, regra no servidor).
- `option_groups.owner_product_id`: etapa que pertence a um combo. Não aparece em Adicionais e não pode ser ligada a outro produto. Ao salvar o combo as etapas antigas são arquivadas.
- `option_items.product_id`: opção que é um produto do cardápio. Nome e disponibilidade seguem o produto; `price_cents` é o valor a mais. O pedido guarda a cópia do nome e do preço, como em qualquer adicional.
- Sem tabela nova: o RLS das tabelas existentes vale para tudo.

### Zonas de entrega (migration 0016)

- `stores.delivery_mode`: `bairros` (cliente escolhe o bairro numa lista) ou `mapa` (a taxa sai da zona onde cai o ponto marcado).
- `delivery_areas.zone_kind`: `bairro` (como antes), `raio` (círculo a partir da localização da loja, `radius_m` de 100 a 50.000) ou `poligono` (`polygon`, lista de 3 a 80 pontos `[lat, lng]`). `color` é a cor no mapa.
- Bairros e zonas ficam na mesma tabela (o pedido continua guardando `delivery_area_id`), mas cada modo só usa o seu tipo. Nome não repete entre bairros e zonas da loja.
- Sem tabela nova: o RLS de `delivery_areas` e `stores` vale para tudo.

### Despesas (migration 0017)

- `expenses`: contas a pagar e despesas da loja (descrição, categoria, valor em centavos, vencimento, data do pagamento). Apagar = arquivar (`archived_at`). RLS ligado e forçado, FK composta com a loja e índices por vencimento e por pagamento.
- Relatórios e clientes não têm tabela própria: saem de `orders` e `order_items` (pedidos reais, sem cancelados, sem Pix aguardando e sem comanda aberta). Cliente = pedidos agrupados pelo WhatsApp; anonimizados (LGPD) e de teste ficam fora.

### Estoque (migration 0018)

- `products` ganha `stock_tracked` (controle ligado), `stock_qty` (quanto tem, nunca negativo), `stock_min` (aviso) e `sold_out_by_stock` (esgotado pelo estoque, para voltar sozinho na entrada).
- `order_item_options.product_id`: o produto ligado à escolha (etapa de combo), para baixar o estoque certo. Sem FK: o pedido guarda cópia e não pode quebrar se o produto for apagado.
- `stock_movements`: cada mudança de estoque (entrada, ajuste/contagem, perda, venda, estorno) com quantidade (+/−) e saldo depois. Venda e estorno sempre têm `order_id`. RLS ligado e forçado, FKs com a loja, o produto e o pedido.
- A baixa do pedido é calculada pela diferença entre o que o pedido precisa e o que já foi movimentado para ele; produtos travados com `FOR UPDATE` em ordem fixa (sem vender o mesmo item duas vezes sob concorrência).

### Link do cardápio (migration 0019)

- `store_slug_history`: links antigos de cada loja (chave única global). Servem para redirecionar para o link atual e ficam reservados para a loja. RLS ligado e forçado, FK composta com a loja.

### Robô do WhatsApp (migration 0020)

- `whatsapp_accounts`: número da loja na API oficial (um por loja; `phone_number_id` único entre lojas), token, chave secreta do app e token de verificação criptografados, `hook_id` do endereço de aviso, robô ligado/desligado, boas-vindas.
- `whatsapp_conversations`: uma por cliente (número) e loja; `human_until` = pediu atendente (robô quieto até lá).
- `whatsapp_messages`: recebidas e enviadas (texto até 1000 caracteres), `wamid` único para ignorar aviso repetido. Apagadas após 90 dias; conversas paradas também.
- RLS ligado e forçado nas três, FKs compostas com a loja.

### Edição de pedidos (migration 0021)

- `orders`: `discount_cents`, `surcharge_cents` (≥ 0), `version` (sobe a cada edição; a tela manda a versão vista e o servidor recusa se mudou) e `edited_at`. A checagem antiga `orders_check` foi trocada por `orders_total_confere`: `total = subtotal + entrega − desconto + acréscimo` e `total ≥ 0`.
- `order_changes`: uma linha por edição (`version` única por pedido, `kind` itens/valores/pagamento/entrega/cliente, resumo sem dados pessoais, motivo, total antes e depois, quem fez). RLS ligado e forçado, FKs compostas com loja e pedido, índice por pedido.

### Caixa (migration 0022)

- `cash_sessions`: abertura (`opening_cents`, quem, quando) e fechamento (`expected_cents`, `counted_cents`, `difference_cents` = contado − esperado, observação). Índice único parcial `cash_sessions_um_aberto` (um caixa aberto por loja). Checagens de consistência entre fechado/contado/esperado.
- `cash_movements`: sangrias e suprimentos (valor > 0, motivo, quem). FK composta com o caixa.
- RLS ligado e forçado nas duas.

### Pizza com preço fixo (migration 0023)

- `stores.pizza_price_rule` aceita `maior`, `media` e `fixo` (checagem `stores_pizza_price_rule_check` recriada).

## Modelo-alvo (fases 2 a 6)

```mermaid
erDiagram
  stores ||--o{ categories : ""
  categories ||--o{ products : ""
  products ||--o{ product_images : ""
  products ||--o{ product_variations : "tamanhos"
  products ||--o{ product_modifier_groups : ""
  modifier_groups ||--o{ product_modifier_groups : ""
  modifier_groups ||--o{ modifiers : ""
  stores ||--o{ customers : ""
  customers ||--o{ customer_addresses : ""
  customers ||--o{ orders : ""
  orders ||--o{ order_items : "cópia de nome e preço"
  order_items ||--o{ order_item_modifiers : ""
  orders ||--o{ order_status_history : ""
  orders ||--o{ order_payments : ""
  order_payments ||--o{ order_refunds : ""
  products ||--o| product_recipes : "ficha técnica"
  product_recipes ||--o{ recipe_items : ""
  inventory_items ||--o{ recipe_items : ""
  inventory_items ||--o{ inventory_movements : "origem idempotente"
  suppliers ||--o{ purchase_orders : ""
  purchase_orders ||--o{ purchase_order_items : ""
  cash_registers ||--o{ cash_sessions : ""
  cash_sessions ||--o{ cash_movements : ""
  financial_categories ||--o{ financial_transactions : ""
  accounts_payable }o--|| suppliers : ""
  accounts_receivable }o--o| orders : ""
  coupons ||--o{ coupon_usages : ""
  loyalty_programs ||--o{ loyalty_transactions : ""
  delivery_zones }o--|| stores : ""
  delivery_drivers ||--o{ deliveries : ""
  orders ||--o| deliveries : ""
  restaurant_tables ||--o{ table_sessions : ""
  table_sessions ||--o{ orders : ""
  whatsapp_connections ||--o{ whatsapp_messages : ""
  webhook_events }o--|| integrations : "chave única do provedor"
  orders ||--o| order_platform_fees : "taxa congelada"
  fee_invoices ||--o{ order_platform_fees : "fatura mensal"
  fee_invoices ||--o{ fee_invoice_payments : ""
```

Todas essas tabelas terão `tenant_id` (e `store_id` quando aplicável) com RLS e FK composta, seguindo o padrão de `business_hours`. `webhook_events` terá restrição única `(provider, external_id)` para garantir idempotência. `inventory_movements` terá única `(tenant_id, source_type, source_id, inventory_item_id)` para impedir baixa duplicada.

### Usuário de backup (migration 0024)

`app_is_platform()` passa a valer também para o papel `cardapio_backup` (só existe no Supabase, criado por `deploy/supabase/preparar.sql`, só com `SELECT` e conexões somente leitura). Motivo: no Supabase o pooler não repassa `app.scope` na conexão e um usuário comum não pode fixá-lo no papel. Ver `docs/SUPABASE.md`.

### Supabase (produção desde 13/12/2026)

Tabelas no schema `cardapio` (dono `cardapio_app`, sem BYPASSRLS), `citext` no schema `extensions`; o `search_path` do papel resolve os nomes sem prefixo. As migrations não mudaram.
