# Liberação comercial

## Catálogo mensal

A proposta `mensal-br-v1` registra R$ 99,99 até 150 pedidos, R$ 199,99 de 151 a 250 e R$ 299,99 a partir de 251. O site identifica essas faixas como oferta em preparação. O painel estima a faixa usando a quantidade exibida no extrato selecionado. A estimativa usa a contagem histórica do modelo de comissão. A política de volume para contratação pode ter outra base.

As rotas existentes continuam mostrando o contrato vigente. A implementação de contratação e faturamento exige definir quando um pedido entra no volume, como tratar múltiplas lojas e créditos, qual será a política de transição e quais serão as condições do anual. Valide essas regras antes de emitir novas faturas.

## Homologação por loja piloto

1. WhatsApp. Confirme conta Meta, número e permissões, configure o webhook e envie uma mensagem de teste de um aparelho autorizado. Verifique envio, pausa, atendimento humano e retomada. Agende o processador e confira fila, tentativas e ocorrências.
2. Pix. Conecte uma conta Asaas autorizada e verifique valor, conta de recebimento, split quando aplicável, cancelamento, reembolso e conciliação.
3. Operação. Percorra o pedido do checkout até a entrega e confira a cozinha, a impressão, o caixa e os relatórios com dois operadores. Valide a restauração em banco descartável.
4. Liberação. Ative em uma loja por vez. Registre o responsável, os resultados e o horário de ativação. Preserve o acesso aos pedidos em andamento caso uma integração seja pausada.

O proprietário precisa indicar a loja e o número piloto, disponibilizar o acesso autorizado às contas Meta e Asaas e aprovar as regras comerciais, os termos e a janela de ativação. Credenciais devem ser configuradas pelo canal seguro da hospedagem.
