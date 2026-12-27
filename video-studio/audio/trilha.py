#!/usr/bin/env python3
"""Trilha e efeitos ORIGINAIS, sintetizados por código. Não usa amostras nem música de terceiros.

Uso:
  .venv/bin/python trilha.py musica plano.json saida.wav   # plano: {"bpm":120,"duracao":30,"tom":57,"secoes":[{"inicio":0,"energia":1}]}
  .venv/bin/python trilha.py efeitos pasta/
energia: 0 silêncio tenso, 1 pulso, 2 tensão crescente, 3 batida completa, 4 pico, 5 respiro, 6 final (acorde que resolve)
"""
import json, sys
from pathlib import Path
import numpy as np
import soundfile as sf
from scipy.signal import butter, fftconvolve, sosfilt

SR = 48_000
R = np.random.default_rng(14)
hz = lambda m: 440 * 2 ** ((m - 69) / 12)
t_ = lambda d: np.arange(int(d * SR)) / SR


def filtro(x, tipo, f, o=2): return sosfilt(butter(o, f, tipo, fs=SR, output="sos"), x)
def env(n, a, d, forma=4.0):
    e = np.exp(-forma * np.arange(n) / (d * SR)); k = max(1, int(a * SR)); e[:k] *= np.linspace(0, 1, k); return e
