#!/usr/bin/env python3
"""Narração em português do Brasil com Kokoro-82M (Apache 2.0), via ONNX, sem PyTorch.

Uso:
  .venv/bin/python narrar.py roteiro.json saida/          # gera 1 WAV por fala + narracao.json
  .venv/bin/python narrar.py --vozes saida/                # amostra de cada voz e estilo

roteiro.json: {"voz": "alex", "estilo": "comercial", "falas": [{"id": "gancho", "texto": "...", "inicio": 0.2}]}
Cada fala aceita: voz, estilo, velocidade, intensidade (dB), arquivo (WAV gravado por uma pessoa).
Pausas dentro do texto: [pausa 0.4]. Pronúncias: pronuncia.json.
"""
import argparse, json, re, sys
from pathlib import Path
import numpy as np
import soundfile as sf
from scipy.signal import butter, sosfilt, resample_poly

AQUI = Path(__file__).resolve().parent
SR = 24_000
# Só as vozes brasileiras do Kokoro. Nenhuma é clone de pessoa real.
VOZES = {"dora": "pf_dora", "alex": "pm_alex", "santa": "pm_santa"}
# velocidade, ganho de presença (dB), compressão (razão), pausa entre frases (s)
ESTILOS = {
    "comercial":     dict(velocidade=1.10, presenca=3.0, razao=3.5, pausa=0.16),
    "publicitario":  dict(velocidade=1.18, presenca=3.5, razao=4.0, pausa=0.10),
    "institucional": dict(velocidade=0.96, presenca=2.0, razao=2.5, pausa=0.34),
    "natural":       dict(velocidade=1.02, presenca=1.5, razao=2.0, pausa=0.26),
}


from modelos import kokoro as baixar


class Kokoro:
    def __init__(self):
        import onnxruntime as ort
        import espeakng_loader
        from phonemizer.backend import EspeakBackend
        from phonemizer.backend.espeak.wrapper import EspeakWrapper
        EspeakWrapper.set_library(espeakng_loader.get_library_path())
        EspeakWrapper.set_data_path(espeakng_loader.get_data_path())
        self.espeak = EspeakBackend("pt-br", preserve_punctuation=True, with_stress=True, tie="^", language_switch="remove-flags")
        self.vocab = json.loads(Path(baixar("tokenizer.json")).read_text())["model"]["vocab"]
        self.sess = ort.InferenceSession(baixar("onnx/model.onnx"), providers=["CPUExecutionProvider"])
        self.lexico = json.loads((AQUI / "pronuncia.json").read_text())
        self.estilo_voz = {}

    def fonemas(self, texto):
        # Palavras do dicionário entram direto como fonemas; o resto passa pelo espeak.
        chaves = sorted(self.lexico, key=len, reverse=True)
        partes = re.split("(" + "|".join(rf"\b{re.escape(k)}\b" for k in chaves) + ")", texto, flags=re.I) if chaves else [texto]
        mapa = {k.lower(): v for k, v in self.lexico.items()}
        out = []
        for p in partes:
            if p.lower() in mapa:
                out.append(mapa[p.lower()])
            elif p.strip():
                antes, depois = re.match(r"\s*", p).group(), re.search(r"\s*$", p).group()
                miolo = p.strip()
                ps = self.espeak.phonemize([miolo])[0].strip() if re.search(r"\w", miolo) else miolo
                ps = re.sub(r"ˈ(\S)$", r"\1", ps)  # artigo antes da marca ("a NextMenu") sem acento
                out.append((" " if antes else "") + ps + (" " if depois else ""))
        ps = "".join(out)
        # Mesmo mapeamento que o misaki usa para o Kokoro.
        for a, b in (("a^ɪ", "I"), ("a^ʊ", "W"), ("d^z", "ʣ"), ("d^ʒ", "ʤ"), ("e^ɪ", "A"), ("o^ʊ", "O"), ("ə^ʊ", "Q"), ("s^s", "S"),
                     ("t^s", "ʦ"), ("t^ʃ", "ʧ"), ("ɔ^ɪ", "Y"), ("^", ""), ("-", ""), ("\u0303", "\u0303")):
            ps = ps.replace(a, b)
        return "".join(c for c in ps if c in self.vocab).strip()

    def falar(self, texto, voz, velocidade):
        ps = self.fonemas(texto)
        ids = [self.vocab[c] for c in ps][:508]
        if voz not in self.estilo_voz:
            self.estilo_voz[voz] = np.fromfile(baixar(f"voices/{VOZES[voz]}.bin"), dtype=np.float32).reshape(-1, 1, 256)
        ref = self.estilo_voz[voz][len(ids)]
        a = self.sess.run(None, {"input_ids": np.array([[0, *ids, 0]], dtype=np.int64), "style": ref, "speed": np.array([velocidade], dtype=np.float32)})[0]
        return aparar(np.asarray(a, dtype=np.float32).squeeze()), ps


