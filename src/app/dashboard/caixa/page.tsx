import type { Metadata } from 'next';
import Link from 'next/link';
import { Badge, Card, EmptyState, PageHeader } from '@/components/ui/card';
import { requireTenant } from '@/server/auth/next';
import { can } from '@/server/authz/access';
import { hasFeature } from '@/server/authz/entitlements';
import { withTenant } from '@/server/db';
import { storeForOrders } from '@/server/orders/admin';
import * as cash from '@/server/cash/service';
import { formatCents } from '@/lib/money';
import { formatTime } from '@/lib/hours';
import { CloseCashForm, MovementForm, OpenCashForm } from './ui';

export const metadata: Metadata = { title: 'Caixa' };
export const dynamic = 'force-dynamic';

const when = (d: Date, tz: string) => `${d.toLocaleDateString('pt-BR', { timeZone: tz })} ${formatTime(d, tz)}`;

export default async function CashPage({ searchParams }: { searchParams: Promise<{ ver?: string }> }) {
  const { access } = await requireTenant();
  if (!can(access, 'caixa.operar') && !can(access, 'caixa.fechar')) {
    return <><PageHeader title="Caixa" /><EmptyState title="Seu papel não permite usar o caixa.">Peça acesso ao responsável pelo estabelecimento.</EmptyState></>;
  }
  if (!hasFeature(access.entitlements, 'pdv')) {
    return <><PageHeader title="Caixa" /><EmptyState title="O caixa não está liberado para o seu estabelecimento.">Fale com o suporte para liberar.</EmptyState></>;
  }
  const ver = (await searchParams).ver;
  const canClose = can(access, 'caixa.fechar');
  const { tz, open, closed, detail } = await withTenant(access.tenantId, async tx => {
    const store = await storeForOrders(tx);
    const detail = ver && /^[0-9a-f-]{36}$/.test(ver) && canClose ? await cash.getSession(tx, store.id, ver) : null;
    return { tz: store.timezone, open: await cash.currentSession(tx, store.id), closed: canClose ? await cash.listClosed(tx, store.id) : [], detail };
  });

  return (
    <>
      <PageHeader title="Caixa" description="Abra o caixa com o troco, registre sangrias e suprimentos e feche contando o dinheiro." />
      <div className="grid gap-6 lg:grid-cols-2">
        {!open ? (
          <Card className="space-y-3">
            <h2 className="text-lg font-semibold">Caixa fechado</h2>
            <p className="text-stone-600 dark:text-stone-400">Abra o caixa no começo do expediente. As vendas em dinheiro concluídas com o caixa aberto entram na conta da gaveta.</p>
            <OpenCashForm />
          </Card>
        ) : (
          <>
            <Card className="space-y-3" data-testid="caixa-aberto">
              <div className="flex items-center gap-2"><h2 className="text-lg font-semibold">Caixa aberto</h2><Badge tone="success">Aberto</Badge></div>
              <p className="text-sm text-stone-600 dark:text-stone-400">Desde {when(open.openedAt, tz)}{open.openedBy ? ` por ${open.openedBy}` : ''}.</p>
              <Summary s={open.summary} showExpected={canClose} />
              <Moves list={open.movements} tz={tz} />
            </Card>
            <div className="space-y-6">
              <Card className="space-y-3"><h2 className="text-lg font-semibold">Sangria (tirar dinheiro)</h2><MovementForm sessionId={open.id} kind="sangria" /></Card>
              <Card className="space-y-3"><h2 className="text-lg font-semibold">Suprimento (pôr dinheiro)</h2><MovementForm sessionId={open.id} kind="suprimento" /></Card>
              {canClose
                ? <Card className="space-y-3"><h2 className="text-lg font-semibold">Fechar caixa</h2><CloseCashForm sessionId={open.id} /></Card>
                : <p className="text-sm text-stone-600 dark:text-stone-400">O fechamento é feito pelo gerente ou pelo dono.</p>}
            </div>
          </>
        )}
      </div>

      {canClose && (
        <Card className="mt-6">
          <h2 className="text-lg font-semibold">Caixas fechados</h2>
          {closed.length === 0 ? <p className="mt-2 text-stone-600 dark:text-stone-300">Nenhum ainda.</p> : (
            <div className="mt-2 overflow-x-auto">
              <table className="w-full text-sm" data-testid="caixas-fechados">
                <thead><tr className="text-left text-stone-500 dark:text-stone-300"><th className="py-2 pr-3 font-medium">Fechado em</th><th className="pr-3 font-medium">Esperado</th><th className="pr-3 font-medium">Contado</th><th className="pr-3 font-medium">Diferença</th><th /></tr></thead>
                <tbody className="divide-y divide-stone-200 dark:divide-stone-800">
                  {closed.map(c => (
                    <tr key={c.id}>
                      <td className="py-2 pr-3">{when(c.closedAt, tz)}{c.closedBy ? ` · ${c.closedBy}` : ''}</td>
                      <td className="pr-3 tabular-nums">{formatCents(c.expectedCents)}</td>
                      <td className="pr-3 tabular-nums">{formatCents(c.countedCents)}</td>
                      <td className="pr-3"><Diff cents={c.differenceCents} /></td>
                      <td><Link href={`/dashboard/caixa?ver=${c.id}`} className="font-medium text-brand-700 underline dark:text-brand-100">Ver</Link></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {detail && detail.closedAt && (
        <Card className="mt-6 space-y-3" data-testid="detalhe-caixa">
          <h2 className="text-lg font-semibold">Caixa de {when(detail.openedAt, tz)} a {when(detail.closedAt, tz)}</h2>
          <Summary s={detail.summary} showExpected />
          <p>Contado: <strong>{formatCents(detail.countedCents!)}</strong> · <Diff cents={detail.differenceCents!} /></p>
          {detail.closeNote && <p className="text-stone-700 dark:text-stone-300">Observação: {detail.closeNote}</p>}
          <Moves list={detail.movements} tz={tz} />
        </Card>
      )}
    </>
  );
}

function Diff({ cents }: { cents: number }) {
  if (cents === 0) return <Badge tone="success">Bateu</Badge>;
  return <Badge tone="danger">{cents > 0 ? 'Sobra' : 'Falta'} {formatCents(Math.abs(cents))}</Badge>;
}

function Summary({ s, showExpected }: { s: cash.CashSummary; showExpected: boolean }) {
  const row = (l: string, v: string, testId?: string) => <p className="flex justify-between gap-3" data-testid={testId}><span>{l}</span><span className="tabular-nums">{v}</span></p>;
  return (
    <div className="space-y-1 rounded-lg bg-stone-50 p-3 dark:bg-stone-950">
      {row('Fundo de troco', formatCents(s.openingCents))}
      {row('Vendas em dinheiro', formatCents(s.sales.dinheiro))}
      {row('Suprimentos', `+ ${formatCents(s.suppliesCents)}`)}
      {row('Sangrias', `− ${formatCents(s.withdrawalsCents)}`)}
      {showExpected && <p className="flex justify-between border-t border-stone-200 pt-1 text-lg font-bold dark:border-stone-800"><span>Dinheiro esperado na gaveta</span><span className="tabular-nums" data-testid="esperado">{formatCents(s.expectedCents)}</span></p>}
      <p className="pt-2 text-sm text-stone-600 dark:text-stone-400">Outras formas no período ({s.sales.count} {s.sales.count === 1 ? 'pedido concluído' : 'pedidos concluídos'}): cartão {formatCents(s.sales.cartao)} · Pix na loja {formatCents(s.sales.pix)} · Pix online {formatCents(s.sales.pixOnline)}.</p>
    </div>
  );
}

function Moves({ list, tz }: { list: cash.CashSession['movements']; tz: string }) {
  if (!list.length) return null;
  return (
    <ul className="space-y-1 text-sm" data-testid="movimentos-caixa">
      {list.map(m => (
        <li key={m.id}><span className="tabular-nums text-stone-500 dark:text-stone-300">{formatTime(m.at, tz)}</span> <strong>{m.kind === 'sangria' ? 'Sangria' : 'Suprimento'} {formatCents(m.amountCents)}</strong> — {m.reason}{m.by ? ` (${m.by})` : ''}</li>
      ))}
    </ul>
  );
}
