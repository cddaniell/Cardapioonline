# Simulação de noite cheia — 27/12/2026

Roteiro: `tests/sim/simulacao-noite.ts`. Ele só roda em banco local e se recusa a rodar fora do localhost.

## O que foi simulado

- **15 lojas** (lanchonetes e pizzarias com o cardápio inicial), cada uma recebendo **1 pedido por minuto**, de 18h às 6h.
- **1000 rodadas** de 11 minutos simulados = **11.000 minutos ≈ 15 noites seguidas**. As 15 lojas recebem os pedidos ao mesmo tempo, com concorrência real no banco.
- Os pedidos passam pelas **mesmas funções do sistema**: validação do formulário, gravação do pedido, baixa de estoque, mudança de status, cancelamento, venda no balcão e reposição de estoque.
- Em cada rodada há eventos sorteados:
  - o preço muda no meio da noite, e o cliente fica com o carrinho velho;
  - a loja pausa e volta;
  - o produto com estoque contado esgota e é reposto;
  - a equipe confirma, prepara, cancela e às vezes mexe numa tela desatualizada.
- **24 tipos de cliente**, do mais tranquilo ao mais absurdo:
  - **Comuns:** retirada, entrega, troco certo, pedido de 50 itens, nome com emoji e acento, toque duplo no botão.
  - **Fraude e erro:** preço adulterado, total zero, produto e bairro de outra loja, mesma chave de envio com outro conteúdo, quantidade 0/−3/51/9999/2,5, carrinho vazio, SQL e `<script>` no nome, observação de 5.000 letras, telefone inválido, entrega sem endereço, Pix online sem Pix configurado, cupom inexistente, ids inventados, adicional de outro produto, spam do mesmo telefone (7 seguidos), campos extras enviados pelo navegador (`status`, `totalCents`, `storeId`, `tenantId`, `is_test`) e pedido com a loja pausada.

## Resultado

| | |
|---|---|
| Tentativas de pedido | **190.201** |
| Pedidos gravados | **125.656** |
| Erros inesperados (falha do sistema, não recusa de regra) | **0** |
| Regras quebradas (após descontar o falso alarme do simulador, ver abaixo) | **0** |
| Passos da equipe (confirmar → pronto → concluir) | 465.730 |
| Cancelamentos | 14.388 |
| Tela desatualizada tentando mudar pedido | 3.377 tentativas, **todas bloqueadas** |
| Vendas no balcão | 5.397 |
| Tempo para gravar um pedido (15 lojas ao mesmo tempo) | metade em até **53 ms**, 95% em até **91 ms**, pior caso 372 ms |

### Regras conferidas ao fim de cada noite (todas passaram)

- Numeração de pedidos de cada loja sem buraco nem repetição.
- Soma dos itens = subtotal. Total = subtotal + entrega − desconto + acréscimo. Nenhum total negativo.
- Status atual do pedido = último registro do histórico.
- Estoque nunca negativo. Produto "esgotado pelo estoque" nunca com estoque sobrando.
- **Visão geral = Relatórios = conta direta no banco**, e a soma do gráfico = o total. Valeu em todas as lojas e em todas as noites.
- Resumo do dia da tela de Pedidos = Relatórios.
- **Isolamento:** nenhuma loja enxergou um pedido sequer de outra, nem por loja nem por estabelecimento. Nenhum item ficou ligado a outra loja.
- Absurdos recusados 100%. Toque duplo nunca duplicou. O spam parou no 5º pedido do mesmo telefone. Os campos extras do navegador foram ignorados: o pedido entrou como "Recebido", não teste, na loja certa e com o preço do servidor.

### Telas com o banco cheio (~8.400 pedidos por loja)

Todas responderam com status 200 e **nenhum erro no navegador**. Tempos medidos:

| Tela | Tempo |
|---|---|
| Visão geral | 112–280 ms |
| Visão geral, 30 dias | 214–257 ms |
| Pedidos | 116–146 ms |
| Relatórios, 30 dias | 250–306 ms |
| Clientes | 131–157 ms |
| Estoque | 85–143 ms |
| Caixa | 86–104 ms |
| Cardápio público | 121–128 ms |

O `<script>` gravado no nome e na observação aparece como texto e não roda.

## Achados e correções (nesta PR)

