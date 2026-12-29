# Robô do WhatsApp: como a loja conecta

O robô usa a **API oficial do WhatsApp (Meta)**. Cada loja usa o próprio número e o próprio app da Meta. Nenhuma senha passa pela plataforma por chat: tudo é colado direto no painel e fica criptografado.

## Antes de começar
- Um número de telefone **que não esteja no app WhatsApp do celular** (o número da API não pode ficar no app ao mesmo tempo). Pode ser um chip novo só para o robô.
- Uma conta do Facebook da loja.

## Passo a passo
1. Entre em **developers.facebook.com** → *Meus apps* → *Criar app* → tipo **Negócios** → adicione o produto **WhatsApp**.
2. Em **WhatsApp → Configuração da API**: *Adicionar número de telefone*, preencha o nome da loja e confirme o código por SMS.
3. Copie a **Identificação do número de telefone** (Phone number ID).
4. Token permanente: **Configurações do negócio → Usuários → Usuários do sistema → Adicionar** (função Admin) → *Atribuir ativos* (o app, com controle total) → *Gerar token* com as permissões `whatsapp_business_messaging` e `whatsapp_business_management`, validade **Nunca**.
5. Chave secreta: no app, **Configurações do app → Básico → Chave secreta do app → Mostrar**.
6. No painel da NextMenu: **Robô do WhatsApp** → cole os três dados → *Conectar WhatsApp*.
7. O painel mostra a **URL de callback** e o **Verificar token**. Na Meta: **WhatsApp → Configuração → Webhook → Editar**, cole os dois e salve. Em *Campos do webhook*, assine **messages**.
8. Pronto: o painel mostra "Aviso confirmado pela Meta". Mande "oi" para o número da loja de outro celular para testar.
9. Para atender clientes de verdade, a Meta pede que o app esteja **publicado** (modo ativo) e que um meio de pagamento esteja cadastrado na conta do WhatsApp Business (só é cobrado o que for usado; responder quem mandou mensagem é grátis).

## O que o robô faz
- Responde qualquer mensagem com a saudação, a situação da loja (aberta/fechada) e três botões: **Ver cardápio**, **Meu pedido**, **Falar com atendente**.
- **Meu pedido**: situação do último pedido feito com aquele número e o link de acompanhamento.
- **Falar com atendente**: o robô fica quieto com aquele cliente por 2 horas e o painel avisa. A equipe responde pelo WhatsApp e toca em "Devolver ao robô" quando terminar. O cliente também pode mandar "menu".
- Perguntas de horário e endereço são respondidas sozinhas.
- O robô **só responde**: nunca manda mensagem por conta própria.

## Conversa com IA (opcional)
Com a IA ligada, o cliente pode escrever do jeito dele ("tem pizza de calabresa?", "quanto fica a entrega no Centro?", "vocês abrem domingo?"). O robô responde com os dados da loja e manda o link do cardápio para fazer o pedido.

