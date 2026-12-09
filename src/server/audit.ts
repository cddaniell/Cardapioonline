import type { Tx } from './db';

export interface AuditEntry {
  tenantId?: string | null;
  actorUserId?: string | null;
  action: string;
  targetType?: string;
  targetId?: string;
  /** Não registrar dados pessoais desnecessários aqui (LGPD). */
  metadata?: Record<string, unknown>;
  ip?: string | null;
}

export async function audit(tx: Tx, e: AuditEntry) {
  await tx`
    INSERT INTO audit_logs(tenant_id, actor_user_id, action, target_type, target_id, metadata, ip)
    VALUES (${e.tenantId ?? null}, ${e.actorUserId ?? null}, ${e.action}, ${e.targetType ?? null},
            ${e.targetId ?? null}, ${tx.json((e.metadata ?? {}) as never)}, ${e.ip ?? null})`;
}
