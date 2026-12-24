export const STAGES = [
  ['novo', 'Novo interessado'], ['contato', 'Primeiro contato'], ['qualificado', 'Qualificado'], ['demo_agendada', 'Demonstração agendada'],
  ['demo_feita', 'Demonstração feita'], ['proposta', 'Proposta enviada'], ['cliente', 'Cliente'], ['perdido', 'Perdido'],
] as const;
export type LeadStage = (typeof STAGES)[number][0];
export const SOURCES = { instagram: 'Instagram', whatsapp: 'WhatsApp', google: 'Google', indicacao: 'Indicação', site: 'Site', visita: 'Visita', outro: 'Outro' } as const;
export const stageLabel = (s: string) => STAGES.find(x => x[0] === s)?.[1] ?? s;
