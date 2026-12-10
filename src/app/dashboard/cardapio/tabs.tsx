import Link from 'next/link';
import { cn } from '@/lib/cn';

const TABS = [
  { key: 'produtos', label: 'Produtos', href: '/dashboard/cardapio' },
  { key: 'adicionais', label: 'Adicionais', href: '/dashboard/cardapio/adicionais' },
  { key: 'arquivados', label: 'Arquivados', href: '/dashboard/cardapio?ver=arquivados' },
];

export function MenuTabs({ active }: { active: string }) {
  return (
    <nav aria-label="Seções do cardápio" className="mb-5 flex gap-1 overflow-x-auto rounded-xl bg-stone-100 p-1 dark:bg-stone-800">
      {TABS.map(t => (
        <Link key={t.key} href={t.href} aria-current={active === t.key ? 'page' : undefined}
          className={cn('flex h-10 flex-1 items-center justify-center whitespace-nowrap rounded-lg px-3 text-sm font-medium', active === t.key ? 'bg-white shadow-sm dark:bg-stone-900' : 'text-stone-600 dark:text-stone-300')}>{t.label}</Link>
      ))}
    </nav>
  );
}
