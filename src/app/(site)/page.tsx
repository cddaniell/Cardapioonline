import { BookOpen, ChefHat, ClipboardList, MessageCircle, QrCode, ShieldCheck, Smartphone, Wallet } from 'lucide-react';
import { ButtonLink } from '@/components/ui/button';
import { getBrand } from '@/server/settings';
import { demoStoreSlug, publicPricing } from '@/server/plans';
import { FeeExamples } from '@/components/fee-examples';

export const dynamic = 'force-dynamic';

const FEATURES = [
  { icon: Smartphone, title: 'Cardápio no celular', text: 'Seu cliente abre pelo link ou QR Code, sem instalar aplicativo.' },
  { icon: MessageCircle, title: 'Pedido no seu WhatsApp', text: 'O pedido chega organizado, com itens, endereço e forma de pagamento.' },
  { icon: ClipboardList, title: 'Central de pedidos', text: 'Acompanhe cada pedido do recebimento à entrega.' },
  { icon: ChefHat, title: 'Cozinha e PDV', text: 'Tela de preparo e caixa para balcão, telefone e mesas.' },
  { icon: Wallet, title: 'Estoque e financeiro', text: 'Ficha técnica, custo dos produtos e fluxo de caixa no mesmo lugar.' },
  { icon: ShieldCheck, title: 'Dados protegidos', text: 'Cada estabelecimento enxerga só os próprios dados. Acesso por função.' },
];

const FAQ = [
  ['Preciso instalar algum aplicativo?', 'Não. O cardápio abre no navegador do celular, e o painel funciona no computador, tablet ou celular.'],
  ['Os pedidos chegam no meu WhatsApp?', 'Sim. O cliente finaliza no cardápio e é levado ao WhatsApp da sua loja com a mensagem do pedido pronta para enviar. O pedido também fica registrado no painel.'],
  ['Quanto custa?', 'Não há mensalidade nem taxa de adesão. A plataforma cobra um percentual sobre os pedidos feitos pelo sistema. Sem pedidos, você não paga nada.'],
  ['Todos os recursos estão incluídos?', 'Sim. Cardápio, pedidos, cozinha, PDV, estoque e financeiro ficam disponíveis para todos os estabelecimentos, conforme forem lançados.'],
  ['Pedido cancelado paga taxa?', 'Não. A taxa vale apenas para pedidos concluídos.'],
  ['Funcionários têm acesso a tudo?', 'Não. Cada funcionário recebe uma função (caixa, cozinha, entregador etc.) e vê só o que ela permite.'],
  ['Como funciona a privacidade dos dados dos meus clientes?', 'Os dados dos seus clientes pertencem ao seu estabelecimento e não são compartilhados com outras lojas. Veja a política de privacidade.'],
];

