import { Valor } from './valor';
import { RollingNumber } from '@/components/rolling-number';
import Link from 'next/link';
import type { Metadata } from 'next';
import { publicOrigin, shareLink } from '@/server/origin';
import { Bike, Inbox, AlertTriangle, ArrowRight, BookOpen, ChefHat, ClipboardList, ExternalLink, MessageCircle, MonitorSmartphone, Share2 } from 'lucide-react';
import { Badge, Card } from '@/components/ui/card';
import { ButtonLink, buttonClass } from '@/components/ui/button';
import { requireTenant } from '@/server/auth/next';
import { withTenant } from '@/server/db';
import { listStores } from '@/server/tenants/service';
import { can } from '@/server/authz/access';
import { hasFeature } from '@/server/authz/entitlements';
import { loadSubscription, phaseOf } from '@/server/billing/subscription';
import { formatDateBr, monthlyPlan, trialDaysLeft } from '@/lib/monthly-pricing';
import { ShareTools } from './share';
import { emailConfirmationRequired } from '@/server/mailer';
import { PublishToggle } from './publish';
import { currentState } from '@/server/stores/settings';
import { lowStock } from '@/server/stock/service';
import { waitingHuman } from '@/server/whatsapp/service';
import { formatTime, stateLabel } from '@/lib/hours';
import { PauseControl } from './configuracoes/ui';
import { pulse } from '@/server/orders/admin';
import { formatCents } from '@/lib/money';
import { ORDER_STATUS, STALE_MINUTES, statusTone, type OrderStatus } from '@/lib/order-status';
import { storeSetup } from '@/server/activation/service';
import { countPendingPrivacy } from '@/server/privacy/requests';
import { changePct, isOverviewPeriod, OVERVIEW_PERIODS, recentOrders, salesOverview, staleCashSession, type OverviewPeriod } from '@/server/dashboard/overview';
import { Bars } from './relatorios/bars';
import { cn } from '@/lib/cn';

export const metadata: Metadata = { title: 'Visão geral' };

/** Exceção que pede ação. Uma por causa, com destino claro. */
interface Notice { key: string; tone: 'danger' | 'warning' | 'info'; text: string; href: string; cta: string; testId?: string }

const CHANNEL_SHORT = { online: 'Cardápio', balcao: 'Balcão', mesa: 'Mesa' } as const;

