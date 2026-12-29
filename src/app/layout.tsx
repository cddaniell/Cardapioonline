import { ConnectionIndicator } from '@/components/connection-indicator';
import type { Metadata, Viewport } from 'next';
import './globals.css';
import { ACCENTS } from '@/lib/appearance';
import { getBrand } from '@/server/settings';
import { BRAND } from '@/lib/brand';

export async function generateMetadata(): Promise<Metadata> {
  const brand = await getBrand();
  return {
    title: { default: brand.nome === BRAND.nome ? BRAND.titulo : brand.nome, template: `%s · ${brand.nome}` },
    description: BRAND.descricao,
    applicationName: brand.nome,
    icons: {
      icon: [{ url: '/brand/favicon.ico', sizes: 'any' }, { url: '/brand/favicon-32x32.png', sizes: '32x32', type: 'image/png' }, { url: '/brand/favicon-16x16.png', sizes: '16x16', type: 'image/png' }, { url: BRAND.arquivos.simboloSvg, type: 'image/svg+xml' }],
      apple: [{ url: '/brand/apple-touch-icon.png', sizes: '180x180' }],
    },
    appleWebApp: { capable: true, title: brand.nome, statusBarStyle: 'default' },
    metadataBase: new URL(process.env.APP_URL ?? process.env.RENDER_EXTERNAL_URL ?? 'http://localhost:3000'),
    openGraph: { type: 'website', locale: 'pt_BR', siteName: brand.nome, description: BRAND.descricao, images: [{ url: BRAND.arquivos.compartilhar, width: 1200, height: 630, alt: `${brand.nome}: ${BRAND.slogan}` }] },
    twitter: { card: 'summary_large_image', images: [BRAND.arquivos.compartilhar] },
    // Código público do Google Search Console (prova que o site é nosso, para a marca aparecer no login com Google).
    ...(process.env.GOOGLE_SITE_VERIFICATION?.trim() ? { verification: { google: process.env.GOOGLE_SITE_VERIFICATION.trim().slice(0, 100) } } : {}),
  };
}

export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: BRAND.cores.preto };

// Aplica o tema salvo antes da pintura para evitar flash. As páginas do cliente final (cardápio,
// finalizar e acompanhar pedido) são sempre claras: foram desenhadas para as cores da loja.
const themeScript = `try{var r=document.documentElement,t=localStorage.getItem('tema'),a=localStorage.getItem('acento'),c=/^\\/(loja|pedido)\\//.test(location.pathname);r.classList.toggle('dark',c?localStorage.getItem('tema-cliente')!=='claro':t!=='claro');if(${JSON.stringify(ACCENTS.map(accent => accent.id))}.includes(a))r.dataset.accent=a}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className="dark" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
      <body className="min-h-dvh"><ConnectionIndicator />{children}</body>
    </html>
  );
}
