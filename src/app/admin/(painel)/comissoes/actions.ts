'use server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { withPlatform } from '@/server/db';
import { runAction, type ActionState } from '@/server/action';
import { clientIp, requirePlatformAdmin } from '@/server/auth/next';
import { saveProfile, setDefaultProfile, setProfileActive, setTenantBilling } from '@/server/billing/service';

/** "5,5" → 550 bp. Aceita vírgula ou ponto, até 2 casas. */
const percent = z.string().trim().transform(v => v.replace(',', '.')).refine(v => /^\d{1,3}(\.\d{1,2})?$/.test(v) && Number(v) <= 100, 'Percentual entre 0 e 100, com até 2 casas.').transform(v => Math.round(Number(v) * 100));
/** "R$ 1.234,56" → 123456. Vazio → null. */
const moneyOpt = z.string().trim().transform(v => v.replace(/[R$\s.]/g, '').replace(',', '.')).refine(v => v === '' || /^\d+(\.\d{1,2})?$/.test(v), 'Valor inválido.').transform(v => (v === '' ? null : Math.round(Number(v) * 100)));
const money = moneyOpt.refine(v => v !== null, 'Informe o valor.').transform(v => v as number);

export async function saveProfileAction(_: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requirePlatformAdmin(['superadmin']);
  return runAction(form, async () => {
    const raw = Object.fromEntries(form);
    const head = z.object({
      id: z.string().optional().transform(v => v || undefined).pipe(z.uuid().optional()),
      name: z.string().trim().min(2, 'Informe o nome.').max(60),
      description: z.string().trim().max(300).default(''),
      mode: z.enum(['fixo', 'faixas']),
      base: z.enum(['subtotal', 'total']),
      minFee: moneyOpt, maxFee: moneyOpt, monthlyCap: moneyOpt,
    }).parse(raw);
    const rateBps = head.mode === 'fixo' ? percent.parse(raw.rate ?? '') : null;
    const tiers = head.mode === 'faixas'
      ? [0, 1, 2, 3].filter(i => String(raw[`tierRate${i}`] ?? '').trim() !== '').map(i => ({
          startsAtCents: i === 0 ? 0 : money.parse(String(raw[`tierStart${i}`] ?? '')),
          rateBps: percent.parse(String(raw[`tierRate${i}`])),
        }))
      : [];
    await withPlatform(tx => saveProfile(tx, admin.userId, {
      name: head.name, description: head.description, mode: head.mode, base: head.base, rateBps, tiers,
      minFeeCents: head.minFee, maxFeeCents: head.maxFee, monthlyCapCents: head.monthlyCap,
    }, head.id));
    revalidatePath('/admin/comissoes');
    return { ok: true, message: head.id ? 'Perfil atualizado.' : 'Perfil criado.' };
  });
}


export async function profileStateFormAction(_: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requirePlatformAdmin(['superadmin']);
  return runAction(form, async () => {
    const d = z.object({ id: z.uuid(), op: z.enum(['padrao', 'ativar', 'desativar']) }).parse(Object.fromEntries(form));
    await withPlatform(tx => d.op === 'padrao' ? setDefaultProfile(tx, admin.userId, d.id) : setProfileActive(tx, admin.userId, d.id, d.op === 'ativar'));
    revalidatePath('/admin/comissoes');
    revalidatePath('/', 'layout');
    return { message: d.op === 'padrao' ? 'Perfil padrão alterado.' : d.op === 'ativar' ? 'Perfil ativado.' : 'Perfil desativado.' };
  });
}

export async function tenantBillingAction(_: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requirePlatformAdmin(['superadmin']);
  return runAction(form, async () => {
    const d = z.object({
      tenantId: z.uuid(),
      profileId: z.string().transform(v => v || null).pipe(z.uuid().nullable()),
      status: z.enum(['ativa', 'cortesia']),
    }).parse(Object.fromEntries(form));
    const ip = await clientIp();
    await withPlatform(tx => setTenantBilling(tx, admin.userId, d.tenantId, d.profileId, d.status, ip));
    revalidatePath('/admin/estabelecimentos');
    return { message: 'Taxa atualizada.' };
  });
}
