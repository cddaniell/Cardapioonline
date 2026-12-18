# Site no Firebase App Hosting + banco no Supabase

Decisão do dono em 17/12/2026 (consultado em dez/2026; planos mudam, confira as páginas de preço).

## Como fica

| Peça | Onde | Por quê |
|---|---|---|
| **Site** | Firebase App Hosting, região **us-east4** (Virgínia) | Não "dorme" por 1 minuto como o Render grátis: a primeira visita depois de um tempo sem uso leva só alguns segundos. Cada merge na `main` é publicado sozinho. |
| **Banco** | Supabase grátis, projeto `cardapio`, região **us-east-1** (Virgínia) | Grátis, não expira e não tem limite de horas como o Neon. Fica ao lado do site: as páginas abrem rápido. O App Hosting ainda não tem região no Brasil; para o cliente brasileiro, a distância soma uns 0,1 segundo. |

**Segurança:**
- O site entra no banco com o usuário `cardapio`, que **não tem superusuário** e **não ignora o RLS**. Assim, o isolamento entre lojas continua valendo.
- As tabelas ficam no schema `cardapio`. Ele **não** é exposto pela API pública do Supabase, que só expõe o schema `public`, e esse fica vazio.
- A senha do banco foi gerada fora do Supabase. O Supabase recebeu só a verificação (SCRAM), e a senha nunca apareceu na conversa.
- Os segredos ficam no Cloud Secret Manager do Firebase, nunca no repositório.

**Custo:**
- O Firebase App Hosting exige o plano **Blaze**, que é pago conforme o uso e pede cartão.
- Com 5 lanchonetes de ~50 pedidos/dia, o uso fica dentro das cotas grátis do Google Cloud, ou custa poucos centavos.
- O `apphosting.yaml` limita a 2 servidores simultâneos e a 0 parados.
- Crie o alerta de gasto no passo 2 de "O que você faz".

**Limites do Supabase grátis:**
- **Banco:** 500 MB.
- **Tráfego:** 5 GB por mês saindo do banco. As fotos são servidas com cache longo, então são lidas do banco poucas vezes.
- **Pausa:** o projeto pausa depois de 7 dias **sem nenhum acesso**. Com lojas funcionando, isso não acontece.

## O que já foi feito (Claude)

1. **Supabase:**
   - criou o usuário `cardapio` (sem superpoderes) e o schema `cardapio`;
   - instalou a extensão `citext`;
   - configurou o caminho de busca e o limite de 30 s por consulta.
2. **Cópia dos dados** (`scripts/copy-db.ts`):
   - roda quando o servidor liga com `COPY_FROM_URL` (banco antigo) definido;
   - só copia se o banco novo ainda não tiver lojas;
   - faz tudo numa transação e confere a contagem de cada tabela antes de confirmar.
3. **Migrations ao ligar o servidor** (`src/instrumentation.ts`, com `RUN_MIGRATIONS_ON_START=1`): servem para onde não há comando de início próprio, como o App Hosting.
4. **Configuração do App Hosting** (`apphosting.yaml`): limites, variáveis e nomes dos segredos.

## O que você faz

Nenhuma senha vai no chat. Os valores são copiados de uma tela para a outra.

### 1. Criar o projeto no Firebase
1. Abra https://console.firebase.google.com e toque em **Criar um projeto**.
2. Dê o nome `cardapio`. O Google Analytics pode ficar **desligado**.

### 2. Ativar o plano Blaze e o alerta de gasto
1. No projeto, abra **⚙️ → Uso e faturamento → Detalhes e configurações → Modificar plano → Blaze** e cadastre o cartão.
2. Na mesma tela, crie um **alerta de orçamento** de **R$ 5**. Você recebe um e-mail se o gasto passar disso.

### 3. Criar o App Hosting
1. No menu, abra **Build (Criação) → App Hosting → Começar**.
2. Preencha:
   - **Região:** `us-east4`
   - **GitHub:** conecte e escolha o repositório **cddaniell/Cardapioonline**
   - **Branch:** `main`
   - **Diretório raiz:** `/`
   - **Lançamentos automáticos:** ligado
   - **Nome do back-end:** `cardapio`
3. Termine. A primeira publicação pode falhar porque os segredos ainda não existem; o passo 4 resolve.

### 4. Cadastrar os 3 segredos
1. No App Hosting, abra o back-end `cardapio` → **Configurações → Ambiente**. Use **Adicionar variável** e marque como **secreta**.
2. Os valores estão no Render: https://dashboard.render.com → `cardapio-online` → **Environment** → ícone do olho.

| Nome no Firebase | Copiar do Render |
|---|---|
| `DATABASE_URL` | `DATABASE_URL` (já aponta para o Supabase) |
| `APP_ENCRYPTION_KEY` | `APP_ENCRYPTION_KEY` |
| `PLATFORM_CLAIM_TOKEN` | `PLATFORM_CLAIM_TOKEN` |

3. Depois, toque em **Lançar / Criar lançamento** (rollout) a partir da `main`.

### 5. Testar
1. O App Hosting mostra o endereço do site, no formato `https://cardapio--SEU-PROJETO.us-east4.hosted.app`.
2. Abra `ENDEREÇO/api/health`. Deve aparecer `"db":"ok"`.
3. Entre no painel com a sua conta.

### 6. Avisar o Claude
Mande o endereço do site. O Claude coloca `REDIRECT_TO` no Render, para os links e QR Codes antigos levarem ao endereço novo, e atualiza a documentação.

## Situação atual (17/12/2026)
- Projeto Firebase: `cardapio-onlinee` (separado de outros projetos da mesma conta Google).
- Site: https://cardapio--cardapio-onlinee.us-east4.hosted.app (no ar, `/api/health` com `"db":"ok"`).
- Banco: Supabase `cardapio` (Virgínia), pooler `aws-2-us-east-1.pooler.supabase.com`, usuário `cardapio_app`.
- `APP_URL` está no `apphosting.yaml`.

## Se algo der errado

| Sintoma | O que fazer |
|---|---|
| Quero ligar os e-mails (esqueci a senha, confirmar e-mail) | Siga a Opção A de `docs/PRODUCAO.md` (Gmail). O segredo se chama `GMAIL_APP_PASSWORD`. |
| Publicação falha com "secret not found" | Confira os nomes dos 3 segredos, letra por letra. |
| Publicação falha na etapa "preparer" com "Error resolving secret version" | O segredo existe, mas o site não tem permissão para lê-lo. No Cloud Shell (https://shell.cloud.google.com), rode: `firebase apphosting:secrets:grantaccess DATABASE_URL,APP_ENCRYPTION_KEY,PLATFORM_CLAIM_TOKEN --backend cardapio --project cardapio-onlinee` e depois `firebase apphosting:rollouts:create cardapio --git-branch main --project cardapio-onlinee`. |
| Links de pedido ou QR Code com endereço errado | Ajuste `APP_URL` no `apphosting.yaml` (por exemplo, ao ligar um domínio próprio). |
| `/api/health` mostra `"db":"erro"` | O valor de `DATABASE_URL` foi copiado incompleto: copie de novo do Render. |
| Gasto inesperado | O alerta de R$ 5 avisa. O `apphosting.yaml` limita a 2 servidores. |
