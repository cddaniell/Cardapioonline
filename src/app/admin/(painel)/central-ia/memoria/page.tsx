import type { Metadata } from 'next';
import { Badge, Card, EmptyState, PageHeader } from '@/components/ui/card';
import { withPlatform } from '@/server/db';
import { requirePlatformAdmin } from '@/server/auth/next';
import { CATEGORIES, officialFacts, searchKnowledge, type Knowledge } from '@/server/central-ia/knowledge';
import { ActForm, Area, In, inputClass, Pick } from '../ui';
import { when } from '../shared';

export const metadata: Metadata = { title: 'Memória da equipe de IA' };
const options = Object.entries(CATEGORIES);

export default async function Memory({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  await requirePlatformAdmin(['superadmin']);
  const q = String((await searchParams).q ?? '').slice(0, 200);
  const [facts, items, versions] = [await officialFacts(), ...(await withPlatform(async tx => [
    q ? await searchKnowledge(tx, q, 50) : await tx<Knowledge[]>`SELECT id, category, title, body, version, active, updated_at FROM ai_knowledge ORDER BY active DESC, updated_at DESC LIMIT 100`,
    await tx<{ knowledge_id: string; version: number; saved_at: Date }[]>`SELECT knowledge_id, version, saved_at FROM ai_knowledge_versions ORDER BY version DESC LIMIT 1000`,
  ] as const))];
  return (
    <div className="space-y-6">
      <PageHeader title="Memória" description="O que a equipe consulta antes de cada tarefa." />
      <Card><details><summary className="cursor-pointer font-semibold">Dados oficiais, lidos do sistema agora</summary><p className="mt-2 text-sm">Preço, plano e recurso vêm do próprio sistema. Para mudar, mude o produto.</p><pre className="mt-3 whitespace-pre-wrap font-sans text-sm">{facts}</pre></details></Card>
      <Card><details><summary className="cursor-pointer font-semibold">Ensinar algo à equipe</summary><div className="mt-4"><ActForm action="knowledgeAction" submit="Guardar" clear><Pick label="Assunto" name="category" options={options} defaultValue="preferencia" /><In label="Título" name="title" required maxLength={160} /><Area label="Conteúdo" name="body" required maxLength={6000} /></ActForm></div></details></Card>
      <form className="flex gap-2" role="search"><label htmlFor="q" className="sr-only">Buscar na memória</label><input id="q" name="q" defaultValue={q} placeholder="Buscar na memória" className={inputClass} /><button className="rounded-xl px-4 text-sm font-semibold ring-1 ring-stone-300 dark:ring-stone-700">Buscar</button></form>
      {!items.length ? <EmptyState title={q ? 'Nada encontrado' : 'Memória vazia'}>{q ? 'Tente outras palavras.' : 'Guarde preferências, respostas aprovadas e resultados.'}</EmptyState> : (
        <ul className="space-y-3">{items.map(k => (
          <li key={k.id}><Card className="space-y-3 p-4 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-semibold">{k.title}</p><span className="flex gap-2"><Badge tone="brand">{CATEGORIES[k.category]}</Badge><Badge>versão {k.version}</Badge>{!k.active && <Badge tone="danger">Arquivada</Badge>}</span></div>
            <p className="whitespace-pre-wrap">{k.body}</p>
            <details><summary className="cursor-pointer font-medium">Editar ou restaurar</summary><div className="mt-3 space-y-4">
              <ActForm key={k.version} action="knowledgeAction" hidden={{ id: k.id }} submit="Salvar nova versão"><Pick label="Assunto" name="category" options={options} defaultValue={k.category} /><In label="Título" name="title" defaultValue={k.title} required /><Area label="Conteúdo" name="body" defaultValue={k.body} required /></ActForm>
              {versions.filter(v => v.knowledge_id === k.id && v.version < k.version).map(v => <ActForm key={v.version} action="restoreAction" hidden={{ id: k.id, version: String(v.version) }} submit={`Restaurar versão ${v.version} (${when(v.saved_at)})`} variant="secondary" size="sm" inline />)}
              <ActForm action="archiveAction" hidden={{ id: k.id, active: k.active ? '0' : '1' }} submit={k.active ? 'Arquivar' : 'Reativar'} variant="secondary" size="sm" inline />
            </div></details>
          </Card></li>
        ))}</ul>
      )}
    </div>
  );
}
