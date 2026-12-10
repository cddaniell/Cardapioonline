import 'server-only';
import { headers } from 'next/headers';

/** Endereço público do site, para montar links enviados ao cliente. */
export async function publicOrigin() {
  if (process.env.APP_URL) return process.env.APP_URL;
  if (process.env.RENDER_EXTERNAL_URL) return process.env.RENDER_EXTERNAL_URL;
  const h = await headers();
  return `${h.get('x-forwarded-proto') ?? 'http'}://${h.get('host')}`;
}
