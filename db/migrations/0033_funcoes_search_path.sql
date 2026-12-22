-- Caminho de busca fixo nas funções de gatilho (aviso de segurança do Supabase:
-- "function_search_path_mutable"). Nenhuma delas usa tabelas: só funções do
-- PostgreSQL (now, comparações), por isso pg_catalog basta.
--
-- app_tenant_id() e app_is_platform() ficam de fora de propósito: são usadas em
-- todas as regras de RLS e, com SET, deixariam de ser embutidas pelo planejador
-- (custo por linha em toda consulta). Elas só chamam current_setting, nullif e
-- coalesce, que o PostgreSQL sempre resolve primeiro em pg_catalog.
ALTER FUNCTION audit_logs_immutable() SET search_path = pg_catalog;
ALTER FUNCTION touch_updated_at() SET search_path = pg_catalog;
ALTER FUNCTION order_platform_fees_frozen() SET search_path = pg_catalog;
