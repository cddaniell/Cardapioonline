'use client';
import { useEffect } from 'react';

/** Abre a janela de impressão sozinha e oferece os botões (que não saem no papel). */
export function PrintControls({ id, width }: { id: string; width: 58 | 80 }) {
  useEffect(() => { const t = setTimeout(() => window.print(), 400); return () => clearTimeout(t); }, []);
  const b = 'inline-flex h-11 items-center rounded-lg px-4 font-semibold ring-1 ring-stone-300';
  return (
    <div className="mb-4 flex flex-wrap gap-2 font-sans print:hidden">
      <button onClick={() => window.print()} className={`${b} bg-stone-900 text-white`}>Imprimir</button>
      <a href={`/imprimir/pedido/${id}?largura=${width === 80 ? 58 : 80}`} className={b}>Usar papel de {width === 80 ? 58 : 80} mm</a>
      <button onClick={() => window.close()} className={b}>Fechar</button>
    </div>
  );
}
