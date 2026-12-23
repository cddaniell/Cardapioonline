/** Situação de cada etapa do passo a passo do WhatsApp. */
export type StepState = 'feito' | 'agora' | 'depois' | 'bloqueado';

/** Calcula a situação de cada etapa: a primeira não feita (e não bloqueada) é a atual. */
export function stepStates(done: boolean[], blocked: boolean[] = []): StepState[] {
  let current = false;
  return done.map((d, i) => {
    if (d) return 'feito';
    if (blocked[i]) return 'bloqueado';
    if (!current) { current = true; return 'agora'; }
    return 'depois';
  });
}
