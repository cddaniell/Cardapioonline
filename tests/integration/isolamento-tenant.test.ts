import { beforeAll, describe, expect, it } from 'vitest';
import { db, withPlatform, withTenant } from '@/server/db';
import { loadTenantAccess, requirePermission } from '@/server/authz/access';
import { findPublicStore, listStores } from '@/server/tenants/service';
import { addMember, newOwnerWithStore } from '../support/factory';

let A: Awaited<ReturnType<typeof newOwnerWithStore>>;
let B: Awaited<ReturnType<typeof newOwnerWithStore>>;

beforeAll(async () => {
  A = await newOwnerWithStore('lanchonete-a');
  B = await newOwnerWithStore('lanchonete-b');
});

describe('cenários 1–3: duas lojas independentes, sem acesso cruzado', () => {
  it('cada tenant só enxerga as próprias lojas (RLS)', async () => {
    const a = await withTenant(A.tenantId, listStores);
    expect(a.map(s => s.id)).toEqual([A.storeId]);
    const b = await withTenant(B.tenantId, listStores);
    expect(b.map(s => s.id)).toEqual([B.storeId]);
  });

  it('consulta direta por id de outro tenant não retorna nada', async () => {
    const rows = await withTenant(A.tenantId, tx => tx`SELECT * FROM stores WHERE id = ${B.storeId}`);
    expect(rows).toHaveLength(0);
    const tenants = await withTenant(A.tenantId, tx => tx`SELECT id FROM tenants`);
    expect(tenants.map(t => t.id)).toEqual([A.tenantId]);
  });

  it('update e delete em linhas de outro tenant não afetam nada', async () => {
    const upd = await withTenant(A.tenantId, tx => tx`UPDATE stores SET name = 'invadido' WHERE id = ${B.storeId}`);
    expect(upd.count).toBe(0);
    const del = await withTenant(A.tenantId, tx => tx`DELETE FROM business_hours WHERE tenant_id = ${B.tenantId}`);
    expect(del.count).toBe(0);
    const [still] = await withPlatform(tx => tx`SELECT name FROM stores WHERE id = ${B.storeId}`);
    expect(still.name).toBe('Loja lanchonete-b');
  });

  it('inserir linha com tenant_id de outro tenant é bloqueado pelo RLS', async () => {
    await expect(withTenant(A.tenantId, tx => tx`
      INSERT INTO stores(tenant_id, slug, name, segment) VALUES (${B.tenantId}, 'intrusa-xyz', 'Intrusa', 'Outro')`))
      .rejects.toThrow(/row-level security/);
  });

  it('FK composta impede vincular registro do tenant A à loja do tenant B', async () => {
    await expect(withPlatform(tx => tx`
      INSERT INTO business_hours(tenant_id, store_id, weekday, opens_at, closes_at)
      VALUES (${A.tenantId}, ${B.storeId}, 1, '18:00', '23:00')`)).rejects.toThrow(/foreign key/);
  });

  it('sem escopo definido nenhuma linha é visível (negação por padrão)', async () => {
    const rows = await db().begin(tx => tx`SELECT id FROM stores`);
    expect(rows).toHaveLength(0);
  });

  it('dono de A não obtém acesso ao tenant B, mesmo informando o id', async () => {
    const access = await withPlatform(tx => loadTenantAccess(tx, A.userId, B.tenantId));
    expect(access).toBeNull();
    expect(() => requirePermission(access, 'loja.visualizar')).toThrow(/não tem acesso/);
  });

  it('cardápio público expõe só lojas publicadas e só campos públicos', async () => {
    expect(await withPlatform(tx => findPublicStore(tx, A.slug))).toBeNull();
    await withTenant(A.tenantId, tx => tx`UPDATE stores SET is_published = true WHERE id = ${A.storeId}`);
    const pub = await withPlatform(tx => findPublicStore(tx, A.slug));
    expect(pub?.name).toBe('Loja lanchonete-a');
    expect(Object.keys(pub!)).not.toContain('tenant_id');
    expect(Object.keys(pub!)).not.toContain('id');
  });
});

describe('cenário 13: funcionário sem permissão', () => {
  it('cozinheiro não acessa financeiro nem funcionários; proprietário acessa', async () => {
    const cookId = await addMember(A.tenantId, 'cozinha', 'cozinheiro');
    const cook = await withPlatform(tx => loadTenantAccess(tx, cookId, A.tenantId));
    expect(cook?.roleKey).toBe('cozinha');
    expect(() => requirePermission(cook, 'cozinha.operar')).not.toThrow();
    expect(() => requirePermission(cook, 'financeiro.visualizar')).toThrow(/permissão/);
    expect(() => requirePermission(cook, 'funcionarios.gerenciar')).toThrow(/permissão/);
    const owner = await withPlatform(tx => loadTenantAccess(tx, A.userId, A.tenantId));
    expect(() => requirePermission(owner, 'financeiro.visualizar')).not.toThrow();
  });

  it('vínculo desativado perde o acesso', async () => {
    const id = await addMember(A.tenantId, 'atendente', 'ex-func');
    await withPlatform(tx => tx`UPDATE tenant_memberships SET status = 'desativado' WHERE user_id = ${id}`);
    expect(await withPlatform(tx => loadTenantAccess(tx, id, A.tenantId))).toBeNull();
  });

  it('estabelecimento suspenso bloqueia todas as permissões', async () => {
    const C = await newOwnerWithStore('suspensa');
    await withPlatform(tx => tx`UPDATE tenants SET status = 'suspenso' WHERE id = ${C.tenantId}`);
    const access = await withPlatform(tx => loadTenantAccess(tx, C.userId, C.tenantId));
    expect(() => requirePermission(access, 'loja.visualizar')).toThrow(/suspenso/);
  });
});
