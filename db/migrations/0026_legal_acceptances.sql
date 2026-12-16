-- Infraestrutura para documentos jurídicos aprovados e aceites explícitos.
-- Nenhum documento é ativado automaticamente e nenhum aceite antigo é inferido.
CREATE TABLE legal_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('termos','privacidade','comercial')),
  version text NOT NULL,
  title text NOT NULL,
  body text NOT NULL,
  content_hash text NOT NULL CHECK (content_hash ~ '^[0-9a-f]{64}$'),
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(kind, version)
);
CREATE TABLE legal_acceptances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id),
  document_id uuid NOT NULL REFERENCES legal_documents(id),
  accepted_at timestamptz NOT NULL DEFAULT now(),
  context text NOT NULL CHECK (context IN ('cadastro','login','contratacao')),
  UNIQUE(user_id, document_id)
);
ALTER TABLE legal_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE legal_documents FORCE ROW LEVEL SECURITY;
CREATE POLICY legal_documents_platform ON legal_documents USING (app_is_platform()) WITH CHECK (app_is_platform());
ALTER TABLE legal_acceptances ENABLE ROW LEVEL SECURITY;
ALTER TABLE legal_acceptances FORCE ROW LEVEL SECURITY;
CREATE POLICY legal_acceptances_platform ON legal_acceptances USING (app_is_platform()) WITH CHECK (app_is_platform());
-- Versões publicadas não podem ser alteradas ou excluídas por operações normais.
CREATE FUNCTION guard_published_legal_document() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.published_at IS NOT NULL THEN RAISE EXCEPTION 'Documento jurídico publicado é imutável'; END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER legal_document_immutable BEFORE UPDATE OR DELETE ON legal_documents FOR EACH ROW EXECUTE FUNCTION guard_published_legal_document();
