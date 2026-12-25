import { Img, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { COR, CORPO, EASE, TITULO, alfa, vai } from '../tema';

const useT = () => useCurrentFrame() / useVideoConfig().fps;

export const IconeSino: React.FC<{ s: number; cor?: string }> = ({ s, cor = '#fff' }) => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={cor} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0" /></svg>;
export const IconeCerto: React.FC<{ s: number; cor?: string; p?: number }> = ({ s, cor = '#fff', p = 1 }) => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={cor} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M4 12.5l5.5 5.5L20 6.5" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - p} /></svg>;
export const IconeX: React.FC<{ s: number; cor?: string }> = ({ s, cor = COR.vermelho }) => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={cor} strokeWidth="3" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>;

/** Balão de conversa neutro (não imita a interface nem a marca do WhatsApp). */
export const Balao: React.FC<{ texto: string; u: number; lado?: 'esq' | 'dir'; destaque?: boolean; largura?: number; tamanho?: number }> = ({ texto, u, lado = 'esq', destaque, largura, tamanho = 34 }) => (
  <div style={{ width: largura, maxWidth: largura ?? 760 * u, boxSizing: 'border-box', padding: `${22 * u}px ${30 * u}px`, borderRadius: 30 * u, [lado === 'esq' ? 'borderBottomLeftRadius' : 'borderBottomRightRadius']: 8 * u, background: destaque ? `linear-gradient(135deg, ${COR.laranja}, #d94a08)` : lado === 'dir' ? '#04452f' : '#2b2b2e', color: '#fff', fontFamily: CORPO, fontWeight: destaque ? 650 : 480, fontSize: tamanho * u, lineHeight: 1.35, whiteSpace: 'pre-line', boxShadow: destaque ? `0 ${14 * u}px ${60 * u}px ${alfa(COR.laranja, 0.55)}` : `0 ${10 * u}px ${30 * u}px rgba(0,0,0,.45)`, border: `${1.5 * u}px solid rgba(255,255,255,${destaque ? 0.35 : 0.08})` }}>{texto.split(/(\*[^*\n]+\*)/).map((x, i) => x.startsWith('*') ? <b key={i}>{x.slice(1, -1)}</b> : x)}</div>
);

/** Etiqueta pequena (nome da tela, do recurso). */
export const Etiqueta: React.FC<{ texto: string; u: number; cor?: string; sino?: boolean; tamanho?: number }> = ({ texto, u, cor = COR.laranja, sino, tamanho = 32 }) => (
  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 12 * u, padding: `${12 * u}px ${24 * u}px`, borderRadius: 99 * u, background: 'rgba(16,16,16,.94)', border: `${2 * u}px solid ${cor}`, color: '#fff', fontFamily: TITULO, fontWeight: 600, fontSize: tamanho * u, whiteSpace: 'nowrap', boxShadow: `0 ${8 * u}px ${30 * u}px rgba(0,0,0,.5)` }}>{sino && <IconeSino s={tamanho * 1.05 * u} cor={cor} />}{texto}</div>
);

/** Botão de chamada para ação: entra com mola, pulsa e recebe uma única passada de luz. */
export const BotaoCTA: React.FC<{ texto: string; u: number; inicio: number; cor?: string; tamanho?: number }> = ({ texto, u, inicio, cor = COR.laranja, tamanho = 48 }) => {
  const t = useT(), p = vai(t, inicio, 0.5, 0, 1, EASE.mola), o = vai(t, inicio, 0.2), luz = vai(t, inicio + 0.65, 0.7, -40, 140, EASE.suave), pulso = t > inicio + 0.6 ? 1 + Math.sin((t - inicio - 0.6) * 4.2) * 0.012 : 1;
  return (
    <div data-texto style={{ position: 'relative', overflow: 'hidden', padding: `${30 * u}px ${58 * u}px`, borderRadius: 26 * u, background: `linear-gradient(180deg, color-mix(in srgb, ${cor} 88%, #fff), ${cor} 45%, color-mix(in srgb, ${cor} 82%, #000))`, color: COR.preto, fontFamily: TITULO, fontWeight: 750, fontSize: tamanho * u, letterSpacing: '-0.02em', whiteSpace: 'nowrap', opacity: o, transform: `scale(${(0.7 + 0.3 * p) * pulso})`, boxShadow: `0 ${18 * u}px ${80 * u}px ${alfa(cor, 0.55)}, inset 0 ${2 * u}px 0 rgba(255,255,255,.45)` }}>
      {texto}<div style={{ position: 'absolute', top: 0, bottom: 0, left: `${luz}%`, width: '22%', transform: 'skewX(-20deg)', background: 'linear-gradient(90deg, transparent, rgba(255,255,255,.55), transparent)' }} />
    </div>
  );
};

/** Logotipo oficial, sem alterar o desenho: abre com um facho de luz da esquerda para a direita. */
export const LogoRevelado: React.FC<{ largura: number; inicio: number; cor?: string }> = ({ largura, inicio, cor = COR.laranja }) => {
  const t = useT(), h = largura * 323 / 1290, p = vai(t, inicio, 0.85, 0, 1, EASE.suave), foco = vai(t, inicio, 1.1), halo = vai(t, inicio + 0.5, 0.5) * (1 - vai(t, inicio + 1, 0.9) * 0.55);
  return (
    <div style={{ position: 'relative', width: largura, height: h, transform: `scale(${1.1 - 0.1 * foco})` }}>
      <div style={{ position: 'absolute', inset: `${-h * 1.1}px ${-largura * 0.12}px`, background: `radial-gradient(ellipse at 50% 50%, ${alfa(cor, 0.42 * halo)}, transparent 66%)` }} />
      <Img src={staticFile('marca/nextmenu-logo.svg')} style={{ position: 'absolute', inset: 0, width: largura, height: h, clipPath: `inset(-5% ${(1 - p) * 100}% -5% 0)` }} />
      {p > 0 && p < 1 && <div style={{ position: 'absolute', left: p * largura - largura * 0.004, top: -h * 0.3, width: largura * 0.008, height: h * 1.6, background: `linear-gradient(transparent, #fff, transparent)`, boxShadow: `0 0 ${largura * 0.05}px ${largura * 0.014}px ${cor}`, opacity: Math.sin(p * Math.PI) }} />}
    </div>
  );
};
