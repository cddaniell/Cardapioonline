import type { Audit, Critique, Delivery, Stage } from '@/lib/central-ia/prompts';
import type { CallResult } from './providers';
import type { HubMessage, Task } from './engine';

/** Modo de teste: percorre o fluxo inteiro sem chamar IA e sem custo. Todo texto sai marcado como simulação. */
export function simulate(stage: Stage, t: Task, previous: HubMessage[]): CallResult {
  const tag = '[SIMULAÇÃO]';
  const delivery = (step: string): Delivery => ({
    titulo: `${tag} ${t.title}`, resumo: `${tag} Texto de teste para conferir o fluxo. Nenhum modelo de IA foi chamado.`,
    formato: t.kind === 'post' ? 'reel' : 'nenhum', entrega: `${tag} ${step} de: ${t.objective.slice(0, 200)}`, producao: '', chamada: '',
    evidencias: [], suposicoes: ['Tudo aqui é simulado.'],
  });
  const data: Delivery | Critique | Audit = stage === 'proposta' ? delivery('Primeira versão')
    : stage === 'consolidacao' ? delivery('Versão final')
    : stage === 'critica' ? { nota: previous.some(m => m.stage === 'critica') ? 9 : 8, pontos_fortes: [`${tag} Fluxo funcionando.`], problemas: [], melhorias: [`${tag} Troque para o modo real para receber uma crítica de verdade.`] }
    : { nota: 8, aprovado: true, problemas: [], parecer: `${tag} Auditoria de teste.` };
  return { data, tokens: 0, costMicroUsd: 0, model: 'simulacao', problem: null };
}
