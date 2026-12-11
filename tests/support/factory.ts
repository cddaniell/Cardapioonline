import { randomUUID } from 'node:crypto';
import { withPlatform } from '@/server/db';
import { registerUser } from '@/server/auth/service';
import { createTenantWithStore } from '@/server/tenants/service';

process.env.DATABASE_URL ??= process.env.TEST_DATABASE_URL;

/** Loja de teste. Por padrão sem o cardápio inicial, para cada teste montar o seu. */
export async function newOwnerWithStore(label: string, opts: { starterMenu?: boolean } = {}) {
  const suffix = randomUUID().slice(0, 8);
  return withPlatform(async tx => {
    const userId = await registerUser(tx, {
      fullName: `Dono ${label}`, email: `${label}-${suffix}@exemplo.test`, phone: '11999990000', whatsapp: '11999990000', password: 'senha-forte-123',
    });
    const { tenantId, storeId } = await createTenantWithStore(tx, userId, {
      name: `Loja ${label}`, slug: `${label}-${suffix}`, segment: 'Lanchonete', whatsapp: '11988887777',
    }, { starterMenu: opts.starterMenu ?? false });
    return { userId, tenantId, storeId, slug: `${label}-${suffix}` };
  });
}

export async function addMember(tenantId: string, roleKey: string, label: string) {
  return withPlatform(async tx => {
    const userId = await registerUser(tx, {
      fullName: `Func ${label}`, email: `${label}-${randomUUID().slice(0, 8)}@exemplo.test`, phone: '11999990000', whatsapp: '11999990000', password: 'senha-forte-123',
    });
    await tx`INSERT INTO tenant_memberships(tenant_id, user_id, role_id)
             SELECT ${tenantId}, ${userId}, id FROM roles WHERE tenant_id IS NULL AND key = ${roleKey}`;
    return userId;
  });
}
