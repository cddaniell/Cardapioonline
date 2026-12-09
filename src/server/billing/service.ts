import type { Tx } from '../db';
import { AppError } from '../errors';
import { audit } from '../audit';
import type { CommissionProfile } from './commission';

export interface ProfileRow extends CommissionProfile { id: string; name: string; description: string; isDefault: boolean; isActive: boolean; tenantCount: number }

type Raw = { id: string; name: string; description: string; mode: 'fixo' | 'faixas'; base: 'subtotal' | 'total'; rate_bps: number | null; min_fee_cents: string | null; max_fee_cents: string | null; monthly_cap_cents: string | null; is_default: boolean; is_active: boolean; tiers: { s: string; r: number }[] | null; tenant_count?: number };

const num = (v: string | number | null) => (v == null ? null : Number(v));
function toRow(r: Raw): ProfileRow {
  return {
    id: r.id, name: r.name, description: r.description, mode: r.mode, base: r.base, rateBps: r.rate_bps,
    minFeeCents: num(r.min_fee_cents), maxFeeCents: num(r.max_fee_cents), monthlyCapCents: num(r.monthly_cap_cents),
    isDefault: r.is_default, isActive: r.is_active, tenantCount: r.tenant_count ?? 0,
    tiers: (r.tiers ?? []).map(t => ({ startsAtCents: Number(t.s), rateBps: t.r })).sort((a, b) => a.startsAtCents - b.startsAtCents),
  };
}

const SELECT = (tx: Tx) => tx`
  p.id, p.name, p.description, p.mode, p.base, p.rate_bps, p.min_fee_cents, p.max_fee_cents, p.monthly_cap_cents, p.is_default, p.is_active,
  (SELECT json_agg(json_build_object('s', t.starts_at_cents, 'r', t.rate_bps)) FROM commission_tiers t WHERE t.profile_id = p.id) AS tiers`;

/** Perfis de taxa (escopo de plataforma), com quantos estabelecimentos usam cada um. */
export async function listProfiles(tx: Tx): Promise<ProfileRow[]> {
  const rows = await tx<Raw[]>`
    SELECT ${SELECT(tx)},
      (SELECT count(*)::int FROM subscriptions s WHERE s.status <> 'cancelada'
        AND (s.commission_profile_id = p.id OR (s.commission_profile_id IS NULL AND p.is_default))) AS tenant_count
    FROM commission_profiles p ORDER BY p.is_default DESC, p.name`;
  return rows.map(toRow);
}

export async function defaultProfile(tx: Tx): Promise<ProfileRow | null> {
  const [r] = await tx<Raw[]>`SELECT ${SELECT(tx)} FROM commission_profiles p WHERE p.is_default`;
  return r ? toRow(r) : null;
}

/** Perfil efetivo de um estabelecimento: o atribuído, ou o padrão. Funciona em escopo de tenant ou de plataforma. */
export async function tenantBilling(tx: Tx, tenantId: string) {
  const [s] = await tx`SELECT status, trial_ends_at, commission_profile_id FROM subscriptions WHERE tenant_id = ${tenantId} AND status <> 'cancelada'`;
  const [r] = await tx<Raw[]>`
    SELECT ${SELECT(tx)} FROM commission_profiles p
    WHERE p.id = ${s?.commission_profile_id ?? null} OR (${s?.commission_profile_id ?? null}::uuid IS NULL AND p.is_default)
    ORDER BY p.is_default LIMIT 1`;
  return { status: (s?.status ?? 'ativa') as string, trialEndsAt: (s?.trial_ends_at ?? null) as Date | null, profile: r ? toRow(r) : null, custom: !!s?.commission_profile_id };
}

export interface ProfileInput {
  name: string; description: string; mode: 'fixo' | 'faixas'; base: 'subtotal' | 'total'; rateBps: number | null;
  tiers: { startsAtCents: number; rateBps: number }[]; minFeeCents: number | null; maxFeeCents: number | null; monthlyCapCents: number | null;
}

export function validateProfile(p: ProfileInput) {
  if (p.mode === 'fixo' && p.rateBps == null) throw new AppError('invalido', 'Informe o percentual.');
  if (p.mode === 'faixas') {
    if (!p.tiers.length) throw new AppError('invalido', 'Informe ao menos uma faixa.');
    const starts = p.tiers.map(t => t.startsAtCents);
    if (Math.min(...starts) !== 0) throw new AppError('invalido', 'A primeira faixa precisa começar em R$ 0,00.');
    if (new Set(starts).size !== starts.length) throw new AppError('invalido', 'Duas faixas não podem começar no mesmo valor.');
  }
  if (p.minFeeCents != null && p.maxFeeCents != null && p.minFeeCents > p.maxFeeCents) throw new AppError('invalido', 'O mínimo por pedido não pode ser maior que o máximo.');
}

