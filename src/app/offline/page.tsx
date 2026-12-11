import type { Metadata } from 'next';
import { WifiOff } from 'lucide-react';

export const metadata: Metadata = { title: 'Sem internet', robots: { index: false } };
export const dynamic = 'force-static';

/** Mostrada pelo service worker quando uma página é aberta sem internet. */
export default function OfflinePage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 p-6 text-center" data-testid="pagina-offline">
      <WifiOff className="size-12 text-stone-400" aria-hidden />
      <h1 className="text-2xl font-bold">Sem internet</h1>
      <p className="text-stone-700">Esta página precisa de internet. Confira o Wi-Fi ou os dados móveis e tente de novo.</p>
      <p className="text-sm text-stone-600">Dica: com o <strong>PDV</strong> já aberto, as vendas feitas sem internet ficam salvas neste aparelho e são enviadas sozinhas quando a conexão voltar.</p>
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a href="/dashboard/pedidos" className="inline-flex h-12 items-center rounded-xl bg-orange-700 px-6 font-semibold text-white">Tentar de novo</a>
    </main>
  );
}
