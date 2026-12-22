import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowDown, ArrowUp, Copy, Eye, EyeOff, Pencil, Plus, Star, Archive, ArchiveRestore, ImageOff, Layers, Lightbulb, TriangleAlert } from 'lucide-react';
import { ButtonLink } from '@/components/ui/button';
import { Badge, Card, EmptyState, PageHeader } from '@/components/ui/card';
import { withTenant } from '@/server/db';
import { can, requirePermission } from '@/server/authz/access';
import { requireTenant } from '@/server/auth/next';
import { currentStore, listCategories, listProducts } from '@/server/menu/service';
import { formatCents } from '@/lib/money';
import { cn } from '@/lib/cn';
import { AvailabilityToggle, BulkPriceForm, CategoryDrawer, PizzaRuleForm, Quick, ToastHost } from './ui';
import { MenuTabs } from './tabs';
import { menuTips } from '@/lib/menu-tips';

export const metadata: Metadata = { title: 'Cardápio' };

const iconBtn = 'grid size-10 place-items-center rounded-lg text-stone-600 ring-1 ring-stone-200 hover:bg-stone-100 dark:text-stone-300 dark:ring-stone-700 dark:hover:bg-stone-800';

function priceLabel(p: { price_cents: number; sizes: { price_cents: number }[] }) {
  if (!p.sizes.length) return formatCents(p.price_cents);
  const min = Math.min(...p.sizes.map(s => s.price_cents));
  return p.sizes.length > 1 ? `a partir de ${formatCents(min)}` : formatCents(min);
}

