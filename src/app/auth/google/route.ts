import { NextResponse, type NextRequest } from 'next/server';
import { currentUser, clientIp } from '@/server/auth/next';
import { withPlatform } from '@/server/db';
import { rateLimit } from '@/server/ratelimit';
import { googleConfigured, googleCallback, oauthCookie, oauthCookieOptions, randomOAuth, challenge } from '@/server/auth/google';
import { appUrl } from '@/server/mailer';

export async function GET(req: NextRequest) {
  if (!googleConfigured()) return NextResponse.redirect(new URL('/login?google=indisponivel', appUrl()));
  const linking = req.nextUrl.searchParams.get('modo') === 'vincular';
  const user = linking ? await currentUser() : null;
  if (linking && (!user || user.platformRole || user.support)) return NextResponse.redirect(new URL('/login?google=falhou', appUrl()));
  try {
    const ip = await clientIp();
    await withPlatform(tx => rateLimit(tx, 'google:inicio:' + (ip ?? 'desconhecido'), 30, 900));
    const state = randomOAuth(), verifier = randomOAuth();
    const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    url.search = new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID!, redirect_uri: googleCallback(), response_type: 'code', scope: 'openid email profile', state, code_challenge: challenge(verifier), code_challenge_method: 'S256', prompt: 'select_account' }).toString();
    const res = NextResponse.redirect(url);
    res.cookies.set(oauthCookie, JSON.stringify({ state, verifier, session: user?.sessionId ?? null }), oauthCookieOptions);
    return res;
  } catch { return NextResponse.redirect(new URL('/login?google=falhou', appUrl())); }
}
