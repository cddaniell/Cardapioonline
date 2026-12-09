/**
 * Cálculo da taxa da plataforma sobre um pedido. Função pura, em centavos e basis points (1 bp = 0,01%).
 *
 * Ordem das regras:
 *  1. Base: subtotal (produtos e adicionais) ou total (inclui entrega).
 *  2. Percentual: fixo, ou por faixas progressivas sobre o faturamento acumulado do mês
 *     (como faixas de imposto: cada parte do pedido paga a taxa da faixa em que cai).
 *  3. Arredondamento meio-para-cima, uma única vez, no final.
 *  4. Mínimo e máximo por pedido.
 *  5. Teto mensal: o que já foi cobrado no mês conta para o teto.
 *
 * Estabelecimentos em cortesia ou em período de teste não pagam taxa (ver feeApplies).
 */
export interface CommissionTier { startsAtCents: number; rateBps: number }

export interface CommissionProfile {
  mode: 'fixo' | 'faixas';
  base: 'subtotal' | 'total';
  rateBps: number | null;
  tiers: CommissionTier[];
  minFeeCents: number | null;
  maxFeeCents: number | null;
  monthlyCapCents: number | null;
}

export interface OrderAmounts { subtotalCents: number; totalCents: number }
export interface MonthToDate { baseCents: number; feeCents: number }
export interface FeeResult { baseCents: number; feeCents: number }

function assertCents(n: number, label: string) {
  if (!Number.isSafeInteger(n) || n < 0) throw new Error(`${label} deve ser um inteiro não negativo em centavos.`);
}

export function calculateFee(p: CommissionProfile, order: OrderAmounts, mtd: MonthToDate = { baseCents: 0, feeCents: 0 }): FeeResult {
  assertCents(order.subtotalCents, 'subtotal');
  assertCents(order.totalCents, 'total');
  assertCents(mtd.baseCents, 'faturamento do mês');
  assertCents(mtd.feeCents, 'taxas do mês');
  const baseCents = p.base === 'total' ? order.totalCents : order.subtotalCents;
  if (baseCents === 0) return { baseCents, feeCents: 0 };

  // Soma de (centavos × bps). Fica bem abaixo de 2^53 para pedidos reais.
  let units = 0;
  if (p.mode === 'fixo') {
    units = baseCents * (p.rateBps ?? 0);
  } else {
    const tiers = [...p.tiers].sort((a, b) => a.startsAtCents - b.startsAtCents);
    if (!tiers.length || tiers[0].startsAtCents !== 0) throw new Error('Faixas precisam começar em R$ 0,00.');
    const from = mtd.baseCents, to = mtd.baseCents + baseCents;
    tiers.forEach((t, i) => {
      const end = tiers[i + 1]?.startsAtCents ?? Infinity;
      const part = Math.max(0, Math.min(to, end) - Math.max(from, t.startsAtCents));
      units += part * t.rateBps;
    });
  }

  let fee = Math.floor((units + 5000) / 10000);
  if (p.minFeeCents != null) fee = Math.max(fee, p.minFeeCents);
  if (p.maxFeeCents != null) fee = Math.min(fee, p.maxFeeCents);
  if (p.monthlyCapCents != null) fee = Math.max(0, Math.min(fee, p.monthlyCapCents - mtd.feeCents));
  return { baseCents, feeCents: fee };
}

/** Cortesia não paga; teste não paga até o fim do período. */
export function feeApplies(status: string, trialEndsAt: Date | null, now = new Date()): boolean {
  if (status === 'cortesia') return false;
  if (status === 'teste') return !!trialEndsAt && trialEndsAt <= now;
  return true;
}

const pct = (bps: number) => `${(bps / 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`;
const brl = (c: number) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/** Descrição em português para telas e para o cliente. */
export function describeProfile(p: CommissionProfile): string {
  const base = p.base === 'total' ? 'do valor total de cada pedido (com entrega)' : 'dos produtos de cada pedido';
  let text = p.mode === 'fixo'
    ? `${pct(p.rateBps ?? 0)} ${base}`
    : `${[...p.tiers].sort((a, b) => a.startsAtCents - b.startsAtCents).map((t, i, all) => {
        const next = all[i + 1];
        return next ? `${pct(t.rateBps)} de ${brl(t.startsAtCents)} a ${brl(next.startsAtCents)}` : `${pct(t.rateBps)} acima de ${brl(t.startsAtCents)}`;
      }).join('; ')} faturados no mês, calculado ${base}`;
  const extras = [
    p.minFeeCents != null && `mínimo de ${brl(p.minFeeCents)} por pedido`,
    p.maxFeeCents != null && `máximo de ${brl(p.maxFeeCents)} por pedido`,
    p.monthlyCapCents != null && `teto de ${brl(p.monthlyCapCents)} por mês`,
  ].filter(Boolean);
  if (extras.length) text += ` (${extras.join(', ')})`;
  return text;
}
