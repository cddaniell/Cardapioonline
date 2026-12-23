# Auditoria do sistema — 11/12/2026

Relatório vivo: atualizar a cada entrega. Legenda de estado: **planejado**, **implementado**, **testado** (testes automáticos passando), **publicado** (no ar no Render).

## 1. Diagnóstico inicial

| Item | Situação encontrada |
|---|---|
| Tecnologia | Next.js 16 (App Router, Server Actions), React 19, TypeScript, Tailwind 4, PostgreSQL 16 (postgres.js, SQL direto), zod 4, Leaflet. Testes: Vitest (unitário + integração com banco real) e Playwright (E2E). |
| Tamanho | 235 arquivos TS/TSX (~15,7 mil linhas), 20 migrations, 53 arquivos de teste. |
| Hospedagem | Render plano grátis (site dorme; banco grátis **expira em 08/01/2027**). Deploy automático da `main`. |
| CI | GitHub Actions: tipos, testes, build e E2E completo a cada push/PR. |
| Dependências | `npm audit --omit=dev`: **0 vulnerabilidades**. |

### Arquitetura identificada
- **Multi-tenant com isolamento no banco**: toda tabela de dados tem `tenant_id`, RLS **ligado e forçado** (nem o dono do banco vê dados sem escopo), políticas `app_is_platform() OR tenant_id = app_tenant_id()`, FKs compostas (`store_id, tenant_id`). O tenant vem da sessão (`requireTenant`), nunca do navegador. Cada nova tabela tem teste de "uma loja não vê a outra".
- **Permissões no servidor**: `requirePermission` em toda Server Action do painel; recursos do plano com `requireFeature`. Esconder botão é só conforto, não segurança.
- **Dinheiro em centavos (inteiros)**; preço sempre recalculado no servidor (o total enviado pelo navegador só serve para detectar mudança de preço).
- **Idempotência** na criação de pedido online e de venda de balcão (`idempotencyKey`); webhooks de Pix e WhatsApp ignoram repetidos.
- **Concorrência**: mudança de status e cancelamento usam o "status que eu vi" (`lockOrder ... FOR UPDATE`), então dois funcionários não sobrescrevem um ao outro. Estoque trava os produtos em ordem fixa.
- **Histórico**: pedido guarda cópia de nome e preço dos itens; `order_status_history` registra cada passo; `audit_logs` imutável (trigger), sem dados pessoais.
- **Segredos**: chaves de Asaas e WhatsApp criptografadas (AES-256-GCM) e nunca devolvidas à tela. Cabeçalhos de segurança (HSTS, nosniff, frame DENY, Referrer-Policy, Permissions-Policy). Cookie de sessão `httpOnly`, `secure` em produção, `sameSite=lax`. MFA obrigatório para administradores da plataforma.
- **LGPD**: pedido do titular com protocolo, anonimização, retenção do WhatsApp (90 dias).

## 2. Inventário de funcionalidades (estado real)

