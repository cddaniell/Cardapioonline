import 'server-only';
import { cache } from 'react';
import { withPlatform } from './db';

export interface Brand { nome: string; corPrimaria: string; emailSuporte: string | null; whatsappSuporte: string | null }

const FALLBACK: Brand = { nome: 'Cardápio Online', corPrimaria: '#C2410C', emailSuporte: null, whatsappSuporte: null };

/** Identidade da plataforma, editável pelo superadministrador (platform_settings.marca). */
export const getBrand = cache(async (): Promise<Brand> => {
  if (!process.env.DATABASE_URL) return FALLBACK;
  try {
    const [row] = await withPlatform(tx => tx`SELECT value FROM platform_settings WHERE key = 'marca'`);
    return { ...FALLBACK, ...(row?.value ?? {}) };
  } catch {
    return FALLBACK;
  }
});
