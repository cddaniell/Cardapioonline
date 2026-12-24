import { requirePlatformAdmin } from '@/server/auth/next';
import { withPlatform } from '@/server/db';
import { centralSettings } from '@/server/central-ia/settings';
import { Badge } from '@/components/ui/card';
import { ActForm, Tabs } from './ui';

export const dynamic = 'force-dynamic';

export default async function CentralLayout({ children }: { children: React.ReactNode }) {
  await requirePlatformAdmin(['superadmin']);
  const [s, pending] = await withPlatform(async tx => [await centralSettings(tx), (await tx`SELECT count(*)::int AS n FROM ai_tasks WHERE status = 'aguardando_aprovacao'`)[0].n as number] as const);
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-card bg-ink p-4 text-white ring-1 ring-stone-800 sm:p-5">
        <div>
          <p className="text-lg font-bold tracking-tight">NextMenu <span className="text-neon">AI Command Center</span></p>
          <p className="mt-1 flex flex-wrap gap-2">
            <Badge tone={s.paused ? 'danger' : 'success'}>{s.paused ? 'Equipe parada' : 'Equipe ativa'}</Badge>
            <Badge tone={s.testMode ? 'warning' : 'brand'}>{s.testMode ? 'Modo de teste: respostas simuladas, sem custo' : 'Modo real: usa as APIs e tem custo'}</Badge>
          </p>
        </div>
        <ActForm action="pauseAction" hidden={{ paused: s.paused ? '0' : '1' }} submit={s.paused ? 'Retomar equipe' : 'Parar tudo'} variant={s.paused ? 'primary' : 'danger'} inline />
      </div>
      <Tabs pending={pending} />
      {children}
    </>
  );
}
