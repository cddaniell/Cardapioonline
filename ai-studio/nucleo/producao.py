"""Produção real: artes (Chromium), vídeos (estúdio NextMenu, voz oficial) e edição automática de vídeo enviado."""
import base64, json, os, pathlib, re, shutil, subprocess, urllib.error, urllib.request
from .base import DATA, ROOT, VIDEO, Aviso, contar_mes, env, novo_id
from . import marca, pecas

TELAS = {'cardapio': 'cardapio.png', 'produtos': 'cardapio-produtos.png', 'produto': 'produto.png', 'carrinho': 'cardapio-carrinho.png', 'finalizar': 'finalizar.png', 'pedido-recebido': 'pedido-recebido.png',
         'pedidos': 'cel-pedidos-novo.png', 'cozinha': 'cel-cozinha.png', 'entregas': 'cel-entregas.png', 'estoque': 'cel-estoque.png', 'financeiro': 'cel-financeiro.png', 'relatorios': 'cel-relatorios.png', 'caixa': 'cel-caixa.png', 'whatsapp': 'cel-atendimento.png'}
JANELA = {'aparelho': 'janela', 'foco': {'x': 270, 'y': 0, 'w': 660, 'h': 420}, 'focoEm': 0.35}
CLIPES = {'cliente-escolhe': {'src': 'gravacoes/cliente-pede.mp4', 'de': 1.2, 'mira': 0.46}, 'cliente-envia': {'src': 'gravacoes/cliente-envia.mp4', 'de': 0.2, 'mira': 0.4}, 'painel-pedido-novo': {'src': 'gravacoes/painel-recebe.mp4', 'de': 13.9, **JANELA},
          'cozinha': {'src': 'gravacoes/cozinha.mp4', 'de': 0.2, 'mira': 0.42}, 'entregas': {'src': 'gravacoes/entregas.mp4', 'de': 0.2, 'mira': 0.4}, 'estoque': {'src': 'gravacoes/estoque.mp4', 'de': 0.2, 'mira': 0.3},
          'financeiro': {'src': 'gravacoes/financeiro.mp4', 'de': 0.2, 'mira': 0.3}, 'relatorios': {'src': 'gravacoes/relatorios.mp4', 'de': 0.3, 'mira': 0.35}, 'clientes': {'src': 'gravacoes/clientes.mp4', 'de': 0.2, 'mira': 0.3}, 'whatsapp': {'src': 'gravacoes/robo-responde.mp4', 'de': 0.3, 'mira': 0.6}}
# Regra do proprietário (27/12/2026): cada vídeo fala com um ramo, e o próximo usa outro. Pasta das gravações, quem assiste e a loja que aparece na tela.
CATEGORIAS = {'pizzaria': ('loupizza', 'donos de pizzaria', 'Lou Pizza: pizza com tamanho, dois sabores e borda; paga com cartão', r'pizz'),
              'hamburgueria': ('hamburgueria', 'donos de hamburgueria', 'Burger Modelo: ponto da carne e bacon', r'hamb[uú]rg|burg'),
              'acaiteria': ('acaiteria', 'donos de açaíteria', 'Açaí Modelo: copo de 500 ml com leite em pó e granola', r'a[cç]a[ií]'),
              'marmitaria': ('marmitaria', 'donos de marmitaria', 'Marmita Modelo: marmita média com frango grelhado', r'marmit'),
              'cafeteria': ('cafeteria', 'donos de cafeteria e doceria', 'Café Modelo: bolo de chocolate com calda', r'cafeteria|caf[eé]\b|doceria|confeitaria')}


def escolher_categoria(tarefa, usadas=()):
    """A categoria citada no pedido vale. Sem citar, a que está há mais tempo sem vídeo. `usadas`: da mais recente para a mais antiga."""
    citadas = [c for c, x in CATEGORIAS.items() if re.search(x[3], tarefa or '', re.I)]
    if len(citadas) == 1: return citadas[0]
    usadas = list(usadas); return max(citadas or CATEGORIAS, key=lambda c: usadas.index(c) if c in usadas else len(usadas))


def direcao_categoria(c):
    _, publico, loja, _ = CATEGORIAS[c]
    return f'CATEGORIA DESTE VÍDEO: {c}. Fale só com {publico}: cite o ramo na primeira frase e use exemplos dele. As telas mostram a loja {loja}. Não cite comida de outro ramo.'


