-- Personalidade da IA do WhatsApp, escolhida pela loja no passo a passo:
-- nome do atendente virtual (opcional) e jeito de falar.
ALTER TABLE whatsapp_accounts
  ADD COLUMN ai_persona text NOT NULL DEFAULT '' CHECK (length(ai_persona) <= 40),
  ADD COLUMN ai_tone text NOT NULL DEFAULT 'equilibrado' CHECK (ai_tone IN ('descontraido', 'equilibrado', 'formal'));
