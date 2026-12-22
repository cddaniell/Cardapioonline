import Link from 'next/link';
import Image from 'next/image';

/** Marca da plataforma: ícone + nome configurável em platform_settings. */
export function Logo({ name, href = '/' }: { name: string; href?: string }) {
  return (
    <Link href={href} className="inline-flex min-w-0 max-w-full items-center gap-2 font-semibold tracking-tight">
      <Image src="/img/icone-192.png" alt="" width={32} height={32} className="size-8 shrink-0 rounded-lg" />
      <span className="min-w-0 truncate">{name}</span>
    </Link>
  );
}
