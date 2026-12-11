import type { Metadata } from 'next';
import Link from 'next/link';
import { MessageCircle } from 'lucide-react';
import { Card, EmptyState, PageHeader } from '@/components/ui/card';
import { withPlatform } from '@/server/db';
import { clientIp, requirePlatformAdmin } from '@/server/auth/next';
import { auditDataView, listCustomers } from '@/server/admin/data';
import { formatCents } from '@/lib/money';
import { formatPhone, whatsappLink } from '@/lib/text';

export const metadata: Metadata = { title: 'Clientes de todas as lojas' };
export const dynamic = 'force-dynamic';

const day = (d: Date) => new Date(d).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });

export default async function AllCustomers({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const admin = await requirePlatformAdmin(['superadmin', 'suporte']);
  const q = (await searchParams).q?.slice(0, 100) ?? '';
  const ip = await clientIp();
  const rows = await withPlatform(async tx => {
    await auditDataView(tx, { userId: admin.userId, ip }, 'clientes', null, q);
    return listCustomers(tx, { q, limit: 300 });
  });
  return (
    <>
      <PageHeader title="Clientes de todas as lojas" description="Cada telefone que já pediu em cada loja (o cliente não precisa de cadastro). Pedidos de teste e dados apagados a pedido (LGPD) ficam de fora." />
      <form className="mb-4 flex gap-2" role="search">
        <label htmlFor="q" className="sr-only">Buscar</label>
        <input id="q" name="q" defaultValue={q} placeholder="Nome, telefone ou loja" className="h-11 min-w-0 flex-1 rounded-lg border-0 px-3 ring-1 ring-stone-300 dark:bg-stone-900 dark:ring-stone-700" />
        <button className="h-11 rounded-lg bg-stone-900 px-5 text-white dark:bg-white dark:text-stone-900">Buscar</button>
      </form>
      {rows.length === 0 ? <EmptyState title="Nenhum cliente encontrado." /> : (
        <ul className="space-y-2" data-testid="lista-clientes-admin">
          {rows.map((c, i) => (
            <li key={i}><Card className="flex flex-wrap items-center justify-between gap-2 p-4 text-sm">
              <div>
                <p className="font-semibold">{c.name} <span className="font-normal text-stone-500">· <Link href={`/admin/estabelecimentos/${c.tenant_id}`} className="underline">{c.store_name}</Link></span></p>
                <p>{formatPhone(c.phone)} · {c.pedidos} pedido(s) · {formatCents(Number(c.total))} · cliente desde {day(c.primeiro)} · último {day(c.ultimo)}</p>
              </div>
              <a href={whatsappLink(c.phone)} target="_blank" rel="noopener noreferrer" className="inline-flex h-9 items-center gap-1 rounded-lg px-3 ring-1 ring-stone-300 dark:ring-stone-700"><MessageCircle className="size-4" aria-hidden />WhatsApp</a>
            </Card></li>
          ))}
        </ul>
      )}
    </>
  );
}
