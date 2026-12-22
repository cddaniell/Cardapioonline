'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import * as Icons from 'lucide-react';
import { cn } from '@/lib/cn';

export interface NavItem { href: string; label: string; icon: string; state: 'ativo' | 'fase' | 'bloqueado'; phase?: number }

function Icon({ name, className }: { name: string; className?: string }) {
  const C = (Icons as unknown as Record<string, React.ComponentType<{ className?: string }>>)[name] ?? Icons.Circle;
  return <C className={className} aria-hidden />;
}

export function Sidebar({ items, title, footer }: { items: NavItem[]; title: React.ReactNode; footer?: React.ReactNode }) {
  const path = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => setCollapsed(localStorage.getItem('menu-recolhido') === '1'), []);
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [open]);

  const toggle = () => setCollapsed(c => { localStorage.setItem('menu-recolhido', c ? '0' : '1'); return !c; });

  const nav = (
    <nav aria-label="Menu principal" className="flex-1 space-y-0.5 overflow-y-auto px-2 py-3">
      {items.map(item => {
        const active = item.href === path || (item.href !== '/dashboard' && item.href !== '/admin' && path.startsWith(item.href + '/'));
        const base = 'flex items-center gap-3 rounded-xl px-3 min-h-11 text-sm transition-colors';
        if (item.state !== 'ativo') {
          return (
            <span key={item.href} className={cn(base, 'cursor-not-allowed text-stone-400 dark:text-stone-600')} title={item.state === 'bloqueado' ? 'Bloqueado até regularizar as taxas' : `Disponível na fase ${item.phase}`}>
              <Icon name={item.icon} className="size-5 shrink-0" />
              {(!collapsed || open) && <><span className="flex-1 truncate">{item.label}</span><span className="text-[10px] uppercase tracking-wide">{item.state === 'bloqueado' ? 'Bloqueado' : `Fase ${item.phase}`}</span></>}
            </span>
          );
        }
        return (
          <Link key={item.href} href={item.href} aria-current={active ? 'page' : undefined} title={item.label} aria-label={item.label}
            className={cn(base, active ? 'bg-brand-50 font-semibold text-brand-700 ring-1 ring-inset ring-brand-500/20 dark:bg-[#ff781d]/15 dark:text-[#ffad75]' : 'text-stone-700 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800')}>
            <Icon name={item.icon} className="size-4 shrink-0" />{!collapsed && <span className="truncate">{item.label}</span>}
          </Link>
        );
      })}
    </nav>
  );

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="fixed left-3 top-3 z-30 inline-flex size-10 items-center justify-center rounded-lg bg-white ring-1 ring-stone-200 lg:hidden dark:bg-stone-900 dark:ring-stone-800" aria-label="Abrir menu" aria-expanded={open} aria-controls="painel-menu-lateral">
        <Icons.Menu className="size-5" aria-hidden />
      </button>
      {open && <div className="fixed inset-0 z-40 bg-black/40 lg:hidden" onClick={() => setOpen(false)} aria-hidden />}
      <aside id="painel-menu-lateral" className={cn('fixed inset-y-0 left-0 z-50 flex flex-col border-r border-stone-200 bg-white transition-[width,transform] dark:border-stone-800 dark:bg-[#17181c]',
        collapsed ? 'lg:w-16' : 'lg:w-64', 'w-72', open ? 'translate-x-0' : '-translate-x-full lg:translate-x-0')}>
        <div className="flex h-14 items-center justify-between gap-2 border-b border-stone-200 px-3 dark:border-stone-800">
          {!collapsed && <div className="min-w-0 truncate">{title}</div>}
          <button type="button" onClick={toggle} className="hidden size-8 items-center justify-center rounded-lg text-stone-500 hover:bg-stone-100 lg:inline-flex dark:hover:bg-stone-800" aria-label={collapsed ? 'Expandir menu' : 'Recolher menu'}>
            {collapsed ? <Icons.PanelLeftOpen className="size-4" aria-hidden /> : <Icons.PanelLeftClose className="size-4" aria-hidden />}
          </button>
          <button type="button" onClick={() => setOpen(false)} className="inline-flex size-8 items-center justify-center lg:hidden" aria-label="Fechar menu"><Icons.X className="size-4" aria-hidden /></button>
        </div>
        {nav}
        {footer && (!collapsed || open) && <div className="border-t border-stone-200 p-3 dark:border-stone-800">{footer}</div>}
      </aside>
      <div aria-hidden className={cn('hidden shrink-0 lg:block', collapsed ? 'w-16' : 'w-64')} />
    </>
  );
}
