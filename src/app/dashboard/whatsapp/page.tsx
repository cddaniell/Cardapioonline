import type { Metadata } from 'next';
import Link from 'next/link';
import { AlertTriangle, Lightbulb, MessageCircle, Sparkles } from 'lucide-react';
import { Badge, Card, EmptyState, PageHeader } from '@/components/ui/card';
import { requireTenant } from '@/server/auth/next';
import { can } from '@/server/authz/access';
import { hasFeature } from '@/server/authz/entitlements';
import { withTenant } from '@/server/db';
import { currentStore } from '@/server/menu/service';
import { appUrl } from '@/server/mailer';
import { accountStatus, listConversations, metaApp } from '@/server/whatsapp/service';
import { FacebookConnect } from './facebook-connect';
import { aiConfigured, aiEnvCap } from '@/server/whatsapp/ai';
import { aiPlanDailyLimit } from '@/server/billing/subscription';
import { transcriptionConfigured } from '@/server/whatsapp/transcribe';
import { BUTTONS, greetingText } from '@/lib/whatsapp-bot';
import { OrderAlertsForm, AiOrdersForm, AiToggleForm, ConnectForm, CopyField, DisconnectForm, GreetingForm, PersonaForm, ReleaseForm, TestConnectionForm, ToggleForm } from './ui';
import { OutLink, WhatsappGuide, type GuideStep } from './guide';
import { stepStates } from '@/lib/whatsapp-guide';

export const metadata: Metadata = { title: 'WhatsApp com IA' };
export const dynamic = 'force-dynamic';

const when = (d: Date) => d.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const phoneLabel = (waId: string) => waId.startsWith('55') && waId.length >= 12 ? `(${waId.slice(2, 4)}) ${waId.slice(4, -4)}-${waId.slice(-4)}` : `+${waId}`;

