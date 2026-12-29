'use client';
import { useActionState, useEffect, useState } from 'react';
import { Copy, ImagePlus, Pause, Play, Plus, Trash2 } from 'lucide-react';
import { FormMessage, SubmitButton } from '@/components/ui/form';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/cn';
import { TIMEZONES, UFS, WEEKDAYS, timezoneFor, timezoneLabel, weeklyProblem, type WeeklyShift } from '@/lib/hours';
import { MapPicker, type LatLng } from '@/components/map-picker';
import { addSpecialDayAction, pauseAction, removeSpecialDayAction, saveFulfillmentAction, saveLocationAction, saveHoursAction, storeImageAction } from './actions';

const inputClass = 'block w-full rounded-lg border-0 bg-white px-3 h-11 text-stone-900 ring-1 ring-inset ring-stone-300 placeholder:text-stone-400 focus:ring-2 focus:ring-brand-500 dark:bg-stone-900 dark:text-stone-100 dark:ring-stone-700';
const ghostBtn = 'inline-flex h-11 items-center gap-2 rounded-lg px-3 text-sm font-medium text-brand-700 ring-1 ring-brand-300 hover:bg-brand-50 dark:text-brand-200 dark:ring-brand-700';
const iconBtn = 'grid size-11 shrink-0 place-items-center rounded-lg text-stone-500 ring-1 ring-stone-300 hover:text-red-600 dark:ring-stone-700';

// Logo e capa ---------------------------------------------------------------------------------

export function StoreImageForm({ which, url }: { which: 'logo' | 'capa'; url: string | null }) {
  const [state, action] = useActionState(storeImageAction, undefined);
  const [preview, setPreview] = useState<string | null>(null);
  const shown = preview ?? url;
  const label = which === 'logo' ? 'Logo' : 'Capa';
  return (
    <form action={action} className="space-y-3" onSubmit={() => setTimeout(() => setPreview(null), 0)}>
      <input type="hidden" name="which" value={which} />
      <p className="text-sm font-medium">{label}</p>
      <div className={cn('grid place-items-center overflow-hidden rounded-xl bg-stone-100 text-stone-400 dark:bg-stone-800', which === 'logo' ? 'size-28' : 'aspect-[8/3] w-full')}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {shown ? <img src={shown} alt={`${label} atual`} className="size-full object-cover" /> : <ImagePlus className="size-8" aria-hidden />}
      </div>
      {which === 'logo' ? (
        <ul className="space-y-0.5 text-sm text-stone-600 dark:text-stone-300" data-testid="medidas-logo">
          <li><strong>Formato:</strong> quadrado, 1 por 1</li>
          <li><strong>Tamanho ideal:</strong> 512 × 512 pixels</li>
          <li>Deixe uma folga nas bordas: os cantos ficam arredondados.</li>
          <li>JPG, PNG ou WebP, até 8 MB.</li>
        </ul>
      ) : (
        <ul className="space-y-0.5 text-sm text-stone-600 dark:text-stone-300" data-testid="medidas-capa">
          <li><strong>Formato:</strong> faixa larga, 8 por 3 (quase 3 vezes mais larga que alta)</li>
          <li><strong>Tamanho ideal:</strong> 1600 × 600 pixels</li>
          <li>Coloque o mais importante no centro. O canto de baixo, à esquerda, fica atrás da logo.</li>
          <li>Foto de outro formato é cortada sozinha para caber. JPG, PNG ou WebP, até 8 MB.</li>
        </ul>
      )}
      <label className="block">
        <span className="sr-only">Escolher {label.toLowerCase()}</span>
        <input type="file" name="photo" accept="image/jpeg,image/png,image/webp" onChange={e => { const f = e.target.files?.[0]; setPreview(f ? URL.createObjectURL(f) : null); }}
          className="block w-full text-sm file:mr-3 file:h-11 file:rounded-lg file:border-0 file:bg-stone-100 file:px-4 file:font-medium dark:file:bg-stone-800" />
      </label>
      <FormMessage state={state} />
      <div className="flex flex-wrap gap-2">
        <SubmitButton pendingText="Enviando…">Salvar {label.toLowerCase()}</SubmitButton>
        {url && <Button type="submit" name="remove" value="1" variant="secondary">Remover</Button>}
      </div>
    </form>
  );
}

