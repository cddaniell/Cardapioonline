# Mensalidades (planos)

A plataforma cobra só a mensalidade do plano, sem taxa por pedido. Todos os planos têm todos os recursos; muda só a quantidade de pedidos online por mês. Códigos e preços ficam em centavos em `src/lib/monthly-pricing.ts`.

| Plano | Código | Pedidos online por mês | Mensalidade | IA do WhatsApp por dia |
|---|---|---|---|---|
| Essencial | `essencial` | até 150 | R$ 79,99 | 100 respostas |
| Pro | `profissional` | 151 a 350 | R$ 149,99 | 300 respostas |
| Premium | `rede` | acima de 350 | R$ 229,99 | 800 respostas |

## Como funciona

1. O site fala só "14 dias grátis" e leva ao cadastro (`/cadastro?plano=...`). A conta só nasce com o aceite dos termos.
2. Depois de cadastrar a loja, a tela `/assinar` mostra o plano, o valor, até quando vai o teste e o mês da primeira fatura. O proprietário informa nome ou razão social e CPF/CNPJ e confirma. Os 14 dias começam aí.
3. Sem assinar, o painel manda para `/assinar` e o cardápio não pode ser publicado. O superadmin em modo suporte não é barrado.
4. O teste vale uma vez por loja e uma vez por CPF/CNPJ. Quem cancela e assina de novo começa sem teste (a fatura do mês soma todos os períodos).
5. Contam os pedidos online concluídos; balcão, mesa, cancelados e testes não contam. Nada é bloqueado: aviso aos 80% e aos 100%.
6. No dia 2 de cada mês (ou depois), o superadmin fecha o mês em **Mensalidades**. Cada loja recebe uma fatura no plano da quantidade de pedidos do mês, proporcional aos dias depois do teste (e até o cancelamento). Vence 7 dias depois. Fechar de novo não duplica; os meses fecham em ordem.
7. Enquanto a cobrança automática no Asaas não estiver configurada, o pagamento é combinado com a loja e registrado em **Mensalidades → Registrar pagamento**.
8. **Cortesia** (ficha da loja): isenta a loja, sem precisar assinar.

As lojas que já existiam antes desta mudança são levadas à tela de assinatura no próximo acesso e ganham os 14 dias. Para isentar alguma, use a cortesia.

## Operação no Asaas

1. Configure `ASAAS_ENV=sandbox`. Use a chave da conta de cobrança da plataforma em `ASAAS_PLATFORM_API_KEY` e habilite `ASAAS_PLATFORM_BILLING_ENABLED=1` no ambiente de homologação.
2. Com um cliente de teste cadastrado na conta Asaas da plataforma, abra o estabelecimento como superadministrador, selecione o plano e informe o ID do cliente e o primeiro vencimento. O sistema usa a API de assinaturas do Asaas para uma cobrança mensal por boleto.
3. A plataforma persiste a solicitação antes do envio. Um duplo envio não cria cobranças paralelas. Se o resultado ficar incerto, consulte o Asaas pelo botão de conferência. Preserve a referência e confira a cobrança antes de reprocessar fora do fluxo.
4. Confira valor, ciclo, cliente, referência e ambiente. A consulta do superadministrador atualiza a assinatura e suas parcelas. O painel diferencia confirmação, recebimento, vencimento, estorno e valor divergente. Verifique os resultados na conta de homologação. O webhook opcional atualiza parcelas de assinaturas vinculadas. O provisionamento automático de benefícios fica pendente. A API da conta de cobrança SaaS é separada do Pix das lojas.

## Webhook de parcelas

Cadastre no Asaas da plataforma o endpoint `/api/pagamentos/asaas/mensalidades` com o token `ASAAS_PLATFORM_WEBHOOK_TOKEN`, definido como segredo no ambiente. Use token próprio com pelo menos 32 caracteres e selecione eventos de criação, atualização, confirmação, recebimento, vencimento, remoção e estorno de cobranças. O webhook confere a parcela pela API com a credencial da plataforma. A repetição atualiza a mesma parcela. Se o aviso chegar antes de a assinatura estar vinculada, a consulta administrativa pode importar a parcela depois. Homologue a entrega e o retorno HTTP na conta de teste antes de ativar em produção.

## Reversão

Desative a criação de mensalidades pelo ambiente em caso de falha. Confira no Asaas as solicitações pendentes e as que já geraram cobranças. Reverter código ou variáveis não cancela assinaturas externas. Preserve o banco e as migrations aplicadas. Se a transição comercial já ocorreu, mantenha a mesma política nos servidores que receberem tráfego e conserve os registros dos pedidos sem comissão.
