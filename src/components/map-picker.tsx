'use client';
import { useEffect, useRef, useState } from 'react';
import { LocateFixed, MapPin, X } from 'lucide-react';
import type { LayerGroup, Map as LMap, Marker } from 'leaflet';
import type { ZoneShape } from '@/lib/zones';
import 'leaflet/dist/leaflet.css';

export interface LatLng { lat: number; lng: number }
export interface MapZone { name: string; color: string | null; zone: ZoneShape | null }

/** Centro do Brasil, usado quando não há nenhum ponto de partida. */
const BRASIL: LatLng = { lat: -14.235, lng: -51.925 };

/**
 * Mapa (OpenStreetMap) para marcar um ponto: toque no mapa, arraste o alfinete ou use o GPS.
 * O Leaflet só carrega no navegador. O valor sai arredondado em 6 casas (≈ 10 cm).
 */
export function MapPicker({ value, onChange, center, label = 'Marcar no mapa', testId = 'mapa', zones }: {
  value: LatLng | null; onChange: (v: LatLng | null) => void; center?: LatLng | null; label?: string; testId?: string;
  /** Zonas de entrega desenhadas por cima (raio conta a partir de `center`, a loja). */
  zones?: MapZone[];
}) {
  const overlay = useRef<LayerGroup | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<LMap | null>(null);
  const pin = useRef<Marker | null>(null);
  const change = useRef(onChange);
  change.current = onChange;
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [ready, setReady] = useState(0);

  const round = (v: LatLng): LatLng => ({ lat: Math.round(v.lat * 1e6) / 1e6, lng: Math.round(v.lng * 1e6) / 1e6 });

  useEffect(() => {
    let off = false;
    (async () => {
      const L = (await import('leaflet')).default;
      if (off || !box.current || map.current) return;
      const start = value ?? center ?? BRASIL;
      const m = L.map(box.current, { zoomControl: true, attributionControl: true }).setView([start.lat, start.lng], value || center ? 16 : 4);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap' }).addTo(m);
      m.on('click', e => change.current(round({ lat: e.latlng.lat, lng: e.latlng.lng })));
      map.current = m;
      setReady(r => r + 1);
    })();
    return () => { off = true; map.current?.remove(); map.current = null; pin.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    (async () => {
      const m = map.current;
      if (!m) return;
      const L = (await import('leaflet')).default;
      if (!value) { pin.current?.remove(); pin.current = null; return; }
      if (!pin.current) {
        const icon = L.divIcon({ className: '', html: '<div style="width:28px;height:28px;margin:-28px 0 0 -14px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:#dc2626;border:3px solid #fff;box-shadow:0 1px 4px #0006"></div>', iconSize: [0, 0] });
        pin.current = L.marker([value.lat, value.lng], { draggable: true, icon, keyboard: false }).addTo(m);
        pin.current.on('dragend', () => { const p = pin.current!.getLatLng(); change.current(round({ lat: p.lat, lng: p.lng })); });
      } else pin.current.setLatLng([value.lat, value.lng]);
      if (!m.getBounds().contains([value.lat, value.lng]) || m.getZoom() < 14) m.setView([value.lat, value.lng], 17);
    })();
  }, [value, ready]);

  useEffect(() => {
    (async () => {
      const m = map.current;
      if (!m || !zones?.length) return;
      const L = (await import('leaflet')).default;
      overlay.current?.remove();
      const g = L.layerGroup().addTo(m);
      const layers = drawZones(L, g, zones, center ?? null);
      overlay.current = g;
      // Sem ponto marcado: enquadra todas as zonas.
      if (!value && layers.length) m.fitBounds(L.featureGroup(layers).getBounds(), { padding: [16, 16] });
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zones, ready]);

  function useGps() {
    setGpsError(null);
    if (!navigator.geolocation) { setGpsError('Seu aparelho não informa a localização. Toque no mapa para marcar.'); return; }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      p => { setLocating(false); onChange(round({ lat: p.coords.latitude, lng: p.coords.longitude })); },
      () => { setLocating(false); setGpsError('Não conseguimos sua localização. Permita o acesso ou toque no mapa para marcar.'); },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
    );
  }

  return (
    <div className="space-y-2" data-testid={testId}>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={useGps} disabled={locating} data-testid={`${testId}-gps`}
          className="flex h-12 items-center gap-2 rounded-xl px-4 font-medium ring-1 ring-stone-300 disabled:opacity-60 dark:ring-stone-700">
          <LocateFixed className="size-5" aria-hidden />{locating ? 'Localizando…' : 'Usar minha localização'}
        </button>
        {value && (
          <button type="button" onClick={() => onChange(null)} className="flex h-12 items-center gap-1 rounded-xl px-3 text-red-700">
            <X className="size-5" aria-hidden />Tirar marcação
          </button>
        )}
      </div>
      <div ref={box} role="application" aria-label={label} className="relative z-0 h-64 w-full overflow-hidden rounded-xl bg-stone-200 ring-1 ring-stone-300" />
      <p className="flex items-center gap-1 text-[15px] text-stone-600" data-testid={`${testId}-status`}>
        <MapPin className="size-4 shrink-0" aria-hidden />
        {value ? 'Local marcado. Arraste o alfinete para ajustar.' : 'Toque no mapa para marcar o local.'}
      </p>
      {gpsError && <p role="alert" className="font-medium text-red-700">{gpsError}</p>}
    </div>
  );
}

/** Desenha as zonas (círculo a partir da loja ou polígono) com o nome por cima. Usado no checkout e no painel. */
export function drawZones(L: typeof import('leaflet'), g: LayerGroup, zones: MapZone[], store: LatLng | null) {
  const layers: import('leaflet').Path[] = [];
  for (const z of zones) {
    if (!z.zone) continue;
    const style = { color: z.color ?? '#2563eb', weight: 2, fillOpacity: 0.12, interactive: false };
    const layer = z.zone.kind === 'raio'
      ? (store ? L.circle([store.lat, store.lng], { radius: z.zone.radiusM, ...style }) : null)
      : L.polygon(z.zone.polygon, style);
    if (!layer) continue;
    layer.bindTooltip(z.name, { permanent: true, direction: 'center', className: 'zona-nome' }).addTo(g);
    layers.push(layer);
  }
  return layers;
}
