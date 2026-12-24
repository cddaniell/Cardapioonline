import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Badge, Card, PageHeader } from '@/components/ui/card';
import { withPlatform } from '@/server/db';
import { requirePlatformAdmin } from '@/server/auth/next';
import { taskWithMessages } from '@/server/central-ia/engine';
import { agent, KINDS } from '@/lib/central-ia/agents';
import { formatUsd } from '@/lib/ai-cost';
import { ActForm, CopyButton, DecisionForm } from '../../ui';
import { Bullets, dayOf, STAGE, StatusBadge } from '../../shared';
import { DeliveryView, MessageCard } from '../../message';

export const metadata: Metadata = { title: 'Tarefa da equipe de IA' };

export default async function TaskPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePlatformAdmin(['superadmin']);
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const data = await withPlatform(tx => taskWithMessages(tx, id));
  if (!data) notFound();
  const { task: t, messages } = data;
  const open = ['fila', 'executando', 'bloqueada', 'falhou'].includes(t.status);
  return (
    <div className="space-y-6">
      <PageHeader title={t.title} description={`${KINDS[t.kind].label} · ${agent(t.agent)?.name}${t.due_on ? ` · prazo ${dayOf(t.due_on)}` : ''} · ${formatUsd(data.costMicroUsd)} e ${data.tokens.toLocaleString('pt-BR')} tokens`}
        actions={<span className="flex gap-2">{t.is_test && <Badge>Simulação</Badge>}<StatusBadge status={t.status} /></span>} />
      <Card className="whitespace-pre-wrap text-sm"><strong>Pedido:</strong> {t.objective}</Card>

      {open && (
        <Card className="space-y-3 text-sm">
          <p>Próxima etapa: <strong>{STAGE[t.stage]}</strong>{t.round > 1 && `, rodada ${t.round}`}.</p>
          {t.last_error && <p role="alert" className="rounded-lg bg-amber-50 px-3 py-2 text-amber-900 dark:bg-amber-950 dark:text-amber-200">{t.last_error}</p>}
          <div className="flex flex-wrap items-start gap-3">
            {t.status === 'fila' && <ActForm action="runQueueAction" hidden={{ id: t.id }} submit="Executar agora" pending="A equipe está trabalhando…" inline />}
            {(t.status === 'falhou' || t.status === 'bloqueada') && <ActForm action="retryAction" hidden={{ id: t.id }} submit="Tentar de novo" inline />}
            <ActForm action="cancelAction" hidden={{ id: t.id }} submit="Cancelar tarefa" variant="secondary" inline />
          </div>
        </Card>
      )}

      {t.result && t.audit_result && (
        <Card>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold">Entrega final</h2>
            <span className="flex items-center gap-2"><Badge tone={t.audit_result.aprovado ? 'success' : 'warning'}>Nota {t.score} · {t.audit_result.aprovado ? 'passou na auditoria' : 'com ressalvas'}</Badge><CopyButton text={t.result.entrega} label="Copiar texto" /></span>
          </div>
          {(t.audit_result.alertas.length > 0 || t.audit_result.problemas.length > 0) && (
            <div role="alert" className="mb-4 space-y-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
              <Bullets title="Conferência automática" items={t.audit_result.alertas} /><Bullets title="Apontado pelo auditor" items={t.audit_result.problemas} />
            </div>
          )}
          <DeliveryView d={t.result} />
          {t.status === 'aguardando_aprovacao'
            ? <div className="mt-6 border-t border-stone-200 pt-5 dark:border-stone-800"><h3 className="mb-3 font-semibold">Sua decisão</h3>
                {t.is_test && <p className="mb-3 text-sm">Isto é uma simulação: aprovar não cria post nem memória.</p>}
                <DecisionForm id={t.id} text={t.result.entrega} alerts={t.audit_result.alertas} simulated={t.is_test} /></div>
            : t.decision_note && <p className="mt-4 text-sm"><strong>Observação da decisão:</strong> {t.decision_note}</p>}
        </Card>
      )}

      <section aria-labelledby="h-conversa"><h2 id="h-conversa" className="mb-3 text-lg font-semibold">Conversa da equipe</h2>
        <div className="space-y-3" data-testid="conversa">{messages.length ? messages.map(m => <MessageCard key={m.id} m={m} />) : <p className="text-sm">A conversa aparece aqui quando a primeira etapa terminar.</p>}</div>
      </section>
    </div>
  );
}
