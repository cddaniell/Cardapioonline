-- Usuário só de leitura para o backup diário em bancos gerenciados onde não dá para
-- passar o escopo na conexão (Supabase: o pooler e o ALTER ROLE ... SET app.scope não
-- servem sem superusuário). Ver docs/SUPABASE.md.
-- O papel cardapio_backup só existe se for criado de propósito (deploy/supabase/preparar.sql),
-- recebe apenas SELECT e abre as conexões em modo somente leitura. Nos outros bancos nada muda.
CREATE OR REPLACE FUNCTION app_is_platform() RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT coalesce(current_setting('app.scope', true), '') = 'platform'
      OR current_user = 'cardapio_backup'
$$;
