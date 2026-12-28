'use client';
import { useActionState, useEffect, useRef, useState, startTransition } from 'react';
import { FormMessage } from '@/components/ui/form';
import { buttonClass } from '@/components/ui/button';
import { connectFacebookAction } from './actions';

/**
 * Cadastro incorporado da Meta: o dono entra com o Facebook numa janela da própria Meta e escolhe o número.
 * - "Número novo": o número fica só no robô (sem o app no celular).
 * - "Mesmo número do app": continua no WhatsApp Business do celular e o robô responde junto (coexistência).
 * A janela da Meta devolve um código (vira token no servidor) e, por mensagem, o número e a conta escolhidos.
 */
type FB = { init: (o: object) => void; login: (cb: (r: { authResponse?: { code?: string } }) => void, o: object) => void };
declare global { interface Window { FB?: FB; fbAsyncInit?: () => void } }

const SDK = 'https://connect.facebook.net/pt_BR/sdk.js';
const META_ORIGINS = ['https://www.facebook.com', 'https://web.facebook.com'];

function loadSdk(appId: string): Promise<FB> {
  if (window.FB) return Promise.resolve(window.FB);
  return new Promise((resolve, reject) => {
    window.fbAsyncInit = () => { window.FB!.init({ appId, autoLogAppEvents: false, xfbml: false, version: 'v26.0' }); resolve(window.FB!); };
    const s = document.createElement('script');
    s.src = SDK; s.async = true; s.crossOrigin = 'anonymous';
    s.onerror = () => reject(new Error('sdk'));
    document.body.appendChild(s);
  });
}

export function FacebookConnect({ appId, configId }: { appId: string; configId: string }) {
  const [state, action] = useActionState(connectFacebookAction, undefined);
  const [busy, setBusy] = useState<'novo' | 'app' | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const got = useRef<{ code?: string; wabaId?: string; phoneNumberId?: string; coexistence?: boolean }>({});

  const finish = () => {
    const g = got.current;
    if (!g.code || !g.wabaId || !g.phoneNumberId) return;
    const f = new FormData();
    f.set('code', g.code); f.set('wabaId', g.wabaId); f.set('phoneNumberId', g.phoneNumberId); f.set('coexistence', g.coexistence ? '1' : '0');
    got.current = {};
    startTransition(() => action(f));
    setBusy(null);
  };

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (!META_ORIGINS.includes(e.origin)) return;
      let data: { type?: string; event?: string; data?: { phone_number_id?: string; waba_id?: string; current_step?: string } };
      try { data = typeof e.data === 'string' ? JSON.parse(e.data) : e.data; } catch { return; }
      if (data?.type !== 'WA_EMBEDDED_SIGNUP') return;
      if (data.event === 'FINISH' || data.event === 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING' || data.event === 'FINISH_ONLY_WABA') {
        got.current.wabaId = data.data?.waba_id; got.current.phoneNumberId = data.data?.phone_number_id;
        finish();
      } else if (data.event === 'CANCEL') { setBusy(null); setProblem('Conexão cancelada antes do fim. Toque de novo quando quiser.'); }
      else if (data.event === 'ERROR') { setBusy(null); setProblem('A Meta mostrou um erro na conexão. Tente de novo ou fale com o suporte.'); }
    };
    addEventListener('message', onMessage);
    return () => removeEventListener('message', onMessage);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const start = async (mode: 'novo' | 'app') => {
    setProblem(null); setBusy(mode);
    got.current = { coexistence: mode === 'app' };
    try {
      const fb = await loadSdk(appId);
      fb.login(r => {
        if (!r.authResponse?.code) { setBusy(null); if (!got.current.wabaId) setProblem('Conexão cancelada antes do fim. Toque de novo quando quiser.'); return; }
        got.current.code = r.authResponse.code;
        finish();
      }, {
        config_id: configId, response_type: 'code', override_default_response_type: true,
        extras: { setup: {}, sessionInfoVersion: '3', ...(mode === 'app' ? { featureType: 'whatsapp_business_app_onboarding' } : {}) },
      });
    } catch { setBusy(null); setProblem('Não foi possível abrir a janela da Meta. Confira a internet e se o navegador bloqueou a janela.'); }
  };

  return (
    <div className="space-y-4" data-testid="conectar-facebook">
      <div className="grid gap-3 sm:grid-cols-2">
        <button type="button" onClick={() => start('app')} disabled={!!busy} className="flex flex-col items-start justify-start rounded-2xl p-4 text-left ring-1 ring-stone-300 hover:ring-brand-500 disabled:opacity-60 dark:ring-stone-700">
          <span className="block font-semibold">Usar o WhatsApp Business que já tenho</span>
          <span className="mt-1 block text-sm text-stone-600 dark:text-stone-400">O número continua no app do seu celular e o robô responde junto. O que você mandar pelo celular aparece no painel e o robô fica quieto com aquele cliente.</span>
          <span className={`${buttonClass({ size: 'sm' })} mt-3`}>{busy === 'app' ? 'Abrindo a Meta…' : 'Conectar com o Facebook'}</span>
        </button>
        <button type="button" onClick={() => start('novo')} disabled={!!busy} className="flex flex-col items-start justify-start rounded-2xl p-4 text-left ring-1 ring-stone-300 hover:ring-brand-500 disabled:opacity-60 dark:ring-stone-700">
          <span className="block font-semibold">Usar um número só para o robô</span>
          <span className="mt-1 block text-sm text-stone-600 dark:text-stone-400">Um chip ou número que não está em nenhum app do WhatsApp. Você responde os clientes pelo painel, em Atendimento.</span>
          <span className={`${buttonClass({ size: 'sm', variant: 'secondary' })} mt-3`}>{busy === 'novo' ? 'Abrindo a Meta…' : 'Conectar com o Facebook'}</span>
        </button>
      </div>
      {problem && <p role="alert" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">{problem}</p>}
      <FormMessage state={state} />
      <p className="text-xs text-stone-500 dark:text-stone-400">Abre uma janela da própria Meta. Lá você entra com o Facebook e escolhe o número. Nenhuma senha passa pelo NextMenu.</p>
      <details className="text-sm" data-testid="sem-facebook">
        <summary className="cursor-pointer font-medium">Não tenho Facebook. E agora?</summary>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-stone-700 dark:text-stone-300">
          <li>Pode ser um Facebook pessoal, o seu mesmo. Não precisa de página da loja nem de anúncio.</li>
          <li>Na janela da Meta, toque em <b>Criar nova conta</b> (é grátis, leva 2 minutos) ou crie antes em facebook.com.</li>
          <li>A própria janela cria a &quot;conta empresarial&quot; da loja: é só colocar o nome da loja.</li>
          <li>Escolha <b>conectar o app WhatsApp Business</b>, digite o número e confirme no celular: a Meta mostra um código QR para escanear pelo app WhatsApp Business.</li>
        </ol>
      </details>
    </div>
  );
}
