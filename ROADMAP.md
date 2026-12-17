# Roadmap

Cada fase só é concluída quando os critérios de aceitação passam em testes automatizados, não apenas quando a tela aparece.

## Fase 1 — Fundação ✅ (esta entrega)

Arquitetura, design system, banco com migrations, autenticação, multi-tenancy com RLS, RBAC, cobrança por percentual (perfis de taxa fixos ou por faixas, mínimo, máximo e teto), layout dos quatro ambientes, superadmin com MFA, auditoria, CI.

**Critérios de aceitação**
- [x] Duas lojas criadas por contas diferentes não leem, alteram nem inserem dados uma da outra (RLS + vínculo + FK composta) — cenários 1, 2, 3.
- [x] Funcionário sem permissão é bloqueado no servidor — cenário 13.
- [x] Taxas em atraso além da carência bloqueiam os recursos no servidor — cenário 12.
- [x] Cálculo de taxa coberto por testes (fixo, faixas atravessando a fronteira, mínimo, máximo, teto, arredondamento).
- [x] Publicação exige e-mail confirmado (quando o envio de e-mail está ativo); loja não publicada ou suspensa não aparece ao público.
- [x] Superadmin só acessa com MFA; suspensão fica na auditoria — cenário 11 (parcial).
- [x] Senha redefinida encerra as sessões anteriores.

## Fase 2 — Pronto para vender (em andamento, por etapas)

Objetivo: uma loja real vende pelo sistema de ponta a ponta. Cada etapa é um branch e um pull request próprio. O site marca como "Em breve" o que ainda não funciona (`src/lib/availability.ts`) e tira o selo quando a etapa é entregue.

Decisões do dono: taxa padrão de 5% sobre os produtos em pedidos online; **PDV e mesas não pagam taxa**; **sem teto mensal**; provedor de Pix a definir (Asaas ou Mercado Pago); domínio e remetente de e-mail a definir; pedido parado gera aviso para a loja e alerta no admin, sem cobrança automática.

- **Etapa 0 — Corrigir o que impede o lançamento** ✅
  - [x] E-mail pelo Resend preparado; sem envio ativo, a confirmação de e-mail não é exigida (ninguém fica travado).
  - [x] Nenhum link secreto no log de produção (`MAIL_LOG_LINKS` só em localhost/CI).
  - [x] Falha no envio mostra mensagem clara e botão de reenviar.
  - [x] Monitoramento de erros próprio, sem dados pessoais (`/admin/erros`).
  - [x] `docs/PRODUCAO.md`: ligar o e-mail, migrar para banco com backup e testar a restauração.
  - [x] Site com "Em breve" no que ainda não funciona; preços conforme as decisões do dono.
  - [ ] Depende do dono: conta e domínio no Resend; banco pago no Render.
- **Etapa 1 — Cadastro do cardápio** ✅
  - [x] Categorias (criar, editar, ordenar, ocultar) e produtos (nome, descrição, preço, foto, categoria, ordem, destaque, esgotado a um toque).
  - [x] Tamanhos com preço próprio; grupos de adicionais reutilizáveis com mínimo e máximo; pizza com até 4 sabores, regra maior ou média, borda como adicional.
  - [x] Fotos: tipo real, 8 MB, sem metadados, WebP leve; banco ou Cloudflare R2.
  - [x] Duplicar, arquivar e restaurar; alteração de preço exige `precos.alterar` e vai para a auditoria.
  - [x] Teste no navegador em tela de celular: 10 produtos com foto e adicionais; outra loja não vê nem altera.
  - [ ] Depende do dono (opcional): conta no Cloudflare R2.
- **Etapa 2 — Vitrine, horários e entrega** ✅
  - [x] Logo e capa da loja (mesma conferência das fotos; logo quadrado, capa larga).
  - [x] Horários com até 4 turnos por dia, turno que passa da meia-noite, 24 horas, fuso por loja (14 fusos do Brasil) e datas especiais (fechado ou horário próprio).
  - [x] Pausar pedidos por 30 min, 1 h, 2 h ou até reabrir, com um toque (atendente também pode).
  - [x] Entrega e retirada, bairros com taxa, pedido mínimo e tempo; formas de pagamento (dinheiro, cartão, Pix na entrega).
  - [x] Vitrine: situação aberta/fechada/pausada, busca sem acento, categorias fixas no topo, destaques, esgotado, detalhe com tamanhos e adicionais, bairros e horários, cores legíveis, imagem própria ao compartilhar, botão do WhatsApp.
  - [x] Endereço das fotos sem o id interno da loja (`/midia/<id-da-foto>-g.webp`).
  - [x] Testes: regra de horário (fuso, madrugada, encavalado), isolamento entre lojas, e teste no navegador em tela de celular.
