# Changelog

## [0.2.0] — 2026-12-09 — Cobrança por percentual

### Adicionado
- Perfis de taxa (comissão sobre pedidos): modo fixo ou por faixas progressivas de faturamento mensal; base em produtos ou total; mínimo e máximo por pedido; teto mensal.
- `/admin/comissoes`: criar, editar, ativar/desativar e definir o perfil padrão, com exemplos calculados.
- Atribuição de perfil e isenção (cortesia) por estabelecimento em `/admin/estabelecimentos`, com auditoria.
- `/dashboard/cobranca` (Taxas e cobrança) e página pública `/precos`.
- Cálculo de taxa em `src/server/billing/commission.ts` com testes.

### Removido
- Planos de mensalidade (Gratuito, Básico, Profissional, Premium, Empresarial) e seus limites. Todos os estabelecimentos têm todos os recursos.

## [0.1.0] — 2026-12-09 — Fase 1: fundação

### Adicionado
- Aplicação Next.js + TypeScript + Tailwind com PostgreSQL.
- Migrations: identidade, sessões, tokens, tenants, lojas, RBAC, planos e recursos, assinaturas, auditoria imutável, RLS forçado.
- Cadastro, login, logout, recuperação de senha, confirmação de e-mail, rate limiting.
- Onboarding do estabelecimento com endereço exclusivo validado em tempo real.
- Painel do estabelecimento: visão geral, link, QR Code, compartilhamento no WhatsApp, publicação, configurações da loja, assinatura; menu filtrado por permissão e plano.
- Cardápio público por slug com SEO e Open Graph, e prévia restrita à equipe.
- Superadmin com MFA obrigatório: indicadores reais, estabelecimentos (busca, suspensão, reativação) e auditoria.
- Site institucional: landing, planos do banco, comparação, funcionalidades por fase, FAQ, termos e privacidade (modelos).
- Testes: unitários, integração com PostgreSQL real (isolamento entre tenants) e fluxo completo no navegador.
- CI no GitHub Actions; blueprint do Render com PostgreSQL.

### Mudado
- Protótipo original movido para `legacy/` e preservado.
