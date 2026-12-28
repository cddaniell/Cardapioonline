import type { NextConfig } from 'next';

const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(self)' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
  {
    // Política de conteúdo: só scripts, estilos, fontes e conexões do próprio site; imagens também do mapa (OpenStreetMap).
    // Sem plugins, sem iframes de terceiros, formulários só para o próprio site, ninguém pode embutir o site.
    // 'unsafe-inline' em scripts: o Next sem nonce usa scripts inline de inicialização (ver SECURITY.md).
    key: 'Content-Security-Policy',
    value: [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https://tile.openstreetmap.org",
      "font-src 'self' data:",
      "connect-src 'self'",
      "worker-src 'self'",
      "manifest-src 'self'",
      "media-src 'self'",
      "object-src 'none'",
      "frame-src 'none'",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join('; '),
  },
];

// Tela do robô do WhatsApp: a janela de conexão da Meta (cadastro incorporado) precisa do SDK do Facebook.
const metaSignupCsp = securityHeaders.map(h => h.key !== 'Content-Security-Policy' ? h : {
  ...h,
  value: h.value
    .replace("script-src 'self' 'unsafe-inline'", "script-src 'self' 'unsafe-inline' https://connect.facebook.net")
    .replace("connect-src 'self'", "connect-src 'self' https://www.facebook.com https://graph.facebook.com https://connect.facebook.net")
    .replace("frame-src 'none'", "frame-src https://www.facebook.com https://web.facebook.com https://staticxx.facebook.com")
    .replace("img-src 'self' data: blob: https://tile.openstreetmap.org", "img-src 'self' data: blob: https://tile.openstreetmap.org https://www.facebook.com"),
});

const config: NextConfig = {
  poweredByHeader: false,
  serverExternalPackages: ['postgres', 'sharp'],
  // As migrations são lidas do disco quando o servidor liga (Firebase App Hosting usa a saída "standalone").
  outputFileTracingIncludes: { '/*': ['./db/migrations/*.sql'] },
  // Fotos de produtos chegam por Server Action (limite de 8 MB validado no servidor).
  experimental: { serverActions: { bodySizeLimit: '9mb' } },
  async headers() {
    return [
      { source: '/:path*', headers: securityHeaders },
      { source: '/dashboard/whatsapp', headers: metaSignupCsp },
      // O service worker precisa ser conferido a cada visita para as atualizações chegarem.
      { source: '/sw.js', headers: [{ key: 'Cache-Control', value: 'no-cache' }, { key: 'Content-Type', value: 'application/javascript; charset=utf-8' }] },
    ];
  },
};

export default config;