export default async function MenuPage({ searchParams }: { searchParams: Promise<{ ver?: string; salvo?: string }> }) {
  const { access } = await requireTenant();
  requirePermission(access, 'cardapio.visualizar');
  const sp = await searchParams;
  const archived = sp.ver === 'arquivados';
  const edit = can(access, 'cardapio.editar');
  const data = await withTenant(access.tenantId, async tx => {
    const store = await currentStore(tx);
    const [categories, products] = await Promise.all([listCategories(tx, store.id), listProducts(tx, store.id, { archived })]);
    return { store, categories, products };
  });
  const { store, categories, products } = data;
  const hasPizza = categories.some(c => c.kind === 'pizza');
  const tips = edit && !archived ? menuTips(products, categories.filter(c => !c.is_visible && products.some(p => p.category_id === c.id)).map(c => c.name)) : [];

  return (
    <>
      <PageHeader title="Cardápio" description={`${products.length} ${archived ? 'arquivados' : 'produtos'} · ${categories.length} categorias`}
        actions={edit && !archived && categories.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            <ButtonLink href="/dashboard/cardapio/combo/novo" size="lg" variant="secondary"><Layers className="size-5" aria-hidden />Novo combo</ButtonLink>
            <ButtonLink href="/dashboard/cardapio/produto/novo" size="lg"><Plus className="size-5" aria-hidden />Novo produto</ButtonLink>
          </div>
        ) : undefined} />
      <ToastHost />
      <MenuTabs active={archived ? 'arquivados' : 'produtos'} />
      {sp.salvo && <p role="status" className="mb-4 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">Produto salvo.</p>}

      {tips.length > 0 && (
        <details open data-testid="dicas-cardapio" className="mb-6 rounded-xl bg-amber-50/70 p-4 ring-1 ring-amber-200 dark:bg-amber-950/30 dark:ring-amber-900">
          <summary className="flex cursor-pointer items-center gap-2 font-semibold"><Lightbulb className="size-5 text-amber-600" aria-hidden />Dicas para vender mais ({tips.length})</summary>
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {tips.map(t => (
              <li key={t.id} className="rounded-lg bg-white p-3 text-sm ring-1 ring-stone-200 dark:bg-stone-900 dark:ring-stone-700">
                <p className="flex items-center gap-1.5 font-semibold">{t.tone === 'aviso' ? <TriangleAlert className="size-4 shrink-0 text-amber-600" aria-hidden /> : <Lightbulb className="size-4 shrink-0 text-brand-600 dark:text-neon" aria-hidden />}{t.title}</p>
                <p className="mt-1 text-stone-600 dark:text-stone-300">{t.text}</p>
                {t.href && <Link href={t.href} className="mt-1 inline-block font-medium text-brand-700 underline dark:text-brand-200">{t.cta}</Link>}
              </li>
            ))}
          </ul>
        </details>
      )}

      {categories.length === 0 ? (
        <EmptyState title="Comece criando uma categoria">
          <p>Ex.: Lanches, Pizzas, Bebidas, Sobremesas. Depois cadastre os produtos de cada uma.</p>
          {edit && <div className="mt-4"><CategoryDrawer label={<><Plus className="size-5" aria-hidden />Criar primeira categoria</>} className="inline-flex h-12 items-center gap-2 rounded-lg bg-brand-600 px-6 font-medium text-white hover:bg-brand-700" /></div>}
        </EmptyState>
      ) : (
        <div className="space-y-6">
          {categories.map((c, ci) => {
            const items = products.filter(p => p.category_id === c.id);
            if (archived && items.length === 0) return null;
            return (
              <section key={c.id} aria-labelledby={`cat-${c.id}`}>
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <h2 id={`cat-${c.id}`} className={cn('text-lg font-semibold', !c.is_visible && 'text-stone-400')}>{c.name}</h2>
                  {c.kind === 'pizza' && <Badge tone="brand">Pizza · até {c.pizza_max_flavors} sabores</Badge>}
                  {!c.is_visible && <Badge tone="warning">Oculta</Badge>}
                  {edit && !archived && (
                    <div className="ml-auto flex gap-1.5">
                      <Quick op="cat-up" id={c.id} title="Subir categoria" className={cn(iconBtn, ci === 0 && 'invisible')}><ArrowUp className="size-4" aria-hidden /></Quick>
                      <Quick op="cat-down" id={c.id} title="Descer categoria" className={cn(iconBtn, ci === categories.length - 1 && 'invisible')}><ArrowDown className="size-4" aria-hidden /></Quick>
                      <Quick op={c.is_visible ? 'cat-hide' : 'cat-show'} id={c.id} title={c.is_visible ? 'Ocultar categoria' : 'Mostrar categoria'} className={iconBtn}>{c.is_visible ? <Eye className="size-4" aria-hidden /> : <EyeOff className="size-4" aria-hidden />}</Quick>
                      <CategoryDrawer category={c} label={<Pencil className="size-4" aria-label="Editar categoria" />} className={iconBtn} />
                      {items.length === 0 && <Quick op="cat-archive" id={c.id} title="Arquivar categoria" className={iconBtn}><Archive className="size-4" aria-hidden /></Quick>}
                    </div>
                  )}
                </div>
                {items.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-stone-300 p-4 text-sm text-stone-500 dark:border-stone-700 dark:text-stone-300">Nenhum produto nesta categoria.{edit && <> <Link href={`/dashboard/cardapio/produto/novo?categoria=${c.id}`} className="font-medium text-brand-700 underline dark:text-brand-200">Adicionar produto</Link>{c.kind === 'normal' && <> ou <Link href={`/dashboard/cardapio/combo/novo?categoria=${c.id}`} className="font-medium text-brand-700 underline dark:text-brand-200">montar combo</Link></>}</>}</p>
                ) : (
                  <ul className="divide-y divide-stone-100 overflow-hidden rounded-xl border border-stone-200 bg-white dark:divide-stone-800 dark:border-stone-800 dark:bg-stone-900">
                    {items.map((p, pi) => (
                      <li key={p.id} className={cn('flex flex-wrap items-center gap-3 p-3', sp.salvo === p.id && 'bg-emerald-50/60 dark:bg-emerald-950/30')}>
                        <div className="size-16 shrink-0 overflow-hidden rounded-lg bg-stone-100 dark:bg-stone-800">
                          {p.imageUrl ? <img src={p.imageUrl} alt="" width={64} height={64} loading="lazy" className="size-full object-cover" /> : <div className="grid size-full place-items-center text-stone-400"><ImageOff className="size-5" aria-hidden /></div>}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className={cn('font-medium', !p.is_available && 'text-stone-500')}>{p.is_featured && <Star className="mr-1 inline size-4 fill-amber-400 text-amber-500" aria-label="Destaque" />}{p.name}{p.kind === 'combo' && <Badge tone="warning" className="ml-2">Combo</Badge>}{p.compare_at_cents && <Badge tone="success" className="ml-2">Promoção</Badge>}</p>
                          <p className="text-sm tabular-nums text-stone-600 dark:text-stone-400">{p.compare_at_cents && <s className="mr-1 text-stone-500 dark:text-stone-300">{formatCents(p.compare_at_cents)}</s>}{priceLabel(p)}{p.sizes.length > 1 && ` · ${p.sizes.length} tamanhos`}{p.kind === 'combo' ? ` · ${p.group_ids.length} etapa(s)` : p.group_ids.length > 0 && ` · ${p.group_ids.length} grupo(s) de adicionais`}</p>
                        </div>
                        {edit && !archived && <AvailabilityToggle id={p.id} available={p.is_available} />}
                        {edit && (
                          <div className="flex w-full justify-end gap-1.5 sm:w-auto">
                            {archived ? (
                              <Quick op="prod-restore" id={p.id} title="Restaurar produto" className={cn(iconBtn, 'w-auto gap-2 px-3 text-sm')}><ArchiveRestore className="size-4" aria-hidden />Restaurar</Quick>
                            ) : (
                              <>
                                <Quick op="prod-up" id={p.id} title="Subir" className={cn(iconBtn, pi === 0 && 'invisible')}><ArrowUp className="size-4" aria-hidden /></Quick>
                                <Quick op="prod-down" id={p.id} title="Descer" className={cn(iconBtn, pi === items.length - 1 && 'invisible')}><ArrowDown className="size-4" aria-hidden /></Quick>
                                <Quick op={p.is_featured ? 'prod-unfeature' : 'prod-feature'} id={p.id} title={p.is_featured ? 'Tirar destaque' : 'Destacar'} className={iconBtn}><Star className={cn('size-4', p.is_featured && 'fill-amber-400 text-amber-500')} aria-hidden /></Quick>
                                <Quick op="prod-duplicate" id={p.id} title="Duplicar" className={iconBtn}><Copy className="size-4" aria-hidden /></Quick>
                                <Link href={`/dashboard/cardapio/${p.kind === 'combo' ? 'combo' : 'produto'}/${p.id}`} className={iconBtn} aria-label={`Editar ${p.name}`} title="Editar"><Pencil className="size-4" aria-hidden /></Link>
                                <Quick op="prod-archive" id={p.id} title="Arquivar" confirm={`Arquivar "${p.name}"? Ele sai do cardápio, mas pode ser restaurado.`} className={iconBtn}><Archive className="size-4" aria-hidden /></Quick>
                              </>
                            )}
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
          {archived && products.length === 0 && <EmptyState title="Nenhum produto arquivado." />}
          {edit && !archived && (
            <CategoryDrawer label={<><Plus className="size-5" aria-hidden />Nova categoria</>} className="flex h-12 w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-stone-300 font-medium text-stone-600 hover:border-brand-400 hover:text-brand-700 dark:border-stone-700 dark:text-stone-300" />
          )}
          {edit && !archived && can(access, 'precos.alterar') && products.length > 0 && (
            <details className="rounded-xl border border-stone-200 bg-white dark:border-stone-800 dark:bg-stone-900">
              <summary className="cursor-pointer px-5 py-4 font-semibold">Reajustar preços de vários produtos</summary>
              <div className="px-5 pb-5"><BulkPriceForm categories={categories.filter(c => !c.archived_at).map(c => ({ id: c.id, name: c.name }))} /></div>
            </details>
          )}
          {edit && !archived && hasPizza && (
            <Card><h2 className="mb-2 font-semibold">Pizza com mais de um sabor</h2><PizzaRuleForm rule={store.pizza_price_rule} /></Card>
          )}
        </div>
      )}
    </>
  );
}
