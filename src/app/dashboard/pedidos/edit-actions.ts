'use server';
import { revalidatePath } from 'next/cache';
import { ZodError } from 'zod';
import { withTenant } from '@/server/db';
import { AppError } from '@/server/errors';
import { recordError } from '@/server/monitoring';
import { runAction, type ActionState } from '@/server/action';
import { requirePermission } from '@/server/authz/access';
import { clientIp, requireTenant } from '@/server/auth/next';
import { currentStore } from '@/server/menu/service';
import * as edit from '@/server/orders/edit';
import {
  editAddItemsSchema, editAddressSchema, editCustomerSchema, editItemNoteSchema, editPaymentSchema, editQuantitySchema, editValuesSchema,
} from '@/lib/order-edit-validation';
import { fieldErrors } from '@/lib/validation';
import { formatCents } from '@/lib/money';
import type { Permission } from '@/server/authz/catalog';

/**
 * Edição de pedido. Sessão → tenant → permissão; a loja vem do tenant da sessão.
 * Itens: `pedidos.criar`. Desconto, acréscimo e taxa: `descontos.aplicar`.
 * Pagamento, endereço e cliente: `pedidos.atualizar_status`.
 */
async function ctx(p: Permission) {
  const { user, access } = await requireTenant();
  requirePermission(access, p);
  return { tenantId: access.tenantId, userId: user.userId, ip: await clientIp() } satisfies edit.Actor;
}
type Tx = Parameters<Parameters<typeof withTenant>[1]>[0];
const inStore = <T>(a: edit.Actor, fn: (tx: Tx, storeId: string) => Promise<T>) => withTenant(a.tenantId, async tx => fn(tx, (await currentStore(tx)).id));
const done = () => revalidatePath('/dashboard', 'layout');
const saved = (r: { number: number; totalCents: number; summary: string }) => ({ ok: true, message: `Pedido #${r.number} alterado. ${r.summary} Total: ${formatCents(r.totalCents)}.` });
const form = (f: FormData) => Object.fromEntries(f);

export async function setQuantityAction(_: ActionState, f: FormData): Promise<ActionState> {
  return runAction(f, async () => {
    const a = await ctx('pedidos.criar');
    const d = editQuantitySchema.parse(form(f));
    const r = await inStore(a, (tx, s) => edit.setItemQuantity(tx, s, a, d.id, d.version, d.itemId, d.quantity));
    done();
    return saved(r);
  });
}

export async function setItemNoteAction(_: ActionState, f: FormData): Promise<ActionState> {
  return runAction(f, async () => {
    const a = await ctx('pedidos.criar');
    const d = editItemNoteSchema.parse(form(f));
    const r = await inStore(a, (tx, s) => edit.setItemNote(tx, s, a, d.id, d.version, d.itemId, d.notes));
    done();
    return saved(r);
  });
}

export async function setValuesAction(_: ActionState, f: FormData): Promise<ActionState> {
  return runAction(f, async () => {
    const a = await ctx('descontos.aplicar');
    const d = editValuesSchema.parse(form(f));
    const r = await inStore(a, (tx, s) => edit.setValues(tx, s, a, d));
    done();
    return saved(r);
  });
}

export async function setPaymentAction(_: ActionState, f: FormData): Promise<ActionState> {
  return runAction(f, async () => {
    const a = await ctx('pedidos.atualizar_status');
    const d = editPaymentSchema.parse(form(f));
    const r = await inStore(a, (tx, s) => edit.setPayment(tx, s, a, d));
    done();
    return saved(r);
  });
}

export async function setAddressAction(_: ActionState, f: FormData): Promise<ActionState> {
  return runAction(f, async () => {
    const a = await ctx('pedidos.atualizar_status');
    const d = editAddressSchema.parse(form(f));
    const r = await inStore(a, (tx, s) => edit.setAddress(tx, s, a, d));
    done();
    return saved(r);
  });
}

export async function setCustomerAction(_: ActionState, f: FormData): Promise<ActionState> {
  return runAction(f, async () => {
    const a = await ctx('pedidos.atualizar_status');
    const d = editCustomerSchema.parse(form(f));
    const r = await inStore(a, (tx, s) => edit.setCustomer(tx, s, a, d));
    done();
    return saved(r);
  });
}

export type AddState = { ok: true; message: string } | { ok: false; error: string; refresh?: boolean };

/** Itens novos (montados com o mesmo seletor do PDV). Preço recalculado no servidor. */
export async function addItemsAction(payload: unknown): Promise<AddState> {
  try {
    const a = await ctx('pedidos.criar');
    const d = editAddItemsSchema.parse(payload);
    const r = await inStore(a, (tx, s) => edit.addItems(tx, s, a, d.id, d.version, d.items));
    done();
    return saved(r) as AddState;
  } catch (err) {
    if (err instanceof ZodError) return { ok: false, error: Object.values(fieldErrors(err))[0] ?? 'Revise os itens.' };
    if (err instanceof AppError) return { ok: false, error: err.message, refresh: err.code === 'conflito' };
    await recordError(err, { source: 'acao', route: '/dashboard/pedidos' });
    return { ok: false, error: 'Não foi possível adicionar os itens. Tente de novo.' };
  }
}
