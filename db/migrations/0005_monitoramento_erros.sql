-- Monitoramento de erros do servidor, guardado no próprio banco (nenhum dado sai para terceiros).
-- A mensagem é limpa antes de gravar (sem e-mail, telefone, CPF, links ou tokens).
-- Erros iguais são agrupados por impressão digital (fingerprint) e contados.
CREATE TABLE app_errors (
  id           bigserial PRIMARY KEY,
  fingerprint  text NOT NULL UNIQUE,
  source       text NOT NULL CHECK (source IN ('requisicao', 'acao', 'mailer', 'tarefa')),
  route        text,
  kind         text NOT NULL,
  message      text NOT NULL,
  stack        text,
  occurrences  integer NOT NULL DEFAULT 1,
  first_seen   timestamptz NOT NULL DEFAULT now(),
  last_seen    timestamptz NOT NULL DEFAULT now(),
  resolved_at  timestamptz
);
CREATE INDEX app_errors_last_seen_idx ON app_errors (last_seen DESC);

-- Só a plataforma lê e grava (o painel do estabelecimento nunca vê).
ALTER TABLE app_errors ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_errors FORCE ROW LEVEL SECURITY;
CREATE POLICY platform_only ON app_errors USING (app_is_platform()) WITH CHECK (app_is_platform());
