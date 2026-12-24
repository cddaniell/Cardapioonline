import 'server-only';
import * as z from 'zod';
import type { Tx } from '../db';
import { audit } from '../audit';
import { AppError } from '../errors';
import { MONTHLY_PLANS, TRIAL_DAYS } from '@/lib/monthly-pricing';
import { formatCents } from '@/lib/money';
import { AVAILABLE } from '@/lib/availability';
import { BRAND } from '@/lib/brand';
import { demoStoreSlug } from '../plans';
import { appUrl } from '../mailer';
import { billingMetrics } from '../billing/invoices';
import type { Actor } from './settings';

export const CATEGORIES = { marca: 'Marca', publico: 'Público', estrategia: 'Estratégia', objecao: 'Objeção', resposta: 'Resposta aprovada', resultado: 'Resultado', aprendizado: 'Aprendizado', preferencia: 'Preferência do dono' } as const;
const PII = /[\w.+-]+@[\w-]+(\.[\w-]+)+|\(?\+?\d{2}\)?[\s.-]*9?\d{4}[\s.-]?\d{4}\b|\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/;
export const redact = (t: string) => t.replace(new RegExp(PII, 'g'), '[dado pessoal removido]');

export const knowledgeSchema = z.object({
  category: z.enum(Object.keys(CATEGORIES) as [keyof typeof CATEGORIES, ...(keyof typeof CATEGORIES)[]]),
  title: z.string().trim().min(3, 'Dê um título.').max(160),
  body: z.string().trim().min(3, 'Escreva o conteúdo.').max(6000, 'Use até 6.000 caracteres.')
    .refine(v => !PII.test(v), 'Tire e-mail, telefone ou CPF: dado pessoal fica só no Comercial.'),
});

export async function saveKnowledge(tx: Tx, a: Actor, input: unknown, id?: string) {
  const d = knowledgeSchema.parse(input);
  if (!id) {
    const [r] = await tx<{ id: string }[]>`INSERT INTO ai_knowledge (category, title, body, updated_by) VALUES (${d.category}, ${d.title}, ${d.body}, ${a.userId}) RETURNING id`;
    await tx`INSERT INTO ai_knowledge_versions (knowledge_id, version, title, body, saved_by) VALUES (${r.id}, 1, ${d.title}, ${d.body}, ${a.userId})`;
    await audit(tx, { actorUserId: a.userId, action: 'central_ia.memoria_criada', targetType: 'ai_knowledge', targetId: r.id, ip: a.ip });
    return r.id;
  }
  const [r] = await tx<{ version: number }[]>`
    UPDATE ai_knowledge SET category = ${d.category}, title = ${d.title}, body = ${d.body}, version = version + 1, updated_by = ${a.userId}, updated_at = now()
    WHERE id = ${id} RETURNING version`;
  if (!r) throw new AppError('nao_encontrado', 'Item da memória não encontrado.');
  await tx`INSERT INTO ai_knowledge_versions (knowledge_id, version, title, body, saved_by) VALUES (${id}, ${r.version}, ${d.title}, ${d.body}, ${a.userId})`;
  await audit(tx, { actorUserId: a.userId, action: 'central_ia.memoria_editada', targetType: 'ai_knowledge', targetId: id, metadata: { versao: r.version }, ip: a.ip });
  return id;
}

/** Restaurar grava uma versão nova com o texto antigo: o histórico nunca some. */
export async function restoreKnowledge(tx: Tx, a: Actor, id: string, version: number) {
  const [v] = await tx`SELECT v.title, v.body, k.category FROM ai_knowledge_versions v JOIN ai_knowledge k ON k.id = v.knowledge_id WHERE v.knowledge_id = ${id} AND v.version = ${version}`;
  if (!v) throw new AppError('nao_encontrado', 'Versão não encontrada.');
  await saveKnowledge(tx, a, v, id);
}
export async function setKnowledgeActive(tx: Tx, a: Actor, id: string, active: boolean) {
  await tx`UPDATE ai_knowledge SET active = ${active}, updated_by = ${a.userId}, updated_at = now() WHERE id = ${id}`;
  await audit(tx, { actorUserId: a.userId, action: active ? 'central_ia.memoria_reativada' : 'central_ia.memoria_arquivada', targetType: 'ai_knowledge', targetId: id, ip: a.ip });
}

export interface Knowledge { id: string; category: keyof typeof CATEGORIES; title: string; body: string; version: number; active: boolean; updated_at: Date }

/** Busca em português (radical das palavras). Qualquer palavra serve; as que casam mais vêm antes. */
export async function searchKnowledge(tx: Tx, q: string, limit = 8): Promise<Knowledge[]> {
  return tx<Knowledge[]>`
    WITH q AS (SELECT nullif(replace(plainto_tsquery('portuguese', ${q.slice(0, 2000)})::text, '&', '|'), '')::tsquery AS t)
    SELECT id, category, title, body, version, active, updated_at FROM ai_knowledge, q
    WHERE active AND search @@ q.t ORDER BY ts_rank(search, q.t) DESC, updated_at DESC LIMIT ${limit}`;
}

