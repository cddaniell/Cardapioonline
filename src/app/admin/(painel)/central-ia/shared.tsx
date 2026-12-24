import { Badge } from '@/components/ui/card';
import type { TaskStatus } from '@/server/central-ia/engine';

export const STATUS: Record<TaskStatus, [string, 'neutral' | 'success' | 'warning' | 'danger' | 'brand']> = {
  fila: ['Na fila', 'neutral'], executando: ['Trabalhando', 'brand'], bloqueada: ['Falta conexão', 'warning'], aguardando_aprovacao: ['Espera você', 'warning'],
  aprovada: ['Aprovada', 'success'], rejeitada: ['Rejeitada', 'danger'], falhou: ['Falhou', 'danger'], cancelada: ['Cancelada', 'neutral'],
};
export const StatusBadge = ({ status }: { status: TaskStatus }) => <Badge tone={STATUS[status][1]}>{STATUS[status][0]}</Badge>;
export const STAGE = { proposta: 'Proposta', critica: 'Revisão', consolidacao: 'Versão consolidada', auditoria: 'Auditoria', fim: 'Concluída' } as const;
export const when = (d: Date | string) => new Date(d).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
/** Data pura (coluna date), sem mudar de dia pelo fuso. */
export const dayOf = (d: Date | string) => (typeof d === 'string' ? d.slice(0, 10) : d.toISOString().slice(0, 10)).split('-').reverse().join('/');
export const Bullets = ({ title, items }: { title: string; items?: string[] }) => !items?.length ? null : (
  <div><p className="font-medium">{title}</p><ul className="list-disc pl-5">{items.map((t, i) => <li key={i}>{t}</li>)}</ul></div>
);
