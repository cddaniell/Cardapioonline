# Roadmap

Cada fase só é concluída quando os critérios de aceitação passam em testes automatizados, não apenas quando a tela aparece.

## Fase 1 — Fundação ✅ (esta entrega)

Arquitetura, design system, banco com migrations, autenticação, multi-tenancy com RLS, RBAC, planos com feature flags, layout dos quatro ambientes, superadmin com MFA, auditoria, CI.

**Critérios de aceitação**
- [x] Duas lojas criadas por contas diferentes não leem, alteram nem inserem dados uma da outra (RLS + vínculo + FK composta) — cenários 1, 2, 3.
- [x] Funcionário sem permissão é bloqueado no servidor — cenário 13.
- [x] Recurso fora do plano e assinatura vencida são bloqueados no servidor — cenário 12.
- [x] Publicação exige e-mail confirmado; loja não publicada ou suspensa não aparece ao público.
- [x] Superadmin só acessa com MFA; suspensão fica na auditoria — cenário 11 (parcial).
- [x] Senha redefinida encerra as sessões anteriores.

## Fase 2 — MVP comercial

Onboarding completo (endereço, horários, entrega, pagamentos, logotipo/capa), categorias, produtos, fotos (upload + compressão), complementos, módulo de pizza, cardápio público completo com busca e carrinho, checkout com validação no servidor, número do pedido por loja, mensagem para o WhatsApp da loja (wa.me), acompanhamento por link, central de pedidos (Kanban + tabela, tempo real por tenant, som), edição de planos e assinaturas no admin, cobrança recorrente (Asaas ou Mercado Pago) com webhooks idempotentes, acesso assistido de suporte, central de suporte básica.

**Critérios**: cenários 4, 5, 6, 7, 14, 15; preço sempre recalculado no servidor; pedido com cópia de nome e preço; status só muda por transições válidas.

## Fase 3 — Gestão operacional

PDV touch, KDS por estação, impressão 58/80 mm (navegador + agente local opcional), convite e gestão de funcionários, estoque, ficha técnica, fornecedores, compras, caixa (abertura, sangria, suprimento, fechamento com conferência).

**Critérios**: cenários 8, 10, 16 (baixa única, estorno no cancelamento, sem vender estoque indisponível sob concorrência).

## Fase 4 — Gestão financeira

Fluxo de caixa, contas a pagar e a receber, conciliação, DRE gerencial (caixa e competência), relatórios e exportação CSV/PDF, financeiro da plataforma (MRR, ARR, churn, inadimplência, receita recebida).

**Critérios**: cenário 9; totais conferidos contra transações; estimativas rotuladas como estimativas.

## Fase 5 — Expansão comercial

CRM, segmentação, cupons, fidelidade, cashback, zonas de entrega (bairro, CEP, raio), entregadores com tela própria, mesas e comandas com QR Code, pagamento online do pedido, domínio próprio.

## Fase 6 — Automações e escala

WhatsApp Business Cloud API (oficial) por loja, IA restrita aos dados do tenant, automações, integrações externas, filas, observabilidade avançada, otimização.
