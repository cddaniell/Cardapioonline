import { randomBytes } from 'node:crypto';
import type { Tx } from '../db';
import { AppError } from '../errors';
import { audit } from '../audit';
import { registerUser } from './service';
import { recordCustomerAcceptance, type Proof } from '../customers/account';

/**
 * O que fazer quando alguém volta do Google. Regras de segurança:
 * - O Google já confirmou o e-mail (email_verified). Ainda assim, só ligamos o Google sozinho a uma
 *   conta que já existe quando isso não abre brecha para quem criou a conta antes com o e-mail de outra pessoa:
 *   - painel (dono/funcionário): só se o e-mail da conta já foi confirmado por nós; senão, a pessoa entra
 *     com a senha e liga o Google em "Minha conta";
 *   - cliente: liga, mas apaga a senha antiga e encerra as sessões abertas (quem tinha criado a conta com
 *     esse e-mail perde o acesso). Dá para criar senha nova em "Esqueci a senha".
 * - Administrador da plataforma nunca entra pelo Google (continua com senha e código do celular).
 * - Conta nova só nasce depois do WhatsApp e do aceite dos termos (tela de completar cadastro).
 */
export interface GoogleId { sub: string; email: string; name?: string }
export type GoogleResult =
  | { kind: 'login'; id: string }
  | { kind: 'novo' }
  | { kind: 'vincular' }
  | { kind: 'admin' }
  | { kind: 'bloqueado' }
  | { kind: 'outra' };

export async function resolveGoogleOwner(tx: Tx, g: GoogleId, ip?: string | null): Promise<GoogleResult> {
  const email = g.email.toLowerCase();
  const [bySub] = await tx<{ id: string; status: string; platform_role: string | null }[]>`
    SELECT id, status, platform_role FROM users WHERE google_subject = ${g.sub}`;
  if (bySub) {
    if (bySub.platform_role) return { kind: 'admin' };
    if (bySub.status !== 'ativo') return { kind: 'bloqueado' };
    await audit(tx, { actorUserId: bySub.id, action: 'usuario.login_google', ip });
    return { kind: 'login', id: bySub.id };
  }
  const [u] = await tx<{ id: string; status: string; platform_role: string | null; email_verified_at: Date | null; google_subject: string | null }[]>`
    SELECT id, status, platform_role, email_verified_at, google_subject FROM users WHERE lower(email::text) = ${email}`;
  if (!u) return { kind: 'novo' };
  if (u.platform_role) return { kind: 'admin' };
  if (u.status !== 'ativo') return { kind: 'bloqueado' };
  if (u.google_subject) return { kind: 'outra' };
  if (!u.email_verified_at) return { kind: 'vincular' };
  const linked = await tx`UPDATE users SET google_subject = ${g.sub} WHERE id = ${u.id} AND google_subject IS NULL RETURNING id`;
  if (!linked.length) return { kind: 'outra' };
  await audit(tx, { actorUserId: u.id, action: 'usuario.google_vinculado', metadata: { automatico: true }, ip });
  await audit(tx, { actorUserId: u.id, action: 'usuario.login_google', ip });
  return { kind: 'login', id: u.id };
}

export async function resolveGoogleCustomer(tx: Tx, g: GoogleId, ip?: string | null): Promise<GoogleResult> {
  const email = g.email.toLowerCase();
  const [bySub] = await tx<{ id: string; status: string }[]>`
    SELECT id, status FROM customer_accounts WHERE google_subject = ${g.sub} AND deleted_at IS NULL`;
  if (bySub) {
    if (bySub.status !== 'ativo') return { kind: 'bloqueado' };
    await tx`UPDATE customer_accounts SET last_login_at = now() WHERE id = ${bySub.id}`;
    await audit(tx, { action: 'cliente.login_google', targetType: 'customer_account', targetId: bySub.id, ip });
    return { kind: 'login', id: bySub.id };
  }
  const [a] = await tx<{ id: string; status: string; google_subject: string | null; password_hash: string | null }[]>`
    SELECT id, status, google_subject, password_hash FROM customer_accounts WHERE email = ${email} AND deleted_at IS NULL FOR UPDATE`;
  if (!a) return { kind: 'novo' };
  if (a.status !== 'ativo') return { kind: 'bloqueado' };
  if (a.google_subject) return { kind: 'outra' };
  await tx`UPDATE customer_accounts SET google_subject = ${g.sub}, password_hash = NULL, last_login_at = now() WHERE id = ${a.id}`;
  await tx`UPDATE customer_sessions SET revoked_at = now() WHERE account_id = ${a.id} AND revoked_at IS NULL`;
  await audit(tx, { action: 'cliente.google_vinculado', targetType: 'customer_account', targetId: a.id, metadata: { senha_removida: !!a.password_hash }, ip });
  return { kind: 'login', id: a.id };
}

/** Dono novo pelo Google: senha aleatória que ninguém sabe (dá para criar uma em "Esqueci a senha"). */
export async function createGoogleOwner(tx: Tx, g: GoogleId, d: { fullName: string; phone: string; whatsapp: string }, proof: Proof): Promise<string> {
  const id = await registerUser(tx, { ...d, email: g.email.toLowerCase(), password: randomBytes(32).toString('base64url') }, proof);
  await tx`UPDATE users SET google_subject = ${g.sub}, email_verified_at = now() WHERE id = ${id}`;
  await audit(tx, { actorUserId: id, action: 'usuario.google_vinculado', metadata: { cadastro: true }, ip: proof.ip });
  return id;
}

/** Cliente novo pelo Google: sem senha; o aceite dos termos é gravado como no cadastro comum. */
export async function createGoogleCustomer(tx: Tx, g: GoogleId, d: { name: string; phone: string }, proof: Proof): Promise<string> {
  const email = g.email.toLowerCase();
  const [exists] = await tx`SELECT 1 FROM customer_accounts WHERE email = ${email} OR google_subject = ${g.sub}`;
  if (exists) throw new AppError('conflito', 'Já existe uma conta com este e-mail. Volte e toque em "Continuar com Google" de novo.');
  const [row] = await tx<{ id: string }[]>`
    INSERT INTO customer_accounts (name, email, phone, google_subject) VALUES (${d.name}, ${email}, ${d.phone}, ${g.sub}) RETURNING id`;
  await recordCustomerAcceptance(tx, row.id, 'cadastro', proof);
  await audit(tx, { action: 'cliente.conta_criada', targetType: 'customer_account', targetId: row.id, metadata: { via: 'google' }, ip: proof.ip });
  return row.id;
}
