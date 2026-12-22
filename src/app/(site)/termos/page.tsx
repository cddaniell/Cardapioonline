import type { Metadata } from 'next';
import { monthlyBillingActive } from '@/server/billing/policy';
import { getBrand } from '@/server/settings';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Termos de uso' };

export default async function TermsPage() {
  const { nome } = await getBrand();
  return (
    <article className="prose-sm mx-auto max-w-3xl space-y-4 px-4 py-16 [&_h2]:mt-8 [&_h2]:text-lg [&_h2]:font-semibold">
      <h1 className="text-3xl font-bold">Termos de uso</h1>
      <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">Modelo inicial. Deve ser revisado por advogado e completado com razão social, CNPJ e endereço do proprietário da plataforma antes do uso comercial.</p>
      <h2>1. O serviço</h2><p>{nome} oferece, por assinatura, ferramentas para estabelecimentos publicarem cardápio digital, receberem e gerenciarem pedidos e organizarem a operação.</p>
      <h2>2. Conta</h2><p>Você é responsável pelas informações da conta, pela guarda da senha e pelos acessos que conceder a funcionários.</p>
      <h2>3. Conteúdo do estabelecimento</h2><p>Produtos, preços, fotos, ingredientes e informações sobre alergênicos são fornecidos pelo estabelecimento, que responde pela sua exatidão e pelas vendas realizadas.</p>
      <h2>4. Remuneração</h2><p>{monthlyBillingActive() ? 'A remuneração segue o plano mensal contratado. As comissões dos pedidos anteriores à transição permanecem nos extratos e nas faturas conforme as condições originais.' : 'A plataforma cobra um percentual sobre os pedidos realizados, conforme a taxa informada no painel do estabelecimento em Taxas e cobrança. Pedidos cancelados não geram taxa. As taxas são faturadas mensalmente. Em caso de atraso, após o período de carência, os recursos podem ser restringidos até a regularização. Alterações na taxa serão comunicadas com antecedência.'}</p>
      <h2>5. Uso proibido</h2><p>É proibido usar a plataforma para atividades ilícitas, envio de mensagens não autorizadas ou tentativa de acessar dados de outros estabelecimentos.</p>
      <h2>6. Suspensão</h2><p>Contas que violem estes termos podem ser suspensas. Toda suspensão é registrada com motivo.</p>
      <h2>7. Documentos fiscais</h2><p>Recibos e comprovantes gerados pela plataforma não são documentos fiscais.</p>
    </article>
  );
}
