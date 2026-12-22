# Mensalidades 2.0

O catálogo tem Essencial por R$ 79,99, Profissional por R$ 149,99 e Rede por R$ 349,99 mensais. Os códigos e preços ficam em centavos no servidor. Os nomes são rótulos iniciais. Benefícios e limites por plano dependem da oferta comercial aprovada.

## Operação no Asaas

1. Configure `ASAAS_ENV=sandbox`. Use a chave da conta de cobrança da plataforma em `ASAAS_PLATFORM_API_KEY` e habilite `ASAAS_PLATFORM_BILLING_ENABLED=1` no ambiente de homologação.
2. Com um cliente de teste cadastrado na conta Asaas da plataforma, abra o estabelecimento como superadministrador, selecione o plano e informe o ID do cliente e o primeiro vencimento. O sistema usa a API de assinaturas do Asaas para uma cobrança mensal por boleto.
3. A plataforma persiste a solicitação antes do envio. Um duplo envio não cria cobranças paralelas. Se o resultado ficar incerto, consulte o Asaas pelo botão de conferência. Preserve a referência e confira a cobrança antes de reprocessar fora do fluxo.
4. Confira valor, ciclo, cliente, referência e ambiente. A consulta do superadministrador atualiza a assinatura e suas parcelas. O painel diferencia confirmação, recebimento, vencimento, estorno e valor divergente. Verifique os resultados na conta de homologação. Atualização por webhook e provisionamento automático de benefícios ficam pendentes. A API da conta de cobrança SaaS é separada do Pix das lojas.

## Data de corte da comissão

`MONTHLY_BILLING_CUTOVER_AT` recebe um instante UTC como `2027-01-01T03:00:00Z`. Sem valor válido, vale a regra atual. A data deve ser definida apenas após homologação do Asaas, comunicação dos novos contratos e validação do backup. O valor passa a valer no checkout e fica registrado no pedido. Pedidos novos após o corte saem sem split de comissão e sem nova taxa de plataforma na conclusão. Pedidos anteriores, valores retidos, faturas e estornos mantêm a política original.

## Reversão

Desative a criação de mensalidades pelo ambiente em caso de falha. Confira no Asaas as solicitações pendentes e as que já geraram cobranças. Reverter código ou variáveis não cancela assinaturas externas. Preserve o banco e as migrations aplicadas. Se a transição comercial já ocorreu, mantenha a mesma política nos servidores que receberem tráfego e conserve os registros dos pedidos sem comissão.
