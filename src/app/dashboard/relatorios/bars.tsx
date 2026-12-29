/**
 * Barras simples de uma série só (uma cor, sem legenda). Cada barra tem dica ao passar o mouse
 * ou tocar (title) e a página mostra a mesma informação em tabela logo abaixo.
 */
export function Bars({ data, label, testId }: { data: { key: string; short: string; value: number; tip: string }[]; label: string; testId?: string }) {
  const max = Math.max(1, ...data.map(d => d.value));
  const points = data.map((d, i) => `${(i + .5) * 100 / data.length},${100 - d.value / max * 100}`).join(' ');
  const step = data.length > 12 ? Math.ceil(data.length / 8) : 1;
  return (
    <figure data-testid={testId} aria-label={label} className="mt-3">
      <div className="relative flex h-40 items-end gap-0.5 border-b border-stone-300 dark:border-stone-700" role="list">
        {data.map((d, i) => (
          <div key={d.key} role="listitem" title={d.tip} aria-label={d.tip} className="group flex h-full min-w-0 flex-1 cursor-default items-end px-px">
            <div className="barra-turno w-full rounded-t-[4px] bg-brand-600 transition-opacity group-hover:opacity-80 dark:bg-brand-400"
              style={{ animationDelay: `${i * 120 / data.length}ms`, height: d.value ? `${Math.max(2, (d.value / max) * 100)}%` : 0 }} />
          </div>
        ))}
        {data.length > 1 && data.some(d => d.value > 0) && (
          <svg aria-hidden className="pointer-events-none absolute inset-0 size-full overflow-visible text-brand-700 dark:text-brand-100" viewBox="0 0 100 100" preserveAspectRatio="none">
            <polyline className="linha-turno" points={points} pathLength="1" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          </svg>
        )}
      </div>
      <div className="mt-1 flex gap-0.5 text-[11px] text-stone-500">
        {data.map((d, i) => <span key={d.key} className="min-w-0 flex-1 overflow-visible whitespace-nowrap text-center">{i % step === 0 ? d.short : ''}</span>)}
      </div>
    </figure>
  );
}

/** Linha com barra horizontal proporcional (para canais, pagamentos e produtos). */
export function ShareRow({ name, value, total, right }: { name: string; value: number; total: number; right: string }) {
  const pct = total ? Math.round((value / total) * 100) : 0;
  return (
    <li className="py-2">
      <div className="flex items-baseline justify-between gap-3 text-sm"><span className="font-medium">{name}</span><span className="tabular-nums text-stone-700 dark:text-stone-300">{right}</span></div>
      <div className="mt-1 h-2 rounded-full bg-stone-100 dark:bg-stone-800" title={`${name}: ${pct}%`}>
        <div className="cota-turno h-2 rounded-full bg-brand-600 dark:bg-brand-400" style={{ width: `${pct}%` }} />
      </div>
    </li>
  );
}
