# Mudança para a Oracle Cloud (grátis, sem dormir)

Consultado em dez/2026. Os planos grátis mudam: confira a página da Oracle antes.

## Como fica

Uma máquina grátis da Oracle roda tudo junto, com Docker:

| Peça | O que é |
|---|---|
| **Site** | O mesmo sistema de hoje (Next.js). |
| **Banco** | PostgreSQL 17 na própria máquina. O site entra com um usuário **sem superpoderes**, para o isolamento entre lojas (RLS) valer. |
| **HTTPS** | Caddy, que tira e renova o certificado sozinho. |
| **Publicação** | Automática: cada merge na `main` que passa no CI vai para a máquina (workflow **Publicar na Oracle**). Enquanto a versão nova compila, a antiga continua no ar, e a troca leva poucos segundos, sem erro para o cliente. |
| **Backup** | Local todo dia às 04:10, guardado por 7 dias. Fora da máquina, o GitHub faz todo dia uma cópia criptografada, testa se ela restaura e guarda por 30 dias. |
| **Segurança** | Atualizações de segurança do Ubuntu são automáticas. Só as portas 80, 443 e SSH ficam abertas; o banco não fica exposto na internet. |

**Capacidade:**
- A máquina grátis tem 2 processadores ARM e 12 GB de memória. Esse limite foi reduzido em 2026 e pode mudar.
- Para 5 lojas com muito movimento, sobra folga: o sistema usa poucas centenas de MB.
- Não existe cota de acessos nem de horas.

Teste de carga: ver [CAPACIDADE.md](CAPACIDADE.md) (feito no Firebase/Supabase; na Oracle os números devem ser parecidos ou melhores, por ter o banco na mesma máquina).

## O que você faz (cerca de 30 minutos, uma vez só)

Nenhuma senha ou chave vai no chat. Elas vão direto nos segredos do GitHub.

### 1. Criar a conta na Oracle
1. Abra **oracle.com/cloud/free** e clique em **Start for free**.
2. **Home region:** escolha **Brazil East (São Paulo)**. Fica perto dos clientes e **não dá para trocar depois**.
3. A Oracle pede um cartão só para confirmar a identidade. O plano grátis não cobra.
4. Depois de entrar, vá em **Billing → Upgrade and Manage Payment → Upgrade to Pay As You Go**.
   - Assim a Oracle não desliga a máquina por "pouco uso". Isso acontece em contas 100% grátis.
   - Os recursos "Always Free" continuam grátis.
5. Crie um alerta de gasto em **Billing → Budgets → Create Budget**:
   - valor de US$ 1;
   - avisar no seu e-mail com 1%.

   Se um dia algo começar a cobrar, você fica sabendo na hora.

### 2. Criar a máquina
Vá em **Menu → Compute → Instances → Create instance** e preencha:
- **Name:** `cardapio`.
- **Image:** clique em *Change image*, escolha **Canonical Ubuntu 24.04** e, se aparecer, a versão **aarch64**.
- **Shape:** clique em *Change shape* → **Ampere** → **VM.Standard.A1.Flex**, com **2 OCPUs e 12 GB** de memória (ou o máximo grátis que a tela mostrar).
- **Networking:** *Create new virtual cloud network*, com **Assign a public IPv4 address** marcado.
- **Add SSH keys:** **Generate a key pair for me** e clique em **Save private key**. Guarde o arquivo `.key`: é a chave de acesso à máquina.
- Clique em **Create**. Quando ficar verde (*Running*), anote o **Public IP address**.

Se aparecer **"Out of capacity"**, troque o *Availability domain* (AD-1, AD-2…) ou tente de novo mais tarde. É falta de vaga momentânea na Oracle.

### 3. Abrir as portas do site
1. Na página da máquina, clique na **Subnet** e depois na **Default Security List**.
2. Clique em **Add Ingress Rules** e preencha:
   - **Source CIDR:** `0.0.0.0/0`
   - **IP Protocol:** TCP
   - **Destination Port Range:** `80,443`
3. Salve.

O firewall de dentro da máquina é liberado pela instalação automática.

### 4. Endereço do site (grátis)
1. Abra **duckdns.org** e entre com o Google ou o GitHub.
2. Crie um subdomínio, por exemplo `meucardapio` → `meucardapio.duckdns.org`.
3. Em **current ip**, coloque o IP público da máquina e clique em **update ip**.

Se tiver um domínio próprio, crie um registro **A** apontando para o IP da máquina.

### 5. Segredos no GitHub
1. No GitHub, abra o repositório e vá em **Settings → Secrets and variables → Actions → New repository secret**.
2. Crie os segredos da tabela, um por vez.

