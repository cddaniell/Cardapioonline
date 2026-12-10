import type { Metadata } from 'next';
import { Card, EmptyState, PageHeader } from '@/components/ui/card';
import { requirePlatformAdmin } from '@/server/auth/next';
import { recentErrors } from '@/server/monitoring';
import { resolveErrorAction } from './actions';

export const metadata: Metadata = { title: 'Erros do sistema' };

const fmt = (d: Date) => d.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
const SOURCE: Record<string, string> = { requisicao: 'Página/rota', acao: 'Ação', mailer: 'E-mail', tarefa: 'Tarefa' };

export default async function ErrorsPage() {
  await requirePlatformAdmin(['superadmin']);
  const rows = await recentErrors(100);
  return (
    <>
      <PageHeader title="Erros do sistema" description="Falhas do servidor, agrupadas. Os textos são limpos antes de gravar: não guardamos e-mail, telefone, endereço, links nem tokens." />
      {rows.length === 0 ? <EmptyState title="Nenhum erro registrado." /> : (
        <div className="space-y-3">
          {rows.map(r => (
            <Card key={r.id} className={r.resolved_at ? 'opacity-60' : ''}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs uppercase text-stone-500">{SOURCE[r.source] ?? r.source}{r.route ? ` · ${r.route}` : ''}</p>
                  <p className="mt-1 font-medium break-words"><span className="font-mono text-sm">{r.kind}</span>: {r.message || '(sem mensagem)'}</p>
                  <p className="mt-1 text-sm text-stone-500">{r.occurrences}× · primeira vez {fmt(r.first_seen)} · última {fmt(r.last_seen)}{r.resolved_at ? ` · resolvido em ${fmt(r.resolved_at)}` : ''}</p>
                </div>
                {!r.resolved_at && (
                  <form action={resolveErrorAction}><input type="hidden" name="id" value={r.id} />
                    <button className="rounded-lg border border-stone-300 px-3 py-1.5 text-sm hover:bg-stone-50 dark:border-stone-700 dark:hover:bg-stone-800">Marcar como resolvido</button>
                  </form>
                )}
              </div>
              {r.stack && <details className="mt-2"><summary className="cursor-pointer text-sm text-stone-500">Onde aconteceu</summary><pre className="mt-2 overflow-x-auto text-xs text-stone-500">{r.stack}</pre></details>}
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
