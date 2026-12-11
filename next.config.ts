import type { NextConfig } from 'next';

const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(self)' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
];

const config: NextConfig = {
  poweredByHeader: false,
  serverExternalPackages: ['postgres', 'sharp'],
  // Fotos de produtos chegam por Server Action (limite de 8 MB validado no servidor).
  experimental: { serverActions: { bodySizeLimit: '9mb' } },
  async headers() {
    return [
      { source: '/:path*', headers: securityHeaders },
      // O service worker precisa ser conferido a cada visita para as atualizações chegarem.
      { source: '/sw.js', headers: [{ key: 'Cache-Control', value: 'no-cache' }, { key: 'Content-Type', value: 'application/javascript; charset=utf-8' }] },
    ];
  },
};

export default config;
