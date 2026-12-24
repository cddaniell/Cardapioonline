import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { withPlatform, withTenant } from '@/server/db';
import { cancelTask, createTask, decideTask, drain, retryTask, runStep, scheduleRoutines, taskWithMessages } from '@/server/central-ia/engine';
import { centralSettings, DEFAULTS, saveCentralSettings, setAgentEnabled, setPaused, spent, type Actor } from '@/server/central-ia/settings';
import { officialFacts, restoreKnowledge, saveKnowledge, searchKnowledge } from '@/server/central-ia/knowledge';
import { closePost, importLaunchPlan, listPosts, savePost } from '@/server/central-ia/calendar';
import { deleteLead, leadDetail, moveLead, optOutLead, saveLead } from '@/server/central-ia/crm';
import { recordSignupSource, resultsBySource } from '@/server/central-ia/results';
import { POST } from '@/app/api/tarefas/central-ia/route';
import { newOwnerWithStore } from '../support/factory';
import { FakeHub } from '../support/fake-hub';

const hub = new FakeHub();
let a: Actor, owner: Awaited<ReturnType<typeof newOwnerWithStore>>;
const P = withPlatform;
const draft = (entrega: string, extra = {}) => ({ titulo: 'Esgotado com um toque', resumo: 'r', formato: 'reel', entrega, producao: '', chamada: 'Comente CARDÁPIO', evidencias: [], suposicoes: [], ...extra });
const critique = (nota: number, m = 'Abra com uma cena.') => ({ nota, pontos_fortes: [], problemas: [], melhorias: [m] });
const audit = (nota = 9, aprovado = true) => ({ nota, aprovado, problemas: [], parecer: 'ok' });
const real = (over = {}) => P(tx => saveCentralSettings(tx, a, { mode: 'real', autonomy: '1', daily: '5,00', monthly: '20,00', ...over }));
const post = (title = 'Reel do esgotado') => P(tx => createTask(tx, a, { kind: 'post', title, objective: 'Mostrar o botão de esgotado.' })) as Promise<string>;
const get = async (id: string) => (await P(tx => taskWithMessages(tx, id)))!;

beforeAll(async () => {
  await hub.start();
  owner = await newOwnerWithStore('central');
  a = { userId: owner.userId, ip: null };
  process.env.ANTHROPIC_BASE_URL = hub.url; process.env.OPENAI_BASE_URL = `${hub.url}/openai`;
});
beforeEach(async () => {
  process.env.ANTHROPIC_API_KEY = 'chave-falsa-anthropic-000'; process.env.OPENAI_API_KEY = 'chave-falsa-openai-000000';
  hub.queue = []; hub.requests = []; hub.beforeReply = null;
  await P(async tx => {
    await tx`TRUNCATE ai_tasks, ai_messages, ai_agent_costs, ai_agents, ai_knowledge, ai_knowledge_versions, sales_leads, sales_lead_events, content_posts, signup_sources`;
    await tx`DELETE FROM platform_settings WHERE key = 'central_ia'`;
  });
});
afterAll(async () => { await hub.stop(); for (const k of ['ANTHROPIC_API_KEY', 'OPENAI_API_KEY', 'ANTHROPIC_BASE_URL', 'OPENAI_BASE_URL', 'CENTRAL_IA_JOB_TOKEN']) delete process.env[k]; });