/** Fatos do produto lidos do código e do banco na hora: preço e recurso nunca ficam velhos na memória. */
export async function officialFacts(): Promise<string> {
  const demo = await demoStoreSlug().catch(() => null);
  const url = appUrl();
  const on = (v: boolean) => (v ? 'disponível' : 'AINDA NÃO disponível, não anunciar');
  return [
    `Marca: ${BRAND.nome}. Slogan: ${BRAND.slogan} Cores: laranja ${BRAND.cores.laranja}, preto ${BRAND.cores.preto}, grafite ${BRAND.cores.grafite}.`,
    `Planos mensais (todos com todos os recursos; muda a quantidade de pedidos online concluídos no mês e de respostas da IA por dia): ${MONTHLY_PLANS.map((p, i) => `${p.short} ${formatCents(p.cents)} (${p.maxOrders ? `até ${p.maxOrders}` : `acima de ${MONTHLY_PLANS[i - 1].maxOrders}`} pedidos, ${p.aiDaily} respostas de IA por dia)`).join('; ')}.`,
    `${TRIAL_DAYS} dias grátis depois de assinar, uma vez por loja e por CPF ou CNPJ. Não há taxa por pedido. Pedidos de balcão e mesa não contam no limite. A loja não é bloqueada ao passar do limite: a fatura do mês sai no plano da quantidade de pedidos.`,
    `Cardápio com link e QR Code, fotos, tamanhos, adicionais, pizza com vários sabores: ${on(AVAILABLE.cardapio)}. O cliente não instala aplicativo, mas PRECISA criar conta para pedir.`,
    `Pedido no painel com aviso sonoro e mensagem pronta para o WhatsApp da loja: ${on(AVAILABLE.pedidos && AVAILABLE.painelPedidos)}.`,
    `Balcão (PDV), mesas, cozinha e entregas: ${on(AVAILABLE.operacao)}. Estoque, caixa e financeiro: ${on(AVAILABLE.financeiro)}. Cupons, fidelidade por pontos e avaliações: disponíveis.`,
    `Robô do WhatsApp com IA: disponível, cada loja conecta o próprio número pela API oficial da Meta. Pix online: ${on(AVAILABLE.pixOnline)}.`,
    'Ficha técnica, compras, cashback e integração com aplicativos de entrega: NÃO existem, não anunciar.',
    `Site: ${url}. Cadastro: ${url}/cadastro. Cardápio de exemplo: ${demo ? `${url}/loja/${demo} (só para ver, não recebe pedidos)` : 'NÃO está no ar, não prometer link de exemplo'}.`,
    'Orçamento de anúncios: R$ 0. Clientes e depoimentos que podem ser citados: nenhum.',
  ].map(l => `- ${l}`).join('\n');
}

/** Números reais, sem dado pessoal, para as análises. */
export async function realNumbers(tx: Tx): Promise<string> {
  const b = await billingMetrics(tx);
  const leads = await tx<{ stage: string; n: number }[]>`SELECT stage, count(*)::int AS n FROM sales_leads GROUP BY stage`;
  const src = await tx<{ source: string; n: number }[]>`SELECT source, count(*)::int AS n FROM signup_sources GROUP BY source ORDER BY n DESC LIMIT 10`;
  const [p] = await tx`SELECT count(*) FILTER (WHERE status = 'publicado')::int AS pub, count(*) FILTER (WHERE status = 'aprovado')::int AS apr FROM content_posts`;
  const loss = await tx<{ loss_reason: string; n: number }[]>`SELECT loss_reason, count(*)::int AS n FROM sales_leads WHERE stage = 'perdido' GROUP BY loss_reason ORDER BY n DESC LIMIT 5`;
  return [
    `Lojas pagando: ${b.active}. Em teste grátis: ${b.trial}. Sem assinar: ${b.pending}. Receita mensal prevista: ${formatCents(b.mrrCents)}.`,
    `Interessados por etapa: ${leads.length ? leads.map(l => `${l.stage} ${l.n}`).join(', ') : 'nenhum cadastrado'}.`,
    `Contas novas com origem registrada: ${src.length ? src.map(s => `${s.source} ${s.n}`).join(', ') : 'nenhuma'}.`,
    `Motivos de perda: ${loss.length ? loss.map(l => `${redact(l.loss_reason)} (${l.n})`).join('; ') : 'nenhum'}.`,
    `Posts publicados: ${p.pub}. Aprovados esperando publicação: ${p.apr}.`,
    'Alcance, seguidores, cliques e custo de anúncio: não disponíveis (Instagram e Meta Ads não conectados).',
  ].map(l => `- ${l}`).join('\n');
}

export async function contextFor(tx: Tx, query: string, withNumbers: boolean, facts: string): Promise<string> {
  const always = await tx<Knowledge[]>`SELECT id, category, title, body, version, active, updated_at FROM ai_knowledge WHERE active AND category IN ('marca', 'preferencia') ORDER BY updated_at DESC LIMIT 6`;
  const found = await searchKnowledge(tx, query, 6);
  const items = [...new Map([...always, ...found].map(k => [k.id, k])).values()];
  return [facts, withNumbers ? `Números reais agora:\n${await realNumbers(tx)}` : '',
    items.length ? `Memória:\n${items.map(k => `- [${CATEGORIES[k.category]}] ${k.title}: ${k.body.slice(0, 1500)}`).join('\n')}` : ''].filter(Boolean).join('\n\n');
}
