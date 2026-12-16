import type { Metadata, Viewport } from 'next';
import './globals.css';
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

// Aplica o tema salvo antes da pintura para evitar flash.
const themeScript = `try{var t=localStorage.getItem('tema');if(t!=='claro')document.documentElement.classList.add('dark');var a=localStorage.getItem('cor-destaque');if(['laranja','azul','ciano','roxo','verde','rosa'].includes(a))document.documentElement.dataset.accent=a}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
      <body className="min-h-dvh">{children}</body>
    </html>
  );
}