- **Liga em dois níveis:** a plataforma ativa a IA (segredo `ANTHROPIC_API_KEY` no servidor) e cada loja liga ou desliga em **Robô do WhatsApp → Conversa com IA**. **Já vem ligada** quando a loja conecta o número.
- **Só com plano:** a IA responde durante o teste grátis, com plano ativo ou cortesia. Com a mensalidade em atraso, ela pausa (o robô de botões continua) e volta sozinha quando a loja regulariza.
- **O que a IA sabe:** só o que a vitrine já mostra: cardápio com preços, esgotados, horários, situação agora, endereço, bairros/zonas com taxa e prazo, formas de pagamento e o último pedido daquele número.
- **O que ela não faz:** não anota pedido pela conversa (o pedido é sempre pelo link, onde os preços são conferidos), não inventa preço nem promoção e não manda link de outro site (links estranhos são apagados antes de enviar).
- **Reclamação ou problema:** a IA passa para a equipe ("Falar com atendente") e o robô fica quieto com aquele cliente.
- **Botões continuam:** quem toca nos botões recebe a resposta fixa, sem IA. Se a IA falhar ou demorar, o robô de botões responde no lugar.
- **Limites:** respostas com IA por loja por dia conforme o plano: Essencial 100; Pro e Premium sem limite diário (teste grátis e cortesia também). O dia zera à meia-noite (horário de São Paulo). `WHATSAPP_AI_DAILY_LIMIT` só reduz o teto de todas as lojas. Cada cliente recebe no máximo 30 respostas da IA por dia (antiabuso). Passando disso, o robô de botões responde até o dia seguinte.
- **Privacidade:** vai para a IA o texto da conversa (últimas 12 mensagens) e os dados públicos da loja. O telefone e o nome do cliente **não** vão.
- **Modelo:** `claude-haiku-5-5` por padrão, o mais barato (menos de R$ 0,01 por resposta). Para respostas mais caprichadas (e cerca de 30 vezes mais caras), troque `WHATSAPP_AI_MODEL` para `claude-sonnet-5-5` ou `claude-opus-5-5`.

### Quanto custa (exemplo: lanchonete com 100 pedidos por noite)
Quem paga é a plataforma: a Anthropic cobra as respostas da IA e o Google cobra os áudios. Preços de dezembro de 2026
(confira em platform.claude.com/docs/en/about-claude/pricing e cloud.google.com/speech-to-text/pricing):

- **IA (Claude Haiku 5.5, o modelo mais barato):** US$ 0,10 por milhão de tokens de entrada e US$ 0,50 de saída.
  As instruções e o resumo da loja (cerca de 3.500 tokens numa loja com 60 itens) são iguais para todos os clientes
  e ficam em cache: nas mensagens seguintes saem por 1/10 do preço. Resultado: cerca de **US$ 0,0003 por resposta**.
- **Áudio (Google Speech-to-Text):** US$ 0,016 por minuto, cobrado por segundo. Um áudio de 15 segundos custa US$ 0,004.

| Noite com 100 pedidos | Respostas da IA | Áudios | Custo da noite | Custo no mês (30 noites) |
|---|---|---|---|---|
| Normal: 60 clientes falam com o robô, 3 respostas cada, 20 áudios de 15 s | 180 (US$ 0,05) | 5 min (US$ 0,08) | US$ 0,13 (cerca de R$ 0,75) | US$ 4 (cerca de R$ 22) |
| Movimentada: os 100 falam com o robô, 5 respostas cada, 50 áudios de 20 s | 500 (US$ 0,15) | 17 min (US$ 0,27) | US$ 0,42 (cerca de R$ 2,30) | US$ 13 (cerca de R$ 70) |

Valores em reais com o dólar a R$ 5,50, sem o IOF do cartão. Ou seja: de **1 a 3 centavos por pedido**.
Pro e Premium não têm limite diário de respostas, então a noite movimentada não trava a IA. Para pôr um teto de custo
em todas as lojas, use `WHATSAPP_AI_DAILY_LIMIT` (ex.: 800, cerca de US$ 0,40 por dia por loja no pior caso).

**Acompanhar o custo de verdade:** em **Admin → Financeiro → Custo da IA do WhatsApp** aparecem o total do mês,
a projeção para 30 dias, o custo médio por resposta e o custo de cada loja, calculados pelo uso real de cada
mensagem (tokens que a Anthropic informou e segundos de áudio que o Google cobrou). Só números são guardados,
sem texto da conversa nem telefone, por 13 meses.

