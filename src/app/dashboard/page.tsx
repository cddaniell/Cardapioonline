import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { ExternalLink } from 'lucide-react';
import { Badge, Card, PageHeader } from '@/components/ui/card';
import { requireTenant } from '@/server/auth/next';
import { withTenant } from '@/server/db';
import { listStores } from '@/server/tenants/service';
import { qrSvg } from '@/server/qrcode';
import { can } from '@/server/authz/access';
import { tenantBilling } from '@/server/billing/service';
import { describeProfile } from '@/server/billing/commission';
import { ShareTools } from './share';
import { emailDeliveryActive } from '@/server/mailer';
import { PublishToggle } from './publish';

export const metadata: Metadata = { title: 'Visão geral' };

export default async function DashboardHome({ searchParams }: { searchParams: Promise<{ 'boas-vindas'?: string }> }) {
  const { user, access } = await requireTenant();
  const welcome = (await searchParams)['boas-vindas'] === '1';
  const [stores, billing] = await withTenant(access.tenantId, async tx => [await listStores(tx), await tenantBilling(tx, access.tenantId)] as const);
  const h = await headers();
  const origin = process.env.APP_URL ?? process.env.RENDER_EXTERNAL_URL ?? `${h.get('x-forwarded-proto') ?? 'http'}://${h.get('host')}`;

  return (
    <>
      <PageHeader title={welcome ? 'Estabelecimento criado' : 'Visão geral'} description={access.tenantName} />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {await Promise.all(stores.map(async s => {
            const url = `${origin}/loja/${s.slug}`;
            return (
              <Card key={s.id} className="space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold">{s.name}</h2>
                    <p className="text-sm text-stone-600 dark:text-stone-400">{s.segment}</p>
                  </div>
                  {s.is_published ? <Badge tone="success">Publicado</Badge> : <Badge tone="warning">Não publicado</Badge>}
                </div>
                <ShareTools url={url} name={s.name} svg={await qrSvg(url)} />
                <div className="flex flex-wrap items-start gap-3 border-t border-stone-200 pt-4 dark:border-stone-800">
                  {can(access, 'loja.publicar') && <PublishToggle storeId={s.id} published={s.is_published} />}
                  <a href={`/loja/${s.slug}?previa=1`} target="_blank" className="inline-flex h-9 items-center gap-1 text-sm text-brand-700 hover:underline dark:text-brand-100">
                    Ver prévia <ExternalLink className="size-3.5" aria-hidden />
                  </a>
                </div>
              </Card>
            );
          }))}

          <Card>
            <h2 className="font-semibold">Indicadores de vendas</h2>
            <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
              Vendas, ticket médio e produtos mais vendidos aparecem aqui quando a central de pedidos entrar em operação (fase 2).
              Nenhum número é exibido antes de existirem pedidos reais.
            </p>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <h2 className="font-semibold">Primeiros passos</h2>
            <ol className="mt-3 space-y-2 text-sm">
              <Step done label="Conta criada" />
              <Step done label="Estabelecimento cadastrado" />
              {(user.emailVerified || emailDeliveryActive()) && <Step done={user.emailVerified} label="E-mail confirmado" />}
              <Step done={stores.some(s => s.is_published)} label="Cardápio publicado" />
            </ol>
          </Card>
          <Card>
            <h2 className="font-semibold">Taxa da plataforma</h2>
            <p className="mt-1 text-sm">{billing.profile ? describeProfile(billing.profile) : 'Ainda não definida.'}</p>
            {billing.status === 'cortesia' && <p className="mt-1 text-sm text-emerald-700 dark:text-emerald-400">Seu estabelecimento está isento (cortesia).</p>}
            <p className="mt-2 text-sm text-stone-600 dark:text-stone-400">Seu papel: {access.roleName}</p>
          </Card>
        </div>
      </div>
    </>
  );
}

function Step({ done, label }: { done: boolean; label: string }) {
  return (
    <li className="flex items-center gap-2">
      <span aria-hidden className={`grid size-5 place-items-center rounded-full text-xs ${done ? 'bg-emerald-600 text-white' : 'ring-1 ring-stone-300 dark:ring-stone-700'}`}>{done ? '✓' : ''}</span>
      <span className={done ? 'text-stone-500 line-through' : ''}>{label}</span>
      <span className="sr-only">{done ? '(concluído)' : '(pendente)'}</span>
    </li>
  );
}
