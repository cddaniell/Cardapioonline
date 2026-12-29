import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Card, PageHeader } from '@/components/ui/card';
import { requireTenant } from '@/server/auth/next';
import { can } from '@/server/authz/access';
import { withTenant } from '@/server/db';
import { StoreSettingsForm, type StoreRow } from './form';
import { SettingsTabs } from './tabs';
import { BrandPreview, StoreImageForm } from './ui';
import { loadStoreOps } from '@/server/stores/settings';
import { publicOrigin } from '@/server/origin';
import { StoreLinkForm } from './link';

export const metadata: Metadata = { title: 'Configurações da loja' };

export default async function SettingsPage() {
  const { access } = await requireTenant();
  if (!can(access, 'loja.configurar')) redirect('/dashboard');
  const [store, ops, link] = await withTenant(access.tenantId, async tx => {
    const [s] = await tx<(StoreRow & { slug: string })[]>`
      SELECT id, slug, name, description, whatsapp, phone, instagram, postal_code, street, number, complement, district, city, state, primary_color, secondary_color
      FROM stores WHERE deleted_at IS NULL ORDER BY created_at LIMIT 1`;
    const old = await tx<{ slug: string }[]>`SELECT slug FROM store_slug_history WHERE store_id = ${s.id} ORDER BY created_at DESC LIMIT 5`;
    return [s, await loadStoreOps(tx, s.id), { current: s.slug, oldSlugs: old.map(o => o.slug) }] as const;
  });
  const base = await publicOrigin();
  return (
    <>
      <PageHeader title="Configurações da loja" description="Dados exibidos no cardápio público." />
      <SettingsTabs active="dados" />
      <Card className="mb-6"><StoreSettingsForm store={store} /></Card>
      <Card className="mb-6 scroll-mt-24" id="logo-capa">
        <h2 className="font-semibold">Logo e capa</h2>
        <p className="mb-4 mt-1 text-sm text-stone-600 dark:text-stone-400">A capa é a faixa de fundo no topo do cardápio. A logo fica na frente dela, ao lado do nome. Assim fica para o cliente:</p>
        <div className="mb-6 max-w-md"><BrandPreview logoUrl={ops.logoUrl} coverUrl={ops.coverUrl} name={store.name} /></div>
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-[auto_1fr]">
          <StoreImageForm which="logo" url={ops.logoUrl} />
          <StoreImageForm which="capa" url={ops.coverUrl} />
        </div>
      </Card>
      <Card className="mb-6"><StoreLinkForm base={base} current={link.current} oldSlugs={link.oldSlugs} /></Card>
    </>
  );
}
