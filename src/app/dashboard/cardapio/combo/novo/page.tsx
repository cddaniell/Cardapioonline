import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader } from '@/components/ui/card';
import { ComboForm } from '../../combo-form';
import { comboFormData } from '../data';

export const metadata: Metadata = { title: 'Novo combo' };

export default async function NewComboPage({ searchParams }: { searchParams: Promise<{ categoria?: string }> }) {
  const d = await comboFormData(undefined, (await searchParams).categoria);
  return (
    <div className="mx-auto max-w-3xl">
      <Link href="/dashboard/cardapio" className="text-sm text-brand-700 hover:underline dark:text-brand-200">← Voltar ao cardápio</Link>
      <PageHeader title="Novo combo" description="Junte produtos do seu cardápio num preço só. O cliente escolhe o lanche, o acompanhamento e a bebida." />
      {d.categories.length === 0 ? <p>Crie uma categoria antes (ex.: Combos). <Link href="/dashboard/cardapio" className="underline">Ir para o cardápio</Link></p>
        : d.candidates.length === 0 ? <p>Cadastre primeiro os produtos que vão entrar no combo (lanches, bebidas, porções).</p>
        : <ComboForm combo={d.combo} categories={d.categories} candidates={d.candidates} groups={d.groups} canChangePrice={d.canChangePrice} />}
    </div>
  );
}
