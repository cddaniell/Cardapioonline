# Modelo de mensagem (fora da janela de 24 horas)

A Meta só deixa a loja mandar texto livre até 24 horas depois da última mensagem do cliente. Depois disso, só com um **modelo aprovado**.

## Criar o modelo (a loja faz, no Gerenciador do WhatsApp da Meta)

- Nome: `nextmenu_pedido_v1` · Idioma: `pt_BR` · Categoria: **Utilidade**
- Corpo com 5 variáveis, sem cabeçalho nem botões com variável:

> Olá, {{1}}! O pedido #{{2}} da loja {{3}} mudou de situação para {{4}}. Acompanhe em {{5}}. Para cancelar estes avisos, responda PARAR AVISOS.

Variáveis: primeiro nome, número do pedido, nome da loja, situação, link do acompanhamento.

## Confirmar a aprovação (no NextMenu)

*WhatsApp com IA → Avisos de pedido → Consultar na Meta.* O sistema chama a API oficial
`GET /{WABA_ID}/message_templates?name=nextmenu_pedido_v1` com o token da loja e grava a situação real:

| Situação | O que acontece |
|---|---|
| Aprovado | A opção "avisar também depois de 24 horas" pode ser ligada. |
| Em análise / Pausado / Recusado (com motivo) | Fica desligada. |
| Não criado | O modelo não existe nessa conta. |

- Precisa do ID da conta (WABA), que vem do cadastro guiado da Meta. Conexão manual sem WABA: o painel avisa.
- Se a Meta recusar ou pausar depois, consultar de novo desliga a opção.
- O envio do modelo pode ser cobrado pela Meta (mensagem de utilidade). A cobrança é da Meta para a conta da loja.
- Recusa do modelo no envio não vira texto livre.
