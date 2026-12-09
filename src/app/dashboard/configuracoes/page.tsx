import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Card, PageHeader } from '@/components/ui/card';
import { requireTenant } from '@/server/auth/next';
import { can } from '@/server/authz/access';
import { withTenant } from '@/server/db';
import { StoreSettingsForm, type StoreRow } from './form';

export const metadata: Metadata = { title: 'Configurações da loja' };

export default async function SettingsPage() {
  const { access } = await requireTenant();
  if (!can(access, 'loja.configurar')) redirect('/dashboard');
  const [store] = await withTenant(access.tenantId, tx => tx<StoreRow[]>`
    SELECT id, name, description, whatsapp, phone, instagram, postal_code, street, number, complement, district, city, state, primary_color, secondary_color
    FROM stores WHERE deleted_at IS NULL ORDER BY created_at LIMIT 1`);
  return (
    <>
      <PageHeader title="Configurações da loja" description="Dados exibidos no cardápio público." />
      <Card><StoreSettingsForm store={store} /></Card>
    </>
  );
}
