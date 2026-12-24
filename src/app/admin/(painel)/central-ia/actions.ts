'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { withPlatform, type Tx } from '@/server/db';
import { runAction, type ActionState } from '@/server/action';
import { AppError } from '@/server/errors';
import { clientIp, requirePlatformAdmin } from '@/server/auth/next';
import { saveCentralSettings, setAgentEnabled, setPaused, type Actor } from '@/server/central-ia/settings';
import { cancelTask, createTask, decideTask, drain, retryTask } from '@/server/central-ia/engine';
import { restoreKnowledge, saveKnowledge, setKnowledgeActive } from '@/server/central-ia/knowledge';
import { closePost, importLaunchPlan, savePost } from '@/server/central-ia/calendar';
import { deleteLead, moveLead, noteLead, optOutLead, saveLead } from '@/server/central-ia/crm';

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
function idOf(form: FormData) {
  const id = String(form.get('id') ?? '');
  if (!UUID.test(id)) throw new AppError('invalido', 'Item inválido.');
  return id;
}

/** Toda ação da Central: só superadmin com MFA, em transação de plataforma. */
async function act(form: FormData, fn: (tx: Tx, a: Actor, data: Record<string, unknown>) => Promise<string | void>): Promise<ActionState> {
  const admin = await requirePlatformAdmin(['superadmin']);
  return runAction(form, async () => {
    const ip = await clientIp();
    const message = await withPlatform(tx => fn(tx, { userId: admin.userId, ip }, Object.fromEntries(form)));
    revalidatePath('/admin/central-ia', 'layout');
    return { ok: true, message: message ?? 'Salvo.' };
  });
}

export async function pauseAction(_: ActionState, form: FormData) {
  return act(form, async (tx, a, d) => { await setPaused(tx, a, d.paused === '1'); return d.paused === '1' ? 'Tudo parado.' : 'Equipe retomada.'; });
}
export async function settingsAction(_: ActionState, form: FormData) { return act(form, async (tx, a, d) => { await saveCentralSettings(tx, a, d); return 'Regras salvas. Valem para as próximas tarefas.'; }); }
export async function agentAction(_: ActionState, form: FormData) { return act(form, async (tx, a, d) => { await setAgentEnabled(tx, a, String(d.key), d.enabled === '1'); return d.enabled === '1' ? 'Ativado.' : 'Pausado.'; }); }

export async function createTaskAction(_: ActionState, form: FormData): Promise<ActionState> {
  let id: string | null = null;
  const state = await act(form, async (tx, a, d) => { id = await createTask(tx, a, d); });
  if (id) redirect(`/admin/central-ia/tarefas/${id}`);
  return state;
}
const IDLE = { pausada: 'A equipe está parada. Retome para continuar.', ocupada: 'Outra etapa está em andamento. Tente em instantes.', vazia: 'Nada para executar agora.', limite: 'O limite de gasto foi atingido. Nada mais roda até o próximo período.' };
export async function runQueueAction(_: ActionState, form: FormData): Promise<ActionState> {
  await requirePlatformAdmin(['superadmin']);
  return runAction(form, async () => {
    const raw = String(form.get('id') ?? '');
    const r = await drain({ taskId: raw ? idOf(form) : undefined, budgetMs: 25_000 });
    revalidatePath('/admin/central-ia', 'layout');
    if (!r.steps) return r.idle && r.idle !== 'vazia' ? { error: IDLE[r.idle] } : { ok: true, message: IDLE.vazia };
    return { ok: true, message: `${r.steps} etapa(s) executada(s).` };
  });
}
export async function decideAction(_: ActionState, form: FormData) { return act(form, async (tx, a, d) => { await decideTask(tx, a, idOf(form), d); return 'Decisão registrada.'; }); }
export async function cancelAction(_: ActionState, form: FormData) { return act(form, async (tx, a) => { await cancelTask(tx, a, idOf(form)); return 'Tarefa cancelada.'; }); }
export async function retryAction(_: ActionState, form: FormData) { return act(form, async (tx, a) => { await retryTask(tx, a, idOf(form)); return 'De volta à fila.'; }); }

export async function knowledgeAction(_: ActionState, form: FormData) { return act(form, async (tx, a, d) => { await saveKnowledge(tx, a, d, d.id ? idOf(form) : undefined); return 'Memória salva.'; }); }
export async function restoreAction(_: ActionState, form: FormData) { return act(form, async (tx, a, d) => { await restoreKnowledge(tx, a, idOf(form), Number(d.version)); return 'Versão restaurada.'; }); }
export async function archiveAction(_: ActionState, form: FormData) { return act(form, async (tx, a, d) => { await setKnowledgeActive(tx, a, idOf(form), d.active === '1'); }); }

export async function importPlanAction(_: ActionState, form: FormData) { return act(form, async (tx, a, d) => { const n = await importLaunchPlan(tx, a, String(d.start ?? '')); return n ? `${n} posts no calendário.` : 'O plano já estava no calendário.'; }); }
export async function savePostAction(_: ActionState, form: FormData) { return act(form, async (tx, a, d) => { await savePost(tx, a, idOf(form), d); return d.approve ? 'Post aprovado.' : 'Rascunho salvo.'; }); }
export async function closePostAction(_: ActionState, form: FormData) { return act(form, async (tx, a, d) => { await closePost(tx, a, idOf(form), d.status === 'publicado' ? 'publicado' : 'cancelado'); }); }

export async function leadAction(_: ActionState, form: FormData) { return act(form, async (tx, a, d) => { await saveLead(tx, a, d, d.id ? idOf(form) : undefined); return 'Interessado salvo.'; }); }
export async function moveLeadAction(_: ActionState, form: FormData) { return act(form, async (tx, a, d) => { await moveLead(tx, a, idOf(form), d); return 'Etapa atualizada.'; }); }
export async function noteLeadAction(_: ActionState, form: FormData) { return act(form, async (tx, a, d) => { await noteLead(tx, a, idOf(form), String(d.text ?? '')); return 'Anotado.'; }); }
export async function optOutAction(_: ActionState, form: FormData) { return act(form, async (tx, a) => { await optOutLead(tx, a, idOf(form)); return 'Contato encerrado.'; }); }
export async function deleteLeadAction(_: ActionState, form: FormData): Promise<ActionState> {
  let done = false;
  const s = await act(form, async (tx, a, d) => { if (d.confirm !== 'on') throw new AppError('invalido', 'Marque a confirmação.'); await deleteLead(tx, a, idOf(form)); done = true; });
  if (done && s?.ok) redirect('/admin/central-ia/comercial');
  return s;
}
