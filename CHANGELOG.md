# Changelog

## [Não publicado]

- **Atendimento no celular:** mensagem longa não alarga mais a lista de conversas nem corta a tela.

## [0.52.0] — 2026-12-27 — Capa inteira, sem cortar o texto

- **Cardápio:** a capa enviada pela loja aparece inteira no topo, sem cortar textos no celular. Atrás do nome continua a própria imagem, desfocada. Lojas sem capa seguem com a ilustração padrão no topo todo.

## [0.51.0] — 2026-12-27 — Capa nítida no topo inteiro e API da Meta atualizada

- **Topo do cardápio**: a capa da loja aparece nítida no topo inteiro, sem a parte escurecida e desfocada embaixo. O nome fica por cima, com um destaque atrás na cor escolhida pela loja.
- **WhatsApp**: versão da API da Meta atualizada de v21.0 (deixa de funcionar em 21/01/2027) para v26.0.
- **AI Studio** (`ai-studio/`, módulo à parte, não entra no site): painel com produção de artes e vídeos, edição automática, aprovação, agenda, Instagram e WhatsApp pelas APIs oficiais (dependem das chaves da Meta), memória da marca e pacote para rodar na nuvem.

## [0.50.0] — 2026-12-27 — Visão geral do turno

- Nova **Visão geral**: cabeçalho com a loja, a situação (aberta, fechada ou pausada) e o período (**Hoje, 7 dias e 30 dias**). Ao lado ficam os botões Pedidos e Compartilhar.
- **Avisos que pedem ação**, um por motivo e com o botão certo: pedido novo, atendente no WhatsApp, cardápio fora do ar, estoque baixo, caixa esquecido aberto de outro dia e pedidos de privacidade. Aparecem até 3; os outros ficam em "Ver avisos".
- **Quatro números** (vendas, pedidos, ticket médio e novos agora, com a hora da atualização), na mesma regra dos Relatórios: não entram pedido de teste, cancelado, Pix não pago nem comanda ainda aberta. A comparação com o período anterior só aparece quando há base de verdade.
- **Gráfico de vendas** por hora (hoje) ou por dia, com versão em tabela, e **últimos pedidos**.
- Atalhos conforme a permissão (Pedidos, PDV, Cozinha, Editar cardápio e Atendimento).
- QR Code gerado **só quando a pessoa pede** (Mostrar ou Baixar QR Code): o painel abre mais leve.
- Primeiros passos recolhe sozinho quando a loja fica pronta. O plano vira uma linha (o detalhe fica em Plano e cobrança).
- Menu lateral: transição de 150 ms, com o mesmo destaque no foco do teclado. Respeita "reduzir movimento".
- "Pedidos hoje" da tela de Pedidos usa a mesma regra dos Relatórios: comanda de mesa ainda aberta fica de fora até fechar a conta.
- Migration 0044, só com índices: o pedido online e o aviso de pedido novo não ficam mais lentos com o volume. Na simulação, a baixa de estoque por pedido caiu de 66 ms para 1,2 ms e o aviso de pedido novo de 28 ms para 4 ms.
- Simulador de noite cheia (`tests/sim/simulacao-noite.ts`, só para banco local) e relatório em `docs/SIMULACAO-NOITE.md`: 190 mil tentativas e 125 mil pedidos em 15 lojas, sem erro inesperado e sem regra quebrada.

## [0.49.0] — 2026-12-26 — Cardápio do cliente no escuro

- Cardápio, ficha do produto, finalizar e acompanhar pedido abrem no **tema escuro** (preto e grafite, com a cor da loja), igual ao painel.
- Botão de **sol/lua** no topo do cardápio para trocar para o claro. A escolha fica salva no aparelho do cliente, separada do tema do painel.
- No escuro, preços e destaques usam uma versão mais clara da cor da loja, para ler bem sobre o preto.

## [0.48.0] — 2026-12-26 — Manter conectado

- Caixinha **Manter conectado** (já marcada) no login da loja e no entrar do cliente.
- Marcada: a loja fica conectada e abre direto no painel; a sessão vence só depois de 60 dias sem abrir (cliente: 180 dias) e se renova a cada uso.
- Desmarcada (celular emprestado, computador público): a sessão dura 12 horas e sai ao fechar o navegador.
- Login pelo Google e cadastro já entram lembrados. Administrador da plataforma continua com prazo fixo de 14 dias.
- Migration 0043: `sessions.remember` e `customer_sessions.remember`.

## [0.47.0] — 2026-12-25 — Capa no topo inteiro

- A capa da loja cobre o topo todo do cardápio: inteira em cima e, por trás da logo e do nome, a mesma imagem escurecida e desfocada.

## [0.46.0] — 2026-12-25 — IA do WhatsApp com o plano

- A IA do robô do WhatsApp responde para lojas com plano (teste grátis, ativo ou cortesia), com o limite diário do plano (Essencial 100, Pro 300, Premium 800).
- Mensalidade em atraso: a IA pausa e o robô de botões continua; o painel avisa e volta sozinho ao regularizar.
- A IA já vem ligada quando a loja conecta o número do WhatsApp.
- O painel mostra o limite do plano (antes mostrava o limite geral do servidor).
- Produção: `ANTHROPIC_API_KEY` ligado ao segredo no `apphosting.yaml`.

## [0.45.0] — 2026-12-25 — Login com Google

- **Continuar com Google** no login e no cadastro da loja e no entrar e criar conta do cliente.
- Conta nova pelo Google: tela "Falta pouco" com WhatsApp e aceite dos termos (gravado como prova).
- Conta existente com o mesmo e-mail: loja liga sozinha só com e-mail já confirmado; cliente liga e perde a senha antiga e as sessões (contra quem criou a conta com o e-mail de outra pessoa).
- Administrador da plataforma continua só com senha e código do celular. Detalhes em `docs/GOOGLE-LOGIN.md`.
- Migration 0042: `customer_accounts.google_subject`.

## [0.44.0] — 2026-12-25 — Contador no cardápio

- Produto simples: depois do **+**, o cartão mostra **− quantidade +**. O − tira uma; em zero o contador some e volta só o +.
- Toques repetidos somam na mesma linha do carrinho (não criam linhas separadas). Máximo de 99 por toque.

## [0.43.0] — 2026-12-24 — E-mails com a marca

- E-mails enviados pelo Gmail da empresa (`nextgencentrali@gmail.com`, remetente **NextMenu**).
- Novo visual: logo da NextMenu dentro do e-mail (anexado, aparece sem baixar imagens), cartão branco, faixa e botão laranja, aviso de segurança e rodapé com suporte, empresa, termos e privacidade. Sempre com versão em texto puro.
- Confirmação de e-mail, nova senha do painel e nova senha do cliente com o visual novo.
- **Boas-vindas do cliente:** ao criar a conta, o cliente recebe um e-mail confirmando, com aviso se não foi ele.

## [0.42.0] — 2026-12-23 — Conta do cliente, termos do cliente e proteção contra fraude

### Conta do cliente
- **Pedir pelo cardápio online exige conta de cliente** (e-mail, WhatsApp e senha). Uma conta vale para todas as lojas. Sem conta, o "Finalizar" leva a **Entrar / Criar conta** e volta para o carrinho depois.
- **Aceite obrigatório dos termos do cliente e da política de privacidade**, com declaração de 18 anos ou mais. O servidor recusa sem o aceite. Cada aceite fica gravado com versão, data, IP e navegador, numa tabela que só aceita inserção (prova).
- Termos mudaram (`CUSTOMER_TERMS_VERSION`): o cliente aceita de novo antes do próximo pedido.
- **Minha conta**: dados, lista dos pedidos em todas as lojas com o link de acompanhamento, sair e **excluir a conta** (apaga nome, e-mail, telefone e senha; pedidos e prova do aceite ficam).
- Esqueci a senha por link de uso único (30 minutos), que também encerra as sessões abertas.
- Nome e WhatsApp do pedido vêm preenchidos pela conta.

### Termos do cliente (`/termos-cliente`)
- Página completa: a loja vende e responde por produtos, preços, alergênicos e entrega; a plataforma é a tecnologia; o pedido é proposta de compra; **proibido** trote, pedido falso, comprovante falso, golpe de Pix, calote, contestação de má-fé, abuso de cupom, explorar falhas e robôs (com os crimes do Código Penal); "encontrou um erro? avise e não use"; prevenção de fraude e bloqueio; registros eletrônicos como prova; limites de responsabilidade sem tirar direitos do CDC; foro do domicílio do consumidor.
- Termos da loja e política de privacidade atualizados para a conta do cliente. Links no rodapé do site e do cardápio.

