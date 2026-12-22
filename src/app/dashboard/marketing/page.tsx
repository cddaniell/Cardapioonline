import Link from 'next/link';
import type { Metadata } from 'next';
import { Badge, Card, EmptyState, PageHeader, Stat } from '@/components/ui/card';
import { requireTenant } from '@/server/auth/next';
import { can } from '@/server/authz/access';
import { hasFeature } from '@/server/authz/entitlements';
import { withTenant } from '@/server/db';
import { listCampaigns } from '@/server/marketing/service';
import { currentStore } from '@/server/menu/service';
import { SEGMENT_LABEL } from '@/server/reports/service';
import { CampaignForm } from './form';

export const metadata: Metadata = { title: 'Campanhas' };

export default async function CampaignsPage() {
  const { access } = await requireTenant();
  const title = <PageHeader title="Campanhas" description="Rascunhos e públicos com autorização confirmada pelo WhatsApp." actions={<Link href="/dashboard/marketing/cupons" className="text-sm font-medium text-brand-700 underline dark:text-neon">Cupons cadastrados</Link>} />;
  if (!can(access, 'marketing.gerenciar') || !hasFeature(access.entitlements, 'campanhas'))
    return <>{title}<EmptyState title="Campanhas indisponíveis para seu acesso." /></>;

  const { drafts, counts } = await withTenant(access.tenantId, async tx => {
    const store = await currentStore(tx);
    return listCampaigns(tx, store.id);
  });
  const total = counts.reduce((sum, group) => sum + group.size, 0);
  const groups = [{ code: 'todos', label: 'Todos os autorizados', count: total }, ...Object.entries(SEGMENT_LABEL).map(([code, label]) => ({
    code, label, count: counts.find(group => group.segment === code)?.size ?? 0,
  }))];
  return <>
    {title}
    <div className="grid gap-4 sm:grid-cols-2">
      <Stat label="Contatos autorizados" value={total} />
      <Stat label="Rascunhos recentes" value={drafts.length} />
    </div>
    <div className="mt-5 grid items-start gap-4 xl:grid-cols-2">
      <Card>
        <h2 className="text-lg font-semibold">Nova campanha</h2>
        <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">A aprovação de modelos e o envio estão em preparação.</p>
        <CampaignForm groups={groups} />
      </Card>
      <Card>
        <h2 className="mb-3 text-lg font-semibold">Rascunhos</h2>
        {drafts.length ? <ul className="space-y-3">{drafts.map(draft => {
          const group = groups.find(item => item.code === draft.segment);
          return <li key={draft.id} className="rounded-xl border border-stone-200 p-3 dark:border-stone-700">
            <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="break-all font-semibold">{draft.name}</h3><Badge>Rascunho</Badge></div>
            <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">{group?.label} ({group?.count ?? 0})</p>
            <p className="mt-2 whitespace-pre-wrap break-words text-sm">{draft.body}</p>
          </li>;
        })}</ul> : <EmptyState title="Nenhum rascunho salvo." />}
      </Card>
    </div>
  </>;
}
