# Backup e recuperação

## Como funciona
- **Todo dia às 03:17 (Brasília)** o GitHub roda `.github/workflows/backup.yml`:
  1. faz a cópia do banco (`scripts/backup.sh`): `pg_dump` compactado e **criptografado** (AES-256, senha `BACKUP_PASSPHRASE`);
  2. **restaura a cópia num banco vazio** (`scripts/restore.sh`) e confere lojas, pedidos e produtos: backup que não restaura é tratado como falha;
  3. guarda o arquivo por **30 dias** em *Actions → Backup diário do banco → Artifacts*.
- Se falhar, o GitHub manda e-mail para o dono do repositório (aviso padrão de workflow com erro).
- O RLS continua valendo na cópia restaurada (as políticas vão junto).

## Configurar (uma vez, você faz; nenhuma senha no chat)
GitHub → repositório → *Settings → Secrets and variables → Actions → New repository secret*:
| Nome | Valor |
|---|---|
| `BACKUP_DATABASE_URL` | O endereço do banco para o backup. No Supabase (produção atual) é o do usuário **só leitura** `cardapio_backup`, que fica guardado na página *Environment* do Render com o mesmo nome. |
| (Oracle) | Com a instalação da Oracle, **não precisa** de `BACKUP_DATABASE_URL` (se existir, é ignorado): o backup usa os segredos `ORACLE_HOST` e `ORACLE_SSH_KEY` (ver [ORACLE.md](ORACLE.md)). Só `BACKUP_PASSPHRASE` é obrigatório. |
| `BACKUP_PASSPHRASE` | Uma frase longa (16+ caracteres). **Sem ela o backup não abre.** A frase atual também fica guardada na página *Environment* do Render, com o mesmo nome, para você poder consultá-la. |

Depois: *Actions → Backup diário do banco → Run workflow* para testar na hora. Deve ficar verde e mostrar "original: X, restaurado: X".

Sem os segredos, o workflow só avisa "Backup NÃO feito" e não falha.

## Supabase (produção desde 17/12/2026)
- O backup usa o usuário `cardapio_backup`: só leitura (`default_transaction_read_only`), sem superusuário e com `BYPASSRLS`. O pooler do Supabase (Supavisor) descarta o `PGOPTIONS`, então o escopo de plataforma não chega ao banco. Sem o `BYPASSRLS`, as tabelas das lojas sairiam vazias na cópia. Foi isso que a restauração de teste pegou na primeira execução, em 17/12/2026.
- O `scripts/backup.sh` tem uma trava: antes de copiar, confere se a conexão enxerga todas as lojas, pelo escopo ou pelo `BYPASSRLS`. Se não enxergar, para com erro.
- A credencial do usuário de backup fica só nos segredos do GitHub e na página *Environment* do Render. O site nunca usa esse usuário.
- O workflow descobre sozinho o schema das tabelas (`cardapio` no Supabase) e copia só ele. Os schemas internos do Supabase (auth, storage...) ficam de fora.
- Tabelas novas criadas pelas migrations já nascem legíveis pelo usuário de backup (privilégio padrão).
- Na restauração, o `restore.sh` cria o schema `extensions` com o `citext` antes de aplicar a cópia.
- Restaurar no Supabase: crie um projeto novo, crie o usuário do site como em [FIREBASE.md](FIREBASE.md) e rode o `restore.sh` com um usuário que possa criar o schema `cardapio`.

## Restaurar (desastre)
1. Baixe o arquivo em *Actions → (execução do dia) → Artifacts*.
2. Crie um banco **novo e vazio** (ex.: novo projeto no Neon). O script recusa banco que já tem tabelas.
3. Rode: `TARGET_DATABASE_URL=... BACKUP_PASSPHRASE=... scripts/restore.sh backup-AAAA-MM-DDTHHMMZ.sql.gz.enc`
4. Troque o `DATABASE_URL` do site para o banco novo e reinicie.
- O script confere a senha, confere se o dump está completo e restaura numa transação só (tudo ou nada).
- Restaurar **uma loja só** sem mexer nas outras: restaure num banco à parte e copie só as linhas daquele `tenant_id` (procedimento assistido; não automatizado).

## Objetivos
| | Valor | Observação |
|---|---|---|
| RPO (quanto pode se perder) | até 24 h | backup diário. O Neon também guarda histórico curto para restaurar a um ponto no tempo (janela depende do plano). |
| RTO (tempo para voltar) | ~30–60 min | criar banco, restaurar, trocar `DATABASE_URL`. |

## Testado
- Local, em 11/12/2026: backup de 23 MB do banco de desenvolvimento → restaurado → 410 lojas, 228 pedidos, 964 produtos, 3.085 registros de auditoria, 40 políticas RLS e 36 tabelas com RLS forçado iguais ao original; sem escopo, o banco restaurado continua escondendo os dados (RLS ativo).
- Recusas conferidas: banco de destino não vazio, senha errada, arquivo cortado.
- Local, em 17/12/2026, num banco igual ao do Supabase (schema `cardapio`, `citext` em `extensions`, usuário só leitura): backup de 31 MB → restaurado → 661 lojas, 417 pedidos, 1.706 produtos e 4.782 registros de auditoria, iguais ao original; 39 tabelas com RLS forçado e 43 políticas, iguais ao original. O usuário de backup não consegue apagar nada ("read-only transaction"). O formato antigo (schema `public`) continua funcionando: 665/419/1.724/4.832, iguais.

## Limites
- O GitHub pausa agendamentos de repositórios sem atividade por 60 dias (reative em *Actions*).
- Os arquivos ficam 30 dias. Para guardar mais tempo, baixe um por mês e guarde fora (ex.: Google Drive), ainda criptografado.
- Fotos guardadas no banco vão junto; fotos no Cloudflare R2 (se usar) têm a própria durabilidade.
