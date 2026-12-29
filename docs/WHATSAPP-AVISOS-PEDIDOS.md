# Avisos de pedido pelo WhatsApp

## Sem a Meta (modo atual, de graça)

Enquanto a loja não conecta a API oficial da Meta, o aviso sai pelo WhatsApp do próprio aparelho da loja, com o link oficial do WhatsApp (`wa.me`):

1. Em **Pedidos** (ou **Entregas**), marque **Abrir o WhatsApp com o aviso ao mudar a etapa** (vale para aquele celular ou computador).
2. Ao tocar em *Confirmar pedido*, *Começar preparo*, *Saiu para entrega* etc., o WhatsApp abre na conversa do cliente com a mensagem da etapa já escrita.
3. O funcionário só toca em **Enviar**.

- Sem custo, sem cadastro na Meta, sem CNPJ. Não é automação de WhatsApp Web: quem envia é a pessoa, pelo app oficial.
- Balcão, mesa e pedido de teste não abrem aviso. O botão verde *Avisar cliente* no detalhe do pedido continua para reenviar.
- Ao aceitar com "Imprimir ao aceitar" ligado, abre a impressão (o navegador só deixa abrir uma janela por toque); o aviso pode ser mandado pelo botão do detalhe.
- As mensagens são as mesmas da tabela abaixo.

## Com a API oficial da Meta (automático)

Mensagens automáticas e transacionais para o cliente a cada etapa do pedido, pelo número oficial da loja (WhatsApp Cloud API da Meta). Nada de WhatsApp Web, QR clonado ou automação não oficial.

## Quem recebe (adesão e LGPD)

- **Pedido pelo link do cardápio:** o cliente toca em *Ativar avisos pelo WhatsApp* no acompanhamento e envia a mensagem pronta (`AVISOS #N código`) pelo **mesmo número do pedido**. O sistema confere assinatura da Meta, loja, número, pedido e código.
- **Pedido feito na conversa com a IA:** o cliente já está na conversa, com o número confirmado pelo próprio WhatsApp. Se a loja usa avisos, eles ficam ativos para aquele pedido e a confirmação já diz como parar.
- **Parar:** `PARAR AVISOS #N` (um pedido) ou `PARAR AVISOS` (todos daquela conversa), ou o botão *Parar avisos* no acompanhamento.
- A autorização vale só para aquele pedido. Não há mensagem promocional. Balcão, mesa, pedido de teste e pedido sem adesão ficam de fora.

## Mensagens (só com dados reais)

| Etapa | Texto (resumo) |
|---|---|
| Confirmado | "Maria, a Loja confirmou seu pedido #12. Agora ele entrou na fila de preparo." + link |
| Em preparo | "Seu pedido #12 está sendo preparado…" + link |
| Pronto (entrega) | "…está pronto e aguardando a saída para entrega." |
| Saiu para entrega | "…saiu para entrega. Fique atento…" + link (só entrega) |
| Pronto para retirada | "…está pronto. Você já pode retirar…" (só retirada) |
| Concluído | "Pedido concluído. Obrigado por pedir na Loja!" |
| Cancelado | "…foi cancelado." + "Motivo: …" só quando a loja informou |

Sem prazo, valor ou reembolso inventado. Nome com `*`, `_`, `~` ou quebra de linha é limpo. Texto em `src/lib/order-alert-text.ts`.

## Configurar no painel

*WhatsApp com IA → Avisos de pedido*:
1. **Avisar o cliente automaticamente a cada etapa** (liga/desliga).
2. **Quais etapas avisam:** cada etapa tem sua caixa (padrão: todas).
3. **Modelo de mensagem na Meta:** botão *Consultar na Meta* (ver [WHATSAPP-TEMPLATES.md](WHATSAPP-TEMPLATES.md)).

## Garantias técnicas

- **Fila transacional:** o aviso entra na fila na mesma transação da mudança de etapa. Se a mudança falhar, nada é enfileirado.
- **Uma vez por etapa:** índice único por pedido + etapa. Clique duplo, duas abas ou dois processos não duplicam.
- **Ordem:** a fila envia os avisos de um pedido na ordem em que aconteceram (horário real gravado depois de travar o pedido).
- **Aviso velho não sai:** se a fila ficou parada (Meta fora, sem internet) e o pedido avançou, só o aviso da etapa atual é enviado. O cliente não recebe "confirmado" depois de "saiu para entrega".
- **Janela de 24 horas:** dentro dela, texto livre; fora, só o modelo aprovado. Sem modelo aprovado, o aviso é ignorado (não é forçado).
- **Resultado ambíguo** (a Meta não respondeu) fica como *Resultado desconhecido* e **não** é reenviado sozinho, para não duplicar.
- **Isolamento:** cada consulta roda no escopo da loja (RLS).

## Histórico e recibos

No detalhe do pedido, *Histórico de notificações* mostra cada aviso: Aguardando → Enviado → Entregue → Lido, ou Falhou / Não enviado / Resultado desconhecido, com horário e tentativas.
- **Enviado** = a Meta aceitou a mensagem.
- **Entregue** e **Lido** só aparecem quando a Meta confirma pelo webhook assinado (`statuses`).
- Recibo atrasado ou repetido nunca faz voltar atrás ("Lido" não vira "Entregue"; "Falhou" não apaga uma entrega confirmada).
- O cliente pode ter desligado a confirmação de leitura: nesse caso "Lido" nunca aparece.

## Onde está no código

`src/server/whatsapp/order-alerts.ts` (adesão, fila, preparo, histórico), `src/server/whatsapp/outbox.ts` (envio), `src/server/whatsapp/service.ts` (webhook, recibos, PARAR AVISOS), migrations `0049_avisos_pedido.sql` e `0051_avisos_pedido_recibos.sql`.
