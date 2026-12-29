"""python3 -m unittest discover -s testes. Usa pasta temporária e uma Meta falsa local; nada sai para a internet."""
import datetime, hashlib, hmac, http.client, http.server, json, os, pathlib, sys, tempfile, threading, time, unittest

TMP = tempfile.mkdtemp(); FALSA = {'pedidos': [], 'status': {}, 'modo': None, 'n': 0}


class Meta(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def r(self, c, d): b = json.dumps(d).encode(); self.send_response(c); self.send_header('Content-Length', str(len(b))); self.end_headers(); self.wfile.write(b)
    def do_GET(self):
        p = self.path.split('?')[0].split('/')[-1]; FALSA['pedidos'].append(('GET', self.path, None))
        if FALSA['modo'] == 'token': return self.r(401, {'error': {'code': 190, 'message': 'x'}})
        if p == 'me': return self.r(200, {'user_id': '77', 'username': 'nextmenu_web', 'account_type': 'BUSINESS'})
        if 'refresh_access_token' in p: return self.r(200, {'access_token': 'NOVA', 'expires_in': 5183944})
        if p in FALSA['status']: return self.r(200, {'status_code': FALSA['status'][p]})
        self.r(200, {'permalink': 'https://www.instagram.com/p/abc/', 'like_count': 3, 'comments_count': 1})
    def do_POST(self):
        d = json.loads(self.rfile.read(int(self.headers['Content-Length']))); FALSA['pedidos'].append(('POST', self.path, d)); FALSA['n'] += 1
        if self.path.endswith('/media_publish'):
            if FALSA['modo'] == 'cai': FALSA['status'][d['creation_id']] = 'PUBLISHED'; return self.r(500, {})
            return self.r(200, {'id': 'pub1'})
        if self.path.endswith('/messages'): return self.r(500, {}) if FALSA['modo'] == 'cai' else self.r(200, {'messages': [{'id': f'wamid.{FALSA["n"]}'}]})
        i = f'c{FALSA["n"]}'; FALSA['status'][i] = 'IN_PROGRESS' if FALSA['modo'] == 'lento' else 'FINISHED'; self.r(200, {'id': i})


srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), Meta); threading.Thread(target=srv.serve_forever, daemon=True).start(); B = f'http://127.0.0.1:{srv.server_port}'
os.environ.update(STUDIO_DADOS=TMP, STUDIO_URL_PUBLICA='https://studio.exemplo.com', STUDIO_SENHA='senha-de-teste-123', INSTAGRAM_TOKEN='t1', INSTAGRAM_GRAPH_URL=B, WHATSAPP_GRAPH_URL=B, WHATSAPP_TOKEN='w', WHATSAPP_PHONE_ID='55', WHATSAPP_APP_SECRET='seg', WHATSAPP_VERIFY_TOKEN='ver', OPENAI_API_KEY='', OPENAI_MODEL='')
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))
import studio
from nucleo import agenda, agentes, marca, meta, pecas, producao
from nucleo.base import BANCO, Aviso, agora, contar_mes

painel = http.server.ThreadingHTTPServer(('127.0.0.1', 0), studio.Handler); painel.daemon_threads = True; threading.Thread(target=painel.serve_forever, daemon=True).start()


def req(metodo, caminho, corpo=None, cookie=None, token=True, host=None, cab=()):
    c = http.client.HTTPConnection('127.0.0.1', painel.server_port, timeout=10); h = {'Host': host or f'localhost:{painel.server_port}', **dict(cab)}
    if cookie: h['Cookie'] = cookie
    if token: h['X-Studio-Token'] = studio.TOKEN
    c.request(metodo, caminho, corpo if isinstance(corpo, bytes) else json.dumps(corpo).encode() if corpo is not None else None, h); r = c.getresponse(); x = r.status, r.read(), r; c.close(); return x


def foto(n=1):
    s = []
    for i in range(n): p = pathlib.Path(TMP) / f'f{time.time_ns()}.jpg'; p.write_bytes(b'\xff\xd8' + os.urandom(50)); s.append(p)
    return s


def peca(tipo='imagem', n=1, **k): return pecas.criar(tipo, 'Teste', foto(n), k.pop('legenda', 'Teste grátis por 14 dias'), ['#nextmenu'], **k)
def pronta(p): pecas.aprovar(p['id']); return pecas.agendar(p['id'], agora().isoformat())
def cliente(texto, i, quem='5563999', quando=None): meta.wa_receber({'entry': [{'changes': [{'field': 'messages', 'value': {'metadata': {'phone_number_id': '55'}, 'contacts': [{'wa_id': quem, 'profile': {'name': 'Ana'}}], 'messages': [{'id': i, 'from': quem, 'timestamp': str(int(quando or time.time())), 'type': 'text', 'text': {'body': texto}}]}}]}]})


