"""Peças de conteúdo: rascunho → aprovado → agendado → publicando → publicado. A aprovação vale só para o que foi visto."""
import hashlib, json, os, pathlib, re, shutil, subprocess, time
from .base import BANCO, LOCK, MIDIA, VIDEO, Aviso, agora, assinar, evento, novo_id, now, quando, url_publica
from . import marca

TIPOS = {'reel', 'imagem', 'carrossel', 'story'}
EDITAVEIS = {'rascunho', 'aprovado', 'agendado', 'falhou'}


def pasta(id): return MIDIA / id


def ligar(origem, destino):
    """Cópia barata: atalho no mesmo disco, senão copia."""
    destino.parent.mkdir(parents=True, exist_ok=True)
    try: os.link(origem, destino)
    except OSError: shutil.copy2(origem, destino)


def impressao(p):
    """Impressão digital de tudo o que será publicado (arquivos e textos)."""
    h = hashlib.sha256(json.dumps([p['tipo'], p['midias'], p.get('capa'), p['legenda'], p['hashtags'], p.get('ia')], ensure_ascii=False).encode())
    for m in p['midias'] + ([p['capa']] if p.get('capa') else []):
        with open(pasta(p['id']) / m, 'rb') as f: h.update(hashlib.file_digest(f, 'sha256').digest())
    return h.hexdigest()


def limpar_tags(tags):
    t = [re.sub(r'[^\w]', '', str(x)) for x in (tags.split() if isinstance(tags, str) else tags or [])]
    return list(dict.fromkeys('#' + x for x in t if x))[:40]


def legenda_final(p): return (p['legenda'].strip() + ('\n\n' + ' '.join(p['hashtags']) if p['hashtags'] else '')).strip()


def criar(tipo, titulo, arquivos, legenda='', hashtags=(), capa=None, ia=True, origem='', id=None):
    if tipo not in TIPOS: raise Aviso('Tipo de peça inválido.')
    if not arquivos: raise Aviso('A peça precisa de pelo menos um arquivo.')
    id = id or novo_id(); nomes = []
    for i, a in enumerate(arquivos, 1):
        a = pathlib.Path(a); n = f'{i:02d}{a.suffix.lower()}'; ligar(a, pasta(id) / n); nomes.append(n)
    if capa: ligar(pathlib.Path(capa), pasta(id) / 'capa.jpg')
    p = {'id': id, 'tipo': tipo, 'titulo': str(titulo)[:120], 'midias': nomes, 'capa': 'capa.jpg' if capa else None, 'legenda': str(legenda), 'hashtags': limpar_tags(hashtags),
         'ia': bool(ia), 'origem': origem, 'status': 'rascunho', 'criado': now(), 'atualizado': now()}
    avaliar(p); BANCO.gravar('peca', id, p); evento('peça criada', id, titulo)
    return p


def ler(id):
    p = BANCO.ler('peca', str(id))
    if not p: raise Aviso('Peça não encontrada.')
    return p


def salvar(p, **campos):
    p.update(campos, atualizado=now()); return BANCO.gravar('peca', p['id'], p)


def avaliar(p):
    p['erros'], p['avisos'] = marca.conferir(legenda_final(p), p['hashtags']); return p


def editar(id, dados):
    with LOCK:
        p = ler(id)
        if p['status'] not in EDITAVEIS: raise Aviso('Esta peça já está sendo publicada ou foi publicada.')
        for k in ('titulo', 'legenda'):
            if k in dados: p[k] = str(dados[k]).strip()[:3000]
        if 'hashtags' in dados: p['hashtags'] = limpar_tags(dados['hashtags'])
        if 'ia' in dados: p['ia'] = bool(dados['ia'])
        # Mudou depois de aprovada: volta para rascunho e perde o agendamento.
        return salvar(avaliar(p), status='rascunho', aprovacao=None, agendado_para=None, erro=None, passo=None)


