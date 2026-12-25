"""Prepara o texto para ser falado: valores, números, siglas e nomes. A legenda continua com o texto original."""
import json, re
from pathlib import Path

U = "zero um dois três quatro cinco seis sete oito nove dez onze doze treze quatorze quinze dezesseis dezessete dezoito dezenove".split()
D = ",,vinte,trinta,quarenta,cinquenta,sessenta,setenta,oitenta,noventa".split(",")
C = ",cento,duzentos,trezentos,quatrocentos,quinhentos,seiscentos,setecentos,oitocentos,novecentos".split(",")


def extenso(n: int) -> str:
    if n < 20: return U[n]
    if n < 100: return D[n // 10] + (f" e {U[n % 10]}" if n % 10 else "")
    if n == 100: return "cem"
    if n < 1000: return C[n // 100] + (f" e {extenso(n % 100)}" if n % 100 else "")
    if n < 1_000_000:
        m, r = divmod(n, 1000); cab = "mil" if m == 1 else f"{extenso(m)} mil"
        return cab + ("" if not r else (" e " if r < 100 or r % 100 == 0 else " ") + extenso(r))
    raise ValueError("Número grande demais para narrar. Escreva por extenso.")


def dinheiro(m: re.Match) -> str:
    r, c = int(m[1].replace(".", "")), int(m[2] or 0)
    partes = ([f"{extenso(r)} {'real' if r == 1 else 'reais'}"] if r or not c else []) + ([f"{extenso(c)} {'centavo' if c == 1 else 'centavos'}"] if c else [])
    return " e ".join(partes)


def falavel(t: str) -> str:
    fala = json.loads((Path(__file__).parent / "pronuncia-falada.json").read_text())
    t = re.sub(r"R\$\s*(\d[\d.]*)(?:,(\d{2}))?", dinheiro, t)
    t = re.sub(r"\b(\d{1,2})h(\d{2})?\b", lambda m: extenso(int(m[1])) + " horas" + (f" e {extenso(int(m[2]))}" if m[2] and int(m[2]) else ""), t)
    t = re.sub(r"(\d+)\s*%", lambda m: extenso(int(m[1])) + " por cento", t)
    t = re.sub(r"\d{1,3}(?:\.\d{3})+|\d+", lambda m: extenso(int(m[0].replace(".", ""))), t)
    for k in sorted(fala, key=len, reverse=True): t = re.sub(rf"(?<!\w){re.escape(k)}(?!\w)", fala[k], t, flags=re.I)
    return re.sub(r"\s+", " ", t).strip()
