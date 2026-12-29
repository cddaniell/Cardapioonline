# Informações verificadas do produto

Conferido em 24/12/2026 no site e no código. **Confira de novo antes de usar**: `src/lib/monthly-pricing.ts`, `src/lib/availability.ts`, `CHANGELOG.md` e a página `/precos` do site.

## Pode dizer

- Nome: NextMenu. Slogan: O próximo nível do seu negócio.
- Teste grátis de 14 dias.
- Mensalidade fixa, sem taxa por pedido, sem taxa de adesão. Cancela quando quiser.
- Todos os planos têm todos os recursos. Muda o volume de pedidos online por mês:

| Plano | Preço | Pedidos online por mês |
|---|---|---|
| Essencial | R$ 79,99 | até 150 |
| Pro | R$ 149,99 | 151 a 350 |
| Premium | R$ 229,99 | acima de 350 |

- Funciona hoje: cardápio digital, pedidos no painel com aviso sonoro, PDV, caixa, cozinha, entregas, mesas, estoque que baixa na venda, clientes, avaliações, fidelidade, cupons e campanhas, financeiro, relatórios, funcionários.

## Diga com cuidado

- **WhatsApp**: o pedido entra no painel sozinho. No WhatsApp, o cliente toca no botão e a mensagem já vai pronta. Não diga que o sistema manda sozinho.
- **IA no WhatsApp**: conversa, conhece o cardápio e manda o link; o pedido é sempre feito pelo link. Precisa do WhatsApp Business da loja conectado. A gravação `ia-responde` é uma conversa simulada: use `"aviso"` no briefing dizendo isso (veja `ap2-ia.json`). A `robo-responde` mostra o robô de botões.
- **Impressão**: a loja toca em "Imprimir pedido" e sai em térmica de 58 ou 80 mm. Não diga que imprime sozinho.
- **Atendimento automático**: precisa da conta da loja no WhatsApp Business (Meta). Avise no vídeo.
- **Pix online**: depende de a loja conectar a conta dela.

## Não anuncie

- "Compras e fornecedores" e "Integrações": aparecem como "Em breve".
- Crescimento de vendas, número de clientes, economia de tempo em percentual. Não há dado que comprove.

## Divergência aberta

O Premium custa R$ 229,99, como no site (decisão do dono, 27/12/2026). A skill `nextmenu-marketing` ainda cita R$ 349,99: ignore.
