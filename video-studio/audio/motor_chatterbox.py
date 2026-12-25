#!/usr/bin/env python3
"""Motor Chatterbox pt-BR (MIT), em ambiente próprio (.venv-chatterbox). Recebe pedidos em JSON e grava WAV de 24 kHz.

Uso: .venv-chatterbox/bin/python motor_chatterbox.py pedidos.json
pedidos.json: [{"texto", "referencia" (WAV da voz aprovada), "saida", "emocao", "cfg", "temperatura", "semente"}]
"""
import json, os, sys, time, warnings
from pathlib import Path
warnings.filterwarnings("ignore"); os.environ.update(HF_HUB_OFFLINE="1", OMP_WAIT_POLICY="PASSIVE", KMP_BLOCKTIME="0")  # nada é baixado aqui: só usa modelos/chatterbox-ptbr
sys.modules["spacy_pkuseg"] = None  # só serve para chinês; sem isto ele baixa um dicionário da internet
import logging; logging.disable(logging.WARNING)
import numpy as np
import soundfile as sf
import torch
from safetensors.torch import load_file
from chatterbox.mtl_tts import ChatterboxMultilingualTTS
from chatterbox.models.s3gen import S3Gen
from chatterbox.models.t3 import T3
from chatterbox.models.t3.modules.t3_config import T3Config
from chatterbox.models.tokenizers import MTLTokenizer
from chatterbox.models.voice_encoder import VoiceEncoder

PASTA = Path(__file__).resolve().parent / "modelos/chatterbox-ptbr"


def carregar():
    ve = VoiceEncoder(); ve.load_state_dict(load_file(PASTA / "ve.safetensors")); ve.eval()
    t3 = T3(T3Config.multilingual()); t3.load_state_dict(load_file(PASTA / "t3_pt_br.safetensors")); t3.eval()
    s3 = S3Gen(); falta = s3.load_state_dict(load_file(PASTA / "s3gen_v3.safetensors"), strict=False)
    if any("num_batches" not in k and "window" not in k and "mel" not in k for k in falta.missing_keys): sys.exit(f"Modelo incompleto: {falta.missing_keys[:5]}")
    s3.eval()
    return ChatterboxMultilingualTTS(t3, s3, ve, MTLTokenizer(str(PASTA / "grapheme_mtl_merged_expanded_v1.json")), "cpu")


def main():
    trava = open(PASTA / ".trava", "w")
    try:
        import fcntl; fcntl.flock(trava, fcntl.LOCK_EX)  # dois processos juntos ficam dezenas de vezes mais lentos: espera a vez
    except ImportError: pass
    torch.set_num_threads(max(1, min(8, os.cpu_count() or 4))); m, atual = carregar(), None
    for p in json.loads(Path(sys.argv[1]).read_text()):
        t0 = time.time()
        if p["referencia"] != atual: m.prepare_conditionals(p["referencia"], exaggeration=p.get("emocao", 0.6)); atual = p["referencia"]
        s = p.get("semente", 1); tmp = Path(p["saida"]).with_suffix(".parte.wav"); torch.manual_seed(s); np.random.seed(s)
        a = m.generate(p["texto"], "pt", exaggeration=p.get("emocao", 0.6), cfg_weight=p.get("cfg", 0.5), temperature=p.get("temperatura", 0.8)).squeeze().numpy()
        sf.write(tmp, a, m.sr, subtype="FLOAT"); os.replace(tmp, p["saida"]); print(f"{Path(p['saida']).name} {len(a) / m.sr:.1f}s em {time.time() - t0:.0f}s", flush=True)


if __name__ == "__main__": main()
