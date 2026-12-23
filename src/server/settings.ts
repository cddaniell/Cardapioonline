import 'server-only';
import { cache } from 'react';
import { withPlatform } from './db';
import { BRAND } from '@/lib/brand';

export interface Brand { nome: string; corPrimaria: string; emailSuporte: string | null; whatsappSuporte: string | null }

const FALLBACK: Brand = { nome: BRAND.nome, corPrimaria: BRAND.cores.laranja, emailSuporte: null, whatsappSuporte: null };

/** Identidade da plataforma, editável pelo superadministrador (platform_settings.marca). */
// A marca aparece em toda página: guardada por 30 s no servidor para não ir ao banco a cada visita.
const BRAND_TTL_MS = 30_000;
let brandCache: { value: Brand; until: number } | null = null;
/** Chamado quando o superadministrador salva a marca (o outro servidor atualiza em até 30 s). */
export function forgetBrand() { brandCache = null; }

export const getBrand = cache(async (): Promise<Brand> => {
  if (!process.env.DATABASE_URL) return FALLBACK;
  if (brandCache && brandCache.until > Date.now()) return brandCache.value;
  try {
    const [row] = await withPlatform(tx => tx`SELECT value FROM platform_settings WHERE key = 'marca'`);
    const value = { ...FALLBACK, ...(row?.value ?? {}) };
    brandCache = { value, until: Date.now() + BRAND_TTL_MS };
    return value;
  } catch {
    return FALLBACK;
  }
});
