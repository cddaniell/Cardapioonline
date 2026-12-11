import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { z } from 'zod';
import { PageHeader } from '@/components/ui/card';
import { AppError } from '@/server/errors';
import { ProductForm } from '../../ui';
import { productFormData } from '../data';

export const metadata: Metadata = { title: 'Editar produto' };

export default async function EditProductPage({ params }: { params: Promise<{ id: string }> }) {
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) notFound();
  const d = await productFormData(id.data).catch(e => { if (e instanceof AppError && e.code === 'nao_encontrado') notFound(); throw e; });
  if (d.isCombo) redirect(`/dashboard/cardapio/combo/${id.data}`);
  return (
    <div className="mx-auto max-w-2xl">
      <Link href="/dashboard/cardapio" className="text-sm text-brand-700 hover:underline dark:text-brand-200">← Voltar ao cardápio</Link>
      <PageHeader title="Editar produto" />
      <ProductForm key={d.product.id} product={d.product} categories={d.categories} groups={d.groups} canChangePrice={d.canChangePrice} />
    </div>
  );
}
