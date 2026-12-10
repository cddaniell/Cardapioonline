import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { withPlatform, withTenant } from '@/server/db';
import * as menu from '@/server/menu/service';
import * as ops from '@/server/stores/settings';
import * as admin from '@/server/orders/admin';
import * as fees from '@/server/billing/fees';
import * as pix from '@/server/payments/pix';
import { saveProfile, setTenantBilling } from '@/server/billing/service';
import { placeOrder } from '@/server/orders/checkout';
import { loadStorefront } from '@/server/storefront/service';
import { checkoutSchema } from '@/lib/order-validation';
import { fulfillmentSchema } from '@/lib/store-validation';
import { productSchema } from '@/lib/menu-validation';
import { monthOf } from '@/lib/billing';
import { newOwnerWithStore } from '../support/factory';
import { FakeAsaas } from '../support/fake-asaas';

const fake = new FakeAsaas();
let platformWallet = '';
const TOKENS = new Map<string, string>(); // storeId → token do webhook (lido do Asaas falso)

beforeAll(async () => {
  await fake.start();
  process.env.ASAAS_BASE_URL = fake.url;
  platformWallet = fake.addAccount('$chave_plataforma');
  process.env.ASAAS_PLATFORM_WALLET_ID = platformWallet;
});
afterAll(async () => {
  delete process.env.ASAAS_BASE_URL; delete process.env.ASAAS_PLATFORM_WALLET_ID;
  await fake.stop();
});

/** Loja com Combo R$ 40,00, entrega R$ 5,00, taxa de 5% dos produtos e conta Asaas conectada. */
async function shop(label: string, opts: { connect?: boolean } = {}) {
  const s = await newOwnerWithStore(label);
  const who = { tenantId: s.tenantId, userId: s.userId };
  const ids = await withTenant(s.tenantId, async tx => {
    await ops.saveFulfillment(tx, s.storeId, who, fulfillmentSchema.parse({ delivery: 'on', pickup: 'on', cash: 'on', pix: 'on', pickupEta: '15',
      areas: JSON.stringify([{ name: 'Centro', fee: '5,00', minOrder: '', eta: 40, active: true }]) }));
    const [area] = await tx`SELECT id FROM delivery_areas WHERE store_id = ${s.storeId}`;
    const cat = await menu.saveCategory(tx, s.storeId, { ...who, canChangePrice: true }, { name: 'Lanches', description: '', kind: 'normal', pizzaMaxFlavors: 2 });
    const product = await menu.saveProduct(tx, s.storeId, { ...who, canChangePrice: true }, productSchema.parse({ categoryId: cat, name: 'Combo', description: '', price: '40,00', sizes: [], groupIds: [], available: 'on' }), null);
    await tx`UPDATE stores SET is_published = true WHERE id = ${s.storeId}`;
    return { areaId: area.id as string, product };
  });
  const adminId = s.userId;
  const profileId = await withPlatform(tx => saveProfile(tx, adminId, { name: `Pix ${randomUUID().slice(0, 8)}`, description: '', mode: 'fixo', base: 'subtotal', rateBps: 500, tiers: [], minFeeCents: null, maxFeeCents: null, monthlyCapCents: null }));
  await withPlatform(tx => setTenantBilling(tx, adminId, s.tenantId, profileId, 'ativa'));
  const key = `$chave_${label}_${randomUUID().slice(0, 6)}`;
  const wallet = fake.addAccount(key);
  if (opts.connect !== false) {
    await pix.connectAccount(who, s.storeId, { apiKey: key, email: 'loja@exemplo.test' }, 'https://exemplo.test');
    TOKENS.set(s.storeId, fake.webhooks.at(-1)!.authToken);
  }
  return { ...s, who, key, wallet, ...ids };
}
type Shop = Awaited<ReturnType<typeof shop>>;

const CPF = '529.982.247-25';
let phone = 11910000000;
async function pixOrder(s: Shop, idem = randomUUID(), tel = String(phone++)) {
  const d = checkoutSchema.parse({
    idempotencyKey: idem, expectedTotalCents: 4500, items: [{ productId: s.product, options: [], quantity: 1, notes: '' }],
    name: 'Maria Cliente', phone: tel, fulfillment: 'entrega', areaId: s.areaId, street: 'Rua A', streetNumber: '1',
    payment: 'pix', changeFor: '', pixOnline: true, cpf: CPF,
  });
  const r = await withPlatform(tx => placeOrder(tx, s.slug, d, { ip: null }));
  if (r.pixStatus === 'criando') await pix.startCharge(r.orderId, d.cpf);
  return r;
}
const payOf = (orderId: string) => withPlatform(async tx => (await tx`SELECT p.*, o.status AS order_status FROM order_payments p JOIN orders o ON o.id = p.order_id WHERE p.order_id = ${orderId}`)[0]);
const hookOf = (s: Shop) => withPlatform(async tx => (await tx`SELECT hook_id FROM store_payment_accounts WHERE store_id = ${s.storeId}`)[0].hook_id as string);
const event = (paymentId: string, type = 'PAYMENT_RECEIVED') => ({ id: `evt_${randomUUID()}`, event: type, payment: { id: paymentId, status: 'RECEIVED' } });
const conclude = async (s: Shop, id: string) => {
  for (const [a, b] of [['novo', 'confirmado'], ['confirmado', 'em_preparo'], ['em_preparo', 'saiu_entrega'], ['saiu_entrega', 'concluido']] as const)
    await withTenant(s.tenantId, tx => admin.changeStatus(tx, s.storeId, s.who, id, a, b));
};

