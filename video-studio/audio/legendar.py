#!/usr/bin/env python3
"""Legendas sincronizadas palavra por palavra (Faster Whisper) usando o texto do roteiro como verdade.

Uso: .venv/bin/python legendar.py pasta_da_narracao/
Lê narracao.json, grava "palavras" em cada fala e uma nota de fidelidade (0 a 1) entre o que foi falado e o roteiro.
"""
import difflib, json, re, sys, unicodedata
from pathlib import Path
import numpy as np
import soundfile as sf
from scipy.signal import resample_poly


NUMEROS = {"quatorze": "14", "catorze": "14", "quinze": "15", "trinta": "30", "sessenta": "60"}


def norma(p):
    p = unicodedata.normalize("NFD", p.lower())
    p = re.sub(r"[^a-z0-9]", "", "".join(c for c in p if unicodedata.category(c) != "Mn"))
    return NUMEROS.get(p, p)


def alinhar(roteiro, ouvidas, dur):
    """Tempo de cada palavra do roteiro. Palavras que o Whisper escreveu diferente são interpoladas."""
    a, b = [norma(p) for p in roteiro], [norma(w["p"]) for w in ouvidas]
    tempos = [None] * len(a)
    for op, i1, i2, j1, j2 in difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes():
        if op == "equal":
            for k in range(i2 - i1): tempos[i1 + k] = (ouvidas[j1 + k]["i"], ouvidas[j1 + k]["f"])
        elif op == "replace":  # divide o trecho pelo tamanho das palavras
            ini, fim = ouvidas[j1]["i"], ouvidas[j2 - 1]["f"]
            total, t = sum(len(x) + 1 for x in a[i1:i2]), ini
            for k in range(i1, i2):
                d = (fim - ini) * (len(a[k]) + 1) / total; tempos[k] = (t, t + d); t += d
    for i in range(len(tempos)):  # faltantes: entre os vizinhos
        if tempos[i] is None:
            ant = tempos[i - 1][1] if i else 0.0
            prox = next((t[0] for t in tempos[i + 1:] if t), dur)
            n = next((k for k, t in enumerate(tempos[i:]) if t), len(tempos) - i)
            tempos[i] = (ant, ant + max(0.06, (prox - ant) / max(1, n)))
    fim = 0.0
    out = []
    for p, (i, f) in zip(roteiro, tempos):
        i = max(i, fim); f = max(f, i + 0.05); fim = f
        out.append({"p": p, "i": round(i, 3), "f": round(min(f, dur), 3)})
    return out


def main():
    from faster_whisper import WhisperModel
    from modelos import whisper
    pasta = Path(sys.argv[1]); dados = json.loads((pasta / "narracao.json").read_text())
    modelo = WhisperModel(str(whisper()), device="cpu", compute_type="int8", cpu_threads=4)
    for f in dados["falas"]:
        texto = re.sub(r"\[pausa [\d.]+\]", " ", f["texto"])
        a, sr = sf.read(pasta / f["wav"], dtype="float32", always_2d=True)
        audio = resample_poly(a.mean(1), 16_000, sr).astype(np.float32)
        segs, _ = modelo.transcribe(audio, language="pt", word_timestamps=True, beam_size=5, condition_on_previous_text=False,
                                    initial_prompt="NextMenu. WhatsApp, cardápio digital, Pix, PDV.")
        ouvidas = [{"p": w.word.strip(), "i": w.start, "f": w.end} for s in segs for w in s.words]
        roteiro = texto.split()
        f["palavras"] = alinhar(roteiro, ouvidas, f["duracao"])
        f["ouvido"] = " ".join(w["p"] for w in ouvidas)
        f["fidelidade"] = round(difflib.SequenceMatcher(None, "".join(map(norma, roteiro)), "".join(norma(w["p"]) for w in ouvidas)).ratio(), 3)
        print(f"{f['id']:<20} fidelidade {f['fidelidade']:.2f}  {f['duracao']:5.2f}s  {f['ouvido']}")
    (pasta / "narracao.json").write_text(json.dumps(dados, ensure_ascii=False, indent=2))


if __name__ == "__main__": main()
