'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { withTenant } from '@/server/db';
import { runAction, type ActionState } from '@/server/action';
import { AppError } from '@/server/errors';
import { can, requirePermission } from '@/server/authz/access';
import { clientIp, requireTenant } from '@/server/auth/next';
import { saveImage } from '@/server/media/storage';
import * as menu from '@/server/menu/service';
import { categorySchema, comboSchema, optionGroupSchema, productSchema, readRows, bulkPriceSchema } from '@/lib/menu-validation';
import { OPTION_TEMPLATE_KEYS } from '@/lib/menu-templates';

/** Contexto comum: sessão → tenant → permissão → loja. Nada disso vem do navegador. */
async function ctx(permission: 'cardapio.editar' = 'cardapio.editar') {
  const { user, access } = await requireTenant();
  requirePermission(access, permission);
  const actor: menu.Actor = { tenantId: access.tenantId, userId: user.userId, canChangePrice: can(access, 'precos.alterar'), ip: await clientIp() };
  return { access, actor };
}

const done = () => revalidatePath('/dashboard/cardapio', 'layout');
const uuid = (v: FormDataEntryValue | null) => z.uuid().parse(v);

// Categorias
export async function saveCategoryAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(form, async () => {
    const { actor } = await ctx();
    const d = categorySchema.parse(Object.fromEntries(form));
    await withTenant(actor.tenantId, async tx => menu.saveCategory(tx, (await menu.currentStore(tx)).id, actor, d));
    done();
    return { ok: true, message: d.id ? 'Categoria salva.' : 'Categoria criada.' };
  });
}

/** Ações rápidas da lista (um toque): mostrar/ocultar, mover, esgotar, destacar, duplicar, arquivar. */
export async function quickAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(form, async () => {
    const { actor } = await ctx();
    const op = z.enum(['cat-show', 'cat-hide', 'cat-up', 'cat-down', 'cat-archive', 'prod-available', 'prod-soldout', 'prod-up', 'prod-down', 'prod-feature', 'prod-unfeature', 'prod-duplicate', 'prod-archive', 'prod-restore', 'group-archive']).parse(form.get('op'));
    const id = uuid(form.get('id'));
    const message = await withTenant(actor.tenantId, async tx => {
      const storeId = (await menu.currentStore(tx)).id;
      switch (op) {
        case 'cat-show': case 'cat-hide': await menu.setCategoryVisible(tx, storeId, id, op === 'cat-show'); return op === 'cat-show' ? 'Categoria visível.' : 'Categoria oculta.';
        case 'cat-up': case 'cat-down': await menu.moveCategory(tx, storeId, id, op === 'cat-up' ? -1 : 1); return undefined;
        case 'cat-archive': await menu.archiveCategory(tx, storeId, actor, id); return 'Categoria arquivada.';
        case 'prod-available': case 'prod-soldout': await menu.setProductFlag(tx, storeId, actor, id, 'available', op === 'prod-available'); return op === 'prod-available' ? 'Produto disponível.' : 'Produto marcado como esgotado.';
        case 'prod-feature': case 'prod-unfeature': await menu.setProductFlag(tx, storeId, actor, id, 'featured', op === 'prod-feature'); return op === 'prod-feature' ? 'Produto em destaque.' : 'Destaque removido.';
        case 'prod-up': case 'prod-down': await menu.moveProduct(tx, storeId, id, op === 'prod-up' ? -1 : 1); return undefined;
        case 'prod-duplicate': await menu.duplicateProduct(tx, storeId, actor, id); return 'Produto duplicado. A cópia está como esgotada: revise e libere.';
        case 'prod-archive': case 'prod-restore': await menu.setProductArchived(tx, storeId, actor, id, op === 'prod-archive'); return op === 'prod-archive' ? 'Produto arquivado.' : 'Produto restaurado.';
        case 'group-archive': await menu.archiveOptionGroup(tx, storeId, actor, id); return 'Grupo arquivado.';
      }
    });
    done();
    return { ok: true, message };
  });
}

// Produtos
export async function saveProductAction(_: ActionState, form: FormData): Promise<ActionState> {
  let savedId: string | null = null;
  const state = await runAction(form, async () => {
    const { actor } = await ctx();
    const raw = Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === 'string'));
    const d = productSchema.parse({
      ...raw,
      id: raw.id || undefined,
      sizes: form.get('hasSizes') ? readRows(form, 'sizes', ['id', 'name', 'price']) : [],
      groupIds: form.getAll('groupIds').map(String),
    });
    const photo = form.get('photo');
    const file = photo instanceof File && photo.size > 0 ? new Uint8Array(await photo.arrayBuffer()) : null;
    savedId = await withTenant(actor.tenantId, async tx => {
      const storeId = (await menu.currentStore(tx)).id;
      const imageId = file ? await saveImage(tx, { tenantId: actor.tenantId, storeId, userId: actor.userId }, file) : null;
      return menu.saveProduct(tx, storeId, actor, d, imageId);
    });
    done();
    if (d.id) return { ok: true, message: 'Produto salvo.' };
  });
  if (savedId && !state?.message) redirect(`/dashboard/cardapio?salvo=${savedId}`);
  return state;
}