- **Etapa 3 — Carrinho, checkout e WhatsApp** ✅
  - [x] Carrinho no celular do cliente: tamanho, pizza com vários sabores, adicionais com mínimo e máximo, quantidade, observação; preço ao vivo.
  - [x] Finalizar sem conta: nome, WhatsApp, entrega (bairro, endereço) ou retirada, pagamento e troco; dados guardados só no aparelho.
  - [x] Servidor recalcula tudo com o cardápio do banco; total diferente do que o cliente viu → nada é gravado e o carrinho é atualizado.
  - [x] Loja fechada ou pausada não recebe pedido; pagamento e entrega conferidos com a configuração da loja.
  - [x] Número sequencial por loja, cópia de nome e preço, histórico de status, canal `online`; toque duplo não duplica (chave de envio).
  - [x] Limite de pedidos por IP e por telefone.
  - [x] Acompanhamento por link assinado (HMAC) que se atualiza sozinho; mensagem pronta para o WhatsApp da loja.
  - [x] Testes: preço (adicionais, pizza, mínimo), preço adulterado, idempotência, loja fechada, isolamento e E2E em tela de celular.
- **Etapa 4 — Painel de pedidos** ✅
  - [x] `/dashboard/pedidos`: em andamento (novos primeiro) e finalizados de hoje; resumo do dia (pedidos, vendido, ticket médio, cancelados, mais vendidos).
  - [x] Aviso de pedido novo em qualquer tela do painel: consulta a cada 15 s, som gerado no navegador (liga com um toque), faixa e quantidade no título da aba.
  - [x] Botão grande para o próximo passo; só transições válidas (entrega e retirada têm caminhos diferentes); cancelamento com motivo obrigatório.
  - [x] Edição simultânea: a ação leva a situação que a pessoa viu; se mudou, recusa e atualiza a tela.
  - [x] Histórico com quem mudou; auditoria sem texto livre.
  - [x] Aviso ao cliente pelo WhatsApp com a mensagem e o link de acompanhamento (que já mostra a situação real).
  - [x] Impressão da comanda em 58 ou 80 mm pelo navegador.
  - [x] Pedido parado (sem confirmar há 10 min): faixa em todo o painel, destaque na lista e som a cada minuto. Nada é cobrado.
  - [x] Permissões: ver, mudar situação e cancelar são separadas (atendente não cancela; cozinha só vê).
  - [x] Testes: transições, corrida, cancelamento, resumo, pedido parado, papéis, isolamento entre lojas e E2E em tela de celular.
- **Etapa 5 — Taxa e fatura** ✅ (sem cobrança real)
  - [x] Migration 0009: `order_platform_fees` (uma por pedido, valores congelados por trigger), `platform_invoices` (uma por estabelecimento e mês), `platform_fee_credits` (estorno).
  - [x] Taxa gravada na conclusão do pedido online, com cópia do perfil; cortesia e teste registram taxa zero com o motivo; balcão, mesa e cancelado não geram taxa.
  - [x] Trava por estabelecimento: pedidos concluídos ao mesmo tempo usam o acumulado certo nas faixas e no teto.
  - [x] Loja: extrato do mês pedido a pedido, faturas, crédito pendente.
  - [x] Admin: fechar mês (idempotente, só depois do dia 2 do mês seguinte, em ordem), registrar pagamento manual, estornar taxa com motivo, extrato por estabelecimento.
  - [x] Alertas de possível fuga de taxa: pedidos abertos há mais de 24 h e cancelamento alto (≥ 30% com 5+ pedidos em 30 dias). Só avisam.
  - [x] RLS: a loja lê; só a plataforma grava faturas e créditos; ninguém altera o valor de uma taxa gravada.
  - [x] Testes: cálculo, congelamento, cortesia, corrida com faixas, fechamento repetido, estorno com sobra de crédito, RLS, isolamento e E2E.
