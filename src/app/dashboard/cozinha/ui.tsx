'use client';
import { useActionState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { FormMessage, SubmitButton } from '@/components/ui/form';
import { kitchenStepAction } from './actions';

/** Atualiza a tela da cozinha sozinha a cada 10 s (sem recarregar a página). */
export function AutoRefresh({ ms = 10_000 }: { ms?: number }) {
  const router = useRouter();
  useEffect(() => { const t = setInterval(() => router.refresh(), ms); return () => clearInterval(t); }, [router, ms]);
  return null;
}

export function StepButton({ id, seen, label }: { id: string; seen: 'confirmado' | 'em_preparo'; label: string }) {
  const [state, action] = useActionState(kitchenStepAction, undefined);
  const router = useRouter();
  useEffect(() => { if (state?.error) router.refresh(); }, [state, router]);
  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="seen" value={seen} />
      <SubmitButton size="lg" variant={seen === 'em_preparo' ? 'primary' : 'secondary'} className="w-full" pendingText="Salvando…">{label}</SubmitButton>
      {state?.error && <div className="mt-2"><FormMessage state={state} /></div>}
    </form>
  );
}
