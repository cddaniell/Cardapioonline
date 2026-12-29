-- Link do cardápio primeiro e retomada do cliente que parou no meio (uma vez só). Aditiva.
ALTER TABLE whatsapp_conversations ADD COLUMN last_link_at timestamptz;
ALTER TABLE whatsapp_conversations ADD COLUMN nudged_at timestamptz;
ALTER TABLE whatsapp_order_drafts ADD COLUMN followed_up_at timestamptz;
