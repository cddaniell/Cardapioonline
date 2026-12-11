'use server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { withTenant } from '@/server/db';
import { runAction, type ActionState } from '@/server/action';
import { requirePermission } from '@/server/authz/access';
import { clientIp, requireTenant } from '@/server/auth/next';
import * as staff from '@/server/staff/service';
import { passwordSchema, phoneSchema } from '@/lib/validation';

async function ctx() {
  const { user, access } = await requireTenant();
  requirePermission(access, 'funcionarios.gerenciar');
  return { tenantId: access.tenantId, userId: user.userId, roleKey: access.roleKey, ip: await clientIp() } satisfies staff.StaffActor;
}
const done = () => revalidatePath('/dashboard/funcionarios');

const addSchema = z.object({
  name: z.string().trim().min(2, 'Informe o nome.').max(120),
  email: z.email('E-mail inválido.').trim().toLowerCase().max(254),
  whatsapp: phoneSchema,
  roleKey: z.string().min(1, 'Escolha o papel.'),
  password: passwordSchema,
});

export async function addStaffAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(form, async () => {
    const a = await ctx();
    const d = addSchema.parse(Object.fromEntries(form));
    const r = await withTenant(a.tenantId, tx => staff.addStaff(tx, a, d));
    done();
    return { ok: true, message: r.existing
      ? 'Pronto! Essa pessoa já tinha conta: ela entra com o e-mail e a senha dela de sempre.'
      : 'Pronto! Passe o e-mail e a senha inicial para a pessoa (pessoalmente ou no WhatsApp). Ela troca a senha em "Minha conta".' };
  });
}

export async function changeRoleAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(form, async () => {
    const a = await ctx();
    const d = z.object({ membershipId: z.uuid(), roleKey: z.string().min(1) }).parse(Object.fromEntries(form));
    await withTenant(a.tenantId, tx => staff.changeStaffRole(tx, a, d.membershipId, d.roleKey));
    done();
    return { ok: true, message: 'Papel alterado.' };
  });
}

export async function setActiveAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(form, async () => {
    const a = await ctx();
    const d = z.object({ membershipId: z.uuid(), active: z.enum(['0', '1']) }).parse(Object.fromEntries(form));
    await withTenant(a.tenantId, tx => staff.setStaffActive(tx, a, d.membershipId, d.active === '1'));
    done();
    return { ok: true, message: d.active === '1' ? 'Acesso reativado.' : 'Acesso desativado.' };
  });
}
