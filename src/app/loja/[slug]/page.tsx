import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { withPlatform } from '@/server/db';
import { currentUser } from '@/server/auth/next';
import { loadStorefront } from '@/server/storefront/service';
import { SLUG_PATTERN } from '@/lib/slug';
import { readableOn, textOn } from '@/lib/color';
import { stateLabel } from '@/lib/hours';
import { Vitrine } from './vitrine';
import { redirectIfMoved } from './moved';

type Params = { params: Promise<{ slug: string }>; searchParams: Promise<{ previa?: string }> };

/** Loja publicada; ou prévia (?previa=1) para quem tem vínculo ativo com o estabelecimento. */
const load = cache(async (slug: string, preview: boolean) => {
  if (!SLUG_PATTERN.test(slug)) return null;
  const user = preview ? await currentUser() : null;
  return withPlatform(tx => loadStorefront(tx, slug, user?.userId ?? null));
});

export async function generateMetadata({ params, searchParams }: Params): Promise<Metadata> {
  const store = await load((await params).slug, (await searchParams).previa === '1');
  if (!store) return { title: 'Loja não encontrada', robots: { index: false } };
  const description = store.description || `${store.segment}${store.city ? ` em ${store.city}` : ''}. Veja o cardápio e faça seu pedido.`;
  const image = store.coverLargeUrl ?? store.logoUrl ?? '/img/compartilhar.jpg';
  return {
    title: store.name, description,
    robots: store.preview || store.demo ? { index: false } : undefined,
    openGraph: { title: store.name, description, type: 'website', locale: 'pt_BR', url: `/loja/${store.slug}`, images: [{ url: image }] },
    twitter: { card: 'summary_large_image', title: store.name, description, images: [image] },
  };
}

export default async function StorePage({ params, searchParams }: Params) {
  const { slug } = await params;
  const store = await load(slug, (await searchParams).previa === '1');
  if (!store) { await redirectIfMoved(slug); notFound(); }
  const now = new Date();
  const colors = {
    primary: store.primaryColor, onPrimary: textOn(store.primaryColor),
    accent: readableOn(store.primaryColor), header: store.secondaryColor, onHeader: textOn(store.secondaryColor),
  };
  const status = store.status ? { kind: store.status.state, ...stateLabel(store.status, now, store.timezone) } : null;
  return <Vitrine store={store} colors={colors} status={status} />;
}
