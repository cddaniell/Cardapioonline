'use server';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { withPlatform } from '@/server/db';
import { runAction, type ActionState } from '@/server/action';
import { AppError } from '@/server/errors';
import { audit } from '@/server/audit';
import { rateLimit } from '@/server/ratelimit';
import { decrypt, encrypt } from '@/server/crypto';
import { newTotpSecret, verifyTotp } from '@/server/auth/totp';
import { clientIp, requireUser } from '@/server/auth/next';

/** Gera (ou reaproveita) o segredo pendente de um administrador sem MFA ativo. */
export async function pendingSecret(userId: string): Promise<string> {
  return withPlatform(async tx => {
    const [u] = await tx`SELECT mfa_secret, mfa_enabled_at FROM users WHERE id = ${userId}`;
    if (u.mfa_enabled_at) throw new AppError('conflito', 'MFA já está ativo.');
    if (u.mfa_secret) return decrypt(u.mfa_secret);
    const secret = newTotpSecret();
    await tx`UPDATE users SET mfa_secret = ${encrypt(secret)} WHERE id = ${userId}`;
    return secret;
  });
}

export async function verifyMfaAction(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser();
  if (!user.platformRole) redirect('/dashboard');
  let ok = false;
  const state = await runAction(form, async () => {
    const code = z.string().trim().regex(/^\d{6}$/, 'Digite os 6 números do aplicativo.').parse(form.get('code'));
    const ip = await clientIp();
    await withPlatform(async tx => {
      await rateLimit(tx, `mfa:${user.userId}`, 5, 300);
      const [u] = await tx`SELECT mfa_secret, mfa_enabled_at FROM users WHERE id = ${user.userId}`;
      if (!u.mfa_secret || !verifyTotp(decrypt(u.mfa_secret), code)) {
        await audit(tx, { actorUserId: user.userId, action: 'admin.mfa_falhou', ip });
        throw new AppError('invalido', 'Código incorreto. Confira o horário do celular e tente de novo.');
      }
      if (!u.mfa_enabled_at) await tx`UPDATE users SET mfa_enabled_at = now() WHERE id = ${user.userId}`;
      await tx`UPDATE sessions SET mfa_verified = true WHERE id = ${user.sessionId}`;
      await audit(tx, { actorUserId: user.userId, action: u.mfa_enabled_at ? 'admin.mfa_verificado' : 'admin.mfa_ativado', ip });
    });
    ok = true;
  });
  if (ok) redirect('/admin');
  return state;
}
