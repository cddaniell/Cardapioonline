import Link from 'next/link';
import { Badge, Card, EmptyState } from '@/components/ui/card';
import type { AdminOrder } from '@/server/admin/data';
import { formatCents } from '@/lib/money';
import { formatPhone } from '@/lib/text';
import { ORDER_STATUS, PAYMENT_LABEL, type OrderStatus, type PaymentMethod } from '@/lib/order-status';

const when = (d: Date | string) => new Date(d).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });

/** Pedidos com os dados do cliente (só no admin; quem abre fica registrado na auditoria). */
export function OrdersList({ orders, showStore }: { orders: AdminOrder[]; showStore?: boolean }) {
  if (orders.length === 0) return <EmptyState title="Nenhum pedido encontrado." />;
  return (
    <ul className="space-y-2" data-testid="lista-pedidos-admin">
      {orders.map(o => (
        <li key={o.id}><Card className="p-4 text-sm">
          <p className="flex flex-wrap items-center justify-between gap-2"><span className="font-semibold">#{o.number}{showStore && <> · <Link href={`/admin/estabelecimentos/${o.tenant_id}`} className="underline">{o.store_name}</Link></>}</span>
            <span className="flex items-center gap-2">{o.is_test && <Badge tone="brand">teste</Badge>}<Badge tone={o.status === 'cancelado' ? 'danger' : o.status === 'concluido' ? 'success' : 'warning'}>{ORDER_STATUS[o.status as OrderStatus] ?? o.status}</Badge></span></p>
          <p>{when(o.created_at)} · <strong>{formatCents(Number(o.total_cents))}</strong> · {PAYMENT_LABEL[o.payment_method as PaymentMethod]} · {o.fulfillment === 'entrega' ? 'entrega' : 'retirada'}</p>
          <p>{o.customer_name}{o.customer_phone ? ` · ${formatPhone(o.customer_phone)}` : ""}{o.fulfillment === 'entrega' && o.street ? ` · ${o.street}, ${o.street_number} – ${o.area_name}` : ''}</p>
        </Card></li>
      ))}
    </ul>
  );
}