1. **Lentidão que crescia a cada pedido (grave para escala).**
   - O que acontecia: a baixa de estoque de cada pedido online buscava os itens do pedido sem índice utilizável. O pedido roda em escopo de plataforma e os índices antigos começam pelo `tenant_id`, então o banco varria **todos os itens e pedidos de todas as lojas**.
   - Medida: com 74 mil pedidos, **66 ms por pedido**, e piorando sempre.
   - O mesmo acontecia com a consulta de "chegou pedido novo?", que cada painel aberto faz a cada poucos segundos: **28 ms** e crescendo.
   - Correção: migration **0044**, só aditiva, com índices por `order_id` e um índice parcial para o pulso.
   - Depois: **1,2 ms** e **4 ms**.
   - Na própria simulação, a rodada caiu de **9,5 s para ~1 s**, mesmo com o banco maior.
2. **Números que não batiam.** O "Pedidos hoje / vendido" da tela de Pedidos contava a comanda de mesa ainda aberta, e os Relatórios não contam. Agora os três usam a mesma regra (Pedidos, Visão geral e Relatórios), e há um teste cobrindo isso.
3. **Falso alarme do simulador (não é bug do sistema):**
   - "Mesma chave com outro conteúdo aceita" (56 vezes): o primeiro envio tinha sido recusado (pedido mínimo, estoque), então a chave nunca foi usada. Aceitar o segundo é o certo. A regra do simulador foi corrigida.
   - "Esgotado com estoque": a primeira versão do simulador repunha estoque direto no banco. Passou a usar a reposição do sistema e o alerta sumiu.

## Ideias de melhoria tiradas da simulação

Os números abaixo são recusas por motivo, em 190 mil tentativas.

1. **Carrinho velho (5.556 recusas de "os preços mudaram").** Hoje o pedido é recusado e o cliente precisa refazer, o que é seguro. Melhor seria mostrar o carrinho já com o preço novo, destacar o que mudou e pedir um toque para confirmar, mantendo a conferência no servidor.
2. **Estoque acabando no meio da noite (8.338 recusas de "esgotado" ou "só restam N").**
   - Mostrar "restam N" no produto quando estiver abaixo do mínimo.
   - Avisar o dono **na hora** (som e faixa no painel) quando um produto esgotar no meio do serviço, não só no aviso da Visão geral.
   - Sugerir a reposição com base na venda da noite anterior.
3. **Pedido mínimo (3.041 recusas de clientes normais).** Mostrar no carrinho, antes de finalizar, "faltam R$ X para o mínimo de entrega do seu bairro", com sugestão de bebida ou sobremesa.
4. **Loja pausada (4.365 recusas).** Mostrar no cardápio, antes de montar o carrinho, "pausado até 20h30" e o botão "me avise quando voltar" (já existe o "avise quando abrir").
5. **Limite por IP (8 pedidos a cada 10 min por IP).**
   - Risco: vários clientes na mesma rede, como o Wi-Fi de um condomínio ou o 4G da operadora, podem ser bloqueados juntos.
   - A simulação não mede isso, porque cada cliente teve um IP diferente.
   - Sugestão: pesar mais o telefone e a conta do cliente e menos o IP.
6. **Crescimento do banco.**
   - A auditoria gravou cerca de 4 linhas por pedido (188 mil linhas para 50 mil pedidos).
   - Definir o tempo de guarda (por exemplo, 12 meses) e um arquivamento mensal antes de chegar a milhões de linhas.
   - O mesmo vale para o histórico de status, com cerca de 4,6 linhas por pedido.
7. **Pulso do painel.** Mesmo com o índice, ele ainda conta todos os pedidos que já chegaram na loja. Um contador guardado na loja deixaria o custo fixo para sempre.
8. **Para ajudar o dono.**
   - Na Visão geral: tempo médio de preparo do turno, horário de pico e taxa de cancelamento com o motivo mais comum (na simulação, o cancelamento por "acabou o ingrediente" foi o motivo sorteado).
   - Botão "marcar ingrediente em falta", que esgota de uma vez todos os produtos que o usam.

## Limites desta simulação

- **1000 rodadas** de 11 minutos, ou ~15 noites completas. Rodar 1000 noites inteiras daria cerca de 10,8 milhões de pedidos e alguns dias de máquina. O tamanho escolhido já mostrou a lentidão que cresce com o volume, e ela foi corrigida.
- **Pix online** não foi testado com o banco de verdade, porque a conta sandbox do Asaas ainda não foi ligada. Foi testado só o bloqueio quando o Pix não está configurado.
- **Fora da simulação:**
  - o login da conta do cliente: os pedidos chamaram a função de gravação direto, e as regras de conta têm testes próprios;
  - o robô de WhatsApp;
  - a impressão.
- O teste das telas foi feito pelo navegador real. Os pedidos, pelas funções do servidor.
