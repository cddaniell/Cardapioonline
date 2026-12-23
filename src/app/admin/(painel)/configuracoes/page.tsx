import type { Metadata } from 'next';
import Link from 'next/link';
import { CheckCircle2, CircleAlert } from 'lucide-react';
import { Card, PageHeader } from '@/components/ui/card';
import { withPlatform } from '@/server/db';
import { requirePlatformAdmin } from '@/server/auth/next';
import { companyIncomplete, getBrand, getCompany } from '@/server/settings';
import { formatDocument } from '@/lib/cpf';
import { integrations } from '@/server/admin/config';
import { demoStoreSlug } from '@/server/plans';
import { BrandForm, CompanyForm } from './form';

export const metadata: Metadata = { title: 'Configurações da plataforma' };
export const dynamic = 'force-dynamic';

export default async function PlatformSettings() {
  const admin = await requirePlatformAdmin(['superadmin', 'suporte']);
  const [brand, demo, company] = await Promise.all([getBrand(), demoStoreSlug(), getCompany()]);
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
        <Card data-testid="dados-empresa">
          <h2 className="text-lg font-semibold">Dados da empresa</h2>
          <p className="mb-3 mt-1 text-sm text-stone-600 dark:text-stone-400">Aparecem no rodapé do site, nos termos de uso e na política de privacidade. A lei do comércio eletrônico (Decreto 7.962/2013) exige razão social, CNPJ e endereço visíveis no site.</p>
          {companyIncomplete(company) && <p role="alert" className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-sm font-medium text-amber-900 dark:bg-amber-950 dark:text-amber-200">Preencha razão social, CNPJ, endereço e cidade do foro para os termos ficarem completos.</p>}
          {isSuper ? <CompanyForm razaoSocial={company.razaoSocial ?? ''} cnpj={company.cnpj ? formatDocument(company.cnpj) : ''} endereco={company.endereco ?? ''} foro={company.foro ?? ''} emailPrivacidade={company.emailPrivacidade ?? ''} encarregado={company.encarregado ?? ''} />
            : <p className="text-sm">{company.razaoSocial ?? 'Razão social não informada'}{company.cnpj ? ` · ${formatDocument(company.cnpj)}` : ''}</p>}
        </Card>
        <Card className="space-y-3 text-sm">
          <h2 className="text-lg font-semibold">Regras das lojas</h2>
          <p><strong>Planos:</strong> Essencial (até 150 pedidos online por mês), Pro (até 350) e Premium (sem limite), com 14 dias grátis a partir da assinatura. Sem taxa por pedido. — <Link href="/admin/faturas" className="underline">ver mensalidades</Link></p>
          <p><strong>Cortesia (isento):</strong> na ficha de cada estabelecimento.</p>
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
