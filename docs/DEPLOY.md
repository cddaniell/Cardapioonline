# Publicação (deploy)

**Produção:** Firebase App Hosting, projeto `cardapio-onlinee`, backend `cardapio`, região `us-east4`. Banco: Supabase (schema `cardapio`). O projeto VetCamp não é tocado.

## Como publica

1. PR para `main` com CI verde (`verificar`: tipos, testes, montagem, e2e; `imagem-oracle`).
2. Merge no `main` → o App Hosting monta e publica sozinho (cerca de 10 minutos).
3. Na subida, as migrations novas são aplicadas em ordem e registradas em `cardapio.schema_migrations`. Todas são aditivas (nenhuma apaga dado).

## Conferir depois de publicar

- `GET /api/health` → 200.
- `GET /sw.js` → versão esperada do service worker.
- `cardapio.schema_migrations` → as migrations novas aparecem.
- `cardapio.app_errors` → nenhum erro novo nos minutos seguintes.
- Abrir o cardápio de uma loja e o painel no celular.

## Segredos (só no painel do Firebase, nunca no GitHub ou no chat)

Preservados sem alteração: `DATABASE_URL`, `APP_ENCRYPTION_KEY`, `PLATFORM_CLAIM_TOKEN`, `APP_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` e os do Asaas. Opcionais novos: `WHATSAPP_OUTBOX_JOB_TOKEN` ([WHATSAPP-WORKER.md](WHATSAPP-WORKER.md)), `GOOGLE_SITE_VERIFICATION` ([LINK-CURTO.md](LINK-CURTO.md)).

Reversão: [ROLLBACK.md](ROLLBACK.md).