- **Etapa 6 — Pix online (Asaas)** ✅ — cada loja conecta a própria conta Asaas; QR code e copia e cola no celular; split da taxa para a plataforma; aviso (webhook) com token por loja, conferido na API e processado uma vez; Pix vencido em 30 min cancela o pedido; cancelar pedido pago devolve o Pix; taxa retida abate da fatura. Fica desligado até o dono colocar `ASAAS_PLATFORM_WALLET_ID` no Render (ver `docs/PRODUCAO.md`, seção 5).
- **Etapa 7 — Primeiras lojas** ✅
- **Painel do administrador completo** ✅ — ficha da loja, pedidos e clientes de todas as lojas, entrar no painel da loja, financeiro e configurações.
- **Entregas, mapa e cardápio inicial** ✅ — toda loja nova nasce com X-Burguer (Lanches), refrigerante (Bebidas) e o setor Centro; o cliente marca o local da entrega no mapa (GPS ou toque); a loja marca a própria localização ("Como chegar"); módulo Entregas com entregas em andamento, mapa, setores e resumo do dia.
  - [x] Migration 0010: `orders.is_test`, `stores.is_demo`, `privacy_requests` (RLS forçado).
  - [x] Primeiros passos com porcentagem (logo, produtos, horários, bairros, publicar, pedido de teste) e link do cartaz.
  - [x] Pedido de teste: toca, imprime e conclui; sem taxa e fora das vendas, alertas e funil; 5 por hora.
  - [x] Loja de demonstração ligada pelo superadmin: não recebe pedido, não é indexada, vira o "cardápio de exemplo" do site.
  - [x] Cartaz A4/A5 com logo, nome, QR Code, endereço e WhatsApp.
  - [x] LGPD: formulário do cliente com protocolo; tela da loja com prazo de 15 dias, resumo dos dados, WhatsApp, atender (anonimizar) ou recusar com motivo.
  - [x] Admin: funil de ativação, lojas paradas e pedidos de privacidade pendentes.
  - [x] Testes: pedido de teste sem taxa e fora das vendas, demonstração recusando pedido, anonimização, pedido em andamento, limites, isolamento entre lojas e E2E.

**Critérios**: cenários 4, 5, 6, 7, 14, 15; preço sempre recalculado no servidor; pedido com cópia de nome e preço; status só muda por transições válidas; fluxo completo no navegador em tela de celular.

Também pedido em 11/12/2026: combos e cardápio completo para lanchonete (feito) e zonas de entrega desenhadas no mapa (feito). Cardápio do cliente com cara nova, avisos e dicas (feito).

Liberado pelo dono em 11/12/2026, em partes: Entregas (feito), PDV, mesas e comandas, funcionários (feito), relatórios, clientes e financeiro (feito), estoque (feito). Link do cardápio editável (feito). Edição de pedidos com histórico e versão (feito, P1-1 da auditoria). Caixa com abertura, sangria, suprimento e fechamento conferido (feito, P1-2). App instalável e PDV sem internet (feito, P1-3). Tela da cozinha com estações (feito, P1-5). CSP e acessibilidade (feito). Pizza com preço fixo e reajuste de preços em massa (feito). Instalação na Oracle Cloud grátis, com publicação automática, backup e redirecionamento do endereço antigo (feito; alternativa). Hospedagem escolhida: Firebase App Hosting + Supabase (preparado; falta o dono criar o projeto no Firebase, ver docs/FIREBASE.md). Robô de autoatendimento no WhatsApp pela API oficial (feito, pedido pelo dono em 11/12/2026).

Continua fora de escopo até haver de 5 a 10 lojas vendendo: ficha técnica, compras e fornecedores, fidelidade, cashback, aplicativo, totem, IA, Messenger e mensagens ativas no WhatsApp (avisos de status fora da janela de 24 h, que exigem modelos aprovados pela Meta e têm custo).

## Fase 3 — Gestão operacional

PDV touch, KDS por estação, impressão 58/80 mm (navegador + agente local opcional), convite e gestão de funcionários, estoque, ficha técnica, fornecedores, compras, caixa (abertura, sangria, suprimento, fechamento com conferência).

**Critérios**: cenários 8, 10, 16 (baixa única, estorno no cancelamento, sem vender estoque indisponível sob concorrência).

## Fase 4 — Gestão financeira

Fluxo de caixa, contas a pagar e a receber, conciliação, DRE gerencial (caixa e competência; a taxa da plataforma entra como despesa do estabelecimento), relatórios e exportação CSV/PDF, financeiro da plataforma (receita de taxas por mês, volume de pedidos (GMV), taxa efetiva média, inadimplência, receita recebida).

**Critérios**: cenário 9; totais conferidos contra transações; estimativas rotuladas como estimativas.

## Fase 5 — Expansão comercial

CRM, segmentação, cupons, fidelidade, cashback, zonas de entrega por CEP ou raio (por bairro entra na Etapa 2), entregadores com tela própria, mesas e comandas com QR Code, domínio próprio. (Pix online com split entra na Etapa 6.)

## Fase 6 — Automações e escala

WhatsApp Business Cloud API (oficial) por loja, IA restrita aos dados do tenant, automações, integrações externas, filas, observabilidade avançada, otimização.
