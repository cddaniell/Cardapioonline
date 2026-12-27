import type { Tx } from '../db';
import { AppError } from '../errors';
import { audit } from '../audit';
import { DUMMY_HASH, hashPassword, verifyPassword } from './password';
import { hashToken, newToken } from './tokens';

/** Sessão do administrador da plataforma: prazo fixo, não se renova (painel sensível). */
export const SESSION_DAYS = 14;
/** "Manter conectado" na loja: vale por 60 dias sem uso e se renova a cada acesso. */
export const REMEMBER_DAYS = 60;
/** Sem "manter conectado": poucas horas, e o cookie some ao fechar o navegador. */
export const SHORT_SESSION_HOURS = 12;
/** O cookie lembrado vive o máximo que os navegadores aceitam; quem manda no prazo é o banco. */
export const REMEMBER_COOKIE_DAYS = 400;
export { TERMS_VERSION } from '@/lib/legal';
import { recordAcceptance } from '../legal/terms';

export interface SessionUser {
  sessionId: string;
  userId: string;
  fullName: string;
  email: string;
  emailVerified: boolean;
  platformRole: 'superadmin' | 'suporte' | null;
  mfaEnabled: boolean;
  mfaVerified: boolean;
  /** Versão dos termos que o usuário aceitou (null: ainda não aceitou). */
  termsVersion: string | null;
  activeTenantId: string | null;
  /** Modo suporte: superadmin agindo no painel de um estabelecimento (até `until`). */
  support: { tenantId: string; until: Date; reason: string } | null;
}

export async function registerUser(tx: Tx, input: { fullName: string; email: string; phone: string; whatsapp: string; password: string }, proof: { ip?: string | null; userAgent?: string | null } = {}) {
  const [exists] = await tx`SELECT 1 FROM users WHERE email = ${input.email}`;
  if (exists) throw new AppError('conflito', 'Já existe uma conta com este e-mail. Entre ou recupere a senha.');
  const [user] = await tx<{ id: string }[]>`
    INSERT INTO users(full_name, email, phone, whatsapp, password_hash)
    VALUES (${input.fullName}, ${input.email}, ${input.phone}, ${input.whatsapp}, ${await hashPassword(input.password)})
    RETURNING id`;
  await audit(tx, { actorUserId: user.id, action: 'usuario.cadastrado', targetType: 'user', targetId: user.id, ip: proof.ip });
  // A conta só nasce com o aceite dos termos (caixa obrigatória no cadastro), gravado como prova.
  await recordAcceptance(tx, { userId: user.id, context: 'cadastro', ip: proof.ip, userAgent: proof.userAgent });
  return user.id;
}

/** Retorna o id do usuário ou null. Mesmo custo de tempo com e sem conta (evita enumeração). */
export async function checkCredentials(tx: Tx, email: string, password: string): Promise<string | null> {
  const [u] = await tx<{ id: string; password_hash: string; status: string }[]>`SELECT id, password_hash, status FROM users WHERE email = ${email}`;
  const ok = await verifyPassword(password, u?.password_hash ?? DUMMY_HASH);
  if (!u || !ok) return null;
  if (u.status !== 'ativo') throw new AppError('proibido', 'Esta conta está bloqueada. Fale com o suporte.');
  return u.id;
}

export async function createSession(tx: Tx, userId: string, userAgent?: string | null, remember = true) {
  const { token, hash } = newToken();
  const [m] = await tx`SELECT tenant_id FROM tenant_memberships WHERE user_id = ${userId} AND status = 'ativo' ORDER BY created_at LIMIT 1`;
  const [u] = await tx`SELECT platform_role FROM users WHERE id = ${userId}`;
  // Administrador da plataforma nunca ganha sessão longa que se renova.
  const keep = remember && !u?.platform_role;
  const ttl = !remember ? `${SHORT_SESSION_HOURS} hours` : keep ? `${REMEMBER_DAYS} days` : `${SESSION_DAYS} days`;
  await tx`
    INSERT INTO sessions(user_id, token_hash, active_tenant_id, user_agent, expires_at, remember)
    VALUES (${userId}, ${hash}, ${m?.tenant_id ?? null}, ${userAgent?.slice(0, 200) ?? null}, now() + ${ttl}::interval, ${keep})`;
  return token;
}