### Ativar na plataforma (Firebase)
1. Crie uma conta em **platform.claude.com**, cadastre um meio de pagamento e defina um **limite de gasto mensal** (Settings → Limits).
2. Crie uma chave em **API Keys**. **Não cole a chave no chat nem em arquivos.**
3. No Cloud Shell (https://shell.cloud.google.com):
   `firebase apphosting:secrets:set ANTHROPIC_API_KEY --project cardapio-onlinee`
   Cole a chave quando ele pedir e responda **sim** para liberar o acesso ao backend `cardapio`.
4. No `apphosting.yaml`, adicione `ANTHROPIC_API_KEY` vindo do segredo (e, se quiser, `WHATSAPP_AI_DAILY_LIMIT`) e publique.
5. Confira em **Admin → Configurações → Integrações**: "IA do robô do WhatsApp: ligada".

### Áudios do cliente (opcional)
Com a IA ligada, o robô também ouve áudios de até 1 minuto: o áudio é baixado pela API oficial da Meta,
vira texto no **Speech-to-Text do Google Cloud** e a IA responde por escrito, como se o cliente tivesse digitado.
No histórico da conversa, a mensagem aparece com 🎤 e o texto entendido. O áudio em si não é guardado.

- Sem a escuta ligada (ou se o Google falhar), o robô responde: "Recebi seu áudio, pode escrever?" com os botões.
- Conta no limite diário de IA da loja (`WHATSAPP_AI_DAILY_LIMIT`). Com atendente humano na conversa, o robô não responde, mas a equipe vê o texto do áudio.
- Não há chave nova: o servidor usa a própria conta de serviço do Google (a mesma do Firebase).
- Custo: cobrado pelo Google por minuto de áudio, na mesma conta do Firebase. Confira o preço atual em cloud.google.com/speech-to-text/pricing antes de ligar.

Para ativar (no projeto `cardapio-onlinee`):
1. Em https://console.cloud.google.com/apis/library/speech.googleapis.com?project=cardapio-onlinee, toque em **Ativar**.
2. Em **IAM** (https://console.cloud.google.com/iam-admin/iam?project=cardapio-onlinee), encontre a conta de serviço usada pelo App Hosting
   (`firebase-app-hosting-compute@cardapio-onlinee.iam.gserviceaccount.com`) e adicione o papel **Cloud Speech Client**.
3. No `apphosting.yaml`, adicione a variável `WHATSAPP_AUDIO_DRIVER` com o valor `google` e publique.
4. Confira em **Admin → Configurações → Integrações**: "Áudios no WhatsApp: ligado".

Opcional: `WHATSAPP_AUDIO_MODEL` (padrão `long`). Em testes, `GCE_METADATA_HOST` e `SPEECH_API_URL` apontam para o servidor falso.

## Problemas comuns
| Mensagem no painel | O que fazer |
|---|---|
| Token do WhatsApp inválido ou vencido | Gere o token permanente (passo 4) e conecte de novo. O token temporário de 24 h expira. |
| Identificação do número não encontrada | Confira o Phone number ID (não é o número de telefone). |
| Falta salvar o aviso na Meta | Faça o passo 7. |
| Badge "IA: ainda não disponível" | A plataforma ainda não tem o segredo `ANTHROPIC_API_KEY` (veja "Ativar na plataforma"). |
| Última falha ao responder | Veja o texto: em geral, app não publicado ou número sem pagamento cadastrado na Meta. |

## Fila de saída

A migration 0025 adiciona uma fila por loja. A primeira tentativa é feita após a gravação da resposta. Agende `npm run whatsapp:outbox` a cada minuto no ambiente da aplicação, com o mesmo banco e chave de criptografia, para recuperar respostas pendentes. Depois que o agendamento for validado, configure `WHATSAPP_OUTBOX_DEFER=1` para iniciar o envio depois da resposta HTTP do webhook. A fila permanece no banco se a execução posterior for interrompida. O comando também classifica como desconhecido um envio interrompido sem confirmação. Em ambiente de execução enxuto, disponibilize as dependências do TypeScript e do tsx para o comando.

Uma resposta explícita de limite da Meta permite nova tentativa com espera crescente, até quatro tentativas e dentro do prazo de 15 minutos. Em erro de rede, resposta 5xx ou envio interrompido, confira a conversa no WhatsApp antes de responder manualmente. O painel mostra o último erro da conexão. O texto da fila é esvaziado ao finalizar e o registro segue a retenção existente. Pausar o robô interrompe novas retiradas da fila.

A fila usa nova tabela e mantém compatibilidade com as conversas existentes. Para reverter o código, desative `WHATSAPP_OUTBOX_DEFER`, verifique pendências e envios sem confirmação primeiro e suspenda o comando agendado. Preserve a migration aplicada e o histórico na base.

### Hospedagem sem cron local

Configure `WHATSAPP_OUTBOX_JOB_TOKEN` como segredo de runtime, com valor aleatório de pelo menos 32 caracteres. Agende uma requisição POST por minuto a `/api/tarefas/whatsapp` com o cabeçalho `Authorization: Bearer <segredo>`. A URL aceita somente POST e não recebe identificador de loja. O processamento usa os vínculos da fila e o escopo de cada tenant. Valide a resposta em ambiente de teste antes de ativar o envio diferido. Use apenas um agendamento regular por ambiente e guarde o token no cofre da hospedagem e do agendador. No Firebase, vincule o segredo de runtime ao backend antes de publicar.

## Passo a passo no painel

Em **WhatsApp com IA**, o dono da loja segue 6 etapas, com o progresso marcado sozinho:

1. Separar o que precisa (Facebook da loja e um número fora do app WhatsApp).
2. Criar o app na Meta (link direto).
3. Colar identificação do número, token permanente e chave secreta do app (onde achar cada um está na tela).
4. Colar a URL de callback e o Verificar token na Meta, assinar `messages` e tocar em **Testar conexão**.
5. Ligar a IA e escolher o nome do atendente virtual e o jeito de falar (descontraído, simpático ou mais formal).
6. Mandar um "Oi" de outro celular. A etapa fica feita quando a primeira mensagem chega.

Para testar como dono de restaurante, crie uma loja com outra conta e siga as etapas com um número seu.

## Conversa mais natural
- Mensagens seguidas do cliente ("oi" / "tem pizza?" / "de calabresa") viram **uma resposta só**. A IA espera 3 s (`WHATSAPP_AI_GROUP_MS`); se chegar outra mensagem, quem responde é a mais nova, lendo a conversa toda.
- A IA marca a mensagem como lida e mostra "digitando..." enquanto pensa.
- Áudio de até 1 minuto vira texto (Google Speech-to-Text) e a IA responde como se fosse escrito. Áudio que não deu para entender: o robô pede para escrever ou mandar um mais curto.
- Nome do atendente e jeito de falar: escolhidos pela loja no passo a passo.

## Atender pelo celular (sem o app do WhatsApp)

O lojista atende pelo **painel da NextMenu no celular**, como se fosse um app de conversas:

1. No celular, abra o painel e instale: no Android (Chrome) aparece **Instalar app**; no iPhone, no **Safari**,
   toque em **Compartilhar → Adicionar à Tela de Início** (iOS 16.4 ou mais novo).
2. Abra pelo ícone da NextMenu, vá em **Conversas** (barra de baixo) e toque em **Ligar avisos neste aparelho**.
   Use **Mandar aviso de teste** para conferir.
3. Pronto: quando um cliente tocar em "Falar com atendente", ou escrever com o robô pausado ou desligado,
   chega um aviso no celular. Tocar no aviso abre a conversa direto. A resposta sai pelo número do robô.

Regras:
- Um aviso por conversa a cada 90 segundos (cliente que manda várias mensagens seguidas não enche o celular).
- Só recebe quem é da equipe ativa da loja. Funcionário desativado deixa de receber na hora.
- Aparelho desinstalado é apagado sozinho no primeiro aviso que falhar.
- A tela de conversas se atualiza sozinha a cada 8 segundos enquanto está aberta.
- Chaves: o servidor usa `WEB_PUSH_PUBLIC_KEY` e `WEB_PUSH_PRIVATE_KEY` se existirem; senão, gera um par fixo a partir
  da `APP_ENCRYPTION_KEY`. Nada a configurar. Trocar a `APP_ENCRYPTION_KEY` exige ligar os avisos de novo em cada aparelho.
- O aviso sai só para os serviços oficiais dos navegadores (Google, Apple, Mozilla, Microsoft), sem custo.


## IA anota o pedido pela conversa

Para clientes com pouca prática de internet: eles pedem escrevendo ou por áudio, do jeito que falariam com uma pessoa.

1. A IA entende os itens (nome, tamanho, sabores, adicionais, quantidade, observação), entrega ou retirada,
   endereço, pagamento (e troco) e nome. Pergunta só o que faltar.
2. A IA devolve **códigos curtos do cardápio** (P3, T2, G1.2, B1), nunca preços. O servidor confere tudo com o
   cardápio do banco (mesma regra de preço do carrinho, `priceCart`) e **monta o resumo** com os valores:
   itens numerados, subtotal, entrega, total, endereço, pagamento, nome e tempo estimado.
3. O resumo vai com os botões **✅ Sim, confirmar** e **✏️ Mudar pedido**, e pede para responder **SIM**.
4. Só um SIM claro (ou o botão) cria o pedido. "Sim, mas sem cebola" não confirma: volta para a IA ajustar.
   O resumo vale 30 minutos; preço mudou ou loja fechou no meio do caminho → o pedido não é criado e o cliente é avisado.
5. O pedido entra como **pedido online normal** (`placeOrder`): aparece em Pedidos com o aviso de som, marcado
   **Pelo WhatsApp**, e a loja aceita ou recusa. O cliente recebe o número e o link de acompanhamento.

Detalhes:
- Entrega por mapa ou loja que exige localização: a IA pede a **localização pelo WhatsApp** (clipe → Localização).
  O servidor usa a última localização das últimas 3 horas para achar a zona e a taxa. As coordenadas não vão para a IA.
- Pagamento na entrega/retirada (dinheiro, cartão ou Pix na hora). Pix online antecipado continua só pelo link.
- A loja liga/desliga em **WhatsApp com IA → A IA anota pedidos pela conversa** (vem ligado com a IA).
- Cada resposta da IA conta no limite diário de respostas do plano (Essencial: 100 por dia).

### Link primeiro, conversa quando precisar, e retomada

- O caminho principal é **o link do cardápio**: na primeira vez que o cliente quer pedir, a IA manda o link e avisa
  que, se tiver dificuldade, é só falar.
- Se o cliente disser que não conseguiu abrir o link, criar a conta, que é complicado ou que prefere pedir por ali,
  a IA oferece na hora: "eu anoto seu pedido aqui mesmo pela conversa" e segue o fluxo do resumo + SIM.
- A IA age como um bom vendedor: sugere os mais pedidos, oferece outra opção quando algo acabou e nunca inventa promoção.
- **Retomada (para não perder o cliente)**, no máximo uma mensagem de cada tipo, só com a loja aberta, sem atendente
  na conversa e dentro da janela de 24 horas da Meta:
  - recebeu o link e não pediu em 15 minutos → "Conseguiu ver o cardápio? Se tiver dificuldade, eu anoto aqui mesmo";
    não manda se ele já fez pedido com o mesmo telefone;
  - recebeu o resumo e não respondeu em 10 minutos → lembrete com os botões Sim / Mudar (o resumo ganha mais 20 minutos).
- A retomada roda a cada mensagem que chega no robô e na tarefa agendada `/api/tarefas/whatsapp` (uma vez por minuto,
  ver acima). Com a tarefa agendada ligada, ela chega na hora certa mesmo em horário calmo.

## Avisos automáticos de pedido

Após aplicar a migração 0049, os avisos começam desligados. Conecte o número da loja, confirme o webhook e mantenha o robô ligado. Em **WhatsApp com IA → Avisos de pedido**, marque **Avisar automaticamente a cada mudança** e salve. É preciso ter permissão para gerenciar integrações.

1. O cliente abre o acompanhamento de um pedido online em andamento e toca em **Ativar avisos pelo WhatsApp**. Para concluir, envia a mensagem pronta pelo mesmo número informado no pedido. A autorização vale apenas para aquele pedido. O aceite de ofertas é separado.
2. O sistema confere a assinatura da Meta, loja, número, pedido e código. A confirmação no WhatsApp e a opção **Parar avisos** no site indicam a ativação. Os avisos cobrem mudanças posteriores. Para parar pelo WhatsApp, envie `PARAR AVISOS #123` com o número do pedido ou `PARAR AVISOS` para todos os pedidos dessa conversa.
3. O painel registra confirmação, preparo, pronto, saída, retirada, conclusão ou cancelamento. Para dois avisos de entrega, marque **Pronto** na cozinha ou **Marcar como pronto** nos detalhes. Depois, quando o entregador retirar o pedido, marque **Saiu para entrega**. Ir direto do preparo para a saída envia apenas o aviso de saída. Não há etapa de saída na retirada.
4. O site mostra cada etapa registrada e atualiza a cada 10 segundos enquanto visível, além de atualizar ao voltar à aba. A opção manual no painel permanece disponível. Confira o histórico antes de usá-la para evitar repetir o aviso.

### Janela de atendimento

Dentro da janela de 24 horas da última mensagem do cliente, o aviso usa texto livre. Após a janela, o sistema bloqueia texto livre. Se precisar desse envio, cadastre na conta WhatsApp Business da loja um modelo de **utilidade**, nome `nextmenu_pedido_v1`, idioma `pt_BR`, com cinco parâmetros posicionais no corpo e sem cabeçalho ou botões parametrizados. Sugestão de corpo para análise da Meta:

> Olá, {{1}}! O pedido #{{2}} da loja {{3}} mudou de situação para {{4}}. Acompanhe em {{5}}. Para cancelar estes avisos, responda PARAR AVISOS.

As variáveis são primeiro nome, número do pedido, nome da loja, situação e link assinado. Depois de criar o modelo, toque em **Consultar na Meta** no painel: o sistema pergunta à própria Meta e só libera a opção quando a situação for **Aprovado**. Sem aprovação confirmada, nenhum aviso fora das 24 horas é enviado, mesmo que a opção tenha sido marcada antes. Detalhes em [WHATSAPP-TEMPLATES.md](WHATSAPP-TEMPLATES.md). A Meta decide se aceita o modelo em cada envio e pode cobrar. Não há nova tentativa em texto livre após uma recusa do modelo.

### Operação e reversão

- Validar APP_URL e a execução periódica de `npm run whatsapp:outbox` antes do piloto. A primeira tentativa usa o processamento após a resposta da ação do painel. Agendar o processamento da fila a cada minuto para recuperar interrupções e limites temporários.
- Atualizar juntos o site e o processo da fila. Não habilitar enquanto houver processos antigos. Usar uma loja piloto com números autorizados. Confirmar a entrega no aparelho, inclusive a ordem dos dois avisos. Conferir o painel em caso de recusa ou resultado desconhecido. Aceite pela API não comprova leitura ou entrega.
- A fila separa avisos de pedido das respostas da IA e não reenvia automaticamente resultados ambíguos. Pedidos de teste da loja, balcão, mesas e pedidos sem adesão ficam de fora. Mensagens em trânsito não podem ser retiradas.
- Para reverter, desligar a opção nas lojas piloto, aguardar envios em andamento e voltar site e processador à versão anterior. Manter a migração aditiva e o histórico. A exclusão de conversas, contas ou pedidos remove os respectivos vínculos de autorização.
