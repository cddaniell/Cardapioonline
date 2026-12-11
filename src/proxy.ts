import { NextResponse, type NextRequest } from 'next/server';

/**
 * Mudança de endereço: com REDIRECT_TO (ex.: https://novo-dominio.com.br), o site antigo só
 * redireciona cada link para o mesmo caminho no endereço novo (QR Codes e links já divulgados
 * continuam funcionando). Sem REDIRECT_TO, não faz nada.
 */
export function proxy(req: NextRequest) {
  const to = process.env.REDIRECT_TO;
  if (!to) return NextResponse.next();
  return NextResponse.redirect(new URL(req.nextUrl.pathname + req.nextUrl.search, to), 308);
}

// Arquivos estáticos do Next não passam por aqui (mais rápido); o resto, sim.
export const config = { matcher: '/((?!_next/static|_next/image).*)' };
