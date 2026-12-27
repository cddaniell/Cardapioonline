"""Fatos da marca e conferência automática de textos. Preços vêm do código do site, não de texto solto."""
import re
from .base import BANCO, REPO, Aviso, now, novo_id


def planos():
    p = REPO / 'src/lib/monthly-pricing.ts'
    achados = re.findall(r"short: '([^']+)'.*?cents: ([\d_]+)", p.read_text(encoding='utf-8')) if p.exists() else []
    return {n: int(c.replace('_', '')) for n, c in achados} or {'Essencial': 7999, 'Pro': 14999, 'Premium': 22999}


def reais(c): return f'R$ {c // 100:,}'.replace(',', '.') + f',{c % 100:02d}'


FATOS = [
    'Preços cobrados pelo site: ' + ', '.join(f'{n} {reais(c)}' for n, c in planos().items()) + ' por mês. Se outra instrução trouxer valor diferente, use estes.',
    'Teste grátis por 14 dias. Mensalidade fixa, sem taxa por pedido, sem adesão, cancela quando quiser.',
    'O robô do WhatsApp é "atendimento automático" e exige a conta WhatsApp Business da loja na Meta. Não chame de inteligência artificial.',
    'O painel avisa de pedido novo em alguns segundos. Não diga que é instantâneo.',
    'Texto em português do Brasil, direto, com jeito de quem conhece cozinha em dia de movimento. Sem travessão. Uma chamada por peça.',
    'Instagram: @nextmenu_web. Palavra-chave padrão para comentário: CARDÁPIO.',
]


def semear():
    if BANCO.ler('config', 'memoria_iniciada'): return
    for t in reversed(FATOS[1:]): lembrar(t, 'marca')
    BANCO.gravar('config', 'memoria_iniciada', True)


def lembrar(texto, origem='você'):
    texto = ' '.join(str(texto).split())[:600]
    if not texto: raise Aviso('Escreva o que devo lembrar.')
    if any(m['texto'] == texto for m in BANCO.listar('memoria')): return
    i = novo_id(); BANCO.gravar('memoria', i, {'id': i, 'texto': texto, 'origem': origem, 'em': now()})


def memoria_texto():
    """O preço sai sempre do código, então muda sozinho quando o site mudar."""
    return '\n'.join('- ' + t for t in [FATOS[0]] + [m['texto'] for m in BANCO.listar('memoria', 60)])


def conferir(texto, hashtags=()):
    """Devolve (erros que impedem aprovar, avisos para olhar)."""
    erros, avisos, t = [], [], texto.lower()
    validos = set(planos().values())
    for r, c in re.findall(r'r\$\s*(\d{1,3}(?:\.\d{3})*|\d+)(?:,(\d{2}))?', t):
        v = int(r.replace('.', '')) * 100 + int(c or 0)
        if v not in validos and v not in {x // 100 * 100 for x in validos}: avisos.append(f'Valor {reais(v)} não é preço de plano no site. Confira.')
    if re.search(r'349(,99)?', t): erros.append('Cita R$ 349,99, mas o site cobra ' + reais(planos().get('Premium', 22999)) + ' no Premium.')
    if len(texto) > 2200: erros.append('Legenda com mais de 2.200 caracteres (limite do Instagram).')
    if len(set(hashtags) | set(re.findall(r'#\w+', texto))) > 30: erros.append('Mais de 30 hashtags (limite do Instagram).')
    if len(re.findall(r'(?<!\w)@\w', texto)) > 20: erros.append('Mais de 20 menções (limite do Instagram).')
    for padrao, msg in [(r'garant(e|imos|ia|ido)', 'Fala em garantia. Confira se é verdade.'), (r'aument\w+ (o |seu |suas |as |em )*(\d+ ?%|faturamento|vendas|lucro)', 'Promete aumento de vendas ou faturamento.'),
                        (r'\b\d[\d.]* ?(mil )?(clientes|lojas|restaurantes) (já|usam|confiam|satisfeit)', 'Cita número de clientes. Só use se for real.'), (r'intelig[êe]ncia artificial|\bia\b', 'Fala em inteligência artificial.'),
                        (r'instant[âa]ne|em tempo real|na mesma hora', 'Diz que é instantâneo. O painel leva alguns segundos.'), (r'—', 'Tem travessão. A marca não usa.')]:
        if re.search(padrao, t): avisos.append(msg)
    return erros, sorted(set(avisos))
