import { describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { withPlatform, withTenant } from '@/server/db';
import * as menu from '@/server/menu/service';
import * as ops from '@/server/stores/settings';
import * as admin from '@/server/orders/admin';
import * as staff from '@/server/staff/service';
import { placeOrder } from '@/server/orders/checkout';
import { aiPlanDailyLimit, cancelSubscription, loadSubscription, phaseOf, setCourtesy, subscribe, trialAvailable } from '@/server/billing/subscription';
import { closeMonth, listTenantInvoices } from '@/server/billing/invoices';
import { needsTermsAcceptance, recordAcceptance } from '@/server/legal/terms';
import { saveCompany } from '@/server/admin/config';
import { checkoutSchema } from '@/lib/order-validation';
import { fulfillmentSchema } from '@/lib/store-validation';
import { productSchema } from '@/lib/menu-validation';
import { proratedCents, monthlyPlan } from '@/lib/monthly-pricing';
import { TERMS_VERSION } from '@/lib/legal';
import { newOwnerWithStore } from '../support/factory';

const CPF = '529.982.247-25';
const CNPJ = '11.222.333/0001-81';
let docSeq = 0;
/** CPF válido diferente a cada chamada (cada loja de teste usa o seu). */
function cpf() {
  const base = String(100_000_000 + (++docSeq * 7919) % 899_999_999).padStart(9, '0').split('').map(Number);
  const dv = (ns: number[]) => { const r = (ns.reduce((acc, n, i) => acc + n * (ns.length + 1 - i), 0) * 10) % 11; return r === 10 ? 0 : r; };
  const d1 = dv(base); const d2 = dv([...base, d1]);
  return [...base, d1, d2].join('');
}

async function shop(label: string) {
  const s = await newOwnerWithStore(label);
  const who = { tenantId: s.tenantId, userId: s.userId };
  const ids = await withTenant(s.tenantId, async tx => {
    await ops.saveFulfillment(tx, s.storeId, who, fulfillmentSchema.parse({ delivery: 'on', pickup: 'on', cash: 'on', pix: 'on', pickupEta: '15',
      areas: JSON.stringify([{ name: 'Centro', fee: '5,00', minOrder: '', eta: 40, active: true }]) }));
    const cat = await menu.saveCategory(tx, s.storeId, { ...who, canChangePrice: true }, { name: 'Lanches', description: '', kind: 'normal', pizzaMaxFlavors: 2 });
    const product = await menu.saveProduct(tx, s.storeId, { ...who, canChangePrice: true }, productSchema.parse({ categoryId: cat, name: 'X-Burguer', description: '', price: '20,00', sizes: [], groupIds: [], available: 'on' }), null);
    await tx`UPDATE stores SET is_published = true WHERE id = ${s.storeId}`;
    return { product };
  });
  return { ...s, who, ...ids };
}
type Shop = Awaited<ReturnType<typeof shop>>;

const place = (s: Shop, phone = '11988887777') => withPlatform(tx => placeOrder(tx, s.slug, checkoutSchema.parse({
  idempotencyKey: randomUUID(), expectedTotalCents: 2000, items: [{ productId: s.product, options: [], quantity: 1, notes: '' }],
  name: 'Maria Cliente', phone, fulfillment: 'retirada', areaId: null, payment: 'pix', changeFor: '', notes: '',
}), { ip: null }));
const finish = async (s: Shop, id: string) => {
  for (const [a, b] of [['novo', 'confirmado'], ['confirmado', 'em_preparo'], ['em_preparo', 'pronto_retirada'], ['pronto_retirada', 'concluido']] as const)
    await withTenant(s.tenantId, tx => admin.changeStatus(tx, s.storeId, s.who, id, a, b));
};
const sub = (s: { tenantId: string; userId: string }, extra: Partial<Parameters<typeof subscribe>[1]> = {}) =>
  withPlatform(tx => subscribe(tx, { tenantId: s.tenantId, userId: s.userId, planCode: 'profissional', billingName: 'Loja Teste Ltda', billingDocument: cpf(), acceptedTerms: true, ...extra }));

describe('assinatura com 14 dias grátis', () => {
  it('a conta nasce aguardando assinatura; assinar começa o teste uma vez só; cancelar e voltar não dá outro teste', async () => {
    const s = await newOwnerWithStore('assina');
    expect(phaseOf(await withTenant(s.tenantId, tx => loadSubscription(tx, s.tenantId)))).toBe('assinar');
    expect(await withPlatform(tx => trialAvailable(tx, s.tenantId))).toBe(true);

    await expect(sub(s, { billingDocument: '111.111.111-11' })).rejects.toThrow(/CPF ou CNPJ inválido/);
    await expect(sub(s, { acceptedTerms: false })).rejects.toThrow(/como funciona a cobrança/);
    await expect(sub(s, { planCode: 'ouro' })).rejects.toThrow(/Escolha um dos planos/);

    const now = new Date('2026-05-10T15:00:00Z');
    const r = await sub(s, { now, billingDocument: CNPJ });
    expect(r).toMatchObject({ firstTime: true, status: 'teste' });
    expect(r.trialEndsAt!.getTime() - now.getTime()).toBe(14 * 86_400_000);
    const cur = await withTenant(s.tenantId, tx => loadSubscription(tx, s.tenantId));
    expect(cur).toMatchObject({ status: 'teste', planCode: 'profissional', billingDocument: '11222333000181' });
    expect(phaseOf(cur, new Date('2026-05-20T00:00:00Z'))).toBe('teste');
    expect(phaseOf(cur, new Date('2026-05-25T00:00:00Z'))).toBe('ativa');
    await expect(sub(s)).rejects.toThrow(/já tem uma assinatura/);

    await withPlatform(tx => tx`UPDATE stores SET is_published = true WHERE tenant_id = ${s.tenantId}`);
    await withPlatform(tx => cancelSubscription(tx, { tenantId: s.tenantId, userId: s.userId }));
    expect(phaseOf(await withTenant(s.tenantId, tx => loadSubscription(tx, s.tenantId)))).toBe('assinar');
    const [store] = await withPlatform(tx => tx`SELECT is_published FROM stores WHERE tenant_id = ${s.tenantId}`);
    expect(store.is_published).toBe(false);

    expect(await withPlatform(tx => trialAvailable(tx, s.tenantId))).toBe(false);
    const again = await sub(s, { billingDocument: CNPJ });
    expect(again).toMatchObject({ firstTime: false, status: 'ativa', trialEndsAt: null });
    const logs = await withTenant(s.tenantId, tx => tx`SELECT action FROM audit_logs WHERE action LIKE 'assinatura.%' ORDER BY id`);
    expect(logs.map(l => l.action)).toEqual(['assinatura.confirmada', 'assinatura.cancelada', 'assinatura.confirmada']);
  });

  it('o mesmo CPF ou CNPJ não ganha outro teste grátis em outra loja', async () => {
    const a = await newOwnerWithStore('doc-a');
    const b = await newOwnerWithStore('doc-b');
    await sub(a, { billingDocument: CPF });
    await expect(sub(b, { billingDocument: CPF })).rejects.toThrow(/já usou os 14 dias grátis/);
    expect(phaseOf(await withTenant(b.tenantId, tx => loadSubscription(tx, b.tenantId)))).toBe('assinar');
  });

  it('cortesia: isenta, sem precisar assinar; o superadmin liga e desliga', async () => {
    const s = await newOwnerWithStore('cortesia');
    await withPlatform(tx => setCourtesy(tx, { userId: s.userId }, s.tenantId, true));
    expect(phaseOf(await withTenant(s.tenantId, tx => loadSubscription(tx, s.tenantId)))).toBe('cortesia');
    await expect(sub(s)).rejects.toThrow(/já tem uma assinatura/);
    await expect(withPlatform(tx => cancelSubscription(tx, { tenantId: s.tenantId, userId: s.userId }))).rejects.toThrow();
  });

  it('isolamento: uma loja não vê a assinatura de outra', async () => {
    const a = await newOwnerWithStore('iso-a');
    const b = await newOwnerWithStore('iso-b');
    await sub(a);
    expect(await withTenant(b.tenantId, tx => tx`SELECT 1 FROM subscriptions WHERE tenant_id = ${a.tenantId}`)).toHaveLength(0);
  });
});

describe('limite diário da IA por plano', () => {
  it('teste e cortesia sem limite; depois, o do plano do mês; a variável do servidor só abaixa', async () => {
    const s = await newOwnerWithStore('ia-plano');
    const now = new Date('2026-06-10T12:00:00Z');
    await sub(s, { now: new Date('2026-06-01T12:00:00Z') });
    expect(await withPlatform(tx => aiPlanDailyLimit(tx, s.tenantId, null, now))).toBe(Infinity);
    const after = new Date('2026-06-20T12:00:00Z');
    expect(await withPlatform(tx => aiPlanDailyLimit(tx, s.tenantId, null, after))).toBe(Infinity); // Pro: sem limite
    expect(await withPlatform(tx => aiPlanDailyLimit(tx, s.tenantId, 50, after))).toBe(50);
    const e = await newOwnerWithStore('ia-essencial');
    await sub(e, { planCode: 'essencial', now: new Date('2026-06-01T12:00:00Z') });
    expect(await withPlatform(tx => aiPlanDailyLimit(tx, e.tenantId, null, after))).toBe(100); // Essencial: 100 por dia
    const c = await newOwnerWithStore('ia-cortesia');
    await withPlatform(tx => setCourtesy(tx, { userId: c.userId }, c.tenantId, true));
    expect(await withPlatform(tx => aiPlanDailyLimit(tx, c.tenantId, null, after))).toBe(Infinity);
  });

  it('sem plano ou com a mensalidade atrasada, a IA para (limite 0)', async () => {
    const semPlano = await newOwnerWithStore('ia-sem-plano');
    expect(await withPlatform(tx => aiPlanDailyLimit(tx, semPlano.tenantId, null))).toBe(0);
    const s = await newOwnerWithStore('ia-atraso');
    await sub(s, { now: new Date('2026-06-01T12:00:00Z') });
    await withPlatform(tx => tx`UPDATE subscriptions SET status = 'inadimplente' WHERE tenant_id = ${s.tenantId}`);
    expect(await withPlatform(tx => aiPlanDailyLimit(tx, s.tenantId, null, new Date('2026-06-20T12:00:00Z')))).toBe(0);
  });
});

describe('fechamento do mês', () => {
  it('cobra proporcional depois do teste, no plano da quantidade de pedidos; cortesia e teste não pagam; não duplica', async () => {
    // Março de 2021 (31 dias). A assina em 01/03 ao meio-dia: o teste vai até 15/03 e a cobrança, de 15/03 a 31/03.
    const A = await shop('fecha-a');
    await sub(A, { now: new Date('2021-03-01T15:00:00Z'), planCode: 'rede' });
    // B assinou em 20/03: ainda em teste no fim do mês, não paga.
    const B = await newOwnerWithStore('fecha-b');
    await sub(B, { now: new Date('2021-03-20T15:00:00Z') });
    // C é cortesia.
    const C = await newOwnerWithStore('fecha-c');
    await withPlatform(tx => setCourtesy(tx, { userId: C.userId }, C.tenantId, true, new Date('2021-03-01T15:00:00Z')));

    // Pedidos de A: dois concluídos depois do teste, um cancelado e um concluído durante o teste.
    const o1 = await place(A, '11911110001'); await finish(A, o1.orderId);
    const o2 = await place(A, '11911110002'); await finish(A, o2.orderId);
    const o3 = await place(A, '11911110003');
    await withTenant(A.tenantId, tx => admin.cancelOrder(tx, A.storeId, A.who, o3.orderId, 'novo', 'cliente desistiu'));
    const o4 = await place(A, '11911110004'); await finish(A, o4.orderId);
    await withPlatform(async tx => {
      await tx`UPDATE orders SET created_at = '2021-03-20T15:00:00Z' WHERE id IN (${o1.orderId}, ${o2.orderId}, ${o3.orderId})`;
      await tx`UPDATE orders SET created_at = '2021-03-05T15:00:00Z' WHERE id = ${o4.orderId}`;
    });

    const r = await withPlatform(tx => closeMonth(tx, { userId: A.userId }, '2021-03-01', new Date('2021-04-05T12:00:00Z')));
    expect(r.created).toBeGreaterThanOrEqual(1);
    const [inv] = await withTenant(A.tenantId, tx => listTenantInvoices(tx, A.tenantId));
    // 2 pedidos → Essencial (o plano do mês segue a quantidade de pedidos, para cima ou para baixo)
    expect(inv).toMatchObject({ planCode: 'essencial', ordersCount: 2, billableDays: 17, daysInMonth: 31, status: 'a_pagar' });
    expect(inv.totalCents).toBe(proratedCents(monthlyPlan('essencial')!.cents, 17, 31));
    expect(await withTenant(B.tenantId, tx => listTenantInvoices(tx, B.tenantId))).toEqual([]);
    expect(await withTenant(C.tenantId, tx => listTenantInvoices(tx, C.tenantId))).toEqual([]);
    // o teste que acabou vira assinatura ativa, com o plano do mês fechado
    expect(await withTenant(A.tenantId, tx => loadSubscription(tx, A.tenantId))).toMatchObject({ status: 'ativa', planCode: 'essencial' });

    // rodar de novo não duplica; mês anterior depois do mais novo é recusado
    const again = await withPlatform(tx => closeMonth(tx, { userId: A.userId }, '2021-03-01', new Date('2021-04-05T12:00:00Z')));
    expect(again.created).toBe(0);
    await expect(withPlatform(tx => closeMonth(tx, { userId: A.userId }, '2021-02-01', new Date('2021-04-05T12:00:00Z')))).rejects.toThrow(/em ordem/);
    await expect(withPlatform(tx => closeMonth(tx, { userId: A.userId }, '2021-04-01', new Date('2021-04-20T12:00:00Z')))).rejects.toThrow(/ainda não terminou/);
  });
});

describe('aceite dos termos', () => {
  it('a conta nasce com a prova do aceite, que não pode ser alterada nem apagada', async () => {
    const s = await newOwnerWithStore('aceite');
    const rows = await withPlatform(tx => tx`SELECT id, version, context FROM term_acceptances WHERE user_id = ${s.userId}`);
    expect(rows.map(r => [r.version, r.context])).toEqual([[TERMS_VERSION, 'cadastro']]);
    const upd = await withPlatform(tx => tx`UPDATE term_acceptances SET version = 'falsa' WHERE user_id = ${s.userId}`);
    expect(upd.count).toBe(0);
    const del = await withPlatform(tx => tx`DELETE FROM term_acceptances WHERE user_id = ${s.userId}`);
    expect(del.count).toBe(0);
    expect(await withPlatform(tx => tx`SELECT version FROM term_acceptances WHERE user_id = ${s.userId}`)).toHaveLength(1);
    // a loja (escopo do tenant) não lê a tabela de provas
    expect(await withTenant(s.tenantId, tx => tx`SELECT 1 FROM term_acceptances`)).toHaveLength(0);
  });

  it('termos novos pedem novo aceite; funcionário cadastrado pela loja aceita no primeiro acesso', async () => {
    const s = await newOwnerWithStore('novo-aceite');
    expect(needsTermsAcceptance(TERMS_VERSION)).toBe(false);
    expect(needsTermsAcceptance('2000-01-01')).toBe(true);
    expect(needsTermsAcceptance(null)).toBe(true);
    await withPlatform(tx => tx`UPDATE users SET terms_version = '2000-01-01' WHERE id = ${s.userId}`);
    await withPlatform(tx => recordAcceptance(tx, { userId: s.userId, context: 'novo_aceite', ip: '203.0.113.9', userAgent: 'Navegador de teste' }));
    const [u] = await withPlatform(tx => tx`SELECT terms_version FROM users WHERE id = ${s.userId}`);
    expect(u.terms_version).toBe(TERMS_VERSION);
    const [last] = await withPlatform(tx => tx`SELECT context, host(ip) AS ip, user_agent FROM term_acceptances WHERE user_id = ${s.userId} ORDER BY id DESC LIMIT 1`);
    expect({ ...last }).toEqual({ context: 'novo_aceite', ip: '203.0.113.9', user_agent: 'Navegador de teste' });
    const audit = await withPlatform(tx => tx`SELECT metadata FROM audit_logs WHERE actor_user_id = ${s.userId} AND action = 'termos.aceitos' ORDER BY id`);
    expect(audit).toHaveLength(2);

    const email = `func-${randomUUID().slice(0, 8)}@exemplo.test`;
    const r = await withTenant(s.tenantId, tx => staff.addStaff(tx, { ...s, roleKey: 'proprietario' }, { name: 'Caio Atendente', email, whatsapp: '11966665555', roleKey: 'atendente', password: 'senha-inicial-123' }));
    const [f] = await withPlatform(tx => tx`SELECT terms_version, terms_accepted_at FROM users WHERE id = ${r.userId}`);
    expect(f).toMatchObject({ terms_version: null, terms_accepted_at: null });
    expect(needsTermsAcceptance(f.terms_version)).toBe(true);
  });
});

describe('dados da empresa', () => {
  it('valida o CNPJ, guarda vazio como nulo e registra na auditoria', async () => {
    const s = await newOwnerWithStore('empresa');
    await expect(withPlatform(tx => saveCompany(tx, { userId: s.userId }, { razaoSocial: 'X', cnpj: '11.111.111/1111-11', endereco: '', foro: '', emailPrivacidade: '', encarregado: '' }))).rejects.toThrow(/CNPJ ou CPF inválido/);
    await withPlatform(tx => saveCompany(tx, { userId: s.userId }, { razaoSocial: 'NextMenu Tecnologia Ltda', cnpj: CNPJ, endereco: 'Rua A, 1, São Paulo/SP', foro: 'São Paulo/SP', emailPrivacidade: '', encarregado: '' }));
    const [row] = await withPlatform(tx => tx`SELECT value FROM platform_settings WHERE key = 'empresa'`);
    expect(row.value).toMatchObject({ razaoSocial: 'NextMenu Tecnologia Ltda', cnpj: '11222333000181', foro: 'São Paulo/SP', emailPrivacidade: null });
    const logs = await withPlatform(tx => tx`SELECT 1 FROM audit_logs WHERE action = 'plataforma.dados_empresa_alterados' AND actor_user_id = ${s.userId}`);
    expect(logs).toHaveLength(1);
  });
});
