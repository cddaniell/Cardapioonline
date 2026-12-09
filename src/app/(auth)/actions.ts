'use server';
import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import { withPlatform } from '@/server/db';
import { runAction, type ActionState } from '@/server/action';
import { AppError } from '@/server/errors';
import { rateLimit } from '@/server/ratelimit';
import { audit } from '@/server/audit';
import { sendMail, appUrl } from '@/server/mailer';
import { checkCredentials, consumeToken, createSession, issueToken, registerUser, resetPassword, revokeSession } from '@/server/auth/service';
import { clearSessionCookie, clientIp, currentUser, setSessionCookie } from '@/server/auth/next';
import { loginSchema, passwordSchema, signupSchema } from '@/lib/validation';
import { z } from 'zod';

async function sendVerification(userId: string, email: string) {
  const token = await withPlatform(tx => issueToken(tx, userId, 'verificar_email', 60 * 24));
  await sendMail({ to: email, subject: 'Confirme seu e-mail', text: `Para confirmar seu e-mail, abra:\n${appUrl()}/verificar-email/${token}\n\nO link vale por 24 horas.` });
}

export async function signupAction(_: ActionState, form: FormData): Promise<ActionState> {
  let ok = false;
  const state = await runAction(form, async () => {
    const data = signupSchema.parse(Object.fromEntries(form));
    const ip = await clientIp();
    const ua = (await headers()).get('user-agent');
    const { userId, token } = await withPlatform(async tx => {
      await rateLimit(tx, `cadastro:${ip ?? 'desconhecido'}`, 10, 3600);
      const userId = await registerUser(tx, data);
      return { userId, token: await createSession(tx, userId, ua) };
    });
    await setSessionCookie(token);
    await sendVerification(userId, data.email).catch(e => console.error('[mailer]', e.message));
    ok = true;
  });
  if (ok) redirect('/onboarding');
  return state;
}

export async function loginAction(_: ActionState, form: FormData): Promise<ActionState> {
  let target: string | null = null;
  const state = await runAction(form, async () => {
    const { email, password } = loginSchema.parse(Object.fromEntries(form));
    const ip = await clientIp();
    const ua = (await headers()).get('user-agent');
    // Limites por e-mail e por IP: evita força bruta sem bloquear a conta de forma permanente.
    await withPlatform(async tx => {
      await rateLimit(tx, `login:email:${email}`, 8, 900);
      await rateLimit(tx, `login:ip:${ip ?? 'desconhecido'}`, 30, 900);
    });
    const result = await withPlatform(async tx => {
      const userId = await checkCredentials(tx, email, password);
      if (!userId) return null;
      const token = await createSession(tx, userId, ua);
      await audit(tx, { actorUserId: userId, action: 'usuario.login', ip });
      const [u] = await tx`SELECT platform_role FROM users WHERE id = ${userId}`;
      return { token, admin: !!u.platform_role };
    });
    if (!result) throw new AppError('nao_autenticado', 'E-mail ou senha incorretos.');
    await setSessionCookie(result.token);
    const next = String(form.get('next') ?? '');
    target = next.startsWith('/') && !next.startsWith('//') ? next : result.admin ? '/admin' : '/dashboard';
  });
  if (target) redirect(target);
  return state;
}

export async function logoutAction() {
  const user = await currentUser();
  if (user) await withPlatform(tx => revokeSession(tx, user.sessionId));
  await clearSessionCookie();
  redirect('/login');
}

export async function requestResetAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(form, async () => {
    const email = z.string().trim().toLowerCase().email('E-mail inválido.').parse(form.get('email'));
    const ip = await clientIp();
    const target = await withPlatform(async tx => {
      await rateLimit(tx, `reset:${ip ?? 'desconhecido'}`, 5, 900);
      await rateLimit(tx, `reset:email:${email}`, 3, 3600);
      const [u] = await tx`SELECT id FROM users WHERE email = ${email} AND status = 'ativo'`;
      return u ? { id: u.id as string, token: await issueToken(tx, u.id, 'redefinir_senha', 30) } : null;
    });
    if (target) await sendMail({ to: email, subject: 'Redefinição de senha', text: `Para criar uma nova senha, abra:\n${appUrl()}/redefinir-senha/${target.token}\n\nO link vale por 30 minutos. Se você não pediu, ignore este e-mail.` });
    // Mesma resposta com e sem conta: não revela quais e-mails estão cadastrados.
    return { message: 'Se houver uma conta com este e-mail, enviamos um link para redefinir a senha.' };
  });
}

export async function resetPasswordAction(_: ActionState, form: FormData): Promise<ActionState> {
  let ok = false;
  const state = await runAction(form, async () => {
    const data = z.object({ token: z.string().min(20).max(100), password: passwordSchema, passwordConfirm: z.string() })
      .refine(d => d.password === d.passwordConfirm, { path: ['passwordConfirm'], message: 'As senhas não conferem.' })
      .parse(Object.fromEntries(form));
    await withPlatform(tx => resetPassword(tx, data.token, data.password));
    ok = true;
  });
  if (ok) redirect('/login?senha=redefinida');
  return state;
}

export async function verifyEmail(token: string): Promise<boolean> {
  if (token.length > 100) return false;
  return withPlatform(async tx => {
    const userId = await consumeToken(tx, token, 'verificar_email');
    if (!userId) return false;
    await tx`UPDATE users SET email_verified_at = coalesce(email_verified_at, now()) WHERE id = ${userId}`;
    await audit(tx, { actorUserId: userId, action: 'usuario.email_verificado' });
    return true;
  });
}

export async function resendVerificationAction(): Promise<ActionState> {
  const user = await currentUser();
  if (!user || user.emailVerified) return { message: 'Seu e-mail já está confirmado.' };
  try {
    await withPlatform(tx => rateLimit(tx, `verificacao:${user.userId}`, 3, 3600));
    await sendVerification(user.userId, user.email);
    return { message: 'Enviamos um novo link de confirmação.' };
  } catch (e) {
    return { error: e instanceof AppError ? e.message : 'Não foi possível enviar agora.' };
  }
}
