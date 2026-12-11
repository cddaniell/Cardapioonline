import 'server-only';
import { permanentRedirect } from 'next/navigation';
import { withPlatform } from '@/server/db';
import { currentSlugFor } from '@/server/stores/slug';
import { SLUG_PATTERN } from '@/lib/slug';

/** Link antigo da loja (trocado em Configurações): manda para o link novo, mantendo a página. */
export async function redirectIfMoved(slug: string, page = '') {
  if (!SLUG_PATTERN.test(slug)) return;
  const current = await withPlatform(tx => currentSlugFor(tx, slug));
  if (current && current !== slug) permanentRedirect(`/loja/${current}${page}`);
}