// Combos
/** Lê as etapas do formulário: steps.0.name, steps.0.min, steps.0.max, steps.0.p (produtos marcados), steps.0.extra.<produto>. */
function readSteps(form: FormData) {
  const idx = new Set<number>();
  for (const k of form.keys()) { const m = k.match(/^steps\.(\d)\.name$/); if (m) idx.add(Number(m[1])); }
  return [...idx].sort((a, b) => a - b).map(i => ({
    name: String(form.get(`steps.${i}.name`) ?? ''), min: form.get(`steps.${i}.min`) ?? 1, max: form.get(`steps.${i}.max`) ?? 1,
    items: form.getAll(`steps.${i}.p`).map(String).map(productId => ({ productId, extra: String(form.get(`steps.${i}.extra.${productId}`) ?? '') })),
  }));
}

export async function saveComboAction(_: ActionState, form: FormData): Promise<ActionState> {
  let savedId: string | null = null;
  const state = await runAction(form, async () => {
    const { actor } = await ctx();
    const raw = Object.fromEntries([...form.entries()].filter(([k, v]) => typeof v === 'string' && !k.startsWith('steps.')));
    const d = comboSchema.parse({ ...raw, id: raw.id || undefined, steps: readSteps(form), groupIds: form.getAll('groupIds').map(String) });
    const photo = form.get('photo');
    const file = photo instanceof File && photo.size > 0 ? new Uint8Array(await photo.arrayBuffer()) : null;
    savedId = await withTenant(actor.tenantId, async tx => {
      const storeId = (await menu.currentStore(tx)).id;
      const imageId = file ? await saveImage(tx, { tenantId: actor.tenantId, storeId, userId: actor.userId }, file) : null;
      return menu.saveCombo(tx, storeId, actor, d, imageId);
    });
    done();
    if (d.id) return { ok: true, message: 'Combo salvo.' };
  });
  if (savedId && !state?.message) redirect(`/dashboard/cardapio?salvo=${savedId}`);
  return state;
}

/** Cria um grupo de adicionais pronto (modelo de lanchonete). */
export async function templateGroupAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(form, async () => {
    const { actor } = await ctx();
    const key = z.enum(OPTION_TEMPLATE_KEYS as [string, ...string[]]).parse(form.get('template')) as (typeof OPTION_TEMPLATE_KEYS)[number];
    await withTenant(actor.tenantId, async tx => menu.createOptionGroupFromTemplate(tx, (await menu.currentStore(tx)).id, actor, key));
    done();
    return { ok: true, message: 'Grupo criado. Ajuste nomes e preços se quiser e ligue nos produtos.' };
  });
}

// Adicionais
export async function saveOptionGroupAction(_: ActionState, form: FormData): Promise<ActionState> {
  let saved = false;
  const state = await runAction(form, async () => {
    const { actor } = await ctx();
    const d = optionGroupSchema.parse({
      id: form.get('id') || undefined, name: form.get('name'), minChoices: form.get('minChoices'), maxChoices: form.get('maxChoices'),
      items: readRows(form, 'items', ['id', 'name', 'price', 'available']),
    });
    await withTenant(actor.tenantId, async tx => menu.saveOptionGroup(tx, (await menu.currentStore(tx)).id, actor, d));
    done();
    saved = true;
  });
  if (saved) redirect('/dashboard/cardapio/adicionais?salvo=1');
  return state;
}

export async function setPizzaRuleAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(form, async () => {
    const { actor } = await ctx();
    if (!actor.canChangePrice) throw new AppError('proibido', 'Você não tem permissão para alterar preços.');
    const rule = z.enum(['maior', 'media', 'fixo']).parse(form.get('rule'));
    await withTenant(actor.tenantId, async tx => menu.setPizzaRule(tx, (await menu.currentStore(tx)).id, actor, rule));
    done();
    return { ok: true, message: 'Regra da pizza salva.' };
  });
}

/** Reajuste de preços em massa (categoria ou cardápio todo). Exige `cardapio.editar` e `precos.alterar`. */
export async function bulkPriceAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(form, async () => {
    const { actor } = await ctx();
    const d = bulkPriceSchema.parse(Object.fromEntries(form));
    const r = await withTenant(actor.tenantId, async tx => menu.adjustPrices(tx, (await menu.currentStore(tx)).id, actor, d));
    done();
    return { ok: true, message: `Preços reajustados: ${r.products} produto(s)${r.sizes ? ` e ${r.sizes} tamanho(s)` : ''}.${r.promoOff ? ` ${r.promoOff} promoção(ões) retirada(s), porque o preço "de" ficou menor que o novo preço.` : ''}` };
  });
}
