import Link from 'next/link';
import Image from 'next/image';

/** Marca da plataforma: ícone + nome configurável em platform_settings. */
export function Logo({ name, href = '/' }: { name: string; href?: string }) {
  return (
    <Link href={href} className="inline-flex items-center gap-2 font-semibold tracking-tight">
      <Image src="/img/icone-192.png" alt="" width={32} height={32} className="size-8 rounded-lg" />
      <span className="whitespace-nowrap">{name}</span>
    </Link>
  );
}
