import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Card, PageHeader } from '@/components/ui/card';
import { requireTenant } from '@/server/auth/next';
import { can } from '@/server/authz/access';
import { withTenant } from '@/server/db';
import { StoreSettingsForm, type StoreRow } from './form';
import { SettingsTabs } from './tabs';
import { StoreImageForm } from './ui';
import { loadStoreOps } from '@/server/stores/settings';

export const metadata: Metadata = { title: 'Configurações da loja' };

export default async function SettingsPage() {
  const { access } = await requireTenant();
  if (!can(access, 'loja.configurar')) redirect('/dashboard');
  const [store, ops] = await withTenant(access.tenantId, async tx => {
    const [s] = await tx<StoreRow[]>`
      SELECT id, name, description, whatsapp, phone, instagram, postal_code, street, number, complement, district, city, state, primary_color, secondary_color
      FROM stores WHERE deleted_at IS NULL ORDER BY created_at LIMIT 1`;
    return [s, await loadStoreOps(tx, s.id)] as const;
  });
  return (
    <>
      <PageHeader title="Configurações da loja" description="Dados exibidos no cardápio público." />
      <SettingsTabs active="dados" />
      <Card className="mb-6">
        <h2 className="mb-4 font-semibold">Logo e capa</h2>
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-[auto_1fr]">
          <StoreImageForm which="logo" url={ops.logoUrl} />
          <StoreImageForm which="capa" url={ops.coverUrl} />
        </div>
      </Card>
      <Card><StoreSettingsForm store={store} /></Card>
    </>
  );
}
