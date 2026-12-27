#!/usr/bin/env python3
"""NextMenu AI Studio: painel de produção, aprovação, agenda e canais oficiais."""
import argparse, hashlib, hmac, http.server, json, mimetypes, pathlib, re, secrets, shutil, signal, sys, threading, time, urllib.parse, webbrowser
from nucleo import agenda, agentes, marca, meta, pecas, producao
from nucleo.base import BANCO, DATA, LOCK, ROOT, Aviso, assinar, contar_mes, env, evento, migrar_estado_antigo, novo_id, now, url_publica

TOKEN = secrets.token_urlsafe(32); SENHA = env('STUDIO_SENHA'); SESSAO = 12 * 3600
CSP = "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
tentativas = []


def versao_senha(): return hashlib.sha256(SENHA.encode()).hexdigest()[:12]
def sessao(): ate = str(int(time.time()) + SESSAO); return f'{ate}.{assinar("sessao/" + ate + versao_senha())}'


def estado():
    with LOCK:
        contatos = [{**k, 'janela': meta.janela_aberta(k)} for k in BANCO.listar('contato')]
        return {'brief': agentes.brief(), 'jobs': BANCO.listar('job', 80), 'agents': agentes.ROLES, 'flows': list(agentes.FLOWS) + list(agentes.PRODUCAO), 'pecas': BANCO.listar('peca', 300), 'memoria': [{'texto': marca.FATOS[0], 'origem': 'código do site', 'id': None}] + BANCO.listar('memoria'),
                'contatos': sorted(contatos, key=lambda k: k.get('ultima', ''), reverse=True), 'etapas': meta.ETAPAS, 'eventos': BANCO.listar('evento', 40), 'claude': bool(shutil.which('claude')), 'openai': bool(env('OPENAI_API_KEY') and env('OPENAI_MODEL')), 'openai_imagem': bool(env('OPENAI_API_KEY')),
                'conexoes': {'instagram': meta.ig_configurado(), 'conta': BANCO.ler('config', 'ig_conta'), 'whatsapp': meta.wa_configurado(), 'webhook': meta.wa_recebe(), 'publico': url_publica(), 'video': (producao.VIDEO / 'node_modules').exists(), 'legendas': (producao.VIDEO / 'audio/.venv/bin/python').exists(), 'ffmpeg': bool(shutil.which('ffmpeg')), 'node': bool(shutil.which('node')), 'senha': bool(SENHA)},
                'uso': {'openai': contar_mes('openai'), 'openai_max': int(env('OPENAI_LIMITE_MES', '50')), 'whatsapp': contar_mes('whatsapp'), 'whatsapp_max': meta.GRATIS_MES}, 'agenda': agenda.BATIDA['em']}


def rever(b):
    with LOCK:
        j = BANCO.ler('job', str(b.get('id')))
        if not j or j['status'] != 'revisao': raise Aviso('Entrega não está aguardando revisão.')
        if b.get('decision') not in ('aprovado', 'ajustes'): raise Aviso('Decisão inválida.')
        nota = str(b.get('note', ''))[:1500]; j.update(status=b['decision'], review_note=nota, updated=now()); BANCO.gravar('job', j['id'], j)
        if nota.strip() and b['decision'] == 'ajustes': marca.lembrar(f'Ajuste pedido em "{j["task"][:80]}": {nota}', 'revisão')


def salvar_contato(b):
    with LOCK:
        k = BANCO.ler('contato', str(b.get('id')))
        if not k or b.get('etapa') not in meta.ETAPAS: raise Aviso('Contato ou etapa inválidos.')
        k.update(etapa=b['etapa'], nota=str(b.get('nota', k.get('nota', '')))[:1000]); BANCO.gravar('contato', k['id'], k)


