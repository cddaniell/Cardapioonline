# Produção: e-mail, banco com backup e erros

Guia para quem administra a plataforma. Nada aqui exige mexer no código.

## 1. Ligar o envio de e-mails

Há duas opções. A **Opção A (Gmail)** é grátis e não precisa de domínio. A **Opção B (Resend)** é melhor quando houver domínio próprio.

### Opção A: Gmail (grátis, cerca de 500 e-mails por dia)

Os e-mails saem do Gmail da empresa (`nextgencentrali@gmail.com`, já configurado no `apphosting.yaml`).

1. Na conta Google da empresa, ligue a **verificação em duas etapas**: https://myaccount.google.com/signinoptions/twosv
2. Crie uma **senha de app** com o nome `Cardapio`: https://myaccount.google.com/apppasswords
   O Google mostra um código de 16 letras. **Não cole esse código no chat nem em arquivos.**
3. No Cloud Shell (https://shell.cloud.google.com), rode:
   `firebase apphosting:secrets:set GMAIL_APP_PASSWORD --project cardapio-onlinee`
   Cole o código quando ele pedir. Quando perguntar se libera o acesso para o backend `cardapio`, responda **sim**.
   Se esquecer de liberar: `firebase apphosting:secrets:grantaccess GMAIL_APP_PASSWORD --backend cardapio --project cardapio-onlinee`
4. No `apphosting.yaml`, deixe:
   - `MAIL_DRIVER` = `gmail`
   - `GMAIL_USER` = o Gmail da empresa
   - `MAIL_FROM_NAME` = o nome que aparece como remetente (ex.: `NextMenu`)
   - `GMAIL_APP_PASSWORD` vindo do segredo do passo 3
5. Confira em **Admin → Configurações → Integrações**: "Envio de e-mails: Gmail". Teste "Esqueci a senha" com o seu e-mail (olhe também o spam).

Se o Google trocar a senha da conta, a senha de app para de valer: crie outra e repita o passo 3.

### Opção B: Resend (com domínio próprio)

Enquanto o envio estiver desligado:
- o lojista **publica a loja sem confirmar o e-mail** (ninguém fica travado);
- a recuperação de senha mostra "ainda não está disponível";
- nenhum link secreto é escrito no log.

Quando o envio for ligado, a confirmação passa a ser exigida **só para publicar a loja**. Cadastro, criação da loja e configurações continuam livres. Lojas já publicadas continuam no ar.

Passo a passo:
1. Crie uma conta em resend.com (o plano gratuito envia até 3.000 e-mails por mês).
2. Em **Domains**, adicione o seu domínio (ex.: `seudominio.com.br`) e copie os registros DNS que o Resend mostrar para o painel onde o domínio foi comprado (Registro.br, Hostinger etc.). Espere o status ficar **Verified**.
   - Sem domínio próprio, o Resend só envia para o e-mail da sua própria conta. Serve para teste, não para lojistas.
3. Em **API Keys**, crie uma chave com permissão "Sending access". **Não cole a chave no chat nem em arquivos.**
4. No Render, abra o serviço web → **Environment** e preencha:
   - `MAIL_DRIVER` = `resend`
   - `RESEND_API_KEY` = a chave criada no passo 3
   - `MAIL_FROM` = `NextMenu <nao-responda@seudominio.com.br>` (o domínio precisa ser o verificado)
   - `APP_URL` = o endereço público do site (ex.: `https://seudominio.com.br` ou `https://cardapioonline-q06k.onrender.com`)
5. Salve. O Render reinicia o serviço sozinho.
6. Confira em **Admin → Visão geral**: "Envio de e-mails: **ativo**". Crie uma conta de teste e veja se o e-mail chega (olhe também o spam).

Para desligar de novo, apague `RESEND_API_KEY` (ou volte `MAIL_DRIVER` para `console`).

> `MAIL_LOG_LINKS=1` existe só para desenvolvimento e para o teste automático (CI). Ela é ignorada no Render e em qualquer endereço que não seja `localhost`.

## 2. Banco de dados com backup diário

O PostgreSQL **gratuito** do Render **expira** (o atual vence em 08/01/2027) e **não tem backup**. Antes de receber a primeira loja real, migre para um plano pago.

### 2.1 Criar o banco novo
1. Render → **New → PostgreSQL**. Região: a mesma do serviço web (Oregon). Versão: **16**. Plano: **Basic-256mb** ou superior (tem backup diário e recuperação para um ponto no tempo).
2. Espere ficar **Available** e copie a **Internal Database URL**.

### 2.2 Copiar os dados do banco gratuito
No seu computador (com PostgreSQL 16 instalado) ou no **Shell** do Render:
```bash
# 1) Coloque o site em manutenção: suspenda o serviço web (Settings → Suspend) para ninguém gravar durante a cópia.
# 2) Exporte do banco antigo (External Database URL do banco gratuito):
pg_dump --format=custom --no-owner --no-privileges "URL_EXTERNA_DO_BANCO_ANTIGO" -f cardapio.dump
# 3) Importe no banco novo (External Database URL do banco novo):
pg_restore --no-owner --no-privileges --dbname "URL_EXTERNA_DO_BANCO_NOVO" cardapio.dump
```
3. No serviço web → **Environment**, troque `DATABASE_URL` pela **Internal Database URL** do banco novo e retome o serviço (Resume).
4. Confira: login funciona, as lojas aparecem em **Admin → Estabelecimentos** e `/api/health` responde `ok`.
5. Guarde o arquivo `cardapio.dump` em local seguro por 30 dias e então apague-o (ele tem dados pessoais).
6. Só depois de uma semana funcionando, apague o banco gratuito.

### 2.3 Testar a restauração (faça a cada 3 meses)
Backup que nunca foi restaurado não é backup.
1. No banco pago → **Recovery** → crie uma restauração para um horário de ontem. O Render cria um **banco novo**, sem mexer no original.
2. Conecte nele com `psql` e confira contagens: `SELECT count(*) FROM tenants; SELECT count(*) FROM users; SELECT max(created_at) FROM audit_logs;`
3. Anote a data do teste e o resultado. Apague o banco de teste para não pagar por ele.

### 2.4 Serviço web
O plano gratuito do serviço web "dorme" após 15 minutos sem acesso e demora até 1 minuto para acordar. Para lojas reais, use o plano **Starter** (não dorme). Ver `docs/CUSTOS.md`.

## 3. Fotos dos produtos (Cloudflare R2)

Sem configuração, as fotos ficam **no próprio banco** e funcionam normalmente. Cada foto ocupa cerca de 60 KB (já reduzida e sem metadados). Isso serve para as primeiras lojas, mas o banco gratuito tem só 1 GB.

Quando houver várias lojas, ligue o Cloudflare R2 (10 GB grátis, sem custo de download):
1. Crie uma conta em cloudflare.com → **R2** → **Create bucket** (ex.: `cardapio-fotos`).
2. No bucket → **Settings** → **Public access**: ligue um domínio próprio (ex.: `fotos.seudominio.com.br`) ou o endereço `r2.dev`.
3. **R2 → Manage API tokens → Create token** com permissão "Object Read & Write" só neste bucket.
4. No Render → **Environment** (nunca no chat):
   - `S3_ENDPOINT` = `https://<ID-DA-CONTA>.r2.cloudflarestorage.com`
   - `S3_BUCKET` = `cardapio-fotos`
   - `S3_ACCESS_KEY_ID` e `S3_SECRET_ACCESS_KEY` = os dados do token
   - `S3_PUBLIC_URL` = o endereço público do passo 2
5. As fotos novas passam a ir para o R2 (pasta `m/`). A ligação de cada foto com a loja fica no banco (`media_files`). As antigas continuam sendo servidas pelo banco.

## 4. Monitoramento de erros

Já funciona, sem serviço externo e sem custo:
- Todo erro do servidor (página, rota, ação ou envio de e-mail) é gravado na tabela `app_errors`.
- Antes de gravar, o texto é limpo: e-mails, telefones, CPFs, links e tokens viram `[email]`, `[numero]`, `[cpf]`, `[url]`, `[token]`. Nome e endereço de clientes nunca entram na mensagem.
- Erros iguais são agrupados e contados.
- Veja em **Admin → Erros do sistema**. A visão geral mostra quantos erros houve nas últimas 24 horas.

Se no futuro quiser alertas por e-mail ou celular (ex.: Sentry), dá para ligar sem mudar esta regra de privacidade.

## 5. Ligar o Pix online (Asaas)

O Pix online fica **desligado** até você fazer isto. Nenhuma chave vai no chat: tudo vai direto nas variáveis do Render.

1. Crie a conta **da plataforma** no Asaas. Para testar, use o ambiente de testes: https://sandbox.asaas.com.
2. Pegue o **ID da carteira** (walletId) da conta da plataforma: no Asaas, em Minha conta → Integrações (ou pela API `GET /v3/wallets`). Ela funciona como a chave geral do Pix online: sem ela, o Pix online fica desligado. Não há taxa por pedido: o valor inteiro fica com a loja.
3. No Render → serviço → **Environment**, adicione:
   - `ASAAS_PLATFORM_WALLET_ID` = o ID da carteira.
   - `ASAAS_ENV` = `sandbox` para testar. Quando for valer dinheiro de verdade, troque para `producao` (e use o walletId da conta de produção).
4. Salve (o Render reinicia sozinho). Em **Pix online** no painel de uma loja aparece "Conectar conta Asaas".
5. Cada loja cria a **própria** conta Asaas, cadastra uma chave Pix lá e cola a chave de API no painel. Conta de teste conecta com `ASAAS_ENV=sandbox`; conta real com `producao`.
6. Teste no sandbox: faça um pedido com "Pix agora pelo celular", pague pelo painel do sandbox ("Confirmar recebimento"), confira que o pedido aparece e toca; cancele um pedido pago e confira a devolução.

Observação: a devolução de um Pix com split devolve também a parte da plataforma — confirme isso no sandbox antes de ligar em produção.

## 6. IP real do visitante (limite de tentativas)
O site limita tentativas de login, cadastro e pedidos por IP. O cabeçalho `X-Forwarded-For` traz primeiro o que o próprio visitante mandou (pode ser inventado) e, no fim, o que a hospedagem acrescenta. `TRUSTED_PROXY_HOPS` diz quantos endereços a hospedagem acrescenta. Assim o IP certo é lido de trás para frente, e um IP inventado não escapa do limite.
- Para descobrir o número: `curl -H 'X-Forwarded-For: 1.2.3.4' https://SEU-SITE/api/ping`. A resposta traz `"saltos": N`. Como você mandou 1 endereço, a hospedagem acrescentou `N - 1`. Ponha esse valor em `TRUSTED_PROXY_HOPS`, no `apphosting.yaml`.
- Sem a variável, vale o primeiro endereço (como antes).
- No Firebase App Hosting deste projeto o valor medido é **3** (sem cabeçalho: `saltos` 3; com 1 endereço inventado: 4; com 2: 5), já configurado no `apphosting.yaml`.
  Se a lista vier mais curta que o número configurado, o site usa o primeiro endereço, como antes: a configuração nunca deixa o limite pior do que era.

## 7. Checklist antes da primeira loja real
- [ ] Envio de e-mail ativo (seção 1) e testado.
- [ ] Banco pago com backup (seção 2) e restauração testada.
- [ ] Serviço web no plano Starter.
- [ ] `APP_URL` com o endereço definitivo.
- [ ] Termos e política de privacidade revisados por advogado.
- [ ] Pix online testado no sandbox (seção 5) antes de usar `ASAAS_ENV=producao`.