class Base(unittest.TestCase):
    def setUp(self):
        FALSA.update(pedidos=[], modo=None)
        for p in BANCO.listar('peca', 999): BANCO.apagar('peca', p['id'])


class Instagram(Base):
    def envios(self, fim): return [p for p in FALSA['pedidos'] if p[0] == 'POST' and p[1].endswith(fim)]

    def test_publica_so_o_aprovado(self):
        a, b = peca(), peca(); pronta(a); agenda.rodada(); a = pecas.ler(a['id'])
        self.assertEqual((a['status'], a['link']), ('publicado', 'https://www.instagram.com/p/abc/')); self.assertEqual(pecas.ler(b['id'])['status'], 'rascunho'); self.assertEqual(len(self.envios('/media_publish')), 1)
        d = self.envios('/77/media')[0][2]; self.assertIn('/m/', d['image_url']); self.assertIn('#nextmenu', d['caption']); agenda.rodada(); self.assertEqual(len(self.envios('/media_publish')), 1)

    def test_agendada_espera_a_hora(self):
        p = peca(); pecas.aprovar(p['id']); pecas.agendar(p['id'], (agora() + datetime.timedelta(hours=1)).isoformat()); agenda.rodada(); self.assertEqual(pecas.ler(p['id'])['status'], 'agendado'); self.assertFalse(FALSA['pedidos'])

    def test_sem_aprovar_nao_agenda(self):
        with self.assertRaises(Aviso): pecas.agendar(peca()['id'], agora().isoformat())

    def test_editar_derruba_aprovacao(self):
        p = pronta(peca()); p = pecas.editar(p['id'], {'legenda': 'Outra'}); self.assertEqual((p['status'], p['agendado_para']), ('rascunho', None))

    def test_arquivo_trocado_nao_publica(self):
        p = pronta(peca()); (pecas.pasta(p['id']) / '01.jpg').unlink(); (pecas.pasta(p['id']) / '01.jpg').write_bytes(b'outro'); agenda.rodada(); self.assertEqual(pecas.ler(p['id'])['status'], 'falhou'); self.assertFalse(self.envios('media_publish'))

    def test_queda_no_envio_final_nao_duplica(self):
        p = pronta(peca()); FALSA['modo'] = 'cai'; agenda.rodada(); self.assertEqual(pecas.ler(p['id'])['status'], 'publicando')
        FALSA['modo'] = None; agenda.rodada(); self.assertEqual(pecas.ler(p['id'])['status'], 'publicado'); self.assertEqual(len(self.envios('media_publish')), 1)

    def test_espera_processar(self):
        FALSA['modo'] = 'lento'; p = pronta(peca('reel', ia=True)); agenda.rodada(); s = pecas.ler(p['id']); self.assertEqual(s['passo']['fase'], 'processando')
        FALSA['status'][s['passo']['pai']] = 'FINISHED'; FALSA['modo'] = None; agenda.rodada(); self.assertEqual(pecas.ler(p['id'])['status'], 'publicado')

    def test_carrossel(self):
        p = pronta(peca('carrossel', 3, ia=True)); agenda.rodada(); self.assertEqual(pecas.ler(p['id'])['status'], 'publicado'); d = [x[2] for x in self.envios('/77/media')]
        self.assertEqual(len(d), 4); self.assertEqual(len(d[3]['children'].split(',')), 3); self.assertTrue(d[3]['is_ai_generated']); self.assertNotIn('is_ai_generated', d[0])

    def test_atrasado_demais_nao_solta(self):
        p = pronta(peca()); pecas.salvar(p, agendado_para=(agora() - datetime.timedelta(hours=9)).isoformat()); agenda.rodada(); self.assertEqual(pecas.ler(p['id'])['status'], 'aprovado'); self.assertFalse(FALSA['pedidos'])

    def test_chave_vencida(self):
        p = pronta(peca()); FALSA['modo'] = 'token'; BANCO.apagar('config', 'ig_conta'); agenda.rodada(); p = pecas.ler(p['id']); self.assertEqual(p['status'], 'falhou'); self.assertIn('venceu', p['erro'])

    def test_renova_chave(self):
        BANCO.apagar('config', 'ig_renovado'); meta.ig_renovar(); self.assertEqual(meta.ig_token(), 'NOVA'); f = pathlib.Path(TMP) / 'instagram_token.json'; self.assertEqual(f.stat().st_mode & 0o777, 0o600); f.unlink()

    def test_endereco_assinado(self):
        p = peca(); c = pecas.endereco(p, '01.jpg').split('exemplo.com')[1]; h = 'studio.exemplo.com'
        self.assertEqual(req('GET', c, host=h, token=False)[0], 200); self.assertEqual(req('GET', c.replace('/m/', '/m/9'), host=h, token=False)[0], 404); self.assertEqual(req('GET', c.replace('01.jpg', '02.jpg'), host=h, token=False)[0], 404)
        self.assertIsNone(pecas.conferir_endereco('1', 'x', p['id'], '01.jpg'))


