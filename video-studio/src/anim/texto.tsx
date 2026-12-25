import { useCurrentFrame, useVideoConfig } from 'remotion';
import { COR, EASE, TITULO, alfa, vai } from '../tema';

/** Título que entra palavra por palavra (vídeo-shotcraft "blur-slide"). *palavra* fica na cor da marca. */
export const TextoCinetico: React.FC<{ texto: string; tamanho: number; inicio?: number; fim?: number; cor?: string; alinhar?: 'center' | 'left'; peso?: number; passo?: number }> = ({ texto, tamanho, inicio = 0, fim, cor = COR.laranja, alinhar = 'center', peso = 700, passo = 0.075 }) => {
  const t = useCurrentFrame() / useVideoConfig().fps;
  const sai = fim === undefined ? 0 : vai(t, fim - 0.22, 0.22, 0, 1, EASE.entrada);
  let dentro = false;
  return (
    <div data-texto style={{ fontFamily: TITULO, fontWeight: peso, fontSize: tamanho, lineHeight: 1.12, letterSpacing: '-0.035em', color: COR.branco, textAlign: alinhar, textWrap: 'balance', opacity: 1 - sai, transform: `translateY(${-sai * tamanho * 0.4}px)`, textShadow: `0 ${tamanho * 0.04}px ${tamanho * 0.3}px rgba(0,0,0,.55)` }}>
      {texto.split(/\s+/).map((w, i) => {
        if (w.startsWith('*')) dentro = true;
        const p = vai(t, inicio + i * passo, 0.6), forte = dentro, limpa = w.replace(/\*/g, '');
        if (/\*[.,!?]?$/.test(w)) dentro = false;
        return <span key={i}><span style={{ display: 'inline-block', opacity: p, color: forte ? cor : undefined, transform: `translateY(${(1 - p) * tamanho * 0.42}px)`, filter: p < 0.99 ? `blur(${(1 - p) * tamanho * 0.12}px)` : undefined, textShadow: forte ? `0 0 ${tamanho * 0.6}px ${alfa(cor, 0.45)}` : undefined }}>{limpa}</span>{' '}</span>;
      })}
    </div>
  );
};

/** Número que conta até o valor final, em algarismos de largura fixa. */
export const Contador: React.FC<{ de: number; para: number; inicio: number; dur: number; formatar: (n: number) => string }> = ({ de, para, inicio, dur, formatar }) => {
  const t = useCurrentFrame() / useVideoConfig().fps;
  return <span style={{ fontVariantNumeric: 'tabular-nums' }}>{formatar(vai(t, inicio, dur, de, para))}</span>;
};
