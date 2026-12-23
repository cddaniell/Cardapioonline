# Operação e homologação do NextMenu (antigo Cardápio Online) 2.0

## Acessos do responsável

| Serviço | O que o responsável da conta precisa liberar | Verificação em homologação |
| --- | --- | --- |
| Firebase App Hosting | Acesso ao projeto correto e permissão para gerenciar o backend, cadastrar segredos e publicar. A aplicação também precisa do PostgreSQL e de um backup acessível para restauração. | Restaurar o backup em uma base separada, aplicar migrations e testar login, cardápio e pedidos. |
| Google OAuth | Cliente OAuth para o domínio final, callback autorizado e credenciais cadastradas na hospedagem. Vincular a conta Google ao usuário autorizado. | Entrar com a conta vinculada, conferir papel e loja. |
| Meta WhatsApp | Portfólio empresarial, app autorizado, conta do WhatsApp Business e número do estabelecimento. Confirmar elegibilidade na Meta antes de alterar um número em uso. | Conectar o número, registrar o webhook e exercitar menu, pedido, fila humana e retomada do robô. |
| Asaas | Conta da plataforma para mensalidades e conta da loja para Pix. Usar credenciais próprias de sandbox na homologação. Após aprovar os cenários, cadastrar credenciais e webhook de produção na hospedagem. | Criar assinatura, receber aviso, reconciliar pagamento e verificar o histórico de comissão. |
| Política comercial e privacidade | Aprovar a data de corte da comissão, o tratamento de assinaturas existentes e os textos vigentes. | Confirmar a regra aplicada à loja piloto e o procedimento de reversão antes de ampliar a liberação. |

## Análise gerencial de vendas

A administração da plataforma pode habilitar `MANAGEMENT_AI_ENABLED=1` após configurar `ANTHROPIC_API_KEY` e aprovar o processamento de métricas agregadas. Em **Relatórios**, os perfis autorizados podem gerar uma análise do período selecionado, limitada a dez pedidos de análise por dia por estabelecimento. Apenas métricas numéricas, datas e categorias predefinidas são enviadas ao provedor. A análise não altera cardápio, preços nem pedidos.

## Estado da caixa de atendimento

Em **Relacionamento → Atendimento**, procure um contato ou filtre a fila humana. Abra a conversa para consultar o histórico salvo, com até 50 mensagens por página. Use **Assumir conversa** para pausar o robô por duas horas e responder pelo WhatsApp da loja. Use **Devolver ao robô** ao encerrar. Caso uma mensagem automática esteja em envio, aguarde a confirmação antes de assumir.

## Pendências de implementação

- Fidelidade com carteira verificada, resgate, reserva, cashback e reversões.
- Disparo de campanhas com templates aprovados, agendamento, limites e atualização de elegibilidade.
- Resposta direta pelo painel, atribuição, notas, confirmação de entrega/leitura e Embedded Signup, incluindo eventual coexistência.
- IA de vendas, análises gerenciais além de vendas, sincronização offline fora do PDV e conciliação com liberação automática de acesso por assinatura.
- Ficha técnica, compras e fornecedores, além da validação de aceite versionado em produção.

O roteiro de backup, piloto e rollback está em [Auditoria 2.0](./AUDITORIA-2-0.md).
