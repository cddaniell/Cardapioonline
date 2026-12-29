# Voltar atrás (rollback)

## Site

- **Mais rápido:** Firebase Console → App Hosting → `cardapio` → *Rollouts* → escolha a publicação anterior → *Roll back*. Volta em poucos minutos, sem mexer no banco.
- **Pelo Git:** abrir PR que reverte o merge (`git revert -m 1 <merge>`) e fazer merge. Nunca force push no `main`.

## Banco

- As migrations desta versão (0049, 0050, 0051) só **acrescentam** colunas, tabelas e índices. A versão anterior do site funciona com elas no banco, então **não é preciso desfazer** o banco para voltar o site.
- Não apague as colunas novas: o histórico de avisos ficaria perdido.
- Backup diário criptografado e testado: [BACKUP.md](BACKUP.md).

## Avisos do WhatsApp

Para desligar sem publicar nada: no painel da loja, *WhatsApp com IA → Avisos de pedido*, desmarcar e salvar. Mensagens já aceitas pela Meta não podem ser retiradas.
