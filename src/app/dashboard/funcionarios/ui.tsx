'use client';
import { useActionState } from 'react';
import { FormMessage, SubmitButton } from '@/components/ui/form';
import { addStaffAction, changeRoleAction, setActiveAction } from './actions';

const input = 'mt-1 block h-11 w-full rounded-lg border-0 px-3 ring-1 ring-stone-300 dark:bg-stone-900 dark:ring-stone-700';
type Role = { key: string; name: string };

export function AddStaffForm({ roles }: { roles: Role[] }) {
  const [state, action] = useActionState(addStaffAction, undefined);
  const v = state?.values ?? {};
  const err = (k: string) => state?.fields?.[k] ? <span className="mt-1 block text-sm text-red-700">{state.fields[k]}</span> : null;
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-2" key={state?.ok ? String(Date.now()) : 'f'}>
      <label className="block text-sm font-medium">Nome<input name="name" defaultValue={v.name} className={input} maxLength={120} />{err('name')}</label>
      <label className="block text-sm font-medium">E-mail (usado para entrar)<input name="email" type="email" defaultValue={v.email} className={input} autoComplete="off" />{err('email')}</label>
      <label className="block text-sm font-medium">WhatsApp<input name="whatsapp" defaultValue={v.whatsapp} inputMode="tel" className={input} />{err('whatsapp')}</label>
      <label className="block text-sm font-medium">Papel
        <select name="roleKey" defaultValue={v.roleKey ?? ''} className={input}>
          <option value="">Escolha</option>
          {roles.map(r => <option key={r.key} value={r.key}>{r.name}</option>)}
        </select>{err('roleKey')}
      </label>
      <label className="block text-sm font-medium sm:col-span-2">Senha inicial (mínimo 10 caracteres, com letras e números)
        <input name="password" type="text" autoComplete="new-password" className={input} />{err('password')}
        <span className="mt-1 block text-xs font-normal text-stone-500">Se o e-mail já tiver conta no Cardápio Online, a senha dela não muda.</span>
      </label>
      <div className="space-y-2 sm:col-span-2"><FormMessage state={state} /><SubmitButton>Cadastrar acesso</SubmitButton></div>
    </form>
  );
}

export function RoleSelect({ membershipId, current, roles, name }: { membershipId: string; current: string; roles: Role[]; name: string }) {
  const [state, action] = useActionState(changeRoleAction, undefined);
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="membershipId" value={membershipId} />
      <select name="roleKey" defaultValue={current} aria-label={`Papel de ${name}`} className="h-10 rounded-lg border-0 px-2 text-sm ring-1 ring-stone-300 dark:bg-stone-900 dark:ring-stone-700">
        {roles.map(r => <option key={r.key} value={r.key}>{r.name}</option>)}
      </select>
      <SubmitButton size="sm" variant="secondary">Salvar</SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}

export function ActiveToggle({ membershipId, active, name }: { membershipId: string; active: boolean; name: string }) {
  const [state, action] = useActionState(setActiveAction, undefined);
  return (
    <form action={action}>
      <input type="hidden" name="membershipId" value={membershipId} />
      <input type="hidden" name="active" value={active ? '0' : '1'} />
      <SubmitButton size="sm" variant={active ? 'ghost' : 'secondary'} aria-label={`${active ? 'Desativar' : 'Reativar'} ${name}`}>{active ? 'Desativar acesso' : 'Reativar'}</SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}
