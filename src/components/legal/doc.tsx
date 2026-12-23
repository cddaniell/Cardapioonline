/** Peças de texto dos documentos legais (termos e política), com âncoras para cada seção. */
export function LegalDoc({ title, updated, version, children }: { title: string; updated: string; version: string; children: React.ReactNode }) {
  return (
    <article className="mx-auto max-w-3xl space-y-4 px-4 py-16 text-[15px] leading-relaxed [&_h2]:mt-10 [&_h2]:scroll-mt-24 [&_h2]:text-xl [&_h2]:font-semibold [&_h3]:mt-6 [&_h3]:font-semibold [&_li]:mt-1 [&_ol]:list-decimal [&_ol]:pl-6 [&_ul]:list-disc [&_ul]:pl-6">
      <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
      <p className="text-sm text-stone-600 dark:text-stone-400">Última atualização: {updated} · versão {version}</p>
      {children}
    </article>
  );
}

export function Highlight({ children }: { children: React.ReactNode }) {
  return <div className="rounded-xl border border-brand-100 bg-brand-50 p-4 text-sm text-stone-800 dark:border-brand-700/40 dark:bg-brand-700/10 dark:text-stone-200">{children}</div>;
}
