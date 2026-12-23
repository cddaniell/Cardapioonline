import Image from 'next/image';
import { Bell, Bot, Check, ChefHat, ChevronDown, ClipboardList, HeartHandshake, MessageCircle, QrCode, ShieldCheck, Smartphone, Sparkles, Store, Wallet } from 'lucide-react';
import { AVAILABLE } from '@/lib/availability';
import { Soon } from '@/components/soon';
import { ButtonLink } from '@/components/ui/button';
import { getBrand } from '@/server/settings';
import { demoStoreSlug } from '@/server/plans';

export const dynamic = 'force-dynamic';

const FEATURES = [
  { icon: Smartphone, title: 'Cardápio no celular', text: 'Fotos grandes, letras legíveis e busca fácil. O cliente abre pelo link, sem instalar aplicativo.', ready: AVAILABLE.cardapio, big: true },
  { icon: MessageCircle, title: 'Pedido no seu WhatsApp', text: 'O cliente monta o pedido com uma conta rápida, que vale para todas as lojas, e ele chega pronto no WhatsApp da loja.', ready: AVAILABLE.pedidos },
  { icon: QrCode, title: 'Link e QR Code da loja', text: 'Endereço exclusivo, cartaz com QR Code para imprimir e botão para compartilhar.', ready: true },
  { icon: Bot, title: 'Robô do WhatsApp', text: 'Responde sozinho a qualquer hora: manda o link do cardápio, mostra como está o pedido e chama você quando precisa.', ready: true, dark: true },
  { icon: ClipboardList, title: 'Painel de pedidos', text: 'Pedido novo toca um som. Acompanhe cada etapa até a entrega.', ready: AVAILABLE.painelPedidos },
  { icon: ChefHat, title: 'Cozinha e PDV', text: 'Tela de preparo e caixa para balcão, telefone e mesas.', ready: AVAILABLE.operacao },
  { icon: Wallet, title: 'Estoque e financeiro', text: 'Estoque de produtos, despesas e movimentações do caixa.', ready: AVAILABLE.financeiro },
  { icon: ShieldCheck, title: 'Dados protegidos', text: 'Cada estabelecimento enxerga só os próprios dados. Acesso por função.', ready: true },
];

const STEPS = [
  { icon: Store, title: 'Crie sua loja', text: 'Cadastre o nome, o logo, os horários e os bairros de entrega. Leva poucos minutos.' },
  { icon: Smartphone, title: 'Monte o cardápio', text: 'Produtos com foto, tamanhos e adicionais. Já vem um cardápio inicial para você ajustar.' },
  { icon: Bell, title: 'Receba os pedidos', text: 'Compartilhe o link ou o QR Code. O pedido chega no painel com som e no seu WhatsApp.' },
];

const FAQ = [
  ['Preciso instalar algum aplicativo?', 'Não. O cardápio abre no navegador do celular, e o painel funciona no computador, tablet ou celular.'],
  ['Os pedidos chegam no meu WhatsApp?', AVAILABLE.pedidos ? 'Sim. O cliente monta o carrinho, finaliza com a conta de cliente (criada em segundos, vale para todas as lojas) e é levado ao WhatsApp da sua loja com a mensagem do pedido pronta. O pedido fica registrado com número e link de acompanhamento, e aparece no seu painel com aviso sonoro.' : 'Em breve. O cliente vai finalizar no cardápio e ser levado ao WhatsApp da sua loja com a mensagem do pedido pronta. Hoje o cliente já vê o cardápio completo e chama a loja no WhatsApp com um toque.'],
  ['Onde vejo quanto custa?', 'Na página Preços, no menu do site. Lá estão as condições atuais e como a cobrança é feita.'],
  ['O que significa "Em breve"?', 'São recursos que ainda estão em construção. Eles aparecem no painel assim que ficam prontos.'],
  ['Funcionários têm acesso a tudo?', 'Não. Cada funcionário recebe uma função (caixa, cozinha, entregador etc.) e vê só o que ela permite.'],
  ['Como funciona a privacidade dos dados dos meus clientes?', 'Os dados dos seus clientes pertencem ao seu estabelecimento e não são compartilhados com outras lojas. Veja a política de privacidade.'],
];

