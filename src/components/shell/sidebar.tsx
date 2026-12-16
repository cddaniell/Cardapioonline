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

  const toggle = () => setCollapsed(c => { localStorage.setItem('menu-recolhido', c ? '0' : '1'); return !c; });
  useEffect(() => {
    if (!open) return;
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [open]);

  const groups = path.startsWith('/admin') ? [
    { label: 'Visão geral', keys: ['/admin'] },
    { label: 'Operação', keys: ['/admin/estabelecimentos', '/admin/pedidos', '/admin/clientes', '/admin/ativacao'] },
    { label: 'Financeiro', keys: ['/admin/financeiro', '/admin/faturas', '/admin/comissoes'] },
    { label: 'Administração', keys: ['/admin/auditoria', '/admin/erros', '/admin/configuracoes'] },
  ] : [
    { label: 'Início', keys: ['/dashboard'] },
    { label: 'Operação diária', keys: ['/dashboard/pedidos', '/dashboard/pdv', '/dashboard/cozinha', '/dashboard/mesas', '/dashboard/entregas', '/dashboard/caixa'] },
    { label: 'Produtos e vendas', keys: ['/dashboard/cardapio', '/dashboard/estoque', '/dashboard/compras', '/dashboard/clientes', '/dashboard/marketing', '/dashboard/whatsapp'] },
    { label: 'Gestão', keys: ['/dashboard/financeiro', '/dashboard/relatorios', '/dashboard/funcionarios', '/dashboard/cobranca'] },
    { label: 'Configurações', keys: ['/dashboard/pagamentos', '/dashboard/integracoes', '/dashboard/configuracoes', '/dashboard/privacidade'] },
  ];
  const assigned = new Set(groups.flatMap(group => group.keys));
  const grouped = [...groups.map(group => ({ label: group.label, items: group.keys.flatMap(key => items.filter(item => item.href === key)) })), { label: 'Outros', items: items.filter(item => !assigned.has(item.href)) }].filter(group => group.items.length);

  const nav = (
    <nav aria-label="Menu principal" className="flex-1 space-y-0.5 overflow-y-auto px-2 py-3">
      {grouped.map(group => <div key={group.label} className="mb-3 space-y-0.5">
        {(!collapsed || open) && <p className="px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">{group.label}</p>}
        {group.items.map(item => {
        const active = item.href === path || (item.href !== '/dashboard' && item.href !== '/admin' && path.startsWith(item.href + '/'));
        const base = 'flex items-center gap-3 rounded-xl px-3 h-11 text-sm transition-all duration-200';
        if (item.state !== 'ativo') {
          return (
            <span key={item.href} className={cn(base, 'cursor-not-allowed text-stone-500 dark:text-stone-400')} title={item.state === 'bloqueado' ? 'Bloqueado até regularizar as taxas' : `Disponível na fase ${item.phase}`}>
              <Icon name={item.icon} className="size-5 shrink-0" />
              {(!collapsed || open) && <><span className="flex-1 truncate">{item.label}</span><span className="text-[10px] uppercase tracking-wide">{item.state === 'bloqueado' ? 'Bloqueado' : `Fase ${item.phase}`}</span></>}
            </span>
          );
        }
        return (
          <Link key={item.href} href={item.href} aria-current={active ? 'page' : undefined} aria-label={collapsed && !open ? item.label : undefined} title={collapsed ? item.label : undefined}
            className={cn(base, active ? 'bg-brand-50 font-semibold ring-1 ring-brand-500/20 text-brand-700 dark:bg-brand-700/20 dark:text-brand-100' : 'text-stone-700 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800')}>
            <Icon name={item.icon} className="size-4 shrink-0" />{(!collapsed || open) && <span className="truncate">{item.label}</span>}
          </Link>
        );
      })}
      </div>)}
    </nav>
  );

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="fixed left-3 top-3 z-30 inline-flex size-10 items-center justify-center rounded-full bg-white shadow-md ring-1 ring-stone-200 lg:hidden dark:bg-stone-900 dark:ring-stone-800" aria-label="Abrir menu" aria-expanded={open} aria-controls="menu-principal-painel">
        <Icons.Menu className="size-5" aria-hidden />
      </button>
      {open && <div className="fixed inset-0 z-40 bg-black/40 lg:hidden" onClick={() => setOpen(false)} aria-hidden />}
      <aside id="menu-principal-painel" className={cn('premium-sidebar fixed inset-y-3 left-3 z-50 flex flex-col overflow-hidden rounded-3xl border border-stone-200 bg-white/95 shadow-xl transition-[width,transform,visibility] duration-300 ease-out dark:border-stone-700 dark:bg-stone-900/95 lg:backdrop-blur-xl',
        collapsed ? 'lg:w-16' : 'lg:w-64', 'w-72 max-w-[calc(100vw-1.5rem)]', open ? 'visible translate-x-0' : 'invisible -translate-x-[calc(100%+1rem)] lg:visible lg:translate-x-0')}>
        <div className="flex h-16 shrink-0 items-center justify-between gap-2 border-b border-stone-200 px-3 dark:border-stone-800">
          {(!collapsed || open) && <div className="min-w-0 truncate">{title}</div>}
          <button type="button" onClick={toggle} className="hidden size-8 items-center justify-center rounded-lg text-stone-500 hover:bg-stone-100 lg:inline-flex dark:hover:bg-stone-800" aria-expanded={!collapsed} aria-controls="menu-principal-painel" aria-label={collapsed ? 'Expandir menu' : 'Recolher menu'}>
            {collapsed ? <Icons.PanelLeftOpen className="size-4" aria-hidden /> : <Icons.PanelLeftClose className="size-4" aria-hidden />}
          </button>
          <button type="button" onClick={() => setOpen(false)} className="inline-flex size-8 items-center justify-center lg:hidden" aria-label="Fechar menu"><Icons.X className="size-4" aria-hidden /></button>
        </div>
        {nav}
        {footer && (!collapsed || open) && <div className="border-t border-stone-200 p-3 dark:border-stone-800">{footer}</div>}
      </aside>
      <div aria-hidden className={cn('hidden shrink-0 transition-[width] duration-300 lg:block', collapsed ? 'w-[5.5rem]' : 'w-[17.5rem]')} />
    </>
  );
}