/** Como a capa e a logo aparecem juntas no topo do cardápio (mesmas proporções da vitrine). */
export function BrandPreview({ logoUrl, coverUrl, name }: { logoUrl: string | null; coverUrl: string | null; name: string }) {
  return (
    <div className="overflow-hidden rounded-2xl ring-1 ring-stone-200 dark:ring-stone-800" data-testid="previa-capa-logo">
      <div className="grid aspect-[8/3] w-full place-items-center bg-stone-200 text-sm text-stone-500 dark:bg-stone-800 dark:text-stone-400">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {coverUrl ? <img src={coverUrl} alt="" className="size-full object-cover" /> : 'Capa (1600 × 600)'}
      </div>
      <div className="-mt-6 flex items-end gap-3 px-3 pb-3">
        <div className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-2xl bg-white text-[10px] text-stone-400 shadow-lg ring-4 ring-white dark:bg-stone-900 dark:ring-stone-900">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {logoUrl ? <img src={logoUrl} alt="" className="size-full object-cover" /> : 'Logo'}
        </div>
        <p className="truncate pb-1 font-semibold">{name}</p>
      </div>
    </div>
  );
}

// Horários ------------------------------------------------------------------------------------

/** Lista de horários de 15 em 15 minutos, sempre no formato 24 h (igual em qualquer celular). */
const TIMES = Array.from({ length: 96 }, (_, i) => `${String(Math.floor(i / 4)).padStart(2, '0')}:${String((i % 4) * 15).padStart(2, '0')}`);
function TimeSelect({ value, onChange, label, name, defaultValue }: { value?: string; onChange?: (v: string) => void; label: string; name?: string; defaultValue?: string }) {
  const current = value ?? defaultValue ?? '';
  const options = current && !TIMES.includes(current) ? [...TIMES, current].sort() : TIMES;
  return (
    <select aria-label={label} name={name} value={value} defaultValue={value === undefined ? defaultValue : undefined} onChange={e => onChange?.(e.target.value)}
      className={cn(inputClass, 'min-w-0 tabular-nums')}>
      {options.map(t => <option key={t} value={t}>{t}</option>)}
    </select>
  );
}

type Shift = WeeklyShift & { key: number };
let k = 1;

