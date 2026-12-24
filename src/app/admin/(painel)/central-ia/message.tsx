import { Badge } from '@/components/ui/card';
import { agent } from '@/lib/central-ia/agents';
import type { HubMessage } from '@/server/central-ia/engine';
import type { Audit, Critique, Delivery } from '@/lib/central-ia/prompts';
import { Bullets, STAGE, when } from './shared';

const WHO = { anthropic: 'Claude', openai: 'OpenAI', simulado: 'Simulação' } as Record<string, string>;

export function DeliveryView({ d }: { d: Delivery }) {
  return (
    <div className="space-y-3 text-sm">
      <p className="font-semibold">{d.titulo}</p><p>{d.resumo}</p>
      <div className="whitespace-pre-wrap rounded-lg bg-stone-50 p-3 dark:bg-stone-900">{d.entrega}</div>
      {d.producao && <div><p className="font-medium">Como produzir</p><p className="whitespace-pre-wrap">{d.producao}</p></div>}
      {d.chamada && <p><strong>Chamada:</strong> {d.chamada}</p>}
      <Bullets title="Em que se baseia" items={d.evidencias} />
      <Bullets title="Suposições, confira" items={d.suposicoes} />
    </div>
  );
}

export function MessageCard({ m, children }: { m: HubMessage; children?: React.ReactNode }) {
  const c = m.content as Critique & Audit;
  return (
    <article className={`rounded-card border-l-4 bg-white p-4 text-sm shadow-card dark:bg-graphite ${m.provider === 'openai' ? 'border-emerald-600' : m.provider === 'anthropic' ? 'border-brand-600 dark:border-neon' : 'border-stone-400'}`}>
      <header className="mb-2 flex flex-wrap items-center gap-2">
        <span className="font-semibold">{agent(m.from_agent)?.name} para {agent(m.to_agent)?.name}</span>
        <Badge>{WHO[m.provider]} · {m.model}</Badge><Badge tone="brand">{STAGE[m.stage]}{m.round > 1 ? ` · rodada ${m.round}` : ''}</Badge>
        <time className="text-xs text-stone-600 dark:text-stone-400">{when(m.created_at)}</time>
      </header>
      {children}
      {m.stage === 'critica' || m.stage === 'auditoria' ? (
        <div className="space-y-2">
          <p><strong>Nota {c.nota}</strong>{m.stage === 'auditoria' && (c.aprovado ? ' · aprovado pelo modelo' : ' · reprovado pelo modelo')}</p>
          {c.parecer && <p>{c.parecer}</p>}
          <Bullets title="Pontos fortes" items={c.pontos_fortes} /><Bullets title="Problemas" items={c.problemas} /><Bullets title="Melhorias" items={c.melhorias} />
        </div>
      ) : <details><summary className="cursor-pointer font-medium">{(m.content as Delivery).titulo}</summary><div className="mt-3"><DeliveryView d={m.content as Delivery} /></div></details>}
    </article>
  );
}
