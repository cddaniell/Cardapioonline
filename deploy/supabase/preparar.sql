-- Prepara um projeto Supabase para o Cardápio Online. Rode UMA vez, como `postgres`
-- (SQL Editor do Supabase), antes do primeiro deploy apontando para ele.
--
-- Por quê: no Supabase o usuário `postgres` tem BYPASSRLS, ou seja, ignora o RLS.
-- O site precisa entrar com um usuário SEM esse poder, senão o isolamento entre
-- lojas (segunda barreira, ver SECURITY.md) deixa de valer.
--
-- As tabelas ficam no schema `cardapio`, que NÃO é exposto pela API automática do
-- Supabase (PostgREST): `anon` e `authenticated` não têm acesso a ele.
--
-- Troque :'senha' pela senha do usuário do site (ou por um hash SCRAM-SHA-256).
-- Nunca grave a senha neste arquivo nem em commit.

CREATE EXTENSION IF NOT EXISTS citext WITH SCHEMA extensions;

CREATE ROLE cardapio_app LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE PASSWORD :'senha';
-- Permite ao `postgres` agir como o usuário do site (manutenção pelo SQL Editor).
GRANT cardapio_app TO postgres;

CREATE SCHEMA cardapio AUTHORIZATION cardapio_app;
REVOKE ALL ON SCHEMA cardapio FROM PUBLIC;
GRANT USAGE ON SCHEMA extensions TO cardapio_app;

-- As migrations usam nomes sem schema: caem em `cardapio`; o citext vem de `extensions`.
ALTER ROLE cardapio_app SET search_path = cardapio, extensions;

-- Usuário só de leitura para o backup diário (GitHub Actions → BACKUP_DATABASE_URL).
-- A migration 0024 faz o RLS liberar a leitura para ele; ele só tem SELECT.
-- Defina a senha depois, no SQL Editor: ALTER ROLE cardapio_backup PASSWORD '...';
CREATE ROLE cardapio_backup LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
ALTER ROLE cardapio_backup SET default_transaction_read_only = on;
ALTER ROLE cardapio_backup SET search_path = cardapio, extensions;
GRANT USAGE ON SCHEMA cardapio TO cardapio_backup;
GRANT USAGE ON SCHEMA extensions TO cardapio_backup;
ALTER DEFAULT PRIVILEGES FOR ROLE cardapio_app IN SCHEMA cardapio GRANT SELECT ON TABLES TO cardapio_backup;
ALTER DEFAULT PRIVILEGES FOR ROLE cardapio_app IN SCHEMA cardapio GRANT SELECT ON SEQUENCES TO cardapio_backup;
-- Se as tabelas já existirem quando este bloco rodar:
GRANT SELECT ON ALL TABLES IN SCHEMA cardapio TO cardapio_backup;
GRANT SELECT ON ALL SEQUENCES IN SCHEMA cardapio TO cardapio_backup;
