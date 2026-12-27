'use server';
import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import { after } from 'next/server';
import { z } from 'zod';
import { withPlatform } from '@/server/db';
import { runAction, type ActionState } from '@/server/action';
import { AppError } from '@/server/errors';
import { rateLimit } from '@/server/ratelimit';
import { clientIp } from '@/server/auth/next';
import { appUrl, emailDeliveryActive, sendMail } from '@/server/mailer';
import { recordError } from '@/server/monitoring';
import { customerReset, customerWelcome } from '@/server/mail/templates';
import {
  checkCustomerCredentials, createCustomerSession, deleteCustomerAccount, issueCustomerReset, recordCustomerAcceptance,
  registerCustomer, resetCustomerPassword, revokeCustomerSession,
} from '@/server/customers/account';
import { clearCustomerCookie, currentCustomer, setCustomerCookie } from '@/server/customers/next';
import { customerSignupSchema, googleCustomerSchema, loginSchema, passwordSchema } from '@/lib/validation';
import { cookies } from 'next/headers';
import { openPending, pendingCookie } from '@/server/auth/google';
import { createGoogleCustomer } from '@/server/auth/google-accounts';
import { safeReturnPath } from '@/lib/legal';

const back = (form: FormData) => safeReturnPath(form.get('voltar'));

export async function customerSignupAction(_: ActionState, form: FormData): Promise<ActionState> {
  let target: string | null = null;
  const state = await runAction(form, async () => {
    const data = customerSignupSchema.parse(Object.fromEntries(form));
    const ip = await clientIp();
    const ua = (await headers()).get('user-agent');
    const token = await withPlatform(async tx => {
      await rateLimit(tx, `cliente:cadastro:${ip ?? 'desconhecido'}`, 8, 3600);
      const id = await registerCustomer(tx, data, { ip, userAgent: ua });
      return createCustomerSession(tx, id, ua);
    });
    await setCustomerCookie(token);
    // Boas-vindas por e-mail depois da resposta (não atrasa o pedido). Também avisa se a conta foi criada por outra pessoa.
    if (emailDeliveryActive()) {
      const { email, name } = data;
      after(() => customerWelcome(name, `${appUrl()}/conta`).then(m => sendMail({ to: email, ...m })).catch(e => recordError(e, { source: 'mailer', route: 'cliente_boas_vindas' })));
    }
    target = back(form);
  });
  if (target) redirect(target);
  return state;
}

export async function customerLoginAction(_: ActionState, form: FormData): Promise<ActionState> {
  let target: string | null = null;
  const state = await runAction(form, async () => {
    const { email, password } = loginSchema.parse(Object.fromEntries(form));
    const remember = form.get('lembrar') === 'on';
    const ip = await clientIp();
    const ua = (await headers()).get('user-agent');
    await withPlatform(async tx => {
      await rateLimit(tx, `cliente:login:email:${email}`, 8, 900);
      await rateLimit(tx, `cliente:login:ip:${ip ?? 'desconhecido'}`, 30, 900);
    });
    const token = await withPlatform(async tx => {
      const id = await checkCustomerCredentials(tx, email, password);
      return id ? createCustomerSession(tx, id, ua, remember) : null;
    });
    if (!token) throw new AppError('nao_autenticado', 'E-mail ou senha incorretos.');
    await setCustomerCookie(token, remember);
    target = back(form);
  });
  if (target) redirect(target);
  return state;
}

export async function customerLogoutAction(form: FormData) {
  const c = await currentCustomer();
  if (c) await withPlatform(tx => revokeCustomerSession(tx, c.sessionId));
  await clearCustomerCookie();
  redirect(back(form) === '/conta' ? '/conta/entrar' : back(form));
}

export async function customerAcceptTermsAction(_: ActionState, form: FormData): Promise<ActionState> {
  let target: string | null = null;
  const state = await runAction(form, async () => {
    const c = await currentCustomer();
    if (!c) throw new AppError('nao_autenticado', 'Entre na sua conta de novo.');
    if (form.get('aceite') !== '1') throw new AppError('invalido', 'Marque a caixa para aceitar os termos do cliente e a política de privacidade.');
    const ip = await clientIp();
    const ua = (await headers()).get('user-agent');
    await withPlatform(async tx => {
      await rateLimit(tx, `cliente:aceite:${c.accountId}`, 10, 3600);
      await recordCustomerAcceptance(tx, c.accountId, 'novo_aceite', { ip, userAgent: ua });
    });
    target = back(form);
  });
  if (target) redirect(target);
  return state;
}

