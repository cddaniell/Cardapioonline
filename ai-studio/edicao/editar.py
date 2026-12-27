#!/usr/bin/env python3
"""Edição automática de um vídeo gravado: corta silêncios, 9:16, legenda sincronizada, marca, final e volume.

Uso: python editar.py entrada.mp4 pasta/ --marca logo.png --modelos pasta_do_modelos.py [--sem-corte]
Gera video.mp4, legendas.srt, capa.jpg e resultado.json. A voz da pessoa não é trocada nem equalizada.
"""
import argparse, json, re, subprocess, sys
from pathlib import Path

AQUI = Path(__file__).resolve().parent
W, H, FPS, FIM = 1080, 1920, 30, 2.0


def ff(*a):
    r = subprocess.run(['ffmpeg', '-hide_banner', '-nostdin', '-y', *map(str, a)], capture_output=True, text=True)
    if r.returncode: sys.exit('Falha no FFmpeg: ' + ' '.join(r.stderr.strip().splitlines()[-2:])[-300:])
    return r.stderr


def trechos(arq, dur, cortar):
    """Partes com fala. Mantém uma folga curta em volta para não comer sílaba."""
    if not cortar: return [(0, dur)]
    vol = float(re.search(r'mean_volume: (-?[\d.]+)', ff('-i', arq, '-vn', '-af', 'volumedetect', '-f', 'null', '-'))[1])
    log = ff('-i', arq, '-vn', '-af', f'silencedetect=noise={max(-50, min(-28, vol - 14)):.0f}dB:d=0.55', '-f', 'null', '-')
    ini = [float(x) for x in re.findall(r'silence_start: (-?[\d.]+)', log)]; fim = [float(x) for x in re.findall(r'silence_end: ([\d.]+)', log)] + [dur]
    partes, t = [], 0.0
    for a, b in zip(ini, fim):
        if a + 0.16 - t > 0.3: partes.append((max(0, t), min(dur, a + 0.16)))
        t = b - 0.12
    if dur - t > 0.3: partes.append((max(0, t), dur))
    return partes or [(0, dur)]


def tempo(s, sep=','):
    ms = round(s * 1000); return f'{ms // 3600000:02d}:{ms // 60000 % 60:02d}:{ms // 1000 % 60:02d}{sep}{ms % 1000:03d}'


def ass_t(s): cs = round(s * 100); return f'{cs // 360000}:{cs // 6000 % 60:02d}:{cs // 100 % 60:02d}.{cs % 100:02d}'


def grupos(palavras):
    """Blocos curtos: até 4 palavras ou 22 letras, quebrando em pontuação e pausa."""
    g, out = [], []
    for w in palavras:
        if g and (len(g) >= 4 or sum(len(x['p']) + 1 for x in g) + len(w['p']) > 22 or w['i'] - g[-1]['f'] > 0.5 or g[-1]['p'][-1] in '.!?'): out.append(g); g = []
        g.append(w)
    return out + ([g] if g else [])


