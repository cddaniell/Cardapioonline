import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Badge, Card, PageHeader } from '@/components/ui/card';
import { buttonClass } from '@/components/ui/button';
import { withPlatform } from '@/server/db';
import { requirePlatformAdmin } from '@/server/auth/next';
import { leadDetail } from '@/server/central-ia/crm';
import { STAGES, stageLabel } from '@/lib/central-ia/crm';
import { ActForm, Area, Check, In, Pick } from '../../ui';
import { when } from '../../shared';
import { LeadFields } from '../lead-fields';

export const metadata: Metadata = { title: 'Interessado' };
export default async function LeadPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePlatformAdmin(['superadmin']);
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const d = await withPlatform(tx => leadDetail(tx, id));
  if (!d) notFound();
  const { lead: l, events, tasks } = d;
  const mayContact = !!l.consent_at && !l.opted_out_at;
  return (
    <div className="space-y-6">
      <PageHeader title={l.business} description={[l.contact, l.segment, l.city].filter(Boolean).join(' · ') || undefined} actions={<Badge tone="brand">{stageLabel(l.stage)}</Badge>} />
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Card className="space-y-5">
          <div><h2 className="mb-3 text-lg font-semibold">Etapa</h2>
            <ActForm action="moveLeadAction" hidden={{ id: l.id }} submit="Mudar etapa" key={l.stage}>
              <Pick label="Nova etapa" name="stage" defaultValue={l.stage} options={STAGES} />
              <In label="Motivo (só se foi perdido)" name="reason" maxLength={300} defaultValue={l.loss_reason ?? ''} />
            </ActForm></div>
          <div><h2 className="mb-3 text-lg font-semibold">Anotar</h2><ActForm action="noteLeadAction" hidden={{ id: l.id }} submit="Anotar" clear variant="secondary"><In label="O que aconteceu" name="text" maxLength={500} required /></ActForm></div>
        </Card>
        <Card className="space-y-4">
          <h2 className="text-lg font-semibold">Contato</h2>
          {mayContact ? <>
            {l.phone && <a href={`https://wa.me/${l.phone}`} target="_blank" rel="noopener noreferrer" className={buttonClass({ variant: 'secondary' })}>Abrir conversa no WhatsApp</a>}
            <ActForm action="createTaskAction" hidden={{ kind: 'abordagem', leadId: l.id, title: `Mensagem para ${l.business}`.slice(0, 160), priority: '1' }} submit="Pedir mensagem à equipe" pending="Criando…">
              <Area label="Qual é o objetivo da mensagem?" name="objective" required rows={3} placeholder="Ex.: ela gostou do cardápio e quer saber se serve para 200 pedidos por mês." />
            </ActForm>
            <p className="text-xs text-stone-600 dark:text-stone-400">A IA recebe só estabelecimento, segmento, cidade e etapa. Nome e telefone não saem daqui.</p>
            <ActForm action="optOutAction" hidden={{ id: l.id }} submit="Pediu para não receber contato" variant="secondary" size="sm" />
          </> : <p className="text-sm">{l.opted_out_at ? 'Esta pessoa pediu para não receber contato.' : 'Sem autorização de contato registrada. Marque no cadastro só se a pessoa procurou você ou autorizou.'}</p>}
          {tasks.length > 0 && <ul className="space-y-1 text-sm">{tasks.map(t => <li key={t.id}><Link className="underline" href={`/admin/central-ia/tarefas/${t.id}`}>{t.title}</Link></li>)}</ul>}
        </Card>
      </div>
      <Card><details><summary className="cursor-pointer font-semibold">Editar cadastro</summary><div className="mt-4"><ActForm action="leadAction" hidden={{ id: l.id }} submit="Salvar cadastro" key={String(l.updated_at)}><LeadFields l={l} /></ActForm></div></details></Card>
      <Card><h2 className="mb-3 text-lg font-semibold">Histórico</h2><ul className="space-y-2 text-sm">{events.map(e => <li key={e.id}><span className="text-stone-600 dark:text-stone-400">{when(e.created_at)}</span> {e.detail}</li>)}</ul></Card>
      <Card><details><summary className="cursor-pointer text-sm font-medium">Excluir os dados desta pessoa</summary><div className="mt-3"><ActForm action="deleteLeadAction" hidden={{ id: l.id }} submit="Excluir de vez" variant="danger"><Check name="confirm" label="Entendo que o cadastro, o histórico e as mensagens preparadas somem e não voltam" /></ActForm></div></details></Card>
    </div>
  );
}
