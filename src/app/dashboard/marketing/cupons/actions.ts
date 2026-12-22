'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { couponCode } from '@/lib/coupon';
import { zonedToUtc } from '@/lib/hours';
import { parseMoney } from '@/lib/money';
import { runAction, type ActionState } from '@/server/action';
import { requireTenant } from '@/server/auth/next';
import { requirePermission } from '@/server/authz/access';
import { requireFeature } from '@/server/authz/entitlements';
import { withTenant } from '@/server/db';
import { createCoupon, disableCoupon } from '@/server/marketing/coupons';
import { AppError } from '@/server/errors';
import { storeForOrders } from '@/server/orders/admin';

const money = z.string().transform(value => parseMoney(value))
  .refine(value => value !== null && value > 0 && value <= 10000000, 'Informe um valor válido.');
const data = z.discriminatedUnion('operation', [
  z.object({ operation: z.literal('create'), code: couponCode, discount: money, minimum: money,
    max: z.coerce.number().int().min(1).max(100000), expires: z.union([z.iso.date(), z.literal('')]) }),
  z.object({ operation: z.literal('disable'), id: z.uuid() }),
]);

export async function couponAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(form, async () => {
    const { user, access } = await requireTenant();
    requirePermission(access, 'marketing.gerenciar');
    requireFeature(access.entitlements, 'campanhas');
    const input = data.parse(Object.fromEntries(form));
    const slug = await withTenant(access.tenantId, async tx => {
      const store = await storeForOrders(tx);
      const actor = { tenantId: access.tenantId, userId: user.userId };
      if (input.operation === 'disable') await disableCoupon(tx, store.id, actor, input.id);
      else {
        if (input.discount! >= input.minimum!) throw new AppError('invalido', 'O valor mínimo precisa ser maior que o desconto.');
        const expiresAt = input.expires ? (() => {
          const [year, month, day] = input.expires.split('-').map(Number);
          return zonedToUtc(year, month, day, 1440, store.timezone);
        })() : null;
        if (expiresAt && expiresAt <= new Date()) throw new AppError('invalido', 'Escolha uma data futura.');
        await createCoupon(tx, store.id, actor, { code: input.code, discount: input.discount!, minimum: input.minimum!, max: input.max, expiresAt });
      }
      return store.slug;
    });
    revalidatePath('/dashboard/marketing/cupons');
    revalidatePath('/loja/' + slug + '/finalizar');
    return { ok: true, message: input.operation === 'create' ? 'Cupom criado.' : 'Cupom desativado.' };
  });
}
