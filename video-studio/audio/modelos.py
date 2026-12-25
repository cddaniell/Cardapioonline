"""Baixa os modelos do Hugging Face com versão fixa e confere o SHA-256. Usa HTTPS simples (sem Xet)."""
import hashlib, os, shutil, sys, time, urllib.error, urllib.request
from pathlib import Path

PASTA = Path(__file__).resolve().parent / "modelos"
KOKORO = ("onnx-community/Kokoro-82M-v1.0-ONNX", "1939ad2a8e416c0acfeecc08a694d14ef25f2231")
WHISPER = ("Systran/faster-whisper-small", "536b0662742c02347bc0e980a01041f333bce120")


FABER = ("Trelis/piper-pt-br-faber-medium", "0ac9b61ff8e1d9c2a7eaf0e32602c16f6b491a02")
CHATTERBOX = ("ResembleAI/Chatterbox-Multilingual-pt-br", "b3952f18bc2eaa72b9bd7c17d2c4653bcad4770d")
CHATTERBOX_BASE = ("ResembleAI/chatterbox", "5bb1f6ee58e50c3b8d408bc82a6d3740c2db6e18")


def baixar(repo, rev, nome, destino):
    destino = PASTA / destino
    if destino.exists(): return destino
    destino.parent.mkdir(parents=True, exist_ok=True)
    url = f"https://huggingface.co/{repo}/resolve/{rev}/{nome}"

    class Guarda(urllib.request.HTTPRedirectHandler):
        etag = None
        def redirect_request(self, req, fp, code, msg, headers, newurl):
            Guarda.etag = Guarda.etag or headers.get("x-linked-etag")
            return super().redirect_request(req, fp, code, msg, headers, newurl)
    Guarda.etag = None
    tmp = destino.with_suffix(destino.suffix + ".parte")
    for tentativa in range(5):
        try:
            with urllib.request.build_opener(Guarda).open(url, timeout=60) as r, open(tmp, "wb") as f:
                shutil.copyfileobj(r, f, 1 << 20)
            break
        except urllib.error.HTTPError as e:  # limite de acessos: espera o tempo que o site pedir
            if e.code != 429 or tentativa == 4: raise
            espera = int(e.headers.get("retry-after") or 60)
            print(f"Hugging Face pediu para esperar {espera}s ({nome})", file=sys.stderr); time.sleep(espera)
    esperado = (Guarda.etag or "").strip('"')
    if len(esperado) == 64:
        obtido = hashlib.sha256(tmp.read_bytes()).hexdigest()
        if obtido != esperado:
            tmp.unlink(); sys.exit(f"Arquivo corrompido: {nome}")
    os.replace(tmp, destino)
    return destino


def kokoro(nome): return baixar(*KOKORO, nome, f"kokoro/{nome}")


def faber(): return baixar(*FABER, "model.onnx.json", "faber/model.onnx.json"), baixar(*FABER, "model.onnx", "faber/model.onnx")


def chatterbox():
    for n in ("t3_pt_br.safetensors", "s3gen_v3.safetensors", "grapheme_mtl_merged_expanded_v1.json"): baixar(*CHATTERBOX, n, f"chatterbox-ptbr/{n}")
    baixar(*CHATTERBOX_BASE, "ve.safetensors", "chatterbox-ptbr/ve.safetensors")


def whisper():
    for n in ("config.json", "tokenizer.json", "vocabulary.txt", "model.bin"): baixar(*WHISPER, n, f"whisper-small/{n}")
    return PASTA / "whisper-small"


if __name__ == "__main__":
    for n in ("tokenizer.json", "onnx/model.onnx", "voices/pf_dora.bin", "voices/pm_alex.bin", "voices/pm_santa.bin"): print(kokoro(n))
    print(whisper())
