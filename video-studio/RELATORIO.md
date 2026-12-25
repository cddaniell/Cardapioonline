# Relatório de instalação e validação

Data: 25/12/2026 (UTC). Ambiente de teste: Ubuntu 24.04, 4 núcleos, 15 GB de memória, Node 22.24.0, npm 10.9.9, Python 3.12, FFmpeg 6.1.1. Custo: R$ 0.

## Skills

| Skill | Origem e commit | Situação |
|---|---|---|
| video-shotcraft | Vincentwei1021/video-shotcraft `ab34074c` | Reconhecida |
| remotion-best-practices, captions, create, docs, elements, interactivity, license, maps, markup, multimedia, render, saas, studio, upgrade | remotion-dev/skills `2d814248` | Reconhecidas |
| remocn, add, changelog, setup, video | Remocn/remocn `7a7e03f6` | Reconhecidas |
| nextmenu-video-marketing | Deste projeto, com 10 arquivos de referência | Reconhecida |

O reconhecimento foi conferido abrindo uma sessão nova do Claude Code neste repositório: ela listou todas as skills acima e os 8 agentes de `.claude/agents/`.

As skills de terceiros não estão gravadas no repositório, que é público: a da Remotion não traz licença de redistribuição e a video-shotcraft tem 65 MB. Num computador ou sessão nova, `bash video-studio/instalar.sh --skills` traz de volta as mesmas versões.

## Dependências principais

Remotion 4.0.551, React 19.3.1, TypeScript 7.1.2, zod 4.6.7, tsx 4.23.16, Playwright 1.63.0, Kokoro-82M em ONNX, Faster Whisper 1.2.1 com o modelo small, onnxruntime 1.32.0. Versões travadas em `package-lock.json` e `audio/requirements.lock` (com hash). Os modelos têm versão fixa e SHA-256 conferido. `npm audit` do estúdio: 0 falhas.

Trocas em relação ao pedido: a voz roda por ONNX em vez de PyTorch, com o mesmo modelo e bem menos espaço em disco.

## Validação do vídeo `comercial-30s`

@@MEDIDAS@@

Quadros olhados: folha com um quadro a cada 0,5 s, folha dos cortes e quadros em tamanho real. Problemas achados na revisão e corrigidos:

- clarão quase branco em todos os cortes: ficou só nas duas viradas principais, e mais fraco;
- "Seu WhatsApp não / para." quebrado em duas legendas: a divisão agora equilibra a frase;
- celular pequeno demais para ler: a câmera chega perto e segue o toque;
- mensagem de cliente parecendo enviada pela loja; texto da cena seguinte aparecendo por trás; cartões cortados na lateral;
- título encostando nas telas no formato horizontal; logotipo por cima do cardápio na capa.

## Sistema original

- Arquivos existentes alterados: `src/app/globals.css` (duas linhas que impedem o CSS do site de incluir classes do estúdio) e `.dockerignore`. O CSS gerado ficou idêntico ao de antes.
- `npm run typecheck`, 331 testes e `npm run build`: passaram.
- Nada foi publicado, nenhum deploy, nenhum banco real tocado.

## Limites conhecidos

- **Ninguém ouviu o áudio.** A narração foi conferida por transcrição e por medição de volume. Escute com fone antes de aprovar, principalmente a voz e a palavra "NextMenu".
- A Remotion é grátis para pessoa física e empresa com até 3 pessoas. Acima disso, exige licença paga.
- As fotos do cardápio são as ilustrações do próprio sistema. Fotos reais e autorizadas deixariam o vídeo mais forte.
- Dos 15 modelos, só o 02 foi renderizado inteiro com narração. Os outros foram testados quadro a quadro, um por cena. O 13 (depoimento) recusa render sem fala real autorizada, de propósito.
- 4K e 60 FPS estão configurados, mas não foram renderizados.
- O registro shadcn da Remocn (`remocn.dev`) estava bloqueado na rede do teste. O componente usado veio do repositório oficial.
- `docs/MARCA.md` ainda cita o Premium a R$ 349,99. O site e o código cobram R$ 229,99. Os modelos usam o valor do site.
