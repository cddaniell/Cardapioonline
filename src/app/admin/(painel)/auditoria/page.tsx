import type { Metadata } from 'next';
import { Card, EmptyState, PageHeader } from '@/components/ui/card';
import { withPlatform } from '@/server/db';
import { requirePlatformAdmin } from '@/server/auth/next';
import { recentAudit } from '@/server/admin/service';

export const metadata: Metadata = { title: 'Auditoria' };

export default async function AuditPage() {
  await requirePlatformAdmin(['superadmin']);
  const rows = await withPlatform(tx => recentAudit(tx, 200));
  return (
    <>
      <PageHeader title="Auditoria" description="Últimos 200 eventos. O registro é somente inserção: não pode ser editado nem apagado." />
      {rows.length === 0 ? <EmptyState title="Nenhum evento ainda." /> : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-stone-200 text-xs uppercase text-stone-500 dark:border-stone-800">
              <tr><th className="px-4 py-3">Quando</th><th className="px-4 py-3">Ação</th><th className="px-4 py-3">Quem</th><th className="px-4 py-3">Estabelecimento</th><th className="px-4 py-3">Detalhes</th></tr>
            </thead>
            <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
              {rows.map(r => (
                <tr key={r.id}>
                  <td className="whitespace-nowrap px-4 py-2 tabular-nums">{r.created_at.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}</td>
                  <td className="px-4 py-2 font-mono text-xs">{r.action}</td>
                  <td className="px-4 py-2">{r.actor_email ?? '—'}</td>
                  <td className="px-4 py-2">{r.tenant_name ?? '—'}</td>
                  <td className="px-4 py-2 font-mono text-xs text-stone-500">{Object.keys(r.metadata).length ? JSON.stringify(r.metadata) : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </>
  );
}
