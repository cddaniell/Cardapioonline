import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader } from '@/components/ui/card';
import { requirePermission } from '@/server/authz/access';
import { requireTenant } from '@/server/auth/next';
import { OptionGroupForm } from '../../ui';

export const metadata: Metadata = { title: 'Novo grupo de adicionais' };

export default async function NewGroupPage() {
  const { access } = await requireTenant();
  requirePermission(access, 'cardapio.editar');
  return (
    <div className="mx-auto max-w-2xl">
      <Link href="/dashboard/cardapio/adicionais" className="text-sm text-brand-700 hover:underline dark:text-brand-200">← Voltar aos adicionais</Link>
      <PageHeader title="Novo grupo de adicionais" />
      <OptionGroupForm />
    </div>
  );
}
