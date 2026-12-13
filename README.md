# Cardápio Online — plataforma SaaS

Cardápio digital, pedidos pelo WhatsApp e gestão para estabelecimentos de alimentação, em arquitetura multi-tenant.

**Estado atual: fase 1 (fundação) concluída.** Veja o que já funciona e o que vem em `ROADMAP.md`.

**Modelo de cobrança:** sem planos nem mensalidade. A plataforma cobra um percentual dos pedidos, configurado em perfis de taxa em `/admin/comissoes` (fixo ou por faixas de faturamento, com mínimo, máximo e teto). Regras em `docs/REGRAS-DE-NEGOCIO.md`.

| Documento | Conteúdo |
|---|---|
| [ARCHITECTURE.md](ARCHITECTURE.md) | Diagnóstico, arquitetura, multi-tenancy, estrutura, escala |
| [DATABASE.md](DATABASE.md) | Modelo de dados e diagramas ER |
| [SECURITY.md](SECURITY.md) | Controles de segurança e LGPD |
| [ROADMAP.md](ROADMAP.md) | Fases e critérios de aceitação |
| [docs/](docs) | Permissões, regras de negócio, páginas, API, custos |
| [AGENTS.md](AGENTS.md) | Regras para agentes de desenvolvimento |

## Requisitos
- Node.js 20.9 ou superior (testado no 22)
- PostgreSQL 16 ou superior, com um usuário **sem** SUPERUSER (superusuários ignoram o RLS)

## Rodar localmente

```sh
cp .env.example .env.local          # preencha DATABASE_URL e APP_ENCRYPTION_KEY
npm install
npm run db:migrate
npm run db:seed                     # opcional: loja de demonstração (dados fictícios)
npm run dev                         # http://localhost:3000
```

Com `MAIL_DRIVER=console` e `MAIL_LOG_LINKS=1` (já no `.env.example`), os links de confirmação e de redefinição de senha aparecem no terminal. Em produção os links nunca vão para o log; para ligar o envio real, veja `docs/PRODUCAO.md`.

### Primeiro superadministrador
1. Crie uma conta normal em `/cadastro`.
2. `npm run admin:promote -- seu@email.com`
3. Acesse `/admin`: será pedido o cadastro do aplicativo autenticador (MFA).

## Testes

```sh
TEST_DATABASE_URL=postgres://.../cardapio_test npm test     # unitários + integração (recria o schema)
npm run build && npm start &                                 # para o teste no navegador:
E2E_BASE_URL=http://localhost:3000 E2E_SERVER_LOG=caminho/do/log npm run test:e2e
```

## Deploy no Render
`render.yaml` cria o app no plano gratuito; o banco é um projeto **Supabase em São Paulo** (ver `docs/SUPABASE.md`: o site entra com o usuário `cardapio_app`, nunca com o `postgres`, que ignora o RLS). No Render: **New → Blueprint** → este repositório → **Apply** e preencha `DATABASE_URL`. As migrations rodam a cada início. Para virar superadmin: crie sua conta no site, coloque seu e-mail na variável `SUPERADMIN_EMAILS` do serviço e reinicie (no plano gratuito não há Shell; em planos pagos também dá para usar `npm run admin:promote -- seu@email.com`).

O plano gratuito serve só para testes: o app hiberna. Para produção, veja `docs/CUSTOS.md`.

## Integrações aguardando ativação
| Integração | Situação | Para ativar |
|---|---|---|
| E-mail (Resend) | Código pronto; desligado até configurar | `MAIL_DRIVER=resend`, `RESEND_API_KEY`, `MAIL_FROM` com domínio verificado (ver `docs/PRODUCAO.md`) |
| Pagamentos (Asaas / Mercado Pago) | Fase 2 | Conta no provedor e chaves de API |
| WhatsApp Business Cloud API | Fase 6 | Conta Meta Business por estabelecimento |

## Protótipo original
O primeiro protótipo (loja única) está preservado em `legacy/` e roda com `npm run legacy` (Node 24).