FORMATO_ARTE = '''Responda SÓ com um JSON válido, sem comentários, neste formato:
{"titulo":"nome interno curto","legenda":"legenda do Instagram, até 900 caracteres","hashtags":["#nextmenu"],"slides":[
 {"tipo":"capa","titulo":"até 45 letras, com *uma parte* em destaque","texto":"apoio opcional, até 90 letras"},
 {"tipo":"tela","titulo":"até 40 letras","texto":"até 90 letras","tela":"uma de: %s"},
 {"tipo":"lista","titulo":"até 40 letras","itens":["3 a 5 itens de até 45 letras"]},
 {"tipo":"texto","titulo":"até 60 letras","texto":"até 160 letras"},
 {"tipo":"cta","titulo":"até 45 letras","texto":"botão, até 28 letras"}]}
Regras: 1 slide para imagem única; de 5 a 7 para carrossel, começando por capa e terminando em cta; de 3 a 8 hashtags.''' % ', '.join(TELAS)
FORMATO_VIDEO = '''Responda SÓ com um JSON válido, sem comentários, neste formato:
{"titulo":"nome interno curto","capa":"até 35 letras, com *uma parte* em destaque","legenda":"legenda do Instagram, até 900 caracteres","hashtags":["#nextmenu"],"cenas":[
 {"tipo":"grito","fala":"frase falada curta","texto":"o que aparece gigante, até 32 letras, com *destaque*","modo":"pergunta ou resposta"},
 {"tipo":"tela","fala":"frase falada de até 14 palavras","titulo":"até 22 letras, com *destaque*","clipe":"um de: %s"},
 {"tipo":"marca","fala":"NextMenu! Teste grátis por 14 dias!","cta":"Teste grátis por 14 dias"}]}
Regras: de 4 a 7 cenas; comece com grito de pergunta; termine com marca (a única); no máximo 60 palavras faladas no total; números por extenso na fala, menos "14 dias"; cada tela precisa mostrar o que a fala diz.''' % ', '.join(CLIPES)


def extrair_json(texto):
    m = re.search(r'\{.*\}', texto, re.S)
    try: d = json.loads(m[0]) if m else None
    except ValueError: d = None
    if not isinstance(d, dict): raise Aviso('A resposta não veio no formato combinado (JSON).')
    return d


def _t(d, k, n, obrig=True):
    v = ' '.join(str(d.get(k) or '').split())
    if obrig and not v: raise Aviso(f'Faltou "{k}".')
    if len(v.replace('*', '')) > n: raise Aviso(f'"{k}" passou de {n} letras: {v[:60]}')
    return v


def validar_arte(d):
    s = d.get('slides')
    if not isinstance(s, list) or not 1 <= len(s) <= 10 or not all(isinstance(x, dict) for x in s): raise Aviso('São de 1 a 10 slides.')
    saida = []
    for x in s:
        t = x.get('tipo')
        if t not in ('capa', 'tela', 'lista', 'texto', 'cta'): raise Aviso(f'Tipo de slide desconhecido: {t}')
        y = {'tipo': t, 'titulo': _t(x, 'titulo', 70), 'texto': _t(x, 'texto', 190, t in ('texto', 'cta'))}
        if t == 'cta' and len(y['texto']) > 34: raise Aviso('O botão do último slide passou de 34 letras.')
        if t == 'tela':
            if x.get('tela') not in TELAS: raise Aviso(f'Tela desconhecida: {x.get("tela")}')
            y['tela'] = TELAS[x['tela']]
        if t == 'lista':
            y['itens'] = [' '.join(str(i).split()) for i in x.get('itens') or []]
            if not 2 <= len(y['itens']) <= 6 or max(map(len, y['itens'])) > 60: raise Aviso('A lista precisa de 2 a 6 itens de até 60 letras.')
        saida.append(y)
    return {'titulo': _t(d, 'titulo', 120), 'legenda': str(d.get('legenda') or '').strip(), 'hashtags': pecas.limpar_tags(d.get('hashtags')), 'slides': saida}


def rodar(args, cwd=None, tempo=900, processo=None):
    """Roda um programa local. `processo` recebe o Popen para o botão Interromper."""
    # As chaves do Studio não vão para os programas de produção.
    amb = {k: v for k, v in os.environ.items() if not re.match(r'(INSTAGRAM|WHATSAPP|OPENAI|STUDIO_SENHA|CLAUDE|ANTHROPIC)', k)}
    p = subprocess.Popen([str(a) for a in args], cwd=cwd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, encoding='utf-8', errors='replace', env=amb, start_new_session=True)
    if processo: processo(p)
    try: out, _ = p.communicate(timeout=tempo)
    except subprocess.TimeoutExpired: matar(p); p.communicate(); raise Aviso('A produção demorou demais e foi interrompida.')
    finally:
        if processo: processo(None)
    if p.returncode:
        linhas = [x.strip() for x in out.splitlines() if x.strip()]; erro = [x for x in linhas if re.match(r'(?:\w*Error|Falha|FALHA|browserType\.launch)\b', x)]
        raise Aviso('A produção falhou: ' + ((erro or linhas or [f'código {p.returncode}'])[-1])[:400])
    return out


