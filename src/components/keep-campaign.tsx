'use client';
import { useEffect } from 'react';
import { UTM_KEYS } from '@/lib/utm';

let campaign: [string, string][] = [];

/**
 * Leva os parâmetros da campanha até o cadastro quando a pessoa entra por outra página do site.
 * Fica só na memória da aba: sem cookie e sem guardar nada no aparelho.
 */
export function KeepCampaign() {
  useEffect(() => {
    const now = new URLSearchParams(location.search);
    const found = UTM_KEYS.flatMap(k => (now.get(k) ? [[k, now.get(k)!.slice(0, 200)] as [string, string]] : []));
    if (found.length) campaign = found;
    const onClick = (e: MouseEvent) => {
      if (!campaign.length || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!link || link.origin !== location.origin || link.pathname !== '/cadastro' || link.target === '_blank') return;
      const url = new URL(link.href);
      for (const [k, v] of campaign) if (!url.searchParams.has(k)) url.searchParams.set(k, v);
      e.preventDefault(); e.stopPropagation();
      location.assign(url);
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, []);
  return null;
}
