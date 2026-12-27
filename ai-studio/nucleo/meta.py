"""APIs oficiais da Meta: Instagram (publicação) e WhatsApp Cloud API (conversas).

Instagram com Instagram Login: graph.instagram.com, permissões instagram_business_basic e instagram_business_content_publish.
Documentação: developers.facebook.com/documentation/instagram-platform/content-publishing (lida em 27/12/2026, versão v27.0).
"""
import datetime, hashlib, hmac, json, os, re, urllib.error, urllib.parse, urllib.request
from .base import BANCO, DATA, LOCK, Aviso, agora, contar_mes, env, evento, novo_id, now, quando
from . import marca, pecas

VERSAO = 'v27.0'
def ig_base(): return env('INSTAGRAM_GRAPH_URL', 'https://graph.instagram.com').rstrip('/')
def wa_base(): return env('WHATSAPP_GRAPH_URL', 'https://graph.facebook.com').rstrip('/')


class Incerto(Exception):
    """A chamada pode ter funcionado, mas a resposta não chegou. Nunca repetir às cegas."""


def chamar(url, token, dados=None, tempo=30):
    req = urllib.request.Request(url, data=json.dumps(dados).encode() if dados is not None else None, method='POST' if dados is not None else 'GET',
                                 headers={'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=tempo) as r: return json.load(r)
    except urllib.error.HTTPError as e:
        try: d = json.load(e).get('error', {})
        except Exception: d = {}
        if e.code >= 500 and dados is not None: raise Incerto(f'A Meta respondeu erro {e.code}.')
        if e.code == 401 or d.get('code') == 190: raise Aviso('A chave da Meta é inválida ou venceu. Gere outra e atualize a configuração.')
        raise Aviso('A Meta recusou: ' + str(d.get('error_user_msg') or d.get('message') or f'erro {e.code}')[:300])
    except (urllib.error.URLError, TimeoutError, ConnectionError, ValueError):
        if dados is not None: raise Incerto('Sem resposta da Meta.')
        raise Aviso('Não consegui falar com a Meta agora.')


# ---------- Instagram ----------
def ig_token():
    p = DATA / 'instagram_token.json'
    if p.exists():
        d = json.loads(p.read_text())
        if d.get('de') == hashlib.sha256(env('INSTAGRAM_TOKEN').encode()).hexdigest(): return d['token']  # renovado a partir da chave atual
    return env('INSTAGRAM_TOKEN')


def ig_configurado(): return bool(env('INSTAGRAM_TOKEN'))


def ig_api(caminho, dados=None): return chamar(f'{ig_base()}/{VERSAO}/{caminho}', ig_token(), dados)


def ig_conta(atualizar=False):
    c = BANCO.ler('config', 'ig_conta')
    if atualizar or not c:
        d = ig_api('me?fields=user_id,username,account_type'); c = BANCO.gravar('config', 'ig_conta', {'id': str(d.get('user_id') or d['id']), 'usuario': d.get('username'), 'tipo': d.get('account_type'), 'em': now()})
    return c


def ig_renovar():
    """A chave longa vale 60 dias. Renova toda semana e guarda em arquivo só do dono."""
    if not ig_configurado(): return
    u = BANCO.ler('config', 'ig_renovado')
    if u and (agora() - quando(u)).days < 7: return
    BANCO.gravar('config', 'ig_renovado', now())
    d = chamar(f'{ig_base()}/refresh_access_token?' + urllib.parse.urlencode({'grant_type': 'ig_refresh_token', 'access_token': ig_token()}), ig_token())
    if not d.get('access_token'): return
    p = DATA / 'instagram_token.json'; t = p.with_suffix('.tmp')
    with os.fdopen(os.open(t, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), 'w') as f: json.dump({'token': d['access_token'], 'de': hashlib.sha256(env('INSTAGRAM_TOKEN').encode()).hexdigest()}, f)
    os.replace(t, p); evento('chave do Instagram renovada')


def validar_midia(p):
    """Limites oficiais, conferidos antes de mandar."""
    for m in p['midias']:
        a = pecas.pasta(p['id']) / m; mb = a.stat().st_size / 1e6; video = a.suffix == '.mp4'
        if not video and a.suffix not in ('.jpg', '.jpeg'): raise Aviso('O Instagram só aceita imagem JPEG.')
        if mb > (300 if p['tipo'] == 'reel' else 100 if video else 8): raise Aviso(f'Arquivo pesado demais para o Instagram ({mb:.0f} MB).')
    if p['tipo'] == 'carrossel' and not 2 <= len(p['midias']) <= 20: raise Aviso('Carrossel precisa de 2 a 20 itens.')
    if p['tipo'] != 'carrossel' and len(p['midias']) != 1: raise Aviso('Esta peça precisa ter um arquivo só.')


def publicar_passo(p):
    """Avança uma peça em 'publicando'. Chamado pela agenda a cada minuto; o progresso fica gravado, então sobrevive a reinício."""
    s = p.get('passo') or {'fase': 'criar', 'filhos': [], 'tentativas': 0}; ig = ig_conta()['id']; texto = pecas.legenda_final(p)
    def guardar(**k): s.update(k); pecas.salvar(p, passo=s)
    if s['fase'] == 'criar':
        validar_midia(p)
        if pecas.impressao(p) != (p.get('aprovacao') or {}).get('impressao'): raise Aviso('O conteúdo mudou depois da aprovação. Aprove de novo.')
        ia = {'is_ai_generated': True} if p.get('ia') else {}
        if p['tipo'] == 'carrossel':
            for m in p['midias'][len(s['filhos']):]:
                u = pecas.endereco(p, m); v = m.endswith('.mp4')
                s['filhos'].append(ig_api(f'{ig}/media', {'is_carousel_item': True, **({'media_type': 'VIDEO', 'video_url': u} if v else {'image_url': u})})['id']); guardar()
            guardar(fase='filhos')
        else:
            u = pecas.endereco(p, p['midias'][0]); v = p['midias'][0].endswith('.mp4'); d = {'video_url' if v else 'image_url': u, **ia}
            if p['tipo'] == 'reel': d.update(media_type='REELS', caption=texto, share_to_feed=True, **({'cover_url': pecas.endereco(p, p['capa'])} if p.get('capa') else {}))
            elif p['tipo'] == 'story': d['media_type'] = 'STORIES'
            else: d['caption'] = texto
            guardar(fase='processando', pai=ig_api(f'{ig}/media', d)['id'], tentativas=0)
    if s['fase'] == 'filhos':
        for c in s['filhos']:
            if not pronto(c, s): return guardar(tentativas=s['tentativas'] + 1)
        guardar(fase='processando', tentativas=0, pai=ig_api(f'{ig}/media', {'media_type': 'CAROUSEL', 'children': ','.join(s['filhos']), 'caption': texto, **({'is_ai_generated': True} if p.get('ia') else {})})['id'])
    if s['fase'] == 'processando':
        if not pronto(s['pai'], s): return guardar(tentativas=s['tentativas'] + 1)
        guardar(fase='publicando')  # gravado ANTES do envio: se cair aqui, a próxima rodada consulta em vez de repetir
        return concluir(p, s, ig_api(f'{ig}/media_publish', {'creation_id': s['pai']}).get('id'))
    if s['fase'] == 'publicando':
        st = ig_api(f'{s["pai"]}?fields=status_code').get('status_code')
        if st == 'PUBLISHED': return concluir(p, s, None)
        if st in ('ERROR', 'EXPIRED'): raise Aviso('O Instagram não concluiu a publicação. Aprove de novo para tentar outra vez.')
        # FINISHED = ainda não publicado. Espera duas consultas antes de pedir de novo.
        guardar(tentativas=s['tentativas'] + 1)
        if s['tentativas'] >= 3: return pecas.salvar(p, status='verificar', erro='Não deu para confirmar se publicou. Olhe o Instagram antes de tentar de novo.')


def pronto(container, s):
    st = ig_api(f'{container}?fields=status_code,status'); c = st.get('status_code')
    if c in ('FINISHED', 'PUBLISHED'): return True
    if c in ('ERROR', 'EXPIRED'): raise Aviso('O Instagram recusou a mídia: ' + str(st.get('status') or c)[:200])
    if s['tentativas'] >= 15: raise Aviso('O Instagram demorou demais para processar a mídia.')
    return False


def concluir(p, s, media_id):
    link = None
    if media_id:
        try: link = ig_api(f'{media_id}?fields=permalink').get('permalink')
        except (Aviso, Incerto): pass
    evento('peça publicada', p['id'], p['titulo'])
    return pecas.salvar(p, status='publicado', publicado_em=now(), media_id=media_id, link=link, erro=None, passo=None)


def ig_limite():
    d = ig_api(f'{ig_conta()["id"]}/content_publishing_limit?fields=quota_usage,config'); x = (d.get('data') or [{}])[0]
    return {'usado': x.get('quota_usage', 0), 'total': (x.get('config') or {}).get('quota_total', 100)}


def ig_resultados(p):
    d = ig_api(f'{p["media_id"]}?fields=like_count,comments_count,permalink')
    return pecas.salvar(p, resultados={'curtidas': d.get('like_count'), 'comentarios': d.get('comments_count'), 'em': now()}, link=d.get('permalink') or p.get('link'))


# ---------- WhatsApp ----------
ETAPAS = ['novo', 'conversando', 'demonstração', 'teste', 'cliente', 'perdido']
SAIR = re.compile(r'^\s*(parar|pare|sair|cancelar|stop|descadastrar|não quero mais|nao quero mais)\s*[.!]*\s*$', re.I)
GRATIS_MES = 1000


def wa_configurado(): return bool(env('WHATSAPP_TOKEN') and env('WHATSAPP_PHONE_ID'))
def wa_recebe(): return bool(env('WHATSAPP_APP_SECRET') and env('WHATSAPP_VERIFY_TOKEN'))


def wa_verificar(q):
    ok = q.get('hub.mode') == 'subscribe' and wa_recebe() and hmac.compare_digest(q.get('hub.verify_token', '').encode(), env('WHATSAPP_VERIFY_TOKEN').encode())
    return q.get('hub.challenge', '') if ok else None


def wa_assinatura(corpo, cab):
    if not wa_recebe(): return False
    return hmac.compare_digest((cab or '').encode(), ('sha256=' + hmac.new(env('WHATSAPP_APP_SECRET').encode(), corpo, hashlib.sha256).hexdigest()).encode())


def wa_receber(d):
    for e in d.get('entry', []):
        for c in e.get('changes', []):
            v = c.get('value', {})
            if c.get('field') != 'messages' or str(v.get('metadata', {}).get('phone_number_id')) != env('WHATSAPP_PHONE_ID'): continue
            nomes = {x.get('wa_id'): (x.get('profile') or {}).get('name') for x in v.get('contacts', [])}
            for m in v.get('messages', []):
                texto = (m.get('text') or {}).get('body') or (m.get('button') or {}).get('text') or f'[{m.get("type", "mensagem")}]'
                em = datetime.datetime.fromtimestamp(int(m['timestamp']), datetime.timezone.utc).isoformat()
                if not BANCO.inserir('msg', m['id'], {'id': m['id'], 'contato': m['from'], 'de': 'cliente', 'texto': texto[:4096], 'em': em}): continue
                with LOCK:
                    k = BANCO.ler('contato', m['from']) or {'id': m['from'], 'etapa': 'novo', 'criado': now()}
                    k.update(nome=nomes.get(m['from']) or k.get('nome'), ultima=max(em, k.get('ultima', '')), novas=k.get('novas', 0) + 1, sugestao=None)
                    if SAIR.match(texto): k['parou'] = True
                    BANCO.gravar('contato', k['id'], k)
            for st in v.get('statuses', []):
                with LOCK:
                    m = BANCO.ler('msg', st.get('id'))
                    if m: BANCO.gravar('msg', m['id'], {**m, 'situacao': {'sent': 'enviada', 'delivered': 'entregue', 'read': 'lida', 'failed': 'falhou'}.get(st.get('status'), m.get('situacao'))})


def janela_aberta(k): return bool(k.get('ultima')) and (agora() - quando(k['ultima'])).total_seconds() < 24 * 3600


def wa_conversa(id): return sorted([m for m in BANCO.listar('msg', 5000) if m['contato'] == id], key=lambda m: m['em'])[-80:]


def wa_enviar(id, texto):
    """Só responde quem escreveu, dentro das 24 horas, por ação de uma pessoa no painel."""
    texto = str(texto).strip()
    if not wa_configurado(): raise Aviso('O WhatsApp ainda não está conectado.')
    if not 0 < len(texto) <= 4096: raise Aviso('Escreva uma resposta de até 4.096 caracteres.')
    with LOCK:
        k = BANCO.ler('contato', id)
        if not k: raise Aviso('Contato não encontrado.')
        if k.get('parou'): raise Aviso('Esta pessoa pediu para parar. Não dá para enviar.')
        if not janela_aberta(k): raise Aviso('Já passaram 24 horas da última mensagem da pessoa. O WhatsApp só permite responder dentro desse prazo.')
        if contar_mes('whatsapp') >= GRATIS_MES - 20 and env('WHATSAPP_PERMITIR_PAGO') != '1': raise Aviso('Perto do limite de 1.000 respostas grátis do mês. Para continuar (a Meta passa a cobrar), ligue WHATSAPP_PERMITIR_PAGO.')
        contar_mes('whatsapp', 1)
    m = {'contato': id, 'de': 'nextmenu', 'texto': texto, 'em': now()}
    try:
        r = chamar(f'{wa_base()}/{VERSAO}/{env("WHATSAPP_PHONE_ID")}/messages', env('WHATSAPP_TOKEN'), {'messaging_product': 'whatsapp', 'recipient_type': 'individual', 'to': id, 'type': 'text', 'text': {'body': texto, 'preview_url': True}})
        m.update(id=r['messages'][0]['id'], situacao='enviada')
    except Incerto: m.update(id='incerto-' + novo_id(), situacao='sem confirmação')
    BANCO.gravar('msg', m['id'], m)
    with LOCK:
        k = BANCO.ler('contato', id); k.update(novas=0, sugestao=None, etapa='conversando' if k['etapa'] == 'novo' else k['etapa']); BANCO.gravar('contato', id, k)
    evento('resposta enviada no WhatsApp', 'contato', m['situacao'])
    return m


def wa_testar(): return chamar(f'{wa_base()}/{VERSAO}/{env("WHATSAPP_PHONE_ID")}?fields=display_phone_number,verified_name', env('WHATSAPP_TOKEN'))
