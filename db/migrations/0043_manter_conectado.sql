-- "Manter conectado": a sessão lembrada se renova sozinha a cada uso (expira só por inatividade);
-- a não lembrada dura poucas horas e o cookie some ao fechar o navegador.
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS remember boolean NOT NULL DEFAULT true;
ALTER TABLE customer_sessions ADD COLUMN IF NOT EXISTS remember boolean NOT NULL DEFAULT true;
