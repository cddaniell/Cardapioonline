import type { Tx } from '../db';
import { AppError } from '../errors';
import { audit } from '../audit';
import { hashPassword } from '../auth/password';
import { TERMS_VERSION } from '../auth/service';

/**
 * Funcionários do estabelecimento. Roda com `withTenant` (o RLS limita os vínculos ao tenant da sessão).
 *
 * Regras:
 * - O dono cadastra o acesso: nome, e-mail, WhatsApp, papel e uma senha inicial (a pessoa troca depois).
 *   E-mail que já tem conta só ganha o vínculo: a senha dela não muda.
 * - Ninguém vira proprietário por aqui; só o proprietário cadastra ou altera gerentes.
 * - Ninguém altera o próprio vínculo nem o de um proprietário.
 * - Desativar tira o acesso na hora (o vínculo fica, para o histórico).
 */
export interface StaffActor { tenantId: string; userId: string; roleKey: string; ip?: string | null }
export interface StaffRow { membershipId: string; userId: string; name: string; email: string; whatsapp: string | null; roleKey: string; roleName: string; status: 'ativo' | 'convidado' | 'desativado'; lastLogin: Date | null; isMe: boolean }

export async function listStaff(tx: Tx, tenantId: string, meId: string): Promise<StaffRow[]> {
  const rows = await tx`
    SELECT m.id, u.id AS user_id, u.full_name, u.email, u.whatsapp, r.key, r.name AS role_name, m.status,
      (SELECT max(created_at) FROM sessions s WHERE s.user_id = u.id) AS last_login
    FROM tenant_memberships m JOIN users u ON u.id = m.user_id JOIN roles r ON r.id = m.role_id
    WHERE m.tenant_id = ${tenantId} ORDER BY (r.key = 'proprietario') DESC, m.status, u.full_name`;
  return rows.map(r => ({ membershipId: r.id, userId: r.user_id, name: r.full_name, email: r.email, whatsapp: r.whatsapp, roleKey: r.key, roleName: r.role_name, status: r.status, lastLogin: r.last_login, isMe: r.user_id === meId }));
}

/** Papéis que podem ser dados por quem está agindo (nunca proprietário; gerente só pelo proprietário). */
export async function assignableRoles(tx: Tx, actorRoleKey: string) {
  const rows = await tx<{ key: string; name: string }[]>`SELECT key, name FROM roles WHERE tenant_id IS NULL AND key <> 'proprietario' ORDER BY name`;
  return rows.filter(r => r.key !== 'gerente' || actorRoleKey === 'proprietario');
}

async function roleId(tx: Tx, a: StaffActor, key: string) {
  const allowed = await assignableRoles(tx, a.roleKey);
  if (!allowed.some(r => r.key === key)) throw new AppError('proibido', key === 'gerente' ? 'Só o proprietário pode cadastrar gerentes.' : 'Papel inválido.');
  const [r] = await tx`SELECT id FROM roles WHERE tenant_id IS NULL AND key = ${key}`;
  return r.id as string;
}

export async function addStaff(tx: Tx, a: StaffActor, d: { name: string; email: string; whatsapp: string; roleKey: string; password: string }) {
  const rid = await roleId(tx, a, d.roleKey);
  const [{ n }] = await tx`SELECT count(*)::int AS n FROM tenant_memberships WHERE tenant_id = ${a.tenantId} AND status = 'ativo'`;
  if (n >= 100) throw new AppError('limite', 'Limite de 100 pessoas ativas na equipe.');
  let [u] = await tx<{ id: string }[]>`SELECT id FROM users WHERE email = ${d.email}`;
  let existing = true;
  if (!u) {
    existing = false;
    [u] = await tx<{ id: string }[]>`
      INSERT INTO users (full_name, email, phone, whatsapp, password_hash, terms_accepted_at, terms_version)
      VALUES (${d.name}, ${d.email}, ${d.whatsapp}, ${d.whatsapp}, ${await hashPassword(d.password)}, now(), ${TERMS_VERSION}) RETURNING id`;
  }
  const [m] = await tx`SELECT id, status FROM tenant_memberships WHERE tenant_id = ${a.tenantId} AND user_id = ${u.id} FOR UPDATE`;
  if (m && m.status === 'ativo') throw new AppError('conflito', 'Esta pessoa já faz parte da equipe.');
  if (m) await tx`UPDATE tenant_memberships SET role_id = ${rid}, status = 'ativo' WHERE id = ${m.id}`;
  else await tx`INSERT INTO tenant_memberships (tenant_id, user_id, role_id) VALUES (${a.tenantId}, ${u.id}, ${rid})`;
  // Sem e-mail nem nome na auditoria: só o vínculo e o papel.
  await audit(tx, { tenantId: a.tenantId, actorUserId: a.userId, action: 'funcionario.adicionado', targetType: 'user', targetId: u.id, metadata: { papel: d.roleKey, conta_existente: existing }, ip: a.ip });
  return { userId: u.id, existing };
}

async function lockMember(tx: Tx, a: StaffActor, membershipId: string) {
  const [m] = await tx`SELECT m.id, m.user_id, r.key FROM tenant_memberships m JOIN roles r ON r.id = m.role_id WHERE m.id = ${membershipId} AND m.tenant_id = ${a.tenantId} FOR UPDATE OF m`;
  if (!m) throw new AppError('nao_encontrado', 'Pessoa não encontrada na equipe.');
  if (m.user_id === a.userId) throw new AppError('proibido', 'Você não pode alterar o seu próprio acesso.');
  if (m.key === 'proprietario') throw new AppError('proibido', 'O acesso do proprietário não pode ser alterado aqui.');
  if (m.key === 'gerente' && a.roleKey !== 'proprietario') throw new AppError('proibido', 'Só o proprietário pode alterar gerentes.');
  return m;
}

export async function changeStaffRole(tx: Tx, a: StaffActor, membershipId: string, roleKey: string) {
  const m = await lockMember(tx, a, membershipId);
  const rid = await roleId(tx, a, roleKey);
  await tx`UPDATE tenant_memberships SET role_id = ${rid} WHERE id = ${membershipId}`;
  await audit(tx, { tenantId: a.tenantId, actorUserId: a.userId, action: 'funcionario.papel_alterado', targetType: 'user', targetId: m.user_id, metadata: { de: m.key, para: roleKey }, ip: a.ip });
}

export async function setStaffActive(tx: Tx, a: StaffActor, membershipId: string, active: boolean) {
  const m = await lockMember(tx, a, membershipId);
  await tx`UPDATE tenant_memberships SET status = ${active ? 'ativo' : 'desativado'} WHERE id = ${membershipId}`;
  await audit(tx, { tenantId: a.tenantId, actorUserId: a.userId, action: active ? 'funcionario.reativado' : 'funcionario.desativado', targetType: 'user', targetId: m.user_id, ip: a.ip });
}