export default async function Home() {
  const [brand, pricing, demo] = await Promise.all([getBrand(), publicPricing().catch(() => null), demoStoreSlug().catch(() => null)]);
  return (
    <>
      <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-16 lg:grid-cols-2 lg:py-24">
        <div>
          <p className="mb-3 inline-flex items-center gap-2 rounded-full bg-brand-50 px-3 py-1 text-sm text-brand-700 dark:bg-brand-700/20 dark:text-brand-100"><QrCode className="size-4" aria-hidden />Cardápio digital + gestão</p>
          <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">Venda pelo seu link, receba no seu WhatsApp e organize a operação.</h1>
          <p className="mt-5 text-lg text-stone-600 dark:text-stone-400">{brand.nome} reúne cardápio online, pedidos, cozinha, caixa, estoque e financeiro para lanchonetes, pizzarias, restaurantes e outros estabelecimentos de alimentação.</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <ButtonLink href="/cadastro" size="lg">Criar minha loja</ButtonLink>
            {demo ? <ButtonLink href={`/loja/${demo}`} size="lg" variant="secondary">Ver loja de demonstração</ButtonLink>
              : <ButtonLink href="/funcionalidades" size="lg" variant="secondary">Ver funcionalidades</ButtonLink>}
          </div>
        </div>
        <div aria-hidden className="mx-auto w-full max-w-sm rounded-[2rem] border-8 border-stone-900 bg-white p-4 shadow-xl dark:border-stone-700 dark:bg-stone-900">
          <div className="rounded-xl bg-stone-900 p-4 text-white"><div className="mb-2 size-10 rounded-lg bg-brand-600" /><p className="font-semibold">Sua loja</p><p className="text-xs text-white/70">Aberto · entrega e retirada</p></div>
          {['Hambúrguer da casa', 'Batata rústica', 'Refrigerante lata'].map(n => (
            <div key={n} className="mt-3 flex items-center gap-3 rounded-xl border border-stone-200 p-3 dark:border-stone-800"><div className="size-12 rounded-lg bg-stone-200 dark:bg-stone-800" /><div className="flex-1"><p className="text-sm font-medium">{n}</p><div className="mt-1 h-2 w-16 rounded bg-stone-200 dark:bg-stone-800" /></div></div>
          ))}
          <div className="mt-4 rounded-xl bg-brand-600 py-3 text-center text-sm font-medium text-white">Finalizar pelo WhatsApp</div>
        </div>
      </section>

      <section className="border-y border-stone-200 bg-stone-50 py-16 dark:border-stone-800 dark:bg-stone-900/40">
        <div className="mx-auto max-w-6xl px-4">
          <h2 className="text-center text-3xl font-bold tracking-tight">Tudo o que o seu estabelecimento precisa</h2>
          <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(f => (
              <div key={f.title} className="rounded-2xl bg-white p-6 ring-1 ring-stone-200 dark:bg-stone-900 dark:ring-stone-800">
                <f.icon className="size-6 text-brand-600" aria-hidden />
                <h3 className="mt-3 font-semibold">{f.title}</h3>
                <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">{f.text}</p>
              </div>
            ))}
          </div>
          <p className="mt-6 text-center text-sm"><a href="/funcionalidades" className="text-brand-700 hover:underline dark:text-brand-100">Veja o que já está disponível e o que está em desenvolvimento →</a></p>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-16">
        <h2 className="text-3xl font-bold tracking-tight">Por que vender pelo seu próprio canal</h2>
        <div className="mt-8 grid gap-6 md:grid-cols-3">
          {[['Relação direta com o cliente', 'O contato e o histórico de pedidos ficam com o seu estabelecimento.'],
            ['Você só paga quando vende', 'Sem mensalidade: a plataforma cobra um percentual dos pedidos. Mês sem pedidos, conta zerada.'],
            ['Operação organizada', 'Pedidos, cozinha, caixa e estoque conversam entre si e reduzem erros manuais.']].map(([t, d]) => (
            <div key={t}><BookOpen className="size-5 text-brand-600" aria-hidden /><h3 className="mt-2 font-semibold">{t}</h3><p className="mt-1 text-sm text-stone-600 dark:text-stone-400">{d}</p></div>
          ))}
        </div>
      </section>

      <section id="precos" className="border-t border-stone-200 py-16 dark:border-stone-800">
        <div className="mx-auto grid max-w-4xl items-center gap-10 px-4 md:grid-cols-2">
          <div>
            <h2 className="text-3xl font-bold tracking-tight">Você só paga quando vende</h2>
            <p className="mt-3 text-stone-600 dark:text-stone-400">Sem mensalidade, sem taxa de adesão e com todos os recursos incluídos.</p>
            {pricing && <p className="mt-4 text-lg font-medium">Taxa: {pricing.description}.</p>}
            <a href="/precos" className="mt-4 inline-block text-sm text-brand-700 underline dark:text-brand-100">Como a taxa é calculada</a>
          </div>
          {pricing && <div className="rounded-2xl border border-stone-200 p-5 dark:border-stone-800"><FeeExamples profile={pricing.profile} /></div>}
        </div>
      </section>

      <section id="perguntas" className="mx-auto max-w-3xl px-4 py-16">
        <h2 className="text-center text-3xl font-bold tracking-tight">Perguntas frequentes</h2>
        <div className="mt-8 divide-y divide-stone-200 dark:divide-stone-800">
          {FAQ.map(([q, a]) => (
            <details key={q} className="group py-4">
              <summary className="cursor-pointer list-none font-medium marker:hidden">{q}</summary>
              <p className="mt-2 text-stone-600 dark:text-stone-400">{a}</p>
            </details>
          ))}
        </div>
      </section>

      <section id="contato" className="bg-stone-900 py-16 text-white">
        <div className="mx-auto max-w-3xl px-4 text-center">
          <h2 className="text-3xl font-bold tracking-tight">Pronto para receber pedidos pelo seu link?</h2>
          <p className="mt-3 text-white/80">Crie a conta, cadastre o estabelecimento e compartilhe o cardápio.</p>
          <div className="mt-6 flex justify-center"><ButtonLink href="/cadastro" size="lg">Criar conta grátis</ButtonLink></div>
          {(brand.emailSuporte || brand.whatsappSuporte) && (
            <p className="mt-8 text-sm text-white/70">Suporte: {brand.emailSuporte && <a href={`mailto:${brand.emailSuporte}`} className="underline">{brand.emailSuporte}</a>}
              {brand.emailSuporte && brand.whatsappSuporte && ' · '}
              {brand.whatsappSuporte && <a href={`https://wa.me/${brand.whatsappSuporte}`} className="underline">WhatsApp</a>}</p>
          )}
        </div>
      </section>
    </>
  );
}
