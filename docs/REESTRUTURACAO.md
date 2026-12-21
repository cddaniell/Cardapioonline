# Reestruturação: auditoria e plano

Auditoria da Fase 0 feita em 21/12/2026 sobre o código `50892518` (main). Resultado: typecheck, 291 testes, build, e2e e `npm audit` (produção) passando.

## Regras desta reestruturação
- Evoluir sem apagar dados. Migrações só adicionam; 0001 a 0024 não mudam.
- Uma entrega pequena por vez (um PR), com testes, documentação e verificação no ar.
- Só APIs oficiais. Segredos só nas variáveis do servidor.
- Nada de cobrança real, exclusão ou contratação sem autorização do dono.

## Fase 1: planos fixos, Asaas e login Google
Três planos mensais fixos (R$ 79,99, R$ 149,99, R$ 349,99), sem comissão por pedido. Planos **não aparecem na página inicial**.

| Parte | Entrega | Situação |
|---|---|---|
| 1.1 | Tirar preços, mensalidade e taxa da página inicial | Feita (0.31.1) |
| 1.2 | Cadastrar os três planos e seus recursos, sem cobrar | Aguarda o dono aprovar o que entra em cada plano |
| 1.3 | Assinatura no Asaas (sandbox) e página "Meu plano" | Aguarda conta Asaas da plataforma |
| 1.4 | Webhook com idempotência, conferência no Asaas e carência | Depois da 1.3 |
| 1.5 | Virada: fechar comissões até a data, zerar o split, manter histórico | Aguarda data de virada |
| 1.6 | Login com Google (e-mail verificado) | Aguarda cliente OAuth no Google Cloud |

Cuidados da virada:
- A taxa da plataforma no split do Pix (`src/server/payments/asaas.ts`) vai a zero na data.
- Faturas de comissão até a véspera continuam visíveis e cobráveis; mensalidade só a partir da data.
- Teste automático garante que nenhum período tem comissão e mensalidade juntas.
- A página Preços passa a mostrar os planos só quando a cobrança por plano estiver ligada.

## Fases seguintes (resumo)
2. Cardápio e conversão: horário por item, importar planilha, pedido agendado.
3. Pedidos e operação: origem do pedido, transferir e juntar mesas, fila offline em IndexedDB.
4. Pagamentos: estorno parcial, cartão tokenizado, dividir a conta.
5. Canais e IA: Instagram e Messenger (API oficial), áudio, pedido na conversa com confirmação explícita.
6. Salão e entregas: comprovante de entrega, rota.
7. Gestão: ficha técnica, CMV, DRE, CRM, cupons, cashback, pixel com consentimento.
8. Integrações: API pública com OpenAPI; marketplaces só com API oficial e homologação.
9. Diferenciais: offline completo, acessibilidade em todas as telas, IA de gestão.
10. Design (preto e laranja neon, claro e escuro), homologação, metas de velocidade (LCP ≤ 2,5 s, INP ≤ 200 ms, CLS ≤ 0,1) e piloto.

## Backup e volta
- Rodar `backup.yml` antes de cada migração e conferir o arquivo.
- Código: voltar a versão no Firebase ou reverter o PR.
- Cada recurso novo de cobrança fica atrás de chave liga/desliga no admin.
