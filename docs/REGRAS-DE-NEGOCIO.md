# Regras de negócio

## Contas e estabelecimentos
- Uma pessoa pode ter várias contas de estabelecimento (tenants); cada uma tem assinatura própria.
- Quem cria o estabelecimento vira **Proprietário**. Novo tenant começa no plano **Gratuito**, status `ativa`.
- Slug: 3–50 caracteres `a-z 0-9 -`, sem hífen no início/fim ou duplo, único na plataforma, fora da lista de reservados.
- Publicar exige assinatura não restrita e, **quando o envio de e-mail está ativo**, e-mail confirmado. Com o envio desligado, a confirmação não é exigida (ninguém fica esperando um e-mail que não chega). Cadastro, criação da loja e configurações nunca dependem da confirmação. Loja não publicada só aparece em prévia para a equipe.
- Estabelecimento **suspenso**: cardápio fora do ar e painel sem permissões; motivo obrigatório e auditado.

## Cobrança da plataforma: planos mensais
- **Sem taxa por pedido.** A plataforma cobra só a mensalidade. Pedidos novos nascem com `commission_enabled = false` e o Pix online não divide o valor. As taxas dos pedidos antigos continuam no banco como histórico.
- **Planos** (todos com todos os recursos): Essencial R$ 79,99 (até 300 pedidos online concluídos no mês), Pro R$ 149,99 (301 a 470), Premium R$ 229,99 (acima de 470). IA do WhatsApp por dia: 100 respostas no Essencial; Pro, Premium, teste e cortesia sem limite (cada conversa tem teto de 30 respostas por dia contra abuso).
- **Assinatura**: obrigatória para usar o painel e publicar. O proprietário escolhe o plano, informa nome ou razão social e CPF/CNPJ e confirma em `/assinar`. A tela mostra antes o valor, o fim do teste e o mês da primeira fatura.
- **Teste grátis**: 14 dias a partir da confirmação, uma vez por loja e uma vez por CPF/CNPJ. Quem cancela e assina de novo começa sem teste.
- **Contagem**: só pedidos do canal `online` concluídos e não de teste. Balcão, mesa e cancelados não contam. Nada é bloqueado ao passar do limite: aviso aos 80% e aos 100%.
- **Plano do mês**: a fatura sai no plano da quantidade de pedidos do mês, para cima ou para baixo.
- **Fatura**: uma por estabelecimento e mês, fechada pelo superadministrador a partir do dia 2 do mês seguinte (fuso de São Paulo), em ordem de meses. Proporcional aos dias depois do teste e até o cancelamento. Fechar de novo não duplica. Vencimento: 7 dias depois do fechamento.
- **Pagamento**: registrado manualmente no admin enquanto a cobrança automática no Asaas não estiver configurada.
- **Cancelamento**: no painel, digitando CANCELAR; o cardápio sai do ar. Durante o teste, nada é cobrado.
- **Cortesia**: o superadministrador isenta a loja (não precisa assinar).
- **Atraso**: `inadimplente` → **7 dias de carência** após o vencimento; depois, restrito: recursos bloqueados no servidor e publicação impedida; só "Plano e cobrança" segue acessível.
- **Alertas** (só avisam): pedidos online abertos há mais de 24 h; 30% ou mais de cancelamentos com pelo menos 5 pedidos em 30 dias.
- Assinar, cancelar, cortesia, fechar mês e registrar pagamento ficam na auditoria.

## Conta do cliente e termos do cliente
- Pedido pelo cardápio online só com conta de cliente (uma conta para todas as lojas) e aceite dos termos do cliente e da política (18+). Pedido de balcão, mesa e PDV continua sem conta.
- Mudou `CUSTOMER_TERMS_VERSION` (`src/lib/legal.ts`): o cliente aceita de novo antes do próximo pedido.
- Até 3 pedidos em andamento por conta em cada loja; 5 pedidos a cada 10 minutos por conta.
- A loja pode bloquear a conta de um pedido dela (motivo obrigatório); vale só naquela loja e pode ser liberado.
- Excluir a conta apaga nome, e-mail, telefone e senha; os pedidos continuam com as lojas e a prova do aceite fica.

## Termos de uso e privacidade
- A conta só é criada com a caixa de aceite marcada (18 anos ou mais, termos e política). Cada aceite grava versão, data, IP e navegador em `term_acceptances` (só inserção).
- Mudou `TERMS_VERSION` (`src/lib/legal.ts`): todos aceitam de novo antes de usar o painel. Funcionário cadastrado pela loja aceita no primeiro acesso.
- Razão social, CNPJ, endereço, cidade do foro e e-mail de privacidade ficam em Admin → Configurações → Dados da empresa e aparecem no rodapé, nos termos e na política.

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
- Pelo cardápio online, o cliente pede com a conta de cliente (veja "Conta do cliente"). Nome e WhatsApp vêm da conta e podem ser trocados no pedido.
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