export async function customerResetRequestAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(form, async () => {
    const email = z.string().trim().toLowerCase().email('E-mail inválido.').parse(form.get('email'));
    if (!emailDeliveryActive()) throw new AppError('recurso_indisponivel', 'A recuperação de senha por e-mail ainda não está disponível. Fale com a loja ou crie outra conta.');
    const ip = await clientIp();
    const token = await withPlatform(async tx => {
      await rateLimit(tx, `cliente:reset:${ip ?? 'desconhecido'}`, 5, 900);
      await rateLimit(tx, `cliente:reset:email:${email}`, 3, 3600);
      return issueCustomerReset(tx, email);
    });
    if (token) await customerReset(`${appUrl()}/conta/redefinir-senha/${token}`).then(m => sendMail({ to: email, ...m }))
      .catch(e => recordError(e, { source: 'mailer', route: 'cliente_redefinir_senha' }));
    // Mesma resposta com e sem conta: não revela quais e-mails estão cadastrados.
    return { message: 'Se houver uma conta com este e-mail, enviamos um link para criar uma nova senha.' };
  });
}

export async function customerResetAction(_: ActionState, form: FormData): Promise<ActionState> {
  let ok = false;
  const state = await runAction(form, async () => {
    const d = z.object({ token: z.string().min(20).max(100), password: passwordSchema, passwordConfirm: z.string() })
      .refine(x => x.password === x.passwordConfirm, { path: ['passwordConfirm'], message: 'As senhas não conferem.' })
      .parse(Object.fromEntries(form));
    await withPlatform(tx => resetCustomerPassword(tx, d.token, d.password));
    ok = true;
  });
  if (ok) redirect('/conta/entrar?senha=redefinida');
  return state;
}

export async function customerDeleteAction(_: ActionState, form: FormData): Promise<ActionState> {
  let ok = false;
  const state = await runAction(form, async () => {
    const c = await currentCustomer();
    if (!c) throw new AppError('nao_autenticado', 'Entre na sua conta de novo.');
    if (String(form.get('confirmar') ?? '').trim().toUpperCase() !== 'EXCLUIR') throw new AppError('invalido', 'Digite EXCLUIR para confirmar.');
    const ip = await clientIp();
    await withPlatform(async tx => {
      await rateLimit(tx, `cliente:excluir:${c.accountId}`, 5, 3600);
      await deleteCustomerAccount(tx, c.accountId, String(form.get('senha') ?? ''), ip);
    });
    await clearCustomerCookie();
    ok = true;
  });
  if (ok) redirect('/conta/entrar?conta=excluida');
  return state;
}

/** Completa a conta do cliente que entrou com Google: falta o WhatsApp e o aceite dos termos. */
export async function googleCustomerSignupAction(_: ActionState, form: FormData): Promise<ActionState> {
  let target: string | null = null;
  const state = await runAction(form, async () => {
    const jar = await cookies();
    const g = openPending(jar.get(pendingCookie)?.value, 'cliente');
    if (!g) throw new AppError('invalido', 'O tempo para completar a conta acabou. Toque em "Continuar com Google" de novo.');
    const data = googleCustomerSchema.parse(Object.fromEntries(form));
    const ip = await clientIp();
    const ua = (await headers()).get('user-agent');
    const token = await withPlatform(async tx => {
      await rateLimit(tx, `cliente:cadastro:${ip ?? 'desconhecido'}`, 8, 3600);
      const id = await createGoogleCustomer(tx, g, data, { ip, userAgent: ua });
      return createCustomerSession(tx, id, ua);
    });
    jar.delete(pendingCookie);
    await setCustomerCookie(token);
    if (emailDeliveryActive()) {
      const { name } = data; const email = g.email;
      after(() => customerWelcome(name, `${appUrl()}/conta`).then(m => sendMail({ to: email, ...m })).catch(e => recordError(e, { source: 'mailer', route: 'cliente_boas_vindas' })));
    }
    target = safeReturnPath(g.back);
  });
  if (target) redirect(target);
  return state;
}
