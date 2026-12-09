import Link from 'next/link';

/** Marca da plataforma: monograma + nome configurável em platform_settings. */
export function Logo({ name, href = '/' }: { name: string; href?: string }) {
  return (
    <Link href={href} className="inline-flex items-center gap-2 font-semibold tracking-tight">
      <span aria-hidden className="grid size-8 place-items-center rounded-lg bg-brand-600 text-sm font-bold text-white">{name.trim()[0]?.toUpperCase()}</span>
      <span>{name}</span>
    </Link>
  );
}
