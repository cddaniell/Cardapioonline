import { describe, expect, it } from 'vitest';
import { withPlatform, withTenant } from '@/server/db';
import { changeStoreSlug, currentSlugFor } from '@/server/stores/slug';
import { isSlugAvailable } from '@/server/tenants/service';
import { newOwnerWithStore } from '../support/factory';

const who = (s: Awaited<ReturnType<typeof newOwnerWithStore>>) => ({ tenantId: s.tenantId, userId: s.userId, ip: null });
const change = (s: Awaited<ReturnType<typeof newOwnerWithStore>>, slug: string) =>
  withTenant(s.tenantId, tx => changeStoreSlug(tx, s.storeId, who(s), slug));
const uniq = (p: string) => `${p}-${Math.random().toString(36).slice(2, 8)}`;

describe('link do cardápio', () => {
  it('troca o link, o antigo redireciona e fica reservado para a loja', async () => {
    const a = await newOwnerWithStore('link-a');
    const b = await newOwnerWithStore('link-b');
    const novo = uniq('lanchonete-do-ze');
    await change(a, novo);
    const [row] = await withPlatform(tx => tx`SELECT slug FROM stores WHERE id = ${a.storeId}`);
    expect(row.slug).toBe(novo);
    expect(await withPlatform(tx => currentSlugFor(tx, a.slug))).toBe(novo);
    // outra loja não pega o link antigo nem o novo
    expect(await withPlatform(tx => isSlugAvailable(tx, a.slug))).toBe(false);
    expect(await withPlatform(tx => isSlugAvailable(tx, novo))).toBe(false);
    await expect(change(b, novo)).rejects.toThrow(/já está em uso/);
    // a própria loja pode voltar ao antigo
    expect(await withPlatform(tx => isSlugAvailable(tx, a.slug, a.storeId))).toBe(true);
    await change(a, a.slug);
    expect(await withPlatform(tx => currentSlugFor(tx, novo))).toBe(a.slug);
    expect(await withPlatform(tx => currentSlugFor(tx, a.slug))).toBeNull();
    const logs = await withPlatform(tx => tx`SELECT metadata FROM audit_logs WHERE tenant_id = ${a.tenantId} AND action = 'loja.link_alterado'`);
    expect(logs).toHaveLength(2);
  });

  it('recusa link inválido, reservado, igual ao atual e mais de 3 trocas em 30 dias', async () => {
    const s = await newOwnerWithStore('link-lim');
    await expect(change(s, 'Ab')).rejects.toThrow(/3 a 50/);
    await expect(change(s, 'admin')).rejects.toThrow(/reservado/);
    await expect(change(s, s.slug)).rejects.toThrow(/já é o link/);
    for (const p of ['um', 'dois', 'tres']) await change(s, uniq(p));
    await expect(change(s, uniq('quatro'))).rejects.toThrow(/até 3 vezes/);
  });

  it('uma loja não vê o histórico de links da outra', async () => {
    const a = await newOwnerWithStore('link-ra');
    const b = await newOwnerWithStore('link-rb');
    await change(a, uniq('novo'));
    expect(await withTenant(b.tenantId, tx => tx`SELECT slug FROM store_slug_history`)).toEqual([]);
    await expect(withTenant(b.tenantId, tx => tx`INSERT INTO store_slug_history (slug, tenant_id, store_id) VALUES (${uniq('x')}, ${a.tenantId}, ${a.storeId})`)).rejects.toThrow();
  });
});
