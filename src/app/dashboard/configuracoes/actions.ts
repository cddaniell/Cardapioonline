'use server';
import { revalidatePath } from 'next/cache';
import { z, ZodError } from 'zod';
import { withPlatform, withTenant } from '@/server/db';
import { isSlugAvailable } from '@/server/tenants/service';
import { changeStoreSlug } from '@/server/stores/slug';
import { slugProblem } from '@/lib/slug';
import { runAction, type ActionState } from '@/server/action';
import { AppError } from '@/server/errors';
import { requirePermission } from '@/server/authz/access';
import { clientIp, requireTenant } from '@/server/auth/next';
import { saveImage } from '@/server/media/storage';
import { currentStore } from '@/server/menu/service';
import * as ops from '@/server/stores/settings';
import { latLngSchema } from '@/lib/geo';
import { fulfillmentSchema, hoursSchema, specialDaySchema } from '@/lib/store-validation';
import { zoneSchema } from '@/lib/zone-validation';

type Perm = 'loja.configurar' | 'pedidos.atualizar_status';
/** Sessão → tenant → permissão → loja. Nada disso vem do navegador. */
async function ctx(permission: Perm = 'loja.configurar') {
  const { user, access } = await requireTenant();
  requirePermission(access, permission);
  const who: ops.Who = { tenantId: access.tenantId, userId: user.userId, ip: await clientIp() };
  return who;
}
const inStore = <T>(who: ops.Who, fn: (tx: Parameters<Parameters<typeof withTenant>[1]>[0], storeId: string) => Promise<T>) =>
  withTenant(who.tenantId, async tx => fn(tx, (await currentStore(tx)).id));
const done = () => { revalidatePath('/dashboard', 'layout'); };
/** Erros de validação das linhas (JSON) viram uma mensagem só, legível. */
const firstIssue = (e: unknown) => { if (e instanceof ZodError) throw new AppError('invalido', e.issues[0]?.message ?? 'Revise os dados.'); throw e; };

export async function storeImageAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(form, async () => {
    const who = await ctx();
    const which = z.enum(['logo', 'capa']).parse(form.get('which'));
    const remove = form.get('remove') === '1';
    const photo = form.get('photo');
    const file = photo instanceof File && photo.size > 0 ? new Uint8Array(await photo.arrayBuffer()) : null;
    if (!remove && !file) throw new AppError('invalido', 'Escolha uma imagem.');
    await inStore(who, async (tx, storeId) => {
      const imageId = file && !remove ? await saveImage(tx, { tenantId: who.tenantId, storeId, userId: who.userId }, file, which) : null;
      await ops.setStoreImage(tx, storeId, who, which, imageId);
    });
    done();
    return { ok: true, message: remove ? 'Imagem removida.' : which === 'logo' ? 'Logo atualizado.' : 'Capa atualizada.' };
  });
}

export async function saveHoursAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(form, async () => {
    const who = await ctx();
    const d = (() => { try { return hoursSchema.parse(Object.fromEntries(form)); } catch (e) { return firstIssue(e); } })();
    await inStore(who, (tx, storeId) => ops.saveWeeklyHours(tx, storeId, who, d.timezone, d.shifts, { city: d.city, state: d.state }));
    done();
    return { ok: true, message: 'Horários salvos.' };
  });
}

export async function addSpecialDayAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(form, async () => {
    const who = await ctx();
    const d = specialDaySchema.parse(Object.fromEntries(form));
    await inStore(who, (tx, storeId) => ops.addSpecialDay(tx, storeId, who, d));
    done();
    return { ok: true, message: 'Data especial salva.' };
  });
}

export async function removeSpecialDayAction(form: FormData) {
  const r = await runAction(form, async () => {
    const who = await ctx();
    const id = z.uuid().parse(form.get('id'));
    await inStore(who, (tx, storeId) => ops.removeSpecialDay(tx, storeId, who, id));
    done();
  });
  return r;
}

export async function saveFulfillmentAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(form, async () => {
    const who = await ctx();
    const d = (() => { try { return fulfillmentSchema.parse(Object.fromEntries(form)); } catch (e) { return firstIssue(e); } })();
    await inStore(who, (tx, storeId) => ops.saveFulfillment(tx, storeId, who, d));
    done();
    return { ok: true, message: 'Entrega e pagamento salvos.' };
  });
}