function ProductOverview() {
  const panels = [
    { title: 'Cardápio digital', text: 'Link próprio, fotos e adicionais', icon: Smartphone, tone: 'bg-brand-700/15 text-brand-700 dark:text-neon' },
    { title: 'Pedidos e cozinha', text: 'Da confirmação ao preparo', icon: ChefHat, tone: 'bg-amber-500/15 text-amber-800 dark:text-amber-300' },
    { title: 'WhatsApp da loja', text: 'Atendimento no seu número', icon: MessageCircle, tone: 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300' },
  ];
  return (
    <div aria-hidden className="relative overflow-hidden rounded-3xl border border-stone-200 bg-stone-100 p-3 shadow-2xl dark:border-stone-700 dark:bg-graphite sm:p-4">
      <div className="flex overflow-hidden rounded-2xl border border-stone-200 bg-white dark:border-stone-800 dark:bg-ink">
        <div className="hidden w-12 shrink-0 flex-col items-center gap-5 border-r border-stone-200 pt-6 text-stone-500 dark:border-stone-800 dark:text-stone-400 sm:flex">
          <Store className="size-5 text-brand-700 dark:text-neon" />
          <ClipboardList className="size-4" />
          <ChefHat className="size-4" />
        </div>
        <div className="min-w-0 flex-1 p-3 sm:p-5">
          <Image src="/img/principal.webp" alt="" width={2320} height={560} sizes="(min-width: 1024px) 420px, 85vw" className="h-36 w-full rounded-xl object-cover object-[55%_center] sm:h-40" />
          <div className="mt-3 grid gap-2">
            {panels.map(({ title, text, tone, icon: Icon }) => (
              <div key={title} className="flex items-center gap-3 rounded-xl border border-stone-200 p-3 dark:border-stone-800 dark:bg-graphite">
                <span className={`grid size-9 shrink-0 place-items-center rounded-lg ${tone}`}><Icon className="size-4" /></span>
                <div className="min-w-0"><p className="text-sm font-semibold">{title}</p><p className="text-xs text-stone-600 dark:text-stone-400">{text}</p></div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export default async function Home() {
  const [brand, demo] = await Promise.all([getBrand(), demoStoreSlug().catch(() => null)]);
  return (
    <>
      {/* Topo */}
      <section className="relative overflow-hidden">
        <div aria-hidden className="pointer-events-none fundo-grade absolute inset-0" />
        <div aria-hidden className="absolute left-1/2 top-0 -z-10 h-[420px] w-[820px] -translate-x-1/2 rounded-full bg-brand-500/15 blur-3xl" />
        <div className="relative mx-auto grid max-w-6xl items-center gap-10 px-4 pb-16 pt-14 lg:grid-cols-[1.15fr_1fr] lg:pt-24">
          <div className="entrar text-center lg:text-left">
            <p className="inline-flex items-center gap-2 rounded-full bg-white/80 px-3 py-1 text-sm font-medium text-brand-700 shadow-sm ring-1 ring-brand-500/20 backdrop-blur dark:bg-stone-900/80 dark:text-brand-100">
              <Sparkles className="size-4" aria-hidden />Cardápio digital para delivery
            </p>
            <h1 className="mt-5 text-4xl font-extrabold tracking-tight text-balance sm:text-5xl lg:text-6xl">
              Seu cliente pede fácil pelo celular. <span className="text-brand-700 dark:text-neon">Você recebe no WhatsApp.</span>
            </h1>
            <p className="mt-6 text-lg text-pretty text-stone-600 dark:text-stone-400">{brand.nome} é feito para lanchonetes, pizzarias e restaurantes: simples para a loja e fácil para qualquer cliente, até para quem não tem costume com tecnologia.</p>
            <div className="mt-8 flex flex-wrap justify-center gap-3 lg:justify-start">
              <ButtonLink href="/cadastro" size="lg" className="rounded-full px-7 shadow-lg shadow-brand-600/25">14 dias grátis</ButtonLink>
              {demo ? <ButtonLink href={`/loja/${demo}`} size="lg" variant="secondary" className="rounded-full px-7">Ver um cardápio de exemplo</ButtonLink>
                : <ButtonLink href="/funcionalidades" size="lg" variant="secondary" className="rounded-full px-7">O que já funciona</ButtonLink>}
            </div>
            <ul className="mt-8 flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm text-stone-600 lg:justify-start dark:text-stone-400">
              {['Funciona no celular', 'Sem instalar aplicativo', 'Cliente com conta protegida'].map(t => (
                <li key={t} className="inline-flex items-center gap-1.5"><Check className="size-4 text-emerald-600" aria-hidden />{t}</li>
              ))}
            </ul>
            {!AVAILABLE.pedidos && <p className="mt-4 text-sm text-stone-600 dark:text-stone-400"><Soon className="mr-1" /> O carrinho com o pedido pronto no WhatsApp está em construção.</p>}
          </div>
          <ProductOverview />
        </div>
      </section>

      {/* Como funciona */}
      <section id="como-funciona" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-24">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-sm font-semibold uppercase tracking-widest text-brand-600 dark:text-neon">Como funciona</p>
          <h2 className="mt-2 text-3xl font-bold tracking-tight text-balance sm:text-4xl">Do cadastro ao primeiro pedido, em três passos</h2>
        </div>
        <ol className="relative mt-14 grid gap-6 md:grid-cols-3">
          <div aria-hidden className="absolute left-[16%] right-[16%] top-7 hidden h-px bg-gradient-to-r from-transparent via-stone-300 to-transparent md:block dark:via-stone-700" />
          {STEPS.map((s, i) => (
            <li key={s.title} className="relative text-center">
              <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-white shadow-md ring-1 ring-stone-200 dark:bg-stone-900 dark:ring-stone-800">
                <s.icon className="size-6 text-brand-600 dark:text-neon" aria-hidden />
              </div>
              <p className="mt-4 text-xs font-semibold text-stone-500 dark:text-stone-300">PASSO {i + 1}</p>
              <h3 className="mt-1 text-lg font-semibold">{s.title}</h3>
              <p className="mx-auto mt-2 max-w-xs text-sm text-stone-600 dark:text-stone-400">{s.text}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* Recursos */}
      <section className="border-y border-stone-200 bg-stone-50 py-24 dark:border-stone-800 dark:bg-stone-900/40">
        <div className="mx-auto max-w-6xl px-4">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-sm font-semibold uppercase tracking-widest text-brand-600 dark:text-neon">Recursos</p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight text-balance sm:text-4xl">Tudo o que o seu estabelecimento precisa</h2>
          </div>
          <div className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {FEATURES.map(f => (
              <div key={f.title} className={[
                'group relative overflow-hidden rounded-3xl p-6 transition-all hover:-translate-y-0.5 hover:shadow-lg',
                f.big ? 'sm:col-span-2 lg:row-span-2' : '',
                f.dark ? 'bg-stone-900 text-white ring-1 ring-stone-800 sm:col-span-2 dark:bg-black' : 'bg-white ring-1 ring-stone-200 dark:bg-stone-900 dark:ring-stone-800',
              ].join(' ')}>
                <div className="flex items-start justify-between gap-2">
                  <span className={f.dark ? 'flex size-11 items-center justify-center rounded-xl bg-white/10' : 'flex size-11 items-center justify-center rounded-xl bg-brand-50 dark:bg-brand-700/20'}>
                    <f.icon className={f.dark ? 'size-5 text-amber-300' : 'size-5 text-brand-600 dark:text-brand-100'} aria-hidden />
                  </span>
                  {!f.ready && <Soon />}
                </div>
                <h3 className={f.big ? 'mt-5 text-2xl font-bold' : 'mt-4 font-semibold'}>{f.title}</h3>
                <p className={`mt-1.5 text-sm ${f.dark ? 'text-white/75' : 'text-stone-600 dark:text-stone-400'}`}>{f.text}</p>
                {f.big && (
                  <div aria-hidden className="mt-8 grid grid-cols-3 gap-3">
                    {['🍔', '🍕', '🥤'].map(e => <div key={e} className="flex aspect-square items-center justify-center rounded-2xl bg-gradient-to-br from-amber-100 to-brand-100 text-4xl transition-transform group-hover:scale-105 dark:from-stone-800 dark:to-stone-800">{e}</div>)}
                  </div>
                )}
              </div>
            ))}
          </div>
          <p className="mt-8 text-center text-sm"><a href="/funcionalidades" className="font-medium text-brand-700 underline-offset-4 hover:underline dark:text-brand-100">Veja o que já está disponível e o que está em desenvolvimento →</a></p>
        </div>
      </section>

      {/* Por que */}
      <section className="mx-auto max-w-6xl px-4 py-24">
        <div className="max-w-2xl">
          <p className="text-sm font-semibold uppercase tracking-widest text-brand-600 dark:text-neon">Seu próprio canal</p>
          <h2 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">Por que vender pelo seu próprio link</h2>
        </div>
        <div className="mt-12 grid gap-6 md:grid-cols-3">
          {[[HeartHandshake, 'Relação direta com o cliente', 'O contato e o histórico de pedidos ficam com o seu estabelecimento.'],
            [Wallet, 'Sem intermediário no seu pedido', 'O cliente pede direto para você, pelo seu link, e o pedido chega no seu painel e no seu WhatsApp.'],
            [Smartphone, 'Fácil para todo mundo', 'Botões grandes, palavras simples e conta do cliente em segundos: seu cliente pede sem pedir ajuda.']].map(([Icon, t, d]) => {
            const I = Icon as typeof Wallet;
            return (
              <div key={t as string} className="border-l-2 border-brand-500 pl-5">
                <I className="size-5 text-brand-600 dark:text-neon" aria-hidden />
                <h3 className="mt-3 font-semibold">{t as string}</h3>
                <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">{d as string}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Perguntas */}
      <section id="perguntas" className="scroll-mt-20 border-t border-stone-200 py-24 dark:border-stone-800">
        <div className="mx-auto max-w-3xl px-4">
          <h2 className="text-center text-3xl font-bold tracking-tight sm:text-4xl">Perguntas frequentes</h2>
          <div className="mt-10 space-y-3">
            {FAQ.map(([q, a]) => (
              <details key={q} className="group rounded-2xl bg-stone-50 px-5 ring-1 ring-stone-200 transition-colors open:bg-white open:shadow-sm dark:bg-stone-900/60 dark:ring-stone-800 dark:open:bg-stone-900">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 font-medium marker:hidden">
                  {q}<ChevronDown className="size-5 shrink-0 text-stone-500 transition-transform group-open:rotate-180 dark:text-stone-300" aria-hidden />
                </summary>
                <p className="pb-5 text-stone-600 dark:text-stone-400">{a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* Chamada final */}
      <section id="contato" className="px-4 pb-24">
        <div className="relative mx-auto max-w-6xl overflow-hidden rounded-[2rem] bg-stone-900 px-6 py-16 text-center text-white sm:px-12 dark:bg-black dark:ring-1 dark:ring-stone-800">
          <div aria-hidden className="absolute -top-24 left-1/2 h-64 w-[640px] -translate-x-1/2 rounded-full bg-brand-500/40 blur-3xl" />
          <div className="relative">
            <h2 className="text-3xl font-bold tracking-tight text-balance sm:text-4xl">Pronto para receber pedidos pelo seu link?</h2>
            <p className="mx-auto mt-3 max-w-xl text-white/80">Crie a conta, cadastre o estabelecimento e compartilhe o cardápio.</p>
            <div className="mt-8 flex justify-center"><ButtonLink href="/cadastro" size="lg" variant="secondary" className="rounded-full px-8">Começar 14 dias grátis</ButtonLink></div>
            {(brand.emailSuporte || brand.whatsappSuporte) && (
              <p className="mt-8 text-sm text-white/70">Suporte: {brand.emailSuporte && <a href={`mailto:${brand.emailSuporte}`} className="underline">{brand.emailSuporte}</a>}
                {brand.emailSuporte && brand.whatsappSuporte && ' · '}
                {brand.whatsappSuporte && <a href={`https://wa.me/${brand.whatsappSuporte}`} className="underline">WhatsApp</a>}</p>
            )}
          </div>
        </div>
      </section>
    </>
  );
}
