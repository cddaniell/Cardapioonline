-- Catálogo de permissões, papéis padrão e planos iniciais.
-- Preços dos planos são valores iniciais editáveis pelo proprietário da plataforma.

INSERT INTO permissions(key, description) VALUES
  ('loja.visualizar',          'Ver dados da loja'),
  ('loja.configurar',          'Editar dados, horários e identidade da loja'),
  ('loja.publicar',            'Publicar ou despublicar o cardápio'),
  ('cardapio.visualizar',      'Ver cardápio, produtos e complementos'),
  ('cardapio.editar',          'Criar e editar produtos, categorias e complementos'),
  ('precos.alterar',           'Alterar preços de venda'),
  ('pedidos.visualizar',       'Ver pedidos'),
  ('pedidos.criar',            'Criar pedidos manualmente e pelo PDV'),
  ('pedidos.atualizar_status', 'Mudar o status de pedidos'),
  ('pedidos.cancelar',         'Cancelar pedidos'),
  ('descontos.aplicar',        'Aplicar descontos e acréscimos'),
  ('cozinha.operar',           'Operar a tela da cozinha'),
  ('entregas.minhas',          'Ver somente as próprias entregas'),
  ('entregas.gerenciar',       'Atribuir entregadores e gerenciar entregas'),
  ('mesas.operar',             'Abrir, lançar e fechar comandas'),
  ('estoque.visualizar',       'Ver estoque'),
  ('estoque.gerenciar',        'Movimentar estoque, compras e fornecedores'),
  ('caixa.operar',             'Abrir caixa, sangria e suprimento'),
  ('caixa.fechar',             'Fechar caixa e conferir valores'),
  ('financeiro.visualizar',    'Ver financeiro e relatórios financeiros'),
  ('financeiro.gerenciar',     'Lançar contas a pagar e a receber'),
  ('clientes.visualizar',      'Ver a base de clientes'),
  ('clientes.exportar',        'Exportar a base de clientes'),
  ('marketing.gerenciar',      'Gerenciar cupons, campanhas e fidelidade'),
  ('relatorios.exportar',      'Exportar relatórios'),
  ('funcionarios.gerenciar',   'Convidar, alterar papel e desativar funcionários'),
  ('integracoes.gerenciar',    'Configurar integrações e WhatsApp'),
  ('assinatura.gerenciar',     'Ver e alterar a assinatura da plataforma'),
  ('auditoria.visualizar',     'Ver o registro de auditoria do estabelecimento');

INSERT INTO roles(key, name, is_system) VALUES
  ('proprietario', 'Proprietário', true),
  ('gerente', 'Gerente', true),
  ('caixa', 'Operador de caixa', true),
  ('atendente', 'Atendente', true),
  ('cozinha', 'Cozinheiro', true),
  ('garcom', 'Garçom', true),
  ('entregador', 'Entregador', true),
  ('financeiro', 'Responsável financeiro', true),
  ('estoquista', 'Responsável pelo estoque', true);

-- Matriz de permissões (ver docs/PERMISSOES.md).
INSERT INTO role_permissions(role_id, permission_key)
SELECT r.id, p.key FROM roles r CROSS JOIN permissions p WHERE r.key = 'proprietario';

INSERT INTO role_permissions(role_id, permission_key)
SELECT r.id, p.key FROM roles r CROSS JOIN permissions p
WHERE r.key = 'gerente' AND p.key NOT IN ('assinatura.gerenciar', 'clientes.exportar');

