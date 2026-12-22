import type { Metadata, Viewport } from 'next';
import './globals.css';
import { ACCENTS } from '@/lib/appearance';
import { getBrand } from '@/server/settings';

export async function generateMetadata(): Promise<Metadata> {
  const brand = await getBrand();
  return {
    title: { default: brand.nome, template: `%s · ${brand.nome}` },
    description: 'Cardápio digital, pedidos pelo WhatsApp e gestão para estabelecimentos de alimentação.',
    appleWebApp: { capable: true, title: brand.nome, statusBarStyle: 'default' },
    metadataBase: new URL(process.env.APP_URL ?? process.env.RENDER_EXTERNAL_URL ?? 'http://localhost:3000'),
    openGraph: { type: 'website', locale: 'pt_BR', siteName: brand.nome, images: [{ url: '/img/compartilhar.jpg', width: 1200, height: 630, alt: `${brand.nome}: peça fácil pelo celular` }] },
  };
}

export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#c2410c' };

// Aplica o tema salvo antes da pintura para evitar flash. As páginas do cliente final (cardápio,
// finalizar e acompanhar pedido) são sempre claras: foram desenhadas para as cores da loja.
const themeScript = `try{var r=document.documentElement,t=localStorage.getItem('tema'),a=localStorage.getItem('acento');r.classList.toggle('dark',t!=='claro'&&!/^\\/(loja|pedido)\\//.test(location.pathname));if(${JSON.stringify(ACCENTS.map(accent => accent.id))}.includes(a))r.dataset.accent=a}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className="dark" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
      <body className="min-h-dvh">{children}</body>
    </html>
  );
}
