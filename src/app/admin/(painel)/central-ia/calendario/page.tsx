import type { Metadata } from 'next';
import Link from 'next/link';
import { Badge, Card, EmptyState, PageHeader } from '@/components/ui/card';
import { withPlatform } from '@/server/db';
import { requirePlatformAdmin } from '@/server/auth/next';
import { listPosts, trackedLink, type Post, type PostStatus } from '@/server/central-ia/calendar';
import { LAUNCH_PLAN } from '@/lib/central-ia/launch-plan';
import { ActForm, Area, Check, CopyButton, In } from '../ui';

export const metadata: Metadata = { title: 'Calendário de posts' };
const FORMAT: Record<string, string> = { reel: 'Reel', carrossel: 'Carrossel', stories: 'Stories', imagem: 'Imagem' };
const ST: Record<PostStatus, [string, 'neutral' | 'success' | 'brand' | 'danger']> = { rascunho: ['Rascunho', 'neutral'], aprovado: ['Aprovado', 'brand'], publicado: ['Publicado', 'success'], cancelado: ['Cancelado', 'danger'] };
const tz = 'America/Sao_Paulo';
const day = (d: Date) => d.toLocaleDateString('pt-BR', { timeZone: tz, weekday: 'long', day: '2-digit', month: 'long' });
const hour = (d: Date) => d.toLocaleTimeString('pt-BR', { timeZone: tz, hour: '2-digit', minute: '2-digit' });
const localInput = (d: Date) => d.toLocaleString('sv-SE', { timeZone: tz }).slice(0, 16).replace(' ', 'T');

function PostItem({ p }: { p: Post }) {
  const open = p.status === 'rascunho' || p.status === 'aprovado';
  return (
    <li><Card className="p-4 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div><p className="font-semibold">{p.title}</p><p className="text-stone-600 dark:text-stone-400">{p.planned_for ? `${hour(p.planned_for)} · ` : ''}{FORMAT[p.format]}{p.call_to_action && ` · ${p.call_to_action}`}{p.signups > 0 && ` · ${p.signups} conta(s) criada(s)`}</p></div>
        <Badge tone={ST[p.status][1]}>{ST[p.status][0]}</Badge>
      </div>
      <details className="mt-2"><summary className="cursor-pointer font-medium">{open ? 'Ver e editar' : 'Ver legenda'}</summary>
        <div className="mt-3 space-y-4">
          <div className="flex flex-wrap gap-2">{p.caption && <CopyButton text={p.caption} label="Copiar legenda" />}<CopyButton text={trackedLink(p.campaign)} label="Copiar link rastreável" />{p.task_id && <Link href={`/admin/central-ia/tarefas/${p.task_id}`} className="self-center underline">Ver a tarefa</Link>}</div>
          {open ? <ActForm action="savePostAction" hidden={{ id: p.id }} submit="Salvar" key={`${p.id}-${p.status}`}>
              <In label="Título" name="title" defaultValue={p.title} required maxLength={160} />
              <Area label="Legenda" name="caption" defaultValue={p.caption} maxLength={2200} rows={10} />
              <In label="Data e hora (Brasília)" name="plannedFor" type="datetime-local" defaultValue={p.planned_for ? localInput(p.planned_for) : ''} />
              <Check name="approve" label="Aprovar este texto para publicação" defaultChecked={p.status === 'aprovado'} />
              <Check name="checked" label="Se houver alerta, conferi e assumo" />
            </ActForm> : <p className="whitespace-pre-wrap">{p.caption || 'Sem legenda.'}</p>}
          {open && <div className="flex flex-wrap gap-2">
            {p.status === 'aprovado' && <ActForm action="closePostAction" hidden={{ id: p.id, status: 'publicado' }} submit="Já publiquei" size="sm" inline />}
            <ActForm action="closePostAction" hidden={{ id: p.id, status: 'cancelado' }} submit="Cancelar post" size="sm" variant="secondary" inline />
          </div>}
        </div>
      </details>
    </Card></li>
  );
}

export default async function Calendar() {
  await requirePlatformAdmin(['superadmin']);
  const posts = await withPlatform(tx => listPosts(tx));
  const groups = new Map<string, Post[]>();
  for (const p of posts) { const k = p.planned_for ? day(p.planned_for) : 'Sem data'; groups.set(k, [...(groups.get(k) ?? []), p]); }
  const imported = posts.some(p => p.campaign.startsWith('lancamento-'));
  return (
    <>
      <PageHeader title="Calendário de posts" description="Aprove o texto, publique pelo Instagram e marque aqui. A publicação automática entra quando a conta estiver ligada à Meta." />
      {!imported && <Card className="mb-6">
        <h2 className="font-semibold">Plano de lançamento</h2>
        <p className="mb-3 mt-1 text-sm">{LAUNCH_PLAN.length} posts em 30 dias, com as legendas da primeira semana prontas. Comece numa terça-feira.</p>
        <ActForm action="importPlanAction" submit="Pôr no calendário"><In label="Data do primeiro post" name="start" type="date" required /></ActForm>
      </Card>}
      {!posts.length ? <EmptyState title="Calendário vazio">Importe o plano ou aprove um post da equipe.</EmptyState> :
        <div className="space-y-6" data-testid="calendario">{[...groups].map(([d, list]) => <section key={d}><h2 className="mb-2 text-sm font-semibold first-letter:uppercase">{d}</h2><ul className="space-y-2">{list.map(p => <PostItem key={p.id} p={p} />)}</ul></section>)}</div>}
    </>
  );
}
