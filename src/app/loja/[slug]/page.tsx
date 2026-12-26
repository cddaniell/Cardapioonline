import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { withPlatform } from '@/server/db';
import { currentUser } from '@/server/auth/next';
import { loadStorefront } from '@/server/storefront/service';
import { SLUG_PATTERN } from '@/lib/slug';
import { readableOn, readableOnDark, textOn } from '@/lib/color';
import { stateLabel } from '@/lib/hours';
import { Vitrine } from './vitrine';
import { redirectIfMoved } from './moved';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const appUrl = () => (process.env.APP_URL ?? '').replace(/\/$/, '');

/**
 * Dados estruturados (schema.org) para o Google mostrar a loja na busca: nome, endereço, horário,
 * telefone e link do cardápio. Só dados que a página já mostra ao público. `<` escapado para
 * o JSON nunca fechar a tag script.
 */
function jsonLd(store: NonNullable<Awaited<ReturnType<typeof load>>>): string {
  const url = `${appUrl()}/loja/${store.slug}`;
  const abs = (u: string | null) => (u ? (u.startsWith('http') ? u : `${appUrl()}${u}`) : undefined);
  const data = {
    '@context': 'https://schema.org',
    '@type': 'Restaurant',
    name: store.name,
    description: store.description || undefined,
    url, hasMenu: url, servesCuisine: store.segment || undefined,
    image: abs(store.coverLargeUrl ?? store.logoUrl),
    logo: abs(store.logoUrl),
    telephone: store.whatsapp ? `+${((d: string) => (d.length <= 11 ? `55${d}` : d))(store.whatsapp.replace(/\D/g, ''))}` : undefined,
    address: store.city ? {
      '@type': 'PostalAddress', streetAddress: store.address || undefined,
      addressLocality: store.city, addressRegion: store.state || undefined, addressCountry: 'BR',
    } : undefined,
    geo: store.location ? { '@type': 'GeoCoordinates', latitude: store.location.lat, longitude: store.location.lng } : undefined,
    openingHoursSpecification: store.weekly.map(h => ({
      '@type': 'OpeningHoursSpecification', dayOfWeek: `https://schema.org/${DAYS[h.weekday]}`, opens: h.opens, closes: h.closes,
    })),
    paymentAccepted: [store.payments.cash && 'Dinheiro', store.payments.card && 'Cartão', store.payments.pix && 'Pix'].filter(Boolean).join(', ') || undefined,
  };
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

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
    // Cardápio instalável (adicionar à tela inicial) só da loja publicada.
    ...(store.preview ? {} : { manifest: `/loja/${store.slug}/manifest.webmanifest` }),
    appleWebApp: { capable: true, title: store.name.slice(0, 12), statusBarStyle: 'default' },
    ...(store.logoUrl ? { icons: { apple: store.logoUrl } } : {}),
  };
}

export default async function StorePage({ params, searchParams }: Params) {
  const { slug } = await params;
  const store = await load(slug, (await searchParams).previa === '1');
  if (!store) { await redirectIfMoved(slug); notFound(); }
  const now = new Date();
  const colors = {
    primary: store.primaryColor, onPrimary: textOn(store.primaryColor),
    accent: readableOn(store.primaryColor), accentDark: readableOnDark(store.primaryColor), header: store.secondaryColor, onHeader: textOn(store.secondaryColor),
  };
  const status = store.status ? { kind: store.status.state, ...stateLabel(store.status, now, store.timezone) } : null;
  return <>
    {!store.preview && !store.demo && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(store) }} />}
    <Vitrine store={store} colors={colors} status={status} />
  </>;
}