def apagar_contato(b):
    """Pedido de exclusão (LGPD): remove a pessoa e a conversa deste computador."""
    i = str(b.get('id'))
    with LOCK:
        for m in BANCO.listar('msg', 100000):
            if m['contato'] == i: BANCO.apagar('msg', m['id'])
        for j in BANCO.listar('job', 5000):
            if j.get('contato') == i: BANCO.apagar('job', j['id'])
        BANCO.apagar('contato', i)
    evento('contato apagado')


ACOES = {
    'brief': lambda b: BANCO.gravar('config', 'brief', {k: str(b.get(k, '')).strip()[:4000] for k in agentes.DEFAULT}), 'run': lambda b: {'id': agentes.criar(b)}, 'stop': lambda b: agentes.parar(), 'review': rever,
    'peca/editar': lambda b: pecas.editar(b.get('id'), b), 'peca/aprovar': lambda b: pecas.aprovar(b.get('id')), 'peca/recusar': lambda b: pecas.recusar(b.get('id'), b.get('nota', '')), 'peca/agendar': lambda b: pecas.agendar(b.get('id'), b.get('data')),
    'peca/desagendar': lambda b: pecas.desagendar(b.get('id')), 'peca/apagar': lambda b: pecas.apagar(b.get('id')), 'peca/importar': lambda b: {'novos': pecas.importar_videos()},
    'memoria': lambda b: marca.lembrar(b.get('texto', '')), 'memoria/apagar': lambda b: BANCO.apagar('memoria', str(b.get('id'))), 'contato': salvar_contato, 'contato/apagar': apagar_contato, 'whatsapp/enviar': lambda b: meta.wa_enviar(str(b.get('id')), b.get('texto', '')),
    'testar/instagram': lambda b: {'conta': meta.ig_conta(True), 'limite': meta.ig_limite()}, 'testar/whatsapp': lambda b: meta.wa_testar(),
}


