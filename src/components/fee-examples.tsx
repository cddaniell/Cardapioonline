import { calculateFee, type CommissionProfile } from '@/server/billing/commission';
import { formatCents } from '@/lib/money';

/** Exemplos calculados com a mesma função usada na cobrança. Considera o início do mês (sem faturamento acumulado). */
export function FeeExamples({ profile, values = [3000, 8000, 20000] }: { profile: CommissionProfile; values?: number[] }) {
  return (
    <table className="w-full text-sm">
      <thead><tr className="text-left text-stone-500"><th className="py-1 font-normal">Pedido de</th><th className="py-1 text-right font-normal">Taxa da plataforma</th></tr></thead>
      <tbody>{values.map(v => (
        <tr key={v} className="border-t border-stone-100 dark:border-stone-800">
          <td className="py-1.5 tabular-nums">{formatCents(v)}</td>
          <td className="py-1.5 text-right tabular-nums">{formatCents(calculateFee(profile, { subtotalCents: v, totalCents: v }).feeCents)}</td>
        </tr>))}</tbody>
    </table>
  );
}
