import 'server-only';
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';
import { aiConfigured, aiModel, hasServerFallback } from '@/server/whatsapp/ai';
import { PERIODS, type Period, type SalesReport } from './service';

export const managementAiEnabled = () => process.env.MANAGEMENT_AI_ENABLED === '1' && aiConfigured();

const Insight = z.object({
  resumo: z.string(),
  acoes: z.array(z.string()),
});

/** Envia apenas agregados numéricos e categorias predefinidas, sem nomes e textos livres. */
export function managementReportInput(period: Period, report: SalesReport) {
  return {
    periodo: PERIODS[period],
    pedidos: report.orders,
    vendasCentavos: report.revenueCents,
    ticketMedioCentavos: report.averageCents,
    cancelados: report.canceled,
    porDia: report.byDay.map(({ day, orders, revenueCents }) => ({ day, orders, revenueCents })),
    porHora: report.byHour.map(({ hour, orders }) => ({ hour, orders })),
    porCanal: report.byChannel.map(({ channel, orders, revenueCents }) => ({ channel, orders, revenueCents })),
    porModalidade: report.byFulfillment.map(({ fulfillment, orders }) => ({ fulfillment, orders })),
  };
}

export async function managementInsight(period: Period, report: SalesReport) {
  const client = new Anthropic({ timeout: 12_000, maxRetries: 0 });
  const model = aiModel();
  const response = await client.beta.messages.parse({
    model,
    max_tokens: 900,
    ...(hasServerFallback(model) ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
    output_config: { effort: 'low', format: betaZodOutputFormat(Insight) },
    system: [
      'Você comenta indicadores operacionais de um restaurante em português do Brasil.',
      'Use exclusivamente os agregados fornecidos. Valores monetários são centavos de real.',
      'Escreva um resumo curto e até três ações operacionais concretas, apoiadas por números do período.',
      'Indique quando a amostra é pequena. Não deduza lucro, estoque, causa de cancelamento ou tendência sem os dados correspondentes.',
      'Você só produz texto. Não tem autorização para alterar a operação ou prometer resultados.',
    ].join(' '),
    messages: [{ role: 'user', content: JSON.stringify(managementReportInput(period, report)) }],
  });
  const result = response.parsed_output;
  if (response.stop_reason !== 'end_turn' || !result?.resumo.trim()) return null;
  return {
    summary: result.resumo.trim().slice(0, 600),
    actions: result.acoes.filter(action => action.trim()).slice(0, 3).map(action => action.trim().slice(0, 280)),
  };
}
