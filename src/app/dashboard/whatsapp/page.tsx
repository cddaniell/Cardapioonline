import type { Metadata } from 'next';
import { AlertTriangle, Lightbulb, MessageCircle } from 'lucide-react';
import { Badge, Card, EmptyState, PageHeader } from '@/components/ui/card';
import { requireTenant } from '@/server/auth/next';
import { can } from '@/server/authz/access';
import { hasFeature } from '@/server/authz/entitlements';
import { withTenant } from '@/server/db';
import { currentStore } from '@/server/menu/service';
import { appUrl } from '@/server/mailer';
import { accountStatus, listConversations } from '@/server/whatsapp/service';
import { BUTTONS, greetingText } from '@/lib/whatsapp-bot';
import { ConnectForm, CopyField, DisconnectForm, GreetingForm, ReleaseForm, ToggleForm } from './ui';

export const metadata: Metadata = { title: 'Robô do WhatsApp' };
export const dynamic = 'force-dynamic';

const when = (d: Date) => d.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const phoneLabel = (waId: string) => waId.startsWith('55') && waId.length >= 12 ? `(${waId.slice(2, 4)}) ${waId.slice(4, -4)}-${waId.slice(-4)}` : `+${waId}`;

export default async function WhatsappPage() {
  const { access } = await requireTenant();
  const title = <PageHeader title="Robô do WhatsApp" description="Responde seus clientes sozinho, a qualquer hora: manda o link do cardápio, mostra como está o pedido e chama você quando o cliente pede atendente." />;
  if (!can(access, 'clientes.visualizar')) return <>{title}<EmptyState title="Seu papel não permite ver o WhatsApp.">Peça ao responsável pelo estabelecimento.</EmptyState></>;
  if (!hasFeature(access.entitlements, 'whatsapp_api')) return <>{title}<EmptyState title="O robô do WhatsApp não está no seu plano.">Fale com o suporte para liberar.</EmptyState></>;
  const manage = can(access, 'integracoes.gerenciar');
  const { store, acc, convs } = await withTenant(access.tenantId, async tx => {
    const store = await currentStore(tx);
    return { store, acc: await accountStatus(tx, store.id), convs: await listConversations(tx, store.id) };
  });
  const now = new Date();
  const waiting = convs.filter(c => c.humanUntil && c.humanUntil > now);
  const hookUrl = acc.hookId ? `${appUrl()}/api/whatsapp/${acc.hookId}` : '';
  const defaultHello = `Olá! 👋 Aqui é o atendimento automático de *${store.name}*.`;
  const preview = greetingText({ name: store.name, greeting: acc.greeting, menuUrl: '', status: { kind: 'aberta', title: 'Aberta agora', detail: 'Fecha às 23:00' }, weekly: [], address: null });

  return (
    <>
      {title}
      {waiting.length > 0 && (
        <p role="alert" data-testid="aviso-atendente" className="mb-4 flex gap-2 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-950 ring-1 ring-amber-200 dark:bg-amber-950/30 dark:text-amber-200 dark:ring-amber-900">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span><b>{waiting.length === 1 ? '1 cliente pediu' : `${waiting.length} clientes pediram`} atendente.</b> Responda pelo WhatsApp da loja. O robô fica quieto com esse cliente por 2 horas, ou até você tocar em &quot;Devolver ao robô&quot;.</span>
        </p>
      )}

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          {manage && (
            <Card className="space-y-4" data-testid="config-whatsapp">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-semibold">Número da loja</h2>
                {!acc.connected ? <Badge>Não conectado</Badge> : acc.enabled ? <Badge tone="success">Robô ligado</Badge> : <Badge tone="warning">Robô desligado</Badge>}
                {acc.connected && (acc.webhookVerifiedAt ? <Badge tone="success">Aviso confirmado pela Meta</Badge> : <Badge tone="warning">Falta salvar o aviso na Meta</Badge>)}
              </div>
              {acc.connected ? (
                <>
                  <p className="text-sm" data-testid="numero-whatsapp">
                    <b>{acc.displayPhone}</b>{acc.verifiedName ? ` · ${acc.verifiedName}` : ''}
                    {acc.lastMessageAt && <span className="text-stone-500"> · última resposta {when(acc.lastMessageAt)}</span>}
                  </p>
                  {acc.lastError && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-900 ring-1 ring-red-200 dark:bg-red-950/30 dark:text-red-200 dark:ring-red-900">Última falha ao responder: {acc.lastError}</p>}
                  <div className="space-y-3 rounded-xl bg-stone-50 p-4 dark:bg-stone-800/50">
                    <p className="text-sm font-medium">Último passo, na Meta: WhatsApp → Configuração → Webhook → Editar. Cole os dois campos abaixo, salve e, em &quot;Campos do webhook&quot;, assine <b>messages</b>.</p>
                    <CopyField label="URL de callback" value={hookUrl} testId="url-webhook" />
                    <CopyField label="Verificar token" value={acc.verifyToken ?? ''} testId="token-verificacao" />
                  </div>
                  <ToggleForm enabled={acc.enabled} />
                  <GreetingForm greeting={acc.greeting} placeholder={defaultHello} />
                  <details className="text-sm"><summary className="cursor-pointer py-2 underline">Trocar número ou token…</summary><ConnectForm reconnect /></details>
                  <DisconnectForm />
                </>
              ) : (
                <>
                  <ol className="list-decimal space-y-1.5 pl-5 text-sm">
                    <li>Entre em <b>developers.facebook.com</b> com o Facebook da loja → Meus apps → Criar app → tipo <b>Negócios</b> → adicione o produto <b>WhatsApp</b>.</li>
                    <li>Em WhatsApp → Configuração da API, adicione o número da loja e confirme pelo código SMS. <b>Esse número não pode estar no app WhatsApp do celular</b> (use um número só para o robô, ou migre o número).</li>
                    <li>Em Configurações do negócio → Usuários do sistema, crie um usuário <b>Admin</b>, dê acesso ao app e gere um token com as permissões <b>whatsapp_business_messaging</b> e <b>whatsapp_business_management</b>, sem validade.</li>
                    <li>Cole abaixo a identificação do número, o token e a chave secreta do app.</li>
                  </ol>
                  <ConnectForm />
                </>
              )}
            </Card>
          )}

          <Card className="p-0">
            <h2 className="border-b border-stone-200 px-5 py-4 font-semibold dark:border-stone-800">Conversas recentes</h2>
            {convs.length === 0 ? (
              <p className="px-5 py-6 text-sm text-stone-600 dark:text-stone-400">Nenhuma conversa ainda. Quando um cliente mandar mensagem para o número da loja, ela aparece aqui.</p>
            ) : (
              <ul data-testid="conversas-whatsapp" className="divide-y divide-stone-200 dark:divide-stone-800">
                {convs.map(c => {
                  const human = c.humanUntil && c.humanUntil > now;
                  return (
                    <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                      <div className="min-w-0">
                        <p className="font-medium">{c.name ?? phoneLabel(c.waId)} {human && <Badge tone="warning">Pediu atendente</Badge>}</p>
                        <p className="truncate text-sm text-stone-600 dark:text-stone-400">{phoneLabel(c.waId)}{c.lastInAt ? ` · ${when(c.lastInAt)}` : ''}{c.lastText ? ` · “${BUTTONS.find(b => b.id === c.lastText)?.title ?? c.lastText}”` : ''}</p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <a href={`https://wa.me/${c.waId}`} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-sm font-medium text-white hover:bg-emerald-700">
                          <MessageCircle className="size-4" aria-hidden />Responder</a>
                        {human && <ReleaseForm id={c.id} />}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <h2 className="mb-3 font-semibold">Como o cliente vê</h2>
            <div className="rounded-xl bg-[#e5ddd5] p-3 dark:bg-stone-800" data-testid="previa-robo">
              <div className="max-w-[92%] whitespace-pre-line rounded-lg rounded-tl-none bg-white p-3 text-sm text-stone-900 shadow-sm">{preview.replace(/\*/g, '')}</div>
              <div className="mt-1 max-w-[92%] space-y-1">
                {BUTTONS.map(b => <div key={b.id} className="rounded-lg bg-white py-2 text-center text-sm font-medium text-sky-700 shadow-sm">{b.title}</div>)}
              </div>
            </div>
            <ul className="mt-4 space-y-1.5 text-sm text-stone-700 dark:text-stone-300">
              <li><b>Ver cardápio:</b> manda o link da sua loja.</li>
              <li><b>Meu pedido:</b> mostra a situação do último pedido feito com aquele número e o link para acompanhar.</li>
              <li><b>Falar com atendente:</b> o robô fica quieto e o cliente aparece aqui com o aviso.</li>
              <li>Perguntas de horário e endereço são respondidas sozinhas.</li>
            </ul>
          </Card>
          <p className="flex gap-2 rounded-xl bg-sky-50 px-4 py-3 text-sm text-sky-950 ring-1 ring-sky-200 dark:bg-sky-950/30 dark:text-sky-200 dark:ring-sky-900">
            <Lightbulb className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>Dica: responder quem mandou mensagem é grátis na Meta (janela de 24 horas). O robô só responde, nunca manda mensagem por conta própria, então não gera custo de propaganda.</span>
          </p>
        </div>
      </div>
    </>
  );
}