def matar(p):
    import signal
    try: os.killpg(p.pid, signal.SIGTERM)
    except (ProcessLookupError, PermissionError): pass


def arte(d, formato='feed', fundo=None, processo=None):
    """Recebe o resultado de validar_arte. Gera um JPEG por slide e cria a peça em rascunho."""
    id = novo_id(); tmp = DATA / 'tmp' / id; tmp.mkdir(parents=True)
    try:
        (tmp / 'arte.json').write_text(json.dumps({**d, 'formato': formato, 'fundo': str(fundo) if fundo else None, 'telas': str(VIDEO / 'public/telas'), 'fontes': str(VIDEO / 'public/fontes'), 'marca': str(VIDEO / 'public/marca')}, ensure_ascii=False))
        rodar(['node', ROOT / 'arte/render.mjs', tmp], tempo=180, processo=processo)
        arqs = sorted(tmp.glob('*.jpg'))
        if len(arqs) != len(d['slides']): raise Aviso('Nem todos os slides foram gerados.')
        tipo = 'carrossel' if len(arqs) > 1 else 'story' if formato == 'story' else 'imagem'
        return pecas.criar(tipo, d['titulo'], arqs, d['legenda'], d['hashtags'], ia=bool(fundo), origem='arte', id=id)
    finally: shutil.rmtree(tmp, ignore_errors=True)


def roteiro_video(d, nome, categoria=None):
    """Converte o roteiro simples do agente no briefing completo do estúdio, com as gravações da categoria."""
    loja = CATEGORIAS[categoria][0] if categoria else ''
    def clipe(k): x = dict(CLIPES[k]); x['src'] = x['src'].replace('gravacoes/', f'gravacoes/{loja}/') if loja else x['src']; return x
    cenas, saida, palavras = d.get('cenas'), [], 0
    if not isinstance(cenas, list) or not 3 <= len(cenas) <= 9 or not all(isinstance(c, dict) for c in cenas): raise Aviso('São de 3 a 9 cenas.')
    for i, c in enumerate(cenas):
        fala = _t(c, 'fala', 160); palavras += len(fala.split()); t = c.get('tipo')
        if t == 'grito': saida.append({'tipo': 'gritos', 'fala': fala, 'legenda': 'nao', 'energia': 3, 'atraso': 0.1 if not i else 0.3, 'batidas': [{'texto': _t(c, 'texto', 40), 'modo': 'resposta' if c.get('modo') == 'resposta' else 'pergunta'}]})
        elif t == 'tela':
            if c.get('clipe') not in CLIPES: raise Aviso(f'Clipe desconhecido: {c.get("clipe")}')
            saida.append({'tipo': 'gravacao', 'fala': fala, 'energia': 4, 'atraso': 0.15, 'letreiro': 'NextMenu', 'clipes': [{**clipe(c['clipe']), 'titulo': _t(c, 'titulo', 28)}]})
        elif t == 'marca': saida.append({'tipo': 'marca', 'fala': fala, 'cta': _t(c, 'cta', 30), 'contato': '@nextmenu_web', 'energia': 6, 'legenda': 'nao', 'atraso': 0.12})
        else: raise Aviso(f'Tipo de cena desconhecido: {t}')
    if saida[-1]['tipo'] != 'marca' or sum(c['tipo'] == 'marca' for c in saida) != 1: raise Aviso('A última cena, e só ela, precisa ser a marca.')
    if palavras > 90: raise Aviso(f'Fala longa demais: {palavras} palavras (até 90).')
    titulo, legenda = _t(d, 'titulo', 120), str(d.get('legenda') or '').strip()
    if re.search('349', json.dumps(d)): raise Aviso('Preço diferente do site no roteiro.')
    return {'id': nome, 'modelo': 'campanha', 'objetivo': titulo, 'formato': 'reels', 'voz': 'nextmenu', 'estilo': 'publicitario', 'trilha': {'clima': 'animado', 'bpm': 124, 'volume': 0.3},
            'capa': {'titulo': _t(d, 'capa', 45), 'src': f'telas/{loja}-topo.png' if loja else 'telas/cardapio-produtos.png'}, 'publicacao': {'legenda': legenda, 'hashtags': pecas.limpar_tags(d.get('hashtags'))}, 'cenas': saida}


