import type { Metadata } from 'next';
import { Badge, Card, EmptyState, PageHeader } from '@/components/ui/card';
import { requireTenant } from '@/server/auth/next';
import { can } from '@/server/authz/access';
import { withTenant } from '@/server/db';
import { currentStore } from '@/server/menu/service';
import { accountStatus, pixPlatformReady } from '@/server/payments/pix';
import { asaasEnv } from '@/server/payments/asaas';
import { ConnectForm, DisconnectForm, ToggleForm } from './ui';

export const metadata: Metadata = { title: 'Pix online' };
export const dynamic = 'force-dynamic';

export default async function PaymentsPage() {
  const { access } = await requireTenant();
  if (!can(access, 'integracoes.gerenciar')) {
    return <><PageHeader title="Pix online" /><EmptyState title="Seu papel não permite configurar pagamentos.">Peça ao responsável pelo estabelecimento.</EmptyState></>;
  }
  const { store, account } = await withTenant(access.tenantId, async tx => {
    const store = await currentStore(tx);
    const [{ pay_pix }] = await tx<{ pay_pix: boolean }[]>`SELECT pay_pix FROM stores WHERE id = ${store.id}`;
    return { store: { ...store, pay_pix }, account: await accountStatus(tx, store.id) };
  });
  const ready = pixPlatformReady();
  const env = asaasEnv();
  const usable = account && account.environment === env;
  return (
    <>
      <PageHeader title="Pix online" description="O cliente paga pelo celular na hora do pedido e o dinheiro cai direto na conta Asaas da sua loja." />
      <Card className="mb-6 space-y-2 text-sm">
        <p><strong>Como funciona:</strong> o pedido só aparece no seu painel (e toca o alarme) depois que o Pix é pago. Se o cliente não pagar em 30 minutos, o pedido é cancelado sozinho.</p>
        <p>A taxa da plataforma desse pedido já é separada no próprio Pix e abatida da sua fatura do mês, para não ser cobrada duas vezes.</p>
        <p>Se você cancelar um pedido pago, o Asaas devolve o dinheiro ao cliente.</p>
      </Card>
      {!ready ? (
        <EmptyState title="O Pix online ainda está sendo ligado pela plataforma.">Assim que estiver pronto, você conecta sua conta aqui. Enquanto isso, o cliente pode escolher Pix na entrega.</EmptyState>
      ) : (
        <Card className="space-y-4" data-testid="pix-online">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold">Conta Asaas</h2>
            {!account ? <Badge>Não conectada</Badge> : !usable ? <Badge tone="warning">Conectada no ambiente de testes</Badge> : account.enabled ? <Badge tone="success">Ligado</Badge> : <Badge tone="warning">Desligado</Badge>}
            {env === 'sandbox' && <Badge tone="brand">Modo de teste (sandbox)</Badge>}
          </div>
          {account ? (
            <>
              <p className="text-sm text-stone-600 dark:text-stone-400">Conectada em {account.connectedAt.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })} · carteira {account.walletId.slice(0, 8)}…</p>
              {!store.pay_pix && <p className="text-sm font-medium text-amber-800">Atenção: o Pix está desligado nas formas de pagamento da loja (Configurações). Ligue lá para aparecer no cardápio.</p>}
              {usable && <ToggleForm enabled={account.enabled} />}
              <details className="text-sm"><summary className="cursor-pointer py-2 underline">Trocar a chave…</summary><ConnectForm reconnect /></details>
              <DisconnectForm />
            </>
          ) : (
            <>
              <ol className="list-decimal space-y-1 pl-5 text-sm">
                <li>Crie a conta da sua loja em asaas.com (é grátis abrir) e cadastre uma chave Pix lá.</li>
                <li>No Asaas, vá em Integrações → Chave de API e gere uma chave.</li>
                <li>Cole a chave abaixo. Nós conferimos com o Asaas e ligamos o aviso de pagamento sozinhos.</li>
              </ol>
              <ConnectForm />
            </>
          )}
        </Card>
      )}
    </>
  );
}
