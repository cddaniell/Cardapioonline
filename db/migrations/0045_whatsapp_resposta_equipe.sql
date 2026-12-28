-- A equipe responde o cliente pelo painel, pelo número do robô. Aditiva: só colunas novas com padrão.
-- by_staff marca mensagem escrita por uma pessoa da loja (no painel ou, com coexistência, no app do celular).
ALTER TABLE whatsapp_messages ADD COLUMN by_staff boolean NOT NULL DEFAULT false;
ALTER TABLE whatsapp_outbox ADD COLUMN by_staff boolean NOT NULL DEFAULT false;
