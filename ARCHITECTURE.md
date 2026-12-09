# Arquitetura

## 1. Diagnóstico do projeto existente

O repositório começou com um protótipo funcional de loja única ("Brasa Burger"), preservado em `legacy/`:

| Aspecto | Situação encontrada | Decisão |
|---|---|---|
| Servidor | Um arquivo `server.js` com `node:http`, sem dependências | Substituído por Next.js. Mantido em `legacy/` (`npm run legacy`) como referência |
| Banco | SQLite local, pedidos guardados como JSON em uma coluna | Substituído por PostgreSQL normalizado |
| Catálogo | `menu.json` fixo no código | Vai para o banco (fase 2) |
| Autenticação | Uma senha compartilhada (`PANEL_PASSWORD`) para todo o painel | Contas individuais, sessões e RBAC |
| Multi-loja | Inexistente | Multi-tenant com RLS |
| Pontos corretos reaproveitados | Preço recalculado no servidor; idempotência por chave de requisição; transições de status validadas; CSP restritiva; motivo obrigatório na recusa | Regras levadas para `docs/REGRAS-DE-NEGOCIO.md` e reimplementadas na fase 2 |
| Problemas | Senha única sem auditoria; sem isolamento; sem migrations; dados apagados a cada deploy no plano gratuito do Render | Resolvidos na fundação |

## 2. Arquitetura proposta

**Monólito modular** em Next.js (App Router) com PostgreSQL. Um único deploy atende o site, os painéis e o cardápio público. Os módulos de domínio ficam em `src/server/<modulo>` com regras de negócio independentes da interface, para poderem virar serviços separados no futuro.

```mermaid
flowchart LR
  subgraph Clientes
    C[Consumidor<br/>celular] --- L[/loja/slug/]
    E[Equipe do estabelecimento<br/>PC, tablet, celular] --- D[/dashboard/]
    A[Superadmin] --- AD[/admin/]
  end
  subgraph App[Next.js - monólito modular]
    L & D & AD --> RSC[Server Components<br/>e Server Actions]
    RSC --> AUTH[auth: sessão, MFA]
    RSC --> AUTHZ[authz: RBAC + planos]
    RSC --> DOM[domínios: tenants, admin,<br/>cardápio*, pedidos*, estoque*...]
    API[/api/health, /api/webhooks*/] --> DOM
  end
  DOM -->|withTenant / withPlatform| PG[(PostgreSQL<br/>RLS por tenant)]
  DOM -.-> MAIL[E-mail: Resend]
  DOM -.-> PSP[PSP: fatura de taxas e split*]
  DOM -.-> WA[WhatsApp: wa.me / Cloud API*]
  DOM -.-> ST[Storage de imagens*]
```
`*` = fases seguintes.

### Decisões e trade-offs

| Decisão | Motivo | Trade-off |
|---|---|---|
| Next.js + React + TypeScript | Um só framework para site com SEO, painéis e cardápio público; Server Actions dão proteção nativa contra CSRF (checagem de Origin) | Acoplamento ao ciclo de versões do Next |
| PostgreSQL com RLS | Isolamento entre tenants garantido também no banco, não só no código | Toda transação precisa definir o escopo; testes cobrem isso |
| SQL direto com `postgres.js` (sem ORM) | Controle total do SQL e do RLS, migrations legíveis, poucas dependências | Tipos das consultas escritos à mão |
| Autenticação própria (sessão em banco, scrypt, TOTP) | Sem custo por usuário, sem dependência externa, revogação imediata de sessão | Responsabilidade de manter; coberta por testes |
| Rate limit no PostgreSQL | Funciona com várias instâncias sem Redis | Uma escrita por tentativa; adequado ao volume inicial. Trocar por Redis quando o volume justificar |
| Tailwind CSS + componentes próprios | Design tokens em CSS, sem dependência de kit visual; aparência original | Componentes construídos aos poucos (shadcn/ui pode ser adotado depois sem conflito) |
| Sem Supabase por enquanto | Evita custo e lock-in na fundação; o esquema é PostgreSQL puro e roda no Supabase sem mudanças se desejado | Storage e tempo real serão escolhidos na fase 2 |

