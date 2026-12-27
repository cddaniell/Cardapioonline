# Estúdio de vídeo NextMenu

Transforma um roteiro em vídeo pronto: voz oficial em português do Brasil, gravação real do sistema, tipografia animada, legenda sincronizada, trilha original e MP4 com e sem legenda. Não tem custo por vídeo: a voz usa o plano grátis do Google (10 pedidos por dia) e o resto roda no computador.

É um módulo separado: tem as próprias dependências e não entra no site nem no deploy. Nada aqui publica em rede social.

## Instalar

Precisa de Node.js 20.9+, Git, FFmpeg e Python 3.12. Linux, Mac ou WSL no Windows. Uns 3 GB livres. A voz precisa de internet e da chave grátis do Google na variável `GEMINI_API_KEY`.

```bash
bash video-studio/instalar.sh
```

## Pedir um vídeo novo ao Claude

No Claude Code, neste projeto, basta dizer o que quer:

> /nextmenu-professional-video-production vídeo de 20 segundos sobre controle de estoque

Marca, voz, formato e regras já estão guardados. Não precisa repetir.

## Usar pela interface

```bash
cd video-studio
npm run interface      # abre em http://localhost:4100
```

1. Descreva o que quer divulgar e toque em **Sugerir modelo**.
2. Ajuste formato, duração e os textos de cada cena.
3. **Gerar prévia** faz um vídeo leve em cerca de 1 minuto.
4. **Produzir vídeo final** leva de 3 a 5 minutos para 30 segundos de vídeo num computador de 4 núcleos.
5. Assista com som, baixe o MP4 e toque em **Aprovar vídeo** se estiver bom.

Para um roteiro novo do zero, toque em **Copiar pedido pro Claude** e cole no Claude Code. A skill `nextmenu-professional-video-production` conhece todo o processo.

## Usar pelo terminal

```bash
npm run produzir -- briefings/comercial-30s.json                           # vídeo final
npm run produzir -- briefings/comercial-30s.json --rascunho                # prévia
npm run produzir -- briefings/comercial-30s.json --formatos feed,youtube   # outras medidas
npm run produzir -- briefings/comercial-30s.json --quadros 1.5,9,28        # só alguns quadros
npm run novo -- --id estoque-20s --base c5-conversao                       # roteiro novo a partir de uma campanha
npm run voz -- --dizer "Teste grátis!" fala.wav                             # uma fala avulsa, WAV e MP3
npm run voz -- --adiantar briefings/c*.json                                # narra vários gastando poucos pedidos; --contar mostra quantos
npm run organizar    # monta entrega/ com tudo separado por tipo
npm run gravar       # grava o sistema em movimento, na loja fictícia
npm run studio       # Remotion Studio, para editar vendo na hora
npm run capturar     # refaz as telas numa loja fictícia (precisa de PostgreSQL instalado)
npm test             # abre os 15 modelos e procura erro ou texto cortado
```

## O que sai

Em `producoes/<nome>/`: MP4 com legenda, MP4 `-sem-legendas`, `capa.jpg`, `legendas.srt`, `narracao.wav`, `roteiro.md`, `publicacao.md` (legenda e hashtags), `conferencia.md` (medições) e duas folhas de quadros para revisar.

## Trocar coisas

| Quero mudar | Onde |
|---|---|
| Texto, preço, chamada, tempo | O JSON em `briefings/` ou a interface |
| Imagem ou vídeo | Botão de envio na interface |
| Voz por gravação minha | Envie um WAV e escreva o caminho em "Narração gravada" |
| Pronúncia de uma palavra | `audio/pronuncia-falada.json` |
| Voz oficial | `audio/vozes.json`. Só o proprietário decide (regra em `AGENTS.md`) |
| Padrões de tom, trilha e formato | `presets.json` |
| Cores, letras, áreas seguras | `src/tema.ts` |
| Um modelo novo | Copie um JSON de `modelos/` |

## Pastas

`src/` cenas e animações · `modelos/` os 15 modelos · `briefings/` seus roteiros · `audio/` voz, legenda e trilha · `capturas/` fotos do sistema · `scripts/` produção e conferência · `interface/` painel local · `public/` imagens, fontes e efeitos · `producoes/` resultados · `originais/` vídeos antigos, intactos · `entrega/` cópia organizada.

Licenças em [LICENCAS.md](LICENCAS.md). O que foi instalado e testado em [RELATORIO.md](RELATORIO.md).