export function HoursEditor({ timezone, city: city0, uf: uf0, weekly }: { timezone: string; city: string; uf: string; weekly: WeeklyShift[] }) {
  const [state, action] = useActionState(saveHoursAction, undefined);
  const [tz, setTz] = useState(timezone);
  const [uf, setUf] = useState(uf0);
  const [city, setCity] = useState(city0);
  // O fuso sai do estado e da cidade. Quem precisar de outro pode trocar à mão em "Mudar o fuso".
  function place(nextUf: string, nextCity: string) { setUf(nextUf); setCity(nextCity); if (nextUf) setTz(timezoneFor(nextUf, nextCity)); }
  const [shifts, setShifts] = useState<Shift[]>(weekly.map(s => ({ ...s, key: k++ })));
  // Depois de salvar, o React limpa o formulário sozinho e as caixas de seleção voltavam para a
  // primeira opção (00:00 e Brasília), embora o salvo estivesse certo. Remontar mostra o que está salvo.
  const [round, setRound] = useState(0);
  useEffect(() => { if (state) setRound(r => r + 1); }, [state]);
  const set = (key: number, patch: Partial<Shift>) => setShifts(shifts.map(s => s.key === key ? { ...s, ...patch } : s));
  const plain = shifts.map(({ weekday, opens, closes }) => ({ weekday, opens, closes }));
  const problem = weeklyProblem(plain);
  function copyToAll(day: number) {
    const src = shifts.filter(s => s.weekday === day);
    setShifts([...src, ...[0, 1, 2, 3, 4, 5, 6].filter(d => d !== day).flatMap(d => src.map(s => ({ ...s, weekday: d, key: k++ })))].sort((a, b) => a.weekday - b.weekday));
  }
  return (
    <form action={action} className="space-y-5" key={round}>
      <input type="hidden" name="shifts" value={JSON.stringify(plain)} />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <div>
          <label htmlFor="f-uf" className="mb-1.5 block text-sm font-medium">Estado</label>
          <select id="f-uf" name="state" value={uf} required onChange={e => place(e.target.value, city)} className={inputClass}>
            <option value="" disabled>Escolha o estado</option>
            {UFS.map(([u, n]) => <option key={u} value={u}>{n}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="f-city" className="mb-1.5 block text-sm font-medium">Cidade</label>
          <input id="f-city" name="city" value={city} required minLength={2} maxLength={80} autoComplete="address-level2" placeholder="Ex.: Palmas"
            onChange={e => setCity(e.target.value)} onBlur={e => place(uf, e.target.value)} className={inputClass} />
        </div>
      </div>
      <input type="hidden" name="timezone" value={tz} />
      <div className="rounded-xl bg-stone-50 px-3 py-2.5 text-sm dark:bg-stone-800/60" data-testid="fuso-calculado">
        {uf ? <>Fuso horário: <strong>{timezoneLabel(tz)}</strong></> : 'Escolha o estado e a cidade: o fuso horário é acertado sozinho.'}
        {uf && (
          <details className="mt-1">
            <summary className="cursor-pointer text-brand-700 dark:text-brand-200">Mudar o fuso</summary>
            <label htmlFor="f-timezone" className="sr-only">Fuso horário da loja</label>
            <select id="f-timezone" value={tz} onChange={e => setTz(e.target.value)} className={cn(inputClass, 'mt-2')}>
              {TIMEZONES.map(([z, l]) => <option key={z} value={z}>{l}</option>)}
            </select>
          </details>
        )}
      </div>
      <p className="text-sm text-stone-600 dark:text-stone-400">Se a loja fecha depois da meia-noite, coloque o horário normalmente (ex.: abre 18:00, fecha 02:00). O sistema entende que fecha no dia seguinte.</p>
      <ul className="divide-y divide-stone-200 rounded-xl ring-1 ring-stone-200 dark:divide-stone-800 dark:ring-stone-800">
        {WEEKDAYS.map((name, day) => {
          const list = shifts.filter(s => s.weekday === day);
          return (
            <li key={day} className="p-3 sm:p-4" data-dia={day}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold">{name}</p>
                {list.length === 0 ? <span className="rounded-full bg-stone-100 px-3 py-1 text-sm text-stone-600 dark:bg-stone-800 dark:text-stone-300">Fechado</span>
                  : <button type="button" onClick={() => copyToAll(day)} className="inline-flex h-9 items-center gap-1 rounded-lg px-2 text-sm text-brand-700 hover:bg-brand-50 dark:text-brand-200"><Copy className="size-4" aria-hidden />Copiar para todos os dias</button>}
              </div>
              <div className="mt-2 space-y-2">
                {list.map((s, i) => (
                  <div key={s.key} className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto] items-center gap-2 sm:max-w-md">
                    <TimeSelect label={`${name}: abre (turno ${i + 1})`} value={s.opens} onChange={v => set(s.key, { opens: v })} />
                    <span className="text-sm text-stone-500 dark:text-stone-300">até</span>
                    <TimeSelect label={`${name}: fecha (turno ${i + 1})`} value={s.closes} onChange={v => set(s.key, { closes: v })} />
                    <button type="button" onClick={() => setShifts(shifts.filter(x => x.key !== s.key))} aria-label={`Remover turno ${i + 1} de ${name}`} className={iconBtn}><Trash2 className="size-4" aria-hidden /></button>
                    {s.closes && s.opens && s.closes <= s.opens && <span className="col-start-3 -mt-1 text-xs text-stone-500 dark:text-stone-300">{s.closes === s.opens ? 'aberto 24 horas' : 'do dia seguinte'}</span>}
                  </div>
                ))}
                {list.length < 4 && (
                  <button type="button" onClick={() => setShifts([...shifts, { weekday: day, opens: list.length ? '18:00' : '11:00', closes: list.length ? '23:00' : '14:00', key: k++ }])} className={ghostBtn}>
                    <Plus className="size-4" aria-hidden />{list.length ? 'Outro turno' : `Abrir ${day === 0 || day === 6 ? 'no' : 'na'} ${name.toLowerCase()}`}
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {problem && <p role="alert" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">{problem}</p>}
      <FormMessage state={state} />
      <div className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] -mx-4 border-t border-stone-200 bg-white/95 px-4 py-3 backdrop-blur lg:bottom-0 dark:border-stone-800 dark:bg-stone-900/95">
        <SubmitButton pendingText="Salvando…" className="w-full sm:w-auto" >Salvar horários</SubmitButton>
      </div>
    </form>
  );
}

export function SpecialDayForm() {
  const [state, action] = useActionState(addSpecialDayAction, undefined);
  const [closed, setClosed] = useState(true);
  return (
    <form action={action} className="space-y-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="f-date" className="mb-1.5 block text-sm font-medium">Data</label>
          <input id="f-date" type="date" name="date" required className={inputClass} />
        </div>
        <div>
          <label htmlFor="f-note" className="mb-1.5 block text-sm font-medium">Motivo (opcional)</label>
          <input id="f-note" name="note" maxLength={80} placeholder="Ex.: Natal" className={inputClass} />
        </div>
      </div>
      <fieldset className="flex flex-wrap gap-4">
        <legend className="sr-only">Nesse dia</legend>
        <label className="flex h-11 items-center gap-2"><input type="radio" name="closed" value="1" checked={closed} onChange={() => setClosed(true)} className="size-5 accent-brand-600" />Fechado o dia todo</label>
        <label className="flex h-11 items-center gap-2"><input type="radio" name="closed" value="0" checked={!closed} onChange={() => setClosed(false)} className="size-5 accent-brand-600" />Horário diferente</label>
      </fieldset>
      {!closed && (
        <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 sm:max-w-sm">
          <TimeSelect name="opens" label="Abre" defaultValue="10:00" />
          <span className="text-sm text-stone-500 dark:text-stone-300">até</span>
          <TimeSelect name="closes" label="Fecha" defaultValue="15:00" />
        </div>
      )}
      <FormMessage state={state} />
      <SubmitButton pendingText="Salvando…" variant="secondary">Adicionar data especial</SubmitButton>
    </form>
  );
}

export function RemoveSpecialDay({ id, label }: { id: string; label: string }) {
  const [state, action] = useActionState(async (_: unknown, f: FormData) => removeSpecialDayAction(f), undefined);
  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <button aria-label={`Remover ${label}`} className={iconBtn}><Trash2 className="size-4" aria-hidden /></button>
      {state?.error && <p role="alert" className="text-sm text-red-600">{state.error}</p>}
    </form>
  );
}

// Pausa ---------------------------------------------------------------------------------------

export function PauseControl({ paused, label }: { paused: boolean; label: string }) {
  const [state, action] = useActionState(pauseAction, undefined);
  return (
    <form action={action} className="space-y-3">
      <p className="text-sm">{label}</p>
      {paused ? (
        <Button name="pause" value="off" className="w-full sm:w-auto"><Play className="size-4" aria-hidden />Voltar a receber pedidos</Button>
      ) : (
        <div className="flex flex-wrap gap-2">
          <span className="flex w-full items-center gap-1 text-sm font-medium"><Pause className="size-4" aria-hidden />Pausar pedidos por:</span>
          <Button name="pause" value="30" variant="secondary">30 min</Button>
          <Button name="pause" value="60" variant="secondary">1 hora</Button>
          <Button name="pause" value="120" variant="secondary">2 horas</Button>
          <Button name="pause" value="manual" variant="secondary">Até eu reabrir</Button>
        </div>
      )}
      <FormMessage state={state} />
    </form>
  );
}

// Entrega e pagamento -------------------------------------------------------------------------

export interface AreaRow { id?: string; name: string; fee: string; minOrder: string; eta: string; active: boolean }
type AreaState = AreaRow & { key: number };

export function FulfillmentForm({ initial }: { initial: { delivery: boolean; pickup: boolean; pickupEta: number; cash: boolean; card: boolean; pix: boolean; areas: AreaRow[] } }) {
  const [state, action] = useActionState(saveFulfillmentAction, undefined);
  const [delivery, setDelivery] = useState(initial.delivery);
  const [areas, setAreas] = useState<AreaState[]>(initial.areas.map(a => ({ ...a, key: k++ })));
  const set = (key: number, patch: Partial<AreaState>) => setAreas(areas.map(a => a.key === key ? { ...a, ...patch } : a));
  const payload = areas.filter(a => a.name.trim() || a.fee.trim()).map(({ id, name, fee, minOrder, eta, active }) => ({ id, name, fee, minOrder, eta, active }));
  const check = (name: string, label: string, on: boolean, onChange?: (v: boolean) => void) => (
    <label className="flex min-h-11 items-center gap-3 rounded-lg px-1"><input type="checkbox" name={name} defaultChecked={on} onChange={e => onChange?.(e.target.checked)} className="size-5 accent-brand-600" />{label}</label>
  );
  return (
    <form action={action} className="space-y-6">
      <input type="hidden" name="areas" value={JSON.stringify(payload)} />
      <section className="space-y-2">
        <h2 className="font-semibold">Como o cliente recebe</h2>
        {check('delivery', 'Entrega (delivery)', initial.delivery, setDelivery)}
        {check('pickup', 'Retirada no balcão', initial.pickup)}
        <div className="max-w-xs">
          <label htmlFor="f-pickupEta" className="mb-1.5 block text-sm font-medium">Tempo para retirada (minutos)</label>
          <input id="f-pickupEta" name="pickupEta" type="number" inputMode="numeric" min={5} max={240} defaultValue={initial.pickupEta} className={inputClass} />
        </div>
      </section>
      <section className="space-y-2">
        <h2 className="font-semibold">Formas de pagamento aceitas</h2>
        <p className="text-sm text-stone-600 dark:text-stone-400">O cliente paga na entrega ou na retirada. O Pix online chega numa etapa futura.</p>
        {check('cash', 'Dinheiro', initial.cash)}
        {check('card', 'Cartão (maquininha)', initial.card)}
        {check('pix', 'Pix (chave da loja, na entrega ou retirada)', initial.pix)}
      </section>
      <section className={cn('space-y-3', !delivery && 'opacity-60')}>
        <h2 className="font-semibold">Setores de entrega (bairros atendidos)</h2>
        <p className="text-sm text-stone-600 dark:text-stone-400">Cada setor (bairro ou região) tem a sua taxa de entrega, pedido mínimo (0 = sem mínimo) e tempo estimado. O cliente escolhe o setor ao fazer o pedido e a taxa entra sozinha.</p>
        <ul className="space-y-3">
          {areas.map((a, i) => (
            <li key={a.key} className="rounded-xl p-3 ring-1 ring-stone-200 dark:ring-stone-800">
              <div className="flex items-center gap-2">
                <input aria-label={`Bairro ${i + 1}`} value={a.name} onChange={e => set(a.key, { name: e.target.value })} placeholder="Nome do bairro" maxLength={80} className={cn(inputClass, 'min-w-0 flex-1')} />
                <button type="button" onClick={() => setAreas(areas.filter(x => x.key !== a.key))} aria-label={`Remover bairro ${i + 1}`} className={iconBtn}><Trash2 className="size-4" aria-hidden /></button>
              </div>
              <div className="mt-2 grid grid-cols-3 gap-2">
                <label className="text-xs text-stone-600 dark:text-stone-400">Taxa (R$)<input aria-label={`Taxa ${i + 1}`} value={a.fee} onChange={e => set(a.key, { fee: e.target.value })} inputMode="decimal" placeholder="0,00" className={cn(inputClass, 'mt-1 text-right tabular-nums')} /></label>
                <label className="text-xs text-stone-600 dark:text-stone-400">Mínimo (R$)<input aria-label={`Mínimo ${i + 1}`} value={a.minOrder} onChange={e => set(a.key, { minOrder: e.target.value })} inputMode="decimal" placeholder="0,00" className={cn(inputClass, 'mt-1 text-right tabular-nums')} /></label>
                <label className="text-xs text-stone-600 dark:text-stone-400">Tempo (min)<input aria-label={`Tempo ${i + 1}`} value={a.eta} onChange={e => set(a.key, { eta: e.target.value })} inputMode="numeric" placeholder="40" className={cn(inputClass, 'mt-1 text-right tabular-nums')} /></label>
              </div>
              <label className="mt-2 flex h-9 items-center gap-2 text-sm"><input type="checkbox" checked={a.active} onChange={e => set(a.key, { active: e.target.checked })} className="size-5 accent-brand-600" />Atendendo este bairro</label>
            </li>
          ))}
        </ul>
        <button type="button" onClick={() => setAreas([...areas, { key: k++, name: '', fee: '', minOrder: '', eta: '40', active: true }])} className={ghostBtn}><Plus className="size-4" aria-hidden />Adicionar bairro</button>
      </section>
      <FormMessage state={state} />
      <div className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] -mx-4 border-t border-stone-200 bg-white/95 px-4 py-3 backdrop-blur lg:bottom-0 dark:border-stone-800 dark:bg-stone-900/95">
        <SubmitButton pendingText="Salvando…" className="w-full sm:w-auto">Salvar entrega e pagamento</SubmitButton>
      </div>
    </form>
  );
}

// Localização da loja ---------------------------------------------------------------------------

export function StoreLocationForm({ initial }: { initial: LatLng | null }) {
  const [state, action] = useActionState(saveLocationAction, undefined);
  const [loc, setLoc] = useState<LatLng | null>(initial);
  return (
    <form action={action} className="space-y-3" data-testid="form-localizacao">
      <input type="hidden" name="location" value={loc ? JSON.stringify(loc) : ''} />
      <MapPicker value={loc} onChange={setLoc} label="Mapa com a localização da loja" testId="mapa-loja" />
      <FormMessage state={state} />
      <SubmitButton>Salvar localização</SubmitButton>
    </form>
  );
}
