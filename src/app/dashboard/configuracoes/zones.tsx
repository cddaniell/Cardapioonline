'use client';
import { useActionState, useEffect, useRef, useState } from 'react';
import { Pencil, Plus, Trash2, Undo2 } from 'lucide-react';
import type { LayerGroup, Map as LMap } from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { cn } from '@/lib/cn';
import { formatCents, parseMoney } from '@/lib/money';
import { findZone, ZONE_COLORS, type ZoneShape } from '@/lib/zones';
import { drawZones, type LatLng } from '@/components/map-picker';
import { FormMessage, SubmitButton } from '@/components/ui/form';
import { archiveZoneAction, deliveryModeAction, saveZoneAction } from './actions';

export interface ZoneView {
  id: string; name: string; fee: string; minOrder: string; eta: string; active: boolean;
  kind: 'raio' | 'poligono'; radiusKm: string; polygon: [number, number][]; color: string;
}
type Draft = Omit<ZoneView, 'id'> & { id?: string };

const input = 'mt-1 block h-11 w-full rounded-lg border-0 px-3 ring-1 ring-stone-300 dark:bg-stone-900 dark:ring-stone-700';
const BRASIL: LatLng = { lat: -14.235, lng: -51.925 };
const shapeOf = (z: { kind: 'raio' | 'poligono'; radiusKm: string; polygon: [number, number][] }): ZoneShape | null => {
  if (z.kind === 'raio') { const km = Number(z.radiusKm.replace(',', '.')); return km > 0 ? { kind: 'raio', radiusM: km * 1000 } : null; }
  return z.polygon.length >= 3 ? { kind: 'poligono', polygon: z.polygon } : null;
};

/** Como cobrar a entrega: lista de bairros ou zona no mapa. */
export function DeliveryModeForm({ mode, requireLocation }: { mode: 'bairros' | 'mapa'; requireLocation: boolean }) {
  const [state, action] = useActionState(deliveryModeAction, undefined);
  const opt = 'flex min-h-14 cursor-pointer items-start gap-3 rounded-lg p-3 ring-1 ring-stone-300 has-[:checked]:bg-brand-50 has-[:checked]:ring-brand-500 dark:ring-stone-700 dark:has-[:checked]:bg-brand-700/20';
  return (
    <form action={action} className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-2">
        <label className={opt}><input type="radio" name="mode" value="bairros" defaultChecked={mode === 'bairros'} className="mt-1 size-5 accent-brand-600" />
          <span><span className="font-medium">Por bairro</span><span className="block text-sm text-stone-600 dark:text-stone-400">O cliente escolhe o bairro numa lista.</span></span></label>
        <label className={opt}><input type="radio" name="mode" value="mapa" defaultChecked={mode === 'mapa'} className="mt-1 size-5 accent-brand-600" />
          <span><span className="font-medium">Por zona no mapa</span><span className="block text-sm text-stone-600 dark:text-stone-400">O cliente marca o endereço no mapa e a taxa sai da zona.</span></span></label>
      </div>
      <label className="flex min-h-12 cursor-pointer items-start gap-3 rounded-lg p-3 ring-1 ring-stone-300 dark:ring-stone-700">
        <input type="checkbox" name="requireLocation" defaultChecked={requireLocation} className="mt-1 size-5 accent-brand-600" data-testid="exigir-localizacao" />
        <span><span className="font-medium">Exigir a localização do cliente (recomendado)</span>
          <span className="block text-sm text-stone-600 dark:text-stone-400">O cliente toca em &quot;Usar minha localização&quot; ou marca no mapa. O entregador recebe o ponto exato, com rota no Google Maps e no Waze. Na cobrança por zona, já é sempre obrigatória.</span></span>
      </label>
      <FormMessage state={state} />
      <SubmitButton size="sm" variant="secondary">Salvar jeito de cobrar</SubmitButton>
    </form>
  );
}

/**
 * Zonas de entrega no mapa: desenhar a área tocando em volta da região (ou raio a partir da loja),
 * dar nome, taxa, mínimo e tempo. Dá para testar um endereço tocando no mapa fora da edição.
 */
