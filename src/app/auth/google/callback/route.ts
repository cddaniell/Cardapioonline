import { NextResponse, type NextRequest } from 'next/server';
import { cookies } from 'next/headers';
import { currentUser, setSessionCookie, clientIp } from '@/server/auth/next';
import { withPlatform } from '@/server/db';
import { createSession } from '@/server/auth/service';
import { audit } from '@/server/audit';
import { googleConfigured, googleIdentity, flowSchema, equalState, oauthCookie } from '@/server/auth/google';
import { appUrl } from '@/server/mailer';

export async function GET(req: NextRequest) {
  const jar = await cookies();
  const raw = jar.get(oauthCookie)?.value;
  jar.delete(oauthCookie);
  const redirect = (path: string) => NextResponse.redirect(new URL(path, appUrl()));
  try {
    if (!raw || !googleConfigured()) return redirect('/login?google=falhou');
    const flow = flowSchema.parse(JSON.parse(raw));
    const state = req.nextUrl.searchParams.get('state') ?? '';
    const code = req.nextUrl.searchParams.get('code') ?? '';
    if (!equalState(state, flow.state) || !code || code.length > 4096) return redirect('/login?google=falhou');
    const identity = await googleIdentity(code, flow.verifier);
    const ip = await clientIp();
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
    const token = await withPlatform(async tx => {
      const [u] = await tx`SELECT id FROM users WHERE google_subject = ${identity.sub} AND status = 'ativo' AND platform_role IS NULL AND lower(email::text) = ${identity.email.toLowerCase()}`;
      if (!u) return null;
      await audit(tx, { actorUserId: u.id, action: 'usuario.login_google', ip });
      return createSession(tx, u.id, req.headers.get('user-agent'));
    });
    if (!token) return redirect('/login?google=vincular');
    await setSessionCookie(token);
    return redirect('/dashboard');
  } catch { return redirect('/login?google=falhou'); }
}
