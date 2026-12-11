import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { z } from 'zod';
import { PageHeader } from '@/components/ui/card';
import { AppError } from '@/server/errors';
import { ComboForm } from '../../combo-form';
import { comboFormData } from '../data';

export const metadata: Metadata = { title: 'Editar combo' };

export default async function EditComboPage({ params }: { params: Promise<{ id: string }> }) {
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) notFound();
  const d = await comboFormData(id.data).catch(e => { if (e instanceof AppError && e.code === 'nao_encontrado') notFound(); throw e; });
  return (
    <div className="mx-auto max-w-3xl">
      <Link href="/dashboard/cardapio" className="text-sm text-brand-700 hover:underline dark:text-brand-200">← Voltar ao cardápio</Link>
      <PageHeader title="Editar combo" />
      <ComboForm key={d.combo.id} combo={d.combo} categories={d.categories} candidates={d.candidates} groups={d.groups} canChangePrice={d.canChangePrice} />
    </div>
  );
}