def main():
    p = argparse.ArgumentParser(); p.add_argument('entrada', type=Path); p.add_argument('pasta', type=Path); p.add_argument('--marca', type=Path); p.add_argument('--modelos', type=Path); p.add_argument('--sem-corte', action='store_true'); p.add_argument('--texto', type=Path, help='fala corrigida pela pessoa: vira a legenda, no tempo da voz')
    o = p.parse_args(); o.pasta.mkdir(exist_ok=True); tmp = o.pasta
    d = json.loads(subprocess.run(['ffprobe', '-v', 'error', '-show_streams', '-show_format', '-of', 'json', str(o.entrada)], capture_output=True, text=True, check=True).stdout)
    v = next((s for s in d['streams'] if s['codec_type'] == 'video'), None); a = next((s for s in d['streams'] if s['codec_type'] == 'audio'), None)
    if not v: sys.exit('Falha: o arquivo não tem imagem.')
    if not a: sys.exit('Falha: o vídeo não tem som. A edição automática usa a fala para cortar e legendar.')
    dur = float(d['format']['duration'])
    if dur > 600: sys.exit('Falha: envie um vídeo de até 10 minutos.')
    partes = trechos(o.entrada, dur, not o.sem_corte); util = sum(b - a for a, b in partes)
    if util > 178: sys.exit(f'Falha: depois dos cortes sobraram {util:.0f} s. O limite aqui é 3 minutos.')
    giro = abs(int(next((x['rotation'] for x in v.get('side_data_list', []) if 'rotation' in x), 0))) % 180 == 90
    larg, alt = (v['height'], v['width']) if giro else (v['width'], v['height'])
    # Vertical preenche o quadro. Horizontal fica inteiro sobre o próprio fundo desfocado, sem cortar ninguém.
    quadro = f'scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H}' if larg / alt < 0.75 else f'split[x][y];[x]scale={W // 4}:{H // 4}:force_original_aspect_ratio=increase,crop={W // 4}:{H // 4},gblur=sigma=12,eq=brightness=-0.22,scale={W}:{H}[f];[y]scale={W}:-2[c];[f][c]overlay=0:(H-h)*0.42'
    f = ''.join(f'[0:v]trim={i:.3f}:{j:.3f},setpts=PTS-STARTPTS[v{k}];[0:a]atrim={i:.3f}:{j:.3f},asetpts=PTS-STARTPTS,afade=t=in:d=0.012,afade=t=out:st={max(0, j - i - 0.012):.3f}:d=0.012[a{k}];' for k, (i, j) in enumerate(partes))
    f += ''.join(f'[v{k}][a{k}]' for k in range(len(partes))) + f'concat=n={len(partes)}:v=1:a=1[vc][a];[vc]fps={FPS},{quadro},setsar=1,format=yuv420p[v]'
    ff('-i', o.entrada, '-filter_complex', f, '-map', '[v]', '-map', '[a]', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', 16, '-c:a', 'pcm_s16le', '-ar', 48000, '-ac', 2, tmp / 'corte.mkv')
    ff('-i', tmp / 'corte.mkv', '-vn', '-ac', 1, '-ar', 16000, tmp / 'fala.wav')
    sys.path.insert(0, str(o.modelos))
    from faster_whisper import WhisperModel
    from modelos import whisper
    import numpy as np, wave
    with wave.open(str(tmp / 'fala.wav')) as x: som = np.frombuffer(x.readframes(x.getnframes()), np.int16).astype(np.float32) / 32768
    segs, _ = WhisperModel(str(whisper()), device='cpu', compute_type='int8', cpu_threads=4).transcribe(som, language='pt', word_timestamps=True, beam_size=5, initial_prompt='NextMenu. WhatsApp, cardápio digital, Pix, delivery.')
    pal = [{'p': w.word.strip(), 'i': w.start, 'f': w.end} for s in segs for w in s.words if w.word.strip()]
    if o.texto and pal:
        from legendar import alinhar
        pal = alinhar(o.texto.read_text(encoding='utf-8').split(), pal, util)
    g = grupos(pal); limpo = lambda s: re.sub(r'[{}\\\n]', '', s)
    ev = []
    for n, b in enumerate(g):
        fim = min(b[-1]['f'] + 0.25, g[n + 1][0]['i'] if n + 1 < len(g) else util)
        for k, w in enumerate(b):
            ate = b[k + 1]['i'] if k + 1 < len(b) else fim
            if ate - w['i'] < 0.02: continue
            ev.append(f'Dialogue: 0,{ass_t(w["i"])},{ass_t(ate)},L,,0,0,0,,' + ' '.join((r'{\c&H1C64FF&}' + limpo(x['p']) + r'{\c&HFFFFFF&}') if x is w else limpo(x['p']) for x in b))
    (tmp / 'l.ass').write_text(f'[Script Info]\nPlayResX: {W}\nPlayResY: {H}\nWrapStyle: 0\n\n[V4+ Styles]\nFormat: Name,Fontname,Fontsize,PrimaryColour,OutlineColour,BackColour,Bold,BorderStyle,Outline,Shadow,Alignment,MarginL,MarginR,MarginV,Encoding\nStyle: L,Sora ExtraBold,76,&H00FFFFFF,&H00101010,&H80000000,0,1,7,2,2,90,90,520,1\n\n[Events]\nFormat: Layer,Start,End,Style,Name,MarginL,MarginR,MarginV,Effect,Text\n' + '\n'.join(ev) + '\n', encoding='utf-8')
    (tmp / 'legendas.srt').write_text('\n'.join(f'{n}\n{tempo(b[0]["i"])} --> {tempo(min(b[-1]["f"] + 0.25, g[n][0]["i"] if n < len(g) else util))}\n{" ".join(w["p"] for w in b)}\n' for n, b in enumerate(g, 1)), encoding='utf-8')
    esc = lambda c: str(c).replace('\\', '/').replace(':', '\\:').replace("'", r"\'")
    total = util + FIM
    ff('-i', tmp / 'corte.mkv', '-loop', 1, '-t', total, '-i', o.marca, '-filter_complex',
       f"[0:v]ass='{esc(tmp / 'l.ass')}':fontsdir='{esc(AQUI.parent / 'fontes')}',tpad=stop_mode=clone:stop_duration={FIM}[b];color=0x0A0A0A:s={W}x{H}:r={FPS}:d={total:.3f},format=yuva420p,fade=t=in:st={util - 0.1:.3f}:d=0.25:alpha=1[p];[1:v]format=rgba,split[l1][l2];[l1]scale=250:-1,fade=t=out:st={util - 0.1:.3f}:d=0.2:alpha=1[m];[l2]scale=820:-1,fade=t=in:st={util + 0.1:.3f}:d=0.3:alpha=1[n];"
       f"[b][m]overlay=(W-w)/2:120[q];[q][p]overlay[r];[r][n]overlay=(W-w)/2:(H-h)/2-60[s];[s]drawtext=fontfile='{esc(AQUI.parent / 'fontes/Sora-ExtraBold.ttf')}':text='@nextmenu_web':fontsize=46:fontcolor=0xFF641C:x=(w-tw)/2:y=h/2+130:alpha='if(lt(t,{util + 0.3:.3f}),0,1)',format=yuv420p[v];[0:a]loudnorm=I=-14:TP=-1.5:LRA=11,apad[a]",
       '-map', '[v]', '-map', '[a]', '-t', f'{total:.3f}', '-r', FPS, '-c:v', 'libx264', '-preset', 'fast', '-crf', 19, '-c:a', 'aac', '-b:a', '192k', '-ar', 48000, '-movflags', '+faststart', tmp / 'video.mp4')
    ff('-ss', min(1.0, util / 2), '-i', tmp / 'video.mp4', '-frames:v', 1, '-q:v', 3, tmp / 'capa.jpg')
    (tmp / 'resultado.json').write_text(json.dumps({'antes': round(dur, 1), 'depois': round(total, 1), 'cortes': len(partes) - 1, 'texto': ' '.join(w['p'] for w in pal)}, ensure_ascii=False))
    print(f'{dur:.1f}s -> {total:.1f}s, {len(partes) - 1} cortes, {len(pal)} palavras')


if __name__ == '__main__': main()
