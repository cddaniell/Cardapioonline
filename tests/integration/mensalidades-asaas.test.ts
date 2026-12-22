import { describe, expect, it } from 'vitest';
import { withPlatform, withTenant } from '@/server/db';
import { classifySubscription, currentMonthly } from '@/server/billing/monthly-asaas';
import { newOwnerWithStore } from '../support/factory';

describe('mensalidade Asaas da plataforma', () => {
  it('isola as mensalidades e impede que uma loja faça alterações pelo escopo tenant', async () => {
    const a = await newOwnerWithStore('plano-asaas-a');
    const b = await newOwnerWithStore('plano-asaas-b');
    await withPlatform(tx => tx`
      INSERT INTO platform_monthly_subscriptions (tenant_id, plan_code, price_cents, provider_env,
        provider_customer_id, first_due_date)
      VALUES (${a.tenantId}, 'essencial', 7999, 'sandbox', 'cus_teste', '2027-01-01')`);
    const row = await withTenant(a.tenantId, tx => currentMonthly(tx, a.tenantId));
    expect(row?.price_cents).toBe(7999);
    expect(await withTenant(b.tenantId, tx => currentMonthly(tx, a.tenantId))).toBeNull();
    const change = await withTenant(a.tenantId, tx => tx`UPDATE platform_monthly_subscriptions SET price_cents = 1`);
    expect(change.count).toBe(0);
    const provider = { id: 'sub_teste', customer: 'cus_teste', externalReference: 'cardapio-mensal:' + row!.id,
      value: 79.99, cycle: 'MONTHLY', status: 'ACTIVE' };
    expect(classifySubscription(row!, provider)).toBe('ativa');
    expect(classifySubscription(row!, { ...provider, customer: 'cus_outra_loja' })).toBe('divergente');
    expect(classifySubscription(row!, { ...provider, value: 149.99 })).toBe('divergente');
    expect(classifySubscription(row!, { ...provider, cycle: 'YEARLY' })).toBe('divergente');
    expect(classifySubscription(row!, { ...provider, deleted: true })).toBe('inativa');
  });
});
