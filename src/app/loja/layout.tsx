import { LightPage } from '@/components/light-page';

/** Páginas do cliente final: sempre no tema claro (ver src/components/light-page.tsx). */
export default function ClientePageLayout({ children }: { children: React.ReactNode }) {
  return <><LightPage />{children}</>;
}
