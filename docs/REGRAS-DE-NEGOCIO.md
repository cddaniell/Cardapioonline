# Regras de negócio

## Contas e estabelecimentos
- Uma pessoa pode ter várias contas de estabelecimento (tenants); cada uma tem assinatura própria.
- Quem cria o estabelecimento vira **Proprietário**. Novo tenant começa no plano **Gratuito**, status `ativa`.
- Slug: 3–50 caracteres `a-z 0-9 -`, sem hífen no início/fim ou duplo, único na plataforma, fora da lista de reservados.
- Publicar exige e-mail confirmado e assinatura não restrita. Loja não publicada só aparece em prévia para a equipe.
- Estabelecimento **suspenso**: cardápio fora do ar e painel sem permissões; motivo obrigatório e auditado.

## Assinaturas
- Status: `teste`, `ativa`, `inadimplente`, `cancelada`, `cortesia`. Uma assinatura vigente por tenant.
- `teste` vencido → restrito. `inadimplente` → **7 dias de carência** após o fim do período; depois, restrito.
- Restrito: todos os recursos do plano bloqueados no servidor; só "Minha assinatura" segue acessível.
- Sem assinatura vigente: vale o plano Gratuito.
- MRR exibido = soma dos preços mensais das assinaturas ativas (contratado, não recebido).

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
