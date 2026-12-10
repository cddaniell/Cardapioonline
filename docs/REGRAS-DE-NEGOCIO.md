# Regras de negócio

## Contas e estabelecimentos
- Uma pessoa pode ter várias contas de estabelecimento (tenants); cada uma tem assinatura própria.
- Quem cria o estabelecimento vira **Proprietário**. Novo tenant começa no plano **Gratuito**, status `ativa`.
- Slug: 3–50 caracteres `a-z 0-9 -`, sem hífen no início/fim ou duplo, único na plataforma, fora da lista de reservados.
- Publicar exige assinatura não restrita e, **quando o envio de e-mail está ativo**, e-mail confirmado. Com o envio desligado, a confirmação não é exigida (ninguém fica esperando um e-mail que não chega). Cadastro, criação da loja e configurações nunca dependem da confirmação. Loja não publicada só aparece em prévia para a equipe.
- Estabelecimento **suspenso**: cardápio fora do ar e painel sem permissões; motivo obrigatório e auditado.

## Cobrança da plataforma: percentual sobre os pedidos
- **Não há planos nem mensalidade.** Todos os estabelecimentos têm todos os recursos (pacote interno `completo`).
- A plataforma cobra um percentual dos pedidos, definido por um **perfil de taxa**. O perfil **padrão** vale para quem não tem perfil próprio e é o exibido no site.
- **Modos de percentual**
  - **Fixo**: um percentual para todo pedido. Ex.: 5%.
  - **Por faixas de faturamento mensal (progressivo)**: cada parte do faturamento do mês paga a taxa da faixa em que cai. Ex.: 6% até R$ 10.000 e 4% acima. Um pedido que atravessa a fronteira é dividido entre as faixas. O acumulado zera no dia 1º (fuso de São Paulo).
- **Opções de qualquer modo**: base de cálculo (**produtos**, sem entrega, ou **total** com entrega); **mínimo** e **máximo** por pedido; **teto mensal**.
- Ordem do cálculo: base → percentual → arredondamento meio-centavo-para-cima (uma vez) → mínimo → máximo → teto do mês. Pedido de valor zero não paga.
- Só **pedidos concluídos** feitos pelo **cardápio online** (canal `online`) geram taxa. Pedidos de balcão (`pdv`) e de mesas (`mesa`) **não pagam taxa**.
- **Sem teto mensal** no perfil padrão (decisão atual; o teto continua disponível por perfil).
- Pedido parado sem conclusão: a loja é avisada e o caso aparece no admin. **Não há cobrança automática** de pedido parado.
- Só **pedidos concluídos** geram taxa. Cancelados não pagam. Pedido concluído não pode ser cancelado no painel; se a taxa precisar ser devolvida (pedido de teste, engano), o superadministrador **estorna** com motivo e o valor vira crédito na fatura seguinte.
- A taxa é **congelada no pedido** (perfil, percentual e valor) no momento da conclusão: mudar o perfil depois não altera pedidos antigos.
- **Isenções**: `cortesia` não paga; `teste` não paga até `trial_ends_at`.
- **Mês da taxa**: o mês da conclusão no fuso da loja. Faixas e teto somam só pedidos com taxa (não os isentos).
- **Fatura**: uma por estabelecimento e mês, fechada pelo superadministrador a partir do dia 2 do mês seguinte (fuso de São Paulo), em ordem de meses. Fechar de novo não duplica. Vencimento: 7 dias após o fechamento. Valor = taxas − créditos; crédito maior que as taxas sobra para a próxima fatura (fatura "Sem valor a pagar").
- **Pagamento**: por enquanto registrado manualmente no admin (sem cobrança real). Fatura vencida aparece como "Vencida" no admin e na loja, mas **não** muda a situação da assinatura automaticamente.
- **Alertas de fuga de taxa** (só avisam): pedidos online abertos há mais de 24 h; 30% ou mais de cancelamentos com pelo menos 5 pedidos em 30 dias.
- **Cobrança**: fatura mensal com extrato pedido a pedido (Etapa 5, entregue). Pedidos pagos por Pix online poderão ter a taxa retida por split no provedor (Etapa 6; Asaas ou Mercado Pago, a definir); pedido com taxa retida não entra de novo na fatura.
- **Atraso**: `inadimplente` → **7 dias de carência** após o vencimento; depois, restrito: recursos bloqueados no servidor e publicação impedida; só "Taxas e cobrança" segue acessível.
- Toda criação/alteração de perfil e atribuição a um estabelecimento fica na auditoria.

