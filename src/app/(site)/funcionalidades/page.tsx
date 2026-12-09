import type { Metadata } from 'next';
import { Badge } from '@/components/ui/card';
import { CURRENT_PHASE } from '@/lib/modules';

export const metadata: Metadata = { title: 'Funcionalidades' };

/** Transparência: mostra o que já funciona e o que está em desenvolvimento, por fase do ROADMAP.md. */
const GROUPS: { title: string; phase: number; items: string[] }[] = [
  { title: 'Fundação', phase: 1, items: ['Cadastro e login seguros', 'Recuperação de senha e confirmação de e-mail', 'Cadastro do estabelecimento com endereço exclusivo', 'Link, QR Code e compartilhamento no WhatsApp', 'Funções e permissões por funcionário', 'Cobrança por percentual dos pedidos, com perfis de taxa', 'Painel do superadministrador com verificação em duas etapas', 'Registro de auditoria'] },
  { title: 'Cardápio e pedidos', phase: 2, items: ['Produtos, categorias, fotos e complementos', 'Pizzas com meio a meio e bordas', 'Carrinho e checkout', 'Pedido enviado ao WhatsApp da loja', 'Central de pedidos em tempo real', 'Acompanhamento do pedido por link', 'Extrato de taxas por pedido e fatura mensal'] },
  { title: 'Operação', phase: 3, items: ['PDV para balcão, telefone e mesas', 'Tela da cozinha (KDS) por estação', 'Impressão de comandas', 'Estoque, ficha técnica, compras e fornecedores', 'Abertura e fechamento de caixa', 'Convite de funcionários'] },
  { title: 'Financeiro', phase: 4, items: ['Fluxo de caixa', 'Contas a pagar e a receber', 'Demonstrativo de resultado gerencial', 'Relatórios e exportação'] },
  { title: 'Expansão', phase: 5, items: ['CRM e segmentação de clientes', 'Cupons, fidelidade e cashback', 'Entrega por bairro, CEP ou distância', 'Entregadores', 'Mesas e comandas com QR Code', 'Pagamento online', 'Domínio próprio'] },
  { title: 'Automação', phase: 6, items: ['WhatsApp Business API oficial', 'Assistente com inteligência artificial', 'Integrações externas'] },
];

export default function FeaturesPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-16">
      <h1 className="text-4xl font-bold tracking-tight">Funcionalidades</h1>
      <p className="mt-3 text-stone-600 dark:text-stone-400">A plataforma é entregue em fases. Abaixo, o que já está disponível e o que está em desenvolvimento.</p>
      <div className="mt-10 space-y-8">
        {GROUPS.map(g => (
          <section key={g.title}>
            <div className="flex items-center gap-3"><h2 className="text-xl font-semibold">{g.title}</h2>
              {g.phase <= CURRENT_PHASE ? <Badge tone="success">Disponível</Badge> : <Badge>Em desenvolvimento · fase {g.phase}</Badge>}</div>
            <ul className="mt-3 grid gap-2 sm:grid-cols-2">{g.items.map(i => <li key={i} className="rounded-lg border border-stone-200 px-3 py-2 text-sm dark:border-stone-800">{i}</li>)}</ul>
          </section>
        ))}
      </div>
    </div>
  );
}
