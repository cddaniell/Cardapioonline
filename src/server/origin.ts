import 'server-only';
import { headers } from 'next/headers';

/** Endereço público do site, para montar links enviados ao cliente. */
export async function publicOrigin() {
  if (process.env.APP_URL) return process.env.APP_URL;
  if (process.env.RENDER_EXTERNAL_URL) return process.env.RENDER_EXTERNAL_URL;
  const h = await headers();
  return `${h.get('x-forwarded-proto') ?? 'http'}://${h.get('host')}`;
}

/**
 * Link do cardápio para divulgar. Com SHORT_LINK_URL (ex.: https://nextmenu.web.app, um site do
 * Firebase Hosting que só redireciona para /<loja> aqui), fica curto: nextmenu.web.app/loupizza.
 * Sem ela, o link completo do site.
 */
export async function shareLink(slug: string) {
  const short = process.env.SHORT_LINK_URL?.trim().replace(/\/$/, '');
  return short ? `${short}/${slug}` : `${await publicOrigin()}/loja/${slug}`;
}
