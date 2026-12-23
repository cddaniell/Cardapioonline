# Evolução do NextMenu (antigo Cardápio Online)

Base da leitura: `main` em `5089251`. A disponibilidade abaixo se refere ao código e às dependências conhecidas. Produção exige verificação por loja.

| Rotas/domínio | Estado | Evidência e próximo passo |
|---|---|---|
| Cadastro, login, onboarding, superadmin | Disponível | Auth, permissões, RLS, auditoria e testes de plataforma. |
| Loja, checkout, rastreio, cardápio | Disponível | Serviços de checkout e vitrine, catálogo, QR, entrega, retirada e zonas. E2E por fluxo. |
| Pedidos, PDV, mesas, cozinha, estoque, caixa, entregas, financeiro | Disponível | Rotas `/dashboard`, migrations e testes por domínio. Validar separadamente fiscal, ficha técnica e conciliação avançada. |
| WhatsApp manual | Parcial | Cloud API, mensagens e repasse. Primeiro incremento acrescenta fila durável para respostas. Homologar cron e número piloto. Embedded Signup, caixa de entrada, status e templates ainda pendentes. |
| Pix online | Pronto para homologar | Webhook e testes com Asaas simulado. Exige credenciais, conta de loja e carteira de plataforma. |
| Fidelidade, cupons e CRM de campanha | Pendente | Clientes e relatórios existem. Carteira, promoções por identidade e consentimento ainda precisam de implementação. |
| Preços e cobrança | Parcial | Página e faturas de comissão implementadas. O catálogo futuro mensal aprovado tem R$ 99,99 até 150 pedidos, R$ 199,99 de 151 a 250 e R$ 299,99 a partir de 251. Preservar contratos vigentes e definir contagem e transição antes de ativar cobrança. |
| Site institucional | Parcial | Landing escura e página de recursos. O indicador público de operação e financeiro diverge de rotas existentes e precisa ser revisto com os critérios de homologação. |
