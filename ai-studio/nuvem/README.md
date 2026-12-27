# AI Studio na nuvem, 24 horas

Precisa de um servidor Linux com Docker, 4 GB de memória ou mais (8 GB para
vídeo) e 15 GB livres, e de um endereço seu apontando para ele (ex.:
studio.seudominio.com). O servidor grátis da Oracle (`docs/ORACLE.md`) atende,
mas não use a mesma máquina do site: portas 80 e 443 já ficam ocupadas lá.
Os testes foram feitos em x86_64. Em ARM a imagem ainda não foi testada.

1. No servidor: `git clone` do repositório e entre na pasta.
2. `cp ai-studio/.env.example ai-studio/.env && chmod 600 ai-studio/.env`.
   Preencha STUDIO_SENHA, STUDIO_DOMINIO e CLAUDE_CODE_OAUTH_TOKEN. Para gerar
   este último, rode `claude setup-token` no seu computador.
3. Para fazer vídeos, copie as gravações do sistema, que não vão para o Git:
   `scp -r video-studio/public/gravacoes servidor:Cardapioonline/video-studio/public/`.
   Sem elas, artes, edição, agenda e canais funcionam normalmente.
4. `docker compose -f ai-studio/nuvem/compose.yml --env-file ai-studio/.env up -d --build`.
5. Abra https://SEU-ENDERECO e entre com a senha.

- Atualizar: `git pull` e repita o passo 4. Os dados ficam no volume `dados`.
- Registro: `docker compose -f ai-studio/nuvem/compose.yml --env-file ai-studio/.env logs studio`.
- Backup: `docker run --rm -v nextmenu-ai-studio_dados:/d -v "$PWD":/b ubuntu:24.04 tar czf /b/studio.tgz -C /d .`
  com o Studio parado (`stop studio`). Guarde em outro lugar: contém conversas e chaves.

## Ligar o WhatsApp
No app da Meta, em WhatsApp > Configuração: endereço
`https://SEU-ENDERECO/webhook/whatsapp`, a senha que você inventou em
WHATSAPP_VERIFY_TOKEN, e assine o campo `messages`.
