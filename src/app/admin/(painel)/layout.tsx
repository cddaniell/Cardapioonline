import { Logo } from '@/components/logo';
import { Sidebar, type NavItem } from '@/components/shell/sidebar';
import { UserMenu } from '@/components/shell/user-menu';
import { requirePlatformAdmin } from '@/server/auth/next';
import { getBrand } from '@/server/settings';

const ITEMS: NavItem[] = [
  { href: '/admin', label: 'Visão geral', icon: 'LayoutDashboard', state: 'ativo' },
  { href: '/admin/estabelecimentos', label: 'Estabelecimentos', icon: 'Store', state: 'ativo' },
  { href: '/admin/pedidos', label: 'Pedidos', icon: 'ClipboardList', state: 'ativo' },
  { href: '/admin/clientes', label: 'Clientes', icon: 'Users', state: 'ativo' },
  { href: '/admin/financeiro', label: 'Financeiro', icon: 'Wallet', state: 'ativo' },
  { href: '/admin/faturas', label: 'Faturas de taxas', icon: 'Receipt', state: 'ativo' },
  { href: '/admin/comissoes', label: 'Taxas (comissões)', icon: 'Percent', state: 'ativo' },
  { href: '/admin/ativacao', label: 'Ativação das lojas', icon: 'Rocket', state: 'ativo' },
  { href: '/admin/auditoria', label: 'Auditoria', icon: 'ScrollText', state: 'ativo' },
  { href: '/admin/erros', label: 'Erros do sistema', icon: 'TriangleAlert', state: 'ativo' },
  { href: '/admin/configuracoes', label: 'Configurações', icon: 'Settings', state: 'ativo' },
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await requirePlatformAdmin(['superadmin', 'suporte']);
  const brand = await getBrand();
  return (
    <div className="premium-shell flex min-h-dvh">
      <Sidebar items={user.platformRole === 'superadmin' ? [...ITEMS, { href: '/admin/juridico', label: 'Central jurídica', icon: 'Scale', state: 'ativo' }] : ITEMS} title={<span className="flex items-center gap-2"><Logo name={brand.nome} href="/admin" /><span className="rounded bg-stone-900 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-white dark:bg-white dark:text-stone-900">Admin</span></span>} />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-stone-200 bg-white/90 pl-16 pr-4 backdrop-blur lg:pl-6 dark:border-stone-800 dark:bg-stone-900/90">
          <p className="font-medium">Superadministração</p>
          <UserMenu name={user.fullName} email={user.email} />
        </header>
        <main className="mx-auto w-full max-w-[96rem] flex-1 px-4 py-6 sm:px-6 lg:py-8">{children}</main>
      </div>
    </div>
  );
}
