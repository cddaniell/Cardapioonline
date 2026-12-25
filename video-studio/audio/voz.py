#!/usr/bin/env python3
"""NEXT MENU VOICE ENGINE: narração com escolha automática do motor e da melhor tentativa.

Uso:
  .venv/bin/python voz.py roteiro.json saida/                       # 1 WAV por fala + narracao.json (usado pelo estúdio)
  .venv/bin/python voz.py --dizer "Texto" --voz nextmenu fala.wav   # uma fala avulsa, em WAV e MP3
  .venv/bin/python voz.py --adiantar briefings/*.json               # narra vários roteiros carregando o modelo uma vez só
  .venv/bin/python voz.py --listar                                  # vozes e situação de cada motor

Como funciona: prepara o texto (texto.py) → grava N tentativas no motor da voz (vozes.json) → transcreve cada uma
→ descarta as que erram palavra → fica com a de entonação mais viva → corta silêncio, equaliza, comprime e nivela.
Se o motor falhar ou nenhuma tentativa ficar clara, usa a voz de reserva e avisa.
"""
import argparse, difflib, hashlib, json, re, shutil, subprocess, sys, tempfile
from pathlib import Path
import numpy as np
import soundfile as sf
from scipy.signal import resample_poly
from legendar import norma
from narrar import ESTILOS, Kokoro, tratar, sintetizar
from texto import falavel

AQUI = Path(__file__).resolve().parent
SR = 24_000
CB = AQUI / ".venv-chatterbox/bin/python"
VOZES = json.loads((AQUI / "vozes.json").read_text())
# Emoção, obediência ao texto (cfg) e ritmo de cada estilo no Chatterbox
DIRECAO = {"publicitario": dict(emocao=1.0, cfg=0.4, ritmo=1.08), "comercial": dict(emocao=0.85, cfg=0.45, ritmo=1.05), "natural": dict(emocao=0.6, cfg=0.5, ritmo=1.0), "institucional": dict(emocao=0.5, cfg=0.5, ritmo=0.98)}
CLARA = 0.93  # fidelidade mínima (0 a 1) entre o que se ouve e o roteiro


def tem_chatterbox(v): return CB.exists() and (AQUI / "modelos/chatterbox-ptbr/t3_pt_br.safetensors").exists() and (AQUI / v["referencia"]).exists()


class Ouvido:
    """Transcreve e mede: clareza, variação de tom (semitons) e ritmo."""
    def __init__(self):
        from faster_whisper import WhisperModel
        from modelos import whisper
        self.m = WhisperModel(str(whisper()), device="cpu", compute_type="int8", cpu_threads=4)

    def nota(self, a, sr, texto):
        b = resample_poly(a, 2, 3).astype(np.float32) if sr == 24_000 else resample_poly(a, 16_000, sr).astype(np.float32)
        b = b / (np.abs(b).max() + 1e-9); segs, _ = self.m.transcribe(b, language="pt", beam_size=5, initial_prompt="NextMenu. WhatsApp, cardápio digital, Pix, PDV.")
        ouvido = " ".join(s.text.strip() for s in segs)
        # Compara os dois jeitos: como está escrito e como foi mandado falar.
        junto = lambda t: "".join(norma(p) for p in falavel(t).split())
        clara = difflib.SequenceMatcher(None, junto(texto), junto(ouvido), autojunk=False).ratio(); f = []
        for i in range(0, len(b) - 640, 160):
            q = b[i:i + 640] - b[i:i + 640].mean()
            if q.std() < 0.04: continue
            r = np.correlate(q, q, "full")[639:]; k = 40 + r[40:200].argmax()
            if r[k] > 0.6 * r[0]: f.append(12 * np.log2(16_000 / k / 100))
        f = np.array(f) if f else np.zeros(1); f = f[np.abs(f - np.median(f)) < 11]
        return dict(clareza=round(clara, 3), variacao=round(float(np.percentile(f, 95) - np.percentile(f, 5)), 1), silabas=len(re.findall(r"[aeiouáéíóúâêôãõà]+", falavel(texto).lower())), ouvido=ouvido)


