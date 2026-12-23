# Mapa de páginas

| Rota | Ambiente | Acesso | Status |
|---|---|---|---|
| `/` | Site | Público | Fase 1 |
| `/precos`, `/funcionalidades`, `/termos`, `/privacidade` | Site | Público | Fase 1 |
| `/cadastro`, `/login`, `/recuperar-senha`, `/redefinir-senha/[token]`, `/verificar-email/[token]` | Autenticação | Público | Fase 1 |
| `/onboarding` | Estabelecimento | Logado | Fase 1 (dados essenciais); completo na fase 2 |
| `/dashboard` | Estabelecimento | `loja.visualizar` | Fase 1 |
| `/dashboard/configuracoes` (dados, link do cardápio, logo, capa), `/horarios`, `/entrega` (bairros, zonas no mapa, jeito de cobrar, exigir localização do cliente) | Estabelecimento | `loja.configurar` (pausa: `pedidos.atualizar_status`) | Etapa 2 |
| `/dashboard/cobranca` (`?mes=AAAA-MM-01`) | Estabelecimento | `assinatura.gerenciar` | Fase 1 (taxa e exemplos); extrato e faturas na Etapa 5 |
| `/dashboard/pdv`, `/cozinha`, `/compras`, `/funcionarios` | Estabelecimento | permissão + plano | Fase 3 |
| `/dashboard/marketing` | Estabelecimento | por permissão | Fase 5 |
| `/dashboard/integracoes` | Estabelecimento | `integracoes.gerenciar` | Fase 6 |
| `/loja/[slug]` | Cardápio público | Público (só publicadas) / prévia para a equipe | Etapa 2 (vitrine completa). Tem dados estruturados schema.org (Restaurant) para o Google, menos em prévia e demonstração. "Peça de novo": último pedido do aparelho (só ids e quantidades, 90 dias) |
| `/loja/[slug]/finalizar` | Cardápio público | Público (loja publicada) | Etapa 3 |
| `/loja/[slug]/manifest.webmanifest` | Cardápio público | Público (loja publicada) | Cardápio instalável: nome, cor e logo da loja; escopo preso a `/loja/[slug]/` |
| `/dashboard/pedidos` (`?ver=finalizados`), `/dashboard/pedidos/[id]` | Estabelecimento | `pedidos.visualizar`; avançar: `pedidos.atualizar_status`; cancelar: `pedidos.cancelar`; alterar itens: `pedidos.criar`; desconto/acréscimo/taxa: `descontos.aplicar`; pagamento, endereço e cliente: `pedidos.atualizar_status` | Etapa 4, edição 0.22 |
| `/dashboard/caixa` (`?ver=<id>` detalhe de caixa fechado) | Estabelecimento | `caixa.operar` (abrir, sangria, suprimento) e `caixa.fechar` (fechar, ver esperado e histórico) + recurso `pdv` | 0.23 |
| `/offline`, `/painel.webmanifest`, `/sw.js` | Público (sem dados) | — | 0.24 (PWA) |
| `/dashboard/cozinha` (`?estacao=<categoria>`) | Estabelecimento | `cozinha.operar` ou `pedidos.atualizar_status` + recurso `cozinha` | 0.25 |
| `/dashboard/pedidos/pulso` (JSON do aviso de pedido novo) | Estabelecimento | `pedidos.visualizar` | Etapa 4 |
| `/imprimir/pedido/[id]` (`?largura=58`) | Estabelecimento | `pedidos.visualizar` + recurso `impressao`; fora do layout do painel | Etapa 4 |
| `/pedido/[token]` | Cardápio público | Quem tem o link assinado; não indexado | Etapa 3. Pedido concluído pede avaliação (1 a 5 estrelas e comentário opcional, uma por pedido, até 30 dias) |
| `/admin/mfa` | Superadmin | papel de plataforma | Fase 1 |
| `/admin`, `/admin/estabelecimentos`, `/admin/auditoria` | Superadmin | papel de plataforma + MFA | Fase 1 |
| `/admin/erros` | Superadmin | + MFA | Etapa 0 |
| `/dashboard/cardapio` (produtos, `?ver=arquivados`), `/dashboard/cardapio/produto/novo`, `/dashboard/cardapio/produto/[id]` | Estabelecimento | `cardapio.visualizar` para ver; `cardapio.editar` para editar; `precos.alterar` para preços | Etapa 1 |
| `/dashboard/cardapio/adicionais`, `/novo`, `/[id]` | Estabelecimento | idem | Etapa 1 |
| `/midia/<id-da-foto>-g.webp` | Público | id aleatório; só fotos; não revela a loja | Etapa 1 (endereço novo na Etapa 2) |
| `/admin/faturas` (Mensalidades, `?ver=pagas|todas`) | Superadmin e suporte | + MFA (fechar e registrar pagamento: só superadmin) | Planos |
| `/assinar` | Estabelecimento | logado; assinar só o proprietário | Planos |
| `/termos-cliente` | Site | Público | Conta do cliente |
| `/conta/criar`, `/conta/entrar`, `/conta/recuperar-senha`, `/conta/redefinir-senha/[token]` | Cliente | Público; não indexado; `?voltar=` só aceita caminhos internos | Conta do cliente |
| `/conta` (Minha conta), `/conta/aceitar-termos` | Cliente | sessão de cliente | Conta do cliente |
| `/aceitar-termos` | Logado | novo aceite dos termos (versão nova ou primeiro acesso de funcionário) | Termos |
| `/dashboard/cobranca` (Plano e cobrança) | Estabelecimento | `assinatura.gerenciar` | Planos |
| `/dashboard/privacidade` | Estabelecimento | `loja.configurar` | Etapa 7 |
| `/imprimir/cartaz` (`?tamanho=a5`) | Estabelecimento | `loja.visualizar`; fora do layout do painel | Etapa 7 |
| `/loja/[slug]/privacidade` | Cardápio público | Público (loja publicada, não demonstração); não indexado | Etapa 7 |
| `/admin/ativacao` | Superadmin e suporte | + MFA | Etapa 7 |
| `/admin/estabelecimentos/[id]` (`?aba=resumo|cardapio|pedidos|clientes|faturas|historico`) | Superadmin e suporte | + MFA; entrar no painel, taxa, suspensão e demonstração: só superadmin | Admin |
| `/admin/pedidos`, `/admin/clientes` | Superadmin e suporte | + MFA; abrir registra `admin.viu_*` na auditoria | Admin |
| `/[nome-da-loja]` | Público | link curto: redireciona para `/loja/[nome-da-loja]` (só loja publicada ou link antigo de loja ativa); nomes das páginas do site são reservados | Link curto |
| `/loja/[slug]/finalizar` | Cardápio público | sessão de cliente com termos aceitos (senão manda entrar ou aceitar) | Conta do cliente |
| `/loja/link-antigo` (e `/finalizar`, `/privacidade`) | Público | redireciona para o link atual da loja | Link do cardápio |
| `/robots.txt`, `/sitemap.xml` | Público | sitemap só com cardápios publicados (sem demonstração/suspensas) | Auditoria |
| `/api/ping` | Público | sinal de vida sem banco | Hospedagem |
| `/admin/financeiro`, `/admin/configuracoes` | Superadmin e suporte | + MFA; salvar configurações: só superadmin | Admin |
| `/dashboard/whatsapp` (WhatsApp com IA: passo a passo em 6 etapas, Testar conexão, personalidade da IA) | Estabelecimento | ver conversas e devolver ao robô: `clientes.visualizar`; conectar, testar conexão, ligar/desligar, personalidade da IA e boas-vindas: `integracoes.gerenciar`; recurso do plano `whatsapp_api` | Robô do WhatsApp |
| `/api/whatsapp/[hookId]` | Meta (WhatsApp Cloud API) | GET: token de verificação da loja; POST: assinatura `X-Hub-Signature-256` | Robô do WhatsApp |
| `/dashboard/pagamentos` (Pix online) | Estabelecimento | `integracoes.gerenciar` | Etapa 6 |
| `/dashboard/entregas` (entregas em andamento, rota no Google Maps e Waze, mandar para o entregador pelo WhatsApp, setores) | Estabelecimento | `entregas.gerenciar` (avançar pedido: `pedidos.atualizar_status`) | Entregas e mapa |
| `/dashboard/cardapio/combo/novo`, `/dashboard/cardapio/combo/[id]` (montar combo) | Estabelecimento | `cardapio.editar`; preços: `precos.alterar` | Combos |
| `/dashboard/pdv` (venda no balcão) | Estabelecimento | `pedidos.criar` + plano com PDV | PDV e mesas |
| `/dashboard/mesas`, `/dashboard/mesas/[id]` (comanda) | Estabelecimento | `mesas.operar`; ligar/desligar e configurar mesas: `loja.configurar` | PDV e mesas |
| `/dashboard/funcionarios` | Estabelecimento | `funcionarios.gerenciar` + plano com funcionários; gerente só pelo proprietário | PDV e mesas |
| `/dashboard/relatorios` (`?periodo=hoje|7d|30d|mes|mes-passado`) e `/dashboard/relatorios/exportar` (CSV) | Estabelecimento | `relatorios.exportar`; exportar registra `relatorio.exportado` | Gestão |
| `/dashboard/clientes` (`?q=`, `?grupo=novo|ativo|frequente|sumido`) | Estabelecimento | `clientes.visualizar` | Gestão |
| `/dashboard/avaliacoes` | Estabelecimento | `clientes.visualizar` | Notas e comentários dos clientes (sem nome nem telefone); média e distribuição |
| `/dashboard/clientes/exportar` (CSV com nome e WhatsApp) | Estabelecimento | `clientes.exportar` (só proprietário); registra `clientes.exportados` sem os dados | Gestão |
| `/dashboard/estoque` | Estabelecimento | `estoque.visualizar` + plano com estoque; ligar controle, entrada, contagem e perda: `estoque.gerenciar` | Gestão |
| `/dashboard/financeiro` (`?periodo=`) | Estabelecimento | `financeiro.visualizar` + plano com financeiro; lançar e pagar despesas: `financeiro.gerenciar` | Gestão |
| `/dashboard/conta` (trocar a própria senha) | Qualquer usuário logado | Sessão; até 5 tentativas em 15 min | PDV e mesas |
| `/api/pagamentos/asaas/[hookId]` | Aviso do Asaas (webhook) | Token próprio da loja no cabeçalho `asaas-access-token` (comparado pelo hash); até 100 KB; cada aviso processado uma vez | Etapa 6 |
| `/admin/suporte`, `/configuracoes` | Superadmin | + MFA | Fase 2 |
| `/admin/financeiro`, `/relatorios` | Superadmin | + MFA | Fase 4 |
| `/api/health` | Infra | Público | Fase 1 |
