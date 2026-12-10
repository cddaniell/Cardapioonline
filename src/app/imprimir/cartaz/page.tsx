import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { requireTenant } from '@/server/auth/next';
import { can } from '@/server/authz/access';
import { withTenant } from '@/server/db';
import { currentStore } from '@/server/menu/service';
import { loadStoreOps } from '@/server/stores/settings';
import { publicOrigin } from '@/server/origin';
import { qrSvg } from '@/server/qrcode';
import { formatPhone } from '@/lib/text';
import { PosterControls } from './controls';

export const metadata: Metadata = { title: 'Cartaz com QR Code', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

/**
 * Cartaz para o balcão, a vitrine ou a mesa: logo, nome, QR Code do cardápio, endereço e WhatsApp.
 * Tudo vem da loja da sessão; o QR é gerado no servidor (sem serviço externo).
 */
export default async function PosterPage({ searchParams }: { searchParams: Promise<{ tamanho?: string }> }) {
  const { access } = await requireTenant();
  if (!can(access, 'loja.visualizar')) notFound();
  const size = (await searchParams).tamanho === 'a5' ? 'a5' : 'a4';
  const { store, ops, whatsapp } = await withTenant(access.tenantId, async tx => {
    const store = await currentStore(tx);
    const [w] = await tx`SELECT whatsapp FROM stores WHERE id = ${store.id}`;
    return { store, ops: await loadStoreOps(tx, store.id), whatsapp: w.whatsapp as string | null };
  });
  const url = `${await publicOrigin()}/loja/${store.slug}`;
  const svg = await qrSvg(url);
  const shown = url.replace(/^https?:\/\//, '');
  const big = size === 'a4';

  return (
    <main className="min-h-dvh bg-stone-100 p-4 text-black print:bg-white print:p-0">
      <style>{`@page { size: ${size.toUpperCase()} portrait; margin: 0; } html, body { background: #fff; color: #000; }`}</style>
      <PosterControls size={size} />
      <section data-testid="cartaz" className={`mx-auto flex flex-col items-center justify-between bg-white text-center shadow print:shadow-none ${big ? 'h-[297mm] w-[210mm] p-[18mm]' : 'h-[210mm] w-[148mm] p-[12mm]'}`}>
        <div className="flex flex-col items-center gap-3">
          {ops.logoUrl
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={ops.logoUrl} alt="" className={`${big ? 'size-32' : 'size-24'} rounded-3xl object-cover`} />
            : null}
          <h1 className={`${big ? 'text-6xl' : 'text-4xl'} font-black leading-tight`}>{store.name}</h1>
        </div>
        <div className="flex flex-col items-center gap-4">
          <p className={`${big ? 'text-4xl' : 'text-2xl'} font-bold`}>Peça pelo celular</p>
          <div className={big ? 'w-[110mm]' : 'w-[80mm]'} dangerouslySetInnerHTML={{ __html: svg }} />
          <p className={`${big ? 'text-2xl' : 'text-lg'}`}>Aponte a câmera do celular para o código</p>
        </div>
        <div className={`${big ? 'text-2xl' : 'text-lg'} space-y-1`}>
          <p className="font-semibold break-all">{shown}</p>
          {whatsapp && <p>WhatsApp: {formatPhone(whatsapp)}</p>}
        </div>
      </section>
    </main>
  );
}
