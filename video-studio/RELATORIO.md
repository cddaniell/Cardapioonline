# Relatório de instalação e validação

Data: 25/12/2026 (UTC). Ambiente de teste: Ubuntu 24.04, 4 núcleos, 15 GB de memória, Node 22.24.0, npm 10.9.9, Python 3.12, FFmpeg 6.1.1. Custo: R$ 0.

## Versão 2.0 (26/12/2026)

Voz oficial `nextmenu` em toda narração, gerada no plano grátis do Google (10 pedidos por dia; as falas ficam guardadas em `audio/narracoes/`). Cada vídeo sai em Reels com e sem legenda, com SRT, capa e conferência.

| Campanha | Duração pedida | Duração real |
|---|---|---|
| Comercial, versão 2 | 30 s | 24 s |
| C1 Apresentação | 30 a 45 s | 31 s |
| C2 Problema e solução | 20 a 30 s | 20 s |
| C3 WhatsApp automático | 20 a 35 s | 21 s |
| C4 Gestão completa | 30 a 45 s | 25 s |
| C5 Conversão | 15 a 30 s | 14 s |
| C6 Demonstração real | 45 a 60 s | 36 s |
| C7 Curtos A/B | 6, 10 e 15 s | 5,5 a 12 s |

A voz é mais rápida que o previsto, e por isso alguns ficaram abaixo do pedido.

Corrigido na revisão: letras gigantes perto da borda, música alta sobre a voz, picos de volume, tela trocada e cena parada no C4, número da tela diferente do falado no C2.

Em aberto:

- Feed, quadrado e YouTube das campanhas ainda não foram renderizados.
- Os termos do Google não autorizam nem proíbem de forma clara o uso em propaganda da voz feita no plano grátis. A decisão é do proprietário.
- Ninguém ouviu o áudio na produção: a conferência é por transcrição e medição.

O restante deste relatório é o registro da primeira versão do estúdio.

## Skills

| Skill | Origem e commit | Situação |
|---|---|---|
| video-shotcraft | Vincentwei1021/video-shotcraft `ab34074c` | Reconhecida |
| remotion-best-practices, captions, create, docs, elements, interactivity, license, maps, markup, multimedia, render, saas, studio, upgrade | remotion-dev/skills `2d814248` | Reconhecidas |
| remocn, add, changelog, setup, video | Remocn/remocn `7a7e03f6` | Reconhecidas |
| nextmenu-professional-video-production | Deste projeto, com 10 arquivos de referência | Reconhecida |

O reconhecimento foi conferido abrindo uma sessão nova do Claude Code neste repositório: ela listou todas as skills acima e os agentes de `.claude/agents/` (hoje são 10).

As skills de terceiros não estão gravadas no repositório, que é público: a da Remotion não traz licença de redistribuição e a video-shotcraft tem 65 MB. Num computador ou sessão nova, `bash video-studio/instalar.sh --skills` traz de volta as mesmas versões.

## Dependências principais

Remotion 4.0.551, React 19.3.1, TypeScript 7.1.2, zod 4.6.7, tsx 4.23.16, Playwright 1.63.0, voz oficial do Google (`pt-br-commercial-4`, desde 25/12/2026), Faster Whisper 1.2.1 com o modelo small. Versões travadas em `package-lock.json` e `audio/requirements.lock` (com hash). Os modelos têm versão fixa e SHA-256 conferido. `npm audit` do estúdio: 0 falhas.

## Validação do vídeo `comercial-30s`

Renderizado em Reels (1080×1920), Feed (1080×1350) e YouTube (1920×1080). Os três passaram nas 13 medições. Reels:

| Item | Resultado | Medida |
|---|---|---|
| Tamanho | ok | 1080x1920, esperado 1080x1920 |
| Compatibilidade | ok | h264 High yuv420p + aac 48000 Hz, bt709 |
| Quadros por segundo | ok | 30/1 |
| Duração | ok | 30.00 s, planejado 30.00 s |
| Início rápido no celular | ok | índice no começo do arquivo |
| Peso do arquivo | ok | 22.7 MB, 6.1 Mbps |
| Quadros pretos | ok | nenhum |
| Imagem congelada | ok | nenhuma |
| Buracos no som | ok | nenhum |
| Volume | ok | -14 LUFS (alvo −14), pico -1.3 dBTP (limite −1) |
| Texto dentro do quadro | ok | nenhum texto marcado saiu do quadro |
| Narração entendida com a trilha | ok | menor nota 0.989 (cena-4: "A cozinha vê na hora. O estoque baixa sozinha, e o caixa, as entregas e o financeiro ficam organizados no mesmo painel.") |
| Legenda no tempo da voz | ok | diferença mediana 0.01 s, 90% das palavras até 0.05 s |

Quadros olhados: folha com um quadro a cada 0,5 s, folha dos cortes e quadros em tamanho real. Problemas achados na revisão e corrigidos:

- clarão quase branco em todos os cortes: ficou só nas duas viradas principais, e mais fraco;
- "Seu WhatsApp não / para." quebrado em duas legendas: a divisão agora equilibra a frase;
- celular pequeno demais para ler: a câmera chega perto e segue o toque;
- mensagem de cliente parecendo enviada pela loja; texto da cena seguinte aparecendo por trás; cartões cortados na lateral;
- título encostando nas telas no formato horizontal; logotipo por cima do cardápio na capa.

## Interface

Testada no navegador, em tela de computador e de celular: sugestão de modelo, envio de imagem, edição, salvar, produzir até o MP4, cancelar, aprovar e abrir o Remotion Studio. Só responde em `localhost` e recusa pedido vindo de outro site.

## Sistema original

- Arquivos existentes alterados: `src/app/globals.css` (duas linhas que impedem o CSS do site de incluir classes do estúdio) e `.dockerignore`. O CSS gerado ficou idêntico ao de antes.
- `npm run typecheck`, 331 testes e `npm run build`: passaram.
- Nada foi publicado, nenhum deploy, nenhum banco real tocado.

## Limites conhecidos

- **Ninguém ouviu o áudio.** A narração foi conferida por transcrição e por medição de volume. Escute com fone antes de aprovar, principalmente a voz e a palavra "NextMenu".
- A Remotion é grátis para pessoa física e empresa com até 3 pessoas. Acima disso, exige licença paga.
- As fotos do cardápio são as ilustrações do próprio sistema. Fotos reais e autorizadas deixariam o vídeo mais forte.
- Dos 15 modelos, só o 02 (nos três formatos) e o 15 (pela interface) foram renderizados inteiros. Nos outros, a narração foi gerada e conferida por transcrição, e a imagem foi testada com um quadro por cena. O 01 não tem narração. O 13 (depoimento) recusa render sem fala real autorizada, de propósito.
- 4K e 60 FPS estão configurados, mas não foram renderizados.
- O registro shadcn da Remocn (`remocn.dev`) estava bloqueado na rede do teste. O componente usado veio do repositório oficial.
- `docs/MARCA.md` ainda cita o Premium a R$ 349,99. O site e o código cobram R$ 229,99. Os modelos usam o valor do site.
