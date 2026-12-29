'use client';
import { useActionState, useEffect, useId, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { FormMessage, SubmitButton } from '@/components/ui/form';
import { alertEventsAction, syncTemplateAction, orderAlertsAction, connectWhatsappAction, disconnectWhatsappAction, releaseConversationAction, saveGreetingAction, savePersonaAction, testConnectionAction, toggleAiAction, toggleAiOrdersAction, toggleBotAction, takeConversationAction, staffReplyAction } from './actions';
import { ALERT_EVENTS, ALERT_EVENT_LABEL } from '@/lib/order-alert-text';
import { AI_TONES, type AiTone } from '@/lib/whatsapp-ai';

const input = 'h-11 w-full rounded-lg border-0 px-3 ring-1 ring-stone-300 dark:bg-stone-950 dark:ring-stone-700';

export function ConnectForm({ reconnect }: { reconnect?: boolean }) {
  const [state, action] = useActionState(connectWhatsappAction, undefined);
  const uid = useId();
  return (
    <form action={action} className="space-y-3" data-testid="form-whatsapp">
      <div>
        <label htmlFor={`${uid}-id`} className="block text-sm font-medium">Identificação do número (Phone number ID)</label>
        <input id={`${uid}-id`} name="phoneNumberId" inputMode="numeric" autoComplete="off" required className={input} defaultValue={state?.values?.phoneNumberId} key={state?.values?.phoneNumberId} />
        <p className="mt-1 text-xs text-stone-500">Na Meta: WhatsApp → Configuração da API. É um número comprido, diferente do seu telefone.</p>
      </div>
      <div>
        <label htmlFor={`${uid}-token`} className="block text-sm font-medium">Token de acesso permanente</label>
        <input id={`${uid}-token`} name="token" type="password" autoComplete="off" required className={input} />
        <p className="mt-1 text-xs text-stone-500">Gerado em Configurações do negócio → Usuários do sistema. O token temporário de 24 horas para de funcionar amanhã.</p>
      </div>
      <div>
        <label htmlFor={`${uid}-secret`} className="block text-sm font-medium">Chave secreta do app (App secret)</label>
        <input id={`${uid}-secret`} name="appSecret" type="password" autoComplete="off" required className={input} />
        <p className="mt-1 text-xs text-stone-500">No app da Meta: Configurações do app → Básico → Chave secreta do app → Mostrar. Serve para conferir que a mensagem veio mesmo da Meta.</p>
      </div>
      <p className="text-xs text-stone-500">Token e chave ficam guardados com criptografia e nunca aparecem de novo aqui.</p>
      <SubmitButton pendingText="Conferindo com o WhatsApp…">{reconnect ? 'Trocar os dados' : 'Conectar WhatsApp'}</SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}

export function CopyField({ label, value, testId }: { label: string; value: string; testId?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div>
      <p className="text-sm font-medium">{label}</p>
      <div className="mt-1 flex items-stretch gap-2">
        <code data-testid={testId} className="flex min-h-11 min-w-0 flex-1 items-center break-all rounded-lg bg-stone-100 px-3 py-2 text-sm dark:bg-stone-800">{value}</code>
        <button type="button" aria-label={`Copiar ${label}`} onClick={() => { void navigator.clipboard?.writeText(value); setCopied(true); setTimeout(() => setCopied(false), 2000); }}
          className="inline-flex min-w-24 items-center justify-center gap-1.5 rounded-lg px-3 text-sm font-medium ring-1 ring-stone-300 hover:bg-stone-50 dark:ring-stone-700 dark:hover:bg-stone-800">
          {copied ? <><Check className="size-4" aria-hidden />Copiado</> : <><Copy className="size-4" aria-hidden />Copiar</>}
        </button>
      </div>
    </div>
  );
}

export function ToggleForm({ enabled }: { enabled: boolean }) {
  const [state, action] = useActionState(toggleBotAction, undefined);
  return (
    <form action={action}>
      <input type="hidden" name="enabled" value={enabled ? '0' : '1'} />
      <SubmitButton variant={enabled ? 'secondary' : 'primary'}>{enabled ? 'Desligar robô' : 'Ligar robô'}</SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}

export function AiToggleForm({ enabled }: { enabled: boolean }) {
  const [state, action] = useActionState(toggleAiAction, undefined);
  return (
    <form action={action} data-testid="form-ia">
      <input type="hidden" name="enabled" value={enabled ? '0' : '1'} />
      <SubmitButton variant={enabled ? 'secondary' : 'primary'}>{enabled ? 'Desligar IA' : 'Ligar IA'}</SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}

export function AiOrdersForm({ enabled }: { enabled: boolean }) {
  const [state, action] = useActionState(toggleAiOrdersAction, undefined);
  return (
    <form action={action} data-testid="form-ia-pedidos" className="space-y-2 rounded-xl bg-stone-50 p-3 text-sm ring-1 ring-stone-200 dark:bg-stone-900 dark:ring-stone-800">
      <p className="font-medium">{enabled ? '✅ A IA anota pedidos pela conversa' : 'A IA não anota pedidos (só manda o link)'}</p>
      <p className="text-stone-600 dark:text-stone-400">O cliente pede escrevendo ou por áudio. A IA monta o pedido com os itens e preços do seu cardápio, manda um resumo numerado e só cria o pedido quando o cliente responde <b>SIM</b>. O pedido chega em Pedidos com o aviso de som, marcado <b>Pelo WhatsApp</b>, e você aceita como os outros.</p>
      <input type="hidden" name="enabled" value={enabled ? '0' : '1'} />
      <SubmitButton variant={enabled ? 'secondary' : 'primary'}>{enabled ? 'Não anotar pedidos' : 'Anotar pedidos pela conversa'}</SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}

export function GreetingForm({ greeting, placeholder }: { greeting: string; placeholder: string }) {
  const [state, action] = useActionState(saveGreetingAction, undefined);
  const uid = useId();
  return (
    <form action={action} className="space-y-2">
      <label htmlFor={`${uid}-g`} className="block text-sm font-medium">Mensagem de boas-vindas (opcional)</label>
      <textarea id={`${uid}-g`} name="greeting" maxLength={500} rows={3} defaultValue={greeting} placeholder={placeholder}
        className="w-full rounded-lg border-0 px-3 py-2 ring-1 ring-stone-300 dark:bg-stone-950 dark:ring-stone-700" />
      <p className="text-xs text-stone-500">Em branco, usamos a mensagem padrão. A situação da loja (aberta ou fechada) e os botões entram sozinhos.</p>
      <SubmitButton size="sm" variant="secondary">Salvar mensagem</SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}

export function DisconnectForm() {
  const [state, action] = useActionState(disconnectWhatsappAction, undefined);
  return (
    <details className="text-sm">
      <summary className="cursor-pointer py-2 text-stone-600 underline dark:text-stone-400">Desconectar o WhatsApp…</summary>
      <form action={action} className="space-y-2">
        <p>O robô para de responder. Seu número continua funcionando normalmente na Meta.</p>
        <SubmitButton size="sm" variant="danger">Desconectar</SubmitButton>
        <FormMessage state={state} />
      </form>
    </details>
  );
}

export function ReleaseForm({ id }: { id: string }) {
  const [state, action] = useActionState(releaseConversationAction, undefined);
  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <SubmitButton size="sm" variant="secondary" pendingText="Devolvendo…">Devolver ao robô</SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}

export function TakeConversationForm({ id }: { id: string }) {
  const [state, action] = useActionState(takeConversationAction, undefined);
  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <SubmitButton size="sm" variant="secondary" pendingText="Assumindo…">Assumir conversa</SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}

export function PersonaForm({ persona, tone }: { persona: string; tone: AiTone }) {
  const [state, action] = useActionState(savePersonaAction, undefined);
  const uid = useId();
  return (
    <form action={action} className="space-y-3" data-testid="form-personalidade">
      <div>
        <label htmlFor={`${uid}-p`} className="block text-sm font-medium">Nome do atendente virtual (opcional)</label>
        <input id={`${uid}-p`} name="persona" maxLength={40} defaultValue={state?.values?.persona ?? persona} placeholder="Ex.: Ana" className={input} />
        <p className="mt-1 text-xs text-stone-500">Com nome, a conversa fica mais próxima. Se o cliente perguntar, a IA diz que é a atendente virtual da loja e chama alguém da equipe se ele quiser.</p>
      </div>
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">Jeito de falar</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {AI_TONES.map(t => (
            <label key={t.id} className="flex min-h-11 cursor-pointer gap-2 rounded-lg p-3 text-sm ring-1 ring-stone-300 has-[:checked]:ring-2 has-[:checked]:ring-brand-600 dark:ring-stone-700 dark:has-[:checked]:ring-neon">
              <input type="radio" name="tone" value={t.id} defaultChecked={(state?.values?.tone ?? tone) === t.id} className="mt-0.5" />
              <span><b className="block">{t.label}</b><span className="text-stone-600 dark:text-stone-400">{t.hint}</span></span>
            </label>
          ))}
        </div>
      </fieldset>
      <SubmitButton size="sm" variant="secondary">Salvar jeito de falar</SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}

export function TestConnectionForm() {
  const [state, action] = useActionState(testConnectionAction, undefined);
  return (
    <form action={action} data-testid="form-testar-conexao">
      <SubmitButton size="sm" variant="secondary" pendingText="Conferindo com a Meta…">Testar conexão</SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}

/** Caixa de resposta da equipe: a mensagem sai pelo número do robô. Limpa depois de enviar. */
export function StaffReplyForm({ id, open }: { id: string; open: boolean }) {
  const [state, action] = useActionState(staffReplyAction, undefined);
  const uid = useId();
  // O React limpa o formulário depois de enviar; se a Meta recusar, o texto volta para não ser perdido.
  const box = useRef<HTMLTextAreaElement>(null);
  const typed = useRef('');
  useEffect(() => { if (state && !state.ok && box.current) box.current.value = typed.current; }, [state]);
  if (!open) return (
    <p className="rounded-lg bg-stone-100 px-3 py-2 text-sm text-stone-700 dark:bg-stone-800 dark:text-stone-300" data-testid="janela-fechada">
      Já passaram 24 horas desde a última mensagem do cliente. A Meta só libera responder quando ele mandar mensagem de novo.
    </p>
  );
  return (
    <form action={action} onSubmit={() => { typed.current = box.current?.value ?? ''; }} className="space-y-2" data-testid="form-resposta-equipe">
      <input type="hidden" name="id" value={id} />
      <label htmlFor={`${uid}-t`} className="sr-only lg:not-sr-only lg:block lg:text-sm lg:font-medium">Responder pelo WhatsApp da loja</label>
      <div className="flex items-end gap-2">
        <textarea ref={box} id={`${uid}-t`} name="text" required maxLength={1000} rows={2} placeholder="Escreva para o cliente…"
          onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) e.currentTarget.form?.requestSubmit(); }}
          className="block min-h-12 w-full min-w-0 resize-y rounded-2xl border-0 px-3 py-2 text-base ring-1 ring-inset ring-stone-300 focus:ring-2 focus:ring-brand-500 dark:bg-stone-900 dark:ring-stone-700" />
        <SubmitButton pendingText="…">Enviar</SubmitButton>
      </div>
      <p className="hidden text-xs text-stone-500 lg:block dark:text-stone-400">Sai pelo número do robô. O robô fica quieto com este cliente enquanto você atende.</p>
      <FormMessage state={state} />
    </form>
  );
}

export function OrderAlertsForm({ enabled, template, events, templateStatus, templateReason, templateCheckedAt, hasWaba }: {
  enabled: boolean; template: boolean; events: string[]; templateStatus: string | null; templateReason: string | null; templateCheckedAt: Date | null; hasWaba: boolean;
}) {
  const [state, action] = useActionState(orderAlertsAction, undefined);
  const [evState, evAction] = useActionState(alertEventsAction, undefined);
  const [tState, tAction] = useActionState(syncTemplateAction, undefined);
  const [on, setOn] = useState(enabled);
  const approved = templateStatus === 'APPROVED';
  return (
    <section className="space-y-4 rounded-xl border border-stone-300 p-4 dark:border-stone-700" data-testid="avisos-pedido">
      <form action={action} className="space-y-2">
        <h3 className="font-semibold">Avisos de pedido</h3>
        <label className="flex min-h-11 items-center gap-3">
          <input type="checkbox" name="alerts" className="size-5" checked={on} onChange={e => setOn(e.target.checked)} />
          Avisar o cliente automaticamente a cada etapa
        </label>
        <p className="text-sm text-stone-600 dark:text-stone-400">Só recebe quem autorizar pelo link de acompanhamento, usando o mesmo WhatsApp do pedido. Sem mensagens promocionais. O cliente para quando quiser enviando PARAR AVISOS.</p>
        {on && (
          <label className="flex min-h-11 items-start gap-3 text-sm">
            <input type="checkbox" name="template" className="mt-0.5 size-5" defaultChecked={template} disabled={!approved} />
            <span>Avisar também depois de 24 horas sem conversa, com o modelo aprovado nextmenu_pedido_v1 (pt_BR). A Meta pode cobrar por essas mensagens.
              {!approved && <span className="block text-stone-600 dark:text-stone-400">Disponível quando a Meta aprovar o modelo (veja abaixo).</span>}</span>
          </label>
        )}
        <SubmitButton variant="secondary" pendingText="Salvando…">Salvar avisos</SubmitButton>
        <FormMessage state={state} />
      </form>
      {on && (
        <form action={evAction} className="space-y-1 border-t border-stone-200 pt-3 dark:border-stone-800">
          <p className="font-medium">Quais etapas avisam</p>
          <div className="grid gap-x-4 sm:grid-cols-2">
            {ALERT_EVENTS.map(e => (
              <label key={e} className="flex min-h-11 items-center gap-3 text-sm">
                <input type="checkbox" name={`ev_${e}`} className="size-5" defaultChecked={events.includes(e)} />{ALERT_EVENT_LABEL[e]}
              </label>
            ))}
          </div>
          <SubmitButton variant="secondary" pendingText="Salvando…">Salvar etapas</SubmitButton>
          <FormMessage state={evState} />
        </form>
      )}
      <form action={tAction} className="space-y-1 border-t border-stone-200 pt-3 text-sm dark:border-stone-800">
        <p className="font-medium">Modelo de mensagem na Meta</p>
        <p>Situação: <strong>{templateStatus === 'APPROVED' ? 'Aprovado' : templateStatus === 'PENDING' ? 'Em análise' : templateStatus === 'REJECTED' ? 'Recusado' : templateStatus === 'NAO_ENCONTRADO' ? 'Não criado' : templateStatus ?? 'Ainda não consultado'}</strong>
          {templateReason && <> · motivo: {templateReason}</>}
          {templateCheckedAt && <span className="text-stone-600 dark:text-stone-400"> · consultado em {new Date(templateCheckedAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</span>}</p>
        {hasWaba ? <SubmitButton variant="secondary" pendingText="Consultando…">Consultar na Meta</SubmitButton>
          : <p className="text-stone-600 dark:text-stone-400">Para consultar, conecte pelo cadastro guiado da Meta (ele informa o ID da conta).</p>}
        <FormMessage state={tState} />
      </form>
    </section>
  );
}
