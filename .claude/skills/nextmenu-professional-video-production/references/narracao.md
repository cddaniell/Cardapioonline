# Narração

**Regra do proprietário (25/12/2026): existe uma só voz, `nextmenu`, o "Homem comercial 1".** Vale para tudo. Não troque, não ofereça outra e não use reserva. Se ela não estiver disponível, pare e avise.

| Item | Valor |
|---|---|
| Voz | `pt-br-commercial-4`, português do Brasil |
| Modelo | `gemini-3.8-flash-tts` (Google). O modelo Lite não foi aprovado |
| Onde fica | `video-studio/audio/vozes.json` |
| Amostra aprovada | `video-studio/interface/vozes/nextmenu.m4a` |
| Chave | Segredo de rede do ambiente `cardapioonline` (cabeçalho `x-goog-api-key`, sem prefixo). Num computador, variável `GEMINI_API_KEY`. Nunca no repositório |

## Limite grátis: 10 pedidos por dia

O motor (`audio/voz.py`) junta várias falas num pedido, corta por cena, confere cada uma com o Faster Whisper e guarda em `audio/narracoes/`. Fala guardada nunca é pedida de novo, e a pasta vai para o repositório.

1. Feche o texto de todos os vídeos antes de narrar. Mudar uma palavra gasta outro pedido.
2. Veja o custo: `npm run voz -- --adiantar briefings/*.json --contar`.
3. Narre tudo junto, sem `--contar`. Depois, `npm run produzir` usa o que está guardado.
4. Acabou o limite: o comando diz em quantas horas libera. Espere. Não ative cobrança.

## Tom

O tom vai no campo `style`, nunca no texto: instrução no texto é lida em voz alta. Os textos de tom ficam em `ESTILOS`, em `voz.py`.

| Estilo | Uso |
|---|---|
| `publicitario`, `comercial` | Anúncio. É o tom aprovado |
| `natural` | Tutorial |
| `institucional` | Marca |

## Escrever para esta voz

- Frases de 2 a 6 palavras, com interrogação e exclamação. É a pontuação que dá a entonação.
- Valor, número e hora podem ir em algarismo: "R$ 79,99", "14 dias", "23h30".
- Palavra dita errado: `audio/pronuncia-falada.json`, escrita como soa. Hoje está vazio, porque a voz acerta "NextMenu".
- Por cena: `estilo`, `velocidade` (1 é o natural, máximo 1,22; não gasta pedido), `intensidade` em dB, `[pausa 0.3]` no texto.
- Uma fala avulsa: `scripts/gerar-voz.sh "Texto" publicitario fala.wav` gera WAV e MP3 e gasta um pedido.

## Som

A voz foi aprovada pura. O motor só corta silêncio e acerta o volume. Não acrescente equalização nem compressão.

Nunca imite pessoa nem copie voz de vídeo da internet.
