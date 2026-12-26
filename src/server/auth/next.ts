import 'server-only';
import { pickClientIp, proxyHops } from '@/lib/client-ip';
import { cache } from 'react';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { withPlatform } from '../db';
import { findSession, REMEMBER_COOKIE_DAYS, type SessionUser } from './service';
import { listMemberships, loadSupportAccess, loadTenantAccess, type TenantAccess } from '../authz/access';
import { needsTermsAcceptance } from '../legal/terms';

const isProd = process.env.NODE_ENV === 'production';
/** Prefixo __Host- exige HTTPS, path=/ e nenhum domínio: o cookie não vaza para subdomínios. */
export const SESSION_COOKIE = isProd ? '__Host-sid' : 'sid';

/** Lembrado: cookie de longa duração (o banco decide o vencimento). Sem lembrar: some ao fechar o navegador. */
export async function setSessionCookie(token: string, remember = true) {
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true, secure: isProd, sameSite: 'lax', path: '/', ...(remember ? { maxAge: REMEMBER_COOKIE_DAYS * 86_400 } : {}),
  });
}

export async function clearSessionCookie() {
  (await cookies()).delete(SESSION_COOKIE);
}

export async function clientIp(): Promise<string | null> {
  const h = await headers();
  return pickClientIp(h.get('x-forwarded-for'), h.get('x-real-ip'), proxyHops());
}

export const currentUser = cache(async (): Promise<SessionUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token || token.length > 100) return null;
  return withPlatform(tx => findSession(tx, token));
});

export async function requireUser(): Promise<SessionUser> {
  const user = await currentUser();
  if (!user) redirect('/login');
  return user;
}

/**
 * Usuário logado que já aceitou a versão atual dos termos. Quem não aceitou (funcionário no
 * primeiro acesso, ou termos novos) vai para /aceitar-termos antes de usar o painel.
 * O superadministrador em modo suporte não é barrado (age como plataforma, não como a loja).
 */
export async function requireAcceptedUser(): Promise<SessionUser> {
  const user = await requireUser();
  if (!user.support && needsTermsAcceptance(user.termsVersion)) redirect('/aceitar-termos');
  return user;
}

export interface TenantContext { user: SessionUser; access: TenantAccess; memberships: Awaited<ReturnType<typeof listMemberships>> }

/**
 * Determina o tenant pela sessão (active_tenant_id) e valida o vínculo no banco a cada requisição.
 * Nunca aceita tenant_id vindo do navegador.
 */
export const requireTenant = cache(async (): Promise<TenantContext> => {
  const user = await requireAcceptedUser();
  const result = await withPlatform(async tx => {
    // Modo suporte: só superadmin com MFA nesta sessão e dentro do prazo.
    if (user.support && user.platformRole === 'superadmin' && user.mfaVerified) {
      const access = await loadSupportAccess(tx, user.support.tenantId, user.support);
      if (access) return { memberships: [{ tenant_id: access.tenantId, tenant_name: access.tenantName, role_name: access.roleName, status: access.tenantStatus }], access };
    }
    const memberships = await listMemberships(tx, user.userId);
    const tenantId = memberships.some(m => m.tenant_id === user.activeTenantId) ? user.activeTenantId : memberships[0]?.tenant_id;
    if (!tenantId) return { memberships, access: null };
    if (tenantId !== user.activeTenantId) await tx`UPDATE sessions SET active_tenant_id = ${tenantId} WHERE id = ${user.sessionId}`;
    return { memberships, access: await loadTenantAccess(tx, user.userId, tenantId) };
  });
  if (!result.access) redirect('/onboarding');
  return { user, access: result.access, memberships: result.memberships };
});

/** Superadministrador ou suporte com MFA verificado nesta sessão. */
export async function requirePlatformAdmin(roles: ('superadmin' | 'suporte')[] = ['superadmin']): Promise<SessionUser> {
  const user = await requireUser();
  if (!user.platformRole || !roles.includes(user.platformRole)) redirect('/dashboard');
  if (!user.mfaVerified) redirect('/admin/mfa');
  return user;
}
