import 'server-only';
import * as z from 'zod';
import type { Tx } from '../db';
import { audit } from '../audit';
import { AppError } from '../errors';
import { appUrl } from '../mailer';
import { factProblems } from '@/lib/central-ia/checks';
import { LAUNCH_PLAN } from '@/lib/central-ia/launch-plan';
import type { Actor } from './settings';
import type { Task } from './engine';

export type PostStatus = 'rascunho' | 'aprovado' | 'publicado' | 'cancelado';
export interface Post { id: string; task_id: string | null; title: string; format: string; caption: string; call_to_action: string | null; campaign: string; planned_for: Date | null; status: PostStatus; published_at: Date | null; signups: number }

export const campaignSlug = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 45).replace(/-+$/, '');
/** Link rastreável para a bio ou o direct: leva a origem até a conta criada. */
export const trackedLink = (campaign: string, medium = 'post') => `${appUrl()}/cadastro?${new URLSearchParams({ utm_source: 'instagram', utm_medium: medium, utm_campaign: campaign })}`;

export async function listPosts(tx: Tx): Promise<Post[]> {
  return tx<Post[]>`
    SELECT p.id, p.task_id, p.title, p.format, p.caption, p.call_to_action, p.campaign, p.planned_for, p.status, p.published_at,
           (SELECT count(*)::int FROM signup_sources s WHERE s.campaign = p.campaign) AS signups
    FROM content_posts p ORDER BY p.planned_for NULLS FIRST, p.created_at LIMIT 200`;
}

/** Entrega aprovada de um post vira rascunho no calendário, sem data. */
export async function postFromTask(tx: Tx, a: Actor, t: Task) {
  const r = t.result!;
  const format = r.formato === 'nenhum' ? 'imagem' : r.formato;
  await tx`INSERT INTO content_posts (task_id, title, format, caption, call_to_action, campaign, updated_by)
    VALUES (${t.id}, ${(r.titulo.trim() || t.title).slice(0, 160)}, ${format}, ${r.entrega.slice(0, 6000)}, ${r.chamada.slice(0, 200) || null}, ${`${campaignSlug(t.title) || 'post'}-${t.id.slice(0, 6)}`}, ${a.userId})
    ON CONFLICT (task_id) DO NOTHING`;
}

const local = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, 'Informe data e hora.');
export const postSchema = z.object({
  title: z.string().trim().min(3, 'Dê um título.').max(160),
  caption: z.string().trim().max(2200, 'O Instagram aceita até 2.200 caracteres.'),
  plannedFor: z.union([z.literal(''), local]),
  checked: z.literal('on').optional(),
  approve: z.literal('on').optional(),
});

export async function savePost(tx: Tx, a: Actor, id: string, input: unknown) {
  const d = postSchema.parse(input);
  const [cur] = await tx`SELECT status FROM content_posts WHERE id = ${id} FOR UPDATE`;
  if (!cur) throw new AppError('nao_encontrado', 'Post não encontrado.');
  if (cur.status === 'publicado' || cur.status === 'cancelado') throw new AppError('conflito', 'Este post já foi encerrado.');
  if (d.approve) {
    if (!d.caption) throw new AppError('invalido', 'Escreva a legenda antes de aprovar.');
    const p = factProblems(`${d.title}\n${d.caption}`, [new URL(appUrl()).host]);
    if (p.length && !d.checked) throw new AppError('invalido', `Corrija antes de aprovar, ou marque que você conferiu: ${p.join(' ')}`);
  }
  // Editar um post aprovado volta para rascunho: o que vai ao ar é sempre o texto que você aprovou.
  await tx`UPDATE content_posts SET title = ${d.title}, caption = ${d.caption}, status = ${d.approve ? 'aprovado' : 'rascunho'},
    planned_for = ${d.plannedFor || null}::timestamp AT TIME ZONE 'America/Sao_Paulo', updated_by = ${a.userId}, updated_at = now() WHERE id = ${id}`;
  await audit(tx, { actorUserId: a.userId, action: d.approve ? 'central_ia.post_aprovado' : 'central_ia.post_editado', targetType: 'content_post', targetId: id, metadata: { conferido: !!d.checked }, ip: a.ip });
}

export async function closePost(tx: Tx, a: Actor, id: string, status: 'publicado' | 'cancelado') {
  const r = status === 'publicado'
    ? await tx`UPDATE content_posts SET status = 'publicado', published_at = now(), updated_by = ${a.userId}, updated_at = now() WHERE id = ${id} AND status = 'aprovado'`
    : await tx`UPDATE content_posts SET status = 'cancelado', updated_by = ${a.userId}, updated_at = now() WHERE id = ${id} AND status IN ('rascunho', 'aprovado')`;
  if (!r.count) throw new AppError('conflito', status === 'publicado' ? 'Aprove o post antes de marcar como publicado.' : 'Este post já foi encerrado.');
  await audit(tx, { actorUserId: a.userId, action: `central_ia.post_${status}`, targetType: 'content_post', targetId: id, ip: a.ip });
}

/** Põe o plano de 30 dias no calendário. Repetir não duplica nem mexe no que já existe. */
export async function importLaunchPlan(tx: Tx, a: Actor, start: string): Promise<number> {
  const first = z.iso.date('Escolha a data do primeiro post.').parse(start);
  let n = 0;
  for (const p of LAUNCH_PLAN) {
    const r = await tx`INSERT INTO content_posts (title, format, caption, call_to_action, campaign, planned_for, updated_by)
      VALUES (${p.title}, ${p.format}, ${p.caption ?? ''}, ${p.cta}, ${`lancamento-${p.slug}`},
              (${first}::date + ${p.day - 1}::int + ${`${p.hour}:00`}::time) AT TIME ZONE 'America/Sao_Paulo', ${a.userId})
      ON CONFLICT (campaign) DO NOTHING`;
    n += r.count;
  }
  await audit(tx, { actorUserId: a.userId, action: 'central_ia.calendario_importado', targetType: 'content_post', targetId: 'lancamento', metadata: { novos: n }, ip: a.ip });
  return n;
}
