'use client';

/** Botões que não saem no papel: imprimir e trocar o tamanho. */
export function PosterControls({ size }: { size: 'a4' | 'a5' }) {
  const b = 'inline-flex h-11 items-center rounded-lg px-4 font-semibold ring-1';
  const other = size === 'a4' ? 'a5' : 'a4';
  return (
    <div className="mx-auto mb-4 flex max-w-[210mm] flex-wrap gap-2 font-sans print:hidden">
      <button onClick={() => window.print()} className={`${b} bg-stone-900 text-white ring-stone-900`}>Imprimir</button>
      <a href={`/imprimir/cartaz?tamanho=${other}`} className={`${b} bg-white ring-stone-300`}>Usar tamanho {other.toUpperCase()}</a>
      <a href="/dashboard" className={`${b} bg-white ring-stone-300`}>Voltar ao painel</a>
    </div>
  );
}
