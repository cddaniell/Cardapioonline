import 'server-only';
import type { Tx } from '../db';
import * as z from 'zod';
import { aiConfigured } from '../whatsapp/ai';
import { asaasEnv } from '../payments/asaas';
import { providerConfigured } from './providers';

const clean = (max: number) => z.string().trim().toLowerCase().max(200).transform(v => v.replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, max));
/** Grava a origem da conta nova. Parâmetro do navegador: só texto curto e limpo, nunca derruba o cadastro. */
export async function recordSignupSource(tx: Tx, userId: string, raw: Record<string, unknown>) {
  const g = (k: string, max = 60) => clean(max).safeParse(raw[k]).data || null;
  const source = g('utm_source');
  if (!source) return;
  await tx`INSERT INTO signup_sources (user_id, source, medium, campaign, content)
    VALUES (${userId}, ${source}, ${g('utm_medium')}, ${g('utm_campaign', 80)}, ${g('utm_content', 80)}) ON CONFLICT DO NOTHING`;
}

/** Contas, lojas em teste e pagantes por origem. Pagante = fatura da plataforma paga, não intenção. */
export async function resultsBySource(tx: Tx) {
  return tx<{ source: string; campaign: string | null; contas: number; lojas: number; pagantes: number }[]>`
    SELECT s.source, s.campaign, count(DISTINCT s.user_id)::int AS contas, count(DISTINCT t.id)::int AS lojas,
           count(DISTINCT t.id) FILTER (WHERE EXISTS (SELECT 1 FROM platform_invoices i WHERE i.tenant_id = t.id AND i.status = 'paga'))::int AS pagantes
    FROM signup_sources s LEFT JOIN tenants t ON t.created_by = s.user_id
    GROUP BY s.source, s.campaign ORDER BY contas DESC LIMIT 50`;
}

export type LinkState = 'conectada' | 'pendente' | 'indisponivel';
export interface CentralLink { name: string; state: LinkState; detail: string }
/** Situação pelos nomes das variáveis. "Conectada" aqui quer dizer chave presente; a falha de uso aparece na tarefa. */
export function centralLinks(env: Record<string, string | undefined> = process.env): CentralLink[] {
  const has = (k: string) => !!env[k]?.trim();
  return [
    { name: 'Claude (Anthropic)', state: providerConfigured('anthropic', env) ? 'conectada' : 'pendente', detail: providerConfigured('anthropic', env) ? 'Chave presente no servidor.' : 'Falta o segredo ANTHROPIC_API_KEY.' },
    { name: 'OpenAI', state: providerConfigured('openai', env) ? 'conectada' : 'pendente', detail: providerConfigured('openai', env) ? 'Chave presente no servidor.' : 'Falta o segredo OPENAI_API_KEY.' },
    { name: 'Agendador', state: (env.CENTRAL_IA_JOB_TOKEN?.trim().length ?? 0) >= 32 ? 'conectada' : 'pendente', detail: (env.CENTRAL_IA_JOB_TOKEN?.trim().length ?? 0) >= 32 ? 'Aceita chamadas em /api/tarefas/central-ia.' : 'Sem ele, as tarefas andam só pelo botão Executar.' },
    { name: 'Instagram', state: 'indisponivel', detail: 'Ainda não construído. Precisa do app na Meta e da sua autorização. Hoje você publica e marca no calendário.' },
    { name: 'WhatsApp da NextMenu', state: 'indisponivel', detail: `O robô atual atende só as lojas${aiConfigured(env) ? '' : ' e está sem IA'}. Para vendas, use o link do WhatsApp no cadastro do interessado.` },
    { name: 'Meta Ads', state: 'indisponivel', detail: 'Ainda não construído. Orçamento de anúncios: R$ 0.' },
    { name: 'Asaas (mensalidades)', state: has('ASAAS_PLATFORM_API_KEY') && env.ASAAS_PLATFORM_BILLING_ENABLED === '1' ? 'conectada' : 'pendente', detail: has('ASAAS_PLATFORM_API_KEY') ? `Chave presente · ambiente ${asaasEnv() === 'producao' ? 'produção' : 'de testes'}.` : 'Falta ASAAS_PLATFORM_API_KEY.' },
    { name: 'Google Analytics e Search Console', state: 'indisponivel', detail: 'Não configurados.' },
  ];
}
