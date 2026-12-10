import { z } from 'zod';
import { phoneSchema } from './validation';

/** Prazo que mostramos para a loja responder ao cliente (LGPD: resposta em até 15 dias). */
export const PRIVACY_DEADLINE_DAYS = 15;

export const PRIVACY_KIND = {
  acesso: 'Ver meus dados',
  exclusao: 'Apagar meus dados',
} as const;

export const PRIVACY_STATUS = {
  pendente: 'Aguardando a loja',
  atendido: 'Atendido',
  recusado: 'Recusado',
} as const;

export const privacySchema = z.object({
  kind: z.enum(['acesso', 'exclusao'], { error: 'Escolha o que você quer fazer.' }),
  name: z.string().trim().min(2, 'Informe seu nome.').max(80, 'Máximo de 80 caracteres.'),
  phone: phoneSchema.refine(p => !/^0+$/.test(p), 'Informe o telefone com DDD.'),
  message: z.string().trim().max(500, 'Máximo de 500 caracteres.').optional().default(''),
});
export type PrivacyInput = z.infer<typeof privacySchema>;

/** Dias que faltam para o prazo (negativo = atrasado). */
export function daysLeft(deadline: Date, now: Date) {
  return Math.ceil((deadline.getTime() - now.getTime()) / 86_400_000);
}
