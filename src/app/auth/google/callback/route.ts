import { NextResponse, type NextRequest } from 'next/server';
import { cookies } from 'next/headers';
import { currentUser, setSessionCookie, clientIp } from '@/server/auth/next';
import { withPlatform } from '@/server/db';
import { createSession } from '@/server/auth/service';
import { audit } from '@/server/audit';
import { googleConfigured, googleIdentity, flowSchema, equalState, oauthCookie, pendingCookie, pendingCookieOptions, sealPending } from '@/server/auth/google';
import { resolveGoogleCustomer, resolveGoogleOwner } from '@/server/auth/google-accounts';
import { createCustomerSession } from '@/server/customers/account';
import { currentCustomer, setCustomerCookie } from '@/server/customers/next';
import { appUrl } from '@/server/mailer';
import { safeReturnPath } from '@/lib/legal';
import { recordError } from '@/server/monitoring';

/** Registra por que o login com Google falhou (sem dados pessoais nem segredos), para o suporte achar a causa. */
/** Tipo de navegador, sem dado pessoal: ajuda a achar por que o login não terminou. */
function browserKind(ua: string) {
  if (/Instagram/i.test(ua)) return 'Instagram';
  if (/FBAN|FBAV|FB_IAB/i.test(ua)) return 'Facebook';
  if (/WhatsApp/i.test(ua)) return 'WhatsApp';
  if (/; wv\)/.test(ua)) return 'Android WebView';
  if (/iPhone|iPad/.test(ua)) return /CriOS/.test(ua) ? 'iPhone Chrome' : /Safari\//.test(ua) ? 'iPhone Safari' : 'iPhone app/WebView';
  if (/Android/.test(ua)) return 'Android navegador';
  return 'computador';
}
const note = (why: string | unknown) => recordError(typeof why === 'string' ? new Error(why) : why, { source: 'requisicao', route: '/auth/google/callback' });

export async function GET(req: NextRequest) {
  const jar = await cookies();
  const raw = jar.get(oauthCookie)?.value;
  jar.delete(oauthCookie);
  const redirect = (path: string) => NextResponse.redirect(new URL(path, appUrl()));
  let kind: 'loja' | 'cliente' = 'loja';
  let back = '/conta';
  const customerFail = (why: string) => redirect(`/conta/entrar?google=${why}&voltar=${encodeURIComponent(back)}`);
  try {
    if (!raw && googleConfigured()) {
      // A volta do Google abriu de novo (voltar, atualizar ou aba repetida): o login já deu certo na primeira.
      const user = await currentUser();
      if (user && !user.support) return redirect(user.platformRole ? '/admin' : '/dashboard');
      if (await currentCustomer()) return redirect('/conta');
    }
    if (!raw || !googleConfigured()) { await note(!raw ? `Login Google: cookie do início não voltou (${browserKind(req.headers.get('user-agent') ?? '')})` : 'Login Google: não configurado'); return redirect('/login?google=falhou'); }
    const flow = flowSchema.parse(JSON.parse(raw));
    kind = flow.kind;
    back = safeReturnPath(flow.back);
    const fail = () => kind === 'cliente' ? customerFail('falhou') : redirect('/login?google=falhou');
    const state = req.nextUrl.searchParams.get('state') ?? '';
    const code = req.nextUrl.searchParams.get('code') ?? '';
    // Pessoa tocou em "Cancelar" no Google: volta para a tela de onde veio, sem erro assustador.
    if (req.nextUrl.searchParams.get('error')) return kind === 'cliente' ? redirect(`/conta/entrar?voltar=${encodeURIComponent(back)}`) : redirect('/login');
    if (!equalState(state, flow.state) || !code || code.length > 4096) { await note('Login Google: state diferente ou código ausente'); return fail(); }
    const identity = await googleIdentity(code, flow.verifier);
    const ip = await clientIp();
    const ua = req.headers.get('user-agent');

    // Dono já logado ligando o Google em "Minha conta".
    if (flow.session) {
      const user = await currentUser();
      if (!user || user.sessionId !== flow.session || user.platformRole || user.support || user.email.toLowerCase() !== identity.email.toLowerCase()) return redirect('/dashboard/conta?google=falhou');
      const linked = await withPlatform(async tx => {
        const rows = await tx`UPDATE users SET google_subject = ${identity.sub}, email_verified_at = coalesce(email_verified_at, now()) WHERE id = ${user.userId} AND status = 'ativo' AND platform_role IS NULL AND (google_subject IS NULL OR google_subject = ${identity.sub}) RETURNING id`;
        if (!rows.length) return false;
        await audit(tx, { actorUserId: user.userId, action: 'usuario.google_vinculado', ip });
        return true;
      });
      return redirect('/dashboard/conta?google=' + (linked ? 'vinculado' : 'falhou'));
    }

    const pending = () => jar.set(pendingCookie, sealPending({ kind, sub: identity.sub, email: identity.email.toLowerCase(), name: identity.name?.trim().slice(0, 80) ?? '', back: kind === 'cliente' ? back : null }), pendingCookieOptions);

    if (kind === 'cliente') {
      const token = await withPlatform(async tx => {
        const r = await resolveGoogleCustomer(tx, identity, ip);
        return r.kind === 'login' ? { token: await createCustomerSession(tx, r.id, ua) } : r;
      });
      if ('token' in token) { await setCustomerCookie(token.token); return redirect(back); }
      if (token.kind === 'novo') { pending(); return redirect('/conta/google'); }
      return customerFail(token.kind);
    }

    const result = await withPlatform(async tx => {
      const r = await resolveGoogleOwner(tx, identity, ip);
      return r.kind === 'login' ? { token: await createSession(tx, r.id, ua) } : r;
    });
    if ('token' in result) { await setSessionCookie(result.token); return redirect('/dashboard'); }
    if (result.kind === 'novo') { pending(); return redirect('/cadastro/google'); }
    return redirect('/login?google=' + result.kind);
  } catch (e) { await note(e); return kind === 'cliente' ? customerFail('falhou') : redirect('/login?google=falhou'); }
}
