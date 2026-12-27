'use client';
import Link from 'next/link';
import { useActionState } from 'react';
import { FormDraft } from '@/components/form-draft';
import { Field, FormMessage, SubmitButton } from '@/components/ui/form';
import {
  customerAcceptTermsAction, customerDeleteAction, googleCustomerSignupAction, customerLoginAction, customerResetAction, customerResetRequestAction, customerSignupAction,
} from './actions';

const link = 'inline-block py-2.5 text-brand-700 underline dark:text-brand-100';
const q = (voltar: string) => `?voltar=${encodeURIComponent(voltar)}`;

function TermsCheckbox({ version, error }: { version?: string; error?: string }) {
  return (
    <div>
    <label className="flex items-start gap-3 text-sm">
      <input type="checkbox" name="aceite" value="1" required aria-invalid={!!error} aria-describedby={error ? 'erro-aceite' : undefined} className="mt-0.5 size-5 shrink-0 accent-brand-600" />
      <span>Tenho 18 anos ou mais, li e aceito os <a href="/termos-cliente" target="_blank" className="underline">termos de uso do cliente</a> e
        a <a href="/privacidade" target="_blank" className="underline">política de privacidade</a>{version ? ` (versão ${version})` : ''}.
        Sei que o pedido é feito com a loja, que responde pelos produtos e pela entrega.</span>
    </label>
    {error && <p id="erro-aceite" className="mt-1 text-sm text-red-700 dark:text-red-300">{error}</p>}
    </div>
  );
}

export function CustomerSignupForm({ voltar }: { voltar: string }) {
  const [state, action] = useActionState(customerSignupAction, undefined);
  return (
    <form action={action} className="space-y-4" noValidate data-testid="form-conta-cliente">
      <FormMessage state={state} />
      <input type="hidden" name="voltar" value={voltar} />
      <Field label="Seu nome" name="name" autoComplete="name" required maxLength={80} state={state} />
      <Field label="E-mail" name="email" type="email" autoComplete="email" required state={state} />
      <Field label="WhatsApp (com DDD)" name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="(11) 98888-7777" required state={state} />
      <Field label="Senha" name="password" type="password" autoComplete="new-password" required state={state} hint="Mínimo de 10 caracteres, com letras e números." />
      <Field label="Confirme a senha" name="passwordConfirm" type="password" autoComplete="new-password" required state={state} />
      <TermsCheckbox error={state?.fields?.aceite} />
      <SubmitButton className="w-full" pendingText="Criando…">Criar conta e continuar</SubmitButton>
      <p className="text-center text-sm">Já tem conta? <Link href={`/conta/entrar${q(voltar)}`} className={link}>Entrar</Link></p>
      <FormDraft id="cadastro-cliente" again={state} />
    </form>
  );
}

export function CustomerLoginForm({ voltar, notice, alternativa }: { voltar: string; notice?: string; alternativa?: React.ReactNode }) {
  const [state, action] = useActionState(customerLoginAction, undefined);
  return (
    <form action={action} className="space-y-4" noValidate>
      {notice && !state && <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">{notice}</p>}
      <FormMessage state={state} />
      <input type="hidden" name="voltar" value={voltar} />
      <Field label="E-mail" name="email" type="email" autoComplete="email" required state={state} />
      <Field label="Senha" name="password" type="password" autoComplete="current-password" required state={state} />
      <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
        <input type="checkbox" name="lembrar" defaultChecked data-testid="manter-conectado" className="size-5 shrink-0 accent-brand-600" />
        <span>Manter conectado <span className="opacity-70">(abre direto na conta, mesmo dias depois)</span></span>
      </label>
      <SubmitButton className="w-full" pendingText="Entrando…">Entrar</SubmitButton>
      {alternativa}
      <div className="flex justify-between text-sm">
        <Link href="/conta/recuperar-senha" className={link}>Esqueci a senha</Link>
        <Link href={`/conta/criar${q(voltar)}`} className={link}>Criar conta</Link>
      </div>
      <FormDraft id="entrar-cliente" again={state} />
    </form>
  );
}

export function CustomerAcceptForm({ voltar, version }: { voltar: string; version: string }) {
  const [state, action] = useActionState(customerAcceptTermsAction, undefined);
  return (
    <form action={action} className="space-y-4" noValidate data-testid="form-aceite-cliente">
      <FormMessage state={state} />
      <input type="hidden" name="voltar" value={voltar} />
      <TermsCheckbox version={version} />
      <SubmitButton className="w-full" pendingText="Salvando…">Aceitar e continuar</SubmitButton>
    </form>
  );
}

export function CustomerResetRequestForm() {
  const [state, action] = useActionState(customerResetRequestAction, undefined);
  return (
    <form action={action} className="space-y-4" noValidate>
      <FormMessage state={state} />
      <Field label="E-mail da conta" name="email" type="email" autoComplete="email" required state={state} />
      <SubmitButton className="w-full" pendingText="Enviando…">Enviar link</SubmitButton>
      <FormDraft id="recuperar-cliente" again={state} />
    </form>
  );
}

export function CustomerResetForm({ token }: { token: string }) {
  const [state, action] = useActionState(customerResetAction, undefined);
  return (
    <form action={action} className="space-y-4" noValidate>
      <FormMessage state={state} />
      <input type="hidden" name="token" value={token} />
      <Field label="Nova senha" name="password" type="password" autoComplete="new-password" required state={state} hint="Mínimo de 10 caracteres, com letras e números." />
      <Field label="Confirme a nova senha" name="passwordConfirm" type="password" autoComplete="new-password" required state={state} />
      <SubmitButton className="w-full" pendingText="Salvando…">Salvar nova senha</SubmitButton>
    </form>
  );
}

export function CustomerDeleteForm({ askPassword = true }: { askPassword?: boolean }) {
  const [state, action] = useActionState(customerDeleteAction, undefined);
  return (
    <details className="text-sm" data-testid="excluir-conta-cliente">
      <summary className="cursor-pointer font-medium text-red-700 dark:text-red-300">Excluir minha conta</summary>
      <form action={action} className="mt-3 space-y-3" noValidate>
        <p className="text-stone-600 dark:text-stone-400">Seu nome, e-mail, telefone e senha são apagados e você sai de todos os aparelhos. Os pedidos já feitos continuam com as lojas, que precisam deles por lei.</p>
        <FormMessage state={state} />
        {askPassword && <Field label="Sua senha" name="senha" type="password" autoComplete="current-password" required state={state} />}
        <Field label="Digite EXCLUIR para confirmar" name="confirmar" autoComplete="off" required state={state} />
        <SubmitButton variant="danger" pendingText="Excluindo…">Excluir minha conta</SubmitButton>
      </form>
    </details>
  );
}

export function GoogleCustomerSignupForm({ name }: { name: string }) {
  const [state, action] = useActionState(googleCustomerSignupAction, undefined);
  return (
    <form action={action} className="space-y-4" noValidate data-testid="form-google-cliente">
      <FormMessage state={state} />
      <Field label="Seu nome" name="name" autoComplete="name" required maxLength={80} defaultValue={name} state={state} />
      <Field label="WhatsApp (com DDD)" name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="(11) 98888-7777" required state={state} hint="A loja usa para falar sobre o seu pedido." />
      <TermsCheckbox error={state?.fields?.aceite} />
      <SubmitButton className="w-full" pendingText="Criando…">Criar conta e continuar</SubmitButton>
      <FormDraft id="cadastro-cliente-google" again={state} />
    </form>
  );
}
