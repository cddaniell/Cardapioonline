-- Prova do aceite dos termos de uso e da política de privacidade.
-- Cada aceite guarda quem, qual versão, quando, de qual IP e navegador, e em que momento
-- (cadastro, novo aceite depois de mudança, primeiro acesso de funcionário).
-- Só se acrescenta: nenhuma regra permite alterar ou apagar uma linha (vale como prova).
CREATE TABLE IF NOT EXISTS term_acceptances (
  id          bigserial PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES users(id),
  version     text NOT NULL CHECK (length(version) BETWEEN 1 AND 40),
  context     text NOT NULL CHECK (context IN ('cadastro', 'novo_aceite', 'primeiro_acesso')),
  accepted_at timestamptz NOT NULL DEFAULT now(),
  ip          inet,
  user_agent  text CHECK (user_agent IS NULL OR length(user_agent) <= 300)
);
CREATE INDEX IF NOT EXISTS term_acceptances_user_idx ON term_acceptances (user_id, accepted_at DESC);

ALTER TABLE term_acceptances ENABLE ROW LEVEL SECURITY;
ALTER TABLE term_acceptances FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS term_acceptances_read ON term_acceptances;
CREATE POLICY term_acceptances_read ON term_acceptances FOR SELECT USING (app_is_platform());
DROP POLICY IF EXISTS term_acceptances_insert ON term_acceptances;
CREATE POLICY term_acceptances_insert ON term_acceptances FOR INSERT WITH CHECK (app_is_platform());

-- Funcionário cadastrado pela loja ainda não aceitou nada: aceita no primeiro acesso.
ALTER TABLE users ALTER COLUMN terms_accepted_at DROP NOT NULL;
ALTER TABLE users ALTER COLUMN terms_version DROP NOT NULL;
