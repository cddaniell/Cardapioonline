import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { MapPin, MessageCircle } from 'lucide-react';
import { withPlatform } from '@/server/db';
import { currentUser } from '@/server/auth/next';
import { findPublicStore } from '@/server/tenants/service';
import { SLUG_PATTERN } from '@/lib/slug';

type Params = { params: Promise<{ slug: string }>; searchParams: Promise<{ previa?: string }> };

/** Loja publicada, ou prévia para quem tem vínculo ativo com o estabelecimento. */
const loadStore = cache(async (slug: string, preview: boolean) => {
  if (!SLUG_PATTERN.test(slug)) return null;
  const published = await withPlatform(tx => findPublicStore(tx, slug));
  if (published || !preview) return published ? { ...published, preview: false } : null;
  const user = await currentUser();
  if (!user) return null;
  const [s] = await withPlatform(tx => tx<{ name: string; slug: string; segment: string; description: string; whatsapp: string | null; city: string | null; state: string | null; primary_color: string; secondary_color: string }[]>`
    SELECT s.name, s.slug, s.segment, s.description, s.whatsapp, s.city, s.state, s.primary_color, s.secondary_color
    FROM stores s JOIN tenant_memberships m ON m.tenant_id = s.tenant_id AND m.user_id = ${user.userId} AND m.status = 'ativo'
    WHERE s.slug = ${slug} AND s.deleted_at IS NULL`);
  return s ? { ...s, preview: true } : null;
});

export async function generateMetadata({ params, searchParams }: Params): Promise<Metadata> {
  const store = await loadStore((await params).slug, (await searchParams).previa === '1');
  if (!store) return { title: 'Loja não encontrada', robots: { index: false } };
  const description = store.description || `${store.segment}${store.city ? ` em ${store.city}` : ''}. Faça seu pedido online.`;
  return {
    title: store.name, description,
    robots: store.preview ? { index: false } : undefined,
    openGraph: { title: store.name, description, type: 'website', locale: 'pt_BR', url: `/loja/${store.slug}` },
  };
}

export default async function StorePage({ params, searchParams }: Params) {
  const store = await loadStore((await params).slug, (await searchParams).previa === '1');
  if (!store) notFound();
  const style = { '--store-primary': store.primary_color, '--store-secondary': store.secondary_color } as React.CSSProperties;
  return (
    <div style={style} className="min-h-dvh bg-white dark:bg-stone-950">
      {store.preview && <p className="bg-amber-400 px-4 py-2 text-center text-sm text-stone-950">Prévia: este cardápio ainda não está publicado. Só você e sua equipe podem vê-lo.</p>}
      <header className="bg-[var(--store-secondary)] px-4 pb-8 pt-10 text-white">
        <div className="mx-auto max-w-2xl">
          <div aria-hidden className="mb-4 grid size-16 place-items-center rounded-2xl bg-[var(--store-primary)] text-2xl font-bold">{store.name[0]}</div>
          <h1 className="text-2xl font-bold">{store.name}</h1>
          <p className="mt-1 text-white/80">{store.segment}</p>
          {store.description && <p className="mt-3 text-white/90">{store.description}</p>}
          {store.city && <p className="mt-3 flex items-center gap-1 text-sm text-white/80"><MapPin className="size-4" aria-hidden />{store.city}{store.state ? ` – ${store.state}` : ''}</p>}
        </div>
      </header>
      <main className="mx-auto max-w-2xl px-4 py-8">
        <div className="rounded-2xl border border-stone-200 p-6 text-center dark:border-stone-800">
          <p className="font-medium">O cardápio desta loja está sendo preparado.</p>
          <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">Enquanto isso, fale direto com o estabelecimento.</p>
          {store.whatsapp && (
            <a href={`https://wa.me/55${store.whatsapp.replace(/^55/, '')}`} target="_blank" rel="noopener noreferrer"
              className="mt-4 inline-flex h-12 items-center gap-2 rounded-xl bg-[var(--store-primary)] px-6 font-medium text-white">
              <MessageCircle className="size-5" aria-hidden />Chamar no WhatsApp
            </a>
          )}
        </div>
      </main>
    </div>
  );
}