| Área | Estado | Observação |
|---|---|---|
| Cadastro, login, confirmação de e-mail, recuperação de senha | publicado | limite de tentativas |
| Onboarding com cardápio inicial pré-criado, link, QR Code e cartaz | publicado | |
| Link do cardápio editável (antigo redireciona) | publicado | |
| Cardápio digital (vitrine, busca, categorias, destaques, promoções, carrinho salvo no aparelho) | publicado | |
| Produtos: tamanhos, adicionais com mín./máx., combos, preço "de/por", duplicar, esgotar, ordem | publicado | faltam: edição em massa, importação, agenda por horário, alergênicos, custo/margem |
| Pizza meio a meio (até 4 sabores), regra "maior" ou "média" | publicado | faltam: proporcional e preço fixo |
| Checkout (entrega/retirada, bairros ou zonas no mapa, pedido mínimo, troco, Pix online) | publicado | |
| Central de pedidos (lista, alarme, status, cancelar com motivo, impressão 58/80 mm, WhatsApp) | publicado | **falta edição de itens do pedido** (P1) |
| PDV de balcão, mesas e comandas (liga/desliga) | publicado | **falta caixa** (abertura, sangria, fechamento) (P1) |
| Entregas (entregador vê as suas, zonas desenhadas no mapa) | publicado | faltam: acerto financeiro do entregador, rota |
| Funcionários com papéis | publicado | papéis personalizados na interface: planejado |
| Estoque por produto (baixa automática, estorno, esgota sozinho) | publicado | faltam: insumos e ficha técnica |
| Relatórios, clientes (segmentos), financeiro (despesas, resultado) | publicado | |
| Pix online (Asaas, split da taxa, webhook, estorno) | publicado | |
| Robô do WhatsApp (API oficial, botões, atendente) | publicado | sem IA nem montagem de pedido pela conversa (decisão: robô determinístico, não inventa nada) |
| Painel do administrador (lojas, pedidos, clientes, faturas, suporte auditado com motivo e prazo, configurações) | publicado | |
| Taxa por pedido (cobrança da plataforma) | publicado | |
| Backup diário criptografado com teste de restauração | implementado e testado localmente | precisa dos segredos no GitHub (você) |
| robots.txt e sitemap.xml | implementado e testado | |
| Módulos marcados "FASE 3/5/6" no menu (Cozinha, Compras, Marketing, Integrações) | **desabilitados de propósito** | aparecem cinza com a fase; não há tela falsa |

Não foram encontrados botões decorativos, dados fictícios em operações reais ou integrações simuladas em produção. Os servidores falsos (Asaas e WhatsApp) existem só nos testes.

## 3. Problemas encontrados

### P0 — crítico
| # | Problema | Origem / arquivos | Impacto | Solução | Estado |
|---|---|---|---|---|---|
| P0-1 | **Banco de produção expira em 08/01/2027** (Render Postgres grátis) | `render.yaml` | perda total dos dados | migrar para Neon (grátis, não expira) — `docs/HOSPEDAGEM.md` | **depende de você** |
| P0-2 | **Nenhum backup** | infraestrutura | perda de dados sem volta | `scripts/backup.sh`, `scripts/restore.sh`, `.github/workflows/backup.yml` (diário, criptografado, restaurado e conferido a cada execução) — `docs/BACKUP.md` | implementado e testado; **falta você cadastrar 2 segredos no GitHub** |
| P0-3 | Backup com RLS forçado falhava e restauração aceitava arquivo incompleto | descoberto no teste de restauração | backup "verde" que não restaura | dump com `--enable-row-security` + escopo de plataforma; arquivo só é criado se o dump terminar; restauração confere senha, marca de fim do dump e roda numa transação só | corrigido e testado |

Nenhuma falha crítica de segurança encontrada (isolamento, permissões, preços, segredos e webhooks conferidos no código e cobertos por testes).

### P1 — alto
| # | Problema | Impacto | Plano |
|---|---|---|---|
| P1-1 | Pedido não pode ser editado (só status/cancelar) | atendente cancela e refaz pedido; erro de cobrança | **feito (0.22.0)**: itens, quantidades, observações, itens novos, endereço, taxa, pagamento/troco, desconto/acréscimo com motivo, cliente; histórico (quem, quando, total antes/depois); versão contra edição simultânea; estoque acompanha; Pix pago trava o valor. Falta: trocar entrega↔retirada e bairro, e destacar a alteração na tela da cozinha (vem com o KDS, P1-5) |
| P1-2 | Sem caixa (abertura, sangria, suprimento, fechamento com conferência) | dinheiro sem controle | **feito (0.23.0)**: abertura com fundo, sangria, suprimento, fechamento com contagem e diferença justificada, conferência cega para o operador, histórico |
| P1-3 | Sem modo offline nem PWA | internet cai = PDV para | **feito (0.24.0)**: app instalável, página Sem internet, fila de vendas do PDV no aparelho com idempotência e reenvio automático, faixa de conexão. Mudança de situação de pedido continua exigindo internet (decisão: evitar conflito entre telas) |
| P1-4 | Site grátis dorme (~1 min na primeira visita) | cliente desiste | `/api/ping` + cron-job.org (feito no código; **você configura**) ou Render Starter |
| P1-5 | Sem tela de cozinha (KDS) | cozinha depende do papel | **feito (0.25.0)**: colunas a preparar/em preparo, tempo com cores, estações por categoria, faixa ALTERADO, atualização automática |

