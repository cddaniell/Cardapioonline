'use server';
import { createHash, timingSafeEqual } from 'node:crypto';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { withPlatform } from '@/server/db';
import { runAction, type ActionState } from '@/server/action';
import { AppError } from '@/server/errors';
import { audit } from '@/server/audit';
import { rateLimit } from '@/server/ratelimit';
import { clientIp, requireUser } from '@/server/auth/next';

/**
 * Ativação do primeiro superadministrador por código (PLATFORM_CLAIM_TOKEN).
 * Só funciona enquanto não existir nenhum superadmin: depois, o código perde o efeito.
 */
export async function claimAdminAction(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser();
  let ok = false;
  const state = await runAction(form, async () => {
    const code = z.string().trim().min(1, 'Informe o código.').max(200).parse(form.get('code'));
    const expected = process.env.PLATFORM_CLAIM_TOKEN ?? '';
    const ip = await clientIp();
    await withPlatform(async tx => {
      await rateLimit(tx, `ativar-admin:${ip ?? 'desconhecido'}`, 5, 900);
      const [{ n }] = await tx`SELECT count(*)::int AS n FROM users WHERE platform_role = 'superadmin'`;
      if (n > 0) throw new AppError('proibido', 'A plataforma já tem administrador. Este código não vale mais.');
      const h = (v: string) => createHash('sha256').update(v).digest();
      if (expected.length < 24 || !timingSafeEqual(h(code), h(expected))) {
        await audit(tx, { actorUserId: user.userId, action: 'plataforma.ativacao_falhou', ip });
        throw new AppError('invalido', 'Código inválido.');
      }
      await tx`UPDATE users SET platform_role = 'superadmin' WHERE id = ${user.userId}`;
      await audit(tx, { actorUserId: user.userId, action: 'plataforma.papel_concedido', targetType: 'user', targetId: user.userId, metadata: { papel: 'superadmin', via: 'código de ativação' }, ip });
    });
    ok = true;
  });
  if (ok) redirect('/admin/mfa');
  return state;
}
