-- Custo real da IA do WhatsApp e da transcrição de áudios, para o dono da plataforma acompanhar
-- (quem paga a Anthropic e o Google é a plataforma). Uma linha por resposta da IA ou por áudio
-- transcrito. Só números: nenhum texto de conversa nem telefone.
CREATE TABLE ai_usage (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id       uuid NOT NULL,
  store_id        uuid NOT NULL,
  kind            text NOT NULL CHECK (kind IN ('resposta', 'audio')),
  -- resposta: tokens (entrada + saída); audio: segundos cobrados pelo Google.
  units           integer NOT NULL CHECK (units >= 0),
  -- Custo em milionésimos de dólar (US$ 0,000460 = 460).
  cost_micro_usd  integer NOT NULL CHECK (cost_micro_usd >= 0),
  created_at      timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (store_id, tenant_id) REFERENCES stores(id, tenant_id) ON DELETE CASCADE
);
CREATE INDEX ai_usage_created_idx ON ai_usage(created_at);
CREATE INDEX ai_usage_store_idx ON ai_usage(tenant_id, store_id, created_at);

ALTER TABLE ai_usage ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_usage FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON ai_usage
  USING (app_is_platform() OR tenant_id = app_tenant_id())
  WITH CHECK (app_is_platform() OR tenant_id = app_tenant_id());
