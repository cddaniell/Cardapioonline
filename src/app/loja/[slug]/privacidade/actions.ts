'use server';
import { ZodError } from 'zod';
import { withPlatform } from '@/server/db';
import { AppError } from '@/server/errors';
import { clientIp } from '@/server/auth/next';
import { recordError } from '@/server/monitoring';
import { submitPrivacyRequest } from '@/server/privacy/requests';
import { privacySchema } from '@/lib/privacy';
import { fieldErrors } from '@/lib/validation';

export type PrivacyState = { ok: true; protocol: string } | { ok: false; error: string; fields?: Record<string, string>; values?: Record<string, string> } | undefined;

/** Formulário público. A loja vem do slug da página; o telefone e o nome são do próprio cliente. */
export async function submitPrivacyAction(slug: string, _: PrivacyState, form: FormData): Promise<PrivacyState> {
  const values = Object.fromEntries([...form.entries()].map(([k, v]) => [k, String(v)]));
  try {
    const d = privacySchema.parse(values);
    const ip = await clientIp();
    const r = await withPlatform(tx => submitPrivacyRequest(tx, slug, d, { ip }));
    return { ok: true, protocol: r.protocol };
  } catch (err) {
    if (err instanceof ZodError) return { ok: false, error: 'Revise os campos destacados.', fields: fieldErrors(err), values };
    if (err instanceof AppError) return { ok: false, error: err.message, values };
    await recordError(err, { source: 'acao', route: '/loja/[slug]/privacidade' });
    return { ok: false, error: 'Não foi possível enviar agora. Tente de novo em instantes.', values };
  }
}
