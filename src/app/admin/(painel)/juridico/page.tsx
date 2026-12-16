import type { Metadata } from 'next';
import Link from 'next/link';
import { requirePlatformAdmin } from '@/server/auth/next';
import { withPlatform } from '@/server/db';
import { Card, PageHeader, Stat } from '@/components/ui/card';
export const metadata: Metadata = { title: 'Central jurídica' };
export const dynamic = 'force-dynamic';
export default async function LegalAdmin() {
  await requirePlatformAdmin(['superadmin']);
  const { docs, count } = await withPlatform(async tx => ({ docs: await tx`SELECT d.id, d.kind, d.version, d.title, d.published_at, (SELECT count(*)::int FROM legal_acceptances a WHERE a.document_id = d.id) AS accepts FROM legal_documents d ORDER BY d.created_at DESC LIMIT 100`, count: (await tx`SELECT count(*)::int AS n FROM legal_acceptances`)[0].n }));
  return <><PageHeader title="Central jurídica" description="Documentos versionados e comprovantes de aceite."/><div className="grid gap-3 sm:grid-cols-2"><Stat label="Versões registradas (até 100)" value={docs.length}/><Stat label="Aceites registrados" value={Number(count)}/></div><Card className="mt-5 space-y-3"><h2 className="font-semibold">Preparação jurídica</h2><p className="text-sm">Nenhuma minuta é publicada automaticamente. Complete os dados do prestador e obtenha revisão jurídica antes de ativar novos contratos.</p><div className="flex flex-wrap gap-4 text-sm"><Link className="underline" href="/termos">Minuta dos termos</Link><Link className="underline" href="/privacidade">Minuta da privacidade</Link></div></Card><Card className="mt-5 space-y-3"><h2 className="font-semibold">Versões e aceites</h2>{docs.length === 0 ? <p className="text-sm">Nenhuma versão aprovada cadastrada nesta estrutura.</p> : docs.map(d => <div key={d.id} className="border-b border-stone-200 py-3 dark:border-stone-800"><strong>{d.title} · {d.version}</strong><p className="text-sm">{d.published_at ? 'Publicada' : 'Rascunho'} · {d.accepts} aceite(s)</p></div>)}</Card></>;
}
