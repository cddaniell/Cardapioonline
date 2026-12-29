# Processamento da fila do WhatsApp

Os avisos e respostas ficam numa fila (`whatsapp_outbox`). Três coisas a esvaziam, todas seguras para rodar ao mesmo tempo (cada mensagem é travada antes de sair):

1. **Na hora:** depois que o funcionário muda a etapa no painel ou na cozinha, e depois de cada mensagem recebida no webhook.
2. **Painel aberto:** a consulta periódica do painel (a cada 15 s) reprocessa no máximo uma vez por minuto os pendentes da própria loja. Rede de segurança para quedas momentâneas.
3. **Tarefa agendada (recomendado para produção):** `POST /api/tarefas/whatsapp` uma vez por minuto, com `Authorization: Bearer <WHATSAPP_OUTBOX_JOB_TOKEN>`. Também faz a retomada de clientes que pararam no meio.

## Ligar a tarefa agendada (você faz; nenhuma chave no chat)

1. Gere um valor aleatório de 32+ caracteres.
2. Firebase Console → App Hosting → backend `cardapio` → Configurações → Segredos: crie `WHATSAPP_OUTBOX_JOB_TOKEN` e dê acesso ao backend. Publique de novo (um merge no main já publica).
3. Em um agendador gratuito (ex.: cron-job.org): POST a cada minuto para `https://cardapio--cardapio-onlinee.us-east4.hosted.app/api/tarefas/whatsapp`, cabeçalho `Authorization: Bearer <o mesmo valor>`.
4. Conferir: a resposta deve ser 200 com um resumo. Sem o segredo, a rota responde 404 (de propósito).

Também existe `npm run whatsapp:outbox` para rodar a fila por linha de comando num servidor próprio.

## Se algo falhar

- Meta fora do ar ou limite temporário: a mensagem volta para a fila com espera crescente.
- Erro definitivo (número inválido, sem permissão): fica como *Não enviado* no histórico.
- Resposta ambígua: *Resultado desconhecido*, sem reenvio automático.
