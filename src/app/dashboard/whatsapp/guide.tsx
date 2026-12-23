import { Check, ExternalLink, Lock } from 'lucide-react';

/** Situação de cada etapa do passo a passo (calculada pelo servidor a partir do que já foi feito). */
import type { StepState } from '@/lib/whatsapp-guide';
export interface GuideStep { id: string; title: string; summary: string; state: StepState; body: React.ReactNode; /** Abre a etapa mesmo sem ser a atual. */ open?: boolean }

/**
 * Passo a passo para ligar o WhatsApp com IA. A etapa atual abre sozinha;
 * as feitas ficam fechadas com ✓ e podem ser abertas de novo.
 */
export function WhatsappGuide({ steps }: { steps: GuideStep[] }) {
  const done = steps.filter(s => s.state === 'feito').length;
  return (
    <section aria-labelledby="guia-titulo" data-testid="guia-whatsapp" className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 id="guia-titulo" className="text-lg font-semibold">Passo a passo: atendimento com IA no seu WhatsApp</h2>
          <p className="text-sm text-stone-600 dark:text-stone-400">Leva uns 20 minutos. Dá para parar e continuar depois: o progresso fica salvo.</p>
        </div>
        <p className="text-sm font-medium" data-testid="guia-progresso">{done} de {steps.length} etapas</p>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-stone-200 dark:bg-stone-800" aria-hidden>
        <div className="h-full rounded-full bg-brand-600 transition-all dark:bg-neon" style={{ width: `${Math.round(done / steps.length * 100)}%` }} />
      </div>
      <ol className="space-y-2">
        {steps.map((s, i) => (
          <li key={s.id} data-testid={`passo-${s.id}`} data-estado={s.state}>
            <details open={s.open || s.state === 'agora'} className="group rounded-xl ring-1 ring-stone-200 open:bg-white open:shadow-sm dark:ring-stone-800 dark:open:bg-stone-900">
              <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 py-3 marker:hidden">
                <span aria-hidden className={`grid size-8 shrink-0 place-items-center rounded-full text-sm font-bold ${
                  s.state === 'feito' ? 'bg-emerald-600 text-white' : s.state === 'agora' ? 'bg-brand-600 text-white dark:bg-neon dark:text-ink' : 'bg-stone-200 text-stone-700 dark:bg-stone-800 dark:text-stone-300'}`}>
                  {s.state === 'feito' ? <Check className="size-4" /> : s.state === 'bloqueado' ? <Lock className="size-4" /> : i + 1}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{s.title}</span>
                  <span className="block text-sm text-stone-600 dark:text-stone-400">
                    <span className="sr-only">{s.state === 'feito' ? 'Feito. ' : s.state === 'agora' ? 'Etapa atual. ' : s.state === 'bloqueado' ? 'Aguardando a plataforma. ' : ''}</span>{s.summary}
                  </span>
                </span>
              </summary>
              <div className="space-y-3 border-t border-stone-200 px-4 py-4 text-sm dark:border-stone-800">{s.body}</div>
            </details>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Link para fora (abre em nova aba). */
export function OutLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1.5 font-medium text-brand-700 underline dark:text-neon">
      {children}<ExternalLink className="size-3.5" aria-hidden />
    </a>
  );
}
