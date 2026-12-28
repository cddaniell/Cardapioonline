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
import { ReleaseForm, StaffReplyForm, TakeConversationForm } from '../whatsapp/ui';

export const metadata: Metadata = { title: 'Atendimento' };
export const dynamic = 'force-dynamic';
const formatTime = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short',
});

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

  return <>{header}
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(16rem,1fr)_minmax(0,2fr)]">
      <Card className="space-y-4">
        <form className="space-y-3" action="/dashboard/atendimento">
          <label htmlFor="busca-atendimento" className="block text-sm font-medium">Nome ou número</label>
          <input id="busca-atendimento" name="q" defaultValue={query} maxLength={80} className="w-full rounded-lg border border-stone-400 bg-transparent px-3 py-2" />
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="fila" value="humano" defaultChecked={waiting} /> Fila humana</label>
            <Button type="submit">Buscar</Button>
          </div>
        </form>
        {list.length === 0 ? <p className="text-sm text-stone-600 dark:text-stone-300">Nenhuma conversa encontrada.</p> :
          <ul className="divide-y divide-stone-200 dark:divide-stone-800" aria-label="Conversas">
            {list.map(item => <li key={item.id}>
              <Link href={href(item.id)} aria-current={id === item.id ? 'page' : undefined} className="block rounded-lg px-2 py-3 hover:bg-stone-100 aria-[current=page]:bg-stone-100 dark:hover:bg-stone-800 dark:aria-[current=page]:bg-stone-800">
                <span className="block truncate font-medium">{item.name || `+${item.waId}`}</span>
                {item.lastText && <span className="block truncate text-sm">{BUTTONS.find(button => button.id === item.lastText)?.title ?? item.lastText}</span>}
                {item.humanUntil && item.humanUntil > new Date() && <Badge tone="warning">Fila humana</Badge>}
              </Link>
            </li>)}
          </ul>}
      </Card>
      {thread ? <Card className="min-w-0 space-y-5">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div><h2 className="break-words text-lg font-semibold">{thread.conversation.profile_name || 'Conversa'}</h2>
            <p className="text-sm">+{thread.conversation.wa_id}</p></div>
          {thread.conversation.human_until && thread.conversation.human_until > new Date() ? <ReleaseForm id={thread.conversation.id} /> : <TakeConversationForm id={thread.conversation.id} />}
        </header>
        <nav aria-label="Histórico da conversa" className="flex flex-wrap gap-4 text-sm">
          {thread.hasOlder && page < 500 && <Link className="underline" href={href(thread.conversation.id, page + 1)}>Mensagens anteriores</Link>}
          {page > 1 && <Link className="underline" href={href(thread.conversation.id, page - 1)}>Mensagens mais recentes</Link>}
        </nav>
        {thread.messages.length === 0 && <p className="text-sm">Nenhuma mensagem disponível nesta página.</p>}
        <ol className="space-y-3">
          {thread.messages.map(message => <li key={message.id} className={`w-fit max-w-[92%] rounded-xl p-3 ${message.direction === 'recebida' ? 'bg-stone-100 dark:bg-stone-800' : 'ml-auto bg-emerald-50 dark:bg-emerald-950'}`}>
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-stone-600 dark:text-stone-300">
              <span>{message.direction === 'recebida' ? 'Cliente' : message.by_staff ? 'Equipe' : message.by_ai ? 'IA' : 'Robô'}</span>
              <time dateTime={message.created_at.toISOString()}>{formatTime.format(message.created_at)}</time>
            </div>
            <p className="whitespace-pre-wrap break-words text-sm">{BUTTONS.find(button => button.id === message.body)?.title ?? message.body}</p>
          </li>)}
        </ol>
        {page === 1 && <StaffReplyForm id={thread.conversation.id} open={!!thread.conversation.last_in_at && thread.conversation.last_in_at.getTime() > Date.now() - REPLY_WINDOW_HOURS * 3_600_000} />}
      </Card> : <EmptyState title={id ? 'Conversa indisponível.' : 'Selecione uma conversa.'} />}
    </div>
  </>;
}
