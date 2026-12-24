import type { Metadata } from 'next';
import Link from 'next/link';
import { Card, PageHeader } from '@/components/ui/card';
import { withPlatform } from '@/server/db';
import { requirePlatformAdmin } from '@/server/auth/next';
import { listLeads } from '@/server/central-ia/crm';
import { SOURCES, STAGES } from '@/lib/central-ia/crm';
import { ActForm } from '../ui';
import { dayOf } from '../shared';
import { LeadFields } from './lead-fields';

export const metadata: Metadata = { title: 'Comercial' };
export default async function Sales() {
  await requirePlatformAdmin(['superadmin']);
  const leads = await withPlatform(tx => listLeads(tx));
  return (
    <>
      <PageHeader title="Comercial" description="Estabelecimentos interessados em assinar a NextMenu, por etapa." />
      <Card className="mb-6"><details open={!leads.length}><summary className="cursor-pointer font-semibold">Novo interessado</summary><div className="mt-4"><ActForm action="leadAction" submit="Cadastrar interessado" clear><LeadFields /></ActForm></div></details></Card>
      <div className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-4 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0" data-testid="funil" tabIndex={0} role="region" aria-label="Funil de vendas">
        {STAGES.map(([key, label]) => {
          const list = leads.filter(l => l.stage === key);
          return (
            <section key={key} aria-label={label} className="w-64 shrink-0 snap-start rounded-card bg-stone-100 p-3 dark:bg-stone-900">
              <h2 className="mb-2 flex justify-between text-sm font-semibold"><span>{label}</span><span className="tabular-nums">{list.length}</span></h2>
              <ul className="space-y-2">{list.map(l => (
                <li key={l.id}><Link href={`/admin/central-ia/comercial/${l.id}`} className="block rounded-lg bg-white p-3 text-sm shadow-card hover:ring-1 hover:ring-brand-500 dark:bg-graphite">
                  <span className="block font-medium">{l.business}</span>
                  <span className="block text-xs text-stone-600 dark:text-stone-400">{[l.segment, l.city, SOURCES[l.source]].filter(Boolean).join(' · ')}</span>
                  {l.opted_out_at ? <span className="mt-1 block text-xs text-red-700 dark:text-red-300">Não contatar</span> : l.next_action && <span className="mt-1 block text-xs">{l.next_action_on && `${dayOf(l.next_action_on)}: `}{l.next_action}</span>}
                </Link></li>
              ))}</ul>
            </section>
          );
        })}
      </div>
    </>
  );
}
