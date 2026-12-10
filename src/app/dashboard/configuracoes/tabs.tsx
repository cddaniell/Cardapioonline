import Link from 'next/link';
import { cn } from '@/lib/cn';

const TABS = [
  { key: 'dados', label: 'Dados', href: '/dashboard/configuracoes' },
  { key: 'horarios', label: 'Horários', href: '/dashboard/configuracoes/horarios' },
  { key: 'entrega', label: 'Entrega', href: '/dashboard/configuracoes/entrega' },
];

export function SettingsTabs({ active }: { active: string }) {
  return (
    <nav aria-label="Seções das configurações" className="mb-5 flex gap-1 overflow-x-auto rounded-xl bg-stone-100 p-1 dark:bg-stone-800">
      {TABS.map(t => (
        <Link key={t.key} href={t.href} aria-current={active === t.key ? 'page' : undefined}
          className={cn('flex h-10 flex-1 items-center justify-center whitespace-nowrap rounded-lg px-3 text-sm font-medium', active === t.key ? 'bg-white shadow-sm dark:bg-stone-900' : 'text-stone-600 dark:text-stone-300')}>{t.label}</Link>
      ))}
    </nav>
  );
}
