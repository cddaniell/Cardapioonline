import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { z } from 'zod';
import { PageHeader } from '@/components/ui/card';
import { withTenant } from '@/server/db';
import { requirePermission } from '@/server/authz/access';
import { requireTenant } from '@/server/auth/next';
import { currentStore, listOptionGroups } from '@/server/menu/service';
import { centsToInput } from '@/lib/money';
import { OptionGroupForm } from '../../ui';

export const metadata: Metadata = { title: 'Editar adicionais' };

export default async function EditGroupPage({ params }: { params: Promise<{ id: string }> }) {
  const { access } = await requireTenant();
  requirePermission(access, 'cardapio.editar');
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) notFound();
  const groups = await withTenant(access.tenantId, async tx => listOptionGroups(tx, (await currentStore(tx)).id));
  const g = groups.find(x => x.id === id.data);
  if (!g) notFound();
  return (
    <div className="mx-auto max-w-2xl">
      <Link href="/dashboard/cardapio/adicionais" className="text-sm text-brand-700 hover:underline dark:text-brand-200">← Voltar aos adicionais</Link>
      <PageHeader title="Editar grupo de adicionais" />
      <OptionGroupForm group={{ id: g.id, name: g.name, min_choices: g.min_choices, max_choices: g.max_choices, items: g.items.map(i => ({ id: i.id, name: i.name, price: centsToInput(i.price_cents), available: i.is_available })) }} />
    </div>
  );
}
