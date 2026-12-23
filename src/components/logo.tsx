import Link from 'next/link';
import { BRAND } from '@/lib/brand';

/**
 * Marca da plataforma. Compacta: símbolo oficial + nome (configurável em platform_settings).
 * Quando o nome é NextMenu, desenha "Next" em laranja e "Menu" na cor do texto, como no logotipo.
 * Completa (variant="full"): logotipo oficial com slogan, em versão clara e escura.
 */
export function Logo({ name, href = '/', variant = 'compact' }: { name: string; href?: string; variant?: 'compact' | 'full' }) {
  if (variant === 'full') {
    return (
      <Link href={href} aria-label={`${name}: ${BRAND.slogan}`} className="inline-block">
        <img src={BRAND.arquivos.logoClaro} alt="" width={320} height={83} className="h-auto w-64 sm:w-80 dark:hidden" data-testid="logo-completo" />
        <img src={BRAND.arquivos.logoEscuro} alt="" width={320} height={83} className="hidden h-auto w-64 sm:w-80 dark:block" />
      </Link>
    );
  }
  const split = name === BRAND.nome;
  return (
    <Link href={href} className="inline-flex min-w-0 max-w-full items-center gap-2 font-bold tracking-tight" data-testid="logo-plataforma">
      <img src={BRAND.arquivos.simboloSvg} alt="" width={30} height={32} className="h-8 w-auto shrink-0" />
      {split
        ? <span className="min-w-0 truncate"><span className="text-[#FF641C]">Next</span>Menu</span>
        : <span className="min-w-0 truncate">{name}</span>}
    </Link>
  );
}
