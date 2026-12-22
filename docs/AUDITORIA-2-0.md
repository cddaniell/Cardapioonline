# Auditoria e liberação do Cardápio Online 2.0

A comparação começou em `952a88a`, com a base `48f26a7` da `main`. Foram inventariados os caminhos versionados, as rotas do App Router, as migrations, os workflows, as dependências e os domínios. A leitura de código se concentrou nas mudanças existentes, nos serviços de pedidos, autenticação, cobrança, WhatsApp e fidelidade, e nos caminhos exercitados pelos testes.

## Revisão da branch original

| Commit | Mudança encontrada | Revisão e ajuste |
| --- | --- | --- |
| `a9e2071` | Tokens escuros, laranja e foco | Tema inicial escuro, seis acentos compartilhados e correções de contraste encontradas no Chromium. |
| `eedacc5` | Menu lateral compacto e móvel | Corrigidos rótulos na abertura móvel, navegação de teclado e foco. Menu flutuante por área no desktop. |
| `f79b6e8` | Indicadores reais na visão geral | Indicadores e escopo do estabelecimento preservados. |
| `8ee8ca6` | Cabeçalho e área operacional | Preferências de aparência com área própria no celular. |
| `952a88a` | Quadro de pedidos e lista | Colunas alinhadas à fila operacional. Pix aguardando pagamento continua fora da fila de preparo. |

## Domínios e riscos por camada

| Domínio | Evidência e estado |
| --- | --- |
| Dashboard e administração global | A aplicação já usa sessão, RLS, permissões, MFA administrativo e trilhas de auditoria. A branch integra o Google para contas de loja previamente vinculadas. O OAuth real exige cliente autorizado e callback homologado. |
| Operação e editor | Pedidos, produtos, categorias, adicionais, pizzas, combos, PDV, mesas, cozinha, estoque, caixa, financeiro e entregas já têm rotas e serviços. O fluxo e as permissões foram preservados. Navegação e componentes compartilhados evoluem em conjunto. Ficha técnica, compras e fornecedores continuam futuras. |
| Cardápio | Tem personalização por estabelecimento, QR, vitrine responsiva, áreas por mapa e checkout visitante. Uso de movimento reduzido aplicado ao acompanhamento da barra de categorias. |
| Relacionamento | CRM existente lista clientes e segmentos. Pontos foram integrados ao checkout mediante adesão e lançados uma vez na conclusão. A regra fica congelada no pedido e o estorno do Pix reverte os pontos. Campanhas têm rascunhos, estimativa por segmento, dupla confirmação via WhatsApp e descadastro. Cupons fixos têm validade, mínimo e limite de pedidos no checkout. Carteira pública autenticada, resgate, cashback e envio automatizado seguem pendentes. |
| WhatsApp e IA | Cloud API oficial e IA de atendimento existentes. Integração da fila durável e agendador autenticado. A caixa de atendimento tem busca por nome e telefone, fila humana, histórico paginado e passagem manual entre equipe e robô. A resposta humana abre o WhatsApp da loja. Resposta direta pelo painel, atribuição, notas, coexistência, Embedded Signup e IA de vendas segue pendente. A análise gerencial sob demanda usa dados agregados de vendas e fica desativada até configuração explícita. |
| Asaas e cobrança | Pix de loja e split original existem. Catálogo 2.0, criação de assinatura mensal por boleto e consulta no Asaas usam credencial da plataforma. A consulta manual também concilia as parcelas e distingue pagamentos confirmados e recebidos. O webhook opcional consulta e atualiza parcelas de assinaturas vinculadas. Suspensão automática por mensalidade segue pendente. A transição da comissão fica desativada sem data de corte. |
| Offline e recuperação | PWA e fila offline do PDV já existem. O uso offline de outros módulos continua fora do funcionamento atual. Backup e restauração foram exercitados em banco local descartável. |
| LGPD e termos | Esquemas de isolamento, pedidos de privacidade e auditoria existentes preservados. O texto de remuneração acompanha o corte. Revisão jurídica, identificação do fornecedor e aceite eletrônico versionado de produção continuam pendentes. |

Dependências de produção verificadas com `npm audit --omit=dev`, com zero avisos da base consultada no momento da auditoria.

## Liberação segura

1. Rode checagem de tipos, testes unitários e integração em PostgreSQL com RLS, build e E2E. Valide login Google, Asaas e Meta em contas de homologação.
2. Confirme permissões do App Hosting do Firebase. Os segredos devem ser cadastrados na hospedagem. Faça backup do banco de produção e teste restauração em ambiente separado, seguindo [Backup](./BACKUP.md).
3. Confirme a janela e o commit de deploy. Aplique as migrations aditivas. Teste primeiro com uma loja piloto, sem ativar globalmente a cobrança ou a data de corte.
4. Após verificar as integrações, libere os planos e a data de corte de acordo com os contratos. Registre SHA, horário, responsável e evidências. Se precisar recuar, reponha o build anterior e preserve histórico, schemas aplicados e políticas de comissão já registradas. Confira separadamente as assinaturas já criadas no Asaas.

A URL pública anterior ao deploy 2.0 é [Cardápio Online no Firebase](https://cardapio--cardapio-onlinee.us-east4.hosted.app/).

## Evidências locais

- Checagem de tipos e build padrão do Next.js concluídos. 312 testes unitários e de integração passaram em 43 arquivos no PostgreSQL com papel comum e RLS.
- Os 24 fluxos E2E passaram no build Webpack de `34ab638`, em quatro bancos isolados. Foram exercitados WhatsApp, Pix e e-mail com servidores de teste locais. O PDV confirmou a recuperação da tela offline e o envio sem duplicação.
- O atendimento passou pelo navegador em viewport móvel e pelo cenário E2E do robô, com busca, histórico, passagem para equipe, silêncio do robô e devolução.
- Axe passou nas telas auditadas, incluindo teste de Escape, preferência de cor e movimento reduzido. Início, login e preços foram conferidos em 320, 390, 768 e 1440 px.
- O servidor aplicou 32 migrations automaticamente em um banco descartável, com o modo de inicialização previsto para o Firebase. Um backup do banco de testes foi restaurado em outra base, onde o comando de migration foi executado novamente sem reaplicar as já registradas. A restauração incluiu a tabela de parcelas e um registro de teste. O backup de produção depende do acesso autorizado.
- Os cenários locais de WhatsApp e Pix usam o ambiente automatizado do repositório. O cadastro OAuth e os serviços Meta e Asaas reais ainda precisam de homologação com contas autorizadas. Não houve deploy de produção durante a auditoria.
