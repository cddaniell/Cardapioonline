import { Logo } from '@/components/logo';
import { Sidebar, type NavItem } from '@/components/shell/sidebar';
import { UserMenu } from '@/components/shell/user-menu';
import { requireTenant } from '@/server/auth/next';
import { hasFeature } from '@/server/authz/entitlements';
import { getBrand } from '@/server/settings';
import { CURRENT_PHASE, MODULES } from '@/lib/modules';
import { switchTenantAction } from './actions';
import { VerifyEmailBanner } from './verify-banner';
import { emailConfirmationRequired } from '@/server/mailer';
import { can } from '@/server/authz/access';
import { OrderAlerts } from './pedidos/alerts';
import type { Metadata } from 'next';
import { PwaRegister } from '@/components/pwa/register';

export const metadata: Metadata = { manifest: '/painel.webmanifest' };
import { endSupportAction } from '@/app/admin/(painel)/actions';
import { redirect } from 'next/navigation';
import { withTenant } from '@/server/db';
import { loadSubscription, phaseOf } from '@/server/billing/subscription';

const groups: Record<string, string> = {
  'visao-geral': 'Início', pedidos: 'Operação', pdv: 'Operação', caixa: 'Operação', cozinha: 'Operação',
  mesas: 'Operação', entregas: 'Operação', cardapio: 'Catálogo', estoque: 'Catálogo', compras: 'Catálogo',
  clientes: 'Relacionamento', avaliacoes: 'Relacionamento', atendimento: 'Relacionamento', whatsapp: 'Relacionamento', fidelidade: 'Relacionamento', marketing: 'Relacionamento',
  financeiro: 'Gestão', relatorios: 'Gestão', funcionarios: 'Gestão', pagamentos: 'Gestão', cobranca: 'Gestão',
  configuracoes: 'Administração', integracoes: 'Administração', privacidade: 'Administração',
};

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { user, access, memberships } = await requireTenant();
  // Sem assinatura, o painel pede para escolher o plano (os 14 dias grátis começam ao assinar).
  // O administrador em modo suporte entra mesmo assim, para ajudar.
  if (!access.support) {
    const sub = await withTenant(access.tenantId, tx => loadSubscription(tx, access.tenantId));
    if (phaseOf(sub) === 'assinar') redirect('/assinar');
  }
  const brand = await getBrand();

  // Só aparecem módulos que o papel do usuário permite. Módulos bloqueados ou de fases futuras ficam desabilitados.
  const items: NavItem[] = MODULES.filter(m => access.permissions.has(m.permission)).map(m => ({
    href: m.href, label: m.label, icon: m.icon, phase: m.phase, group: groups[m.key],
    state: m.phase > CURRENT_PHASE ? 'fase' : m.feature && !hasFeature(access.entitlements, m.feature) ? 'bloqueado' : 'ativo',
  }));

  // Número de conversas esperando a equipe, no atalho "Conversas" do celular.
  const badges: Record<string, number> = {};
  if (can(access, 'clientes.visualizar') && hasFeature(access.entitlements, 'whatsapp_api')) {
    const [w] = await withTenant(access.tenantId, tx => tx`SELECT count(*)::int AS n FROM whatsapp_conversations WHERE human_until > now() AND human_requested_at IS NOT NULL`).catch(() => [{ n: 0 }]);
    badges['/dashboard/atendimento'] = w?.n ?? 0;
  }

  return (
    <div className="flex min-h-dvh">
      <Sidebar items={items} badges={badges} title={<Logo name={brand.nome} href="/dashboard" />}
        footer={<div className="space-y-2">
          {user.platformRole && <a href="/admin" className="flex h-9 items-center justify-center rounded-lg bg-stone-900 text-sm font-medium text-white dark:bg-white dark:text-stone-900">Admin da plataforma</a>}
          <p className="text-xs text-stone-500">{access.roleName}</p>
        </div>} />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex min-h-16 items-center justify-between gap-3 border-b border-stone-200 bg-white/95 py-2 pl-16 pr-4 backdrop-blur lg:pl-8 dark:border-stone-800 dark:bg-[#17181c]/95">
          {memberships.length > 1 ? (
            <form action={switchTenantAction} className="flex min-w-0 items-center gap-2">
              <label htmlFor="tenant" className="sr-only">Estabelecimento</label>
              <select id="tenant" name="tenantId" defaultValue={access.tenantId} className="h-10 min-w-0 max-w-32 rounded-lg sm:max-w-52 border-0 bg-stone-100 text-sm dark:bg-stone-800">
                {memberships.map(m => <option key={m.tenant_id} value={m.tenant_id}>{m.tenant_name}</option>)}
              </select>
              <button className="text-sm text-brand-700 underline dark:text-brand-100">Trocar</button>
            </form>
          ) : <p className="min-w-0 truncate font-semibold">{access.tenantName}</p>}
          <UserMenu name={user.fullName} email={user.email} accountHref="/dashboard/conta" />
        </header>
        {access.support && (
          <div role="alert" data-testid="modo-suporte" className="flex flex-wrap items-center justify-between gap-2 bg-violet-700 px-6 py-2 text-sm text-white">
            <span><strong>Modo administrador:</strong> você está no painel de {access.tenantName} como proprietário, até {access.support.until.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' })}. Tudo fica registrado na auditoria.</span>
            <form action={endSupportAction}><button className="h-8 rounded-lg bg-white px-3 font-semibold text-violet-800">Sair e voltar ao admin</button></form>
          </div>
        )}
        {access.tenantStatus !== 'ativo' && (
          <div role="alert" className="bg-red-600 px-6 py-2 text-sm text-white">Este estabelecimento está suspenso. O cardápio está fora do ar. Fale com o suporte.</div>
        )}
        {access.entitlements.restricted && (
          <div role="alert" className="bg-amber-500 px-6 py-2 text-sm text-stone-950">A mensalidade está em atraso. Os recursos estão bloqueados até a regularização em Plano e cobrança.</div>
        )}
        {!access.support && !user.emailVerified && emailConfirmationRequired() && <VerifyEmailBanner />}
        {can(access, 'pedidos.visualizar') && !access.entitlements.restricted && <OrderAlerts />}
        <PwaRegister />
        <main className="mx-auto w-full max-w-[1600px] flex-1 px-4 pb-28 pt-5 sm:px-6 lg:px-8 lg:py-8">{children}</main>
      </div>
    </div>
  );
}
