import type { Metadata } from 'next';
import { PRODUCTS } from '@/lib/brand';
import { Badge } from '@/components/ui/card';
import { AVAILABLE } from '@/lib/availability';
import { Soon } from '@/components/soon';

export const metadata: Metadata = { title: 'Funcionalidades' };

type Item = { label: string; ready: boolean };
const ok = (label: string): Item => ({ label, ready: true });
const when = (ready: boolean) => (label: string): Item => ({ label, ready });

/** Transparência: cada item mostra se já funciona. Os valores vêm de src/lib/availability.ts. */
const GROUPS: { title: string; product?: string; later?: boolean; items: Item[] }[] = [
  { title: 'Conta e loja', items: [ok('Cadastro e login seguros'), ok('Recuperação de senha e confirmação de e-mail'), ok('Cadastro do estabelecimento com endereço exclusivo'), ok('Link, QR Code e compartilhamento no WhatsApp'), ok('Funções e permissões por funcionário')] },
  { title: 'Cardápio', product: PRODUCTS.digital, items: [...['Categorias e produtos com foto', 'Tamanhos e adicionais (ex.: ponto da carne, extras)', 'Pizza meio a meio e bordas', 'Botão de esgotado a um toque', 'Duplicar e arquivar produtos pelo celular'].map(when(AVAILABLE.cadastroCardapio)), ...['Cardápio completo para o cliente, com busca', 'Horários de funcionamento e pausa de pedidos', 'Entrega e retirada, com taxa por bairro'].map(when(AVAILABLE.cardapio))] },
  { title: 'Pedidos', items: [...['Conta do cliente com aceite dos termos e proteção contra trote', 'Pedido enviado ao WhatsApp da loja', 'Acompanhamento do pedido por link'].map(when(AVAILABLE.pedidos)), ...['Painel de pedidos com aviso sonoro', 'Impressão do pedido (58 e 80 mm)', 'Vendas do dia e produtos mais vendidos'].map(when(AVAILABLE.painelPedidos))] },
  { title: 'Plano e pagamento', product: PRODUCTS.pay, items: [ok('Mensalidade fixa, sem taxa por pedido'), ok('Uso do plano e faturas no painel'), ...['Pix online direto na conta da loja'].map(when(AVAILABLE.pixOnline))] },
  { title: 'Gestão', product: PRODUCTS.gestao, items: [...['PDV para balcão, telefone e mesas', 'Tela da cozinha'].map(when(AVAILABLE.operacao)), ...['Estoque de produtos', 'Caixa e financeiro'].map(when(AVAILABLE.financeiro)), ok('Cupons e pontuação de fidelidade'), ...['Ficha técnica e compras', 'Resgate e cashback'].map(when(false))] },
];

export default function FeaturesPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-16">
      <h1 className="text-4xl font-bold tracking-tight">Funcionalidades</h1>
      <p className="mt-3 text-stone-600 dark:text-stone-400">O que já funciona e o que está chegando. Itens marcados como <Soon /> ainda não estão disponíveis.</p>
      <div className="mt-10 space-y-8">
        {GROUPS.map(g => {
          const all = g.items.every(i => i.ready);
          return (
            <section key={g.title}>
              <div className="flex items-center gap-3"><h2 className="text-xl font-semibold">{g.title}</h2>
                {g.product && <span className="text-sm font-medium text-brand-700 dark:text-neon">{g.product}</span>}
                {all ? <Badge tone="success">Disponível</Badge> : g.later ? <Badge>Depois das primeiras lojas</Badge> : null}</div>
              <ul className="mt-3 grid gap-2 sm:grid-cols-2">{g.items.map(i => (
                <li key={i.label} className="flex items-center justify-between gap-2 rounded-lg border border-stone-200 px-3 py-2 text-sm dark:border-stone-800">{i.label}{!i.ready && <Soon />}</li>
              ))}</ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
