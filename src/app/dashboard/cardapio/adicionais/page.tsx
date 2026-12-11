import type { Metadata } from 'next';
import Link from 'next/link';
import { Archive, Pencil, Plus } from 'lucide-react';
import { ButtonLink } from '@/components/ui/button';
import { EmptyState, PageHeader } from '@/components/ui/card';
import { withTenant } from '@/server/db';
import { can, requirePermission } from '@/server/authz/access';
import { requireTenant } from '@/server/auth/next';
import { currentStore, listOptionGroups } from '@/server/menu/service';
import { formatCents } from '@/lib/money';
import { MenuTabs } from '../tabs';
import { Quick, TemplateButton, ToastHost } from '../ui';
import { OPTION_TEMPLATES, OPTION_TEMPLATE_KEYS } from '@/lib/menu-templates';

export const metadata: Metadata = { title: 'Adicionais' };
const iconBtn = 'grid size-10 place-items-center rounded-lg text-stone-600 ring-1 ring-stone-200 hover:bg-stone-100 dark:text-stone-300 dark:ring-stone-700 dark:hover:bg-stone-800';

export default async function OptionGroupsPage({ searchParams }: { searchParams: Promise<{ salvo?: string }> }) {
  const { access } = await requireTenant();
  requirePermission(access, 'cardapio.visualizar');
  const edit = can(access, 'cardapio.editar');
  const groups = await withTenant(access.tenantId, async tx => listOptionGroups(tx, (await currentStore(tx)).id));
  return (
    <>
      <PageHeader title="Cardápio" description="Grupos de adicionais reutilizáveis: crie uma vez e use em vários produtos."
        actions={edit ? <ButtonLink href="/dashboard/cardapio/adicionais/novo" size="lg"><Plus className="size-5" aria-hidden />Novo grupo</ButtonLink> : undefined} />
      <ToastHost />
      <MenuTabs active="adicionais" />
      {(await searchParams).salvo && <p role="status" className="mb-4 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">Grupo salvo.</p>}
      {edit && (() => {
        const missing = OPTION_TEMPLATE_KEYS.filter(k => !groups.some(g => g.name.toLowerCase() === OPTION_TEMPLATES[k].name.toLowerCase()));
        return missing.length > 0 && (
          <section aria-labelledby="modelos" className="mb-6 rounded-xl bg-stone-50 p-4 dark:bg-stone-900/50">
            <h2 id="modelos" className="font-semibold">Modelos prontos para lanchonete</h2>
            <p className="mb-3 text-sm text-stone-600 dark:text-stone-400">Um toque cria o grupo com opções e preços sugeridos. Depois é só ajustar e ligar nos produtos.</p>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3" data-testid="modelos-adicionais">
              {missing.map(k => <TemplateButton key={k} template={k} name={OPTION_TEMPLATES[k].name} hint={OPTION_TEMPLATES[k].hint} />)}
            </div>
          </section>
        );
      })()}
      {groups.length === 0 ? (
        <EmptyState title="Nenhum grupo de adicionais">Exemplos: &quot;Escolha o ponto&quot; (obrigatório, 1 escolha), &quot;Extras&quot; (até 5), &quot;Borda&quot; para pizzas.</EmptyState>
      ) : (
        <ul className="space-y-3">
          {groups.map(g => (
            <li key={g.id} className="rounded-xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-stone-900">
              <div className="flex flex-wrap items-start gap-3">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{g.name}</p>
                  <p className="text-sm text-stone-600 dark:text-stone-400">{g.min_choices > 0 ? `Obrigatório: escolher ${g.min_choices === g.max_choices ? g.min_choices : `de ${g.min_choices} a ${g.max_choices}`}` : `Opcional: até ${g.max_choices}`} · usado em {g.product_count} produto(s)</p>
                </div>
                {edit && <div className="flex gap-1.5">
                  <Link href={`/dashboard/cardapio/adicionais/${g.id}`} className={iconBtn} aria-label={`Editar ${g.name}`}><Pencil className="size-4" aria-hidden /></Link>
                  <Quick op="group-archive" id={g.id} title="Arquivar grupo" confirm={`Arquivar "${g.name}"? Ele sai de todos os produtos.`} className={iconBtn}><Archive className="size-4" aria-hidden /></Quick>
                </div>}
              </div>
              <p className="mt-2 text-sm text-stone-600 dark:text-stone-400">{g.items.map(i => `${i.name}${i.price_cents ? ` (+${formatCents(i.price_cents)})` : ''}${i.is_available ? '' : ' (esgotado)'}`).join(' · ')}</p>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