def enxugar(a, sr, maximo=0.26):
    """Tira silêncio das pontas e encurta pausas longas no meio, sem cortar respiração curta."""
    passo = int(0.01 * sr); n = len(a) // passo
    if n < 5: return a
    e = np.sqrt(np.mean(a[:n * passo].reshape(n, passo) ** 2, 1)); som = np.flatnonzero(e > max(0.004, e.max() * 0.018))
    if not len(som): return a
    ini, fim = max(0, som[0] - 3), min(n, som[-1] + 9); blocos, k, lim = [], ini, int(maximo / 0.01)
    for i, j in zip(som, som[1:]):
        if j - i > lim: blocos.append(a[k * passo:(i + lim // 2) * passo]); k = j - lim // 2
    blocos.append(a[k * passo:fim * passo]); f = int(0.006 * sr); out = blocos[0].copy()
    for b in blocos[1:]:  # emenda com cruzamento curto, para não estalar
        r = np.linspace(0, 1, f); out[-f:] = out[-f:] * (1 - r) + b[:f] * r; out = np.concatenate([out, b[f:]])
    m = int(0.008 * sr); out[:m] *= np.linspace(0, 1, m); out[-m:] *= np.linspace(1, 0, m); return out


def ritmo(a, sr, k):
    """Acelera ou desacelera sem mudar o tom."""
    if abs(k - 1) < 0.01: return a
    with tempfile.TemporaryDirectory() as d:
        sf.write(f"{d}/e.wav", a, sr, subtype="FLOAT"); subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", f"{d}/e.wav", "-af", f"atempo={k:.3f}", "-c:a", "pcm_f32le", f"{d}/s.wav"], check=True); return sf.read(f"{d}/s.wav", dtype="float32")[0]


def chatterbox(falas, ouvido, tentativas):
    """falas: [{texto, voz, estilo}]. Grava rodadas até cada fala ter uma tentativa clara. Tudo fica guardado em cache."""
    guarda = AQUI / "modelos/tentativas"; guarda.mkdir(parents=True, exist_ok=True); notas = [[] for _ in falas]
    for volta in range(2):
        pedidos = []
        for i, f in enumerate(falas):
            if volta and any(n["clareza"] >= CLARA for n in notas[i]): continue
            v, d = VOZES[f["voz"]], DIRECAO[f["estilo"]]; ref = AQUI / v["referencia"]; marca = hashlib.sha1(ref.read_bytes()).hexdigest()
            for k in range(volta * tentativas, (volta + 1) * tentativas):
                p = dict(texto=falavel(f["texto"]), referencia=str(ref), emocao=round(d["emocao"] * (0.8 if volta else 1) + (k % 3 - 1) * 0.1, 2), cfg=d["cfg"], temperatura=0.8, semente=f.get("semente", 0) * 100 + k + 1)
                chave = hashlib.sha1(json.dumps({**p, "referencia": marca}, sort_keys=True).encode()).hexdigest()[:16]; pedidos.append((i, {**p, "saida": str(guarda / f"{chave}.wav")}))
        faltam = list({p["saida"]: p for _, p in pedidos if not Path(p["saida"]).exists()}.values())
        if faltam:
            faltam.sort(key=lambda p: p["referencia"])
            with tempfile.NamedTemporaryFile("w", suffix=".json") as arq:
                json.dump(faltam, arq); arq.flush(); r = subprocess.run([str(CB), str(AQUI / "motor_chatterbox.py"), arq.name], capture_output=True, text=True)
            if r.returncode: raise RuntimeError((r.stderr or r.stdout)[-600:])
        for i, p in pedidos:
            nota = Path(p["saida"]).with_suffix(".json"); a, sr = sf.read(p["saida"], dtype="float32"); a = enxugar(a, sr)
            if not nota.exists(): nota.write_text(json.dumps(ouvido.nota(a, sr, falas[i]["texto"]), ensure_ascii=False))
            n = json.loads(nota.read_text()); notas[i].append({**n, "arquivo": p["saida"], "ritmo": n["silabas"] / (len(a) / sr)})
    saida = []
    for f, ns in zip(falas, notas):
        claras = [n for n in ns if n["clareza"] >= CLARA]
        if not claras: saida.append(None); print(f"  sem tentativa clara: {f['texto'][:50]} | melhor: {max(ns, key=lambda n: n['clareza'])['ouvido']}", file=sys.stderr); continue
        # Clareza pesa primeiro; entre as claras, vence a entonação mais viva num ritmo de anúncio (sem arrastar).
        melhor = max(claras, key=lambda n: n["variacao"] + 60 * (n["clareza"] - CLARA) - 2.5 * max(0, 5.0 - n["ritmo"]) - 2.5 * max(0, n["ritmo"] - 8.5) - max(0, n["variacao"] - 17) * 2); a, sr = sf.read(melhor["arquivo"], dtype="float32"); saida.append((enxugar(a, sr), melhor))
    return saida


class Piper:
    def __init__(self):
        import onnxruntime as ort
        from modelos import faber
        from phonemizer.backend import EspeakBackend
        cfg, mod = faber(); self.c = json.loads(Path(cfg).read_text()); self.s = ort.InferenceSession(str(mod), providers=["CPUExecutionProvider"])
        import espeakng_loader
        from phonemizer.backend.espeak.wrapper import EspeakWrapper
        EspeakWrapper.set_library(espeakng_loader.get_library_path()); EspeakWrapper.set_data_path(espeakng_loader.get_data_path())
        self.e = EspeakBackend("pt-br", preserve_punctuation=True, with_stress=True, language_switch="remove-flags")

    def falar(self, texto, vel=1.0):
        import unicodedata
        m, i, ped = self.c["phoneme_id_map"], self.c["inference"], []
        for frase in re.split(r"(?<=[.!?])\s+", falavel(texto)):
            ids = [m["^"][0], m["_"][0]]
            for p in unicodedata.normalize("NFD", self.e.phonemize([frase])[0].strip()):
                if p in m: ids += [*m[p], m["_"][0]]
            a = self.s.run(None, {"input": np.array([ids + m["$"]], np.int64), "input_lengths": np.array([len(ids) + 1], np.int64), "scales": np.array([i["noise_scale"], 1 / vel, i["noise_w"]], np.float32)})[0].squeeze(); ped += [a, np.zeros(int(0.12 * 22050), np.float32)]
        return resample_poly(np.concatenate(ped), SR, 22050, window=("kaiser", 5.0)).astype(np.float32)


def narrar(falas, voz, estilo, tentativas=2):
    """Separa os trechos entre [pausa x], narra cada um e emenda com o silêncio pedido."""
    mapa, soltas = [], []
    for f in falas:
        partes = [""] if f.get("arquivo") else [p.strip() if i % 2 == 0 else float(p) for i, p in enumerate(re.split(r"\[pausa ([\d.]+)\]", f["texto"]))]; itens = []
        for p in partes:
            if isinstance(p, float): itens.append(p)
            elif p or f.get("arquivo"): itens.append(len(soltas)); soltas.append(f if f.get("arquivo") else {**f, "texto": p})
        mapa.append(itens)
    prontas = _narrar(soltas, voz, estilo, tentativas); return [(np.concatenate([np.zeros(int(x * SR), np.float32) if isinstance(x, float) else prontas[x][0] for x in m]), prontas[next(x for x in m if isinstance(x, int))][1]) for m in mapa]


def _narrar(falas, voz, estilo, tentativas):
    """Devolve [(audio 24 kHz tratado, informações)] na ordem das falas."""
    pend = [dict(f, voz=f.get("voz") or voz, estilo=f.get("estilo") or estilo) for f in falas]; out = [None] * len(pend); ouvido = piper = kok = None
    cb = [i for i, f in enumerate(pend) if not f.get("arquivo") and VOZES[f["voz"]]["motor"] == "chatterbox" and tem_chatterbox(VOZES[f["voz"]])]
    if cb:
        ouvido = Ouvido()
        try:
            for i, r in zip(cb, chatterbox([pend[i] for i in cb], ouvido, tentativas)):
                if r: f = pend[i]; e = ESTILOS[f["estilo"]]; a = ritmo(r[0], SR, DIRECAO[f["estilo"]]["ritmo"] * (f.get("velocidade") or 1)); out[i] = (tratar(a, SR, 1.5, e["razao"], (f.get("intensidade") or 0)), dict(motor="chatterbox", voz=f["voz"], clareza=r[1]["clareza"], variacao=r[1]["variacao"]))
        except (RuntimeError, OSError) as x: print(f"  Chatterbox falhou, usando a reserva: {x}", file=sys.stderr)
    for i, f in enumerate(pend):
        if out[i]: continue
        v = f["voz"]; fila = [v] if f.get("arquivo") or VOZES[v]["motor"] != "chatterbox" else VOZES[v]["reserva"]
        for nome in fila:
            try:
                if VOZES[nome]["motor"] == "piper" and not f.get("arquivo"):
                    piper = piper or Piper(); a = tratar(enxugar(piper.falar(f["texto"], (f.get("velocidade") or 1) * DIRECAO[f["estilo"]]["ritmo"]), SR), SR, 2.0, ESTILOS[f["estilo"]]["razao"], (f.get("intensidade") or 0)); out[i] = (a, dict(motor="piper", voz=nome)); break
                kok = kok or Kokoro(); g = {**f, "voz": nome if VOZES[nome]["motor"] == "kokoro" else "alex", "velocidade": (f.get("velocidade") or 1) * ESTILOS[f["estilo"]]["velocidade"]}
                a, ps, _ = sintetizar(kok, {k: x for k, x in g.items() if x is not None}, dict(voz=nome, estilo=estilo)); out[i] = (a, dict(motor="gravação" if f.get("arquivo") else "kokoro", voz=nome, fonemas=ps)); break
            except Exception as x: print(f"  {nome} falhou: {x}", file=sys.stderr)
        if not out[i]: sys.exit(f"Nenhum motor conseguiu narrar: {f['texto']}")
    return out


def gravar(a, destino, mp3=False):
    a48 = resample_poly(a, 2, 1).astype(np.float32); pico = np.abs(a48).max(); a48 = a48 * min(1, 0.89 / pico); sf.write(destino, a48, 48_000, subtype="PCM_16")
    if mp3: subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(destino), "-af", "loudnorm=I=-16:TP=-1.5", "-ar", "48000", "-b:a", "192k", str(Path(destino).with_suffix(".mp3"))], check=True)
    return round(len(a48) / 48_000, 3)


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("entrada", nargs="?"); p.add_argument("saida", nargs="?"); p.add_argument("--dizer"); p.add_argument("--adiantar", nargs="+"); p.add_argument("--voz", default="nextmenu", choices=VOZES); p.add_argument("--estilo", default="comercial", choices=DIRECAO); p.add_argument("--tentativas", type=int, default=2); p.add_argument("--listar", action="store_true")
    a = p.parse_args()
    if a.listar:
        for k, v in VOZES.items(): print(f"{k:<14} {v['genero']:<10} {v['motor']:<11} {'pronta' if v['motor'] != 'chatterbox' or tem_chatterbox(v) else 'falta instalar (instalar.sh --voz)'} | {'aprovada' if v['aprovada'] else 'aguardando aprovação'} | {v['licenca']}")
        return
    if a.adiantar:
        falas = [dict(texto=t.strip(), voz=c.get("voz") or b.get("voz", "nextmenu"), estilo=c.get("estilo") or b.get("estilo", "comercial")) for b in (json.loads(Path(x).read_text()) for x in a.adiantar) for c in b["cenas"] if c.get("fala") and not c.get("arquivo") for t in re.split(r"\[pausa [\d.]+\]", c["fala"]) if t.strip()]
        falas = [f for f in falas if VOZES[f["voz"]]["motor"] == "chatterbox" and tem_chatterbox(VOZES[f["voz"]])]; prontas = chatterbox(falas, Ouvido(), a.tentativas)
        for f, r in zip(falas, prontas): print(f"{'ok   ' if r else 'FALTA'} {r[1]['clareza'] if r else '-'} {r[1]['variacao'] if r else '-'} {f['texto']}{' | ouvido: ' + r[1]['ouvido'] if r and r[1]['clareza'] < 1 else ''}")
        return
    if a.dizer:
        destino = Path(a.saida or a.entrada or "fala.wav"); [(som, info)] = narrar([{"texto": a.dizer}], a.voz, a.estilo, a.tentativas); print(gravar(som, destino, True), "s", info); return
    if not a.entrada or not a.saida: p.error("informe o roteiro e a pasta de saída")
    d, saida = json.loads(Path(a.entrada).read_text()), Path(a.saida); saida.mkdir(parents=True, exist_ok=True); voz, estilo = d.get("voz", "nextmenu"), d.get("estilo", "comercial"); falas = []
    for f, (som, info) in zip(d["falas"], narrar(d["falas"], voz, estilo, d.get("tentativas", a.tentativas))):
        dur = gravar(som, saida / f"{f['id']}.wav"); falas.append({**f, "wav": f"{f['id']}.wav", "duracao": dur, "direcao": info}); print(f"{f['id']:<10} {dur:5.2f}s {info}")
    (saida / "narracao.json").write_text(json.dumps({"voz": voz, "estilo": estilo, "falas": falas}, ensure_ascii=False, indent=2))


if __name__ == "__main__": main()
