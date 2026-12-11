import type { Metadata } from 'next';
import Link from 'next/link';
import { Download, Lightbulb, MessageCircle, Search } from 'lucide-react';
import { Badge, Card, EmptyState, PageHeader, Stat } from '@/components/ui/card';
import { requireTenant } from '@/server/auth/next';
import { can } from '@/server/authz/access';
import { withTenant } from '@/server/db';
import { storeForOrders } from '@/server/orders/admin';
import { listCustomers, SEGMENT_LABEL, type Segment } from '@/server/reports/service';
import { formatCents } from '@/lib/money';
import { formatPhone, whatsappLink } from '@/lib/text';
import { cn } from '@/lib/cn';

export const metadata: Metadata = { title: 'Clientes' };
export const dynamic = 'force-dynamic';

const SEGMENTS: Segment[] = ['frequente', 'novo', 'ativo', 'sumido'];
const TONE: Record<Segment, 'success' | 'brand' | 'neutral' | 'warning'> = { frequente: 'success', novo: 'brand', ativo: 'neutral', sumido: 'warning' };
const isSegment = (v: unknown): v is Segment => typeof v === 'string' && (SEGMENTS as string[]).includes(v);
const PAGE = 100;

export default async function CustomersPage({ searchParams }: { searchParams: Promise<{ q?: string; grupo?: string; mais?: string }> }) {
  const { access } = await requireTenant();
  if (!can(access, 'clientes.visualizar')) {
    return <><PageHeader title="Clientes" /><EmptyState title="Seu papel não permite ver os clientes.">Peça acesso ao responsável pelo estabelecimento.</EmptyState></>;
  }
  const sp = await searchParams;
  const q = (sp.q ?? '').slice(0, 60);
  const segment = isSegment(sp.grupo) ? sp.grupo : undefined;
  const now = new Date();
  const { all, store } = await withTenant(access.tenantId, async tx => {
    const store = await storeForOrders(tx);
    return { store, all: await listCustomers(tx, store.id, now) };
  });
  const term = q.trim().toLowerCase(), digits = q.replace(/\D/g, '');
  const filtered = all.filter(c => (!segment || c.segment === segment) && (!term || c.name.toLowerCase().includes(term) || (digits.length >= 3 && c.phone.includes(digits))));
  const shown = filtered.slice(0, sp.mais ? PAGE * 5 : PAGE);
  const count = (s: Segment) => all.filter(c => c.segment === s).length;
  const repeat = all.filter(c => c.orders > 1).length;
  const href = (o: { q?: string; grupo?: string }) => {
    const p = new URLSearchParams(); if (o.q) p.set('q', o.q); if (o.grupo) p.set('grupo', o.grupo);
    const s = p.toString(); return `/dashboard/clientes${s ? `?${s}` : ''}`;
  };

  return (
    <>
      <PageHeader title="Clientes" description="Quem já pediu na sua loja, agrupado pelo WhatsApp. Pedidos de teste e cancelados não entram."
        actions={can(access, 'clientes.exportar') && all.length > 0 ? <a href="/dashboard/clientes/exportar" className="inline-flex h-11 items-center gap-2 rounded-lg px-4 font-medium ring-1 ring-stone-300 hover:bg-stone-50 dark:ring-stone-700 dark:hover:bg-stone-800"><Download className="size-4" aria-hidden />Baixar lista (CSV)</a> : undefined} />

      {all.length === 0 ? (
        <EmptyState title="Ainda não há clientes.">Assim que alguém pedir pelo cardápio (ou você registrar uma venda com telefone no PDV), a pessoa aparece aqui.</EmptyState>
      ) : (
        <>
          <section aria-label="Resumo dos clientes" className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Clientes" value={all.length} />
            <Stat label="Voltaram a pedir" value={`${Math.round((repeat / all.length) * 100)}%`} hint={`${repeat} pediram mais de uma vez`} />
            <Stat label="Frequentes" value={count('frequente')} hint="3 pedidos ou mais, ativos" />
            <Stat label="Sumidos" value={count('sumido')} hint="sem pedir há mais de 30 dias" />
          </section>

          {count('sumido') > 0 && (
            <p className="mb-4 flex gap-2 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-950 ring-1 ring-amber-200 dark:bg-amber-950/30 dark:text-amber-200 dark:ring-amber-900">
              <Lightbulb className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span>Dica: {count('sumido') === 1 ? '1 cliente está sumido' : `${count('sumido')} clientes estão sumidos`}. Mande uma mensagem com uma novidade ou um mimo — o botão do WhatsApp abre a conversa. Fale só com quem já é seu cliente e respeite quem pedir para não receber.</span>
            </p>
          )}

          <form action="/dashboard/clientes" className="mb-3 flex flex-wrap gap-2">
            {segment && <input type="hidden" name="grupo" value={segment} />}
            <label className="relative min-w-60 flex-1">
              <span className="sr-only">Buscar por nome ou WhatsApp</span>
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-stone-500" aria-hidden />
              <input name="q" defaultValue={q} placeholder="Buscar por nome ou WhatsApp" className="h-11 w-full rounded-lg border-0 pl-9 pr-3 ring-1 ring-stone-300 dark:bg-stone-900 dark:ring-stone-700" />
            </label>
            <button className="h-11 rounded-lg bg-brand-600 px-4 font-medium text-white hover:bg-brand-700">Buscar</button>
          </form>
          <nav aria-label="Grupos de clientes" className="mb-4 flex flex-wrap gap-2">
            <Link href={href({ q })} aria-current={!segment ? 'page' : undefined} className={cn('inline-flex h-9 items-center rounded-full px-3 text-sm font-medium ring-1', !segment ? 'bg-stone-900 text-white ring-stone-900 dark:bg-white dark:text-stone-900' : 'ring-stone-300 dark:ring-stone-700')}>Todos ({all.length})</Link>
            {SEGMENTS.map(s => (
              <Link key={s} href={href({ q, grupo: s })} aria-current={segment === s ? 'page' : undefined} className={cn('inline-flex h-9 items-center rounded-full px-3 text-sm font-medium ring-1', segment === s ? 'bg-stone-900 text-white ring-stone-900 dark:bg-white dark:text-stone-900' : 'ring-stone-300 dark:ring-stone-700')}>{SEGMENT_LABEL[s]} ({count(s)})</Link>
            ))}
          </nav>

          {filtered.length === 0 ? <EmptyState title="Nenhum cliente encontrado com esse filtro." /> : (
            <Card className="p-0">
              <ul data-testid="lista-clientes" className="divide-y divide-stone-200 dark:divide-stone-800">
                {shown.map(c => (
                  <li key={c.phone} className="flex flex-wrap items-center gap-x-4 gap-y-2 p-4">
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-2 font-medium">{c.name}<Badge tone={TONE[c.segment]}>{SEGMENT_LABEL[c.segment]}</Badge></p>
                      <p className="text-sm text-stone-600 dark:text-stone-400">
                        {formatPhone(c.phone)} · {c.orders} {c.orders === 1 ? 'pedido' : 'pedidos'} · {formatCents(c.totalCents)} no total · último em {c.lastAt.toLocaleDateString('pt-BR', { timeZone: store.timezone })}{c.lastArea ? ` · ${c.lastArea}` : ''}
                      </p>
                    </div>
                    <a href={whatsappLink(c.phone, `Olá, ${c.name.split(' ')[0]}! Aqui é da ${store.name}.`)} target="_blank" rel="noopener noreferrer"
                      className="inline-flex h-10 items-center gap-2 rounded-lg px-3 text-sm font-medium ring-1 ring-stone-300 hover:bg-stone-50 dark:ring-stone-700 dark:hover:bg-stone-800">
                      <MessageCircle className="size-4" aria-hidden />WhatsApp
                    </a>
                  </li>
                ))}
              </ul>
              {filtered.length > shown.length && <p className="border-t border-stone-200 p-4 text-sm dark:border-stone-800">Mostrando {shown.length} de {filtered.length}. {!sp.mais && <Link href={`${href({ q, grupo: segment })}${q || segment ? '&' : '?'}mais=1`} className="font-medium text-brand-700 underline">Mostrar mais</Link>} Use a busca para achar alguém.</p>}
            </Card>
          )}
        </>
      )}
    </>
  );
}
