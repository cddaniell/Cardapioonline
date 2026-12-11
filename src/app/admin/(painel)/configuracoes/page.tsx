import type { Metadata } from 'next';
import Link from 'next/link';
import { CheckCircle2, CircleAlert } from 'lucide-react';
import { Card, PageHeader } from '@/components/ui/card';
import { withPlatform } from '@/server/db';
import { requirePlatformAdmin } from '@/server/auth/next';
import { getBrand } from '@/server/settings';
import { integrations } from '@/server/admin/config';
import { defaultProfile } from '@/server/billing/service';
import { demoStoreSlug } from '@/server/plans';
import { BrandForm } from './form';

export const metadata: Metadata = { title: 'Configurações da plataforma' };
export const dynamic = 'force-dynamic';

export default async function PlatformSettings() {
  const admin = await requirePlatformAdmin(['superadmin', 'suporte']);
  const [brand, profile, demo] = await Promise.all([getBrand(), withPlatform(defaultProfile), demoStoreSlug()]);
  const isSuper = admin.platformRole === 'superadmin';
  return (
    <>
      <PageHeader title="Configurações da plataforma" description="O que vale para todas as lojas. Chaves e senhas nunca aparecem aqui: elas ficam só nas variáveis do Render." />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <h2 className="mb-3 text-lg font-semibold">Identidade e suporte</h2>
          {isSuper ? <BrandForm nome={brand.nome} emailSuporte={brand.emailSuporte ?? ''} whatsappSuporte={brand.whatsappSuporte ?? ''} />
            : <p className="text-sm">{brand.nome} · {brand.emailSuporte ?? 'sem e-mail'} · {brand.whatsappSuporte ?? 'sem WhatsApp'}</p>}
        </Card>
        <Card className="space-y-3 text-sm">
          <h2 className="text-lg font-semibold">Regras das lojas</h2>
          <p><strong>Taxa padrão:</strong> {profile ? profile.name : 'não definida'} — <Link href="/admin/comissoes" className="underline">alterar taxas e perfis</Link></p>
          <p><strong>Taxa por loja:</strong> na ficha de cada estabelecimento (perfil próprio ou isenção).</p>
          <p><strong>Loja de demonstração:</strong> {demo ? <a href={`/loja/${demo}`} target="_blank" className="underline">/loja/{demo}</a> : 'nenhuma'} — <Link href="/admin/estabelecimentos" className="underline">escolher em Estabelecimentos</Link></p>
          <p><strong>Suspender ou reativar loja:</strong> na ficha do estabelecimento.</p>
        </Card>
      </div>
      <h2 className="mb-3 mt-8 text-lg font-semibold">Integrações</h2>
      <ul className="grid gap-3 lg:grid-cols-2" data-testid="integracoes">
        {integrations().map(i => (
          <li key={i.key}><Card className="flex gap-3 p-4 text-sm">
            {i.on ? <CheckCircle2 className="size-6 shrink-0 text-emerald-600" aria-hidden /> : <CircleAlert className="size-6 shrink-0 text-amber-600" aria-hidden />}
            <div>
              <p className="font-semibold">{i.name} · {i.on ? 'ligado' : 'desligado'}</p>
              <p className="text-stone-700 dark:text-stone-300">{i.detail}</p>
              {(!i.on || i.key === 'fotos') && i.howTo && <p className="mt-1 text-xs text-stone-500">Como ligar: {i.howTo}</p>}
            </div>
          </Card></li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-stone-500">Para mudar uma integração: Render → serviço → Environment. O site reinicia sozinho ao salvar.</p>
    </>
  );
}
