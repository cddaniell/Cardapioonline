import type { Metadata } from 'next';
import { Card, EmptyState, PageHeader, Stat } from '@/components/ui/card';
import { withPlatform } from '@/server/db';
import { requirePlatformAdmin } from '@/server/auth/next';
import { activationFunnel, STALL_LABEL, stalledStores } from '@/server/activation/service';
import { privacyOverview } from '@/server/privacy/requests';
import { formatPhone, whatsappLink } from '@/lib/text';

export const metadata: Metadata = { title: 'Ativação das lojas' };
export const dynamic = 'force-dynamic';

const day = (d: Date) => d.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
const pct = (a: number, b: number) => (b ? `${Math.round((100 * a) / b)}% do passo anterior` : undefined);

/** Onde as lojas param entre o cadastro e as vendas. Pedido de teste e loja de demonstração não contam. */
export default async function ActivationPage() {
  await requirePlatformAdmin(['superadmin', 'suporte']);
  const [f, rows, pv] = await withPlatform(async tx => [await activationFunnel(tx), await stalledStores(tx), await privacyOverview(tx)] as const);
  return (
    <>
      <PageHeader title="Ativação das lojas" description="Do cadastro até a loja vender. Pedidos de teste e lojas de demonstração ficam de fora." />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5" data-testid="funil">
        <Stat label="Cadastradas" value={f.registered} />
        <Stat label="Com produto" value={f.withProducts} hint={pct(f.withProducts, f.registered)} />
        <Stat label="Publicadas (com produto)" value={f.published} hint={pct(f.published, f.withProducts)} />
        <Stat label="Primeiro pedido real" value={f.firstOrder} hint={pct(f.firstOrder, f.published)} />
        <Stat label="Vendendo (7 dias)" value={f.selling7d} hint={pct(f.selling7d, f.firstOrder)} />
      </div>
      <Card className="mt-6 text-sm">
        <p className="font-medium">Pedidos de privacidade (LGPD) pendentes nas lojas: {pv.pending}{pv.late > 0 && <span className="text-red-700"> · {pv.late} com prazo de 15 dias vencido</span>}</p>
        <p className="text-stone-600 dark:text-stone-400">Quem responde é a loja (em Painel → Privacidade). Se o prazo vencer, vale avisar a loja.</p>
      </Card>
      <h2 className="mb-3 mt-8 text-lg font-semibold">Lojas paradas ({rows.length})</h2>
      {rows.length === 0 ? <EmptyState title="Nenhuma loja parada. Todas estão vendendo." /> : (
        <>
          <ul className="space-y-3 sm:hidden">
            {rows.map(r => (
              <li key={r.slug}><Card className="space-y-1 p-4 text-sm">
                <p className="font-semibold">{r.storeName}</p>
                <p className="text-stone-500">/loja/{r.slug} · desde {day(r.createdAt)}</p>
                <p><strong>{STALL_LABEL[r.step]}</strong>{r.lastOrder && ` · último pedido ${day(r.lastOrder)}`}</p>
                {r.whatsapp && <a href={whatsappLink(r.whatsapp)} target="_blank" rel="noopener noreferrer" className="inline-flex h-10 items-center text-brand-700 underline dark:text-brand-300">WhatsApp {formatPhone(r.whatsapp)}</a>}
              </Card></li>
            ))}
          </ul>
          <Card className="hidden overflow-x-auto p-0 sm:block">
            <table className="w-full text-left text-sm" data-testid="lojas-paradas">
              <thead className="border-b border-stone-200 text-xs uppercase text-stone-500 dark:border-stone-800">
                <tr><th className="px-4 py-3">Loja</th><th className="px-4 py-3">Parou em</th><th className="px-4 py-3">Cadastro</th><th className="px-4 py-3">Último pedido</th><th className="px-4 py-3">Contato</th></tr>
              </thead>
              <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                {rows.map(r => (
                  <tr key={r.slug}>
                    <td className="px-4 py-3"><p className="font-medium">{r.storeName}</p><p className="text-xs text-stone-500">{r.tenantName} · /loja/{r.slug}</p></td>
                    <td className="px-4 py-3">{STALL_LABEL[r.step]}</td>
                    <td className="px-4 py-3 tabular-nums">{day(r.createdAt)}</td>
                    <td className="px-4 py-3 tabular-nums">{r.lastOrder ? day(r.lastOrder) : '—'}</td>
                    <td className="px-4 py-3">{r.whatsapp ? <a href={whatsappLink(r.whatsapp)} target="_blank" rel="noopener noreferrer" className="text-brand-700 underline dark:text-brand-300">{formatPhone(r.whatsapp)}</a> : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </>
      )}
    </>
  );
}
