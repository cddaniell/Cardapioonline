-- Painel do administrador: "entrar no painel da loja" (modo suporte).
-- A sessão do superadministrador passa a agir como proprietário de UM estabelecimento, por tempo
-- limitado e com motivo. Tudo o que ele faz continua com o próprio usuário como autor na auditoria.
ALTER TABLE sessions
  ADD COLUMN support_tenant_id uuid REFERENCES tenants(id) ON DELETE SET NULL,
  ADD COLUMN support_until timestamptz,
  ADD COLUMN support_reason text CHECK (support_reason IS NULL OR length(support_reason) BETWEEN 5 AND 300),
  ADD CONSTRAINT sessions_support_consistente CHECK ((support_tenant_id IS NULL) = (support_until IS NULL));