def serra(f, d, vozes=5, desafino=0.006):
    t = t_(d); out = np.zeros_like(t)
    for i in range(vozes):
        ff = f * (1 + desafino * (i - vozes // 2) / max(1, vozes // 2)); out += 2 * ((t * ff + R.random()) % 1) - 1
    return out / vozes
def soma(alvo, x, ini, g=1.0, pan=0.0):
    i = int(ini * SR)
    if i >= alvo.shape[0]: return
    x = x[: alvo.shape[0] - i]
    alvo[i:i + len(x), 0] += x * g * np.sqrt((1 - pan) / 2) * 1.414; alvo[i:i + len(x), 1] += x * g * np.sqrt((1 + pan) / 2) * 1.414
def sala(x, seg=1.8, corte=5200):
    n = int(seg * SR); out = np.zeros_like(x)
    for c in range(2):
        ir = filtro(R.standard_normal(n) * np.exp(-5.5 * np.arange(n) / n), "low", corte); ir /= np.sqrt(np.sum(ir ** 2))
        out[:, c] = fftconvolve(x[:, c], ir)[: len(x)]
    return out


def bumbo():
    t = t_(0.42); f = 46 + 120 * np.exp(-t * 34); return np.tanh(1.9 * np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 8.5)) + filtro(R.standard_normal(len(t)), "high", 3000) * np.exp(-t * 260) * 0.25
def palma():
    t = t_(0.3); x = filtro(R.standard_normal(len(t)), "bandpass", [900, 5200]); e = sum(np.where(t >= d, np.exp(-(t - d) * 90), 0) for d in (0, .011, .022)) + np.exp(-t * 17) * 0.55; return x * e * 0.6
def chimbal(ab=False):
    t = t_(0.24 if ab else 0.06); return filtro(R.standard_normal(len(t)), "high", 7800) * np.exp(-t * (18 if ab else 75))
def subida(d):
    t = t_(d); x = R.standard_normal(len(t)); out = np.zeros_like(x); passo = 2048
    for i in range(0, len(x), passo):  # filtro que abre
        k = i / len(x); f = 300 * (28 ** k); seg = x[max(0, i - 512): i + passo]
        out[i:i + passo] = filtro(seg, "bandpass", [f, min(f * 2.2, 20000)])[-len(x[i:i + passo]):]
    tom = np.sin(2 * np.pi * np.cumsum(110 * 2 ** (2 * t / d)) / SR) * 0.18
    return (out * 0.8 + tom) * (t / d) ** 2.2
def impacto():
    t = t_(2.4); g = np.sin(2 * np.pi * np.cumsum(34 + 60 * np.exp(-t * 9)) / SR) * np.exp(-t * 2.4); n = filtro(R.standard_normal(len(t)), "low", 1400) * np.exp(-t * 6) * 0.6
    return np.tanh((g + n) * 1.5)
def pluck(m, d=0.34, brilho=2600):
    x = serra(hz(m), d, 3, .004); n = len(x); return filtro(x, "low", brilho) * env(n, .003, d, 5.5)


def musica(plano, destino):
    bpm, dur, tom = plano.get("bpm", 120), plano["duracao"], plano.get("tom", 57)
    b = 60 / bpm; N = int((dur + 0.001) * SR)
    sec = sorted(plano["secoes"], key=lambda s: s["inicio"])
    energia = lambda s: next(x["energia"] for x in reversed(sec) if x["inicio"] <= s + 1e-6)
    bat, som, pad, arp = (np.zeros((N, 2)) for _ in range(4))
    duck = np.ones(N)
    # vi–IV–I–V no tom menor: tensão no começo, abertura depois
    prog = [(0, (0, 3, 7, 10)), (-4, (0, 4, 7, 11)), (3, (0, 4, 7, 9)), (-2, (0, 4, 7, 9))]
    animado = plano.get("clima") == "animado"
    # Animado: tom maior, I–V–vi–IV, baixo no contratempo e acordes curtos. Clima de anúncio, não de suspense.
    if animado: tom += 3; prog = [(0, (0, 4, 7, 12)), (-5, (0, 4, 7, 12)), (-3, (0, 3, 7, 12)), (5, (0, 4, 7, 9))]
    for s in np.arange(0, dur - 1e-6, b):
        e = energia(s); beat = int(round(s / b)); comp = beat // 4
        raiz, ac = prog[comp % 4] if e >= 3 or animado else prog[0]
        if e in (3, 4):
            k = bumbo(); soma(bat, k, s, .82)
            i = int(s * SR); L = int(b * .8 * SR); curva = 1 - .62 * np.exp(-np.arange(L) / (.11 * SR)); duck[i:i + L] = np.minimum(duck[i:i + L], curva[: len(duck[i:i + L])])
            if beat % 2: soma(bat, palma(), s, .5)
            for q in range(4): soma(bat, chimbal(q == 2), s + q * b / 4, (.16, .07, .19, .08)[q] * (1.15 if e == 4 else 1), .25 if q % 2 else -.15)
        elif e in (1, 2):
            if beat % 2 == 0: soma(bat, bumbo(), s, .5)
            for q in range(2 if e == 1 else 4): soma(bat, chimbal(), s + q * b / (2 if e == 1 else 4), .07 + .03 * (e == 2), .3 * (-1) ** q)
        # baixo
        if e in (3, 4):
            for q, g in ((0, .0), (.5, .75), (.75, .55)):
                if g: x = serra(hz(tom - 24 + raiz), b * .3, 3, .003); soma(som, filtro(np.tanh(x * 1.6), "low", 520) * env(len(x), .004, b * .5, 3), s + q * b, .62 * g)
            sub = np.sin(2 * np.pi * hz(tom - 24 + raiz) * t_(b)) * env(int(b * SR), .01, b * 2, 1.2); soma(som, sub, s, .34)
        elif e in (1, 2):
            x = np.sin(2 * np.pi * hz(tom - 24) * t_(b * .9)); soma(som, x * env(len(x), .008, b, 3), s, .42)
        if animado and e in (2, 3, 4):  # acorde curto no contratempo, com brilho
            for j, n in enumerate(ac[:3]): soma(arp, pluck(tom + raiz + n, .22, 3600), s + b / 2, .2, (-.4, .4, 0)[j])
            if e >= 3 and beat % 4 == 3:
                for q in (.5, .75): soma(bat, palma(), s + q * b, .28, .3)
        # arpejo
        if e in (2, 3, 4):
            notas = [0, 2, 3, 2, 1, 3, 2, 1]
            for q in range(4 if e != 2 else 2):
                n = ac[notas[(beat * 4 + q) % 8] % 4]; oit = 12 if e == 4 and q % 2 == 0 else 0
                soma(arp, pluck(tom + raiz + n + oit, .3, 1500 if e == 2 else 3000), s + q * b / (4 if e != 2 else 2), .17 if e != 2 else .13, .45 * (-1) ** (beat + q))
        # pads: um acorde por compasso
        if beat % 4 == 0:
            d = min(4 * b + .35, dur - s)
            if d > .1:
                nota = [0, 7, 12] if e <= 1 else [0, 7, 12, 13] if e == 2 else [0, 7, *[12 + x for x in ac[1:]]]
                for j, n in enumerate(nota):
                    x = filtro(serra(hz(tom - 12 + raiz + n), d, 5, .007), "low", 700 if e <= 2 else 1500 if e < 5 else 2100)
                    m = len(x); a = min(m // 3, int(.35 * SR)); g = np.ones(m); g[:a] = np.linspace(0, 1, a); g[-a:] *= np.linspace(1, 0, a)
                    soma(pad, x * g, s, .075 if e < 5 else .12, (-.5, .5, -.25, .25, 0)[j % 5])
    for a, prox in zip(sec, sec[1:] + [None]):
        if prox and prox["energia"] in (3, 4, 6) and a["energia"] in (1, 2, 5):
            d = min(2.0, prox["inicio"] - a["inicio"]); soma(bat, subida(d), prox["inicio"] - d, .34)
        if a["energia"] in (3, 6) and a["inicio"] > 0: soma(bat, impacto(), a["inicio"], .6 if a["energia"] == 3 else .75)
        if a["energia"] == 6:  # acorde final aberto
            d = dur - a["inicio"]
            if animado: tom -= 3
            for j, n in enumerate((0, 7, 12, 16, 19, 24)):
                x = filtro(serra(hz(tom + 3 - 12 + n), d, 5, .006), "low", 2600); soma(pad, x * env(len(x), .02, d, 2.0), a["inicio"], .13, (-.5, .5, -.2, .2, .6, -.6)[j])
            for j, n in enumerate((12, 16, 19, 24, 28)): soma(arp, pluck(tom + 3 + n, .9, 4200), a["inicio"] + j * b / 4, .15, (-.5, .5, -.2, .2, 0)[j])
    eco = np.zeros_like(arp); D = int(b * .75 * SR)
    for i in range(1, 5):
        if D * i < N: eco[D * i:, i % 2] += arp[: N - D * i].mean(1) * .42 ** i
    d2 = duck[:, None]
    mix = bat + som * d2 + (pad + sala(pad, 2.4) * .3) * d2 + (arp + eco + sala(arp, 1.6) * .22) * (0.4 + .6 * d2) + sala(bat, .7) * .06
    mix = np.stack([filtro(mix[:, c], "high", 28) for c in (0, 1)], 1)
    f = int(.35 * SR); mix[-f:] *= np.linspace(1, 0, f)[:, None] ** 1.3
    mix = np.tanh(mix / np.max(np.abs(mix)) * 1.5); sf.write(destino, mix / np.max(np.abs(mix)) * .82, SR, subtype="PCM_16")


def efeitos(pasta):
    pasta = Path(pasta); pasta.mkdir(parents=True, exist_ok=True)
    def grava(nome, x, g=.8, reverb=.2):
        st = np.zeros((len(x) + int(.6 * SR), 2)); soma(st, x, 0); st = st + sala(st, .9) * reverb; sf.write(pasta / f"{nome}.wav", st / np.max(np.abs(st)) * g, SR, subtype="PCM_16")
    t = t_(.55); x = R.standard_normal(len(t)); k = np.sin(np.pi * t / .55)
    lo, hi = filtro(x, "bandpass", [250, 900]), filtro(x, "bandpass", [900, 4200]); grava("vento", (lo * (1 - t / .55) + hi * (t / .55)) * k ** 2, .55)
    t = t_(.5); grava("aviso", sum(np.where(t >= d, np.sin(2 * np.pi * f * (t - d)) * np.exp(-(t - d) * 13), 0) for d, f in ((0, 987.8), (.11, 1318.5))), .6, .3)
    t = t_(.07); grava("toque", np.sin(2 * np.pi * (900 - 5200 * t) * t) * np.exp(-t * 70) + filtro(R.standard_normal(len(t)), "high", 2500) * np.exp(-t * 260) * .4, .55, .08)
    grava("impacto", impacto(), .85, .25)
    t = t_(.16); grava("estalo", np.sin(2 * np.pi * np.cumsum(320 + 900 * t / .16) / SR) * np.exp(-t * 24), .5, .15)
    t = t_(.28); grava("erro", np.sign(np.sin(2 * np.pi * 116 * t)) * np.exp(-t * 9) * .5 + np.sin(2 * np.pi * 82 * t) * np.exp(-t * 9), .5, .15)
    # Batida: a resposta explode na tela. Confirma: pedido aceito. Subida: antes da virada. Chapa: ambiente de cozinha.
    t = t_(.75); g = np.sin(2 * np.pi * np.cumsum(44 + 170 * np.exp(-t * 30)) / SR) * np.exp(-t * 6.5); est = filtro(R.standard_normal(len(t)), "bandpass", [500, 6500]) * np.exp(-t * 34); grava("batida", np.tanh((g * 1.5 + est * .9) * 1.6), .85, .22)
    t = t_(.6); grava("confirma", sum(np.where(t >= d, np.sin(2 * np.pi * f * (t - d)) * np.exp(-(t - d) * 11), 0) for d, f in ((0, 659.3), (.08, 880), (.16, 1318.5))), .5, .3)
    grava("subida", subida(1.4), .6, .2)
    t = t_(6); ch = filtro(R.standard_normal(len(t)), "bandpass", [2600, 9000]) * .25; est = (R.random(len(t)) > .9994) * R.random(len(t)); ch += filtro(est, "bandpass", [1500, 7000]) * 3; grava("chapa", ch, .35, .1)
    t = t_(1.1); grava("brilho", sum(np.where(t >= i * .05, np.sin(2 * np.pi * hz(84 + n) * (t - i * .05)) * np.exp(-(t - i * .05) * 6), 0) for i, n in enumerate((0, 4, 7, 12, 16))), .4, .5)


if __name__ == "__main__":
    if sys.argv[1] == "musica": musica(json.loads(Path(sys.argv[2]).read_text()), sys.argv[3])
    else: efeitos(sys.argv[2])
