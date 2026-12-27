-- Login com Google também para o cliente final (conta de quem pede). Mesma regra dos donos:
-- o identificador do Google (sub) é único e só se liga a uma conta.
ALTER TABLE customer_accounts ADD COLUMN IF NOT EXISTS google_subject text UNIQUE;
