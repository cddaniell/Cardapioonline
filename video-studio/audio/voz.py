#!/usr/bin/env python3
"""Motor de voz da NextMenu. Existe UMA voz: a oficial, em vozes.json. Não há reserva: sem ela, a produção para e avisa.

Uso:
  .venv/bin/python voz.py roteiro.json saida/              # 1 WAV por fala + narracao.json (usado pelo estúdio)
  .venv/bin/python voz.py --dizer "Texto" fala.wav         # uma fala avulsa, em WAV e MP3
  .venv/bin/python voz.py --adiantar briefings/*.json      # narra vários roteiros gastando poucos pedidos
  .venv/bin/python voz.py --adiantar briefings/*.json --contar   # só diz quantos pedidos gastaria

O plano grátis do Google dá 10 pedidos por dia. Por isso: junta várias falas num pedido, corta o áudio por fala
(Faster Whisper acha as palavras) e guarda cada fala em narracoes/. Fala guardada nunca é pedida de novo.
Chave: variável GEMINI_API_KEY. No Claude Code na web, o segredo de rede do ambiente entra sozinho.
"""
import argparse, base64, difflib, hashlib, io, json, os, re, subprocess, sys, tempfile, time, urllib.error, urllib.request
from pathlib import Path
import numpy as np
import soundfile as sf
from scipy.signal import butter, istft, resample_poly, sosfilt, stft
from legendar import alinhar, norma
from texto import falavel

AQUI = Path(__file__).resolve().parent
SR = 24_000
GUARDA = AQUI / "narracoes"
VOZES = json.loads((AQUI / "vozes.json").read_text())
OFICIAL = next(k for k, v in VOZES.items() if v.get("oficial"))
API = "https://generativelanguage.googleapis.com/v1beta/models/{}:generateContent"
TOM = "Locutor brasileiro de comercial de varejo para Instagram: muito animado, sorridente e espontâneo, falando direto com um amigo dono de lanchonete. Perguntas com provocação, respostas com força, marca com orgulho. Ritmo ágil, fala natural, nada de leitura."
ESTILOS = {
    "publicitario": TOM, "comercial": TOM,
    "natural": "Brasileiro explicando algo a um amigo dono de lanchonete: simpático, claro e espontâneo, com sorriso na voz. Fala natural, nada de leitura.",
    "institucional": "Locutor brasileiro de filme de marca: confiante, caloroso e próximo, com orgulho. Fala natural, nada de leitura.",
}
CLARA = 0.9        # fidelidade mínima (0 a 1) entre o que se ouve e o roteiro
POR_PEDIDO = 650   # letras por pedido: mais que isso e a entonação começa a cair


def pedir(partes, modelo=None):
    """Um pedido ao Google. partes: [(texto, estilo)]. Devolve o áudio em 24 kHz."""
    v = VOZES[OFICIAL]; cab = {"Content-Type": "application/json"}
    if os.environ.get("GEMINI_API_KEY"): cab["x-goog-api-key"] = os.environ["GEMINI_API_KEY"]
    corpo = json.dumps({"contents": [{"parts": [{"text": t, "speechMetadata": {"style": ESTILOS[e]}} for t, e in partes]}],
                        "generationConfig": {"responseModalities": ["AUDIO"], "speechConfig": {"languageCode": v["idioma"], "voiceConfig": {"prebuiltVoiceConfig": {"voiceName": v["voz"]}}}}}).encode()
    for k in range(5):
        try:
            with urllib.request.urlopen(urllib.request.Request(API.format(modelo or v["modelo"]), corpo, cab), timeout=180) as r: d = json.load(r)
            try: a = base64.b64decode(d["candidates"][0]["content"]["parts"][0]["inlineData"]["data"])
            except (KeyError, IndexError): sys.exit(f"O Google não devolveu áudio: {json.dumps(d)[:300]}")
            if a[:4] == b"RIFF": som, sr = sf.read(io.BytesIO(a), dtype="float32", always_2d=True); som = som.mean(1)
            else: som, sr = np.frombuffer(a, "<i2").astype(np.float32) / 32768, SR
            return som if sr == SR else resample_poly(som, SR, sr).astype(np.float32)
        except urllib.error.HTTPError as e:
            txt = e.read().decode(errors="ignore")
            if e.code == 429 and "PerDay" in txt:
                s = re.search(r'"retryDelay":\s*"(\d+)', txt); sys.exit(f"Acabou o limite grátis de hoje da voz oficial. Libera em {int(s[1]) / 3600:.0f} h." if s else "Acabou o limite grátis de hoje da voz oficial. Tente amanhã.")
            if e.code in (429, 500, 503) and k < 4: print(f"  Google ocupado ({e.code}), tentando de novo", file=sys.stderr); time.sleep(10 * (k + 1)); continue
            sys.exit(f"Chave do Google ausente ou recusada (cabeçalho x-goog-api-key): {txt[:200]}" if e.code in (400, 401, 403) and "key" in txt.lower() else f"Erro {e.code} do Google: {txt[:300]}")
        except (urllib.error.URLError, TimeoutError) as e:
            if k == 4: sys.exit(f"Sem conexão com o Google: {e}")
            time.sleep(10)


