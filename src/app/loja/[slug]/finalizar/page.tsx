import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { withPlatform } from '@/server/db';
import { hasCoupons } from '@/server/marketing/coupons';
import { loyaltySettings } from '@/server/loyalty/service';
import { loadStorefrontWithIds } from '@/server/storefront/service';
import { SLUG_PATTERN } from '@/lib/slug';
import { readableOn, textOn } from '@/lib/color';
import { stateLabel } from '@/lib/hours';
import { Checkout } from './checkout';
import { redirectIfMoved } from '../moved';

export const metadata: Metadata = { title: 'Finalizar pedido', robots: { index: false } };

export default async function CheckoutPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!SLUG_PATTERN.test(slug)) notFound();
  const result = await withPlatform(async tx => {
    const found = await loadStorefrontWithIds(tx, slug, null);
    if (!found) return null;
    const [connected] = await tx`SELECT 1 FROM whatsapp_accounts WHERE store_id = ${found.storeId} AND enabled AND webhook_verified_at IS NOT NULL`;
    return { store: found.store, loyalty: await loyaltySettings(tx, found.storeId), marketing: !!connected, coupons: await hasCoupons(tx, found.storeId) };
  });
  if (!result) { await redirectIfMoved(slug, '/finalizar'); notFound(); }
  const { store, loyalty, marketing, coupons } = result;
  if (store.demo) redirect(`/loja/${store.slug}`);
  const now = new Date();
  const status = store.status ? { kind: store.status.state, ...stateLabel(store.status, now, store.timezone) } : null;
  const colors = { primary: store.primaryColor, onPrimary: textOn(store.primaryColor), accent: readableOn(store.primaryColor) };
  return <Checkout store={store} colors={colors} status={status} loyaltyUnit={loyalty.enabled ? loyalty.unit_cents : null} marketingAvailable={marketing} couponsAvailable={coupons} />;
}
