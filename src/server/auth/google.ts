import 'server-only';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { appUrl } from '../mailer';
import { z } from 'zod';
import { encrypt, decrypt } from '../crypto';

/** ID e chave do cliente OAuth, sem espaço ou quebra de linha colados por engano no segredo. */
export const googleClientId = () => (process.env.GOOGLE_CLIENT_ID ?? '').trim();
const googleClientSecret = () => (process.env.GOOGLE_CLIENT_SECRET ?? '').trim();
export const googleConfigured = () => !!googleClientId() && !!googleClientSecret();
export const googleCallback = () => new URL('/auth/google/callback', appUrl()).toString();
export const oauthCookie = process.env.NODE_ENV === 'production' ? '__Host-google-oauth' : 'google-oauth';
export const oauthCookieOptions = { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax' as const, path: '/', maxAge: 600 };
export const randomOAuth = () => randomBytes(32).toString('base64url');
export const challenge = (verifier: string) => createHash('sha256').update(verifier).digest('base64url');
export function equalState(a: string, b: string) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
export const flowSchema = z.object({
  state: z.string().length(43), verifier: z.string().length(43), session: z.uuid().nullable(),
  /** loja: dono ou funcionário (painel). cliente: quem pede pelo cardápio. */
  kind: z.enum(['loja', 'cliente']).default('loja'),
  /** Para onde o cliente volta depois de entrar (caminho interno já conferido). */
  back: z.string().max(500).nullable().default(null),
});

/**
 * Cadastro pendente: a pessoa entrou com um Google que ainda não tem conta. O e-mail e o
 * identificador do Google ficam num cookie cifrado (AES-GCM, não dá para ler nem alterar) por
 * 15 minutos, enquanto ela completa o WhatsApp e aceita os termos.
 */
export const pendingCookie = process.env.NODE_ENV === 'production' ? '__Host-google-pendente' : 'google-pendente';
export const pendingCookieOptions = { ...oauthCookieOptions, maxAge: 900 };
const pendingSchema = z.object({
  kind: z.enum(['loja', 'cliente']), sub: z.string().min(1).max(255), email: z.email().max(254),
  name: z.string().max(120).default(''), back: z.string().max(500).nullable().default(null), exp: z.number(),
});
export type GooglePending = z.infer<typeof pendingSchema>;
export function sealPending(p: Omit<GooglePending, 'exp'>): string {
  return encrypt(JSON.stringify({ ...p, exp: Date.now() + 900_000 }));
}
export function openPending(raw: string | undefined, kind: GooglePending['kind']): GooglePending | null {
  if (!raw) return null;
  try {
    const p = pendingSchema.parse(JSON.parse(decrypt(raw)));
    return p.kind === kind && p.exp > Date.now() ? p : null;
  } catch { return null; }
}

export async function googleIdentity(code: string, verifier: string) {
  const token = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code, code_verifier: verifier, client_id: googleClientId(), client_secret: googleClientSecret(), redirect_uri: googleCallback(), grant_type: 'authorization_code' }),
    signal: AbortSignal.timeout(10000), cache: 'no-store',
  });
  // Só o código de erro do Google (ex.: invalid_client) vai para o registro: nunca o corpo inteiro nem a chave.
  if (!token.ok) {
    const why = await token.json().then((j: { error?: unknown }) => String(j?.error ?? '').replace(/[^a-z_]/gi, '').slice(0, 40), () => '');
    throw new Error(`Google recusou a troca do código (HTTP ${token.status}${why ? `, ${why}` : ''})`);
  }
  const { access_token } = z.object({ access_token: z.string().min(1) }).parse(await token.json());
  const user = await fetch('https://openidconnect.googleapis.com/v1/userinfo', { headers: { Authorization: 'Bearer ' + access_token }, cache: 'no-store', signal: AbortSignal.timeout(10000) });
  if (!user.ok) throw new Error(`Google não devolveu a identidade (HTTP ${user.status})`);
  return z.object({ sub: z.string().min(1).max(255), email: z.email().max(254), email_verified: z.literal(true), name: z.string().max(120).optional().catch(undefined) }).parse(await user.json());
}
