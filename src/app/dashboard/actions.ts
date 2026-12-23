'use server';
import { loadSubscription, phaseOf } from '@/server/billing/subscription';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { withPlatform, withTenant } from '@/server/db';
import { runAction, type ActionState } from '@/server/action';
import { audit } from '@/server/audit';
import { AppError } from '@/server/errors';
import { requirePermission } from '@/server/authz/access';
import { clientIp, requireTenant, requireUser } from '@/server/auth/next';
import { phoneSchema } from '@/lib/validation';
import { emailConfirmationRequired } from '@/server/mailer';

/** Troca o estabelecimento ativo. Só aceita tenants em que o usuário tem vínculo ativo. */
export async function switchTenantAction(form: FormData) {
  const user = await requireUser();
  const tenantId = z.uuid().safeParse(form.get('tenantId'));
  if (!tenantId.success) return;
  await withPlatform(tx => tx`
    UPDATE sessions SET active_tenant_id = ${tenantId.data}
    WHERE id = ${user.sessionId}
      AND EXISTS (SELECT 1 FROM tenant_memberships WHERE user_id = ${user.userId} AND tenant_id = ${tenantId.data} AND status = 'ativo')`);
  revalidatePath('/dashboard', 'layout');
}

const optionalText = (max: number) => z.string().trim().max(max).transform(v => v || null);
const storeSettingsSchema = z.object({
  storeId: z.uuid(),
  name: z.string().trim().min(2, 'Informe o nome.').max(120),
  description: z.string().trim().max(600, 'Máximo de 600 caracteres.'),
  whatsapp: phoneSchema,
  phone: z.string().transform(v => v.replace(/\D/g, '') || null).refine(v => v === null || /^[0-9]{10,13}$/.test(v), 'Telefone inválido.'),
  instagram: optionalText(60).refine(v => v === null || /^@?[A-Za-z0-9._]{1,30}$/.test(v), 'Informe só o usuário, ex.: @minhaloja'),
  postalCode: z.string().transform(v => v.replace(/\D/g, '') || null).refine(v => v === null || v.length === 8, 'CEP com 8 dígitos.'),
  street: optionalText(160), number: optionalText(20), complement: optionalText(80), district: optionalText(80), city: optionalText(80),
  state: z.string().trim().toUpperCase().transform(v => v || null).refine(v => v === null || /^[A-Z]{2}$/.test(v), 'UF com 2 letras.'),
  primaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Cor inválida.'),
  secondaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Cor inválida.'),
});

export async function updateStoreAction(_: ActionState, form: FormData): Promise<ActionState> {
  const { user, access } = await requireTenant();
  return runAction(form, async () => {
    requirePermission(access, 'loja.configurar');
    const d = storeSettingsSchema.parse(Object.fromEntries(form));
    const ip = await clientIp();
    await withTenant(access.tenantId, async tx => {
      const r = await tx`
        UPDATE stores SET name = ${d.name}, description = ${d.description}, whatsapp = ${d.whatsapp}, phone = ${d.phone},
          instagram = ${d.instagram?.replace(/^@/, '') ?? null}, postal_code = ${d.postalCode}, street = ${d.street}, number = ${d.number},
          complement = ${d.complement}, district = ${d.district}, city = ${d.city}, state = ${d.state},
          primary_color = ${d.primaryColor}, secondary_color = ${d.secondaryColor}
        WHERE id = ${d.storeId} AND deleted_at IS NULL`;
      if (r.count === 0) throw new AppError('nao_encontrado', 'Loja não encontrada.');
      await audit(tx, { tenantId: access.tenantId, actorUserId: user.userId, action: 'loja.atualizada', targetType: 'store', targetId: d.storeId, ip });
    });
    revalidatePath('/dashboard', 'layout');
    return { message: 'Alterações salvas.' };
  });
}

export async function setPublishedAction(_: ActionState, form: FormData): Promise<ActionState> {
  const { user, access } = await requireTenant();
  return runAction(form, async () => {
    requirePermission(access, 'loja.publicar');
    const { storeId, publish } = z.object({ storeId: z.uuid(), publish: z.enum(['1', '0']) }).parse(Object.fromEntries(form));
    // Confirmação só é exigida quando o envio de e-mail está ligado (ver docs/REGRAS-DE-NEGOCIO.md).
    if (publish === '1' && !user.emailVerified && emailConfirmationRequired()) throw new AppError('proibido', 'Confirme seu e-mail antes de publicar o cardápio.');
    if (publish === '1' && access.entitlements.restricted) throw new AppError('recurso_indisponivel', 'Regularize a mensalidade em atraso para publicar.');
    await withTenant(access.tenantId, async tx => {
      if (publish === '1' && !access.support && phaseOf(await loadSubscription(tx, access.tenantId)) === 'assinar') throw new AppError('recurso_indisponivel', 'Escolha um plano para publicar o cardápio.');
      const r = await tx`UPDATE stores SET is_published = ${publish === '1'} WHERE id = ${storeId} AND deleted_at IS NULL`;
      if (r.count === 0) throw new AppError('nao_encontrado', 'Loja não encontrada.');
      await audit(tx, { tenantId: access.tenantId, actorUserId: user.userId, action: publish === '1' ? 'loja.publicada' : 'loja.despublicada', targetType: 'store', targetId: storeId });
    });
    revalidatePath('/dashboard', 'layout');
    return { message: publish === '1' ? 'Cardápio publicado.' : 'Cardápio despublicado.' };
  });
}
