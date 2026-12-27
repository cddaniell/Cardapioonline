"""Relógio do Studio: publica o que foi aprovado e agendado, renova chave e busca resultados."""
import threading
from .base import BANCO, LOCK, Aviso, agora, evento, quando
from . import meta, pecas

PARAR = threading.Event()
BATIDA = {'em': None}


def rodada():
    BATIDA['em'] = agora().isoformat()
    for p in BANCO.listar('peca', 5000):
        with LOCK:
            p = BANCO.ler('peca', p['id'])
            if not p: continue
            if p['status'] == 'agendado' and quando(p['agendado_para']) <= agora():
                if not meta.ig_configurado(): pecas.salvar(p, status='falhou', erro='Chegou a hora, mas o Instagram não está conectado.'); continue
                if (agora() - quando(p['agendado_para'])).total_seconds() > 6 * 3600:  # ficou desligado: não solta atrasado sem perguntar
                    pecas.salvar(p, status='aprovado', erro='Passou mais de 6 horas do horário com o Studio desligado. Agende de novo.', agendado_para=None); continue
                pecas.salvar(p, status='publicando', passo=None)
        if p['status'] != 'publicando': continue
        try: meta.publicar_passo(p)
        except meta.Incerto as e:
            s = p.get('passo') or {}
            # Só o pedido final é perigoso de repetir. Nele, a próxima rodada consulta o Instagram.
            if s.get('fase') != 'publicando':
                n = s.get('incertos', 0) + 1; s = {**{'fase': 'criar', 'filhos': [], 'tentativas': 0}, **s, 'incertos': n}
                pecas.salvar(p, passo=s, **({'status': 'falhou', 'erro': str(e)} if n >= 5 else {}))
        except Aviso as e: pecas.salvar(p, status='falhou', erro=str(e)); evento('publicação falhou', p['id'], e)
        except Exception as e: pecas.salvar(p, status='verificar', erro='Erro inesperado. Olhe o Instagram antes de tentar de novo.'); evento('erro inesperado', p['id'], type(e).__name__)


def resultados():
    for p in BANCO.listar('peca', 200):
        if p['status'] == 'publicado' and p.get('media_id') and (agora() - quando(p['publicado_em'])).days < 30:
            r = p.get('resultados')
            if not r or (agora() - quando(r['em'])).total_seconds() > 6 * 3600:
                try: meta.ig_resultados(p)
                except (Aviso, meta.Incerto): pass


def ligar(intervalo=60):
    def laco():
        n = 0
        while not PARAR.is_set():
            try:
                rodada()
                if n % 60 == 0 and meta.ig_configurado(): meta.ig_renovar(); resultados()
            except Exception as e: evento('erro na agenda', '', f'{type(e).__name__}: {e}')
            n += 1; PARAR.wait(intervalo)
    threading.Thread(target=laco, daemon=True).start()