class Whatsapp(Base):
    def test_webhook(self):
        b = json.dumps({'entry': []}).encode(); s = 'sha256=' + hmac.new(b'seg', b, hashlib.sha256).hexdigest()
        self.assertEqual(req('POST', '/webhook/whatsapp', b, token=False, cab=[('X-Hub-Signature-256', s)])[0], 200); self.assertEqual(req('POST', '/webhook/whatsapp', b, token=False, cab=[('X-Hub-Signature-256', 'sha256=00')])[0], 403); self.assertEqual(req('POST', '/webhook/whatsapp', b, token=False)[0], 403)
        self.assertEqual(req('GET', '/webhook/whatsapp?hub.mode=subscribe&hub.verify_token=ver&hub.challenge=42', token=False)[1], b'42'); self.assertEqual(req('GET', '/webhook/whatsapp?hub.mode=subscribe&hub.verify_token=x&hub.challenge=42', token=False)[0], 403)

    def test_conversa(self):
        cliente('Oi, quanto custa?', 'm1'); cliente('Oi, quanto custa?', 'm1'); self.assertEqual(len(meta.wa_conversa('5563999')), 1); m = meta.wa_enviar('5563999', 'Oi, Ana!'); self.assertEqual(m['situacao'], 'enviada')
        self.assertEqual(BANCO.ler('contato', '5563999')['etapa'], 'conversando')

    def test_fora_da_janela(self):
        cliente('Oi', 'm2', '551', time.time() - 90000)
        with self.assertRaises(Aviso): meta.wa_enviar('551', 'Oi')

    def test_quem_pediu_para_parar(self):
        cliente('PARAR', 'm3', '552')
        with self.assertRaises(Aviso): meta.wa_enviar('552', 'Oi')
        self.assertFalse(FALSA['pedidos'])

    def test_nunca_inicia_conversa(self):
        with self.assertRaises(Aviso): meta.wa_enviar('553', 'Promoção!')

    def test_limite_gratis(self):
        cliente('Oi', 'm4', '554'); n = contar_mes('whatsapp'); contar_mes('whatsapp', 990 - n)
        try:
            with self.assertRaises(Aviso): meta.wa_enviar('554', 'Oi')
        finally: contar_mes('whatsapp', n - 990)

    def test_sem_resposta_nao_repete(self):
        cliente('Oi', 'm5', '555'); FALSA['modo'] = 'cai'; self.assertEqual(meta.wa_enviar('555', 'Oi')['situacao'], 'sem confirmação'); self.assertEqual(sum(p[0] == 'POST' for p in FALSA['pedidos']), 1)

    def test_apagar_contato(self):
        cliente('Oi', 'm6', '556'); studio.apagar_contato({'id': '556'}); self.assertFalse(meta.wa_conversa('556')); self.assertIsNone(BANCO.ler('contato', '556'))


class Acesso(Base):
    def test_senha_token_host(self):
        self.assertEqual(req('GET', '/api/state')[0], 401); self.assertEqual(req('POST', '/api/run', {})[0], 401); self.assertEqual(req('GET', '/api/state', host='mal.com')[0], 403); self.assertIn('senha', req('GET', '/')[1].decode().lower())
        s, _, r = req('POST', '/api/entrar', {'senha': 'senha-de-teste-123'}, token=False); self.assertEqual(s, 200); k = r.getheader('Set-Cookie'); self.assertIn('HttpOnly', k); self.assertIn('Secure', k); k = k.split(';')[0]
        self.assertEqual(req('GET', '/api/state', cookie=k)[0], 200); self.assertEqual(req('POST', '/api/stop', {}, cookie=k, token=False)[0], 403); self.assertEqual(req('POST', '/api/stop', {}, cookie=k)[0], 200); self.assertEqual(req('GET', '/api/state', cookie=k[:-3] + 'abc')[0], 401)
        self.assertEqual(req('GET', '/midia/aa/..%2F..%2Fstudio.db', cookie=k)[0], 404)
        estado = req('GET', '/api/state', cookie=k)[1].decode()
        for x in ('senha-de-teste-123', '"seg"', 't1"'): self.assertNotIn(x, estado)

    def test_senha_errada_trava(self):
        studio.tentativas.clear()
        for _ in range(8): self.assertEqual(req('POST', '/api/entrar', {'senha': 'x'})[0], 403)
        self.assertEqual(req('POST', '/api/entrar', {'senha': 'senha-de-teste-123'})[0], 429); studio.tentativas.clear()


