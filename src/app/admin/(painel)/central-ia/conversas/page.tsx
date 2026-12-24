import type { Metadata } from 'next';
import Link from 'next/link';
import { EmptyState, PageHeader } from '@/components/ui/card';
import { withPlatform } from '@/server/db';
import { requirePlatformAdmin } from '@/server/auth/next';
import { recentMessages } from '@/server/central-ia/engine';
import { MessageCard } from '../message';

export const metadata: Metadata = { title: 'Conversas da equipe de IA' };
export default async function Conversations() {
  await requirePlatformAdmin(['superadmin']);
  const rows = await withPlatform(tx => recentMessages(tx));
  return (
    <>
      <PageHeader title="Sala de comunicação" description="O que Claude e OpenAI trocaram, do mais novo para o mais antigo. Mostra entregas e decisões, sem o raciocínio interno dos modelos." />
      {!rows.length ? <EmptyState title="Nenhuma conversa ainda">Crie uma tarefa em Equipe.</EmptyState> :
        <div className="space-y-3">{rows.map(m => <MessageCard key={m.id} m={m}><p className="mb-2"><Link href={`/admin/central-ia/tarefas/${m.task_id}`} className="underline">{m.title}</Link></p></MessageCard>)}</div>}
    </>
  );
}
