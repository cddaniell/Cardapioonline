import type { Metadata } from 'next';
import { Badge, Card, PageHeader } from '@/components/ui/card';
import { FeeExamples } from '@/components/fee-examples';
import { withPlatform } from '@/server/db';
import { requirePlatformAdmin } from '@/server/auth/next';
import { listProfiles, type ProfileRow } from '@/server/billing/service';
import { describeProfile } from '@/server/billing/commission';
import { EditToggle, ProfileForm, StateButton, type ProfileFormValues } from './forms';

export const metadata: Metadata = { title: 'Taxas (comissões)' };

const pctText = (bps: number | null) => (bps == null ? '' : (bps / 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 }));
const brlText = (c: number | null) => (c == null ? '' : (c / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 }));

function toForm(p: ProfileRow): ProfileFormValues {
  return {
    id: p.id, name: p.name, description: p.description, mode: p.mode, base: p.base, rate: pctText(p.rateBps),
    tiers: p.tiers.map(t => ({ start: brlText(t.startsAtCents), rate: pctText(t.rateBps) })),
    minFee: brlText(p.minFeeCents), maxFee: brlText(p.maxFeeCents), monthlyCap: brlText(p.monthlyCapCents),
  };
}

export default async function CommissionsPage() {
  const admin = await requirePlatformAdmin(['superadmin', 'suporte']);
  const profiles = await withPlatform(listProfiles);
  const isSuper = admin.platformRole === 'superadmin';
  return (
    <>
      <PageHeader title="Taxas (comissões)" description="Perfis de percentual cobrados sobre os pedidos. O perfil padrão vale para todo estabelecimento sem perfil próprio e aparece no site." />
      <div className="space-y-4">
        {profiles.map(p => (
          <Card key={p.id} className={p.isActive ? '' : 'opacity-60'}>
            <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
              <div className="md:col-span-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-semibold">{p.name}</h2>
                  {p.isDefault && <Badge tone="brand">Padrão</Badge>}
                  {!p.isActive && <Badge>Inativo</Badge>}
                  <Badge>{p.mode === 'fixo' ? 'Percentual fixo' : 'Por faixas'}</Badge>
                  <span className="text-sm text-stone-500">{p.tenantCount} estabelecimento(s)</span>
                </div>
                <p className="mt-2">{describeProfile(p)}.</p>
                {p.description && <p className="mt-1 text-sm text-stone-500">{p.description}</p>}
                {isSuper && (
                  <div className="mt-3">
                    <EditToggle initial={toForm(p)}>
                      {!p.isDefault && p.isActive && <StateButton id={p.id} op="padrao" label="Tornar padrão" />}
                      {!p.isDefault && (p.isActive ? <StateButton id={p.id} op="desativar" label="Desativar" danger /> : <StateButton id={p.id} op="ativar" label="Ativar" />)}
                    </EditToggle>
                  </div>
                )}
              </div>
              <FeeExamples profile={p} />
            </div>
          </Card>
        ))}
        {isSuper && (
          <Card>
            <h2 className="mb-4 font-semibold">Novo perfil de taxa</h2>
            <ProfileForm />
          </Card>
        )}
      </div>
    </>
  );
}
