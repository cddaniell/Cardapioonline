import { useCurrentFrame, useVideoConfig } from 'remotion';
import { COR, TITULO, alfa, vai, type Quadro } from '../tema';
import type { Palavra } from '../tipos';

/** Divide cada frase (até a pontuação ou uma pausa) em blocos de tamanho parecido, sem deixar uma palavra sobrando. */
export function blocos(palavras: Palavra[], maxLetras = 24, maxPalavras = 5) {
  const frases: Palavra[][] = []; let atual: Palavra[] = [];
  palavras.forEach((w, i) => { atual.push(w); const prox = palavras[i + 1], letras = atual.reduce((n, x) => n + x.p.length + 1, 0); if (!prox || /[.!?:]$/.test(w.p) || (/,$/.test(w.p) && letras > 10) || prox.i - w.f > 0.45) { frases.push(atual); atual = []; } });
  const tam = (b: Palavra[]) => b.reduce((n, x) => n + x.p.length + 1, -1);
  return frases.flatMap(f => {
    let n = Math.max(Math.ceil(tam(f) / maxLetras), Math.ceil(f.length / maxPalavras));
    for (; n < f.length; n++) {
      // Melhor divisão em n blocos: a que deixa o maior bloco o menor possível.
      const custo = new Map<string, [number, number[]]>();
      const melhor = (i: number, k: number): [number, number[]] => { const c = `${i},${k}`, ja = custo.get(c); if (ja) return ja; let r: [number, number[]] = [Infinity, []]; if (k === 1) r = [tam(f.slice(i)), [f.length]]; else for (let j = i + 1; j <= f.length - k + 1; j++) { const [m, cs] = melhor(j, k - 1), v = Math.max(m, tam(f.slice(i, j))) + (/^(a|o|e|as|os|no|na|do|da|de|se|um|em|num|por|seu)$/i.test(f[j - 1].p) ? 3 : 0); if (v < r[0]) r = [v, [j, ...cs]]; } custo.set(c, r); return r; };
      const [, cortes] = melhor(0, n), bs = cortes.map((fim, k) => f.slice(k ? cortes[k - 1] : 0, fim)); if (bs.every(b => tam(b) <= maxLetras)) return bs;
    }
    return f.map(w => [w]);
  });
}

/** Legenda sincronizada: a palavra falada acende na cor da marca. `grande` = texto principal da cena. */
export const Legendas: React.FC<{ palavras: Palavra[]; atraso: number; q: Quadro; cor: string; grande?: boolean; fimCena: number }> = ({ palavras, atraso, q, cor, grande, fimCena }) => {
  const t = useCurrentFrame() / useVideoConfig().fps - atraso, bs = blocos(palavras, grande ? 24 : 25, 5);
  const i = bs.findIndex((b, k) => t >= b[0].i - 0.06 && t < (bs[k + 1] ? bs[k + 1][0].i - 0.06 : Math.min(b.at(-1)!.f + 0.9, fimCena - atraso)));
  if (i < 0) return null;
  const b = bs[i], p = grande && i === 0 ? 1 : vai(t, b[0].i - 0.06, 0.2), tam = (grande ? (q.deitado ? 84 : 92) : q.deitado ? 50 : q.compacto ? 50 : 56) * q.u, z = q.legenda;
  return (
    <div style={{ position: 'absolute', left: z.x, width: z.w, bottom: q.h - z.y - z.h, minHeight: z.h, display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center' }}>
      <div data-texto style={{ fontFamily: TITULO, fontWeight: 750, fontSize: tam, lineHeight: 1.18, letterSpacing: '-0.025em', textWrap: 'balance', color: '#fff', transform: `translateY(${(1 - p) * tam * 0.25}px) scale(${0.95 + p * 0.05})`, opacity: p, ...(grande ? {} : { background: 'rgba(10,10,10,.8)', borderRadius: tam * 0.36, padding: `${tam * 0.2}px ${tam * 0.48}px` }), textShadow: grande ? '0 4px 40px rgba(0,0,0,.95), 0 0 12px rgba(0,0,0,.8)' : undefined }}>
        {b.map((w, k) => { const dita = t >= w.i - 0.04, agora = dita && t < (b[k + 1]?.i ?? w.f + 0.25) - 0.04; return <span key={k} style={{ color: agora ? cor : COR.branco, opacity: dita || !grande ? 1 : 0.35, textShadow: agora ? `0 0 ${tam * 0.5}px ${alfa(cor, 0.55)}` : undefined }}>{w.p}{k < b.length - 1 ? ' ' : ''}</span>; })}
      </div>
    </div>
  );
};
