import type { Metadata } from 'next';
import Link from 'next/link';
import { z } from 'zod';
import { Badge, Card, EmptyState, PageHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { requireTenant } from '@/server/auth/next';
import { can } from '@/server/authz/access';
import { hasFeature } from '@/server/authz/entitlements';
import { withTenant } from '@/server/db';
import { currentStore } from '@/server/menu/service';
import { REPLY_WINDOW_HOURS, conversationHistory, listConversations } from '@/server/whatsapp/service';
import { BUTTONS } from '@/lib/whatsapp-bot';
import { CONFIRM_BUTTONS } from '@/lib/whatsapp-order';
import { ReleaseForm, StaffReplyForm, TakeConversationForm } from '../whatsapp/ui';
import { ArrowLeft } from 'lucide-react';
import { vapidKeys } from '@/server/push/service';
import { PushToggle } from '@/components/push/push-toggle';
import { LiveRefresh, ScrollToEnd } from '@/components/push/live-refresh';

export const metadata: Metadata = { title: 'Atendimento' };
export const dynamic = 'force-dynamic';
const formatHour = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' });
const formatDay = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const phoneLabel = (waId: string) => waId.startsWith('55') && waId.length >= 12 ? `(${waId.slice(2, 4)}) ${waId.slice(4, -4)}-${waId.slice(-4)}` : `+${waId}`;


export default async function AtendimentoPage({ searchParams }: {
  searchParams: Promise<{ q?: string; fila?: string; conversa?: string; pagina?: string }>;
}) {
  const { access } = await requireTenant();
  const header = <PageHeader title="Atendimento" description="Acompanhe as conversas do WhatsApp da loja." />;
  if (!can(access, 'clientes.visualizar') || !hasFeature(access.entitlements, 'whatsapp_api')) {
    return <>{header}<EmptyState title="Atendimento indisponível para seu perfil ou plano." /></>;
  }
  const params = await searchParams;
  const query = z.string().max(80).catch('').parse(params.q).trim();
  const waiting = params.fila === 'humano';
  const id = z.uuid().safeParse(params.conversa).data;
  const page = z.coerce.number().int().min(1).max(500).catch(1).parse(params.pagina);
  const { list, thread } = await withTenant(access.tenantId, async tx => {
    const store = await currentStore(tx);
    return {
      list: await listConversations(tx, store.id, 50, { query, waiting }),
      thread: id ? await conversationHistory(tx, store.id, id, page) : null,
    };
  });
  const href = (conversation: string, number = 1) => {
    const params = new URLSearchParams({ conversa: conversation });
    if (query) params.set('q', query);
    if (waiting) params.set('fila', 'humano');
    if (number > 1) params.set('pagina', String(number));
    return '/dashboard/atendimento?' + params.toString();
  };

  const now = new Date();
  const fmtShort = (d: Date) => d.toDateString() === now.toDateString() ? formatHour.format(d) : formatDay.format(d);
  const push = vapidKeys();
  const open = !!thread?.conversation.last_in_at && thread.conversation.last_in_at.getTime() > Date.now() - REPLY_WINDOW_HOURS * 3_600_000;
  const lastId = thread?.messages.at(-1)?.id ?? '';
  const filterHref = (fila: boolean) => '/dashboard/atendimento' + (fila || query ? '?' + new URLSearchParams({ ...(query ? { q: query } : {}), ...(fila ? { fila: 'humano' } : {}) }).toString() : '');

  return <>
    {/* No celular, com uma conversa aberta, a tela vira a conversa (como no WhatsApp). */}
    <div className={thread ? 'hidden lg:block' : undefined}>{header}</div>
    <LiveRefresh />
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(16rem,1fr)_minmax(0,2fr)]">
      <Card className={`space-y-4 ${thread ? 'hidden lg:block' : ''}`}>
        {push && <PushToggle publicKey={push.publicKey} />}
        <nav aria-label="Filtro" className="flex gap-2">
          <Link href={filterHref(false)} aria-current={!waiting ? 'page' : undefined} className="min-h-11 rounded-full px-4 py-2 text-sm ring-1 ring-stone-300 aria-[current=page]:bg-stone-900 aria-[current=page]:text-white dark:ring-stone-700 dark:aria-[current=page]:bg-stone-100 dark:aria-[current=page]:text-stone-900">Todas</Link>
          <Link href={filterHref(true)} aria-current={waiting ? 'page' : undefined} className="min-h-11 rounded-full px-4 py-2 text-sm ring-1 ring-stone-300 aria-[current=page]:bg-stone-900 aria-[current=page]:text-white dark:ring-stone-700 dark:aria-[current=page]:bg-stone-100 dark:aria-[current=page]:text-stone-900">Esperando a equipe</Link>
        </nav>
        <form className="flex gap-2" action="/dashboard/atendimento" role="search">
          {waiting && <input type="hidden" name="fila" value="humano" />}
          <label htmlFor="busca-atendimento" className="sr-only">Nome ou número</label>
          <input id="busca-atendimento" name="q" defaultValue={query} maxLength={80} placeholder="Nome ou número" className="min-h-11 w-full min-w-0 rounded-lg border border-stone-400 bg-transparent px-3" />
          <Button type="submit">Buscar</Button>
        </form>
        {list.length === 0 ? <p className="text-sm text-stone-600 dark:text-stone-300">Nenhuma conversa encontrada.</p> :
          <ul className="-mx-2 divide-y divide-stone-200 dark:divide-stone-800" aria-label="Conversas">
            {list.map(item => {
              const human = !!item.humanUntil && item.humanUntil > now;
              return <li key={item.id}>
                <Link href={href(item.id)} aria-current={id === item.id ? 'page' : undefined} className="flex min-h-16 items-center gap-3 rounded-lg px-2 py-3 hover:bg-stone-100 aria-[current=page]:bg-stone-100 dark:hover:bg-stone-800 dark:aria-[current=page]:bg-stone-800">
                  <span aria-hidden className={`grid size-11 shrink-0 place-items-center rounded-full text-base font-semibold ${human ? 'bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200' : 'bg-emerald-100 text-emerald-900 dark:bg-emerald-900/40 dark:text-emerald-200'}`}>{(item.name || '#').trim().charAt(0).toUpperCase()}</span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="truncate font-medium">{item.name || phoneLabel(item.waId)}</span>
                      {item.lastInAt && <time className="shrink-0 text-xs text-stone-500 dark:text-stone-400" dateTime={item.lastInAt.toISOString()}>{fmtShort(item.lastInAt)}</time>}
                    </span>
                    <span className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm text-stone-600 dark:text-stone-300">{item.lastText ? ([...BUTTONS, ...CONFIRM_BUTTONS].find(button => button.id === item.lastText)?.title ?? item.lastText) : ' '}</span>
                      {human && <Badge tone="warning">{item.humanRequestedAt ? 'Pediu atendente' : 'Com a equipe'}</Badge>}
                    </span>
                  </span>
                </Link>
              </li>;
            })}
          </ul>}
      </Card>
      {thread ? <Card className="flex min-w-0 flex-col gap-4 max-lg:-mx-4 max-lg:rounded-none max-lg:px-3">
        <header className="sticky top-16 z-10 -mx-3 -mt-3 flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 bg-white/95 px-3 py-2 backdrop-blur dark:border-stone-800 dark:bg-stone-900/95 lg:static lg:m-0 lg:border-0 lg:bg-transparent lg:p-0">
          <div className="flex min-w-0 items-center gap-2">
            <Link href={filterHref(waiting)} className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-stone-100 dark:hover:bg-stone-800 lg:hidden" aria-label="Voltar para as conversas"><ArrowLeft className="size-5" aria-hidden /></Link>
            <div className="min-w-0"><h2 className="truncate text-lg font-semibold">{thread.conversation.profile_name || phoneLabel(thread.conversation.wa_id)}</h2>
              <p className="text-sm text-stone-600 dark:text-stone-400">{phoneLabel(thread.conversation.wa_id)}</p></div>
          </div>
          {thread.conversation.human_until && thread.conversation.human_until > now ? <ReleaseForm id={thread.conversation.id} /> : <TakeConversationForm id={thread.conversation.id} />}
        </header>
        <nav aria-label="Histórico da conversa" className="flex flex-wrap justify-center gap-4 text-sm">
          {thread.hasOlder && page < 500 && <Link className="underline" href={href(thread.conversation.id, page + 1)}>Mensagens anteriores</Link>}
          {page > 1 && <Link className="underline" href={href(thread.conversation.id, page - 1)}>Mensagens mais recentes</Link>}
        </nav>
        {thread.messages.length === 0 && <p className="text-sm">Nenhuma mensagem disponível nesta página.</p>}
        <ol className="space-y-2">
          {thread.messages.map(message => <li key={message.id} className={`w-fit max-w-[85%] rounded-2xl px-3 py-2 shadow-sm ${message.direction === 'recebida' ? 'rounded-tl-sm bg-stone-100 dark:bg-stone-800' : message.by_staff ? 'ml-auto rounded-tr-sm bg-sky-50 dark:bg-sky-950' : 'ml-auto rounded-tr-sm bg-emerald-50 dark:bg-emerald-950'}`}>
            <p className="whitespace-pre-wrap break-words">{[...BUTTONS, ...CONFIRM_BUTTONS].find(button => button.id === message.body)?.title ?? message.body}</p>
            <div className="mt-0.5 flex justify-end gap-2 text-[11px] text-stone-600 dark:text-stone-300">
              <span>{message.direction === 'recebida' ? 'Cliente' : message.by_staff ? 'Equipe' : message.by_ai ? 'IA' : 'Robô'}</span>
              <time dateTime={message.created_at.toISOString()}>{fmtShort(message.created_at)}</time>
            </div>
          </li>)}
        </ol>
        {page === 1 && <ScrollToEnd marker={lastId} />}
        {page === 1 && <div className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] -mx-3 -mb-3 border-t border-stone-200 bg-white/95 px-3 py-3 backdrop-blur dark:border-stone-800 dark:bg-stone-900/95 lg:static lg:m-0 lg:border-0 lg:bg-transparent lg:p-0">
          <StaffReplyForm id={thread.conversation.id} open={open} />
        </div>}
      </Card> : <div className="hidden lg:block"><EmptyState title={id ? 'Conversa indisponível.' : 'Selecione uma conversa.'} /></div>}
    </div>
  </>;
}
