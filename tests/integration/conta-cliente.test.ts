import { describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { withPlatform, withTenant } from '@/server/db';
import * as menu from '@/server/menu/service';
import * as ops from '@/server/stores/settings';
import { placeOrder } from '@/server/orders/checkout';
import {
  assertCustomerCanOrder, checkCustomerCredentials, createCustomerSession, customerOrders, deleteCustomerAccount, findCustomerSession,
  issueCustomerReset, MAX_OPEN_ORDERS_PER_STORE, recordCustomerAcceptance, registerCustomer, resetCustomerPassword, revokeCustomerSession,
  setStoreCustomerBlock, storeCustomerBlocked,
} from '@/server/customers/account';
import { checkoutSchema } from '@/lib/order-validation';
import { fulfillmentSchema } from '@/lib/store-validation';
import { productSchema } from '@/lib/menu-validation';
import { CUSTOMER_TERMS_VERSION, safeReturnPath } from '@/lib/legal';
import { customerSignupSchema } from '@/lib/validation';
import { newOwnerWithStore } from '../support/factory';

process.env.APP_ENCRYPTION_KEY ??= 'chave-de-desenvolvimento-com-mais-de-32-caracteres';

async function shop(label: string) {
  const s = await newOwnerWithStore(label);
  const who = { tenantId: s.tenantId, userId: s.userId };
  const actor: menu.Actor = { ...who, canChangePrice: true };
  const product = await withTenant(s.tenantId, async tx => {
    await ops.saveFulfillment(tx, s.storeId, who, fulfillmentSchema.parse({ pickup: 'on', cash: 'on', pickupEta: '15', areas: '[]' }));
    const cat = await menu.saveCategory(tx, s.storeId, actor, { name: 'Lanches', description: '', kind: 'normal', pizzaMaxFlavors: 2 });
    const id = await menu.saveProduct(tx, s.storeId, actor, productSchema.parse({ categoryId: cat, name: 'X-Salada', description: '', price: '20,00', sizes: [], groupIds: [], available: 'on' }), null);
    await tx`UPDATE stores SET is_published = true WHERE id = ${s.storeId}`;
    return id;
  });
  return { ...s, who, product };
}
type Shop = Awaited<ReturnType<typeof shop>>;

const order = (s: Shop, phone = '11977776666') => checkoutSchema.parse({
  idempotencyKey: randomUUID(), expectedTotalCents: 2000, items: [{ productId: s.product, options: [], quantity: 1, notes: '' }],
  name: 'Cliente Conta', phone, fulfillment: 'retirada', payment: 'dinheiro', changeFor: '',
});
const email = (l: string) => `${l}-${randomUUID().slice(0, 8)}@cliente.test`;
const signup = (l: string) => withPlatform(tx => registerCustomer(tx, { name: 'Ana Cliente', email: email(l), phone: '11977776666', password: 'senha-forte-123' }, { ip: '203.0.113.9', userAgent: 'Teste/1.0' }));

describe('conta do cliente: cadastro, entrada e aceite', () => {
  it('cadastro só com aceite; grava a prova; e-mail único; senha protegida', async () => {
    expect(customerSignupSchema.safeParse({ name: 'Ana', email: 'a@b.com', phone: '11988887777', password: 'senha-forte-123', passwordConfirm: 'senha-forte-123' }).success).toBe(false);
    expect(customerSignupSchema.safeParse({ name: 'Ana', email: 'a@b.com', phone: '11988887777', password: 'senha-forte-123', passwordConfirm: 'senha-forte-123', aceite: '1' }).success).toBe(true);
    const mail = email('cad');
    const id = await withPlatform(tx => registerCustomer(tx, { name: 'Ana', email: mail, phone: '11988887777', password: 'senha-forte-123' }, { ip: '203.0.113.9', userAgent: 'Teste/1.0' }));
    const [a] = await withPlatform(tx => tx`SELECT password_hash, terms_version FROM customer_accounts WHERE id = ${id}`);
    expect(a.password_hash).toMatch(/^scrypt\$/);
    expect(a.terms_version).toBe(CUSTOMER_TERMS_VERSION);
    const proof = await withPlatform(tx => tx`SELECT version, context, host(ip) AS ip, user_agent FROM customer_term_acceptances WHERE account_id = ${id}`);
    expect(proof).toEqual([{ version: CUSTOMER_TERMS_VERSION, context: 'cadastro', ip: '203.0.113.9', user_agent: 'Teste/1.0' }]);
    await expect(withPlatform(tx => registerCustomer(tx, { name: 'Outra', email: mail.toUpperCase(), phone: '11988887777', password: 'senha-forte-123' }, {}))).rejects.toMatchObject({ code: 'conflito' });
    expect(await withPlatform(tx => checkCustomerCredentials(tx, mail, 'senha-forte-123'))).toBe(id);
    expect(await withPlatform(tx => checkCustomerCredentials(tx, mail, 'errada-123456'))).toBeNull();
    expect(await withPlatform(tx => checkCustomerCredentials(tx, 'ninguem@cliente.test', 'senha-forte-123'))).toBeNull();
    await withPlatform(tx => tx`UPDATE customer_accounts SET status = 'bloqueado' WHERE id = ${id}`);
    await expect(withPlatform(tx => checkCustomerCredentials(tx, mail, 'senha-forte-123'))).rejects.toMatchObject({ code: 'proibido' });
  });

  it('sessão: encontra, encerra e cai com conta bloqueada', async () => {
    const id = await signup('ses');
    const token = await withPlatform(tx => createCustomerSession(tx, id, 'Teste'));
    const s = await withPlatform(tx => findCustomerSession(tx, token));
    expect(s).toMatchObject({ accountId: id, name: 'Ana Cliente', termsVersion: CUSTOMER_TERMS_VERSION });
    await withPlatform(tx => revokeCustomerSession(tx, s!.sessionId));
    expect(await withPlatform(tx => findCustomerSession(tx, token))).toBeNull();
    const t2 = await withPlatform(tx => createCustomerSession(tx, id, null));
    await withPlatform(tx => tx`UPDATE customer_accounts SET status = 'bloqueado' WHERE id = ${id}`);
    expect(await withPlatform(tx => findCustomerSession(tx, t2))).toBeNull();
  });

  it('prova do aceite só aceita inserção e a loja não enxerga contas de cliente', async () => {
    const id = await signup('prova');
    const s = await shop('cli-rls');
    const upd = await withPlatform(tx => tx`UPDATE customer_term_acceptances SET version = 'x' WHERE account_id = ${id}`);
    const del = await withPlatform(tx => tx`DELETE FROM customer_term_acceptances WHERE account_id = ${id}`);
    expect([upd.count, del.count]).toEqual([0, 0]);
    const seen = await withTenant(s.tenantId, tx => tx`SELECT count(*)::int AS n FROM customer_accounts`);
    const sessions = await withTenant(s.tenantId, tx => tx`SELECT count(*)::int AS n FROM customer_sessions`);
    expect([seen[0].n, sessions[0].n]).toEqual([0, 0]);
  });

  it('senha nova por link de uso único encerra as sessões', async () => {
    const mail = email('reset');
    const id = await withPlatform(tx => registerCustomer(tx, { name: 'Ana', email: mail, phone: '11988887777', password: 'senha-forte-123' }, {}));
    const session = await withPlatform(tx => createCustomerSession(tx, id, null));
    expect(await withPlatform(tx => issueCustomerReset(tx, 'ninguem@cliente.test'))).toBeNull();
    const token = (await withPlatform(tx => issueCustomerReset(tx, mail)))!;
    await withPlatform(tx => resetCustomerPassword(tx, token, 'nova-senha-456'));
    await expect(withPlatform(tx => resetCustomerPassword(tx, token, 'outra-senha-789'))).rejects.toMatchObject({ code: 'invalido' });
    expect(await withPlatform(tx => checkCustomerCredentials(tx, mail, 'nova-senha-456'))).toBe(id);
    expect(await withPlatform(tx => findCustomerSession(tx, session))).toBeNull();
  });

  it('excluir a conta apaga os dados pessoais e mantém pedidos e prova', async () => {
    const s = await shop('cli-exc');
    const id = await signup('exc');
    const token = await withPlatform(tx => createCustomerSession(tx, id, null));
    const r = await withPlatform(tx => placeOrder(tx, s.slug, order(s), { ip: null, customerAccountId: id }));
    await expect(withPlatform(tx => deleteCustomerAccount(tx, id, 'errada-123456'))).rejects.toMatchObject({ code: 'invalido' });
    await withPlatform(tx => deleteCustomerAccount(tx, id, 'senha-forte-123'));
    const [a] = await withPlatform(tx => tx`SELECT name, email, phone, password_hash, deleted_at FROM customer_accounts WHERE id = ${id}`);
    expect(a).toMatchObject({ name: 'Conta excluída', phone: null, password_hash: null });
    expect(a.email).toMatch(/@contas\.invalid$/);
    expect(await withPlatform(tx => findCustomerSession(tx, token))).toBeNull();
    const [o] = await withTenant(s.tenantId, tx => tx`SELECT customer_account_id FROM orders WHERE id = ${r.orderId}`);
    expect(o.customer_account_id).toBe(id);
    const [{ n }] = await withPlatform(tx => tx`SELECT count(*)::int AS n FROM customer_term_acceptances WHERE account_id = ${id}`);
    expect(n).toBe(1);
    await expect(withPlatform(tx => assertCustomerCanOrder(tx, id, s.storeId))).rejects.toMatchObject({ code: 'proibido' });
  });
});

describe('conta do cliente: pedido e antifraude', () => {
  it('pedido grava a conta e aparece em "Meus pedidos" de todas as lojas', async () => {
    const [a, b] = [await shop('cli-a'), await shop('cli-b')];
    const id = await signup('pedidos');
    await withPlatform(tx => placeOrder(tx, a.slug, order(a), { ip: null, customerAccountId: id }));
    await withPlatform(tx => placeOrder(tx, b.slug, order(b), { ip: null, customerAccountId: id }));
    const list = await withPlatform(tx => customerOrders(tx, id));
    expect(list.map(o => o.storeName).sort()).toEqual(['Loja cli-a', 'Loja cli-b']);
  });

  it('termos desatualizados impedem o pedido até aceitar de novo', async () => {
    const s = await shop('cli-termos');
    const id = await signup('termos');
    await withPlatform(tx => tx`UPDATE customer_accounts SET terms_version = 'antiga' WHERE id = ${id}`);
    await expect(withPlatform(tx => placeOrder(tx, s.slug, order(s), { ip: null, customerAccountId: id }))).rejects.toMatchObject({ code: 'proibido' });
    await withPlatform(tx => recordCustomerAcceptance(tx, id, 'novo_aceite', { ip: '198.51.100.7', userAgent: 'Outro/2' }));
    await withPlatform(tx => placeOrder(tx, s.slug, order(s), { ip: null, customerAccountId: id }));
    const ctx = await withPlatform(tx => tx`SELECT context FROM customer_term_acceptances WHERE account_id = ${id} ORDER BY id`);
    expect(ctx.map(r => r.context)).toEqual(['cadastro', 'novo_aceite']);
  });

  it(`até ${MAX_OPEN_ORDERS_PER_STORE} pedidos em andamento por conta em cada loja`, async () => {
    const s = await shop('cli-limite');
    const id = await signup('limite');
    for (let i = 0; i < MAX_OPEN_ORDERS_PER_STORE; i++) await withPlatform(tx => placeOrder(tx, s.slug, order(s), { ip: null, customerAccountId: id }));
    await expect(withPlatform(tx => placeOrder(tx, s.slug, order(s), { ip: null, customerAccountId: id }))).rejects.toMatchObject({ code: 'limite' });
    await withTenant(s.tenantId, tx => tx`UPDATE orders SET status = 'cancelado', cancel_reason = 'teste' WHERE store_id = ${s.storeId} AND number = 1`);
    await withPlatform(tx => placeOrder(tx, s.slug, order(s), { ip: null, customerAccountId: id }));
  });

  it('loja bloqueia a conta de um pedido dela; vale só naquela loja e outra loja não vê', async () => {
    const [a, b] = [await shop('cli-blq-a'), await shop('cli-blq-b')];
    const id = await signup('bloqueio');
    const r = await withPlatform(tx => placeOrder(tx, a.slug, order(a), { ip: null, customerAccountId: id }));
    const ctxA = { tenantId: a.tenantId, storeId: a.storeId, userId: a.userId };
    await expect(withTenant(a.tenantId, tx => setStoreCustomerBlock(tx, ctxA, r.orderId, true, 'x'))).rejects.toMatchObject({ code: 'invalido' });
    await withTenant(a.tenantId, tx => setStoreCustomerBlock(tx, ctxA, r.orderId, true, 'Pedido falso, endereço inexistente'));
    expect(await withTenant(a.tenantId, tx => storeCustomerBlocked(tx, a.storeId, r.orderId))).toEqual({ hasAccount: true, blocked: true, reason: 'Pedido falso, endereço inexistente' });
    await expect(withPlatform(tx => placeOrder(tx, a.slug, order(a), { ip: null, customerAccountId: id }))).rejects.toMatchObject({ code: 'proibido' });
    await withPlatform(tx => placeOrder(tx, b.slug, order(b), { ip: null, customerAccountId: id }));
    // A loja B não consegue usar o pedido da loja A nem ver o bloqueio dela.
    const ctxB = { tenantId: b.tenantId, storeId: b.storeId, userId: b.userId };
    await expect(withTenant(b.tenantId, tx => setStoreCustomerBlock(tx, ctxB, r.orderId, false))).rejects.toMatchObject({ code: 'nao_encontrado' });
    const [{ n }] = await withTenant(b.tenantId, tx => tx`SELECT count(*)::int AS n FROM store_customer_blocks`);
    expect(n).toBe(0);
    await withTenant(a.tenantId, tx => setStoreCustomerBlock(tx, ctxA, r.orderId, false));
    await withPlatform(tx => placeOrder(tx, a.slug, order(a), { ip: null, customerAccountId: id }));
    const acts = await withPlatform(tx => tx`SELECT action FROM audit_logs WHERE tenant_id = ${a.tenantId} AND action LIKE 'cliente.%' ORDER BY id`);
    expect(acts.map(x => x.action)).toEqual(['cliente.bloqueado_pela_loja', 'cliente.liberado_pela_loja']);
  });

  it('volta depois de entrar só para páginas do próprio site', () => {
    expect(safeReturnPath('/loja/lou-pizza/finalizar')).toBe('/loja/lou-pizza/finalizar');
    expect(safeReturnPath('/conta')).toBe('/conta');
    for (const bad of ['https://golpe.com', '//golpe.com', '/loja/x/../../admin', '/dashboard', '/loja/lou-pizza/finalizar?x=1', null, 3])
      expect(safeReturnPath(bad)).toBe('/conta');
  });
});