def video(d, nome, processo=None, categoria=None):
    """Narração oficial, gravações reais, trilha, legendas e conferência pelo video-studio. Sem trocar de voz se faltar cota."""
    if not (VIDEO / 'node_modules').exists(): raise Aviso('O estúdio de vídeo não está instalado (video-studio/instalar.sh).')
    b = roteiro_video(d, nome, categoria); arq = VIDEO / 'briefings' / f'{nome}.json'
    arq.write_text(json.dumps(b, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    saida = rodar(['node', '--import', 'tsx', 'scripts/produzir.ts', f'briefings/{nome}.json'], cwd=VIDEO, tempo=3600, processo=processo)
    p = pecas.importar_video(nome); falhas = re.findall(r'FALHA\s+(.+)', saida)
    return pecas.salvar(p, avisos=p['avisos'] + ['Conferência do vídeo: ' + f[:160] for f in falhas]) if falhas else p


def editar_video(origem, titulo, corte=True, texto='', processo=None):
    """Corta silêncios, põe em 9:16, legenda, marca e volume. Mantém a voz original da pessoa."""
    py = VIDEO / 'audio/.venv/bin/python'
    if not py.exists(): raise Aviso('Falta o ambiente de legendas (video-studio/instalar.sh).')
    tmp = DATA / 'tmp' / novo_id(); tmp.mkdir(parents=True)
    try:
        if texto.strip(): (tmp / 'texto.txt').write_text(texto, encoding='utf-8')
        rodar([py, ROOT / 'edicao/editar.py', origem, tmp, '--marca', VIDEO.parent / 'public/brand/nextmenu-logo-transparent.png', '--modelos', VIDEO / 'audio'] + ([] if corte else ['--sem-corte']) + (['--texto', tmp / 'texto.txt'] if texto.strip() else []), tempo=1800, processo=processo)
        r = json.loads((tmp / 'resultado.json').read_text())
        p = pecas.criar('reel', titulo, [tmp / 'video.mp4'], '', ['#nextmenu', '#cardapiodigital'], tmp / 'capa.jpg', ia=False, origem='edição')
        shutil.copy2(tmp / 'legendas.srt', pecas.pasta(p['id']) / 'legendas.srt')
        return p, r
    finally: shutil.rmtree(tmp, ignore_errors=True)


def openai_limite():
    n = int(env('OPENAI_LIMITE_MES', '50'))
    if contar_mes('openai') >= n: raise Aviso(f'Limite de {n} chamadas à OpenAI neste mês. Mude em OPENAI_LIMITE_MES.')
    contar_mes('openai', 1)


def fundo_openai(descricao):
    """Imagem de fundo pela API oficial da OpenAI (paga, opcional). Só roda quando a pessoa marca a opção."""
    if not env('OPENAI_API_KEY'): raise Aviso('A OpenAI não está conectada.')
    openai_limite()
    corpo = {'model': env('OPENAI_IMAGE_MODEL', 'gpt-image-2.5-flare'), 'prompt': f'Fotografia publicitária para fundo de post de restaurante brasileiro: {descricao[:600]}. Luz quente, fundo escuro, espaço livre no topo. Sem texto, sem letras, sem logotipos, sem pessoas.', 'size': '1024x1536', 'quality': env('OPENAI_IMAGE_QUALITY', 'medium'), 'output_format': 'jpeg', 'n': 1}
    req = urllib.request.Request(env('OPENAI_BASE_URL', 'https://api.openai.com/v1') + '/images/generations', data=json.dumps(corpo).encode(), method='POST', headers={'Authorization': 'Bearer ' + env('OPENAI_API_KEY'), 'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=180) as r: d = json.load(r)
    except urllib.error.HTTPError as e: raise Aviso(f'A OpenAI recusou a imagem (erro {e.code}). Confira crédito, modelo e chave.')
    except (urllib.error.URLError, TimeoutError): raise Aviso('Não consegui falar com a OpenAI.')
    arq = DATA / 'tmp' / f'fundo-{novo_id()}.jpg'; arq.parent.mkdir(parents=True, exist_ok=True); arq.write_bytes(base64.b64decode(d['data'][0]['b64_json'])); return arq