| Nome | Valor | Onde pegar |
|---|---|---|
| `ORACLE_HOST` | IP público da máquina | Passo 2 |
| `ORACLE_SSH_KEY` | O conteúdo inteiro do arquivo `.key`, incluindo as linhas `-----BEGIN…` e `-----END…` | Abra o arquivo no Bloco de Notas e copie tudo |
| `ORACLE_DOMAIN` | ex.: `meucardapio.duckdns.org` (sem `https://`) | Passo 4 |
| `APP_ENCRYPTION_KEY` | A **mesma** chave do Render | Render → `cardapio-online` → **Environment** → `APP_ENCRYPTION_KEY` → olho (mostrar) |
| `PLATFORM_CLAIM_TOKEN` | O mesmo valor do Render | Mesmo lugar |
| `RENDER_DATABASE_URL` | Endereço externo do banco do Render | Render → `cardapio-db` → **Connections** → **External Database URL** |
| `BACKUP_PASSPHRASE` | Uma senha sua com 16 caracteres ou mais | Guarde em lugar seguro: sem ela, o backup não abre |

A `APP_ENCRYPTION_KEY` precisa ser igual à do Render: é ela que abre as chaves Pix e WhatsApp que as lojas já cadastraram. Depois da primeira publicação, o servidor recusa uma chave diferente, para não estragar dados.

### 6. Publicar e trazer os dados
1. No GitHub, abra **Actions → Publicar na Oracle → Run workflow**.
2. No campo, escreva **MIGRAR** e clique em **Run workflow**.
3. Espere ficar verde (10 a 20 minutos na primeira vez).

O que o workflow faz sozinho:
- prepara a máquina;
- compila o site;
- liga o HTTPS;
- copia lojas, pedidos, produtos e usuários do Render;
- confere se as contagens batem.

A cópia só acontece se o banco da Oracle ainda não tiver lojas. Ela nunca apaga dados de verdade.

Abra `https://SEU-DOMINIO/api/health`. Deve aparecer `"db":"ok"`. Depois entre no painel com a sua conta de sempre.

### 7. Depois de conferir: o Render vira só redirecionamento
Para os QR Codes e links já divulgados continuarem funcionando:
1. No Render, abra `cardapio-online` → **Environment**.
2. Crie `REDIRECT_TO` = `https://SEU-DOMINIO` e salve.

A partir daí, todo link antigo leva para o mesmo lugar no endereço novo. O site antigo não usa mais o banco, que pode expirar em 08/01/2027 sem problema.

Se você configurou webhooks no Asaas ou na Meta (WhatsApp), troque o endereço deles para o domínio novo. Esses serviços podem não seguir redirecionamentos.

### 8. Avise o Claude
Diga **"a Oracle está no ar"**. Eu confiro e atualizo a documentação.

Depois disso, o cron-job.org e o Health Check do Render deixam de ser necessários.

## Dia a dia (opcional, pelo terminal da máquina)

Para entrar na máquina: `ssh -i arquivo.key ubuntu@IP` (no Windows, pelo PowerShell; ou pelo **Cloud Shell** do console da Oracle, enviando o arquivo `.key` para lá). Depois:

| Comando | Para quê |
|---|---|
| `sudo cardapio ps` | Ver se banco, site e HTTPS estão de pé. |
| `sudo cardapio logs --tail 100 app` | Ver as últimas mensagens do site. |
| `sudo cardapio restart app` | Reiniciar o site. |
| `ls /opt/cardapio/backups` | Ver os backups locais dos últimos 7 dias. |

## Como funciona por dentro

| Arquivo | Para quê |
|---|---|
| `Dockerfile` | Imagem do site. As migrations rodam no início. |
| `deploy/oracle/docker-compose.yml` | Banco, site (só acessível dentro da máquina) e Caddy (HTTPS). |
| `deploy/oracle/preparar-servidor.sh` | Docker, firewall 80/443, swap, atualizações automáticas, senhas do banco geradas na máquina, atalho `cardapio`, backup local. Pode rodar várias vezes: só faz o que falta. |
| `deploy/oracle/configurar.sh` | Grava a configuração e protege a chave de criptografia contra troca. |
| `deploy/oracle/publicar.sh` | Compila a versão nova com a antiga no ar, troca e confere a saúde. Se falhar, mostra o motivo. |
| `deploy/oracle/migrar-do-render.sh` | Cópia única dos dados, só para um banco sem lojas, conferindo as contagens. |
| `.github/workflows/oracle.yml` | Publicação automática depois do CI e botão de migração. |
| `.github/workflows/backup.yml` | Backup diário fora da máquina, com teste de restauração. |

O CI sobe essa instalação do zero a cada mudança (job `imagem-oracle`). Ele confere três coisas:
- o HTTPS responde;
- o redirecionamento de http para https funciona;
- o site usa um papel de banco sem superusuário.
