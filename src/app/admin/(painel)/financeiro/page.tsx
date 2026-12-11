import type { Metadata } from 'next';
import Link from 'next/link';
import { Card, PageHeader, Stat } from '@/components/ui/card';
import { withPlatform } from '@/server/db';
import { requirePlatformAdmin } from '@/server/auth/next';
import { revenueByMonth } from '@/server/admin/data';
import { billingMetrics } from '@/server/billing/fees';
import { formatCents } from '@/lib/money';
import { monthLabel } from '@/lib/billing';

export const metadata: Metadata = { title: 'Financeiro da plataforma' };
export const dynamic = 'force-dynamic';

export default async function Finance() {
  await requirePlatformAdmin(['superadmin', 'suporte']);
  const [rows, b] = await withPlatform(async tx => [await revenueByMonth(tx, 12), await billingMetrics(tx)] as const);
  const n = (v: string) => Number(v);
  const year = rows.reduce((a, r) => ({ taxas: a.taxas + n(r.taxas), recebido: a.recebido + n(r.recebido) + n(r.retido), vendas: a.vendas + n(r.vendas) }), { taxas: 0, recebido: 0, vendas: 0 });
  return (
    <>
      <PageHeader title="Financeiro da plataforma" description="Quanto as lojas venderam, quanto a plataforma ganhou em taxas e quanto já entrou. Valores dos últimos 12 meses." />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Taxas (12 meses)" value={formatCents(year.taxas)} />
        <Stat label="Recebido (12 meses)" value={formatCents(year.recebido)} hint="faturas pagas + taxa retida no Pix" />
        <Stat label="Em aberto agora" value={formatCents(b.openCents)} />
        <Stat label="Vencido" value={formatCents(b.overdueCents)} hint={`${b.overdueCount} fatura(s)`} />
      </div>
      <Card className="mt-6 overflow-x-auto p-0">
        <table className="w-full min-w-[40rem] text-left text-sm" data-testid="financeiro-meses">
          <thead className="border-b border-stone-200 text-xs uppercase text-stone-500 dark:border-stone-800">
            <tr><th className="px-4 py-3">Mês</th><th className="px-4 py-3 text-right">Pedidos com taxa</th><th className="px-4 py-3 text-right">Vendas das lojas</th><th className="px-4 py-3 text-right">Taxas</th><th className="px-4 py-3 text-right">Retido no Pix</th><th className="px-4 py-3 text-right">Faturado</th><th className="px-4 py-3 text-right">Recebido</th><th className="px-4 py-3 text-right">Em aberto</th></tr>
          </thead>
          <tbody className="divide-y divide-stone-100 tabular-nums dark:divide-stone-800">
            {rows.map(r => (
              <tr key={r.month}>
                <td className="px-4 py-2 font-medium">{monthLabel(`${r.month}-01`)}</td>
                <td className="px-4 py-2 text-right">{r.pedidos}</td>
                <td className="px-4 py-2 text-right">{formatCents(n(r.vendas))}</td>
                <td className="px-4 py-2 text-right font-semibold">{formatCents(n(r.taxas))}</td>
                <td className="px-4 py-2 text-right">{formatCents(n(r.retido))}</td>
                <td className="px-4 py-2 text-right">{formatCents(n(r.faturado))}</td>
                <td className="px-4 py-2 text-right text-emerald-700 dark:text-emerald-400">{formatCents(n(r.recebido))}</td>
                <td className="px-4 py-2 text-right">{formatCents(n(r.em_aberto))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <p className="mt-3 text-sm text-stone-600 dark:text-stone-400">Taxas do mês corrente só viram fatura no fechamento. Para fechar o mês e registrar pagamentos, use <Link href="/admin/faturas" className="underline">Faturas de taxas</Link>.</p>
    </>
  );
}