def aparar(a, limiar=0.012, folga=0.03):
    """Tira silêncio do começo e do fim."""
    forte = np.flatnonzero(np.abs(a) > limiar)
    if not len(forte): return a
    f = int(folga * SR)
    a = a[max(0, forte[0] - f): forte[-1] + int(0.09 * SR)].copy()
    n = min(len(a) // 2, int(0.008 * SR))
    a[:n] *= np.linspace(0, 1, n); a[-n:] *= np.linspace(1, 0, n)
    return a


def tratar(a, sr, presenca, razao, intensidade=0.0, ruido=False):
    """Corte de graves, redução de ruído (gravações reais), presença, compressão e nível de voz (-19 dB RMS)."""
    a = sosfilt(butter(2, 75, "highpass", fs=sr, output="sos"), a)
    if ruido:  # subtração espectral simples, com o perfil tirado dos 10% de quadros mais baixos
        from scipy.signal import stft, istft
        _, _, Z = stft(a, sr, nperseg=1024)
        mag = np.abs(Z); energia = mag.mean(0)
        piso = mag[:, energia <= np.quantile(energia, 0.1)].mean(1, keepdims=True)
        _, a2 = istft(Z * np.clip(1 - 1.4 * piso / (mag + 1e-9), 0.12, 1), sr, nperseg=1024)
        a = a2[: len(a)]
    alto = sosfilt(butter(1, [2500, 6500], "bandpass", fs=sr, output="sos"), a)
    a = a + alto * (10 ** (presenca / 20) - 1)
    corpo = sosfilt(butter(1, [110, 260], "bandpass", fs=sr, output="sos"), a)
    a = a + corpo * 0.18
    # Compressor por envelope
    k = np.exp(-1 / (0.012 * sr)); env = np.sqrt(np.maximum(sosfilt([[1 - k, 0, 0, 1, -k, 0]], a ** 2), 1e-10))
    ref = np.sqrt(np.mean(a[np.abs(a) > 0.01] ** 2)) + 1e-9
    ganho = np.minimum(1, (env / (ref * 0.7)) ** (1 / razao - 1))
    a = a * ganho
    rms = np.sqrt(np.mean(a[np.abs(a) > 0.005] ** 2)) + 1e-9
    a = a * (10 ** ((-19 + intensidade) / 20) / rms)
    return np.tanh(a * 1.05) / 1.05 if np.max(np.abs(a)) > 0.9 else a


def sintetizar(k, fala, padrao):
    est = ESTILOS[fala.get("estilo", padrao["estilo"])]
    voz = fala.get("voz", padrao["voz"])
    if fala.get("arquivo"):  # narração real, gravada pelo proprietário
        a, sr = sf.read(fala["arquivo"], dtype="float32", always_2d=True)
        a = a.mean(1)
        if sr != SR: a = resample_poly(a, SR, sr).astype(np.float32)
        return tratar(aparar(a), SR, 1.0, est["razao"], fala.get("intensidade", 0), ruido=True), "", []
    vel = fala.get("velocidade", est["velocidade"])
    pedacos, fon = [], []
    for trecho in re.split(r"(\[pausa [\d.]+\])", fala["texto"]):
        m = re.match(r"\[pausa ([\d.]+)\]", trecho)
        if m: pedacos.append(np.zeros(int(float(m[1]) * SR), np.float32)); continue
        frases = [f for f in re.split(r"(?<=[.!?])\s+", trecho.strip()) if f]
        for i, frase in enumerate(frases):
            a, ps = k.falar(frase, voz, vel)
            fon.append(ps)
            if i: pedacos.append(np.zeros(int(est["pausa"] * SR), np.float32))
            pedacos.append(a)
    a = np.concatenate(pedacos)
    return tratar(a, SR, est["presenca"], est["razao"], fala.get("intensidade", 0)), " | ".join(fon), pedacos


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("roteiro"); p.add_argument("saida", nargs="?"); p.add_argument("--vozes", action="store_true")
    args = p.parse_args()
    if args.roteiro == "--vozes" or args.vozes:
        saida = Path(args.saida or args.roteiro)
        dados = {"voz": "alex", "estilo": "comercial", "falas": [
            {"id": f"{v}-{e}", "voz": v, "estilo": e, "texto": "NextMenu. Seu cliente pede pelo celular e o pedido chega pronto no painel da loja."} for v in VOZES for e in ESTILOS]}
    else:
        if not args.saida: p.error("informe a pasta de saída")
        saida, dados = Path(args.saida), json.loads(Path(args.roteiro).read_text())
    padrao = {"voz": dados.get("voz", "alex"), "estilo": dados.get("estilo", "comercial")}
    saida.mkdir(parents=True, exist_ok=True)
    k, falas = Kokoro(), []
    for f in dados["falas"]:
        a, ps, _ = sintetizar(k, f, padrao)
        a48 = resample_poly(a, 2, 1).astype(np.float32)
        arq = saida / f"{f['id']}.wav"
        sf.write(arq, a48, 48_000, subtype="PCM_16")
        falas.append({**f, "wav": arq.name, "duracao": round(len(a48) / 48_000, 3), "fonemas": ps})
        print(f"{f['id']:<24} {len(a48)/48000:6.2f}s  {ps}")
    (saida / "narracao.json").write_text(json.dumps({**padrao, "falas": falas}, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    sys.exit(main())