describe('Central de IA', () => {
  it('nenhuma loja lê nem grava os dados da Central', async () => {
    await post(); await P(tx => saveLead(tx, a, { business: 'Pizzaria Sigilo', source: 'visita' }));
    await withTenant(owner.tenantId, async tx => {
      for (const t of ['ai_agents', 'ai_tasks', 'ai_messages', 'ai_agent_costs', 'ai_knowledge', 'ai_knowledge_versions', 'sales_leads', 'sales_lead_events', 'content_posts', 'signup_sources'])
        expect((await tx`SELECT count(*)::int AS n FROM ${tx(t)}`)[0].n, t).toBe(0);
    });
    await expect(withTenant(owner.tenantId, tx => tx`INSERT INTO sales_leads (business, source) VALUES ('Invasor', 'outro')`)).rejects.toThrow('row-level security');
  });

  it('começa em teste: percorre tudo sem chamar IA, sem custo e sem virar post', async () => {
    expect(await P(centralSettings)).toEqual(DEFAULTS);
    const id = await post();
    expect(await drain()).toEqual({ steps: 4, idle: 'vazia' });
    const d = await get(id);
    expect(d.task).toMatchObject({ status: 'aguardando_aprovacao', is_test: true });
    expect(d.messages.map(m => [m.stage, m.provider])).toEqual([['proposta', 'simulado'], ['critica', 'simulado'], ['consolidacao', 'simulado'], ['auditoria', 'simulado']]);
    await P(tx => decideTask(tx, a, id, { decision: 'aprovar', note: 'ok', remember: 'on' }));
    expect(hub.requests).toHaveLength(0);
    expect((await P(listPosts))).toHaveLength(0);
    expect((await P(tx => tx`SELECT 1 FROM ai_knowledge`))).toHaveLength(0);
  });

  it('Claude propõe, OpenAI critica, Claude consolida, auditor confere, e a aprovação vira rascunho no calendário', async () => {
    await real();
    const id = await post();
    hub.queue = [draft('Primeira versão'), critique(8, 'Comece pela chapa cheia.'), draft('Versão final'), audit()];
    await drain();
    const d = await get(id);
    expect(hub.requests.map(r => r.provider)).toEqual(['anthropic', 'openai', 'anthropic', 'openai']);
    expect(hub.requests[1].body).toMatchObject({ model: 'gpt-6-luna', store: false, text: { format: { type: 'json_schema', strict: true } } });
    expect(hub.requests[1].body.input).toContain('Primeira versão');
    expect(JSON.stringify(hub.requests[2].body)).toContain('Comece pela chapa cheia.');
    expect(hub.requests[3].body.input).toContain('Versão final');
    expect(hub.requests[0].auth).toContain('chave-falsa-anthropic'); expect(hub.requests[1].auth).toContain('chave-falsa-openai');
    expect(d.task).toMatchObject({ status: 'aguardando_aprovacao', score: 8, stage: 'fim' });
    expect(d.costMicroUsd).toBe(4 * 200); // 1000 × 0,10 + 200 × 0,50 em cada chamada
    await P(tx => decideTask(tx, a, id, { decision: 'aprovar', text: 'Texto do dono' }));
    expect(await P(listPosts)).toMatchObject([{ status: 'rascunho', caption: 'Texto do dono', format: 'reel' }]);
    await expect(P(tx => decideTask(tx, a, id, { decision: 'aprovar' }))).rejects.toThrow('não está esperando');
  });

  it('nota baixa abre só mais uma rodada, mesmo se a segunda também for ruim', async () => {
    await real();
    const id = await post();
    hub.queue = [draft('v1'), critique(3), draft('v2'), critique(4), draft('v3'), audit(9)];
    await drain();
    const d = await get(id);
    expect(d.messages.map(m => `${m.round}:${m.stage}`)).toEqual(['1:proposta', '1:critica', '1:consolidacao', '2:critica', '2:consolidacao', '2:auditoria']);
    expect(d.task).toMatchObject({ score: 4, audit_result: { aprovado: false }, result: { entrega: 'v3' } });
  });

  it('preço errado é barrado mesmo com os dois modelos aprovando', async () => {
    await real();
    const id = await post();
    hub.queue = [draft('x'), critique(10), draft('Plano Premium por R$ 349,99 por mês'), audit(10)];
    await drain();
    expect((await get(id)).task.audit_result).toMatchObject({ aprovado: false, alertas: [expect.stringContaining('349,99')] });
    await expect(P(tx => decideTask(tx, a, id, { decision: 'aprovar' }))).rejects.toThrow('Corrija antes');
    await P(tx => decideTask(tx, a, id, { decision: 'aprovar', text: 'Plano Premium por R$ 229,99 por mês' }));
    expect((await get(id)).task.status).toBe('aprovada');
  });

  it('limite de gasto e botão de emergência seguram a próxima etapa', async () => {
    await real({ daily: '0,00' });
    await post();
    expect(await runStep()).toEqual({ idle: 'limite' });
    await real({ daily: '0,01', monthly: '0,01' });
    await P(tx => tx`INSERT INTO ai_agent_costs (agent, provider, model, tokens, cost_micro_usd) VALUES ('marketing', 'openai', 'x', 1, 9999)`);
    hub.queue = [draft('v1'), critique(9)];
    expect(await drain()).toEqual({ steps: 1, idle: 'limite' });
    await real({ daily: '5,00' });
    hub.beforeReply = async () => { await P(tx => setPaused(tx, a, true)); };
    expect(await drain()).toEqual({ steps: 1, idle: 'pausada' });
    expect(hub.requests).toHaveLength(2);
    expect((await P(spent)).day).toBe(9999 + 400);
  });

  it('agente pausado segura só as etapas dele', async () => {
    await P(tx => setAgentEnabled(tx, a, 'diretor-inteligencia', false));
    const id = await post();
    expect(await drain()).toEqual({ steps: 1, idle: 'vazia' });
    expect((await get(id)).task).toMatchObject({ stage: 'critica', status: 'fila' });
    await P(tx => setAgentEnabled(tx, a, 'diretor-inteligencia', true));
    expect((await drain()).steps).toBe(3);
  });

  it('sem chave da OpenAI para na crítica, avisa e continua de onde parou', async () => {
    await real(); delete process.env.OPENAI_API_KEY;
    const id = await post();
    hub.queue = [draft('v1')];
    await drain();
    expect((await get(id)).task).toMatchObject({ status: 'bloqueada', last_error: expect.stringContaining('OpenAI') });
    process.env.OPENAI_API_KEY = 'chave-falsa-openai-000000';
    await P(tx => retryTask(tx, a, id));
    hub.queue = [critique(9), draft('v2'), audit()];
    await drain();
    expect((await get(id)).task.status).toBe('aguardando_aprovacao');
    expect(hub.requests.filter(r => r.provider === 'anthropic')).toHaveLength(2);
  });

  it('falha temporária tenta de novo até três vezes; chave recusada para na hora; nada vaza no erro', async () => {
    await real();
    const id = await post();
    hub.queue = [{ __status: 500 }];
    await drain();
    expect((await get(id)).task).toMatchObject({ status: 'fila', attempts: 1 });
    for (let i = 0; i < 2; i++) { await P(tx => tx`UPDATE ai_tasks SET available_at = now()`); await runStep(); }
    expect((await get(id)).task).toMatchObject({ status: 'falhou', attempts: 3 });
    const other = await post('Outro');
    hub.requests = []; hub.queue = [{ __status: 401 }];
    await runStep(other);
    const t = (await get(other)).task;
    expect(t).toMatchObject({ status: 'falhou', last_error: 'A Anthropic recusou a chave de acesso.' });
    expect(hub.requests).toHaveLength(1);
  });

  it('servidor que caiu no meio: a etapa volta, e a resposta atrasada não duplica nada', async () => {
    await real();
    const id = await post();
    let late: Promise<unknown> | null = null;
    hub.queue = [draft('atrasada'), draft('nova')];
    hub.beforeReply = async () => {
      hub.beforeReply = null;
      expect(await runStep()).toEqual({ idle: 'ocupada' });
      await P(tx => tx`UPDATE ai_tasks SET locked_until = now() - interval '1 second' WHERE id = ${id}`);
      late = runStep(); await late;
    };
    expect(await runStep()).toMatchObject({ ok: false });
    const d = await get(id);
    expect(d.messages).toHaveLength(1);
    expect(d.task).toMatchObject({ stage: 'critica', status: 'fila' });
    expect(d.costMicroUsd).toBe(400); // as duas chamadas foram cobradas e aparecem no custo
  });

  it('tarefa cancelada durante a chamada não recebe a resposta', async () => {
    await real();
    const id = await post();
    hub.queue = [draft('v1')];
    hub.beforeReply = () => P(tx => cancelTask(tx, a, id));
    await runStep();
    expect(await get(id)).toMatchObject({ task: { status: 'cancelada' }, messages: [] });
  });

  it('nível 2 conclui análise interna aprovada; post continua esperando o dono', async () => {
    await real({ autonomy: '4' });
    const an = (await P(tx => createTask(tx, a, { kind: 'analise', title: 'Funil', objective: 'Analise o funil' })))!;
    hub.queue = [draft('Falta dado', { formato: 'nenhum' }), critique(9), draft('Final', { formato: 'nenhum' }), audit()];
    await drain();
    expect((await get(an)).task.status).toBe('aprovada');
    expect(hub.requests[0].body.model).toBe('claude-sonnet-5-6'); expect(hub.requests[1].body.model).toBe('gpt-6.2-sol'); expect(hub.requests[3].body.model).toBe('gpt-6-luna');
    expect(JSON.stringify(hub.requests[0].body)).toContain('Alcance, seguidores, cliques e custo de anúncio: não disponíveis');
    const p = await post();
    hub.queue = [draft('v1'), critique(9), draft('v2'), audit()];
    await drain();
    expect((await get(p)).task.status).toBe('aguardando_aprovacao');
  });

  it('rotina semanal só nos níveis 3 e 4, e uma vez por semana', async () => {
    expect(await scheduleRoutines()).toBe(0);
    await real({ autonomy: '3' }); expect(await scheduleRoutines()).toBe(1); expect(await scheduleRoutines()).toBe(0);
    await real({ autonomy: '4' }); expect(await scheduleRoutines()).toBe(3);
  });

  it('memória: busca em português, versiona, restaura e recusa dado pessoal', async () => {
    const id = await P(tx => saveKnowledge(tx, a, { category: 'objecao', title: 'Entregadores', body: 'Donos perguntam sobre motoboy próprio.' }));
    expect(await P(tx => searchKnowledge(tx, 'entregador e outra coisa'))).toHaveLength(1);
    await P(tx => saveKnowledge(tx, a, { category: 'objecao', title: 'Entregadores', body: 'Texto novo.' }, id));
    await P(tx => restoreKnowledge(tx, a, id, 1));
    expect(await P(tx => searchKnowledge(tx, 'motoboy'))).toMatchObject([{ version: 3 }]);
    await expect(P(tx => saveKnowledge(tx, a, { category: 'marca', title: 'Contato', body: 'Ligue (63) 99999-0000' }))).rejects.toThrow('dado pessoal');
    const facts = await officialFacts();
    expect(facts).toContain('229,99'); expect(facts).toContain('PRECISA criar conta'); expect(facts).not.toContain('349,99');
  });

  it('comercial: sem duplicar, sem contato sem autorização, sem dado pessoal para a IA', async () => {
    const id = await P(tx => saveLead(tx, a, { business: 'Pizzaria Bela', contact: 'Joana Prado', phone: '(63) 99999-1234', instagram: '@PizzaBela', source: 'instagram', consent: 'on' }));
    await expect(P(tx => saveLead(tx, a, { business: 'Outra', phone: '63999991234', source: 'site' }))).rejects.toThrow('Pizzaria Bela');
    const frio = await P(tx => saveLead(tx, a, { business: 'Sem permissão', source: 'visita' }));
    const ask = (leadId: string) => P(tx => createTask(tx, a, { kind: 'abordagem', title: 'Mensagem', objective: 'Joana pediu preço, tel 63 99999-1234', leadId }));
    await expect(ask(frio)).rejects.toThrow('não autorizou');
    await real();
    const t = (await ask(id))!;
    hub.queue = [draft('Oi! Vi que você pediu os preços.', { formato: 'nenhum' })];
    await runStep();
    const sent = JSON.stringify(hub.requests[0].body);
    expect(sent).toContain('Pizzaria Bela'); expect(sent).not.toContain('99999-1234'); expect(sent).not.toContain('Prado');
    await P(tx => optOutLead(tx, a, id));
    expect((await get(t)).task.status).toBe('cancelada');
    await expect(ask(id)).rejects.toThrow('não autorizou');
    await expect(P(tx => moveLead(tx, a, id, { stage: 'perdido' }))).rejects.toThrow('motivo');
    await P(tx => moveLead(tx, a, id, { stage: 'perdido', reason: 'Fechou a loja' }));
    expect((await P(tx => leadDetail(tx, id)))!.events[0].detail).toContain('Perdido: Fechou a loja');
    await P(tx => deleteLead(tx, a, id));
    expect(await P(tx => leadDetail(tx, id))).toBeNull();
  });

  it('calendário: importa uma vez, só publica o aprovado, e editar pede nova aprovação', async () => {
    expect(await P(tx => importLaunchPlan(tx, a, '2027-01-05'))).toBe(17);
    expect(await P(tx => importLaunchPlan(tx, a, '2027-02-02'))).toBe(0);
    const [p] = await P(listPosts);
    expect(p.planned_for!.toISOString()).toBe('2027-01-05T13:00:00.000Z');
    await expect(P(tx => closePost(tx, a, p.id, 'publicado'))).rejects.toThrow('Aprove');
    const save = (caption: string, approve?: string) => P(tx => savePost(tx, a, p.id, { title: p.title, caption, plannedFor: '2027-01-05T10:00', approve }));
    await expect(save('Resultado garantido', 'on')).rejects.toThrow('Corrija');
    await save(p.caption, 'on'); await save('mudei'); expect((await P(listPosts))[0].status).toBe('rascunho');
    await save(p.caption, 'on'); await P(tx => closePost(tx, a, p.id, 'publicado'));
    expect((await P(listPosts)).find(x => x.id === p.id)!.status).toBe('publicado');
  });

  it('origem da conta: limpa o parâmetro e não conta teste grátis como pagamento', async () => {
    await P(tx => recordSignupSource(tx, owner.userId, { utm_source: 'Instagram<script>', utm_campaign: 'lancamento-esgotado' }));
    expect(await P(resultsBySource)).toMatchObject([{ source: 'instagram-script', campaign: 'lancamento-esgotado', contas: 1, lojas: 1, pagantes: 0 }]);
    await P(tx => recordSignupSource(tx, owner.userId, {}));
  });

  it('agendador: escondido sem segredo, recusa token errado e anda a fila', async () => {
    const call = (auth?: string) => POST(new Request('http://x/api', { method: 'POST', headers: auth ? { authorization: auth } : {} }));
    delete process.env.CENTRAL_IA_JOB_TOKEN; expect((await call()).status).toBe(404);
    process.env.CENTRAL_IA_JOB_TOKEN = 't'.repeat(32);
    expect((await call('Bearer errado')).status).toBe(401);
    await post();
    expect(await (await call(`Bearer ${'t'.repeat(32)}`)).json()).toEqual({ ok: true, criadas: 0, etapas: 4 });
  });
});
