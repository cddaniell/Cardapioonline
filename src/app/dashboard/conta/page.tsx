import type { Metadata } from 'next';
import { Card, PageHeader } from '@/components/ui/card';
import { requireTenant } from '@/server/auth/next';
import { PasswordForm } from './ui';

export const metadata: Metadata = { title: 'Minha conta' };

export default async function AccountPage() {
  const { user, access } = await requireTenant();
  return (
    <>
      <PageHeader title="Minha conta" description={`${user.fullName} · ${user.email} · ${access.roleName}`} />
      <Card className="max-w-lg space-y-3">
        <h2 className="text-lg font-semibold">Trocar senha</h2>
        <PasswordForm />
      </Card>
    </>
  );
}
