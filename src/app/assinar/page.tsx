import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Logo } from '@/components/logo';
import { requireTenant } from '@/server/auth/next';
import { can } from '@/server/authz/access';
import { withTenant } from '@/server/db';
import { getBrand } from '@/server/settings';
import { BRAND } from '@/lib/brand';
import { loadSubscription, phaseOf, trialAvailable } from '@/server/billing/subscription';
import { isPlanCode, TRIAL_DAYS, formatDateBr } from '@/lib/monthly-pricing';
import { monthLabel, monthOf, PLATFORM_TZ } from '@/lib/billing';
import { logoutAction } from '@/app/(auth)/actions';
import { SubscribeForm } from './form';

export const metadata: Metadata = { title: 'Escolha seu plano' };
export const dynamic = 'force-dynamic';

function nextMonth(month: string) {
  const [y, m] = month.split('-').map(Number);
  return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;
}

export default async function SubscribePage({ searchParams }: { searchParams: Promise<{ plano?: string }> }) {
  const { user, access } = await requireTenant();
  const { sub, trial } = await withTenant(access.tenantId, async tx => ({
    sub: await loadSubscription(tx, access.tenantId),
    trial: await trialAvailable(tx, access.tenantId),
  }));
  if (phaseOf(sub) !== 'assinar') redirect('/dashboard');
  const brand = await getBrand();
  const asked = (await searchParams).plano;
  const now = new Date();
  const trialEnd = new Date(now.getTime() + TRIAL_DAYS * 86_400_000);
  const firstInvoice = monthLabel(nextMonth(monthOf(trial ? trialEnd : now, PLATFORM_TZ))).toLowerCase();

  return (
    <main className="grid min-h-dvh grid-cols-1 place-items-center px-4 py-10">
      <div className="w-full max-w-2xl">
        <div className="mb-8 flex justify-center"><Logo name={brand.nome} variant={brand.nome === BRAND.nome ? 'full' : 'compact'} /></div>
        <div className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm sm:p-8 dark:border-stone-800 dark:bg-stone-900">
          {can(access, 'assinatura.gerenciar') ? (
            <>
              <p className="text-sm text-stone-600 dark:text-stone-400">Último passo</p>
              <h1 className="mt-1 text-xl font-semibold">{trial ? `Comece seus ${TRIAL_DAYS} dias grátis` : 'Assine para voltar a usar o painel'}</h1>
              <p className="mb-6 mt-1 text-sm text-stone-600 dark:text-stone-400">
                {trial ? 'Todos os planos têm todos os recursos. Você usa tudo de graça agora e só paga depois do teste, se continuar.'
                  : 'O teste grátis desta loja já foi usado. A mensalidade conta a partir de hoje.'}
              </p>
              <SubscribeForm
                defaultPlan={isPlanCode(asked) ? asked : 'essencial'} defaultName={sub?.billingName ?? user.fullName}
                trial={trial} trialEndLabel={formatDateBr(trialEnd)} firstInvoiceLabel={firstInvoice} storeName={access.tenantName} />
            </>
          ) : (
            <>
              <h1 className="text-xl font-semibold">{access.tenantName} ainda não tem plano</h1>
              <p className="mt-2 text-sm text-stone-600 dark:text-stone-400">Peça ao proprietário do estabelecimento para entrar no painel e escolher o plano. Depois disso, o seu acesso volta normalmente.</p>
            </>
          )}
          <form action={logoutAction} className="mt-6 text-center"><button className="text-sm text-stone-600 dark:text-stone-400 underline">Sair</button></form>
        </div>
      </div>
    </main>
  );
}
