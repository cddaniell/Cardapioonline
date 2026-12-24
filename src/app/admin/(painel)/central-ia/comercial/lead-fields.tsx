import { MONTHLY_PLANS } from '@/lib/monthly-pricing';
import { SOURCES } from '@/lib/central-ia/crm';
import type { Lead } from '@/server/central-ia/crm';
import { Area, Check, In, Pick } from '../ui';

const dateValue = (d: string | Date | null | undefined) => (!d ? '' : typeof d === 'string' ? d.slice(0, 10) : d.toISOString().slice(0, 10));

export function LeadFields({ l }: { l?: Lead }) {
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <In label="Estabelecimento" name="business" required maxLength={120} defaultValue={l?.business} />
        <In label="Responsável" name="contact" maxLength={120} defaultValue={l?.contact ?? ''} />
        <In label="WhatsApp" name="phone" type="tel" inputMode="tel" placeholder="(63) 99999-0000" defaultValue={l?.phone ?? ''} />
        <In label="Instagram" name="instagram" placeholder="@lanchonete" defaultValue={l?.instagram ?? ''} />
        <In label="Cidade" name="city" maxLength={80} defaultValue={l?.city ?? ''} />
        <In label="Segmento" name="segment" maxLength={60} placeholder="Pizzaria" defaultValue={l?.segment ?? ''} />
        <Pick label="De onde veio" name="source" defaultValue={l?.source ?? 'instagram'} options={Object.entries(SOURCES)} />
        <Pick label="Plano de interesse" name="plan" defaultValue={l?.plan_code ?? ''} options={[['', 'Ainda não sabe'], ...MONTHLY_PLANS.map(p => [p.code, p.short] as const)]} />
        <In label="Próximo passo" name="nextAction" maxLength={200} placeholder="Ligar para marcar a demonstração" defaultValue={l?.next_action ?? ''} />
        <In label="Quando" name="nextActionOn" type="date" defaultValue={dateValue(l?.next_action_on)} />
      </div>
      <Area label="Necessidades e observações" name="notes" rows={3} maxLength={2000} defaultValue={l?.notes ?? ''} />
      <Check name="consent" label="A pessoa procurou a NextMenu ou autorizou o contato" defaultChecked={!!l?.consent_at} />
    </>
  );
}
