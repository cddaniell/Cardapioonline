# Banco no Supabase (São Paulo)

Desde dez/2026 o banco de produção é um projeto Supabase na região **São Paulo (sa-east-1)**, plano grátis.
O site continua no Render. O banco antigo do Render (`cardapio-db`) não é mais usado e expira em 08/01/2027.

| Item | Valor |
|---|---|
| Organização / projeto | `cardapio` / `cardapio-sp` (ref `yivmyihyhwrudsthapxm`) |
| PostgreSQL | 17 |
| Conexão do site | pooler Supavisor, **modo sessão** (porta 5432), usuário `cardapio_app` |
| Schema das tabelas | `cardapio` (não é exposto pela API automática do Supabase) |

O projeto `cardapio` da região us-east-1, criado antes, está vazio e não é usado. Pode ser apagado no painel do Supabase.

## Por que um usuário próprio (e nunca o `postgres`)

No Supabase o usuário `postgres` tem **BYPASSRLS**: ele ignora o RLS. Se o site entrasse com ele, a segunda barreira de isolamento entre lojas (ver [SECURITY.md](../SECURITY.md)) deixaria de existir sem nenhum erro aparente.

Por isso o site entra com `cardapio_app`:
- sem BYPASSRLS e sem superusuário;
- dono do schema `cardapio` (as migrations criam as tabelas ali);
- `search_path = cardapio, extensions` (o `citext` fica no schema `extensions`, padrão do Supabase).

`anon` e `authenticated` (os papéis da API REST do Supabase) não têm acesso ao schema `cardapio`. O sistema não usa a API REST, o Auth nem o Storage do Supabase: só o PostgreSQL.

## Endereço de conexão (DATABASE_URL)

```
postgresql://cardapio_app.yivmyihyhwrudsthapxm:[SENHA]@aws-0-sa-east-1.pooler.supabase.com:5432/postgres?sslmode=require
```

- **Modo sessão (5432)**, não transação (6543): as migrations usam trava de sessão (`pg_advisory_lock`).
- O endereço direto (`db.<ref>.supabase.co`) é só IPv6 no plano grátis. O Render e o GitHub Actions só têm IPv4, então use o pooler.
- `DB_POOL_MAX=5` no Render: o pooler grátis aceita poucas conexões, e durante o deploy a versão nova e a antiga ficam no ar juntas.
- A senha fica só na variável do Render. Para trocar: no SQL Editor do Supabase, `ALTER ROLE cardapio_app PASSWORD '...';` e atualize o `DATABASE_URL` no Render.

## Preparar um projeto novo (do zero)

1. Crie o projeto no Supabase, região **South America (São Paulo)**.
2. No SQL Editor, rode [deploy/supabase/preparar.sql](../deploy/supabase/preparar.sql), trocando `:'senha'` pela senha do `cardapio_app`.
3. No Render, ponha o `DATABASE_URL` no formato acima e faça o deploy. As migrations criam as tabelas no início.
4. Cadastre sua conta com o e-mail de `SUPERADMIN_EMAILS` e reinicie o serviço (vira superadmin).

## Backup diário

O Supabase grátis não oferece backup para baixar. O backup continua pelo GitHub Actions ([BACKUP.md](BACKUP.md)), com um usuário só de leitura:

- `cardapio_backup`: só `SELECT`, conexões em modo somente leitura. A migration `0024` faz o RLS liberar a leitura para ele (o pooler do Supabase não repassa o escopo `app.scope` pela conexão).
- O dump sai só do schema `cardapio`, sem os schemas internos do Supabase. O `restore.sh` sabe restaurar esse formato num PostgreSQL comum.

**O que você faz (uma vez, nenhuma senha no chat):**
1. Supabase → SQL Editor: `ALTER ROLE cardapio_backup PASSWORD 'uma-senha-longa';`
2. GitHub → *Settings → Secrets and variables → Actions* → segredo `BACKUP_DATABASE_URL` =
   `postgresql://cardapio_backup.yivmyihyhwrudsthapxm:[SENHA]@aws-0-sa-east-1.pooler.supabase.com:5432/postgres?sslmode=require`
3. *Actions → Backup diário do banco → Run workflow*. Deve ficar verde com "original: X, restaurado: X".

## Plano grátis: limites que importam

- 500 MB de banco. Fotos no banco (`media_blobs`) gastam rápido: com várias lojas, use o Cloudflare R2 ([PRODUCAO.md](PRODUCAO.md)).
- O projeto **pausa depois de 7 dias sem acesso ao banco**. Com o site no ar e lojas abertas isso não acontece; se pausar, reative no painel.
- Sem backup para baixar (por isso o backup do GitHub acima).

## Velocidade: o site ainda está nos EUA

O Render não tem região no Brasil, e o site está em Oregon (EUA). Cada consulta vai e volta de São Paulo (cerca de 170 ms). As páginas que fazem várias consultas ficam visivelmente mais lentas do que com o banco ao lado do site.

Para tirar a demora, o site precisa ficar perto do banco. Opções, da melhor para a pior:
1. **Site numa máquina em São Paulo** (ex.: Oracle Cloud grátis, região São Paulo, só com o site; ver [ORACLE.md](ORACLE.md)): consultas em ~2 ms.
2. **Render na Virgínia**: ~115 ms por consulta. Exige criar um serviço novo (o endereço `.onrender.com` muda).