export async function findSession(tx: Tx, token: string): Promise<SessionUser | null> {
  const [s] = await tx`
    SELECT s.id, s.mfa_verified, s.active_tenant_id, s.last_seen_at, s.remember, s.support_tenant_id, s.support_until, s.support_reason, u.id AS user_id, u.full_name, u.email,
           u.email_verified_at, u.platform_role, u.mfa_enabled_at, u.terms_version
    FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ${hashToken(token)} AND s.revoked_at IS NULL AND s.expires_at > now() AND u.status = 'ativo'`;
  if (!s) return null;
  // A cada uso (no máximo uma escrita a cada 5 min): marca o acesso e, se lembrada, empurra o vencimento.
  if (Date.now() - new Date(s.last_seen_at).getTime() > 5 * 60_000) {
    await tx`UPDATE sessions SET last_seen_at = now(),
      expires_at = CASE WHEN remember AND ${!s.platform_role} THEN greatest(expires_at, now() + ${REMEMBER_DAYS + ' days'}::interval) ELSE expires_at END
      WHERE id = ${s.id}`;
  }
  return {
    sessionId: s.id, userId: s.user_id, fullName: s.full_name, email: s.email, emailVerified: !!s.email_verified_at,
    platformRole: s.platform_role, mfaEnabled: !!s.mfa_enabled_at, mfaVerified: s.mfa_verified, termsVersion: s.terms_version ?? null, activeTenantId: s.active_tenant_id,
    support: s.support_tenant_id && new Date(s.support_until) > new Date() ? { tenantId: s.support_tenant_id, until: new Date(s.support_until), reason: s.support_reason } : null,
  };
}

export async function revokeSession(tx: Tx, sessionId: string) {
  await tx`UPDATE sessions SET revoked_at = now() WHERE id = ${sessionId}`;
}

export async function issueToken(tx: Tx, userId: string, purpose: 'verificar_email' | 'redefinir_senha', minutes: number) {
  await tx`UPDATE auth_tokens SET used_at = now() WHERE user_id = ${userId} AND purpose = ${purpose} AND used_at IS NULL`;
  const { token, hash } = newToken();
  await tx`INSERT INTO auth_tokens(user_id, purpose, token_hash, expires_at) VALUES (${userId}, ${purpose}, ${hash}, now() + ${minutes + ' minutes'}::interval)`;
  return token;
}

/** Consome um token de uso único. Retorna o id do usuário ou null se inválido/expirado/usado. */
export async function consumeToken(tx: Tx, token: string, purpose: 'verificar_email' | 'redefinir_senha') {
  const [row] = await tx<{ user_id: string }[]>`
    UPDATE auth_tokens SET used_at = now()
    WHERE token_hash = ${hashToken(token)} AND purpose = ${purpose} AND used_at IS NULL AND expires_at > now()
    RETURNING user_id`;
  return row?.user_id ?? null;
}

export async function resetPassword(tx: Tx, token: string, newPassword: string) {
  const userId = await consumeToken(tx, token, 'redefinir_senha');
  if (!userId) throw new AppError('invalido', 'Link inválido ou expirado. Peça um novo.');
  await tx`UPDATE users SET password_hash = ${await hashPassword(newPassword)} WHERE id = ${userId}`;
  await tx`UPDATE sessions SET revoked_at = now() WHERE user_id = ${userId} AND revoked_at IS NULL`;
  await audit(tx, { actorUserId: userId, action: 'usuario.senha_redefinida', targetType: 'user', targetId: userId });
  return userId;
}

/** Troca de senha pela própria pessoa (com a senha atual). Encerra as outras sessões dela. */
export async function changePassword(tx: Tx, userId: string, sessionId: string, current: string, next: string) {
  const [u] = await tx<{ password_hash: string }[]>`SELECT password_hash FROM users WHERE id = ${userId} FOR UPDATE`;
  if (!u || !(await verifyPassword(current, u.password_hash))) throw new AppError('invalido', 'A senha atual não confere.');
  await tx`UPDATE users SET password_hash = ${await hashPassword(next)} WHERE id = ${userId}`;
  await tx`UPDATE sessions SET revoked_at = now() WHERE user_id = ${userId} AND id <> ${sessionId} AND revoked_at IS NULL`;
  await audit(tx, { actorUserId: userId, action: 'usuario.senha_trocada', targetType: 'user', targetId: userId });
}
