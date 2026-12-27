/**
 * Loja de demonstração para revisar o painel (só bancos locais/descartáveis).
 * Uso: DATABASE_URL=postgres://.../cardapio_e2e_um npx tsx --conditions react-server tests/support/demo-painel.ts
 * Cria "Pizzaria Demonstração" (demo-painel@exemplo.test / senha-forte-123) com vendas dos últimos 20 dias,
 * pedidos abertos (um parado), comanda aberta, pedido de teste, cancelado e estoque baixo.
 */
import { randomUUID } from 'node:crypto';
import { withPlatform, withTenant } from '@/server/db';
import { registerUser } from '@/server/auth/service';
import { createTenantWithStore } from '@/server/tenants/service';
import { setCourtesy } from '@/server/billing/subscription';
import * as pos from '@/server/pos/service';
import { counterSaleSchema } from '@/lib/pos-validation';

process.env.APP_ENCRYPTION_KEY ??= 'chave-de-desenvolvimento-com-mais-de-32-caracteres';
const url = process.env.DATABASE_URL ?? '';
if (!/test|e2e|local/.test(url)) throw new Error('Use só com banco local de teste.');

async function main() {
  const email = process.env.DEMO_EMAIL ?? 'demo-painel@exemplo.test';
  const slug = `pizzaria-demo-${randomUUID().slice(0, 6)}`;
  const { userId, tenantId, storeId } = await withPlatform(async tx => {
    await tx`DELETE FROM users WHERE email = ${email} AND NOT EXISTS (SELECT 1 FROM tenant_memberships m WHERE m.user_id = users.id)`;
    const [old] = await tx`SELECT id FROM users WHERE email = ${email}`;
    if (old) throw new Error(`Já existe ${email}. Use DEMO_EMAIL=outro@exemplo.test`);
    const userId = await registerUser(tx, { fullName: 'Dona Demonstração', email, phone: '11999990000', whatsapp: '11999990000', password: 'senha-forte-123' });
    await tx`UPDATE users SET email_verified_at = now() WHERE id = ${userId}`;
    const r = await createTenantWithStore(tx, userId, { name: 'Pizzaria Demonstração', slug, segment: 'Pizzaria', whatsapp: '11988887777' }, { starterMenu: true });
    await setCourtesy(tx, { userId }, r.tenantId, true);
    return { userId, ...r };
  });
  const who = { tenantId, userId };
  const ids = await withTenant(tenantId, async tx => {
    for (let d = 0; d < 7; d++) await tx`INSERT INTO business_hours (tenant_id, store_id, weekday, opens_at, closes_at) VALUES (${tenantId}, ${storeId}, ${d}, '00:00', '23:59')`;
    await tx`UPDATE stores SET is_published = true WHERE id = ${storeId}`;
    const [b] = await tx`SELECT id FROM products WHERE store_id = ${storeId} AND name = 'X-Burguer'`;
    const [r] = await tx`SELECT id FROM products WHERE store_id = ${storeId} AND name LIKE 'Refrigerante%'`;
    await tx`UPDATE products SET stock_tracked = true, stock_qty = 3, stock_min = 5 WHERE id = ${r.id}`;
    return { burger: b.id as string, soda: r.id as string };
  });
  const sell = (qty: number, payment: 'dinheiro' | 'cartao' | 'pix' = 'pix') => withTenant(tenantId, tx => pos.createCounterSale(tx, storeId, who, counterSaleSchema.parse({
    idempotencyKey: randomUUID(), expectedTotalCents: 2500 * qty,
    items: [{ productId: ids.burger, options: [], quantity: qty }],
    customerName: 'Cliente', phone: '', payment, changeFor: '', notes: '', sendToKitchen: false,
  })));
  // Vendas dos últimos 20 dias (concluídas), com horário variado.
  for (let d = 20; d >= 1; d--) {
    for (let k = 0; k < 2 + (d % 4); k++) {
      const o = await sell(1 + ((d + k) % 3), k % 2 ? 'dinheiro' : 'pix');
      await withPlatform(tx => tx`UPDATE orders SET status = 'concluido', created_at = now() - ${`${d} days`}::interval - ${`${(k * 3 + d) % 9} hours`}::interval WHERE id = ${o.orderId}`);
    }
  }
  // Hoje: concluídos, abertos, um parado, um de teste, um cancelado e uma comanda aberta.
  for (let k = 0; k < 4; k++) await sell(1 + (k % 2));
  const novo = await sell(2); const parado = await sell(1); const teste = await sell(1); const cancel = await sell(3); const tab = await sell(2);
  await withPlatform(async tx => {
    await tx`UPDATE orders SET status = 'novo' WHERE id IN (${novo.orderId}, ${parado.orderId})`;
    await tx`UPDATE orders SET created_at = now() - interval '25 minutes' WHERE id = ${parado.orderId}`;
    await tx`UPDATE orders SET is_test = true WHERE id = ${teste.orderId}`;
    await tx`UPDATE orders SET status = 'cancelado', cancel_reason = 'Cliente desistiu' WHERE id = ${cancel.orderId}`;
    const [mesa] = await tx`INSERT INTO store_tables (tenant_id, store_id, name) VALUES (${tenantId}, ${storeId}, 'Mesa Demonstração') RETURNING id`;
    await tx`UPDATE orders SET channel = 'mesa', table_id = ${mesa.id}, status = 'confirmado', tab_open = true WHERE id = ${tab.orderId}`;
  });
  console.log(JSON.stringify({ email, password: 'senha-forte-123', slug, tenantId, storeId }));
}
main().then(() => process.exit(0), e => { console.error(e); process.exit(1); });