export default async function DashboardHome({ searchParams }: { searchParams: Promise<{ 'boas-vindas'?: string; periodo?: string }> }) {
  const { user, access } = await requireTenant();
  const sp = await searchParams;
  const welcome = sp['boas-vindas'] === '1';
  const period: OverviewPeriod = isOverviewPeriod(sp.periodo) ? sp.periodo : 'hoje';
  const now = new Date();
  const seesOrders = can(access, 'pedidos.visualizar');
  const seesChat = can(access, 'clientes.visualizar') && hasFeature(access.entitlements, 'whatsapp_api');
  const data = await withTenant(access.tenantId, async tx => {
    const store = (await listStores(tx))[0];
    const billing = await loadSubscription(tx, access.tenantId);
    if (!store) return { store: null, billing } as const;
    const st = await currentState(tx, store.id, now);
    const tz = st.ops.timezone;
    // As contagens não podem depender do limite de 200 cartões de listOrders.
    const [queue] = seesOrders ? await tx<{ preparing: number; leaving: number }[]>`
      SELECT count(*) FILTER (WHERE status = 'em_preparo')::int AS preparing,
             count(*) FILTER (WHERE status = 'saiu_entrega')::int AS leaving
      FROM orders WHERE store_id = ${store.id} AND NOT tab_open
        AND status IN ('em_preparo', 'saiu_entrega')` : [];
    return {
      store, billing, st, tz,
      preparing: queue?.preparing ?? null,
      leaving: queue?.leaving ?? null,
      checklist: await storeSetup(tx, store.id),
      privacy: can(access, 'loja.configurar') ? await countPendingPrivacy(tx, store.id) : 0,
      low: can(access, 'estoque.visualizar') ? await lowStock(tx, store.id) : [],
      human: can(access, 'clientes.visualizar') ? await waitingHuman(tx, store.id) : 0,
      cash: can(access, 'caixa.operar') && hasFeature(access.entitlements, 'pdv') ? await staleCashSession(tx, store.id, tz, now) : null,
      overview: seesOrders ? await salesOverview(tx, store.id, tz, period, now) : null,
      live: seesOrders ? await pulse(tx, store.id, now) : null,
      recent: seesOrders ? await recentOrders(tx, store.id) : [],
    } as const;
  });
  const origin = await publicOrigin();
  const { store, billing } = data;
  const phase = phaseOf(billing, now);

  if (!store || !('st' in data)) {
    return <Card><h1 className="text-xl font-semibold">Visão geral</h1><p className="mt-1 text-sm">Nenhuma loja cadastrada neste estabelecimento.</p></Card>;
  }
  const { st, tz, checklist, privacy, low, human, cash, overview, live, recent } = data;
  const label = stateLabel(st.state, now, tz);
  const noHours = st.weekly.length === 0 && st.state.state !== 'pausada';
  const url = await shareLink(store.slug);
  const hasShort = !!process.env.SHORT_LINK_URL?.trim();
  const canPublish = can(access, 'loja.publicar');
  const emailStep = emailConfirmationRequired() && !access.support;
  const setupDone = checklist.percent >= 100 && (!emailStep || user.emailVerified);

  // Exceções acionáveis, da mais urgente para a menos urgente.
  const notices: Notice[] = [];
  // Pedido parado já aparece na faixa amarela do topo (todas as telas); aqui só o novo que ainda está no prazo.
  if (live && live.novos > 0 && live.parados === 0) notices.push({ key: 'novos', tone: 'warning', href: '/dashboard/pedidos', cta: 'Confirmar',
    text: `${live.novos} ${live.novos === 1 ? 'pedido novo aguardando' : 'pedidos novos aguardando'} confirmação.` });
  if (human > 0) notices.push({ key: 'humano', tone: 'warning', href: '/dashboard/whatsapp', cta: 'Atender', testId: 'aviso-whatsapp-inicio',
    text: `${human === 1 ? '1 cliente pediu' : `${human} clientes pediram`} atendente no WhatsApp.` });
  if (!store.is_published && canPublish) notices.push({ key: 'publicar', tone: 'warning', href: '#compartilhar', cta: 'Publicar',
    text: 'O cardápio ainda não está no ar. Os clientes não conseguem pedir.' });
  if (low.length > 0) notices.push({ key: 'estoque', tone: 'warning', href: '/dashboard/estoque', cta: 'Registrar entrada', testId: 'aviso-estoque-inicio',
    text: `Estoque baixo: ${low.slice(0, 3).map(p => `${p.name} (${p.stock_qty})`).join(', ')}${low.length > 3 ? ` e mais ${low.length - 3}` : ''}.` });
  if (cash) notices.push({ key: 'caixa', tone: 'warning', href: '/dashboard/caixa', cta: 'Fechar caixa',
    text: `O caixa está aberto desde ${cash.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: tz })}. Confira e feche o turno anterior.` });
  if (privacy > 0) notices.push({ key: 'privacidade', tone: 'info', href: '/dashboard/privacidade', cta: 'Ver solicitações',
    text: `${privacy} ${privacy === 1 ? 'cliente pediu' : 'clientes pediram'} para ver ou apagar os dados (LGPD). Responda em até 15 dias.` });
  const shownNotices = notices.slice(0, 3), moreNotices = notices.slice(3);

  const shortcuts = [
    { href: '/dashboard/pedidos', label: 'Pedidos', icon: ClipboardList, ok: seesOrders },
    { href: '/dashboard/pdv', label: 'PDV', icon: MonitorSmartphone, ok: can(access, 'pedidos.criar') && hasFeature(access.entitlements, 'pdv') },
    { href: '/dashboard/cozinha', label: 'Cozinha', icon: ChefHat, ok: can(access, 'cozinha.operar') && hasFeature(access.entitlements, 'cozinha') },
    { href: '/dashboard/cardapio', label: 'Editar cardápio', icon: BookOpen, ok: can(access, 'cardapio.editar') },
    { href: '/dashboard/atendimento', label: 'Atendimento', icon: MessageCircle, ok: can(access, 'clientes.visualizar') && hasFeature(access.entitlements, 'whatsapp_api') },
  ].filter(s => s.ok);

  const stateTone = st.state.state === 'aberta' ? 'success' : st.state.state === 'pausada' ? 'warning' : 'neutral';
  const pct = overview ? changePct(overview.current.revenueCents, overview.previous?.revenueCents) : null;
  const prevLabel = period === 'hoje' ? 'ontem até esta hora' : `os ${period === '7d' ? '7' : '30'} dias anteriores`;

  return (
    <div className="space-y-6">
      {/* 1. Cabeçalho do turno */}
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <p className="text-sm text-stone-600 dark:text-stone-400">{welcome ? 'Estabelecimento criado' : 'Visão geral'}</p>
          <h1 className="truncate text-2xl font-bold tracking-tight">{store.name}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm">
            <Badge tone={stateTone}><span data-testid="situacao">{noHours ? 'Sem horários' : label.title}</span></Badge>
            <span className="text-stone-600 dark:text-stone-400">{noHours ? <a href="/dashboard/configuracoes/horarios" className="font-medium text-brand-700 underline dark:text-brand-100">Cadastrar horários</a> : label.detail}</span>
            {!store.is_published && <Badge tone="warning">Cardápio fora do ar</Badge>}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a href="#compartilhar" className={buttonClass({ variant: 'ghost', size: 'md' })}><Share2 className="size-4" aria-hidden />Compartilhar</a>
          {seesOrders && <ButtonLink href="/dashboard/pedidos"><ClipboardList className="size-4" aria-hidden />Pedidos</ButtonLink>}
        </div>
      </header>

      {(live || seesChat) && (
        <section aria-label="Agora" className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          {live && <>
            <QueueLink href="/dashboard/pedidos" icon={<Inbox />} label="Aguardando aceite" count={live.novos}
              hint={`Atualizado às ${formatTime(now, tz)}`} urgent={live.novos > 0} />
            <QueueLink href="/dashboard/pedidos?fila=preparo" icon={<ChefHat />} label="Em preparo" count={data.preparing} hint="Ver preparo" />
            <QueueLink href="/dashboard/pedidos?fila=saida" icon={<Bike />} label="Saiu para entrega" count={data.leaving} hint="Ver saídas" />
          </>}
          {seesChat && <QueueLink href="/dashboard/atendimento?fila=humano" icon={<MessageCircle />} label="WhatsApp" count={human} hint="Esperando a equipe" />}
        </section>
      )}

      {/* 2. Exceções acionáveis */}
      {notices.length > 0 && (
        <section aria-label="Avisos" data-testid="avisos" className="space-y-2">
          {shownNotices.map(n => <NoticeRow key={n.key} n={n} />)}
          {moreNotices.length > 0 && (
            <details className="group">
              <summary className="cursor-pointer list-none text-sm font-medium text-brand-700 underline dark:text-brand-100">Ver avisos ({moreNotices.length} a mais)</summary>
              <div className="mt-2 space-y-2">{moreNotices.map(n => <NoticeRow key={n.key} n={n} />)}</div>
            </details>
          )}
        </section>
      )}

      {/* 3. Métricas (mesma regra dos Relatórios) */}
      {overview && live && (
        <section aria-labelledby="metricas">
          <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="metricas" className="font-semibold">Vendas · {OVERVIEW_PERIODS[period].toLowerCase()}</h2>
            <nav aria-label="Período" className="order-last inline-flex w-full rounded-xl bg-stone-100 p-1 sm:order-none sm:w-auto dark:bg-stone-900">
              {(Object.keys(OVERVIEW_PERIODS) as OverviewPeriod[]).map(p => (
                <Link key={p} href={p === 'hoje' ? '/dashboard' : `/dashboard?periodo=${p}`} aria-current={p === period ? 'page' : undefined} scroll={false}
                  className={cn('nav-motion flex-1 rounded-lg px-3 py-1.5 text-center text-sm font-medium sm:flex-none', p === period ? 'bg-white shadow-sm dark:bg-stone-700' : 'text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-white')}>
                  {OVERVIEW_PERIODS[p]}
                </Link>
              ))}
            </nav>
            {can(access, 'relatorios.exportar') && <a href={`/dashboard/relatorios?periodo=${period}`} className="text-sm font-medium text-brand-700 underline dark:text-brand-100">Ver relatório</a>}
          </div>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 max-sm:[&>div:first-child]:col-span-2" data-testid="vendas-hoje">
            <Metric label="Vendas" value={<Valor cents={overview.current.revenueCents} />}
              hint={pct === null ? (overview.previous ? 'Sem vendas no período anterior para comparar' : 'Sem histórico para comparar') : `${pct > 0 ? '+' : ''}${pct}% em relação a ${prevLabel}`} />
            <Metric label="Pedidos" value={String(overview.current.orders)} hint="Sem teste, cancelados e comandas abertas" />
            <Metric label="Ticket médio" value={overview.current.orders ? <Valor cents={overview.current.averageCents} /> : '—'} hint="Vendas ÷ pedidos" />
          </dl>
        </section>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 lg:col-span-2">
          {/* 4. Histórico de vendas */}
          {overview && (
            <Card>
              <h2 className="font-semibold">{overview.granularity === 'hora' ? 'Vendas por hora hoje' : `Vendas por dia · ${OVERVIEW_PERIODS[period]}`}</h2>
              {overview.current.orders === 0 ? (
                <p className="mt-3 text-sm text-stone-600 dark:text-stone-400" data-testid="sem-vendas">
                  {live?.ultimo === 0 ? 'Ainda não chegou nenhum pedido. Compartilhe o link do cardápio com seus clientes.' : 'Nenhuma venda neste período.'}
                </p>
              ) : (
                <>
                  <Bars testId="grafico-vendas" label={`Vendas ${overview.granularity === 'hora' ? 'por hora' : 'por dia'}`}
                    data={overview.series.map(s => ({ key: s.key, short: s.label, value: s.revenueCents, tip: `${s.label}: ${formatCents(s.revenueCents)} em ${s.orders} ${s.orders === 1 ? 'pedido' : 'pedidos'}${s.partial ? ' (até agora)' : ''}` }))} />
                  <details className="mt-3 text-sm">
                    <summary className="cursor-pointer font-medium text-brand-700 underline dark:text-brand-100">Ver em tabela</summary>
                    <table className="mt-2 w-full text-left tabular-nums">
                      <thead><tr className="text-stone-600 dark:text-stone-400"><th scope="col" className="py-1 font-medium">{overview.granularity === 'hora' ? 'Hora' : 'Dia'}</th><th scope="col" className="py-1 text-right font-medium">Pedidos</th><th scope="col" className="py-1 text-right font-medium">Vendas</th></tr></thead>
                      <tbody>{overview.series.filter(s => s.orders > 0).map(s => (
                        <tr key={s.key} className="border-t border-stone-200 dark:border-stone-800"><td className="py-1">{s.label}{s.partial ? ' (até agora)' : ''}</td><td className="py-1 text-right">{s.orders}</td><td className="py-1 text-right">{formatCents(s.revenueCents)}</td></tr>
                      ))}</tbody>
                    </table>
                  </details>
                </>
              )}
            </Card>
          )}

          {/* 5. Fila recente */}
          {seesOrders && (
            <Card>
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="font-semibold">Últimos pedidos</h2>
                <a href="/dashboard/pedidos" className="text-sm font-medium text-brand-700 underline dark:text-brand-100">Ver todos</a>
              </div>
              {recent.length === 0 ? <p className="mt-3 text-sm text-stone-600 dark:text-stone-400">Nenhum pedido ainda.</p> : (
                <ul className="mt-2 divide-y divide-stone-200 dark:divide-stone-800" data-testid="ultimos-pedidos">
                  {recent.map(o => (
                    <li key={o.id}>
                      <a href={`/dashboard/pedidos/${o.id}`} className="nav-motion -mx-2 flex items-center gap-3 rounded-lg px-2 py-2.5 hover:bg-stone-50 focus-visible:bg-stone-50 dark:hover:bg-stone-800/60 dark:focus-visible:bg-stone-800/60">
                        <span className="w-12 shrink-0 font-semibold tabular-nums">#{o.number}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">{o.customerName || 'Cliente'}</span>
                          <span className="block text-xs text-stone-600 dark:text-stone-400">{formatTime(new Date(o.createdAt), tz)} · {CHANNEL_SHORT[o.channel]}{o.channel === 'online' ? ` · ${o.fulfillment === 'entrega' ? 'Entrega' : 'Retirada'}` : ''}</span>
                        </span>
                        <span className="hidden text-sm tabular-nums sm:block">{formatCents(o.totalCents)}</span>
                        {o.isTest ? <Badge>Teste</Badge> : o.tabOpen ? <Badge>Comanda aberta</Badge> : <Badge tone={statusTone(o.status as OrderStatus)}>{ORDER_STATUS[o.status as OrderStatus] ?? o.status}</Badge>}
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}
        </div>

        <div className="min-w-0 space-y-6">
          {/* 6. Atalhos por permissão */}
          {shortcuts.length > 0 && (
            <Card>
              <h2 className="font-semibold">Atalhos</h2>
              <ul className="mt-3 grid grid-cols-2 gap-2" data-testid="atalhos">
                {shortcuts.map(s => (
                  <li key={s.href}>
                    <a href={s.href} className="nav-motion flex h-full min-h-12 items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium ring-1 ring-stone-200 hover:bg-stone-50 hover:ring-stone-300 dark:ring-stone-800 dark:hover:bg-stone-800/60 dark:hover:ring-stone-700">
                      <s.icon className="size-4 shrink-0 text-brand-600 dark:text-neon" aria-hidden />{s.label}
                    </a>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {can(access, 'pedidos.atualizar_status') && (
            <Card>
              <h2 className="font-semibold">Receber pedidos</h2>
              <div className="mt-2"><PauseControl paused={st.state.state === 'pausada'} label="Cozinha cheia? Pause os pedidos por um tempo." /></div>
            </Card>
          )}

          <Card id="compartilhar" className="scroll-mt-24">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <h2 className="font-semibold">Compartilhar cardápio</h2>
              {store.is_published ? <Badge tone="success">Publicado</Badge> : <Badge tone="warning">Não publicado</Badge>}
            </div>
            <div className="mt-3"><ShareTools url={url} name={store.name} /></div>
            {!hasShort && <p className="mt-3 text-sm text-stone-600 dark:text-stone-400">Link curto: <a href={`${origin}/${store.slug}`} target="_blank" className="font-medium text-brand-700 underline dark:text-brand-100">{origin.replace(/^https?:\/\//, '')}/{store.slug}</a></p>}
            <div className="mt-4 flex flex-wrap items-start gap-3 border-t border-stone-200 pt-4 dark:border-stone-800">
              {canPublish && <PublishToggle storeId={store.id} published={store.is_published} />}
              <a href={`/loja/${store.slug}?previa=1`} target="_blank" className="inline-flex h-9 items-center gap-1 text-sm text-brand-700 underline dark:text-brand-100">Ver prévia <ExternalLink className="size-3.5" aria-hidden /></a>
              <a href="/imprimir/cartaz" target="_blank" className="inline-flex h-9 items-center text-sm text-brand-700 underline dark:text-brand-100">Imprimir cartaz com QR Code</a>
              {can(access, 'loja.configurar') && <a href="/dashboard/configuracoes#logo-capa" className="inline-flex h-9 items-center text-sm text-brand-700 underline dark:text-brand-100">Trocar logo e capa</a>}
            </div>
          </Card>

          {/* Primeiros passos: aberto até concluir; depois vira uma linha recolhida. */}
          <Card>
            <details open={!setupDone}>
              <summary className="flex cursor-pointer list-none items-baseline justify-between gap-2">
                <h2 className="font-semibold">{setupDone ? 'Loja pronta para vender' : 'Primeiros passos'}</h2>
                <span className="text-sm font-semibold tabular-nums" data-testid="progresso">{checklist.percent}%</span>
              </summary>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-stone-200 dark:bg-stone-800" role="progressbar" aria-label="Loja pronta para vender" aria-valuemin={0} aria-valuemax={100} aria-valuenow={checklist.percent}>
                <div className="h-full rounded-full bg-emerald-600" style={{ width: `${checklist.percent}%` }} />
              </div>
              <ol className="mt-3 space-y-2 text-sm" data-testid="primeiros-passos">
                {emailStep && <Step done={user.emailVerified} label="E-mail confirmado" />}
                {checklist.steps.map(s => <Step key={s.key} done={s.done} label={s.label} href={s.href} />)}
              </ol>
            </details>
          </Card>

          {/* Plano: só uma linha. O detalhe fica em Plano e cobrança. */}
          {phase === 'cortesia' && <p className="text-sm text-emerald-700 dark:text-emerald-400" data-testid="plano-resumo">Seu estabelecimento está isento (cortesia).</p>}
          {phase === 'teste' && billing?.trialEndsAt && (
            <p className="text-sm text-stone-600 dark:text-stone-400" data-testid="plano-resumo">
              {monthlyPlan(billing.planCode)?.name ?? 'NextMenu'} · teste grátis: faltam {trialDaysLeft(billing.trialEndsAt, now)} dia(s), até {formatDateBr(billing.trialEndsAt)}.{' '}
              {can(access, 'assinatura.gerenciar') && <a href="/dashboard/cobranca" className="font-medium text-brand-700 underline dark:text-brand-100">Plano e cobrança</a>}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function NoticeRow({ n }: { n: Notice }) {
  const tone = {
    danger: 'bg-red-50 text-red-950 ring-red-200 dark:bg-red-950/40 dark:text-red-100 dark:ring-red-900',
    warning: 'bg-amber-50 text-amber-950 ring-amber-200 dark:bg-amber-950/30 dark:text-amber-100 dark:ring-amber-900',
    info: 'bg-sky-50 text-sky-950 ring-sky-200 dark:bg-sky-950/30 dark:text-sky-100 dark:ring-sky-900',
  }[n.tone];
  return (
    <a href={n.href} data-testid={n.testId} role={n.tone === 'danger' ? 'alert' : undefined}
      className={cn('nav-motion group flex items-center gap-3 rounded-xl px-4 py-3 text-sm ring-1 hover:brightness-[0.97] dark:hover:brightness-110', tone)}>
      <AlertTriangle className="size-4 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1 font-medium">{n.text}</span>
      <span className="inline-flex shrink-0 items-center gap-1 font-semibold underline-offset-2 group-hover:underline">{n.cta}<ArrowRight className="size-4" aria-hidden /></span>
    </a>
  );
}

function QueueLink({ href, icon, label, count, hint, urgent }: {
  href: string; icon: React.ReactNode; label: string; count: number | null; hint: string; urgent?: boolean;
}) {
  return (
    <Link href={href} className={cn('fila-link flex min-w-0 flex-col gap-2 rounded-2xl border bg-white p-3 sm:p-5 dark:bg-graphite',
      urgent ? 'fila-urgente border-brand-500 dark:border-neon' : 'border-stone-200 dark:border-stone-800')}>
      <span className="flex items-center gap-2 text-sm font-semibold [&>svg]:size-5 [&>svg]:shrink-0">{icon}{label}</span>
      <strong className="mt-auto text-3xl tracking-tight tabular-nums sm:text-4xl">
        {count === null ? '—' : <RollingNumber value={String(count)} />}
      </strong>
      <span className="flex items-center justify-between gap-1 text-xs text-stone-600 dark:text-stone-300">
        {count === null ? 'Lista parcial' : hint}<ArrowRight aria-hidden className="size-4 shrink-0" />
      </span>
    </Link>
  );
}

function Metric({ label, value, hint }: { label: string; value: React.ReactNode; hint: string }) {
  return (
    <div className="min-w-0 rounded-2xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-graphite">
      <dt className="text-sm text-stone-600 dark:text-stone-400">{label}</dt>
      <dd className="mt-1 break-words text-xl font-bold tabular-nums sm:text-2xl">{typeof value === 'string' ? <RollingNumber value={value} /> : value}</dd>
      <dd className="mt-1 text-xs text-stone-600 dark:text-stone-400">{hint}</dd>
    </div>
  );
}

function Step({ done, label, href }: { done: boolean; label: string; href?: string }) {
  return (
    <li className="flex items-center gap-2">
      <span aria-hidden className={`grid size-5 place-items-center rounded-full text-xs ${done ? 'bg-emerald-600 text-white' : 'ring-1 ring-stone-300 dark:ring-stone-700'}`}>{done ? '✓' : ''}</span>
      {href && !done ? <a href={href} className="text-brand-700 underline dark:text-brand-100">{label}</a> : <span className={done ? 'text-stone-500 line-through dark:text-stone-300' : ''}>{label}</span>}
      <span className="sr-only">{done ? '(concluído)' : '(pendente)'}</span>
    </li>
  );
}
