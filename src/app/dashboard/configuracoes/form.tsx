'use client';
import { useActionState } from 'react';
import { Field, FormMessage, SubmitButton } from '@/components/ui/form';
import { updateStoreAction } from '../actions';

export interface StoreRow {
  id: string; name: string; description: string; whatsapp: string | null; phone: string | null; instagram: string | null;
  postal_code: string | null; street: string | null; number: string | null; complement: string | null; district: string | null;
  city: string | null; state: string | null; primary_color: string; secondary_color: string;
}

export function StoreSettingsForm({ store }: { store: StoreRow }) {
  const [state, action] = useActionState(updateStoreAction, undefined);
  const v = (k: keyof StoreRow) => store[k] ?? '';
  return (
    <form action={action} className="space-y-8" noValidate>
      <input type="hidden" name="storeId" value={store.id} />
      <FormMessage state={state} />
      <section className="space-y-4">
        <h2 className="font-semibold">Dados da loja</h2>
        <Field label="Nome fantasia" name="name" defaultValue={v('name')} state={state} required />
        <div>
          <label htmlFor="f-description" className="mb-1.5 block text-sm font-medium">Descrição</label>
          <textarea id="f-description" name="description" rows={3} maxLength={600} defaultValue={state?.values?.description ?? v('description')}
            className="block w-full rounded-lg border-0 px-3 py-2 ring-1 ring-inset ring-stone-300 focus:ring-2 focus:ring-brand-500 dark:bg-stone-900 dark:ring-stone-700" />
          {state?.fields?.description && <p className="mt-1 text-sm text-red-600">{state.fields.description}</p>}
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Field label="WhatsApp de atendimento" name="whatsapp" type="tel" defaultValue={v('whatsapp')} state={state} required />
          <Field label="Telefone comercial" name="phone" type="tel" defaultValue={v('phone')} state={state} />
          <Field label="Instagram" name="instagram" defaultValue={v('instagram')} placeholder="@minhaloja" state={state} />
        </div>
      </section>
      <section className="space-y-4">
        <h2 className="font-semibold">Endereço</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-6">
          <Field className="sm:col-span-2" label="CEP" name="postalCode" inputMode="numeric" defaultValue={v('postal_code')} state={state} />
          <Field className="sm:col-span-4" label="Rua" name="street" defaultValue={v('street')} state={state} />
          <Field className="sm:col-span-2" label="Número" name="number" defaultValue={v('number')} state={state} />
          <Field className="sm:col-span-4" label="Complemento" name="complement" defaultValue={v('complement')} state={state} />
          <Field className="sm:col-span-2" label="Bairro" name="district" defaultValue={v('district')} state={state} />
          <Field className="sm:col-span-3" label="Cidade" name="city" defaultValue={v('city')} state={state} />
          <Field className="sm:col-span-1" label="UF" name="state" maxLength={2} defaultValue={v('state')} state={state} />
        </div>
      </section>
      <section className="space-y-4">
        <h2 className="font-semibold">Identidade visual do cardápio</h2>
        <div className="flex flex-wrap gap-6">
          <label className="flex items-center gap-3 text-sm font-medium">
            <input type="color" name="primaryColor" defaultValue={store.primary_color} className="h-11 w-14 cursor-pointer rounded-lg" /> Cor principal
          </label>
          <label className="flex items-center gap-3 text-sm font-medium">
            <input type="color" name="secondaryColor" defaultValue={store.secondary_color} className="h-11 w-14 cursor-pointer rounded-lg" /> Cor secundária
          </label>
        </div>
        <p className="text-sm text-stone-500 dark:text-stone-300">Pode escolher qualquer cor: o cardápio ajusta o texto para continuar fácil de ler.</p>
      </section>
      <SubmitButton pendingText="Salvando…">Salvar alterações</SubmitButton>
    </form>
  );
}
