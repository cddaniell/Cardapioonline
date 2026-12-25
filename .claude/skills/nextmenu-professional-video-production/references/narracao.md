# Narração

Motor de voz da NextMenu, em `video-studio/audio/voz.py`. Roda no computador, sem custo e sem internet depois de instalado.

| Voz | Uso | Origem |
|---|---|---|
| `nextmenu` | Locutor oficial | Chatterbox pt-BR falando com uma referência sintética feita da voz Faber (CC0) |
| `nextmenu-ela` | Locutora oficial | Chatterbox pt-BR com referência feita da voz Dora |
| `faber` | Reserva rápida, masculina | Piper, CC0 |
| `dora`, `alex`, `santa` | Reserva | Kokoro |

A referência fixa em `audio/vozes/` é o que mantém a mesma voz em todos os vídeos. Não troque sem aprovação.

| Estilo | Uso |
|---|---|
| `publicitario` | Gancho e chamada, mais emoção |
| `comercial` | Miolo de anúncio |
| `natural` | Tutorial |
| `institucional` | Marca |

## Como ele escolhe

Para cada fala, grava 2 tentativas, transcreve, descarta a que erra palavra e fica com a mais viva. Sem nenhuma clara, tenta mais 2 com menos emoção. Se ainda falhar, usa a reserva e avisa no terminal.

## Escrever para esta voz

- Frases de 2 a 6 palavras, com ponto de interrogação e exclamação. É a pontuação que dá a entonação.
- Valor, número e hora podem ir em algarismo: "R$ 79,99", "14 dias", "23h30". `texto.py` lê por extenso.
- Palavra dita errado: `audio/pronuncia-falada.json`, escrita como soa.
- Por cena: `voz`, `estilo`, `velocidade` (1 é o natural, máximo 1,22), `intensidade` em dB, `[pausa 0.3]` no texto.
- Gravação própria: WAV no campo `arquivo`, com o mesmo texto em `fala`.
- Uma fala avulsa: `scripts/gerar-voz.sh "Texto" nextmenu publicitario fala.wav` gera WAV e MP3.

## Limites

Nunca use a voz de pessoa real sem autorização por escrito, nem a de um vídeo da internet. O Chatterbox grava uma marca d'água inaudível que identifica voz sintética: não tente remover.
