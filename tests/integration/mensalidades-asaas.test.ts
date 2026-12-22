import { describe, expect, it, vi } from 'vitest';
import { withPlatform, withTenant } from '@/server/db';
import { asaas } from '@/server/payments/asaas';
import { classifySubscription, currentMonthly, listMonthlyPayments, syncMonthlyPayments } from '@/server/billing/monthly-asaas';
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

  it('concilia parcelas separadamente, mantém uma linha por pagamento e protege contra troca de cliente', async () => {
    const owner = await newOwnerWithStore('parcelas-asaas');
    const other = await newOwnerWithStore('parcelas-outra-loja');
    await withPlatform(tx => tx`
      INSERT INTO platform_monthly_subscriptions (tenant_id, plan_code, price_cents, provider_env,
        provider_customer_id, provider_subscription_id, status, first_due_date)
      VALUES (${owner.tenantId}, 'essencial', 7999, 'sandbox', 'cus_parcelas', 'sub_parcelas', 'ativa', '2027-01-01')`);
    const row = await withTenant(owner.tenantId, tx => currentMonthly(tx, owner.tenantId));
    expect(row).not.toBeNull();
    const subscription = row!;
    const payment = { id: 'pay_parcelas', customer: 'cus_parcelas', subscription: 'sub_parcelas',
      dueDate: '2027-01-01', value: 79.99, status: 'CONFIRMED' };
    const provider = vi.spyOn(asaas, 'listSubscriptionPayments');
    const rows = () => withTenant(owner.tenantId, tx => listMonthlyPayments(tx, subscription.id));
    try {
      provider.mockResolvedValue({ hasMore: false, data: [payment] });
      expect(await syncMonthlyPayments(subscription, 'chave-de-teste', 'sub_parcelas')).toBe(1);
      expect(await rows()).toMatchObject([{ amount_cents: 7999, due_date: '2027-01-01', status: 'confirmada' }]);
      provider.mockResolvedValue({ hasMore: false, data: [{ ...payment, status: 'RECEIVED' }] });
      await syncMonthlyPayments(subscription, 'chave-de-teste', 'sub_parcelas');
      expect(await rows()).toMatchObject([{ status: 'recebida' }]);
      expect(await withTenant(other.tenantId, tx => listMonthlyPayments(tx, subscription.id))).toEqual([]);
      const update = await withTenant(owner.tenantId, tx => tx`UPDATE platform_monthly_payments SET status = 'recebida' WHERE subscription_id = ${subscription.id}`);
      expect(update.count).toBe(0);

      provider.mockResolvedValue({ hasMore: false, data: [{ ...payment, customer: 'cus_intruso' }] });
      await expect(syncMonthlyPayments(subscription, 'chave-de-teste', 'sub_parcelas')).rejects.toThrow(/outro cliente|outra assinatura/);
      expect(await rows()).toMatchObject([{ status: 'recebida' }]);
      provider.mockResolvedValue({ hasMore: false, data: [{ ...payment, value: 149.99, status: 'RECEIVED' }] });
      await syncMonthlyPayments(subscription, 'chave-de-teste', 'sub_parcelas');
      expect(await rows()).toMatchObject([{ status: 'divergente' }]);
    } finally {
      provider.mockRestore();
    }
  });

});
