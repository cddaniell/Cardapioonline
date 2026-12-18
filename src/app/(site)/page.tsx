import Image from 'next/image';
import { Bell, Bot, Check, ChefHat, ChevronDown, ClipboardList, HeartHandshake, MessageCircle, QrCode, ShieldCheck, Smartphone, Sparkles, Store, Wallet } from 'lucide-react';
import { AVAILABLE } from '@/lib/availability';
import { Soon } from '@/components/soon';
import { ButtonLink } from '@/components/ui/button';
import { getBrand } from '@/server/settings';
import { demoStoreSlug, publicPricing } from '@/server/plans';
import { FeeExamples } from '@/components/fee-examples';

export const dynamic = 'force-dynamic';

const FEATURES = [
  { icon: Smartphone, title: 'Cardápio no celular', text: 'Fotos grandes, letras legíveis e busca fácil. O cliente abre pelo link, sem instalar aplicativo.', ready: AVAILABLE.cardapio, big: true },
  { icon: MessageCircle, title: 'Pedido no seu WhatsApp', text: 'O cliente monta o pedido sem criar conta e ele chega pronto no WhatsApp da loja.', ready: AVAILABLE.pedidos },
  { icon: QrCode, title: 'Link e QR Code da loja', text: 'Endereço exclusivo, cartaz com QR Code para imprimir e botão para compartilhar.', ready: true },
  { icon: Bot, title: 'Robô do WhatsApp', text: 'Responde sozinho a qualquer hora: manda o link do cardápio, mostra como está o pedido e chama você quando precisa.', ready: true, dark: true },
  { icon: ClipboardList, title: 'Painel de pedidos', text: 'Pedido novo toca um som. Acompanhe cada etapa até a entrega.', ready: AVAILABLE.painelPedidos },
  { icon: ChefHat, title: 'Cozinha e PDV', text: 'Tela de preparo e caixa para balcão, telefone e mesas.', ready: AVAILABLE.operacao },
  { icon: Wallet, title: 'Estoque e financeiro', text: 'Ficha técnica, custo dos produtos e fluxo de caixa no mesmo lugar.', ready: AVAILABLE.financeiro },
  { icon: ShieldCheck, title: 'Dados protegidos', text: 'Cada estabelecimento enxerga só os próprios dados. Acesso por função.', ready: true },
];

const STEPS = [
  { icon: Store, title: 'Crie sua loja', text: 'Cadastre o nome, o logo, os horários e os bairros de entrega. Leva poucos minutos.' },
  { icon: Smartphone, title: 'Monte o cardápio', text: 'Produtos com foto, tamanhos e adicionais. Já vem um cardápio inicial para você ajustar.' },
  { icon: Bell, title: 'Receba os pedidos', text: 'Compartilhe o link ou o QR Code. O pedido chega no painel com som e no seu WhatsApp.' },
];

const FAQ = [
  ['Preciso instalar algum aplicativo?', 'Não. O cardápio abre no navegador do celular, e o painel funciona no computador, tablet ou celular.'],
  ['Os pedidos chegam no meu WhatsApp?', AVAILABLE.pedidos ? 'Sim. O cliente monta o carrinho, finaliza sem criar conta e é levado ao WhatsApp da sua loja com a mensagem do pedido pronta. O pedido fica registrado com número e link de acompanhamento, e aparece no seu painel com aviso sonoro.' : 'Em breve. O cliente vai finalizar no cardápio e ser levado ao WhatsApp da sua loja com a mensagem do pedido pronta. Hoje o cliente já vê o cardápio completo e chama a loja no WhatsApp com um toque.'],
  ['Quanto custa?', 'Não há mensalidade nem taxa de adesão. A plataforma cobra um percentual sobre os pedidos feitos pelo sistema. Sem pedidos, você não paga nada.'],
  ['Todos os recursos estão incluídos?', 'Sim. Tudo o que for lançado fica disponível para todos os estabelecimentos, sem mensalidade. Os itens marcados como "Em breve" ainda estão em construção.'],
  ['Pedido de balcão ou de mesa paga taxa?', 'Não. A taxa vale só para pedidos concluídos feitos pelo cardápio online.'],
  ['Pedido cancelado paga taxa?', 'Não. A taxa vale apenas para pedidos concluídos.'],
  ['Funcionários têm acesso a tudo?', 'Não. Cada funcionário recebe uma função (caixa, cozinha, entregador etc.) e vê só o que ela permite.'],
  ['Como funciona a privacidade dos dados dos meus clientes?', 'Os dados dos seus clientes pertencem ao seu estabelecimento e não são compartilhados com outras lojas. Veja a política de privacidade.'],
];

