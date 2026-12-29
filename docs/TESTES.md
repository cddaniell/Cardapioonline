# Testes

| O quê | Comando |
|---|---|
| Tipos | `rm -rf .next/types && npx tsc --noEmit` |
| Unidade e integração (banco local, Meta/Asaas/IA simulados) | `TEST_DATABASE_URL=postgres://app_owner:dev@localhost:5432/cardapio_test npx vitest run` |
| Montagem | `npm run build` |
| Navegador (Playwright) | `npx playwright test --trace off` |

Nenhum teste fala com a Meta, o Asaas ou a Anthropic de verdade: `tests/support/fake-whatsapp.ts`, `fake-asaas.ts` e `fake-anthropic.ts` imitam as APIs localmente. Nenhum teste envia mensagem a cliente real nem cria pedido em loja de produção.

## Avisos de pedido (cobertos)

- adesão só pelo número do pedido, isolamento entre lojas, wamid repetido;
- uma vez por etapa, ordem preservada com dois processos esvaziando a fila;
- pronto e saiu para entrega; retirada sem "saiu para entrega";
- fila parada: só a etapa atual sai;
- etapa desligada pela loja não gera aviso;
- 24 horas: texto livre bloqueado; modelo só com aprovação confirmada;
- consulta do modelo na Meta (aprovado, recusado com motivo, não criado, token errado);
- recibos: assinatura errada recusada; lido não regride com entregue/falhou atrasado ou repetido;
- PARAR AVISOS; pedido feito pela conversa com a IA já com avisos;
- textos das 8 mensagens (`tests/unit/order-alert-text.test.ts`).
