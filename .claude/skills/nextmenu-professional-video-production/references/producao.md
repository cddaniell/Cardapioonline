# Padrão de produção

## Estrutura

| Parte | 15 s | 30 s | 60 s | Função |
|---|---|---|---|---|
| Gancho | 0–2,5 | 0–3 | 0–5 | Uma cena que o dono reconhece |
| Problema | 2,5–5 | 3–8 | 5–14 | O que isso custa na noite |
| Solução | 5–9 | 8–15 | 14–30 | O cliente pedindo, na tela real |
| Prova | 9–12 | 15–27 | 30–54 | Telas do sistema em uso |
| Chamada | 12–15 | 27–30 | 54–60 | Logotipo e uma ação |

## Modelos

Ficam em `video-studio/modelos/`, numerados de 01 a 15: cinematográfico 15 s, narrado 30 s, institucional 60 s, demonstração, antes e depois, anúncio, lançamento, oferta, tutorial, educativo, planos, cardápio, depoimento, atendimento automático e marca.

O 13 não renderiza enquanto tiver campo `[preencher]` ou `autorizado: false`. É de propósito.

## Cena

`fala` (narração), `titulo` (`*palavra*` fica laranja), `duracao` (vazio acompanha a fala), `energia` da trilha (1 a 6), `legenda` (`normal`, `grande`, `nao`). `palavra` prende a animação à palavra falada; `em` usa segundos.

Tipos: mensagens, problemas, celular, paineis, notebook, reuniao, texto, antesDepois, planos, lista, oferta, depoimento, grafico, gritos, gravacao, impressora, marca. Em anúncio, prefira `gritos` e `gravacao`.

Imagem ou vídeo novo: envie pela interface (`npm run interface`) ou ponha em `video-studio/public/envios/`. Pela interface o tamanho é registrado sozinho.

## Gravações

`npm run gravar` grava 11 trechos reais em `public/gravacoes/`, com o segundo de cada toque em `gravacoes.json`: cliente-pede, cliente-envia, painel-recebe, cozinha, estoque, financeiro, relatorios, clientes, entregas, pc-tour, robo-responde. Refazer só um: `SO=estoque npm run gravar`.

Na cena `gravacao`, cada clipe aceita `de` (segundo inicial), `vel`, `aparelho` (celular, janela, duo), `mira` (0 a 1, altura que a câmera segue no celular), `foco` (recorte da janela), `selo` e `palavra`.

Na cena `impressora`, `src` é a imagem da comanda real (`telas/<loja>-comanda.png`, criada por `SO=imprimir`) e `marcas` são etiquetas presas à altura `y` do papel (0 a 1).

O painel consulta pedidos novos de tempos em tempos. No vídeo o trecho de espera é cortado: diga que o pedido "cai no painel", nunca que é instantâneo.

## Telas

`npm run capturar` cria a loja fictícia "Burger Modelo" num banco temporário e fotografa. O script se recusa a usar banco que não seja local. Nunca capture a loja de um cliente sem autorização.