## Cardápio (Etapa 1)
- Categoria normal ou **pizza**. Na pizza, cada produto é um sabor, com tamanhos de mesmo nome (ex.: Média, Grande); o cliente escolhe até N sabores (1 a 4) no mesmo tamanho.
- Preço da pizza com vários sabores, escolhido pela loja: **sabor mais caro** (padrão) ou **média** (arredondada para cima no centavo).
- Produto tem preço único **ou** tamanhos com preço próprio. Valores em centavos.
- Adicionais em **grupos reutilizáveis** com mínimo e máximo de escolhas e preço por opção (0 = grátis). Ex.: "Escolha o ponto" (mín. 1, máx. 1), "Extras" (até 5), "Borda".
- Definir ou mudar preço (produto, tamanho ou opção) exige a permissão `precos.alterar` e fica na auditoria com o valor anterior e o novo. As demais edições exigem `cardapio.editar`.
- Esgotado/disponível a um toque na lista. Produto duplicado nasce **esgotado**, para a loja revisar antes de vender.
- Nada é apagado: produtos, grupos e opções são **arquivados** (pedidos antigos guardam a cópia do nome e do preço). Categoria só é arquivada vazia.
- Foto: JPG, PNG ou WebP, até 8 MB; o sistema reduz e remove metadados. O endereço público não revela a loja.
- Limites por loja: 60 categorias, 1.000 produtos ativos, 10 tamanhos por produto, 40 opções por grupo.

## Vitrine, horários e entrega (Etapa 2)
- Cada loja tem o seu **fuso** (padrão Brasília). Aberta/fechada é sempre calculado no fuso da loja, no servidor.
- Até **4 turnos por dia**. Fechar antes ou no mesmo horário de abrir = **fecha no dia seguinte** (ex.: 18:00–02:00). `00:00`–`00:00` = 24 horas. Turnos encavalados, inclusive a madrugada invadindo o dia seguinte, são recusados.
- **Datas especiais** valem no lugar do horário da semana: fechado o dia todo ou horário próprio. Não aceita data passada.
- **Pausa** tem prioridade sobre o horário: 30 min, 1 h, 2 h (volta sozinha) ou até reabrir. Quem pode mudar status de pedidos pode pausar; horários e entrega exigem `loja.configurar`.
- Loja sem horário cadastrado não mostra "aberta" nem "fechada" na vitrine.
- Entrega e/ou retirada (pelo menos uma). Para entregar, pelo menos um bairro ativo. Cada bairro: taxa (0 = grátis), pedido mínimo (0 = sem mínimo), tempo de 5 a 240 min. Bairro removido é arquivado. Mudança de taxa vai para a auditoria.
- Pagamento na entrega ou retirada: dinheiro, cartão e/ou Pix (pelo menos um). Pix online fica para a Etapa 6.
- Vitrine mostra só o que é público: categorias visíveis, produtos não arquivados (esgotado aparece marcado), opções disponíveis, bairros ativos. Nada de ids internos.
- Cores da loja: o texto se ajusta (branco ou escuro) e a cor usada como texto é escurecida até contraste 4,5:1.

## Pedidos online (Etapa 3)
- O cliente não cria conta: informa nome e WhatsApp. Os dados para a próxima compra ficam só no aparelho dele.
- Loja fechada ou pausada não recebe pedido (o cliente pode montar o carrinho e enviar quando abrir). Loja sem horário cadastrado recebe.
- Produto: tamanho obrigatório quando houver; adicionais respeitam mínimo e máximo de cada grupo; até 50 unidades por item e 50 itens por pedido.
- Pizza: até N sabores (da categoria) no mesmo tamanho; preço pelo mais caro ou pela média, conforme a loja.
- Entrega exige bairro atendido, rua e número; aplica a taxa e o pedido mínimo do bairro. Retirada não tem taxa.
- Dinheiro: troco opcional, precisa ser maior que o total.
- O pedido grava **cópia** de nome e preço de produtos e adicionais e do nome do bairro.
- Canal `online` (pagará a taxa da plataforma na Etapa 5); `balcao` e `mesa` não pagam.
- Limite: 8 pedidos por IP e 5 por telefone a cada 10 minutos, por loja.
- Acompanhamento por link assinado; quem não tem o link não vê o pedido.

## Painel de pedidos (Etapa 4)
- Caminho do pedido: Recebido → Confirmado → Em preparo → Saiu para entrega (entrega) ou Pronto para retirar (retirada) → Concluído. Não dá para pular etapas nem voltar.
- Cancelar: em qualquer etapa antes de concluir, com motivo obrigatório (3 a 200 caracteres). O cliente vê o motivo no acompanhamento.
- Se duas pessoas mexem no mesmo pedido, vale a primeira; a segunda recebe aviso e a tela se atualiza.
- Permissões: `pedidos.visualizar` vê; `pedidos.atualizar_status` avança; `pedidos.cancelar` cancela.
- Pedido parado: Recebido há 10 minutos ou mais sem confirmação. O painel avisa (faixa, destaque, som a cada minuto). Não há cobrança automática.
- Resumo do dia no fuso da loja: pedidos e valor vendido não contam cancelados; ticket médio = vendido ÷ pedidos.
- Avisar o cliente é feito pelo WhatsApp de quem está no painel, com a mensagem pronta; a página de acompanhamento já mostra a situação sozinha.

