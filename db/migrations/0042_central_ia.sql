-- Central de IA (AI Command Center): agentes, tarefas, conversas entre modelos, memória,
-- calendário editorial e CRM de vendas da própria NextMenu.
-- Tudo é dado da plataforma (sem tenant_id): nenhuma loja lê ou grava aqui (RLS platform_only).

-- Situação de cada agente. Função, limites e instruções ficam no código (src/lib/central-ia/agents.ts),
-- para toda mudança de comportamento passar por revisão e versão.
CREATE TABLE ai_agents (
  key         text PRIMARY KEY,
  enabled     boolean NOT NULL DEFAULT true,
  updated_by  uuid REFERENCES users(id) ON DELETE SET NULL,
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE ai_tasks (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind          text NOT NULL CHECK (kind IN ('campanha', 'post', 'analise', 'abordagem', 'pagina', 'retencao')),
  title         text NOT NULL CHECK (length(title) BETWEEN 3 AND 160),
  objective     text NOT NULL CHECK (length(objective) BETWEEN 3 AND 4000),
  priority      smallint NOT NULL DEFAULT 2 CHECK (priority BETWEEN 1 AND 3),
  requested_by_agent text NOT NULL,
  agent         text NOT NULL,
  due_on        date,
  status        text NOT NULL DEFAULT 'fila'
                CHECK (status IN ('fila', 'executando', 'bloqueada', 'aguardando_aprovacao', 'aprovada', 'rejeitada', 'falhou', 'cancelada')),
  stage         text NOT NULL DEFAULT 'proposta' CHECK (stage IN ('proposta', 'critica', 'consolidacao', 'auditoria', 'fim')),
  round         smallint NOT NULL DEFAULT 1 CHECK (round BETWEEN 1 AND 3),
  -- Fixado na criação: tarefa de teste nunca chama um modelo real, e a simulação nunca vira conteúdo real.
  is_test       boolean NOT NULL,
  result        jsonb,
  audit_result  jsonb,
  score         smallint CHECK (score BETWEEN 0 AND 10),
  attempts      smallint NOT NULL DEFAULT 0,
  available_at  timestamptz NOT NULL DEFAULT now(),
  locked_until  timestamptz,
  -- Muda a cada retirada da fila: quem perdeu a vez não grava por cima.
  lock_token    uuid,
  last_error    text,
  dedupe_key    text UNIQUE,
  lead_id       uuid,
  created_by    uuid REFERENCES users(id) ON DELETE SET NULL,
  decided_by    uuid REFERENCES users(id) ON DELETE SET NULL,
  decided_at    timestamptz,
  decision_note text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ai_tasks_queue_idx ON ai_tasks (priority, available_at) WHERE status IN ('fila', 'executando');
CREATE INDEX ai_tasks_agent_idx ON ai_tasks (agent, created_at DESC);

-- AI Communication Hub: só mensagens entregues, decisões e custos. Raciocínio interno dos modelos não é gravado.
CREATE TABLE ai_messages (
  id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  task_id        uuid NOT NULL REFERENCES ai_tasks(id) ON DELETE CASCADE,
  round          smallint NOT NULL,
  stage          text NOT NULL CHECK (stage IN ('proposta', 'critica', 'consolidacao', 'auditoria')),
  from_agent     text NOT NULL,
  to_agent       text NOT NULL,
  provider       text NOT NULL CHECK (provider IN ('anthropic', 'openai', 'simulado')),
  model          text NOT NULL,
  content        jsonb NOT NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (task_id, round, stage)
);
CREATE INDEX ai_messages_created_idx ON ai_messages (created_at DESC);

-- Custo de toda chamada cobrada, inclusive as que falharam depois. Separado das mensagens de propósito.
CREATE TABLE ai_agent_costs (
  id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  task_id        uuid REFERENCES ai_tasks(id) ON DELETE SET NULL,
  agent          text NOT NULL,
  provider       text NOT NULL CHECK (provider IN ('anthropic', 'openai')),
  model          text NOT NULL,
  tokens         integer NOT NULL CHECK (tokens >= 0),
  cost_micro_usd integer NOT NULL CHECK (cost_micro_usd >= 0),
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ai_agent_costs_created_idx ON ai_agent_costs (created_at);

-- Memória permanente, com versões e restauração. Não guarda dado pessoal: isso fica no CRM.
CREATE TABLE ai_knowledge (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category    text NOT NULL CHECK (category IN ('marca', 'publico', 'estrategia', 'objecao', 'resposta', 'resultado', 'aprendizado', 'preferencia')),
  title       text NOT NULL CHECK (length(title) BETWEEN 3 AND 160),
  body        text NOT NULL CHECK (length(body) BETWEEN 3 AND 6000),
  version     integer NOT NULL DEFAULT 1,
  active      boolean NOT NULL DEFAULT true,
  search      tsvector GENERATED ALWAYS AS (to_tsvector('portuguese', title || ' ' || body)) STORED,
  updated_by  uuid REFERENCES users(id) ON DELETE SET NULL,
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ai_knowledge_search_idx ON ai_knowledge USING gin (search);
CREATE TABLE ai_knowledge_versions (
  knowledge_id uuid NOT NULL REFERENCES ai_knowledge(id) ON DELETE CASCADE,
  version      integer NOT NULL,
  title        text NOT NULL,
  body         text NOT NULL,
  saved_by     uuid REFERENCES users(id) ON DELETE SET NULL,
  saved_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (knowledge_id, version)
);

-- CRM de vendas da NextMenu (estabelecimentos interessados em assinar).
CREATE TABLE sales_leads (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business       text NOT NULL CHECK (length(business) BETWEEN 2 AND 120),
  contact        text CHECK (length(contact) <= 120),
  phone          text CHECK (phone ~ '^\d{12,13}$'),
  instagram      text CHECK (instagram ~ '^[a-z0-9._]{1,30}$'),
  city           text CHECK (length(city) <= 80),
  segment        text CHECK (length(segment) <= 60),
  source         text NOT NULL CHECK (source IN ('instagram', 'whatsapp', 'google', 'indicacao', 'site', 'visita', 'outro')),
  campaign       text CHECK (length(campaign) <= 80),
  stage          text NOT NULL DEFAULT 'novo'
                 CHECK (stage IN ('novo', 'contato', 'qualificado', 'demo_agendada', 'demo_feita', 'proposta', 'cliente', 'perdido')),
  plan_code      text CHECK (plan_code IN ('essencial', 'profissional', 'rede')),
  notes          text CHECK (length(notes) <= 2000),
  loss_reason    text CHECK (length(loss_reason) <= 300),
  -- Só pode receber mensagem quem procurou a NextMenu ou autorizou o contato.
  consent_at     timestamptz,
  opted_out_at   timestamptz,
  next_action    text CHECK (length(next_action) <= 200),
  next_action_on date,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CHECK (stage <> 'perdido' OR loss_reason IS NOT NULL)
);
CREATE UNIQUE INDEX sales_leads_phone_key ON sales_leads (phone) WHERE phone IS NOT NULL;
CREATE UNIQUE INDEX sales_leads_instagram_key ON sales_leads (instagram) WHERE instagram IS NOT NULL;
CREATE INDEX sales_leads_stage_idx ON sales_leads (stage, updated_at DESC);
ALTER TABLE ai_tasks ADD FOREIGN KEY (lead_id) REFERENCES sales_leads(id) ON DELETE SET NULL;

CREATE TABLE sales_lead_events (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  lead_id    uuid NOT NULL REFERENCES sales_leads(id) ON DELETE CASCADE,
  kind       text NOT NULL CHECK (kind IN ('criado', 'etapa', 'anotacao', 'saida')),
  detail     text NOT NULL CHECK (length(detail) <= 500),
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sales_lead_events_lead_idx ON sales_lead_events (lead_id, created_at DESC);

-- Calendário editorial. "publicado" é marcado pelo dono: a publicação automática depende da conexão oficial da Meta.
CREATE TABLE content_posts (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id      uuid UNIQUE REFERENCES ai_tasks(id) ON DELETE SET NULL,
  title        text NOT NULL CHECK (length(title) BETWEEN 3 AND 160),
  format       text NOT NULL CHECK (format IN ('reel', 'carrossel', 'stories', 'imagem')),
  caption      text NOT NULL DEFAULT '' CHECK (length(caption) <= 6000),
  call_to_action text CHECK (length(call_to_action) <= 200),
  campaign     text NOT NULL UNIQUE CHECK (campaign ~ '^[a-z0-9-]{3,60}$'),
  planned_for  timestamptz,
  status       text NOT NULL DEFAULT 'rascunho' CHECK (status IN ('rascunho', 'aprovado', 'publicado', 'cancelado')),
  published_at timestamptz,
  updated_by   uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  CHECK (status <> 'publicado' OR published_at IS NOT NULL)
);
CREATE INDEX content_posts_planned_idx ON content_posts (planned_for);

-- De onde veio cada conta nova (parâmetros UTM do link). Sem cookie e sem IP.
CREATE TABLE signup_sources (
  user_id    uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  source     text NOT NULL CHECK (length(source) <= 60),
  medium     text CHECK (length(medium) <= 60),
  campaign   text CHECK (length(campaign) <= 80),
  content    text CHECK (length(content) <= 80),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX signup_sources_campaign_idx ON signup_sources (campaign);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['ai_agents', 'ai_tasks', 'ai_messages', 'ai_agent_costs', 'ai_knowledge', 'ai_knowledge_versions',
                           'sales_leads', 'sales_lead_events', 'content_posts', 'signup_sources'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY platform_only ON %I USING (app_is_platform()) WITH CHECK (app_is_platform())', t);
  END LOOP;
END $$;
