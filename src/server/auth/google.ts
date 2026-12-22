import 'server-only';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { appUrl } from '../mailer';
import { z } from 'zod';

export const googleConfigured = () => !!process.env.GOOGLE_CLIENT_ID?.trim() && !!process.env.GOOGLE_CLIENT_SECRET?.trim();
export const googleCallback = () => new URL('/auth/google/callback', appUrl()).toString();
export const oauthCookie = process.env.NODE_ENV === 'production' ? '__Host-google-oauth' : 'google-oauth';
export const oauthCookieOptions = { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax' as const, path: '/', maxAge: 600 };
export const randomOAuth = () => randomBytes(32).toString('base64url');
export const challenge = (verifier: string) => createHash('sha256').update(verifier).digest('base64url');
export function equalState(a: string, b: string) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
export const flowSchema = z.object({ state: z.string().length(43), verifier: z.string().length(43), session: z.uuid().nullable() });

export async function googleIdentity(code: string, verifier: string) {
  const token = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code, code_verifier: verifier, client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET!, redirect_uri: googleCallback(), grant_type: 'authorization_code' }),
    signal: AbortSignal.timeout(10000), cache: 'no-store',
  });
  if (!token.ok) throw new Error('Google indisponível');
  const { access_token } = z.object({ access_token: z.string().min(1) }).parse(await token.json());
  const user = await fetch('https://openidconnect.googleapis.com/v1/userinfo', { headers: { Authorization: 'Bearer ' + access_token }, cache: 'no-store', signal: AbortSignal.timeout(10000) });
  if (!user.ok) throw new Error('Identidade indisponível');
  return z.object({ sub: z.string().min(1).max(255), email: z.email().max(254), email_verified: z.literal(true) }).parse(await user.json());
}