## Primeiras lojas (Etapa 7)
- **Primeiros passos**: logo, produtos, horários, bairros (se faz entrega), cardápio publicado e pedido de teste. A porcentagem conta só esses passos; e-mail confirmado aparece quando o envio de e-mail está ligado.
- **Pedido de teste**: botão em Pedidos (quem pode avançar pedidos). Usa o primeiro produto disponível sem adicional obrigatório (tamanho mais barato), retirada, Pix, "Cliente de teste". Toca o aviso, aparece com o selo "Teste", pode ser impresso e concluído. Não gera taxa, não entra nas vendas, nos mais vendidos, nos alertas nem no funil. Até 5 por hora por loja. Usa o próximo número da loja.
- **Loja de demonstração**: o superadmin marca uma loja existente. O cardápio aparece com aviso, não aceita pedido, não aparece no Google e vira o "Ver um cardápio de exemplo" do site. Nenhum dado é inventado.
- **Cartaz**: A4 ou A5, com logo, nome, QR Code do cardápio, endereço e WhatsApp.
- **Privacidade (LGPD)**: o cliente pede para ver ou apagar os dados em `/loja/[slug]/privacidade` e recebe um protocolo. A loja confirma pelo WhatsApp e responde em até 15 dias. Ver: a loja envia os dados e marca atendido. Apagar: anonimiza os pedidos finalizados daquele telefone; com pedido em andamento, só depois de concluir ou cancelar. Recusar exige motivo. Limites: 3 por telefone por dia em cada loja e 5 por IP por hora.
- **Funil de ativação (admin)**: cadastradas → com produto → publicadas com produto → primeiro pedido real → vendendo (pedido real nos últimos 7 dias). Lojas paradas aparecem com o passo em que pararam e o WhatsApp para contato.

## Pix online (Etapa 6)
- **Quem recebe**: o dinheiro cai na conta Asaas **da loja**. A loja conecta a conta em **Pix online** (`/dashboard/pagamentos`) colando a chave de API; conferimos a chave no Asaas e cadastramos o aviso de pagamento sozinhos. A chave nunca volta para a tela.
- **Quando aparece**: só se a plataforma ligou (`ASAAS_PLATFORM_WALLET_ID`), a loja conectou e ligou, e o Pix está ativo nas formas de pagamento. Lojas de demonstração e a pré-visualização não oferecem.
- **Cliente**: escolhe "Pix agora pelo celular" e informa o CPF de quem paga (o banco exige; não fica gravado). Vê QR code, copia e cola, prazo e "Já paguei". "Pix na entrega/retirada" continua existindo.
- **Pedido**: fica "Aguardando pagamento" e **não aparece nem toca** no painel até o Pix ser pago. Pago → vira "Recebido", toca o alarme e mostra "Pix pago" na lista, no detalhe, na comanda ("PAGO pelo Pix – não cobrar") e na mensagem do WhatsApp. O tempo de "pedido parado" conta do pagamento.
- **Prazo**: 30 minutos. Sem pagamento, a cobrança é apagada no Asaas e o pedido é cancelado ("O Pix não foi pago em 30 minutos."). Se o Pix cair depois disso, é devolvido sozinho.
- **Confirmação**: sempre consultando a cobrança no Asaas com a chave da loja. O aviso do Asaas só diz "olhe esta cobrança"; o conteúdo dele não é usado como prova.
- **Cancelamento**: pedido cancelado com Pix pendente → cobrança apagada. Com Pix pago → o valor é devolvido ao cliente pelo Asaas. Se a devolução falhar, o detalhe do pedido mostra "Devolver Pix ao cliente" para tentar de novo.
- **Taxa**: no Pix online a taxa prevista (5% sobre os produtos, pelo perfil da loja) já vai para a carteira da plataforma no split. Na conclusão a taxa definitiva é calculada como nos outros pedidos e o valor retido entra como crédito na fatura do mês — a loja nunca paga duas vezes. Pedido cancelado não gera taxa; o split volta junto com a devolução.
- **Desconectar**: bloqueado enquanto houver Pix aguardando pagamento.

## Pedidos (regras gerais)
- Preço, adicionais, taxa e total sempre recalculados no servidor; divergência → pedir revisão do carrinho.
- Chave de idempotência por envio: repetir o mesmo envio devolve o mesmo pedido; mesma chave com outros dados → conflito.
- Transições válidas: ver "Painel de pedidos". A situação `pronto` existe para a futura tela da cozinha; o pedido online vai do preparo direto para a saída ou retirada.
- Abrir o link do WhatsApp **não** confirma o pedido nem comprova envio da mensagem.
- Número do pedido sequencial por loja.

## Estoque e financeiro (fases 3–4)
- Baixa de estoque uma única vez por item de pedido (restrição única na origem da movimentação).
- Cancelamento gera estorno conforme o estágio (antes do preparo: devolve insumos; depois: registra perda).
- Faturamento ≠ dinheiro recebido. Lucro exibido é estimativa gerencial, não contábil.
- Recibos internos não são documentos fiscais.