export async function saveProfile(tx: Tx, actorId: string, input: ProfileInput, id?: string) {
  validateProfile(input);
  const rate = input.mode === 'fixo' ? input.rateBps : null;
  let profileId = id;
  try {
    if (id) {
      const r = await tx`UPDATE commission_profiles SET name = ${input.name}, description = ${input.description}, mode = ${input.mode}, base = ${input.base},
        rate_bps = ${rate}, min_fee_cents = ${input.minFeeCents}, max_fee_cents = ${input.maxFeeCents}, monthly_cap_cents = ${input.monthlyCapCents}
        WHERE id = ${id}`;
      if (!r.count) throw new AppError('nao_encontrado', 'Perfil não encontrado.');
      await tx`DELETE FROM commission_tiers WHERE profile_id = ${id}`;
    } else {
      [{ id: profileId }] = await tx<{ id: string }[]>`INSERT INTO commission_profiles(name, description, mode, base, rate_bps, min_fee_cents, max_fee_cents, monthly_cap_cents)
        VALUES (${input.name}, ${input.description}, ${input.mode}, ${input.base}, ${rate}, ${input.minFeeCents}, ${input.maxFeeCents}, ${input.monthlyCapCents}) RETURNING id`;
    }
  } catch (e) {
    if ((e as { code?: string }).code === '23505') throw new AppError('conflito', 'Já existe um perfil com esse nome.');
    throw e;
  }
  if (input.mode === 'faixas') {
    for (const t of input.tiers) await tx`INSERT INTO commission_tiers(profile_id, starts_at_cents, rate_bps) VALUES (${profileId!}, ${t.startsAtCents}, ${t.rateBps})`;
  }
  await audit(tx, { actorUserId: actorId, action: id ? 'comissao.perfil_alterado' : 'comissao.perfil_criado', targetType: 'commission_profile', targetId: profileId, metadata: { ...input } });
  return profileId!;
}

export async function setDefaultProfile(tx: Tx, actorId: string, id: string) {
  const [p] = await tx`SELECT is_active FROM commission_profiles WHERE id = ${id}`;
  if (!p) throw new AppError('nao_encontrado', 'Perfil não encontrado.');
  if (!p.is_active) throw new AppError('invalido', 'Ative o perfil antes de torná-lo padrão.');
  await tx`UPDATE commission_profiles SET is_default = false WHERE is_default AND id <> ${id}`;
  await tx`UPDATE commission_profiles SET is_default = true WHERE id = ${id}`;
  await audit(tx, { actorUserId: actorId, action: 'comissao.perfil_padrao', targetType: 'commission_profile', targetId: id });
}

export async function setProfileActive(tx: Tx, actorId: string, id: string, active: boolean) {
  if (!active) {
    const [p] = await tx`SELECT is_default, (SELECT count(*)::int FROM subscriptions WHERE commission_profile_id = ${id} AND status <> 'cancelada') AS n FROM commission_profiles WHERE id = ${id}`;
    if (!p) throw new AppError('nao_encontrado', 'Perfil não encontrado.');
    if (p.is_default) throw new AppError('invalido', 'O perfil padrão não pode ser desativado. Escolha outro padrão antes.');
    if (p.n > 0) throw new AppError('invalido', `${p.n} estabelecimento(s) usam este perfil. Mude-os antes de desativar.`);
  }
  await tx`UPDATE commission_profiles SET is_active = ${active} WHERE id = ${id}`;
  await audit(tx, { actorUserId: actorId, action: active ? 'comissao.perfil_ativado' : 'comissao.perfil_desativado', targetType: 'commission_profile', targetId: id });
}

/** Atribui perfil ao estabelecimento (null = volta ao padrão) e status de cobrança. */
export async function setTenantBilling(tx: Tx, actorId: string, tenantId: string, profileId: string | null, status: 'ativa' | 'cortesia', ip?: string | null) {
  if (profileId) {
    const [p] = await tx`SELECT is_active FROM commission_profiles WHERE id = ${profileId}`;
    if (!p?.is_active) throw new AppError('invalido', 'Perfil inexistente ou inativo.');
  }
  const r = await tx`UPDATE subscriptions SET commission_profile_id = ${profileId}, status = ${status} WHERE tenant_id = ${tenantId} AND status <> 'cancelada'`;
  if (!r.count) throw new AppError('nao_encontrado', 'Estabelecimento sem cobrança configurada.');
  await audit(tx, { tenantId, actorUserId: actorId, action: 'comissao.estabelecimento_alterado', targetType: 'tenant', targetId: tenantId, metadata: { perfil: profileId ?? 'padrão', status }, ip });
}
