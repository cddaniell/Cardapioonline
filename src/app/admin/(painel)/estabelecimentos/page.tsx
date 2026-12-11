import type { Metadata } from 'next';
import { Badge, Card, EmptyState, PageHeader } from '@/components/ui/card';
import { withPlatform } from '@/server/db';
import { requirePlatformAdmin } from '@/server/auth/next';
import { listTenants } from '@/server/admin/service';
import { StoreDemoForm, TenantStatusForm } from './status-form';
import { TenantBillingForm } from './billing-form';
import { listProfiles } from '@/server/billing/service';
import Link from 'next/link';
import { formatCents } from '@/lib/money';

export const metadata: Metadata = { title: 'Estabelecimentos' };

export default async function TenantsPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const admin = await requirePlatformAdmin(['superadmin', 'suporte']);
  const q = (await searchParams).q?.slice(0, 100);
  const [rows, profiles] = await withPlatform(async tx => [await listTenants(tx, q), (await listProfiles(tx)).filter(p => p.isActive)] as const);
  return (
    <>
      <PageHeader title="Estabelecimentos" description="Toque no nome para abrir a ficha completa: dados, cardápio, pedidos, clientes, faturas e entrar no painel da loja." />
      <form className="mb-4 flex gap-2" role="search">
        <label htmlFor="q" className="sr-only">Buscar</label>
        <input id="q" name="q" defaultValue={q} placeholder="Buscar…" className="h-10 w-full max-w-md rounded-lg border-0 px-3 ring-1 ring-stone-300 dark:bg-stone-900 dark:ring-stone-700" />
        <button className="h-10 rounded-lg bg-stone-900 px-4 text-sm text-white dark:bg-white dark:text-stone-900">Buscar</button>
      </form>
      {rows.length === 0 ? <EmptyState title="Nenhum estabelecimento encontrado." /> : (<>
        {/* Celular: um cartão por estabelecimento; as ações ficam na ficha. */}
        <ul className="space-y-3 md:hidden" data-testid="lista-estabelecimentos">
          {rows.map(t => (
            <li key={t.id}>
              <Link href={`/admin/estabelecimentos/${t.id}`} className="block rounded-[--radius-card] border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-stone-900">
                <p className="flex items-center justify-between gap-2"><span className="font-semibold">{t.name}</span><Badge tone={t.status === 'ativo' ? 'success' : 'danger'}>{t.status}</Badge></p>
                <p className="text-sm text-stone-600 dark:text-stone-400">{t.owner_email}</p>
                <p className="mt-1 text-sm">{t.stores.map(s => `/loja/${s.slug}`).join(' · ')}</p>
                <p className="mt-1 text-sm"><strong>{formatCents(Number(t.vendas_mes))}</strong> no mês · {t.pedidos_mes} pedido(s) · taxa {t.profile_name ?? 'padrão'}</p>
                <p className="mt-2 text-sm font-medium text-brand-700 dark:text-brand-300">Abrir ficha completa →</p>
              </Link>
            </li>
          ))}
        </ul>
        <Card className="hidden overflow-x-auto p-0 md:block">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-stone-200 text-xs uppercase text-stone-500 dark:border-stone-800">
              <tr><th className="px-4 py-3">Estabelecimento</th><th className="px-4 py-3">Proprietário</th><th className="px-4 py-3">Vendas no mês</th><th className="px-4 py-3">Taxa</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Criado em</th>{admin.platformRole === 'superadmin' && <th className="px-4 py-3">Ações</th>}</tr>
            </thead>
            <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
              {rows.map(t => (
                <tr key={t.id} className="align-top">
                  <td className="px-4 py-3"><Link href={`/admin/estabelecimentos/${t.id}`} className="font-medium text-brand-700 underline dark:text-brand-300">{t.name}</Link>
                    {t.stores.map(s => (
                      <div key={s.id} className="text-xs text-stone-500">
                        <p>/loja/{s.slug} {s.demo && <Badge tone="brand">Demonstração</Badge>}</p>
                        {admin.platformRole === 'superadmin' && <StoreDemoForm storeId={s.id} slug={s.slug} demo={s.demo} />}
                      </div>
                    ))}</td>
                  <td className="px-4 py-3">{t.owner_email}</td>
                  <td className="px-4 py-3 tabular-nums">{formatCents(Number(t.vendas_mes))}<p className="text-xs text-stone-500">{t.pedidos_mes} pedido(s)</p></td>
                  <td className="px-4 py-3">{admin.platformRole === 'superadmin'
                    ? <TenantBillingForm tenantId={t.id} profileId={t.profile_id} status={t.sub_status} profiles={profiles.map(p => ({ id: p.id, name: p.name }))} />
                    : <>{t.profile_name ?? 'Padrão'}{t.sub_status === 'cortesia' && <p className="text-xs text-stone-500">isento</p>}</>}</td>
                  <td className="px-4 py-3"><Badge tone={t.status === 'ativo' ? 'success' : 'danger'}>{t.status}</Badge></td>
                  <td className="px-4 py-3 tabular-nums">{t.created_at.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })}</td>
                  {admin.platformRole === 'superadmin' && <td className="px-4 py-3"><TenantStatusForm tenantId={t.id} status={t.status} /></td>}
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </>)}
    </>
  );
}