### Proteção contra fraude
- No servidor, a cada pedido: conta ativa, termos aceitos, **até 3 pedidos em andamento por conta em cada loja**, limite de 5 pedidos a cada 10 minutos por conta (além dos limites por IP e telefone que já existiam).
- **A loja bloqueia o cliente** na tela do pedido (trote, calote, golpe), com motivo registrado e auditado; vale só naquela loja e pode ser desfeito.
- Limites de tentativas no cadastro (8 por hora por IP), na entrada (por e-mail e por IP) e no "esqueci a senha"; resposta igual exista ou não a conta.
- Migration 0041 (contas, sessões, links de senha, aceites e bloqueios do cliente; conta no pedido).

## [0.41.0] — 2026-12-23 — Planos mensais, fim da taxa por pedido, termos de uso e privacidade

### Planos
- **Fim da taxa de 5% por pedido.** A plataforma cobra só a mensalidade do plano. Pedidos novos nascem sem comissão e o Pix online não divide mais o valor: tudo fica com a loja. O histórico das taxas antigas continua no banco.
- **Três planos com todos os recursos:** Essencial R$ 79,99 (até 150 pedidos online por mês, IA com 100 respostas por dia), Pro R$ 149,99 (151 a 350, 300 por dia) e Premium R$ 229,99 (acima de 350, 800 por dia).
- **14 dias grátis depois de assinar.** O site fala só "14 dias grátis" e leva ao cadastro. Depois de criar a conta e a loja, a tela **Assinar** mostra o plano, o valor, até quando vai o teste e o mês da primeira fatura, antes de confirmar. Sem assinar, o painel não abre.
- Teste grátis uma vez por loja e uma vez por CPF/CNPJ. Cancelar e assinar de novo não dá outro teste.
- Contam para o plano só os pedidos online concluídos. Balcão, mesa, cancelados e testes não contam. Nada é bloqueado ao passar do limite: aviso aos 80% e aos 100%, e a fatura do mês sai no plano da quantidade de pedidos.
- **Plano e cobrança** no painel: plano, dias de teste, uso do mês com barra, próxima cobrança, faturas e cancelamento (digitando CANCELAR).
- Admin: **Mensalidades** (fechar o mês com valor proporcional aos dias depois do teste, registrar pagamento, alertas de pedidos), coluna **Plano** nas lojas e **cortesia** por loja. Telas de comissões removidas.
- Limite diário da IA do WhatsApp segue o plano (800 no teste e na cortesia). `WHATSAPP_AI_DAILY_LIMIT` só abaixa.
- Migration 0039 (plano, data da assinatura e dados de cobrança na assinatura; plano e dias na fatura).

### Termos de uso e política de privacidade
- **Termos de uso completos**, baseados no Código Civil, CDC, LGPD, Marco Civil, Decreto 7.962/2013 e CPC (foro pela Lei 14.879/2024): papel da plataforma (ferramenta, não vendedora), responsabilidades da loja, usos proibidos, **falhas e vulnerabilidades** (avise e não use; vantagem por erro do sistema não gera direito), limites de responsabilidade, ressarcimento, planos, cancelamento, suspensão, provas eletrônicas e foro.
- **Política de privacidade completa**: papéis (controlador e operador), dados e bases legais, fornecedores, transferência internacional, prazos de guarda, direitos, segurança, incidentes (Res. ANPD 15/2024), cookies, menores e IA.
- **Conta só com aceite**: a caixa do cadastro é obrigatória e declara 18 anos ou mais. Cada aceite fica gravado com versão, data, IP e navegador, numa tabela que não deixa alterar nem apagar (migration 0040).
- **Novo aceite** quando os termos mudam e no primeiro acesso de funcionário (tela "Aceitar termos").
- **Dados da empresa** no admin (Configurações): razão social, CNPJ, endereço, cidade do foro e e-mail de privacidade, mostrados no rodapé, nos termos e na política.

## [0.40.0] — 2026-12-23 — IA do WhatsApp: mais barata e com o custo à vista

### IA mais barata
- O resumo da loja que vai para a IA agora é igual para todos os clientes (o último pedido de cada cliente vai à parte).
  Assim ele fica em cache na Anthropic e sai por 1/10 do preço em todas as conversas da loja, não só na conversa de um cliente.

### Custo à vista para o dono da plataforma
- **Admin → Financeiro → Custo da IA do WhatsApp:** total do mês, projeção para 30 dias, custo médio por resposta,
  minutos de áudio e o custo de cada loja. Calculado pelo uso real informado pela Anthropic (tokens) e pelo Google (segundos de áudio).
