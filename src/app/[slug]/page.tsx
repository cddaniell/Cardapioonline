import { notFound, redirect } from 'next/navigation';
import { withPlatform } from '@/server/db';
import { findPublicStore } from '@/server/tenants/service';
import { currentSlugFor } from '@/server/stores/slug';
import { RESERVED_SLUGS, SLUG_PATTERN } from '@/lib/slug';

/**
 * Link curto do cardápio: /<nome-da-loja> leva para /loja/<nome-da-loja>.
 * As páginas do site (preços, login, painel…) têm rota própria e vêm antes desta; os nomes delas
 * são reservados no cadastro (RESERVED_SLUGS). Só loja publicada (ou link antigo de loja ativa).
 * Redirecionamento temporário: o dono pode trocar o link em Configurações.
 */
export default async function ShortStoreLink({ params }: { params: Promise<{ slug: string }> }) {
  const slug = (await params).slug.toLowerCase();
  if (!SLUG_PATTERN.test(slug) || RESERVED_SLUGS.has(slug)) notFound();
  const target = await withPlatform(async tx => (await findPublicStore(tx, slug))?.slug ?? await currentSlugFor(tx, slug));
  if (!target) notFound();
  redirect(`/loja/${target}`);
}
