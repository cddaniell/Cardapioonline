import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Card, PageHeader } from '@/components/ui/card';
import { requireTenant } from '@/server/auth/next';
import { can } from '@/server/authz/access';
import { withTenant } from '@/server/db';
import { currentStore } from '@/server/menu/service';
import { currentState } from '@/server/stores/settings';
import { stateLabel } from '@/lib/hours';
import { SettingsTabs } from '../tabs';
import { HoursEditor, PauseControl, RemoveSpecialDay, SpecialDayForm } from '../ui';

export const metadata: Metadata = { title: 'Horários' };

const fmtDate = (iso: string) => new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit', timeZone: 'UTC' }).format(new Date(`${iso}T12:00:00Z`));

export default async function HoursPage() {
  const { access } = await requireTenant();
  if (!can(access, 'loja.configurar')) redirect('/dashboard');
  const now = new Date();
  const { ops, weekly, specials, state } = await withTenant(access.tenantId, async tx => currentState(tx, (await currentStore(tx)).id, now));
  const label = stateLabel(state, now, ops.timezone);
  return (
    <>
      <PageHeader title="Configurações da loja" description="Quando a loja abre e fecha. O cardápio mostra isso para o cliente." />
      <SettingsTabs active="horarios" />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Card><HoursEditor timezone={ops.timezone} city={ops.city ?? ''} uf={ops.state ?? ''} weekly={weekly} /></Card>
        </div>
        <div className="space-y-6">
          <Card>
            <h2 className="font-semibold">Agora</h2>
            <p className="mt-1 text-lg font-semibold" data-testid="situacao">{weekly.length === 0 && state.state !== 'pausada' ? 'Sem horário cadastrado' : label.title}</p>
            {(weekly.length > 0 || state.state === 'pausada') && <p className="mb-4 text-sm text-stone-600 dark:text-stone-400">{label.detail}</p>}
            {can(access, 'pedidos.atualizar_status') && <div className="mt-3"><PauseControl paused={state.state === 'pausada'} label="Use a pausa quando a cozinha estiver cheia. O cardápio continua no ar, mas avisa que os pedidos estão pausados." /></div>}
          </Card>
          <Card>
            <h2 className="font-semibold">Datas especiais</h2>
            <p className="mb-4 mt-1 text-sm text-stone-600 dark:text-stone-400">Feriados e dias com horário diferente. Valem no lugar do horário da semana.</p>
            {specials.length > 0 && (
              <ul className="mb-4 divide-y divide-stone-200 dark:divide-stone-800">
                {specials.map(s => (
                  <li key={s.id} className="flex items-center justify-between gap-2 py-2">
                    <div className="min-w-0">
                      <p className="font-medium capitalize">{fmtDate(s.date)}</p>
                      <p className="text-sm text-stone-600 dark:text-stone-400">{s.closed ? 'Fechado' : `${s.opens} às ${s.closes}`}{s.note ? ` · ${s.note}` : ''}</p>
                    </div>
                    <RemoveSpecialDay id={s.id} label={fmtDate(s.date)} />
                  </li>
                ))}
              </ul>
            )}
            <SpecialDayForm />
          </Card>
        </div>
      </div>
    </>
  );
}
