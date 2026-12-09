# Changelog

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
