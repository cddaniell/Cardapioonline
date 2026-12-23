'use server';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { withPlatform } from '@/server/db';
import { rateLimit } from '@/server/ratelimit';
import { runAction, type ActionState } from '@/server/action';
import { AppError } from '@/server/errors';
import { clientIp, requireUser } from '@/server/auth/next';
import { needsTermsAcceptance, recordAcceptance } from '@/server/legal/terms';

/** Aceite dos termos por quem já tem conta (funcionário no primeiro acesso ou termos novos). */
export async function acceptTermsAction(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser();
  let ok = false;
  const state = await runAction(form, async () => {
    if (form.get('aceite') !== '1') throw new AppError('invalido', 'Marque a caixa para dizer que leu e aceita os termos e a política de privacidade.');
    if (!needsTermsAcceptance(user.termsVersion)) { ok = true; return; }
    const ip = await clientIp();
    const userAgent = (await headers()).get('user-agent');
    await withPlatform(async tx => {
      await rateLimit(tx, `aceite:${user.userId}`, 10, 3600);
      await recordAcceptance(tx, { userId: user.userId, context: user.termsVersion ? 'novo_aceite' : 'primeiro_acesso', ip, userAgent });
    });
    ok = true;
  });
  if (ok) redirect('/dashboard');
  return state;
}
