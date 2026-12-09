# Cardápio Online — pesquisa e prompt mestre

## Pesquisa de mercado

Levantamento qualitativo de páginas oficiais consultadas em 9 de dezembro de 2026. A tabela descreve recursos ou posicionamento divulgados. Preços, limites por plano e elegibilidade de integrações ficaram fora da verificação.

| Referência | Evidência pública | Implicação para o produto |
|---|---|---|
| Anota AI | Pedidos, estoque, finanças e relatórios na mesma plataforma. [Site](https://www.anota.ai) · [Central de ajuda](https://anota.ai/ajuda/) | Unificar a fila e ligar o pedido à cozinha e aos relatórios. |
| Goomer | Cardápios para delivery, QR Code, tablet e totem. [Site](https://goomer.com.br) | Reutilizar o catálogo com regras de disponibilidade por canal. |
| Delivery Direto | Canal próprio de pedidos via web e WhatsApp, com oferta divulgada sem comissão por pedido. [Site](https://site.deliverydireto.com.br/) | Facilitar venda direta com checkout web e link compartilhável. |
| Saipos | ERP com PDV, KDS, CMV, cardápio, roteirização e totens. [Site](https://saipos.com) | Integrar preparação e expedição cedo e adicionar gestão avançada em etapas. |
| Consumer | Gestão para restaurantes, mesas e delivery. [Site](https://consumer.com.br) | Separar necessidades e permissões de atendentes, gerentes e cozinha. |
| MenuDino | Vitrine com entrega, retirada e consumo local na cidade consultada. [Vitrine](https://menudino.com/delivery/palmas-to?origem=homemenudino) | Exibir modalidade, disponibilidade e prazo antes de confirmar. |
| OlaClick | Cardápio, POS, gerenciador de pedidos e chatbot de WhatsApp. [Site](https://olaclick.com/) | Adicionar mensageria e automação sobre o fluxo de pedidos existente. |
| pede.ai | Aplicativo de delivery multicategoria. [Site](https://pede.ai) | Registrar a origem de cada pedido e tratar marketplace como canal próprio de integração. |

As páginas tentadas de Cardápio Web e iFood retornaram erros de acesso. Consulte suas páginas e documentação antes de comparar planos ou prometer integração. [Cardápio Web](https://www.cardapioweb.com) · [Portal de parceiros iFood](https://parceiros.ifood.com.br)

**Posicionamento proposto.** Canal de venda direta para restaurantes independentes e pequenas redes no Brasil. Cliente compra sem cadastro obrigatório e acompanha por link. Restaurante configura a loja e opera pedidos, cozinha e expedição em um painel. Administrador da plataforma gerencia contas e planos com isolamento entre restaurantes.

---

## Prompt mestre para copiar

### Missão e método

Atue como equipe de produto, design, engenharia e qualidade. Implemente o **Cardápio Online** em `cddaniell/Cardapioonline`, um SaaS de cardápio digital e gestão de restaurantes. Inspecione o repositório e preserve o trabalho existente. Use identidade visual original, português brasileiro, BRL e dados demonstrativos fictícios. Entregue código funcional, estados de interface reais, persistência e fluxos completos. Comece por uma compra que sai do cardápio e chega à conclusão no painel. Em cada fase, apresente verificações executadas, resultados, pendências e credenciais exigidas para produção.

### Superfícies e acessos

- **Loja pública** em `/loja/[slug]`, checkout visitante e rastreio em `/pedido/[token]`.
- **Painel do restaurante** em `/painel` com seleção de unidade, pedidos, cozinha, catálogo, horários, entrega, relatórios, equipe e configurações.
- **Administração da plataforma** em `/admin` com controle de contas, suspensão, histórico, planos, limites e métricas operacionais agregadas. Use autenticação reforçada para funções privilegiadas. Conceda acesso de suporte a dados de restaurante somente por autorização temporária com trilha de auditoria.
- Modele proprietário, gerente, atendente e cozinha. O proprietário gerencia equipe e configurações sensíveis. O gerente gerencia operação e relatórios. O atendente trata pedidos. A cozinha vê dados de preparo e altera suas etapas. Documente a matriz de permissões e aplique escopo de organização e unidade no servidor a cada leitura e escrita.

### Experiência do cliente

1. Onboarding do estabelecimento com nome, marca, slug único, unidade, fuso IANA, horários, modalidades, pagamentos e primeiro produto. Mostre pendências para publicar, permita prévia e gere link e QR Code.
2. Publique categorias ordenáveis, busca, fotos, descrições, variantes, adicionais reutilizáveis com mínimo e máximo, disponibilidade por horário e pausa de item. Mostre alergênicos quando informados pelo restaurante.
3. Mantenha carrinho por loja e unidade. Mostre quantidades, observações, subtotal, desconto, taxa e total. Ao voltar ou finalizar, recalcule condições e exija nova confirmação se preço ou disponibilidade mudar.
4. Entrega por zonas de bairros e faixas de CEP, com prioridade explícita em sobreposição, taxa, mínimo e prazo. Endereço obrigatório em entrega, dispensado em retirada. Permita preenchimento manual se consulta de CEP cair. Considere datas especiais, turnos que cruzam meia-noite e fuso da unidade. Diferencie loja fechada, pausada e fora da área de entrega.
5. Na estreia, configure dinheiro e outras formas aceitas na entrega ou retirada, com validação de troco. Mostre um resumo final antes da confirmação. Na fase de pagamento online, inclua Pix por PSP e cartão hospedado ou tokenizado quando contratado.
6. Confirmação com número legível por unidade, modalidade, estimativa e linha do tempo. Rastreio público com token opaco de alta entropia, dados mínimos, controle de abuso e proteção contra indexação e cache compartilhado.

### Gerenciador de pedidos e cozinha

- Exiba fila por unidade, status, origem, horário, modalidade, atraso, total, forma de pagamento e observações. Permita filtros, busca, aceite e recusa com motivo, ajuste de estimativa e cancelamento conforme papel e estado.
- Modele recebido → aceito → em preparo → pronto. Depois, retirada termina em retirado. Entrega passa por saiu para entrega e termina em entregue. Documente de quais estados são permitidos recusa e cancelamento. Registre autor, data e motivo. Use controle de versão ou bloqueio transacional para evitar sobrescrita concorrente.
- Tela KDS com tickets legíveis, tempo de espera, adicionais, observações e ações de preparo. Atualize por SSE ou polling com indicador de desconexão e recarga segura. Habilite áudio por ação do operador e mantenha alerta visual. Disponibilize impressão manual em 58/80 mm com instruções de compatibilidade.
- Permita pausar novos pedidos enquanto a fila existente segue em operação. Inclua horários especiais, disponibilidade, taxas, prazo estimado e configuração por modalidade.
- Dashboard por período, unidade, origem e modalidade. Defina pedido válido, venda confirmada, pagamento conciliado, reembolso, ticket médio e tempo de preparo. Explicite denominadores, descontos e estados incluídos. Exporte CSV com controle de acesso e neutralização de fórmulas.

### Dados, integridade e integrações

- Modele organização, unidade, membros e papéis, catálogo, zonas, clientes, pedidos, itens, opções, eventos, pagamentos e auditoria. Adicione cupons, notificações e outras entidades junto dos fluxos que as usam. Use restrições e relações que impeçam referências cruzadas entre organizações. Indexe consultas de fila e relatórios.
- Use centavos inteiros, BRL e timestamps UTC. Calcule preço, adicionais, descontos, mínimos, cobertura e disponibilidade no servidor. Grave snapshots de preços, nomes, opções e endereço aplicável. Preserve pedidos históricos ao editar catálogo.
- Crie pedido e itens numa transação. Vincule chave de idempotência à organização, à compra e ao conteúdo da solicitação. A repetição idêntica devolve o pedido original. A mesma chave com conteúdo diferente gera conflito. Controle consumo concorrente de cupons e reservas de estoque quando ativados.
- Separe estado de pagamento do estado de preparo. No Pix, valide eventos autenticados do PSP e confira identificador, estabelecimento, moeda e valor. Deduplicate eventos, trate expiração e eventos fora de ordem e concilie com consulta autenticada. Coloque divergências em fila de revisão. No caso de cancelamento pago, registre o reembolso separadamente e acompanhe sua confirmação.
- Persista tarefas de integração e ofereça reprocessamento auditado com limites. Uma falha no WhatsApp preserva o pedido e permite nova tentativa. Em canais externos, mapeie IDs, estado, unidade e SKU. Use integrações oficiais e valide habilitação antes de ativar produção.

### Design, segurança e funcionamento

- Loja mobile-first com fotos próprias ou licenciadas, contraste, categorias facilmente navegáveis e carrinho fixo respeitando a área segura. Painel compacto, legível e operável por teclado e toque. Trate carregamento, vazio, falha, desconexão, mudança no checkout e loja fechada. Meta WCAG 2.2 AA com foco visível, rótulos, diálogos acessíveis e comunicação de status também por texto. Otimize imagens e cache do catálogo publicado. Invalide cache após atualização e pausa. Verifique LCP, INP e CLS.
- Se o repo estiver vazio, use Next.js e TypeScript, PostgreSQL, Prisma, Tailwind e componentes acessíveis. Escolha versões estáveis compatíveis. Use autenticação mantida e armazenamento compatível com S3 para fotos se houver upload. Estruture um monólito modular por domínio. Use migrações, seed com duas organizações e variáveis documentadas.
- Controle autorização no servidor, validade de sessões e cookies, proteção de mutações e uploads, limites de requisição, segredos por ambiente e minimização de dados pessoais em logs e analytics. Teste isolamento entre organizações e unidades. Planeje LGPD com finalidade, base aplicável, retenção, correção, exportação e exclusão ou anonimização. Separe marketing das mensagens transacionais.
- Inclua health check, logs estruturados com ID de correlação, métricas de pedidos, alertas de falha, procedimentos de backup e restauração e CI com lint, tipos, testes e build. Documente instalação, migrações, seed, deploy e credenciais. Indique estado de cada integração no painel, incluindo desativada, teste ou ativa.

### Fases

1. **Operação básica completa.** Onboarding, organização e unidade, loja publicada, QR do cardápio, entrega e retirada, checkout visitante, pagamento na entrega ou retirada, rastreio, fila, KDS, impressão manual, relatórios básicos e administração de contas.
2. **Pagamento e atendimento.** Pix oficial, conciliação, cupons, agendamento, WhatsApp Business Platform com modelos aplicáveis, assinatura SaaS, gestão de planos e QR por mesa com comandas. Defina abertura, transferência e fechamento de comanda, controle de duplicidade e revogação de QR. Valide cancelamentos, reembolsos, eventos repetidos e concorrência no uso de cupons.
3. **Operação avançada.** Multiunidade com disponibilidade e preço por loja, combos e pizzas com política explícita de cálculo, estoque e fichas técnicas, CMV, CRM e fidelidade, PDV e caixa, entregadores, integrações oficiais com marketplaces e emissão fiscal conforme requisitos validados. Chatbot opcional transfere exceções para humanos e encaminha pedidos pelo checkout transacional.

### Critérios de aceite

- Em ambiente limpo, migrações e seed permitem executar a aplicação e entrar com perfis de teste.
- Restaurante A publica um produto e recebe um pedido. Restaurante B não consegue ler nem alterar o pedido de A, inclusive com IDs conhecidos.
- Cliente compra por celular com adicional obrigatório, vê a taxa correta e acompanha até entrega. A retirada funciona sem endereço.
- O servidor rejeita item pausado, preço adulterado, CEP sem cobertura e pedido fora de horário. Um turno atravessando meia-noite funciona no fuso configurado.
- Dois envios idênticos criam um único pedido. Dois operadores concorrentes recebem estado consistente. Uma desconexão recupera fila e rastreio ao reconectar.
- A cozinha recebe o ticket, marca preparo e pronto. A equipe conclui entrega ou retirada. Recusa e cancelamento preservam motivo e histórico.
- Alterar produto depois da compra preserva recibo. Relatórios reconciliam pedidos, cancelamentos e pagamentos conforme definição documentada.
- Demonstre os fluxos com desktop e celular. Acrescente testes de integração para autorização, checkout, idempotência, transições, horários e, quando disponíveis, pagamentos e cupons. Registre resultados reais e recursos ainda dependentes de homologação.
