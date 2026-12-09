'use client';
import { useState } from 'react';
import { Check, Copy, Download, MessageCircle } from 'lucide-react';
import { buttonClass } from '@/components/ui/button';

export function ShareTools({ url, name, svg }: { url: string; name: string; svg: string }) {
  const [copied, setCopied] = useState(false);
  const download = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    a.download = `qrcode-${name.toLowerCase().replace(/\W+/g, '-')}.svg`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const wa = `https://wa.me/?text=${encodeURIComponent(`Veja o cardápio de ${name}: ${url}`)}`;
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
      <div className="size-32 shrink-0 rounded-lg bg-white p-1 ring-1 ring-stone-200" role="img" aria-label="QR Code do cardápio" dangerouslySetInnerHTML={{ __html: svg }} />
      <div className="min-w-0 space-y-3">
        <p className="truncate font-mono text-sm">{url}</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={buttonClass({ variant: 'secondary', size: 'sm' })}
            onClick={() => navigator.clipboard.writeText(url).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); })}>
            {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}{copied ? 'Copiado' : 'Copiar link'}
          </button>
          <a href={wa} target="_blank" rel="noopener noreferrer" className={buttonClass({ variant: 'secondary', size: 'sm' })}><MessageCircle className="size-4" aria-hidden />Compartilhar no WhatsApp</a>
          <button type="button" onClick={download} className={buttonClass({ variant: 'secondary', size: 'sm' })}><Download className="size-4" aria-hidden />Baixar QR Code</button>
        </div>
      </div>
    </div>
  );
}
