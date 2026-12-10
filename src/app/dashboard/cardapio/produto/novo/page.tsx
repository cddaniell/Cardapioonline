import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader } from '@/components/ui/card';
import { ProductForm } from '../../ui';
import { productFormData } from '../data';

export const metadata: Metadata = { title: 'Novo produto' };

export default async function NewProductPage({ searchParams }: { searchParams: Promise<{ categoria?: string }> }) {
  const d = await productFormData(undefined, (await searchParams).categoria);
  return (
    <div className="mx-auto max-w-2xl">
      <Link href="/dashboard/cardapio" className="text-sm text-brand-700 hover:underline dark:text-brand-200">← Voltar ao cardápio</Link>
      <PageHeader title="Novo produto" />
      {d.categories.length === 0 ? <p>Crie uma categoria antes. <Link href="/dashboard/cardapio" className="underline">Ir para o cardápio</Link></p>
        : <ProductForm product={d.product} categories={d.categories} groups={d.groups} canChangePrice={d.canChangePrice} />}
    </div>
  );
}