INSERT INTO role_permissions(role_id, permission_key)
SELECT r.id, k FROM roles r, unnest(CASE r.key
  WHEN 'caixa'      THEN ARRAY['loja.visualizar','cardapio.visualizar','pedidos.visualizar','pedidos.criar','pedidos.atualizar_status','descontos.aplicar','caixa.operar','clientes.visualizar','mesas.operar']
  WHEN 'atendente'  THEN ARRAY['loja.visualizar','cardapio.visualizar','pedidos.visualizar','pedidos.criar','pedidos.atualizar_status','clientes.visualizar']
  WHEN 'cozinha'    THEN ARRAY['cardapio.visualizar','pedidos.visualizar','cozinha.operar']
  WHEN 'garcom'     THEN ARRAY['cardapio.visualizar','pedidos.visualizar','pedidos.criar','mesas.operar']
  WHEN 'entregador' THEN ARRAY['entregas.minhas']
  WHEN 'financeiro' THEN ARRAY['loja.visualizar','pedidos.visualizar','financeiro.visualizar','financeiro.gerenciar','caixa.fechar','relatorios.exportar']
  WHEN 'estoquista' THEN ARRAY['cardapio.visualizar','estoque.visualizar','estoque.gerenciar']
END) AS k
WHERE r.key IN ('caixa','atendente','cozinha','garcom','entregador','financeiro','estoquista');

INSERT INTO plans(code, name, description, monthly_price_cents, sort_order) VALUES
  ('gratuito',     'Gratuito',     'Para começar a vender pelo link e pelo WhatsApp.', 0, 1),
  ('basico',       'Básico',       'Cardápio completo e central de pedidos.', 4900, 2),
  ('profissional', 'Profissional', 'Operação com PDV, cozinha, estoque e financeiro.', 9900, 3),
  ('premium',      'Premium',      'Gestão avançada, automações e domínio próprio.', 17900, 4),
  ('empresarial',  'Empresarial',  'Redes e várias unidades, com suporte prioritário.', NULL, 5);

-- Recursos por plano. limit_value NULL = ilimitado.
INSERT INTO plan_features(plan_id, feature_key, enabled, limit_value)
SELECT p.id, f.key, f.enabled, f.lim FROM plans p
CROSS JOIN LATERAL (VALUES
  ('produtos',            true, CASE p.code WHEN 'gratuito' THEN 30 WHEN 'basico' THEN 150 ELSE NULL END),
  ('funcionarios',        true, CASE p.code WHEN 'gratuito' THEN 1 WHEN 'basico' THEN 3 WHEN 'profissional' THEN 10 WHEN 'premium' THEN 25 ELSE NULL END),
  ('lojas',               true, CASE p.code WHEN 'empresarial' THEN NULL WHEN 'premium' THEN 3 ELSE 1 END),
  ('whatsapp_link',       true, NULL),
  ('pdv',                 p.code IN ('profissional','premium','empresarial'), NULL),
  ('cozinha',             p.code IN ('basico','profissional','premium','empresarial'), NULL),
  ('estoque',             p.code IN ('profissional','premium','empresarial'), NULL),
  ('financeiro',          p.code IN ('profissional','premium','empresarial'), NULL),
  ('relatorios_avancados',p.code IN ('premium','empresarial'), NULL),
  ('impressao',           p.code IN ('basico','profissional','premium','empresarial'), NULL),
  ('whatsapp_api',        p.code IN ('premium','empresarial'), NULL),
  ('dominio_proprio',     p.code IN ('premium','empresarial'), NULL),
  ('automacoes',          p.code IN ('premium','empresarial'), NULL),
  ('ia',                  p.code IN ('premium','empresarial'), NULL),
  ('integracoes',         p.code IN ('profissional','premium','empresarial'), NULL),
  ('suporte_prioritario', p.code IN ('premium','empresarial'), NULL),
  ('remover_marca',       p.code IN ('premium','empresarial'), NULL),
  ('armazenamento_mb',    true, CASE p.code WHEN 'gratuito' THEN 100 WHEN 'basico' THEN 500 WHEN 'profissional' THEN 2000 WHEN 'premium' THEN 5000 ELSE NULL END)
) AS f(key, enabled, lim);

INSERT INTO platform_settings(key, value) VALUES
  ('marca', '{"nome": "Cardápio Online", "corPrimaria": "#C2410C", "emailSuporte": null, "whatsappSuporte": null}'),
  ('termos', '{"versao": "2026-12-09"}');
