'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import * as Icons from 'lucide-react';
import { cn } from '@/lib/cn';

export interface NavItem { href: string; label: string; icon: string; state: 'ativo' | 'fase' | 'bloqueado'; phase?: number; group?: string }

function Icon({ name, className }: { name: string; className?: string }) {
  const C = (Icons as unknown as Record<string, React.ComponentType<{ className?: string }>>)[name] ?? Icons.Circle;
  return <C className={className} aria-hidden />;
}

/** Atalhos da barra de baixo no celular (só os que a pessoa pode usar). */
const QUICK = ['/dashboard', '/dashboard/pedidos', '/dashboard/atendimento', '/dashboard/cozinha'];
const SHORT: Record<string, string> = { '/dashboard': 'Início', '/dashboard/pedidos': 'Pedidos', '/dashboard/atendimento': 'Conversas', '/dashboard/cozinha': 'Cozinha' };

export function Sidebar({ items, title, footer, badges = {} }: { items: NavItem[]; title: React.ReactNode; footer?: React.ReactNode; badges?: Record<string, number> }) {
  const path = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [open, setOpen] = useState(false);
  const mobileMenu = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    try { setCollapsed(localStorage.getItem('menu-recolhido') === '1'); } catch {}
  }, []);
  useEffect(() => { mobileMenu.current?.close(); }, [path]);
  useEffect(() => {
    const desktop = matchMedia('(min-width: 64rem)');
    const onDesktop = () => { if (desktop.matches) mobileMenu.current?.close(); };
    desktop.addEventListener('change', onDesktop);
    return () => desktop.removeEventListener('change', onDesktop);
  }, []);

  function toggleDesktop() {
    setCollapsed(!collapsed);
    try { localStorage.setItem('menu-recolhido', collapsed ? '0' : '1'); } catch {}
  }

  function openMobile() {
    if (mobileMenu.current?.open) return;
    mobileMenu.current?.showModal();
    setOpen(true);
  }

  function navigation(compact: boolean) {
    const groups = new Map<string, NavItem[]>();
    for (const item of items) {
      const key = item.group ?? '';
      const group = groups.get(key) ?? [];
      group.push(item);
      groups.set(key, group);
    }
    return (
      <nav aria-label="Menu principal" className="min-h-0 flex-1 space-y-4 overflow-y-auto px-2 py-3">
        {[...groups].map(([group, entries]) => (
          <div key={group} className="space-y-1">
            {group && !compact && <p className="px-3 pb-1 text-xs font-semibold text-stone-600 dark:text-stone-400">{group}</p>}
            {entries.map(item => {
              const active = item.href === path || (item.href !== '/dashboard' && item.href !== '/admin' && path.startsWith(item.href + '/'));
              const base = 'nav-motion flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm';
              if (item.state !== 'ativo') return (
                <span key={item.href} className={cn(base, 'text-stone-500 dark:text-stone-400')} title={`${item.label} · ${item.state === 'bloqueado' ? 'Bloqueado' : 'Em preparação'}`}>
                  <Icon name={item.icon} className="size-4 shrink-0" />
                  {!compact && <><span className="flex-1 truncate">{item.label}</span><span className="text-xs">{item.state === 'bloqueado' ? 'Bloqueado' : 'Em breve'}</span></>}
                </span>
              );
              return (
                <Link key={item.href} href={item.href} aria-current={active ? 'page' : undefined} title={item.label} aria-label={item.label}
                  onClick={() => mobileMenu.current?.close()}
                  className={cn(base, compact && 'justify-center px-1', active ? 'nav-current bg-brand-50 font-semibold text-brand-700 dark:bg-brand-700/20 dark:text-brand-100' : 'text-stone-700 hover:bg-stone-100 focus-visible:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800 dark:focus-visible:bg-stone-800')}>
                  <Icon name={item.icon} className="size-4 shrink-0" />{!compact && <span className="truncate">{item.label}</span>}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>
    );
  }

  return (
    <>
      <button type="button" onClick={openMobile} className="action-motion fixed left-3 top-3 z-30 inline-flex size-11 items-center justify-center rounded-xl bg-white ring-1 ring-stone-200 lg:hidden dark:bg-stone-900 dark:ring-stone-800" aria-label="Abrir menu" aria-expanded={open} aria-controls="painel-menu-lateral">
        <Icons.Menu className="size-5" aria-hidden />
      </button>
      <nav aria-label="Atalhos" data-testid="barra-celular" className="fixed inset-x-0 bottom-0 z-30 flex border-t border-stone-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden dark:border-stone-800 dark:bg-[#17181c]/95">
        {QUICK.map(href => items.find(i => i.href === href && i.state === 'ativo')).filter((i): i is NavItem => !!i).map(item => {
          const active = item.href === '/dashboard' ? path === '/dashboard' : path.startsWith(item.href);
          const n = badges[item.href] ?? 0;
          return <Link key={item.href} href={item.href} aria-current={active ? 'page' : undefined}
            className="relative flex min-h-16 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-stone-600 aria-[current=page]:text-brand-700 dark:text-stone-400 dark:aria-[current=page]:text-brand-100">
            <Icon name={item.icon} className="size-6" />
            {SHORT[item.href]}
            {n > 0 && <span className="absolute right-[calc(50%-1.4rem)] top-1.5 min-w-5 rounded-full bg-red-600 px-1 text-center text-[11px] font-bold leading-5 text-white" aria-label={`${n} esperando`}>{n > 9 ? '9+' : n}</span>}
          </Link>;
        })}
        <button type="button" onClick={openMobile} className="flex min-h-16 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-stone-600 dark:text-stone-400" aria-controls="painel-menu-lateral">
          <Icons.Menu className="size-6" aria-hidden />Menu
        </button>
      </nav>
      <dialog ref={mobileMenu} id="painel-menu-lateral" aria-label="Navegação do painel" onClose={() => setOpen(false)}
        onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close(); }}
        className="management-drawer fixed inset-y-2 left-2 m-0 h-auto max-h-none w-[min(20rem,calc(100%-1rem))] max-w-none rounded-2xl bg-white p-0 text-stone-900 dark:bg-graphite dark:text-stone-100">
        <div className="flex h-full min-h-0 flex-col">
          <div className="flex min-h-16 items-center justify-between gap-2 border-b border-stone-200 px-3 dark:border-stone-800">
            <div className="min-w-0 truncate">{title}</div>
            <button type="button" onClick={() => mobileMenu.current?.close()} className="inline-flex size-11 items-center justify-center rounded-xl hover:bg-stone-100 dark:hover:bg-stone-800" aria-label="Fechar menu"><Icons.X className="size-5" aria-hidden /></button>
          </div>
          {navigation(false)}
          {footer && <div className="border-t border-stone-200 p-3 dark:border-stone-800">{footer}</div>}
        </div>
      </dialog>
      <aside className={cn('fixed inset-y-3 left-3 z-30 hidden flex-col rounded-2xl border border-stone-200 bg-white shadow-lg lg:flex dark:border-stone-800 dark:bg-graphite', collapsed ? 'w-16' : 'w-64')}>
        <div className={cn('flex min-h-16 items-center gap-2 border-b border-stone-200 px-3 dark:border-stone-800', collapsed ? 'justify-center' : 'justify-between')}>
          {!collapsed && <div className="min-w-0 truncate">{title}</div>}
          <button type="button" onClick={toggleDesktop} className="action-motion inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800" aria-label={collapsed ? 'Expandir menu' : 'Recolher menu'}>
            {collapsed ? <Icons.PanelLeftOpen className="size-4" aria-hidden /> : <Icons.PanelLeftClose className="size-4" aria-hidden />}
          </button>
        </div>
        {navigation(collapsed)}
        {footer && !collapsed && <div className="border-t border-stone-200 p-3 dark:border-stone-800">{footer}</div>}
      </aside>
      <div aria-hidden className={cn('hidden shrink-0 lg:block', collapsed ? 'w-[4.75rem]' : 'w-[16.75rem]')} />
    </>
  );
}
