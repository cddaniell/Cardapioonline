import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { withPlatform } from '@/server/db';
import { loadStorefront } from '@/server/storefront/service';
import { SLUG_PATTERN } from '@/lib/slug';
import { PRIVACY_DEADLINE_DAYS } from '@/lib/privacy';
import { PrivacyForm } from './form';
import { redirectIfMoved } from '../moved';

export const metadata: Metadata = { title: 'Seus dados e privacidade', robots: { index: false } };

/** Página pública: o cliente pede para ver ou apagar os dados dos pedidos que fez nesta loja. */
export default async function StorePrivacyPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!SLUG_PATTERN.test(slug)) notFound();
  const store = await withPlatform(tx => loadStorefront(tx, slug, null));
  if (!store) await redirectIfMoved(slug, '/privacidade');
  if (!store || store.demo) notFound();
  return (
    <main className="mx-auto max-w-xl space-y-5 px-4 py-6 text-[17px] text-stone-900 dark:text-stone-100">
      <Link href={`/loja/${store.slug}`} className="inline-flex h-11 items-center gap-1 font-medium underline"><ArrowLeft className="size-5" aria-hidden />Voltar ao cardápio</Link>
      <h1 className="text-2xl font-bold">Seus dados em {store.name}</h1>
      <div className="space-y-2 text-stone-700 dark:text-stone-300">
        <p>Quando você faz um pedido, a loja guarda seu nome, telefone, endereço (se for entrega) e o que você pediu. Ela usa esses dados só para preparar e entregar o pedido.</p>
        <p>Aqui você pode pedir para <strong>ver</strong> esses dados ou para <strong>apagar</strong>. A loja confirma com você pelo WhatsApp do telefone informado e responde em até {PRIVACY_DEADLINE_DAYS} dias.</p>
        <p className="text-sm">Ao apagar, seu nome, telefone, endereço e observações saem dos pedidos. Ficam só os valores e os itens, que a loja precisa para as contas dela. <Link href="/privacidade" className="underline">Política de privacidade</Link></p>
      </div>
      <PrivacyForm slug={store.slug} />
    </main>
  );
}