export function ZonesEditor({ zones, store }: { zones: ZoneView[]; store: LatLng | null }) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<LMap | null>(null);
  const layer = useRef<LayerGroup | null>(null);
  const [ready, setReady] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [probe, setProbe] = useState<LatLng | null>(null);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const [state, action] = useActionState(saveZoneAction, undefined);

  useEffect(() => { if (state?.ok) setDraft(null); }, [state]);

  useEffect(() => {
    let off = false;
    (async () => {
      const L = (await import('leaflet')).default;
      if (off || !box.current || map.current) return;
      const start = store ?? BRASIL;
      const m = L.map(box.current).setView([start.lat, start.lng], store ? 14 : 4);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap' }).addTo(m);
      m.on('click', e => {
        const p: [number, number] = [Math.round(e.latlng.lat * 1e6) / 1e6, Math.round(e.latlng.lng * 1e6) / 1e6];
        const d = draftRef.current;
        if (d && d.kind === 'poligono') setDraft({ ...d, polygon: [...d.polygon, p].slice(0, 80) });
        else if (!d) setProbe({ lat: p[0], lng: p[1] });
      });
      map.current = m;
      setReady(true);
    })();
    return () => { off = true; map.current?.remove(); map.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Redesenha zonas, rascunho e alfinetes a cada mudança.
  useEffect(() => {
    (async () => {
      const m = map.current;
      if (!m) return;
      const L = (await import('leaflet')).default;
      layer.current?.remove();
      const g = L.layerGroup().addTo(m);
      layer.current = g;
      const shown = zones.filter(z => z.id !== draft?.id);
      const drawn = drawZones(L, g, shown.map(z => ({ name: z.name + (z.active ? '' : ' (desligada)'), color: z.color, zone: shapeOf(z) })), store);
      if (store) L.circleMarker([store.lat, store.lng], { radius: 7, color: '#fff', weight: 3, fillColor: '#dc2626', fillOpacity: 1 }).bindTooltip('Sua loja').addTo(g);
      if (draft) {
        const style = { color: draft.color, weight: 3, dashArray: '6 4', fillOpacity: 0.2, interactive: false };
        if (draft.kind === 'raio' && store) { const s = shapeOf(draft); if (s?.kind === 'raio') L.circle([store.lat, store.lng], { radius: s.radiusM, ...style }).addTo(g); }
        if (draft.kind === 'poligono' && draft.polygon.length) {
          (draft.polygon.length >= 3 ? L.polygon(draft.polygon, style) : L.polyline(draft.polygon, style)).addTo(g);
          draft.polygon.forEach((pt, i) => {
            const icon = L.divIcon({ className: '', html: `<div style="width:16px;height:16px;margin:-8px 0 0 -8px;border-radius:50%;background:#fff;border:3px solid ${draft.color}"></div>`, iconSize: [0, 0] });
            const mk = L.marker(pt, { draggable: true, icon, keyboard: false }).addTo(g);
            mk.on('dragend', () => { const ll = mk.getLatLng(); const d = draftRef.current; if (!d) return;
              setDraft({ ...d, polygon: d.polygon.map((q, j) => j === i ? [Math.round(ll.lat * 1e6) / 1e6, Math.round(ll.lng * 1e6) / 1e6] : q) }); });
          });
        }
      }
      if (probe && !draft) L.circleMarker([probe.lat, probe.lng], { radius: 8, color: '#111', weight: 2, fillColor: '#facc15', fillOpacity: 1 }).addTo(g);
      if (!store && drawn.length && !draft) m.fitBounds(L.featureGroup(drawn).getBounds(), { padding: [16, 16] });
    })();
  }, [zones, draft, probe, store, ready]);

  const probeZone = probe ? findZone(zones.filter(z => z.active).map(z => ({ ...z, zone: shapeOf(z) })), probe, store) : null;
  const startNew = () => {
    setProbe(null);
    setDraft({ name: '', fee: '', minOrder: '', eta: '40', active: true, kind: store ? 'raio' : 'poligono', radiusKm: '3', polygon: [], color: ZONE_COLORS[zones.length % ZONE_COLORS.length] });
  };
  const set = (patch: Partial<Draft>) => setDraft(d => d && { ...d, ...patch });
  const f = state?.fields ?? {};
  const err = (k: string) => f[k] ? <span className="mt-1 block text-sm text-red-700">{f[k]}</span> : null;

  return (
    <div className="space-y-4">
      {draft?.kind === 'poligono' && <p role="status" className="rounded-lg bg-sky-50 px-3 py-2 text-sm text-sky-900 dark:bg-sky-950 dark:text-sky-200">Toque no mapa em volta da região, ponto por ponto ({draft.polygon.length} {draft.polygon.length === 1 ? 'ponto' : 'pontos'}). Arraste um ponto para ajustar.</p>}
      {!draft && <p className="text-sm text-stone-600 dark:text-stone-400">Toque num lugar do mapa para testar qual zona atende aquele endereço.</p>}
      <div ref={box} role="application" aria-label="Mapa das zonas de entrega" data-testid="mapa-zonas" className="relative z-0 h-96 w-full overflow-hidden rounded-xl bg-stone-200 ring-1 ring-stone-300" />
      {probe && !draft && (
        <p role="status" data-testid="teste-zona" className={cn('rounded-lg px-3 py-2 text-sm font-medium', probeZone ? 'bg-emerald-50 text-emerald-900' : 'bg-red-50 text-red-800')}>
          {probeZone ? `Esse ponto fica na zona ${probeZone.name}: taxa ${probeZone.fee ? `R$ ${probeZone.fee}` : 'grátis'}, ${probeZone.eta} min.` : 'Esse ponto está fora de todas as zonas: o cliente não consegue pedir entrega.'}
        </p>
      )}

      {draft ? (
        <form action={action} className="space-y-4 rounded-xl p-4 ring-2 ring-brand-400" data-testid="form-zona">
          <h3 className="font-semibold">{draft.id ? 'Editar zona' : 'Nova zona'}</h3>
          {draft.id && <input type="hidden" name="id" value={draft.id} />}
          <input type="hidden" name="kind" value={draft.kind} />
          <input type="hidden" name="polygon" value={JSON.stringify(draft.polygon)} />
          <input type="hidden" name="color" value={draft.color} />
          <label className="block text-sm font-medium">Nome da zona<input name="name" value={draft.name} onChange={e => set({ name: e.target.value })} placeholder="Ex.: Centro, Zona Norte, Até 3 km" maxLength={80} className={input} />{err('name')}</label>
          <fieldset>
            <legend className="mb-1 text-sm font-medium">Formato</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              <label className={cn('flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-3 text-sm ring-1', draft.kind === 'poligono' ? 'bg-brand-50 ring-brand-500' : 'ring-stone-300')}>
                <input type="radio" checked={draft.kind === 'poligono'} onChange={() => set({ kind: 'poligono' })} className="size-5 accent-brand-600" />Desenhar a área no mapa</label>
              <label className={cn('flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-3 text-sm ring-1', draft.kind === 'raio' ? 'bg-brand-50 ring-brand-500' : 'ring-stone-300', !store && 'opacity-50')}>
                <input type="radio" checked={draft.kind === 'raio'} disabled={!store} onChange={() => set({ kind: 'raio' })} className="size-5 accent-brand-600" />Raio a partir da loja{!store && ' (marque a loja no mapa antes)'}</label>
            </div>
          </fieldset>
          {draft.kind === 'raio' ? (
            <label className="block max-w-48 text-sm font-medium">Raio em km<input name="radiusKm" value={draft.radiusKm} onChange={e => set({ radiusKm: e.target.value })} inputMode="decimal" className={input} />{err('radiusKm')}</label>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => set({ polygon: draft.polygon.slice(0, -1) })} disabled={!draft.polygon.length} className="inline-flex h-10 items-center gap-1 rounded-lg px-3 text-sm ring-1 ring-stone-300 disabled:opacity-50"><Undo2 className="size-4" aria-hidden />Desfazer último ponto</button>
              <button type="button" onClick={() => set({ polygon: [] })} disabled={!draft.polygon.length} className="h-10 rounded-lg px-3 text-sm text-red-700 ring-1 ring-stone-300 disabled:opacity-50">Apagar desenho</button>
              {err('polygon')}
            </div>
          )}
          <div className="grid grid-cols-3 gap-3">
            <label className="block text-sm font-medium">Taxa (R$)<input name="fee" value={draft.fee} onChange={e => set({ fee: e.target.value })} inputMode="decimal" placeholder="0,00" className={input} />{err('fee')}</label>
            <label className="block text-sm font-medium">Pedido mínimo<input name="minOrder" value={draft.minOrder} onChange={e => set({ minOrder: e.target.value })} inputMode="decimal" placeholder="opcional" className={input} />{err('minOrder')}</label>
            <label className="block text-sm font-medium">Tempo (min)<input name="eta" value={draft.eta} onChange={e => set({ eta: e.target.value })} inputMode="numeric" className={input} />{err('eta')}</label>
          </div>
          <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label="Cor da zona">
            <span className="text-sm font-medium">Cor</span>
            {ZONE_COLORS.map(c => <button key={c} type="button" role="radio" aria-checked={draft.color === c} aria-label={`Cor ${c}`} onClick={() => set({ color: c })} className={cn('size-8 rounded-full ring-2 ring-offset-2', draft.color === c ? 'ring-stone-900' : 'ring-transparent')} style={{ background: c }} />)}
          </div>
          <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" name="active" checked={draft.active} onChange={e => set({ active: e.target.checked })} className="size-5 accent-brand-600" />Zona ativa (atende pedidos)</label>
          <FormMessage state={state} />
          <div className="flex gap-2">
            <SubmitButton>{draft.id ? 'Salvar zona' : 'Criar zona'}</SubmitButton>
            <button type="button" onClick={() => setDraft(null)} className="h-11 rounded-lg px-4 text-sm ring-1 ring-stone-300">Cancelar</button>
          </div>
        </form>
      ) : (
        <>
          {state?.ok && <FormMessage state={state} />}
          <ul className="space-y-2" data-testid="lista-zonas">
            {zones.map(z => (
              <li key={z.id} className="flex flex-wrap items-center gap-3 rounded-lg p-3 ring-1 ring-stone-200 dark:ring-stone-800">
                <span className="size-4 shrink-0 rounded-full" style={{ background: z.color }} aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{z.name}{!z.active && <span className="ml-2 text-sm text-stone-500">(desligada)</span>}</p>
                  <p className="text-sm text-stone-600 dark:text-stone-400">{z.kind === 'raio' ? `Raio de ${z.radiusKm} km` : `Área desenhada (${z.polygon.length} pontos)`} · taxa {parseMoney(z.fee) ? formatCents(parseMoney(z.fee)!) : 'grátis'} · {z.eta} min{z.minOrder ? ` · mínimo R$ ${z.minOrder}` : ''}</p>
                </div>
                <button type="button" onClick={() => { setProbe(null); setDraft({ ...z }); }} aria-label={`Editar ${z.name}`} className="grid size-10 place-items-center rounded-lg ring-1 ring-stone-300"><Pencil className="size-4" aria-hidden /></button>
                <DeleteZone id={z.id} name={z.name} />
              </li>
            ))}
          </ul>
          <button type="button" onClick={startNew} className="inline-flex h-11 items-center gap-2 rounded-lg bg-brand-600 px-4 font-medium text-white hover:bg-brand-700"><Plus className="size-5" aria-hidden />Nova zona</button>
        </>
      )}
    </div>
  );
}

function DeleteZone({ id, name }: { id: string; name: string }) {
  const [state, action] = useActionState(archiveZoneAction, undefined);
  return (
    <form action={action} onSubmit={e => { if (!window.confirm(`Apagar a zona "${name}"?`)) e.preventDefault(); }} className="flex items-center gap-2">
      <input type="hidden" name="id" value={id} />
      <button type="submit" aria-label={`Apagar ${name}`} className="grid size-10 place-items-center rounded-lg text-red-700 ring-1 ring-stone-300"><Trash2 className="size-4" aria-hidden /></button>
      {state?.error && <span role="alert" className="text-sm text-red-700">{state.error}</span>}
    </form>
  );
}
