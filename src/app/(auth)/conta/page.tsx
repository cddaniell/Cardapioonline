import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { formatCents } from '@/lib/money';
import { ORDER_STATUS, type OrderStatus } from '@/lib/order-status';
import { withPlatform } from '@/server/db';
import { customerOrders, needsCustomerTerms } from '@/server/customers/account';
import { currentCustomer } from '@/server/customers/next';
import { trackingToken } from '@/server/orders/token';
import { customerLogoutAction } from './actions';
import { CustomerDeleteForm } from './forms';

export const metadata: Metadata = { title: 'Minha conta', robots: { index: false } };

export default async function CustomerAccountPage() {
  const c = await currentCustomer();
  if (!c) redirect('/conta/entrar');
  if (needsCustomerTerms(c.termsVersion)) redirect('/conta/aceitar-termos?voltar=%2Fconta');
  const [orders, [login]] = await withPlatform(tx => Promise.all([
    customerOrders(tx, c.accountId),
    tx<{ has_password: boolean; google: boolean }[]>`SELECT password_hash IS NOT NULL AS has_password, google_subject IS NOT NULL AS google FROM customer_accounts WHERE id = ${c.accountId}`,
  ]));
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">Minha conta</h1>
        <p className="mt-1 text-sm text-stone-600 dark:text-stone-400" data-testid="dados-cliente">{c.name} · {c.email}</p>
      </div>
      <section>
        <h2 className="mb-2 font-semibold">Meus pedidos</h2>
        {orders.length === 0 ? <p className="text-sm text-stone-600 dark:text-stone-400">Você ainda não fez pedidos.</p> : (
          <ul className="divide-y divide-stone-100 text-sm dark:divide-stone-800" data-testid="pedidos-cliente">
            {orders.map(o => (
              <li key={o.id} className="flex items-center justify-between gap-3 py-2">
                <span><strong>{o.storeName}</strong> · pedido #{o.number}<span className="block text-stone-600 dark:text-stone-400">{o.createdAt.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })} · {ORDER_STATUS[o.status as OrderStatus] ?? o.status} · {formatCents(o.totalCents)}</span></span>
                <Link href={`/pedido/${trackingToken(o.id)}`} className="shrink-0 font-medium text-brand-700 underline dark:text-brand-100">Acompanhar</Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      <form action={customerLogoutAction}><input type="hidden" name="voltar" value="/conta" /><button className="text-sm font-medium underline">Sair desta conta</button></form>
      {login?.google && <p className="text-sm text-stone-600 dark:text-stone-400" data-testid="conta-google">Você entra com o Google.{login.has_password ? ' Também dá para entrar com e-mail e senha.' : <> Para entrar também com senha, use <Link href="/conta/recuperar-senha" className="underline">Esqueci a senha</Link>.</>}</p>}
      <CustomerDeleteForm askPassword={!login || login.has_password || !login.google} />
      <p className="text-xs text-stone-600 dark:text-stone-400">Leia os <a href="/termos-cliente" className="underline">termos do cliente</a> e a <a href="/privacidade" className="underline">política de privacidade</a>.</p>
    </div>
  );
}
