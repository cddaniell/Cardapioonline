import type { Tx } from '../db';
import { AppError, forbidden } from '../errors';
import type { Permission } from './catalog';
import { loadEntitlements, type Entitlements } from './entitlements';

export interface TenantAccess {
  tenantId: string;
  tenantName: string;
  tenantStatus: 'ativo' | 'suspenso' | 'encerrado';
  roleKey: string;
  roleName: string;
  permissions: Set<Permission>;
  entitlements: Entitlements;
  /** Presente quando é o administrador da plataforma no modo suporte (não é membro do estabelecimento). */
  support?: { until: Date; reason: string };
}

/**
 * Resolve o acesso de um usuário a um tenant a partir do vínculo no banco.
 * Roda em escopo de plataforma porque precisa ler o vínculo antes de saber o tenant.
 * Retorna null quando não há vínculo ativo — o chamador deve negar.
 */
export async function loadTenantAccess(tx: Tx, userId: string, tenantId: string): Promise<TenantAccess | null> {
  const [m] = await tx`
    SELECT t.id, t.name, t.status, r.id AS role_id, r.key, r.name AS role_name
    FROM tenant_memberships m
    JOIN tenants t ON t.id = m.tenant_id AND t.deleted_at IS NULL
    JOIN roles r ON r.id = m.role_id
    WHERE m.user_id = ${userId} AND m.tenant_id = ${tenantId} AND m.status = 'ativo'
      AND (r.tenant_id IS NULL OR r.tenant_id = m.tenant_id)`;
  if (!m) return null;
  const perms = await tx`SELECT permission_key FROM role_permissions WHERE role_id = ${m.role_id}`;
  return {
    tenantId: m.id, tenantName: m.name, tenantStatus: m.status, roleKey: m.key, roleName: m.role_name,
    permissions: new Set(perms.map(p => p.permission_key as Permission)),
    entitlements: await loadEntitlements(tx, m.id),
  };
}

/**
 * Modo suporte: o superadministrador age como proprietário do estabelecimento (todas as permissões
 * do papel "proprietario"). Só é chamado depois de conferir papel, MFA e prazo na sessão.
 */
export async function loadSupportAccess(tx: Tx, tenantId: string, support: { until: Date; reason: string }): Promise<TenantAccess | null> {
  const [t] = await tx`SELECT id, name, status FROM tenants WHERE id = ${tenantId} AND deleted_at IS NULL`;
  if (!t) return null;
  const perms = await tx`SELECT rp.permission_key FROM role_permissions rp JOIN roles r ON r.id = rp.role_id WHERE r.key = 'proprietario' AND r.tenant_id IS NULL`;
  return {
    tenantId: t.id, tenantName: t.name, tenantStatus: t.status, roleKey: 'proprietario', roleName: 'Administrador da plataforma',
    permissions: new Set(perms.map(p => p.permission_key as Permission)),
    entitlements: await loadEntitlements(tx, t.id), support,
  };
}

export type Membership = { tenant_id: string; tenant_name: string; role_name: string; status: string };

export async function listMemberships(tx: Tx, userId: string): Promise<Membership[]> {
  return tx<{ tenant_id: string; tenant_name: string; role_name: string; status: string }[]>`
    SELECT t.id AS tenant_id, t.name AS tenant_name, r.name AS role_name, t.status
    FROM tenant_memberships m JOIN tenants t ON t.id = m.tenant_id JOIN roles r ON r.id = m.role_id
    WHERE m.user_id = ${userId} AND m.status = 'ativo' AND t.deleted_at IS NULL
    ORDER BY t.created_at`;
}

export function can(access: TenantAccess, permission: Permission): boolean {
  return access.tenantStatus === 'ativo' && access.permissions.has(permission);
}

export function requirePermission(access: TenantAccess | null, permission: Permission): asserts access is TenantAccess {
  if (!access) throw forbidden('Você não tem acesso a este estabelecimento.');
  if (access.tenantStatus !== 'ativo') throw new AppError('proibido', 'Este estabelecimento está suspenso. Fale com o suporte.');
  if (!access.permissions.has(permission)) throw forbidden();
}
