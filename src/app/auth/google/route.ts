import { NextResponse, type NextRequest } from 'next/server';
import { currentUser, clientIp } from '@/server/auth/next';
import { withPlatform } from '@/server/db';
import { rateLimit } from '@/server/ratelimit';
import { googleClientId, googleConfigured, googleCallback, oauthCookie, oauthCookieOptions, randomOAuth, challenge } from '@/server/auth/google';
import { appUrl } from '@/server/mailer';
import { safeReturnPath } from '@/lib/legal';

/** Começa o login com Google. ?para=cliente&voltar=/loja/x/finalizar para o cliente; sem nada, painel da loja. */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const kind = sp.get('para') === 'cliente' ? 'cliente' as const : 'loja' as const;
  const back = kind === 'cliente' ? safeReturnPath(sp.get('voltar')) : null;
  const fail = (why: string) => NextResponse.redirect(new URL(kind === 'cliente'
    ? `/conta/entrar?google=${why}&voltar=${encodeURIComponent(back ?? '/conta')}` : `/login?google=${why}`, appUrl()));
  if (!googleConfigured()) return fail('indisponivel');
  const linking = kind === 'loja' && sp.get('modo') === 'vincular';
  const user = linking ? await currentUser() : null;
  if (linking && (!user || user.platformRole || user.support)) return fail('falhou');
  try {
    const ip = await clientIp();
    await withPlatform(tx => rateLimit(tx, 'google:inicio:' + (ip ?? 'desconhecido'), 30, 900));
    const state = randomOAuth(), verifier = randomOAuth();
    const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    url.search = new URLSearchParams({ client_id: googleClientId(), redirect_uri: googleCallback(), response_type: 'code', scope: 'openid email profile', state, code_challenge: challenge(verifier), code_challenge_method: 'S256', prompt: 'select_account' }).toString();
    const res = NextResponse.redirect(url);
    res.cookies.set(oauthCookie, JSON.stringify({ state, verifier, session: user?.sessionId ?? null, kind, back }), oauthCookieOptions);
    return res;
  } catch { return fail('falhou'); }
}