- Guarda só números (sem texto nem telefone), por 13 meses. Nova tabela `ai_usage` (migração 0038), isolada por loja.
- Conta de quanto custa uma lanchonete com 100 pedidos por noite em [docs/WHATSAPP.md](docs/WHATSAPP.md#quanto-custa-exemplo-lanchonete-com-100-pedidos-por-noite).

## [0.39.0] — 2026-12-23 — Revisão: capacidade, IA mais natural e segurança

### Capacidade
- **Teste de carga** (`tests/load/carga.ts`): 10 lojas × 20 pedidos/min, com clientes abrindo o cardápio e o painel aberto, em 1 servidor de 1 processador. Zero erros. Detalhes em [docs/CAPACIDADE.md](docs/CAPACIDADE.md).
- Cardápio público: as consultas vão juntas pela mesma conexão (com rede lenta, de 398 para 138 ms).
- Marca da plataforma guardada 30 s no servidor (antes ia ao banco em toda página).
- Aviso do painel: uma transação a menos e a limpeza de Pix vencido no máximo 1 vez por minuto por loja (com rede lenta, de 994 para 258 ms).

### WhatsApp com IA
- Mensagens seguidas do cliente viram uma resposta só, lendo todas, como uma pessoa faria.
- Instruções da IA valem para lanchonete, pizzaria ou restaurante; cumprimento, agradecimento e despedida mais naturais.

### Segurança
- O limite de tentativas por IP (login, cadastro, pedidos) não aceita mais um IP inventado no cabeçalho `X-Forwarded-For` quando `TRUSTED_PROXY_HOPS` está configurado. `/api/ping` mostra quantos endereços chegam, sem mostrar nenhum, para acertar o valor.

## [0.38.0] — 2026-12-23 — Entregas: localização do cliente e ferramentas do entregador

### Novo
- **Exigir a localização do cliente** (Configurações → Entrega): o cliente toca em "Usar minha localização" ou marca no mapa antes de enviar o pedido. Na cobrança por zona no mapa já era obrigatória; agora a loja pode exigir também na cobrança por bairro. O servidor confere de novo.
- No finalizar pedido, o pedido de localização aparece em destaque logo no começo do endereço, com confirmação "Localização marcada".
- Tela **Entregas**: botão de rota no **Google Maps** e no **Waze** até o ponto marcado, e **Mandar para o entregador**, que abre o WhatsApp com tudo pronto (pedido, cliente, endereço, referência, rota e quanto cobrar com troco, ou "já pago no Pix"). Aviso quando o cliente não marcou o ponto.
- Comanda impressa com **QR Code da rota**: o entregador aponta a câmera e o mapa abre.
- Migration 0037 (`require_location` em `stores`).

## [0.37.0] — 2026-12-23 — WhatsApp com IA: passo a passo guiado

### Novo
- Tela **WhatsApp com IA** com passo a passo em 6 etapas: separar o que precisa, criar o app na Meta, colar os 3 códigos, avisar a Meta (webhook), ligar a IA e testar do celular. O progresso é calculado sozinho e fica salvo; a etapa atual abre sozinha.
- Botão **Testar conexão**: confere na Meta, com o token salvo, se o número funciona e se o aviso já foi confirmado.
- **Personalidade da IA**: nome do atendente virtual (opcional) e jeito de falar (descontraído, simpático ou mais formal). A IA se apresenta com esse nome e continua dizendo que é a atendente virtual se o cliente perguntar.
- Migration 0036 (`ai_persona`, `ai_tone` em `whatsapp_accounts`).

## [0.36.0] — 2026-12-23 — Nova marca: NextMenu

### Mudou
- A plataforma agora se chama **NextMenu — O próximo nível do seu negócio.** Logotipo completo no login, cadastro e rodapé; símbolo no topo, no menu do painel, no favicon, no ícone do iPhone e no app instalável.
- Cores oficiais: laranja `#FF641C`, preto `#101010`, grafite `#242424`. Tema claro/escuro e acentos continuam.
- Título, descrição, imagem de compartilhamento e manifesto do app com a nova marca. Cache do app renovado (v3).
- Cardápio público: só a assinatura discreta "Tecnologia NextMenu"; a identidade continua sendo da loja.
- Planos com os nomes NextMenu Essencial, Pro e Premium (mesmos preços). Produtos NextMenu Digital, Pay e Gestão em Funcionalidades.
- Migration 0035 troca o nome salvo da marca (só se ainda for o antigo) e mantém e-mail e WhatsApp de suporte.
- Guia da marca em `docs/MARCA.md`.

## [0.35.1] — 2026-12-22 — Link curto do cardápio

### Novo
- Link curto com o nome da loja: `endereço-do-site/nome-da-loja` abre o cardápio (`/loja/nome-da-loja`). Também funciona com link antigo. Aparece no painel inicial e em Configurações → Link do cardápio. As páginas do site continuam no lugar (os nomes delas já eram reservados no cadastro).

## [0.35.0] — 2026-12-22 — Avaliações dos clientes

### Novo
- Depois que o pedido é concluído, o cliente dá de 1 a 5 estrelas e, se quiser, um comentário, pelo link de acompanhamento. Uma avaliação por pedido, até 30 dias.
- O cardápio mostra a nota média e a quantidade ao lado do nome da loja, a partir de 3 avaliações.
- Painel: nova página **Avaliações** (Relacionamento) com média, distribuição das notas e comentários, sem nome nem telefone do cliente.
- Migration 0034 (`order_reviews`) com RLS. Na exclusão de dados (LGPD), o comentário é apagado e a nota fica.

## [0.34.1] — 2026-12-22 — Cardápio do cliente sempre claro

### Corrigido
- O site abre no tema escuro por padrão e isso vazava para o cardápio do cliente: na ficha do produto, o tamanho escolhido ficava branco sobre branco (invisível) e o botão de baixo aparecia vazio. Cardápio, finalizar e acompanhar pedido agora ficam sempre no tema claro, com as cores da loja, também ao navegar sem recarregar. O painel e o site continuam com o tema escolhido.

## [0.34.0] — 2026-12-22 — Peça de novo

### Novo
- Cardápio público: quem já pediu naquele celular vê "Peça de novo" com os itens do último pedido e o preço de hoje. Um toque coloca tudo no carrinho para conferir e enviar. Itens que saíram do cardápio ficam de fora, com aviso.
- O último pedido fica só no aparelho do cliente (ids e quantidades, sem dados pessoais) e expira em 90 dias.

## [0.33.0] — 2026-12-22 — Cardápio instalável, Google e botões maiores

### Novo
- O cliente pode adicionar o cardápio da loja à tela inicial do celular: abre direto no cardápio, com o nome, a cor e a logo da loja (`/loja/[slug]/manifest.webmanifest`).
- Dados estruturados (schema.org Restaurant) na página da loja: nome, endereço, horários, telefone e link do cardápio, para o Google mostrar a loja na busca.

### Melhorado
- Links do rodapé do site e da tela de login com área de toque maior no celular.

## [0.32.2] — 2026-12-22 — Banco: caminho fixo nas funções de gatilho

### Segurança
- Migration 0033: as funções de gatilho `audit_logs_immutable`, `touch_updated_at` e `order_platform_fees_frozen` passam a ter `search_path = pg_catalog` (aviso do Supabase). As funções das regras de RLS ficam como estão, para não deixar as consultas mais lentas; elas só usam funções nativas.

## [0.32.1] — 2026-12-22 — Logo da loja na frente da capa

### Corrigido
- Cardápio público: a logo da loja ficava parcialmente escondida atrás da capa (a capa e a sombra dela eram desenhadas por cima). Agora a logo e o nome ficam na frente, encaixados sobre a capa.
- Tempo de entrega igual em todas as áreas aparece como "45 min", e não "45–45 min".

## [0.32.0] — 2026-12-22 — Robô do WhatsApp ouve áudios e conversa mais natural

### Adicionado
- **Áudios do cliente**: com a IA ligada e a escuta ativada pela plataforma (`WHATSAPP_AUDIO_DRIVER=google`), o robô baixa o áudio pela API oficial da Meta, transforma em texto no Speech-to-Text do Google e a IA responde por escrito.
  - Histórico mostra 🎤 com o texto entendido; o áudio não é guardado.
  - Áudio que não deu para ouvir (ou escuta desligada): o robô pede para escrever, com os botões.
  - Respeita o limite diário de IA da loja e o atendimento humano.
- **"Lida" e "digitando..."**: com a IA ligada, a mensagem do cliente é marcada como lida e aparece "digitando..." enquanto a resposta é preparada.
- Admin → Integrações mostra "Áudios no WhatsApp"; painel do WhatsApp explica a situação dos áudios.

### Alterado
- A IA conversa de um jeito mais natural: responde direto o que foi perguntado, varia as frases e cumprimenta só no começo. Se perguntarem, diz que é o atendente virtual da loja (nunca finge ser uma pessoa).
- Política de privacidade cita o envio do áudio ao Google só para virar texto.

## [0.31.1] — 2026-12-21 — Página inicial sem preços (Fase 1, parte 1)

### Alterado
- **Página inicial** não mostra mais planos, mensalidade nem taxa:
  - saiu o bloco "R$ 0 de mensalidade" com os exemplos de taxa;
  - saíram as perguntas sobre taxa; a pergunta "Onde vejo quanto custa?" aponta para a página Preços;
  - "Sem mensalidade" e "grátis" saíram do topo, da seção "Por que" e do rodapé.
- A página **Preços** continua igual, com as condições em vigor (taxa por pedido), até a troca para os planos fixos.
- Teste ponta a ponta confere que a página inicial não mostra planos, mensalidade nem taxa.

### Documentação
- `docs/REESTRUTURACAO.md`: auditoria da Fase 0 e plano das fases 1 a 10.

## [0.31.0] — 2026-12-18 — Site com visual novo

### Alterado
- **Página inicial** com visual novo:
  - topo com ilustração de um cardápio no celular e avisos de "pedido novo";
  - seção "Como funciona" em 3 passos;
  - recursos em blocos de tamanhos diferentes;
  - preço em destaque ("R$ 0 de mensalidade");
  - perguntas em cartões que abrem e fecham;
  - chamada final em fundo escuro.
- **Cabeçalho**: menu em pílula, menu para celular (antes o celular não tinha menu) e troca de tema dentro dele.
- **Rodapé**: colunas de Produto, Legal e Fale com a gente (WhatsApp e e-mail de suporte).
- **Página de preços**: cartão com o que está incluído, exemplos de taxa e o que não é cobrado.
- Animações leves (topo e balões flutuando), desligadas para quem pede menos movimento no aparelho.

## [0.30.1] — 2026-12-18 — IA do WhatsApp no modelo mais barato

### Alterado
- O robô do WhatsApp com IA usa por padrão o **Claude Haiku 5.5**, o modelo mais barato (menos de R$ 0,01 por resposta). Outro modelo pode ser escolhido com `WHATSAPP_AI_MODEL`.
- A troca automática de modelo em caso de recusa só é pedida para os modelos que têm esse recurso.

## [0.30.0] — 2026-12-18 — Robô do WhatsApp conversa com IA

### Adicionado
- **Conversa com IA no robô do WhatsApp** (opcional, cada loja liga em *Robô do WhatsApp → Conversa com IA*):
  - o cliente escreve do jeito dele e o robô responde dúvidas sobre cardápio, preços, horário, entrega e pagamento, com os dados da loja;
  - quando o cliente quer pedir, manda o link do cardápio;
  - reclamação ou problema passa para a equipe ("Falar com atendente").
- A IA não anota pedido, não inventa preço e não manda link de outro site. Botões continuam com a resposta fixa. Se a IA falhar, o robô de botões responde.
- Limites: 300 respostas com IA por loja por dia (`WHATSAPP_AI_DAILY_LIMIT`) e 30 por cliente. O painel mostra quantas foram usadas hoje.
- Admin → Integrações mostra "IA do robô do WhatsApp".
- Migration 0024: `whatsapp_accounts.ai_enabled` e `whatsapp_messages.by_ai`.

### Privacidade
- Vai para a IA (Anthropic) só o texto da conversa e os dados públicos da loja; telefone e nome do cliente não vão. A política de privacidade explica.

### Documentação
- `docs/WHATSAPP.md`: seção "Conversa com IA" e como ativar na plataforma.

## [0.29.4] — 2026-12-18 — E-mails pelo Gmail

### Adicionado
- **Envio de e-mails pelo Gmail** (`MAIL_DRIVER=gmail`): "esqueci a senha" e "confirmar e-mail" podem sair do Gmail da empresa, de graça, sem domínio próprio.
  - Usa uma senha de app do Google (`GMAIL_APP_PASSWORD`), guardada como segredo no servidor.
  - O nome do remetente vem de `MAIL_FROM_NAME`; quebras de linha e aspas são removidas.
  - Se o Gmail falhar, o erro é registrado sem detalhes do servidor e a tela não quebra.
- **Admin → Integrações** mostra se o envio está ligado e por qual serviço (Gmail ou Resend).

### Documentação
- `docs/PRODUCAO.md`: passo a passo do Gmail (verificação em duas etapas, senha de app, segredo no Firebase).

## [0.29.3] — 2026-12-17 — Backup: trava contra cópia sem as lojas

### Corrigido
- **Backup pelo pooler do Supabase**: o Supavisor descarta o `PGOPTIONS`, e o escopo de plataforma não chegava ao banco. As tabelas das lojas saíam vazias na cópia. A restauração de teste pegou o problema e nenhum arquivo incompleto foi guardado.
  - O usuário `cardapio_backup` agora tem `BYPASSRLS`, e continua só leitura.
  - Nova trava no `scripts/backup.sh`: antes de copiar, confere se a conexão enxerga todas as lojas. Se não enxergar, para com erro.

## [0.29.2] — 2026-12-17 — Backup diário do banco no Supabase

### Alterado
- **Backup** (`backup.yml`, `scripts/backup.sh`, `scripts/restore.sh`) funciona com o Supabase:
  - copia só o schema das tabelas (`cardapio`), que o workflow descobre sozinho;
  - a restauração cria o `citext` no schema `extensions`;
  - o banco de destino é recusado se já tiver tabelas em `public` ou `cardapio`.
  O formato antigo (schema `public`) continua funcionando.
- Novo usuário `cardapio_backup` no Supabase: só leitura, sem superusuário, respeita o RLS.

### Documentação
- `docs/BACKUP.md`: Supabase, onde consultar a frase do backup e o teste feito.

## [0.29.1] — 2026-12-17 — Site no ar no Firebase

### Corrigido
- `apphosting.yaml`: `APP_URL` com o endereço do Firebase. Sem ela, os links de acompanhar pedido, o QR Code do cartaz e os e-mails apontariam para `localhost`.

### Documentação
- `docs/FIREBASE.md`: situação atual (projeto, endereço, banco) e como resolver o erro "Error resolving secret version" (permissão dos segredos).

## [0.29.0] — 2026-12-17 — Firebase App Hosting + banco no Supabase

### Adicionado
- **Banco no Supabase** (projeto `cardapio`, Virgínia): o site entra com um usuário sem superusuário e que não ignora o RLS. As tabelas ficam no schema `cardapio`, fora da API pública do Supabase. A senha foi gerada fora do Supabase, que só recebeu a verificação SCRAM.
- **Cópia de dados entre bancos** (`scripts/copy-db.ts`, ligada por `COPY_FROM_URL`):
  - só copia para um banco sem lojas;
  - faz tudo numa transação e confere cada tabela;
  - trata ciclos de chaves estrangeiras (logo e capa da loja);
  - mantém datas com microssegundos e fotos exatas.
  Testada com 655 lojas e 413 pedidos: conteúdo idêntico.
- **Migrations ao ligar o servidor** (`RUN_MIGRATIONS_ON_START=1`), para o Firebase App Hosting, que não tem comando de início.
- `apphosting.yaml`: no máximo 2 servidores, 0 parados, 5 conexões por servidor (o limite do pooler grátis do Supabase) e segredos no Secret Manager.
- Passo a passo para o dono: `docs/FIREBASE.md`.

## [0.28.0] — 2026-12-11 — Instalação na Oracle Cloud (grátis, sem dormir)

### Adicionado
- **Instalação em máquina própria** (`Dockerfile`, `deploy/oracle/`): banco PostgreSQL 17, site e HTTPS automático (Caddy) numa máquina só. O site usa um papel de banco sem superusuário, para o RLS valer. As senhas do banco são geradas na máquina.
- **Publicação automática** (`.github/workflows/oracle.yml`): depois do CI verde na `main`, o código vai para a máquina por SSH. A versão nova compila com a antiga no ar e a troca não derruba pedidos (o Caddy segura a requisição por até 30 s). Na primeira vez, o workflow também prepara a máquina: Docker, firewall 80/443, swap, atualizações de segurança automáticas e backup local diário.
- **Cópia dos dados do Render** (botão com a palavra MIGRAR): só para um banco sem lojas, conferindo as contagens de lojas, pedidos, produtos e usuários.
- **Backup diário fora da máquina** com a Oracle: o dump chega pelo SSH, é criptografado no GitHub e tem a restauração testada, como no Neon.
- **Redirecionamento do endereço antigo** (`REDIRECT_TO`): o site antigo manda cada link para o mesmo caminho no endereço novo, então os QR Codes impressos continuam funcionando. Nesse modo não roda migrations nem usa banco.
- CI: job `imagem-oracle` sobe a instalação do zero e confere HTTPS, redirecionamento http→https e papel sem superusuário.
- Passo a passo para o dono: `docs/ORACLE.md`.

## [0.27.0] — 2026-12-11 — Pizza com preço fixo e reajuste de preços em massa

### Adicionado
- **Regra de pizza "Preço fixo"** (migration 0023): a pizza meio a meio custa o preço do primeiro sabor escolhido. O cliente vê a regra na vitrine e no produto. Agora são três regras: maior sabor, média dos sabores e preço fixo.
- **Reajustar preços de vários produtos** (Cardápio → "Reajustar preços de vários produtos", exige `precos.alterar`): aumentar ou diminuir, em porcentagem ou em reais, todos os produtos ou só uma categoria, com confirmação antes de aplicar.
  - Reajusta também os preços dos tamanhos; produto com tamanhos não tem o preço base mexido.
  - Recusa tudo se algum preço ficaria negativo (nada é salvo pela metade).
  - Promoção "de/por" que deixaria de fazer sentido (preço "de" menor ou igual ao novo) é retirada.
  - Fica na auditoria (`cardapio.precos_em_massa`) com quantos produtos mudaram.
- Testes: unidade e integração `precos-massa`, E2E `tests/e2e/precos-massa.ts`.

## [0.26.0] — 2026-12-11 — Política de conteúdo (CSP) e acessibilidade

### Segurança
- **Content-Security-Policy** em todas as páginas: scripts, estilos, fontes, conexões e workers só do próprio site; imagens também do mapa (OpenStreetMap); sem plugins (`object-src 'none'`), sem iframes (`frame-src 'none'`), ninguém embute o site (`frame-ancestors 'none'`), formulários só para o próprio site, `base-uri 'self'`. Scripts inline ainda permitidos (inicialização do Next sem nonce) — próximo passo documentado em SECURITY.md.

### Acessibilidade
- Teste automático com **axe (WCAG 2.1 A/AA)** em 15 telas do cliente e do painel, em celular (`tests/e2e/acessibilidade.ts`), que também falha se a CSP bloquear algo.
- Corrigido o que ele encontrou: nome acessível do produto na vitrine igual ao texto visível; botão Disponível/Esgotado com nome que inclui o texto visível; preço riscado com contraste suficiente; links sublinhados (não só pela cor), inclusive o crédito do mapa.

## [0.25.0] — 2026-12-11 — Tela da cozinha (KDS)

### Adicionado
- `/dashboard/cozinha` (**Cozinha**): pedidos confirmados em duas colunas (A preparar / Em preparo), com itens, adicionais, observações em destaque, tempo desde a confirmação (amarelo com 10 min, vermelho com 20 min) e atualização sozinha a cada 10 s.
- Botões **Começar preparo** e **Pronto**: entrega fica "Pronto" (o balcão despacha), retirada e balcão vão para "Pronto para retirar".
- **Estações**: filtro por categoria do cardápio (ex.: uma tela só para Bebidas); o ticket avisa quando há itens de outra estação.
- Pedido alterado depois de feito aparece com faixa **ALTERADO** e o que mudou.
- Papel **Cozinheiro** passa a ter a tela (já tinha `cozinha.operar`). Ícone novo do Caixa no menu.
- Testes: integração `cozinha.test.ts` e E2E `tests/e2e/cozinha.ts` (tablet).

### Limites
- Comandas de mesa abertas não aparecem na cozinha (os itens entram aos poucos); continuam pela impressão.

## [0.24.0] — 2026-12-11 — App instalável e PDV sem internet

### Adicionado
- **Painel como app (PWA)**: manifesto `/painel.webmanifest` (abre nos Pedidos, tela cheia, ícones). No celular: "Adicionar à tela inicial"; no computador: ícone de instalar na barra do navegador. Só o painel vira app (o cardápio público não).
- **Service worker** (`/sw.js`): guarda os arquivos estáticos (mais rápido e funciona com internet ruim) e mostra a página **Sem internet** (`/offline`) quando uma página é aberta sem conexão. Não guarda dados de pedidos, clientes ou do painel.
- **PDV sem internet**: com o PDV aberto, a venda feita sem conexão fica salva no aparelho e é enviada sozinha quando a internet volta (a cada 20 s e no evento de reconexão), sem duplicar (chave de idempotência). Se o preço mudou no meio tempo, a venda é recusada no envio e fica marcada para refazer e descartar.
- Faixa "Sem internet" em todo o painel.
- Testes: unitário `fila-offline.test.ts` e E2E `tests/e2e/pwa-offline.ts` (internet desligada no navegador).

### Limites (honestos)
- Funciona sem internet só a venda do PDV com a tela já aberta. Pedidos online, Pix, WhatsApp, mudança de situação de pedido, caixa e relatórios precisam de internet.
- A venda enviada depois entra com a hora do envio.

## [0.23.0] — 2026-12-11 — Caixa

### Adicionado
- `/dashboard/caixa` (**Caixa**): abrir com fundo de troco, sangria (tirar dinheiro) e suprimento (pôr dinheiro) com motivo, e fechar contando o dinheiro da gaveta. O sistema calcula o esperado (fundo + suprimentos − sangrias + vendas em dinheiro concluídas com o caixa aberto) e grava esperado, contado e diferença; sobra ou falta exige explicação.
- Resumo das outras formas de pagamento do período (cartão, Pix na loja, Pix online) e lista de caixas fechados com detalhe.
- PDV avisa quando o caixa está fechado, com atalho para abrir.
- Migration 0022: `cash_sessions` (um aberto por loja, garantido pelo banco) e `cash_movements`, com RLS.
- Testes: integração `caixa.test.ts` e E2E `tests/e2e/caixa.ts`.

### Segurança
- Abrir, sangria e suprimento: `caixa.operar`; fechar e ver o valor esperado: `caixa.fechar` (gerente e dono). Quem só opera não vê o esperado (conferência cega).
- Valores sempre calculados no servidor; sangria não passa do esperado; caixa fechado não aceita movimento. Auditoria `caixa.*` só com valores.

## [0.22.0] — 2026-12-11 — Edição de pedidos

### Adicionado
- **Alterar pedido** na tela do pedido (`/dashboard/pedidos/[id]`), para pedidos em andamento:
  - itens: aumentar, diminuir, tirar (o último item não sai: cancele o pedido), observação por item e acrescentar itens com o mesmo seletor do PDV (preço do cardápio, recalculado no servidor);
  - desconto, acréscimo e taxa de entrega, sempre com motivo;
  - forma de pagamento e troco; endereço de entrega (o ponto no mapa sai); nome, telefone e observação do cliente.
- Lista **Alterações** no pedido: quem, quando, o que mudou, motivo e total antes → depois.
- O cliente vê no acompanhamento o pedido atualizado, com aviso "A loja alterou este pedido"; a impressão mostra desconto, acréscimo e "PEDIDO ALTERADO PELA LOJA".
- Estoque acompanha a edição (item a mais baixa, item a menos devolve).
- Migration 0021: `orders.discount_cents`, `surcharge_cents`, `version`, `edited_at`; tabela `order_changes` com RLS; o banco confere total = produtos + entrega − desconto + acréscimo (nunca negativo).
- Testes: integração `editar-pedido.test.ts` (8 cenários) e E2E `tests/e2e/editar-pedido.ts`.

### Segurança
- Versão do pedido: tela desatualizada é recusada ("Outra pessoa alterou este pedido") em vez de salvar por cima; a tela se atualiza sozinha.
- Pix online já pago: valor e forma de pagamento travados (para trocar itens, cancelar — o Pix volta ao cliente — e refazer).
- Não edita pedido concluído, cancelado, Pix aguardando pagamento nem comanda aberta.
- Permissões: itens `pedidos.criar`; desconto/acréscimo/taxa `descontos.aplicar`; pagamento, endereço e cliente `pedidos.atualizar_status`. Auditoria `pedido.editado` só com números (sem nome, telefone ou endereço); o histórico de alterações também não guarda os dados pessoais novos.

## [0.21.0] — 2026-12-11 — Auditoria, backup e buscadores

### Adicionado
- `docs/AUDITORIA.md`: auditoria do sistema com problemas classificados (P0 a P3), estado real de cada área e ordem das próximas entregas.
- **Backup diário** (`.github/workflows/backup.yml`): cópia criptografada (AES-256), **restaurada num banco vazio e conferida** a cada execução, guardada 30 dias. Scripts `scripts/backup.sh` e `scripts/restore.sh`; guia `docs/BACKUP.md` (RPO 24 h, RTO ~30–60 min).
- `robots.txt` (painel, admin, pedidos e APIs fora dos buscadores) e `sitemap.xml` (cardápios publicados).

### Corrigido
- O backup com RLS forçado falhava (`pg_dump` recusado) e deixava arquivo pela metade; a restauração aceitava esse arquivo. Agora o dump usa o escopo de plataforma só naquela conexão, o arquivo só existe se o dump terminar e a restauração confere senha, fim do dump e roda numa transação só.

## [0.20.0] — 2026-12-11 — Robô do WhatsApp (autoatendimento)

### Adicionado
- `/dashboard/whatsapp` (**Robô do WhatsApp**): a loja conecta o próprio número pela API oficial da Meta (WhatsApp Cloud API) com passo a passo, recebe o endereço de aviso e o token de verificação para colar na Meta, liga/desliga o robô e personaliza a mensagem de boas-vindas.
- O robô responde sozinho com botões: **Ver cardápio** (link da loja), **Meu pedido** (situação do último pedido daquele número e link de acompanhamento) e **Falar com atendente** (o robô fica quieto por 2 horas com aquele cliente). Perguntas de horário e endereço também são respondidas. Mostra se a loja está aberta ou fechada.
- Painel: lista de conversas recentes com botão para responder no WhatsApp e "Devolver ao robô"; aviso quando alguém pede atendente (na tela do robô e no início do painel); prévia de como o cliente vê.
- LGPD: pedido de exclusão também apaga as conversas do WhatsApp daquele número; mensagens e conversas paradas são apagadas depois de 90 dias.
- Migration 0020: `whatsapp_accounts`, `whatsapp_conversations`, `whatsapp_messages` com RLS.
- `docs/WHATSAPP.md`: guia para a loja criar o app na Meta e conectar.
- Testes: unitário `robo-whatsapp.test.ts`; integração `robo-whatsapp.test.ts` (WhatsApp falso, assinatura, repetidos, isolamento entre lojas); E2E `tests/e2e/robo-whatsapp.ts`.

### Segurança
- Aviso da Meta só é aceito com assinatura `X-Hub-Signature-256` válida (chave secreta do app da loja) e para o número daquela loja; endereço de aviso próprio por loja; aviso repetido ignorado; mensagem com mais de 15 min não é respondida; no máximo 6 respostas por minuto por conversa.
- Token de acesso, chave secreta e token de verificação guardados com criptografia (AES-256-GCM); token e chave nunca voltam para a tela. Auditoria `whatsapp.*` sem o conteúdo das mensagens.

## [0.19.0] — 2026-12-11 — Link do cardápio editável e hospedagem grátis

### Adicionado
- Configurações → Dados → **Link do cardápio**: a loja escolhe o nome do link que vai divulgar (`/loja/nome-escolhido`), com verificação na hora (disponível, em uso, reservado) e dica de como escolher.
- O link antigo continua funcionando: redireciona para o novo (cardápio, finalizar e privacidade). Cartaz e QR Code já impressos não quebram.
- Link antigo fica reservado para a loja (outra loja não pode pegar). A loja pode voltar a um link antigo. Até 3 trocas em 30 dias.
- Migration 0019: tabela `store_slug_history` com RLS.
- `/api/ping`: sinal de vida sem consultar o banco (para manter o site acordado sem gastar a cota do banco gratuito). Health check do Render passa a usar `/api/ping`.
- `docs/HOSPEDAGEM.md`: passo a passo para hospedar de graça (Render + Neon + aviso de "acordar") e quando passar para o pago.
- Testes: integração `link-cardapio.test.ts` (inclui isolamento entre lojas); E2E `tests/e2e/link-cardapio.ts`.

### Segurança
- Troca auditada (`loja.link_alterado`, com o link de antes e o novo). Exige `loja.configurar`.

## [0.18.0] — 2026-12-11 — Estoque

### Adicionado
- `/dashboard/estoque`: controle opcional por produto (quanto tem agora e com quanto avisar). Entrada de mercadoria, contagem e perda, com observação; últimas movimentações; estimativa de quantos dias o estoque dura pelas vendas dos últimos 7 dias.
- Cada venda baixa sozinha: pedido online, balcão (PDV) e comanda. Cancelamento, item retirado da comanda e Pix que expirou devolvem.
- Combo baixa os produtos escolhidos em cada etapa.
- Zerou: o produto fica esgotado no cardápio. Entrou mercadoria: volta sozinho (se a loja não tiver esgotado à mão).
- Pedido online não passa do que tem: "Só restam N de X". No balcão a venda passa (o estoque não fica negativo) para não travar o atendimento.
- Avisos: estoque baixo no início do painel e na tela de estoque; dica de por onde começar.
- Migration 0018: colunas de estoque em `products`, `order_item_options.product_id` e tabela `stock_movements` com RLS.
- Testes: integração `estoque.test.ts` (inclui isolamento entre lojas); E2E `tests/e2e/estoque.ts`.

## [0.17.0] — 2026-12-11 — Relatórios, clientes e financeiro

### Adicionado
- `/dashboard/relatorios`: vendas, ticket médio, taxas de entrega e cancelados por período (hoje, 7 dias, 30 dias, este mês, mês passado); vendas por dia, movimento por horário, produtos mais vendidos, canais e formas de pagamento; dica do horário de pico; planilha CSV das vendas (sem dados do cliente).
- `/dashboard/clientes`: clientes agrupados pelo WhatsApp com total gasto, último pedido e grupos (novo, ativo, frequente, sumido); busca por nome ou número; botão de WhatsApp; dica para chamar quem sumiu; planilha CSV (só proprietário).
- `/dashboard/financeiro`: entrou (vendas), taxas da plataforma, despesas pagas e quanto sobrou; despesas e contas a pagar com categoria, vencimento, "Paguei", editar e apagar; avisos de conta vencida e de contas da semana.
- Migration 0017: tabela `expenses` (despesas) com RLS.
- Módulos Relatórios, Clientes e Financeiro liberados no menu.
- Testes: integração `relatorios-clientes.test.ts` e `financeiro.test.ts` (inclui isolamento entre lojas); E2E `tests/e2e/gestao.ts`.

### Segurança
- Planilhas com proteção contra fórmula (célula que começa com `=`, `+`, `-`, `@` vira texto).
- Exportações registradas na auditoria (`relatorio.exportado`, `clientes.exportados`) só com a quantidade de linhas.

## [0.16.0] — 2026-12-11 — Cardápio do cliente com cara nova, avisos e dicas

### Adicionado
- Vitrine com cabeçalho novo (capa com degradê, logo maior), situação da loja com sinal verde/amarelo e resumo em blocos: entrega, retirada, pagamento e pedido mínimo.
- Botão **+** nos produtos simples (sem tamanho nem escolha): vai direto para o carrinho. O cartão mostra "N no carrinho".
- Menu de categorias acompanha a rolagem e marca a categoria atual; contagem de itens por categoria; aviso de itens em promoção; destaques com foto ou ilustração e etiqueta de desconto.
- Dica "Como pedir" na primeira visita (some sozinha depois do primeiro item ou ao fechar).
- Loja fechada ou pausada: aviso de que dá para olhar o cardápio e quando volta.
- Horários: "24 horas", "Todos os dias" quando iguais e o dia de hoje em destaque.
- Tela do produto: etiquetas "Obrigatório", "Opcional" e "Pronto" em cada etapa; ao tentar adicionar sem escolher, a tela rola até a etapa que falta.
- Checkout: aviso de quanto falta para o pedido mínimo, dica do ponto de referência e lembrete de conferir antes de enviar.
- Painel do cardápio: "Dicas para vender mais" (produtos esgotados, categoria oculta com produtos, sem foto, sem descrição, sem destaque, sem combo, sem adicionais).
- Testes: unitário `tests/unit/dicas-cardapio.test.ts`; E2E da vitrine com o botão + e a dica.

## [0.15.0] — 2026-12-11 — Zonas de entrega desenhadas no mapa

### Adicionado
- Migration 0016: `stores.delivery_mode` (`bairros` ou `mapa`); em `delivery_areas`, `zone_kind` (`bairro`, `raio`, `poligono`), `radius_m`, `polygon` e `color`.
- Em `/dashboard/configuracoes/entrega`: "Como cobrar a entrega" (por bairro ou por zona no mapa) e "Zonas de entrega no mapa": desenhar a área ponto a ponto ou usar um raio a partir da loja, com nome, cor, taxa, pedido mínimo e tempo. Até 50 zonas. Tocar no mapa mostra qual zona atende aquele ponto.
- No checkout, com cobrança por zona, o cliente marca o endereço no mapa e vê as zonas com o nome; a taxa sai da zona. Fora de todas as zonas o pedido de entrega não é aceito.
- Se o ponto cai em duas zonas, vale a menor.
- Testes: integração `tests/integration/zonas.test.ts` e E2E `tests/e2e/zonas.ts`.

### Segurança
- No modo por zona o servidor calcula a zona pela localização do pedido e ignora a zona enviada pelo navegador.

## [0.14.0] — 2026-12-11 — Combos e cardápio completo para lanchonete

### Adicionado
- Migration 0015: `products.kind` (produto ou combo) e `compare_at_cents` (preço "de"); `option_groups.owner_product_id` (etapa de um combo); `option_items.product_id` (opção que é um produto do cardápio).
- Combos em `/dashboard/cardapio/combo/novo` e `/combo/[id]`: etapas ("Escolha o lanche", "Escolha a bebida"...) com produtos do cardápio, valor a mais por troca e cálculo de "comprando separado".
- Opção de combo segue o produto: esgotado ou arquivado some da escolha; etapa obrigatória sem opção deixa o combo esgotado na vitrine.
- Preço promocional "de/por" em produtos e combos: riscado, % de desconto e "Economize" na vitrine.
- Modelos prontos de adicionais para lanchonete (Adicionais, Ponto da carne, Retirar ingredientes, Molhos, Turbine seu lanche, Tipo de pão).
- Loja nova ganha a categoria Combos com o "Combo X-Burguer" (X-Burguer + refrigerante, R$ 29,90, de R$ 31,00).
- Etapa obrigatória com uma opção só já vem marcada para o cliente.
- Testes: integração `tests/integration/combos.test.ts` e E2E `tests/e2e/combos.ts`.

## [0.13.0] — 2026-12-11 — PDV, mesas e comandas, funcionários

### Adicionado
- Migration 0014: `store_tables` (mesas, com RLS), `stores.tables_enabled` (liga/desliga), `orders.table_id`, `tab_open` e `created_by`; telefone do cliente opcional fora do canal online; entregador passa a ver e avançar entregas.
- `/dashboard/pdv`: venda no balcão com os produtos do cardápio, forma de pagamento, troco, nome e telefone opcionais e "mandar para a cozinha". Não paga taxa da plataforma.
- `/dashboard/mesas`: toda loja já vem com Mesa 1 a Mesa 10, desligado; botão "Ligar/Desligar mesas e comandas". Abrir comanda, lançar e retirar itens, fechar a conta com pagamento e troco, ou cancelar. Sem taxa da plataforma.
- `/dashboard/funcionarios`: cadastrar acesso com e-mail, senha inicial e papel; trocar papel; desativar e reativar. Gerente só é criado ou alterado pelo proprietário.
- `/dashboard/conta`: trocar a própria senha (as outras sessões são encerradas).
- Pedidos do painel mostram a origem (Balcão ou Mesa).
- Testes: integração `tests/integration/pdv-mesas.test.ts` e E2E `tests/e2e/pdv-mesas.ts`.

### Alterado
- Comanda aberta não aparece em "Pedidos em aberto" e não muda de status pela tela de pedidos.

## [0.12.0] — 2026-12-11 — Entregas, mapa e cardápio inicial

### Adicionado
- Migration 0013: regras para `stores.latitude/longitude` e `orders.customer_lat/customer_lng` (ponto do cliente, só na entrega).
- Toda loja nova nasce com Lanches (X-Burguer), Bebidas (Refrigerante lata) e o setor de entrega Centro, editáveis.
- Checkout: mapa (OpenStreetMap, Leaflet) para o cliente marcar o local da entrega pelo GPS ou tocando no mapa; opcional.
- Configurações → Entrega: localização da loja no mapa; a vitrine mostra "Como chegar".
- Módulo `/dashboard/entregas`: entregas em andamento com endereço, abrir no mapa, WhatsApp, quanto cobrar e botões de avanço; setores com taxa, mínimo e tempo; entregas e taxas de hoje por setor.
- Pedido no painel e mensagem do WhatsApp com o link do ponto no mapa.
- Testes: integração `tests/integration/entregas.test.ts` e E2E `tests/e2e/entregas.ts`.

### Alterado
- "Bairros atendidos" agora se chama "Setores de entrega (bairros atendidos)".

## [0.11.0] — 2026-12-10 — Painel do administrador completo

### Adicionado
- Migration 0012: modo suporte na sessão (`sessions.support_tenant_id`, `support_until`, `support_reason`).
- Ficha do estabelecimento `/admin/estabelecimentos/[id]`: resumo, dono e equipe, lojas, cardápio, pedidos e clientes (com auditoria de quem viu), faturas, histórico, taxa e suspensão.
- "Entrar no painel da loja": superadmin age como proprietário por 60 min, com motivo, faixa roxa e auditoria de entrada e saída.
- `/admin/pedidos`, `/admin/clientes` (todas as lojas, com busca), `/admin/financeiro` (12 meses) e `/admin/configuracoes` (nome, suporte e situação das integrações sem segredos).
- Visão geral do admin com vendas de hoje e do mês, clientes, lojas publicadas e ranking.
- Testes: integração `tests/integration/admin.test.ts` e E2E `tests/e2e/admin.ts`.

### Alterado
- Confirmação de e-mail desligada até segunda ordem (`EMAIL_CONFIRMATION_REQUIRED=1` religa).
- Lista de estabelecimentos em cartões no celular, com vendas do mês.

## [0.10.0] — 2026-12-10 — Etapa 6: Pix online (Asaas)

### Adicionado
- Migration 0011: situação `aguardando_pagamento`, `store_payment_accounts`, `order_payments`, `payment_events` (RLS forçado, FK composta) e `order_platform_fees.retained_cents`.
- `/dashboard/pagamentos` (Pix online): conectar a conta Asaas da loja, ligar/desligar, trocar a chave e desconectar.
- Finalizar pedido: "Pix agora pelo celular" com CPF; acompanhamento com QR code, copia e cola, prazo de 30 min e "Já paguei" (atualiza sozinho a cada 5 s).
- Aviso do Asaas em `/api/pagamentos/asaas/[hookId]` (token por loja, conferência na API, sem processamento duplo).
- Painel: "Pix pago" na lista, no detalhe, na comanda e na mensagem do WhatsApp; "Devolver Pix ao cliente"; extrato mostra a taxa já retida no Pix.
- Pix vencido cancela o pedido e apaga a cobrança; cancelar pedido pago devolve o Pix; taxa retida vira crédito na fatura.
- `src/server/payments/asaas.ts`, `src/server/payments/pix.ts`, `src/lib/cpf.ts`, `invoiceTotals` em `src/lib/billing.ts`.
- Testes: unitários (CPF, fatura com taxa retida), integração `tests/integration/pix.test.ts` e E2E `tests/e2e/pix.ts`, com um Asaas falso local (`tests/support/fake-asaas.ts`).

### Alterado
- O aviso de pedido novo conta as chegadas em "Recebido" (o Pix online entra quando é pago); "pedido parado" conta do pagamento no Pix online.
- `runAction` não devolve ao navegador campos com `key`, `token` ou `secret` no nome.

## [0.9.0] — 2026-12-10 — Etapa 7: primeiras lojas

### Adicionado
- Migration 0010: `orders.is_test`, `stores.is_demo` e `privacy_requests` (RLS forçado, FK composta, índices).
- Pedido de teste em `/dashboard/pedidos` (`src/server/orders/test-order.ts`): selo "Teste" na lista, no detalhe e na comanda; não gera taxa e não entra nas vendas, alertas e funil.
- Primeiros passos com porcentagem na visão geral (`src/server/activation/service.ts`) e cartaz `/imprimir/cartaz` (A4/A5).
- Loja de demonstração: superadmin liga em `/admin/estabelecimentos`; vitrine com aviso, sem pedidos e sem indexação; link "Ver um cardápio de exemplo" no site.
- LGPD: `/loja/[slug]/privacidade` (cliente, com protocolo) e `/dashboard/privacidade` (loja atende, anonimiza ou recusa); links na vitrine e no acompanhamento.
- `/admin/ativacao`: funil e lojas paradas; visão geral do admin com funil e pedidos de privacidade pendentes.
- Testes: unitários (`primeiras-lojas`), integração (`primeiras-lojas`) e E2E `tests/e2e/primeiras-lojas.ts`.

### Corrigido
- Campo de motivo do cancelamento de pedido sem borda visível.

## [0.8.0] — 2026-12-10 — Etapa 5: taxa por pedido e fatura mensal

### Adicionado
- Migration 0009: `order_platform_fees`, `platform_invoices`, `platform_fee_credits` (RLS forçado; loja só lê faturas e créditos; trigger congela a taxa).
- Taxa calculada e congelada quando o pedido online é concluído (`src/server/billing/fees.ts`), com trava por estabelecimento.
- `/dashboard/cobranca`: extrato do mês pedido a pedido, faturas e crédito pendente (cartões no celular).
- `/admin/faturas`: fechar mês, faturas em aberto/pagas, registrar pagamento, alertas de fuga de taxa; `/admin/faturas/[tenantId]`: extrato e estorno.
- Visão geral do admin com taxas do mês, em aberto, vencidas e alertas.
- `src/lib/billing.ts` (mês, conta da fatura, vencimento) e testes unitários, de integração e E2E `tests/e2e/taxas.ts`.

### Alterado
- Site: "fatura mensal com extrato" deixa de ser "Em breve".

## [0.7.0] — 2026-12-10 — Etapa 4: painel de pedidos

### Adicionado
- `/dashboard/pedidos`: lista em andamento e finalizados de hoje, resumo do dia e mais vendidos; `/dashboard/pedidos/[id]`: detalhe, próximo passo, cancelamento com motivo, histórico, troco calculado e aviso ao cliente no WhatsApp.
- Aviso de pedido novo em todo o painel (`/dashboard/pedidos/pulso`, a cada 15 s): som, faixa e contador no título da aba; alerta de pedido parado há mais de 10 minutos.
- `/imprimir/pedido/[id]`: comanda para impressora térmica de 58 ou 80 mm.
- `src/server/orders/admin.ts` (lista, transições com trava e conferência da situação vista, cancelamento, resumo do dia no fuso da loja); regras puras em `src/lib/order-status.ts`.
- Testes: unitários das transições e mensagens; integração do painel (com isolamento entre lojas e papéis); E2E `tests/e2e/painel-pedidos.ts`.

### Alterado
- Visão geral mostra as vendas reais de hoje no lugar do aviso "próxima etapa".
- Menu "Pedidos" liberado.
- Sem mudança no banco nesta etapa.

## [0.6.0] — 2026-12-10 — Etapa 3: carrinho, pedido e WhatsApp

### Adicionado
- Migration 0008: `orders`, `order_items`, `order_item_options`, `order_status_history` (RLS forçado, FKs compostas) e `stores.order_seq`.
- Tela do produto com escolhas (tamanho, sabores da pizza, adicionais com mínimo e máximo, quantidade, observação) e carrinho guardado no celular.
- `/loja/[slug]/finalizar`: pedido sem conta, entrega por bairro ou retirada, pagamento e troco.
- `/pedido/[token]`: acompanhamento por link assinado, com botão para enviar o pedido no WhatsApp da loja.
- `src/lib/cart.ts`: regra única de preço (celular e servidor); `src/server/orders`: gravação, idempotência, numeração e link.
- Testes: unitários do carrinho e da mensagem; integração dos pedidos; E2E `tests/e2e/pedido.ts`.

### Alterado
- A vitrine troca "Pedir pelo WhatsApp" pelo carrinho; o WhatsApp da loja continua disponível para dúvidas.

## [0.5.0] — 2026-12-10 — Etapa 2: vitrine, horários e entrega

### Adicionado
- Migration 0007: fuso, logo, capa, pausa, entrega/retirada e formas de pagamento em `stores`; `special_days` e `delivery_areas` com RLS forçado e FKs compostas; logo e capa com FK composta para `media_files`.
- `/dashboard/configuracoes` em três abas: Dados (com logo e capa), Horários (turnos, madrugada, 24 h, fuso, datas especiais, pausa) e Entrega (bairros com taxa, mínimo e tempo; retirada; pagamento).
- Situação da loja e pausa de pedidos na visão geral; primeiros passos com produtos, horários e bairros.
- Vitrine `/loja/[slug]` completa: capa, logo, situação aberta/fechada/pausada no fuso da loja, busca sem acento, categorias fixas, destaques, esgotado, detalhe com tamanhos e adicionais, bairros, horários, pagamento, cores com contraste garantido, imagem ao compartilhar e botão do WhatsApp.
- `src/lib/hours.ts` (regra de horário, pura e testada), `src/lib/color.ts`, `src/lib/text.ts`.
- Testes: horário (fuso, madrugada, turnos colados, encavalado, datas especiais, pausa), cores, busca, WhatsApp; integração da vitrine e do isolamento; E2E `tests/e2e/vitrine.ts` em tela de celular.

### Alterado
- Endereço público das fotos passa a ser `/midia/<id-da-foto>-g.webp` (sem o id do estabelecimento). No R2, fotos novas usam a pasta `m/`.
- Campos de hora em lista de 15 em 15 minutos, sempre no formato 24 h.

## [0.4.0] — 2026-12-10 — Etapa 1: cadastro do cardápio

### Adicionado
- Migration 0006: categorias, produtos, tamanhos, grupos de adicionais, opções, vínculo produto–grupo e fotos, com RLS forçado e FKs compostas.
- `/dashboard/cardapio`: lista por categoria pensada para o celular, com esgotado a um toque, destacar, ordenar, duplicar, arquivar e restaurar; categorias em gaveta (criar, editar, ocultar, ordenar, arquivar).
- Cadastro de produto com foto, preço único ou tamanhos, adicionais e destaque.
- `/dashboard/cardapio/adicionais`: grupos reutilizáveis com mínimo, máximo e preço por opção.
- Pizza: categoria de sabores (até 4) e regra de preço do meio a meio (mais caro ou média).
- Upload de fotos com conferência do tipo real, limite de 8 MB, remoção de metadados e versões WebP (1200 px e 400 px); armazenamento no banco ou no Cloudflare R2 (`S3_*`); rota `/midia/...`.
- Auditoria de alteração de preço com valor anterior e novo.
- Testes: isolamento entre lojas em todas as tabelas do cardápio, permissões, preços, adicionais, duplicar, arquivar, ordenar, fotos; E2E `tests/e2e/cardapio.ts` em tela de celular.

## [0.3.0] — 2026-12-10 — Etapa 0: pronto para lançar

### Adicionado
- Envio de e-mail pelo Resend preparado no `render.yaml` (`MAIL_DRIVER=resend`, `RESEND_API_KEY`, `MAIL_FROM`, `APP_URL` preenchidas no painel do Render).
- Monitoramento de erros sem dados pessoais: tabela `app_errors` (migration 0005), gancho `onRequestError`, registro nas ações e no envio de e-mail, página `/admin/erros` e contagem na visão geral do admin.
- Status do envio de e-mail na visão geral do admin.
- `docs/PRODUCAO.md`: ligar o e-mail, migrar para banco com backup diário e testar a restauração.
- Ícone, imagem principal e imagem de compartilhamento (WhatsApp) da plataforma; ilustrações para as próximas etapas em `public/img/ilustracoes`.
- Selo "Em breve" controlado por `src/lib/availability.ts`.

### Alterado
- A confirmação de e-mail só é exigida para publicar quando o envio está ativo. Com o envio desligado, a loja publica normalmente e a faixa de confirmação não aparece.
- O modo `console` não escreve mais destinatário nem links no log, exceto com `MAIL_LOG_LINKS=1` em `localhost` (desenvolvimento e CI).
- Falha no envio do e-mail de confirmação mostra mensagem clara e botão "Tentar enviar de novo".
- Recuperação de senha avisa quando o envio de e-mail ainda não está disponível.
- Página inicial, perguntas frequentes, `/precos` e `/funcionalidades` ajustadas: o que não funciona aparece como "Em breve"; PDV e mesas não pagam taxa; sem teto mensal.
- Telas centralizadas (login, cadastro, onboarding, MFA) não estouram a largura no celular; botões não quebram linha.

## [0.2.0] — 2026-12-09 — Cobrança por percentual

### Adicionado
- Perfis de taxa (comissão sobre pedidos): modo fixo ou por faixas progressivas de faturamento mensal; base em produtos ou total; mínimo e máximo por pedido; teto mensal.
- `/admin/comissoes`: criar, editar, ativar/desativar e definir o perfil padrão, com exemplos calculados.
- Atribuição de perfil e isenção (cortesia) por estabelecimento em `/admin/estabelecimentos`, com auditoria.
- `/dashboard/cobranca` (Taxas e cobrança) e página pública `/precos`.
- Cálculo de taxa em `src/server/billing/commission.ts` com testes.

### Removido
- Planos de mensalidade (Gratuito, Básico, Profissional, Premium, Empresarial) e seus limites. Todos os estabelecimentos têm todos os recursos.

## [0.1.0] — 2026-12-09 — Fase 1: fundação

### Adicionado
- Aplicação Next.js + TypeScript + Tailwind com PostgreSQL.
- Migrations: identidade, sessões, tokens, tenants, lojas, RBAC, planos e recursos, assinaturas, auditoria imutável, RLS forçado.
- Cadastro, login, logout, recuperação de senha, confirmação de e-mail, rate limiting.
- Onboarding do estabelecimento com endereço exclusivo validado em tempo real.
- Painel do estabelecimento: visão geral, link, QR Code, compartilhamento no WhatsApp, publicação, configurações da loja, assinatura; menu filtrado por permissão e plano.
- Cardápio público por slug com SEO e Open Graph, e prévia restrita à equipe.
- Superadmin com MFA obrigatório: indicadores reais, estabelecimentos (busca, suspensão, reativação) e auditoria.
- Site institucional: landing, planos do banco, comparação, funcionalidades por fase, FAQ, termos e privacidade (modelos).
- Testes: unitários, integração com PostgreSQL real (isolamento entre tenants) e fluxo completo no navegador.
- CI no GitHub Actions; blueprint do Render com PostgreSQL.

### Mudado
- Protótipo original movido para `legacy/` e preservado.
