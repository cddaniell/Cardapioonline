"""Configuração, banco local (SQLite) e utilidades do AI Studio. Só biblioteca padrão."""
import datetime, hashlib, hmac, json, os, pathlib, re, secrets, sqlite3, threading, time

ROOT = pathlib.Path(__file__).resolve().parent.parent
REPO = ROOT.parent


def carregar_env():
    """Lê ai-studio/.env (fora do Git) sem sobrescrever o que já está no ambiente."""
    p = ROOT / '.env'
    if not p.exists(): return
    for linha in p.read_text(encoding='utf-8').splitlines():
        m = re.match(r'\s*([A-Z][A-Z0-9_]*)\s*=\s*(.*?)\s*$', linha)
        if m: os.environ.setdefault(m[1], m[2].strip('"\''))


carregar_env()
DATA = pathlib.Path(os.getenv('STUDIO_DADOS') or ROOT / 'data')
MIDIA = DATA / 'midia'
VIDEO = pathlib.Path(os.getenv('STUDIO_VIDEO') or REPO / 'video-studio')
LOCK = threading.RLock()


class Aviso(ValueError):
    """Erro que pode ser mostrado ao usuário."""


def env(nome, padrao=''): return (os.getenv(nome) or padrao).strip()
def agora(): return datetime.datetime.now(datetime.timezone.utc)
def now(): return agora().isoformat()
def novo_id(): return secrets.token_hex(6)
def url_publica(): return env('STUDIO_URL_PUBLICA').rstrip('/')


def quando(texto):
    """Data ISO com fuso obrigatório, convertida para UTC."""
    try: d = datetime.datetime.fromisoformat(str(texto).replace('Z', '+00:00'))
    except ValueError: raise Aviso('Data inválida.')
    if d.tzinfo is None: raise Aviso('A data precisa ter fuso horário.')
    return d.astimezone(datetime.timezone.utc)


class Banco:
    """Cada registro é um JSON com tipo e id. Uma conexão, protegida por trava."""

    def __init__(self, pasta):
        pasta.mkdir(mode=0o700, parents=True, exist_ok=True)
        self.db = sqlite3.connect(pasta / 'studio.db', check_same_thread=False, isolation_level=None)
        self.db.execute('PRAGMA journal_mode=WAL'); self.db.execute('PRAGMA synchronous=NORMAL')
        self.db.execute('CREATE TABLE IF NOT EXISTS itens(tipo TEXT NOT NULL, id TEXT NOT NULL, criado TEXT NOT NULL, dados TEXT NOT NULL, PRIMARY KEY(tipo,id))')
        self.db.execute('CREATE INDEX IF NOT EXISTS itens_criado ON itens(tipo,criado)')
        os.chmod(pasta / 'studio.db', 0o600)

    def ler(self, tipo, id, padrao=None):
        with LOCK: r = self.db.execute('SELECT dados FROM itens WHERE tipo=? AND id=?', (tipo, id)).fetchone()
        return json.loads(r[0]) if r else padrao

    def gravar(self, tipo, id, dados):
        with LOCK:
            self.db.execute('INSERT INTO itens VALUES(?,?,?,?) ON CONFLICT(tipo,id) DO UPDATE SET dados=excluded.dados',
                            (tipo, id, now(), json.dumps(dados, ensure_ascii=False)))
        return dados

    def inserir(self, tipo, id, dados):
        """Só grava se ainda não existir. Devolve False em repetição (webhook reenviado, por exemplo)."""
        with LOCK:
            return self.db.execute('INSERT OR IGNORE INTO itens VALUES(?,?,?,?)', (tipo, id, now(), json.dumps(dados, ensure_ascii=False))).rowcount == 1

    def listar(self, tipo, limite=500):
        with LOCK: r = self.db.execute('SELECT dados FROM itens WHERE tipo=? ORDER BY criado DESC, rowid DESC LIMIT ?', (tipo, limite)).fetchall()
        return [json.loads(x[0]) for x in r]

    def apagar(self, tipo, id):
        with LOCK: return self.db.execute('DELETE FROM itens WHERE tipo=? AND id=?', (tipo, id)).rowcount


BANCO = Banco(DATA)


def evento(acao, alvo='', detalhe=''):
    """Registro do que foi feito. Nunca recebe chave nem conteúdo de conversa."""
    BANCO.gravar('evento', novo_id(), {'em': now(), 'acao': acao, 'alvo': alvo, 'detalhe': str(detalhe)[:400]})


def segredo():
    """Chave local que assina os endereços de mídia e as sessões."""
    with LOCK:
        s = BANCO.ler('config', 'segredo') or BANCO.gravar('config', 'segredo', secrets.token_hex(32))
    return s.encode()


def assinar(texto): return hmac.new(segredo(), texto.encode(), hashlib.sha256).hexdigest()[:40]


def contar_mes(nome, soma=0):
    """Contador mensal, usado nos limites de gasto."""
    chave = f'{nome}-{agora():%Y-%m}'
    with LOCK:
        n = BANCO.ler('contador', chave, 0) + soma
        if soma: BANCO.gravar('contador', chave, n)
    return n


def migrar_estado_antigo():
    """Traz briefing e tarefas da versão 1.0 (data/state.json), que fica guardado como estava."""
    p = DATA / 'state.json'
    if not p.exists() or BANCO.ler('config', 'migrado'): return
    s = json.loads(p.read_text(encoding='utf-8'))
    if s.get('brief'): BANCO.gravar('config', 'brief', s['brief'])
    for j in reversed(s.get('jobs', [])): BANCO.inserir('job', j['id'], j); time.sleep(0.001)
    BANCO.gravar('config', 'migrado', True)
