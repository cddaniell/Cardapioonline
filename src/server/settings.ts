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

/**
 * Dados da empresa dona da plataforma (platform_settings.empresa), exigidos no site pelo
 * Decreto 7.962/2013 e usados nos termos de uso e na política de privacidade.
 */
export interface Company {
  razaoSocial: string | null; cnpj: string | null; endereco: string | null;
  /** Cidade e UF da sede, para o foro dos termos (ex.: "São Paulo/SP"). */
  foro: string | null;
  /** Canal de privacidade (encarregado ou canal de comunicação do agente de pequeno porte). */
  emailPrivacidade: string | null;
  encarregado: string | null;
}

const NO_COMPANY: Company = { razaoSocial: null, cnpj: null, endereco: null, foro: null, emailPrivacidade: null, encarregado: null };
let companyCache: { value: Company; until: number } | null = null;
export function forgetCompany() { companyCache = null; }

export const getCompany = cache(async (): Promise<Company> => {
  if (!process.env.DATABASE_URL) return NO_COMPANY;
  if (companyCache && companyCache.until > Date.now()) return companyCache.value;
  try {
    const [row] = await withPlatform(tx => tx`SELECT value FROM platform_settings WHERE key = 'empresa'`);
    const value = { ...NO_COMPANY, ...(row?.value ?? {}) };
    companyCache = { value, until: Date.now() + BRAND_TTL_MS };
    return value;
  } catch {
    return NO_COMPANY;
  }
});

/** Faltam dados obrigatórios para os termos e o rodapé. */
export const companyIncomplete = (c: Company) => !c.razaoSocial || !c.cnpj || !c.endereco || !c.foro;