class Conteudo(Base):
    def test_conferencia(self):
        self.assertTrue(marca.conferir('Premium por R$ 349,99')[0]); self.assertEqual(marca.conferir('Planos a partir de R$ 79,99 por mês. Teste grátis por 14 dias.'), ([], [])); self.assertTrue(marca.conferir('a' * 2300)[0]); self.assertTrue(marca.conferir('Aumente suas vendas em 40%')[1])
        with self.assertRaises(Aviso): pecas.aprovar(peca(legenda='R$ 349,99')['id'])

    def test_categorias_alternam(self):
        e = producao.escolher_categoria; self.assertEqual(e('Vídeo de estoque'), 'pizzaria'); self.assertEqual(e('Vídeo de estoque', ['pizzaria']), 'hamburgueria')
        self.assertEqual(e('Vídeo novo', ['cafeteria', 'marmitaria', 'acaiteria', 'hamburgueria', 'pizzaria']), 'pizzaria')
        self.assertEqual(e('Vídeo para açaíteria', ['acaiteria']), 'acaiteria'); self.assertEqual(e('Vídeo para hamburgueria e pizzaria', ['pizzaria']), 'hamburgueria')
        cenas = [{'tipo': 'grito', 'fala': 'Oi?', 'texto': 'Oi?'}, {'tipo': 'tela', 'fala': 'Olha a cozinha.', 'titulo': 'Cozinha', 'clipe': 'cozinha'}, {'tipo': 'marca', 'fala': 'NextMenu!', 'cta': 'Teste'}]
        for c, x in producao.CATEGORIAS.items():
            b = producao.roteiro_video({'titulo': 't', 'capa': 'c', 'cenas': cenas}, 'x', c); self.assertEqual(b['cenas'][1]['clipes'][0]['src'], f'gravacoes/{x[0]}/cozinha.mp4')
            self.assertTrue((producao.VIDEO / 'public' / b['capa']['src']).is_file())
            for k in producao.CLIPES.values(): self.assertTrue((producao.VIDEO / 'public' / k['src'].replace('gravacoes/', f'gravacoes/{x[0]}/')).is_file())

    def test_roteiro(self):
        c = [{'tipo': 'grito', 'fala': 'Oi?', 'texto': 'Oi?'}, {'tipo': 'tela', 'fala': 'Olha.', 'titulo': 'Olha', 'clipe': 'cozinha'}, {'tipo': 'marca', 'fala': 'NextMenu!', 'cta': 'Teste'}]
        b = producao.roteiro_video({'titulo': 't', 'capa': 'c', 'cenas': c}, 'x'); self.assertEqual((b['voz'], len(b['cenas'])), ('nextmenu', 3))
        for ruim in (c[:2], c[::-1], [{**c[0], 'tipo': 'x'}] + c[1:], c[:1] + [{**c[1], 'clipe': '../x'}] + c[2:]):
            with self.assertRaises(Aviso): producao.roteiro_video({'titulo': 't', 'capa': 'c', 'cenas': ruim}, 'x')

    def test_auditoria_devolve_para_corrigir(self):
        bom = json.dumps({'titulo': 't', 'legenda': 'l', 'hashtags': [], 'slides': [{'tipo': 'capa', 'titulo': 'Oi'}]}); r = iter(['nada', bom, 'VEREDITO: CORRIGIR\nfrase', bom, 'VEREDITO: APROVADO']); pedidos = []
        velho, arte = agentes.pedir, producao.arte; agentes.pedir = lambda a, p: (pedidos.append(p), (next(r), 0.01, None))[1]; producao.arte = lambda d, *a: peca()
        try:
            i = agentes.criar({'flow': 'arte', 'task': 'x'}); j = BANCO.ler('job', i); j['status'] = 'executando'; agentes.executar(j)
        finally: agentes.pedir, producao.arte = velho, arte
        j = BANCO.ler('job', i); self.assertEqual(j['status'], 'concluido'); self.assertTrue(j['peca']); self.assertEqual(len(pedidos), 5); self.assertIn('A auditoria pediu', pedidos[3]); self.assertIn('229,99', pedidos[0])

    def test_reinicio_marca_interrompido(self):
        BANCO.gravar('job', 'zz', {'id': 'zz', 'status': 'executando', 'steps': [{'agent': 'nextmenu-copy', 'status': 'executando'}]}); agentes.recuperar(); self.assertEqual(BANCO.ler('job', 'zz')['steps'][0]['status'], 'interrompido')

    def test_openai_desligada(self):
        with self.assertRaises(Aviso): agentes.criar({'flow': 'reels', 'task': 'x', 'openai': True})


if __name__ == '__main__': unittest.main()
