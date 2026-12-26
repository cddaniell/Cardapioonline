'use server';
import { redirect } from 'next/navigation';
import { isPlanCode } from '@/lib/monthly-pricing';
import { headers } from 'next/headers';
import { withPlatform } from '@/server/db';
import { runAction, type ActionState } from '@/server/action';
import { AppError } from '@/server/errors';
import { rateLimit } from '@/server/ratelimit';
import { audit } from '@/server/audit';
import { sendMail, appUrl, emailConfirmationRequired, emailDeliveryActive } from '@/server/mailer';
import { ownerReset, verifyEmail as verifyEmailMail } from '@/server/mail/templates';
import { recordError } from '@/server/monitoring';
import { checkCredentials, consumeToken, createSession, issueToken, registerUser, resetPassword, revokeSession } from '@/server/auth/service';
import { clearSessionCookie, clientIp, currentUser, setSessionCookie } from '@/server/auth/next';
import { googleOwnerSchema, loginSchema, passwordSchema, signupSchema } from '@/lib/validation';
import { cookies } from 'next/headers';
import { openPending, pendingCookie } from '@/server/auth/google';
import { createGoogleOwner } from '@/server/auth/google-accounts';
import { z } from 'zod';

/** Envia o link de confirmação. Não lança: devolve o resultado para a tela explicar o que houve. */
async function sendVerification(userId: string, email: string): Promise<'enviado' | 'desligado' | 'falhou'> {
  if (!emailConfirmationRequired()) return 'desligado';
  try {
    const token = await withPlatform(tx => issueToken(tx, userId, 'verificar_email', 60 * 24));
    await sendMail({ to: email, ...(await verifyEmailMail(`${appUrl()}/verificar-email/${token}`)) });
    return 'enviado';
  } catch (e) {
    await recordError(e, { source: 'mailer', route: 'verificacao_email' });
    return 'falhou';
  }
}

export async function signupAction(_: ActionState, form: FormData): Promise<ActionState> {
  let ok = false;
  const result = { mail: 'desligado' as Awaited<ReturnType<typeof sendVerification>> };
  const state = await runAction(form, async () => {
    const data = signupSchema.parse(Object.fromEntries(form));
    const ip = await clientIp();
    const ua = (await headers()).get('user-agent');
    const { userId, token } = await withPlatform(async tx => {
      await rateLimit(tx, `cadastro:${ip ?? 'desconhecido'}`, 10, 3600);
      const userId = await registerUser(tx, data, { ip, userAgent: ua });
      return { userId, token: await createSession(tx, userId, ua) };
    });
    await setSessionCookie(token);
    result.mail = await sendVerification(userId, data.email);
    ok = true;
  });
  if (ok) {
    // O plano escolhido na página de preços segue até a tela de assinatura.
    const plano = String(form.get('plano') ?? '');
    const q = new URLSearchParams();
    if (result.mail === 'falhou') q.set('email', 'falhou');
    if (isPlanCode(plano)) q.set('plano', plano);
    redirect(q.size ? `/onboarding?${q}` : '/onboarding');
  }
  return state;
}

export async function loginAction(_: ActionState, form: FormData): Promise<ActionState> {
  let target: string | null = null;
  const state = await runAction(form, async () => {
    const { email, password } = loginSchema.parse(Object.fromEntries(form));
    const remember = form.get('lembrar') === 'on';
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
      const token = await createSession(tx, userId, ua, remember);
      await audit(tx, { actorUserId: userId, action: 'usuario.login', ip });
      const [u] = await tx`SELECT platform_role FROM users WHERE id = ${userId}`;
      return { token, admin: !!u.platform_role };
    });
    if (!result) throw new AppError('nao_autenticado', 'E-mail ou senha incorretos.');
    await setSessionCookie(result.token, remember);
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
    if (!emailDeliveryActive()) throw new AppError('recurso_indisponivel', 'A recuperação de senha por e-mail ainda não está disponível. Fale com o suporte da plataforma.');
    const ip = await clientIp();
    const target = await withPlatform(async tx => {
      await rateLimit(tx, `reset:${ip ?? 'desconhecido'}`, 5, 900);
      await rateLimit(tx, `reset:email:${email}`, 3, 3600);
      const [u] = await tx`SELECT id FROM users WHERE email = ${email} AND status = 'ativo'`;
      return u ? { id: u.id as string, token: await issueToken(tx, u.id, 'redefinir_senha', 30) } : null;
    });
    // Falha de envio fica no monitoramento, mas a resposta é a mesma: mostrar o erro revelaria que a conta existe.
    if (target) await ownerReset(`${appUrl()}/redefinir-senha/${target.token}`).then(m => sendMail({ to: email, ...m }))
      .catch(e => recordError(e, { source: 'mailer', route: 'redefinir_senha' }));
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
  if (!emailConfirmationRequired()) return { message: 'A confirmação de e-mail não é necessária por enquanto.' };
  try {
    await withPlatform(tx => rateLimit(tx, `verificacao:${user.userId}`, 3, 3600));
  } catch (e) {
    return { error: e instanceof AppError ? e.message : 'Não foi possível enviar agora.' };
  }
  const r = await sendVerification(user.userId, user.email);
  return r === 'enviado'
    ? { message: `Enviamos um novo link para ${user.email}. Veja também a caixa de spam.` }
    : { error: 'Não conseguimos enviar o e-mail agora. Tente de novo em alguns minutos.' };
}

/** Completa o cadastro do dono que entrou com Google (e-mail já confirmado pelo Google). */
export async function googleOwnerSignupAction(_: ActionState, form: FormData): Promise<ActionState> {
  let ok = false;
  const state = await runAction(form, async () => {
    const jar = await cookies();
    const g = openPending(jar.get(pendingCookie)?.value, 'loja');
    if (!g) throw new AppError('invalido', 'O tempo para completar o cadastro acabou. Toque em "Continuar com Google" de novo.');
    const data = googleOwnerSchema.parse(Object.fromEntries(form));
    const ip = await clientIp();
    const ua = (await headers()).get('user-agent');
    const token = await withPlatform(async tx => {
      await rateLimit(tx, `cadastro:${ip ?? 'desconhecido'}`, 10, 3600);
      const id = await createGoogleOwner(tx, g, data, { ip, userAgent: ua });
      return createSession(tx, id, ua);
    });
    jar.delete(pendingCookie);
    await setSessionCookie(token);
    ok = true;
  });
  if (ok) redirect('/onboarding');
  return state;
}
