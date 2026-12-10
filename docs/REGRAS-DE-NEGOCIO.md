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
- Só **pedidos concluídos** geram taxa. Cancelados e reembolsados não pagam; cancelamento após a fatura gera crédito na fatura seguinte.
- A taxa é **congelada no pedido** (perfil, percentual e valor) no momento da conclusão: mudar o perfil depois não altera pedidos antigos.
- **Isenções**: `cortesia` não paga; `teste` não paga até `trial_ends_at`.
- **Cobrança**: fatura mensal com extrato pedido a pedido (Etapa 5). Pedidos pagos por Pix online poderão ter a taxa retida por split no provedor (Etapa 6; Asaas ou Mercado Pago, a definir); pedido com taxa retida não entra de novo na fatura.
- **Atraso**: `inadimplente` → **7 dias de carência** após o vencimento; depois, restrito: recursos bloqueados no servidor e publicação impedida; só "Taxas e cobrança" segue acessível.
- Toda criação/alteração de perfil e atribuição a um estabelecimento fica na auditoria.

## Pedidos (fase 2 — herdadas do protótipo)
- Preço, adicionais, taxa e total sempre recalculados no servidor; divergência → pedir revisão do carrinho.
- Chave de idempotência por envio: repetir o mesmo envio devolve o mesmo pedido; mesma chave com outros dados → conflito.
- Transições válidas: Novo → Confirmado/Cancelado; Confirmado → Em preparo; Em preparo → Pronto; Pronto → Saiu para entrega (delivery) ou Disponível para retirada; → Concluído. Cancelamento exige motivo.
- Abrir o link do WhatsApp **não** confirma o pedido nem comprova envio da mensagem.
- Número do pedido sequencial por loja.

## Estoque e financeiro (fases 3–4)
- Baixa de estoque uma única vez por item de pedido (restrição única na origem da movimentação).
- Cancelamento gera estorno conforme o estágio (antes do preparo: devolve insumos; depois: registra perda).
- Faturamento ≠ dinheiro recebido. Lucro exibido é estimativa gerencial, não contábil.
- Recibos internos não são documentos fiscais.
