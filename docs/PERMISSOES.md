# Matriz de permissões

Fonte da verdade: `db/migrations/0003_dados_base.sql` (entregador ajustado na `0014_pdv_mesas.sql`). ● = concedida.

| Permissão | Proprietário | Gerente | Caixa | Atendente | Cozinha | Garçom | Entregador | Financeiro | Estoque |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| loja.visualizar | ● | ● | ● | ● | | | | ● | |
| loja.configurar | ● | ● | | | | | | | |
| loja.publicar | ● | ● | | | | | | | |
| cardapio.visualizar | ● | ● | ● | ● | ● | ● | | | ● |
| cardapio.editar | ● | ● | | | | | | | |
| precos.alterar | ● | ● | | | | | | | |
| pedidos.visualizar | ● | ● | ● | ● | ● | ● | | ● | |
| pedidos.criar | ● | ● | ● | ● | | ● | | | |
| pedidos.atualizar_status | ● | ● | ● | ● | | | ● | | |
| pedidos.cancelar | ● | ● | | | | | | | |
| descontos.aplicar | ● | ● | ● | | | | | | |
| cozinha.operar | ● | ● | | | ● | | | | |
| entregas.minhas | ● | ● | | | | | ● | | |
| entregas.gerenciar | ● | ● | | | | | ● | | |
| mesas.operar | ● | ● | ● | | | ● | | | |
| estoque.visualizar | ● | ● | | | | | | | ● |
| estoque.gerenciar | ● | ● | | | | | | | ● |
| caixa.operar | ● | ● | ● | | | | | | |
| caixa.fechar | ● | ● | | | | | | ● | |
| financeiro.visualizar | ● | ● | | | | | | ● | |
| financeiro.gerenciar | ● | ● | | | | | | ● | |
| clientes.visualizar | ● | ● | ● | ● | | | | | |
| clientes.exportar | ● | | | | | | | | |
| marketing.gerenciar | ● | ● | | | | | | | |
| relatorios.exportar | ● | ● | | | | | | ● | |
| funcionarios.gerenciar | ● | ● | | | | | | | |
| integracoes.gerenciar | ● | ● | | | | | | | |
| assinatura.gerenciar (taxas e cobrança) | ● | | | | | | | | |
| auditoria.visualizar | ● | ● | | | | | | | |

**Plataforma** (coluna `users.platform_role`, sempre com MFA): `superadmin` (tudo, inclusive suspender) e `suporte` (consulta de estabelecimentos; sem suspensão nem auditoria global). Papéis personalizados por estabelecimento: tabela `roles` com `tenant_id` (interface na fase 3).