class Ouvido:
    """Transcreve, acha as palavras no tempo e dá nota de clareza."""
    def __init__(self):
        from faster_whisper import WhisperModel
        from modelos import whisper
        self.m = WhisperModel(str(whisper()), device="cpu", compute_type="int8", cpu_threads=4)

    def palavras(self, a):
        b = resample_poly(a, 2, 3).astype(np.float32); segs, _ = self.m.transcribe(b, language="pt", word_timestamps=True, beam_size=5, condition_on_previous_text=False, initial_prompt="NextMenu. WhatsApp, cardápio digital, Pix, PDV.")
        return [{"p": w.word.strip(), "i": w.start, "f": w.end} for s in segs for w in s.words]

    def nota(self, a, texto):
        ouvido = " ".join(w["p"] for w in self.palavras(a)); junto = lambda t: "".join(norma(p) for p in falavel(t).split())
        return dict(clareza=round(difflib.SequenceMatcher(None, junto(texto), junto(ouvido), autojunk=False).ratio(), 3), ouvido=ouvido)


def separar(a, textos, ouvido):
    """Corta o áudio de um pedido em uma parte por texto, no ponto mais silencioso entre a última e a primeira palavra."""
    if len(textos) == 1: return [a]
    pal = [t.split() for t in textos]; tempos = alinhar([p for ps in pal for p in ps], ouvido.palavras(a), len(a) / SR); passo = SR // 100
    e = np.array([np.mean(a[i:i + passo] ** 2) for i in range(0, len(a) - passo, passo)]); e = np.convolve(e, np.ones(9) / 9, "same"); cortes, k = [0], 0
    for ps in pal[:-1]:
        k += len(ps); ini = max(cortes[-1] // passo + 20, int((tempos[k - 1]["f"] - 0.3) * 100)); fim = min(len(e), max(ini + 5, int((tempos[k]["i"] + 0.3) * 100))); cortes.append((ini + int(e[ini:fim].argmin())) * passo if fim > ini else ini * passo)
    return [a[i:j] for i, j in zip(cortes, [*cortes[1:], len(a)])]


def enxugar(a, sr=SR, maximo=0.30):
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


def ritmo(a, k):
    """Acelera ou desacelera sem mudar o tom."""
    if abs(k - 1) < 0.01: return a
    with tempfile.TemporaryDirectory() as d:
        sf.write(f"{d}/e.wav", a, SR, subtype="FLOAT"); subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", f"{d}/e.wav", "-af", f"atempo={k:.3f}", "-c:a", "pcm_f32le", f"{d}/s.wav"], check=True); return sf.read(f"{d}/s.wav", dtype="float32")[0]


def nivelar(a, db=0.0):
    """Só volume (-19 dB RMS). A voz oficial foi aprovada sem equalização nem compressão: não acrescente."""
    return a * (10 ** ((-19 + db) / 20) / (np.sqrt(np.mean(a[np.abs(a) > 0.005] ** 2)) + 1e-9))


def limpar(a, sr):
    """Gravação feita por uma pessoa: corta grave e reduz o ruído de fundo."""
    a = resample_poly(a, SR, sr).astype(np.float32) if sr != SR else a; a = sosfilt(butter(2, 75, "highpass", fs=SR, output="sos"), a)
    Z = stft(a, SR, nperseg=1024)[2]; mag = np.abs(Z); en = mag.mean(0); piso = mag[:, en <= np.quantile(en, 0.1)].mean(1, keepdims=True)
    return istft(Z * np.clip(1 - 1.4 * piso / (mag + 1e-9), 0.12, 1), SR, nperseg=1024)[1][:len(a)].astype(np.float32)


def arquivo(texto, estilo):
    v = VOZES[OFICIAL]; return GUARDA / f"{hashlib.sha1(json.dumps([falavel(texto), ESTILOS[estilo], v['voz'], v['modelo']], ensure_ascii=False).encode()).hexdigest()[:14]}.flac"


def lotes(itens):
    out, n = [], POR_PEDIDO + 1
    for t, e in itens:
        if n + len(t) > POR_PEDIDO: out.append([]); n = 0
        out[-1].append((t, e)); n += len(t)
    return out


def garantir(itens, refazer=True):
    """Deixa em narracoes/ toda fala [(texto, estilo)] que ainda falta. Fala pouco clara é pedida mais uma vez."""
    GUARDA.mkdir(exist_ok=True); faltam = [x for x in dict.fromkeys(itens) if not arquivo(*x).exists()]
    if not faltam: return
    ouvido = Ouvido()
    for volta in range(2 if refazer else 1):
        ruins = []
        for lote in lotes(faltam):
            print(f"  pedindo {len(lote)} falas à voz oficial", flush=True)
            for (t, e), a in zip(lote, separar(pedir([(falavel(t), e) for t, e in lote]), [falavel(t) for t, _ in lote], ouvido)):
                a = enxugar(a); n = ouvido.nota(a, t); alvo = arquivo(t, e); antes = json.loads(alvo.with_suffix(".json").read_text()) if alvo.exists() else None
                if not antes or n["clareza"] > antes["clareza"]: sf.write(alvo, a, SR, subtype="PCM_16"); alvo.with_suffix(".json").write_text(json.dumps({"texto": t, "estilo": e, **n}, ensure_ascii=False, indent=1) + "\n")
                if n["clareza"] < CLARA: ruins.append((t, e)); print(f"  pouco clara ({n['clareza']}): {t} | ouvido: {n['ouvido']}", file=sys.stderr)
        faltam = ruins
        if not faltam: break


def trechos(texto): return [p.strip() if i % 2 == 0 else float(p) for i, p in enumerate(re.split(r"\[pausa ([\d.]+)\]", texto))]


def narrar(falas, estilo):
    """Devolve [(áudio 24 kHz, informações)] na ordem das falas. [pausa x] vira silêncio exato."""
    garantir([(p, f.get("estilo") or estilo) for f in falas if not f.get("arquivo") for p in trechos(f["texto"]) if isinstance(p, str) and p]); out = []
    for f in falas:
        db, vel = f.get("intensidade") or 0, f.get("velocidade") or 1
        if f.get("arquivo"): a, sr = sf.read(f["arquivo"], dtype="float32", always_2d=True); out.append((nivelar(enxugar(limpar(a.mean(1), sr)), db), dict(motor="gravação"))); continue
        ps = []; claras = []
        for p in trechos(f["texto"]):
            if isinstance(p, float): ps.append(np.zeros(int(p * SR), np.float32))
            elif p: alvo = arquivo(p, f.get("estilo") or estilo); ps.append(nivelar(ritmo(sf.read(alvo, dtype="float32")[0], vel), db)); claras.append(json.loads(alvo.with_suffix(".json").read_text())["clareza"])
        out.append((np.concatenate(ps), dict(motor="google", voz=OFICIAL, clareza=min(claras))))
    return out


def gravar(a, destino, mp3=False):
    a48 = resample_poly(a, 2, 1).astype(np.float32); a48 *= min(1, 0.89 / np.abs(a48).max()); sf.write(destino, a48, 48_000, subtype="PCM_16")
    if mp3: subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(destino), "-af", "loudnorm=I=-16:TP=-1.5", "-ar", "48000", "-b:a", "192k", str(Path(destino).with_suffix(".mp3"))], check=True)
    return round(len(a48) / 48_000, 3)


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("entrada", nargs="?"); p.add_argument("saida", nargs="?"); p.add_argument("--dizer"); p.add_argument("--adiantar", nargs="+"); p.add_argument("--contar", action="store_true"); p.add_argument("--estilo", default="publicitario", choices=ESTILOS)
    a = p.parse_args()
    if a.adiantar:
        itens = [(t, c.get("estilo") or b.get("estilo", "comercial")) for b in (json.loads(Path(x).read_text()) for x in a.adiantar) for c in b["cenas"] if c.get("fala") and not c.get("arquivo") for t in trechos(c["fala"]) if isinstance(t, str) and t]
        if a.contar: f = [x for x in dict.fromkeys(itens) if not arquivo(*x).exists()]; print(f"{len(f)} falas novas, {len(lotes(f))} pedidos (limite grátis: 10 por dia)"); return
        garantir(itens); print("Todas as falas estão guardadas."); return
    if a.dizer:
        destino = Path(a.saida or a.entrada or "fala.wav"); [(som, info)] = narrar([{"texto": a.dizer}], a.estilo); print(gravar(som, destino, True), "s", info); return
    if not a.entrada or not a.saida: p.error("informe o roteiro e a pasta de saída")
    d, saida = json.loads(Path(a.entrada).read_text()), Path(a.saida); saida.mkdir(parents=True, exist_ok=True); estilo = d.get("estilo", "comercial"); falas = []
    for f, (som, info) in zip(d["falas"], narrar(d["falas"], estilo)):
        dur = gravar(som, saida / f"{f['id']}.wav"); falas.append({**f, "wav": f"{f['id']}.wav", "duracao": dur, "direcao": info}); print(f"{f['id']:<10} {dur:5.2f}s {info}")
    (saida / "narracao.json").write_text(json.dumps({"voz": OFICIAL, "estilo": estilo, "falas": falas}, ensure_ascii=False, indent=2))


if __name__ == "__main__": main()