describe('Pix online (Asaas)', () => {
  it('conectar: confere a chave, cadastra o aviso com token próprio e guarda a chave criptografada', async () => {
    const s = await shop('pix-conecta');
    const [acc] = await withPlatform(tx => tx`SELECT * FROM store_payment_accounts WHERE store_id = ${s.storeId}`);
    expect(acc.wallet_id).toBe(s.wallet);
    expect(acc.api_key_enc).not.toContain(s.key);
    expect(acc.webhook_token_hash).toMatch(/^[0-9a-f]{64}$/);
    const hook = fake.webhooks.at(-1)!;
    expect(hook.url).toBe(`https://exemplo.test/api/pagamentos/asaas/${acc.hook_id}`);
    expect(acc.webhook_token_hash).not.toBe(hook.authToken);
    const logs = await withPlatform(tx => tx`SELECT metadata::text AS m FROM audit_logs WHERE target_id = ${s.storeId} AND action = 'pagamento.conta_conectada'`);
    expect(logs).toHaveLength(1);
    expect(logs[0].m).not.toContain(s.key);
    expect((await withPlatform(tx => loadStorefront(tx, s.slug, null)))!.pixOnline).toBe(true);
    // chave errada: nada é gravado
    const other = await shop('pix-chave-errada', { connect: false });
    await expect(pix.connectAccount(other.who, other.storeId, { apiKey: '$nao-existe', email: 'a@b.test' }, 'https://exemplo.test')).rejects.toThrow('recusou a chave');
    expect(await withPlatform(tx => tx`SELECT 1 FROM store_payment_accounts WHERE store_id = ${other.storeId}`)).toHaveLength(0);
    // a conta da plataforma não pode ser usada como conta da loja
    await expect(pix.connectAccount(other.who, other.storeId, { apiKey: '$chave_plataforma', email: 'a@b.test' }, 'https://exemplo.test')).rejects.toThrow('conta da plataforma');
  });

  it('pedido fica aguardando, não toca; pago (conferido na API) vira Recebido e toca; split com a taxa de 5%', async () => {
    const s = await shop('pix-paga');
    const r = await pixOrder(s);
    let p = await payOf(r.orderId);
    expect(p).toMatchObject({ status: 'pendente', order_status: 'aguardando_pagamento', amount_cents: 4500, split_fee_cents: 200 });
    expect(p.pix_payload).toContain('PIX-');
    const remote = fake.payments.get(p.external_id)!;
    expect(remote).toMatchObject({ value: 45, externalReference: r.orderId, billingType: 'PIX', split: [{ walletId: platformWallet, fixedValue: 2 }] });
    expect(fake.customers.at(-1)!.cpfCnpj).toBe('52998224725');
    // CPF não fica no banco
    const [o] = await withPlatform(tx => tx`SELECT row_to_json(o)::text AS j FROM orders o WHERE id = ${r.orderId}`);
    expect(o.j).not.toContain('52998224725');
    // não aparece no painel nem toca
    expect(await withTenant(s.tenantId, tx => admin.listOrders(tx, s.storeId, 'abertos', 'America/Sao_Paulo', new Date()))).toEqual([]);
    expect(await withTenant(s.tenantId, tx => admin.pulse(tx, s.storeId, new Date()))).toMatchObject({ novos: 0, chegadas: 0 });

    // aviso falso (cobrança ainda não paga no Asaas) não muda nada
    const hook = await hookOf(s);
    expect(await pix.handleWebhook(hook, TOKENS.get(s.storeId)!, event(p.external_id))).toEqual({ status: 200, result: 'sem_mudanca' });
    expect((await payOf(r.orderId)).status).toBe('pendente');

    fake.pay(p.external_id);
    const ev = event(p.external_id);
    expect(await pix.handleWebhook(hook, TOKENS.get(s.storeId)!, ev)).toEqual({ status: 200, result: 'aplicado' });
    expect(await pix.handleWebhook(hook, TOKENS.get(s.storeId)!, ev)).toEqual({ status: 200, result: 'repetido' });
    p = await payOf(r.orderId);
    expect(p).toMatchObject({ status: 'pago', order_status: 'novo' });
    expect(await withTenant(s.tenantId, tx => admin.pulse(tx, s.storeId, new Date()))).toMatchObject({ novos: 1, chegadas: 1, ultimo: r.number });

    // concluído: taxa de R$ 2,00 já retida, a fatura não cobra de novo
    await conclude(s, r.orderId);
    const [fee] = await withPlatform(tx => tx`SELECT fee_cents, retained_cents FROM order_platform_fees WHERE order_id = ${r.orderId}`);
    expect({ fee: Number(fee.fee_cents), retained: fee.retained_cents }).toEqual({ fee: 200, retained: 200 });
    const lines = await withTenant(s.tenantId, tx => fees.monthFees(tx, s.tenantId, monthOf(new Date(), 'America/Sao_Paulo')));
    expect(fees.summarize(lines)).toMatchObject({ feesCents: 200, retainedCents: 200 });

    // fechando o mês: taxa R$ 2,00 − retido R$ 2,00 = nada a pagar
    await withPlatform(async tx => {
      await tx`ALTER TABLE order_platform_fees DISABLE TRIGGER order_platform_fees_frozen`;
      await tx`UPDATE order_platform_fees SET month = (date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo') - interval '1 month')::date WHERE order_id = ${r.orderId}`;
      await tx`ALTER TABLE order_platform_fees ENABLE TRIGGER order_platform_fees_frozen`;
    });
    const [{ m }] = await withPlatform(tx => tx`SELECT to_char(date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo') - interval '1 month', 'YYYY-MM-DD') AS m`);
    await withPlatform(tx => fees.closeMonth(tx, { userId: s.userId }, m));
    const [inv] = await withPlatform(tx => tx`SELECT fees_cents, credits_cents, total_cents, status FROM platform_invoices WHERE tenant_id = ${s.tenantId}`);
    expect({ fees: Number(inv.fees_cents), credits: Number(inv.credits_cents), total: Number(inv.total_cents), status: inv.status }).toEqual({ fees: 200, credits: 200, total: 0, status: 'zerada' });
  });

  it('webhook: loja desconhecida, token errado e corpo inválido são recusados', async () => {
    const s = await shop('pix-webhook');
    const hook = await hookOf(s);
    expect(await pix.handleWebhook(randomUUID(), 'x', event('pay_1'))).toMatchObject({ status: 404 });
    expect(await pix.handleWebhook(hook, 'token-errado', event('pay_1'))).toMatchObject({ status: 401 });
    expect(await pix.handleWebhook(hook, null, event('pay_1'))).toMatchObject({ status: 401 });
    expect(await pix.handleWebhook(hook, TOKENS.get(s.storeId)!, { nada: 1 })).toMatchObject({ status: 400 });
    // cobrança de outra loja, mesmo com o token certo desta loja: ignorada
    const other = await shop('pix-webhook-b');
    const r = await pixOrder(other);
    const p = await payOf(r.orderId);
    fake.pay(p.external_id);
    expect(await pix.handleWebhook(hook, TOKENS.get(s.storeId)!, event(p.external_id))).toMatchObject({ status: 200, result: 'ignorado' });
    expect((await payOf(r.orderId)).status).toBe('pendente');
  });

  it('não pago em 30 minutos: cobrança apagada no Asaas e pedido cancelado; pago depois → devolvido', async () => {
    const s = await shop('pix-vence');
    const r = await pixOrder(s);
    const p = await payOf(r.orderId);
    const later = new Date(Date.now() + 31 * 60_000);
    await pix.sweepExpired(s.storeId, later);
    expect(await payOf(r.orderId)).toMatchObject({ status: 'expirado', order_status: 'cancelado' });
    expect(fake.payments.get(p.external_id)!.deleted).toBe(true);
    const [o] = await withPlatform(tx => tx`SELECT cancel_reason FROM orders WHERE id = ${r.orderId}`);
    expect(o.cancel_reason).toBe('O Pix não foi pago em 30 minutos.');

    // Outro pedido: o cliente paga no último segundo, mas o pedido já foi cancelado pela loja → devolução automática
    const r2 = await pixOrder(s);
    const p2 = await payOf(r2.orderId);
    await withTenant(s.tenantId, tx => admin.cancelOrder(tx, s.storeId, s.who, r2.orderId, 'aguardando_pagamento', 'acabou o produto'));
    fake.pay(p2.external_id);
    await pix.syncPayment(r2.orderId);
    expect(await payOf(r2.orderId)).toMatchObject({ status: 'estornado', order_status: 'cancelado' });
    expect(fake.payments.get(p2.external_id)!.status).toBe('REFUNDED');
  });

  it('pedido pago e cancelado pela loja: o Pix é devolvido e não há taxa', async () => {
    const s = await shop('pix-cancela');
    const r = await pixOrder(s);
    const p = await payOf(r.orderId);
    fake.pay(p.external_id);
    await pix.syncPayment(r.orderId);
    await withTenant(s.tenantId, tx => admin.cancelOrder(tx, s.storeId, s.who, r.orderId, 'novo', 'cliente desistiu'));
    expect(await pix.settleCancelledOrder(r.orderId)).toBe('estornado');
    expect(await payOf(r.orderId)).toMatchObject({ status: 'estornado' });
    expect(await withPlatform(tx => tx`SELECT 1 FROM order_platform_fees WHERE order_id = ${r.orderId}`)).toHaveLength(0);
    const logs = await withPlatform(tx => tx`SELECT action FROM audit_logs WHERE target_id = ${r.orderId} AND action LIKE 'pagamento.%' ORDER BY id`);
    expect(logs.map(l => l.action)).toEqual(['pagamento.pix_recebido', 'pagamento.pix_devolvido']);
  });

  it('falha no Asaas: pedido cancelado com motivo claro; repetir o envio não duplica a cobrança', async () => {
    const s = await shop('pix-falha');
    fake.failures.set('POST /payments', 400);
    await expect(pixOrder(s)).rejects.toThrow('Não foi possível gerar o Pix');
    fake.failures.clear();
    const [o] = await withPlatform(tx => tx`SELECT o.status, o.cancel_reason, p.status AS pay FROM orders o JOIN order_payments p ON p.order_id = o.id WHERE o.store_id = ${s.storeId}`);
    expect(o).toMatchObject({ status: 'cancelado', pay: 'falhou' });

    const idem = randomUUID();
    const a = await pixOrder(s, idem, '11977771111');
    const created = fake.payments.size;
    const b = await pixOrder(s, idem, '11977771111');
    expect(b.orderId).toBe(a.orderId);
    expect(fake.payments.size).toBe(created);
    // startCharge de novo também não duplica
    await withPlatform(tx => tx`UPDATE order_payments SET status = 'criando' WHERE order_id = ${a.orderId}`);
    await pix.startCharge(a.orderId, '52998224725');
    expect(fake.payments.size).toBe(created);
  });

  it('sem conta conectada, sem carteira da plataforma ou CPF inválido: não aceita Pix online', async () => {
    const s = await shop('pix-sem-conta', { connect: false });
    await expect(pixOrder(s)).rejects.toThrow('não está disponível');
    expect(() => checkoutSchema.parse({ idempotencyKey: randomUUID(), expectedTotalCents: 1, items: [{ productId: randomUUID(), options: [], quantity: 1 }], name: 'Ana', phone: '11999998888', fulfillment: 'retirada', payment: 'pix', pixOnline: true, cpf: '111.111.111-11' })).toThrow('CPF válido');
    const c = await shop('pix-plataforma-off');
    const saved = process.env.ASAAS_PLATFORM_WALLET_ID;
    delete process.env.ASAAS_PLATFORM_WALLET_ID;
    try {
      expect((await withPlatform(tx => loadStorefront(tx, c.slug, null)))!.pixOnline).toBe(false);
      await expect(pixOrder(c)).rejects.toThrow('não está disponível');
    } finally { process.env.ASAAS_PLATFORM_WALLET_ID = saved; }
    // desligado pela loja
    await withTenant(c.tenantId, tx => pix.setPixEnabled(tx, c.storeId, c.who, false));
    expect((await withPlatform(tx => loadStorefront(tx, c.slug, null)))!.pixOnline).toBe(false);
  });

  it('isolamento: outra loja não vê a conta, a cobrança nem os avisos', async () => {
    const a = await shop('pix-iso-a');
    const b = await shop('pix-iso-b');
    const r = await pixOrder(a);
    await withTenant(b.tenantId, async tx => {
      expect(await tx`SELECT 1 FROM store_payment_accounts WHERE store_id = ${a.storeId}`).toHaveLength(0);
      expect(await tx`SELECT 1 FROM order_payments WHERE order_id = ${r.orderId}`).toHaveLength(0);
      expect(await tx`SELECT 1 FROM payment_events WHERE store_id = ${a.storeId}`).toHaveLength(0);
      expect(await pix.accountStatus(tx, a.storeId)).toBeNull();
    });
    await expect(withTenant(b.tenantId, tx => tx`INSERT INTO order_payments (tenant_id, store_id, order_id, amount_cents, expires_at)
      VALUES (${a.tenantId}, ${a.storeId}, ${r.orderId}, 100, now())`)).rejects.toThrow(/row-level security/);
    // não dá para desconectar com Pix aguardando
    await expect(withTenant(a.tenantId, tx => pix.disconnectAccount(tx, a.storeId, a.who))).rejects.toThrow('aguardando pagamento');
  });
});