## 3. Estratégia multi-tenant

- **Tenant** = a conta contratante (assinatura, funcionários). **Store** = cada loja do tenant (plano Premium+ permite várias).
- Toda tabela privada tem `tenant_id`. Tabelas ligadas a uma loja usam FK composta `(store_id, tenant_id) → stores(id, tenant_id)`: é impossível ligar um registro do tenant A a uma loja do tenant B, mesmo por bug.
- **Três barreiras**:
  1. **Sessão → vínculo**: `requireTenant()` lê o tenant ativo da sessão e confere o vínculo ativo em `tenant_memberships` a cada requisição. O navegador nunca informa o `tenant_id`.
  2. **Permissão + plano**: `requirePermission()` e `requireFeature()` no servidor, antes de cada operação.
  3. **RLS (FORCE)**: `withTenant(id, fn)` abre a transação com `app.scope='tenant'` e `app.tenant_id`; as políticas só mostram linhas desse tenant. Sem escopo, nenhuma linha aparece.
- `withPlatform` (escopo de plataforma) é usado apenas em: autenticação, painel do superadmin, criação de tenant e leitura **de campos públicos** de lojas publicadas.
- Testes automatizados (`tests/integration/isolamento-tenant.test.ts` e `tests/e2e`) tentam ler, alterar e inserir dados de outro tenant e confirmam a negação.
- A preparar nas próximas fases: prefixo de tenant em chaves de cache, canais de tempo real por tenant, pastas de storage por tenant, exportações filtradas por tenant.

## 4. Estrutura de diretórios

```
db/migrations/         SQL versionado, aplicado em ordem (npm run db:migrate)
docs/                  Regras de negócio, permissões, páginas, API, custos
legacy/                Protótipo original (preservado)
scripts/               migrate, seed-dev, promote-admin
src/app/               Rotas (App Router)
  (site)/              Site institucional: /, /planos, /funcionalidades, /termos, /privacidade
  (auth)/              /login, /cadastro, /recuperar-senha, /redefinir-senha, /verificar-email
  onboarding/          Cadastro do estabelecimento
  dashboard/           Painel do estabelecimento
  admin/               Superadministrador ((painel)/ exige MFA; mfa/ faz o cadastro)
  loja/[slug]/         Cardápio público
  api/health/          Health check
src/components/        UI reutilizável (ui/, shell/)
src/lib/               Código puro compartilhado (validação, slug, dinheiro, módulos)
src/server/            Só servidor: db, auth, authz, tenants, admin, audit, mailer, crypto
tests/unit|integration Vitest com PostgreSQL real
tests/e2e/             Fluxo principal no navegador (Playwright)
```

## 5. Mapa de páginas e navegação

Ver `docs/PAGINAS.md`.

## 6. Dependências

Produção: `next`, `react`, `react-dom`, `postgres`, `zod`, `lucide-react`, `clsx`, `qrcode`, `server-only`.
Desenvolvimento: `typescript`, `tailwindcss`, `@tailwindcss/postcss`, `vitest`, `tsx`, `playwright`, tipos.
Nenhum serviço pago é obrigatório para rodar a fundação.

## 7. Escala

1. **Até ~1.000 lojas**: uma instância web + PostgreSQL gerenciado. Índices por `tenant_id` já existem.
2. **Crescimento**: várias instâncias web atrás do balanceador (sessão e rate limit já ficam no banco, sem estado local); PgBouncer; réplica de leitura para relatórios.
3. **Alto volume**: fila (pg-boss ou Redis/BullMQ) para webhooks, WhatsApp e impressão; Redis para cache e rate limit; CDN para imagens; particionamento de `orders` e `audit_logs` por data.

Custos estimados: `docs/CUSTOS.md`.
