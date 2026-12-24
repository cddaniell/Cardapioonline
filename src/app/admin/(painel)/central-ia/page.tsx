import type { Metadata } from 'next';
import Link from 'next/link';
import { Badge, Card, EmptyState, Stat } from '@/components/ui/card';
import { withPlatform } from '@/server/db';
import { requirePlatformAdmin } from '@/server/auth/next';
import { agentStatuses, centralSettings, spent } from '@/server/central-ia/settings';
import { listTasks } from '@/server/central-ia/engine';
import { modelFor } from '@/server/central-ia/providers';
import { agent, AGENTS, AUTONOMY, KIND_KEYS, KINDS } from '@/lib/central-ia/agents';
import { formatUsd } from '@/lib/ai-cost';
import { ActForm, Area, In, Pick } from './ui';
import { STAGE, StatusBadge, when } from './shared';

export const metadata: Metadata = { title: 'Central de IA' };

const usd = (m: number) => (m / 1_000_000).toFixed(2).replace('.', ',');

export default async function CentralHome() {
  await requirePlatformAdmin(['superadmin']);
  const [s, cost, agents, tasks] = await withPlatform(async tx => [await centralSettings(tx), await spent(tx), await agentStatuses(tx), await listTasks(tx, undefined, 30)] as const);
  const count = (st: string) => tasks.filter(t => t.status === st).length;
  return (
    <div className="space-y-8">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Espera você" value={count('aguardando_aprovacao')} />
        <Stat label="Em andamento" value={count('fila') + count('executando')} />
        <Stat label="Gasto hoje" value={formatUsd(cost.day)} hint={`limite ${formatUsd(s.dailyMicroUsd)}`} />
        <Stat label="Gasto no mês" value={formatUsd(cost.month)} hint={`limite ${formatUsd(s.monthlyMicroUsd)}`} />
      </div>

      <section aria-labelledby="h-tarefas">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 id="h-tarefas" className="text-lg font-semibold">Tarefas</h2>
          {count('fila') > 0 && <ActForm action="runQueueAction" submit="Executar a fila" pending="A equipe está trabalhando…" size="sm" inline />}
        </div>
        {!tasks.length ? <EmptyState title="Nenhuma tarefa ainda">Peça a primeira no formulário abaixo.</EmptyState> : (
          <Card className="p-0"><ul className="divide-y divide-stone-100 dark:divide-stone-800" data-testid="tarefas">
            {tasks.map(t => (
              <li key={t.id}><Link href={`/admin/central-ia/tarefas/${t.id}`} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 hover:bg-stone-50 dark:hover:bg-stone-900">
                <span className="min-w-0"><span className="block font-medium">{t.title}</span><span className="text-sm text-stone-600 dark:text-stone-400">{KINDS[t.kind].label} · {agent(t.agent)?.name} · {STAGE[t.stage]} · {when(t.created_at)}</span></span>
                <span className="flex gap-2">{t.is_test && <Badge>Simulação</Badge>}<StatusBadge status={t.status} /></span>
              </Link></li>
            ))}
          </ul></Card>
        )}
      </section>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Card>
          <h2 className="mb-3 text-lg font-semibold">Pedir uma tarefa</h2>
          <ActForm action="createTaskAction" submit="Entregar à equipe" pending="Criando…">
            <Pick label="Tipo" name="kind" defaultValue="post" options={KIND_KEYS.filter(k => k !== 'abordagem').map(k => [k, `${KINDS[k].label} · ${agent(KINDS[k].agent)!.name}`])} />
            <In label="Título" name="title" required maxLength={160} placeholder="Ex.: Reel do produto esgotado" />
            <Area label="O que você quer" name="objective" required maxLength={4000} rows={4} placeholder="Diga o objetivo, para quem é e o que não pode faltar." />
            <div className="grid gap-3 sm:grid-cols-2">
              <Pick label="Prioridade" name="priority" defaultValue="2" options={[['1', 'Alta'], ['2', 'Normal'], ['3', 'Baixa']]} />
              <In label="Prazo (opcional)" name="dueOn" type="date" />
            </div>
          </ActForm>
          <p className="mt-3 text-xs text-stone-600 dark:text-stone-400">Mensagem para interessado: abra a pessoa em Comercial.</p>
        </Card>
        <Card>
          <h2 className="mb-3 text-lg font-semibold">Regras da equipe</h2>
          <ActForm action="settingsAction" submit="Salvar regras">
            <Pick label="Modo" name="mode" defaultValue={s.testMode ? 'teste' : 'real'} options={[['teste', 'Teste: simula tudo, sem custo'], ['real', 'Real: usa Claude e OpenAI, com custo']]} />
            <Pick label="Autonomia" name="autonomy" defaultValue={String(s.autonomy)} options={AUTONOMY.map(a => [String(a.level), `Nível ${a.level}: ${a.name}`])} />
            <div className="grid gap-3 sm:grid-cols-2">
              <In label="Limite por dia (US$)" name="daily" inputMode="decimal" defaultValue={usd(s.dailyMicroUsd)} />
              <In label="Limite por mês (US$)" name="monthly" inputMode="decimal" defaultValue={usd(s.monthlyMicroUsd)} />
            </div>
          </ActForm>
          <ul className="mt-4 space-y-1 text-sm text-stone-600 dark:text-stone-400">{AUTONOMY.map(a => <li key={a.level}><strong>Nível {a.level}:</strong> {a.text}</li>)}</ul>
          <p className="mt-2 text-sm">Em qualquer nível, publicar, enviar mensagem, mudar preço e gastar com anúncio dependem de você.</p>
        </Card>
      </div>

      <section aria-labelledby="h-agentes">
        <h2 id="h-agentes" className="text-lg font-semibold">Os {AGENTS.length} agentes</h2>
        <p className="mb-3 text-sm text-stone-600 dark:text-stone-400">Cada um só trabalha quando é chamado. Pausar um agente segura as etapas que dependem dele.</p>
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" data-testid="agentes">
          {AGENTS.map(a => {
            const st = agents.find(x => x.key === a.key)!;
            return (
              <li key={a.key}><Card className="flex h-full flex-col gap-3 p-4 text-sm">
                <div className="flex items-start justify-between gap-2">
                  <div><p className="font-semibold">{String(a.n).padStart(2, '0')} · {a.name}</p><p className="text-stone-600 dark:text-stone-400">{a.mission}</p></div>
                  <Badge tone={!st.enabled ? 'danger' : st.current ? 'brand' : 'neutral'}>{!st.enabled ? 'Pausado' : st.current ? 'Trabalhando' : 'Disponível'}</Badge>
                </div>
                <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                  <dt className="text-stone-600 dark:text-stone-400">Modelo</dt><dd>{modelFor(a.provider, false)}</dd>
                  <dt className="text-stone-600 dark:text-stone-400">Agora</dt><dd>{st.current ?? 'Sem tarefa'}</dd>
                  <dt className="text-stone-600 dark:text-stone-400">Entregas</dt><dd>{st.done}</dd>
                  <dt className="text-stone-600 dark:text-stone-400">Custo no mês</dt><dd>{formatUsd(st.costMicroUsd)} · {st.tokens.toLocaleString('pt-BR')} tokens</dd>
                  <dt className="text-stone-600 dark:text-stone-400">Última</dt><dd>{st.last ? <Link href={`/admin/central-ia/tarefas/${st.last.id}`} className="underline">{st.last.title}</Link> : 'Nenhuma'}</dd>
                </dl>
                <details className="text-xs"><summary className="cursor-pointer font-medium">O que faz e limites</summary><ul className="mt-1 list-disc pl-4">{[...a.duties, ...a.limits].map(d => <li key={d}>{d}</li>)}</ul></details>
                <div className="mt-auto"><ActForm action="agentAction" hidden={{ key: a.key, enabled: st.enabled ? '0' : '1' }} submit={st.enabled ? 'Pausar' : 'Reativar'} variant="secondary" size="sm" inline /></div>
              </Card></li>
            );
          })}
        </ul>
        <p className="mt-3 text-xs text-stone-600 dark:text-stone-400">Campanhas e análises usam {modelFor('anthropic', true)} e {modelFor('openai', true)}. A auditoria usa sempre o modelo econômico.</p>
      </section>
    </div>
  );
}
