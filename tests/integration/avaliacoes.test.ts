import { describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { withPlatform, withTenant } from '@/server/db';
import * as menu from '@/server/menu/service';
import * as ops from '@/server/stores/settings';
import * as admin from '@/server/orders/admin';
import { placeOrder } from '@/server/orders/checkout';
import { loadStorefront } from '@/server/storefront/service';
import { listPrivacyRequests, resolvePrivacyRequest, submitPrivacyRequest } from '@/server/privacy/requests';
import { canReview, listReviews, reviewForOrder, submitReview } from '@/server/reviews/service';
import { checkoutSchema } from '@/lib/order-validation';
import { privacySchema } from '@/lib/privacy';
import { fulfillmentSchema } from '@/lib/store-validation';
import { productSchema } from '@/lib/menu-validation';
import { newOwnerWithStore } from '../support/factory';

process.env.APP_ENCRYPTION_KEY ??= 'chave-de-desenvolvimento-com-mais-de-32-caracteres';

async function shop(label: string) {
  const s = await newOwnerWithStore(label);
  const who = { tenantId: s.tenantId, userId: s.userId };
  const product = await withTenant(s.tenantId, async tx => {
    await ops.saveFulfillment(tx, s.storeId, who, fulfillmentSchema.parse({ pickup: 'on', cash: 'on', pickupEta: '15', areas: '[]' }));
    const cat = await menu.saveCategory(tx, s.storeId, { ...who, canChangePrice: true }, { name: 'Lanches', description: '', kind: 'normal', pizzaMaxFlavors: 2 });
    const p = await menu.saveProduct(tx, s.storeId, { ...who, canChangePrice: true }, productSchema.parse({ categoryId: cat, name: 'X-Burguer', description: '', price: '20,00', sizes: [], groupIds: [], available: 'on' }), null);
    await tx`UPDATE stores SET is_published = true WHERE id = ${s.storeId}`;
    return p;
  });
  return { ...s, who, product };
}
type Shop = Awaited<ReturnType<typeof shop>>;

const place = (s: Shop, phone = '11988887777') => withPlatform(tx => placeOrder(tx, s.slug, checkoutSchema.parse({
  idempotencyKey: randomUUID(), expectedTotalCents: 2000, items: [{ productId: s.product, options: [], quantity: 1, notes: '' }],
  name: 'Maria Cliente', phone, fulfillment: 'retirada', areaId: null, street: '', streetNumber: '', payment: 'dinheiro', changeFor: '',
}), { ip: null }));

async function concluded(s: Shop, phone?: string) {
  const { orderId } = await place(s, phone);
  for (const [a, b] of [['novo', 'confirmado'], ['confirmado', 'em_preparo'], ['em_preparo', 'pronto_retirada'], ['pronto_retirada', 'concluido']] as const)
    await withTenant(s.tenantId, tx => admin.changeStatus(tx, s.storeId, s.who, orderId, a, b));
  return orderId;
}

describe('avaliações dos clientes', () => {
  it('só avalia pedido concluído, uma vez, com nota de 1 a 5 e auditoria sem o comentário', async () => {
    const s = await shop('aval-regra');
    const { orderId: open } = await place(s);
    expect(await withPlatform(tx => canReview(tx, open))).toBe(false);
    await expect(withPlatform(tx => submitReview(tx, open, 5, ''))).rejects.toThrow('concluído');

    const id = await concluded(s);
    expect(await withPlatform(tx => canReview(tx, id))).toBe(true);
    await expect(withPlatform(tx => submitReview(tx, id, 0, ''))).rejects.toThrow('1 a 5');
    await expect(withPlatform(tx => submitReview(tx, id, 6, ''))).rejects.toThrow('1 a 5');
    await withPlatform(tx => submitReview(tx, id, 4, '  Chegou quentinho  '));
    await expect(withPlatform(tx => submitReview(tx, id, 1, 'mudei de ideia'))).rejects.toThrow('já foi avaliado');
    expect(await withPlatform(tx => reviewForOrder(tx, id))).toMatchObject({ rating: 4, comment: 'Chegou quentinho' });

    const [log] = await withPlatform(tx => tx`SELECT action, metadata FROM audit_logs WHERE target_id = ${id} AND action = 'avaliacao.recebida'`);
    expect(log.metadata).toEqual({ nota: 4, comentario: true });
  });

  it('o cardápio mostra a média só a partir de 3 avaliações; o painel vê notas e comentários', async () => {
    const s = await shop('aval-media');
    for (const [n, c] of [[5, 'Ótimo'], [4, '']] as const) { const id = await concluded(s); await withPlatform(tx => submitReview(tx, id, n, c)); }
    expect((await withPlatform(tx => loadStorefront(tx, s.slug)))!.rating).toBeNull();
    const id3 = await concluded(s); await withPlatform(tx => submitReview(tx, id3, 3, ''));
    expect((await withPlatform(tx => loadStorefront(tx, s.slug)))!.rating).toEqual({ average: 4, count: 3 });

    const list = await withTenant(s.tenantId, tx => listReviews(tx, s.storeId));
    expect(list.count).toBe(3);
    expect(list.byStar).toEqual([0, 0, 1, 1, 1]);
    expect(list.rows.map(r => r.comment)).toContain('Ótimo');
    expect(Object.keys(list.rows[0]).sort()).toEqual(['comment', 'createdAt', 'orderNumber', 'rating']);
  });

  it('cada loja só vê as próprias avaliações (RLS)', async () => {
    const a = await shop('aval-a'); const b = await shop('aval-b');
    const id = await concluded(a); await withPlatform(tx => submitReview(tx, id, 5, 'segredo da loja A'));
    const seen = await withTenant(b.tenantId, tx => tx`SELECT count(*)::int AS n FROM order_reviews`);
    expect(seen[0].n).toBe(0);
    await expect(withTenant(b.tenantId, tx => tx`INSERT INTO order_reviews(order_id, tenant_id, store_id, rating) VALUES (${id}, ${a.tenantId}, ${a.storeId}, 1)`)).rejects.toThrow();
  });

  it('LGPD: apagar os dados do cliente apaga o comentário e mantém a nota', async () => {
    const s = await shop('aval-lgpd');
    const id = await concluded(s, '11977776666');
    await withPlatform(tx => submitReview(tx, id, 2, 'Sou a Ana, moro na rua X'));
    await withPlatform(tx => submitPrivacyRequest(tx, s.slug, privacySchema.parse({ kind: 'exclusao', name: 'Ana Cliente', phone: '11977776666', message: '' }), { ip: null }));
    const [req] = await withTenant(s.tenantId, tx => listPrivacyRequests(tx, s.storeId));
    await withTenant(s.tenantId, tx => resolvePrivacyRequest(tx, s.storeId, s.who, req.id, 'confirmado'));
    expect(await withPlatform(tx => reviewForOrder(tx, id))).toMatchObject({ rating: 2, comment: '' });
  });
});
