-- Identidade Google vinculada explicitamente por usuário autenticado.
ALTER TABLE users ADD COLUMN google_subject text UNIQUE;