/** Ilustração de um cardápio no celular (desenho, não é uma loja de verdade). */
function PhoneMock() {
  const items = [['X-Burguer', 'Pão, carne e queijo', 'R$ 18,90'], ['Pizza calabresa', 'Média ou grande', 'R$ 42,00'], ['Batata frita', 'Porção individual', 'R$ 14,00']];
  return (
    <div aria-hidden className="relative mx-auto w-full max-w-[300px] select-none">
      <div className="absolute -inset-10 -z-10 rounded-full bg-gradient-to-tr from-brand-500/30 via-amber-300/20 to-rose-400/20 blur-3xl" />
      <div className="rounded-[2.5rem] bg-stone-900 p-2.5 shadow-2xl ring-1 ring-stone-800">
        <div className="overflow-hidden rounded-[2rem] bg-white dark:bg-stone-50">
          <div className="h-24 bg-gradient-to-br from-brand-500 to-amber-400" />
          <div className="-mt-7 px-4">
            <div className="flex size-14 items-center justify-center rounded-2xl bg-white text-2xl shadow-md ring-4 ring-white">🍔</div>
            <p className="mt-2 font-bold text-stone-900">Sua Lanchonete</p>
            <p className="text-xs text-emerald-700">● Aberta agora · entrega em 40 min</p>
          </div>
          <div className="mt-3 flex gap-2 px-4 text-[11px] font-medium">
            {['Lanches', 'Pizzas', 'Bebidas'].map((c, i) => <span key={c} className={i === 0 ? 'rounded-full bg-stone-900 px-3 py-1 text-white' : 'rounded-full bg-stone-100 px-3 py-1 text-stone-700'}>{c}</span>)}
          </div>
          <ul className="mt-3 space-y-2 px-4 pb-4">
            {items.map(([n, d, p]) => (
              <li key={n} className="flex items-center gap-3 rounded-xl bg-stone-50 p-2.5 ring-1 ring-stone-100">
                <div className="size-11 shrink-0 rounded-lg bg-gradient-to-br from-amber-200 to-brand-100" />
                <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-stone-900">{n}</p><p className="truncate text-[11px] text-stone-500">{d}</p></div>
                <p className="text-sm font-bold text-stone-900">{p}</p>
              </li>
            ))}
          </ul>
          <div className="mx-4 mb-4 rounded-xl bg-emerald-700 py-2.5 text-center text-sm font-semibold text-white">Ver carrinho · R$ 60,90</div>
        </div>
      </div>
      <div className="flutuar absolute -left-28 top-[12.5rem] hidden rounded-2xl bg-white p-3 text-xs shadow-xl ring-1 ring-stone-200 sm:block dark:bg-stone-900 dark:ring-stone-800">
        <p className="flex items-center gap-1.5 font-semibold"><Bell className="size-3.5 text-brand-600" />Pedido novo!</p>
        <p className="mt-0.5 text-stone-500">#128 · Entrega · R$ 60,90</p>
      </div>
      <div className="flutuar absolute -right-6 -bottom-5 hidden rounded-2xl bg-emerald-700 px-3 py-2 text-xs font-medium text-white shadow-xl [animation-delay:1.5s] sm:block">
        <MessageCircle className="mr-1 inline size-3.5" />Pedido enviado no WhatsApp
      </div>
    </div>
  );
}

