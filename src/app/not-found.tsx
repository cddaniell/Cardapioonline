import { ButtonLink } from '@/components/ui/button';

export default function NotFound() {
  return (
    <main className="grid min-h-dvh grid-cols-1 place-items-center px-4 text-center">
      <div><p className="text-sm text-stone-500">Erro 404</p><h1 className="mt-1 text-2xl font-semibold">Página não encontrada</h1>
        <p className="mt-2 text-stone-600 dark:text-stone-400">O endereço pode estar errado ou a loja ainda não foi publicada.</p>
        <ButtonLink href="/" className="mt-6">Voltar ao início</ButtonLink></div>
    </main>
  );
}
