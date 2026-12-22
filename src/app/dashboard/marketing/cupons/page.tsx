import Link from 'next/link';
import type { Metadata } from 'next';
import { Badge, Card, EmptyState, PageHeader } from '@/components/ui/card';
import { formatCents } from '@/lib/money';
import { requireTenant } from '@/server/auth/next';
import { can } from '@/server/authz/access';
import { hasFeature } from '@/server/authz/entitlements';
import { withTenant } from '@/server/db';
import { listCoupons } from '@/server/marketing/coupons';
import { storeForOrders } from '@/server/orders/admin';
import { CouponForm } from './form';

export const metadata: Metadata = { title: 'Cupons' };

export default async function CouponsPage() {
  const { access } = await requireTenant();
  const title = <PageHeader title="Cupons" description="Descontos fixos sobre os produtos no cardápio online."
    actions={<Link className="text-sm font-medium text-brand-700 underline dark:text-neon" href="/dashboard/marketing">Campanhas</Link>} />;
  if (!can(access, 'marketing.gerenciar') || !hasFeature(access.entitlements, 'campanhas'))
    return <>{title}<EmptyState title="Cupons indisponíveis para seu acesso." /></>;
  const coupons = await withTenant(access.tenantId, async tx => listCoupons(tx, (await storeForOrders(tx)).id));
  return <>
    {title}
    <div className="grid items-start gap-4 xl:grid-cols-2">
      <Card><h2 className="mb-3 text-lg font-semibold">Novo cupom</h2><CouponForm /></Card>
      <Card>
        <h2 className="mb-3 text-lg font-semibold">Cupons da loja</h2>
        {coupons.length ? <ul className="space-y-2">{coupons.map(coupon => (
          <li className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 p-3 dark:border-stone-700" key={coupon.id}>
            <div>
              <p className="flex items-center gap-2 font-semibold">{coupon.code} <Badge>{!coupon.enabled ? 'Desativado' : coupon.expires_at && coupon.expires_at <= new Date() ? 'Expirado' : 'Ativo'}</Badge></p>
              <p className="text-sm text-stone-600 dark:text-stone-400">{formatCents(coupon.discount_cents)} de desconto a partir de {formatCents(coupon.min_subtotal_cents)} · limite de {coupon.max_uses}</p>
            </div>
            {coupon.enabled && <CouponForm id={coupon.id} />}
          </li>
        ))}</ul> : <EmptyState title="Nenhum cupom criado." />}
      </Card>
    </div>
  </>;
}
