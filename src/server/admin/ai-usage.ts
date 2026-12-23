import 'server-only';
import type { Tx } from '../db';

export interface AiUsageStore { storeId: string; name: string; respostas: number; audios: number; audioSeconds: number; costMicroUsd: number }
export interface AiUsageSummary {
  respostas: number; respostasMicroUsd: number;
  audios: number; audioSeconds: number; audiosMicroUsd: number;
  totalMicroUsd: number; days: number;
  stores: AiUsageStore[];
}

/** Custo real da IA e dos áudios desde o começo do mês (escopo de plataforma). */
export async function aiUsageThisMonth(tx: Tx, now = new Date(), timezone = 'America/Sao_Paulo'): Promise<AiUsageSummary> {
  const rows = await tx<{ store_id: string; name: string; respostas: number; resp_cost: string; audios: number; audio_s: string; audio_cost: string }[]>`
    WITH inicio AS (SELECT date_trunc('month', ${now}::timestamptz AT TIME ZONE ${timezone}) AT TIME ZONE ${timezone} AS t)
    SELECT u.store_id, s.name,
      count(*) FILTER (WHERE kind = 'resposta')::int AS respostas,
      coalesce(sum(cost_micro_usd) FILTER (WHERE kind = 'resposta'), 0)::text AS resp_cost,
      count(*) FILTER (WHERE kind = 'audio')::int AS audios,
      coalesce(sum(units) FILTER (WHERE kind = 'audio'), 0)::text AS audio_s,
      coalesce(sum(cost_micro_usd) FILTER (WHERE kind = 'audio'), 0)::text AS audio_cost
    FROM ai_usage u JOIN stores s ON s.id = u.store_id, inicio
    WHERE u.created_at >= inicio.t AND u.created_at <= ${now}
    GROUP BY u.store_id, s.name
    ORDER BY sum(cost_micro_usd) DESC`;
  const stores = rows.map(r => ({
    storeId: r.store_id, name: r.name, respostas: r.respostas, audios: r.audios, audioSeconds: Number(r.audio_s),
    costMicroUsd: Number(r.resp_cost) + Number(r.audio_cost),
  }));
  const sum = (f: (r: typeof rows[number]) => number) => rows.reduce((a, r) => a + f(r), 0);
  const respostasMicroUsd = sum(r => Number(r.resp_cost));
  const audiosMicroUsd = sum(r => Number(r.audio_cost));
  const day = Number(new Intl.DateTimeFormat('en-CA', { timeZone: timezone, day: 'numeric' }).format(now));
  return {
    respostas: sum(r => r.respostas), respostasMicroUsd,
    audios: sum(r => r.audios), audioSeconds: sum(r => Number(r.audio_s)), audiosMicroUsd,
    totalMicroUsd: respostasMicroUsd + audiosMicroUsd, days: day, stores,
  };
}
