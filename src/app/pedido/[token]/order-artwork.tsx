import Image from 'next/image';
import { Check } from 'lucide-react';
import type { SEGMENTS } from '@/lib/validation';

const artwork = {
  Lanchonete: 'lanchonete',
  Pizzaria: 'pizzaria',
  Hamburgueria: 'hamburgueria',
  Restaurante: 'restaurante',
  Açaíteria: 'acaiteria',
  Sorveteria: 'sorveteria',
  Padaria: 'padaria',
  Cafeteria: 'cafeteria',
  'Distribuidora de bebidas': 'bebidas',
  'Food truck': 'food-truck',
  Marmitaria: 'marmitaria',
  Outro: 'entrega',
} satisfies Record<(typeof SEGMENTS)[number], string>;

export function OrderArtwork({ segment }: { segment: string }) {
  const name = Object.hasOwn(artwork, segment) ? artwork[segment as keyof typeof artwork] : artwork.Outro;

  return (
    <div aria-hidden className="customer-pop relative mx-auto aspect-square w-44 max-w-full overflow-hidden rounded-2xl bg-stone-50 shadow-sm ring-1 ring-stone-200 sm:w-52">
      <Image unoptimized src={`/img/confirmacao/${name}.png`} alt="" width={384} height={384} data-testid="arte-confirmacao"
        className="size-full object-contain" />
      <span className="customer-receipt-mark absolute bottom-2 right-2 grid size-8 place-items-center rounded-full bg-emerald-800 text-white shadow-sm ring-2 ring-stone-50 sm:size-9">
        <Check className="size-5" strokeWidth={2.5} />
      </span>
    </div>
  );
}
