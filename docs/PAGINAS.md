# Mapa de páginas

| Rota | Ambiente | Acesso | Status |
|---|---|---|---|
| `/` | Site | Público | Fase 1 |
| `/planos`, `/funcionalidades`, `/termos`, `/privacidade` | Site | Público | Fase 1 |
| `/cadastro`, `/login`, `/recuperar-senha`, `/redefinir-senha/[token]`, `/verificar-email/[token]` | Autenticação | Público | Fase 1 |
| `/onboarding` | Estabelecimento | Logado | Fase 1 (dados essenciais); completo na fase 2 |
| `/dashboard` | Estabelecimento | `loja.visualizar` | Fase 1 |
| `/dashboard/configuracoes` | Estabelecimento | `loja.configurar` | Fase 1 |
| `/dashboard/assinatura` | Estabelecimento | `assinatura.gerenciar` | Fase 1 (consulta) |
| `/dashboard/pedidos`, `/cardapio` | Estabelecimento | por permissão | Fase 2 |
| `/dashboard/pdv`, `/cozinha`, `/estoque`, `/compras`, `/funcionarios` | Estabelecimento | permissão + plano | Fase 3 |
| `/dashboard/financeiro`, `/relatorios` | Estabelecimento | permissão + plano | Fase 4 |
| `/dashboard/clientes`, `/marketing`, `/entregas`, `/mesas` | Estabelecimento | por permissão | Fase 5 |
| `/dashboard/integracoes` | Estabelecimento | `integracoes.gerenciar` | Fase 6 |
| `/loja/[slug]` | Cardápio público | Público (só publicadas) / prévia para a equipe | Fase 1 (vitrine); cardápio completo na fase 2 |
| `/loja/[slug]/checkout`, `/acompanhar/[token]` | Cardápio público | Público | Fase 2 |
| `/admin/mfa` | Superadmin | papel de plataforma | Fase 1 |
| `/admin`, `/admin/estabelecimentos`, `/admin/auditoria` | Superadmin | papel de plataforma + MFA | Fase 1 |
| `/admin/planos`, `/assinaturas`, `/suporte`, `/configuracoes` | Superadmin | + MFA | Fase 2 |
| `/admin/financeiro`, `/relatorios` | Superadmin | + MFA | Fase 4 |
| `/api/health` | Infra | Público | Fase 1 |
