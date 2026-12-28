-- Conexão pelo Facebook (cadastro incorporado da Meta, com o app da NextMenu como provedor de tecnologia).
-- Aditiva: colunas novas com padrão; as contas ligadas à mão continuam como estão ('manual').
-- coexistence: o mesmo número segue no app WhatsApp Business do celular do dono e no robô.
ALTER TABLE whatsapp_accounts ADD COLUMN connection text NOT NULL DEFAULT 'manual' CHECK (connection IN ('manual', 'facebook'));
ALTER TABLE whatsapp_accounts ADD COLUMN coexistence boolean NOT NULL DEFAULT false;
ALTER TABLE whatsapp_accounts ADD COLUMN waba_id text CHECK (waba_id ~ '^[0-9]{5,30}$');
-- PIN de confirmação em duas etapas criado ao registrar um número novo na API (criptografado).
ALTER TABLE whatsapp_accounts ADD COLUMN two_step_pin_enc text;