export default async function WhatsappPage() {
  const { access } = await requireTenant();
  const title = <PageHeader title="WhatsApp com IA" description="Atende seus clientes a qualquer hora, conversando como uma pessoa da loja: tira dúvidas, ouve áudios, manda o link do cardápio, mostra o pedido e chama você quando o cliente pede." />;
  if (!can(access, 'clientes.visualizar')) return <>{title}<EmptyState title="Seu papel não permite ver o WhatsApp.">Peça ao responsável pelo estabelecimento.</EmptyState></>;
  if (!hasFeature(access.entitlements, 'whatsapp_api')) return <>{title}<EmptyState title="O robô do WhatsApp não está no seu plano.">Fale com o suporte para liberar.</EmptyState></>;
  const manage = can(access, 'integracoes.gerenciar');
  const { store, acc, convs, aiLimit } = await withTenant(access.tenantId, async tx => {
    const store = await currentStore(tx);
    return { store, acc: await accountStatus(tx, store.id), convs: await listConversations(tx, store.id), aiLimit: await aiPlanDailyLimit(tx, access.tenantId, aiEnvCap()) };
  });
  const aiReady = aiConfigured();
  const fb = metaApp();
  const audioReady = aiReady && transcriptionConfigured();
  const now = new Date();
  const waiting = convs.filter(c => c.humanUntil && c.humanUntil > now);
  const hookUrl = acc.hookId ? `${appUrl()}/api/whatsapp/${acc.hookId}` : '';
  const defaultHello = `Olá! 👋 Aqui é o atendimento automático de *${store.name}*.`;
  const preview = greetingText({ name: store.name, greeting: acc.greeting, menuUrl: '', status: { kind: 'aberta', title: 'Aberta agora', detail: 'Fecha às 23:00' }, weekly: [], address: null });

  const digits = (acc.displayPhone ?? '').replace(/\D/g, '');
  const tested = !!acc.lastMessageAt || convs.length > 0;
  const states = stepStates(
    [acc.connected, acc.connected, acc.connected, !!acc.webhookVerifiedAt, aiReady && acc.aiEnabled, tested],
    [false, false, false, false, !aiReady, false],
  );
  const iaBlock = (
    <div className="space-y-2 rounded-xl p-4 ring-1 ring-stone-200 dark:ring-stone-800" data-testid="bloco-ia">
      <div className="flex flex-wrap items-center gap-2">
        <Sparkles className="size-4 text-violet-600" aria-hidden />
        <h3 className="font-semibold">Conversa com IA</h3>
        {!aiReady ? <Badge>Ainda não disponível</Badge> : acc.aiEnabled ? <Badge tone="success">IA ligada</Badge> : <Badge tone="warning">IA desligada</Badge>}
      </div>
      <p className="text-sm text-stone-700 dark:text-stone-300">
        A IA conversa como uma pessoa da loja: entende o que o cliente escreve do jeito dele, responde dúvidas sobre cardápio, preços, horário e entrega com os dados da sua loja, e manda o link para fazer o pedido.
        Ela não anota pedido pela conversa nem inventa preço ou promoção. Reclamações vão para você (&quot;Falar com atendente&quot;).
      </p>
      {aiReady ? (
        <>
          <p className="text-sm text-stone-600 dark:text-stone-400" data-testid="ia-audio">
            {audioReady ? 'Áudios: com a IA ligada, ela ouve os áudios de até 1 minuto e responde por escrito. No histórico, eles aparecem com 🎤.'
              : 'Áudios: a plataforma ainda não ativou a escuta de áudios. Quando o cliente mandar áudio, o robô pede para escrever.'}
          </p>
          {aiLimit === 0 && <p role="alert" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200" data-testid="ia-sem-plano">A IA está pausada porque a mensalidade está em aberto. Regularize em <Link href="/dashboard/cobranca" className="underline">Cobrança</Link> e ela volta na hora. Enquanto isso, o robô responde com os botões.</p>}
          {acc.aiEnabled && aiLimit > 0 && <p className="text-sm text-stone-600 dark:text-stone-400" data-testid="ia-hoje">Respostas com IA hoje: <b>{acc.aiToday}</b>{Number.isFinite(aiLimit) ? <> de {aiLimit}. Passando disso, o robô de botões responde até amanhã.</> : <>. Seu plano não tem limite diário.</>}</p>}
          <AiToggleForm enabled={acc.aiEnabled} />
          {acc.aiEnabled && <AiOrdersForm enabled={acc.aiOrders} />}
        </>
      ) : <p className="text-sm text-stone-600 dark:text-stone-400">A plataforma ainda não ativou a IA. Enquanto isso, o robô responde com os botões. Você já pode escolher o nome e o jeito de falar abaixo.</p>}
    </div>
  );
  const steps: GuideStep[] = [
    {
      id: 'preparar', open: !acc.connected, state: states[0], title: 'Separe o que precisa',
      summary: 'Facebook da loja, um número para o robô e o celular por perto.',
      body: (
        <ul className="list-disc space-y-1.5 pl-5">
          <li>Um <b>Facebook</b> que administre a página ou o negócio da loja (pode ser o seu).</li>
          <li>Um <b>número de celular para o atendimento</b> que receba SMS ou ligação. <b>Ele não pode estar em uso no app WhatsApp</b> do celular: use um chip só para isso, ou apague o WhatsApp daquele número antes (as conversas antigas não vêm junto).</li>
          <li>Responder quem manda mensagem é <b>grátis</b> na Meta. O robô nunca manda propaganda.</li>
          <li>Dica: faça no computador. É mais fácil copiar e colar os códigos.</li>
        </ul>
      ),
    },
    {
      id: 'app-meta', open: !acc.connected, state: states[1], title: 'Crie o app na Meta',
      summary: 'É de graça e é o caminho oficial do WhatsApp para empresas.',
      body: (
        <>
          <ol className="list-decimal space-y-1.5 pl-5">
            <li>Abra o site da Meta para desenvolvedores e entre com o Facebook da loja.</li>
            <li>Toque em <b>Criar app</b> → escolha <b>Outro</b> → tipo <b>Empresa</b> (Negócios) → dê o nome da loja.</li>
            <li>Na lista de produtos, ache <b>WhatsApp</b> e toque em <b>Configurar</b>. Se pedir, escolha ou crie a conta do negócio.</li>
            <li>Em <b>WhatsApp → Configuração da API</b>, toque em <b>Adicionar número de telefone</b>, coloque o número do atendimento e confirme com o código que chega por SMS.</li>
          </ol>
          <OutLink href="https://developers.facebook.com/apps">Abrir a Meta para desenvolvedores</OutLink>
        </>
      ),
    },
    {
      id: 'codigos', open: !acc.connected, state: states[2], title: 'Copie os 3 códigos e cole aqui',
      summary: acc.connected ? `Conectado: ${acc.displayPhone}.` : 'Identificação do número, token permanente e chave secreta do app.',
      body: acc.connected ? <p>Número <b>{acc.displayPhone}</b> conectado. Para trocar, use &quot;Trocar número ou token&quot; mais abaixo.</p> : (
        <>
          <ol className="list-decimal space-y-1.5 pl-5">
            <li><b>Identificação do número</b>: em WhatsApp → Configuração da API, embaixo do número, em &quot;Identificação do número de telefone&quot;.</li>
            <li><b>Token permanente</b>: em Configurações do negócio → Usuários → <b>Usuários do sistema</b> → Adicionar (função Admin) → Atribuir ativos (o seu app, controle total) → <b>Gerar token</b>, validade <b>Nunca</b>, marque <b>whatsapp_business_messaging</b> e <b>whatsapp_business_management</b>.</li>
            <li><b>Chave secreta do app</b>: no app, Configurações do app → Básico → Chave secreta do app → Mostrar.</li>
          </ol>
          <OutLink href="https://business.facebook.com/settings/system-users">Abrir Usuários do sistema</OutLink>
          <ConnectForm />
        </>
      ),
    },
    {
      id: 'aviso', state: states[3], title: 'Avise a Meta para onde mandar as mensagens',
      summary: acc.webhookVerifiedAt ? 'A Meta confirmou o aviso.' : 'Cole dois campos na Meta e assine "messages".',
      body: acc.connected ? (
        <>
          <ol className="list-decimal space-y-1.5 pl-5">
            <li>No app da Meta: <b>WhatsApp → Configuração</b> → Webhook → <b>Editar</b>.</li>
            <li>Cole a <b>URL de callback</b> e o <b>Verificar token</b> abaixo e toque em <b>Verificar e salvar</b>.</li>
            <li>Ainda ali, em <b>Campos do webhook</b>, toque em <b>Gerenciar</b> e assine <b>messages</b>.</li>
            <li>Volte aqui e toque em <b>Testar conexão</b>.</li>
          </ol>
          <div className="space-y-3 rounded-xl bg-stone-50 p-4 dark:bg-stone-800/50">
            <CopyField label="URL de callback" value={hookUrl} testId="url-webhook" />
            <CopyField label="Verificar token" value={acc.verifyToken ?? ''} testId="token-verificacao" />
          </div>
          <TestConnectionForm />
        </>
      ) : <p>Faça a etapa 3 primeiro: os campos aparecem aqui depois que o número for conectado.</p>,
    },
    {
      id: 'ia', state: states[4], title: 'Ligue a IA e escolha o jeito de falar',
      summary: !aiReady ? 'A plataforma ainda vai liberar a IA. O robô de botões já funciona.' : acc.aiEnabled ? `IA ligada${acc.aiPersona ? `, como ${acc.aiPersona}` : ''}.` : 'Para o cliente conversar como se fosse com uma pessoa.',
      body: acc.connected ? <>{iaBlock}<PersonaForm persona={acc.aiPersona} tone={acc.aiTone} /></> : <p>Conecte o número primeiro (etapa 3).</p>,
    },
    {
      id: 'testar', state: states[5], title: 'Teste do seu celular',
      summary: tested ? 'Já chegou mensagem: está funcionando.' : 'Mande um "Oi" e veja a resposta chegar.',
      body: acc.connected ? (
        <>
          <p>De outro celular (não o do atendimento), mande <b>Oi</b> para o número da loja. Depois pergunte algo do jeito que um cliente perguntaria, por exemplo <i>&quot;tem pizza de calabresa?&quot;</i>, ou mande um áudio. A conversa aparece em &quot;Conversas recentes&quot;.</p>
          {digits && <OutLink href={`https://wa.me/${digits}?text=${encodeURIComponent('Oi')}`}>Abrir conversa com {acc.displayPhone}</OutLink>}
          <p className="text-stone-600 dark:text-stone-400">Não respondeu? Toque em &quot;Testar conexão&quot; na etapa 4 e confira se assinou <b>messages</b>.</p>
        </>
      ) : <p>Conecte o número primeiro (etapa 3).</p>,
    },
  ];

  return (
    <>
      {title}
      {waiting.length > 0 && (
        <p role="alert" data-testid="aviso-atendente" className="mb-4 flex gap-2 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-950 ring-1 ring-amber-200 dark:bg-amber-950/30 dark:text-amber-200 dark:ring-amber-900">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span><b>{waiting.length === 1 ? '1 cliente pediu' : `${waiting.length} clientes pediram`} atendente.</b> Responda pelo painel, em Atendimento. O robô fica quieto com esse cliente por 2 horas, ou até você tocar em &quot;Devolver ao robô&quot;.</span>
        </p>
      )}

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          {manage && (
            <Card className="space-y-5" data-testid="config-whatsapp">
              {fb && !acc.connected ? (
                <>
                  <div>
                    <h2 className="text-lg font-semibold">Conecte o WhatsApp da loja</h2>
                    <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">Escolha como quer usar. Leva uns 3 minutos e é tudo numa janela da Meta.</p>
                  </div>
                  <FacebookConnect appId={fb.appId} configId={fb.configId} />
                  <details className="rounded-xl p-3 text-sm ring-1 ring-stone-200 dark:ring-stone-800">
                    <summary className="cursor-pointer font-medium">Prefere conectar à mão, com o seu próprio app da Meta? (avançado)</summary>
                    <div className="mt-4"><WhatsappGuide steps={steps} /></div>
                  </details>
                </>
              ) : <WhatsappGuide steps={steps} />}
              {acc.connected && (
                <div className="space-y-4 border-t border-stone-200 pt-5 dark:border-stone-800">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-lg font-semibold">Número da loja</h2>
                    {acc.enabled ? <Badge tone="success">Robô ligado</Badge> : <Badge tone="warning">Robô desligado</Badge>}
                    {acc.coexistence && <Badge tone="success">Mesmo número do app no celular</Badge>}
                    {acc.webhookVerifiedAt ? <Badge tone="success">Aviso confirmado pela Meta</Badge> : <Badge tone="warning">Falta salvar o aviso na Meta</Badge>}
                  </div>
                  <p className="text-sm" data-testid="numero-whatsapp">
                    <b>{acc.displayPhone}</b>{acc.verifiedName ? ` · ${acc.verifiedName}` : ''}
                    {acc.lastMessageAt && <span className="text-stone-500"> · última resposta {when(acc.lastMessageAt)}</span>}
                  </p>
                  {acc.outboxPending > 0 && <p className="text-sm">Respostas na fila: {acc.outboxPending}</p>}
                  {acc.outboxAttention > 0 && <p className="text-sm">Respostas com falha ou sem confirmação nas últimas 24 horas: {acc.outboxAttention}. Confira a conversa no WhatsApp.</p>}
                  {acc.lastError && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-900 ring-1 ring-red-200 dark:bg-red-950/30 dark:text-red-200 dark:ring-red-900">Última falha ao responder: {acc.lastError}</p>}
                  <ToggleForm enabled={acc.enabled} />
                  {manage && acc.webhookVerifiedAt && <OrderAlertsForm enabled={acc.orderAlerts} template={acc.orderTemplate} events={acc.alertEvents} templateStatus={acc.templateStatus} templateReason={acc.templateReason} templateCheckedAt={acc.templateCheckedAt} hasWaba={acc.hasWaba} />}
                  <GreetingForm greeting={acc.greeting} placeholder={defaultHello} />
                  <details className="text-sm"><summary className="cursor-pointer py-2 underline">Trocar número ou token…</summary>{fb && <div className="mb-4"><FacebookConnect appId={fb.appId} configId={fb.configId} /></div>}<ConnectForm reconnect /></details>
                  <DisconnectForm />
                </div>
              )}
            </Card>
          )}

          <Card className="p-0">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 px-5 py-4 dark:border-stone-800">
              <h2 className="font-semibold">Conversas recentes</h2>
              <Link href="/dashboard/atendimento" className="text-sm font-medium underline">Abrir atendimento</Link>
            </div>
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
                        <a href={`/dashboard/atendimento?conversa=${c.id}`} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-sm font-medium text-white hover:bg-emerald-700">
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
              <li><b>Com a IA ligada:</b> o cliente pode escrever do jeito dele (&quot;tem pizza de calabresa?&quot;, &quot;quanto fica a entrega no Centro?&quot;) e o robô responde e manda o link.</li>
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
