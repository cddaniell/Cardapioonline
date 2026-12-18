-- Robô do WhatsApp com IA: a loja liga ou desliga as respostas com IA (começa desligado).
ALTER TABLE whatsapp_accounts ADD COLUMN ai_enabled boolean NOT NULL DEFAULT false;

-- Marca as respostas escritas pela IA (para o limite diário por loja e por conversa).
ALTER TABLE whatsapp_messages ADD COLUMN by_ai boolean NOT NULL DEFAULT false;
CREATE INDEX whatsapp_messages_ai_idx ON whatsapp_messages(store_id, created_at) WHERE by_ai;
