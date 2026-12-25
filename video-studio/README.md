# Estúdio de vídeo NextMenu

Transforma um roteiro em vídeo pronto: narração em português, telas reais do sistema, animação, legenda sincronizada, trilha original e MP4 para celular. Roda no seu computador e não tem custo por vídeo.

É um módulo separado: tem as próprias dependências e não entra no site nem no deploy. Nada aqui publica em rede social.

## Instalar

Precisa de Node.js 20.9+, Git, FFmpeg e Python 3.12. Linux, Mac ou WSL no Windows. Uns 3 GB livres.

```bash
bash video-studio/instalar.sh
```

## Usar pela interface

```bash
cd video-studio
npm run interface      # abre em http://localhost:4100
```

1. Descreva o que quer divulgar e toque em **Sugerir modelo**.
2. Ajuste formato, duração, voz e os textos de cada cena.
3. **Gerar prévia** faz um vídeo leve em cerca de 1 minuto.
4. **Produzir vídeo final** leva de 3 a 5 minutos para 30 segundos de vídeo num computador de 4 núcleos.
5. Assista com som, baixe o MP4 e toque em **Aprovar vídeo** se estiver bom.

Para um roteiro novo do zero, toque em **Copiar pedido pro Claude** e cole no Claude Code. A skill `nextmenu-video-marketing` conhece todo o processo.

## Usar pelo terminal

```bash
npm run produzir -- briefings/comercial-30s.json                           # vídeo final
npm run produzir -- briefings/comercial-30s.json --rascunho                # prévia
npm run produzir -- briefings/comercial-30s.json --formatos feed,youtube   # outras medidas
npm run produzir -- briefings/comercial-30s.json --quadros 1.5,9,28        # só alguns quadros
npm run studio       # Remotion Studio, para editar vendo na hora
npm run capturar     # refaz as telas numa loja fictícia (precisa de PostgreSQL instalado)
npm test             # abre os 15 modelos e procura erro ou texto cortado
```

## O que sai

Em `producoes/<nome>/`: MP4, `capa.jpg`, `legendas.srt`, `narracao.wav`, `roteiro.md`, `publicacao.md` (legenda e hashtags), `conferencia.md` (medições) e duas folhas de quadros para revisar.

## Trocar coisas

| Quero mudar | Onde |
|---|---|
| Texto, preço, chamada, tempo | O JSON em `briefings/` ou a interface |
| Imagem ou vídeo | Botão de envio na interface |
| Voz por gravação minha | Envie um WAV e escreva o caminho em "Narração gravada" |
| Pronúncia de uma palavra | `audio/pronuncia.json` |
| Cores, letras, áreas seguras | `src/tema.ts` |
| Um modelo novo | Copie um JSON de `modelos/` |

## Pastas

`src/` cenas e animações · `modelos/` os 15 modelos · `briefings/` seus roteiros · `audio/` voz, legenda e trilha · `capturas/` fotos do sistema · `scripts/` produção e conferência · `interface/` painel local · `public/` imagens, fontes e efeitos · `producoes/` resultados.

Licenças em [LICENCAS.md](LICENCAS.md). O que foi instalado e testado em [RELATORIO.md](RELATORIO.md).
