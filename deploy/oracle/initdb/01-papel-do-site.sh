#!/bin/sh
# Roda só na primeira vez (banco vazio). O site usa um papel SEM superusuário,
# senão o RLS (isolamento entre lojas) seria ignorado.
set -eu
psql -v ON_ERROR_STOP=1 --username postgres --dbname postgres <<SQL
CREATE ROLE cardapio LOGIN PASSWORD '${APP_DB_PASSWORD}' NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
CREATE DATABASE cardapio OWNER cardapio;
\c cardapio
CREATE EXTENSION IF NOT EXISTS citext;
ALTER SCHEMA public OWNER TO cardapio;
SQL