/** Pausar pedidos é operação do dia a dia: atendente e caixa também podem (permissão de status de pedidos). */
export async function pauseAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(form, async () => {
    const who = await ctx('pedidos.atualizar_status');
    const v = z.enum(['30', '60', '120', 'manual', 'off']).parse(form.get('pause'));
    await inStore(who, (tx, storeId) => ops.setPause(tx, storeId, who, v === 'off' ? { off: true } : { minutes: v === 'manual' ? null : Number(v) }));
    done();
    return { ok: true, message: v === 'off' ? 'Pedidos retomados.' : 'Pedidos pausados.' };
  });
}

export async function saveLocationAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(form, async () => {
    const who = await ctx();
    const raw = String(form.get('location') ?? '');
    const loc = latLngSchema.parse(raw ? JSON.parse(raw) : null);
    await inStore(who, (tx, storeId) => ops.saveStoreLocation(tx, storeId, who, loc));
    done();
    return { ok: true, message: loc ? 'Localização da loja salva.' : 'Localização removida.' };
  });
}

// Zonas de entrega no mapa
export async function saveZoneAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(form, async () => {
    const who = await ctx();
    const d = zoneSchema.parse(Object.fromEntries(form));
    await inStore(who, (tx, storeId) => ops.saveZone(tx, storeId, who, d));
    done();
    return { ok: true, message: d.id ? 'Zona salva.' : `Zona "${d.name}" criada.` };
  });
}

export async function archiveZoneAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(form, async () => {
    const who = await ctx();
    const id = z.uuid().parse(form.get('id'));
    await inStore(who, (tx, storeId) => ops.archiveZone(tx, storeId, who, id));
    done();
    return { ok: true, message: 'Zona apagada.' };
  });
}

export async function deliveryModeAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(form, async () => {
    const who = await ctx();
    const mode = z.enum(['bairros', 'mapa']).parse(form.get('mode'));
    const required = form.get('requireLocation') === 'on';
    await inStore(who, async (tx, storeId) => {
      await ops.setDeliveryMode(tx, storeId, who, mode);
      await ops.setRequireLocation(tx, storeId, who, required);
    });
    done();
    const where = mode === 'mapa' ? 'Pronto: a taxa agora sai da zona no mapa.' : 'Pronto: o cliente escolhe o bairro na lista.';
    return { ok: true, message: `${where} ${mode === 'mapa' || required ? 'A localização do cliente é obrigatória.' : 'A localização do cliente é opcional.'}` };
  });
}

/** Disponibilidade do link novo durante a digitação (só para quem configura a loja). */
export async function checkStoreSlugAction(raw: string): Promise<{ ok: boolean; message: string }> {
  const who = await ctx();
  const slug = String(raw ?? '').trim().toLowerCase();
  const problem = slugProblem(slug);
  if (problem) return { ok: false, message: problem };
  const store = await inStore(who, async (tx, storeId) => (await tx`SELECT id, slug FROM stores WHERE id = ${storeId}`)[0]);
  if (store.slug === slug) return { ok: false, message: 'Este já é o link do seu cardápio.' };
  const free = await withPlatform(tx => isSlugAvailable(tx, slug, store.id));
  return free ? { ok: true, message: 'Link disponível.' } : { ok: false, message: 'Este link já está em uso. Escolha outro.' };
}

export async function changeSlugAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(form, async () => {
    const who = await ctx();
    const slug = String(form.get('slug') ?? '').trim().toLowerCase();
    const problem = slugProblem(slug);
    if (problem) throw new AppError('invalido', problem);
    const storeId = await inStore(who, async (_tx, id) => id);
    if (!(await withPlatform(tx => isSlugAvailable(tx, slug, storeId)))) throw new AppError('conflito', 'Este link já está em uso. Escolha outro.');
    await inStore(who, (tx, id) => changeStoreSlug(tx, id, who, slug));
    done();
    revalidatePath('/loja/[slug]', 'page');
    return { ok: true, message: 'Link trocado. O link antigo continua levando para o cardápio.' };
  });
}