### P2 — médio
| # | Problema | Plano |
|---|---|---|
| P2-1 | Sem Content-Security-Policy | **feito (0.26.0)**: CSP restritiva (sem nonce em scripts por enquanto) com teste E2E que falha em bloqueio |
| P2-2 | Sem robots/sitemap | **feito nesta entrega** |
| P2-3 | Pizza só "maior" e "média" | **feito (0.27.0)**: regra "preço fixo" (o primeiro sabor escolhido). "Proporcional" é igual à média em pizza de sabores com partes iguais |
| P2-4 | Produtos sem edição em massa/importação/agenda por horário | reajuste em massa **feito (0.27.0)** (porcentagem ou valor, por categoria, tudo-ou-nada, auditado). Importação e agenda por horário: planejado |
| P2-5 | Sem testes automatizados de acessibilidade e de carga | acessibilidade **feita (0.26.0)**: axe WCAG 2.1 A/AA em 15 telas, zero problemas sérios. Carga: **feito (0.39.0)**, ver [CAPACIDADE.md](CAPACIDADE.md): 10 lojas × 20 pedidos/min sem erro |
| P2-6 | Novos pedidos chegam por consulta periódica (pulso), não por push | aceitável no volume atual |

### P3 — baixo
- Refinos visuais pontuais (ex.: espaçamentos de cabeçalho de cartão); tema escuro sem revisão completa.

## 4. Decisões técnicas
- **Sem microsserviços**: monólito modular com RLS dá isolamento real e é simples de operar no tamanho atual.
- **Robô do WhatsApp sem IA**: respostas determinísticas sobre dados reais (não inventa preço nem produto). IA para montar pedido por conversa fica para quando houver lojas usando e com ferramentas controladas.
- **Offline só onde é seguro**: venda de balcão e status podem esperar na fila; Pix, WhatsApp e pedidos do cliente dependem de internet e serão mostrados como tal.

## 5. Testes executados nesta entrega
| Teste | Esperado | Obtido |
|---|---|---|
| Backup do banco de desenvolvimento | arquivo criptografado | 23 MB |
| Restauração em banco vazio | contagens iguais | 410 lojas / 228 pedidos / 964 produtos / 3.085 auditoria / 40 políticas / 36 tabelas com RLS forçado — iguais |
| RLS na cópia restaurada | sem escopo, 0 linhas | 0 |
| Restaurar em banco com tabelas | recusa | recusou (saída 1) |
| Senha errada | recusa | recusou (saída 1) |
| Arquivo cortado | recusa | recusou (saída 1) |
| robots.txt | privado bloqueado | `/dashboard`, `/admin`, `/pedido/`, `/api/` bloqueados |
| sitemap.xml | só lojas publicadas | sim, com endereço do `APP_URL` |
| Suíte completa (tipos, unitários/integração, build, E2E) | tudo passa | ver PR desta entrega |

## 6. Dependências externas (você)
1. Migrar o banco para o Neon antes de 08/01/2027 (`docs/HOSPEDAGEM.md`).
2. Cadastrar `BACKUP_DATABASE_URL` e `BACKUP_PASSPHRASE` no GitHub e rodar o backup uma vez (`docs/BACKUP.md`).
3. cron-job.org chamando `/api/ping` e Health Check Path `/api/ping` no Render.
4. Resend (e-mail), Asaas (Pix) e Meta (WhatsApp) por loja, quando forem usar.

## 7. Ordem das próximas entregas
1. ~~Edição de pedidos (P1-1)~~ — feito em 0.22.0.
2. ~~Caixa (P1-2)~~ — feito em 0.23.0.
3. ~~PWA + fila offline do PDV (P1-3)~~ — feito em 0.24.0.
4. ~~Cozinha/KDS (P1-5)~~ — feito em 0.25.0.
5. CSP, pizza proporcional/fixa, edição em massa de produtos (P2).
