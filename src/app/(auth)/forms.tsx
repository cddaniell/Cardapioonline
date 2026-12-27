'use client';
import Link from 'next/link';
import { useActionState } from 'react';
import { FormDraft } from '@/components/form-draft';
import { Field, FormMessage, SubmitButton } from '@/components/ui/form';
import { googleOwnerSignupAction, loginAction, requestResetAction, resetPasswordAction, signupAction } from './actions';

export function LoginForm({ next, notice, alternativa }: { next?: string; notice?: string; alternativa?: React.ReactNode }) {
  const [state, action] = useActionState(loginAction, undefined);
  return (
    <form action={action} className="space-y-4" noValidate>
      {notice && !state && <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">{notice}</p>}
      <FormMessage state={state} />
      <input type="hidden" name="next" value={next ?? ''} />
      <Field label="E-mail" name="email" type="email" autoComplete="email" required state={state} />
      <Field label="Senha" name="password" type="password" autoComplete="current-password" required state={state} />
      <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
        <input type="checkbox" name="lembrar" defaultChecked data-testid="manter-conectado" className="size-5 shrink-0 accent-brand-600" />
        <span>Manter conectado <span className="opacity-70">(abre direto na conta, mesmo dias depois)</span></span>
      </label>
      <SubmitButton className="w-full" pendingText="Entrando…">Entrar</SubmitButton>
      {alternativa}
      <div className="flex justify-between text-sm">
        <Link href="/recuperar-senha" className="inline-block py-2.5 text-brand-700 underline dark:text-brand-100">Esqueci a senha</Link>
        <Link href="/cadastro" className="inline-block py-2.5 text-brand-700 underline dark:text-brand-100">Criar conta</Link>
      </div>
      <FormDraft id="entrar-loja" again={state} />
    </form>
  );
}

export function SignupForm({ plan }: { plan?: string }) {
  const [state, action] = useActionState(signupAction, undefined);
  return (
    <form action={action} className="space-y-4" noValidate>
      <FormMessage state={state} />
      {plan && <input type="hidden" name="plano" value={plan} />}
      <Field label="Nome completo" name="fullName" autoComplete="name" required state={state} />
      <Field label="E-mail" name="email" type="email" autoComplete="email" required state={state} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Telefone" name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="(11) 99999-0000" required state={state} />
        <Field label="WhatsApp" name="whatsapp" type="tel" inputMode="tel" placeholder="(11) 99999-0000" required state={state} />
      </div>
      <Field label="Senha" name="password" type="password" autoComplete="new-password" required state={state} hint="Mínimo de 10 caracteres, com letras e números." />
      <Field label="Confirme a senha" name="passwordConfirm" type="password" autoComplete="new-password" required state={state} />
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="acceptTerms" required className="mt-0.5 size-4 shrink-0 accent-brand-600" />
        <span>Tenho 18 anos ou mais, li e aceito os <Link href="/termos" target="_blank" className="underline">termos de uso</Link> e a <Link href="/privacidade" target="_blank" className="underline">política de privacidade</Link>. A conta só é criada com este aceite.</span>
      </label>
      {state?.fields?.acceptTerms && <p className="text-sm text-red-600">{state.fields.acceptTerms}</p>}
      <SubmitButton className="w-full" pendingText="Criando conta…">Criar conta</SubmitButton>
      <p className="text-center text-sm">Já tem conta? <Link href="/login" className="text-brand-700 underline dark:text-brand-100">Entrar</Link></p>
      <FormDraft id="cadastro-loja" again={state} />
    </form>
  );
}

export function RequestResetForm() {
  const [state, action] = useActionState(requestResetAction, undefined);
  return (
    <form action={action} className="space-y-4" noValidate>
      <FormMessage state={state} />
      <Field label="E-mail da conta" name="email" type="email" autoComplete="email" required state={state} />
      <SubmitButton className="w-full">Enviar link</SubmitButton>
      <p className="text-center text-sm"><Link href="/login" className="text-brand-700 underline dark:text-brand-100">Voltar ao login</Link></p>
      <FormDraft id="recuperar-loja" again={state} />
    </form>
  );
}

export function ResetPasswordForm({ token }: { token: string }) {
  const [state, action] = useActionState(resetPasswordAction, undefined);
  return (
    <form action={action} className="space-y-4" noValidate>
      <FormMessage state={state} />
      <input type="hidden" name="token" value={token} />
      <Field label="Nova senha" name="password" type="password" autoComplete="new-password" required state={state} hint="Mínimo de 10 caracteres, com letras e números." />
      <Field label="Confirme a nova senha" name="passwordConfirm" type="password" autoComplete="new-password" required state={state} />
      <SubmitButton className="w-full">Salvar nova senha</SubmitButton>
    </form>
  );
}

export function GoogleOwnerSignupForm({ name }: { name: string }) {
  const [state, action] = useActionState(googleOwnerSignupAction, undefined);
  return (
    <form action={action} className="space-y-4" noValidate data-testid="form-google-loja">
      <FormMessage state={state} />
      <Field label="Nome completo" name="fullName" autoComplete="name" required defaultValue={name} state={state} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Telefone" name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="(11) 99999-0000" required state={state} />
        <Field label="WhatsApp" name="whatsapp" type="tel" inputMode="tel" placeholder="(11) 99999-0000" required state={state} />
      </div>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="acceptTerms" required className="mt-0.5 size-4 shrink-0 accent-brand-600" />
        <span>Tenho 18 anos ou mais, li e aceito os <Link href="/termos" target="_blank" className="underline">termos de uso</Link> e a <Link href="/privacidade" target="_blank" className="underline">política de privacidade</Link>. A conta só é criada com este aceite.</span>
      </label>
      {state?.fields?.acceptTerms && <p className="text-sm text-red-600">{state.fields.acceptTerms}</p>}
      <SubmitButton className="w-full" pendingText="Criando conta…">Criar conta</SubmitButton>
      <FormDraft id="cadastro-loja-google" again={state} />
    </form>
  );
}