def aprovar(id):
    with LOCK:
        p = avaliar(ler(id))
        if p['status'] not in ('rascunho', 'falhou'): raise Aviso('Só rascunhos podem ser aprovados.')
        if p['erros']: raise Aviso('Corrija antes de aprovar: ' + ' '.join(p['erros']))
        evento('peça aprovada', id, p['titulo'])
        return salvar(p, status='aprovado', aprovacao={'em': now(), 'impressao': impressao(p)}, erro=None, passo=None)


def recusar(id, nota):
    with LOCK:
        p = ler(id)
        if p['status'] not in EDITAVEIS: raise Aviso('Esta peça não pode mais ser recusada.')
        if str(nota).strip(): marca.lembrar(f'Ajuste pedido em "{p["titulo"]}": {nota}', 'revisão')
        return salvar(p, status='rascunho', aprovacao=None, agendado_para=None, nota=str(nota)[:1500])


def agendar(id, data):
    with LOCK:
        p = ler(id)
        if p['status'] not in ('aprovado', 'agendado'): raise Aviso('Aprove a peça antes de agendar.')
        d = quando(data)
        if (d - agora()).total_seconds() < -120: raise Aviso('Escolha um horário futuro.')
        evento('peça agendada', id, d.isoformat())
        return salvar(p, status='agendado', agendado_para=d.isoformat(), erro=None)


def desagendar(id):
    with LOCK:
        p = ler(id)
        if p['status'] != 'agendado': raise Aviso('Esta peça não está agendada.')
        return salvar(p, status='aprovado', agendado_para=None)


def apagar(id):
    with LOCK:
        p = ler(id)
        if p['status'] in ('publicando', 'publicado', 'verificar'): raise Aviso('Peças publicadas ficam no histórico.')
        BANCO.apagar('peca', id); shutil.rmtree(pasta(p['id']), ignore_errors=True); evento('peça apagada', id, p['titulo'])


# Endereço temporário e assinado: é por ele que a Meta busca a mídia.
def endereco(p, arquivo, horas=26):
    if not url_publica(): raise Aviso('Falta o endereço público do Studio (STUDIO_URL_PUBLICA). A Meta busca os arquivos por ele.')
    ate = int(time.time()) + horas * 3600; c = f'{p["id"]}/{arquivo}'
    return f'{url_publica()}/m/{ate}/{assinar(f"{ate}/{c}")}/{c}'


def conferir_endereco(ate, assinatura, id, arquivo):
    import hmac
    if not ate.isdigit() or int(ate) < time.time() or not hmac.compare_digest(assinatura, assinar(f'{ate}/{id}/{arquivo}')): return None
    p = BANCO.ler('peca', id)
    return pasta(id) / arquivo if p and arquivo in p['midias'] + [p.get('capa')] else None


def importar_videos():
    """Traz os vídeos prontos do estúdio (video-studio/producoes) como rascunhos. Não repete os já trazidos."""
    n = 0; base = VIDEO / 'producoes'
    ja = {p.get('origem') for p in BANCO.listar('peca', 5000)}
    for d in sorted(base.iterdir()) if base.exists() else []:
        v, pj = d / f'{d.name}-reels.mp4', d / 'projeto.json'
        if not v.exists() or not pj.exists() or f'vídeo:{d.name}' in ja or (VIDEO / 'originais' / d.name).exists(): continue  # originais têm a voz antiga
        importar_video(d.name); n += 1
    return n


def importar_video(nome):
    d = VIDEO / 'producoes' / nome; pj = json.loads((d / 'projeto.json').read_text(encoding='utf-8')); pub = pj.get('publicacao') or {}
    capa = d / 'capa.jpg'
    return criar('reel', pj.get('objetivo') or nome, [d / f'{nome}-reels.mp4'], pub.get('legenda', ''), pub.get('hashtags', []), capa if capa.exists() else None, True, f'vídeo:{nome}')


def medir(arq):
    r = subprocess.run(['ffprobe', '-v', 'error', '-show_streams', '-show_format', '-of', 'json', str(arq)], capture_output=True, text=True, timeout=60)
    if r.returncode: raise Aviso('Não consegui ler esse arquivo.')
    return json.loads(r.stdout)