class Handler(http.server.BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'; timeout = 60
    def log_message(self, *a): pass

    def send(self, code, data, mime='application/json; charset=utf-8', extra=()):
        b = data if isinstance(data, bytes) else json.dumps(data, ensure_ascii=False).encode()
        self.send_response(code)
        for k, v in [('Content-Type', mime), ('Content-Length', str(len(b))), ('Cache-Control', 'no-store'), ('X-Content-Type-Options', 'nosniff'), ('X-Frame-Options', 'DENY'), ('Referrer-Policy', 'no-referrer'), ('Content-Security-Policy', CSP), *extra]: self.send_header(k, v)
        if code >= 400: self.send_header('Connection', 'close'); self.close_connection = True  # o corpo pode não ter sido lido
        self.end_headers(); self.wfile.write(b)

    def host_ok(self):
        h = self.headers.get('Host', ''); p = self.server.server_port
        return h in (f'127.0.0.1:{p}', f'localhost:{p}') or bool(url_publica()) and h == urllib.parse.urlsplit(url_publica()).netloc

    def logado(self):
        if not SENHA: return True
        m = re.search(r'(?:^|;\s*)studio=(\d+)\.([0-9a-f]+)', self.headers.get('Cookie', ''))
        return bool(m) and int(m[1]) > time.time() and hmac.compare_digest(m[2], assinar('sessao/' + m[1] + versao_senha()))

    def arquivo(self, p, baixar=False):
        if not p or not p.is_file(): return self.send(404, {'error': 'Não encontrado.'})
        n = p.stat().st_size; m = re.fullmatch(r'bytes=(\d*)-(\d*)', self.headers.get('Range', '')); i, f = 0, n - 1
        if m and (m[1] or m[2]): i, f = (int(m[1]), min(int(m[2] or n - 1), n - 1)) if m[1] else (max(0, n - int(m[2])), n - 1)
        else: m = None
        if i > f: return self.send(416, {'error': 'Intervalo inválido.'})
        self.send_response(206 if m else 200)
        for k, v in [('Content-Type', mimetypes.guess_type(p.name)[0] or 'application/octet-stream'), ('Content-Length', str(f - i + 1)), ('Accept-Ranges', 'bytes'), ('X-Content-Type-Options', 'nosniff'), ('Cache-Control', 'private, max-age=300')]: self.send_header(k, v)
        if m: self.send_header('Content-Range', f'bytes {i}-{f}/{n}')
        if baixar: self.send_header('Content-Disposition', f'attachment; filename="{p.parent.name}-{p.name}"')
        self.end_headers()
        if self.command == 'HEAD': return
        with open(p, 'rb') as a:
            a.seek(i); falta = f - i + 1
            while falta > 0 and (d := a.read(min(1 << 18, falta))):
                try: self.wfile.write(d)
                except (BrokenPipeError, ConnectionResetError): self.close_connection = True; return
                falta -= len(d)

    def do_HEAD(self): self.do_GET()

    def do_GET(self):
        if not self.host_ok(): return self.send(403, {'error': 'Host inválido.'})
        u = urllib.parse.urlsplit(self.path); q = dict(urllib.parse.parse_qsl(u.query)); c = urllib.parse.unquote(u.path)
        if c == '/api/saude': return self.send(200, {'ok': True, 'agenda': agenda.BATIDA['em']})
        if m := re.fullmatch(r'/m/(\d+)/([0-9a-f]+)/([0-9a-f]+)/([\w.-]+)', c): return self.arquivo(pecas.conferir_endereco(*m.groups()))  # a Meta busca a mídia aqui, por endereço assinado
        if c == '/webhook/whatsapp':
            r = meta.wa_verificar(q); return self.send(200, r.encode(), 'text/plain') if r is not None else self.send(403, {'error': 'Não autorizado.'})
        if not self.logado():
            if c != '/': return self.send(401, {'error': 'Entre com a senha.'})
            return self.send(200, (ROOT / 'entrar.html').read_bytes(), 'text/html; charset=utf-8')
        if c == '/': return self.send(200, (ROOT / 'index.html').read_text(encoding='utf-8').replace('__TOKEN__', TOKEN).encode(), 'text/html; charset=utf-8')
        if c == '/api/state': return self.send(200, estado())
        if c == '/api/conversa': return self.send(200, meta.wa_conversa(q.get('id', '')))
        if c == '/logo.svg': return self.arquivo(ROOT.parent / 'public/brand/nextmenu-logo.svg')
        if m := re.fullmatch(r'/midia/([0-9a-f]+)/([\w-]+\.\w+)', c): return self.arquivo(pecas.pasta(m[1]) / m[2], 'baixar' in q)
        return self.send(404, {'error': 'Não encontrado.'})

    def corpo(self, limite):
        n = int(self.headers.get('Content-Length') or 0)
        if not 0 <= n <= limite: raise Aviso('Requisição grande demais.')
        return self.rfile.read(n)

    def do_POST(self):
        if not self.host_ok(): return self.send(403, {'error': 'Host inválido.'})
        u = urllib.parse.urlsplit(self.path)
        try:
            if u.path == '/webhook/whatsapp':
                b = self.corpo(1_000_000)
                if not meta.wa_assinatura(b, self.headers.get('X-Hub-Signature-256')): return self.send(403, {'error': 'Assinatura inválida.'})
                meta.wa_receber(json.loads(b)); return self.send(200, {'ok': True})
            if u.path == '/api/entrar': return self.entrar(json.loads(self.corpo(2000)))
            if not self.logado(): return self.send(401, {'error': 'Entre com a senha.'})
            if not secrets.compare_digest(self.headers.get('X-Studio-Token', '').encode(), TOKEN.encode()): return self.send(403, {'error': 'Não autorizado.'})
            if u.path == '/api/enviar': return self.send(201, self.receber(dict(urllib.parse.parse_qsl(u.query)).get('nome', '')))
            acao = ACOES.get(u.path.removeprefix('/api/')); b = json.loads(self.corpo(50_000))
            if not acao: return self.send(404, {'error': 'Não encontrado.'})
            if not isinstance(b, dict): raise Aviso('Objeto inválido.')
            r = acao(b); return self.send(200, r if isinstance(r, dict) else {'ok': True})
        except meta.Incerto as e: return self.send(502, {'error': str(e)})
        except Aviso as e: return self.send(400, {'error': str(e)})
        except (json.JSONDecodeError, UnicodeDecodeError, KeyError, TypeError, ValueError): return self.send(400, {'error': 'Pedido inválido.'})
        except (BrokenPipeError, ConnectionResetError, TimeoutError): self.close_connection = True
        except Exception as e: evento('erro interno', u.path, f'{type(e).__name__}: {e}'); return self.send(500, {'error': 'Erro interno. Veja o registro em Conexões.'})

    def entrar(self, b):
        t = time.time()
        with LOCK:
            tentativas[:] = [x for x in tentativas if t - x < 300]
            if len(tentativas) >= 8: return self.send(429, {'error': 'Muitas tentativas. Espere 5 minutos.'})
            if not SENHA or not hmac.compare_digest(hashlib.sha256(str(b.get('senha', '')).encode()).digest(), hashlib.sha256(SENHA.encode()).digest()): tentativas.append(t); return self.send(403, {'error': 'Senha incorreta.'})
        seguro = '; Secure' if url_publica().startswith('https') else ''
        return self.send(200, {'ok': True}, extra=[('Set-Cookie', f'studio={sessao()}; Path=/; HttpOnly; SameSite=Strict; Max-Age={SESSAO}{seguro}')])

    def receber(self, nome):
        """Vídeo gravado pela pessoa, para a edição automática."""
        ext = pathlib.Path(nome).suffix.lower(); n = int(self.headers.get('Content-Length') or 0)
        if ext not in ('.mp4', '.mov', '.webm', '.m4v'): raise Aviso('Envie um vídeo MP4, MOV ou WebM.')
        if not 0 < n <= 500_000_000: raise Aviso('O vídeo pode ter até 500 MB.')
        d = DATA / 'envios'; d.mkdir(exist_ok=True); p = d / (novo_id() + ext); t = p.with_suffix('.parte')
        try:
            with open(t, 'wb') as f:
                while n > 0:
                    b = self.rfile.read(min(1 << 20, n))
                    if not b: raise Aviso('O envio foi interrompido.')
                    f.write(b); n -= len(b)
            if not any(s['codec_type'] == 'video' for s in pecas.medir(t)['streams']): raise Aviso('O arquivo não tem vídeo.')
            t.rename(p)
        finally: t.unlink(missing_ok=True)
        return {'arquivo': p.name}


def main():
    a = argparse.ArgumentParser(description=__doc__); a.add_argument('--port', type=int, default=8765); a.add_argument('--no-browser', action='store_true'); a.add_argument('--host', default='127.0.0.1', help='Fora do computador, exige STUDIO_SENHA'); a = a.parse_args()
    if (a.host not in ('127.0.0.1', 'localhost') or url_publica()) and len(SENHA) < 12: sys.exit('Para abrir o Studio na internet, defina STUDIO_SENHA com pelo menos 12 caracteres.')
    migrar_estado_antigo(); marca.semear(); shutil.rmtree(DATA / 'tmp', ignore_errors=True); agentes.recuperar(); agentes.ligar(); agenda.ligar(int(env('STUDIO_INTERVALO', '60')))
    with http.server.ThreadingHTTPServer((a.host, a.port), Handler) as s:
        s.daemon_threads = True; url = f'http://127.0.0.1:{s.server_port}/'; print('NextMenu AI Studio:', url, flush=True)
        signal.signal(signal.SIGTERM, lambda *_: threading.Thread(target=s.shutdown).start())
        if not a.no_browser: webbrowser.open(url)
        try: s.serve_forever()
        except KeyboardInterrupt: pass
        agenda.PARAR.set(); agentes.parar()


if __name__ == '__main__': main()
