import type { Tx } from '../db';

/**
 * Ativação das primeiras lojas: o que falta para a loja começar a vender (painel da loja)
 * e onde as lojas param no caminho (painel do superadministrador). Pedidos de teste e lojas
 * de demonstração nunca contam como venda.
 */
export interface SetupStep { key: string; label: string; done: boolean; href?: string }

export async function storeSetup(tx: Tx, storeId: string): Promise<{ steps: SetupStep[]; percent: number; testOrders: number }> {
  const [r] = await tx`
    SELECT s.logo_image_id IS NOT NULL AS logo, s.is_published, s.accepts_delivery,
      (SELECT count(*)::int FROM products p WHERE p.store_id = s.id AND p.archived_at IS NULL) AS products,
      (SELECT count(*)::int FROM business_hours h WHERE h.store_id = s.id) AS hours,
      (SELECT count(*)::int FROM delivery_areas a WHERE a.store_id = s.id AND a.is_active) AS areas,
      (SELECT count(*)::int FROM orders o WHERE o.store_id = s.id AND o.is_test) AS tests
    FROM stores s WHERE s.id = ${storeId}`;
  const steps: SetupStep[] = [
    { key: 'logo', label: 'Logo da loja', done: r.logo, href: '/dashboard/configuracoes' },
    { key: 'produtos', label: 'Produtos cadastrados', done: r.products > 0, href: '/dashboard/cardapio' },
    { key: 'horarios', label: 'Horários de funcionamento', done: r.hours > 0, href: '/dashboard/configuracoes/horarios' },
    ...(r.accepts_delivery ? [{ key: 'bairros', label: 'Bairros de entrega', done: r.areas > 0, href: '/dashboard/configuracoes/entrega' }] : []),
    { key: 'publicar', label: 'Cardápio publicado', done: r.is_published },
    { key: 'teste', label: 'Pedido de teste feito', done: r.tests > 0, href: '/dashboard/pedidos' },
  ];
  return { steps, percent: Math.round(100 * steps.filter(s => s.done).length / steps.length), testOrders: r.tests };
}

/** Funil das lojas (escopo de plataforma). Lojas de demonstração ficam de fora. */
export async function activationFunnel(tx: Tx) {
  const [f] = await tx`
    WITH base AS (
      SELECT s.id, s.is_published,
        EXISTS (SELECT 1 FROM products p WHERE p.store_id = s.id AND p.archived_at IS NULL) AS com_produto,
        EXISTS (SELECT 1 FROM orders o WHERE o.store_id = s.id AND NOT o.is_test AND o.status NOT IN ('cancelado', 'aguardando_pagamento')) AS com_pedido,
        EXISTS (SELECT 1 FROM orders o WHERE o.store_id = s.id AND NOT o.is_test AND o.status NOT IN ('cancelado', 'aguardando_pagamento') AND o.created_at > now() - interval '7 days') AS vendendo
      FROM stores s JOIN tenants t ON t.id = s.tenant_id
      WHERE s.deleted_at IS NULL AND t.deleted_at IS NULL AND NOT s.is_demo)
    SELECT count(*)::int AS cadastradas, count(*) FILTER (WHERE com_produto)::int AS com_produto,
      count(*) FILTER (WHERE is_published AND com_produto)::int AS publicadas, count(*) FILTER (WHERE com_pedido)::int AS com_pedido,
      count(*) FILTER (WHERE vendendo)::int AS vendendo
    FROM base`;
  return { registered: f.cadastradas as number, withProducts: f.com_produto as number, published: f.publicadas as number, firstOrder: f.com_pedido as number, selling7d: f.vendendo as number };
}

export type StallStep = 'sem_produto' | 'nao_publicada' | 'sem_pedido' | 'parou_de_vender';
export const STALL_LABEL: Record<StallStep, string> = {
  sem_produto: 'Sem produtos', nao_publicada: 'Não publicou', sem_pedido: 'Publicada, sem pedido real', parou_de_vender: 'Sem pedido há 7 dias',
};

/** Lojas paradas em algum passo, das mais antigas para as mais novas (quem ligar primeiro). */
export async function stalledStores(tx: Tx) {
  const rows = await tx`
    SELECT * FROM (
      SELECT t.id AS tenant_id, t.name AS tenant_name, s.name AS store_name, s.slug, s.whatsapp, s.created_at,
        (SELECT max(o.created_at) FROM orders o WHERE o.store_id = s.id AND NOT o.is_test AND o.status NOT IN ('cancelado', 'aguardando_pagamento')) AS last_order,
        CASE
          WHEN NOT EXISTS (SELECT 1 FROM products p WHERE p.store_id = s.id AND p.archived_at IS NULL) THEN 'sem_produto'
          WHEN NOT s.is_published THEN 'nao_publicada'
          WHEN NOT EXISTS (SELECT 1 FROM orders o WHERE o.store_id = s.id AND NOT o.is_test AND o.status NOT IN ('cancelado', 'aguardando_pagamento')) THEN 'sem_pedido'
          WHEN NOT EXISTS (SELECT 1 FROM orders o WHERE o.store_id = s.id AND NOT o.is_test AND o.status NOT IN ('cancelado', 'aguardando_pagamento') AND o.created_at > now() - interval '7 days') THEN 'parou_de_vender'
        END AS step
      FROM stores s JOIN tenants t ON t.id = s.tenant_id
      WHERE s.deleted_at IS NULL AND t.deleted_at IS NULL AND t.status = 'ativo' AND NOT s.is_demo) x
    WHERE step IS NOT NULL
    ORDER BY created_at LIMIT 100`;
  return rows.map(r => ({
    tenantId: r.tenant_id as string, tenantName: r.tenant_name as string, storeName: r.store_name as string, slug: r.slug as string,
    whatsapp: r.whatsapp as string | null, createdAt: r.created_at as Date, lastOrder: r.last_order as Date | null, step: r.step as StallStep,
  }));
}

/** Loja de demonstração publicada (para o link "ver um cardápio de exemplo" do site). */
export async function demoStoreSlug(tx: Tx) {
  const [r] = await tx`
    SELECT s.slug FROM stores s JOIN tenants t ON t.id = s.tenant_id
    WHERE s.is_demo AND s.is_published AND s.deleted_at IS NULL AND t.status = 'ativo' AND t.deleted_at IS NULL
    ORDER BY s.created_at LIMIT 1`;
  return (r?.slug as string | undefined) ?? null;
}
