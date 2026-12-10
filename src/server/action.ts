import 'server-only';
import { ZodError } from 'zod';
import { AppError } from './errors';
import { fieldErrors, type FieldErrors } from '@/lib/validation';
import { recordError } from './monitoring';

export type ActionState = { ok?: boolean; message?: string; error?: string; fields?: FieldErrors; values?: Record<string, string> } | undefined;

/** Converte erros de negócio e validação em estado de formulário. Erros inesperados viram mensagem genérica. */
export async function runAction(form: FormData, fn: () => Promise<ActionState | void>): Promise<ActionState> {
  const values = Object.fromEntries([...form.entries()].filter(([k, v]) => typeof v === 'string' && !/senha|password|code|key|token|secret/i.test(k)).map(([k, v]) => [k, String(v)]));
  try {
    return (await fn()) ?? { ok: true };
  } catch (err) {
    if (err instanceof ZodError) return { fields: fieldErrors(err), values, error: 'Revise os campos destacados.' };
    if (err instanceof AppError) return { error: err.message, values };
    if (isNextControlFlow(err)) throw err;
    await recordError(err, { source: 'acao' });
    return { error: 'Não foi possível concluir. Tente de novo em instantes.', values };
  }
}

function isNextControlFlow(err: unknown) {
  const d = (err as { digest?: string })?.digest;
  return typeof d === 'string' && (d.startsWith('NEXT_REDIRECT') || d === 'NEXT_NOT_FOUND' || d.startsWith('NEXT_HTTP_ERROR'));
}
