import type { Metadata } from 'next';
import { Card, PageHeader } from '@/components/ui/card';
import { requireTenant } from '@/server/auth/next';
import { googleConfigured } from '@/server/auth/google';
import { PasswordForm } from './ui';

export const metadata: Metadata = { title: 'Minha conta' };

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ google?: string }> }) {
  const { user, access } = await requireTenant();
  const status = (await searchParams).google;
  return (
    <>
      <PageHeader title="Minha conta" description={`${user.fullName} · ${user.email} · ${access.roleName}`} />
      {googleConfigured() && !user.platformRole && !access.support && <Card className="mb-4 max-w-lg space-y-3"><h2 className="text-lg font-semibold">Login pelo Google</h2><p className="text-sm">Vincule uma conta Google com o mesmo e-mail cadastrado.</p>{status && <p role="status" className="text-sm">{status === 'vinculado' ? 'Google vinculado com sucesso.' : 'Não foi possível vincular. Confira seu e-mail.'}</p>}<a href="/auth/google?modo=vincular" className="inline-flex h-11 items-center rounded-xl bg-brand-600 px-4 font-semibold text-white">Vincular Google</a></Card>}
      <Card className="max-w-lg space-y-3">
        <h2 className="text-lg font-semibold">Trocar senha</h2>
        <PasswordForm />
      </Card>
    </>
  );
}
