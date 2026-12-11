'use server';
import { z } from 'zod';
import { withPlatform } from '@/server/db';
import { runAction, type ActionState } from '@/server/action';
import { requireTenant } from '@/server/auth/next';
import { changePassword } from '@/server/auth/service';
import { rateLimit } from '@/server/ratelimit';
import { passwordSchema } from '@/lib/validation';

export async function changePasswordAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(form, async () => {
    const { user } = await requireTenant();
    const d = z.object({ atual: z.string().min(1, 'Informe a senha atual.'), nova: passwordSchema, confirma: z.string() })
      .refine(v => v.nova === v.confirma, { path: ['confirma'], message: 'As senhas não são iguais.' }).parse(Object.fromEntries(form));
    await withPlatform(async tx => {
      await rateLimit(tx, `trocar-senha:${user.userId}`, 5, 900);
      await changePassword(tx, user.userId, user.sessionId, d.atual, d.nova);
    });
    return { ok: true, message: 'Senha trocada. As outras sessões abertas foram encerradas.' };
  });
}