export default async function Home() {
  const [brand, pricing, demo] = await Promise.all([getBrand(), publicPricing().catch(() => null), demoStoreSlug().catch(() => null)]);
  return (
    <>
      {/* Topo */}
      <section className="relative overflow-hidden">
        <div aria-hidden className="fundo-grade absolute inset-0 -z-10" />
        <div aria-hidden className="absolute left-1/2 top-0 -z-10 h-[420px] w-[820px] -translate-x-1/2 rounded-full bg-brand-500/15 blur-3xl" />
        <div className="mx-auto grid max-w-6xl items-center gap-14 px-4 pb-16 pt-14 lg:grid-cols-[1.15fr_1fr] lg:pt-24">
          <div className="entrar text-center lg:text-left">
            <p className="inline-flex items-center gap-2 rounded-full bg-white/80 px-3 py-1 text-sm font-medium text-brand-700 shadow-sm ring-1 ring-brand-500/20 backdrop-blur dark:bg-stone-900/80 dark:text-brand-100">
              <Sparkles className="size-4" aria-hidden />Cardápio digital para delivery
            </p>
            <h1 className="mt-5 text-4xl font-extrabold tracking-tight text-balance sm:text-5xl lg:text-6xl">
              Seu cliente pede fácil pelo celular. <span className="bg-gradient-to-r from-brand-600 via-orange-500 to-amber-500 bg-clip-text text-transparent">Você recebe no WhatsApp.</span>
            </h1>
            <p className="mt-6 text-lg text-pretty text-stone-600 dark:text-stone-400">{brand.nome} é feito para lanchonetes, pizzarias e restaurantes: simples para a loja e fácil para qualquer cliente, até para quem não tem costume com tecnologia.</p>
            <div className="mt-8 flex flex-wrap justify-center gap-3 lg:justify-start">
              <ButtonLink href="/cadastro" size="lg" className="rounded-full px-7 shadow-lg shadow-brand-600/25">Criar minha loja</ButtonLink>
              {demo ? <ButtonLink href={`/loja/${demo}`} size="lg" variant="secondary" className="rounded-full px-7">Ver um cardápio de exemplo</ButtonLink>
                : <ButtonLink href="/funcionalidades" size="lg" variant="secondary" className="rounded-full px-7">O que já funciona</ButtonLink>}
            </div>
            <ul className="mt-8 flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm text-stone-600 lg:justify-start dark:text-stone-400">
              {['Sem mensalidade', 'Sem instalar aplicativo', 'Pedido sem cadastro'].map(t => (
                <li key={t} className="inline-flex items-center gap-1.5"><Check className="size-4 text-emerald-600" aria-hidden />{t}</li>
              ))}
            </ul>
            {!AVAILABLE.pedidos && <p className="mt-4 text-sm text-stone-600 dark:text-stone-400"><Soon className="mr-1" /> O carrinho com o pedido pronto no WhatsApp está em construção.</p>}
          </div>
          <PhoneMock />
        </div>
      </section>

      {/* Foto */}
      <section className="mx-auto max-w-6xl px-4">
        <div className="relative overflow-hidden rounded-[2rem] ring-1 ring-stone-200 dark:ring-stone-800">
          <Image src="/img/principal.webp" alt="Senhora sorrindo enquanto faz um pedido pelo celular e um entregador chega com lanche e pizza" width={2320} height={560} priority sizes="(min-width: 1152px) 1120px, 100vw" className="aspect-[4/3] w-full object-cover object-[55%_center] sm:aspect-auto sm:h-auto" />
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent p-6 pt-20 text-white sm:p-8">
            <p className="max-w-lg text-lg font-semibold sm:text-xl">Feito para quem tem pouca intimidade com o celular: botões grandes e palavras simples.</p>
          </div>
        </div>
      </section>

      {/* Como funciona */}
      <section id="como-funciona" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-24">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-sm font-semibold uppercase tracking-widest text-brand-600">Como funciona</p>
          <h2 className="mt-2 text-3xl font-bold tracking-tight text-balance sm:text-4xl">Do cadastro ao primeiro pedido, em três passos</h2>
        </div>
        <ol className="relative mt-14 grid gap-6 md:grid-cols-3">
          <div aria-hidden className="absolute left-[16%] right-[16%] top-7 hidden h-px bg-gradient-to-r from-transparent via-stone-300 to-transparent md:block dark:via-stone-700" />
          {STEPS.map((s, i) => (
            <li key={s.title} className="relative text-center">
              <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-white shadow-md ring-1 ring-stone-200 dark:bg-stone-900 dark:ring-stone-800">
                <s.icon className="size-6 text-brand-600" aria-hidden />
              </div>
              <p className="mt-4 text-xs font-semibold text-stone-500">PASSO {i + 1}</p>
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
            <p className="text-sm font-semibold uppercase tracking-widest text-brand-600">Recursos</p>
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
          <p className="text-sm font-semibold uppercase tracking-widest text-brand-600">Seu próprio canal</p>
          <h2 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">Por que vender pelo seu próprio link</h2>
        </div>
        <div className="mt-12 grid gap-6 md:grid-cols-3">
          {[[HeartHandshake, 'Relação direta com o cliente', 'O contato e o histórico de pedidos ficam com o seu estabelecimento.'],
            [Wallet, 'Você só paga quando vende', 'Sem mensalidade: a plataforma cobra um percentual dos pedidos. Mês sem pedidos, conta zerada.'],
            [Smartphone, 'Fácil para todo mundo', 'Botões grandes, palavras simples e pedido sem cadastro: seu cliente pede sem pedir ajuda.']].map(([Icon, t, d]) => {
            const I = Icon as typeof Wallet;
            return (
              <div key={t as string} className="border-l-2 border-brand-500 pl-5">
                <I className="size-5 text-brand-600" aria-hidden />
                <h3 className="mt-3 font-semibold">{t as string}</h3>
                <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">{d as string}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Preço */}
      <section id="precos" className="px-4 pb-24">
        <div className="mx-auto max-w-5xl rounded-[2rem] bg-gradient-to-br from-brand-500 via-orange-500 to-amber-400 p-px shadow-xl shadow-brand-600/10">
          <div className="grid items-center gap-10 rounded-[calc(2rem-1px)] bg-white p-8 md:grid-cols-2 md:p-12 dark:bg-stone-950">
            <div>
              <p className="text-sm font-semibold uppercase tracking-widest text-brand-600">Preço</p>
              <h2 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">Você só paga quando vende</h2>
              <p className="mt-4 flex items-end gap-2"><span className="text-6xl font-extrabold tracking-tight">R$ 0</span><span className="pb-2 text-stone-500">de mensalidade</span></p>
              <ul className="mt-6 space-y-2.5 text-sm">
                {['Sem taxa de adesão', 'Todos os recursos incluídos', 'Pedidos de balcão e de mesa não pagam taxa', 'Pedido cancelado não paga taxa'].map(t => (
                  <li key={t} className="flex items-center gap-2"><Check className="size-4 shrink-0 text-emerald-600" aria-hidden />{t}</li>
                ))}
              </ul>
              {pricing && <p className="mt-6 rounded-xl bg-stone-50 px-4 py-3 text-sm font-medium dark:bg-stone-900">Taxa: {pricing.description}.</p>}
              <div className="mt-6 flex flex-wrap items-center gap-4">
                <ButtonLink href="/cadastro" size="lg" className="rounded-full px-7">Criar minha loja</ButtonLink>
                <a href="/precos" className="text-sm font-medium text-brand-700 underline-offset-4 hover:underline dark:text-brand-100">Como a taxa é calculada</a>
              </div>
            </div>
            {pricing && (
              <div className="rounded-2xl bg-stone-50 p-6 ring-1 ring-stone-200 dark:bg-stone-900 dark:ring-stone-800">
                <p className="mb-3 text-sm font-semibold">Exemplos de taxa por pedido</p>
                <FeeExamples profile={pricing.profile} />
              </div>
            )}
          </div>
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
                  {q}<ChevronDown className="size-5 shrink-0 text-stone-500 transition-transform group-open:rotate-180" aria-hidden />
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
            <div className="mt-8 flex justify-center"><ButtonLink href="/cadastro" size="lg" variant="secondary" className="rounded-full px-8">Criar conta grátis</ButtonLink></div>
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
