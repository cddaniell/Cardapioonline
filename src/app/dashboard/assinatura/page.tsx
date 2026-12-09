import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Badge, Card, PageHeader } from '@/components/ui/card';
import { requireTenant } from '@/server/auth/next';
import { can } from '@/server/authz/access';
import { FEATURE_LABELS } from '@/lib/features';

export const metadata: Metadata = { title: 'Minha assinatura' };

const STATUS: Record<string, string> = { teste: 'Período de teste', ativa: 'Ativa', inadimplente: 'Pagamento pendente', cancelada: 'Cancelada', cortesia: 'Cortesia', sem_assinatura: 'Sem assinatura' };

export default async function SubscriptionPage() {
  const { access } = await requireTenant();
  if (!can(access, 'assinatura.gerenciar')) redirect('/dashboard');
  const e = access.entitlements;
  return (
    <>
      <PageHeader title="Minha assinatura" />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <p className="text-sm text-stone-500">Plano atual</p>
          <p className="mt-1 text-2xl font-semibold">{e.planName}</p>
          <Badge tone={e.restricted ? 'danger' : 'success'} className="mt-2">{e.restricted ? 'Restrita' : STATUS[e.status]}</Badge>
          <p className="mt-4 text-sm text-stone-600 dark:text-stone-400">
            A troca de plano e o pagamento online chegam com a integração de cobrança (fase 2). Até lá, fale com o suporte da plataforma para mudar de plano.
          </p>
        </Card>
        <Card className="lg:col-span-2">
          <h2 className="font-semibold">Recursos do seu plano</h2>
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {[...e.features].map(([key, f]) => (
              <li key={key} className="flex items-center justify-between gap-2 text-sm">
                <span className={f.enabled ? '' : 'text-stone-400 line-through'}>{FEATURE_LABELS[key]}</span>
                <span className="text-stone-500">{!f.enabled ? 'Não incluso' : f.limit == null ? (key === 'armazenamento_mb' ? 'Sem limite' : 'Incluso') : `até ${f.limit}${key === 'armazenamento_mb' ? ' MB' : ''}`}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}
