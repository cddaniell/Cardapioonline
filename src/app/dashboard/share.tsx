'use client';
import { useState } from 'react';
import { Check, Copy, Download, MessageCircle, QrCode } from 'lucide-react';
import { buttonClass } from '@/components/ui/button';

/**
 * Link do cardápio para compartilhar. O QR Code só é gerado quando a pessoa pede
 * (a biblioteca é carregada sob demanda), para não pesar na abertura do painel.
 */
export function ShareTools({ url, name }: { url: string; name: string }) {
  const [copied, setCopied] = useState(false);
  const [svg, setSvg] = useState<string | null>(null);
  const [qrState, setQrState] = useState<'idle' | 'loading' | 'error'>('idle');

  const makeQr = async () => {
    if (svg) return svg;
    setQrState('loading');
    try {
      const QR = (await import('qrcode')).default;
      const out = await QR.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#1c1917', light: '#ffffff' } });
      setSvg(out); setQrState('idle');
      return out;
    } catch { setQrState('error'); return null; }
  };
  const download = async () => {
    const out = await makeQr();
    if (!out) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([out], { type: 'image/svg+xml' }));
    a.download = `qrcode-${name.toLowerCase().replace(/\W+/g, '-')}.svg`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const wa = `https://wa.me/?text=${encodeURIComponent(`Veja o cardápio de ${name}: ${url}`)}`;
  return (
    <div className="space-y-3">
      <p className="break-all font-mono text-sm">{url}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={buttonClass({ variant: 'secondary', size: 'sm' })}
          onClick={() => navigator.clipboard.writeText(url).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); })}>
          {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}{copied ? 'Copiado' : 'Copiar link'}
        </button>
        <a href={wa} target="_blank" rel="noopener noreferrer" className={buttonClass({ variant: 'secondary', size: 'sm' })}><MessageCircle className="size-4" aria-hidden />Compartilhar no WhatsApp</a>
        {!svg && <button type="button" onClick={makeQr} disabled={qrState === 'loading'} className={buttonClass({ variant: 'secondary', size: 'sm' })}><QrCode className="size-4" aria-hidden />{qrState === 'loading' ? 'Gerando…' : 'Mostrar QR Code'}</button>}
        <button type="button" onClick={download} className={buttonClass({ variant: 'secondary', size: 'sm' })}><Download className="size-4" aria-hidden />Baixar QR Code</button>
      </div>
      <p aria-live="polite" className="text-sm text-red-700 empty:hidden dark:text-red-300">{qrState === 'error' ? 'Não foi possível gerar o QR Code. Tente de novo.' : ''}</p>
      {svg && <div data-testid="qr-cardapio" className="size-36 rounded-lg bg-white p-1 ring-1 ring-stone-200" role="img" aria-label={`QR Code do cardápio de ${name}`} dangerouslySetInnerHTML={{ __html: svg }} />}
    </div>
  );
}
