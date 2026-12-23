-- Nova marca oficial: NextMenu (O próximo nível do seu negócio.).
-- Só troca nome e cor quando ainda estão nos valores antigos; mantém e-mail e
-- WhatsApp de suporte e qualquer nome que o superadministrador já tenha mudado.
UPDATE platform_settings
SET value = value || '{"nome": "NextMenu", "corPrimaria": "#FF641C"}'::jsonb
WHERE key = 'marca'
  AND coalesce(value->>'nome', '') IN ('', 'Cardápio Online', 'Next Cardápio Online', 'Next Cardápio');
