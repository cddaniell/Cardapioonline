import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { withPlatform } from '@/server/db';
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
    return found ? { store: found.store, loyalty: await loyaltySettings(tx, found.storeId) } : null;
  });
  if (!result) { await redirectIfMoved(slug, '/finalizar'); notFound(); }
  const { store, loyalty } = result;
  if (store.demo) redirect(`/loja/${store.slug}`);
  const now = new Date();
  const status = store.status ? { kind: store.status.state, ...stateLabel(store.status, now, store.timezone) } : null;
  const colors = { primary: store.primaryColor, onPrimary: textOn(store.primaryColor), accent: readableOn(store.primaryColor) };
  return <Checkout store={store} colors={colors} status={status} loyaltyUnit={loyalty.enabled ? loyalty.unit_cents : null} />;
}
