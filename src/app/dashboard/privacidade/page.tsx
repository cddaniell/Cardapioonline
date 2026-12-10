import type { Metadata } from 'next';
import { MessageCircle } from 'lucide-react';
import { Badge, Card, EmptyState, PageHeader } from '@/components/ui/card';
import { requireTenant } from '@/server/auth/next';
import { can } from '@/server/authz/access';
import { withTenant } from '@/server/db';
import { currentStore } from '@/server/menu/service';
import { listPrivacyRequests } from '@/server/privacy/requests';
import { daysLeft, PRIVACY_DEADLINE_DAYS, PRIVACY_KIND, PRIVACY_STATUS } from '@/lib/privacy';
import { formatPhone, whatsappLink } from '@/lib/text';
import { formatCents } from '@/lib/money';
import { RefuseForm, ResolveForm } from './ui';

export const metadata: Metadata = { title: 'Privacidade (LGPD)' };
export const dynamic = 'force-dynamic';

const day = (d: Date) => d.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });

export default async function PrivacyRequestsPage() {
  const { access } = await requireTenant();
  if (!can(access, 'loja.configurar')) {
    return <><PageHeader title="Privacidade (LGPD)" /><EmptyState title="Seu papel não permite ver estas solicitações.">Peça ao responsável pelo estabelecimento.</EmptyState></>;
  }
  const { store, rows } = await withTenant(access.tenantId, async tx => {
    const store = await currentStore(tx);
    return { store, rows: await listPrivacyRequests(tx, store.id) };
  });
  const now = new Date();
  return (
    <>
      <PageHeader title="Privacidade (LGPD)" description={`Clientes podem pedir para ver ou apagar os dados dos pedidos. Responda em até ${PRIVACY_DEADLINE_DAYS} dias.`} />
      <Card className="mb-6 text-sm">
        <p>O cliente faz o pedido em <a href={`/loja/${store.slug}/privacidade`} target="_blank" className="font-medium underline">/loja/{store.slug}/privacidade</a> (o link fica no fim do seu cardápio).</p>
        <p className="mt-1 text-stone-600 dark:text-stone-400">Antes de atender, fale com a pessoa pelo WhatsApp do telefone informado para ter certeza de que é ela. Ao apagar, nome, telefone, endereço e observações saem dos pedidos; valores e itens ficam para as suas contas.</p>
      </Card>
      {rows.length === 0 ? <EmptyState title="Nenhuma solicitação até agora." /> : (
        <ul className="space-y-4" data-testid="lista-privacidade">
          {rows.map(r => {
            const left = daysLeft(r.deadline, now);
            return (
              <li key={r.id}>
                <Card className="space-y-3" data-testid={`privacidade-${r.protocol}`}>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-lg font-semibold">{PRIVACY_KIND[r.kind]}</h2>
                    <Badge tone={r.status === 'pendente' ? 'warning' : r.status === 'atendido' ? 'success' : 'neutral'}>{PRIVACY_STATUS[r.status]}</Badge>
                    <span className="font-mono text-sm text-stone-500">Protocolo {r.protocol}</span>
                  </div>
                  <p className="text-sm text-stone-600 dark:text-stone-400">Recebido em {day(r.createdAt)}
                    {r.status === 'pendente' && <> · <strong className={left < 0 ? 'text-red-700' : left <= 3 ? 'text-amber-800' : ''}>{left < 0 ? `prazo vencido há ${-left} ${-left === 1 ? 'dia' : 'dias'}` : left === 0 ? 'prazo termina hoje' : `faltam ${left} ${left === 1 ? 'dia' : 'dias'} (até ${day(r.deadline)})`}</strong></>}
                  </p>
                  {r.status === 'pendente' ? (
                    <>
                      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                        <dt className="text-stone-500">Nome</dt><dd>{r.customerName}</dd>
                        <dt className="text-stone-500">Telefone</dt><dd>{formatPhone(r.customerPhone)}</dd>
                        {r.message && <><dt className="text-stone-500">Mensagem</dt><dd className="whitespace-pre-wrap">{r.message}</dd></>}
                        {r.summary && <><dt className="text-stone-500">Pedidos</dt><dd data-testid="resumo-dados">{r.summary.orders === 0 ? 'Nenhum pedido com este telefone.' : `${r.summary.orders} ${r.summary.orders === 1 ? 'pedido' : 'pedidos'}, de ${day(r.summary.first!)} a ${day(r.summary.last!)}, total ${formatCents(r.summary.totalCents)}`}{r.summary.open > 0 && ` · ${r.summary.open} em andamento`}</dd></>}
                      </dl>
                      <a href={whatsappLink(r.customerPhone, `Olá, ${r.customerName}! Aqui é da loja. Recebemos seu pedido sobre seus dados (protocolo ${r.protocol}). Pode confirmar que foi você?`)}
                        target="_blank" rel="noopener noreferrer" className="inline-flex h-11 items-center gap-2 rounded-lg px-4 font-medium ring-1 ring-stone-300 dark:ring-stone-700">
                        <MessageCircle className="size-5" aria-hidden />Falar pelo WhatsApp
                      </a>
                      <ResolveForm id={r.id} kind={r.kind} />
                      <RefuseForm id={r.id} />
                    </>
                  ) : (
                    <p className="text-sm">
                      {r.status === 'atendido' ? 'Atendido' : 'Recusado'} em {day(r.resolvedAt!)}{r.resolvedBy ? ` por ${r.resolvedBy}` : ''}.
                      {r.kind === 'exclusao' && r.status === 'atendido' && ` Dados apagados de ${r.ordersAffected ?? 0} ${r.ordersAffected === 1 ? 'pedido' : 'pedidos'}.`}
                      {r.resolution && <span className="block text-stone-600 dark:text-stone-400">{r.status === 'recusado' ? 'Motivo: ' : 'Anotação: '}{r.resolution}</span>}
                    </p>
                  )}
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
