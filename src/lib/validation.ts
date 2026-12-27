import { z } from 'zod';
import { slugProblem } from './slug';

const digits = (min: number, max: number, msg: string) =>
  z.string().transform(v => v.replace(/\D/g, '')).refine(v => v.length >= min && v.length <= max, msg);

export const phoneSchema = digits(10, 13, 'Informe o telefone com DDD.');

export const passwordSchema = z.string()
  .min(10, 'A senha precisa de pelo menos 10 caracteres.')
  .max(200, 'Senha muito longa.')
  .refine(v => /[a-zA-Z]/.test(v) && /\d/.test(v), 'Use letras e números na senha.');

export const signupSchema = z.object({
  fullName: z.string().trim().min(2, 'Informe seu nome completo.').max(120),
  email: z.string().trim().toLowerCase().email('E-mail inválido.').max(254),
  phone: phoneSchema,
  whatsapp: phoneSchema,
  password: passwordSchema,
  passwordConfirm: z.string(),
  acceptTerms: z.literal('on', { error: 'É preciso aceitar os termos de uso e a política de privacidade.' }),
}).refine(d => d.password === d.passwordConfirm, { path: ['passwordConfirm'], message: 'As senhas não conferem.' });

/** Cadastro pelo Google: e-mail e senha vêm do Google; falta o resto e o aceite. */
export const googleOwnerSchema = z.object({
  fullName: z.string().trim().min(2, 'Informe seu nome completo.').max(120),
  phone: phoneSchema,
  whatsapp: phoneSchema,
  acceptTerms: z.literal('on', { error: 'É preciso aceitar os termos de uso e a política de privacidade.' }),
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('E-mail inválido.'),
  password: z.string().min(1, 'Informe a senha.').max(200),
});

/** Conta do cliente final (quem faz pedido). */
export const customerSignupSchema = z.object({
  name: z.string().trim().min(2, 'Informe seu nome.').max(80),
  email: z.string().trim().toLowerCase().email('E-mail inválido.').max(254),
  phone: phoneSchema,
  password: passwordSchema,
  passwordConfirm: z.string(),
  aceite: z.literal('1', { error: 'Para criar a conta, marque que tem 18 anos ou mais e aceita os termos do cliente e a política de privacidade.' }),
}).refine(d => d.password === d.passwordConfirm, { path: ['passwordConfirm'], message: 'As senhas não conferem.' });

export const googleCustomerSchema = z.object({
  name: z.string().trim().min(2, 'Informe seu nome.').max(80),
  phone: phoneSchema,
  aceite: z.literal('1', { error: 'Para criar a conta, marque que tem 18 anos ou mais e aceita os termos do cliente e a política de privacidade.' }),
});

export const SEGMENTS = ['Lanchonete', 'Pizzaria', 'Hamburgueria', 'Restaurante', 'Açaíteria', 'Sorveteria', 'Padaria', 'Cafeteria', 'Distribuidora de bebidas', 'Food truck', 'Marmitaria', 'Outro'] as const;

export const storeSchema = z.object({
  name: z.string().trim().min(2, 'Informe o nome fantasia.').max(120),
  slug: z.string().trim().toLowerCase().superRefine((v, ctx) => {
    const p = slugProblem(v);
    if (p) ctx.addIssue({ code: 'custom', message: p });
  }),
  segment: z.enum(SEGMENTS, { error: 'Escolha o segmento.' }),
  whatsapp: phoneSchema,
});

export type FieldErrors = Record<string, string>;
export function fieldErrors(error: z.ZodError): FieldErrors {
  const out: FieldErrors = {};
  for (const issue of error.issues) out[String(issue.path[0] ?? 'form')] ??= issue.message;
  return out;
}
