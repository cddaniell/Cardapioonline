import { describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { withPlatform, withTenant } from '@/server/db';
import * as menu from '@/server/menu/service';
import * as ops from '@/server/stores/settings';
import { placeOrder } from '@/server/orders/checkout';
import { createTestOrder } from '@/server/orders/test-order';
import { createSession, findSession } from '@/server/auth/service';
import { loadSupportAccess, loadTenantAccess } from '@/server/authz/access';
import { endSupport, listAllOrders, listCustomers, revenueByMonth, salesOverview, startSupport, tenantDetail } from '@/server/admin/data';
import { brandSchema, integrations, saveBrand } from '@/server/admin/config';
import { checkoutSchema } from '@/lib/order-validation';
import { fulfillmentSchema } from '@/lib/store-validation';
import { productSchema } from '@/lib/menu-validation';
import { newOwnerWithStore } from '../support/factory';

process.env.APP_ENCRYPTION_KEY ??= 'chave-de-desenvolvimento-com-mais-de-32-caracteres';

async function shop(label: string) {
  const s = await newOwnerWithStore(label);
  const who = { tenantId: s.tenantId, userId: s.userId };
  await withTenant(s.tenantId, async tx => {
    await ops.saveFulfillment(tx, s.storeId, who, fulfillmentSchema.parse({ delivery: 'on', pickup: 'on', cash: 'on', pix: 'on', pickupEta: '15',
      areas: JSON.stringify([{ name: 'Centro', fee: '5,00', minOrder: '', eta: 40, active: true }]) }));
    const cat = await menu.saveCategory(tx, s.storeId, { ...who, canChangePrice: true }, { name: 'Lanches', description: '', kind: 'normal', pizzaMaxFlavors: 2 });
    await menu.saveProduct(tx, s.storeId, { ...who, canChangePrice: true }, productSchema.parse({ categoryId: cat, name: 'X-Burguer', description: '', price: '20,00', sizes: [], groupIds: [], available: 'on' }), null);
    await tx`UPDATE stores SET is_published = true WHERE id = ${s.storeId}`;
  });
  return { ...s, who };
}
type Shop = Awaited<ReturnType<typeof shop>>;

const order = async (s: Shop, name: string, phone: string) => {
  const [p] = await withPlatform(tx => tx`SELECT id FROM products WHERE store_id = ${s.storeId}`);
  return withPlatform(tx => placeOrder(tx, s.slug, checkoutSchema.parse({
    idempotencyKey: randomUUID(), expectedTotalCents: 2000, items: [{ productId: p.id, quantity: 1, options: [], notes: '' }],
    name, phone, fulfillment: 'retirada', areaId: null, payment: 'pix',
  }), { ip: '127.0.0.1' }));
};

async function superadmin() {
  const s = await newOwnerWithStore('admin-plataforma');
  await withPlatform(tx => tx`UPDATE users SET platform_role = 'superadmin' WHERE id = ${s.userId}`);
  const token = await withPlatform(tx => createSession(tx, s.userId));
  await withPlatform(tx => tx`UPDATE sessions SET mfa_verified = true WHERE user_id = ${s.userId}`);
  const user = (await withPlatform(tx => findSession(tx, token)))!;
  return { ...s, token, user };
}

describe('Painel do administrador', () => {
  it('modo suporte: exige motivo, dá acesso de proprietário à loja, expira e sai com auditoria', async () => {
    const loja = await shop('adm-suporte');
    const adm = await superadmin();
    const a = { userId: adm.userId, sessionId: adm.user.sessionId, ip: null };

    // O admin não é membro da loja: o acesso normal é negado.
    expect(await withPlatform(tx => loadTenantAccess(tx, adm.userId, loja.tenantId))).toBeNull();
    await expect(withPlatform(tx => startSupport(tx, a, loja.tenantId, 'oi'))).rejects.toThrow('motivo');

    await withPlatform(tx => startSupport(tx, a, loja.tenantId, 'Configurar o cardápio a pedido do dono'));
    const s = (await withPlatform(tx => findSession(tx, adm.token)))!;
    expect(s.support).toMatchObject({ tenantId: loja.tenantId, reason: 'Configurar o cardápio a pedido do dono' });
    expect(s.support!.until.getTime() - Date.now()).toBeGreaterThan(55 * 60_000);
    const access = (await withPlatform(tx => loadSupportAccess(tx, loja.tenantId, s.support!)))!;
    expect(access.tenantId).toBe(loja.tenantId);
    for (const p of ['cardapio.editar', 'loja.configurar', 'pedidos.cancelar', 'integracoes.gerenciar', 'assinatura.gerenciar'] as const) expect(access.permissions.has(p)).toBe(true);

    // Prazo vencido: a sessão volta a ser só do admin.
    await withPlatform(tx => tx`UPDATE sessions SET support_until = now() - interval '1 minute' WHERE id = ${s.sessionId}`);
    expect((await withPlatform(tx => findSession(tx, adm.token)))!.support).toBeNull();

    expect(await withPlatform(tx => endSupport(tx, a))).toBe(loja.tenantId);
    const [row] = await withPlatform(tx => tx`SELECT support_tenant_id, support_until, support_reason FROM sessions WHERE id = ${s.sessionId}`);
    expect(row).toEqual({ support_tenant_id: null, support_until: null, support_reason: null });
    const log = await withPlatform(tx => tx`SELECT action, actor_user_id, metadata FROM audit_logs WHERE tenant_id = ${loja.tenantId} AND action LIKE 'suporte.%' ORDER BY id`);
    expect(log.map(l => l.action)).toEqual(['suporte.entrou_no_painel', 'suporte.saiu_do_painel']);
    expect(log[0]).toMatchObject({ actor_user_id: adm.userId, metadata: { motivo: 'Configurar o cardápio a pedido do dono', minutos: 60 } });
  });

  it('banco recusa sessão com loja de suporte sem prazo', async () => {
    const loja = await shop('adm-check');
    const adm = await superadmin();
    await expect(withPlatform(tx => tx`UPDATE sessions SET support_tenant_id = ${loja.tenantId} WHERE id = ${adm.user.sessionId}`)).rejects.toThrow(/sessions_support_consistente/);
  });

  it('pedidos e clientes de todas as lojas, sem pedido de teste, com busca e auditoria de quem viu', async () => {
    const a = await shop('adm-dados-a');
    const b = await shop('adm-dados-b');
    await order(a, 'Maria Admin', '11977770001');
    await order(a, 'Maria Admin', '11977770001');
    await order(b, 'João Admin', '11977770002');
    await withTenant(a.tenantId, tx => createTestOrder(tx, a.storeId, a.who));

    const all = await withPlatform(tx => listAllOrders(tx, { q: '7777000' }));
    expect(all.filter(o => o.tenant_id === a.tenantId)).toHaveLength(2);
    expect(all.filter(o => o.tenant_id === b.tenantId)).toHaveLength(1);
    expect(all.find(o => o.tenant_id === b.tenantId)).toMatchObject({ customer_name: 'João Admin', customer_phone: '11977770002', store_slug: b.slug });

    const onlyA = await withPlatform(tx => listAllOrders(tx, { tenantId: a.tenantId }));
    expect(onlyA.every(o => o.tenant_id === a.tenantId)).toBe(true);
    expect(onlyA.some(o => o.is_test)).toBe(true);

    const customers = await withPlatform(tx => listCustomers(tx, { tenantId: a.tenantId }));
    expect(customers).toHaveLength(1);
    expect(customers[0]).toMatchObject({ name: 'Maria Admin', phone: '11977770001', pedidos: 2, total: '4000' });

    const d = (await withPlatform(tx => tenantDetail(tx, a.tenantId)))!;
    expect(d.tenant.owner_name).toBe('Dono adm-dados-a');
    expect(d.stores[0]).toMatchObject({ slug: a.slug, produtos: 1, pedidos: 2, vendas: '4000' });
    expect(d.members).toHaveLength(1);

    const o = await withPlatform(tx => salesOverview(tx));
    expect(o.pedidosHoje).toBeGreaterThanOrEqual(3);
    expect((await withPlatform(tx => revenueByMonth(tx, 3)))).toHaveLength(3);
  });

  it('configurações: valida e normaliza a marca, audita e nunca mostra valores secretos', async () => {
    const adm = await superadmin();
    expect(() => brandSchema.parse({ nome: 'X', emailSuporte: '', whatsappSuporte: '' })).toThrow();
    expect(() => brandSchema.parse({ nome: 'Plataforma', emailSuporte: 'nao-e-email', whatsappSuporte: '' })).toThrow();
    expect(brandSchema.parse({ nome: 'Plataforma', emailSuporte: '', whatsappSuporte: '(11) 98888-7777' }).whatsappSuporte).toBe('5511988887777');

    const [before] = await withPlatform(tx => tx`SELECT value FROM platform_settings WHERE key = 'marca'`);
    try {
      await withPlatform(tx => saveBrand(tx, { userId: adm.userId }, { nome: 'Cardápio Teste', emailSuporte: 'suporte@exemplo.test', whatsappSuporte: '11988887777' }));
      const [row] = await withPlatform(tx => tx`SELECT value, updated_by FROM platform_settings WHERE key = 'marca'`);
      expect(row.value).toMatchObject({ nome: 'Cardápio Teste', emailSuporte: 'suporte@exemplo.test', whatsappSuporte: '5511988887777' });
      expect(row.updated_by).toBe(adm.userId);
      const [log] = await withPlatform(tx => tx`SELECT 1 FROM audit_logs WHERE actor_user_id = ${adm.userId} AND action = 'plataforma.configuracoes_alteradas'`);
      expect(log).toBeTruthy();
    } finally {
      await withPlatform(tx => tx`UPDATE platform_settings SET value = ${tx.json(before.value)} WHERE key = 'marca'`);
    }

    const env = { APP_URL: 'https://exemplo.test', MAIL_DRIVER: 'resend', RESEND_API_KEY: 're_segredo_123', MAIL_FROM: 'Loja <oi@exemplo.test>',
      ASAAS_PLATFORM_WALLET_ID: 'wal_segredo', APP_ENCRYPTION_KEY: 'x'.repeat(40), S3_SECRET_ACCESS_KEY: 's3_segredo' } as unknown as NodeJS.ProcessEnv;
    const text = JSON.stringify(integrations(env));
    for (const secret of ['re_segredo_123', 's3_segredo', 'x'.repeat(40)]) expect(text).not.toContain(secret);
    expect(integrations(env).find(i => i.key === 'email')).toMatchObject({ on: true });
  });
});
